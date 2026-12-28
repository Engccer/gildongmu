import { describe, expect, it } from "vitest";
import fixture from "./fixtures/transit-recovery-cases.json";
import type { TransitGuideLeg, TransitGuideRoute, TransitPhase, TransitTrackMode } from "../transit-guide";
import type { TransitRoute, TransitRouteResult } from "../types";
import {
  transitRecoveryOffered,
  transitRecoveryOrigin,
  transitRecoveryPickIndex,
  transitRecoveryRoute,
  transitRouteGuidable,
} from "../transit-recovery";

/** E78 다시 길찾기 판정 — 공유 fixture. Kit `TransitWrongStopRecoveryTests`·`:kit` `TransitWrongStopRecoveryTest`가 같은 파일을 돈다. */

interface LegCase {
  mode: string;
  trackMode: string | null;
}
interface RouteCase {
  key: string;
  lines: (string | null)[];
}

const guideRoute = (legs: LegCase[]): TransitGuideRoute => ({
  legs: legs.map((l) => ({ mode: l.mode, trackMode: l.trackMode as TransitTrackMode | null }) as TransitGuideLeg),
  walkAfterMinutes: null,
});

const transitRoute = (r: RouteCase): TransitRoute =>
  ({
    routeKey: r.key,
    summary: { totalMinutes: 20, fare: 1500, transfers: 0, walkMinutes: 0 },
    legs: r.lines.map((lineName) => ({
      mode: "bus",
      lineName,
      fromName: "가",
      toName: "나",
      stationCount: 1,
      minutes: 5,
      stops: [
        { name: "가", lat: 37.5, lng: 127.0 },
        { name: "나", lat: 37.51, lng: 127.0 },
      ],
    })),
  }) as unknown as TransitRoute;

describe("다시 길찾기 판정 공유 fixture", () => {
  it("케이스가 비지 않는다", () => expect(fixture.cases.length).toBeGreaterThanOrEqual(27));

  it.each(fixture.cases.map((c) => [`${c.fn}: ${c.name}`, c] as const))("%s", (_, raw) => {
    const c = raw as unknown as Record<string, unknown>;
    switch (c.fn) {
      case "offered":
        expect(
          transitRecoveryOffered(c.phase as TransitPhase, c.untrackable as boolean, c.inJourney as boolean),
        ).toBe(c.expected);
        return;
      case "origin":
        expect(transitRecoveryOrigin(guideRoute(c.legs as LegCase[]).legs[0])).toBe(c.expected);
        return;
      case "guidable":
        expect(transitRouteGuidable(guideRoute(c.legs as LegCase[]))).toBe(c.expected);
        return;
      case "pick":
        expect(
          transitRecoveryPickIndex((c.candidates as (LegCase[] | null)[]).map((l) => (l ? guideRoute(l) : null))),
        ).toBe(c.expected);
        return;
      case "route": {
        const result = {
          recommended: transitRoute(c.recommended as RouteCase),
          alternatives: (c.alternatives as RouteCase[]).map(transitRoute),
          totalCandidates: 2,
        } as unknown as TransitRouteResult;
        expect(transitRecoveryRoute(result)?.routeKey ?? null).toBe(c.expected);
        return;
      }
      default:
        throw new Error(`모르는 fn: ${String(c.fn)}`);
    }
  });
});
