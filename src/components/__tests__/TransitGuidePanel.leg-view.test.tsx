// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { TransitRoute } from "@/lib/types";

/**
 * 구간 보기와 도착 창(A93, spec 2026-12-25). 순수 계산은 공유 fixture(`transit-leg-view-cases.json`)가, 여기서는 화면 배선을 본다.
 */
vi.mock("next-intl", async () => (await import("./stable-intl-mock")).stableIntlMock("ko"));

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
const DEST = { lat: 37.49, lng: 127.02, name: "강남", roman: null };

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

function start(route: TransitRoute, props: Partial<React.ComponentProps<typeof TransitGuidePanelHost>> = {}) {
  render(<TransitGuidePanelHost route={route} triggerLabel="시작" walkAccessible={false} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "시작" }));
}
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name: `transitGuide.${name}` }));
const has = (name: string) => screen.queryByRole("button", { name: `transitGuide.${name}` }) !== null;
const live = () => screen.getAllByRole("status")[0].textContent ?? "";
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
    press("viewNextLeg");
    press("startThisLeg");
    await waitFor(() => expect(live()).toContain("수도권 2호선"));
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
    expect(panelLine()?.textContent).toBe("route.transit.legWalkToDestNoDistance:7");
    expect(document.activeElement).toBe(panelLine());
    expect(has("viewNextLeg")).toBe(false);
    press("walkHandoffStart");
    const stopButton = await screen.findByRole("button", { name: "beacon.stop" });
    await waitFor(() => expect(document.activeElement).toBe(stopButton));
    expect(live()).not.toContain("doneWalk");
  });

  it("복합 경로는 마지막 승차 뒤에 결과 화면의 출구 선택 줄을 보이고 다음 단계로 넘긴다", async () => {
    stubFetch();
    const onRideCompleted = vi.fn();
    start(ONE, { onRideCompleted, nextStepLine: "3번 출구로 나가 자동차로 8분" });
    await screen.findByRole("button", { name: /selectTrain/ });
    press("viewNextLeg");
    expect(panelLine()?.textContent).toBe("3번 출구로 나가 자동차로 8분");
    press("startNextLeg");
    await waitFor(() => expect(onRideCompleted).toHaveBeenCalledTimes(1));
  });

  it("승차 구간이 하나뿐이고 이어질 안내가 없으면 보기 버튼이 없다", async () => {
    stubFetch();
    start(ONE);
    await screen.findByRole("button", { name: /selectTrain/ });
    expect(has("viewNextLeg")).toBe(false);
    expect(has("viewPrevLeg")).toBe(false);
  });
});

