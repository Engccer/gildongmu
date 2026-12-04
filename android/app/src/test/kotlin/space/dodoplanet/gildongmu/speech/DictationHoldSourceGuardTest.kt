package space.dodoplanet.gildongmu.speech

import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertTrue

/**
 * A78 배선 가드(spec 2026-12-05-and-dictation-hold-design.md): 화면 배선은 JVM 테스트 레인이 없어 소스로 잠근다.
 * 칸 자체의 전이는 `SearchViewModelTest`·`EndpointPickerTest`·`:kit` `DictationDeliveryHoldTest`가 잠근다.
 */
class DictationHoldSourceGuardTest {
    private val app = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu")
    private fun src(path: String) = app.resolve(path).readText()

    private val screens = listOf("search/SearchScreen.kt", "directions/EndpointSearchContent.kt")

    @Test fun `앱 전체 표식은 세션 생성 자리의 활성 훅 한 곳에서 켜고 끈다`() {
        val session = src("speech/DictationSession.kt")
        assertTrue(Regex("""\{ active ->[\s\S]{0,120}GuideSession\.setOutputSuppressed\(active, owner\)[\s\S]{0,40}DictationActivity\.set\(active, owner\)""").containsMatchIn(session))
        val setters = app.walkTopDown().filter { it.isFile && it.extension == "kt" && it.name != "DictationActivity.kt" && it.readText().contains("DictationActivity.set(") }.map { it.name }.toList()
        assertTrue(setters == listOf("DictationSession.kt"), "표식을 켜는 자리: $setters")
    }

    @Test fun `두 화면은 표식이 꺼지면 칸을 내고 떠날 때 비운다(구성 변경 제외)`() {
        for (path in screens) {
            val s = src(path)
            assertTrue(Regex("""DictationActivity\.anyActive\.collect \{ active -> if \(!active\) \w+\.releaseHeldDelivery\(\) \}""").containsMatchIn(s), "$path 해제")
            assertTrue(Regex("""onDispose \{ if \(activity\?\.isChangingConfigurations != true\) \w+\.discardHeldDelivery\(\) \}""").containsMatchIn(s), "$path 떠날 때 비움")
        }
    }

    @Test fun `첫 결과 착지는 스크롤 앞과 포커스 직전에 받아쓰기 중이면 그만둔다`() {
        val guardText = "if (DictationActivity.anyActive.value) return@LaunchedEffect"
        for (path in screens) {
            val s = src(path)
            val before = s.indexOf(guardText)
            val bring = s.indexOf("bringIntoView()", before)
            val after = s.indexOf(guardText, bring)
            val focus = s.indexOf("requestFocus()", after)
            assertTrue(before > 0 && bring > before && after > bring && focus > after, "$path 스크롤 앞·스크롤 뒤 포커스 앞")
        }
    }

    @Test fun `받아쓰기 안내는 쥔 결과와 한 문장으로 합치는 창구로 게시한다`() {
        assertTrue(src("search/SearchScreen.kt").contains("onNotice = { vm.announceDictationNotice("), "검색 탭")
        assertTrue(src("directions/EndpointSearchContent.kt").contains("onNotice = { picker.postDictationNotice("), "끝점 검색")
    }

    @Test fun `A79 음성 검색 바로가기는 새 소식 창이 떠 있거나 판정 전 미확인이면 리셋 전에 받아쓰기 신호를 내린다`() {
        val s = src("nav/AppRoot.kt")
        val read = s.indexOf("val noticeUnjudgedUnconfirmed = !ReleaseNotice.judgedThisProcess && !releaseNotice.isConfirmed()")
        val take = s.indexOf("AppSession.take(launchOwner")
        val lower = s.indexOf("if (action == LaunchAction.voiceSearch && (releaseNoticeOpen || noticeUnjudgedUnconfirmed)) {\n            AppSession.voiceStartRequested.value = false")
        val reset = s.indexOf("navController.resetAllTabs(currentTabs, startTab, target)")
        // 멈추는 읽기는 키를 바꾸는 take 앞(뒤면 리셋 전에 효과가 취소된다), 신호 내림은 take 뒤·리셋 앞
        assertTrue(read in 0 until take && take < lower && lower < reset, "read=$read take=$take lower=$lower reset=$reset")
        // 창을 닫아도 시작하지 않는다 — 닫기 핸들러는 신호를 다시 세우지 않는다
        assertTrue(Regex("""voiceStartRequested\.value = true""").findAll(s).none())
    }
}
