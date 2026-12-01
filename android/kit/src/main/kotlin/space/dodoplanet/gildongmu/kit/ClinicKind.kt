package space.dodoplanet.gildongmu.kit

/**
 * 진료 기관 종별(`NightClinic.kind`, NMC `dutyDivNam`)의 i18n 키. 웹 `src/lib/clinic-kind.ts` ↔ Kit
 * `ClinicKind.swift` 미러. 값이 두 종("의원"·"병원")뿐이라 사전이 아니라 키 둘이고, 그 밖은 null(원문 그대로).
 * 앱은 `clinicNearby.kind.<키>`를 리터럴로 조회한다(문자열 린터 계약).
 */
fun clinicKindKey(kind: String): String? = when (kind.trimSwiftWhitespacesAndNewlines()) {
    "의원" -> "clinic"
    "병원" -> "hospital"
    else -> null
}

/**
 * 마감 시각(`android.nearby.untilTime`)의 분 인자. 한국어 문장은 "21시 0분까지"라 원래 숫자 그대로이고,
 * 그 밖의 언어는 시각 꼴("until 21:00")이라 두 자리로 맞춘다(E94 3.1). Kit `ClinicKind.swift` 미러.
 */
fun clinicClosingMinutes(minutes: Int, language: String): String =
    if (language == "ko") minutes.toString() else minutes.toString().padStart(2, '0')
