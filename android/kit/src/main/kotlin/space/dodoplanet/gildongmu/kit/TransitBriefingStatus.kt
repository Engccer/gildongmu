package space.dodoplanet.gildongmu.kit

/** 원래 경로 브리핑의 구간별 진행 표시(E95 ④) — 지난·지금·남은. */
enum class TransitBriefingLegStatus { done, current, upcoming }

/**
 * 원래 경로(`route.briefing`)의 구간마다 지난·지금·남은. briefing이 없거나 그 탑승 구간 수가 route.legs.size와 다르면 null.
 *
 * 탑승 구간은 탑승 순번 k로 센다. 도보 구간은 뒤에 탑승이 오면 그 탑승 순번의 승차 전 도보이고(대기 국면에서
 * `walkBeforeMinutes`가 남아 있으면 지금, 이미 소비됐으면 지난), 뒤에 탑승이 없으면 마지막 도보다.
 */
fun transitBriefingLegStatuses(
    route: TransitGuideRoute,
    legIndex: Int,
    phase: TransitPhase,
): List<TransitBriefingLegStatus>? {
    val briefing = route.briefing ?: return null
    val rideCount = briefing.legs.count { it.mode != "walk" }
    if (rideCount != route.legs.size || rideCount <= 0) return null
    val cur = minOf(maxOf(legIndex, 0), rideCount - 1)
    val finished = phase == TransitPhase.done

    val statuses = ArrayList<TransitBriefingLegStatus>()
    var k = 0
    for ((i, leg) in briefing.legs.withIndex()) {
        if (leg.mode != "walk") {
            statuses.add(
                if (finished || k < cur) TransitBriefingLegStatus.done
                else if (k == cur) TransitBriefingLegStatus.current
                else TransitBriefingLegStatus.upcoming,
            )
            k += 1
            continue
        }
        val hasLaterRide = briefing.legs.subList(i + 1, briefing.legs.size).any { it.mode != "walk" }
        if (hasLaterRide) {
            // k = 이 도보 뒤 첫 탑승 순번(탑승을 지날 때만 늘어난다).
            val walkBefore = route.legs[k].walkBeforeMinutes
            if (finished || k < cur || (k == cur && (phase != TransitPhase.waiting || walkBefore == null))) {
                statuses.add(TransitBriefingLegStatus.done)
            } else if (k == cur && phase == TransitPhase.waiting && walkBefore != null) {
                statuses.add(TransitBriefingLegStatus.current)
            } else {
                statuses.add(TransitBriefingLegStatus.upcoming)
            }
        } else {
            if (finished) statuses.add(TransitBriefingLegStatus.done)
            else if (cur == rideCount - 1 && phase == TransitPhase.arrived) statuses.add(TransitBriefingLegStatus.current)
            else statuses.add(TransitBriefingLegStatus.upcoming)
        }
    }
    return statuses
}
