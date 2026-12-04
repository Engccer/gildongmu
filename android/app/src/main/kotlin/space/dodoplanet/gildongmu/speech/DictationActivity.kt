package space.dodoplanet.gildongmu.speech

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * 앱 어디서든 받아쓰기 세션이 지원 조회 중이거나 듣는 중인가(A78, iOS `SpeechService.isAnyActive`, spec 2026-12-05-and-dictation-hold-design.md §1).
 * 세션마다 고유 토큰으로 켜고 끈다(동일성 집합 — 한 세션의 꺼짐이 다른 세션의 켜짐을 지우지 않게). 메인 스레드 전용.
 * 검색 결과의 통지·착지를 쥐는 판정이 결과 도착 순간에 이 값을 직접 읽는다.
 */
object DictationActivity {
    private val owners = mutableSetOf<Any>()
    private val _anyActive = MutableStateFlow(false)
    val anyActive: StateFlow<Boolean> = _anyActive.asStateFlow()

    fun set(active: Boolean, owner: Any) {
        if (active) owners += owner else owners -= owner
        _anyActive.value = owners.isNotEmpty()
    }

    /** 테스트 전용. */
    internal fun resetForTest() {
        owners.clear()
        _anyActive.value = false
    }
}
