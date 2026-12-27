package space.dodoplanet.gildongmu.guide

import space.dodoplanet.gildongmu.guide.ui.ALIGHT_PREP_TAG
import space.dodoplanet.gildongmu.guide.ui.GuideSegmentViewState
import space.dodoplanet.gildongmu.guide.ui.SEGMENT_NEXT_TAG
import space.dodoplanet.gildongmu.guide.ui.SEGMENT_PREVIOUS_TAG
import space.dodoplanet.gildongmu.guide.ui.SEGMENT_START_TAG
import space.dodoplanet.gildongmu.guide.ui.TransitSheetControl
import space.dodoplanet.gildongmu.guide.ui.VIA_TOGGLE_TAG
import space.dodoplanet.gildongmu.guide.ui.guideSegmentRowLost
import space.dodoplanet.gildongmu.guide.ui.transitViewResetKey
import space.dodoplanet.gildongmu.kit.GuideSegmentStep
import space.dodoplanet.gildongmu.kit.TransitPhase
import space.dodoplanet.gildongmu.kit.buildTransitGuideRoute
import space.dodoplanet.gildongmu.kit.initTransitGuide
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** E97 D6 구간 보기의 화면 상태 — 보던 자리의 되돌림·복원과 커서 소실 판정. */
class GuideSegmentViewsTest {
    private val route = buildTransitGuideRoute(e97TwoRides())!!

    @Test fun `커서가 사라지는 줄에 있었을 때만 옮긴다`() {
        val viewedRows = listOf(TransitSheetControl.legLine.tag, SEGMENT_START_TAG, VIA_TOGGLE_TAG, ALIGHT_PREP_TAG)
        val middle = GuideSegmentStep(previous = 0, next = 2)
        val first = GuideSegmentStep(previous = null, next = 1)
        val last = GuideSegmentStep(previous = 1, next = null)
        for (tag in viewedRows) {
            assertTrue(guideSegmentRowLost(tag, legChanged = true, viewing = true, middle), tag)
            assertFalse(guideSegmentRowLost(tag, legChanged = true, viewing = false, middle), "$tag 는 안내 화면에도 있다")
        }
        // 넘겨 보던 중 도착하면 구간은 그대로여도 넘겨 보던 줄이 사라진다. 안내 화면을 보고 있었으면 사라지는 줄이 없다.
        for (tag in viewedRows + "transit-via-3") {
            assertTrue(guideSegmentRowLost(tag, legChanged = false, viewing = true, middle), tag)
            assertFalse(guideSegmentRowLost(tag, legChanged = false, viewing = false, last), tag)
        }
        for (viewing in listOf(true, false)) {
            assertTrue(guideSegmentRowLost("transit-via-3", legChanged = true, viewing, middle), "펼친 정차역은 접히며 사라진다")
            for (tag in listOf(null, "guide-title", "transit-stop", TransitSheetControl.status.tag)) assertFalse(guideSegmentRowLost(tag, legChanged = true, viewing, last), "$tag")
            assertTrue(guideSegmentRowLost(SEGMENT_PREVIOUS_TAG, legChanged = true, viewing, first))
            assertFalse(guideSegmentRowLost(SEGMENT_NEXT_TAG, legChanged = true, viewing, first))
            assertFalse(guideSegmentRowLost(SEGMENT_PREVIOUS_TAG, legChanged = true, viewing, last))
            assertTrue(guideSegmentRowLost(SEGMENT_NEXT_TAG, legChanged = true, viewing, last))
        }
    }

    @Test fun `안내 중인 구간으로 되짚어 오면 넘겨 본 자리가 아니고, 옮기면 목록이 접힌다`() {
        val state = GuideSegmentViewState.restored(guided = 1, route = route)
        assertNull(state.viewed)
        state.view(2)
        state.expanded = true
        state.view(3)
        assertEquals(3, state.viewed)
        assertFalse(state.expanded)
        state.view(null)
        assertNull(state.viewed)
    }

    @Test fun `역 상세에서 돌아오면 보던 자리를 한 번 되살리고, 그 사이 구간이나 경로가 바뀌었으면 버린다`() {
        fun open() = GuideSegmentViewState.restored(guided = 1, route = route).apply { view(2); expanded = true; rememberForReturn(1, route) }
        open()
        val back = GuideSegmentViewState.restored(guided = 1, route = route)
        assertEquals(2, back.viewed)
        assertTrue(back.expanded)
        assertNull(GuideSegmentViewState.restored(guided = 1, route = route).viewed, "한 번만")
        open()
        assertNull(GuideSegmentViewState.restored(guided = 2, route = route).viewed, "안내 구간이 바뀜")
        open()
        assertNull(GuideSegmentViewState.restored(guided = 1, route = route.copy(walkAfterMinutes = 99)).viewed, "경로가 바뀜")
    }

    @Test fun `대중교통 시트는 도착하는 순간에도 안내 중인 구간으로 돌아온다`() {
        val riding = TransitGuideUiState(route = route, state = initTransitGuide(route, now = 0.0).copy(phase = TransitPhase.riding), segmentsEnabled = true)
        val arrived = riding.copy(state = riding.state!!.copy(phase = TransitPhase.arrived))
        assertFalse(arrived.arrivalPromptDue, "도착 창은 서지 않는다")
        assertNotEquals(transitViewResetKey(riding), transitViewResetKey(arrived))
        assertTrue(arrived.copy(segmentsEnabled = false).arrivalPromptDue, "정식 변형은 도착 창")
    }
}
