/**
 * 안내 전체의 구간 목록과 이웃 계산(E97 D1, spec `2026-12-26-e97-segment-view-and-auto-advance-design.md`) — 순수.
 * 자동차·도보·승차를 모두 한 구간으로 센다(위원장 판정 ①). Kit 미러 `GuideSegments.swift`, `:kit` 미러 `GuideSegments.kt`,
 * 공유 fixture `guide-segments-cases.json`이 동조를 강제한다.
 *
 * ⚠ 경로는 **앞 도보 분을 지우지 않은 것**을 넘긴다. 걸어온 구간의 도보 분을 지운 세션 경로(`withoutWalkBefore`)를 넘기면
 * 진행 중에 구간 수가 줄어든다.
 */
import type { JourneyShape } from "./journey/journey-step";
import { transitPrewalkTarget, type TransitGuideRoute } from "./transit-guide";
import { transitTransferWalkTarget } from "./transit-transfer-walk";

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
 * 구간 목록. 걷기 안내가 따로 서지 않는 도보는 세지 않고 다음 승차 구간에 붙는다.
 * `startsAboard`: 지금 탄 열차에서 시작한다(E71) — 첫 승차 앞에 걸을 길이 없다.
 */
export function guideSegments(input: {
  route: TransitGuideRoute;
  journey: JourneyShape | null;
  startsAboard: boolean;
  hasDest: boolean;
}): GuideSegment[] {
  const { route, journey, startsAboard, hasDest } = input;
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
  } else if (hasDest && route.walkAfterMinutes != null) {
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
