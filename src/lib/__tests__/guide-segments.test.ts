import { describe, it, expect } from "vitest";
import fixture from "./fixtures/guide-segments-cases.json";
import type { TransitGuideLeg, TransitGuideRoute } from "../transit-guide";
import type { TransitLegStop } from "../types";
import {
  guideGuidedSegment,
  guideRideRoute,
  guideRouteWithLeg,
  guideSegmentIndex,
  guideSegmentStep,
  guideSegments,
  type GuideSegment,
} from "../guide-segments";
import type { JourneyStage } from "../journey/journey-step";

type Case = (typeof fixture.cases)[number];

/** fixture의 구간 글자("ride:1") ↔ 구간. 세 플랫폼 실행기가 같은 글자로 비교한다. */
function toKey(s: GuideSegment): string {
  return "leg" in s ? `${s.kind}:${s.leg}` : s.kind;
}
function fromKey(key: string): GuideSegment {
  const [kind, leg] = key.split(":");
  return (leg === undefined ? { kind } : { kind, leg: Number(leg) }) as GuideSegment;
}

function stop(name: string, at: number[] | null): TransitLegStop | null {
  return at ? { name, lat: at[0], lng: at[1] } : null;
}

function routeOf(c: Case): TransitGuideRoute {
  const legs = c.legs!.map((l, i): TransitGuideLeg => ({
    mode: "bus",
    lineName: "100",
    trackMode: "seoulBus",
    boardName: `승차${i}`,
    alightName: `하차${i}`,
    boardStop: stop(`승차${i}`, l.board),
    alightStop: stop(`하차${i}`, l.alight),
    viaStops: [],
    stationCount: null,
    routeId: null,
    wayCode: null,
    walkBeforeMinutes: l.walk,
  }));
  return { legs, walkAfterMinutes: c.walkAfter ?? null };
}

describe("구간 목록과 이웃(E97)", () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      switch (c.fn) {
        case "segments":
          expect(
            guideSegments({
              route: routeOf(c),
              journey: c.journey ?? null,
              startsAboard: c.startsAboard!,
              dest: c.dest ? { lat: c.dest[0], lng: c.dest[1] } : null,
            }).map(toKey),
          ).toEqual(c.expected);
          break;
        case "step":
          expect(guideSegmentStep({ viewed: c.viewed ?? null, current: c.current!, count: c.count! })).toEqual(
            c.expected,
          );
          break;
        case "index":
          expect(guideSegmentIndex(c.segments!.map(fromKey), fromKey(c.target!))).toBe(c.expected);
          break;
        case "rideRoute": {
          const got = guideRideRoute({
            route: routeOf(c),
            segments: c.segments!.map(fromKey),
            leg: c.leg!,
            current: c.current!,
          });
          expect(got.legs.map((l) => l.walkBeforeMinutes)).toEqual(c.expectedWalks);
          expect(got.walkAfterMinutes).toBe(c.walkAfter);
          break;
        }
        case "withLeg": {
          const route = routeOf(c);
          const leg = { ...route.legs[0], lineName: "바뀐 노선", walkBeforeMinutes: c.newWalk! };
          const got = guideRouteWithLeg(route, c.index!, leg);
          expect(got.legs.map((l) => l.walkBeforeMinutes)).toEqual(c.expectedWalks);
          if (c.index! < route.legs.length) expect(got.legs[c.index!].lineName).toBe("바뀐 노선");
          else expect(got).toEqual(route);
          break;
        }
        case "guided": {
          const got = guideGuidedSegment({
            journeyStage: (c.journeyStage ?? null) as JourneyStage | null,
            walkingToLeg: c.walkingToLeg ?? null,
            rideLeg: c.rideLeg ?? null,
            walkingToDest: c.walkingToDest!,
          });
          expect(got && toKey(got)).toBe(c.expected);
          break;
        }
        default:
          throw new Error(`모르는 fn: ${c.fn}`);
      }
    });
  }
});
