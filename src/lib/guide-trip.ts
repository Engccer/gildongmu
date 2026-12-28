/**
 * 안내 전체의 문맥(E97 D2, spec `2026-12-26-e97-segment-view-and-auto-advance-design.md`) — 대중교통 안내 하나를 앞뒤 도보·자동차까지
 * 묶은 것이다. 순수. iOS `GuideTrip.swift`의 웹 짝이다.
 *
 * 세션의 경로는 걸어온 구간의 도보 분을 지우며 가고 도보 안내로 넘어가면 사라진다. 여기 있는 경로는 끝까지 처음 모양 그대로라 구간
 * 수가 줄지 않고 지난 구간도 볼 수 있다.
 */
import {
  guideRideRoute,
  guideRouteWithLeg,
  guideSegments,
  type GuideSegment,
} from "./guide-segments";
import type { JourneyShape, JourneyStage } from "./journey/journey-step";
import {
  transitPrewalkTarget,
  type TransitGuideLeg,
  type TransitGuideRoute,
  type TransitPrewalkTarget,
} from "./transit-guide";
import { transitTransferWalkTarget } from "./transit-transfer-walk";
import type { Coord } from "./types";

/** `coord`가 없으면 이름만 안다 — 그곳까지의 도보 안내와 다시 길찾기를 세우지 않는다. */
export interface GuideTripPlace {
  name: string;
  /** 라틴 표기. 비-ko 화면이 이 이름을 말한다(E94). 모르면 null. */
  roman: string | null;
  coord: Coord | null;
}

/** 복합 경로의 앞뒤 구간 줄이 읽는 값(결과 화면에서 고른 변형의 스냅숏). */
export interface GuideTripJourney {
  boardLabel: string;
  taxiInMinutes: number | null;
  egressLabel: string;
  taxiOutMinutes: number | null;
}

export interface GuideTrip {
  /** 앞 도보 분을 지우지 않은 경로. */
  route: TransitGuideRoute;
  journey: GuideTripJourney | null;
  /** 구간 목록이 보는 복합 경로의 모양. 복합 경로가 아니거나 최종 목적지까지 다시 찾았으면 null. */
  shape: JourneyShape | null;
  /** 대중교통이 끝나는 곳(하차 역을 지정한 복합 경로면 그 역, 아니면 목적지). */
  transitEnd: GuideTripPlace | null;
  finalDest: GuideTripPlace | null;
  accessible: boolean;
  /** 마지막으로 탄 구간(D7). 보기로 건너뛴 구간은 타지 않았으므로 구간 번호로 가르지 않는다. */
  lastRide: TransitGuideLeg | null;
}

export function tripSegments(trip: GuideTrip): GuideSegment[] {
  return guideSegments({
    route: trip.route,
    journey: trip.shape,
    startsAboard: false,
    dest: trip.finalDest?.coord ?? null,
  });
}

/** 하차 역을 지정한 복합 경로인가 — 대중교통의 끝이 최종 목적지가 아니다. */
export function tripAlightDesignated(trip: GuideTrip): boolean {
  return trip.shape?.alightDesignated === true;
}

/** 승차 구간 `leg` 앞의 도보를 걷기 안내로 돌릴 대상. */
export function tripWalkTarget(trip: GuideTrip, leg: number): TransitPrewalkTarget | null {
  return leg === 0 ? transitPrewalkTarget(trip.route) : transitTransferWalkTarget(trip.route, leg);
}

/** 승차 구간 `leg`부터 안내할 때 쓸 경로. `current`는 지금 안내 중인 구간의 순번이다. */
export function tripRideRoute(trip: GuideTrip, leg: number, current: number | null): TransitGuideRoute {
  return guideRideRoute({ route: trip.route, segments: tripSegments(trip), leg, current });
}

/** 노선·정류장을 다시 골랐다(E76). 앞 도보 분은 문맥의 값을 지킨다. */
export function tripWithLeg(trip: GuideTrip, index: number, leg: TransitGuideLeg): GuideTrip {
  return { ...trip, route: guideRouteWithLeg(trip.route, index, leg) };
}

/** 가는 길에 경로를 새로 받았다(D7). 앞쪽 자동차는 더는 이 여행의 구간이 아니고, 하차 역을 지정한 복합 경로만 뒤쪽 구간이 남는다. */
export function tripWithRoute(trip: GuideTrip, route: TransitGuideRoute, end: GuideTripPlace): GuideTrip {
  const shape = trip.shape ? { ...trip.shape, startsWithTaxi: false } : null;
  return { ...trip, route, shape, transitEnd: end, finalDest: shape?.alightDesignated ? trip.finalDest : end };
}

/** 가는 길에 최종 목적지까지 다시 찾았다(D7). 뒤쪽 출구 도보와 자동차는 더는 이 여행의 구간이 아니다. */
export function tripLeavingJourney(trip: GuideTrip): GuideTrip {
  return { ...trip, shape: null };
}

/** 복합 경로에서 이 구간이 속한 단계. 말미 도보는 대중교통 단계의 패널이 이어서 맡는다. */
export function segmentJourneyStage(segment: GuideSegment): JourneyStage {
  switch (segment.kind) {
    case "taxiIn":
      return "taxiIn";
    case "accessWalk":
      return "access";
    case "walkBefore":
    case "ride":
    case "finalWalk":
      return "transit";
    case "egressWalk":
      return "egress";
    case "taxiOut":
      return "taxiOut";
  }
}
