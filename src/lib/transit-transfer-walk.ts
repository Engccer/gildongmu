/**
 * 환승 도보 인계 판정(E73, spec 2026-10-19-e73-transfer-walk-design.md §2) — 순수. Kit `TransitTransferWalk.swift`의 미러.
 *
 * 웹에는 E97 구간 목록과 함께 들어왔다. 공유 fixture `guide-segments-cases.json`이 자격 판정(30m 문턱·좌표 결손)을 함께 잠근다.
 */
import { haversineMeters } from "./geo";
import { JOURNEY_ACCESS_WALK_MIN_M } from "./journey/journey-step";
import { transitPrewalkTarget, type TransitGuideRoute, type TransitPrewalkTarget } from "./transit-guide";
import type { TransitLegStop } from "./types";

/**
 * 탑승 구간 `legIndex` 앞 도보를 걷기 안내로 돌릴 대상. null = 문장만(맨 앞 구간·도보 없음·정보 결손·30m 미만).
 *
 * 승차 전 도보(`transitPrewalkTarget`)의 조건에 직선 거리 하나를 더한다. 앞 구간 하차 좌표를 모르면 거리를 건너뛰고 대상으로
 * 본다 — 분이 1 이상이면 경로 제공자가 걷기를 냈다(빠진 안내보다 군더더기).
 */
export function transitTransferWalkTarget(route: TransitGuideRoute, legIndex: number): TransitPrewalkTarget | null {
  const leg = route.legs[legIndex];
  if (legIndex < 1 || !leg) return null;
  const target = transitPrewalkTarget({ legs: [leg], walkAfterMinutes: null });
  if (!target) return null;
  const meters = transitTransferWalkMeters(route, legIndex);
  return meters != null && meters < JOURNEY_ACCESS_WALK_MIN_M ? null : target;
}

/** 앞 구간 하차 지점 ↔ 구간 `legIndex` 승차 지점의 직선 거리(m). 어느 한쪽 좌표가 없거나 무효면 null. */
export function transitTransferWalkMeters(route: TransitGuideRoute, legIndex: number): number | null {
  if (legIndex < 1) return null;
  const from = usableStop(route.legs[legIndex - 1]?.alightStop);
  const to = usableStop(route.legs[legIndex]?.boardStop);
  return from && to ? haversineMeters(from.lat, from.lng, to.lat, to.lng) : null;
}

export function usableStop(stop: TransitLegStop | null | undefined): TransitLegStop | null {
  if (!stop || !Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) return null;
  return stop.lat === 0 && stop.lng === 0 ? null : stop;
}
