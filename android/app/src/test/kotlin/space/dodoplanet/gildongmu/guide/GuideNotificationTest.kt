package space.dodoplanet.gildongmu.guide

import space.dodoplanet.gildongmu.directions.CatalogStrings
import space.dodoplanet.gildongmu.kit.BeaconDest
import kotlin.test.Test
import kotlin.test.assertEquals

/** spec §4-3·§7-2 — 띠바·알림 본문은 한 조립기를 지난다. */
class GuideNotificationTest {
    private val ko = CatalogStrings("ko")
    private val tracking = WalkGuideUiState(status = GuideStatus.tracking, destinationLabel = "길동역")

    @Test fun `띠바 — 거리 있으면 남은 거리, 없으면 안내 중, 종료 화면은 도착·종료`() {
        assertEquals("길동역까지 남은 거리 850m", bandSummaryText(tracking.copy(bandDistanceMeters = 850), ko))
        assertEquals("길동역까지 남은 거리 1.2km", bandSummaryText(tracking.copy(bandDistanceMeters = 1200), ko))
        assertEquals("길동역까지 안내 중", bandSummaryText(tracking, ko))
        val ended = WalkGuideUiState(destinationLabel = "길동역", arrivalDest = BeaconDest(1.0, 2.0))
        assertEquals("길동역 안내 종료", bandSummaryText(ended.copy(endKind = SessionEndKind.stopped), ko))
        assertEquals("길동역 도착", bandSummaryText(ended.copy(endKind = SessionEndKind.arrived), ko))
        assertEquals("길동역 도착", bandSummaryText(ended.copy(endKind = SessionEndKind.presumed), ko))
    }

    @Test fun `알림 본문 — 상태 문장 우선, 비면 띠바 요약, 제목은 시트 제목과 같은 문장`() {
        assertEquals("길동역까지 안내 중", notificationBodyText(tracking, ko))
        assertEquals("경로에서 벗어난 것 같습니다", notificationBodyText(tracking.copy(statusText = "경로에서 벗어난 것 같습니다", bandDistanceMeters = 80), ko))
        assertEquals("도보 안내, 길동역", notificationTitleText(tracking, "ko", ko))
    }

    @Test fun `시트 제목 — 한국어가 아닌 화면은 목적지를 앱의 다른 자리와 같은 병기로(E94 넷째 웨이브 3)`() {
        val en = CatalogStrings("en")
        val city = WalkGuideUiState(status = GuideStatus.tracking, destinationLabel = "서울특별시청", destinationRoman = "Seoulteukbyeolsicheong")
        val walk = en.get("beacon.walkHeading")
        assertEquals(
            "$walk, Seoulteukbyeolsicheong (서울특별시청)" to "$walk, Seoulteukbyeolsicheong",
            sheetTitleTexts(city, "en", en),
        )
        assertEquals("$walk, Seoulteukbyeolsicheong (서울특별시청)", notificationTitleText(city, "en", en))
        // 라틴 표기가 없으면 한글 원명(종전 그대로), 한국어 화면은 로마자가 있어도 원명만.
        assertEquals("$walk, 서울특별시청", sheetTitleTexts(city.copy(destinationRoman = null), "en", en).first)
        assertEquals("도보 안내, 서울특별시청" to "도보 안내, 서울특별시청", sheetTitleTexts(city, "ko", ko))
    }

    @Test fun `대중교통 시트·알림 제목도 같은 병기다(E94)`() {
        val en = CatalogStrings("en")
        val city = TransitGuideUiState(destinationLabel = "서울특별시청", destinationRoman = "Seoulteukbyeolsicheong")
        val transit = en.get("beacon.transitHeading")
        assertEquals(
            "$transit, Seoulteukbyeolsicheong (서울특별시청)" to "$transit, Seoulteukbyeolsicheong",
            transitSheetTitleTexts(city, "en", en),
        )
        assertEquals("$transit, Seoulteukbyeolsicheong (서울특별시청)", transitNotificationTitleText(city, en, isEn = true))
        assertEquals("$transit, 서울특별시청", transitNotificationTitleText(city.copy(destinationRoman = null), en, isEn = true))
        // 한국어 화면의 글자는 그대로다.
        assertEquals("대중교통 안내, 서울특별시청" to "대중교통 안내, 서울특별시청", transitSheetTitleTexts(city, "ko", ko))
        assertEquals("대중교통 안내, 서울특별시청", transitNotificationTitleText(city, ko, isEn = false))
    }
}
