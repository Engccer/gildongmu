// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { TransitRoute } from "@/lib/types";
import { __resetGuideSessionStoreForTest } from "@/lib/guide-session-store";

/**
 * 구간 단위 안내의 웹 배선(E97 D2~D4·D7). 순수 판정은 공유 fixture가 잠그고, 여기서는 화면이 어디로 넘어가고 무엇을 말하는지 본다.
 * 도보 안내는 콜백만 낼 수 있는 가짜다(위치·경로 조회는 `useRouteGuide` 테스트의 몫).
 */
vi.mock("next-intl", async () => (await import("./stable-intl-mock")).stableIntlMock("ko"));
type FakeBeacon = {
  dest: { name: string };
  accessible: boolean;
  variant: string | null;
  exitLead?: string | null;
  onSessionEnd?: (r: "arrived" | "ended") => void;
  onUserStop?: () => void;
  onFailure?: (w: "start" | "running") => void;
  viewedContent?: ReactNode;
  footer?: ReactNode;
};
vi.mock("../DistanceBeacon", () => ({
  DistanceBeacon: (p: FakeBeacon) => (
    <div data-testid="walk">
      <p data-guide-line tabIndex={-1}>
        {`walk:${p.dest.name}:${p.variant}:${p.exitLead ?? ""}`}
      </p>
      <button onClick={() => p.onSessionEnd?.("arrived")}>fake-arrive</button>
      <button
        onClick={() => {
          p.onUserStop?.();
          p.onSessionEnd?.("ended");
        }}
      >
        beacon.stop
      </button>
      <button onClick={() => p.onSessionEnd?.("ended")}>fake-end</button>
      <button onClick={() => p.onFailure?.("start")}>fake-fail-start</button>
      <button onClick={() => p.onFailure?.("running")}>fake-fail-running</button>
      {p.viewedContent}
      {p.footer}
    </div>
  ),
}));
const locate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/geolocation", async (original) => ({
  ...(await original<typeof import("@/lib/geolocation")>()),
  awaitGeolocation: locate,
}));

import { useGuideTrip } from "@/hooks/useGuideTrip";
import { buildTransitGuideRoute } from "@/lib/transit-guide";
import type { TransitPanelJourney } from "../TransitGuidePanel";
import { TransitGuidePanelHost } from "./live-region-host";

const enc = encodeURIComponent;
const stop = (name: string, lat: number) => ({ name, stationId: name, lat, lng: 127.1 });
const LEG1 = {
  mode: "subway" as const,
  lineName: "수도권 5호선",
  fromName: "천호",
  toName: "왕십리",
  stationCount: 2,
  minutes: 9,
  serviceWayCode: 2 as const,
  stops: [stop("천호", 37.53), stop("군자", 37.55), stop("왕십리", 37.56)],
};
// 갈아탈 승차 지점이 앞 하차 지점에서 1km쯤 떨어져 있어 환승 도보를 한 구간으로 센다.
const LEG2 = {
  mode: "subway" as const,
  lineName: "수도권 2호선",
  fromName: "상왕십리",
  toName: "강남",
  stationCount: 9,
  minutes: 20,
  serviceWayCode: 2 as const,
  stops: [stop("상왕십리", 37.57), stop("성수", 37.54), stop("강남", 37.49)],
};
const SUMMARY = { totalMinutes: 40, fare: 1550, transfers: 1, walkMinutes: 6 };
const ONE: TransitRoute = { summary: SUMMARY, routeKey: "p1", legs: [LEG1] };
const TRANSFER: TransitRoute = { summary: SUMMARY, routeKey: "p0", legs: [LEG1, { mode: "walk", minutes: 4 }, LEG2] };
/** 같은 역에서 갈아타 환승 도보가 따로 없는 경로. */
const SAME_STATION: TransitRoute = {
  ...TRANSFER,
  legs: [LEG1, { mode: "walk", minutes: 4 }, { ...LEG2, fromName: "왕십리", stops: [stop("왕십리", 37.56), ...LEG2.stops.slice(1)] }],
};
const TAIL: TransitRoute = { summary: SUMMARY, routeKey: "p2", legs: [LEG1, { mode: "walk", minutes: 7 }] };
const PREWALK: TransitRoute = { ...ONE, legs: [{ mode: "walk", minutes: 6 }, LEG1] };
const DEST = { lat: 37.49, lng: 127.02, name: "강남", roman: null };
const NEW_ROUTE: TransitRoute = { summary: SUMMARY, routeKey: "n0", legs: [LEG2] };

