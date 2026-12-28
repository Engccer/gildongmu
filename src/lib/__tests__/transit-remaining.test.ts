import { describe, expect, it } from "vitest";
import fixture from "./fixtures/transit-remaining-cases.json";
import type { TransitGuideRoute, TransitPhase, TransitSignal } from "../transit-guide";
import { remainingLine } from "../transit-guide-text";
import ridingStops from "./fixtures/transit-riding-stops-cases.json";
import { transitRemaining, transitRidingStops } from "../transit-remaining";

/**
 * 남은 정거장·시간 공유 fixture 러너(E95 ③, spec 2026-12-05-e95-transit-progress-design §2). Kit
 * `TransitRemainingTests`·`:kit` `TransitRemainingTest`가 같은 파일을 읽는다 — 판정과 줄 조각(키·인자)을 함께 잠근다.
 */
interface FixtureLeg {
  mode: "bus" | "subway";
  stationCount: number | null;
  minutes: number | null;
  walkBeforeMinutes: number | null;
  viaStopCount: number;
}

function toRoute(r: { legs: FixtureLeg[]; walkAfterMinutes: number | null }): TransitGuideRoute {
  return {
    walkAfterMinutes: r.walkAfterMinutes,
    legs: r.legs.map((l) => ({
      mode: l.mode,
      lineName: "노선",
      trackMode: l.mode === "subway" ? "subway" : "seoulBus",
      boardName: "서울역",
      alightName: "시청",
      boardStop: null,
      alightStop: null,
      viaStops: Array.from({ length: l.viaStopCount }, (_, i) => ({ name: `역${i}`, lat: 0, lng: 0 })),
      stationCount: l.stationCount,
      routeId: null,
      wayCode: null,
      walkBeforeMinutes: l.walkBeforeMinutes,
      ...(l.minutes != null ? { minutes: l.minutes } : {}),
    })),
  };
}

describe("transitRemaining — 공유 fixture", () => {
  it("fixture가 비지 않았다", () => {
    expect(fixture.cases.length).toBeGreaterThanOrEqual(15);
  });
  for (const c of fixture.cases) {
    it(c.name, () => {
      const result = transitRemaining({
        route: toRoute(c.route as { legs: FixtureLeg[]; walkAfterMinutes: number | null }),
        legIndex: c.legIndex,
        phase: c.phase as TransitPhase,
        remaining: c.remaining,
        hereStopIndex: c.hereStopIndex,
        lastMessage: c.lastMessage,
        signal: c.signal as TransitSignal,
        boardStopIndex: c.boardStopIndex,
        nowMs: c.nowMs,
      });
      expect(result).toEqual(c.expected);
      expect(remainingLine(false, result).parts).toEqual(c.lineParts);
    });
  }
});

describe("transitRidingStops — 공유 fixture(A95)", () => {
  it("fixture가 비지 않았다", () => {
    expect(ridingStops.cases.length).toBeGreaterThanOrEqual(11);
  });
  for (const c of ridingStops.cases) {
    it(c.name, () => {
      const viaStops = Array.from({ length: c.viaStopCount }, (_, i) => ({ name: `역${i}`, lat: 0, lng: 0 }));
      expect(transitRidingStops({ stationCount: c.stationCount, viaStops }, c.hereStopIndex, c.boardedStopIndex)).toBe(
        c.expected,
      );
    });
  }
});
