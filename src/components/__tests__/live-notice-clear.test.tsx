// @vitest-environment jsdom
import type { ReactElement } from "react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { placeEndpoint } from "@/lib/directions-state";
import * as effectiveLocation from "@/lib/effective-location";
import { recordRecentQuery, recordRecentRoute } from "@/lib/recent-searches";

/**
 * A94 — 보이는 통지 줄은 지난 일을 10초 뒤에 비우고, 지금 상태를 말하는 문장은 남긴다.
 * 시간 규칙 자체는 `useLiveNotice.test.tsx`가 본다. 여기는 **화면마다 어느 문장을 남기는가**만 본다.
 */
vi.mock("next-intl", async () => (await import("./stable-intl-mock")).stableIntlMock("ko"));
const GEO = vi.hoisted(() => ({
  state: { status: "ready" as const, coords: { lat: 37.5665, lng: 126.978 } } as unknown,
}));
vi.mock("@/lib/geolocation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/geolocation")>()),
  subscribeGeolocation: () => () => {},
  getGeolocationServerSnapshot: () => GEO.state,
  getGeolocationSnapshot: () => GEO.state,
  requestLocation: () => {},
  awaitGeolocation: vi.fn(async () => GEO.state),
}));
vi.mock("../VoiceRecordButton", () => ({ VoiceRecordButton: () => null }));
vi.mock("../WalkRouteBriefing", () => ({ StepList: () => null, WalkRouteResult: () => null }));

import { BusArrivals } from "../BusArrivals";
import { CarRouteBriefing } from "../CarRouteBriefing";
import { DirectionsView } from "../DirectionsView";
import { ManualLocationPicker } from "../ManualLocationPicker";
import { NearbyPanelShell } from "../NearbyPanelShell";
import { PlaceSearch } from "../PlaceSearch";
import { SeoulMetroFacilities } from "../SeoulMetroFacilities";
import { SeoulSubwayArrival } from "../SeoulSubwayArrival";
import { StationFacilities } from "../StationFacilities";
import { TransitRouteBriefing } from "../TransitRouteBriefing";

const READY = { status: "ready", coords: { lat: 37.5665, lng: 126.978 } };
const DENIED = { status: "denied" };

