package space.dodoplanet.gildongmu.kit

import space.dodoplanet.gildongmu.kit.models.BarrierFreePlace
import space.dodoplanet.gildongmu.kit.models.CultureEvent
import space.dodoplanet.gildongmu.kit.models.KidsPlace
import space.dodoplanet.gildongmu.kit.models.NearbyOverview
import space.dodoplanet.gildongmu.kit.models.NightClinic
import space.dodoplanet.gildongmu.kit.models.Place
import space.dodoplanet.gildongmu.kit.models.SurroundingPlace
import space.dodoplanet.gildongmu.kit.models.SurroundingsSceneItem
import space.dodoplanet.gildongmu.kit.models.TransitLegStop
import space.dodoplanet.gildongmu.kit.models.WhereAmIData
import java.util.Locale

// 내 주변 항목(소아진료·아이 놀 곳·둘러보기·무장애 관광지)·현재 위치 정위 → Place 합성.
// 웹 `src/lib/nearby-place.ts`·`src/lib/where-am-i-place.ts` ↔ Kit `PlaceProjection.swift` 미러(계약 정본은 웹).
//
// 각 nearby 결과는 자체 모델이라 장소별 채팅에 넘기려면 공통 Place로 정규화해야 한다. category는 **가장 풍부한
// 분류 문자열**을 쓴다 — 채팅 프롬프트가 isStation(place)로 역 여부를 판정해 버킷을 고르기 때문(둘러보기에서
// 나온 지하철 입구는 categoryRaw에 "지하철"이 있어 자동으로 역 프롬프트를 받는다). `categoryEn`(A28)은 표시
// 전용이라 그대로 나르기만 한다 — 판정에 쓰지 말 것. whereAmIToPlace만 category를 빈 문자열로 고정 — 현재
// 위치를 역으로 오분류해 역 프롬프트를 주는 것을 막기 위함.

fun nightClinicToPlace(c: NightClinic): Place = Place(
    id = c.id,
    name = c.name,
    nameRoman = c.nameRoman,
    // 종별(의원/병원) — 역 키워드가 없어 일반 프롬프트 버킷으로 떨어진다.
    category = c.kind,
    // ⚠ NMC dutyAddr은 **도로명 주소**다(명부 153건 전수 확인, 2026-07-26). 지번 슬롯에 넣으면 라벨을 붙이는
    // 소비처(장소 상세의 "지번 주소 …")가 도로명을 지번이라 낭독한다. 지번은 소스에 없으므로 비운다.
    address = "",
    roadAddress = c.address,
    englishAddress = null,
    lat = c.lat,
    lng = c.lng,
    phone = c.phone.ifEmpty { null },
    link = null,
    distanceMeters = c.distanceMeters.toDouble(),
)

fun kidsPlaceToPlace(k: KidsPlace): Place = Place(
    id = k.id,
    name = k.name,
    nameRoman = k.nameRoman,
    category = k.category,
    categoryEn = k.categoryEn,
    address = k.address,
    roadAddress = k.roadAddress ?: "",
    englishAddress = null,
    lat = k.lat,
    lng = k.lng,
    phone = k.phone,
    link = k.link,
    distanceMeters = k.distanceMeters.toDouble(),
)

fun surroundingPlaceToPlace(p: SurroundingPlace): Place = Place(
    id = p.id,
    name = p.name,
    nameRoman = p.nameRoman,
    // categoryRaw = 카카오 category_name 전체 계층 — isStation 판정에 필요(지하철 등).
    category = p.categoryRaw,
    categoryEn = p.categoryEn,
    address = "",
    roadAddress = "",
    englishAddress = null,
    lat = p.lat,
    lng = p.lng,
    phone = p.phone,
    link = p.link,
    distanceMeters = p.distanceMeters.toDouble(),
)

