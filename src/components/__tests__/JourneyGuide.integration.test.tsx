// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import ko from "../../../messages/ko.json";
import type { EgressOption, JourneyVariant } from "@/lib/types";
import { __resetGuideSessionStoreForTest, claimGuideSession, hasActiveGuideSession } from "@/lib/guide-session-store";

/**
 * 실물 `DistanceBeacon`(+`useRouteGuide`)과 엮은 여정 통합 테스트(E70-f 리뷰 B1·M2·M3). 목 패널 스위트는 단계 세션의 저장소
 * claim·`onSessionEnd` 순서를 재현하지 못해 무한 재귀를 놓쳤다 — 여기서는 실물 세션이 도는 채로 버튼·외부 시작·권한 거부를 넣는다.
 */
vi.mock("@/lib/geolocation", () => ({
  awaitGeolocation: vi.fn(async () => ({ status: "ready" as const, coords: { lat: 37.55, lng: 126.95 } })),
  getGeolocationSnapshot: () => ({ status: "idle" as const }),
}));
vi.mock("../TransitGuidePanel", () => ({
  TransitGuidePanel: () => <div data-testid="transit" />,
}));
vi.mock("../SurroundingsScene", () => ({ SurroundingsScene: () => null }));

import { awaitGeolocation } from "@/lib/geolocation";
import { JourneyGuide } from "../JourneyGuide";

const exit: EgressOption = {
  kind: "exit",
  label: "3",
  placeName: "역곡역 3번출구",
  coord: { lat: 37.4851, lng: 126.8115 },
  taxiOut: { durationSeconds: 600, taxiFare: 6000 } as EgressOption["taxiOut"],
};
const variant = {
  kind: "designated",
  boardStation: { name: "아현", coord: { lat: 37.5577, lng: 126.9562 } },
  alightStation: { name: "역곡", coord: { lat: 37.485, lng: 126.811 } },
  taxiIn: { durationSeconds: 480, taxiFare: 7800 },
  transit: { routeKey: "r", legs: [{ mode: "subway", fromName: "아현", toName: "역곡", lineName: "수도권 1호선", minutes: 24 }] },
  totals: { minutes: 50, taxiFare: 13800, transitFare: 1550 },
} as unknown as JourneyVariant;

const plan = { variant, egress: exit, alightDesignated: true, dest: { lat: 37.5, lng: 126.78 }, destLabel: "부천시청", destRoman: null };
let watchError: ((e: unknown) => void) | null = null;
const onFinished = vi.fn();

function renderGuide(announce: (text: string) => void = () => {}) {
  return render(
    <NextIntlClientProvider locale="ko" messages={ko}>
      <JourneyGuide plan={plan} announce={announce} onFinished={onFinished} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  __resetGuideSessionStoreForTest();
  onFinished.mockReset();
  watchError = null;
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition: vi.fn((_ok: unknown, err: (e: unknown) => void) => {
        watchError = err;
        return 1;
      }),
      clearWatch: vi.fn(),
      getCurrentPosition: vi.fn(),
    },
  });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ result: null }) })));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 택시 단계 세션이 실제로 추적 중이 될 때까지. */
async function taxiTracking() {
  // 사이 상태 시트에도 「안내 종료」가 있어 버튼 이름으로는 가를 수 없다 — 실제 위치 구독이 섰는지로 본다.
  await waitFor(() => expect(navigator.geolocation.watchPosition).toHaveBeenCalledTimes(1), { timeout: 3000 });
  expect(screen.getByRole("button", { name: ko.transitGuide.viewNextLeg })).toBeTruthy();
}

