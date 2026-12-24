package space.dodoplanet.gildongmu.kit

/**
 * 보는 구간(A93 D1) — 안내는 그대로 두고 화면만 이웃 구간으로 넘기는 계산과, 도착 창이 설 조건(D5)의 순수 계층.
 * 웹 `src/lib/transit-leg-view.ts` ↔ Kit `TransitLegView.swift` 1:1 미러이고 공유 fixture(`transit-leg-view-cases.json`)가
 * 동조를 강제한다.
 *
 * ⚠ 보는 구간은 화면 상태다. 리듀서·통지·톤은 이 값을 모른다.
 */

/** 넘겨 본 자리 — 승차 구간 하나, 또는 마지막 승차 뒤(남은 도보·복합 경로의 다음 단계). */
sealed interface TransitViewed {
    data class Leg(val index: Int) : TransitViewed
    data object AfterRide : TransitViewed
}

data class TransitLegViewStep(val previous: TransitViewed?, val next: TransitViewed?)

/**
 * 지금 보는 자리의 앞뒤. `viewed`가 null이면 안내 중인 구간(`current`)을 보고 있다. 이웃이 안내 중인 구간이어도 그 구간을
 * 그대로 준다 — 화면이 null로 바꿔 저장한다.
 */
fun transitLegViewStep(viewed: TransitViewed?, current: Int, legCount: Int, hasAfterRide: Boolean): TransitLegViewStep {
    val position = when (viewed) {
        null -> current
        is TransitViewed.Leg -> viewed.index
        TransitViewed.AfterRide -> legCount
    }
    fun at(i: Int): TransitViewed? = when {
        i < 0 -> null
        i < legCount -> TransitViewed.Leg(i)
        i == legCount && hasAfterRide -> TransitViewed.AfterRide
        else -> null
    }
    return TransitLegViewStep(previous = at(position - 1), next = at(position + 1))
}

/** 도착 창이 설 조건 — 저장된 사건이 아니라 상태에서 유도한다(국면이 바뀌면 저절로 내려간다). */
fun transitArrivalPromptDue(phase: TransitPhase, answered: Boolean, recoveryPending: Boolean): Boolean =
    phase == TransitPhase.arrived && !answered && !recoveryPending
