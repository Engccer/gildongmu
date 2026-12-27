// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Place } from "@/lib/types";
import messages from "../../../messages/ko.json";

/**
 * 섹션 동적 순서 계약(E11 spec 2026-08-12 §2·§3.2 + E64):
 * 성공 앞·비성공 뒤, 도보·대중교통 둘 다 성공이면 빠른 쪽 최상단(대중교통이 없으면 도보 30분 이하 최상단),
 * 걸어서 15분 이하면 대중교통이 더 빨라도 도보 최상단(위원장 판정 2026-12-28), settled 후 순서 불변. 포커스는 맨 위 섹션 heading.
 */

vi.mock("@/lib/geolocation", () => ({
  // DirectionsView가 `useGeolocation`으로 스토어를 구독한다(stale-origin) — 구독 두 함수도 함께 준다.
  subscribeGeolocation: () => () => {},
  getGeolocationServerSnapshot: () => ({ status: "idle" as const }),
  awaitGeolocation: vi.fn(async () => ({ status: "error" as const })),
  getGeolocationSnapshot: ((snapshot) => () => snapshot)({ status: "idle" as const }),
}));
vi.mock("../VoiceRecordButton", () => ({ VoiceRecordButton: () => null }));
vi.mock("../WalkRouteBriefing", () => ({
  WalkRouteResult: () => <p>도보 구간 상세</p>,
}));
vi.mock("../TransitRouteBriefing", () => ({ TransitRouteResult: () => null }));
vi.mock("../CarRouteBriefing", () => ({ CarRouteResult: () => null }));

import { DirectionsView } from "../DirectionsView";

const gangnam: Place = {
  id: "p-gangnam",
  name: "강남역",
  category: "지하철역",
  address: "서울 강남구 역삼동 858",
  roadAddress: "서울 강남구 강남대로 396",
  lat: 37.497,
  lng: 127.027,
};

const walkLines = (distanceMeters: number, minutes: number) => ({
  lines: [
    {
      kind: "shortest",
      route: { distanceMeters, durationSeconds: minutes * 60, steps: [{ description: `직진 ${distanceMeters}m 이동` }] },
    },
  ],
});
const WALK_SHORT = walkLines(900, 20);
const WALK_LONG = walkLines(2500, 35);
const transitOk = (totalMinutes: number) => ({
  result: {
    recommended: {
      summary: { totalMinutes, fare: 1550, transfers: 0, walkMinutes: 6 },
      legs: [{ mode: "walk", minutes: 6 }],
      routeKey: "p0",
    },
    alternatives: [],
    totalCandidates: 1,
  },
});
const TRANSIT_OK = transitOk(30);

/** walk는 호출 차수별 응답 배열(재조회의 응답 전환용) */
function stubFetch(opts: { walks: Array<object | "error">; transit: object | "error" }) {
  let walkCall = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/places")) {
        return {
          ok: true,
          json: async () => ({ places: [gangnam], provider: "kakao-local", query: "q" }),
        } as Response;
      }
      if (url.startsWith("/api/address/search")) {
        return { ok: true, json: async () => ({ addresses: [] }) } as Response;
      }
      if (url.startsWith("/api/route/walk")) {
        const body = opts.walks[Math.min(walkCall++, opts.walks.length - 1)];
        if (body === "error") return { ok: false, json: async () => ({}) } as Response;
        return { ok: true, json: async () => body } as Response;
      }
      if (url.startsWith("/api/transit/track")) {
        return { ok: false, json: async () => ({}) } as Response;
      }
      if (url.startsWith("/api/route/transit")) {
        if (opts.transit === "error") return { ok: false, json: async () => ({}) } as Response;
        return { ok: true, json: async () => opts.transit } as Response;
      }
      throw new Error(`unexpected fetch: ${url}`);
    }),
  );
}

/** DistanceBeacon·TransitGuidePanel은 측위 미지원 환경에서 렌더를 접는다 */
function stubGeolocationApi() {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { watchPosition: vi.fn(() => 1), clearWatch: vi.fn(), getCurrentPosition: vi.fn() },
  });
}

