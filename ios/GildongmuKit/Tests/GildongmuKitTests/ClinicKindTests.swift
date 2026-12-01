import Foundation
import Testing
@testable import GildongmuKit

/// 웹 `src/lib/__tests__/clinic-kind.test.ts` 미러 — 두 값만 키, 그 밖은 nil.
@Test func clinicKindKeyMapsOnlyTwoValues() {
    #expect(clinicKindKey("의원") == "clinic")
    #expect(clinicKindKey(" 병원 ") == "hospital")
    #expect(clinicKindKey("종합병원") == nil)
    #expect(clinicKindKey("보건소") == nil)
    #expect(clinicKindKey("") == nil)
}

/// 마감 시각의 분: 한국어는 숫자 그대로("21시 0분까지"), 그 밖은 두 자리("until 21:00"). `:kit` 미러.
@Test func clinicClosingMinutesPadsOnlyOutsideKorean() {
    #expect(clinicClosingMinutes(0, language: "ko") == "0")
    #expect(clinicClosingMinutes(5, language: "ko") == "5")
    #expect(clinicClosingMinutes(0, language: "en") == "00")
    #expect(clinicClosingMinutes(5, language: "ja") == "05")
    #expect(clinicClosingMinutes(30, language: "fr") == "30")
}
