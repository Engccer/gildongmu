package space.dodoplanet.gildongmu.a11y

import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertTrue

/** 상세에서 돌아온 착지의 순서 — 계측 테스트는 화면 전환을 거치지 않아 한소네 커서가 앞쪽 버튼에 앉는 것을 잡지 못하므로 소스로 지킨다. */
class PopReturnLandingGuardTest {
    private val main = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu")

    @Test fun `대기는 전환 끝, 비우기, 간격 순이다`() {
        val code = main.resolve("a11y/Landing.kt").readText().substringAfter("fun rememberPopReturnWait()")
        val order = listOf("withStateAtLeast(Lifecycle.State.RESUMED)", "focusManager.clearFocus()", "delay(POP_RETURN_GAP_MS)").map(code::indexOf)
        assertTrue(order.all { it >= 0 } && order == order.sorted(), "$order")
    }

    @Test fun `길찾기, 내 주변, 채팅은 복귀 키를 꺼낸 뒤 그 대기를 거쳐 착지한다`() {
        for ((file, take) in listOf(
            "directions/DirectionsScreen.kt" to "takeSettingsReturn()",
            "nearby/NearbyKindScreen.kt" to "vm.returnFocus.take()",
            "chat/ChatScreen.kt" to "vm.takeReturnFocus()",
        )) {
            val code = main.resolve(file).readText()
            assertTrue(Regex("val key = ${Regex.escape(take)} \\?: return@LaunchedEffect\\s+awaitPopReturn\\(\\)").containsMatchIn(code), file)
        }
    }
}
