package space.dodoplanet.gildongmu.nearby

import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertTrue

/**
 * 「더 보기」 뒤 새로고침의 커서 자리(2026-12-28 한소네 실측): 다시 불러오면 「더 보기」가 착지한 줄이 사라져 커서가 「뒤로」로 튀었다.
 * 계측 테스트(`NearbyScreenA11yTest`)는 게이트 밖이라 순서를 소스로도 지킨다.
 */
class NearbyRefreshFocusGuardTest {
    @Test fun `새로고침은 포커스를 버튼으로 옮긴 뒤 다시 불러온다`() {
        val code = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu/nearby/NearbyKindScreen.kt").readText()
        val button = code.substringAfter("actions = {").substringBefore("Icons.Filled.Refresh")
        val focus = button.indexOf("refreshFocus.requestFocus()")
        assertTrue(focus in 0 until button.indexOf("vm.load(force = true)"), "포커스 이동 → 조회")
        assertTrue(".landingTarget(refreshFocus)" in button, "요청자가 새로고침 버튼에 붙어 있다")
    }
}
