import Testing
@testable import GildongmuKit

/// 목록 줄 주소 선택(`pickAddress`): 비-ko는 영문 주소 우선, 없으면 한국어. ko는 한국어 그대로.
@Suite("pickAddress — 목록 줄의 주소 언어")
struct PickAddressTests {
    private func place(road: String = "서울 중구 한강대로 405", jibun: String = "서울 중구 봉래동2가 122",
                       english: String?) -> Place {
        Place(id: "kakao-1", name: "서울역", category: "교통,수송 > 기차역", address: jibun, roadAddress: road,
              englishAddress: english, lat: 37.5547, lng: 126.9707, phone: nil, link: nil, distanceMeters: nil)
    }

    @Test func englishScreenShowsEnglishAddress() {
        let p = place(english: "405 Hangang-daero, Jung-gu, Seoul")
        #expect(pickAddress(lang: "en", place: p) == "405 Hangang-daero, Jung-gu, Seoul")
        #expect(pickAddress(lang: "ja", place: p) == "405 Hangang-daero, Jung-gu, Seoul")
    }

    @Test func englishScreenFallsBackToKoreanWhenMissingOrEmpty() {
        #expect(pickAddress(lang: "en", place: place(english: nil)) == "서울 중구 한강대로 405")
        #expect(pickAddress(lang: "en", place: place(english: "")) == "서울 중구 한강대로 405")
        #expect(pickAddress(lang: "en", place: place(road: "", english: nil)) == "서울 중구 봉래동2가 122")
    }

    @Test func koreanScreenIgnoresEnglishAddress() {
        let p = place(english: "405 Hangang-daero, Jung-gu, Seoul")
        #expect(pickAddress(lang: "ko", place: p) == "서울 중구 한강대로 405")
        #expect(pickAddress(lang: "ko", place: place(road: "", english: "x")) == "서울 중구 봉래동2가 122")
    }
}
