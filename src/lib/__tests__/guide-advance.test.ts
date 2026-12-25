import { describe, it, expect } from "vitest";
import fixture from "./fixtures/guide-advance-cases.json";
import type { TransitPhase } from "../transit-guide";
import { guideAdvanceVerdict, guideHoldRelease, guideRecoveryOffered, guideRecoveryUsesLastRide } from "../guide-advance";

describe("자동 넘김·인계 보유·다시 길찾기 판정(E97)", () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      switch (c.fn) {
        case "advance":
          expect(
            guideAdvanceVerdict({
              ticketRouteGen: c.ticketRouteGen!,
              ticketLeg: c.ticketLeg!,
              routeGen: c.routeGen!,
              legIndex: c.legIndex ?? null,
              arrived: c.arrived!,
              recovering: c.recovering!,
              covered: c.covered!,
              speechQueued: c.speechQueued!,
              announcementsFinished: c.announcementsFinished!,
              deviceSpeaking: c.deviceSpeaking!,
              waitedMs: c.waitedMs!,
            }),
          ).toBe(c.expected);
          break;
        case "release":
          expect(
            guideHoldRelease({
              walkStreaming: c.walkStreaming!,
              rideStreaming: c.rideStreaming!,
              waitingSpoken: c.waitingSpoken!,
              idle: c.idle!,
              elapsedMs: c.elapsedMs!,
            }),
          ).toBe(c.expected);
          break;
        case "recovery":
          expect(
            guideRecoveryOffered({
              phase: c.phase as TransitPhase,
              untrackable: c.untrackable!,
              hasRidden: c.hasRidden!,
            }),
          ).toBe(c.expected);
          break;
        case "lastRide":
          expect(
            guideRecoveryUsesLastRide({ phase: c.phase as TransitPhase, untrackable: c.untrackable! }),
          ).toBe(c.expected);
          break;
        default:
          throw new Error(`모르는 fn: ${c.fn}`);
      }
    });
  }
});
