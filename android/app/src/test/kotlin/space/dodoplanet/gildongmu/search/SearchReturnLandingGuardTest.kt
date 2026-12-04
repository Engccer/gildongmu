package space.dodoplanet.gildongmu.search

import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertTrue

/**
 * A76(2026-12-05 한소네 7): 장소 상세·물어보기에서 돌아오는 전환 중에 준 복귀 착지는 한소네 커서가 따르지 않고 「설정」 버튼에 앉았다.
 * 전환이 끝난 뒤(RESUMED) 비우고 간격을 둔 다음 그 줄에 준다. 계측 테스트는 전환을 거치지 않으므로 순서를 소스로 지킨다.
 */
class SearchReturnLandingGuardTest {
    @Test fun `검색 복귀 착지는 전환이 끝난 뒤 비우고 기다렸다 준다`() {
        val code = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu/search/SearchScreen.kt").readText()
        val entry = code.substringAfter("val key = vm.takeReturnFocus()").substringBefore("LaunchedEffect(pendingRecentLanding)")
        val resumed = entry.indexOf("withStateAtLeast(Lifecycle.State.RESUMED)")
        val clear = entry.indexOf("focusManager.clearFocus()")
        val gap = entry.indexOf("delay(POP_RETURN_FOCUS_GAP_MS)")
        val focus = entry.indexOf("rowFocus[key]?.requestFocus()")
        assertTrue(resumed in 0 until clear && clear < gap && gap < focus, "전환 끝 → 비우기 → 간격 → 포커스")
    }
}
