package space.dodoplanet.gildongmu.guide

import space.dodoplanet.gildongmu.directions.Strings
import space.dodoplanet.gildongmu.directions.minutesOf
import space.dodoplanet.gildongmu.kit.BeaconDest
import space.dodoplanet.gildongmu.kit.GuideSegment
import space.dodoplanet.gildongmu.kit.JourneyShape
import space.dodoplanet.gildongmu.kit.JourneyStage
import space.dodoplanet.gildongmu.kit.RoutePoint
import space.dodoplanet.gildongmu.kit.TransitGuideLeg
import space.dodoplanet.gildongmu.kit.TransitGuideRoute
import space.dodoplanet.gildongmu.kit.alightsAtBusStop
import space.dodoplanet.gildongmu.kit.boardsAtBusStop
import space.dodoplanet.gildongmu.kit.buildTransitGuideRoute
import space.dodoplanet.gildongmu.kit.guideRouteWithLeg
import space.dodoplanet.gildongmu.kit.guideSegments
import space.dodoplanet.gildongmu.kit.joinText
import space.dodoplanet.gildongmu.kit.journeyStationDisplayName
import space.dodoplanet.gildongmu.kit.models.CarRouteBriefing
import space.dodoplanet.gildongmu.kit.models.TransitRoute
import space.dodoplanet.gildongmu.kit.transitDisplayLeg
import space.dodoplanet.gildongmu.kit.transitExitBoundLine
import space.dodoplanet.gildongmu.kit.transitOverviewLegLine
import space.dodoplanet.gildongmu.kit.transitPrewalkLabel
import space.dodoplanet.gildongmu.kit.transitPrewalkTarget
import space.dodoplanet.gildongmu.kit.transitTransferWalkTarget

/** 안내가 닿을 자리 하나(iOS `GuideTrip.Place`). `roman`은 목적지 이름의 라틴 표기이고 모르면 null. */
data class GuideTripPlace(val label: String, val roman: String?, val dest: BeaconDest)

/**
 * 대중교통 모델이 안내 전체(E97)에 묻고 알리는 창구 — [GuideSession]이 구현하고 배선한다(iOS는 `GuideSession.shared`를 직접 부른다). 문맥이 없으면(정식 변형) 알림은
 * 모두 아무 일도 하지 않는다.
 */
interface GuideTripHost {
    val trip: GuideTrip?
    /** 도착 국면에 들어섰다. ⚠ 승차 서비스를 내리는 판정보다 먼저 부른다. 반환 = 자동 넘김을 걸었는가. */
    fun transitArrived(): Boolean
    /** 도착 국면을 벗어났거나 세션이 끝났다. */
    fun transitLeftArrival()
    /** 그 구간을 탔다(D7 「한 번이라도 탄 뒤」의 근거). */
    fun transitRode(leg: TransitGuideLeg)
    /** 세션의 구간이 바뀌었다(노선·정류장 재선택, E76). */
    fun tripLegReplaced(leg: TransitGuideLeg, index: Int)
    /** 세션의 경로가 통째로 바뀌었다(다른 경로·목적지 바꾸기·다시 길찾기). */
    fun tripRouteReplaced(route: TransitGuideRoute, transitEnd: GuideTripPlace)
    /** 최종 목적지까지 다시 찾아 복합 경로를 푼다(D7). */
    fun leaveJourney()
}

/**
 * 안내 전체의 문맥(E97 D2, spec `2026-12-26-e97-segment-view-and-auto-advance-design.md`, iOS `GuideTrip` 미러) — 대중교통 안내 하나를 앞뒤 도보·자동차까지
 * 묶은 것이다. [GuideSession]이 들고, 실험 변형에서만 선다(정식 변형에서는 늘 null).
 *
 * 세션의 경로는 걸어온 구간의 도보 분을 지우며 가고 말미 도보에 들어가면 사라진다. 여기 있는 경로는 끝까지 처음 모양 그대로라 구간 수가 줄지 않고 지난 구간도 볼 수
 * 있다. 값은 불변이고 바뀐 사본을 세션이 갈아 끼운다(화면이 그 대입을 관찰한다).
 */
