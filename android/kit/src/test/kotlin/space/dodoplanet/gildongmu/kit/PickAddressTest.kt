package space.dodoplanet.gildongmu.kit

import space.dodoplanet.gildongmu.kit.models.Place
import space.dodoplanet.gildongmu.kit.models.pickAddress
import kotlin.test.Test
import kotlin.test.assertEquals

/** 목록 줄 주소 선택(Kit `PickAddressTests.swift` 미러): 비-ko는 영문 주소 우선, 없으면 한국어. ko는 한국어 그대로. */
class PickAddressTest {
    private fun place(road: String = "서울 중구 한강대로 405", english: String?) = Place(
        id = "kakao-1", name = "서울역", category = "교통,수송 > 기차역", address = "서울 중구 봉래동2가 122", roadAddress = road,
        englishAddress = english, lat = 37.5547, lng = 126.9707,
    )

    @Test fun englishScreenShowsEnglishAddress() {
        val p = place(english = "405 Hangang-daero, Jung-gu, Seoul")
        assertEquals("405 Hangang-daero, Jung-gu, Seoul", pickAddress("en", p))
        assertEquals("405 Hangang-daero, Jung-gu, Seoul", pickAddress("ja", p))
    }

    @Test fun englishScreenFallsBackToKoreanWhenMissingOrEmpty() {
        assertEquals("서울 중구 한강대로 405", pickAddress("en", place(english = null)))
        assertEquals("서울 중구 한강대로 405", pickAddress("en", place(english = "")))
        assertEquals("서울 중구 봉래동2가 122", pickAddress("en", place(road = "", english = null)))
    }

    @Test fun koreanScreenIgnoresEnglishAddress() {
        assertEquals("서울 중구 한강대로 405", pickAddress("ko", place(english = "405 Hangang-daero, Jung-gu, Seoul")))
        assertEquals("서울 중구 봉래동2가 122", pickAddress("ko", place(road = "", english = "x")))
    }
}
