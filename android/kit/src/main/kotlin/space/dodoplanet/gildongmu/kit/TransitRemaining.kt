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

fun transitRemaining(
    route: TransitGuideRoute,
    legIndex: Int,
    phase: TransitPhase,
    remaining: Int?,
    hereStopIndex: Int?,
    lastMessage: String?,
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
    val currentStops: Int?
    val currentMinutes: Int?
    when (phase) {
        TransitPhase.waiting -> {
            currentStops = count
            currentMinutes = leg.minutes?.let { (leg.walkBeforeMinutes ?: 0) + it }
        }
        TransitPhase.boarding -> {
            currentStops = count
            currentMinutes = leg.minutes
        }
        TransitPhase.riding -> {
            val viaLast = leg.viaStops.size - 1
            val raw = remaining
                ?: if (hereStopIndex != null && viaLast > 0 && hereStopIndex <= viaLast) viaLast - hereStopIndex else null
            currentStops = raw?.let { r -> if (count != null) r.coerceIn(0, count) else maxOf(r, 0) }
            val eta = transitRidingEtaMinutes(leg.mode, lastMessage)
            val minutes = leg.minutes
            currentMinutes = eta
                ?: if (currentStops != null && count != null && count > 0 && minutes != null) {
                    // JS Math.round와 같게 .5는 올림(음수 없음) — roundToInt는 양수 .5를 올린다.
                    (minutes.toDouble() * currentStops / count).roundToInt()
                } else {
                    null
                }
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
        arrival = minutes?.let { transitKstClock(nowMs + it * 60_000.0) },
    )
}
