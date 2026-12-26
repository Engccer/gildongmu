/**
 * 안내 전체의 구간 목록과 이웃 계산(E97 D1, spec `2026-12-26-e97-segment-view-and-auto-advance-design.md`) — 순수.
 * 자동차·도보·승차를 모두 한 구간으로 센다(위원장 판정 ①). Kit 미러 `GuideSegments.swift`, `:kit` 미러 `GuideSegments.kt`,
 * 공유 fixture `guide-segments-cases.json`이 동조를 강제한다.
 *
 * ⚠ 경로는 **앞 도보 분을 지우지 않은 것**을 넘긴다. 걸어온 구간의 도보 분을 지운 세션 경로(`withoutWalkBefore`)를 넘기면
 * 진행 중에 구간 수가 줄어든다.
 */
import { haversineMeters } from "./geo";
import { JOURNEY_ACCESS_WALK_MIN_M, type JourneyShape, type JourneyStage } from "./journey/journey-step";
import { transitPrewalkTarget, withoutWalkBefore, type TransitGuideLeg, type TransitGuideRoute } from "./transit-guide";
import { transitTransferWalkTarget, usableStop } from "./transit-transfer-walk";

export type GuideSegment =
  /** 승차 지점까지 자동차. */
  | { kind: "taxiIn" }
  /** 자동차에서 내린 자리에서 승차 지점까지. 30m 안이면 시작할 때 건너뛰지만 목록에는 있다. */
  | { kind: "accessWalk" }
  /** 승차 구간 `leg` 앞의 도보(0이면 승차 전, 그 밖은 환승). */
  | { kind: "walkBefore"; leg: number }
  | { kind: "ride"; leg: number }
  /** 마지막 하차 뒤 목적지까지. */
  | { kind: "finalWalk" }
  /** 내린 역의 출구나 승강장까지. */
  | { kind: "egressWalk" }
  | { kind: "taxiOut" };

/**
 * 마지막 하차 뒤의 도보를 한 구간으로 세는가. 환승 도보와 같은 기준이다: 하차 지점에서 목적지까지 직선 30m 미만이면 세지 않고,
 * 하차 좌표를 모르면 센다. 역을 목적지로 고르면 경로 제공자는 1m짜리 도보를 붙여 준다 — 세면 도착한 사람을 다시 걷게 한다.
 */
function countsFinalWalk(route: TransitGuideRoute, dest: { lat: number; lng: number } | null): boolean {
  if (!dest || route.walkAfterMinutes == null) return false;
  const from = usableStop(route.legs.at(-1)?.alightStop);
  return !from || haversineMeters(from.lat, from.lng, dest.lat, dest.lng) >= JOURNEY_ACCESS_WALK_MIN_M;
}

/**
 * 구간 목록. 걷기 안내가 따로 서지 않는 도보는 세지 않고 다음 승차 구간에 붙는다.
 * `startsAboard`: 지금 탄 열차에서 시작한다(E71) — 첫 승차 앞에 걸을 길이 없다.
 */
export function guideSegments(input: {
  route: TransitGuideRoute;
  journey: JourneyShape | null;
  startsAboard: boolean;
  dest: { lat: number; lng: number } | null;
}): GuideSegment[] {
  const { route, journey, startsAboard, dest } = input;
  const out: GuideSegment[] = [];
  if (journey?.startsWithTaxi) out.push({ kind: "taxiIn" }, { kind: "accessWalk" });
  route.legs.forEach((_, leg) => {
    const walks =
      leg === 0
        ? !journey?.startsWithTaxi && !startsAboard && transitPrewalkTarget(route) != null
        : transitTransferWalkTarget(route, leg) != null;
    if (walks) out.push({ kind: "walkBefore", leg });
    out.push({ kind: "ride", leg });
  });
  if (journey?.alightDesignated) {
    if (journey.hasEgressWalk) out.push({ kind: "egressWalk" });
    out.push({ kind: "taxiOut" });
  } else if (countsFinalWalk(route, dest)) {
    out.push({ kind: "finalWalk" });
  }
  return out;
}

