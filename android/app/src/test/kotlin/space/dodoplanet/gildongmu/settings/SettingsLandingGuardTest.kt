package space.dodoplanet.gildongmu.settings

import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertTrue

/**
 * 설정 pop 복귀 착지(E68 한소네 점검, 2026-12-05 실측): 화면 전환 중(한 프레임 뒤)에 준 포커스는 한소네 커서가 따르지 않고 전환이 끝나면
 * 「뒤로」 버튼에 앉았다(정보 출처·탭 순서 복귀 모두). 계측 테스트는 이 차이를 잡지 못하므로 순서를 소스로 지킨다.
 */
class SettingsLandingGuardTest {
    private val settings = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu/settings")

    @Test fun `pop 복귀 착지는 전환이 끝난 뒤 비우고 기다렸다 준다`() {
        val code = settings.resolve("SettingsScreen.kt").readText()
        val entry = code.substringAfter("val key = takeReturnFocus()").substringBefore("// 다이얼로그가 닫힌 뒤")
        val resumed = entry.indexOf("withStateAtLeast(Lifecycle.State.RESUMED)")
        val clear = entry.indexOf("focusManager.clearFocus()")
        val gap = entry.indexOf("delay(POP_RETURN_FOCUS_GAP_MS)")
        val focus = entry.indexOf(".requestFocus()")
        assertTrue(resumed in 0 until clear && clear < gap && gap < focus, "전환 끝 → 비우기 → 간격 → 포커스")
    }

    @Test fun `탭 순서 이동은 포커스를 쥔 줄을 다시 앉히지 않고, 다시 앉힐 때만 통지를 미룬다`() {
        val move = settings.resolve("TabOrderScreen.kt").readText().substringAfter("fun move(").substringBefore("AppScreenScaffold(")
        val focused = move.indexOf("if (focusedTab == tab)")
        val immediate = move.indexOf("notice = Notice(", focused)
        val landing = move.indexOf("movedTab.pending = tab")
        assertTrue(focused >= 0 && immediate in focused until landing, "포커스를 쥔 줄 = 통지만, 아니면 재착지")
        assertTrue(move.indexOf("movedNotice = text") > landing, "재착지 갈래의 통지는 앉힌 뒤(movedNotice)")
    }
}
