package space.dodoplanet.gildongmu.directions

import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertTrue

/**
 * B29 「길찾기에서 열기」(2026-12-05 한소네 7): 착지 효과가 화면 진입 첫 프레임에 취소·재시작되며 먼저 소비된 요청이 버려져 커서가 「출발지」 칸에 남았다.
 * 소비는 첫 프레임 뒤에, 여정 결과 착지는 전환이 끝난 뒤(RESUMED) 비우고 간격을 둔 다음 앉힌다. 계측 테스트는 전환을 거치지 않으므로 순서를 소스로 지킨다.
 */
class JourneyCardLandingGuardTest {
    @Test fun `여정 결과 착지는 전환이 끝난 뒤 비우고 기다렸다 앉힌다`() {
        val code = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu/directions/DirectionsScreen.kt").readText()
        val effect = code.substringAfter("LaunchedEffect(s.landing)").substringBefore("runCatching { requester?.requestFocus() }")
        val branch = effect.indexOf("landing.target == LandingTarget.JourneyResult")
        val resumed = effect.indexOf("withStateAtLeast(Lifecycle.State.RESUMED)", branch)
        val clear = effect.indexOf("focusManager.clearFocus()", resumed)
        val gap = effect.indexOf("delay(REREAD_GAP_MS)", clear)
        val land = effect.indexOf("landRevealed(ui.journeyBring, ui.journeyFocus")
        assertTrue(branch >= 0 && resumed > branch && clear > resumed && gap > clear && land > gap, "전환 끝 → 비우기 → 간격 → 들이고 앉히기")
        // 화면이 막 들어온 첫 프레임에 효과가 같은 요청으로 취소·재시작된다(실측) — 소비가 첫 프레임 앞이면 재시작한 쪽이 건너뛴다.
        val frame = effect.indexOf("withFrameNanos { }")
        val consume = effect.indexOf("vm.consumedLanding = landing.seq")
        assertTrue(frame in 0 until consume, "소비는 첫 프레임 뒤")
    }
}