/** 지금 보는 자리의 앞뒤 순번. `viewed`가 null이면 안내 중인 구간을 보고 있다. */
export function guideSegmentStep(input: { viewed: number | null; current: number; count: number }): {
  previous: number | null;
  next: number | null;
} {
  const at = input.viewed ?? input.current;
  return { previous: at > 0 ? at - 1 : null, next: at + 1 < input.count ? at + 1 : null };
}

/** 구간의 순번. 따로 세지 않는 도보(`walkBefore`)는 그 승차 구간의 순번이다. 목록에 없으면 null. */
export function guideSegmentIndex(segments: GuideSegment[], target: GuideSegment): number | null {
  const same = (a: GuideSegment, b: GuideSegment) =>
    a.kind === b.kind && ("leg" in a ? a.leg : null) === ("leg" in b ? b.leg : null);
  const found = segments.findIndex((s) => same(s, target));
  if (found >= 0) return found;
  return target.kind === "walkBefore" ? guideSegmentIndex(segments, { kind: "ride", leg: target.leg }) : null;
}

/**
 * 지금 안내 중인 구간. 저장하지 않고 상태에서 유도한다 — 저장하면 자동 연결마다 갱신을 빠뜨릴 자리가 생긴다(D2).
 * `walkingToLeg`: 승차 전·환승 도보로 걸어가는 승차 구간. 복합 경로의 대중교통 단계 안에서도 선다.
 */
export function guideGuidedSegment(input: {
  journeyStage: JourneyStage | null;
  walkingToLeg: number | null;
  rideLeg: number | null;
  walkingToDest: boolean;
}): GuideSegment | null {
  const { journeyStage, walkingToLeg, rideLeg, walkingToDest } = input;
  if (walkingToLeg != null) return { kind: "walkBefore", leg: walkingToLeg };
  switch (journeyStage) {
    case "taxiIn":
      return { kind: "taxiIn" };
    case "access":
      return { kind: "accessWalk" };
    case "egress":
      return { kind: "egressWalk" };
    case "taxiOut":
      return { kind: "taxiOut" };
    case "transit":
      return { kind: "ride", leg: rideLeg ?? 0 };
    case null:
      if (rideLeg != null) return { kind: "ride", leg: rideLeg };
      return walkingToDest ? { kind: "finalWalk" } : null;
  }
}

/** 문맥 경로의 구간 하나를 바꾼다(노선·정류장 재선택, E76). 앞 도보 분은 문맥의 값을 지킨다. 범위 밖이면 그대로. */
export function guideRouteWithLeg(route: TransitGuideRoute, index: number, leg: TransitGuideLeg): TransitGuideRoute {
  return {
    ...route,
    legs: route.legs.map((l, i) => (i === index ? { ...leg, walkBeforeMinutes: l.walkBeforeMinutes } : l)),
  };
}

/**
 * 승차 구간 `leg`부터 안내할 때 쓸 경로 — 문맥의 경로에서 그 구간 앞 도보 분만 지운다. 지우는 때는 그 도보가 따로 센 구간일
 * 때(걷기를 건너뛰고 골랐거나 막 걸었다)와 뒤로 갈 때(이미 걸었다)다. 자동차로 시작하면 첫 승차 앞은 접근 도보가 맡는다.
 *
 * ⚠ `route`는 세션의 경로가 아니라 문맥의 경로다. 세션의 경로는 걸어온 도보 분을 지우며 가므로, 그것으로 뒤로 갔다가 다시 오면
 * 환승 도보가 빠진다.
 */
export function guideRideRoute(input: {
  route: TransitGuideRoute;
  segments: GuideSegment[];
  leg: number;
  current: number | null;
}): TransitGuideRoute {
  const { route, segments, leg, current } = input;
  const has = (kind: GuideSegment["kind"], at?: number) =>
    segments.some((s) => s.kind === kind && (at === undefined || ("leg" in s && s.leg === at)));
  const ride = guideSegmentIndex(segments, { kind: "ride", leg });
  const backward = current != null && ride != null && ride < current;
  const walked = has("walkBefore", leg) || (leg === 0 && has("accessWalk")) || backward;
  return walked ? withoutWalkBefore(route, leg) : route;
}