/** URL 앞머리 → 응답. 본문이 없으면 502다(조회 실패). */
let routes: Record<string, unknown> = {};
beforeEach(() => {
  GEO.state = READY;
  routes = {};
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  // rAF는 가짜로 만들지 않는다 — 포커스 이동은 이 스위트의 관심사가 아니다.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const key = Object.keys(routes).find((k) => String(input).startsWith(k));
      return (
        key ? { ok: true, status: 200, json: async () => routes[key] } : { ok: false, status: 502, json: async () => ({}) }
      ) as Response;
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const live = () => screen.getByRole("status").textContent;
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
async function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
  await wait(0);
}
/** 지금 떠 있는 문장이 9.9초에 남아 있고 10초에 비는지 본다. */
async function expectClears(text: string) {
  expect(live()).toBe(text);
  await wait(9_900);
  expect(live()).toBe(text);
  await wait(200);
  expect(live()).toBe("");
}
async function expectStays(text: string) {
  expect(live()).toBe(text);
  await wait(60_000);
  expect(live()).toBe(text);
}

const dest = { lat: 37.571, lng: 126.976, name: "광화문" };
const near = { lat: 37.5665, lng: 126.978 };

describe("조회 버튼 하나짜리 패널", () => {
  const cases: { name: string; el: ReactElement; ns: string; url: string; ok: unknown; empty?: [unknown, string] }[] = [
    {
      name: "CarRouteBriefing",
      el: <CarRouteBriefing dest={dest} />,
      ns: "route.briefing",
      url: "/api/route/car",
      ok: { provider: "tmap", distanceMeters: 1, durationSeconds: 60, taxiFare: 1, tollFare: 0, guides: [] },
    },
    {
      name: "TransitRouteBriefing",
      el: <TransitRouteBriefing dest={dest} />,
      ns: "route.transit",
      url: "/api/route/transit",
      ok: {
        result: {
          recommended: { routeKey: "p0", legs: [], summary: { totalMinutes: 1, fare: 1, transfers: 0, walkMinutes: 0 } },
          alternatives: [],
        },
      },
      empty: [{ result: null }, "route.transit.noRoute"],
    },
    {
      name: "SeoulSubwayArrival",
      el: <SeoulSubwayArrival stationName="시청" near={near} />,
      ns: "subwayArrival",
      url: "/api/station/subway-arrival",
      ok: { arrivals: { stationName: "시청", arrivals: [] } },
      empty: [{ arrivals: null }, "subwayArrival.empty"],
    },
    {
      name: "SeoulMetroFacilities",
      el: <SeoulMetroFacilities stationName="시청" near={near} />,
      ns: "subway",
      url: "/api/station/metro-facilities",
      ok: { facilities: { stationName: "시청", lines: [], groups: [] } },
      empty: [{ facilities: null }, "subway.empty"],
    },
    {
      name: "StationFacilities",
      el: <StationFacilities stationName="서울역" />,
      ns: "station",
      url: "/api/station/facilities",
      ok: { facilities: { stationName: "서울역" } },
      empty: [{ facilities: null }, "station.empty"],
    },
  ];
  for (const c of cases) {
    it(`${c.name}: 준비 통지는 비우고 실패·없음은 남긴다`, async () => {
      routes = { [c.url]: c.ok };
      render(c.el);
      await click(`${c.ns}.button`);
      await expectClears(`${c.ns}.ready`);
      expect(screen.getByRole("heading", { level: 3 })).toBeTruthy();
      cleanup();

      routes = {};
      render(c.el);
      await click(`${c.ns}.button`);
      await expectStays(`${c.ns}.error`);
      cleanup();

      if (!c.empty) return;
      routes = { [c.url]: c.empty[0] };
      render(c.el);
      await click(`${c.ns}.button`);
      await expectStays(c.empty[1]);
    });
  }
});

describe("NearbyPanelShell", () => {
  const shell = (over: { live: string; open: boolean; liveStays?: boolean }) => (
    <NearbyPanelShell
      triggerLabel="조회"
      onTrigger={() => {}}
      triggerRef={createRef()}
      busy={false}
      heading="결과"
      headingRef={createRef()}
      {...over}
    >
      내용
    </NearbyPanelShell>
  );

  it("패널이 열려 있으면 비우고, 닫혀 있으면(조회 중·실패·없음) 남긴다", async () => {
    const { rerender } = render(shell({ live: "조회 중", open: false }));
    await expectStays("조회 중");
    rerender(shell({ live: "준비됨", open: true }));
    await expectClears("준비됨");
  });

  it("버스 패널의 경유 정류소 실패는 그 줄에만 있어 패널이 열려 있어도 남긴다", async () => {
    routes = {
      "/api/bus/nearby": {
        stops: [
          {
            source: "tago", cityCode: "1", nodeId: "n", name: "시청", distanceMeters: 10, arrivalStatus: "ok",
            arrivals: [{ source: "tago", routeId: "r", routeNo: "1", routeType: "", arrivalSeconds: 60, prevStationCount: 1 }],
          },
        ],
      },
    };
    render(<BusArrivals mode="place" lat={near.lat} lng={near.lng} />);
    await click("bus.placeButton");
    await click(/bus\.routeStopsButton/);
    await expectStays("bus.routeStopsError:1");
  });
});

const place = {
  id: "p", name: "시청", category: "명소", address: "서울 중구", roadAddress: "", lat: near.lat, lng: near.lng,
};

describe("ManualLocationPicker", () => {
  async function search() {
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "시청" } });
    fireEvent.submit(screen.getByRole("searchbox").closest("form")!);
    await wait(0);
  }
  it("창 안의 통지는 창과 함께 사라지므로 시간으로 비우지 않는다(헌장 §5)", async () => {
    routes = { "/api/places": { places: [place] }, "/api/address/search": { addresses: [] } };
    render(<ManualLocationPicker onClose={() => {}} />);
    await search();
    await expectStays("undefined.search.placeCount:1");
  });
});