describe("도착 창(A93 D5·D6)", () => {
  it("확정 도착: 역·다음 구간·질문을 한 이름으로 말하고 첫 버튼에 포커스, 창구에는 도착 문장이 없다", async () => {
    stubFetch(() => [ARRIVED]);
    start(TWO);
    await boardTrainAndTrack();
    const dialog = await screen.findByRole("dialog");
    const name = document.getElementById(dialog.getAttribute("aria-labelledby") ?? "")?.textContent;
    expect(name).toBe(
      "transitGuide.arrivalTitle:왕십리 transitGuide.nextLeg:transitGuide.waitContextWalk:4,왕십리,수도권 2호선 transitGuide.arrivalAskNext",
    );
    const action = within(dialog).getByRole("button", { name: "transitGuide.startNextLeg" });
    await waitFor(() => expect(document.activeElement).toBe(action));
    expect(live()).not.toMatch(/transitGuide\.arriv(ed|al)/);

    fireEvent.click(action);
    await waitFor(() => expect(document.activeElement?.textContent).toBe("transitGuide.waitingLabel"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(live()).toContain("수도권 2호선");
  });

  it("「나중에」와 Esc는 상태 문장으로 돌려보내고, 도착 화면의 앞으로 버튼은 안내 시작이다", async () => {
    stubFetch(() => [ARRIVED]);
    start(TWO);
    await boardTrainAndTrack();
    const dialog = await screen.findByRole("dialog");
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(panelLine());
    expect(panelLine()?.textContent).toContain("transitGuide.stateArrived");
    expect(has("startNextLeg")).toBe(true);
    expect(has("viewNextLeg")).toBe(false);
  });

  it("넘겨 보는 중 도착하면 안내 중인 구간으로 돌아오고 창이 선다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { alightPolls } = stubFetch((n) => [n === 1 ? trackItem({ message: "전역 출발", remainingStops: 1 }) : ARRIVED]);
    start(TWO);
    await boardTrainAndTrack();
    await waitFor(() => expect(alightPolls()).toBe(1));
    press("viewNextLeg");
    expect(has("startThisLeg")).toBe(true);
    await vi.advanceTimersByTimeAsync(20_000);
    await screen.findByRole("dialog");
    expect(has("startThisLeg")).toBe(false);
    expect(panelLine()?.textContent).toContain("transitGuide.stateArrived");
  });

  it("추정 도착: 「도착한 것 같습니다」, 「나중에」 뒤 확정으로 바뀌어도 다시 묻지 않는다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { alightPolls } = stubFetch((n) =>
      n === 1
        ? [trackItem({ message: "전역 출발", remainingStops: 1 })]
        : n <= 3
          ? [trackItem({ vehicleId: "9999", remainingStops: 5 })]
          : [ARRIVED],
    );
    start(TWO);
    await boardTrainAndTrack();
    await waitFor(() => expect(alightPolls()).toBe(1));
    for (let n = 2; n <= 3; n += 1) {
      await vi.advanceTimersByTimeAsync(20_000);
      await waitFor(() => expect(alightPolls()).toBe(n));
    }
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("transitGuide.arrivalTitleGuess:왕십리");
    fireEvent.click(within(dialog).getByRole("button", { name: "transitGuide.arrivalLater" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // 추정 도착의 재관측(코드 1) → 확정. 폴이 멎는 것이 확정의 증거다.
    await vi.advanceTimersByTimeAsync(60_000);
    await waitFor(() => expect(alightPolls()).toBe(4));
    await vi.advanceTimersByTimeAsync(130_000);
    expect(alightPolls()).toBe(4);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("재관측으로 승차 중이 되면 창이 닫히고 상태 문장에 앉으며, 다시 도착하면 다시 선다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { alightPolls } = stubFetch((n) =>
      n === 1 || n === 4
        ? [trackItem({ message: "전역 출발", remainingStops: 1 })]
        : n <= 3
          ? [trackItem({ vehicleId: "9999", remainingStops: 5 })]
          : [ARRIVED],
    );
    start(TWO);
    await boardTrainAndTrack();
    await waitFor(() => expect(alightPolls()).toBe(1));
    for (let n = 2; n <= 3; n += 1) {
      await vi.advanceTimersByTimeAsync(20_000);
      await waitFor(() => expect(alightPolls()).toBe(n));
    }
    await screen.findByRole("dialog");
    await vi.advanceTimersByTimeAsync(60_000);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(live()).toContain("transitGuide.backOnTrack");
    await waitFor(() => expect(document.activeElement).toBe(panelLine()));
    await vi.advanceTimersByTimeAsync(20_000);
    expect((await screen.findByRole("dialog")).textContent).toContain("transitGuide.arrivalTitle:왕십리");
  });

  it("추정 도착 창이 선 채 탭을 떠났다 돌아와도 재관측 조회가 이어진다", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let visibility: DocumentVisibilityState = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    const { alightPolls } = stubFetch((n) =>
      n === 2 || n === 3
        ? [trackItem({ vehicleId: "9999", remainingStops: 5 })]
        : [trackItem({ message: "전역 출발", remainingStops: 1 })],
    );
    start(TWO);
    await boardTrainAndTrack();
    await waitFor(() => expect(alightPolls()).toBe(1));
    for (let n = 2; n <= 3; n += 1) {
      await vi.advanceTimersByTimeAsync(20_000);
      await waitFor(() => expect(alightPolls()).toBe(n));
    }
    await screen.findByRole("dialog");
    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(130_000);
    expect(alightPolls()).toBe(3);
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(alightPolls()).toBe(4));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(live()).toContain("transitGuide.backOnTrack");
  });

  it("이어질 안내가 없으면 안내를 종료할지 묻고, 그 버튼이 세션을 끝낸다", async () => {
    stubFetch(() => [ARRIVED]);
    start(ONE);
    await boardTrainAndTrack();
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("transitGuide.arrivalAskStop");
    fireEvent.click(within(dialog).getByRole("button", { name: "beacon.stop" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "시작" })).toBeTruthy());
    expect(live()).toContain("beacon.stopped");
  });

  it("화면이 가려져 있으면 종전처럼 창구로 통지하고, 돌아올 때 복귀 문장을 겹치지 않는다", async () => {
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
    // 이어질 안내가 없는 도착은 없는 버튼을 부르지 않는다.
    await waitFor(() => expect(live()).toBe("transitGuide.arrivalTitle:왕십리"));
    await screen.findByRole("dialog");
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((r) => setTimeout(r, 20));
    expect(live()).toBe("transitGuide.arrivalTitle:왕십리");
  });
});
