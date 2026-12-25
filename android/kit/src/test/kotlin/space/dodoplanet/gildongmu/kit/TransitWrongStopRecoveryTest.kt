package space.dodoplanet.gildongmu.kit

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonPrimitive
import space.dodoplanet.gildongmu.kit.models.TransitLegStop
import space.dodoplanet.gildongmu.kit.models.TransitRoute
import space.dodoplanet.gildongmu.kit.models.TransitRouteLeg
import space.dodoplanet.gildongmu.kit.models.TransitRouteResult
import space.dodoplanet.gildongmu.kit.models.TransitRouteSummary
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * E78 다시 길찾기 판정 공유 fixture(웹 `transit-recovery.test.ts`, Kit `TransitWrongStopRecoveryTests` 미러,
 * spec 2026-11-07-e78-wrong-stop-recovery-design.md §3·§5·§8). 좌표는 합성이다.
 */
class TransitWrongStopRecoveryTest {
    @Serializable
    private data class RecoveryFile(val cases: List<Case>) {
        @Serializable
        data class Leg(val mode: String, val trackMode: String? = null)

        @Serializable
        data class Route(val key: String, val lines: List<String?>)

        /** `expected`는 불리언·정수·문자열·null이다. */
        @Serializable
        data class Case(
            val name: String,
            val fn: String,
            val expected: JsonElement = JsonNull,
            val phase: String? = null,
            val untrackable: Boolean? = null,
            val inJourney: Boolean? = null,
            val legs: List<Leg>? = null,
            val candidates: List<List<Leg>?>? = null,
            val recommended: Route? = null,
            val alternatives: List<Route>? = null,
        )
    }

    private fun guideLeg(c: RecoveryFile.Leg): TransitGuideLeg {
        val board = TransitLegStop(name = "가", lat = 37.5, lng = 127.0)
        val alight = TransitLegStop(name = "나", lat = 37.51, lng = 127.0)
        return TransitGuideLeg(
            mode = c.mode, lineName = if (c.mode == "bus") "100" else "수도권 2호선",
            trackMode = c.trackMode?.let { TransitTrackMode.valueOf(it) },
            boardName = "가", alightName = "나", boardStop = board, alightStop = alight, viaStops = listOf(board, alight),
            stationCount = 1, routeId = null, wayCode = null, walkBeforeMinutes = null, quickExit = null,
        )
    }

    private fun guideRoute(legs: List<RecoveryFile.Leg>) =
        TransitGuideRoute(legs = legs.map { guideLeg(it) }, walkAfterMinutes = null)

    private fun transitRoute(r: RecoveryFile.Route) = TransitRoute(
        summary = TransitRouteSummary(totalMinutes = 20, fare = 1500, transfers = 0, walkMinutes = 0),
        legs = r.lines.map { line ->
            TransitRouteLeg(
                mode = "bus", lineName = line, fromName = "가", toName = "나", stationCount = 1, minutes = 5,
                stops = listOf(
                    TransitLegStop(name = "가", lat = 37.5, lng = 127.0),
                    TransitLegStop(name = "나", lat = 37.51, lng = 127.0),
                ),
            )
        },
        routeKey = r.key,
    )

    private fun run(c: RecoveryFile.Case) {
        val label = "${c.fn}: ${c.name}"
        val value = if (c.expected is JsonNull) null else c.expected.jsonPrimitive
        when (c.fn) {
            "offered" -> assertEquals(
                value!!.boolean,
                transitRecoveryOffered(TransitPhase.valueOf(c.phase!!), untrackable = c.untrackable!!, inJourney = c.inJourney!!),
                label,
            )
            "origin" -> assertEquals(value!!.content, transitRecoveryOrigin(guideLeg(c.legs!!.first())).name, label)
            "guidable" -> assertEquals(value!!.boolean, transitRouteGuidable(guideRoute(c.legs!!)), label)
            "pick" -> assertEquals(
                value?.int, transitRecoveryPickIndex(c.candidates!!.map { legs -> legs?.let { guideRoute(it) } }), label,
            )
            "route" -> assertEquals(
                value?.content,
                transitRecoveryRoute(
                    TransitRouteResult(
                        transitRoute(c.recommended!!), c.alternatives!!.map { transitRoute(it) }, totalCandidates = 2,
                    ),
                )?.routeKey,
                label,
            )
            else -> fail("모르는 fn: ${c.fn}")
        }
    }

    @Test fun `공유 fixture 전부`() {
        val cases = Fixtures.sharedJson("transit-recovery-cases.json", RecoveryFile.serializer()).cases
        assertTrue(cases.size >= 27, "케이스가 ${cases.size}개뿐이다")
        for (c in cases) run(c)
    }
}
