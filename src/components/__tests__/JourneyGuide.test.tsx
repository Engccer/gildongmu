// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { EgressOption, JourneyVariant } from "@/lib/types";
import type { TransitPanelJourney } from "../TransitGuidePanel";
import { __resetGuideSessionStoreForTest, claimGuideSession, hasActiveGuideSession } from "@/lib/guide-session-store";

vi.mock("next-intl", async () => {
  const m = await import("./stable-intl-mock");
  return m.stableIntlMock("ko");
});
const geo = vi.hoisted(() => ({ value: { status: "idle" } as { status: string; coords?: { lat: number; lng: number } } }));
vi.mock("@/lib/geolocation", async (original) => ({
  ...(await original<typeof import("@/lib/geolocation")>()),
  getGeolocationSnapshot: () => geo.value,
}));

// 단계 패널은 콜백만 흉내 낸다 — 이 스위트는 여정의 전이·배선을 보지 세션 자체를 보지 않는다.
vi.mock("../DistanceBeacon", () => ({
  DistanceBeacon: (p: {
    kind: string;
    dest: { name: string; roman: string | null };
    arrivalText?: string;
    onSessionEnd?: (r: "arrived" | "ended") => void;
    onUserStop?: () => void;
    onFailure?: (w: "start" | "running") => void;
    viewedContent?: ReactNode;
    footer?: ReactNode;
  }) => (
    <div data-testid={`beacon-${p.kind}`} data-dest={p.dest.name} data-roman={p.dest.roman ?? ""} data-arrival={p.arrivalText ?? ""}>
      <button type="button" onClick={() => p.onSessionEnd?.("arrived")}>
        beacon-arrive
      </button>
      <button
        type="button"
        onClick={() => {
          p.onUserStop?.();
          p.onSessionEnd?.("ended");
        }}
      >
        beacon-user-stop
      </button>
      <button type="button" onClick={() => p.onSessionEnd?.("ended")}>
        beacon-ended
      </button>
      <button type="button" onClick={() => p.onFailure?.("start")}>
        beacon-start-failed
      </button>
      {p.viewedContent}
      {p.footer}
    </div>
  ),
}));
vi.mock("../TransitGuidePanel", () => ({
  TransitGuidePanel: (p: { journey: TransitPanelJourney; onStopped?: () => void }) => {
    const { trip, startAt } = p.journey;
    return (
      <div
        data-testid="transit"
        data-end={trip.trip?.transitEnd?.name}
        data-final={trip.trip?.finalDest?.name}
        data-start={startAt ? `${JSON.stringify(startAt.segment)} from ${startAt.from}` : "first"}
      >
        <button type="button" onClick={p.journey.onRideCompleted}>
          transit-ride
        </button>
        <button type="button" onClick={() => p.onStopped?.()}>
          transit-stopped
        </button>
        <button type="button" onClick={() => p.journey.startOutside(0)}>
          transit-start-taxi
        </button>
      </div>
    );
  },
}));

import { JourneyGuide, type JourneyGuidePlan } from "../JourneyGuide";

const board = { name: "아현", coord: { lat: 37.5577, lng: 126.9562 } };
const exit: EgressOption = {
  kind: "exit",
  label: "3",
  lineName: "1호선",
  placeName: "역곡역 1호선 3번출구",
  coord: { lat: 37.4851, lng: 126.8115 },
  taxiOut: { durationSeconds: 600, taxiFare: 6000 } as EgressOption["taxiOut"],
};
const variant = {
  kind: "designated",
  boardStation: board,
  alightStation: { name: "역곡", coord: { lat: 37.485, lng: 126.811 } },
  taxiIn: { durationSeconds: 480, taxiFare: 7800 },
  transit: { routeKey: "r", legs: [{ mode: "subway", fromName: "아현", toName: "역곡", lineName: "수도권 1호선", minutes: 24 }] },
  totals: { minutes: 50, taxiFare: 13800, transitFare: 1550 },
} as unknown as JourneyVariant;

function plan(overrides: Partial<JourneyGuidePlan> = {}): JourneyGuidePlan {
  return { variant, egress: exit, alightDesignated: true, dest: { lat: 37.5, lng: 126.78 }, destLabel: "부천시청", destRoman: "Bucheon City Hall", ...overrides };
}

