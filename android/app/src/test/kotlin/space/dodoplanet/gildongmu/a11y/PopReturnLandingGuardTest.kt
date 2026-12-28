package space.dodoplanet.gildongmu.a11y

import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** 상세에서 돌아온 착지의 순서 — 계측 테스트는 화면 전환을 거치지 않아 한소네 커서가 앞쪽 버튼에 앉는 것을 잡지 못하므로 소스로 지킨다. */
class PopReturnLandingGuardTest {
    private val main = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu")

    @Test fun `대기는 전환 끝, 비우기, 간격 순이다`() {
        val code = main.resolve("a11y/Landing.kt").readText().substringAfter("fun rememberPopReturnWait()")
        val order = listOf("withStateAtLeast(Lifecycle.State.RESUMED)", "focusManager.clearFocus()", "delay(POP_RETURN_GAP_MS)").map(code::indexOf)
        assertTrue(order.all { it >= 0 } && order == order.sorted(), "$order")
    }

    @Test fun `복귀 착지는 키를 꺼낸 뒤 그 대기를 거친다`() {
        val orReturn = "\\s*\\?: return@LaunchedEffect"
        for ((file, takes) in listOf(
            "directions/DirectionsScreen.kt" to listOf("val key = takeSettingsReturn\\(\\)$orReturn"),
            "nearby/NearbyKindScreen.kt" to listOf("val key = vm\\.returnFocus\\.take\\(\\)$orReturn"),
            "nearby/NearbyHubScreen.kt" to listOf("val key = takeReturnFocus\\(\\)$orReturn"),
            // 첫 진입(키 없음)의 제목 착지는 한 프레임 그대로다.
            "place/PlaceDetailScreen.kt" to listOf("val key = takeReturnFocus\\(\\)\\s+if \\(key == null\\) withFrameNanos \\{ \\} else"),
            "chat/ChatScreen.kt" to listOf(
                "if \\(takeSettingsReturn\\(\\) != SETTINGS_RETURN_KEY\\) return@LaunchedEffect",
                "val key = vm\\.takeReturnFocus\\(\\)$orReturn",
            ),
        )) {
            val code = main.resolve(file).readText()
            // 대기의 정체까지 본다: 이름만 같은 한 프레임 대기로 바뀌면 잡아야 한다.
            for (take in takes) {
                val site = Regex("val awaitPopReturn = rememberPopReturnWait\\(\\)\\s+LaunchedEffect\\(Unit\\) \\{\\s+$take\\s+awaitPopReturn\\(\\)")
                assertEquals(1, site.findAll(code).count(), "$file: $take")
            }
        }
    }

    @Test fun `화면 밖일 수 있는 버튼은 먼저 스크롤하고, 표시줄은 다른 버튼을 거친다`() {
        fun effect(file: String) = main.resolve(file).readText().substringAfter("awaitPopReturn()").substringBefore("\n    }\n")
        fun ordered(code: String, vararg marks: String) = marks.map(code::indexOf).let { at ->
            assertTrue(at.all { it >= 0 } && at == at.sorted(), "${marks.toList()} $at")
        }
        ordered(effect("nearby/NearbyHubScreen.kt"), "if (key == LOCATION_BAR_KEY) {", "settingsFocus.requestFocus()", "delay(POP_RETURN_GAP_MS)", "rowBring[key]?.bringIntoView()", "requester?.requestFocus()")
        ordered(effect("place/PlaceDetailScreen.kt"), "returnBring[key]?.bringIntoView()", "target.requestFocus()")
        assertTrue(".bringIntoViewRequester(rowBring.bringFor(hubKey(kind)))" in main.resolve("nearby/NearbyHubScreen.kt").readText())
        val place = main.resolve("place/PlaceDetailScreen.kt").readText()
        for (key in listOf("CHAT_RETURN_KEY", "\"anchor-\${kind.name}\"")) assertTrue(".testTag($key).bringIntoViewRequester(returnBring.bringFor($key))" in place, key)
    }
}