/** 부근 상황(scene) 항목 → Place(M4 판정 ⑤). surroundingPlaceToPlace 동형 — 역 판별에 categoryRaw. */
fun sceneItemToPlace(item: SurroundingsSceneItem): Place = Place(
    id = item.id,
    name = item.name,
    nameRoman = item.nameRoman,
    category = item.categoryRaw,
    categoryEn = item.categoryEn,
    address = "",
    roadAddress = item.roadAddress ?: "",
    englishAddress = null,
    lat = item.lat,
    lng = item.lng,
    phone = item.phone,
    link = item.link,
    distanceMeters = item.distanceMeters.toDouble(),
)

fun barrierFreePlaceToPlace(b: BarrierFreePlace): Place = Place(
    id = b.contentId,
    name = b.name,
    nameRoman = b.nameRoman,
    // contenttypeid 라벨(빈 문자열 허용) — 역 키워드가 없어 일반 프롬프트 버킷.
    category = b.category,
    // ⚠ TourAPI addr1은 도로명 주소다(fixture 실측 "서울특별시 중구 세종대로 110 (태평로1가)"). 지번은 소스에 없다.
    address = "",
    roadAddress = b.address,
    englishAddress = null,
    lat = b.lat,
    lng = b.lng,
    phone = null,
    link = null,
    distanceMeters = b.distanceMeters.toDouble(),
)

/** 좌표 앵커 id(Swift `String(format: "%.5f")` — 로케일과 무관하게 소수점은 `.`). */
private fun anchorId(lat: Double, lng: Double): String =
    "where-am-i-${String.format(Locale.ROOT, "%.5f", lat)}-${String.format(Locale.ROOT, "%.5f", lng)}"

/**
 * 둘러보기(M4) "이 위치에 관해 물어보기" 앵커 — whereAmIToPlace 동형(좌표 앵커, 빈 category).
 * name은 위치 문장 재료(행정동 + 도로명), 없으면 "현재 위치" 폴백.
 */
fun overviewAnchorPlace(overview: NearbyOverview, lat: Double, lng: Double, lang: String): Place {
    val place = firstNonEmpty(overview.place)
    return Place(
        id = anchorId(lat, lng),
        name = place ?: kitLocalized("whereAmI.ready", lang),
        nameRoman = if (place == null) null else overview.placeRoman,
        category = "",
        address = "",
        roadAddress = "",
        englishAddress = null,
        lat = lat,
        lng = lng,
        phone = null,
        link = null,
        distanceMeters = null,
    )
}

/**
 * name은 좌표 앵커 식별 문자열 — 행정동 > 도로명 > 지번 > "현재 위치" 순 폴백(빈 문자열도 없는 값으로 취급,
 * 웹 `||` 폴백 동형). lang은 폴백 라벨 언어.
 */
fun whereAmIToPlace(data: WhereAmIData, lat: Double, lng: Double, lang: String): Place = Place(
    id = anchorId(lat, lng),
    name = firstNonEmpty(data.region, data.address?.road, data.address?.jibun) ?: kitLocalized("whereAmI.ready", lang),
    category = "",
    address = data.address?.jibun ?: "",
    roadAddress = data.address?.road ?: "",
    englishAddress = null,
    lat = lat,
    lng = lng,
    phone = null,
    link = null,
    distanceMeters = null,
)

/**
 * 문화행사 → Place. name은 **행사명**이다(사용자가 목록에서 고른 것이 행사이므로 상세 제목도 행사여야 한다).
 * 좌표는 개최 장소라 길찾기가 그대로 성립한다.
 * ⚠ 주소 슬롯은 비운다 — 행사 데이터엔 주소가 없고 `place`는 "강동아트센터 아트랑 1층~3층" 같은 시설 설명이라,
 * 넣으면 소비처가 그것을 도로명 주소로 낭독한다(nightClinicToPlace 주석과 같은 함정, 방향만 반대).
 */