describe("JourneyGuide × 실물 DistanceBeacon", () => {
  it("택시 추적 중 다음 구간을 골라 시작하면 재귀 없이 준비 중으로 넘어가고 그 단계가 선다(리뷰 B1)", async () => {
    renderGuide();
    await taxiTracking();
    fireEvent.click(screen.getByRole("button", { name: ko.transitGuide.viewNextLeg }));
    fireEvent.click(screen.getByRole("button", { name: ko.transitGuide.startThisLeg }));
    expect(screen.getByText(ko.directions.loading)).toBeTruthy();
    expect(onFinished).not.toHaveBeenCalled();
    // 측위 스냅숏이 없으면 접근 도보를 시작한다 — 실물 도보 패널이 두 번째 위치 구독을 연다.
    await waitFor(() => expect(navigator.geolocation.watchPosition).toHaveBeenCalledTimes(2), { timeout: 3000 });
    const stop = screen.getByRole("button", { name: ko.beacon.stop });
    await waitFor(() => expect(document.activeElement).toBe(stop));
  });

  it("자동차 안내 중에 승차 구간을 고르면 여는 사이 그 구간을 보인다", async () => {
    renderGuide();
    await taxiTracking();
    fireEvent.click(screen.getByRole("button", { name: ko.transitGuide.viewNextLeg }));
    fireEvent.click(screen.getByRole("button", { name: ko.transitGuide.viewNextLeg }));
    fireEvent.click(screen.getByRole("button", { name: ko.transitGuide.startThisLeg }));
    expect(screen.queryByText(ko.directions.loading)).toBeNull();
    expect(document.activeElement?.textContent).toMatch(/에서 .*까지$/);
    await screen.findByTestId("transit", {}, { timeout: 3000 });
  });

  it("다른 구간을 보는 동안에도 자동차 안내는 돌고, 되짚어 오면 안내로 돌아온다", async () => {
    renderGuide();
    await taxiTracking();
    fireEvent.click(screen.getByRole("button", { name: ko.transitGuide.viewNextLeg }));
    expect(document.activeElement?.textContent).toBe("5구간 중 2번째 구간 미리보기. 아현역까지 도보.");
    expect(screen.queryByRole("button", { name: ko.guide.progressButton })).toBeNull();
    const names = screen.getAllByRole("button").map((button) => button.textContent);
    expect(names.slice(-3)).toEqual([ko.transitGuide.viewPrevLeg, ko.transitGuide.viewNextLeg, ko.beacon.stop]);
    expect(navigator.geolocation.clearWatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: ko.transitGuide.viewPrevLeg }));
    expect(screen.getByRole("button", { name: ko.guide.progressButton })).toBeTruthy();
    // 안내의 첫 정보 줄에 앉는다(여기서는 경로를 못 받아 강등 사유 줄이다).
    expect(document.activeElement?.hasAttribute("data-guide-line")).toBe(true);
  });

  it("자동차는 역 앞을 지나치는 동안에는 도착이 아니고, 부근에 서면 도착해 다음 구간으로 넘어간다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const [from, station, lng] = [37.555, 37.5577, 126.9562];
    const path = [{ lat: from, lng }, { lat: station, lng }];
    vi.mocked(awaitGeolocation).mockResolvedValue({ status: "ready", coords: path[0] } as never);
    vi.mocked(fetch).mockImplementation(
      async (input) =>
        ({
          ok: true,
          json: async () =>
            String(input).includes("/api/route/car")
              ? {
                  distanceMeters: 300,
                  durationSeconds: 60,
                  provider: "tmap",
                  guides: [{ name: "", guidance: "300m 이동", distanceMeters: 300, durationSeconds: 60, pathCoords: path }],
                  terminalCoord: path[1],
                }
              : { result: null },
        }) as Response,
    );
    const said: string[] = [];
    renderGuide((text) => said.push(text));
    await taxiTracking();
    const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    const drive = async (latitude: number, speed: number) => {
      const onFix = vi.mocked(navigator.geolocation.watchPosition).mock.calls[0][0];
      act(() =>
        onFix({ timestamp: Date.now(), coords: { latitude, longitude: lng, accuracy: 5, speed, heading: 0 } } as GeolocationPosition),
      );
      await tick(1000);
    };
    await tick(1000);
    // 초속 10m로 역 앞(0m)을 지나 30m 더 간다.
    const beyond = station + 30 / 111_000;
    for (let lat = from; lat < beyond; lat += 10 / 111_000) await drive(lat, 10);
    const arrived = "아현역에 도착했습니다.";
    expect(said.some((text) => text.includes(arrived))).toBe(false);
    for (let i = 0; i < 4 && !said.includes(arrived); i++) await drive(beyond, 0);
    expect(said).toContain(arrived);
    await tick(4000);
    expect(navigator.geolocation.watchPosition).toHaveBeenCalledTimes(2);
  });

  it("단계 세션이 도는 중 다른 안내가 시작되면 여정이 끝난다(리뷰 M3)", async () => {
    renderGuide();
    await taxiTracking();
    act(() => claimGuideSession(() => {}));
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(hasActiveGuideSession()).toBe(true); // 그 다른 세션이 주인이다
  });

  it("첫 fix 전 권한 거부는 시작 실패 → 실패 시트(리뷰 M2)", async () => {
    renderGuide();
    await taxiTracking();
    act(() => watchError?.({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }));
    await waitFor(() => expect(screen.getByText(ko.journey.taxiOutFailed)).toBeTruthy());
    expect(screen.getByRole("button", { name: ko.guide.rerouteButton })).toBeTruthy();
  });
});
