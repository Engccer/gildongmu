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
    /// 받아쓰기 시작 동작(E82 판정 10, 두 손가락 두 번 탭)은 2026-11-28(3.0)에 졸업했다.

    /// 채팅 답변 모델 선택지 확장(E89, 위원장 판정 2026-11-23). 「채팅 답변 모델」 줄 자체는 3.0에서 정식판으로 졸업했고
    /// (정식판 선택지는 Terra·Gemini 둘, E92 A3), 이 플래그는 실험판 선택지 여섯(Luna·Claude 셋 추가)과 그 전송 범위 설명만 켠다.
    /// 소비자는 `ChatAnswerModel.choices`·`requestValue`의 `extended` 인자(`SettingsView`·`ChatModel`)와 `SettingsView`의 설명 한 줄이다.
    #if EXPERIMENTAL
    static let experimentalChatModelEnabled = true
    #else
    static let experimentalChatModelEnabled = false
    #endif

    /// 나들이 「말로 묻기」 답 줄 동작·말로 하는 동작·웹 검색(E82 위원장 판정 2026-11-19, spec 2026-12-09-e82-ask-actions-design.md).
    /// 소비자는 `OutingModel`(요청의 능력 신고·가리킬 수 있는 곳, 제안 줄의 장소)이다 — 서버는 능력 신고가 있을 때만 새 동작을 연다.
    #if EXPERIMENTAL
    static let experimentalAskActionsEnabled = true
    #else
    static let experimentalAskActionsEnabled = false
    #endif

    /// 나들이 아파트 단지 지나침·이정표(E82 아파트, spec 2026-12-09-e82-apartment-landmark-design.md). 켜지면 나들이 조회가
    /// `apartments=1`을 더해 단지(점들·큰 단지 여부)를 받는다. 소비자는 `OutingModel.requery` 한 곳이다.
    #if EXPERIMENTAL
    static let experimentalOutingApartmentsEnabled = true
    #else
    static let experimentalOutingApartmentsEnabled = false
    #endif

    /// 웹 개인정보 처리방침 URL(현재 앱 언어 로케일). 동의 화면·설정이 공유한다.
    static var privacyPolicyURL: URL {
        apiBaseURL.appending(path: "\(AppLanguage.current)/privacy")
    }
}
