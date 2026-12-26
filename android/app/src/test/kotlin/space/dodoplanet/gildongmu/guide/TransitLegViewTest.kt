package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runCurrent
import org.junit.jupiter.api.extension.RegisterExtension
import space.dodoplanet.gildongmu.MainDispatcherExtension
import space.dodoplanet.gildongmu.guide.ui.transitShownLeg
import space.dodoplanet.gildongmu.guide.ui.transitStartNextKey
import space.dodoplanet.gildongmu.guide.ui.transitViewResetKey
import space.dodoplanet.gildongmu.guide.ui.transitViewedAt
import space.dodoplanet.gildongmu.guide.ui.transitViewedLineText
import space.dodoplanet.gildongmu.kit.TransitPhase
import space.dodoplanet.gildongmu.kit.TransitViewed
import space.dodoplanet.gildongmu.kit.models.TransitLegExit
import space.dodoplanet.gildongmu.kit.models.TransitLegStop
import space.dodoplanet.gildongmu.kit.models.TransitRoute
import space.dodoplanet.gildongmu.kit.models.TransitRouteLeg
import space.dodoplanet.gildongmu.kit.models.TransitRouteSummary
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

private fun leg(from: String, to: String, line: String, count: Int?, exit: String? = null) = TransitRouteLeg(
    mode = "subway", lineName = line, fromName = from, toName = to, stationCount = count, minutes = 10, serviceWayCode = 2,
    stops = listOf(from, to).mapIndexed { i, n -> TransitLegStop(name = n, lat = 37.5 + i * 0.01, lng = 127.0 + i * 0.01) },
    exit = exit?.let { TransitLegExit(alight = it) },
)

private fun walk(minutes: Int) = TransitRouteLeg(mode = "walk", minutes = minutes)

private fun route(vararg legs: TransitRouteLeg) = TransitRoute(
    summary = TransitRouteSummary(totalMinutes = 40, fare = 1500, transfers = 1, walkMinutes = 8, departName = "천호", arriveName = "강남"),
    legs = legs.toList(), routeKey = "a93v",
)

/** 구간 보기(A93 D1~D3)의 화면 판정 — 순수 함수는 값으로, 시트 배선은 소스 가드로. */
@OptIn(ExperimentalCoroutinesApi::class)
class TransitLegViewTest {
    private val dispatcher = StandardTestDispatcher()

    @JvmField
    @RegisterExtension
    val main = MainDispatcherExtension(dispatcher)

    private val twoLegs = route(walk(3), leg("천호", "여의도", "수도권 5호선", 8), walk(4), leg("여의도", "강남", "수도권 9호선", 5, exit = "3"), walk(5))
    private fun TransitGuideHarness.begin(r: TransitRoute) = model.start(r, "강남역", null, dest, accessible = false, aboard = null)
    private fun TransitGuideHarness.line(viewed: TransitViewed?) =
        transitViewedLineText(viewed, model.ui.value, model, TransitGuideTextRenderer(catalog) { false }, catalog, isEn = false)

    @Test fun `구간 줄은 순번, 구간 요약과 상태, 정거장 수를 말한다`() = transitTest(dispatcher) { h ->
        h.begin(twoLegs)
        runCurrent()
        val upcoming = h.line(TransitViewed.Leg(1))
        assertEquals(
            listOf(
                h.catalog.get("transitGuide.overviewOrdinal", "2", "2"),
                "${h.catalog.get("transitGuide.overviewLeg", "수도권 9호선", "여의도", "강남")}, ${h.catalog.get("transitGuide.overviewLegUpcoming")}.",
                h.catalog.get("transitGuide.stationCountAbout", "5"),
            ).joinToString(" "),
            upcoming,
        )
        h.model.startLeg(1, byUser = true, fresh = null)
        assertTrue(h.line(TransitViewed.Leg(0)).contains(h.catalog.get("transitGuide.overviewLegDone")), h.line(TransitViewed.Leg(0)))
        assertEquals("", h.line(null))
    }

