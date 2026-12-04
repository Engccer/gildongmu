package space.dodoplanet.gildongmu.settings

import androidx.activity.ComponentActivity
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.accessibility.enableAccessibilityChecks
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import space.dodoplanet.gildongmu.a11y.AppNotices
import space.dodoplanet.gildongmu.kit.InMemoryKeyValueStore
import space.dodoplanet.gildongmu.nav.AppTab

/** E68(spec 2026-12-05-and-tab-order-design.md): 한 줄 = 한 탭, 작업 메뉴는 할 수 있는 이동만, 옮기면 저장·통지·그 줄 착지, 되돌리기는 미지정 저장과 통지. 저장소는 메모리. */
@RunWith(AndroidJUnit4::class)
class TabOrderScreenA11yTest {
    @get:Rule
    val rule = createAndroidComposeRule<ComponentActivity>()

    private lateinit var store: SettingsStore

    @Before fun reset() {
        AppNotices.reset()
        store = SettingsStore(InMemoryKeyValueStore()).also { it.load() }
    }

    private fun show() = rule.setContent { MaterialTheme { TabOrderScreen(store = store) {} } }

    private fun actions(tab: AppTab): List<String> =
        rule.onNodeWithTag("taborder-${tab.rawValue}").fetchSemanticsNode().config.getOrElse(SemanticsActions.CustomActions) { emptyList() }.map { it.label }

    private fun perform(tab: AppTab, label: String) {
        val action = rule.onNodeWithTag("taborder-${tab.rawValue}").fetchSemanticsNode().config[SemanticsActions.CustomActions].first { it.label == label }
        rule.runOnIdle { action.action() }
        rule.waitForIdle()
    }

    @Test
    fun rowsAreTabNamesInDefaultOrderWithAvailableMoves() {
        show()
        rule.enableAccessibilityChecks()
        rule.waitForIdle()
        rule.onNodeWithTag("title").assertIsFocused() // push 진입 착지 = 제목
        rule.onNodeWithTag("taborder-chat").assertTextEquals("채팅")
        rule.onNodeWithTag("status").assert(!hasAnyAncestor(hasScrollAction())) // 통지 줄은 스크롤 밖(A82)
        assertEquals(listOf("아래로"), actions(AppTab.chat))
        assertEquals(listOf("위로", "아래로"), actions(AppTab.search)) // 둘째 줄의 맨 위로는 위로와 같다
        assertEquals(listOf("맨 위로", "위로", "아래로"), actions(AppTab.directions))
        assertEquals(listOf("맨 위로", "위로"), actions(AppTab.nearby))
    }

    @Test
    fun moveToTopSavesAnnouncesAndKeepsCursorOnRow() {
        show()
        rule.waitForIdle()
        perform(AppTab.nearby, "맨 위로")
        assertEquals(listOf(AppTab.nearby, AppTab.chat, AppTab.search, AppTab.directions), AppTab.order(store.tabOrderRaw.value, experimental = true))
        rule.waitUntil(3_000) { runCatching { rule.onNodeWithTag("taborder-nearby").assertIsFocused() }.isSuccess } // 비우고 기다린 뒤 다시 착지
        // 통지는 다시 앉힌 뒤에 나간다(재착지의 줄 이름 출력이 통지를 지우지 않게, 한소네 2026-12-05).
        rule.waitUntil(3_000) { runCatching { rule.onNodeWithTag("status").assertTextEquals("1번째로 옮겼습니다") }.isSuccess }
        rule.onNodeWithTag("taborder-nearby").assertIsFocused() // 통지가 커서를 옮기지 않는다
        assertEquals(listOf("아래로"), actions(AppTab.nearby)) // 맨 위 줄이 됐다
    }

    @Test
    fun movingTheFocusedRowKeepsFocusWithoutReLanding() {
        // 한소네(2026-12-05): 포커스를 쥔 줄을 다시 앉히면 「비우기」가 커서를 「뒤로」 버튼에 보냈다 오게 해 통지가 지워졌다.
        // 쥐고 있으면 비우지 않는다 — 옮긴 직후에도 포커스가 그 줄에 있고 통지가 바로 나간다.
        show()
        rule.waitForIdle()
        rule.onNodeWithTag("taborder-nearby").performSemanticsAction(SemanticsActions.RequestFocus)
        rule.waitForIdle()
        perform(AppTab.nearby, "맨 위로")
        rule.onNodeWithTag("taborder-nearby").assertIsFocused()
        rule.onNodeWithTag("status").assertTextEquals("1번째로 옮겼습니다")
    }

    @Test
    fun resetOnDefaultOrderStillAnnounces() {
        show()
        rule.waitForIdle()
        rule.onNodeWithTag("taborder-reset").performScrollTo().performClick() // 이미 기본 순서여도 같은 문장(결과 상태, iOS 같음)
        rule.waitForIdle()
        assertEquals("", store.tabOrderRaw.value)
        rule.onNodeWithTag("status").assertTextEquals("기본 순서로 되돌렸습니다")
    }

    @Test
    fun resetAfterMoveStoresUnsetAndKeepsCursorOffRows() {
        show()
        rule.waitForIdle()
        perform(AppTab.chat, "아래로")
        rule.onNodeWithTag("taborder-reset").performScrollTo().performClick()
        rule.waitForIdle()
        assertEquals("", store.tabOrderRaw.value) // 기본 순서 = 미지정
        rule.onNodeWithTag("status").assertTextEquals("기본 순서로 되돌렸습니다")
        rule.mainClock.advanceTimeBy(800) // 가상 시계(컴포지션 delay는 Thread.sleep으로 흐르지 않는다). 직전 이동의 재착지 대기(250ms)가 지나도 커서를 탭 줄로 끌어가지 않는다(pending 취소)
        rule.waitForIdle()
        rule.onNodeWithTag("taborder-chat").assertIsNotFocused()
        rule.onNodeWithTag("status").assertTextEquals("기본 순서로 되돌렸습니다") // 미뤄 둔 이동 통지가 뒤늦게 덮지 않는다
    }
}
