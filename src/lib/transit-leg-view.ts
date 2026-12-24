/**
 * 보는 구간(A93 D1) — 안내는 그대로 두고 화면만 이웃 구간으로 넘기는 계산과, 도착 창이 설 조건(D5)의 순수 계층.
 * Kit 미러: `TransitLegView.swift` — 공유 fixture(`transit-leg-view-cases.json`)가 동조를 강제한다.
 *
 * ⚠ 보는 구간은 화면 상태다. 리듀서·통지·톤은 이 값을 모른다.
 */
import type { TransitPhase } from "./transit-guide";

/** 넘겨 본 자리 — 승차 구간 하나, 또는 마지막 승차 뒤(남은 도보·복합 경로의 다음 단계). */
export type TransitViewed = { kind: "leg"; index: number } | { kind: "afterRide" };

/**
 * 지금 보는 자리의 앞뒤. `viewed`가 null이면 안내 중인 구간(`current`)을 보고 있다. 이웃이 안내 중인 구간이어도 그 구간을
 * 그대로 준다 — 화면이 null로 바꿔 저장한다.
 */
export function transitLegViewStep(input: {
  viewed: TransitViewed | null;
  current: number;
  legCount: number;
  hasAfterRide: boolean;
}): { previous: TransitViewed | null; next: TransitViewed | null } {
  const { viewed, current, legCount, hasAfterRide } = input;
  const position = viewed == null ? current : viewed.kind === "leg" ? viewed.index : legCount;
  const at = (i: number): TransitViewed | null => {
    if (i < 0) return null;
    if (i < legCount) return { kind: "leg", index: i };
    return i === legCount && hasAfterRide ? { kind: "afterRide" } : null;
  };
  return { previous: at(position - 1), next: at(position + 1) };
}

/** 도착 창이 설 조건 — 저장된 사건이 아니라 상태에서 유도한다(국면이 바뀌면 저절로 내려간다). */
export function transitArrivalPromptDue(input: {
  phase: TransitPhase;
  answered: boolean;
  recoveryPending: boolean;
}): boolean {
  return input.phase === "arrived" && !input.answered && !input.recoveryPending;
}
