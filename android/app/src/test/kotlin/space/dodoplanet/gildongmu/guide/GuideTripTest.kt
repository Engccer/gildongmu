package space.dodoplanet.gildongmu.guide

import space.dodoplanet.gildongmu.directions.CatalogStrings
import space.dodoplanet.gildongmu.kit.BeaconDest
import space.dodoplanet.gildongmu.kit.GuideSegment
import space.dodoplanet.gildongmu.kit.JourneyShape
import space.dodoplanet.gildongmu.kit.buildTransitGuideRoute
import space.dodoplanet.gildongmu.kit.models.EgressKind
import space.dodoplanet.gildongmu.kit.models.TransitLegExit
import space.dodoplanet.gildongmu.kit.models.TransitLegStop
import space.dodoplanet.gildongmu.kit.models.TransitRoute
import space.dodoplanet.gildongmu.kit.models.TransitRouteLeg
import space.dodoplanet.gildongmu.kit.models.TransitRouteSummary
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

internal fun e97Stops(vararg names: String) = names.mapIndexed { i, n -> TransitLegStop(name = n, lat = 37.5 + i * 0.01, lng = 127.0 + i * 0.01) }

internal fun e97Ride(from: String, to: String, line: String, exit: String? = null) = TransitRouteLeg(
    mode = "subway", lineName = line, fromName = from, toName = to, stationCount = 3, minutes = 10, serviceWayCode = 2,
    stops = e97Stops(from, "가상중간", to), exit = exit?.let { TransitLegExit(alight = it) },
)

internal fun e97Walk(minutes: Int) = TransitRouteLeg(mode = "walk", minutes = minutes)

internal fun e97Route(vararg legs: TransitRouteLeg, key: String = "e97") = TransitRoute(
    summary = TransitRouteSummary(totalMinutes = 40, fare = 1500, transfers = 1, walkMinutes = 8, departName = "가상출발", arriveName = "가상종점"),
    legs = legs.toList(), routeKey = key,
)

/** 도보 3분 → 5호선 → 환승 도보 4분 → 9호선(3번 출구) → 도보 5분. */
internal fun e97TwoRides(key: String = "e97") = e97Route(
    e97Walk(3), e97Ride("가상출발", "가상환승", "수도권 5호선"), e97Walk(4), e97Ride("가상환승", "가상종점", "수도권 9호선", exit = "3"), e97Walk(5), key = key,
)

/** 안내 전체의 문맥(E97 D2·D6)과 구간 줄 문장(§4). 순번·이웃·경로 정리 판정은 `:kit` 공유 fixture가 잠근다. */
class GuideTripTest {
    private val strings = CatalogStrings("ko")
    private val home = GuideTripPlace("가상목적지", null, BeaconDest(37.6, 127.1))

    private fun trip(route: TransitRoute = e97TwoRides(), plan: JourneyPlan? = null) = assertNotNull(
        GuideTrip.of(route, plan, startsAboard = false, accessible = false, transitEnd = plan?.transitEnd ?: home, finalDest = plan?.finalDest ?: home),
    )

    private fun GuideTrip.line(index: Int, guided: Int?) = lineText(index, guided, strings, isEn = false)

    @Test fun `구간 줄은 순번과 보기 방향을 먼저 읽고 실제 이동 여부를 단정하지 않는다`() {
        val t = trip()
        assertEquals(
            listOf(GuideSegment.WalkBefore(0), GuideSegment.Ride(0), GuideSegment.WalkBefore(1), GuideSegment.Ride(1), GuideSegment.FinalWalk), t.segments,
        )
        assertEquals("5구간 중 1번째 구간 다시 보기. 가상출발까지 도보 3분.", t.line(0, guided = 1))
        assertEquals("5구간 중 3번째 구간 미리보기. 가상환승까지 도보 4분.", t.line(2, guided = 1))
        assertEquals("5구간 중 4번째 구간 미리보기. 지하철 수도권 9호선, 가상환승에서 가상종점까지. 3개 정거장.", t.line(3, guided = 1))
        assertEquals("5구간 중 5번째 구간 미리보기. 목적지까지 도보 5분", t.line(4, guided = 1).substringBefore(", "))
        assertEquals(true, t.line(4, guided = 1).contains("3번 출구"))
        assertEquals("5구간 중 1번째 구간. 가상출발까지 도보 3분.", t.line(0, guided = null))
        assertEquals("", t.line(9, guided = 1))
    }

    @Test fun `구간 요약은 경로의 정거장 수를 그대로 읽고 값이 없으면 생략한다`() {
        val ride = e97Ride("가상출발", "가상도착", "수도권 2호선")
        fun line(count: Int?) = trip(e97Route(e97Walk(3), ride.copy(stationCount = count))).line(1, guided = 0)
        val summary = "2구간 중 2번째 구간 미리보기. 지하철 수도권 2호선, 가상출발에서 가상도착까지."
        assertEquals("$summary 2개 정거장.", line(2))
        assertEquals(summary, line(null))
    }