function trackItem(overrides: Record<string, unknown> = {}) {
  return {
    vehicleId: "5696",
    direction: "하행",
    message: "[3]번째 전역 (길동)",
    remainingStops: 3,
    destinationName: "하남검단산",
    express: false,
    arrivalCode: "99",
    ...overrides,
  };
}
const ARRIVED = trackItem({ message: "왕십리 도착", remainingStops: 0, arrivalCode: "1" });

type RouteReply = { ok: boolean; body?: unknown };
/** 5호선 왕십리 폴이 하차역 폴이다. `/api/route/transit`은 다시 길찾기의 조회다. */
function stubFetch(alight: () => Record<string, unknown>[], reply: () => RouteReply = () => ({ ok: false })) {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/route/transit")) {
      const r = reply();
      return { ok: r.ok, json: async () => r.body } as Response;
    }
    const atAlight = url.includes("station=" + enc("왕십리")) && url.includes("line=" + enc("수도권 5호선"));
    const items = atAlight ? alight() : [trackItem()];
    return { ok: true, json: async () => ({ mode: "subway", status: "ok", rawCount: items.length, items }) } as Response;
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

async function boardTrainAndTrack() {
  const inner = globalThis.fetch;
  fireEvent.click(await screen.findByRole("button", { name: "transitGuide.boardAlready" }));
  let used = false;
  vi.stubGlobal("fetch", (async (...args: Parameters<typeof fetch>) => {
    const res = await inner(...args);
    if (used) return res;
    used = true;
    const body = await res.json();
    const items = body.items.map((it: Record<string, unknown>) => ({ ...it, arrivalCode: "0" }));
    return { ok: true, json: async () => ({ ...body, items }) } as Response;
  }) as unknown as typeof fetch);
  fireEvent.click(await screen.findByRole("button", { name: "천호" }));
  fireEvent.click((await screen.findAllByRole("button", { name: /selectTrain/ }))[0]);
  await waitFor(() => expect(screen.queryByRole("button", { name: /selectTrain/ })).toBeNull());
  vi.stubGlobal("fetch", inner);
}

function start(route: TransitRoute, props: Partial<React.ComponentProps<typeof TransitGuidePanelHost>> = {}) {
  render(<TransitGuidePanelHost route={route} triggerLabel="시작" walkAccessible={false} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "시작" }));
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const press = (name: string) => click(`transitGuide.${name}`);
const has = (name: string) => screen.queryByRole("button", { name: `transitGuide.${name}` }) !== null;
const live = () => screen.getAllByRole("status")[0].textContent ?? "";
const panelLine = () => document.querySelector<HTMLParagraphElement>(".rounded-md.border > p");
const walk = () => screen.queryByTestId("walk")?.querySelector("p")?.textContent ?? null;
const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const arrived = () => waitFor(() => expect(panelLine()?.textContent).toContain("transitGuide.stateArrived"));

