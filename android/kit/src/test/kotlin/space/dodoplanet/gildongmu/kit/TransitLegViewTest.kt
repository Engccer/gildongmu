package space.dodoplanet.gildongmu.kit

import kotlinx.serialization.Serializable
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail

/** A93 보는 구간·도착 창 조건 — 공유 fixture `transit-leg-view-cases.json` 전 케이스를 돈다. */
class TransitLegViewTest {
    @Serializable
    private data class Viewed(val kind: String, val index: Int? = null)

    @Serializable
    private data class Expected(val previous: Viewed? = null, val next: Viewed? = null)

    @Serializable
    private data class Case(
        val name: String,
        val fn: String,
        val viewed: Viewed? = null,
        val current: Int? = null,
        val legCount: Int? = null,
        val hasAfterRide: Boolean? = null,
        val phase: String? = null,
        val answered: Boolean? = null,
        val recoveryPending: Boolean? = null,
        val expected: kotlinx.serialization.json.JsonElement,
    )

    @Serializable
    private data class CaseFile(val cases: List<Case>)

    private fun viewed(v: Viewed?): TransitViewed? = when (v?.kind) {
        null -> null
        "leg" -> TransitViewed.Leg(v.index ?: fail("leg에 index 없음"))
        "afterRide" -> TransitViewed.AfterRide
        else -> fail("미지 kind ${v.kind}")
    }

    @Test fun `공유 fixture 전 케이스`() {
        val file = Fixtures.sharedJson("transit-leg-view-cases.json", CaseFile.serializer())
        assertTrue(file.cases.size >= 16) // 공회전 방지
        for (c in file.cases) {
            when (c.fn) {
                "step" -> {
                    val exp = KitJson.decodeFromJsonElement(Expected.serializer(), c.expected)
                    val out = transitLegViewStep(
                        viewed(c.viewed),
                        c.current ?: fail("current"),
                        c.legCount ?: fail("legCount"),
                        c.hasAfterRide ?: fail("hasAfterRide"),
                    )
                    assertEquals(TransitLegViewStep(viewed(exp.previous), viewed(exp.next)), out, c.name)
                }
                "promptDue" -> {
                    val phase = TransitPhase.entries.firstOrNull { it.name == c.phase } ?: fail("미지 phase ${c.phase}")
                    val out = transitArrivalPromptDue(phase, c.answered ?: fail("answered"), c.recoveryPending ?: fail("recoveryPending"))
                    assertEquals(KitJson.decodeFromJsonElement(kotlinx.serialization.serializer<Boolean>(), c.expected), out, c.name)
                }
                else -> fail("unknown fn ${c.fn}")
            }
        }
    }
}