    @Test fun `버스를 갈아타면 두 구간 모두 버스 번호와 수단을 말한다`() {
        val t = trip(e97Route(
            e97Walk(3), e97Ride("가상출발", "가상환승", "370").copy(mode = "bus"),
            e97Ride("가상환승", "가상종점", "421").copy(mode = "bus"), e97Walk(5),
        ))
        assertEquals("4구간 중 2번째 구간 미리보기. 370번 버스, 가상출발에서 가상환승까지. 3개 정거장.", t.line(1, guided = 0))
        assertEquals("4구간 중 3번째 구간 미리보기. 421번 버스, 가상환승에서 가상종점까지. 3개 정거장.", t.line(2, guided = 0))
        assertEquals("4구간 중 2번째 구간 다시 보기. 370번 버스, 가상출발에서 가상환승까지. 3개 정거장.", t.line(1, guided = 2))
    }

    @Test fun `구간 줄 - 복합 경로의 자동차와 분 모르는 도보`() {
        val t = trip(route = e97Route(e97Ride("가상출발", "가상도착", "수도권 5호선")), plan = plan(taxiIn = true, egress = EgressKind.exit))
        assertEquals(listOf(GuideSegment.TaxiIn, GuideSegment.AccessWalk, GuideSegment.Ride(0), GuideSegment.EgressWalk, GuideSegment.TaxiOut), t.segments)
        assertEquals("5구간 중 1번째 구간. 가상출발역까지 자동차로 2분.", t.line(0, guided = 0))
        assertEquals("5구간 중 2번째 구간 미리보기. 가상출발역까지 도보.", t.line(1, guided = 0))
        assertEquals("5구간 중 4번째 구간 미리보기. 가상도착역 3번출구까지 도보.", t.line(3, guided = 0))
        assertEquals("5구간 중 5번째 구간 미리보기. 가상목적지까지 자동차로 2분.", t.line(4, guided = 0))
    }

    @Test fun `목적지로 가는 자동차 구간 줄은 영어 화면에서 라틴 표기를 말한다`() {
        val t = trip(route = e97Route(e97Ride("가상출발", "가상도착", "수도권 5호선")), plan = plan(taxiIn = true, egress = EgressKind.exit))
        val line = t.lineText(4, guided = 0, CatalogStrings("en"), isEn = true)
        assertEquals(true, "Gasang Destination" in line, line)
        assertEquals(false, "가상목적지" in line, line)
    }

    @Test fun `노선을 다시 골라도 앞 도보는 남고 구간 수가 줄지 않는다`() {
        val t = trip()
        val picked = assertNotNull(buildTransitGuideRoute(e97Route(e97Ride("가상환승", "가상종점", "수도권 2호선")))).legs.first()
        val next = t.withLeg(picked, 1)
        assertEquals(t.segments, next.segments)
        assertEquals("수도권 2호선", next.route.legs[1].lineName)
        assertEquals(4, next.route.legs[1].walkBeforeMinutes)
    }

    @Test fun `경로를 새로 받으면 앞 자동차는 빠지고, 하차 역을 지정한 복합 경로만 뒤 구간이 남는다`() {
        val fresh = assertNotNull(buildTransitGuideRoute(e97Route(e97Ride("가상중간", "가상도착", "수도권 9호선"))))
        val end = GuideTripPlace("새끝", null, BeaconDest(37.7, 127.2))
        val designated = trip(route = e97Route(e97Ride("가상출발", "가상도착", "수도권 5호선")), plan = plan(taxiIn = true, egress = EgressKind.exit)).withRoute(fresh, end)
        assertEquals(listOf(GuideSegment.Ride(0), GuideSegment.EgressWalk, GuideSegment.TaxiOut), designated.segments)
        assertEquals("가상목적지", designated.finalDest.label)
        assertEquals("Gasang Destination", designated.finalDest.roman)
        assertEquals("새끝", designated.transitEnd.label)
        val plain = trip().withRoute(fresh, end)
        assertEquals("새끝", plain.finalDest.label, "하차 역 지정이 없으면 대중교통의 끝이 목적지다")
        assertEquals(JourneyShape(startsWithTaxi = false, alightDesignated = true, hasEgressWalk = true), designated.shape)
        assertEquals(listOf<GuideSegment>(GuideSegment.Ride(0)), designated.withoutJourney().segments)
    }

    @Test fun `걷기 안내가 따로 서지 않는 자리는 도보 인계가 없다`() {
        val t = trip(route = e97Route(e97Ride("가상출발", "가상환승", "수도권 5호선"), e97Ride("가상환승", "가상종점", "수도권 9호선")))
        assertNull(t.walkHandoff(0))
        assertEquals(4, trip().walkHandoff(1)?.target?.minutes)
    }
}
