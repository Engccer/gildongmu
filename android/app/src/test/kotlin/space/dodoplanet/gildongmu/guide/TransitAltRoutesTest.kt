package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import org.junit.jupiter.api.extension.RegisterExtension
import space.dodoplanet.gildongmu.MainDispatcherExtension
import space.dodoplanet.gildongmu.guide.ui.transitAltFromBoardStopLabel
import space.dodoplanet.gildongmu.guide.ui.transitAltHeaderText
import space.dodoplanet.gildongmu.kit.models.TransitLegStop
import space.dodoplanet.gildongmu.kit.models.TransitRoute
import space.dodoplanet.gildongmu.kit.models.TransitRouteLeg
import space.dodoplanet.gildongmu.kit.models.TransitRouteSummary
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull

@OptIn(ExperimentalCoroutinesApi::class)
private fun TestScope.settle() { runCurrent(); advanceTimeBy(1); runCurrent() }

private val STOPS = listOf("가", "나", "다", "라").mapIndexed { i, n ->
    TransitLegStop(name = n, cityCode = "1000", arsId = "1000$i", localId = "20$i", lat = 37.5 + i * 0.01, lng = 127.0 + i * 0.01)
}

private fun busRoute(key: String = "bus0") = TransitRoute(
    summary = TransitRouteSummary(totalMinutes = 40, fare = 1500, transfers = 0, walkMinutes = 8, departName = "가", arriveName = "라"),
    legs = listOf(
        TransitRouteLeg(mode = "walk", minutes = 3),
        TransitRouteLeg(mode = "bus", lineName = "146", fromName = "가", toName = "라", stationCount = 3, minutes = 15, serviceRouteId = "R146", stops = STOPS),
        TransitRouteLeg(mode = "walk", minutes = 5),
    ),
    routeKey = key,
)

private fun otherRoute() = TransitRoute(
    summary = TransitRouteSummary(totalMinutes = 30, fare = 1500, transfers = 0, walkMinutes = 8, departName = "천호", arriveName = "여의도"),
    legs = listOf(
        TransitRouteLeg(mode = "walk", minutes = 3),
        TransitRouteLeg(mode = "subway", lineName = "수도권 5호선", fromName = "천호", toName = "여의도", stationCount = 8, minutes = 20, serviceWayCode = 2),
        TransitRouteLeg(mode = "walk", minutes = 5),
    ),
    routeKey = "alt0",
)

/** 「다른 경로」 조회 → 확정 흐름이 모델 계약대로 가는지(E15-1) — Compose 페이지(`TransitAltRoutesPage`)는 이 함수들과 모델 호출만 배선한다. */
@OptIn(ExperimentalCoroutinesApi::class)
class TransitAltRoutesTest {
    private val dispatcher = StandardTestDispatcher()

    @JvmField
    @RegisterExtension
    val main = MainDispatcherExtension(dispatcher)

    private val TransitGuideHarness.ui get() = model.ui.value

    private fun TransitGuideHarness.rideBus() {
        model.start(busRoute(), "라 정류장", null, dest, accessible = false, aboard = null)
        model.boardAlready(express = null)
    }

    @Test fun `다른 경로 조회 뒤 확정하면 같은 세션의 경로가 바뀌고 슬롯이 비워진다`() = transitTest(dispatcher) { h ->
        h.rideBus()
        settle()
        h.queueRoute(otherRoute())
        val token = assertNotNull(h.model.prepareAltRoutes(declaredBoardStop = false))
        assertEquals(h.catalog.get("android.transitGuide.altHeading"), transitAltHeaderText(h.model, h.ui, h.catalog, isEn = false), "조회 중 헤더는 기준 없는 문장")
        settle()
        val loaded = assertIs<AltRoutesPhase.Loaded>(h.ui.pendingAltRoutes?.phase)
        assertEquals(AltRouteCommit.committed, h.model.commitAltRoute(loaded.result.recommended, token))
        assertNull(h.ui.pendingAltRoutes)
        assertEquals("subway", h.model.currentLeg?.mode)
    }

    @Test fun `승차 전 위치 실패는 승차역 선언 행을 세우고 선언한 조회의 헤더는 승차역을 말한다`() = transitTest(dispatcher) { h ->
        h.coordinateFails = true
        h.model.start(busRoute(), "라 정류장", null, h.dest, accessible = false, aboard = null)
        settle()
        assertNull(transitAltFromBoardStopLabel(h.model, h.ui, h.catalog, isEn = false).takeIf { h.ui.pendingAltRoutes != null }, "조회 전엔 판정할 슬롯이 없다")
        h.model.prepareAltRoutes(declaredBoardStop = false)
        settle()
        val failed = assertIs<AltRoutesPhase.Failed>(h.ui.pendingAltRoutes?.phase)
        assertEquals(AltFailReason.noLocation, failed.reason)
        assertEquals(h.catalog.get("android.transitGuide.altFromBoardStop", "가"), transitAltFromBoardStopLabel(h.model, h.ui, h.catalog, isEn = false))
        h.queueRoute(otherRoute())
        h.model.prepareAltRoutes(declaredBoardStop = true)
        settle()
        assertIs<AltRoutesPhase.Loaded>(h.ui.pendingAltRoutes?.phase)
        assertEquals(h.catalog.get("android.transitGuide.altHeadingFrom", "가"), transitAltHeaderText(h.model, h.ui, h.catalog, isEn = false))
    }
}
