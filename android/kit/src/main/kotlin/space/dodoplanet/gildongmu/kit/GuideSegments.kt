package space.dodoplanet.gildongmu.kit

// 안내 전체의 구간 목록과 이웃 계산(E97 D1, spec `2026-12-26-e97-segment-view-and-auto-advance-design.md`) — 순수,
// Kit `GuideSegments.swift` 미러(웹 `src/lib/guide-segments.ts`). 자동차·도보·승차를 모두 한 구간으로 센다(위원장 판정 ①).
// 공유 fixture `guide-segments-cases.json`이 동조를 강제한다.
//
// ⚠ 경로는 **앞 도보 분을 지우지 않은 것**을 넘긴다. 걸어온 구간의 도보 분을 지운 세션 경로(`withoutWalkBefore`)를 넘기면
// 진행 중에 구간 수가 줄어든다.

/** sealed 케이스는 PascalCase(Swift `.taxiIn`·`.walkBefore(Int)` …). */
sealed interface GuideSegment {
    /** 승차 지점까지 자동차. */
    data object TaxiIn : GuideSegment

    /** 자동차에서 내린 자리에서 승차 지점까지. 30m 안이면 시작할 때 건너뛰지만 목록에는 있다. */
    data object AccessWalk : GuideSegment

    /** 승차 구간 `leg` 앞의 도보(0이면 승차 전, 그 밖은 환승). */
    data class WalkBefore(val leg: Int) : GuideSegment

    data class Ride(val leg: Int) : GuideSegment

    /** 마지막 하차 뒤 목적지까지. */
    data object FinalWalk : GuideSegment

    /** 내린 역의 출구나 승강장까지. */
    data object EgressWalk : GuideSegment

    data object TaxiOut : GuideSegment
}

data class GuideSegmentStep(val previous: Int?, val next: Int?)

/**
 * 마지막 하차 뒤의 도보를 한 구간으로 세는가. 환승 도보와 같은 기준이다: 하차 지점에서 목적지까지 직선 30m 미만이면 세지 않고, 하차 좌표를 모르면 센다. 역을
 * 목적지로 고르면 경로 제공자는 1m짜리 도보를 붙여 준다 — 세면 도착한 사람을 다시 걷게 한다.
 */
private fun countsFinalWalk(route: TransitGuideRoute, dest: RoutePoint?): Boolean {
    if (dest == null || route.walkAfterMinutes == null) return false
    val from = route.legs.lastOrNull()?.alightStop?.takeIf { isUsableStopCoord(it) } ?: return true
    return transferWalkDistanceQualifies(haversineMeters(lat1 = from.lat, lng1 = from.lng, lat2 = dest.lat, lng2 = dest.lng))
}

/**
 * 구간 목록. 걷기 안내가 따로 서지 않는 도보는 세지 않고 다음 승차 구간에 붙는다.
 * `startsAboard`: 지금 탄 열차에서 시작한다(E71) — 첫 승차 앞에 걸을 길이 없다.
 */
fun guideSegments(route: TransitGuideRoute, journey: JourneyShape?, startsAboard: Boolean, dest: RoutePoint?): List<GuideSegment> {
    val out = mutableListOf<GuideSegment>()
    if (journey?.startsWithTaxi == true) {
        out += GuideSegment.TaxiIn
        out += GuideSegment.AccessWalk
    }
    for (leg in route.legs.indices) {
        val walks = if (leg == 0) {
            journey?.startsWithTaxi != true && !startsAboard && transitPrewalkTarget(route) != null
        } else {
            transitTransferWalkTarget(route, leg) != null
        }
        if (walks) out += GuideSegment.WalkBefore(leg)
        out += GuideSegment.Ride(leg)
    }
    if (journey?.alightDesignated == true) {
        if (journey.hasEgressWalk) out += GuideSegment.EgressWalk
        out += GuideSegment.TaxiOut
    } else if (countsFinalWalk(route, dest)) {
        out += GuideSegment.FinalWalk
    }
    return out
}

