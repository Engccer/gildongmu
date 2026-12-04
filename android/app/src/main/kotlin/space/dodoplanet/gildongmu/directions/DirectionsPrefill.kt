package space.dodoplanet.gildongmu.directions

import androidx.navigation.NavController
import androidx.navigation.NavGraph.Companion.findStartDestination
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import space.dodoplanet.gildongmu.kit.NearbyCoord
import space.dodoplanet.gildongmu.kit.RecentStation
import space.dodoplanet.gildongmu.kit.models.JourneyResult
import space.dodoplanet.gildongmu.location.LocationException
import space.dodoplanet.gildongmu.nav.DirectionsRoute

/**
 * 장소 상세 → 길찾기 탭 프리필 계약(spec §5, iOS `DirectionsPrefill{role, endpoint}` 미러). "여기까지 길찾기"는
 * `to`, "여기부터 길찾기"는 `from`. 끝점은 언제나 장소다(현재 위치는 프리필로 오지 않는다).
 */
enum class DirectionsPrefillRole { from, to }

data class DirectionsPrefill(
    val role: DirectionsPrefillRole,
    val label: String,
    val lat: Double,
    val lng: Double,
    /** `Place.nameRoman`(E28 병기). 없으면 null. */
    val labelRoman: String? = null,
    /** 채팅 여정 카드(B29)가 넘기는 갈아탈 역·결과. null이면 종전 프리필이다(이때 `role`은 늘 `to`다). */
    val journey: DirectionsJourneyPrefill? = null,
)

/**
 * 채팅 여정 카드가 길찾기 탭에 넘기는 재료(iOS `JourneyPrefill`, E70-b D14·D16). `result`가 있으면 재조회 없이 그 결과를 세우고(「길찾기에서 열기」),
 * null이면 같은 여정을 [realOrigin]에서 다시 조회한다(낡은 카드·수동 위치 카드의 「안내 시작」).
 */
data class DirectionsJourneyPrefill(
    val board: RecentStation?,
    val alight: RecentStation?,
    val result: JourneyResult?,
    /** 카드의 조회가 수동 지정 위치에서였는가 — 결과를 그대로 세울 때 안내 시작 고지의 근거(`resultsOriginNeedsStartNotice`). */
    val manualOrigin: Boolean,
    /** 다시 조회할 때 「현재 위치」를 풀 기기 측위 결과(카드가 방금 쟀다, 수동 위치를 지나지 않는다). `result`가 있으면 null. */
    val realOrigin: CardOriginFix?,
    /** 다시 조회 사유(「위치가 바뀌어 경로를 다시 찾습니다.」) — 조회를 시작할 때 한 번 말한다. */
    val requeryNotice: String?,
)

/** 카드가 잰 기기 위치(E70-b2 ③). 실패했으면 그 사유 — 길찾기는 다시 측위하지 않고 그 사유의 국면으로 간다. */
sealed class CardOriginFix {
    data class Fix(val coord: NearbyCoord) : CardOriginFix()
    data class Failed(val kind: LocationException.Kind) : CardOriginFix()
}

/**
 * 1회 소비 스토어(iOS `DirectionsPrefillStore` 동형). 라우트 인자가 아닌 이유는 spec §5 — 탭 루트 `DirectionsRoute`는
 * `nav/` 소유 `data object`이고, `restoreState`가 저장 백스택을 복원할 때 새 인자의 우선순위가 미확인이다.
 * `StateFlow`인 이유: 길찾기 `ViewModel`이 살아 있으면 값이 오는 **즉시** 소비한다(탭이 이미 보이는 상태에서 불려
 * 재컴포지션이 없어도 남는 값이 없다). ViewModel이 아직 없으면 현재 값이 재생돼 init에서 소비된다.
 */
object DirectionsPrefillStore {
    private val _pending = MutableStateFlow<DirectionsPrefill?>(null)
    val pending: StateFlow<DirectionsPrefill?> = _pending.asStateFlow()

    fun offer(prefill: DirectionsPrefill) {
        _pending.value = prefill
    }

    /** 가져가기 — 같은 값일 때만 비운다(두 소비자가 겹쳐도 한 번만 참). */
    fun take(prefill: DirectionsPrefill): Boolean = _pending.compareAndSet(prefill, null)
}

/**
 * 길찾기 탭으로 전환하며 프리필을 넘긴다 — M2 장소 상세가 부르는 유일한 API. 탭 전환 옵션은 `AppRoot`의
 * 하단 탭과 같다(탭별 백스택 보존).
 */
fun NavController.openDirections(prefill: DirectionsPrefill) {
    DirectionsPrefillStore.offer(prefill)
    navigate(DirectionsRoute) {
        popUpTo(graph.findStartDestination().id) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}
