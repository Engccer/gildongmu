package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import org.junit.jupiter.api.extension.RegisterExtension
import space.dodoplanet.gildongmu.MainDispatcherExtension
import space.dodoplanet.gildongmu.kit.TransitPhase
import space.dodoplanet.gildongmu.kit.models.QuickExit
import space.dodoplanet.gildongmu.kit.models.QuickExitDoor
import space.dodoplanet.gildongmu.kit.models.TransitRoute
import space.dodoplanet.gildongmu.kit.models.TransitRouteLeg
import space.dodoplanet.gildongmu.kit.models.TransitRouteSummary
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

private fun TestScope.settle() { runCurrent(); advanceTimeBy(1); runCurrent() }

/** 공공장소 예문(서울역 → 시청). 환승 문 하나 또는 엘리베이터·계단 문. */
private fun quickRoute(quickExit: QuickExit?) = TransitRoute(
    summary = TransitRouteSummary(totalMinutes = 12, fare = 1500, transfers = 0, walkMinutes = 4, departName = "서울역", arriveName = "시청"),
    legs = listOf(
        TransitRouteLeg(mode = "walk", minutes = 2),
        TransitRouteLeg(
            mode = "subway", lineName = "수도권 1호선", fromName = "서울역", toName = "시청", stationCount = 1, minutes = 2,
            serviceWayCode = 1, quickExit = quickExit,
        ),
        TransitRouteLeg(mode = "walk", minutes = 2),
    ),
    routeKey = "q0",
)

/** E95 ① 탈 칸 문장(iOS `quickBoardLine` 세 자리 동형). */
@OptIn(ExperimentalCoroutinesApi::class)
class TransitGuideE95Test {
    private val dispatcher = StandardTestDispatcher()

    @JvmField
    @RegisterExtension
    val main = MainDispatcherExtension(dispatcher)

    private val transfer = QuickExit(transfer = QuickExitDoor("single", listOf("8-4")))
    private val lastLeg = QuickExit(elevator = QuickExitDoor("single", listOf("3-3")), stairs = QuickExitDoor("single", listOf("2-4")))

    @Test fun `시작 통지는 대기 문맥 뒤에 빠른 환승 문을 한 번 말한다`() = transitTest(dispatcher) { h ->
        h.model.start(quickRoute(transfer), "시청", null, h.dest, accessible = false, aboard = null)
        settle()
        val start = h.speaker.texts.first()
        assertTrue(start.endsWith("빠른 환승 8-4 문."), start)
        assertEquals(1, Regex("8-4").findAll(start).count(), start)
    }

    @Test fun `대기 국면 상태 문장은 탈 칸을 싣고 마지막 구간은 엘리베이터와 계단을 말한다`() = transitTest(dispatcher) { h ->
        h.model.start(quickRoute(lastLeg), "시청", null, h.dest, accessible = false, aboard = null)
        settle()
        val ui = h.model.ui.value
        val state = assertNotNull(ui.state)
        assertEquals(TransitPhase.waiting, state.phase)
        val leg = assertNotNull(h.model.currentLeg)
        val status = h.model.statusLineText(state, leg, now = ui.positionClock, speaksLocated = true)
        assertTrue(status.contains("엘리베이터 3-3 문, 계단 2-4 문."), status)
        // 승차 대기·승차 중은 하차 준비 줄이 같은 문을 말한다 — 상태 문장엔 없다.
        val boarding = h.model.statusLineText(state.copy(phase = TransitPhase.boarding), leg, now = ui.positionClock, speaksLocated = true)
        assertFalse(boarding.contains("3-3"), boarding)
    }

    @Test fun `문 정보가 없으면 탈 칸 조각이 없다`() = transitTest(dispatcher) { h ->
        h.model.start(quickRoute(null), "시청", null, h.dest, accessible = false, aboard = null)
        settle()
        assertFalse(h.speaker.texts.first().contains("문."), h.speaker.texts.toString())
        assertEquals(null, h.model.quickBoardLine(assertNotNull(h.model.currentLeg)))
    }

    // ── E95 ③ 남은 정거장·환승·시간 ──

    @Test fun `대기 중 남은 줄은 목적지까지 정거장·환승·분을 말하고 도착 시각은 뺀다`() = transitTest(dispatcher) { h ->
        h.model.start(h.subwayRoute(), "여의도역", null, h.dest, accessible = false, aboard = null)
        settle()
        val now = h.model.ui.value.positionClock
        // 앞 도보 3분 + 탑승 20분 + 마지막 도보 5분. 차를 고르기 전이라 기다리는 시간을 몰라 시각을 말하지 않는다(2026-12-05 판정).
        assertEquals("목적지까지 정거장 8개, 환승 없음, 약 28분", h.model.remainingText(now))
    }

    @Test fun `조망 첫 행은 남은 줄이다`() = transitTest(dispatcher) { h ->
        h.model.start(h.subwayRoute(), "여의도역", null, h.dest, accessible = false, aboard = null)
        settle()
        val ui = h.model.ui.value
        val rows = space.dodoplanet.gildongmu.guide.ui.transitOverviewRows(
            h.model, ui, h.catalog, isEn = false, latch = space.dodoplanet.gildongmu.guide.ui.TransitOverviewLatch(), nowMs = ui.positionClock, routeStrings = h.catalog, lang = "ko", dataLocale = space.dodoplanet.gildongmu.kit.DataLocale.ko,
        )
        assertEquals(space.dodoplanet.gildongmu.guide.ui.TRANSIT_OVERVIEW_REMAINING_ID, rows.first().id)
        assertEquals(h.model.remainingText(ui.positionClock), (rows.first() as space.dodoplanet.gildongmu.guide.ui.TransitOverviewItem.Text).text)
    }
}
