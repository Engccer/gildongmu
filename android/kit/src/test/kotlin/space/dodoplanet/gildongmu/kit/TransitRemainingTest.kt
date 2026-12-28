package space.dodoplanet.gildongmu.kit

import kotlinx.serialization.Serializable
import space.dodoplanet.gildongmu.kit.models.QuickExit
import space.dodoplanet.gildongmu.kit.models.QuickExitDoor
import space.dodoplanet.gildongmu.kit.models.TransitLegStop
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * 남은 정거장·시간(E95 ③) — Kit `TransitRemainingTests` 미러. 공유 fixture(`transit-remaining-cases.json`)로 판정과
 * 줄 조각(키·인자)을 함께 대조하고, 탈 칸 문장(`quickBoardText`)을 시험한다.
 */
class TransitRemainingTest {
    @Serializable
    private data class FxLeg(
        val mode: String,
        val stationCount: Int? = null,
        val minutes: Int? = null,
        val walkBeforeMinutes: Int? = null,
        val viaStopCount: Int,
    )

    @Serializable
    private data class FxRoute(val legs: List<FxLeg>, val walkAfterMinutes: Int? = null)

    @Serializable
    private data class FxClock(val hour: Int, val minute: Int)

    @Serializable
    private data class FxExpected(
        val kind: String,
        val stops: Int? = null,
        val transfers: Int? = null,
        val minutes: Int? = null,
        val arrival: FxClock? = null,
    )

    @Serializable
    private data class FxPart(val key: String, val args: List<String>)

    @Serializable
    private data class FxCase(
        val name: String,
        val route: FxRoute,
        val legIndex: Int,
        val phase: String,
        val remaining: Int? = null,
        val hereStopIndex: Int? = null,
        val lastMessage: String? = null,
        val signal: String,
        val boardStopIndex: Int? = null,
        val nowMs: Double,
        val expected: FxExpected? = null,
        val lineParts: List<FxPart>,
    )

    @Serializable
    private data class FxFile(val cases: List<FxCase>)

    private fun toRoute(r: FxRoute) = TransitGuideRoute(
        legs = r.legs.map { l ->
            TransitGuideLeg(
                mode = l.mode, lineName = "노선",
                trackMode = if (l.mode == "subway") TransitTrackMode.subway else TransitTrackMode.seoulBus,
                boardName = "서울역", alightName = "시청", boardStop = null, alightStop = null,
                viaStops = List(l.viaStopCount) { TransitLegStop(name = "역$it", lat = 0.0, lng = 0.0) },
                stationCount = l.stationCount, routeId = null, wayCode = null, walkBeforeMinutes = l.walkBeforeMinutes,
                minutes = l.minutes,
            )
        },
        walkAfterMinutes = r.walkAfterMinutes,
    )

    @Test fun `공유 fixture 전 케이스`() {
        val cases = Fixtures.sharedJson("transit-remaining-cases.json", FxFile.serializer()).cases
        assertTrue(cases.size >= 15)
        for (c in cases) {
            val result = transitRemaining(
                toRoute(c.route), c.legIndex,
                TransitPhase.entries.firstOrNull { it.name == c.phase } ?: fail("미지 phase ${c.phase}"),
                c.remaining, c.hereStopIndex, c.lastMessage,
                TransitSignal.entries.firstOrNull { it.name == c.signal } ?: fail("미지 signal ${c.signal}"),
                c.boardStopIndex, c.nowMs,
            )
            val e = c.expected
            val expected: TransitRemaining? = when {
                e == null -> null
                e.kind == "walk" -> TransitRemaining.Walk(e.minutes!!, e.arrival!!.let { TransitClock(it.hour, it.minute) })
                else -> TransitRemaining.Ride(e.stops, e.transfers!!, e.minutes, e.arrival?.let { TransitClock(it.hour, it.minute) })
            }
            assertEquals(expected, result, "case ${c.name}")
            val line = transitRemainingLine(false, result)
            assertEquals(c.lineParts.map { it.key }, line.parts.map { it.key }, "keys ${c.name}")
            assertEquals(c.lineParts.map { it.args }, line.parts.map { it.args ?: emptyList() }, "args ${c.name}")
        }
    }

    @Serializable
    private data class FxRidingStops(
        val name: String,
        val stationCount: Int? = null,
        val viaStopCount: Int,
        val hereStopIndex: Int? = null,
        val boardedStopIndex: Int? = null,
        val expected: Int? = null,
    )

    @Serializable
    private data class FxRidingStopsFile(val cases: List<FxRidingStops>)

    @Test fun `승차 중 정거장 수 공유 fixture 전 케이스`() {
        val cases = Fixtures.sharedJson("transit-riding-stops-cases.json", FxRidingStopsFile.serializer()).cases
        assertTrue(cases.size >= 11)
        for (c in cases) {
            val leg = toRoute(FxRoute(listOf(FxLeg("subway", c.stationCount, viaStopCount = c.viaStopCount)))).legs.single()
            assertEquals(c.expected, transitRidingStops(leg, c.hereStopIndex, c.boardedStopIndex), "case ${c.name}")
        }
    }

    @Test fun `줄 생략과 언어`() {
        assertTrue(transitRemainingLine(false, null).parts.isEmpty())
        assertEquals("en", transitRemainingLine(true, TransitRemaining.Walk(3, TransitClock(9, 5))).lang)
    }

    @Test fun `한국 표준시 고정`() {
        assertEquals(TransitClock(14, 0), transitKstClock(1796446800000.0))
        assertEquals(TransitClock(9, 0), transitKstClock(0.0))
    }

    private fun door(n: String) = QuickExitDoor(kind = "door", doors = listOf(n))

    @Test fun `탈 칸 문장`() {
        assertEquals("빠른 환승 8-4 문.", quickBoardText(QuickExit(transfer = door("8-4")), "ko"))
        assertEquals("엘리베이터 3-3 문, 계단 2-4 문.", quickBoardText(QuickExit(elevator = door("3-3"), stairs = door("2-4")), "ko"))
        assertEquals("계단 2-4 문.", quickBoardText(QuickExit(stairs = door("2-4")), "ko"))
        assertEquals("빠른 환승 8-4 문.", quickBoardText(QuickExit(transfer = door("8-4"), stairs = door("2-4")), "ko"))
        assertNull(quickBoardText(null, "ko"))
        assertNull(quickBoardText(QuickExit(), "ko"))
    }
}
