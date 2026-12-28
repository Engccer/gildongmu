package space.dodoplanet.gildongmu.a11y

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * B21 ⑨: 이름을 눌러 여는 줄은 병합 전 트리에서도 노드 하나이고(링크 자식 없음), 낭독 글자와 작업 메뉴가 그대로이며, 손가락으로 누른 이름만 열린다.
 * ⚠ 터치 탐색이 켜진 기기에서는 이름 누르기를 받지 않으므로 화면 읽기 프로그램을 끄고 돌린다.
 */
@RunWith(AndroidJUnit4::class)
class InlineTargetTextA11yTest {
    @get:Rule
    val rule = createAndroidComposeRule<ComponentActivity>()

    private val line = "신림선, 신림 승차, 관악산 하차"
    private val opened = mutableListOf<Int>()

    private fun show(spoken: String?) {
        val actions = listOf(CustomAccessibilityAction("신림 상세 보기") { true })
        rule.setContent {
            MaterialTheme {
                InlineTargetText(
                    AnnotatedString(line),
                    InlineTargets(listOf("신림", "관악산"), avoiding = listOf("신림선")) { opened += it },
                    Modifier.fillMaxWidth().semantics { customActions = actions }.mergedRow("row", spoken).padding(vertical = 8.dp),
                )
            }
        }
    }

    /** 글자 [index] 한가운데(줄 안쪽 여백 8dp를 더한 노드 좌표)를 누른다. */
    private fun tapCharacter(index: Int) {
        val results = mutableListOf<TextLayoutResult>()
        rule.onNodeWithTag("row", useUnmergedTree = true).fetchSemanticsNode().config[SemanticsActions.GetTextLayoutResult].action!!(results)
        val center = results.single().getBoundingBox(index).center
        val top = with(rule.density) { 8.dp.toPx() }
        rule.onNodeWithTag("row").performTouchInput { click(center + Offset(0f, top)) }
        rule.waitForIdle()
    }

    @Test
    fun rowStaysOneNodeWithPlainTextAndActions() {
        show(spoken = null)
        val node = rule.onNodeWithTag("row", useUnmergedTree = true).assertHasNoClickAction().fetchSemanticsNode()
        assertEquals("링크 자식 노드가 없다", 0, node.children.size)
        assertEquals("밑줄 스팬이 낭독 글자에 실리지 않는다", listOf(AnnotatedString(line)), node.config.getOrNull(SemanticsProperties.Text))
        assertEquals(listOf("신림 상세 보기"), node.config.getOrNull(SemanticsActions.CustomActions)?.map { it.label })
        rule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.Focused), useUnmergedTree = true).assertCountEquals(1)
    }

    @Test
    fun spokenRowDropsTheText() {
        show(spoken = "Sillim Line, board at Sillim")
        val node = rule.onNodeWithTag("row", useUnmergedTree = true).fetchSemanticsNode()
        assertEquals(0, node.children.size)
        assertEquals(listOf("Sillim Line, board at Sillim"), node.config.getOrNull(SemanticsProperties.ContentDescription))
        assertNull(node.config.getOrNull(SemanticsProperties.Text))
    }

    @Test
    fun onlyTheTappedNameOpens() {
        show(spoken = null)
        tapCharacter(line.indexOf("신림선"))
        tapCharacter(line.indexOf("승차"))
        assertEquals("노선 이름과 다른 글자는 열지 않는다", emptyList<Int>(), opened)
        tapCharacter(line.indexOf("신림 승차"))
        tapCharacter(line.indexOf("관악산") + 2)
        assertEquals(listOf(0, 1), opened)
    }
}
