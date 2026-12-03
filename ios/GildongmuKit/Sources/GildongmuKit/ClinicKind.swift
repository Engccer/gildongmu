import Foundation

/// 진료 기관 종별(`NightClinic.kind`, NMC `dutyDivNam`)의 i18n 키 — 웹 `src/lib/clinic-kind.ts` 미러.
/// 값이 두 종("의원"·"병원")뿐이라 사전이 아니라 키 둘이고, 그 밖은 nil(원문 그대로).
/// 앱은 `clinicNearby.kind.<키>`를 리터럴로 조회한다(xcstrings 린터 계약).
public func clinicKindKey(_ kind: String) -> String? {
    switch kind.trimmingCharacters(in: .whitespacesAndNewlines) {
    case "의원": return "clinic"
    case "병원": return "hospital"
    default: return nil
    }
}

/// 마감 시각(`ios.nearby.untilTime`)의 분 인자. 한국어 문장은 "21시 0분까지"라 원래 숫자 그대로이고,
/// 그 밖의 언어는 시각 꼴("until 21:00")이라 두 자리로 맞춘다(E94 3.1). 자리표시자를 늘리지 않으려고
/// 분기를 문장이 아니라 인자 쪽에 둔다. `:kit` `ClinicKind.kt` 미러.
public func clinicClosingMinutes(_ minutes: Int, language: String) -> String {
    language == "ko" ? String(minutes) : String(format: "%02d", minutes)
}
