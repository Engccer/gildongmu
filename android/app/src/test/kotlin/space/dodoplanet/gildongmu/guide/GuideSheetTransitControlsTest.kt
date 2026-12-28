package space.dodoplanet.gildongmu.guide

import space.dodoplanet.gildongmu.directions.CatalogStrings
import space.dodoplanet.gildongmu.guide.ui.SheetRow
import space.dodoplanet.gildongmu.guide.ui.sheetRowExists
import space.dodoplanet.gildongmu.guide.ui.statusLine
import space.dodoplanet.gildongmu.kit.BeaconDest
import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** 도보 시트의 출구 대기·승차 전 도보 컨트롤(E43 M5 단계 6, iOS `BeaconTrackingSheet` E84·A25 §4.3). 렌더 조건은 순수 함수, 배선은 소스 가드. */
class GuideSheetTransitControlsTest {
    private val ko = CatalogStrings("ko")
    private val src = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu/guide/ui/GuideSheet.kt").readText()
    private val brief = WalkGuideUiState(status = GuideStatus.tracking, mode = GuideMode.brief)

    @Test fun `출구 대기 중엔 모델 상태 문장이 비어도 상태 행이 서고 문장은 출구 줄이다`() {
        val hold = brief.copy(exitHoldExit = "3")
        assertFalse(sheetRowExists(brief, SheetRow.status, viewing = false))
        assertTrue(sheetRowExists(hold, SheetRow.status, viewing = false))
        assertEquals("3번 출구로 나가기", statusLine(hold, ko))
        // 모델 문장이 있어도 출구 줄이 그 자리를 쓴다.
        assertEquals("3번 출구로 나가기", statusLine(hold.copy(statusText = "목적지까지 약 300m"), ko))
        assertEquals("목적지까지 약 300m", statusLine(brief.copy(statusText = "목적지까지 약 300m"), ko))
    }

    @Test fun `출구로 나왔어요 버튼은 출구 대기 중에만, 종료 화면엔 없다`() {
        assertFalse(sheetRowExists(brief, SheetRow.exitRelease, viewing = false))
        assertTrue(sheetRowExists(brief.copy(exitHoldExit = "3"), SheetRow.exitRelease, viewing = false))
        assertFalse(sheetRowExists(brief.copy(exitHoldExit = "3", arrivalDest = BeaconDest(37.0, 127.0)), SheetRow.exitRelease, viewing = false))
        assertEquals(SheetRow.exitRelease, SheetRow.forTag("guide-exit-release"))
        assertFalse(SheetRow.exitRelease in SheetRow.infoRows)
        assertTrue(SheetRow.exitRelease in SheetRow.lossRecoveryRows)
    }

    @Test fun `시트 배선 — 출구 버튼은 모델 함수를 부르고 착지는 조회를 기다리지 않는다`() {
        assertTrue(src.contains("GuideSession.walk.declareExitedStation(); landing.request(\"exitDeclared\", expectsSystemPlacement = false)"))
        assertTrue(src.contains("it.awaitingRoute && it.exitHoldExit == null"))
        assertTrue(src.contains("ui.mode == GuideMode.brief && ui.exitHoldExit == null && !ui.awaitingRoute) BodyLine(strings.get(\"beacon.straightLineNote\")"), "출구 대기·경로 조회 대기 중 직선거리 주석 숨김")
        // 경로 조회 대기 중엔 그 자리에 기존 문장 「경로를 조회하고 있습니다.」(E94h 위원장 판정 2026-12-03).
        assertTrue(src.contains("ui.mode == GuideMode.brief && ui.exitHoldExit == null && ui.awaitingRoute) BodyLine(strings.get(\"android.guide.destChangedFetching\")"), "경로 조회 대기 줄")
        assertFalse(src.contains("enabled = false"))
    }
}
