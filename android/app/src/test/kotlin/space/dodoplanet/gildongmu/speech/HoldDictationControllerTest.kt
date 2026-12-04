package space.dodoplanet.gildongmu.speech

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** 홀드 받아쓰기 버튼 판정(B22, 헌장 §6 홀드 불변식)을 가짜 세션으로 잠근다. 제스처 계층·실제 녹음은 실기기 판정. */
class HoldDictationControllerTest {
    private class FakeSession : HoldSession {
        override var phaseNow: DictationPhase = DictationPhase.Idle
        val calls = ArrayList<String>()
        var pausedTo: ((String?) -> Unit)? = null
        override fun beginHold(): Boolean { calls += "begin"; phaseNow = DictationPhase.Starting; return true }
        override fun release() { calls += "release" }
        override fun pause(onPaused: (String?) -> Unit) { calls += "pause"; pausedTo = onPaused }
        override fun cancel() { calls += "cancel"; phaseNow = DictationPhase.Idle }
        override fun toggle() { calls += "toggle" }
    }

    private val session = FakeSession()
    private var granted = true
    private val events = ArrayList<String>()
    private val paused = ArrayList<String?>()

    private fun controller(chat: Boolean = false) = HoldDictationController(
        session = session,
        hasMicPermission = { granted },
        requestMicPermission = { events += "permission" },
        onPress = { events += "press" },
        announce = { events += "announce:$it" },
        haptic = { events += "haptic:$it" },
        showVisibleHint = { events += "hint" },
        onPause = if (chat) ({ t -> paused += t }) else null,
    )

    @Test fun `짧은 누르기는 대기 중이면 사용법 안내만 하고 녹음하지 않는다(불변식 ②)`() {
        val c = controller()
        c.tapped()
        assertEquals(listOf("announce:Guide", "hint"), events)
        assertTrue(session.calls.isEmpty())
    }

    @Test fun `누르고 있으면 시작, 놓으면 확정(불변식 ③·⑤)`() {
        val c = controller()
        c.holdBegan()
        assertTrue(c.holding)
        assertEquals(listOf("press"), events) // 낭독 재생 정지
        c.holdEnded()
        assertFalse(c.holding)
        assertEquals(listOf("begin", "release"), session.calls)
        c.holdEnded() // 두 번째 놓음은 무시
        assertEquals(listOf("begin", "release"), session.calls)
    }

    @Test fun `권한이 없으면 홀드는 시작하지 않고 권한만 묻는다(불변식 ⑥ 무음)`() {
        granted = false
        val c = controller()
        c.holdBegan()
        assertFalse(c.holding)
        assertEquals(listOf("permission"), events)
        c.holdEnded()
        assertTrue(session.calls.isEmpty())
    }

    @Test fun `홀드 없이 시작된 세션(바로가기)은 짧은 누르기로 끝내고 홀드로 덮어쓰지 않는다(불변식 ⑧)`() {
        session.phaseNow = DictationPhase.Listening
        val c = controller()
        c.holdBegan()
        assertFalse(c.holding)
        c.tapped()
        assertEquals(listOf("toggle"), session.calls)
        session.phaseNow = DictationPhase.Starting
        c.tapped() // 준비 중엔 무반응
        assertEquals(listOf("toggle"), session.calls)
        assertFalse(events.any { it.startsWith("announce") })
    }

    @Test fun `홀드 중 짧은 누르기 신호는 무시한다`() {
        val c = controller()
        c.holdBegan()
        c.tapped()
        assertEquals(listOf("begin"), session.calls)
    }

    @Test fun `채팅만 밀기가 있다 — 위로 잠금, 왼쪽 취소 뒤 취소 통지, 지배 축으로 가른다(불변식 ④)`() {
        val search = controller()
        search.holdBegan()
        search.slid(0f, -100f, 60f)
        assertTrue(search.holding) // 검색은 밀기 없음
        search.holdEnded()

        session.phaseNow = DictationPhase.Idle
        session.calls.clear(); events.clear()
        val chat = controller(chat = true)
        chat.holdBegan()
        chat.slid(-50f, -30f, 60f) // 문턱 전
        assertTrue(chat.holding)
        chat.slid(-70f, -80f, 60f) // 위가 지배 → 잠금
        assertFalse(chat.holding)
        assertEquals(listOf("begin", "pause"), session.calls)
        assertTrue("haptic:Lock" in events)
        session.pausedTo!!("서울역")
        assertEquals(listOf<String?>("서울역"), paused)
        chat.holdEnded() // 잠금 뒤 놓음은 무시
        assertEquals(listOf("begin", "pause"), session.calls)

        session.phaseNow = DictationPhase.Idle
        session.calls.clear(); events.clear()
        chat.holdBegan()
        chat.slid(-90f, -40f, 60f) // 왼쪽이 지배 → 취소
        assertEquals(listOf("begin", "cancel"), session.calls)
        assertEquals(listOf("press", "haptic:Cancel", "announce:Cancelled"), events)
    }

    @Test fun `누른 채 화면이 떠나면 확정이 아니라 폐기한다`() {
        val c = controller(chat = true)
        c.holdBegan()
        c.holdAbandoned()
        assertFalse(c.holding)
        assertEquals(listOf("begin", "cancel"), session.calls)
        c.holdEnded() // 뒤늦은 놓음은 무시
        assertEquals(listOf("begin", "cancel"), session.calls)
    }

    @Test fun `누르는 동안 세션이 스스로 끝났으면 밀기는 잠금·취소를 말하지 않는다`() {
        val c = controller(chat = true)
        c.holdBegan()
        session.phaseNow = DictationPhase.Idle // 60초 상한으로 끝나 전사가 이미 전달됐다
        c.slid(-100f, 0f, 60f)
        assertFalse(c.holding)
        assertEquals(listOf("begin"), session.calls)
        assertEquals(listOf("press"), events)
    }

    @Test fun `모델 내려받기 대기 중 짧은 누르기는 탭 방식처럼 대기를 그만둔다`() {
        session.phaseNow = DictationPhase.Preparing
        controller().tapped()
        assertEquals(listOf("toggle"), session.calls)
        assertTrue(events.isEmpty())
    }
}
