// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import ko from "../../../messages/ko.json";
import type { TransitRoute } from "@/lib/types";
import { __resetGuideSessionStoreForTest, hasActiveGuideSession } from "@/lib/guide-session-store";

/**
 * 실물 `DistanceBeacon`(+`useRouteGuide`)과 엮은 도보 구간(E97 D4·D8). 목 비콘 스위트는 도보 세션의 권한 거부와 통지 순서를 재현하지
 * 못한다 — 여기서는 실물 도보 세션이 도는 채로 권한 거부와 구간 넘김을 넣는다.
 */
const locate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/geolocation", async (original) => ({
  ...(await original<typeof import("@/lib/geolocation")>()),
  awaitGeolocation: locate,
}));
vi.mock("../SurroundingsScene", () => ({ SurroundingsScene: () => null }));

import { TransitGuidePanelHost } from "./live-region-host";

const stop = (name: string, lat: number) => ({ name, stationId: name, lat, lng: 127.1 });
const RIDE = {
  mode: "subway" as const,
  lineName: "수도권 5호선",
  fromName: "천호",
  toName: "왕십리",
  stationCount: 2,
  minutes: 9,
  serviceWayCode: 2 as const,
  stops: [stop("천호", 37.53), stop("군자", 37.55), stop("왕십리", 37.56)],
};
const SUMMARY = { totalMinutes: 20, fare: 1550, transfers: 0, walkMinutes: 7 };
const TAIL: TransitRoute = { summary: SUMMARY, routeKey: "t", legs: [RIDE, { mode: "walk", minutes: 7 }] };
const PREWALK: TransitRoute = { summary: SUMMARY, routeKey: "p", legs: [{ mode: "walk", minutes: 6 }, RIDE] };
const g = ko.transitGuide;

const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const live = () => screen.getAllByRole("status")[0].textContent ?? "";
const button = (name: string) => screen.getByRole("button", { name });
const watch = () => vi.mocked(navigator.geolocation.watchPosition);
let denyOnWatch = false;
let walkRoute: unknown = null;

/** 도보 경로가 목적지(경도 127.1 위) 바로 앞에서 끝나 말할 배치가 없는 응답. */
const tooClose = (from: number, to: number) => ({
  distanceMeters: 60,
  durationSeconds: 50,
  steps: [{ description: "직진 60m 이동", pathCoords: [{ lat: from, lng: 127.1 }, { lat: to, lng: 127.1 }] }],
  finalApproach: { offsetMeters: 4, bearingUnavailable: "tooClose" },
});
/** `from`에서 `to`까지 1초에 4m씩 걷는다. */
async function walk(from: number, to: number) {
  const step = (Math.sign(to - from) * 4) / 111_000;
  for (let i = 0; i <= Math.ceil((to - from) / step); i++) {
    const onFix = watch().mock.calls.at(-1)![0];
    const latitude = Math.abs(i * step) > Math.abs(to - from) ? to : from + i * step;
    act(() =>
      onFix({
        timestamp: Date.now(),
        coords: { latitude, longitude: 127.1, accuracy: 5, speed: 4, heading: 0, altitude: null, altitudeAccuracy: null },
      } as GeolocationPosition),
    );
    await tick(1000);
  }
}

function start(route: TransitRoute) {
  render(
    <NextIntlClientProvider locale="ko" messages={ko}>
      <TransitGuidePanelHost
        route={route}
        triggerLabel="시작"
        walkAccessible={false}
        dest={{ lat: 37.561, lng: 127.11, name: "성수공원", roman: null }}
      />
    </NextIntlClientProvider>,
  );
  fireEvent.click(button("시작"));
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  __resetGuideSessionStoreForTest();
  denyOnWatch = false;
  walkRoute = null;
  locate.mockReset().mockResolvedValue({ status: "ready", coords: { lat: 37.5, lng: 127.1 } });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition: vi.fn((_ok: unknown, err: (e: unknown) => void) => {
        if (denyOnWatch) queueMicrotask(() => err({ code: 1, PERMISSION_DENIED: 1 }));
        return 1;
      }),
      clearWatch: vi.fn(),
      getCurrentPosition: vi.fn(),
    },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => ({
      ok: true,
      json: async () =>
        String(input).includes("/api/transit/track")
          ? { mode: "subway", status: "empty", rawCount: 0, items: [] }
          : { result: String(input).includes("/api/route/walk") ? walkRoute : null },
    })),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** 하차역 도착을 직접 고른다 — 열차를 고르지 않고도 도착 국면에 닿는 길이다. */
async function declareArrival() {
  fireEvent.click(await screen.findByRole("button", { name: g.boardAlready }));
  fireEvent.click(await screen.findByRole("button", { name: "왕십리" }));
  await waitFor(() => expect(live()).toContain("왕십리"));
}

