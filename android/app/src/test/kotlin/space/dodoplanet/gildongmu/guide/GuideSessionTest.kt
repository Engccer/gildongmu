package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.TestScope
import org.junit.jupiter.api.extension.RegisterExtension
import space.dodoplanet.gildongmu.MainDispatcherExtension
import kotlin.test.Test
import kotlin.test.assertNull
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** 워치독이 2초 주기 무한 루프라 `advanceUntilIdle`은 영영 끝나지 않는다 — 현재 시각의 태스크만 소진한다. */
@OptIn(ExperimentalCoroutinesApi::class)
private fun TestScope.settle() { runCurrent(); advanceTimeBy(1); runCurrent() }

/** spec §3-1 `startWalk` 게이트·§5-5 억제 소유자 집합. `attach`의 멱등은 Context가 필요해 소스 가드(Task 7)가 첫 줄을 잠근다. */
@OptIn(ExperimentalCoroutinesApi::class)
class GuideSessionTest {
    private val dispatcher = StandardTestDispatcher()

    @JvmField
    @RegisterExtension
    val main = MainDispatcherExtension(dispatcher)

    private data class Owner(val n: Int)

    @Test fun `startWalk → 프리로드·TTS 준비 → 시작`() = guideTest(dispatcher) { h ->
        GuideSession.attachForTest(h.model, h.coordinator, segmentsEnabled = false)
        GuideSession.startWalk(h.request)
        assertEquals(1, h.tones.preloads)
        assertTrue(h.speaker.prepares >= 1)
        settle()
        assertEquals(GuideStatus.tracking, h.model.ui.value.status)
        assertTrue(GuideSession.isActive)
        assertTrue(GuideSession.hasScreen)
        // 안내 중 재시작 요청은 거부 통지.
        h.speaker.spoken.clear()
        GuideSession.startWalk(h.request)
        assertEquals(listOf(h.catalog.get("guide.alreadyActive") to true), h.speaker.spoken)
        h.model.stopByUser()
        assertFalse(GuideSession.isActive)
    }

    @Test fun `억제 소유자는 동일성으로 센다 — 동등한 두 인스턴스가 따로, 해제는 이전 ∧ 현재`() = guideTest(dispatcher) { h ->
        GuideSession.attachForTest(h.model, h.coordinator, segmentsEnabled = false)
        val a = Owner(1)
        val b = Owner(1)
        assertEquals(a, b)
        GuideSession.setOutputSuppressed(true, a)
        GuideSession.setOutputSuppressed(true, b)
        assertTrue(h.model.outputSuppressed)
        GuideSession.setOutputSuppressed(false, a)
        assertTrue(h.model.outputSuppressed, "동등 인스턴스 b가 아직 소유 중")
        GuideSession.setOutputSuppressed(false, b)
        assertFalse(h.model.outputSuppressed)

        // 세션 경계가 억제를 풀었으면(이전 값 false) 소유자 해제가 억제를 되살리지 않는다.
        GuideSession.setOutputSuppressed(true, a)
        h.model.outputSuppressed = false
        GuideSession.setOutputSuppressed(false, a)
        assertFalse(h.model.outputSuppressed)

        // 이전에 이미 억제 중이었으면(이전 값 true) 해제 뒤에도 유지.
        h.model.outputSuppressed = true
        GuideSession.setOutputSuppressed(true, a)
        GuideSession.setOutputSuppressed(false, a)
        assertTrue(h.model.outputSuppressed)
    }

    @Test fun `세션 경계가 억제를 풀어도 소유자가 남아 있으면 다음 소유자·재요청이 억제를 다시 세운다`() = guideTest(dispatcher) { h ->
        GuideSession.attachForTest(h.model, h.coordinator, segmentsEnabled = false)
        val a = Any()
        val b = Any()
        GuideSession.setOutputSuppressed(true, a)
        h.model.requestStart(h.request)   // 세션 시작 ⑤ = outputSuppressed = false(소유자 집합은 유지)
        settle()
        assertFalse(h.model.outputSuppressed)
        GuideSession.setOutputSuppressed(true, b)
        assertTrue(h.model.outputSuppressed)
        GuideSession.setOutputSuppressed(false, b)
        assertTrue(h.model.outputSuppressed, "a가 아직 소유 중")
        GuideSession.setOutputSuppressed(false, a)
        assertFalse(h.model.outputSuppressed)
    }

    /** M4b 장소 상세 중첩(설계 리뷰 #2): 왕복 중 세션이 끝나면 재개하지 않고 두 표식을 지운다 — 남기면 다음 세션의 첫 띠바·시트 착지가 깨진다. */
    @Test fun `장소 상세에서 돌아왔는데 세션이 끝났으면 재개하지 않고 착지 표식을 지운다`() = guideTest(dispatcher) { h ->
        GuideSession.attachForTest(h.model, h.coordinator, segmentsEnabled = false)
        GuideSession.isMinimized = true
        GuideSession.pendingSheetReturn = "scene-item-left-0"
        GuideSession.suppressNextBandLanding = true
        try {
            GuideSession.reopenAfterNestedScreen()
            assertTrue(GuideSession.isMinimized)
            assertNull(GuideSession.pendingSheetReturn)
            assertFalse(GuideSession.suppressNextBandLanding)
        } finally {
            GuideSession.isMinimized = false
        }
    }

    @Test fun `장소 상세에서 돌아왔을 때 안내가 살아 있으면 시트를 다시 열고 착지 표식은 시트 진입이 소비한다`() = guideTest(dispatcher) { h ->
        GuideSession.attachForTest(h.model, h.coordinator, segmentsEnabled = false)
        GuideSession.startWalk(h.request); settle()
        GuideSession.isMinimized = true
        GuideSession.pendingSheetReturn = "guide-title"
        try {
            GuideSession.reopenAfterNestedScreen()
            assertFalse(GuideSession.isMinimized)
            assertEquals("guide-title", GuideSession.pendingSheetReturn)
        } finally {
            GuideSession.pendingSheetReturn = null
            GuideSession.isMinimized = false
        }
    }

    /** 띠바에서 펼친 표식(A96) — 자기 화면의 시트가 한 번만 쓰고, 쓰이지 않은 표식은 새 세션으로 넘어가지 않는다. */
    @Test fun `띠바에서 펼친 표식은 그 화면의 시트가 한 번 소비하고 새 안내의 첫 시트에는 남지 않는다`() = guideTest(dispatcher) { h ->
        GuideSession.attachForTest(h.model, h.coordinator, segmentsEnabled = false)
        try {
            GuideSession.expandedFromBand = GuideScreenKind.beacon
            assertTrue(GuideSession.consumeExpandedFromBand(GuideScreenKind.beacon))
            assertFalse(GuideSession.consumeExpandedFromBand(GuideScreenKind.beacon))
            GuideSession.expandedFromBand = GuideScreenKind.journey
            assertFalse(GuideSession.consumeExpandedFromBand(GuideScreenKind.transit))
            GuideSession.expandedFromBand = GuideScreenKind.beacon
            GuideSession.startWalk(h.request); settle()
            assertFalse(GuideSession.consumeExpandedFromBand(GuideScreenKind.beacon))
        } finally {
            GuideSession.expandedFromBand = null
        }
    }
}
