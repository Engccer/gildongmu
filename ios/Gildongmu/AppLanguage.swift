import Foundation
import GildongmuKit

/// 앱 UI 언어 정본. 데이터 계약(검색 lang·채팅 locale·STT)과 Kit lang 인자,
/// `appLocalized` 조회가 전부 여기서 나온다.
enum AppLanguage {
    static let supported = ["ko", "en", "es", "fr", "it", "ja"]

    /// 사용자 선택 영속 키(앱 자체 소유). `AppleLanguages`를 정본으로 쓰지 않는 이유:
    /// 그 키는 오버라이드가 없어도 시스템이 채워 두고, 무엇보다 실행 중 변경이
    /// `Bundle` 언어 협상에 반영되지 않아(프로세스 시작 시 1회 캐싱, 실측 확정)
    /// 즉시 전환의 근거로 삼을 수 없다.
    static let selectionKey = "appLanguage"

    /// UI 언어 코드(예: "ko"). 사용자가 고른 값이 1순위, 없으면 시스템 해석 폴백.
    /// 미지원 값은 ko로 수렴한다.
    ///
    /// ⚠ 실험판은 **미선택 폴백만 ko로 고정**한다(2026-08-04). 실험판은 번들 ID가
    /// 달라 UserDefaults가 새로 시작하는데, 기기 시스템 언어가 영어면 `en`으로
    /// 떨어지고 **ko 전용 게이트(수단별 실시간 안내·도보 경로)가 통째로 막힌다**.
    /// 검증하려고 설치한 기능이 첫 실행에서 안 보이는 것이 이 폴백 때문이었다.
    /// 사용자가 설정에서 고른 값은 실험판에서도 그대로 1순위다(위 분기가 먼저다).
    static var current: String {
        if let stored = UserDefaults.standard.string(forKey: selectionKey),
           supported.contains(stored) {
            return stored
        }
        #if EXPERIMENTAL
        return "ko"
        #else
        let resolved = Bundle.main.preferredLocalizations.first ?? "ko"
        let base = String(resolved.prefix(2))
        return supported.contains(base) ? base : "ko"
        #endif
    }

    /// 웹 data-locale.ts 동형: 외부 데이터는 ko 외 전부 en. 타입 정본은 이쪽이고
    /// `dataLocale`(String)은 그 투영이다 — 삼항을 두 번 쓰면 두 형태가 갈린다.
    static var dataLocaleValue: DataLocale { current == "ko" ? .ko : .en }

    /// 지하철 도착 줄의 보조 읽기(E94)를 쓰는 화면 — 데이터는 영어인데 앱 화면은 영어가 아닌 es·fr·it·ja.
    /// 한국어·영어 화면은 종전 출력 그대로다.
    static var usesLooseSubwayProse: Bool { current != "ko" && current != "en" }

    /// 문자열 계약 소비자(검색·역 정보·대중교통·자동차 `lang: String`)용 투영.
    static var dataLocale: String { dataLocaleValue.rawValue }

    /// STT SpeechTranscriber locale 매핑(자동 감지 금지 계약 유지).
    /// 기기 미지원 locale은 SpeechService의 localeUnsupported 오류 경로가 받는다.
    static var speechLocaleIdentifier: String {
        switch current {
        case "en": "en-US"
        case "es": "es-ES"
        case "fr": "fr-FR"
        case "it": "it-IT"
        case "ja": "ja-JP"
        default: "ko-KR"
        }
    }

    /// 언어 선택 반영. 자체 키가 즉시 전환의 정본이고, `AppleLanguages`는 앱이
    /// 직접 못 그리는 영역(권한 다이얼로그·단축어/Siri 문구·다음 실행의 Bundle 해석)을
    /// 맞추기 위해 함께 기록한다.
    static func select(_ code: String) {
        guard supported.contains(code) else { return }
        UserDefaults.standard.set(code, forKey: selectionKey)
        UserDefaults.standard.set([code], forKey: "AppleLanguages")
    }
}
