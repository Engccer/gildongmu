import { describe, it, expect } from "vitest";
import fixture from "./fixtures/transit-leg-view-cases.json";
import type { TransitPhase } from "../transit-guide";
import { transitArrivalPromptDue, transitLegViewStep, type TransitViewed } from "../transit-leg-view";

/** 공유 fixture 실행기 — Kit·`:kit`과 같은 파일을 돌린다. */
describe("보는 구간과 도착 창 조건(A93)", () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      switch (c.fn) {
        case "step":
          expect(
            transitLegViewStep({
              viewed: (c.viewed ?? null) as TransitViewed | null,
              current: c.current!,
              legCount: c.legCount!,
              hasAfterRide: c.hasAfterRide!,
            }),
          ).toEqual(c.expected);
          break;
        case "promptDue":
          expect(
            transitArrivalPromptDue({
              phase: c.phase as TransitPhase,
              answered: c.answered!,
              recoveryPending: c.recoveryPending!,
            }),
          ).toBe(c.expected);
          break;
        default:
          throw new Error(`모르는 fn: ${c.fn}`);
      }
    });
  }
});