describe("실물 도보 안내와 이어진 구간(E97)", () => {
  it("위치 권한 없이 말미 도보로 넘어가면 거부를 말하고 멈춘 채 남는다. 되풀이해 시작하지 않는다", async () => {
    start(TAIL);
    await declareArrival();
    locate.mockResolvedValue({ status: "denied" });
    denyOnWatch = true;
    await tick(2600);
    await waitFor(() => expect(live()).toContain(ko.beacon.denied));
    const tries = watch().mock.calls.length + locate.mock.calls.length;
    await tick(30_000);
    expect(watch().mock.calls.length + locate.mock.calls.length).toBe(tries);
    expect(document.activeElement).not.toBe(document.body);
    // 다시 시작하거나 끝낼 수 있다.
    expect(button(g.walkHandoffStart)).toBeTruthy();
    fireEvent.click(button(ko.beacon.stop));
    expect(button("시작")).toBeTruthy();
  });

  it("도착 뒤 말미 도보가 저절로 시작되면 커서가 그 안내로 간다", async () => {
    start(TAIL);
    await declareArrival();
    await tick(2600);
    await waitFor(() => expect(watch()).toHaveBeenCalled());
    await waitFor(() => expect(document.activeElement).toBe(button(ko.beacon.stop)));
    expect(hasActiveGuideSession()).toBe(true);
  });

  it("정보 줄에 앉아 있을 때 위치 권한이 끊겨 승차 대기로 옮겨 가도 포커스를 잃지 않는다", async () => {
    start(PREWALK);
    await waitFor(() => expect(watch()).toHaveBeenCalledTimes(1));
    await tick(100);
    fireEvent.click(button(g.viewNextLeg));
    fireEvent.click(button(g.viewPrevLeg));
    const line = document.activeElement!;
    expect(line.hasAttribute("data-guide-line")).toBe(true);
    const onError = watch().mock.calls[0][1]!;
    act(() => onError({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError));
    await tick(100);
    expect(line.isConnected).toBe(false);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("도보를 여는 문장을 들을 시간을 두고 도보 안내의 첫 문장을 낸다", async () => {
    start(PREWALK);
    const opening = "승차역 천호까지 도보 6분";
    await waitFor(() => expect(watch()).toHaveBeenCalledTimes(1));
    await tick(2000);
    expect(live()).toContain(opening);
    await tick(700);
    expect(live()).not.toContain(opening);
    expect(live()).not.toBe("");
  });

  it("그 사이 다른 구간으로 옮기면 미뤄 둔 도보 문장은 나오지 않는다", async () => {
    start(PREWALK);
    await waitFor(() => expect(watch()).toHaveBeenCalledTimes(1));
    await tick(500);
    fireEvent.click(button(g.viewNextLeg));
    fireEvent.click(button(g.startThisLeg));
    await tick(700);
    await waitFor(() => expect(live()).toContain("수도권 5호선"));
    await tick(3000);
    expect(live()).toContain("수도권 5호선");
  });

  it("도보 경로가 승차역 바로 앞에서 끝나도 15m 안에서 도착해 승차 대기로 넘어간다", async () => {
    walkRoute = tooClose(37.5294, 37.52996);
    locate.mockResolvedValue({ status: "ready", coords: { lat: 37.5294, lng: 127.1 } });
    start(PREWALK);
    await waitFor(() => expect(watch()).toHaveBeenCalledTimes(1));
    await tick(3000);
    await walk(37.5294, 37.52998);
    await screen.findByRole("button", { name: g.boardAlready });
    expect(live()).toContain("승차역 천호에 도착했습니다");
    expect(document.activeElement).not.toBe(document.body);
  });

  it("뒤에 구간이 없는 말미 도보는 종전대로 직선 안내로 넘어간다", async () => {
    walkRoute = tooClose(37.5604, 37.56096);
    locate.mockResolvedValue({ status: "ready", coords: { lat: 37.5604, lng: 127.1 } });
    start(TAIL);
    await declareArrival();
    await tick(5000);
    await waitFor(() => expect(watch()).toHaveBeenCalled());
    await walk(37.5604, 37.56098);
    expect(document.body.textContent).toContain(ko.guide.degradedNoteHandoff);
    expect(button(ko.beacon.stop)).toBeTruthy();
  });

  it("승차 전 도보에서 다음 구간을 보다가 돌아와도 도보 안내는 끊기지 않고, 고르면 승차로 갈아탄다", async () => {
    start(PREWALK);
    await waitFor(() => expect(watch()).toHaveBeenCalledTimes(1));
    fireEvent.click(button(g.viewNextLeg));
    expect(document.activeElement?.textContent).toContain("수도권 5호선");
    fireEvent.click(button(g.viewPrevLeg));
    expect(document.activeElement).not.toBe(document.body);
    expect(vi.mocked(navigator.geolocation.clearWatch)).not.toHaveBeenCalled();
    fireEvent.click(button(g.viewNextLeg));
    fireEvent.click(button(g.startThisLeg));
    expect(document.activeElement?.textContent).toBe("지하철 수도권 5호선, 천호에서 왕십리까지");
    await tick(700);
    await screen.findByRole("button", { name: g.boardAlready });
    expect(vi.mocked(navigator.geolocation.clearWatch)).toHaveBeenCalled();
    expect(document.activeElement?.textContent).toBe(g.waitingLabel);
  });
});
