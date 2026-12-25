package space.dodoplanet.gildongmu.kit

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail

/** E97 자동 넘김·인계 보유·다시 길찾기 판정 공유 fixture(웹 `guide-advance.test.ts`, Kit `GuideAdvanceTests` 미러). */
class GuideAdvanceTest {
    @Serializable
    private data class AdvanceFile(val cases: List<Case>) {
        /** `expected`는 문자열·불리언·null이다. */
        @Serializable
        data class Case(
            val name: String,
            val fn: String,
            val expected: JsonElement = JsonNull,
            val ticketRouteGen: Int? = null,
            val ticketLeg: Int? = null,
            val routeGen: Int? = null,
            val legIndex: Int? = null,
            val arrived: Boolean? = null,
            val recovering: Boolean? = null,
            val covered: Boolean? = null,
            val speechQueued: Boolean? = null,
            val announcementsFinished: Boolean? = null,
            val deviceSpeaking: Boolean? = null,
            val waitedMs: Int? = null,
            val walkStreaming: Boolean? = null,
            val rideStreaming: Boolean? = null,
            val waitingSpoken: Boolean? = null,
            val idle: Boolean? = null,
            val elapsedMs: Int? = null,
            val phase: String? = null,
            val untrackable: Boolean? = null,
            val hasRidden: Boolean? = null,
        )
    }

    private fun run(c: AdvanceFile.Case) {
        val word = if (c.expected is JsonNull) null else c.expected.jsonPrimitive.content
        when (c.fn) {
            "advance" -> assertEquals(
                word,
                guideAdvanceVerdict(
                    ticketRouteGen = c.ticketRouteGen!!, ticketLeg = c.ticketLeg!!, routeGen = c.routeGen!!,
                    legIndex = c.legIndex, arrived = c.arrived!!, recovering = c.recovering!!, covered = c.covered!!,
                    speechQueued = c.speechQueued!!, announcementsFinished = c.announcementsFinished!!,
                    deviceSpeaking = c.deviceSpeaking!!, waitedMs = c.waitedMs!!,
                ).rawValue,
                c.name,
            )
            "release" -> assertEquals(
                word,
                guideHoldRelease(
                    walkStreaming = c.walkStreaming!!, rideStreaming = c.rideStreaming!!,
                    waitingSpoken = c.waitingSpoken!!, idle = c.idle!!, elapsedMs = c.elapsedMs!!,
                )?.rawValue,
                c.name,
            )
            "recovery" -> assertEquals(
                c.expected.jsonPrimitive.boolean,
                guideRecoveryOffered(
                    phase = TransitPhase.valueOf(c.phase!!), untrackable = c.untrackable!!, hasRidden = c.hasRidden!!,
                ),
                c.name,
            )
            "lastRide" -> assertEquals(
                c.expected.jsonPrimitive.boolean,
                guideRecoveryUsesLastRide(phase = TransitPhase.valueOf(c.phase!!), untrackable = c.untrackable!!),
                c.name,
            )
            else -> fail("모르는 fn: ${c.fn}")
        }
    }

    @Test fun sharedCases() {
        val cases = Fixtures.sharedJson("guide-advance-cases.json", AdvanceFile.serializer()).cases
        assertTrue(cases.size >= 34)
        cases.forEach(::run)
    }
}