describe("PlaceSearch", () => {
  async function search() {
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "시청" } });
    fireEvent.submit(screen.getByRole("searchbox").closest("form")!);
    await wait(0);
  }
  it("결과 제목이 말하는 건수·0건은 비우고, 제목이 없는 실패는 남긴다", async () => {
    routes = { "/api/places": { places: [place] } };
    render(<PlaceSearch isMockMode={false} />);
    await search();
    await expectClears("undefined.search.placeCount:1");
    routes = { "/api/places": { places: [] } };
    await search();
    await expectClears("undefined.search.noResults:");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("search.noResults");
    routes = {};
    await search();
    await expectStays("undefined.search.error:");
  });

  it("수동 위치 자동 해제 통지는 비우고, 그 뒤 「내 주변」을 열어도 다시 나오지 않는다", async () => {
    let notify: ((verdict: "drop") => void) | null = null;
    vi.spyOn(effectiveLocation, "setManualJudgmentAnnouncer").mockImplementation((fn) => {
      notify = fn as typeof notify;
    });
    render(<PlaceSearch isMockMode={false} />);
    await wait(0);
    act(() => notify!("drop"));
    await expectClears("undefined.manualLocation.autoCleared");
    await click("undefined.nearby.hubEntry");
    // 허브에는 패널마다 줄이 있어 문장으로 찾는다.
    const cleared = () => screen.queryByText("undefined.manualLocation.autoCleared");
    expect(cleared()).toBeNull();
    act(() => notify!("drop"));
    expect(cleared()).not.toBeNull();
    await wait(10_000);
    expect(cleared()).toBeNull();
  });

  it("비워진 자동 해제 문장은 최근 검색을 지울 때 되살아나지 않고 삭제를 통지한다", async () => {
    for (const q of ["가", "나"]) recordRecentQuery(q);
    let notify: ((verdict: "drop") => void) | null = null;
    vi.spyOn(effectiveLocation, "setManualJudgmentAnnouncer").mockImplementation((fn) => {
      notify = fn as typeof notify;
    });
    render(<PlaceSearch isMockMode={false} />);
    await wait(0);
    act(() => notify!("drop"));
    await expectClears("undefined.manualLocation.autoCleared");
    fireEvent.click(screen.getAllByRole("button", { name: /recent\.deleteItem/ })[0]);
    await wait(0);
    await expectClears("undefined.recent.deleted");
  });

  it("최근 검색을 연달아 지우면 같은 문장도 다시 통지하고 10초를 다시 센다", async () => {
    for (const q of ["가", "나", "다"]) recordRecentQuery(q);
    render(<PlaceSearch isMockMode={false} />);
    await wait(0);
    const deleteFirst = async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /recent\.deleteItem/ })[0]);
      await wait(0);
    };
    await deleteFirst();
    await wait(9_000);
    const node = screen.getByRole("status").firstChild;
    await deleteFirst();
    expect(screen.getByRole("status").firstChild).not.toBe(node);
    await expectClears("undefined.recent.deleted");
    await deleteFirst();
    expect(live()).toBe("undefined.recent.deleted");
  });
});

