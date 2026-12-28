// @vitest-environment jsdom
import { createRef, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { TransitRoute } from "@/lib/types";
import { __resetGuideSessionStoreForTest } from "@/lib/guide-session-store";

/** 구간 단위 안내(E97)가 영문 화면에서 목적지를 라틴 표기로 말하고(E94), 도보 안내의 「지금 상태」 표식(A94)을 창구까지 넘기는가. */
vi.mock("next-intl", async () => (await import("./stable-intl-mock")).stableIntlMock("en"));
vi.mock("../DistanceBeacon", () => ({
  DistanceBeacon: (p: {
    dest: { name: string; roman: string | null };
    announce: (text: string, lang?: "ko", stays?: boolean) => void;
  }) => (
    <div data-testid="walk" data-roman={p.dest.roman ?? ""}>
      <button onClick={() => p.announce("weak", undefined, true)}>fake-standing</button>
    </div>
  ),
}));

import { useGuideTrip } from "@/hooks/useGuideTrip";
import type { useTransitRecovery } from "@/hooks/useTransitRecovery";
import { tripSegments, type GuideTrip } from "@/lib/guide-trip";
import { buildTransitGuideRoute } from "@/lib/transit-guide";
import { ViewedSegment } from "../GuideSegmentView";
import { TransitGuidePanel, type TransitPanelJourney } from "../TransitGuidePanel";
import { TransitRecovery } from "../TransitRecovery";

const stop = (name: string, lat: number) => ({ name, stationId: name, lat, lng: 127.1 });
const RIDE = {
  mode: "subway" as const,
  lineName: "수도권 5호선",
  fromName: "천호",
  toName: "왕십리",
  stationCount: 1,
  minutes: 9,
  serviceWayCode: 2 as const,
  stops: [stop("천호", 37.53), stop("왕십리", 37.56)],
};
const SUMMARY = { totalMinutes: 20, fare: 1550, transfers: 0, walkMinutes: 7 };
const TAIL: TransitRoute = { summary: SUMMARY, routeKey: "t", legs: [RIDE, { mode: "walk", minutes: 7 }] };
const PREWALK: TransitRoute = { summary: SUMMARY, routeKey: "p", legs: [{ mode: "walk", minutes: 6 }, RIDE] };
const final = (roman: string | null) => ({ name: "성수공원", roman, coord: { lat: 37.54, lng: 127.04 } });
const trip = (route: TransitRoute, roman: string | null, journey: boolean): GuideTrip => ({
  route: buildTransitGuideRoute(route)!,
  journey: journey ? { boardLabel: "", taxiInMinutes: null, egressLabel: "", taxiOutMinutes: 8 } : null,
  shape: journey ? { startsWithTaxi: false, alightDesignated: true, hasEgressWalk: false } : null,
  transitEnd: final(roman),
  finalDest: final(roman),
  accessible: false,
  lastRide: null,
});

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  __resetGuideSessionStoreForTest();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("영문 화면의 목적지 이름(E94)", () => {
  it.each([
    ["Seongsu Park", "Seongsu Park", null],
    // 라틴 표기를 모르면 원명이고, 한국어로 읽힌다.
    [null, "성수공원", "ko"],
  ])("목적지까지 자동차 구간 줄 — 라틴 표기 %s", (roman, spoken, lang) => {
    const t = trip({ ...TAIL, legs: [RIDE] }, roman, true);
    const index = tripSegments(t).findIndex((s) => s.kind === "taxiOut");
    render(<ViewedSegment trip={t} index={index} current={0} lineRef={createRef()} onStart={() => {}} />);
    const line = screen.getByText(/transitGuide\.segmentCar/);
    expect(line.textContent).toContain(`transitGuide.segmentCar:${spoken},8`);
    expect(line.getAttribute("lang")).toBe(lang);
  });

  it.each([
    ["Seongsu Park", "Seongsu Park", null],
    [null, "성수공원", "ko"],
  ])("다시 길찾기의 목적지 버튼 — 라틴 표기 %s", (roman, spoken, lang) => {
    const pickGoal = vi.fn();
    const end = final(roman);
    const recovery = { step: { kind: "goal", ends: [end] }, leg: null, pickGoal } as unknown as ReturnType<
      typeof useTransitRecovery
    >;
    render(
      <TransitRecovery
        recovery={recovery}
        isEn
        walkOffered={() => false}
        onWalk={() => {}}
        onCancel={() => {}}
        announce={() => {}}
      />,
    );
    const button = screen.getByRole("button", { name: `transitGuide.recoveryGoal:${spoken}` });
    expect(button.getAttribute("lang")).toBe(lang);
    fireEvent.click(button);
    expect(pickGoal).toHaveBeenCalledWith(end);
  });
});

function Panel({ route, startAt, announce }: { route: TransitRoute; announce: () => void } & Pick<TransitPanelJourney, "startAt">) {
  const store = useGuideTrip(() => trip(route, "Seongsu Park", false));
  return (
    <TransitGuidePanel
      route={route}
      triggerLabel="start"
      walkAccessible={false}
      announce={announce}
      autoStart
      journey={{ trip: store, startAt, startOutside: () => {}, onRideCompleted: () => {} }}
    />
  );
}

describe("패널이 여는 도보 안내", () => {
  /** 자동 시작은 마운트 다음 마이크로태스크다. */
  const mount = async (panel: ReactElement) => {
    render(panel);
    await act(async () => {});
  };

  it("말미 도보는 목적지의 라틴 표기를 받는다(E94)", async () => {
    await mount(<Panel route={TAIL} startAt={{ segment: { kind: "finalWalk" }, from: 0 }} announce={() => {}} />);
    expect(screen.getByTestId("walk").dataset.roman).toBe("Seongsu Park");
  });

  it("승차역까지 도보의 「지금 상태」 통지는 붙들었다 내도 남는 문장으로 낸다(A94)", async () => {
    const announce = vi.fn();
    await mount(<Panel route={PREWALK} startAt={null} announce={announce} />);
    fireEvent.click(screen.getByRole("button", { name: "fake-standing" }));
    // 도보를 여는 문장을 듣는 동안 붙들어 둔다.
    expect(announce).not.toHaveBeenCalledWith("weak", undefined, true);
    act(() => void vi.advanceTimersByTime(3000));
    expect(announce).toHaveBeenLastCalledWith("weak", undefined, true);
    // 다 들은 뒤에는 곧바로 낸다.
    announce.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "fake-standing" }));
    expect(announce).toHaveBeenLastCalledWith("weak", undefined, true);
  });
});