    @Test fun `마지막 승차 뒤는 남은 도보와 출구, 복합 경로는 다음 단계 줄이다`() = transitTest(dispatcher) { h ->
        h.begin(twoLegs)
        runCurrent()
        assertEquals("${h.catalog.get("route.transit.legWalkToDestNoDistance", "5")}, ${h.catalog.get("transitGuide.exitBound", "3")}", h.line(TransitViewed.AfterRide))
        h.model.onJourneyRideCompleted = {}
        assertEquals(h.catalog.get("transitGuide.startNextLeg"), h.line(TransitViewed.AfterRide))
        h.model.journeyNextStepLine = "3번 출구로 나가 자동차로 8분"
        assertEquals("3번 출구로 나가 자동차로 8분", h.line(TransitViewed.AfterRide))
    }

    @Test fun `시작 버튼은 다음 구간, 남은 도보, 복합 경로의 다음 구간이고 이어질 안내가 없으면 없다`() = transitTest(dispatcher) { h ->
        h.begin(twoLegs)
        runCurrent()
        assertEquals("transitGuide.startNextLeg", transitStartNextKey(h.model.ui.value, h.model.afterRide))
        h.model.startLeg(1, byUser = true, fresh = null)
        assertEquals("transitGuide.walkHandoffStart", transitStartNextKey(h.model.ui.value, h.model.afterRide))
        assertEquals("transitGuide.startNextLeg", transitStartNextKey(h.model.ui.value, TransitGuideModel.AfterRide.nextStep))
        assertNull(transitStartNextKey(h.model.ui.value, afterRide = null))
        assertNull(transitStartNextKey(TransitGuideUiState(), TransitGuideModel.AfterRide.walk))
    }

    @Test fun `안내 중인 구간으로 되짚어 오면 넘겨 본 자리가 아니다`() = transitTest(dispatcher) { h ->
        h.begin(twoLegs)
        runCurrent()
        assertNull(transitViewedAt(TransitViewed.Leg(0), currentLegIndex = 0))
        assertEquals(TransitViewed.Leg(1), transitViewedAt(TransitViewed.Leg(1), currentLegIndex = 0))
        assertEquals(TransitViewed.AfterRide, transitViewedAt(TransitViewed.AfterRide, currentLegIndex = 0))
        val ui = h.model.ui.value
        assertEquals("천호", transitShownLeg(ui, null)?.boardName)
        assertEquals("여의도", transitShownLeg(ui, TransitViewed.Leg(1))?.boardName)
        assertNull(transitShownLeg(ui, TransitViewed.AfterRide))
    }

    @Test fun `안내 구간·경로 세대·도착·복구 시작이 보는 자리를 되돌리고 폴 갱신은 되돌리지 않는다`() = transitTest(dispatcher) { h ->
        h.begin(twoLegs)
        runCurrent()
        val ui = h.model.ui.value
        val key = transitViewResetKey(ui)
        assertEquals(key, transitViewResetKey(ui.copy(positionClock = 9e12, waitingReason = null, userTransitionSeq = 9)))
        assertEquals(key, transitViewResetKey(ui.copy(state = ui.state!!.copy(phase = TransitPhase.riding))))
        assertNotEquals(key, transitViewResetKey(ui.copy(state = ui.state!!.copy(legIndex = 1))))
        assertNotEquals(key, transitViewResetKey(ui.copy(routeGen = ui.routeGen + 1)))
        assertNotEquals(key, transitViewResetKey(ui.copy(state = ui.state!!.copy(phase = TransitPhase.arrived))))
        assertNotEquals(key, transitViewResetKey(ui.copy(pendingRecovery = PendingRecovery(1, ui.routeGen, PendingRecovery.Phase.pickStation, goal = PendingRecovery.Goal.finalDest))))
        assertNotEquals(key, transitViewResetKey(ui.copy(recoveryOutcome = RecoveryOutcome.noRoute)))
    }

    @Test fun `접힌 띠바는 목적지가 아니라 닿은 하차역을 말한다`() = transitTest(dispatcher) { h ->
        h.begin(twoLegs)
        runCurrent()
        h.model.declareArrived()
        assertEquals(h.catalog.get("guide.band.transitArrived", "여의도"), transitBandSummaryText(h.model.ui.value, h.catalog, isEn = false))
    }

