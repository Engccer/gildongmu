// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { TransitRoute } from "@/lib/types";

/**
 * 구간 보기(A93·E97 D3)와 도착 국면의 재관측(A93 D7). 순수 계산은 공유 fixture(`guide-segments-cases.json`)가, 자동 넘김과 도보
 * 구간의 배선은 `TransitGuidePanel.segments.test.tsx`가 본다.
 */
vi.mock("next-intl", async () => (await import("./stable-intl-mock")).stableIntlMock("ko"));

import { useGuideTrip } from "@/hooks/useGuideTrip";
import { buildTransitGuideRoute } from "@/lib/transit-guide";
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
const LEG2 = {
  mode: "subway" as const,
  lineName: "수도권 2호선",
  fromName: "왕십리",
  toName: "강남",
  stationCount: 9,
  minutes: 20,
  serviceWayCode: 2 as const,
  stops: [stop("왕십리", 37.56), stop("성수", 37.54), stop("강남", 37.49)],
};
const SUMMARY = { totalMinutes: 40, fare: 1550, transfers: 1, walkMinutes: 6 };
const TWO: TransitRoute = {
  summary: SUMMARY,
  routeKey: "p0",
  legs: [LEG1, { mode: "walk", minutes: 4 }, LEG2],
};
const ONE: TransitRoute = { summary: SUMMARY, routeKey: "p1", legs: [LEG1] };
const WITH_TAIL_WALK: TransitRoute = { ...TWO, legs: [...TWO.legs, { mode: "walk", minutes: 7 }] };
const DEST = { lat: 37.49, lng: 127.02, name: "강남" };
const DEST_PLACE = { name: "강남", coord: { lat: 37.49, lng: 127.02 } };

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

/** 하차역(5호선 왕십리) 폴의 응답을 회차별로 갈아 끼운다. 그 밖의 조회는 기본 열차 하나다. */
function stubFetch(alight: (poll: number) => Record<string, unknown>[] = () => [trackItem()]) {
  let polls = 0;
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const atAlight = url.includes("station=" + enc("왕십리")) && url.includes("line=" + enc("수도권 5호선"));
    if (atAlight) polls += 1;
    const items = atAlight ? alight(polls) : [trackItem()];
    return {
      ok: true,
      json: async () => ({ mode: "subway", status: "ok", rawCount: items.length, items }),
    } as Response;
  });
  vi.stubGlobal("fetch", mock);
  return { mock, alightPolls: () => polls };
}

/** [이미 탔어요] 식별 잠금으로 riding에 들어간다(`TransitGuidePanel.test.tsx` 같은 이름 헬퍼와 같은 경로). */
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

function JourneyHost({ startOutside, onStopped }: { startOutside: (i: number) => void; onStopped: () => void }) {
  const trip = useGuideTrip(() => ({
    route: buildTransitGuideRoute(ONE)!,
    journey: { boardLabel: "", taxiInMinutes: null, egressLabel: "왕십리역 3번출구", taxiOutMinutes: 8 },
    shape: { startsWithTaxi: false, alightDesignated: true, hasEgressWalk: true },
    transitEnd: { name: "왕십리역", coord: { lat: 37.56, lng: 127.1 } },
    finalDest: DEST_PLACE,
    accessible: false,
    lastRide: null,
  }));
  return (
    <TransitGuidePanelHost
      route={ONE}
      triggerLabel="시작"
      walkAccessible={false}
      autoStart
      journey={{ trip, startAt: null, startOutside, onRideCompleted: () => {} }}
      onStopped={onStopped}
    />
  );
}