describe("DirectionsView", () => {
  const from = placeEndpoint("시청", near, null);
  const to = placeEndpoint("광화문", dest, null);
  const view = (over: Partial<React.ComponentProps<typeof DirectionsView>> = {}) =>
    render(
      <DirectionsView
        canShowWalk={false}
        canShowTransit={false}
        canBriefCarRoute
        canPlanJourney
        initialFrom={from}
        initialTo={to}
        onBack={() => {}}
        {...over}
      />,
    );

  it("수단이 모두 실패해도 수단마다 실패 줄이 있으므로 합산 통지는 비운다", async () => {
    view();
    await click("directions.submit");
    await expectClears("directions.allFailed");
    expect(screen.getByText("route.briefing.error")).toBeTruthy();
  });

  it("복합 경로의 실패는 통지 줄에만 있어 남기고, 다른 통지가 덮었다 비워지면 낭독 없이 되살린다", async () => {
    recordRecentRoute({
      from: { label: "시청", ...near },
      to: { label: "광화문", lat: dest.lat, lng: dest.lng },
      board: { label: "시청역", ...near },
    });
    routes = { "/api/places": { places: [place] }, "/api/address/search": { addresses: [] } };
    view({ initialFrom: undefined, initialTo: undefined });
    await wait(0);
    fireEvent.click(screen.getAllByRole("listitem")[0].querySelector("button")!);
    await wait(0);
    await expectStays("route.transit.error");

    await click("directions.searchFrom");
    expect(live()).toBe("directions.candidateCount:1");
    expect(screen.queryByText("route.transit.error")).toBeNull();
    await wait(10_000);
    expect(live()).toBe("");
    expect(screen.getByText("route.transit.error").closest("[aria-live]")).toBeNull();
  });

  it.each([
    ["위치 권한 거부", { code: 1, PERMISSION_DENIED: 1 }, "beacon.denied"],
    ["신호 약함", { code: 2, PERMISSION_DENIED: 1 }, "beacon.weak"],
  ])("%s은 남긴다(안내 패널에 상태 줄이 없다)", async (_name, error, sentence) => {
    let fail: (e: unknown) => void = () => {};
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        watchPosition: (_ok: unknown, onError: (e: unknown) => void) => {
          fail = onError;
          return 1;
        },
        clearWatch: () => {},
        getCurrentPosition: () => {},
      },
    });
    routes = {
      "/api/route/car": { provider: "tmap", distanceMeters: 1, durationSeconds: 60, taxiFare: 1, tollFare: 0, guides: [] },
    };
    view();
    await click("directions.submit");
    await click("beacon.guideStartCar");
    act(() => fail(error));
    await expectStays(sentence);
  });

  it("수단 재조회 실패는 버튼만 남으므로 문장을 남긴다", async () => {
    routes = {
      "/api/route/transit": {
        result: {
          recommended: { routeKey: "p0", legs: [], summary: { totalMinutes: 1, fare: 1, transfers: 0, walkMinutes: 0 } },
          alternatives: [],
          requeryAxes: ["busOnly"],
        },
      },
    };
    view({ canShowTransit: true, canBriefCarRoute: false });
    await click("directions.submit");
    routes = {};
    await click("route.transit.requeryBusOnly");
    await expectStays("route.transit.requeryBusOnlyFailed");
  });

  it("0건은 남기고, 칸을 고치면 끝난다", async () => {
    routes = { "/api/places": { places: [] }, "/api/address/search": { addresses: [] } };
    view();
    await click("directions.searchFrom");
    await expectStays("directions.candidateNone");
    fireEvent.change(screen.getByLabelText("directions.from"), { target: { value: "종로" } });
    expect(live()).toBe("");
  });

  it("측위 실패 문장은 「현재 위치 사용」이 또 실패하면 남고, 성공하면 끝난다", async () => {
    GEO.state = DENIED;
    view({ initialFrom: { kind: "current" } });
    await click("directions.submit");
    await click("directions.useCurrentLocation");
    await expectStays("directions.geoError");
    GEO.state = READY;
    await click("directions.useCurrentLocation");
    expect(live()).toBe("");
  });

  it("출발지를 못 잡은 문장은 남기고, 출발지를 고르면 끝난다", async () => {
    GEO.state = DENIED;
    routes = { "/api/places": { places: [place] }, "/api/address/search": { addresses: [] } };
    view({ initialFrom: { kind: "current" } });
    await click("directions.submit");
    await expectStays("directions.geoError");
    fireEvent.change(screen.getByLabelText("directions.from"), { target: { value: "시청" } });
    await click("directions.searchFrom");
    await wait(10_000);
    expect(live()).toBe("");
    expect(screen.queryByText("directions.geoError")).toBeNull();
  });
});
