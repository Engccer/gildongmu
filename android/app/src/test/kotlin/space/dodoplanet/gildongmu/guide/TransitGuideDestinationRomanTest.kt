package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import org.junit.jupiter.api.extension.RegisterExtension
import space.dodoplanet.gildongmu.MainDispatcherExtension
import space.dodoplanet.gildongmu.kit.DataLocale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

private fun TestScope.settle() { runCurrent(); advanceTimeBy(1); runCurrent() }

/**
 * B31 ⓑ: 대중교통 세션이 목적지 라틴 표기를 들고 시작한다(iOS `startTransit(destinationRoman:)`). 영어 화면의 시작 통지가
 * 라틴 표기로 이름을 말하고, 라틴 표기가 없으면 한글 이름을 영어 문장에 끼우지 않는다(A52). 한국어는 종전과 같다.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class TransitGuideDestinationRomanTest {
    private val dispatcher = StandardTestDispatcher()

    @JvmField
    @RegisterExtension
    val main = MainDispatcherExtension(dispatcher)

    private fun TransitGuideHarness.begin(roman: String?, locale: DataLocale) {
        dataLocaleValue = locale
        model.start(subwayRoute(), "여의도역", roman, dest, accessible = false, aboard = null)
    }

    @Test fun `영어에 라틴 표기가 있으면 시작 통지가 그 이름을 말한다`() = transitTest(dispatcher) { h ->
        h.begin("Yeouido Station", DataLocale.en)
        settle()
        assertEquals("Yeouido Station", h.model.ui.value.destinationRoman)
        val spoken = h.speaker.texts.first()
        assertTrue(spoken.contains("Yeouido Station") && !spoken.contains("여의도"), spoken)
    }

    @Test fun `영어에 라틴 표기가 없으면 한글 이름을 끼우지 않고 이름 없는 문구로 간다(A52)`() = transitTest(dispatcher) { h ->
        h.begin(null, DataLocale.en)
        settle()
        assertNull(h.model.ui.value.destinationRoman)
        assertFalse(h.speaker.texts.first().contains("여의도"), h.speaker.texts.first())
    }

    @Test fun `한국어는 라틴 표기가 있어도 종전과 같다`() = transitTest(dispatcher) { h ->
        h.begin("Yeouido Station", DataLocale.ko)
        settle()
        val spoken = h.speaker.texts.first()
        assertTrue(spoken.contains("여의도역") && !spoken.contains("Yeouido"), spoken)
    }
}