/** 지금 보는 자리의 앞뒤 순번. `viewed`가 null이면 안내 중인 구간을 보고 있다. */
fun guideSegmentStep(viewed: Int?, current: Int, count: Int): GuideSegmentStep {
    val at = viewed ?: current
    return GuideSegmentStep(previous = if (at > 0) at - 1 else null, next = if (at + 1 < count) at + 1 else null)
}

/** 구간의 순번. 따로 세지 않는 도보(`WalkBefore`)는 그 승차 구간의 순번이다. 목록에 없으면 null. */
fun guideSegmentIndex(segments: List<GuideSegment>, target: GuideSegment): Int? {
    val found = segments.indexOf(target)
    if (found >= 0) return found
    return if (target is GuideSegment.WalkBefore) guideSegmentIndex(segments, GuideSegment.Ride(target.leg)) else null
}

/**
 * 지금 안내 중인 구간. 저장하지 않고 상태에서 유도한다 — 저장하면 자동 연결마다 갱신을 빠뜨릴 자리가 생긴다(D2).
 * `walkingToLeg`: 승차 전·환승 도보로 걸어가는 승차 구간. 복합 경로의 대중교통 단계 안에서도 선다.
 */
fun guideGuidedSegment(journeyStage: JourneyStage?, walkingToLeg: Int?, rideLeg: Int?, walkingToDest: Boolean): GuideSegment? {
    if (walkingToLeg != null) return GuideSegment.WalkBefore(walkingToLeg)
    return when (journeyStage) {
        JourneyStage.taxiIn -> GuideSegment.TaxiIn
        JourneyStage.access -> GuideSegment.AccessWalk
        JourneyStage.egress -> GuideSegment.EgressWalk
        JourneyStage.taxiOut -> GuideSegment.TaxiOut
        JourneyStage.transit -> GuideSegment.Ride(rideLeg ?: 0)
        null -> when {
            rideLeg != null -> GuideSegment.Ride(rideLeg)
            walkingToDest -> GuideSegment.FinalWalk
            else -> null
        }
    }
}

/** 문맥 경로의 구간 하나를 바꾼다(노선·정류장 재선택, E76). 앞 도보 분은 문맥의 값을 지킨다. 범위 밖이면 그대로. */
fun guideRouteWithLeg(route: TransitGuideRoute, index: Int, leg: TransitGuideLeg): TransitGuideRoute {
    if (index !in route.legs.indices) return route
    val legs = route.legs.toMutableList()
    legs[index] = leg.copy(walkBeforeMinutes = legs[index].walkBeforeMinutes)
    return route.copy(legs = legs)
}

/**
 * 승차 구간 `leg`부터 안내할 때 쓸 경로 — 문맥의 경로에서 그 구간 앞 도보 분만 지운다. 지우는 때는 그 도보가 따로 센 구간일
 * 때(걷기를 건너뛰고 골랐거나 막 걸었다)와 뒤로 갈 때(이미 걸었다)다. 자동차로 시작하면 첫 승차 앞은 접근 도보가 맡는다.
 *
 * ⚠ `route`는 세션의 경로가 아니라 문맥의 경로다. 세션의 경로는 걸어온 도보 분을 지우며 가므로, 그것으로 뒤로 갔다가 다시 오면
 * 환승 도보가 빠진다.
 */
fun guideRideRoute(route: TransitGuideRoute, segments: List<GuideSegment>, leg: Int, current: Int?): TransitGuideRoute {
    val ride = guideSegmentIndex(segments, GuideSegment.Ride(leg))
    val backward = current != null && ride != null && ride < current
    val walked = GuideSegment.WalkBefore(leg) in segments || (leg == 0 && GuideSegment.AccessWalk in segments) || backward
    return if (walked) withoutWalkBefore(route, leg) else route
}