let visibility: DocumentVisibilityState;
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  locate.mockReset();
});
afterEach(() => {
  cleanup();
  __resetGuideSessionStoreForTest();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function setVisibility(v: DocumentVisibilityState) {
  visibility = v;
  document.dispatchEvent(new Event("visibilitychange"));
}

/** 탭으로 돌아온다. 같은 문장도 다시 말하도록 창구를 비웠다 채우므로 그 틈까지 지난다. */
async function comeBack() {
  act(() => setVisibility("visible"));
  await tick(300);
}

describe("도착하면 다음 구간으로 넘어간다(E97 D4)", () => {
  it("도착 문장만 말하고 2.5초 뒤 환승 도보를 시작한다. 도착 창은 서지 않는다", async () => {
    stubFetch(() => [ARRIVED]);
    start(TRANSFER);
    await boardTrainAndTrack();
    await arrived();
    await waitFor(() => expect(live()).toBe("transitGuide.arrivalTitle:왕십리"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await tick(2000);
    expect(walk()).toBeNull();
    await tick(700);
    expect(walk()).toBe("walk:상왕십리:null:");
    expect(live()).toBe("transitGuide.prewalkStart:상왕십리,4");
  });

  it("환승 도보가 없으면 다음 승차의 대기로 바로 넘어간다", async () => {
    stubFetch(() => [ARRIVED]);
    start(SAME_STATION);
    await boardTrainAndTrack();
    await arrived();
    await tick(2700);
    expect(walk()).toBeNull();
    expect(live()).toContain("수도권 2호선");
    // 갈아타는 길을 앱이 걷기로 안내하지 않았으니 도보 분을 말한다.
    expect(live()).toContain("waitContextWalk:4,왕십리");
  });

  it("마지막 승차 뒤에는 하차 출구를 실은 말미 도보로 넘어간다", async () => {
    stubFetch(() => [ARRIVED]);
    start({ ...TAIL, legs: [{ ...LEG1, exit: { alight: "3" } }, TAIL.legs[1]] } as TransitRoute, { dest: DEST });
    await boardTrainAndTrack();
    await arrived();
    await tick(2700);
    expect(walk()).toBe("walk:강남:shortest:3");
  });

  it("승차 구간 하나뿐이면 보기 버튼이 없고, 도착해도 안내가 저절로 끝나지 않는다", async () => {
    stubFetch(() => [ARRIVED]);
    start(ONE);
    await boardTrainAndTrack();
    await arrived();
    expect(has("viewNextLeg") || has("viewPrevLeg")).toBe(false);
    await tick(10_000);
    expect(panelLine()?.textContent).toContain("transitGuide.stateArrived");
    expect(screen.getByRole("button", { name: "beacon.stop" })).toBeTruthy();
  });

  it("기다리는 사이 사용자가 다음 구간을 직접 시작하면 한 구간만 넘어간다", async () => {
    stubFetch(() => [ARRIVED]);
    start(SAME_STATION);
    await boardTrainAndTrack();
    await arrived();
    await tick(1000);
    press("viewNextLeg");
    press("startThisLeg");
    expect(live()).toContain("수도권 2호선");
    await tick(6000);
    expect(panelLine()?.textContent).toContain("수도권 2호선");
    expect(has("boardAlready")).toBe(true);
  });

  it("탭이 가려져 있으면 넘기지 않고, 돌아온 뒤 문장을 들을 시간을 다시 준다", async () => {
    stubFetch(() => [ARRIVED]);
    start(TRANSFER);
    await boardTrainAndTrack();
    await arrived();
    setVisibility("hidden");
    await tick(10_000);
    expect(walk()).toBeNull();
    setVisibility("visible");
    await tick(2000);
    expect(walk()).toBeNull();
    await tick(700);
    expect(walk()).not.toBeNull();
  });
});

describe("환승 도보(E73·E97)", () => {
  async function toTransferWalk() {
    stubFetch(() => [ARRIVED]);
    start(TRANSFER);
    await boardTrainAndTrack();
    await arrived();
    await tick(2700);
    expect(walk()).not.toBeNull();
  }

  it("걸어서 닿으면 도착을 앞세운 대기로 넘어가고 도보 분을 다시 말하지 않는다", async () => {
    await toTransferWalk();
    click("fake-arrive");
    expect(live()).toContain("transitGuide.prewalkArrived:상왕십리");
    expect(live()).toContain("수도권 2호선");
    expect(live()).not.toContain("waitContextWalk");
    expect(live()).not.toContain("transitGuide.started");
    expect(document.activeElement).toBe(panelLine());
  });

  it("도보를 시작하지 못하면 사유와 함께 도보 분을 남긴 대기로 넘어간다", async () => {
    await toTransferWalk();
    click("fake-fail-start");
    expect(live()).toContain("beacon.denied. transitGuide.prewalkUnavailable");
    expect(live()).toContain("waitContextWalk:4,상왕십리");
  });

  it("걷는 중 위치를 잃으면 승차 대기로 넘어간다", async () => {
    await toTransferWalk();
    click("fake-fail-running");
    expect(live()).toContain("transitGuide.transferWalkLostWith:beacon.denied");
    expect(live()).toContain("수도권 2호선");
  });

  it("사용자가 멈추면 안내 전체가 끝난다", async () => {
    await toTransferWalk();
    click("beacon.stop");
    expect(live()).toBe("transitGuide.transferWalkCancelledWith:beacon.stopped");
    await tick(3000);
    expect(screen.getByRole("button", { name: "시작" })).toBe(document.activeElement);
  });

  it("탭이 가려져 도보가 멎으면 안내를 끝내지 않고 그 승차의 대기로 옮긴다", async () => {
    await toTransferWalk();
    visibility = "hidden";
    click("fake-end");
    await tick(50);
    expect(walk()).toBeNull();
    expect(panelLine()?.textContent).toContain("수도권 2호선");
    // 돌아오면 도보가 멈춘 것을 한 번만 말한다.
    await comeBack();
    expect(live()).toMatch(/^transitGuide\.walkHaltedToWait /);
    expect(live()).not.toContain("transitGuide.resumed");
    act(() => setVisibility("hidden"));
    await comeBack();
    expect(live()).toMatch(/^transitGuide\.resumed /);
    expect(live()).not.toContain("walkHaltedToWait");
  });

  it("승차 대기가 열리기 전에 돌아오면 여는 문장 앞에서 도보가 멈춘 것을 말한다", async () => {
    await toTransferWalk();
    visibility = "hidden";
    click("fake-end");
    act(() => setVisibility("visible"));
    await tick(50);
    expect(live()).toMatch(/^transitGuide\.walkHaltedToWait .*수도권 2호선/);
    act(() => setVisibility("hidden"));
    await comeBack();
    expect(live()).toMatch(/^transitGuide\.resumed /);
  });

  it("가려진 사이 승차 구간이 바뀌었거나 안내가 끝났으면 도보가 멈춘 것을 말하지 않는다", async () => {
    await toTransferWalk();
    visibility = "hidden";
    click("fake-end");
    await tick(50);
    press("viewPrevLeg");
    press("viewPrevLeg");
    press("startThisLeg");
    await comeBack();
    expect(live()).toMatch(/^transitGuide\.resumed /);
    click("beacon.stop");
    act(() => setVisibility("hidden"));
    await comeBack();
    expect(live()).toBe("beacon.stopped");
  });

  it("두 번째 승차까지 간 뒤 첫 승차를 다시 시작해도, 다시 도착하면 환승 도보가 또 이어진다", async () => {
    await toTransferWalk();
    click("fake-arrive");
    press("viewPrevLeg");
    expect(panelLine()?.textContent).toContain("route.transit.legWalkToNoDistance:상왕십리,4");
    press("viewPrevLeg");
    press("startThisLeg");
    await boardTrainAndTrack();
    await arrived();
    await tick(2700);
    expect(walk()).toBe("walk:상왕십리:null:");
  });
});

describe("구간 보기와 「이 구간 안내 시작」(E97 D3)", () => {
  it("도보도 한 구간으로 센다. 넘겨 본 도보 구간에서 시작하면 도보 안내가 열린다", async () => {
    stubFetch(() => [trackItem()]);
    start(TRANSFER);
    await screen.findByRole("button", { name: /selectTrain/ });
    press("viewNextLeg");
    expect(panelLine()?.textContent).toBe(
      "transitGuide.segmentPreview:3,2 route.transit.legWalkToNoDistance:상왕십리,4.",
    );
    expect(document.activeElement).toBe(panelLine());
    press("startThisLeg");
    expect(walk()).toBe("walk:상왕십리:null:");
  });

  it("도보 안내 중에도 앞뒤 구간을 보고, 고른 승차는 세션 사이를 두고 시작한다", async () => {
    stubFetch(() => [trackItem()]);
    start(PREWALK);
    expect(walk()).toBe("walk:천호:null:");
    press("viewNextLeg");
    expect(screen.getByTestId("walk").textContent).toContain("transitGuide.segmentPreview:2,2");
    press("startThisLeg");
    expect(walk()).toBeNull();
    // 여는 사이에는 고른 구간을 보인다. 승차 구간은 경로를 조회하지 않으므로 「경로를 찾는 중」이 아니다.
    const line = panelLine();
    const opening = line?.textContent ?? "";
    expect(opening).toContain("천호");
    expect(opening).not.toContain("directions.loading");
    expect(document.activeElement).toBe(line);
    await tick(500);
    expect(panelLine()?.textContent).toBe(opening);
    await tick(200);
    expect(panelLine()?.textContent).toContain("수도권 5호선");
    expect(live()).not.toContain("waitContextWalk");
    // 상태 문장은 통지와 같은 문장이라, 승차 대기에서 누른 것과 같이 차량 목록의 질문에 앉는다.
    expect(document.activeElement?.textContent).toBe("transitGuide.waitingLabel");
  });

  it("도보 안내 중에 다른 도보 구간을 고르면 여는 사이 경로를 찾는 중이라고 한다", async () => {
    stubFetch(() => [trackItem()]);
    start({ ...TRANSFER, legs: [{ mode: "walk", minutes: 6 }, ...TRANSFER.legs] });
    press("viewNextLeg");
    press("viewNextLeg");
    press("startThisLeg");
    expect(panelLine()?.textContent).toBe("directions.loading");
    expect(document.activeElement).toBe(panelLine());
    await tick(700);
    expect(walk()).toBe("walk:상왕십리:null:");
  });

  it("세션 사이에 「안내 종료」를 누르면 예약도 함께 사라진다", async () => {
    stubFetch(() => [trackItem()]);
    start(PREWALK);
    press("viewNextLeg");
    press("startThisLeg");
    click("beacon.stop");
    await tick(3000);
    expect(screen.getByRole("button", { name: "시작" })).toBeTruthy();
    expect(live()).toBe("beacon.stopped");
  });
});

describe("말미 도보", () => {
  async function toFinalWalk() {
    stubFetch(() => [ARRIVED]);
    start(TAIL, { dest: DEST });
    await boardTrainAndTrack();
    await arrived();
    await tick(2700);
    expect(walk()).not.toBeNull();
  }
  it("도착하면 도착을 말하고 안내가 끝나며 시작 버튼에 앉는다", async () => {
    await toFinalWalk();
    click("fake-arrive");
    expect(live()).toBe("guide.arrived");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "시작" }));
  });
  it("시작하지 못하면 멈춘 채 남는다. 저절로 다른 구간으로 가지 않는다", async () => {
    await toFinalWalk();
    click("fake-fail-start");
    await tick(5000);
    expect(walk()).not.toBeNull();
    click("beacon.stop");
    expect(walk()).toBeNull();
  });
});

describe("여기서 다시 길찾기(E78·E97 D7)", () => {
  const READY = { status: "ready", coords: { lat: 37.55, lng: 127.1 } };

  async function riding(reply: () => RouteReply) {
    const mock = stubFetch(() => [trackItem()], reply);
    start(SAME_STATION, { dest: DEST });
    await boardTrainAndTrack();
    await screen.findByRole("button", { name: "transitGuide.changeBoarding" });
    return mock;
  }
  const routeCalls = (mock: ReturnType<typeof stubFetch>) =>
    mock.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/api/route/transit"));

  it("아직 타지 않은 첫 대기에는 버튼이 없고, 목적지를 모르면 언제나 없다", async () => {
    stubFetch(() => [trackItem()]);
    start(SAME_STATION, { dest: DEST });
    await screen.findByRole("button", { name: /selectTrain/ });
    expect(has("recoveryStart")).toBe(false);
    cleanup();
    start(SAME_STATION);
    await boardTrainAndTrack();
    expect(has("recoveryStart")).toBe(false);
  });

  it("대기 화면에서 하차역을 골라 도착한 것도 탄 것이다. 다음 대기에서 그 구간의 역을 묻는다", async () => {
    stubFetch(() => [trackItem()]);
    start(SAME_STATION, { dest: DEST });
    fireEvent.click(await screen.findByRole("button", { name: "transitGuide.boardAlready" }));
    fireEvent.click(await screen.findByRole("button", { name: "왕십리" }));
    await arrived();
    await tick(2700);
    expect(live()).toContain("수도권 2호선");
    press("recoveryStart");
    expect(screen.getByRole("button", { name: "군자" })).toBeTruthy();
  });

  it("지하철은 지금 있는 역을 묻고, 그 역에서 새 경로로 갈아 끼운다", async () => {
    const mock = await riding(() => ({ ok: true, body: { result: { recommended: NEW_ROUTE, alternatives: [], totalCandidates: 1 } } }));
    press("recoveryStart");
    const prompt = screen.getByRole("heading", { name: "transitGuide.reboardStationPrompt" });
    expect(document.activeElement).toBe(prompt);
    expect(has("changeBoarding")).toBe(false);
    click("군자");
    expect(document.activeElement?.textContent).toBe("transitGuide.recoveryLoading");
    await waitFor(() => expect(live()).toContain("transitGuide.routeSwitched"));
    expect(routeCalls(mock)[0]).toContain("origin=37.55,127.1&dest=37.49,127.02");
    expect(locate).not.toHaveBeenCalled();
    expect(live()).toContain("수도권 2호선");
    expect(live()).not.toContain("transitGuide.started");
    await waitFor(() => expect(document.activeElement?.textContent).toBe("transitGuide.waitingLabel"));
  });

  describe("옛 브라우저(AbortSignal.any 없음)", () => {
    const any = Object.getOwnPropertyDescriptor(AbortSignal, "any");
    beforeEach(() => void Object.defineProperty(AbortSignal, "any", { configurable: true, value: undefined }));
    afterEach(() => {
      if (any) Object.defineProperty(AbortSignal, "any", any);
      else delete (AbortSignal as { any?: unknown }).any;
    });

    it("조회가 나가고 새 경로로 바뀐다", async () => {
      const mock = await riding(() => ({ ok: true, body: { result: { recommended: NEW_ROUTE, alternatives: [], totalCandidates: 1 } } }));
      press("recoveryStart");
      click("군자");
      await waitFor(() => expect(live()).toContain("transitGuide.routeSwitched"));
      expect(routeCalls(mock)).toHaveLength(1);
    });
  });

  it("조회가 15초 안에 끝나지 않으면 실패로 말한다", async () => {
    await riding(() => ({ ok: false }));
    const inner = globalThis.fetch;
    vi.stubGlobal("fetch", ((input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("/api/route/transit")
        ? new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))))
        : inner(input, init)) as typeof fetch);
    press("recoveryStart");
    click("군자");
    await tick(14_000);
    expect(document.activeElement?.textContent).toBe("transitGuide.recoveryLoading");
    await tick(1_500);
    expect(document.activeElement?.textContent).toBe("transitGuide.recoveryFailed");
  });

  it("목록에 없는 역을 찾는 칸의 이름은 명사구다. 검색 버튼이 「검색」을 붙인다", async () => {
    await riding(() => ({ ok: false }));
    press("recoveryStart");
    press("recoveryFindStation");
    expect(document.activeElement).toBe(screen.getByLabelText("transitGuide.recoveryStationField"));
    expect(screen.getByRole("button", { name: /searchField:transitGuide\.recoveryStationField/ })).toBeTruthy();
  });

  it("묻는 동안에는 폴이 멎고, 거두면 바로 다시 조회하며 상태 문장에 앉는다", async () => {
    const mock = await riding(() => ({ ok: false }));
    press("recoveryStart");
    await tick(100);
    const before = mock.mock.calls.length;
    await tick(90_000);
    expect(mock.mock.calls.length).toBe(before);
    press("reboardCancel");
    await waitFor(() => expect(mock.mock.calls.length).toBeGreaterThan(before));
    expect(document.activeElement).toBe(panelLine());
    expect(has("changeBoarding")).toBe(true);
  });

  it.each([
    ["조회 실패", { ok: false }, "recoveryFailed", true, false],
    ["경로 0건", { ok: true, body: { result: null } }, "recoveryNoRoute", false, true],
    [
      "안내할 수 있는 경로 0",
      {
        ok: true,
        body: { result: { recommended: { ...NEW_ROUTE, legs: [{ ...LEG2, lineName: "없는 노선", stops: [] }] }, alternatives: [], totalCandidates: 1 } },
      },
      "recoveryNoGuidable",
      false,
      true,
    ],
  ])("%s는 저마다의 문장과 다음 행동으로 끝난다", async (_n, reply, key, retry, walkOffered) => {
    await riding(() => reply as RouteReply);
    press("recoveryStart");
    click("군자");
    await waitFor(() => expect(document.activeElement?.textContent).toBe(`transitGuide.${key}`));
    expect(has("recoveryRetry")).toBe(retry);
    expect(has("recoveryWalk")).toBe(walkOffered);
  });

  it("「목적지까지 걸어가기」는 목적지 도보 안내를 연다", async () => {
    await riding(() => ({ ok: true, body: { result: null } }));
    press("recoveryStart");
    click("군자");
    await screen.findByRole("button", { name: "transitGuide.recoveryWalk" });
    press("recoveryWalk");
    expect(walk()).toBe("walk:강남:shortest:");
  });

  it("버스는 새로 측위하고, 실패하면 다시 시도할 때 또 새로 측위한다", async () => {
    const mock = stubFetch(() => [trackItem()], () => ({ ok: true, body: { result: null } }));
    const BUS = {
      mode: "bus" as const,
      lineName: "없는 버스",
      fromName: "가",
      toName: "나",
      stationCount: 3,
      minutes: 9,
      stops: [],
    };
    start({ summary: SUMMARY, routeKey: "b", legs: [BUS] } as TransitRoute, { dest: DEST });
    await screen.findByText("transitGuide.untrackable");
    locate.mockResolvedValueOnce({ status: "denied", reason: "timeout" }).mockResolvedValueOnce(READY);
    press("recoveryStart");
    await waitFor(() => expect(document.activeElement?.textContent).toBe("transitGuide.recoveryNoLocation"));
    expect(locate).toHaveBeenLastCalledWith({ force: true });
    press("recoveryRetry");
    await waitFor(() => expect(document.activeElement?.textContent).toBe("transitGuide.recoveryNoRoute"));
    expect(locate).toHaveBeenCalledTimes(2);
    expect(routeCalls(mock)).toHaveLength(1);
  });

  it("조회하는 사이 안내를 끝내면 늦은 응답은 버려진다", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const mock = await riding(() => ({ ok: false }));
    const inner = mock.getMockImplementation()!;
    mock.mockImplementation(async (input) => {
      if (String(input).includes("/api/route/transit")) {
        await gate;
        return {
          ok: true,
          json: async () => ({ result: { recommended: NEW_ROUTE, alternatives: [], totalCandidates: 1 } }),
        } as Response;
      }
      return inner(input);
    });
    press("recoveryStart");
    click("군자");
    click("beacon.stop");
    release();
    await tick(100);
    expect(screen.getByRole("button", { name: "시작" })).toBeTruthy();
    expect(live()).toBe("beacon.stopped");
  });

  it("도착 뒤 다시 길찾기를 누르면 자동 넘김이 멈춘다", async () => {
    stubFetch(() => [ARRIVED]);
    start(TRANSFER, { dest: DEST });
    await boardTrainAndTrack();
    await arrived();
    press("recoveryStart");
    expect(has("viewNextLeg")).toBe(false);
    expect(screen.getByRole("button", { name: "beacon.stop" })).toBeTruthy();
    await tick(8000);
    expect(walk()).toBeNull();
    expect(screen.getByRole("heading", { name: "transitGuide.reboardStationPrompt" })).toBeTruthy();
  });

  it("도착 화면에서 질문을 거두면 문장을 들을 시간 뒤 자동 넘김이 다시 걸린다", async () => {
    stubFetch(() => [ARRIVED]);
    start(TRANSFER, { dest: DEST });
    await boardTrainAndTrack();
    await arrived();
    press("recoveryStart");
    await tick(8000);
    press("reboardCancel");
    expect(document.activeElement).toBe(panelLine());
    await tick(2300);
    expect(walk()).toBeNull();
    await tick(400);
    expect(walk()).toBe("walk:상왕십리:null:");
  });

  it("도착 화면에서 조회가 실패해 결과 줄이 섰으면 넘기지 않는다", async () => {
    stubFetch(() => [ARRIVED], () => ({ ok: false }));
    start(TRANSFER, { dest: DEST });
    await boardTrainAndTrack();
    await arrived();
    press("recoveryStart");
    click("군자");
    await waitFor(() => expect(document.activeElement?.textContent).toBe("transitGuide.recoveryFailed"));
    await tick(8000);
    expect(walk()).toBeNull();
    expect(has("recoveryRetry")).toBe(true);
    expect(has("viewNextLeg")).toBe(true);
  });

  it("승차 중에 선 실패 줄은 그 뒤의 도착을 붙들지 않는다", async () => {
    let now = [trackItem()];
    stubFetch(() => now, () => ({ ok: false }));
    start(TRANSFER, { dest: DEST });
    await boardTrainAndTrack();
    press("recoveryStart");
    click("군자");
    await waitFor(() => expect(has("recoveryRetry")).toBe(true));
    now = [ARRIVED];
    await tick(90_000);
    await arrived();
    await tick(2700);
    expect(walk()).toBe("walk:상왕십리:null:");
  });
});

