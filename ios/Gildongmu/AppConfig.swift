import Foundation

/// 앱 전역 설정. base URL은 릴리스 고정, 디버그는 스킴 환경변수로 로컬 dev 전환(spec §6).
enum AppConfig {
    static var apiBaseURL: URL {
        #if DEBUG
        if let override = ProcessInfo.processInfo.environment["GILDONGMU_API_BASE_URL"],
           let url = URL(string: override) {
            return url
        }
        #endif
        return URL(string: "https://gildongmu.vercel.app")!
    }

    /// nmap 딥링크 필수 appname(웹 NEXT_PUBLIC_APP_IDENTIFIER와 동일값)
    static let appIdentifier = "space.dodoplanet.gildongmu"

    /// 실험 기능의 봉인은 **값을 손으로 고치지 않는다. 빌드 구성이 정한다**(2026-08-04 전환).
    /// 봉인의 판정 축은 플래그 참조 목록이 아니라 **세션을 시작시키는 호출 전수**다(spec
    /// 2026-08-15 §3.2 표) — 신규 진입점을 만들면 그 표와 `guidance-gate-drift.test.ts`를 함께
    /// 갱신하는 것이 계약이다. 판정을 통과해 정식 출시할 때는 그 플래그의 검사를 **삭제**한다
    /// (플래그 졸업 — 항상 참인 상수를 남기지 않는다). 도보 안내는 2026-08-15, 자동차·대중교통
    /// 안내와 백그라운드 음성 안내는 2026-10-01(2.0, spec 2026-10-01-release-2.0-graduation-design.md)에,
    /// 안내 시트 제목 행 밀기 동작(E74)은 2026-10-27(E75)에, 나들이(E51)·상단 줄 새로고침 자리(E82 판정 8)·채팅 답의
    /// 수단별 안내 시작(E83)은 2026-11-27(3.0, spec 2026-11-27-e92-release-3.0-design.md §4)에, 탭 순서 설정(E66)과
    /// 받아쓰기 시작 동작(E82 판정 10, 두 손가락 두 번 탭)은 2026-11-28(3.0)에 졸업했다. 나들이 「말로 묻기」 답 줄 동작·웹 검색과
    /// 아파트 이정표(E82, spec 2026-12-09 두 편)는 2026-12-10 위원장 판정으로 졸업했다(다음 iOS 업데이트에 실린다).

    /// 채팅 답변 모델 선택지 확장(E89, 위원장 판정 2026-11-23). 「채팅 답변 모델」 줄 자체는 3.0에서 정식판으로 졸업했고
    /// (정식판 선택지는 Terra·Gemini 둘, E92 A3), 이 플래그는 실험판 선택지 여섯(Luna·Claude 셋 추가)과 그 전송 범위 설명만 켠다.
    /// 소비자는 `ChatAnswerModel.choices`·`requestValue`의 `extended` 인자(`SettingsView`·`ChatModel`)와 `SettingsView`의 설명 한 줄이다.
    #if EXPERIMENTAL
    static let experimentalChatModelEnabled = true
    #else
    static let experimentalChatModelEnabled = false
    #endif

    /// 안내 전체의 구간 보기와 자동 넘김(E97, 위원장 판정 2026-12-26 — 실험판에만 먼저 싣고 써 본 뒤 졸업을 판정한다). 가르는 자리는
    /// 넷이다(spec 2026-12-26-e97 D9): 보기 버튼과 넘겨 본 화면, 도착 창 대신 자동 넘김, 다시 길찾기를 세우는 때, 없애는 버튼.
    #if EXPERIMENTAL
    static let experimentalGuideSegmentsEnabled = true
    #else
    static let experimentalGuideSegmentsEnabled = false
    #endif

    /// 웹 개인정보 처리방침 URL(현재 앱 언어 로케일). 동의 화면·설정이 공유한다.
    static var privacyPolicyURL: URL {
        apiBaseURL.appending(path: "\(AppLanguage.current)/privacy")
    }
}