data class GuideTrip(
    /** 앞 도보 분을 지우지 않은 경로. */
    val route: TransitGuideRoute,
    /** 복합 경로의 계획. 하차 역을 지정하지 않은 복합 경로는 마지막 승차에서 세션의 계획이 사라지지만 여기에는 남는다. */
    val plan: JourneyPlan?,
    /** 구간 목록이 보는 복합 경로의 모양. 가는 길에 경로를 새로 찾으면 앞쪽 자동차는 더는 이 여행의 구간이 아니다. */
    val shape: JourneyShape?,
    val startsAboard: Boolean,
    val accessible: Boolean,
    /** 대중교통이 끝나는 곳(하차 역을 지정한 복합 경로면 그 역, 아니면 목적지). */
    val transitEnd: GuideTripPlace,
    val finalDest: GuideTripPlace,
    /** 마지막으로 탄 구간(D7). 보기로 건너뛴 구간은 타지 않았으므로 구간 번호로 가르지 않고 승차 국면이 여기에 적는다. */
    val lastRide: TransitGuideLeg?,
) {
    /** 하차 역을 지정한 복합 경로인가 — 대중교통의 끝이 최종 목적지가 아니다. */
    val alightDesignated: Boolean get() = shape?.alightDesignated == true

    val segments: List<GuideSegment> get() =
        guideSegments(route, shape, startsAboard, dest = RoutePoint(finalDest.dest.lat, finalDest.dest.lng))

    /** 노선·정류장을 다시 골랐다(E76). 앞 도보 분은 문맥의 값을 지킨다. */
    fun withLeg(leg: TransitGuideLeg, index: Int): GuideTrip = copy(route = guideRouteWithLeg(route, index, leg))

    /** 가는 길에 경로를 새로 받았다(다른 경로·목적지 바꾸기·다시 길찾기). 하차 역을 지정한 복합 경로만 뒤쪽 구간이 남는다. */
    fun withRoute(newRoute: TransitGuideRoute, transitEnd: GuideTripPlace): GuideTrip = copy(
        route = newRoute,
        startsAboard = false,
        transitEnd = transitEnd,
        shape = shape?.let { JourneyShape(startsWithTaxi = false, alightDesignated = it.alightDesignated, hasEgressWalk = it.hasEgressWalk) },
        finalDest = if (alightDesignated) finalDest else transitEnd,
    )

    /** 가는 길에 최종 목적지까지 다시 찾았다(D7). 뒤쪽 출구 도보와 자동차는 더는 이 여행의 구간이 아니다. */
    fun withoutJourney(): GuideTrip = copy(shape = null)

    /** 승차 구간 `leg` 앞의 도보로 넘기는 값. 걷기 안내가 따로 서는 도보가 아니면 null. */
    fun walkHandoff(leg: Int): TransitTransferWalkHandoff? {
        val target = walkTarget(leg) ?: return null
        return TransitTransferWalkHandoff(
            route = route, legIndex = leg, target = target, destinationLabel = transitEnd.label, destinationRoman = transitEnd.roman, dest = transitEnd.dest,
            accessible = accessible, lead = null,
        )
    }

    private fun walkTarget(leg: Int) = if (leg == 0) transitPrewalkTarget(route) else transitTransferWalkTarget(route, leg)

    // ── 구간 줄(D6, 문구 §4) ──

    /** 그 순번이 승차 구간이면 그 구간. */
    fun legAt(index: Int): TransitGuideLeg? = (segments.getOrNull(index) as? GuideSegment.Ride)?.let { route.legs.getOrNull(it.leg) }

    /** 넘겨 본 구간의 줄. 어디까지 몇 분인지만 말한다(자동차를 부르는 일이나 요금은 그 구간의 안내가 말한다). */
    fun lineText(index: Int, guided: Int?, strings: Strings, isEn: Boolean): String {
        val segments = segments
        val segment = segments.getOrNull(index) ?: return ""
        val done = guided != null && index < guided
        val summary = joinText(
            summary(segment, strings, isEn),
            if (done) strings.get("transitGuide.overviewLegDone") else strings.get("transitGuide.overviewLegUpcoming"),
        )
        return listOfNotNull(
            strings.get("transitGuide.overviewOrdinal", segments.size.toString(), (index + 1).toString()),
            "$summary.",
            legAt(index)?.stationCount?.let { strings.get("transitGuide.stationCountAbout", it.toString()) },
        ).joinToString(" ")
    }

    private fun summary(segment: GuideSegment, strings: Strings, isEn: Boolean): String {
        val renderer = TransitGuideTextRenderer(strings) { isEn }
        return when (segment) {
            is GuideSegment.Ride -> {
                val display = transitDisplayLeg(route.legs[segment.leg], boardOverrideIndex = null)
                renderer.render(transitOverviewLegLine(isEn = isEn, line = display.line, board = display.board, alight = display.alight))
            }
            is GuideSegment.WalkBefore -> walkTarget(segment.leg)?.let { target ->
                val label = transitPrewalkLabel(target)
                strings.get("route.transit.legWalkToNoDistance", if (isEn) label.en ?: label.ko else label.ko, target.minutes.toString())
            } ?: ""
            GuideSegment.FinalWalk -> joinText(
                route.walkAfterMinutes?.let { strings.get("route.transit.legWalkToDestNoDistance", it.toString()) },
                route.legs.lastOrNull()?.let { transitDisplayLeg(it, boardOverrideIndex = null).exitAlight }
                    ?.let { renderer.render(transitExitBoundLine(isEn = isEn, exit = it, sentence = false)) },
            )
            GuideSegment.TaxiIn -> carSummary(plan?.boardLabel, plan?.variant?.taxiIn, strings)
            GuideSegment.AccessWalk -> plan?.boardLabel?.let { strings.get("transitGuide.segmentWalk", it) } ?: ""
            GuideSegment.EgressWalk -> plan?.egress?.let { strings.get("transitGuide.segmentWalk", it.placeName) } ?: ""
            GuideSegment.TaxiOut -> carSummary(plan?.destLabel, plan?.egress?.taxiOut, strings)
        }
    }

    private fun carSummary(name: String?, briefing: CarRouteBriefing?, strings: Strings): String =
        if (name == null || briefing == null) name ?: "" else strings.get("transitGuide.segmentCar", name, minutesOf(briefing).toString())

    companion object {
        /** 안내할 수 있는 승차 구간이 없는 경로면 null. ⚠ 부르는 자리는 `GuideSession.setTrip` 하나다(실험 게이트가 거기 있다). */
        fun of(
            route: TransitRoute, plan: JourneyPlan?, startsAboard: Boolean, accessible: Boolean, transitEnd: GuideTripPlace, finalDest: GuideTripPlace,
        ): GuideTrip? = buildTransitGuideRoute(route)?.let {
            GuideTrip(
                route = it, plan = plan, shape = plan?.shape, startsAboard = startsAboard, accessible = accessible, transitEnd = transitEnd, finalDest = finalDest,
                lastRide = null,
            )
        }
    }
}

