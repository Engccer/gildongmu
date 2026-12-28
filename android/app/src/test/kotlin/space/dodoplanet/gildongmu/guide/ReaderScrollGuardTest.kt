package space.dodoplanet.gildongmu.guide

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import space.dodoplanet.gildongmu.guide.ui.ReaderScrollGuard

/** 화면 읽기의 「한 화면 위로 스크롤」이 남긴 거리가 시트를 끌어내리지 않는다(한소네 7 실측 2026-12-28, 732px 내려간 채 멈춤). */
class ReaderScrollGuardTest {
    private val down = Offset(0f, 700f)
    private fun ReaderScrollGuard.left(available: Offset, source: NestedScrollSource = NestedScrollSource.UserInput) = available - onPostScroll(Offset.Zero, available, source)

    @Test fun `손가락이 닿지 않은 스크롤의 남은 거리는 시트에 넘기지 않는다`() {
        assertEquals(Offset.Zero, ReaderScrollGuard().left(down))
    }

    @Test fun `손가락으로 끌어내리는 접기는 그대로다`() {
        assertEquals(down, ReaderScrollGuard().apply { touching = true }.left(down))
    }

    @Test fun `손을 뗀 뒤의 관성은 시트에 넘긴다`() {
        assertEquals(down, ReaderScrollGuard().left(down, NestedScrollSource.SideEffect))
    }

    @Test fun `창으로 돌아가려고 기다리는 사이 연 화면은 바꾸지 않는다`() {
        val sheet = File("src/main/kotlin/space/dodoplanet/gildongmu/guide/ui/GuideSheet.kt").readText()
        assertTrue("if (page == GuidePage.Tracking) page = GuidePage.Overview else GuideSession.pendingSheetReturn = null" in sheet)
    }

    @Test fun `도보·자동차 시트의 내용 전체를 감싼다`() {
        val sheet = File("src/main/kotlin/space/dodoplanet/gildongmu/guide/ui/GuideSheet.kt").readText()
        assertTrue("Box(Modifier.keepSheetOnReaderScroll()) {\n            if (ui.arrivalDest != null) EndScreen(ui, strings, nav) else TrackingContent(ui, strings, nav)" in sheet)
    }

    @Test fun `대중교통 시트의 내용 전체를 감싼다`() {
        val sheet = File("src/main/kotlin/space/dodoplanet/gildongmu/guide/ui/TransitGuideSheet.kt").readText()
        assertTrue("Box(Modifier.keepSheetOnReaderScroll()) { TransitTrackingContent(ui, strings, nav) }" in sheet)
    }

    @Test fun `새 소식 시트의 스크롤도 감싼다`() {
        val sheet = File("src/main/kotlin/space/dodoplanet/gildongmu/guide/ui/ReleaseNoticeSheet.kt").readText()
        assertTrue(Regex("""\.keepSheetOnReaderScroll\(\)\s+\.verticalScroll\(""").containsMatchIn(sheet))
    }
}
