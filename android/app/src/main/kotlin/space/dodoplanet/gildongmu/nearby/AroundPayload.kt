package space.dodoplanet.gildongmu.nearby

import kotlinx.coroutines.async
import space.dodoplanet.gildongmu.net.settled
import kotlinx.coroutines.coroutineScope
import space.dodoplanet.gildongmu.kit.NearbyCoord
import space.dodoplanet.gildongmu.kit.models.NearbyOverview
import space.dodoplanet.gildongmu.kit.NearbyService
import space.dodoplanet.gildongmu.kit.models.SurroundingPlace
import space.dodoplanet.gildongmu.kit.models.SurroundingsScene

/**
 * 둘러보기 한 커밋 payload(iOS `AroundPayload` — 조망·주변 상황·목록 세 조각). 세 조각을 한 fetch로 받아 한 번에 커밋한다
 * (코어 계약: 첫 착지 1회·통지 1회·latest-wins). 조각별 실패는 payload에 남겨 그 자리에 실패 문장으로.
 */
data class AroundPayload(
    /** 조회 좌표 — M6 "이 위치에 관해 물어보기"(`overviewAnchorPlace`)가 쓴다(iOS 동형). 수동 여부는 `usedManual`(조회 시점 굳힘). */
    val lat: Double,
    val lng: Double,
    /** null = data null(전 키 부재) 또는 실패(`overviewFailed`로 가른다). */
    val overview: NearbyOverview?,
    val overviewFailed: Boolean,
    /** null = 조회 실패. 0건은 빈 리스트. */
    val places: List<SurroundingPlace>?,
    val placesFailed: Boolean,
    /** null = data null(서버 키 미보유) 또는 실패(`sceneFailed`로 가른다). 0건은 `total == 0`으로 온다. */
    val scene: SurroundingsScene? = null,
    val sceneFailed: Boolean = false,
    /** 조회에 쓴 좌표가 그 시점의 수동 위치였는가 — **조회 시점에 굳힌다**(자동 해제 뒤에도 화면의 데이터 기준은 바뀌지 않는다, spec §13-4). 위치 문장·완료 통지가 함께 읽는다. */
    val usedManual: Boolean = false,
) {
    /** 세 조각 다 비었고 실패도 아닌 상태(전 키 부재) — 빈 문구 판정. 실패는 조각 자리의 문장이 말한다. */
    val isAllAbsent: Boolean get() = overview == null && !overviewFailed && !placesFailed && places.isNullOrEmpty() && scene == null && !sceneFailed
}

/** 둘러보기 fetch. **셋 다** 실패해야 throw(코어 `FailedServer`, iOS `AroundNearbyView` 동형); 하나라도 성공이면 loaded. */
suspend fun fetchAround(service: NearbyService, coord: NearbyCoord, usedManual: Boolean, lang: String): AroundPayload = coroutineScope {
    val overview = async { settled { service.nearbyOverview(coord.lat, coord.lng, lang) } }
    val scene = async { settled { service.surroundingsScene(coord.lat, coord.lng) } }
    val places = async { settled { service.surroundings(coord.lat, coord.lng) } }
    val o = overview.await()
    val s = scene.await()
    val p = places.await()
    if (o.isFailure && s.isFailure && p.isFailure) throw o.exceptionOrNull()!!
    AroundPayload(
        lat = coord.lat, lng = coord.lng,
        overview = o.getOrNull(), overviewFailed = o.isFailure,
        places = p.getOrNull(), placesFailed = p.isFailure,
        scene = s.getOrNull(), sceneFailed = s.isFailure,
        usedManual = usedManual,
    )
}
