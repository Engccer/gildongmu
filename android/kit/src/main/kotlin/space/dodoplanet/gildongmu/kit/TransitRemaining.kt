package space.dodoplanet.gildongmu.kit

import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt

// 대중교통 안내의 남은 정거장·환승·시간(E95 ③). 웹 `src/lib/transit-remaining.ts` ↔ Kit `TransitRemaining.swift` 미러.
// 공유 fixture `src/lib/__tests__/fixtures/transit-remaining-cases.json`이 세 벌의 동조를 잠근다.
//
// **값을 모르는 조각은 null이고 문장에서 빠진다** — 모르는 수를 0이나 계획값으로 채우면 「0정거장 남음」과 「모름」이
// 한 문장으로 뭉개진다(3-state 불변식). 남은 분은 차량을 기다리는 시간을 세지 않는다.

/** 한국 표준시 24시간제 시·분. */
data class TransitClock(val hour: Int, val minute: Int)

sealed class TransitRemaining {
    data class Ride(val stops: Int?, val transfers: Int, val minutes: Int?, val arrival: TransitClock?) : TransitRemaining()
    data class Walk(val minutes: Int, val arrival: TransitClock) : TransitRemaining()
}

private const val KST_OFFSET_MS = 9.0 * 60 * 60 * 1000

/** 기기 시각대와 무관하게 한국 표준시(UTC+9, 일광 절약 없음)로 굳힌다 — fixture가 결정적이다. */
fun transitKstClock(epochMs: Double): TransitClock {
    val totalMinutes = floor((epochMs + KST_OFFSET_MS) / 60_000.0)
    var minuteOfDay = totalMinutes % 1440.0
    if (minuteOfDay < 0) minuteOfDay += 1440.0
    val m = minuteOfDay.toInt()
    return TransitClock(m / 60, m % 60)
}

/** 승차 중 하차역까지 실시간 분 — 서울버스 도착 문장만 시간을 준다. 「곧 도착」은 0분, 초는 올림. 그 밖은 null. */
fun transitRidingEtaMinutes(mode: String, message: String?): Int? {
    if (mode != "bus" || message.isNullOrEmpty()) return null
    return when (val kind = parseBusArrmsgKind(message)) {
        BusArrmsgKind.Soon -> 0
        is BusArrmsgKind.Eta -> ceil(((kind.minutes ?: 0) * 60 + (kind.seconds ?: 0)) / 60.0).toInt()
        else -> null
    }
}

private fun sumOrNull(values: List<Int?>): Int? {
    var total = 0
    for (v in values) total += v ?: return null
    return total
}

/**
 * 승차 중 상태 문장 「약 N개 정거장.」의 수(A95, 웹 `transitRidingStops` 미러) — 이 구간의 하차역까지. 지금 역에서, 모르면 탄 역에서
 * 센다. 둘 다 모르거나 계획한 승차역이면 구간 전체, 셀 정거장이 없으면 null. 공유 fixture `transit-riding-stops-cases.json`.
 */
fun transitRidingStops(leg: TransitGuideLeg, hereStopIndex: Int?, boardedStopIndex: Int?): Int? {
    val count = leg.stationCount
    val viaLast = leg.viaStops.size - 1
    val here = hereStopIndex?.takeIf { viaLast > 0 && it <= viaLast }
    val boarded = boardedStopIndex?.takeIf { it > 0 && it < viaLast }
    val from = here ?: boarded
    val stops = if (from == null) count else minOf(viaLast - from, count ?: Int.MAX_VALUE)
    return stops?.takeIf { it > 0 }
}

