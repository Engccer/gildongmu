import { describe, expect, it } from "vitest";
import { guideSegmentIndex } from "../guide-segments";
import {
  segmentJourneyStage,
  tripAlightDesignated,
  tripLeavingJourney,
  tripRideRoute,
  tripSegments,
  tripWithLeg,
  tripWithRoute,
  type GuideTrip,
} from "../guide-trip";
import { buildTransitGuideRoute, type TransitGuideRoute } from "../transit-guide";

/** 안내 문맥(E97 D2). 구간을 세는 규칙은 `guide-segments` fixture가 잠그고, 여기서는 문맥이 무엇을 남기고 지우는지 본다. */
const stop = (name: string, lat: number) => ({ name, stationId: name, lat, lng: 127.1 });
const ride = (lineName: string, stops: ReturnType<typeof stop>[]) => ({
  mode: "subway" as const,
  lineName,
  fromName: stops[0].name,
  toName: stops.at(-1)!.name,
  stationCount: stops.length - 1,
  minutes: 10,
  serviceWayCode: 2 as const,
  stops,
});
const FIRST = ride("수도권 5호선", [stop("천호", 37.53), stop("왕십리", 37.56)]);
const SECOND = ride("수도권 2호선", [stop("상왕십리", 37.57), stop("강남", 37.49)]);
const build = (legs: unknown[]): TransitGuideRoute =>
  buildTransitGuideRoute({
    summary: { totalMinutes: 40, fare: 1550, transfers: 1, walkMinutes: 10 },
    routeKey: "r",
    legs,
  } as Parameters<typeof buildTransitGuideRoute>[0])!;
const ALIGHT = { name: "강남역", roman: null, coord: { lat: 37.49, lng: 127.1 } };
const FINAL = { name: "성수공원", roman: null, coord: { lat: 37.48, lng: 127.1 } };
const JOURNEY: GuideTrip = {
  route: build([FIRST, { mode: "walk", minutes: 4 }, SECOND]),
  journey: { boardLabel: "천호역", taxiInMinutes: 8, egressLabel: "강남역 3번출구", taxiOutMinutes: 9 },
  shape: { startsWithTaxi: true, alightDesignated: true, hasEgressWalk: true },
  transitEnd: ALIGHT,
  finalDest: FINAL,
  accessible: false,
  lastRide: null,
};
const kinds = (trip: GuideTrip) => tripSegments(trip).map((s) => s.kind);

describe("안내 문맥", () => {
  it("복합 경로는 앞뒤 자동차와 도보까지 한 목록이고, 단계는 구간에서 정해진다", () => {
    expect(kinds(JOURNEY)).toEqual(["taxiIn", "accessWalk", "ride", "walkBefore", "ride", "egressWalk", "taxiOut"]);
    expect(tripSegments(JOURNEY).map(segmentJourneyStage)).toEqual([
      "taxiIn",
      "access",
      "transit",
      "transit",
      "transit",
      "egress",
      "taxiOut",
    ]);
    expect(segmentJourneyStage({ kind: "finalWalk" })).toBe("transit");
  });

  it("하차 역까지 다시 찾으면 앞쪽 자동차만 빠지고 목적지는 그대로다", () => {
    const next = tripWithRoute(JOURNEY, build([SECOND]), ALIGHT);
    expect(kinds(next)).toEqual(["ride", "egressWalk", "taxiOut"]);
    expect(next.finalDest).toBe(FINAL);
    expect(tripAlightDesignated(next)).toBe(true);
  });

  it("목적지까지 다시 찾으면 복합 경로를 떠나 말미 도보가 이 여행의 끝이다", () => {
    const next = tripWithRoute(tripLeavingJourney(JOURNEY), build([SECOND, { mode: "walk", minutes: 5 }]), FINAL);
    expect(kinds(next)).toEqual(["ride", "finalWalk"]);
    expect(next.transitEnd).toBe(FINAL);
    expect(tripAlightDesignated(next)).toBe(false);
  });

  it("노선을 다시 골라도, 걸어온 뒤에도 문맥의 환승 도보 분은 남는다", () => {
    const minutes = JOURNEY.route.legs[1].walkBeforeMinutes;
    expect(minutes).toBe(4);
    const walked = tripRideRoute(JOURNEY, 1, guideSegmentIndex(tripSegments(JOURNEY), { kind: "walkBefore", leg: 1 }));
    expect(walked.legs[1].walkBeforeMinutes).not.toBe(4);
    const swapped = tripWithLeg(JOURNEY, 1, walked.legs[1]);
    expect(swapped.route.legs[1].walkBeforeMinutes).toBe(4);
    expect(kinds(swapped)).toEqual(kinds(JOURNEY));
  });
});