const announce = vi.fn();
const onFinished = vi.fn();
const tick = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.useFakeTimers();
  __resetGuideSessionStoreForTest();
  announce.mockReset();
  onFinished.mockReset();
  geo.value = { status: "idle" };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("JourneyGuide 이어 안내(E70-f §7, E97)", () => {
  const start = (p = plan()) => {
    render(<JourneyGuide plan={p} announce={announce} onFinished={onFinished} />);
    tick(0);
  };
  const atBoard = () => {
    geo.value = { status: "ready", coords: { lat: 37.5578, lng: 126.9562 } };
  };

  it("택시 → (역 앞이라 접근 도보 생략) → 대중교통 → 출구 도보 → 택시 → 끝. 도착 판정이 넘긴다", () => {
    render(<JourneyGuide plan={plan()} announce={announce} onFinished={onFinished} />);
    // 시작은 준비 중(사이 상태) — 상태 문장 + 이 여정이 세션 저장소를 점유한다.
    expect(document.activeElement).toBe(screen.getByText("directions.loading"));
    expect(hasActiveGuideSession()).toBe(true);
    tick(0);
    const taxi = screen.getByTestId("beacon-car");
    expect(taxi.dataset.dest).toBe("아현역");
    expect(taxi.dataset.arrival).toBe("journey.arrivedStation:아현");
    // 택시가 역 앞에 섰다(위치 스토어 좌표가 승차 지점 30m 안) → 접근 도보 없이 대중교통.
    atBoard();
    click("beacon-arrive");
    // 비콘이 사라지는 커밋이라 도착 문장은 여정이 직접 낸다. 다음 안내의 첫 문장이 덮지 않게 2.5초를 둔다.
    expect(announce).toHaveBeenLastCalledWith("journey.arrivedStation:아현");
    expect(screen.getByText("directions.loading")).toBeTruthy();
    tick(2400);
    expect(screen.queryByTestId("transit")).toBeNull();
    tick(100);
    const transit = screen.getByTestId("transit");
    expect(transit.dataset.end).toBe("역곡역");
    expect(transit.dataset.final).toBe("부천시청");
    expect(transit.dataset.start).toBe("first");
    click("transit-ride");
    tick(600);
    const walk = screen.getByTestId("beacon-walk");
    expect(walk.dataset.dest).toBe("역곡역 1호선 3번출구");
    click("beacon-arrive");
    expect(announce).toHaveBeenLastCalledWith("journey.arrivedExit:3");
    tick(2500);
    expect(screen.getByTestId("beacon-car").dataset.dest).toBe("부천시청");
    // 목적지의 라틴 표기도 함께 간다(E94) — 빠지면 영어 안내가 한글 이름을 읽는다.
    expect(screen.getByTestId("beacon-car").dataset.roman).toBe("Bucheon City Hall");
    click("beacon-arrive");
    expect(announce).toHaveBeenLastCalledWith("guide.arrived");
    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(hasActiveGuideSession()).toBe(false);
  });

  it("선언 버튼은 어느 단계에도 없다. 대신 앞뒤 구간을 보고 그 구간부터 시작한다", () => {
    start();
    expect(screen.queryByRole("button", { name: /taxiDropped|taxiBoarded|prewalkArrivedButton/ })).toBeNull();
    click("transitGuide.viewNextLeg");
    // 자동차 → 접근 도보 → 승차 → 출구 도보 → 자동차, 다섯 구간이다.
    const line = document.activeElement;
    expect(line?.textContent).toBe(
      "transitGuide.segmentPreview:5,2 transitGuide.segmentWalk:아현역.",
    );
    click("transitGuide.viewNextLeg");
    click("transitGuide.startThisLeg");
    expect(document.activeElement).toBe(screen.getByText("transitGuide.overviewLeg:수도권 1호선,아현,역곡"));
    tick(500);
    expect(screen.queryByTestId("transit")).toBeNull();
    tick(100);
    expect(screen.getByTestId("transit").dataset.start).toBe('{"kind":"ride","leg":0} from 0');
  });

  it("대중교통 안에서 앞 자동차 구간을 고르면 그 단계부터 다시 잇는다", () => {
    start();
    atBoard();
    click("beacon-arrive");
    tick(2500);
    click("transit-start-taxi");
    tick(600);
    expect(screen.getByTestId("beacon-car").dataset.dest).toBe("아현역");
    click("beacon-arrive");
    tick(2500);
    expect(screen.getByTestId("transit").dataset.start).toBe("first");
    expect(onFinished).not.toHaveBeenCalled();
  });

  it("택시에서 내린 곳이 멀면 접근 도보, 도착하면 대중교통", () => {
    start();
    geo.value = { status: "ready", coords: { lat: 37.56, lng: 126.96 } };
    click("beacon-arrive");
    tick(2500);
    expect(screen.getByTestId("beacon-walk").dataset.arrival).toBe("transitGuide.prewalkArrived:아현");
    click("beacon-arrive");
    tick(2500);
    expect(screen.getByTestId("transit")).toBeTruthy();
  });

  it("접근 도보를 시작하지 못하면 사유와 다리 문장을 내고 2.5초 뒤 대중교통(판정 27)", () => {
    start();
    click("beacon-arrive");
    tick(2500); // 측위 없음 → 접근 도보를 시작한다
    click("beacon-start-failed");
    expect(announce).toHaveBeenLastCalledWith("beacon.denied. transitGuide.prewalkUnavailable");
    tick(600);
    expect(screen.queryByTestId("transit")).toBeNull();
    tick(1900);
    expect(screen.getByTestId("transit")).toBeTruthy();
  });

  it("택시 세션이 끊기면 실패 시트: 상태 문장 착지 + [경로 다시 조회] + 앞뒤 구간 보기", () => {
    start();
    click("beacon-ended");
    const status = screen.getByText("journey.taxiOutFailed");
    expect(document.activeElement).toBe(status);
    click("transitGuide.viewNextLeg");
    expect(document.activeElement?.textContent).toContain("transitGuide.segmentWalk:아현역");
    const names = screen.getAllByRole("button").map((button) => button.textContent);
    expect(names.slice(-3)).toEqual(["transitGuide.viewPrevLeg", "transitGuide.viewNextLeg", "beacon.stop"]);
    click("transitGuide.viewPrevLeg");
    expect(document.activeElement).toBe(screen.getByText("journey.taxiOutFailed"));
    click("guide.rerouteButton");
    tick(0);
    expect(screen.getByTestId("beacon-car")).toBeTruthy();
  });

  it("단계 패널의 [안내 중지]는 여정 전체 종료(D11)", () => {
    start();
    click("beacon-user-stop");
    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("beacon-car")).toBeNull();
  });

  it("사이 상태의 다른 안내 시작은 여정을 끝낸다(점유 claim)", () => {
    render(<JourneyGuide plan={plan()} announce={announce} onFinished={onFinished} />);
    act(() => claimGuideSession(() => {}));
    expect(onFinished).toHaveBeenCalledTimes(1);
  });

  it("하차 쪽 미지정: 대중교통부터, 말미 도보까지 패널이 맡고 패널이 끝나면 여정도 끝난다", () => {
    const v = { ...variant, taxiIn: undefined, boardStation: undefined } as JourneyVariant;
    start(plan({ variant: v, egress: null, alightDesignated: false }));
    expect(screen.getByTestId("transit").dataset.end).toBe("부천시청");
    click("transit-stopped");
    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("transit")).toBeNull();
  });

  it("출구 도보를 시작하지 못하면 다시 조회하거나 다음 자동차 구간부터 시작할 수 있다", () => {
    start();
    atBoard();
    click("beacon-arrive");
    tick(2500);
    click("transit-ride");
    tick(600);
    click("beacon-start-failed");
    expect(screen.getByText("journey.egressStartFailed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "guide.rerouteButton" })).toBeTruthy();
    click("transitGuide.viewNextLeg");
    expect(document.activeElement?.textContent).toBe(
      "transitGuide.segmentPreview:5,5 transitGuide.segmentCar:부천시청,10.",
    );
    click("transitGuide.startThisLeg");
    tick(600);
    expect(screen.getByTestId("beacon-car").dataset.dest).toBe("부천시청");
  });
});