/** 타는 곳의 이름. 정류장이면 「역」을 붙이지 않는다. */
val JourneyPlan.boardLabel: String?
    get() = variant.boardStation?.let { if (variant.boardsAtBusStop) it.name else journeyStationDisplayName(it.name) + "역" }

/** 대중교통 구간의 끝. 역 B를 지정했으면 그 역이다(말미 도보는 출구 도보·택시가 잇는다). */
val JourneyPlan.transitEnd: GuideTripPlace
    get() {
        val alight = (if (shape.alightDesignated) variant.alightStation else null) ?: return finalDest
        return GuideTripPlace(
            label = if (variant.alightsAtBusStop) alight.name else journeyStationDisplayName(alight.name) + "역",
            roman = null, dest = BeaconDest(alight.coord.lat, alight.coord.lng),
        )
    }

/** 복합 경로는 ko 전용이라 라틴 표기 축이 없다([JourneyPlan] §2-2). */
val JourneyPlan.finalDest: GuideTripPlace get() = GuideTripPlace(label = destLabel, roman = null, dest = dest)

/** 복합 경로에서 이 구간이 속한 단계. 말미 도보는 복합 경로가 끝난 뒤의 일이라 null이다. */
val GuideSegment.journeyStage: JourneyStage?
    get() = when (this) {
        GuideSegment.TaxiIn -> JourneyStage.taxiIn
        GuideSegment.AccessWalk -> JourneyStage.access
        is GuideSegment.WalkBefore, is GuideSegment.Ride -> JourneyStage.transit
        GuideSegment.EgressWalk -> JourneyStage.egress
        GuideSegment.TaxiOut -> JourneyStage.taxiOut
        GuideSegment.FinalWalk -> null
    }