function start(route: TransitRoute, props: Partial<React.ComponentProps<typeof TransitGuidePanelHost>> = {}) {
  render(<TransitGuidePanelHost route={route} triggerLabel="시작" walkAccessible={false} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "시작" }));
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name: `transitGuide.${name}` }));
const has = (name: string) => screen.queryByRole("button", { name: `transitGuide.${name}` }) !== null;
const live = () => screen.getAllByRole("status")[0].textContent ?? "";
const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const panelLine = () => document.querySelector<HTMLParagraphElement>(".rounded-md.border > p");
const ARRIVED = trackItem({ message: "왕십리 도착", remainingStops: 0, arrivalCode: "1" });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("구간 보기(A93 D1~D3)", () => {
  it("승차 중 다음 구간 보기는 안내를 바꾸지 않는다 — 폴 대상·통지 그대로, 구간 줄에 착지", async () => {
    const { mock } = stubFetch();
    start(TWO);
    await boardTrainAndTrack();
    await screen.findByRole("button", { name: "transitGuide.changeBoarding" });
    await waitFor(() => expect(live()).toContain("trackingStarted"));
    const before = live();
    const calls = mock.mock.calls.length;

    press("viewNextLeg");
    const line = panelLine();
    expect(document.activeElement).toBe(line);
    expect(line?.textContent).toBe(
      "transitGuide.overviewOrdinal:2,2 transitGuide.overviewLeg:수도권 2호선,왕십리,강남, transitGuide.overviewLegUpcoming. transitGuide.stationCountAbout:9",
    );
    expect(live()).toBe(before);
    // 현재 구간의 실시간 줄과 국면 버튼은 감춘다. 안내 종료는 남는다.
    expect(has("changeBoarding")).toBe(false);
    expect(screen.getByRole("button", { name: "beacon.stop" })).toBeTruthy();
    // 말미 도보도 다음 단계도 없으니 더 볼 구간이 없다.
    expect(has("viewNextLeg")).toBe(false);
    // 보기는 조회를 내지 않는다.
    await new Promise((r) => setTimeout(r, 50));
    expect(mock.mock.calls.length).toBe(calls);
    expect(mock.mock.calls.some(([u]) => String(u).includes("line=" + enc("수도권 2호선")))).toBe(false);

    // 되짚어 오면 안내 중인 구간이고 상태 문장에 착지한다.
    press("viewPrevLeg");
    expect(has("changeBoarding")).toBe(true);
    expect(document.activeElement).toBe(panelLine());
    expect(panelLine()?.textContent).toContain("transitGuide.context");
  });

  it("넘겨 본 구간에서 안내를 시작하면 그 구간의 대기 목록 질문에 앉고, 이전 구간으로 돌아가면 도보 이동을 말하지 않는다", async () => {
    const { mock } = stubFetch();
    start(TWO);
    await screen.findByRole("button", { name: /selectTrain/ });
    press("viewNextLeg");
    press("startThisLeg");
    await waitFor(() => expect(document.activeElement?.textContent).toBe("transitGuide.waitingLabel"));
    expect(live()).toContain("transitGuide.waitContextWalk:4,왕십리,수도권 2호선");
    await waitFor(() =>
      expect(mock.mock.calls.some(([u]) => String(u).includes("line=" + enc("수도권 2호선")))).toBe(true),
    );

    // 둘째 구간에서 첫 구간으로 갔다가 다시 둘째로: 되돌아간 구간엔 도보 문장이 없고, 앞으로 간 구간엔 있다.
    press("viewPrevLeg");
    expect(panelLine()?.textContent).toContain("transitGuide.overviewLegDone");
    press("startThisLeg");
    await waitFor(() => expect(live()).toContain("transitGuide.waitContext:천호,수도권 5호선"));
    expect(live()).not.toContain("waitContextWalk");
  });

  it("「이미 탔어요」 역 고르기를 연 채 다른 구간을 시작하면 새 구간은 대기 목록부터다", async () => {
    stubFetch();
    start(TWO);
    fireEvent.click(await screen.findByRole("button", { name: "transitGuide.boardAlready" }));
    expect(screen.getByRole("heading", { name: "transitGuide.aboardStationPrompt" })).toBeTruthy();
    press("viewNextLeg");
    press("startThisLeg");
    expect(await screen.findByRole("button", { name: "transitGuide.boardAlready" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "transitGuide.aboardStationPrompt" })).toBeNull();
  });

  it("승차 전 도보가 있던 첫 구간으로 돌아가도 그 도보를 다시 말하지 않는다", async () => {
    stubFetch();
    // 역 좌표가 없으면 승차 전 도보 안내를 거치지 않고 바로 대기한다 — 도보 문맥이 남은 채 시작하는 갈래다.
    start({ ...TWO, legs: [{ mode: "walk", minutes: 6 }, { ...LEG1, stops: [] }, ...TWO.legs.slice(1)] });
    await screen.findByRole("button", { name: /selectTrain/ });
    expect(panelLine()?.textContent).toContain("waitContextWalk:6");
    // 앞 하차 좌표를 모르는 환승은 걷는 구간으로 센다 — 승차 → 환승 도보 → 승차, 세 구간이다.
    press("viewNextLeg");
    press("viewNextLeg");
    press("startThisLeg");
    await waitFor(() => expect(live()).toContain("수도권 2호선"));
    press("viewPrevLeg");
    press("viewPrevLeg");
    press("startThisLeg");
    await waitFor(() => expect(live()).toContain("수도권 5호선"));
    expect(live()).not.toContain("waitContextWalk");
    expect(panelLine()?.textContent).not.toContain("waitContextWalk");
  });

  it("근사 잠금·추적 불가에서도 앞으로 버튼은 보기다", async () => {
    stubFetch();
    start(TWO);
    fireEvent.click(await screen.findByRole("button", { name: "transitGuide.boardAlready" }));
    fireEvent.click(await screen.findByRole("button", { name: "천호" }));
    fireEvent.click(await screen.findByRole("button", { name: "transitGuide.continueWithoutTrain" }));
    await screen.findByRole("button", { name: "transitGuide.changeBoarding" });
    expect(has("viewNextLeg")).toBe(true);
    expect(has("startNextLeg")).toBe(false);
    cleanup();

    start({ ...TWO, legs: [{ ...LEG1, lineName: "없는 노선", stops: [] }, LEG2] });
    await screen.findByText("transitGuide.untrackable");
    expect(has("viewNextLeg")).toBe(true);
    expect(has("advanceUntrackable")).toBe(false);
  });

  it("마지막 구간 뒤에는 남은 도보를 보여 주고 거기서 도보 안내를 시작한다", async () => {
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: vi.fn(), watchPosition: vi.fn(() => 1), clearWatch: vi.fn() },
      configurable: true,
    });
    stubFetch();
    start(WITH_TAIL_WALK, { dest: DEST });
    await screen.findByRole("button", { name: /selectTrain/ });
    press("viewNextLeg");
    press("viewNextLeg");
    expect(panelLine()?.textContent).toBe(
      "transitGuide.overviewOrdinal:3,3 route.transit.legWalkToDestNoDistance:7, transitGuide.overviewLegUpcoming.",
    );
    expect(document.activeElement).toBe(panelLine());
    expect(has("viewNextLeg")).toBe(false);
    press("startThisLeg");
    const stopButton = await screen.findByRole("button", { name: "beacon.stop" });
    await waitFor(() => expect(document.activeElement).toBe(stopButton));
    expect(live()).not.toContain("doneWalk");
  });

  it("복합 경로는 대중교통 밖의 구간도 같은 목록에서 보이고, 거기서 시작하면 복합 경로에 맡긴다", async () => {
    stubFetch();
    const startOutside = vi.fn();
    const onStopped = vi.fn();
    render(<JourneyHost startOutside={startOutside} onStopped={onStopped} />);
    await screen.findByRole("button", { name: /selectTrain/ });
    await waitFor(() => expect(live()).toContain("transitGuide.startedAt:왕십리역,1"));
    press("viewNextLeg");
    expect(panelLine()?.textContent).toBe(
      "transitGuide.overviewOrdinal:3,2 transitGuide.segmentWalk:왕십리역 3번출구, transitGuide.overviewLegUpcoming.",
    );
    press("startThisLeg");
    expect(startOutside).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("승차 구간이 하나뿐이고 이어질 안내가 없으면 보기 버튼이 없다", async () => {
    stubFetch();
    start(ONE);
    await screen.findByRole("button", { name: /selectTrain/ });
    expect(has("viewNextLeg")).toBe(false);
    expect(has("viewPrevLeg")).toBe(false);
    const stop = screen.getByRole("button", { name: "beacon.stop" });
    expect(stop.parentElement?.children.length).toBe(1);
  });
});