fun cultureEventToPlace(e: CultureEvent): Place = Place(
    id = e.id,
    name = e.title,
    nameRoman = e.titleRoman,
    category = e.category,
    categoryEn = e.categoryEn,
    address = "",
    roadAddress = "",
    englishAddress = null,
    lat = e.lat,
    lng = e.lng,
    phone = null,
    link = e.link,
    distanceMeters = e.distanceMeters.toDouble(),
)

/**
 * 안내 목적지(이름+좌표뿐) → 최소 Place(스펙 2026-08-12 §2 — 안내 시트 "장소 상세 보기"). 주소·카테고리 빈 값이어도
 * 상세의 주변 섹션(지하철·버스·공기질)은 좌표만으로 성립한다. category는 빈 문자열 고정 — 목적지 라벨만으로는
 * 역 여부를 판정할 근거가 없다(whereAmIToPlace와 같은 오분류 방지). `BeaconDest`는 GUIDE `Beacon.kt` 타입.
 * `phone`은 목적지 전화번호부(`PlacePhoneBook`, E90)가 아는 번호이고 기본값이 없다 — 빠뜨린 호출부는 상세 화면의 전화 줄을 조용히 잃는다.
 */
fun guideDestinationPlace(dest: BeaconDest, label: String, phone: String?): Place = Place(
    id = "guide-dest:${dest.lat},${dest.lng}",
    name = label,
    category = "",
    address = "",
    roadAddress = "",
    englishAddress = null,
    lat = dest.lat,
    lng = dest.lng,
    phone = phone,
    link = null,
    distanceMeters = null,
)

/**
 * 대중교통 안내 시트의 지하철 경유역 → Place(E33, spec 2026-09-11-transit-station-to-place-and-landing §4.2).
 * **`name`은 한국어 원문(조인 키)이다** — 장소 상세가 `isStation`·역 섹션 조회에 그 값을 쓴다. 영문은 `nameRoman`
 * 슬롯으로 나른다(Place엔 `nameEn`이 없고 비-ko 병기 1순위가 그 슬롯이다 — 표시 전용). category는 `isStation`
 * 정규식(`지하철`)을 통과하는 최소 분류 — 이 투영이 지하철 leg에서만 불린다는 사실이 근거다(버스 정류장은 이
 * 함수를 지나지 않는다). 주소·전화·링크는 소스에 없으므로 비운다.
 */
fun transitStopPlace(stop: TransitLegStop): Place {
    val key = stop.stationId?.ifEmpty { null } ?: "${stop.lat},${stop.lng}"
    return Place(
        id = "transit-stop:$key",
        name = stop.name,
        nameRoman = stop.nameEn?.ifEmpty { null },
        category = "지하철역",
        categoryEn = "Subway station",
        address = "",
        roadAddress = "",
        englishAddress = null,
        lat = stop.lat,
        lng = stop.lng,
        phone = null,
        link = null,
        distanceMeters = null,
    )
}

/**
 * 상태 문장 안 역 언급(E33) — 채팅 산문 선례(`chatPlaceMentions`)와 같은 알고리즘으로 `stops`의 인덱스를 문장
 * 등장 순으로 낸다. 대응 축은 **ko·en 라벨 둘 다**다: 상태 문장은 조각마다 줄 언어가 따로 정해져 한 문장 안에
 * ko 조각과 en 조각이 공존할 수 있으므로, 세션 로케일 하나로 고르면 en 사용자만 링크를 조용히 잃는다.
 * 같은 역이 두 라벨로 등장해도 인덱스는 한 번(첫 등장).
 */
fun transitStationMentions(text: String, stops: List<TransitLegStop>): List<Int> {
    val names = ArrayList<String>()
    val owner = ArrayList<Int>()
    stops.forEachIndexed { index, stop ->
        names.add(stop.name); owner.add(index)
        val en = stop.nameEn
        if (!en.isNullOrEmpty()) { names.add(en); owner.add(index) }
    }
    return mentionOrder(text, names).map { owner[it] }.distinct()
}
