package space.dodoplanet.gildongmu.chat

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.junit4.accessibility.enableAccessibilityChecks
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.tryPerformAccessibilityChecks
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import space.dodoplanet.gildongmu.DeviceFixtures
import space.dodoplanet.gildongmu.R
import space.dodoplanet.gildongmu.i18n.appLocalized
import space.dodoplanet.gildongmu.kit.KitJson
import space.dodoplanet.gildongmu.kit.models.JourneyChatPayload

/**
 * 채팅 여정 카드 검사 레인(B29): 줄 순서(제목 → 합계 → 안내 시작 → 길찾기에서 열기), 제목·합계는 헤딩·버튼이 아닌 한 객체, 버튼 48dp, ATF.
 * 버튼은 누르지 않는다(세션·측위를 시작하지 않는다). 머신 게이트 밖 — `adb` 연결 시 `./gradlew :app:connectedDebugAndroidTest`.
 */
@RunWith(AndroidJUnit4::class)
class ChatJourneyCardA11yTest {
    @get:Rule
    val rule = createAndroidComposeRule<ComponentActivity>()

    private val payload = KitJson.decodeFromString(JourneyChatPayload.serializer(), DeviceFixtures.kit("chat-journey-render.json"))

    private fun top(tag: String) = rule.onNodeWithTag(tag).performScrollTo().getBoundsInRoot().top

    @Test
    fun cardRowsReadInOrderAsSingleObjects() {
        rule.setContent { MaterialTheme { Column(Modifier.verticalScroll(rememberScrollState())) { JourneyChatCard(payload, "k") } } }
        rule.enableAccessibilityChecks()
        val order = listOf("journey-card-title-k", "journey-card-totals-k", "journey-card-start-k", "journey-card-open-k").map(::top)
        assertTrue("줄 순서 $order", order.zipWithNext().all { (a, b) -> a < b })
        for (tag in listOf("journey-card-title-k", "journey-card-totals-k")) {
            rule.onNodeWithTag(tag).assertHasNoClickAction().assert(SemanticsMatcher.keyNotDefined(SemanticsProperties.Heading))
        }
        val res = rule.activity.resources
        rule.onNodeWithTag("journey-card-start-k").assertHasClickAction().assertHeightIsAtLeast(48.dp)
            .assertTextEquals(appLocalized(res, R.string.beacon_start))
        rule.onNodeWithTag("journey-card-open-k").assertHasClickAction().assertHeightIsAtLeast(48.dp)
            .assertTextEquals(appLocalized(res, R.string.android_journey_openInDirections))
        rule.onRoot().tryPerformAccessibilityChecks()
    }
}
