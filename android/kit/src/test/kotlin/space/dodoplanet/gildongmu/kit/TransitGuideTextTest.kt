package space.dodoplanet.gildongmu.kit

import kotlinx.serialization.Serializable
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.test.fail

/** 안내 문장 descriptor 공유 fixture(E27 잔여 ①) — Kit `TransitGuideTextTests`·웹 `transit-guide-text.test.ts`와 같은 파일. */
class TransitGuideTextTest {
    @Serializable
    private data class TextFixture(val cases: List<Case>) {
        @Serializable
        data class Case(
            val name: String,
            val fn: String,
            val isEn: Boolean,
            val expect: TransitTextLine,
            val leg: TransitDisplayLeg? = null,
            val item: TransitDisplayItem? = null,
            val message: TransitLabel? = null,
            val arrivalCode: String? = null,
            val desc: TransitLabel? = null,
            val location: TransitLabel? = null,
            val station: TransitLabel? = null,
            val stop: TransitLabel? = null,
            val role: String? = null,
            val here: Boolean? = null,
            val isCurrentLeg: Boolean? = null,
            val lineUnconfirmed: Boolean? = null,
            val express: String? = null,
            val exit: String? = null,
            val sentence: Boolean? = null,
            val route: TransitLabel? = null,
            val departedMinutes: Int? = null,
            val minutes: Int? = null,
            val certain: Boolean? = null,
            val line: TransitLabel? = null,
            val board: TransitLabel? = null,
            val alight: TransitLabel? = null,
            val remaining: Int? = null,
            val phase: String? = null,
        )
    }

    private val fixture by lazy { Fixtures.sharedJson("transit-guide-text-cases.json", TextFixture.serializer()) }

    private fun <T> need(value: T?, what: String, c: TextFixture.Case): T = value ?: fail("${c.name}: $what 없음")

    private fun expressOf(c: TextFixture.Case): TransitExpressVerdict? =
        c.express?.let { raw -> TransitExpressVerdict.entries.firstOrNull { it.name == raw } ?: fail("${c.name}: 미지 express $raw") }

    private fun run(c: TextFixture.Case): TransitTextLine {
        val e = c.isEn
        return when (c.fn) {
            "waitContext" -> transitWaitContextLine(e, need(c.leg, "leg", c), need(c.isCurrentLeg, "isCurrentLeg", c))
            "boardingContext" -> transitBoardingContextLine(e, need(c.leg, "leg", c))
            "context" -> transitContextLine(e, need(c.leg, "leg", c), c.lineUnconfirmed ?: false)
            "approachFrame" -> transitApproachFrameLine(e, need(c.leg, "leg", c), need(c.message, "message", c))
            "arrivalStatus" -> transitArrivalStatusLine(
                e, need(c.leg, "leg", c), c.message, c.arrivalCode, c.remaining,
                TransitStatusPhase.fromRawValue(need(c.phase, "phase", c)) ?: fail("${c.name}: 미지 phase ${c.phase}"),
            )
            "vehicleSelected" -> transitVehicleSelectedLine(e, need(c.leg, "leg", c), c.desc)
            "selectedVehicle" -> transitSelectedVehicleLine(e, need(c.desc, "desc", c))
            "vehiclePassed" -> transitVehiclePassedLine(e, need(c.leg, "leg", c))
            "boardConfirmNeeded" -> transitBoardConfirmNeededLine(e, need(c.leg, "leg", c))
            "boardConfirmLapsed" -> transitBoardConfirmLapsedLine(e, need(c.leg, "leg", c))
            "arrivedAtBoardStop" -> transitArrivedAtBoardStopLine(e, need(c.leg, "leg", c))
            "arrivingAtBoardStop" -> transitArrivingAtBoardStopLine(e, need(c.leg, "leg", c))
            "boarded" -> transitBoardedLine(e)
            "boardedAlight" -> transitBoardedAlightLine(e, need(c.leg, "leg", c))
            "arrivingAtAlightStop" -> transitArrivingAtAlightStopLine(e, need(c.leg, "leg", c))
            "alightStopReached" -> transitAlightStopReachedLine(e, need(c.leg, "leg", c))
            "currentStation" -> transitCurrentStationLine(e, need(c.location, "location", c))
            "candidateDesc" -> transitCandidateDescLine(e, need(c.leg, "leg", c), need(c.item, "item", c), expressOf(c), c.departedMinutes, c.route)
            "vehicleDesc" -> transitVehicleDescLine(e, need(c.item, "item", c))
            "terminatesEarly" -> transitTerminatesEarlyLine(e, need(c.leg, "leg", c), need(c.item, "item", c))
            "expressSkipsAlight" -> transitExpressSkipsAlightLine(e, need(c.leg, "leg", c))
            "expressStatus" -> transitExpressStatusLine(e, need(c.leg, "leg", c), expressOf(c))
            "exitBound" -> transitExitBoundLine(e, need(c.exit, "exit", c), c.sentence ?: false)
            "viaStop" -> transitViaStopLine(e, need(c.stop, "stop", c), need(c.role, "role", c), need(c.here, "here", c), c.exit)
            "overviewLeg" -> transitOverviewLegLine(e, need(c.line, "line", c), need(c.board, "board", c), need(c.alight, "alight", c))
            "arrivalTitle" -> transitArrivalTitleLine(e, need(c.station, "station", c), need(c.certain, "certain", c))
            "prewalkStart" -> transitPrewalkStartLine(e, need(c.station, "station", c), need(c.minutes, "minutes", c))
            "prewalkArrived" -> transitPrewalkArrivedLine(e, need(c.station, "station", c))
            "prewalkArrivedButton" -> transitPrewalkArrivedButtonLine(e, need(c.station, "station", c))
            "openStation" -> transitOpenStationLine(e, need(c.station, "station", c))
            else -> fail("미지 fn: ${c.fn}")
        }
    }

