package space.dodoplanet.gildongmu.speech

import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** A78 앱 전체 받아쓰기 표식 — 소유자 동일성 집합(한 세션의 꺼짐이 다른 세션의 켜짐을 지우지 않는다). */
class DictationActivityTest {
    @AfterTest fun reset() = DictationActivity.resetForTest()

    @Test fun `세션 둘 중 하나가 꺼져도 다른 하나가 켜져 있으면 참이다`() {
        val a = Any(); val b = Any()
        DictationActivity.set(true, a)
        DictationActivity.set(true, b)
        DictationActivity.set(false, a)
        assertTrue(DictationActivity.anyActive.value)
        DictationActivity.set(false, b)
        assertFalse(DictationActivity.anyActive.value)
    }

    @Test fun `켜지 않은 소유자의 꺼짐은 아무것도 바꾸지 않는다`() {
        val a = Any()
        DictationActivity.set(true, a)
        DictationActivity.set(false, Any())
        assertTrue(DictationActivity.anyActive.value)
    }
}