describe("저절로 넘어갈 때의 포커스(E97)", () => {
  it("「다음 구간 보기」에 있던 포커스는 마지막 구간으로 넘어가며 버튼이 사라지면 상태 문장으로 간다", async () => {
    stubFetch(() => [ARRIVED]);
    start(SAME_STATION);
    await boardTrainAndTrack();
    await arrived();
    const next = screen.getByRole("button", { name: "transitGuide.viewNextLeg" });
    next.focus();
    await tick(2700);
    expect(live()).toContain("수도권 2호선");
    expect(next.isConnected).toBe(false);
    expect(document.activeElement).toBe(panelLine());
  });

  it("남아 있는 버튼 위의 포커스는 옮기지 않는다", async () => {
    stubFetch(() => [ARRIVED]);
    start(SAME_STATION, { dest: DEST });
    await boardTrainAndTrack();
    await arrived();
    const stopButton = screen.getByRole("button", { name: "beacon.stop" });
    stopButton.focus();
    await tick(2700);
    expect(live()).toContain("수도권 2호선");
    expect(document.activeElement).toBe(stopButton);
  });

  it("도착한 뒤 다음 구간을 넘겨 보던 중 넘어가도 포커스를 잃지 않는다", async () => {
    stubFetch(() => [ARRIVED]);
    start(SAME_STATION);
    await boardTrainAndTrack();
    await arrived();
    press("viewNextLeg");
    expect(has("startThisLeg")).toBe(true);
    await tick(2700);
    expect(has("startThisLeg")).toBe(false);
    expect(document.activeElement).toBe(panelLine());
  });
});