    @Test fun `공유 fixture 동조`() {
        // ⚠ 케이스 0건이면 아래 루프가 공허하게 통과한다(경로 오타가 "합격"으로 위장) — 수를 먼저 본다.
        assertTrue(fixture.cases.size > 20)
        for (c in fixture.cases) assertEquals(c.expect, run(c), c.name)
    }

    /**
     * 키 목록은 웹 `TRANSIT_TEXT_KEYS`와 같은 집합이다 — 웹 가드(`transit-display-guard.test.ts`)는 Swift만 읽으므로
     * Kotlin 쪽 드리프트는 여기서 잡는다(웹 원본은 읽기만 한다).
     */
    @Test fun `문장 키 목록은 웹과 같은 집합이다`() {
        val source = Fixtures.repoRoot.resolve("src/lib/transit-guide-text.ts").readText()
        val block = Regex("""export const TRANSIT_TEXT_KEYS = \[([^\]]*)\]""").find(source)?.groupValues?.get(1)
            ?: fail("웹 TRANSIT_TEXT_KEYS 선언을 찾지 못했다")
        val webKeys = Regex(""""([A-Za-z]+)"""").findAll(block).map { it.groupValues[1] }.toList()
        assertTrue(webKeys.size > 40) // 파싱 공회전 방지
        assertEquals(webKeys.toSet(), transitTextKeys.toSet())
        assertEquals(transitTextKeys.size, transitTextKeys.toSet().size)
    }

    /** 서울버스 도착 문장의 공백도 ICU 약칭 공백과 같은 뜻이다(NBSP 포함). */
    @Test fun `도착 문장 해석은 NBSP도 공백으로 본다`() {
        assertEquals(BusArrmsgKind.Eta(3, null), parseBusArrmsgKind("3분\u00A0후"))
        assertEquals(BusArrmsgKind.Eta(6, 47), parseBusArrmsgKind("6분47초후[2번째 전]"))
    }

    /** 발화 sentinel 불변식(E27 spec §3.7) — en 케이스의 어떤 조각에도 조인 토큰이 나오면 안 된다. */
    @Test fun `en 줄은 조인 sentinel을 흘리지 않는다`() {
        val enCases = fixture.cases.filter { it.isEn && it.expect.lang == "en" }
        assertTrue(enCases.size > 10)
        for (c in enCases) {
            for (part in run(c).parts) {
                val text = (part.text ?: "") + (part.args ?: emptyList()).joinToString(" ")
                assertFalse(text.contains("ᛥ"), c.name)
            }
        }
    }

    /** E76: 노선 집합이 있으면 대기 문맥이 `line` 대신 「271, 273」을 말한다(Kit `transitWaitContextLine`의 `laneList ?? line`). */
    @Test fun `대기 문맥은 노선 집합이 있으면 그것을 말한다`() {
        fun leg(laneList: TransitLabel?) = TransitDisplayLeg(
            mode = "bus", line = TransitLabel("271"), board = TransitLabel("아현역"), alight = TransitLabel("광화문역"),
            stops = emptyList(), stationCount = 3, walkBeforeMinutes = null, boardOverridden = false, laneList = laneList,
        )
        val withSet = transitWaitContextLine(isEn = false, leg = leg(TransitLabel("271, 273")), isCurrentLeg = true)
        assertEquals(listOf("아현역", "271, 273"), withSet.parts.single().args)
        val single = transitWaitContextLine(isEn = false, leg = leg(null), isCurrentLeg = true)
        assertEquals(listOf("아현역", "271"), single.parts.single().args)
    }
}