describe("도착 국면(A93 D7, E97 D4)", () => {
  const guessed = async (polls: () => number) => {
    await waitFor(() => expect(polls()).toBe(1));
    for (let n = 2; n <= 3; n += 1) {
      await tick(20_000);
      await waitFor(() => expect(polls()).toBe(n));
    }
  };
  const arrived = () => waitFor(() => expect(panelLine()?.textContent).toContain("transitGuide.stateArrived"));

  it("확정 도착: 도착 사실만 창구로 말하고 상태 문장에 앉는다. 묻는 창도 「안내 시작」 버튼도 없다", async () => {
    stubFetch(() => [ARRIVED]);
    start(TWO);
    await boardTrainAndTrack();
    await arrived();
    await waitFor(() => expect(live()).toBe("transitGuide.arrivalTitle:왕십리"));
    expect(document.activeElement).toBe(panelLine());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(has("startNextLeg")).toBe(false);
    expect(has("viewNextLeg")).toBe(true);
  });

  it("넘겨 보는 중 도착하면 안내 중인 구간으로 돌아와 상태 문장에 앉는다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { alightPolls } = stubFetch((n) => [n === 1 ? trackItem({ message: "전역 출발", remainingStops: 1 }) : ARRIVED]);
    start(TWO);
    await boardTrainAndTrack();
    await waitFor(() => expect(alightPolls()).toBe(1));
    press("viewNextLeg");
    expect(has("startThisLeg")).toBe(true);
    await tick(20_000);
    await arrived();
    expect(has("startThisLeg")).toBe(false);
    expect(document.activeElement).toBe(panelLine());
  });

  it("추정 도착도 「도착한 것 같습니다」를 말하고 2.5초 뒤 넘어간다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue("probably");
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const { alightPolls } = stubFetch((n) =>
      n === 1
        ? [trackItem({ message: "전역 출발", remainingStops: 1 })]
        : [trackItem({ vehicleId: "9999", remainingStops: 5 })],
    );
    start(TWO);
    await boardTrainAndTrack();
    await guessed(alightPolls);
    await waitFor(() => expect(live()).toBe("transitGuide.arrivalTitleGuess:왕십리"));
    await tick(3000);
    expect(live()).toContain("수도권 2호선");
    expect(play).not.toHaveBeenCalled();
  });

  it("다음 구간이 없는 추정 도착은 머물며 재관측한다. 승차 중이 되면 상태 문장에 앉고, 다시 도착하면 다시 말한다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { alightPolls } = stubFetch((n) =>
      n === 1 || n === 4
        ? [trackItem({ message: "전역 출발", remainingStops: 1 })]
        : n <= 3
          ? [trackItem({ vehicleId: "9999", remainingStops: 5 })]
          : [ARRIVED],
    );
    start(ONE);
    await boardTrainAndTrack();
    await guessed(alightPolls);
    await arrived();
    await tick(60_000);
    await waitFor(() => expect(live()).toContain("transitGuide.backOnTrack"));
    expect(document.activeElement).toBe(panelLine());
    await tick(20_000);
    await waitFor(() => expect(live()).toBe("transitGuide.arrivalTitle:왕십리"));
    // 확정되면 폴이 멎는다.
    const polls = alightPolls();
    await tick(130_000);
    expect(alightPolls()).toBe(polls);
  });

  it("추정 도착에서 탭을 떠났다 돌아와도 재관측 조회가 이어진다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let visibility: DocumentVisibilityState = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    const { alightPolls } = stubFetch((n) =>
      n === 2 || n === 3
        ? [trackItem({ vehicleId: "9999", remainingStops: 5 })]
        : [trackItem({ message: "전역 출발", remainingStops: 1 })],
    );
    start(ONE);
    await boardTrainAndTrack();
    await guessed(alightPolls);
    await arrived();
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    await tick(130_000);
    expect(alightPolls()).toBe(3);
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(alightPolls()).toBe(4));
    await waitFor(() => expect(live()).toContain("transitGuide.backOnTrack"));
  });

  it("이어질 안내가 없으면 머물고, 「안내 종료」가 세션을 끝낸다", async () => {
    stubFetch(() => [ARRIVED]);
    start(ONE);
    await boardTrainAndTrack();
    await arrived();
    fireEvent.click(screen.getByRole("button", { name: "beacon.stop" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "시작" })).toBeTruthy());
    expect(live()).toContain("beacon.stopped");
  });

  it("화면이 가려져 있어도 도착은 같은 문장으로 창구에 나간다", async () => {
    let visibility: DocumentVisibilityState = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    let release: (() => void) | null = null;
    const { mock } = stubFetch(() => [ARRIVED]);
    const inner = mock.getMockImplementation()!;
    mock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("station=" + enc("왕십리"))) await new Promise<void>((r) => (release = r));
      return inner(input);
    });
    start(ONE);
    await boardTrainAndTrack();
    await waitFor(() => expect(release).not.toBeNull());
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    release!();
    await waitFor(() => expect(live()).toBe("transitGuide.arrivalTitle:왕십리"));
  });
});