    private val guide = File("src/main/kotlin/space/dodoplanet/gildongmu/guide")
    private val sheet = guide.resolve("ui/TransitGuideSheet.kt").readText()
    private val rows = guide.resolve("ui/TransitSheetRows.kt").readText()
    private val model = guide.resolve("TransitGuideModel.kt").readText()

    @Test fun `보기 버튼 자리 — 국면 버튼 다음, 다시 길찾기 앞이고 도착 국면만 안내 시작이다`() {
        val controls = rows.substringAfter("internal fun PhaseControls(").substringBefore("\n}\n")
        val order = listOf("transitGuide.changeBoarding", "CurrentLegViewControls(c)", "RecoveryControls(c)").map(controls::indexOf)
        assertTrue(order.all { it >= 0 } && order == order.sorted(), order.toString())
        val current = rows.substringAfter("private fun CurrentLegViewControls(").substringBefore("\n}\n")
        assertTrue(Regex("""if \(state\.phase == TransitPhase\.arrived\) \{\s*transitStartNextKey\([\s\S]*?\} else \{\s*ViewNextButton\(c\)\s*\}\s*ViewPreviousButton\(c\)""").containsMatchIn(current), current)
        // 보기는 안내를 건드리지 않는다 — 시트의 `view`가 부르는 모델 함수는 유휴 시계 하나다(나머지는 읽기).
        val view = sheet.substringAfter("val view: (TransitViewed) -> Unit").substringBefore("\n    }\n")
        assertEquals(setOf("model.touchUserAction(", "model.ui", "model.afterRide"), Regex("""model\.\w+\(?""").findAll(view).map { it.value }.toSet())
    }

    @Test fun `도착 창 — 전체 문장이 창 이름이고 저절로 닫히면 답이 아니다`() {
        val dialog = sheet.substringAfter("private fun TransitArrivalPromptDialog(")
        assertTrue(dialog.contains("paneTitle = \"\${text.title} \${text.message}\""))
        assertTrue(dialog.contains("onDismissRequest = onLater"))
        // 첫 버튼 착지 효과는 창 내용 안이다(바깥이면 요청기 등록 전에 끝난다).
        assertTrue(dialog.substringBefore("text = {").let { !it.contains("LaunchedEffect") } && dialog.contains("LaunchedEffect(Unit)"))
        // 창이 닫히는 세 갈래(나중에·시작 버튼·저절로 닫힘)가 모두 창 복귀를 기다린다(장소 상세 복귀는 `onSheetReopening`).
        assertEquals(3, Regex("""landing\.onDialogClosing\(\)""").findAll(sheet).count())
        // 답하는 자리는 「나중에」 하나, 그리는 조건은 전경 ∧ 준비됨.
        assertEquals(1, Regex("""answerArrivalPrompt\(""").findAll(sheet).count())
        assertTrue(sheet.contains("val arrivalPromptShown = ui.arrivalPromptReady && GuideSession.inForeground"))
        assertTrue(sheet.contains("val promptHostBlocked = page != TransitPage.tracking || titleMenuOpen"))
        assertTrue(sheet.contains("DisposableEffect(Unit) { onDispose { model.setArrivalPromptHost(ready = false) } }"))
        assertTrue(sheet.contains("pageOpen = { page != TransitPage.tracking || model.ui.value.arrivalPromptDue }"))
    }

    @Test fun `위치로 본 추정 도착을 보내는 자리는 refreshPosition 하나다`() {
        val sent = Regex("""TransitGuideInput\.AlightPresumed\(""")
        assertEquals(1, sent.findAll(guide.walkTopDown().filter { it.extension == "kt" }.joinToString("\n") { it.readText() }).count())
        assertTrue(sent.containsMatchIn(model.substringAfter("private suspend fun refreshPosition(").substringBefore("\n    }\n")))
        assertFalse(rows.contains("AlightPresumed"))
    }
}
