package space.dodoplanet.gildongmu.kit

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import space.dodoplanet.gildongmu.kit.models.TransitLegStop
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail

/** E97 구간 목록·이웃 공유 fixture(웹 `guide-segments.test.ts`, Kit `GuideSegmentsTests` 미러). */
class GuideSegmentsTest {
    @Serializable
    private data class SegmentFile(val cases: List<Case>) {
        @Serializable
        data class Leg(val walk: Int?, val board: List<Double>?, val alight: List<Double>?)

        @Serializable
        data class Journey(val startsWithTaxi: Boolean, val alightDesignated: Boolean, val hasEgressWalk: Boolean)

        /** `expected`는 fn마다 모양이 다르다. */
        @Serializable
        data class Case(
            val name: String,
            val fn: String,
            val legs: List<Leg>? = null,
            val walkAfter: Int? = null,
            val journey: Journey? = null,
            val startsAboard: Boolean? = null,
            val dest: List<Double>? = null,
            val expected: JsonElement = JsonNull,
            val viewed: Int? = null,
            val current: Int? = null,
            val count: Int? = null,
            val segments: List<String>? = null,
            val target: String? = null,
            val leg: Int? = null,
            val expectedWalks: List<Int?>? = null,
            val index: Int? = null,
            val newWalk: Int? = null,
            val journeyStage: String? = null,
            val walkingToLeg: Int? = null,
            val rideLeg: Int? = null,
            val walkingToDest: Boolean? = null,
        )
    }

    /** fixture의 구간 글자("ride:1") ↔ 구간. */
    private fun toKey(s: GuideSegment): String = when (s) {
        GuideSegment.TaxiIn -> "taxiIn"
        GuideSegment.AccessWalk -> "accessWalk"
        is GuideSegment.WalkBefore -> "walkBefore:${s.leg}"
        is GuideSegment.Ride -> "ride:${s.leg}"
        GuideSegment.FinalWalk -> "finalWalk"
        GuideSegment.EgressWalk -> "egressWalk"
        GuideSegment.TaxiOut -> "taxiOut"
    }

    private fun fromKey(key: String): GuideSegment {
        val parts = key.split(":")
        return when (parts[0]) {
            "taxiIn" -> GuideSegment.TaxiIn
            "accessWalk" -> GuideSegment.AccessWalk
            "walkBefore" -> GuideSegment.WalkBefore(parts[1].toInt())
            "ride" -> GuideSegment.Ride(parts[1].toInt())
            "finalWalk" -> GuideSegment.FinalWalk
            "egressWalk" -> GuideSegment.EgressWalk
            "taxiOut" -> GuideSegment.TaxiOut
            else -> fail("모르는 구간: $key")
        }
    }

    private fun stop(name: String, at: List<Double>?): TransitLegStop? =
        at?.let { TransitLegStop(name = name, lat = it[0], lng = it[1]) }

    private fun routeOf(c: SegmentFile.Case): TransitGuideRoute = TransitGuideRoute(
        legs = c.legs!!.mapIndexed { i, l ->
            TransitGuideLeg(
                mode = "bus", lineName = "100", trackMode = TransitTrackMode.seoulBus,
                boardName = "승차$i", alightName = "하차$i",
                boardStop = stop("승차$i", l.board), alightStop = stop("하차$i", l.alight),
                viaStops = emptyList(), stationCount = null, routeId = null, wayCode = null, walkBeforeMinutes = l.walk,
            )
        },
        walkAfterMinutes = c.walkAfter,
    )

    private fun word(el: JsonElement): String? = if (el is JsonNull) null else el.jsonPrimitive.content

    private fun number(el: JsonElement?): Int? = (el as? JsonPrimitive)?.intOrNull

    private fun run(c: SegmentFile.Case) {
        when (c.fn) {
            "segments" -> {
                val got = guideSegments(
                    route = routeOf(c),
                    journey = c.journey?.let { JourneyShape(it.startsWithTaxi, it.alightDesignated, it.hasEgressWalk) },
                    startsAboard = c.startsAboard!!, dest = c.dest?.let { RoutePoint(it[0], it[1]) },
                )
                assertEquals(c.expected.jsonArray.map { it.jsonPrimitive.content }, got.map(::toKey), c.name)
            }
            "step" -> {
                val expect = c.expected.jsonObject
                assertEquals(
                    GuideSegmentStep(number(expect["previous"]), number(expect["next"])),
                    guideSegmentStep(viewed = c.viewed, current = c.current!!, count = c.count!!),
                    c.name,
                )
            }
            "index" -> assertEquals(
                number(c.expected),
                guideSegmentIndex(c.segments!!.map(::fromKey), target = fromKey(c.target!!)),
                c.name,
            )
            "rideRoute" -> {
                val got = guideRideRoute(
                    route = routeOf(c), segments = c.segments!!.map(::fromKey), leg = c.leg!!, current = c.current,
                )
                assertEquals(c.expectedWalks, got.legs.map { it.walkBeforeMinutes }, c.name)
                assertEquals(c.walkAfter, got.walkAfterMinutes, c.name)
            }
            "withLeg" -> {
                val route = routeOf(c)
                val index = c.index!!
                val leg = route.legs[0].copy(lineName = "바뀐 노선", walkBeforeMinutes = c.newWalk)
                val got = guideRouteWithLeg(route, index = index, leg = leg)
                assertEquals(c.expectedWalks, got.legs.map { it.walkBeforeMinutes }, c.name)
                if (index < route.legs.size) assertEquals("바뀐 노선", got.legs[index].lineName, c.name)
                else assertEquals(route, got, c.name)
            }
            "guided" -> {
                val got = guideGuidedSegment(
                    journeyStage = c.journeyStage?.let { JourneyStage.fromRawValue(it) ?: fail("모르는 단계 $it") },
                    walkingToLeg = c.walkingToLeg, rideLeg = c.rideLeg, walkingToDest = c.walkingToDest!!,
                )
                assertEquals(word(c.expected), got?.let(::toKey), c.name)
            }
            else -> fail("모르는 fn: ${c.fn}")
        }
    }

    @Test fun sharedCases() {
        val cases = Fixtures.sharedJson("guide-segments-cases.json", SegmentFile.serializer()).cases
        assertTrue(cases.size >= 42)
        cases.forEach(::run)
    }
}
