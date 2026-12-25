/**
 * 「여기서 다시 길찾기」 판정(E78, spec 2026-11-07-e78-wrong-stop-recovery-design.md) — 순수, Kit `TransitWrongStopRecovery.swift` 미러.
 * 공유 fixture `src/lib/__tests__/fixtures/transit-recovery-cases.json`을 웹·Kit·`:kit`가 함께 돈다.
 *
 * 리듀서(`transitGuideStep`)는 이 기능을 모른다. 여기 있는 것은 출발점을 어떻게 정할지와 다시 조회한 후보 중 무엇으로 바꿀지의
 * 판정뿐이다. 버튼을 세울지는 E97부터 `guideRecoveryOffered`(`guide-advance.ts`)가 정한다.
 */
import { buildTransitGuideRoute, type TransitGuideLeg, type TransitGuideRoute, type TransitPhase } from "./transit-guide";
import type { TransitRoute, TransitRouteResult } from "./types";

/**
 * E78 모양의 버튼 국면: 승차 중·도착 뒤, 추적 불가 구간은 끝나기 전 언제나, 복합 경로 안에서는 없음. 인자에 기본값이 없다 —
 * 복합 경로 여부를 빠뜨리면 그 안에 버튼이 선다.
 */
export function transitRecoveryOffered(phase: TransitPhase, untrackable: boolean, inJourney: boolean): boolean {
  if (inJourney || phase === "done") return false;
  return untrackable || phase === "riding" || phase === "arrived";
}

/** 출발점을 정하는 방법: `deviceFix` = 새 측위, `askStation` = 「지금 어느 역에 계신가요?」로 묻기. */
export type TransitRecoveryOrigin = "deviceFix" | "askStation";

/** 지하철은 땅속 측위가 실패하거나 옛 좌표로 붙어 역을 묻는다. 앱은 출발점을 추정하지 않는다. */
export function transitRecoveryOrigin(leg: Pick<TransitGuideLeg, "mode">): TransitRecoveryOrigin {
  return leg.mode === "subway" ? "askStation" : "deviceFix";
}

/** 안내 가능 술어: 모든 탑승 구간이 추적 가능하다. `buildTransitGuideRoute`의 성공은 안내 가능 판정이 아니다. */
export function transitRouteGuidable(route: TransitGuideRoute): boolean {
  return route.legs.length > 0 && route.legs.every((l) => l.trackMode !== null);
}

/** 후보(추천 → 대안 순, 변환 실패는 null)에서 안내 가능한 첫 경로의 순번. null = 후보는 있어도 안내 가능 0(조회 0건과 다르다). */
export function transitRecoveryPickIndex(candidates: readonly (TransitGuideRoute | null)[]): number | null {
  const i = candidates.findIndex((r) => r !== null && transitRouteGuidable(r));
  return i < 0 ? null : i;
}

/** 조회 결과에서 바꿀 경로. 순서는 조회 화면의 경로 목록과 같다. */
export function transitRecoveryRoute(result: TransitRouteResult): TransitRoute | null {
  const routes = [result.recommended, ...result.alternatives];
  const i = transitRecoveryPickIndex(routes.map(buildTransitGuideRoute));
  return i === null ? null : routes[i];
}