fun transitRemaining(
    route: TransitGuideRoute,
    legIndex: Int,
    phase: TransitPhase,
    remaining: Int?,
    hereStopIndex: Int?,
    lastMessage: String?,
    /** 추적 중이 아니면 승차 중 실시간 잔여·분은 낡은 값이라 모름으로 본다(웹 `signal`, 리뷰 #2). */
    signal: TransitSignal,
    /** 대기·승차 대기 국면의 재선택 승차역 순번. 계획 승차역이 아니면 그 역부터 센다(웹 `boardStopIndex`, 리뷰 #1). */
    boardStopIndex: Int?,
    nowMs: Double,
): TransitRemaining? {
    if (phase == TransitPhase.done || route.legs.isEmpty()) return null
    val index = legIndex.coerceIn(0, route.legs.size - 1)
    val leg = route.legs[index]
    val later = route.legs.drop(index + 1)
    val isLast = index == route.legs.size - 1
    val walkAfter = route.walkAfterMinutes ?: 0

    // 마지막 구간 도착 = 마지막 도보 구간. 남은 도보가 없으면 줄이 없다.
    if (phase == TransitPhase.arrived && isLast) {
        if (walkAfter <= 0) return null
        return TransitRemaining.Walk(walkAfter, transitKstClock(nowMs + walkAfter * 60_000.0))
    }

    val count = leg.stationCount
    val viaLast = leg.viaStops.size - 1
    // 구간 분을 정거장 비율로 나눈다(모르면 null). JS Math.round와 같게 .5는 올림(음수 없음).
    fun share(stops: Int?): Int? {
        val minutes = leg.minutes
        if (stops == null || count == null || count <= 0 || minutes == null) return null
        return (minutes.toDouble() * stops / count).roundToInt()
    }
    val moved = boardStopIndex?.takeIf { it > 0 && it < viaLast }
    val currentStops: Int?
    val currentMinutes: Int?
    // 도착 시각을 말할 수 있는가(위원장 판정 2026-12-05): 대기 국면은 빼고, 승차 대기 국면은 고른 차가 승차 정류장에 오는
    // 분을 더할 수 있을 때만(웹 `arrivalKnown`).
    var arrivalKnown = true
    when (phase) {
        TransitPhase.waiting, TransitPhase.boarding -> {
            val ride: Int?
            if (moved != null) {
                currentStops = viaLast - moved
                ride = share(currentStops)
            } else {
                currentStops = count
                ride = leg.minutes?.let { (if (phase == TransitPhase.waiting) leg.walkBeforeMinutes ?: 0 else 0) + it }
            }
            val wait = if (phase == TransitPhase.boarding && signal == TransitSignal.tracking) {
                transitRidingEtaMinutes(leg.mode, lastMessage)
            } else {
                null
            }
            if (wait == null) arrivalKnown = false
            currentMinutes = if (wait != null && ride != null) ride + wait else ride
        }
        TransitPhase.riding -> {
            val live = signal == TransitSignal.tracking
            val raw = (if (live) remaining else null)
                ?: if (hereStopIndex != null && viaLast > 0 && hereStopIndex <= viaLast) viaLast - hereStopIndex else null
            currentStops = raw?.let { r -> if (count != null) r.coerceIn(0, count) else maxOf(r, 0) }
            currentMinutes = (if (live) transitRidingEtaMinutes(leg.mode, lastMessage) else null) ?: share(currentStops)
        }
        TransitPhase.arrived -> {
            currentStops = 0
            currentMinutes = 0
        }
        TransitPhase.done -> return null
    }

    val laterStops = sumOrNull(later.map { it.stationCount })
    val laterMinutes = sumOrNull(later.map { l -> l.minutes?.let { (l.walkBeforeMinutes ?: 0) + it } })
    val stops = if (currentStops == null || laterStops == null) null else currentStops + laterStops
    val minutes = if (currentMinutes == null || laterMinutes == null) null else currentMinutes + laterMinutes + walkAfter
    return TransitRemaining.Ride(
        stops = stops,
        transfers = later.size,
        minutes = minutes,
        arrival = if (arrivalKnown) minutes?.let { transitKstClock(nowMs + it * 60_000.0) } else null,
    )
}
