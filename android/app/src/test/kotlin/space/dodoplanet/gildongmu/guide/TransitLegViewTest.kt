package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runCurrent
import org.junit.jupiter.api.extension.RegisterExtension
import space.dodoplanet.gildongmu.MainDispatcherExtension
import space.dodoplanet.gildongmu.guide.ui.transitViewResetKey
import space.dodoplanet.gildongmu.kit.TransitPhase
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

/** 넘겨 본 자리의 되돌림 키, 접힌 띠바 문장, 추정 도착 배선. */
@OptIn(ExperimentalCoroutinesApi::class)
class TransitLegViewTest {
    private val dispatcher = StandardTestDispatcher()

    @JvmField
    @RegisterExtension
    val main = MainDispatcherExtension(dispatcher)

    private val twoLegs = route(walk(3), leg("천호", "여의도", "수도권 5호선", 8), walk(4), leg("여의도", "강남", "수도권 9호선", 5, exit = "3"), walk(5))
    private fun TransitGuideHarness.begin(r: TransitRoute) = model.start(r, "강남역", null, dest, accessible = false, aboard = null)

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
    private val rows = guide.resolve("ui/TransitSheetRows.kt").readText()
    private val model = guide.resolve("TransitGuideModel.kt").readText()

    @Test fun `위치로 본 추정 도착을 보내는 자리는 refreshPosition 하나다`() {
        val sent = Regex("""TransitGuideInput\.AlightPresumed\(""")
        assertEquals(1, sent.findAll(guide.walkTopDown().filter { it.extension == "kt" }.joinToString("\n") { it.readText() }).count())
        assertTrue(sent.containsMatchIn(model.substringAfter("private suspend fun refreshPosition(").substringBefore("\n    }\n")))
        assertFalse(rows.contains("AlightPresumed"))
    }
}
