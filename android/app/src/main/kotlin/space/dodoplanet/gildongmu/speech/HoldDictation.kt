package space.dodoplanet.gildongmu.speech

import kotlin.math.abs

/** 홀드 버튼이 세션에 거는 조작(B22) — [DictationSession]이 구현하고 테스트는 가짜를 쓴다. */
interface HoldSession {
    val phaseNow: DictationPhase
    fun beginHold(): Boolean
    fun release()
    fun pause(onPaused: (String?) -> Unit)
    fun cancel()
    fun toggle()
}

/** 홀드 버튼이 화면 통지 창구로 내는 안내. 문장은 화면이 고른다. */
enum class HoldAnnouncement { Guide, Cancelled }

enum class HoldHaptic { Lock, Cancel }

/**
 * 「길게 누르기」 받아쓰기 버튼의 판정(B22, iOS `HoldDictationButton` 미러, 헌장 §6 홀드 불변식).
 * 입력은 제스처 계층이 넘긴다: 누름이 [HOLD_THRESHOLD_MS] 넘게 이어지면 [holdBegan], 놓으면 [holdEnded], 그 사이 이동은 [slid],
 * 그보다 짧은 누름과 접근성 누르기(TalkBack 두 번 탭·한소네 엔터)는 [tapped]. 한소네 홀드 키(백스페이스-스페이스-2)는 커서 자리에
 * 실제 터치 다운·업을 넣으므로 손가락 홀드와 같은 길을 탄다(2026-12-05 실측).
 * - 짧은 누르기는 대기 중이면 사용법 안내만 한다(녹음하지 않는다). 홀드 없이 시작된 세션(바로가기)이 듣는 중이면 그 세션을 끝낸다 —
 *   시작한 방식이 끝내는 방식을 정한다(불변식 ⑧).
 * - 밀기(위로 잠금, 왼쪽 취소)는 [onPause]가 있는 화면(채팅)에서만.
 */
class HoldDictationController(
    private val session: HoldSession,
    private val hasMicPermission: () -> Boolean,
    private val requestMicPermission: () -> Unit,
    private val onPress: () -> Unit,
    private val announce: (HoldAnnouncement) -> Unit,
    private val haptic: (HoldHaptic) -> Unit,
    private val showVisibleHint: () -> Unit,
    private val onPause: ((String?) -> Unit)?,
) {
    /** 손가락(또는 한소네 홀드 키)이 쥐고 있는 세션이 있다. */
    var holding = false
        private set

    val allowsSlides: Boolean get() = onPause != null

    fun holdBegan() {
        if (holding) return
        val phase = session.phaseNow
        // 홀드 없이 시작된 세션·다운로드 대기·지원 조회 중엔 새 세션을 만들지 않는다
        if (phase != DictationPhase.Idle && phase != DictationPhase.Denied) return
        if (!hasMicPermission()) return requestMicPermission() // 권한 창이 누름을 끊는다. 허용 뒤 다시 누른다
        holding = true
        onPress()
        session.beginHold()
    }

    fun holdEnded() {
        if (!holding) return
        holding = false
        session.release()
    }

    /** 누른 채 화면이 떠났다(제스처가 취소됐다): 확정이 아니라 폐기다. */
    fun holdAbandoned() {
        if (!holding) return
        holding = false
        session.cancel()
    }

    /** 홀드 성립 뒤 누름 시작점 기준 누적 이동. 지배 축으로 가려 대각선 오발동을 막는다. */
    fun slid(dx: Float, dy: Float, threshold: Float) {
        if (!holding) return
        val paused = onPause ?: return
        // 누르는 동안 세션이 스스로 끝났다(60초 상한 등): 결과는 이미 전달됐으니 잠금·취소할 것이 없다
        if (session.phaseNow == DictationPhase.Idle || session.phaseNow == DictationPhase.Denied) {
            holding = false
            return
        }
        if (dy <= -threshold && abs(dy) >= abs(dx)) {
            holding = false
            haptic(HoldHaptic.Lock) // 녹음 중이라 소리 대신 진동, 통지는 정지 뒤 화면 몫
            session.pause(paused)
        } else if (dx <= -threshold && abs(dx) > abs(dy)) {
            holding = false
            haptic(HoldHaptic.Cancel)
            session.cancel()
            announce(HoldAnnouncement.Cancelled) // 녹음이 끝난 뒤라 발화해도 된다
        }
    }

    fun tapped() {
        if (holding) return
        when (session.phaseNow) {
            DictationPhase.Listening -> { onPress(); session.toggle() }
            // 인식 모델 내려받기 대기는 탭 방식처럼 다시 눌러 그만둔다(마이크가 꺼져 있다)
            DictationPhase.Preparing -> session.toggle()
            // 지원 조회 중: 「누른 채로 말해 주세요」는 오발화라 무반응
            DictationPhase.Starting -> Unit
            DictationPhase.Idle, DictationPhase.Denied -> { announce(HoldAnnouncement.Guide); showVisibleHint() }
        }
    }

    companion object {
        /** iOS `UILongPressGestureRecognizer.minimumPressDuration` 0.25초. */
        const val HOLD_THRESHOLD_MS = 250L

        /** iOS `slideThreshold` 60pt — 안드로이드는 같은 수의 dp. */
        const val SLIDE_THRESHOLD_DP = 60f
    }
}
