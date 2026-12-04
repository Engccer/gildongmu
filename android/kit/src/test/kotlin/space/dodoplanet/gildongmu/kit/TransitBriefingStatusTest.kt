package space.dodoplanet.gildongmu.kit

import space.dodoplanet.gildongmu.kit.TransitBriefingLegStatus.current
import space.dodoplanet.gildongmu.kit.TransitBriefingLegStatus.done
import space.dodoplanet.gildongmu.kit.TransitBriefingLegStatus.upcoming
import space.dodoplanet.gildongmu.kit.models.TransitLegStop
import space.dodoplanet.gildongmu.kit.models.TransitRoute
import space.dodoplanet.gildongmu.kit.models.TransitRouteLeg
import space.dodoplanet.gildongmu.kit.models.TransitRouteSummary
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** 전 과정 브리핑 표식(E95 ④) — Kit `TransitRemainingTests`의 briefing 두 건 미러. */
class TransitBriefingStatusTest {
    private fun rLeg(mode: String, minutes: Int = 5) = TransitRouteLeg(
        mode = mode,
        lineName = if (mode == "walk") null else "2호선",
        fromName = "가",
        toName = "나",
        stationCount = if (mode == "walk") null else 3,
        minutes = minutes,
        stops = if (mode == "walk") null else listOf(
            TransitLegStop(name = "가", lat = 37.5, lng = 127.0),
            TransitLegStop(name = "나", lat = 37.51, lng = 127.01),
        ),
    )

    /** 도보-지하철-도보-지하철-도보. */
    private fun briefingRoute() = TransitRoute(
        summary = TransitRouteSummary(totalMinutes = 30, fare = 1400, transfers = 1, walkMinutes = 9, departName = "가", arriveName = "나"),
        legs = listOf(rLeg("walk"), rLeg("subway"), rLeg("walk"), rLeg("subway"), rLeg("walk")),
        routeKey = "r1",
    )

    @Test
    fun buildCarriesBriefingAndRebuildsKeepIt() {
        val src = briefingRoute()
        val guide = assertNotNull(buildTransitGuideRoute(src))
        assertEquals(src, guide.briefing)
        assertEquals(src, withoutPrewalk(guide).briefing)
        assertEquals(src, withoutWalkBefore(guide, 1).briefing)
        // 직렬화 왕복 + briefing 없는 옛 JSON 디코드
        val back = KitJson.decodeFromString(TransitGuideRoute.serializer(), KitJson.encodeToString(TransitGuideRoute.serializer(), guide))
        assertEquals(src, back.briefing)
        assertNull(TransitGuideRoute(legs = guide.legs, walkAfterMinutes = null).briefing)
    }

    @Test
    fun briefingStatuses() {
        val guide = assertNotNull(buildTransitGuideRoute(briefingRoute()))
        // walkBefore: leg0 = 있음(5), leg1 = 있음(5)
        assertEquals(listOf(current, current, upcoming, upcoming, upcoming), transitBriefingLegStatuses(guide, 0, TransitPhase.waiting))
        val consumed = withoutWalkBefore(guide, 0)
        assertEquals(listOf(done, current, upcoming, upcoming, upcoming), transitBriefingLegStatuses(consumed, 0, TransitPhase.waiting))
        assertEquals(listOf(done, done, done, current, upcoming), transitBriefingLegStatuses(guide, 1, TransitPhase.riding))
        assertEquals(listOf(done, done, done, current, current), transitBriefingLegStatuses(guide, 1, TransitPhase.arrived))
        assertEquals(List(5) { done }, transitBriefingLegStatuses(guide, 1, TransitPhase.done))
        // 탑승 수 불일치·briefing 없음
        val mismatch = TransitGuideRoute(legs = listOf(guide.legs[0]), walkAfterMinutes = null, briefing = briefingRoute())
        assertNull(transitBriefingLegStatuses(mismatch, 0, TransitPhase.waiting))
        assertNull(transitBriefingLegStatuses(TransitGuideRoute(legs = guide.legs, walkAfterMinutes = null), 0, TransitPhase.waiting))
    }
}
