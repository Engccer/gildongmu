package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import space.dodoplanet.gildongmu.kit.DirectionsEndpoint

/**
 * 안내 주도 변경의 길찾기 폼 동기화 채널(iOS `GuideFormSyncStore`, spec 2026-08-12 §5·M4b §3). 시트는 탭을 모르므로 이 스토어를 거치고
 * `DirectionsViewModel.applyGuideFormSync`가 소비한다. 목적지·경유지 채널을 가른다 — 한 값이면 "도착지 없이 경유지만 바뀜"을 표현할 수 없다.
 * 게시는 모델 함수가 true를 돌려줄 때만(세션에 반영되지 않은 선택은 폼에 보내지 않는다). 경유지 **도착**은 보내지 않는다(폼은 사용자 질의).
 * 경유지 **삭제**는 보낸다(E94h 위원장 판정 2026-12-03, 종전 Q-m11을 바꿨다): 안 보내면 지운 경유지를 지나는 길로 다시 조회된다.
 * `take`는 읽고 비우는 한 연산이라 두 소비 경로가 같은 값을 두 번 쓰지 않는다(게시·소비 모두 메인 스레드).
 */
object GuideFormSync {
    private val _pending = MutableStateFlow<DirectionsEndpoint.Place?>(null)
    val pending: StateFlow<DirectionsEndpoint.Place?> = _pending.asStateFlow()
    private val _pendingWaypoint = MutableStateFlow<GuideWaypointSync?>(null)
    val pendingWaypoint: StateFlow<GuideWaypointSync?> = _pendingWaypoint.asStateFlow()

    fun post(endpoint: DirectionsEndpoint.Place) { _pending.value = endpoint }
    fun postWaypoint(endpoint: DirectionsEndpoint.Place) { _pendingWaypoint.value = GuideWaypointSync.Set(endpoint) }
    fun postWaypointCleared() { _pendingWaypoint.value = GuideWaypointSync.Cleared }

    fun take(): DirectionsEndpoint.Place? = _pending.value.also { _pending.value = null }
    fun takeWaypoint(): GuideWaypointSync? = _pendingWaypoint.value.also { _pendingWaypoint.value = null }
}

/** 경유지 채널의 한 칸: 세우기 또는 비우기. 넣은 직후 지우면 마지막 게시가 이긴다(iOS `GuideWaypointSync`). */
sealed interface GuideWaypointSync {
    data class Set(val place: DirectionsEndpoint.Place) : GuideWaypointSync
    data object Cleared : GuideWaypointSync
}