describe("복합 경로 안의 다시 길찾기(E97 D7)", () => {
  const ALIGHT = { name: "왕십리역", roman: null, coord: { lat: 37.56, lng: 127.1 } };
  const FINAL = { name: "성수공원", roman: null, coord: { lat: 37.54, lng: 127.04 } };
  const startOutside = vi.fn();
  const onRideCompleted = vi.fn();
  function JourneyHost({ startAt }: Pick<TransitPanelJourney, "startAt">) {
    const trip = useGuideTrip(() => ({
      route: buildTransitGuideRoute(ONE)!,
      journey: { boardLabel: "", taxiInMinutes: null, egressLabel: "왕십리역 3번출구", taxiOutMinutes: 8 },
      shape: { startsWithTaxi: false, alightDesignated: true, hasEgressWalk: true },
      transitEnd: ALIGHT,
      finalDest: FINAL,
      accessible: false,
      lastRide: null,
    }));
    return (
      <TransitGuidePanelHost
        route={ONE}
        triggerLabel="시작"
        walkAccessible={false}
        autoStart
        journey={{ trip, startAt, startOutside, onRideCompleted }}
      />
    );
  }
  async function riding(reply: () => RouteReply) {
    startOutside.mockReset();
    onRideCompleted.mockReset();
    const mock = stubFetch(() => [trackItem()], reply);
    render(<JourneyHost startAt={null} />);
    await boardTrainAndTrack();
    press("recoveryStart");
    return () => mock.mock.calls.map(([u]) => String(u)).filter((u) => u.includes("/api/route/transit"));
  }

  it("다른 단계에서 이 승차를 골라 시작했으면 차량 목록의 질문에, 저절로 이어졌으면 상태 문장에 앉는다", async () => {
    stubFetch(() => [trackItem()]);
    render(<JourneyHost startAt={{ segment: { kind: "ride", leg: 0 }, from: 2 }} />);
    await waitFor(() => expect(document.activeElement?.textContent).toBe("transitGuide.waitingLabel"));
    cleanup();
    __resetGuideSessionStoreForTest();
    render(<JourneyHost startAt={null} />);
    await waitFor(() => expect(document.activeElement).toBe(panelLine()));
  });

  it("어디까지 찾을지 먼저 묻는다. 하차 역까지 0건이면 걸어가기를 권하지 않는다", async () => {
    const calls = await riding(() => ({ ok: true, body: { result: null } }));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "transitGuide.recoveryAskGoal" }));
    press("recoveryGoal:왕십리역");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "transitGuide.reboardStationPrompt" }));
    click("군자");
    await waitFor(() => expect(document.activeElement?.textContent).toBe("transitGuide.recoveryNoRoute"));
    expect(calls()[0]).toContain("dest=37.56,127.1");
    expect(has("recoveryWalk")).toBe(false);
  });

  it("목적지까지 다시 찾으면 뒤쪽 출구 도보와 자동차는 이 여행의 구간이 아니다", async () => {
    const calls = await riding(() => ({
      ok: true,
      body: { result: { recommended: NEW_ROUTE, alternatives: [], totalCandidates: 1 } },
    }));
    press("recoveryGoal:성수공원");
    click("군자");
    await waitFor(() => expect(live()).toContain("transitGuide.routeSwitched"));
    expect(calls()[0]).toContain("dest=37.54,127.04");
    // 새 경로는 승차 하나라 앞뒤로 볼 구간이 없다.
    expect(has("viewNextLeg")).toBe(false);
    expect(has("viewPrevLeg")).toBe(false);
  });
});