async function queryRoutes() {
  stubGeolocationApi();
  render(
    <NextIntlClientProvider locale="ko" messages={messages}>
      <DirectionsView canShowWalk canShowTransit canBriefCarRoute={false} onBack={() => {}} />
    </NextIntlClientProvider>,
  );
  // 후보 확정 흐름은 기존 스위트 관례(포커스 전진 → activeElement 클릭).
  fireEvent.change(screen.getByLabelText("출발지"), { target: { value: "강남" } });
  fireEvent.click(screen.getByRole("button", { name: "출발지 검색" }));
  await waitFor(() => {
    expect(document.activeElement?.textContent).toContain("강남역,");
  });
  fireEvent.click(document.activeElement as HTMLElement);

  fireEvent.change(screen.getByLabelText("도착지"), { target: { value: "강남" } });
  fireEvent.click(screen.getByRole("button", { name: "도착지 검색" }));
  await waitFor(() => {
    expect(document.activeElement?.textContent).toContain("강남역,");
  });
  fireEvent.click(document.activeElement as HTMLElement);

  fireEvent.click(screen.getByRole("button", { name: "경로 조회" }));
  await waitFor(() => {
    expect(
      screen.queryByText(/경로 안내가 준비되었습니다/) ??
        screen.queryByText("경로를 찾지 못했습니다."),
    ).not.toBeNull();
  });
}

/** 수단 heading(h3) 텍스트를 문서 순서로 수집 */
function modeHeadings(): string[] {
  return screen
    .getAllByRole("heading", { level: 3 })
    .map((h) => h.textContent ?? "")
    .filter((tx) => ["대중교통", "자동차", "도보"].includes(tx));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("길찾기 섹션 동적 순서(E11 spec §2 + E64)", () => {
  it("도보가 대중교통보다 빠르면 도보가 최상단이고 포커스도 도보 heading이다", async () => {
    stubFetch({ walks: [WALK_SHORT], transit: TRANSIT_OK });
    await queryRoutes();
    expect(modeHeadings()).toEqual(["도보", "대중교통"]);
    await waitFor(() => {
      expect(document.activeElement?.textContent).toBe("도보");
    });
  });

  it("대중교통 실패 시 장거리 도보는 제자리, 실패한 대중교통은 최하단(첫 성공 포커스는 도보)", async () => {
    stubFetch({ walks: [WALK_LONG], transit: "error" });
    await queryRoutes();
    expect(modeHeadings()).toEqual(["도보", "대중교통"]);
    await waitFor(() => {
      expect(document.activeElement?.textContent).toBe("도보");
    });
  });

  it("대중교통이 도보보다 빠르면 기본 순서(대중교통 최상단, 포커스도 대중교통)", async () => {
    stubFetch({ walks: [WALK_LONG], transit: TRANSIT_OK });
    await queryRoutes();
    expect(modeHeadings()).toEqual(["대중교통", "도보"]);
    await waitFor(() => {
      expect(document.activeElement?.textContent).toBe("대중교통");
    });
  });

  it("30분 이하 도보라도 대중교통이 더 빠르면 대중교통이 최상단이다", async () => {
    stubFetch({ walks: [WALK_SHORT], transit: transitOk(15) });
    await queryRoutes();
    expect(modeHeadings()).toEqual(["대중교통", "도보"]);
  });

  it("걸어서 15분 이하면 대중교통이 더 빨라도 도보가 최상단이고 포커스도 도보 heading이다", async () => {
    stubFetch({ walks: [walkLines(900, 15)], transit: transitOk(8) });
    await queryRoutes();
    expect(modeHeadings()).toEqual(["도보", "대중교통"]);
    await waitFor(() => {
      expect(document.activeElement?.textContent).toBe("도보");
    });
  });

  it("걸어서 16분이면 더 빠른 대중교통이 최상단이고 포커스도 대중교통 heading이다", async () => {
    stubFetch({ walks: [walkLines(1000, 16)], transit: transitOk(8) });
    await queryRoutes();
    expect(modeHeadings()).toEqual(["대중교통", "도보"]);
    await waitFor(() => {
      expect(document.activeElement?.textContent).toBe("대중교통");
    });
  });

  it("30분 넘는 도보라도 대중교통보다 빠르면 도보가 최상단이다", async () => {
    stubFetch({ walks: [WALK_LONG], transit: transitOk(50) });
    await queryRoutes();
    expect(modeHeadings()).toEqual(["도보", "대중교통"]);
    await waitFor(() => {
      expect(document.activeElement?.textContent).toBe("도보");
    });
  });

});
