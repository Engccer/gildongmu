package space.dodoplanet.gildongmu.kit

// 거리·문자열 포맷 헬퍼 — 여러 서비스·산문 빌더 공용. Kit `Format.swift` 미러.

/**
 * 웹 `src/lib/format.ts` formatDistance 미러 — 단일 정본, 앱 로컬 사본 금지.
 * 1000m 미만은 "{m}m", 이상은 후행 0 없는 소수 km("1.1km"·"10.6km"·"6.285km", 1,000의
 * 배수만 정수 "1km"). 단위 표기는 전 로케일 공통. 표는 웹 `DISTANCE_CASES`가 정본이고
 * `FormatTest`가 같은 표를 든다.
 *
 * ⚠ Kotlin `Double.toString()`은 정수에 "1.0"을 남기므로 1,000의 배수만 정수 표기로 가른다
 * (Swift `String(Double)`과 같은 함정).
 */
fun formatDistance(meters: Int): String {
    if (meters < 1000) return "${meters}m"
    if (meters % 1000 == 0) return "${meters / 1000}km"
    return "${meters / 1000.0}km"
}

/**
 * falsy 조각 제거 + 쉼표 결합(웹 `src/lib/format.ts` `joinText` 미러). 한 줄 = 한 접근성 객체의 조립기 —
 * 구분자는 쉼표(가운뎃점은 일부 스크린 리더가 단어로 낭독한다, 헌장 §4).
 */
fun joinText(vararg parts: String?): String = parts.filter { !it.isNullOrEmpty() }.joinToString(", ")

/** 영어 구간 문장 재작성(웹 `rewriteNcpInstruction`)이 줄을 시작하는 낱말(Kit `carStepLeadWords` 미러). */
private val CAR_STEP_LEAD_WORDS = setOf("Go", "Turn", "Keep", "Make", "Take", "Enter", "Board", "Leave", "Exit", "Merge", "Arrive", "Pay", "At")

/**
 * 자동차 구간 줄 하나(E94, Kit `carStepLine` 미러, 공유 fixture `car-step-line.json`). 영어(NCP) 거리는 「이전 안내 지점부터 이 지점까지」라
 * 문장 뒤에 붙이면 「돌고 난 뒤의 거리」로 읽힌다 — 「In {거리}, {문장}」으로 앞에 둔다(위원장 판정 2026-12-02 A). 첫 글자는 우리 재작성 낱말로
 * 시작할 때만 내린다(원문 그대로인 줄의 장소 이름은 건드리지 않는다). 한국어는 종전 그대로. 거리 0은 미제공이라 붙이지 않는다.
 */
fun carStepLine(text: String, distanceMeters: Int, english: Boolean, withDistance: String?): String {
    if (!withDistance.isNullOrEmpty()) return withDistance
    val distance = if (distanceMeters > 0) formatDistance(distanceMeters) else null
    if (!english || distance == null || text.isEmpty()) return joinText(text, distance)
    val lead = if (text.substringBefore(' ') in CAR_STEP_LEAD_WORDS) text.substring(0, 1).lowercase() + text.substring(1) else text
    return "In $distance, $lead"
}

/** 첫 non-null·non-empty 값(웹 `||` 폴백 동형). 빈 조각이 트레일링 쉼표로 낭독되는 것을 막는다. */
internal fun firstNonEmpty(vararg values: String?): String? = values.firstOrNull { !it.isNullOrEmpty() }

// ⚠ `\b`를 쓰지 않는다. 한글·한자가 word character라 "35m입니다" 같은 CJK 직결 꼴에서
// 경계가 성립하지 않아 치환이 조용히 no-op이 된다. 부정 전방탐색으로 "라틴 문자가 뒤따르지
// 않음"만 요구한다. 숫자는 `\d`가 아니라 `[0-9]` — JVM 테스트의 java.util.regex는 ASCII이고 안드로이드
// 기기의 것은 ICU라 `\d`가 전각 숫자까지 받아 둘이 갈린다(README §3, `RegexPortabilityTest`).
private val METERS_ABBREVIATION = Regex("""([0-9])m(?![A-Za-z])""")

/**
 * 낭독 전용: 미터 약어를 로케일 단어로 풀어 쓴다(순수 변환, 단어는 주입). 시각 표기는
 * `formatDistance` 원문을 유지하고 이 결과는 접근성 라벨(contentDescription)에만 쓴다.
 * km는 치환하지 않는다(iOS 실기기 확인: 오독은 m뿐).
 */
fun spokenDistanceUnits(text: String, meters: String): String =
    METERS_ABBREVIATION.replace(text) { "${it.groupValues[1]} $meters" }
