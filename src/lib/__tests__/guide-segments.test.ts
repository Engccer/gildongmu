import { describe, it, expect } from "vitest";
import fixture from "./fixtures/guide-segments-cases.json";
import type { TransitGuideLeg, TransitGuideRoute } from "../transit-guide";
import type { TransitLegStop } from "../types";
import { guideSegmentIndex, guideSegmentStep, guideSegments, type GuideSegment } from "../guide-segments";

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
              hasDest: c.hasDest!,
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
        default:
          throw new Error(`모르는 fn: ${c.fn}`);
      }
    });
  }
});
