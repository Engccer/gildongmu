import SwiftUI
import Observation
import Accessibility
import GildongmuKit

/// 장소 상세·검색 결과 "길찾기" 진입 채널(Task I4). 도착지 페이로드를 1회 전달한다.
/// `LaunchActionStore`와 관찰→즉시 소비 패턴은 동형이지만 별도 스토어로 분리했다:
/// 단축어 진입(AppShortcuts)은 항상 전체 세션 리셋(진행 채팅·검색 폐기)이 계약이지만,
/// 이건 사용자가 이미 쓰던 중인 인앱 탭 전환이라 다른 탭 상태를 보존해야 한다(리셋
/// 의미 자체가 다르다. 같은 스토어에 얹으면 그 분기를 억지로 갈라야 한다).
@Observable @MainActor
final class DirectionsPrefillStore {
    static let shared = DirectionsPrefillStore()
    /// 보류 프리필. GildongmuApp이 관찰해 즉시 nil 대입(1회 소비 확인)한 뒤
    /// 길찾기 탭 전환 + directionsEpoch 갱신(원자 교체: 새 DirectionsModel 재생성이라
    /// 이전 결과·필드 상태가 함께 폐기된다).
    var pending: DirectionsPrefill?
    /// 길찾기 탭으로 넘어간 횟수. 시트 안에서 길찾기를 누르면 탭은 시트 뒤에서 바뀌므로, 떠 있는 시트가 이 값을 보고
    /// 스스로 닫힌다(`closesOnDirectionsEntry`). `pending`은 소비 즉시 nil로 돌아가 관찰 신호로 쓸 수 없다.
    private(set) var entrySeq = 0

    func recordEntry() { entrySeq += 1 }
}

extension View {
    /// 장소 상세·장소 채팅 시트: 안에서 길찾기로 넘어가면 시트를 닫아 길찾기 화면이 앞에 나오게 한다.
    func closesOnDirectionsEntry(_ dismiss: DismissAction) -> some View {
        onChange(of: DirectionsPrefillStore.shared.entrySeq) { _, _ in dismiss() }
    }
}

/// 대중교통 브리핑이 push하는 역 상세 목적지(E45). **노선 힌트가 장소와 함께 간다** — 전화번호 조회가
/// 같은 역·같은 노선 후보만 보기 때문에(E44 §5.2), 힌트 없이 장소만 실으면 환승역에서 다른 노선
/// 역무실 번호가 나온다. 환승역이 줄에 따라 다른 번호를 내는 것은 의도다(내리는 노선의 역무실이
/// 그 승강장을 아는 곳이다).
struct StationDestination: Hashable {
    let place: Place
    let lineName: String?
}

/// 장소 상세·검색 결과가 길찾기 탭에 넘기는 프리필 한 끝(E32). 종전에는 도착지
/// 전용이라 끝점만 실었다 — "여기부터 길찾기"가 생기며 **어느 필드에 넣는가**가
/// 페이로드의 일부가 됐다(같은 장소가 출발지도 도착지도 될 수 있다).
struct DirectionsPrefill: Equatable {
    enum Role { case from, to }
    let role: Role
    let endpoint: DirectionsEndpoint
    /// 채팅 여정 카드(E70-b)가 넘기는 갈아탈 역·결과. nil이면 종전 프리필이다.
    var journey: JourneyPrefill? = nil
    /// 도착지 프리필이 함께 채울 출발지(E93 — 말한 출발지의 채팅 경로 카드). 장소만 받는다. nil이면 현재 위치. `role`이 `.from`이면 쓰지 않는다.
    var origin: DirectionsEndpoint? = nil
    /// 함께 채울 경유지(E83 R8 — 채팅 경로 카드의 [길찾기에서 열기]). 장소만 받는다. nil이면 경유지 없음.
    var via: DirectionsEndpoint? = nil
    /// 낡은 채팅 경로 카드의 [대중교통 안내 시작]이 넘긴 재조회(E83 R6)의 사유 문장. 값이 있으면 출발지를 수동 지정 위치가 아니라
    /// 기기 위치로 풀어 조회하고, 조회를 시작할 때 이 문장을 한 번 말한다(여정 카드의 `JourneyPrefill.requeryNotice`와 같은 길).
    var realOriginRequeryNotice: String? = nil
}

/// 채팅 여정 카드가 길찾기 탭에 넘기는 재료(E70-b D14·D16). 도착지는 프리필의 끝점(`.to`)이고, 여기엔 갈아탈 역과 카드의 결과가 든다.
/// `result`가 있으면 재조회 없이 그 결과를 보여 주고([길찾기에서 열기]), nil이면 같은 여정을 지금 위치로 다시 조회한다(낡은 카드의 [안내 시작]).
struct JourneyPrefill: Equatable {
    let board: RecentStation?
    let alight: RecentStation?
    let result: JourneyResult?
    /// 카드의 조회가 수동 지정 위치에서였는가 — 결과를 그대로 보여 줄 때 안내 시작 고지의 근거(`resultsOriginNeedsStartNotice`).
    let manualOrigin: Bool
    /// 다시 조회할 때 출발지를 수동 지정 위치가 아니라 기기 위치로 푼다(E70-b2 ③ — 카드의 [안내 시작]이 넘긴 재조회만 참이다).
    let realOrigin: Bool
    /// 다시 조회 사유 통지(「위치가 바뀌어 경로를 다시 찾습니다.」) — 조회를 **시작할 때** 한 번 말한다(spec D16, 웹과 같은 시점).
    /// 완료 통지에는 붙이지 않는다(같은 문장을 두 번 말하지 않는다).
    let requeryNotice: String?
}

/// 카드로 연 여정을 최근 경로에 남긴다(E70-b S5, 웹 `DirectionsView`와 같게: 출발은 현재 위치라 nil 투영, 갈아탈 역 포함).
/// 모델 init이 아니라 프리필 소비 지점과 카드의 [안내 시작]에서만 부른다(init은 재평가마다 돌아 삭제한 기록이 부활한다).
func recordJourneyRecentRoute(dest: RecentEndpoint, board: RecentStation?, alight: RecentStation?) {
    _ = RecentSearchStore().recordRoute(
        RecentRoute(from: nil, to: dest, via: nil, boardStation: board, alightStation: alight))
}

/// 길찾기 필드 식별(출발지/도착지) + 수동 위치 지정. 검색 시트 라우팅 공용
/// (`manualLocation`은 `LocationBarView`가 `DirectionsEndpointSearchView`를 재사용하는
/// 별도 진입로다 — 길찾기 탭의 from/to 상태 머신(`DirectionsModel`)과는 무관하다).
enum DirectionsFieldTarget: String, Identifiable {
    /// `boardStation`·`alightStation`은 자동차로 갈아탈 역 칸(E70) — 검색 시트가 끝점이 아니라 장소(`Place`)를
    /// 돌려준다(역인지 판정·노선 힌트에 분류가 필요하다, spec §5.1).
    /// `transfer`는 입구 검색(E77) — 경유지/자동차 환승 칸 하나. 칸은 확정되기 전엔 없고(검색 시트만), 고른 장소가 역·정류장이면 질문을 거쳐
    /// 역 칸이나 경유지가 된다.
    case from, to, via, manualLocation, boardStation, alightStation, transfer
    var id: String { rawValue }
}

/// 입구 검색(E77)에서 고른 역·정류장과 그 질문의 짐작(시트가 닫힐 때 정해 두어 답 버튼 순서가 흔들리지 않는다).
struct PendingTransfer: Equatable {
    let station: RecentStation
    let mode: JourneyTransferMode
    let guess: JourneyTransferSide
}

/// 수단별 15초 타임아웃(웹 AbortController 15_000 미러). 초과·상위 취소 시 하위 요청도 취소.
private struct DirectionsQueryTimeout: Error {}

private func withQueryTimeout<T: Sendable>(_ operation: @escaping @Sendable () async throws -> T) async throws -> T {
    try await withThrowingTaskGroup(of: T.self) { group in
        group.addTask { try await operation() }
        group.addTask {
            try await Task.sleep(for: .seconds(15))
            throw DirectionsQueryTimeout()
        }
        defer { group.cancelAll() }
        return try await group.next()!
    }
}

/// 길찾기 탭 상태 머신(웹 DirectionsView 미러). 필드는 원자 확정(시트 선택),
/// 조회는 3수단 병렬 + 수단별 4-state 분류(Kit DirectionsOutcomeClassifier).
/// 위치 권한 요청은 조회 실행 시점에만(LocationService 관례, 필드 기본값이 현재
/// 위치여도 탭 진입만으론 팝업 없음).
@Observable @MainActor
final class DirectionsModel {
    enum Phase: Equatable {
        case idle, needEndpoints, locating, loading, geoDenied, geoReduced, geoError
        case outOfCoverage  // 서비스 지역 밖 — 실패 아님, spec 2026-07-29
        case settled(successCount: Int)
    }

    private(set) var from: DirectionsEndpoint?
    private(set) var to: DirectionsEndpoint?
    /// 경유지(N4, 선택 사항, 1개). `.place`만 — 검색 시트 `.via` 타깃은 "현재 위치 사용"
    /// 버튼을 내지 않아 `.current`가 구조적으로 들어오지 않는다. 도착지와 같은 원자 확정.
    private(set) var via: DirectionsEndpoint?
    /// 자동차로 갈아탈 역(E70 — spec §5.1). 칸은 역이 정해졌을 때만 있고(빈 칸 없음), 하나라도 있으면
    /// 조회가 여정만 한다(D12). 경유지와 함께 쓰지 않는다(D14 — 역이 서면 경유지를 비우고, 경유지가 서면 역을 비운다).
    private(set) var boardStation: RecentStation?
    private(set) var alightStation: RecentStation?
    /// 여정 조회 결과 3-state(찾음·경로 없음·조회 실패). `results`와 같은 세대에만 산다.
    /// `aboardNoRoute`는 지금 탄 열차 출발(E71)에서 변형이 하나도 없을 때다 — `opposite`는 그 역·노선에 반대 방향 열차만 있다는 서버 판정.
    enum JourneyQueryOutcome: Equatable { case found(JourneyResult), noRoute, failed, aboardNoRoute(opposite: Bool) }
    private(set) var journeyOutcome: JourneyQueryOutcome?
    /// 지금 탄 열차 출발(E71) — 출발지 칸을 대신하는 역·노선·방면. 칸 값은 역 장소 이름 그대로(노선이 함께 들려야 한다).
    /// 선 동안 `from`은 그 역 좌표를 든다(조회 좌표 해석이 한 길이고, 지우면 `clearAboard`가 `.current`로 되돌린다).
    struct AboardOrigin: Equatable {
        let station: RecentStation
        var line: String?
        var direction: JourneyAboardDirection?
    }
    /// 방면 단계의 3-state(+ 노선 질문). `unavailable`(미커버 역·null 응답)과 `failed`(조회 실패)와 `loaded([])`(오는 열차 없음)를 뭉개지 않는다.
    enum AboardDirectionsState: Equatable {
        case idle, loading, loaded([JourneyAboardDirection]), lines([String]), unavailable, failed
    }
    private(set) var aboardOrigin: AboardOrigin?
    private(set) var aboardDirectionsState: AboardDirectionsState = .idle
    /// 방면·노선 묶음의 원천 — 역 도착 목록 한 번분(노선을 고르면 같은 목록에서 다시 묶는다).
    private var aboardArrivals: [SubwayArrival] = []
    /// 늦은 응답을 버리는 세대(`startAboard`·`clearAboard`마다 증가).
    private var aboardGeneration = 0
    private var aboardTask: Task<Void, Never>?
    private let stationService = StationService(client: APIClient(baseURL: AppConfig.apiBaseURL))
    /// 고른 변형·출구(판정 13·16). 새 결과가 기본값(0·0 = 지정 역 경로·택시 시간 최단 출구)으로 되돌린다.
    var journeyVariantIndex = 0
    var journeyEgressIndex = 0
    private(set) var phase: Phase = .idle
    private(set) var results: DirectionsResults?
    /// 도보 줄 목록(E42·E52, `lines=2`). 서버 순서가 화면 순서이고 첫 줄이 기본 펼침이다.
    /// **`results`의 도보 결과(= 첫 줄)와 같은 응답에서 온 것만** 노출한다(스냅샷 교체 —
    /// 다른 조회 세대의 결과를 조합하지 않는다). 빈 배열 = 미조회·경로 없음·조회 실패.
    private(set) var walkLines: [WalkRouteLine] = []
    /// 조회가 실패해 빠진 줄(서버 `failedLines`, E52 판정 (나)) — `walkLines`와 같은 응답에서만 커밋한다.
    private(set) var walkLinesFailed: [String] = []
    /// 조회 완료 세대. 뷰가 포커스 이동 시점을 아는 신호(SearchModel.resultsRevision 동형).
    private(set) var resultsRevision = 0
    /// 이 세션에서 조회를 한 번이라도 마쳤는가. `results`는 필드 변경·재조회 시작에
    /// 폐기되지만(clearResults·performQuery 첫 줄), **거리 추적 섹션의 노출 조건은
    /// "지금 결과가 있는가"가 아니라 "목적지가 확정됐는가"**다. results로 판정하면
    /// 추적 중 출발지를 바꾸거나 재조회하는 순간 중지 버튼이 화면에서 사라져
    /// 탭 이탈 말고는 멈출 방법이 없어진다(리뷰 C-1).
    private(set) var hasQueriedOnce = false
    /// 최근 조회 경로(스펙 2026-08-10). 결과 없는 화면에서만 뷰가 노출한다.
    /// init 로드는 읽기 전용이라 State(initialValue:) 재평가에도 안전(기록 부수효과 금지).
    private(set) var recentRoutes: [RecentRoute]
    private let recentStore = RecentSearchStore()
    /// "현재 위치" 라벨에 병기할 역지오코딩 주소(F-B, 웹 currentAddress 미러).
    /// nil=주소 미확보 — 라벨은 "현재 위치"만(주소 없음=정보 없음, 거짓 표시 금지).
    var currentAddress: String? { addressState.address.original }
    /// `currentAddress`의 비-ko 1순위 표기(juso 공식 영문 → 로마자, E28). ko 요청·부재는 nil.
    var currentAddressEnglish: String? { addressState.address.english }
    /// "현재 위치" 끝점이 옛 위치로 풀렸을 때 그 좌표의 측정 시각(spec 2026-09-23 stale-origin
    /// §4.2). nil = 신선하거나 모름. 이때 `currentAddress`는 그 옛 좌표의 주소다.
    private(set) var currentStaleAt: Date?
    /// 옛 위치로 계산한 결과면 완료 통지·상태 줄의 뒷문장(조회 시점의 경과로 굳힌다 — 상태 줄이
    /// 1분마다 바뀌지 않게). `results`와 같은 순간에만 커밋한다.
    private(set) var resultsStaleNotice: String?
    /// `results`가 마지막으로 확정될 때 출발지가 수동 위치 **또는 옛 위치**였는가(웹 originSource
    /// 미러, DirectionsView.tsx) — 안내 시작 순간 "현재 위치에서 시작한다" 고지의 근거. "지금 수동 위치가 켜져 있는가"가 아니라 **화면에
    /// 보이는 이 경로가 어느 좌표에서 계산됐는가**가 판정 축이다 — 조회 뒤 수동
    /// 위치를 껐다 켰다 해도 이 값은 그 조회 시점 그대로다(안내 시작 사전 고지의
    /// 근거, 정정 1~3). ⚠ `results`와 **항상 같은 순간에만** 커밋한다(성공 경로
    /// 단 한 곳) — 커버리지 밖 등 중간 return에서 `true·results=nil` 조합이
    /// 관찰 가능한 채로 남지 않도록(fix 라운드 1 Minor 2).
    private(set) var resultsOriginNeedsStartNotice = false
    /// 이 조회의 목적지가 출입구로 승격됐으면 그 이름·좌표(A11). nil이면 승격 없음
    /// — **조회 실패와 구분하지 않는다**(둘 다 대표 좌표로 안내하므로 행동이 같다).
    ///
    /// ⚠ **승격본은 입력 필드가 아니라 여기 산다.** `trackedDestination`·
    /// `destinationPlaceName`이 `endpoint(for: .to)`에서 직접 파생되므로, 필드를
    /// 그대로 두면서 "안내가 승격본을 쓴다"는 계약은 이 필드 없이는 성립하지 않는다
    /// (그 상태로 두면 브리핑은 정문까지인데 안내 세션은 본관으로 가고, 화면은
    /// "정문까지 안내합니다"라고 말한다 — 거짓 문장).
    ///
    /// ⚠ `results`와 **같은 순간에만** 커밋한다(`resultsOriginNeedsStartNotice` 동형) —
    /// 중간 return에서 승격본만 먼저 선 상태가 관찰 가능하면 안 된다.
    private(set) var promotedDestination: (label: String, lat: Double, lng: Double)?
    /// "현재 위치 사용" 강제 재측위 진행 신호. 필드 라벨 전환이 유일한 진행 표시.
    private(set) var isRefreshingCurrent = false
    /// 수단 재조회 결과(E50 §4.3, 웹 `DirectionsView` `requery` 미러). 3-state(찾음·없음·실패) + 조회 중.
    /// `results`와 같은 세대에만 산다 — 새 조회·결과 폐기가 비운다(옛 세대 결과를 새 목록에 붙이지 않는다).
    enum TransitRequeryState: Equatable { case loading, found(TransitRoute), notFound, failed }
    private(set) var transitRequery: [TransitModeAxis: TransitRequeryState] = [:]
    /// 재조회가 끝난 세대 신호(뷰가 결과 요소로 포커스를 옮기는 시점, `resultsRevision` 동형).
    private(set) var requeryRevision = 0
    /// 마지막으로 끝난 재조회(포커스 착지 대상 판정용).
    private(set) var lastRequeryResult: (axis: TransitModeAxis, state: TransitRequeryState)?
    /// 조회 시점의 출발·도착 좌표와 데이터 언어 — 재조회가 **같은 출발지·같은 언어**로 부른다(현재 위치를
    /// 다시 재면 다른 출발지의 경로가, 언어를 다시 읽으면 다른 언어의 경로가 한 목록에 섞인다).
    /// `results`와 같은 순간에만 커밋한다.
    private var resultsCoords: (origin: (lat: Double, lng: Double), dest: (lat: Double, lng: Double), lang: String)?
    /// 진행 중인 재조회(축별). 화면 이탈(`cancel()`)이 함께 취소한다 — 취소하지 않으면 다른 탭에서 실패
    /// `.high` 통지·진동이 읽던 문장을 끊는다(접근성 감사 #1).
    private var requeryTasks: [TransitModeAxis: Task<Void, Never>] = [:]
    /// 찾은 재조회 경로(목록 끝에 대안으로 붙는다, 서버 `requeryAxes` 순서). 이름은 그 축으로 싣는다.
    var requeriedRoutes: [TransitRoute] {
        guard case .transit(let result)? = results?.outcomes[.transit] else { return [] }
        return result.knownRequeryAxes.compactMap {
            if case .found(let route)? = transitRequery[$0] { route } else { nil }
        }
    }
    private var addressState = DirectionsAddressState()
    private var currentAddressTask: Task<Void, Never>?
    private var refreshCurrentTask: Task<Void, Never>?

    private let service = RouteService(client: APIClient(baseURL: AppConfig.apiBaseURL))
    private let searchService = SearchService(client: APIClient(baseURL: AppConfig.apiBaseURL))
    private var queryTask: Task<Void, Never>?
    /// 재진입 가드(웹 in-flight ref 미러): 진행 중 재탭은 무시(disabled 금지 계약의 짝).
    private var isInFlight = false

    /// 프리필 진입(장소 상세·검색 결과 "여기까지 길찾기")의 자동 조회 1회분(위원장 실사용
    /// 2026-09-02). 종전엔 도착지만 채워 놓고 사용자가 조회 버튼까지 스와이프해 다시
    /// 눌러야 했다 — 그 버튼을 누르지 않을 이유가 없는 진입이라 조회까지가 한 동작이다.
    /// ⚠ 뷰의 `.task`는 탭을 떠났다 돌아올 때마다 다시 돌므로 소비는 1회로 못 박는다
    /// (돌아올 때 재조회하면 사용자가 바꾼 결과를 덮어쓴다). 순수 상태라 `State(initialValue:)`
    /// 재평가에 안전(init 부수효과 금지 규칙과 무충돌).
    /// ⚠ 소비 단위는 프리필 이벤트가 아니라 **이 모델(=`DirectionsTabView` 정체성)**이다: 언어 전환은
    /// 앱이 탭 트리를 통째로 재생성하며 `directionsPrefill`을 비우지 않으므로(로케일 의존 데이터를 새
    /// 언어로 다시 받는 종전 설계) 새 모델이 다시 true로 태어나 조회가 한 번 더 돈다 — 알려진 동작(리뷰 2026-09-03).
    private var pendingPrefillQuery: Bool
    /// 출발지만 채운 프리필 진입(E32 "여기부터 길찾기")의 착지 1회분. 조회 대신
    /// 도착지 입력으로 커서를 보낸다 — 그것이 사용자의 다음 행동이고, 이 상태에서
    /// 조회를 걸면 방금 한 동작의 응답이 "도착지를 입력하세요" 오류가 된다.
    /// `pendingPrefillQuery`와 배타적이다(양끝이 다 있으면 조회, 아니면 착지).
    private var pendingPrefillFocus: Bool
    /// 채팅 여정 카드가 낡아 다시 조회할 때의 사유 문장(E70-b D16) — 조회를 시작할 때(`runPrefillQueryIfPending`) 한 번 말한다.
    private var journeyRequeryNotice: String?
    /// 카드의 결과를 조회 없이 세운 진입([길찾기에서 열기])의 착지 1회분(E70-b2 ④). 커서를 여정 결과의 첫머리(제목, 변형이 하나라
    /// 제목이 없으면 결과 첫 줄)로 옮기고 진동만 낸다 — 착지한 줄이 곧 결과라 「경로 1개를 찾았습니다」 통지는 하지 않는다.
    private var pendingJourneyCardLanding = false
    /// 낡은 카드·수동 위치 카드의 재조회 1회분: 출발지를 기기 위치로 푼다(E70-b2 ③).
    private var pendingJourneyRealOrigin = false
    /// 이번 조회의 "현재 위치"를 수동 지정 위치가 아니라 기기 위치로 푸는가. `silentQuery`와 같이 `runQuery` 진입이 매번 다시 정한다.
    private var realOriginQuery = false

    init(prefill: DirectionsPrefill? = nil) {
        // ⚠ 지역 상수로 받아 판정한다 — `@Observable`이 저장 프로퍼티를 접근자로
        // 감싸므로 init에서 `from`·`to`를 **읽으면** 모든 저장 프로퍼티가 초기화되기
        // 전의 접근이라 컴파일되지 않는다(쓰기는 되고 읽기만 막힌다).
        let initialFrom: DirectionsEndpoint? = prefill?.role == .from ? prefill?.endpoint : (prefill?.origin ?? .current)
        let initialTo: DirectionsEndpoint? = prefill?.role == .to ? prefill?.endpoint : nil
        from = initialFrom
        to = initialTo
        // 자동 조회는 **양끝이 다 있을 때만**(E32). 웹 `DirectionsView`의 프리필
        // 판정과 같은 술어다.
        pendingPrefillQuery = prefill != nil && initialFrom != nil && initialTo != nil
        pendingPrefillFocus = prefill != nil && initialTo == nil
        recentRoutes = RecentSearchStore().routes()
        // 채팅 여정 카드(E70-b): 갈아탈 역을 칸에 세우고, 카드의 결과가 있으면 조회 없이 결과 상태를 세운다(D14). 없으면 위의
        // 자동 조회가 그 역으로 여정을 다시 조회한다(D16). 여정 카드는 서버가 ko 채팅에만 보내므로 다른 언어에서는 이 자리에 닿지 않는다.
        if let journey = prefill?.journey {
            boardStation = journey.board
            alightStation = journey.alight
            if let result = journey.result {
                pendingPrefillQuery = false
                journeyOutcome = .found(result)
                journeyVariantIndex = 0
                journeyEgressIndex = 0
                resultsOriginNeedsStartNotice = journey.manualOrigin
                phase = .settled(successCount: 1)
                hasQueriedOnce = true
                pendingJourneyCardLanding = true
            } else {
                journeyRequeryNotice = journey.requeryNotice
                pendingJourneyRealOrigin = journey.realOrigin
            }
        }
        // 채팅 경로 카드(E83): 경유지를 칸에 세우고(R8), 낡은 대중교통 카드의 재조회는 기기 위치에서 출발한다(R6).
        // 최근 기록은 프리필 소비 지점이 한다(init은 재평가마다 돈다).
        if case .place = prefill?.via { via = prefill?.via }
        if let notice = prefill?.realOriginRequeryNotice {
            journeyRequeryNotice = notice
            pendingJourneyRealOrigin = true
        }
    }

    /// 프리필 자동 조회 소비(뷰 `.task` 1회). 호출 시점의 필드로 조회한다 — 진행 중 조회가
    /// 있으면(안내 주도 폼 동기화가 같은 `.task`에서 먼저 돌 수 있다) `runQuery`의
    /// in-flight 가드가 흡수하고, 그 경우에도 소비된 것으로 친다(두 번 조회하지 않는다).
    func runPrefillQueryIfPending() {
        guard pendingPrefillQuery else { return }
        pendingPrefillQuery = false
        // 낡은 카드의 재조회: 사유를 조회 시작 때 말한다. 완료 통지가 뒤따르며 서로 문장이 다르다.
        // 진행 중 조회가 이 조회를 흡수하면(같은 `.task`의 폼 동기화가 먼저 돈 경우) 사유도 말하지 않는다 — 그 조회는 기기 위치로
        // 다시 찾는 조회가 아니라서, 말하면 하지 않은 일을 알리게 된다(E70-b2 리뷰 S3).
        if let notice = journeyRequeryNotice {
            journeyRequeryNotice = nil
            if !isInFlight { announce(notice, haptic: nil) }
        }
        let realOrigin = pendingJourneyRealOrigin
        pendingJourneyRealOrigin = false
        runQuery(realOrigin: realOrigin)
    }

    /// 카드의 결과를 조회 없이 세운 진입의 착지 소비(뷰 `.task` 1회). 참이면 뷰가 여정 결과 첫머리로 커서를 보낸다.
    /// 진동은 여기서 한 번 낸다(조회가 없어 완료 통지·진동이 따로 오지 않는다).
    func consumeJourneyCardLandingIfPending() -> Bool {
        guard pendingJourneyCardLanding else { return false }
        pendingJourneyCardLanding = false
        ResultHaptic.fire(.success)
        return true
    }

    /// 출발지만 채운 프리필 진입의 착지 소비(뷰 `.task` 1회, 위 조회 소비와 같은 규율).
    /// 반환값이 true면 뷰가 도착지 입력으로 커서를 보낸다.
    func consumePrefillFocusIfPending() -> Bool {
        guard pendingPrefillFocus else { return false }
        pendingPrefillFocus = false
        return true
    }

    var isBusy: Bool { phase == .locating || phase == .loading }

    func endpoint(for target: DirectionsFieldTarget) -> DirectionsEndpoint? {
        switch target {
        case .from: from
        case .to, .manualLocation: to
        case .via: via
        case .boardStation, .alightStation, .transfer: nil  // 역 칸·입구 검색은 끝점이 아니다
        }
    }

    var hasJourneyStations: Bool { boardStation != nil || alightStation != nil }

    /// 지금 탄 열차 출발인데 방면이 아직 없다 — 조회는 하지 않고 화면이 질문으로 안내한다.
    var aboardNeedsDirection: Bool { aboardOrigin != nil && aboardOrigin?.direction == nil }

    /// 지금 탄 열차 출발의 경로 없음 문장 갈래(`opposite`). 그 결과가 아니면 nil.
    var journeyAboardNoRoute: Bool? {
        if case .aboardNoRoute(let opposite) = journeyOutcome { opposite } else { nil }
    }

    /// 출발지를 지금 탄 열차로 바꾼다(E71). 출발지 칸을 대체하고, 경유지·역 A는 비운다(열차 출발과 배타 — R12). 역 B는 그대로.
    /// 노선은 장소 힌트, 없으면 도착 목록의 노선이 하나일 때 그것, 둘 이상이면 질문한다(`.lines`).
    func startAboard(station: RecentStation) {
        via = nil
        boardStation = nil
        from = .place(label: station.label, lat: station.lat, lng: station.lng, labelRoman: nil)
        aboardOrigin = AboardOrigin(station: station, line: station.line, direction: nil)
        clearResults()
        loadAboardDirections()
    }

    func chooseAboardLine(_ line: String) {
        guard aboardOrigin != nil, case .lines = aboardDirectionsState else { return }
        aboardOrigin?.line = line
        commitAboardState(.loaded(journeyAboardDirections(aboardArrivals, line: line)))
    }

    func chooseAboardDirection(_ direction: JourneyAboardDirection) {
        guard aboardOrigin != nil, case .loaded(let directions) = aboardDirectionsState, directions.contains(direction) else { return }
        aboardOrigin?.direction = direction
    }

    /// 실패와 오는 열차 없음(열차는 잠시 뒤 올 수 있다)에서 다시 조회한다.
    func retryAboardDirections() {
        guard aboardOrigin != nil, aboardDirectionsState == .failed || aboardDirectionsState == .loaded([]) else { return }
        loadAboardDirections()
    }

    /// 지금 탄 열차 출발을 지운다 — 출발지 칸에 다른 끝점을 고르는 `setEndpoint(_, for: .from)`가 부른다. 칸 값을 대신하던 `from`은
    /// 기본 출발지(현재 위치)로 되돌린다(호출부가 곧 다른 끝점을 넣는다).
    func clearAboard() {
        guard aboardOrigin != nil else { return }
        aboardGeneration += 1
        aboardTask?.cancel()
        aboardTask = nil
        aboardOrigin = nil
        aboardDirectionsState = .idle
        aboardArrivals = []
        from = .current
        clearResults()
    }

    private func loadAboardDirections() {
        guard let origin = aboardOrigin else { return }
        aboardGeneration += 1
        let generation = aboardGeneration
        aboardTask?.cancel()
        aboardDirectionsState = .loading
        let service = stationService
        let name = journeyStationDisplayName(origin.station.label)
        aboardTask = Task { @MainActor in
            let state: AboardDirectionsState
            do {
                let response = try await withQueryTimeout { try await service.arrivals(station: name, lang: "ko", lat: origin.station.lat, lng: origin.station.lng) }
                guard !Task.isCancelled, generation == aboardGeneration else { return }
                if let response {
                    aboardArrivals = response.arrivals
                    state = settleAboardDirections(line: aboardOrigin?.line)
                } else {
                    state = .unavailable
                }
            } catch {
                guard !Task.isCancelled, generation == aboardGeneration else { return }
                state = .failed
            }
            commitAboardState(state)
        }
    }

    /// 도착 목록을 노선·방면 묶음으로 푼다. 노선 힌트가 없으면 도착 목록의 노선이 하나일 때만 그것으로 정한다.
    private func settleAboardDirections(line: String?) -> AboardDirectionsState {
        if let line { return .loaded(journeyAboardDirections(aboardArrivals, line: line)) }
        let lines = journeyAboardLines(aboardArrivals)
        switch lines.count {
        case 0: return .loaded([])
        case 1:
            aboardOrigin?.line = lines[0]
            return .loaded(journeyAboardDirections(aboardArrivals, line: lines[0]))
        default: return .lines(lines)
        }
    }

    /// 단계 상태를 확정한다. 질문 자리에 문장이 서는 세 갈래(미커버·오는 열차 없음·실패)의 통지는 뷰가 낸다 — 커서가 이미 그 줄에 있거나
    /// 착지가 예약돼 있으면 그 줄의 라벨이 같은 문장이라 통지를 겹치지 않는다(헌장 §5).
    private func commitAboardState(_ state: AboardDirectionsState) {
        aboardDirectionsState = state
    }

    /// 화면을 다시 띄울 때 로딩 중에 끊겼던 방면 조회를 이어 한다(`cancel()`가 `.idle`로 둔 것 — 실패와 미완료를 뭉개지 않는다).
    func resumeAboardDirections() {
        guard aboardOrigin != nil, aboardNeedsDirection, aboardDirectionsState == .idle else { return }
        loadAboardDirections()
    }

    var journeyFound: Bool {
        if case .found = journeyOutcome { true } else { false }
    }

    /// 역 칸 하나를 정한다. 역이 서는 순간 여정이 되므로 경유지를 비운다(D14).
    func setJourneyStation(_ station: RecentStation, board: Bool) {
        if board { clearAboard() }  // 승차 쪽 지정과 지금 탄 열차는 배타(R12 — 화면은 이미 그 입구를 숨긴다)
        via = nil
        if board { boardStation = station } else { alightStation = station }
        clearResults()
    }

    /// 「갈아탈 역 지우기」 — 두 칸을 함께 비워 세 수단 조회로 돌아간다(판정 21).
    func clearJourneyStations() {
        boardStation = nil
        alightStation = nil
        clearResults()
    }

    /// 최근 경로 복원(E70 §5.3) — 두 칸을 함께 정한다(없는 쪽은 비운다 — 이전 질의의 역이 딸려 가지 않게).
    func setJourneyStations(board: RecentStation?, alight: RecentStation?) {
        clearAboard()
        via = nil
        boardStation = board
        alightStation = alight
        clearResults()
    }

    func clearJourneyStation(board: Bool) {
        if board { boardStation = nil } else { alightStation = nil }
        clearResults()
    }

    /// 필드 확정은 항상 엔드포인트 전체 교체(원자). 이전 결과는 새 질의와 무관해져 폐기.
    func setEndpoint(_ endpoint: DirectionsEndpoint, for target: DirectionsFieldTarget) {
        switch target {
        case .via, .transfer: setVia(endpoint); return  // 입구 검색의 비역 장소·주소·최근은 경유지(E77)
        case .from: clearAboard(); from = endpoint  // 지금 탄 열차는 출발지 칸의 값이라 다른 끝점이 들어오면 사라진다(R12)
        case .to, .manualLocation: to = endpoint
        case .boardStation, .alightStation: return  // 역 칸은 장소 경로(`setJourneyStation`)만 받는다
        }
        recordRecent(endpoint, scope: target == .from ? .from : .to)
        clearResults()
    }

    /// 경유지 확정(N4) — 도착지와 같은 원자 교체 + 경유지 전용 최근 목록 기록. 장소만
    /// 받는다(현재 위치는 경유지가 될 수 없다 — 서버 spec §3).
    func setVia(_ endpoint: DirectionsEndpoint) {
        guard case .place = endpoint else { return }
        // 경유지와 갈아탈 역은 함께 쓰지 않는다(E70 D14) — 경유지가 서면 역 칸을 비운다. 지금 탄 열차 출발도 같다(R12).
        clearAboard()
        boardStation = nil
        alightStation = nil
        via = endpoint
        recordRecent(endpoint, scope: .via)
        clearResults()
    }

    /// 경유지 삭제 — 필드가 바뀌는 것이라 결과도 폐기한다(setEndpoint 동형).
    func clearVia() {
        guard via != nil else { return }
        via = nil
        clearResults()
    }

    /// 경유지 라벨(결과 행 "경유지 {label} 도착"·시작 요청용). 서버는 라벨을 모른다.
    var viaLabel: String? {
        if case .place(let label, _, _, _) = via { return label }
        return nil
    }

    /// 결과 행 "경유지 {label} 도착"에 쓰는 이름(E94): 영어면 라틴 표기, 없으면 원명. 안내 중 `Waypoint.spokenName`과 같은 판정이다.
    var viaBriefingName: String? {
        guard case .place(let label, _, _, let roman) = via else { return nil }
        return TransitWalkLegText.destinationName(label: label, roman: roman, english: transitGuideIsEn) ?? label
    }

    /// 출발↔도착 원자 교환(웹 swapFields 동형, 미확정 nil도 그대로 교환). 기록 없음
    /// (스펙 §5 — 재배치일 뿐 새 확정이 아니다).
    func swap() {
        guard aboardOrigin == nil else { return }  // 지금 탄 열차는 출발지 전용이라 도착지와 바꿀 수 없다(R12 — 화면은 항목을 숨긴다)
        (from, to) = (to, from)
        (boardStation, alightStation) = (alightStation, boardStation)  // 출발↔도착이 뒤집히면 역 칸의 방향도 뒤집힌다(웹 swapFields 동형)
        clearResults()
    }

    /// 최근 장소 기록(스펙 2026-07-26): 확정 단일 경로(setEndpoint)에서만
    /// `.place`를 기록한다("현재 위치" 제외 — 좌표가 매번 바뀌어 기록 의미가 없다).
    /// 출발지·도착지는 분리 스코프 저장(위원장 지시 2026-07-26 — 공유 목록 폐기).
    /// 프리필 도착지 기록은 `GildongmuApp.consumeDirectionsPrefill`이 담당한다
    /// (init은 App body 재평가마다 반복 호출되어 여기서 기록하면 삭제된 최근 장소가
    /// 부활하는 부수효과가 있었다 — 스펙 §5 삭제 계약 위반, 2026-07-26 리뷰 수정).
    private func recordRecent(_ endpoint: DirectionsEndpoint?, scope: RecentEndpointScope) {
        if case .place(let label, let lat, let lng, let roman) = endpoint {
            RecentSearchStore().recordEndpoint(RecentEndpoint(label: label, lat: lat, lng: lng, labelRoman: roman), scope: scope)
        }
    }

    /// 최근 경로 기록(스펙 §1.2): settled 도달 시 1곳. 실패 phase·outOfCoverage·취소는
    /// 여기 도달하지 않는다. current는 nil 투영 — 측위된 실좌표를 굳히지 않는다.
    private func recordRecentRoute(
        from: DirectionsEndpoint, to: DirectionsEndpoint, via: DirectionsEndpoint?,
        boardStation: RecentStation?, alightStation: RecentStation?
    ) {
        recentRoutes = recentStore.recordRoute(
            RecentRoute(
                from: Self.recentSide(from), to: Self.recentSide(to), via: via.flatMap(Self.recentSide),
                boardStation: boardStation, alightStation: alightStation))
    }

    private static func recentSide(_ endpoint: DirectionsEndpoint) -> RecentEndpoint? {
        if case .place(let label, let lat, let lng, let roman) = endpoint {
            return RecentEndpoint(label: label, lat: lat, lng: lng, labelRoman: roman)
        }
        return nil
    }

    func removeRecentRoute(_ route: RecentRoute) {
        recentRoutes = recentStore.removeRoute(route)
    }

    /// 모두 지우기 — 고정은 보존한다(스펙 2026-08-12 §3). 남은 목록으로 갱신.
    func clearRecentRoutes() {
        recentRoutes = recentStore.clearRoutes()
    }

    /// 고정 토글(스펙 2026-08-12 §4): 저장은 store가 불변식 정렬로 하되, 화면 배열은
    /// 그 자리에서 항목만 교체한다(토글 순간 행이 이동하면 VO 포커스가 유실된다 —
    /// 정렬은 다음 로드부터).
    func setRoutePinned(_ route: RecentRoute, pinned: Bool) {
        guard let index = recentRoutes.firstIndex(of: route) else { return }
        recentStore.setRoutePinned(route, pinned: pinned)
        recentRoutes[index] = RecentRoute(
            from: route.from, to: route.to, via: route.via,
            boardStation: route.boardStation, alightStation: route.alightStation, pinned: pinned)
    }

    /// 고정 블록을 넘긴 순서로 저장하고 저장 배열을 화면 배열로 채택한다(E67, spec §2.2).
    func reorderPinnedRoutes(_ order: [RecentRoute]) {
        recentRoutes = recentStore.reorderPinnedRoutes(order)
    }

    /// 필드가 바뀌면 이전 결과·상태 문구를 폐기하고 진행 중이던 조회를 취소한다(웹
    /// setResults(null) 동형 + 늦은 응답이 초기화 화면을 되채우고 거짓 통지·포커스
    /// 점프를 내는 경합 차단). performQuery의 기존 guard !Task.isCancelled 가드들이
    /// 취소 신호를 받아 stale write(결과·통지·포커스)를 막는다.
    private func clearResults() {
        queryTask?.cancel()
        cancelCurrentAddress()
        isInFlight = false
        results = nil
        walkLines = []
        walkLinesFailed = []
        resultsOriginNeedsStartNotice = false
        resultsStaleNotice = nil
        promotedDestination = nil
        cancelRequeries()
        resultsCoords = nil
        journeyOutcome = nil
        phase = .idle
    }

    /// 수단 재조회 1회(E50 판정 2) — 사용자가 버튼을 눌렀을 때만(ODsay 호출당 과금, 자동 조회 금지).
    /// 조회 중 재탭은 무시한다(웹 in-flight 가드 미러). 끝나면 그 세대가 아직 살아 있을 때만 커밋하고
    /// `requeryRevision`으로 뷰에 포커스 착지를 알린다. 찾음·없음은 결과 요소가 포커스를 받아 읽히므로 통지가
    /// 없고, 실패만 버튼이 남아 포커스가 그대로라 `.high` 통지를 낸다.
    func requery(_ axis: TransitModeAxis) {
        guard let coords = resultsCoords, transitRequery[axis] != .loading else { return }
        let revision = resultsRevision
        let service = self.service
        let lang = coords.lang
        transitRequery[axis] = .loading
        requeryTasks[axis] = Task { @MainActor in
            let state: TransitRequeryState
            do {
                let result = try await withQueryTimeout {
                    try await service.transitModeRequery(
                        originLat: coords.origin.lat, originLng: coords.origin.lng,
                        destLat: coords.dest.lat, destLng: coords.dest.lng,
                        axis: axis, lang: lang)
                }
                // 이름은 서버 파라미터가 이미 판정한 그 축이다(판정 복제 없음).
                state = result.map { found in
                    let r = found.recommended
                    return .found(TransitRoute(
                        summary: r.summary, legs: r.legs, routeKey: r.routeKey, highlight: [axis.rawValue]))
                } ?? .notFound
            } catch {
                state = .failed
            }
            // 화면 이탈로 취소됐거나, 그 사이 새 조회·결과 폐기가 있었으면 옛 세대 결과는 버린다.
            guard !Task.isCancelled, revision == resultsRevision, resultsCoords != nil else { return }
            requeryTasks[axis] = nil
            transitRequery[axis] = state
            lastRequeryResult = (axis, state)
            requeryRevision += 1
            // 실패는 버튼이 남아 포커스가 움직이지 않는다(헌장 §5 ⓐ) — 화면 변화 없는 활성화 응답이라
            // 통지가 유일한 증거이고 `.high`로 낸다(VO 활성화 처리에 잠식되지 않게, CLAUDE.md 판별선).
            if state == .failed {
                ResultHaptic.fire(.failure)
                var message = AttributedString(axis == .busOnly
                    ? appLocalized("route.transit.requeryBusOnlyFailed")
                    : appLocalized("route.transit.requerySubwayOnlyFailed"))
                message.accessibilitySpeechAnnouncementPriority = .high
                AccessibilityNotification.Announcement(message).post()
            }
        }
    }

    /// 결과 세대가 끝날 때(폐기·새 조회) 재조회를 모두 끊고 비운다.
    private func cancelRequeries() {
        requeryTasks.values.forEach { $0.cancel() }
        requeryTasks = [:]
        transitRequery = [:]
    }

    /// 화면 이탈·epoch 재생성 시 진행 조회 폐기(I2 계약: 뷰 로컬 상태 + 명시 cancel).
    /// 탭 전환 취소 후 재진입 시 조회 버튼 고착 방지(취소된 태스크는 말미 가드로 리셋 불가).
    func cancel() {
        queryTask?.cancel()
        cancelCurrentAddress()
        isInFlight = false
        // 진행 표시도 조회 전으로 되돌린다 — 취소된 태스크는 `guard !Task.isCancelled`에서 돌아가 `phase`를 정리하지 못해,
        // 돌아왔을 때 버튼이 「조회 중」, 상태 줄이 「현재 위치를 확인하는 중입니다.」로 남았다(결과는 조회 시작이 이미 비웠다).
        // 다시 조회하지는 않는다: 프리필 자동 조회는 1회분이 이미 소비됐고, 대중교통 조회는 건마다 요금이 든다.
        if isBusy { phase = .idle }
        // 방면 조회 중에 떠나면 늦은 실패 통지가 다른 탭의 낭독을 끊는다 — 끊고 미완료(`.idle`)로 두면 돌아올 때 `resumeAboardDirections`가
        // 다시 조회한다(실패로 두면 일어나지 않은 실패를 말한다).
        if aboardDirectionsState == .loading {
            aboardGeneration += 1
            aboardTask?.cancel()
            aboardDirectionsState = .idle
        }
        // 진행 중 재조회도 끊는다. 조회 중이던 축은 버튼으로 되돌린다(`.loading`에 남으면 돌아왔을 때 눌리지 않는다).
        for (axis, task) in requeryTasks {
            task.cancel()
            if transitRequery[axis] == .loading { transitRequery[axis] = nil }
        }
        requeryTasks = [:]
    }

    /// 이미 위치가 허용된 세션에서만 조용히 주소를 병기한다(탭 진입만으론 권한 팝업
    /// 금지 — coordinateForDisplay 관례). 미허용·실패면 라벨은 "현재 위치" 그대로.
    func loadCurrentAddressIfAuthorized() async {
        guard !Task.isCancelled, !addressState.hasLoaded, !addressState.isLoading,
              from == .current || to == .current else { return }
        let request = beginCurrentAddress()
        defer { addressState.finish(request) }
        // 표시용 좌표가 없고 직전 측위가 취득 실패였으면 옛 위치로 표기한다(stale-origin).
        let fresh = await LocationService.shared.coordinateForDisplay()
        let stale = fresh == nil ? LocationService.shared.staleFix : nil
        guard let coord = fresh ?? stale.map({ (lat: $0.lat, lng: $0.lng) }) else { return }
        guard acceptsCurrentAddress(request) else { return }
        markStale(stale?.fixedAt, request: request)
        await syncCurrentAddress(lat: coord.lat, lng: coord.lng, request: request)
    }

    /// "현재 위치" 재선택(F-B) = 강제 재측위 + 주소 새로고침. 진행 신호는 필드 라벨
    /// 전환뿐이고 갱신 신호는 라벨(주소)의 변화 자체(별도 통지 중복 금지). 재측위가
    /// 취득 실패로 끝나면 옛 좌표를 옛 위치로 표기하고(stale-origin), 옛 좌표도 없으면
    /// (권한 거부 등) 주소를 비운다 — 직전 라벨을 "현재 위치"로 남기면 옛 주소를 현재로 말한다.
    func refreshCurrentLocation() {
        if isRefreshingCurrent { return }
        let request = beginCurrentAddress()
        isRefreshingCurrent = true
        refreshCurrentTask = Task {
            defer {
                if addressState.finish(request) { isRefreshingCurrent = false }
            }
            var staleAt: Date?
            let coord: (lat: Double, lng: Double)?
            do throws(LocationService.LocationError) {
                coord = try await ManualLocationJudge.effectiveCoordinate(force: true)
            } catch {
                let stale = staleOriginFallback(after: error)
                coord = stale.map { (lat: $0.lat, lng: $0.lng) }
                staleAt = stale?.fixedAt
            }
            guard acceptsCurrentAddress(request) else { return }
            guard let coord else {
                currentStaleAt = nil
                addressState.commit(nil, for: request, language: AppLanguage.dataLocale, isCancelled: Task.isCancelled)
                return
            }
            markStale(staleAt, request: request)
            // ⚠ 여기서 새 요청을 발급하지 않는다 — `beginCurrentAddress`는 이 태스크(`refreshCurrentTask`)를 취소한다.
            await syncCurrentAddress(lat: coord.lat, lng: coord.lng, request: request)
        }
    }

    /// 다른 화면의 측위 성공·실패로 옛 위치가 서거나 풀렸을 때 칸을 따라가게 한다 — **측위 없이**
    /// (구현 리뷰 M-2: 진입 때 한 번 받은 주소로 칸이 "현재 위치"를 말하는 동안 표시줄은 옛 위치라고
    /// 하는 갈림). 섰으면 옛 좌표의 주소를, 풀렸으면 방금 쓰인 보관 좌표의 주소를 받는다.
    func syncCurrentFromStore() {
        guard ManualLocationStore.shared.current == nil,
              from == .current || to == .current, !isRefreshingCurrent else { return }
        let location = LocationService.shared
        let stale = location.staleFix
        guard stale?.fixedAt != currentStaleAt else { return }
        // 옛 위치가 사라진 이유가 새 좌표가 아니라 권한 회수·정밀 위치 끔이면(표식은 그대로) 옛 좌표의
        // 주소를 받지 않는다 — 받으면 "현재 위치(옛 주소 부근)"가 된다(재리뷰 N-1). 라벨이 주소 없는
        // "현재 위치"로 둔다.
        if stale == nil, location.failedSinceLastStore { return }
        guard let coord = stale.map({ (lat: $0.lat, lng: $0.lng) }) ?? location.lastCoordinate else { return }
        let request = beginCurrentAddress()
        markStale(stale?.fixedAt, request: request)
        currentAddressTask = Task {
            defer { addressState.finish(request) }
            await syncCurrentAddress(lat: coord.lat, lng: coord.lng, request: request)
        }
    }

    /// 옛 위치 표식을 세우거나 내린다. 표식이 바뀌면 주소를 먼저 비운다 — 표식은 즉시인데 주소는
    /// 비동기라, 그 사이 다른 좌표의 주소가 옛 위치 문장에 실리지 않게(구현 리뷰 L-3).
    /// ⚠ 새 요청 세대를 발급하지 않고(측위 뒤 발급은 늦은 측위가 최신 주소 요청을 만드는 경로 —
    /// `ios-endpoint-state-guard.test.ts`), 완료 표식도 세우지 않는다(`clearAddress` — 비우기 커밋으로
    /// 세우면 그 뒤 취소된 재진입이 주소를 다시 받지 않는다, 재리뷰 N-3). 요청은 호출부가 이어 쓴다.
    private func markStale(_ staleAt: Date?, request: DirectionsAddressState.Request) {
        guard staleAt != currentStaleAt else { return }
        addressState.clearAddress()
        currentStaleAt = staleAt
    }

    /// 조회·재선택이 실패했을 때 옛 위치로 계속할 좌표(위원장 판정 2026-09-23). 취득 실패이고
    /// 수동 위치가 없고 옛 좌표가 있을 때만 — 권한 거부·정밀 위치 꺼짐은 옛 위치로 답하지 않는다.
    private func staleOriginFallback(after error: LocationService.LocationError)
        -> (lat: Double, lng: Double, fixedAt: Date)? {
        guard case .unavailable = error, ManualLocationStore.shared.current == nil else { return nil }
        return LocationService.shared.staleFix
    }

    private func cancelCurrentAddress() {
        addressState.cancel()
        currentAddressTask?.cancel()
        refreshCurrentTask?.cancel()
        isRefreshingCurrent = false
    }

    private func beginCurrentAddress() -> DirectionsAddressState.Request {
        cancelCurrentAddress()
        return addressState.begin(language: AppLanguage.dataLocale)
    }

    private func acceptsCurrentAddress(_ request: DirectionsAddressState.Request) -> Bool {
        addressState.accepts(request, language: AppLanguage.dataLocale, isCancelled: Task.isCancelled)
    }

    /// 좌표의 대표 주소를 라벨 병기용으로 동기화. 역지오코딩 실패·매칭 없음은 nil로
    /// 정직하게 비운다(옛 좌표의 주소를 남기지 않는다). 주소는 부가 정보라 조회
    /// 흐름은 어떤 경우에도 막지 않는다.
    private func syncCurrentAddress(lat: Double, lng: Double, request: DirectionsAddressState.Request) async {
        guard acceptsCurrentAddress(request) else { return }
        let resolved = try? await searchService.reverseGeocode(lat: lat, lng: lng, lang: request.language)
        addressState.commit(resolved, for: request,
                            language: AppLanguage.dataLocale, isCancelled: Task.isCancelled)
    }

    /// 안내 주도 재조회(스펙 2026-08-12 §5.3)는 silently=true — 완료·실패 통지를
    /// 전부 삼킨다. 결과는 안내 시트 뒤 화면 최신화용이라 통지가 안내 발화와 경합할
    /// 이유가 없다. stale 경합은 기존 latest-wins(queryTask 취소·isInFlight)가 그대로.
    /// `realOrigin`은 채팅 여정 카드 [안내 시작]의 재조회만 참으로 넘긴다(E70-b2 ③) — "현재 위치"를 수동 지정 위치가 아니라 기기 위치로 푼다.
    func runQuery(silently: Bool = false, realOrigin: Bool = false) {
        if isInFlight { return }
        silentQuery = silently
        realOriginQuery = realOrigin
        if aboardNeedsDirection { return }  // 방면 전에는 조회하지 않는다(화면이 질문으로 안내한다)
        guard let from, let to else {
            phase = .needEndpoints
            announce(appLocalized("directions.needEndpoints"), haptic: nil)
            return
        }
        isInFlight = true
        queryTask = Task {
            await performQuery(from: from, to: to)
            // 취소된(옛) 태스크가 뒤늦게 깨어나 그 사이 clearResults가 이미 리셋했거나
            // 새로 시작된 조회의 isInFlight를 덮어쓰지 않도록.
            guard !Task.isCancelled else { return }
            isInFlight = false
        }
    }

    private func performQuery(from: DirectionsEndpoint, to: DirectionsEndpoint) async {
        guard !Task.isCancelled else { return }
        results = nil
        journeyOutcome = nil  // 여정 결과도 같은 스냅샷 교체(옛 결과의 [안내 시작]이 측위·조회 동안 남지 않게)
        cancelRequeries()
        resultsCoords = nil
        walkLines = [] // 스냅샷 교체(spec §4) — 이전 세대 줄을 지우고 시작
        walkLinesFailed = []
        resultsOriginNeedsStartNotice = false
        resultsStaleNotice = nil
        promotedDestination = nil
        // 현재 위치 endpoint는 조회 시점에 측위(권한 팝업도 이 시점, 캐시 좌표 재사용).
        // effectiveCoordinate는 수동 위치가 켜져 있으면 그 좌표를 돌려준다(웹
        // awaitEffectiveLocation 동형) — "현재 위치"의 앱 전역 의미가 수동 위치일
        // 때는 통일돼야 하기 때문(F-B 재측위도 같은 이유로 동일 함수를 쓴다).
        var current: (lat: Double, lng: Double)?
        // 이 조회의 **출발지**가 수동 위치였는지(안내 시작 고지 근거 — 도착지만 현재
        // 위치인 조회는 대상이 아니다: 안내 출발지는 그때도 실좌표라 화면과 어긋나는
        // 것이 없다). 로컬로만 들고 있다가 성공 경로에서 `results`와 같은 순간에만
        // 인스턴스 프로퍼티에 커밋한다 — 커버리지 밖 등 중간 return에서 값만 먼저
        // 서고 `results`는 여전히 nil인 조합이 관찰 가능한 채로 남지 않도록.
        var usedManualOrigin = false
        // 현재 위치 끝점이 옛 위치로 풀렸으면 그 좌표의 측정 시각(완료 통지 뒷문장·안내 시작 고지).
        var staleAt: Date?
        if from == .current || to == .current {
            let addressRequest = beginCurrentAddress()
            phase = .locating
            // 호출 직전 스냅샷(effectiveCoordinate 내부의 분기 판정과 같은 turn) —
            // 측위 대기 중(await) 수동 위치가 새로 켜지는 레이스에서 실제로는 GPS로
            // 받아온 좌표를 수동 기원으로 오분류하지 않는다.
            let realOrigin = realOriginQuery
            usedManualOrigin = !realOrigin && from == .current && ManualLocationStore.shared.current != nil
            do throws(LocationService.LocationError) {
                do throws(LocationService.LocationError) {
                    // 기기 위치로 푸는 조회는 수동 위치 스토어를 거치지 않는다(카드가 방금 강제 측위해 캐시가 신선하다).
                    if realOrigin {
                        current = try await LocationService.shared.currentCoordinate(force: false)
                    } else {
                        current = try await ManualLocationJudge.effectiveCoordinate(force: false)
                    }
                } catch {
                    // 취득 실패인데 옛 좌표가 있으면 그 옛 위치로 계속한다(stale-origin). 아니면 원래 실패 갈래로.
                    guard let stale = staleOriginFallback(after: error) else { throw error }
                    current = (lat: stale.lat, lng: stale.lng)
                    staleAt = stale.fixedAt
                }
                guard !Task.isCancelled else { return }
                // 좌표 해석 시점 선분기 — 현재 위치가 서비스 지역 밖이면 조회 자체를
                // 중단한다(수단별 fetch·주소 동기화 전부 생략). 오류가 아니라 커버리지
                // 안내이므로 일반 phase로 표기(웹 DirectionsView 동형).
                if let acquired = current, !isInKorea(lat: acquired.lat, lng: acquired.lng) {
                    addressState.finish(addressRequest)
                    phase = .outOfCoverage
                    announce(appLocalized("ios.common.outOfCoverage"), haptic: .attention)
                    return
                }
                // 측위 전에 발급한 요청만 넘긴다. 늦은 측위가 최신 주소 요청을 만들지 않는다.
                if let acquired = current, acceptsCurrentAddress(addressRequest) {
                    markStale(staleAt, request: addressRequest)
                    currentAddressTask = Task {
                        defer { addressState.finish(addressRequest) }
                        await syncCurrentAddress(lat: acquired.lat, lng: acquired.lng, request: addressRequest)
                    }
                } else {
                    addressState.finish(addressRequest)
                }
            } catch {
                addressState.finish(addressRequest)
                guard !Task.isCancelled else { return }
                // 거부와 취득 실패는 다른 문장(3-state): 거부는 설정 경로, 실패는 검색 우회 안내.
                if case .denied = error {
                    phase = .geoDenied
                    announce(appLocalized("ios.common.geoDeniedDesc"), haptic: .failure)
                } else if case .reducedAccuracy = error {
                    // 권한은 있으나 정밀 위치가 꺼진 상태. `geoDenied`를 재사용하면
                    // 통지는 "정확한 위치를 켜"인데 화면에 남는 지속 텍스트는 "위치
                    // 접근을 허용해"가 되어, 통지가 흘러간 뒤 커서를 상태 줄에 두면
                    // 이미 켜 둔 권한을 다시 찾으러 간다(지속 텍스트가 정본이다).
                    phase = .geoReduced
                    announce(appLocalized("ios.common.geoReducedDesc"), haptic: .failure)
                } else {
                    phase = .geoError
                    announce(appLocalized("directions.geoError"), haptic: .failure)
                }
                return
            }
        }
        guard !Task.isCancelled,
              let origin = coordinate(of: from, current: current),
              let queried = coordinate(of: to, current: current) else { return }
        // 경유지 좌표(N4). 장소만이라 current 불필요. 한국 밖이면 서버도 outOfCoverage를
        // 주지만 여기서 먼저 막아 upstream 호출을 0으로(출발·도착 선분기 동형).
        let viaCoord = via.flatMap { coordinate(of: $0, current: nil) }
        if let viaCoord, !isInKorea(lat: viaCoord.lat, lng: viaCoord.lng) {
            phase = .outOfCoverage
            announce(appLocalized("ios.common.outOfCoverage"), haptic: .attention)
            return
        }
        // 역을 하나라도 지정했으면 여정만 조회한다(E70 D12). 출입구 승격(A11)은 하지 않는다 — 마지막 택시가
        // 목적지까지 가므로 도보 도착점 승격이 뜻을 갖지 않는다.
        // 지금 탄 열차인데 여정 조회가 막힌 조건(ko 밖)이면 일반 세 수단 조회로 떨어져 aboard 역을 최근 경로에 저장하지 않도록 조회하지 않는다(R11).
        if aboardOrigin != nil, AppLanguage.dataLocale != "ko" {
            phase = .idle
            return
        }
        if AppLanguage.dataLocale == "ko", hasJourneyStations || aboardOrigin != nil {
            await performJourney(
                from: from, to: to, origin: origin, dest: queried,
                originNeedsStartNotice: usedManualOrigin || (from == .current && staleAt != nil), staleAt: staleAt)
            return
        }

        // A11 출입구 승격 — 이름 있는 장소 목적지에만, ko 데이터 로케일에서만(도보 경로
        // 자체가 ko 전용이고 카카오 출입구 이름은 한국어 고유명사다). 승격본은 여기서
        // 확정되어 전 수단 조회·안내 세션·계단 회피 재조회가 **같은 목적지**를 쓴다
        // (§5.1 — 조회마다 다른 목적지를 갖지 않는다). 실패·부재는 조용히 원래 목적지.
        // ⚠ 승격 왕복도 이 조회의 일부라 **그 전에** loading으로 넘긴다. 아니면 그
        // 사이 화면이 직전 phase(settled)에 머물면서 결과만 비어 있는 창이 생긴다.
        phase = .loading
        var entrance: EntranceMatch?
        if case .place(let label, _, _, _) = to, AppLanguage.dataLocale == "ko" {
            entrance = await searchService.destinationEntrance(
                name: label, lat: queried.lat, lng: queried.lng,
                fromLat: origin.lat, fromLng: origin.lng
            )
            guard !Task.isCancelled else { return }
        }
        // ⚠ `dest`는 **let**이어야 한다 — 아래 `async let` 3수단이 캡처하므로 가변이면
        // Swift 동시성이 data race로 거부한다(빌드 실패로 드러났다).
        let promoted = entrance.map { (label: $0.name, lat: $0.lat, lng: $0.lng) }
        // 정문으로 승격하면 안내 제목의 이름·좌표가 정문 것이 된다 — 고른 장소의 전화번호를 그 열쇠로도 적는다(E90).
        if let promoted, case .place(let label, _, _, _) = to {
            noteDestinationPhone(
                label: promoted.label, lat: promoted.lat, lng: promoted.lng,
                phone: guideDestinationPhone(dest: BeaconDest(lat: queried.lat, lng: queried.lng), label: label))
        }
        let dest = promoted.map { (lat: $0.lat, lng: $0.lng) } ?? queried

        // 3수단 병렬. 도보의 ko 전용 게이트는 E16 축3으로 사라졌다 — 서버가 en 문장을 만든다.
        // 언어는 한 번만 읽는다 — 세 수단이 같은 스냅샷을 쓴다는 사실이 코드에 보이게.
        let locale = AppLanguage.dataLocaleValue
        let lang = locale.rawValue
        let service = self.service
        // 대중교통은 경유지가 있으면 호출하지 않는다(ODsay 미지원 — 서버 spec §2.1).
        // "경로 없음"이 아니라 "미지원"이라 별도 상태로 섹션에 사유를 남긴다.
        async let transitSettled = Self.settleTransit(service, include: viaCoord == nil, origin: origin, dest: dest)
        async let walkSettled = Self.settleWalk(service, origin: origin, dest: dest, lang: locale, via: viaCoord)
        async let carSettled = Self.settleCar(service, origin: origin, dest: dest, lang: lang, via: viaCoord)
        let (transit, walk, car) = await (transitSettled, walkSettled, carSettled)
        guard !Task.isCancelled else { return }

        var outcomes: [DirectionsMode: DirectionsModeOutcome] = [
            .transit: transit.map { DirectionsOutcomeClassifier.classify(transit: $0) } ?? .unsupportedWaypoint,
            .car: DirectionsOutcomeClassifier.classify(car: car),
        ]
        // 첫 줄은 현행 분류 그대로(빈 목록 = 경로 없음), 줄 목록은 같은 응답에서만 커밋(스냅샷 —
        // 커버리지 밖 등 중간 return에서 노출되지 않도록 로컬에 들었다가 results와 함께 커밋).
        // 모르는 종류의 줄은 여기서 거른다 — 분류·렌더·착지가 같은 배열을 봐야 "첫 줄"이 하나다
        // (E42 접근성 감사 L1. Kit `walkLines`도 거르지만 화면 계약을 그 구현에 기대지 않는다).
        let known = walk.map { $0.lines.filter { $0.lineKind != nil } }
        outcomes[.walk] = DirectionsOutcomeClassifier.classify(walk: known.map { $0.first?.route })
        let linesCandidate = (try? known.get()) ?? []
        let failedCandidate = (try? walk.get())?.failedLines ?? []

        // 서버 마커 이중 방어 — 위 "cur" 선분기를 통과했어도 place 종단점(검색 선택)이
        // 한국 밖일 수 있다. 한 수단이라도 감지하면 나머지 결과를 버리고 화면 전체를 전환한다.
        if outcomes.values.contains(where: { $0.isOutOfCoverage }) {
            phase = .outOfCoverage
            announce(appLocalized("ios.common.outOfCoverage"), haptic: .attention)
            return
        }

        let built = DirectionsResults(outcomes: outcomes)
        results = built
        resultsCoords = (origin: origin, dest: dest, lang: AppLanguage.dataLocale)
        walkLines = linesCandidate
        walkLinesFailed = failedCandidate
        resultsOriginNeedsStartNotice = usedManualOrigin || (from == .current && staleAt != nil)
        // 경로를 하나도 못 찾았으면 붙이지 않는다 — "찾지 못했습니다. … 찾았습니다."가 되어 앞뒤가
        // 모순된다(위원장 판정 2026-09-23, 단서는 출발지 칸에 남는다).
        resultsStaleNotice = built.successCount > 0 ? staleAt.map {
            appLocalized("directions.staleOriginNotice", staleAgeText(fixedAt: $0, now: Date()))
        } : nil
        promotedDestination = promoted
        phase = .settled(successCount: built.successCount)
        hasQueriedOnce = true
        recordRecentRoute(from: from, to: to, via: via, boardStation: nil, alightStation: nil)
        resultsRevision += 1
        // 완료 통지는 합산 1문장뿐(수단별 개별 통지 금지). 포커스 이동은 뷰가 revision으로.
        // 옛 위치로 찾았으면 같은 통지의 뒷문장으로 밝힌다(출발지 칸에만 있으면 조회 버튼을 누른
        // 사용자는 칸으로 되돌아가야 안다). 한 사건이라 한 통지로 낸다.
        let summary = built.successCount > 0
            ? appLocalized("directions.readySummary", built.successCount)
            : appLocalized("directions.allFailed")
        announce([summary, resultsStaleNotice].compactMap { $0 }.joined(separator: " "),
            haptic: built.successCount > 0 ? .success : .failure)
    }

    /// 여정 조회(E70 §5.2). 결과는 3-state(찾음·경로 없음·조회 실패)이고 완료 통지는 합산 한 문장(기존 창구).
    /// 포커스는 옮기지 않는다 — 조회 완료 시 조회 버튼에 머무는 이 화면의 규칙(위원장 판정 2026-08-02) 그대로다.
    private func performJourney(
        from: DirectionsEndpoint, to: DirectionsEndpoint,
        origin: (lat: Double, lng: Double), dest: (lat: Double, lng: Double), originNeedsStartNotice: Bool,
        staleAt: Date?
    ) async {
        phase = .loading
        let service = self.service
        // 지금 탄 열차(E71)는 승차 쪽 질의에 고른 방향을 싣는다(`boardKind=aboard`). 이름은 역 표시 이름, 좌표는 고른 역이다.
        let board = aboardOrigin.map { a in
            JourneyStationQuery(
                name: journeyStationDisplayName(a.station.label), lat: a.station.lat, lng: a.station.lng, line: a.line, kind: nil,
                aboardDirection: a.direction?.direction)
        } ?? boardStation.map { JourneyStationQuery(name: $0.label, lat: $0.lat, lng: $0.lng, line: $0.line, kind: $0.kind, aboardDirection: nil) }
        let alight = alightStation.map { JourneyStationQuery(name: $0.label, lat: $0.lat, lng: $0.lng, line: $0.line, kind: $0.kind, aboardDirection: nil) }
        let outcome: JourneyQueryOutcome
        do {
            let response = try await withQueryTimeout {
                try await service.journey(
                    originLat: origin.lat, originLng: origin.lng, destLat: dest.lat, destLng: dest.lng,
                    board: board, alight: alight)
            }
            guard !Task.isCancelled else { return }
            switch response {
            case .outOfCoverage:
                phase = .outOfCoverage
                announce(appLocalized("ios.common.outOfCoverage"), haptic: .attention)
                return
            case .result(let result):
                if !result.variants.isEmpty {
                    outcome = .found(result)
                } else if aboardOrigin != nil {
                    outcome = .aboardNoRoute(opposite: result.designatedMissing?.oppositeDirection == true)
                } else {
                    outcome = .noRoute
                }
            }
        } catch {
            guard !Task.isCancelled else { return }
            outcome = .failed
        }
        journeyOutcome = outcome
        journeyVariantIndex = 0
        journeyEgressIndex = 0
        resultsOriginNeedsStartNotice = originNeedsStartNotice
        hasQueriedOnce = true
        resultsRevision += 1
        switch outcome {
        case .found:
            // 옛 위치로 찾았으면 같은 통지·상태 줄의 뒷문장으로 밝힌다(일반 조회와 같은 계약).
            resultsStaleNotice = staleAt.map { appLocalized("directions.staleOriginNotice", staleAgeText(fixedAt: $0, now: Date())) }
            phase = .settled(successCount: 1)
            // 지금 탄 열차 출발은 저장하지 않는다(R11 — 열차 위치는 그때뿐이다).
            if aboardOrigin == nil {
                recordRecentRoute(from: from, to: to, via: nil, boardStation: boardStation, alightStation: alightStation)
            }
            announce([appLocalized("directions.journeyReady"), resultsStaleNotice].compactMap { $0 }.joined(separator: " "),
                                   haptic: .success)
        case .noRoute:
            phase = .settled(successCount: 0)
            announce(appLocalized("route.transit.noRoute"), haptic: .failure)
        case .aboardNoRoute(let opposite):
            phase = .settled(successCount: 0)
            announce(journeyAboardNoRouteText(opposite: opposite), haptic: .failure)
        case .failed:
            phase = .settled(successCount: 0)
            announce(appLocalized("route.transit.error"), haptic: .failure)
        }
    }

    private func coordinate(
        of endpoint: DirectionsEndpoint, current: (lat: Double, lng: Double)?
    ) -> (lat: Double, lng: Double)? {
        switch endpoint {
        case .current: current
        case .place(_, let lat, let lng, _): (lat: lat, lng: lng)
        }
    }

    /// 무통지 조회 표식(§5.3). 다음 runQuery 진입이 매번 다시 정한다 — 수동 조회가
    /// 뒤따르면 자연 복원되고, 진행 중 조회는 하나뿐이라(isInFlight) 혼선이 없다.
    private var silentQuery = false

    /// `haptic`은 기본값 없음 — 호출부가 결과 종류(있음·없음·실패)를 밝히거나 nil(입력 안내처럼 결과가
    /// 아닌 문장)을 적는다. 무통지 조회는 진동도 삼킨다(안내 발화와 경합할 이유가 없는 같은 근거).
    private func announce(_ message: String, haptic: ResultHaptic.Kind?) {
        guard !silentQuery else { return }
        if let haptic { ResultHaptic.fire(haptic) }
        AccessibilityNotification.Announcement(message).post()
    }

    // 수단별 settle 래퍼: 실패를 throw 대신 Result로 뭉쳐 병렬 소비를 단순화(웹 fetchMode 동형).

    /// `include=false`(경유지 조회)면 호출 자체를 생략하고 nil — 호출부가 `.unsupportedWaypoint`로.
    nonisolated private static func settleTransit(
        _ service: RouteService, include: Bool, origin: (lat: Double, lng: Double), dest: (lat: Double, lng: Double)
    ) async -> Result<TransitRouteResult?, any Error>? {
        guard include else { return nil }
        do {
            return .success(try await withQueryTimeout {
                // includeStops: 실시간 안내의 승차·하차 정류소 데이터원(B2 §7) —
                // 시작 시 재조회 없이 브리핑과 같은 경로를 안내한다(§2 경로 동일성).
                try await service.transit(
                    originLat: origin.lat, originLng: origin.lng,
                    destLat: dest.lat, destLng: dest.lng,
                    includeStops: true, lang: AppLanguage.dataLocale)
            })
        } catch { return .failure(error) }
    }

    nonisolated private static func settleWalk(
        _ service: RouteService, origin: (lat: Double, lng: Double), dest: (lat: Double, lng: Double),
        lang: DataLocale, via: (lat: Double, lng: Double)?
    ) async -> Result<WalkRouteLineList, any Error> {
        do {
            return .success(try await withQueryTimeout {
                // 줄 목록(E42·E52, lines=2). 첫 줄 실패는 서버가 502로 던지고(.failure), 나머지 줄
                // 실패는 서버가 그 줄만 빼서 흡수한다(spec §2.1). 빈 목록 = 경로 없음.
                try await service.walkLines(
                    originLat: origin.lat, originLng: origin.lng, destLat: dest.lat, destLng: dest.lng,
                    lang: lang, via: via)
            })
        } catch { return .failure(error) }
    }

    nonisolated private static func settleCar(
        _ service: RouteService, origin: (lat: Double, lng: Double), dest: (lat: Double, lng: Double), lang: String,
        via: (lat: Double, lng: Double)?
    ) async -> Result<CarRouteBriefing, any Error> {
        do {
            return .success(try await withQueryTimeout {
                try await service.car(originLat: origin.lat, originLng: origin.lng, destLat: dest.lat, destLng: dest.lng, lang: lang, via: via, traffic: true)
            })
        } catch { return .failure(error) }
    }
}

/// 길찾기 탭 본체(Task I3, 스펙 §6). 웹 DirectionsView 동형 계약:
/// - 필드는 탭→검색 시트 선택(원자 확정), 스왑은 두 필드 원자 교환.
/// - 조회 버튼은 disabled 금지: 라벨 전환("경로 조회"→"조회 중")+모델 가드(포커스 유지).
/// - 결과는 수단 고정 순서(대중교통→자동차→도보) 섹션, 수단 heading `.isHeader`.
///   수단별 3-state(경로 없음≠오류) + 게이트 404는 섹션 자체 미노출.
/// - 완료 시 단일 Announcement(합산 1문장) + 첫 성공 수단 heading 포커스(0건이면 이동 없음).
struct DirectionsTabView: View {
    @State private var model: DirectionsModel
    @State private var searchTarget: DirectionsFieldTarget?
    @AccessibilityFocusState private var focusedModeHeading: DirectionsMode?
    /// 최근 경로 목록 항목 포커스(⚠ Bool 바인딩 다중 부착 금지 — 항목 정체성 옵셔널
    /// 바인딩이 정본, endpoint 시트 `focusedRecent` 동형).
    @AccessibilityFocusState private var focusedRecentRoute: RecentRoute?
    /// 고정 경로 이동 뒤 커서 유지 재시도(E67).
    @State private var reorderFocusTask: Task<Void, Never>?
    /// 펼침이 **기본값과 다른** 대중교통 경로의 `routeKey`(웹 toggledRoutes 동형).
    /// 새 조회 결과는 다른 경로들이므로 resultsRevision 변화 시 초기화한다.
    /// ⚠ "펼쳐진 것"을 담는 게 아니다 — 추천은 기본 펼침, 대안은 기본 접힘이라
    ///   한 집합으로 둘을 다루려면 이 의미여야 하고, 비우면 각자의 기본 상태가 된다.
    /// ⚠ 배열 인덱스가 아니라 키다. 강등 정렬·재조회로 표시 순서가 바뀌면 인덱스는
    ///   다른 경로를 가리키고, 표시 번호는 축 라벨이 붙은 대안을 건너뛰어 또 다른
    ///   좌표계다. 둘 중 어느 것도 상태 키로 쓰지 않는다(spec §4.2).
    @State private var expandedAlts: Set<String> = []
    /// 도보 첫 줄 펼침 상태(spec §4.4). nil = 자동(문턱 판정), 값 = 사용자 조작 결과.
    /// 새 조회에서만 자동으로 되돌린다.
    @State private var walkExpandedOverride: Bool?
    /// 도보 첫 줄 뒤 줄들의 펼침(E42·E52) — **줄 종류마다 따로** 든다(대중교통 `expandedAlts` 동형).
    /// 한 칸을 공유하면 세 줄 화면에서 둘째·셋째 줄이 함께 열리고 닫혀 VoiceOver가 건드리지 않은 줄을
    /// "펼쳐짐"으로 읽는다(1.19의 결함 — 서버 `lines` 판본 분기의 이유). 기본 접힘, 새 조회에서 원복.
    @State private var walkLaterExpanded: Set<WalkLineKind> = []
    /// 안내 세션은 앱 수명(N1, `GuideSession`) — 이 뷰는 소유하지 않고 빌려 쓴다.
    /// 탭 전환·`.id` 재생성·시트 닫힘이 세션을 끝내지 않는다. 시트는 루트가 띄운다.
    private let session = GuideSession.shared
    private var beacon: BeaconModel { session.beacon }
    private var transitGuide: TransitGuideModel { session.transit }
    /// 필드 라벨의 수동 위치 분기(LocationBarView 동형 관찰 패턴).
    @State private var manualLocationStore = ManualLocationStore.shared
    /// 옛 위치 전이 관찰(칸이 표시줄과 같은 판정을 따라가게, stale-origin 구현 리뷰 M-2).
    @State private var locationService = LocationService.shared
    /// 시트에서 끝점을 확정한 뒤 포커스를 보낼 곳(웹 `focusAfterResolve` 대응).
    /// 실기기 확인(2026-08-02): 시트가 닫히면 VO 커서가 **화면 최상단으로 이탈**한다.
    /// 사용자는 방금 고른 다음 행동 지점(도착지 입력·조회 버튼)까지 다시 스와이프해
    /// 내려가야 한다. 취소로 닫으면 콜백이 안 오므로 nil이고, 그때는 iOS 기본
    /// 복원 동작에 맡긴다(재현되지 않은 것을 손대지 않는다).
    @AccessibilityFocusState private var focusedEndpointField: DirectionsFieldTarget?
    @AccessibilityFocusState private var submitFocused: Bool
    @State private var focusAfterResolve: DirectionsFieldTarget?
    /// 입구 검색(E77)에서 역·정류장을 골라 답을 기다리는 값. 시트가 닫히면 질문이 서고, 답·취소가 비운다.
    @State private var pendingTransfer: PendingTransfer?
    /// 질문 대화상자 표시. 내용은 `pendingTransfer`가 정하고, 답 버튼은 대기를 먼저 비우므로 닫힘 처리가 취소와 답을 가른다.
    @State private var showTransferQuestion = false
    /// 마지막 질문의 내용 — 답으로 대기가 비워진 뒤에도 닫히는 동안 문장이 비지 않게 남긴다.
    @State private var lastTransferAsk: PendingTransfer?
    /// 지금 탄 열차 역을 고른 뒤 커서를 단계 줄(방면·노선 질문 또는 그 자리의 상태 문장)로 보낼 표식(E71).
    @State private var aboardStationPicked = false
    /// 역을 고른 뒤 단계 줄 착지가 끝나기 전 — 그 사이에 방면 조회가 끝나면 착지가 끝날 때 처리한다.
    @State private var aboardLandingPending = false
    /// 착지의 대입이 이미 일어났다(그 뒤 도착한 결과는 커서가 옛 라벨 위에 있다).
    @State private var aboardLandingAssigned = false
    /// 착지 세대. 역을 곧바로 다시 고르면 착지가 겹치는데, 마지막 착지만 위 두 표식을 풀고 보류한 결과를 처리한다.
    @State private var aboardLandingGeneration = 0
    /// 착지 중이나 검색 시트가 떠 있는 동안 도착한 방면 조회 결과의 표식. 값은 들지 않는다 — 처리할 때 모델의 지금 상태를 다시 읽는다.
    @State private var aboardDeferredArrival: AboardDeferredArrival?
    /// 단계 줄 하나만 이 바인딩을 쓴다(상태가 바뀌어도 같은 자리의 한 줄이라 커서가 유지된다).
    @AccessibilityFocusState private var aboardStepFocused: Bool
    /// 추적 시트가 닫힌 뒤 돌아갈 자리. 시트 dismiss가 VO 커서를 화면 최상단으로
    /// 떨어뜨리는 것은 이 저장소에서 실기기로 확인된 사실이다.
    /// 안내 시작 버튼(도보 줄·자동차·대중교통 대안)의 포커스 정체성. ⚠ Bool 바인딩을
    /// 여러 행에 붙이는 함정 회피 — 항목 정체성 옵셔널 바인딩이 정본(repo 규칙).
    /// ⚠ 대안은 `routeKey`로 식별한다(표시 번호·배열 인덱스 둘 다 포커스 키 금지).
    /// ⚠ 도보는 줄 종류로 식별한다(E42 — 배열 인덱스는 새 조회에서 다른 줄을 가리킬 수 있다).
    enum GuideStartButton: Hashable { case walkLine(WalkLineKind), car, transitAlt(String), journey }
    @AccessibilityFocusState private var guideStartFocused: GuideStartButton?
    /// 수단 재조회 결과의 포커스 정체성(E50 §4.3). 찾은 경로는 `routeKey`, 문장은 축으로 식별한다.
    enum RequeryFocus: Hashable { case route(String), notFound(TransitModeAxis) }
    @AccessibilityFocusState private var requeryFocused: RequeryFocus?
    /// 채팅 여정 카드의 [길찾기에서 열기]로 들어온 착지(E70-b2 ④) — 여정 결과 첫머리(`JourneyResultRows`가 붙인다).
    @AccessibilityFocusState private var journeyLandingFocused: Bool
    @State private var requeryLandingTask: Task<Void, Never>?
    /// 시트가 닫힐 때 되돌아갈 시작 버튼(방금 떠나온 자리). 이 탭에서 시작한 적이 없으면 nil(대입 없음).
    @State private var lastGuideStart: GuideStartButton?
    /// 대중교통 브리핑에서 연 역 상세의 push 스택(E45). 로터 커스텀 액션은 값 기반 `NavigationLink`로
    /// 열 수 없어 프로그래매틱 push가 필요하다. 비어 있으면 화면은 종전과 같다.
    @State private var stationPath: [StationDestination] = []

    /// I4 프리필 지점: 장소 상세·검색 결과의 "여기까지/여기부터 길찾기"가 한 끝을 넘긴다(E32).
    init(prefill: DirectionsPrefill? = nil) {
        _model = State(initialValue: DirectionsModel(prefill: prefill))
    }

    var body: some View {
        NavigationStack(path: $stationPath) {
            // 고정 경로 이동 뒤 커서 재착지의 가시화(E67 — 채택한 순서에서 행이 화면 밖으로 뛸 수 있다).
            ScrollViewReader { proxy in
            // 넓고 낮은 창(가로)에서는 앞 칸(출발·도착·조회)과 뒤 칸(최근 경로·결과)으로 나뉜다(E91).
            TwoPaneList {
                Section {
                    // 비-ko 현재 주소 병기(E28): 시각 `… (한글) …`, 낭독은 영문·로마자만(LocationBar 동형).
                    // 옛 위치 문장의 "N분 전"이 멈추지 않게 1분마다 다시 그린다(stale-origin §3).
                    Button { searchTarget = .from } label: {
                        TimelineView(.everyMinute) { context in
                            bilingualLine(visible: fieldText(.from, accessible: false, now: context.date),
                                          accessible: fieldText(.from, accessible: true, now: context.date))
                        }
                    }
                        .accessibilityFocused($focusedEndpointField, equals: .from)
                    // 지금 탄 열차(E71)의 노선·방면 질문은 출발지 칸 바로 아래에 선다. 방면이 정해지면 사라진다.
                    if let aboard = model.aboardOrigin, aboard.direction == nil {
                        aboardStepRows
                    }
                    // 지금 탄 열차는 출발지 전용이라 바꾸기·경유지·역 A 입구가 없다(R12).
                    if model.aboardOrigin == nil {
                        Button(appLocalized("directions.swap")) { model.swap() }
                    }
                    Button { searchTarget = .to } label: {
                        TimelineView(.everyMinute) { context in
                            bilingualLine(visible: fieldText(.to, accessible: false, now: context.date),
                                          accessible: fieldText(.to, accessible: true, now: context.date))
                        }
                    }
                        .accessibilityFocused($focusedEndpointField, equals: .to)
                    // 경유지(N4, 선택 사항) — 도착지와 경로 조회 사이. 확정되면 필드 버튼
                    // (탭=재검색) + 삭제 버튼으로 바뀐다. 삭제는 자기를 누른 버튼을 없애므로
                    // 조회 버튼을 선점한다(헌장 §5). 도착지 확정 후 포커스는 종전대로 조회
                    // 버튼이다(선택 사항이 기본 흐름을 늘리면 안 된다 — 위원장 판정).
                    // 자동차로 갈아탈 역(E70, ko 데이터 로케일 — D2). 경유지와 역은 함께 쓰지 않아(D14) 아무것도
                    // 없을 때만 입구 버튼 하나가 서고(E77 — 검색 시트 하나 + 확인 질문), 정해졌을 때만 그 칸이 생긴다(빈 칸 없음, 판정 28).
                    if !isAboardOrigin, !showsStationFields, let viaName = viaFieldName {
                        Button { searchTarget = .via } label: {
                            bilingualLine(
                                visible: "\(appLocalized("directions.via")), \(viaName.display)",
                                accessible: "\(appLocalized("directions.via")), \(viaName.primary)")
                        }
                            .accessibilityFocused($focusedEndpointField, equals: .via)
                        Button(appLocalized("directions.removeVia")) {
                            submitFocused = true
                            model.clearVia()
                        }
                    } else if !isAboardOrigin, !showsStationFields {
                        if journeyInputEnabled {
                            // 입구 검색(E77): 시트 하나가 경유지와 자동차 환승을 함께 받는다. 역·정류장을 고르면 시트가 닫힌 뒤 질문이 선다.
                            // 취소하면 아무것도 바뀌지 않는다(칸은 확정 때만 생긴다).
                            Button(appLocalized("ios.journey.addMenu")) { searchTarget = .transfer }
                                .accessibilityFocused($focusedEndpointField, equals: .via)
                        } else {
                            Button(appLocalized("directions.addVia")) { searchTarget = .via }
                                .accessibilityFocused($focusedEndpointField, equals: .via)
                        }
                    }
                    if isAboardOrigin {
                        // 역 B(자동차를 탈 역)는 E70 그대로 — 항목이 하나라 메뉴가 아니라 일반 버튼이다(R12). 역 A 칸·지우기 버튼은 없다.
                        if model.alightStation != nil {
                            alightStationRow
                        } else {
                            Button(appLocalized("ios.journey.addAlightStation")) { searchTarget = .alightStation }
                        }
                    } else if showsStationFields {
                        // 채운 칸은 버튼 = 재검색, 밀기 「삭제」(최근 기록 행과 같은 동작 이름 — 로터에도 선다).
                        if model.boardStation != nil {
                            Button { searchTarget = .boardStation } label: {
                                Text(stationFieldText(.boardStation))
                            }
                                .accessibilityFocused($focusedEndpointField, equals: .boardStation)
                                .swipeActions {
                                    Button(appLocalized("recent.delete"), role: .destructive) {
                                        clearStationField(board: true)
                                    }
                                }
                        }
                        if model.alightStation != nil {
                            alightStationRow
                        }
                        // 남은 쪽은 항목 하나라 메뉴가 아니라 일반 버튼이다. 둘 다 정해지면 없다.
                        if model.boardStation == nil {
                            Button(appLocalized("ios.journey.addBoardStation")) { searchTarget = .boardStation }
                        } else if model.alightStation == nil {
                            Button(appLocalized("ios.journey.addAlightStation")) { searchTarget = .alightStation }
                        }
                        // 누르면 칸들과 자기가 사라진다 — 조회 버튼으로 커서를 선점한다(경유지 삭제 동형, 헌장 §5).
                        Button(appLocalized("ios.journey.clearStations")) {
                            submitFocused = true
                            model.clearJourneyStations()
                        }
                    }
                    Button(submitText) { submitJourneyOrQuery() }
                        .accessibilityFocused($submitFocused)
                    // 시각 상태 표시(통지는 모델의 단일 Announcement가 담당, live 복제 아님)
                    if !statusText.isEmpty {
                        Text(statusText)
                            .foregroundStyle(.secondary)
                    }
                    // 나들이 진입점(E51 §8.4, 위원장 판정 2026-09-26): 도착지 없이 조회하면 거절 통지는 그대로 두고
                    // 이 버튼 한 행을 더한다. 도착지 입력을 빠뜨린 실수와 구분되지 않아 자동으로 시작하지 않는다.
                    if model.phase == .needEndpoints, model.from == .current, model.to == nil {
                        Button(appLocalized("ios.outing.start")) { GuideSession.shared.startOuting() }
                    }
                    // "설정 앱에서 …" 안내에는 해결 버튼을 함께(NearbyOverlay 동형).
                    // ⚠ reduced는 설정 열기가 아니라 그 자리 시스템 팝업이다.
                    // openSettingsURLString이 여는 화면에는 정확한 위치 토글이 없다
                    // (위원장 실기기 확인 2026-08-02).
                    if model.phase == .geoDenied {
                        Button(appLocalized("ios.common.openSettings")) { openAppSettings() }
                    }
                    if model.phase == .geoReduced {
                        Button(appLocalized("ios.common.allowPrecise")) {
                            Task { @MainActor in
                                switch await LocationService.shared.requestTemporaryPreciseAccuracy() {
                                case .granted: model.runQuery()
                                case .denied:
                                    AccessibilityNotification.Announcement(appLocalized("ios.common.geoReducedDesc")).post()
                                case .alreadyInFlight: break
                                }
                            }
                        }
                    }
                }
            } trailing: {
                // 최근 경로(스펙 2026-08-10 §1.3): 결과 없는 화면에서만 — 결과 아래 20행은 탐색
                // 방해. 실패 phase에서는 보인다(다른 경로를 고르는 우회로). swipeActions 삭제가
                // VoiceOver 로터로 자동 노출된다(endpoint 시트 동형).
                // 여정을 찾았으면 그 결과가 결과다(E70 — `results`를 쓰지 않는다). 최근 경로가 결과 앞에 끼지 않게.
                if model.results == nil && !model.isBusy && !model.recentRoutes.isEmpty && !model.journeyFound {
                    Section {
                        // 고정 항목은 라벨 접미사 "고정됨"(한 줄 = 한 객체), 고정 토글이
                        // 삭제보다 앞(위원장 지시 2026-08-12) — 로터 커스텀 액션 자동 노출.
                        // 고정이 둘 이상이면 고정 행에 순서 바꾸기 로터 액션(E67).
                        // ⚠ id: \.self 금지 — pinned가 Hashable에 포함되어 토글이 행을
                        // 파괴(포커스 이탈)한다. Identifiable(출발·도착 쌍 키)로 제자리 유지.
                        ForEach(model.recentRoutes) { route in
                            Button { activateRecentRoute(route) } label: {
                                let pin = route.pinned ? appLocalized("recent.pinned") : nil
                                bilingualLine(
                                    visible: joinText(recentRouteLabel(route, accessible: false), pin),
                                    accessible: joinText(recentRouteLabel(route, accessible: true), pin))
                            }
                                .accessibilityFocused($focusedRecentRoute, equals: route)
                                .reorderActions(pinnedMoves(route)) { move in
                                    moveRecentRoute(route, move, reveal: { proxy.scrollTo(route.id) })
                                }
                                .swipeActions {
                                    Button(appLocalized(route.pinned ? "recent.unpin" : "recent.pin")) {
                                        togglePinRecentRoute(route)
                                    }
                                    Button(appLocalized("recent.delete"), role: .destructive) {
                                        deleteRecentRoute(route)
                                    }
                                }
                        }
                        Button(appLocalized("recentRoutes.clearAll")) { clearRecentRoutes() }
                    } header: {
                        Text(appLocalized("recentRoutes.title"))
                            .accessibilityAddTraits(.isHeader)
                    }
                }
                // 실패 상태 + 추적 이중 방어 섹션(B1 §3.1 재편). 수단별 시작 버튼이 각 수단
                // 섹션으로 내려갔으므로, 이 선두 섹션은 ①권한 거부·정밀 꺼짐 같은 시작 실패
                // 상태와 해결 버튼 ②추적 중 중지 이중 방어(시트가 어떤 이유로 뜨지 않아도
                // 중지 수단이 화면에 남는다, 리뷰 C-1)만 맡는다. 종전의 간략 단독 시작 버튼
                // (실험판 전용)은 2.0에서 지웠다 — 간략 안내는 모드가 아니라 세션이 경로를
                // 잃었을 때의 내부 강등뿐이다(E16 축2, spec 2026-08-15 §3.3).
                // 도착지가 "현재 위치"면 무의미하므로 숨긴다(기존 계약).
                if beacon.isTracking
                    || (model.hasQueriedOnce && trackedDestination != nil
                        && !beacon.idleStatusText.isEmpty),
                   let tracked = trackedDestination {
                    Section {
                        if beacon.isTracking {
                            Button(appLocalized("beacon.stop")) { beacon.stopByUser() }
                        }
                        // 가시 상태 1줄. VoiceOver를 끈 사용자에게도 변화가 보여야 한다
                        // (라벨만 바뀌고 화면이 그대로면 심사에서 무반응으로 보인다).
                        // 추적 중 상태는 시트가 보여주므로 여기선 비추적 상태만이다. 권한
                        // 거부·위치 서비스 꺼짐은 시트가 아예 뜨지 않는 경로다.
                        if !beacon.isTracking, !beacon.idleStatusText.isEmpty {
                            distanceText(beacon.idleStatusText).foregroundStyle(.secondary)
                            // 해결 수단이 있는 실패에만 노출. reduced는 그 자리 시스템
                            // 팝업이고, 허용되면 같은 목적지로 즉시 재시작한다.
                            switch beacon.failResolution {
                            case .settings:
                                Button(appLocalized("ios.common.openSettings")) { openAppSettings() }
                            case .precise:
                                Button(appLocalized("ios.common.allowPrecise")) {
                                    Task { @MainActor in
                                        switch await LocationService.shared.requestTemporaryPreciseAccuracy() {
                                        case .granted:
                                            // ⚠ 인자를 여기서 다시 조립하지 않는다(A13).
                                            // 시작 인자는 모델이 들고 있고, 재시작은 그
                                            // 한 벌을 그대로 쓴다 — 여기서 다시 적으면
                                            // 최단 경로가 추천 경로로, 자동차가 도보로
                                            // 조용히 바뀐다.
                                            // 재시작은 세션 소유자를 지난다(A68): 승차 전 도보로 시작했던
                                            // 세션이면 대중교통까지 잇고, 대중교통·여정 진행 중이면 거부
                                            // 통지다(여정은 실패 시트의 [경로 다시 조회]가 같은 일을 한다, E70 §6.3).
                                            session.restartBeacon()
                                        case .denied:
                                            AccessibilityNotification.Announcement(appLocalized("ios.common.geoReducedDesc")).post()
                                        case .alreadyInFlight: break
                                        }
                                    }
                                }
                            case .none:
                                EmptyView()
                            }
                        }
                        // 직선거리 주석은 인라인(시작 전)에 두지 않는다 — 상세 모드로
                        // 열리면 거짓이 되고, 참인 곳(간략 추적 중)은 시트가 보여준다
                        // (위원장 실기기 판정 2026-08-03).
                    } header: {
                        // 무엇을 추적 중인지가 화면에 있어야 한다. 웹은 장소 상세 안이라
                        // 바로 위 heading이 장소명이었지만 길찾기 결과엔 그 맥락이 없다.
                        Text(joinText(appLocalized("beacon.heading"), spokenPlaceName(label: tracked.label, roman: destinationPlaceRoman)))
                            .accessibilityAddTraits(.isHeader)
                    }
                }
                if let outcome = model.journeyOutcome {
                    Section {
                        switch outcome {
                        case .found(let result):
                            JourneyResultRows(
                                result: result, board: model.boardStation, alight: model.alightStation,
                                aboard: model.aboardOrigin != nil,
                                variantIndex: $model.journeyVariantIndex, egressIndex: $model.journeyEgressIndex,
                                destinationName: destinationPlaceName, destinationRoman: destinationPlaceRoman,
                                startFocus: $guideStartFocused, landingFocus: $journeyLandingFocused,
                                onStart: { variant, egress in
                                    guard let tracked = trackedDestination else { return }
                                    lastGuideStart = .journey
                                    announceGuideStartIfManualOrigin()
                                    GuideSession.shared.startJourney(plan: JourneyPlan(
                                        variant: variant, egress: egress, destLabel: tracked.label,
                                        destRoman: destinationPlaceRoman, dest: tracked.dest,
                                        aboard: model.aboardOrigin?.direction.map { TransitAboardStart(direction: $0.direction) }))
                                })
                        // 경로 없음·조회 실패는 위 상태 줄이 말한다(같은 문장을 두 번 그리지 않는다).
                        case .noRoute, .failed, .aboardNoRoute: EmptyView()
                        }
                    }
                }
                if let results = model.results {
                    ForEach(results.displayedModes, id: \.self) { mode in
                        Section {
                            // 수단별 안내 시작 버튼(B1 §3.1) — 수단 heading 착지 후
                            // 첫 스와이프 거리. 게이트가 죽은 버튼을 사전 차단한다.
                            // 라벨은 수단별 짧은 형(위원장 판정 2026-08-06, 공통 라벨
                            // 번복): VO 로터 버튼 목록은 헤딩 문맥 없이 버튼 이름만
                            // 나열해 동일 라벨 3개가 구분 불가다.
                            // ⚠ 도보 시작 버튼은 여기 없다(M3) — 경로가 추천·최단
                            // 복수가 되어 버튼이 경로에 귀속되고, 대중교통과 같은
                            // 이유로 각 행 disclosure 안에 있다(outcomeRows).
                            if mode == .car, carGuideStartable,
                               let tracked = trackedDestination {
                                Button(appLocalized("beacon.guideStartCar")) {
                                    lastGuideStart = .car
                                    announceGuideStartIfManualOrigin()
                                    session.startBeacon(BeaconModel.carRequest(
                                        dest: tracked.dest, label: tracked.label, labelRoman: destinationPlaceRoman,
                                        waypoint: sessionWaypoint))
                                }
                                .accessibilityFocused($guideStartFocused, equals: .car)
                            }
                            // 대중교통 안내 시작 버튼은 여기 없다 — 경로가 복수라
                            // 버튼이 경로에 귀속되어야 하고(라벨이 곧 그 경로 이름),
                            // 아래 목록의 각 disclosure 안에 하나씩 있다. 도보·자동차는
                            // 경로가 하나라 비교 대상이 없어 이 자리가 맞다.
                            outcomeRows(mode, results.outcomes[mode])
                        } header: {
                            Text(headingText(mode))
                                .accessibilityAddTraits(.isHeader)
                                .accessibilityFocused($focusedModeHeading, equals: mode)
                        }
                    }
                }
            }
            .navigationTitle(appLocalized("ios.tab.directions"))
            .navigationBarTitleDisplayMode(.inline)
            .gildongmuTitleMenu()
            // 브리핑 로터가 연 역 상세(E45). push라 뒤로 버튼이 있고(시트 닫기 계약 밖), 길찾기 진입은
            // 숨긴다 — 프리필은 `directionsEpoch`를 올려 이 탭을 **재생성**하므로 조회 결과 전체가
            // 사라지고 그 기제가 방금 push한 상세까지 함께 파괴한다(spec §7).
            .navigationDestination(for: StationDestination.self) { destination in
                PlaceDetailView(
                    place: destination.place, showsDirectionsEntry: false,
                    stationLineHint: destination.lineName)
            }
            .sheet(item: $searchTarget) { target in
                DirectionsEndpointSearchView(target: target, onSelect: { endpoint in
                    model.setEndpoint(endpoint, for: target)  // .via는 setVia로 라우팅
                    // "현재 위치 사용" 선택은 강제 재측위 + 주소 새로고침 트리거(F-B).
                    if endpoint == .current { model.refreshCurrentLocation() }
                    // 확정으로 닫힐 때만 착지점을 예약한다(취소는 콜백이 없다).
                    focusAfterResolve = target
                }, onSelectStation: { station in
                    // 역 칸(E70 §5.1) — 시트가 역이나 정류장만 돌려준다(그 밖이면 시트가 통지하고 닫지 않는다).
                    model.setJourneyStation(station, board: target == .boardStation)
                    focusAfterResolve = target
                }, onSelectAboardStation: journeyInputEnabled ? { station in
                    // 지금 탄 열차(E71) — 출발지 칸이 바뀌고 방면 단계가 선다. 착지는 시트가 닫힌 뒤 단계 줄이다.
                    model.startAboard(station: station)
                    aboardStationPicked = true
                    beginAboardLanding()
                } : nil, onSelectTransfer: { station, mode in
                    // 입구 검색(E77) — 확정하지 않고 대기에 담는다. 질문은 시트가 닫힌 뒤(`onChange(of: searchTarget)`) 선다.
                    pendingTransfer = PendingTransfer(
                        station: station, mode: mode,
                        guess: journeyTransferGuess(
                            placeLat: station.lat, placeLng: station.lng,
                            origin: endpointCoordinate(model.from), dest: endpointCoordinate(model.to)))
                }, stopOrigin: endpointCoordinate(model.from), stopDest: endpointCoordinate(model.to))
            }
            .confirmationDialog(
                transferQuestionText, isPresented: $showTransferQuestion, titleVisibility: .visible
            ) {
                transferQuestionButtons
            }
            .onChange(of: showTransferQuestion) { _, shown in
                // 버튼 동작 없이 닫힌 경로(바깥 탭 등)의 안전망 — 버튼 동작과 닫힘 통지의 순서는 약속되지 않으므로 한 틱 뒤에 본다.
                // 답·취소 버튼은 대기를 먼저 비우므로 여기선 아무것도 하지 않는다.
                guard !shown, let ask = pendingTransfer else { return }
                Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(100))
                    guard pendingTransfer == ask, !showTransferQuestion else { return }
                    cancelTransfer()
                }
            }
            // 안내 시트(비콘·대중교통)는 여기 없다 — 세션이 앱 수명이라 루트
            // `GildongmuApp`이 `.sheet(item:)` 하나로 띄운다(N1 spec §2.2).
            // 안내 화면이 사라지면(중지·잔여 화면 닫기) 시작 버튼으로 돌려보낸다(방금
            // 떠나온 자리). 최소화(띠바)는 화면이 남아 있으므로 대상이 아니다 — 그때는
            // 루트가 띠바에 착지시킨다. 이 탭이 보이지 않으면 대입은 no-op이다.
            .onChange(of: session.hasScreen) { _, has in
                guard !has else { return }
                landBeaconStartFocus()
            }
            // 완료 시 첫 성공 수단 heading으로 1회 포커스(성공 0건이면 nil 대입 = 이동 없음).
            // 조회 완료 시 **포커스를 옮기지 않는다**(위원장 판정 2026-08-02).
            // 종전엔 첫 성공 수단 heading으로 보냈는데, 거리 추적 섹션이 조회 버튼과
            // 수단 섹션 **사이**에 생기면서 그 점프가 섹션을 통째로 건너뛰게 됐다.
            // 조회 버튼에 머물면 다음 스와이프가 상태 → 거리 추적 → 수단 순서로
            // 자연히 이어진다. 완료 자체는 단일 통지(수단 수 합산)가 이미 알린다.
            .onChange(of: model.requeryRevision) { landRequeryFocus() }
            .onChange(of: model.resultsRevision) {
                expandedAlts = []
                // 새 조회 = 새 경로들이라 도보 접힘도 자동 판정으로 되돌린다(spec §4.4).
                walkExpandedOverride = nil
                walkLaterExpanded = []
            }
            // 탭 전환·epoch 재생성 시 진행 조회 폐기(늦은 응답이 초기화 화면을 되채우는 경합 차단).
            // 전경 전용 계약의 구현부. ⚠ 행 수준이 아니라 **화면 수준**이어야 한다 —
            // List는 lazy라 행에 붙이면 도보 안내를 읽으려 스크롤하는 순간 추적이 죽는다.
            // ⚠ 세션은 여기서 끝내지 않는다(N1) — 탭 전환은 안내 중 정상 행동이다.
            // 검색 시트 억제는 시트가 열린 채 탭 트리가 재생성되면 영영 남으므로 해제
            // (설계 리뷰 M4).
            .onDisappear {
                model.cancel()
                beacon.outputSuppressed = false
                transitGuide.outputSuppressed = false
            }
            // 검색 시트가 뜬 동안 톤과 통지를 모두 죽인다. 시트에 받아쓰기가 있고
            // 헌장 §6의 불변식은 "녹음 중 SR 발화 0"인데, polite 통지는 VoiceOver가
            // 실제로 말하는 음성이라 톤보다 전사 오염 위험이 크다. 추적은 유지한다.
            // 두 모델 모두 억제한다(설계 리뷰 C9 — 최소화된 대중교통 안내도 이 탭의
            // 음성 검색 중엔 조용해야 한다).
            .onChange(of: searchTarget) {
                beacon.outputSuppressed = searchTarget != nil
                transitGuide.outputSuppressed = searchTarget != nil
                guard searchTarget == nil else { return }
                if pendingTransfer != nil {
                    presentTransferQuestion()
                    return
                }
                if aboardStationPicked {
                    aboardStationPicked = false
                    focusAfterResolve = nil
                    landAboardStepFocus()
                    return
                }
                settleAboardArrivalAfterSheet()
                guard let resolved = focusAfterResolve else { return }
                focusAfterResolve = nil
                landFocusAfterResolve(from: resolved)
            }
            // 방면 목록이 도착해 단계 줄이 로딩 문장에서 질문으로 바뀌면 커서가 그 줄에 있을 때 다시 읽게 한다(라벨만 바뀌는 변화는 VoiceOver가
            // 낭독하지 않는다). 오는 열차 없음·미커버·실패는 커서가 다른 곳이면 polite 통지 한 번이다.
            .onChange(of: model.aboardDirectionsState) { old, new in
                guard old == .loading, new != .idle, new != .loading else { return }
                handleAboardArrival()
            }
            // 데이터 로케일이 ko 밖으로 바뀌어 여정 입력이 사라지면 지금 탄 열차 출발도 함께 지운다(R11 — 일반 조회로 떨어져 저장되지 않게).
            .onChange(of: journeyInputEnabled) { _, enabled in
                if !enabled { model.clearAboard() }
            }
            // 폼 도착지 변경은 세션을 멈추지 않는다(N1 — 경로 조회는 안내 중에도 허용).
            // 세션이 자기 목적지를 들고 있어 폼이 바뀌어도 옛 목적지 추적 창은 없다.
            // 안내 주도 목적지 변경은 루트 시트가 스토어로 보내고 여기서 폼에 반영한다.
            .onChange(of: GuideFormSyncStore.shared.pending) { _, pending in
                guard pending != nil else { return }
                consumeGuideFormSync()
            }
            .onChange(of: GuideFormSyncStore.shared.pendingWaypoint) { _, pending in
                guard pending != nil else { return }
                consumeGuideFormSync()
            }
            // 이미 허용된 세션이면 진입 시 조용히 현재 위치 주소를 병기(권한 팝업 없음).
            .task {
                consumeGuideFormSync()
                // "여기까지 길찾기" 진입은 도착지 채움 + 즉시 조회가 한 동작(1회 소비 —
                // 탭 재진입엔 돌지 않는다). 폼 동기화 재조회가 먼저 돌았으면 가드가 흡수.
                model.runPrefillQueryIfPending()
                // 채팅 여정 카드의 [길찾기에서 열기](E70-b2 ④): 조회 없이 선 결과의 첫머리로 커서를 옮긴다.
                if model.consumeJourneyCardLandingIfPending() { landJourneyCardFocus() }
                // "여기부터 길찾기"는 조회 대신 착지다(E32). 출발지 확정 뒤 도착지로
                // 보내는 그 경로를 그대로 쓴다 — 지연·검증·1회 재시도가 정본 시퀀스다.
                if model.consumePrefillFocusIfPending() { landFocusAfterResolve(from: .from) }
                model.resumeAboardDirections()
                await model.loadCurrentAddressIfAuthorized()
            }
            // 다른 화면의 측위 성공·실패로 옛 위치가 서거나 풀리면 칸이 따라간다(측위 없이).
            .onChange(of: locationService.staleFix?.fixedAt) { model.syncCurrentFromStore() }
            }
        }
    }

    /// 정류장 이름 검색의 지역 근거(E70-e) — 현재 위치 출발이면 위치 스토어의 마지막 좌표다(없으면 nil).
    private func endpointCoordinate(_ endpoint: DirectionsEndpoint?) -> (lat: Double, lng: Double)? {
        switch endpoint {
        case .place(_, let lat, let lng, _): (lat: lat, lng: lng)
        case .current: LocationService.shared.lastCoordinate
        case nil: nil
        }
    }

    private func recentRouteLabel(_ route: RecentRoute, accessible: Bool) -> String {
        func name(_ side: RecentEndpoint?) -> String {
            guard let side else { return appLocalized("directions.currentLocation") }
            let value = bilingual(side.label, roman: side.labelRoman)
            return accessible ? value.primary : value.display
        }
        let from = name(route.from)
        let to = name(route.to)
        if let journey = recentJourneyLabel(route, from: from, to: to) { return journey }
        if let viaSide = route.via {
            let via = name(viaSide)
            // ko 목적격 조사는 라벨 받침에 따라 갈려 문자열 자원에 박을 수 없다 — 호출부가
            // 붙이고 한글이 아닌 이름은 조사 없이 물러난다(웹 routeItemLabel 동형).
            let viaText = AppLanguage.current == "ko" ? via + (KoreanParticle.object(via) ?? "") : via
            return appLocalized("recentRoutes.itemVia", from, to, viaText)
        }
        return appLocalized("recentRoutes.item", from, to)
    }

    /// 여정 경로의 줄(E70 판정 20) — 「{출발}에서 {도착}까지, {역}역에서 갈아타기」로 같은 출발·도착의 보통 경로와 가른다.
    /// 조건은 활성화(`activateRecentRoute`)가 역을 쓰는 조건과 같다 — 그 밖(앱 언어가 ko가 아님)이면 역을 버리고 보통 조회를
    /// 하므로 줄도 보통 문장이다(여정 문장은 ko에만 있어 다른 언어에선 키 이름이 낭독된다). 역이 없으면 nil.
    private func recentJourneyLabel(_ route: RecentRoute, from: String, to: String) -> String? {
        guard AppLanguage.dataLocale == "ko" else { return nil }
        let sides = [route.boardStation, route.alightStation].compactMap { $0 }
        // 정류장은 원문 그대로 말한다(역 표시 이름 함수로 깎지 않는다).
        func name(_ side: RecentStation) -> String { side.kind == .busStop ? side.label : journeyStationDisplayName(side.label) }
        if sides.contains(where: { $0.kind == .busStop }) {
            if sides.count == 1, let only = sides.first {
                return appLocalized("ios.journey.recentRouteStop", from, to, only.label)
            }
            func place(_ side: RecentStation) -> String {
                side.kind == .busStop ? side.label : appLocalized("ios.journey.stationPlace", name(side))
            }
            if let board = route.boardStation, let alight = route.alightStation {
                return appLocalized("ios.journey.recentRouteBothPlaces", from, to, place(board), place(alight))
            }
        }
        let board = route.boardStation.map(name)
        let alight = route.alightStation.map(name)
        if let board, let alight {
            return appLocalized("ios.journey.recentRouteBoth", from, to, board, alight)
        }
        return (board ?? alight).map { appLocalized("ios.journey.recentRoute", from, to, $0) }
    }

    private func directionsEndpoint(_ side: RecentEndpoint?) -> DirectionsEndpoint {
        side.map { .place(label: $0.label, lat: $0.lat, lng: $0.lng, labelRoman: $0.labelRoman) } ?? .current
    }

    /// 안내 주도 목적지 변경의 폼 동기화(스펙 2026-08-12 §5): 출발지=현재 위치(안내
    /// 세션이 실제로 그렇다 — 재조회 결과의 출발점 의미 일치, 리뷰 M1), 도착지=새
    /// 목적지(최근 목록 기록은 setEndpoint 기존 경로), 무통지 재조회. 같은 목적지
    /// 재선택은 전부 생략한다. 탭이 안 보이는 동안 쌓인 값은 `.task`가 소비한다.
    private func consumeGuideFormSync() {
        let store = GuideFormSyncStore.shared
        var changed = false
        if let endpoint = store.take(), endpoint != model.endpoint(for: .to) {
            if model.endpoint(for: .from) != .current { model.setEndpoint(.current, for: .from) }
            model.setEndpoint(endpoint, for: .to)
            changed = true
        }
        // 안내 주도 경유지 추가·변경(N4)과 삭제(E94h)도 같은 줄 — 폼의 경유지를 세션과 맞추고 무통지 재조회.
        switch store.takeWaypoint() {
        case .set(let via)? where via != model.via:
            model.setVia(via)
            changed = true
        case .cleared(let removed)?:
            if case .place(_, let lat, let lng, _)? = model.via, lat == removed.lat, lng == removed.lng {
                model.clearVia()
                changed = true
            }
        default:
            break
        }
        guard changed else { return }
        model.runQuery(silently: true)
    }

    /// 활성화 = 두 필드 원자 확정 + 즉시 조회(스펙 §1.4). 결과 도착 시 이 섹션이 통째로
    /// 사라지므로 포커스를 먼저 조회 버튼으로 선점한다(헌장 §5 — 제거될 요소에 커서를
    /// 남기지 않는다). setEndpoint 경유라 endpoint 최근 목록 기록도 기존 규칙대로 따라온다.
    private func activateRecentRoute(_ route: RecentRoute) {
        reorderFocusTask?.cancel()
        submitFocused = true
        model.setEndpoint(directionsEndpoint(route.from), for: .from)
        model.setEndpoint(directionsEndpoint(route.to), for: .to)
        // 경유지도 원자 확정의 일부(N4): 있으면 세우고 없으면 지운다 — 이전 질의의
        // 경유지가 최근 경로 활성화에 딸려 가지 않는다.
        if let via = route.via {
            model.setVia(.place(label: via.label, lat: via.lat, lng: via.lng, labelRoman: via.labelRoman))
        } else {
            model.clearVia()
        }
        // 여정(E70 §5.3): 역이 있으면 칸을 채워 조회, 없으면 비운다(이전 질의의 역이 딸려 가지 않는다).
        if AppLanguage.dataLocale == "ko",
           route.boardStation != nil || route.alightStation != nil {
            model.setJourneyStations(board: route.boardStation, alight: route.alightStation)
        } else if model.hasJourneyStations {
            model.clearJourneyStations()
        }
        model.runQuery()
    }

    /// 삭제 포커스: 다음 항목 → 이전 항목 → 목록 소멸 시 조회 버튼(스펙 §1.5,
    /// endpoint 시트의 마이크 행에 대응하는 이 화면의 안정 착지점). 통지는 `.high` —
    /// 이 핸들러가 자기를 누른 버튼(행)을 사라지게 해 포커스가 다른 컨트롤로
    /// 옮겨가는데, 기본 우선순위면 VO가 그 컨트롤 라벨을 낭독하며 통지를 잠식한다
    /// (헌장 §6, BeaconModel.announce 동형).
    private func deleteRecentRoute(_ route: RecentRoute) {
        guard let index = model.recentRoutes.firstIndex(of: route) else { return }
        model.removeRecentRoute(route)
        var deletedMessage = AttributedString(appLocalized("recent.deleted"))
        deletedMessage.accessibilitySpeechAnnouncementPriority = .high
        AccessibilityNotification.Announcement(deletedMessage).post()
        if model.recentRoutes.isEmpty {
            submitFocused = true
            return
        }
        focusedRecentRoute = model.recentRoutes[min(index, model.recentRoutes.count - 1)]
    }

    /// 고정 토글(스펙 2026-08-12 §4): 모델이 화면 자리를 유지한 채 항목만 교체하고,
    /// 포커스를 갱신된 값으로 재확정 — 새 라벨 낭독이 상태 신호(헌장 §5, pinned가
    /// 정체성에 포함되어 같은 값 no-op이 아니다. endpoint 시트 동형).
    private func togglePinRecentRoute(_ route: RecentRoute) {
        let pinned = !route.pinned
        model.setRoutePinned(route, pinned: pinned)
        focusedRecentRoute = RecentRoute(
            from: route.from, to: route.to, via: route.via,
            boardStation: route.boardStation, alightStation: route.alightStation, pinned: pinned)
    }

    /// 고정 행에서 할 수 있는 이동(E67). 기준은 화면의 고정 순서다(spec §2.2, `SearchView` 동형).
    private func pinnedMoves(_ route: RecentRoute) -> [ReorderMove] {
        guard route.pinned else { return [] }
        let pins = model.recentRoutes.filter(\.pinned)
        guard let index = pins.firstIndex(where: { $0.id == route.id }) else { return [] }
        return Reorder.availableMoves(index: index, count: pins.count)
    }

    /// 고정 경로 이동(E67, spec §2.2·§2.3, `SearchView.moveRecent` 동형).
    private func moveRecentRoute(_ route: RecentRoute, _ move: ReorderMove, reveal: @escaping () -> Void) {
        let pins = model.recentRoutes.filter(\.pinned)
        guard let index = pins.firstIndex(where: { $0.id == route.id }) else { return }
        model.reorderPinnedRoutes(Reorder.moved(pins, from: index, move))
        guard let position = model.recentRoutes.firstIndex(where: { $0.id == route.id }) else { return }
        let moved = model.recentRoutes[position]
        announceReorderPosition(position + 1)
        reorderFocusTask?.cancel()
        reorderFocusTask = keepFocusAfterMove(
            reveal: reveal, isLanded: { focusedRecentRoute == moved }, assign: { focusedRecentRoute = moved })
    }

    /// 전체 지우기(고정 보존 — 스펙 2026-08-12 §3). **우선순위는 분기로 가른다**
    /// (위원장 판정 2026-08-16): 목록이 전부 사라질 때만 섹션이 소멸해 포커스가 조회
    /// 버튼으로 옮겨가므로 그때만 `.high`(위 `deleteRecentRoute`와 같은 이유 — 기본
    /// 우선순위면 VO가 새 컨트롤 라벨을 낭독하며 통지를 잠식한다). 고정이 남으면
    /// 섹션·버튼이 그대로라 **포커스 무이동**이고, 잠식할 것이 없으니 끊을 이유도 없다.
    /// ⚠ 종전에는 두 분기 모두 `.high`라 검색 시트(`DirectionsEndpointSearchView`)와
    /// 갈려 있었다 — 판별선은 키가 아니라 **포커스가 움직이는지**다.
    private func clearRecentRoutes() {
        model.clearRecentRoutes()
        let emptied = model.recentRoutes.isEmpty
        let key = emptied ? "recentRoutes.cleared" : "recent.clearedExceptPinned"
        var clearedMessage = AttributedString(appLocalized(key))
        if emptied { clearedMessage.accessibilitySpeechAnnouncementPriority = .high }
        AccessibilityNotification.Announcement(clearedMessage).post()
        if emptied { submitFocused = true }
    }

    /// 역 B 칸(자동차를 탈 역) — 채운 칸은 버튼 = 재검색, 밀기 「삭제」. E70 분기와 지금 탄 열차(E71) 분기가 함께 쓴다.
    private var alightStationRow: some View {
        Button { searchTarget = .alightStation } label: {
            Text(stationFieldText(.alightStation))
        }
            .accessibilityFocused($focusedEndpointField, equals: .alightStation)
            .swipeActions {
                Button(appLocalized("recent.delete"), role: .destructive) {
                    clearStationField(board: false)
                }
            }
    }

    /// 지금 탄 열차 단계 줄(E71): 노선 질문 → 방면 질문 → (3-state 문장). 줄은 상태가 바뀌어도 같은 자리의 한 줄이라 커서가 그대로다.
    @ViewBuilder
    private var aboardStepRows: some View {
        if let text = aboardStepText {
            Text(text)
                .accessibilityFocused($aboardStepFocused)
        }
        switch model.aboardDirectionsState {
        case .lines(let lines):
            ForEach(lines, id: \.self) { line in
                // 누르면 노선 버튼들이 사라진다 — 단계 줄로 커서를 선점한다(헌장 §5).
                Button(line) {
                    aboardStepFocused = true
                    model.chooseAboardLine(line)
                }
            }
        case .loaded(let directions) where !directions.isEmpty:
            ForEach(directions, id: \.self) { direction in
                // 고르면 질문과 버튼들이 사라진다 — 조회 버튼으로 커서를 선점한다(경유지 삭제 동형).
                Button(aboardDirectionRowText(direction)) {
                    submitFocused = true
                    model.chooseAboardDirection(direction)
                }
            }
        case .failed, .loaded:
            // 실패와 오는 열차 없음(위 갈래가 비지 않은 목록을 가져갔다 — 열차는 잠시 뒤 올 수 있다).
            // 누르면 자기가 사라지고 단계 줄이 로딩 문장이 된다 — 단계 줄로 선점한다.
            Button(appLocalized("ios.common.refresh")) {
                aboardStepFocused = true
                model.retryAboardDirections()
            }
        case .idle, .loading, .unavailable:
            EmptyView()
        }
    }

    /// 단계 줄의 문장. 오는 열차 없음·미커버·실패는 질문 자리에 서는 문장이다(spec R3).
    private var aboardStepText: String? {
        switch model.aboardDirectionsState {
        case .idle: nil
        case .loading: appLocalized("ios.journey.aboardDirectionsLoading")
        case .lines: appLocalized("ios.journey.aboardLinePrompt")
        case .loaded(let directions):
            directions.isEmpty ? appLocalized("ios.journey.aboardDirectionsEmpty") : appLocalized("ios.journey.aboardDirectionPrompt")
        case .unavailable: appLocalized("ios.journey.aboardDirectionsUnavailable")
        case .failed: appLocalized("ios.journey.aboardDirectionsFailed")
        }
    }

    /// 방면 버튼 한 줄 = 한 객체: 「{방면}, {종착1}행, {종착2}행」. 종착이 없으면 방면 이름만이다.
    private func aboardDirectionRowText(_ direction: JourneyAboardDirection) -> String {
        guard !direction.terminals.isEmpty else { return direction.name }
        // `joinText`는 가변 인자라 배열을 못 펴므로 같은 쉼표 결합을 직접 한다(가운뎃점 금지).
        let terminals = direction.terminals.map { appLocalized("ios.journey.aboardTerminal", $0) }.joined(separator: ", ")
        return appLocalized("ios.journey.aboardDirectionRow", direction.name, terminals)
    }

    private var isAboardOrigin: Bool { model.aboardOrigin != nil }

    /// 조회 버튼. 지금 탄 열차인데 방면 전이면 조회하지 않고 커서를 지금 서 있는 단계 줄(질문·불러오는 중·실패 문장)로 옮긴다.
    /// 그 줄의 라벨이 곧 알릴 문장이라 별도 통지를 겹치지 않는다(헌장 §5 — 상태는 재포커스한 요소의 라벨로 전한다).
    private func submitJourneyOrQuery() {
        guard model.aboardNeedsDirection else {
            model.runQuery()
            return
        }
        aboardStepFocused = true
    }

    /// 착지·시트 보류 표식. `station`은 보류할 때의 지금 탄 열차 역(처리 때 지워졌거나 바뀌었으면 버린다),
    /// `afterAssignment`는 착지 대입 뒤에 도착했다(커서가 옛 라벨 위에 있었으므로 다시 읽어야 한다).
    private struct AboardDeferredArrival: Equatable {
        let station: RecentStation
        var afterAssignment: Bool
    }

    /// 역을 고른 순간(시트가 닫히기 전) 착지를 예약한다. 새 세대가 앞 착지의 표식 해제·처리를 막고, 앞 역의 보류 결과는 버린다.
    private func beginAboardLanding() {
        aboardLandingGeneration += 1
        aboardLandingPending = true
        aboardLandingAssigned = false
        aboardDeferredArrival = nil
    }

    /// 역 확정 뒤 단계 줄 착지. 시트 dismiss가 끝나며 시스템이 커서를 되돌리므로 늦게 대입하고 1회 재시도한다(`landFocusAfterResolve` 동형).
    /// 재시도했으면 한 번 더 기다려 그 대입이 앉았는지 본다 — 두 대입이 모두 빗나가면 착지 라벨이 읽히지 않았으니 보통 규칙(통지)으로 처리한다.
    private func landAboardStepFocus() {
        let generation = aboardLandingGeneration
        let station = model.aboardOrigin?.station
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(400))
            guard generation == aboardLandingGeneration else { return }
            aboardStepFocused = true
            aboardLandingAssigned = true
            try? await Task.sleep(for: .milliseconds(600))
            guard generation == aboardLandingGeneration else { return }
            let retried = !aboardStepFocused
            if retried {
                aboardStepFocused = true
                aboardDeferredArrival?.afterAssignment = false  // 재시도 대입이 지금 라벨을 읽는다
                try? await Task.sleep(for: .milliseconds(600))
                guard generation == aboardLandingGeneration else { return }
            }
            aboardLandingPending = false
            aboardLandingAssigned = false
            // 착지 사이에 다른 칸 시트가 열렸으면 그 시트가 닫힐 때 처리한다(받아쓰기 중 발화 0).
            guard searchTarget == nil else { return }
            guard let deferred = aboardDeferredArrival else { return }
            aboardDeferredArrival = nil
            guard deferred.station == station, model.aboardOrigin?.station == station else { return }
            // 대입 전 도착은 착지 라벨이 새 문장으로 읽었으니 다시 읽지 않는다(진동만). 대입 뒤 도착은 다시 읽는다.
            settleAboardArrival(rereadIfFocused: deferred.afterAssignment)
        }
    }

    /// 방면 조회가 끝났을 때(로딩 → 확정). 착지 중이면 착지가 끝날 때, 검색 시트가 떠 있으면(받아쓰기 — 헌장 §6 녹음 중 발화 0)
    /// 시트가 닫힐 때 처리하도록 표식만 남긴다. 아니면 지금 처리한다.
    private func handleAboardArrival() {
        guard let station = model.aboardOrigin?.station else { return }
        if aboardLandingPending {
            aboardDeferredArrival = AboardDeferredArrival(station: station, afterAssignment: aboardLandingAssigned)
            return
        }
        if searchTarget != nil {
            aboardDeferredArrival = AboardDeferredArrival(station: station, afterAssignment: false)
            return
        }
        aboardDeferredArrival = nil
        settleAboardArrival(rereadIfFocused: true)
    }

    /// 시트가 닫힌 뒤 보류한 결과를 처리한다. 닫힌 자리의 착지(`landFocusAfterResolve`, 400ms + 600ms 재시도)가 끝난 뒤라야
    /// 통지가 착지 낭독에 묻히지 않는다 — 재시도 대입과 같은 시점에 겹치지 않게 1500ms. 그 사이 시트가 다시 열렸거나 새 결과·새 착지가 표식을 가져갔으면 그쪽이 처리한다.
    private func settleAboardArrivalAfterSheet() {
        guard let deferred = aboardDeferredArrival, !aboardLandingPending else { return }
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(1500))
            guard searchTarget == nil, !aboardLandingPending, aboardDeferredArrival == deferred else { return }
            aboardDeferredArrival = nil
            guard model.aboardOrigin?.station == deferred.station else { return }
            settleAboardArrival(rereadIfFocused: true)
        }
    }

    /// 지금 상태를 보통 규칙으로 처리한다. 노선·방면 질문은 통지하지 않는다(다음 스와이프가 목록이다). 질문 자리에 문장이 서는 세 갈래
    /// (미커버·오는 열차 없음·실패)는 진동 한 번(문장이 나가는 조건 = 진동이 나가는 조건)이고, 커서가 그 줄에 있으면 그 줄이 말하며
    /// (`rereadIfFocused`면 다시 읽기), 커서가 다른 곳이면 polite 통지 한 번이다.
    private func settleAboardArrival(rereadIfFocused: Bool) {
        let state = model.aboardDirectionsState
        guard state != .idle, state != .loading else { return }
        let sentence: (String, ResultHaptic.Kind)?
        switch state {
        case .unavailable: sentence = (appLocalized("ios.journey.aboardDirectionsUnavailable"), .attention)
        case .failed: sentence = (appLocalized("ios.journey.aboardDirectionsFailed"), .failure)
        case .loaded(let directions) where directions.isEmpty:
            sentence = (appLocalized("ios.journey.aboardDirectionsEmpty"), .attention)
        case .idle, .loading, .lines, .loaded: sentence = nil
        }
        if aboardStepFocused {
            if rereadIfFocused { rereadAboardStep() }
            if let sentence { ResultHaptic.fire(sentence.1) }
        } else if let sentence {
            ResultHaptic.fire(sentence.1)
            AccessibilityNotification.Announcement(sentence.0).post()
        }
    }

    /// 같은 줄의 라벨이 바뀐 것을 다시 읽게 한다(포커스를 놓았다 잡는다).
    private func rereadAboardStep() {
        aboardStepFocused = false
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(150))
            aboardStepFocused = true
        }
    }

    /// 입구 검색의 질문이 설 차례 — 시트 dismiss 애니메이션이 끝난 뒤여야 같은 계층에서 대화상자가 뜬다(`landFocusAfterResolve`와 같은
    /// 시간차 근거).
    private func presentTransferQuestion() {
        guard let ask = pendingTransfer else { return }
        lastTransferAsk = ask
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(450))
            guard pendingTransfer == ask else { return }
            // 그 사이 다른 칸의 시트가 열렸으면 질문을 버린다 — 대기가 남으면 이후 시트 닫힘의 커서 착지를 가로챈다.
            guard searchTarget == nil else {
                pendingTransfer = nil
                return
            }
            showTransferQuestion = true
        }
    }

    /// 질문을 답 없이 닫았다 — 아무것도 바꾸지 않고 입구 버튼으로 돌아간다(E77 판정 5). 대기가 이미 비었으면 무동작(멱등).
    private func cancelTransfer() {
        guard pendingTransfer != nil else { return }
        pendingTransfer = nil
        landFocus(on: .via)
    }

    /// 칸 하나로 지연 착지(지연 → 대입 → 검증 → 1회 재시도) — 시트가 아니라 대화상자가 닫힌 뒤에도 시스템이 커서를 되돌리므로 같은 패턴이다.
    private func landFocus(on target: DirectionsFieldTarget) {
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(400))
            focusedEndpointField = target
            try? await Task.sleep(for: .milliseconds(600))
            guard focusedEndpointField != target else { return }
            focusedEndpointField = target
        }
    }

    private func answerTransfer(_ ask: PendingTransfer, board: Bool?) {
        pendingTransfer = nil
        if let board {
            model.setJourneyStation(ask.station, board: board)
            landFocusAfterResolve(from: board ? .boardStation : .alightStation)
        } else {
            model.setVia(.place(label: ask.station.label, lat: ask.station.lat, lng: ask.station.lng, labelRoman: nil))
            landFocus(on: .via)
        }
    }

    private func transferPlaceName(_ ask: PendingTransfer) -> String {
        ask.station.kind == .busStop
            ? appLocalized("ios.journey.stopPlace", ask.station.label)
            : appLocalized("ios.journey.stationPlace", journeyStationDisplayName(ask.station.label))
    }

    /// 질문 문장(짐작 쪽). 키는 호출마다 리터럴이다(카탈로그 키 린터가 보간 키를 참조로 세지 못한다).
    private var transferQuestionText: String {
        guard let ask = pendingTransfer ?? lastTransferAsk else { return "" }
        let place = transferPlaceName(ask)
        switch (ask.guess, ask.mode) {
        case (.alight, .subway): return appLocalized("ios.journey.askAlightSubway", place)
        case (.alight, .rail): return appLocalized("ios.journey.askAlightRail", place)
        case (.alight, .bus): return appLocalized("ios.journey.askAlightBus", place)
        case (.board, .subway): return appLocalized("ios.journey.askBoardSubway", place)
        case (.board, .rail): return appLocalized("ios.journey.askBoardRail", place)
        case (.board, .bus): return appLocalized("ios.journey.askBoardBus", place)
        }
    }

    /// 버튼 순서: 짐작이 첫 버튼, 그다음 반대편, 마지막이 경유만(spec §2.3). 닫기는 취소 역할 버튼 「닫기」(웹과 같은 말, 앱 선례 `actions.close`)가 맡는다.
    @ViewBuilder
    private var transferQuestionButtons: some View {
        if let ask = pendingTransfer ?? lastTransferAsk {
            let place = transferPlaceName(ask)
            if ask.guess == .alight {
                Button(appLocalized("ios.journey.answerYesAlight", place)) { answerTransfer(ask, board: false) }
                Button(transferNoBoardText(ask, place)) { answerTransfer(ask, board: true) }
            } else {
                Button(transferYesBoardText(ask, place)) { answerTransfer(ask, board: true) }
                Button(transferNoAlightText(ask, place)) { answerTransfer(ask, board: false) }
            }
            Button(appLocalized("ios.journey.answerViaOnly")) { answerTransfer(ask, board: nil) }
            Button(appLocalized("actions.close"), role: .cancel) { cancelTransfer() }
        }
    }

    private func transferYesBoardText(_ ask: PendingTransfer, _ place: String) -> String {
        switch ask.mode {
        case .subway: appLocalized("ios.journey.answerYesBoardSubway", place)
        case .rail: appLocalized("ios.journey.answerYesBoardRail", place)
        case .bus: appLocalized("ios.journey.answerYesBoardBus", place)
        }
    }

    private func transferNoBoardText(_ ask: PendingTransfer, _ place: String) -> String {
        switch ask.mode {
        case .subway: appLocalized("ios.journey.answerNoBoardSubway", place)
        case .rail: appLocalized("ios.journey.answerNoBoardRail", place)
        case .bus: appLocalized("ios.journey.answerNoBoardBus", place)
        }
    }

    private func transferNoAlightText(_ ask: PendingTransfer, _ place: String) -> String {
        switch ask.mode {
        case .subway: appLocalized("ios.journey.answerNoAlightSubway", place)
        case .rail: appLocalized("ios.journey.answerNoAlightRail", place)
        case .bus: appLocalized("ios.journey.answerNoAlightBus", place)
        }
    }

    /// 채팅 여정 카드에서 넘어온 결과의 첫머리 착지(E70-b2 ④). 탭 전환이 끝나며 시스템이 커서를 탭 첫 요소로 되돌리므로 늦게 대입하고
    /// 1회 재시도한다(아래 `landFocusAfterResolve`와 같은 패턴).
    private func landJourneyCardFocus() {
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(400))
            journeyLandingFocused = true
            try? await Task.sleep(for: .milliseconds(600))
            guard !journeyLandingFocused else { return }
            journeyLandingFocused = true
        }
    }

    /// 웹 `focusAfterResolve` 계약의 iOS 판: 출발지를 고르면 도착지 입력으로,
    /// 도착지·경유지를 고르면 조회 버튼으로 보낸다(셋 다 "다음에 할 일"이다). 갈아탈 역은 새로 생긴 그 칸으로 보낸다(E70).
    ///
    /// 지연·재시도는 채팅(`ChatConversationView`)의 검증된 패턴을 따른다. 시트 dismiss
    /// 애니메이션이 끝나며 시스템이 포커스를 되돌리므로, 그보다 늦게 대입해야 이긴다.
    private func landFocusAfterResolve(from target: DirectionsFieldTarget) {
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(400))
            applyResolvedFocus(target)
            try? await Task.sleep(for: .milliseconds(600))
            // 먹지 않았으면 1회만 재시도(무한 재대입은 커서를 붙잡아 되레 방해가 된다).
            let landed = switch target {
            case .from: focusedEndpointField == .to
            case .boardStation, .alightStation: focusedEndpointField == target
            default: submitFocused
            }
            guard !landed else { return }
            applyResolvedFocus(target)
        }
    }

    /// 대중교통 완료 → 남은 도보 안내(A안, §14.2 피드백 #6). 시트 dismiss 애니메이션이
    /// 끝난 뒤 비콘을 열어야 한다 — 같은 계층의 두 시트는 동시 presentation이 안 되므로
    /// 전환 지연이 필수(landFocusAfterResolve와 같은 근거의 시간차). 도보 경로 실패는
    /// BeaconModel의 fallbackToBrief가 흡수한다(추가 게이트 불필요 — 이 핸드오프는
    /// 대중교통 세션 안에서만 호출되고 그 세션은 대중교통 시작 게이트
    /// `altTransitGuideStartable` 안에서만 생긴다, spec 2026-08-15 §3.2).
    /// ⚠ 지연 발화는 실제 부수효과(GPS 추적 시작)라 no-op 대입류와 달리 취소가
    /// 필수다 — 지연 창에 화면을 떠나면 보이지 않는 곳에서 좀비 세션이 시작된다
    /// (독립 리뷰 MAJOR). onDisappear가 이 Task를 취소한다.
    /// 추적 시트가 닫힌 뒤 시작 버튼 착지. 지연·검증·1회 재시도는 위
    /// `landFocusAfterResolve`와 같은 패턴이다(시트 dismiss 애니메이션이 끝나며
    /// 시스템이 커서를 최상단으로 되돌리므로 그보다 늦게 대입해야 이긴다).
    ///
    /// 다른 탭에서 세션이 끝나도 불리지만, 보이지 않는 뷰에 대한 대입은 no-op이라
    /// 따로 가르지 않는다.
    private func landBeaconStartFocus() {
        // 도보 시작 버튼이 줄 disclosure 안에 있어(M3·E42), 접힌 줄 안의 버튼은
        // AX 트리에 없어 대입이 조용히 되돌려진다(오프스크린 컬링과 같은 기제) —
        // 대입 전에 소유 줄을 강제 펼친다(a11y 감사 HIGH 2026-08-12). 그 줄이 새 조회에서
        // 사라졌으면(둘째 줄 실패 흡수·스냅샷 교체) 항상 존재하는 첫 줄 버튼으로 폴백한다.
        // transitAlt는 종전 동작 유지(M3 비범위 — 대안 행 접힘은 기존 계약).
        guard var target = lastGuideStart else { return }
        if case .walkLine(let kind) = target {
            let kinds = model.walkLines.compactMap(\.lineKind)
            if let index = kinds.firstIndex(of: kind), index > 0 {
                walkLaterExpanded.insert(kind)
            } else if let first = kinds.first {
                target = .walkLine(first)
                walkExpandedOverride = true
            }
        }
        let landTarget = target
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(400))
            guideStartFocused = landTarget
            try? await Task.sleep(for: .milliseconds(600))
            guard guideStartFocused != landTarget else { return }
            guideStartFocused = landTarget
        }
    }

    /// 수단별 안내 시작 게이트(B1 §3.1). 도보 = 경로 성공(E16 축3으로 ko 조건이 사라졌다 —
    /// 서버가 Tmap 구조화 필드에서 en 문장을 만든다), 자동차 = 경로 성공 ∧ ko ∧ provider tmap
    /// (카카오 폴백은 기하 미지원 — 누르자마자 강등되는 죽은 버튼을 판별자가 사전 차단).
    private var walkGuideStartable: Bool {
        guard let results = model.results,
              case .walk = results.outcomes[.walk] else { return false }
        return true
    }

    private var carGuideStartable: Bool {
        guard let results = model.results, case let .car(briefing) = results.outcomes[.car] else { return false }
        // 판정은 Kit 한 곳이다 — 채팅 경로 카드의 자동차 버튼(E83 R10)과 같은 조건.
        return canStartCarGuide(dataLocale: AppLanguage.dataLocale, provider: briefing.provider)
    }

    /// 대중교통 시작 게이트(B2 §3.1): 탑승 leg ≥ 1(도보 전용 제외)을 경로 단위로 판정한다 —
    /// 추천·대안 모두 이 게이트를 지난다. 추적 불가 leg는 게이트 축이 아니라 세션 안의 정직
    /// 상태다. en은 2026-09-01 해제(E27 잔여 ① — 서버가 영문 조각을 싣고 표시 계층이 줄 단위로
    /// 고른다), 실험 봉인은 2026-10-01 2.0에서 졸업했다.
    private func altTransitGuideStartable(_ route: TransitRoute) -> Bool {
        transitGuideStartable(route)
    }

    /// 안내 시작의 직접 응답: 이 결과가 수동 위치에서 계산됐다면(`resultsUsedManualOrigin`,
    /// 웹 originSource 미러 — 조회 뒤 수동 위치를 껐다 켰다 해도 화면의 경로가 어디서
    /// 계산됐는지는 바뀌지 않는다) "현재 위치에서 시작한다"를 그
    /// 순간에만 말한다(spec 2026-08-09 §4 "안내 시작 통지"). BeaconModel은 여전히
    /// 실좌표만 쓰므로(소스 가드) 차단이 아니라 고지다.
    ///
    /// 결과 화면 상시 정적 텍스트였던 종전 자리를 폐기한 이유(위원장 판정 2026-08-17):
    /// 그 정보로 갈리는 행동은 안내 시작뿐이라, 안내를 시작하지 않는 사용자(실내에서
    /// 미리 경로만 듣는 수동 위치의 주 용도)에겐 매 조회마다 지나가야 하는 잡음이었다.
    ///
    /// `.high`인 이유: 시작 즉시 추적 시트가 떠 포커스가 그리로 옮겨가고, 기본 우선순위
    /// 통지는 그 착지 낭독에 잠식돼 무발화된다(CLAUDE.md "iOS 통지 우선순위" 판별선 —
    /// 이 문장은 착지 라벨로 대체될 수 없다). 대중교통→도보 핸드오프(`GuideSession.acceptWalkHandoff`)는
    /// 대상이 아니다 — 사용자 활성화가 아니고 그 세션은 이미 실좌표 위에서 돌고 있었다.
    ///
    /// ⚠ `beacon.toggle`은 추적 중이면 **정지**다(간략 폴백 버튼은 두 얼굴 — 추적 중엔
    /// 라벨이 "중지"). 정지하는데 "시작합니다"는 오낭독이라 시작 경로에서만 말한다
    /// (리뷰 검출). 가드를 호출부가 아니라 여기 두는 이유: 호출부 넷이 각자 검사하면
    /// 하나가 빠진다.
    private func announceGuideStartIfManualOrigin() {
        guard !beacon.isTracking, model.resultsOriginNeedsStartNotice else { return }
        var message = AttributedString(appLocalized("manualLocation.guideStartsFromCurrent"))
        message.accessibilitySpeechAnnouncementPriority = .high
        AccessibilityNotification.Announcement(message).post()
    }

    private func applyResolvedFocus(_ target: DirectionsFieldTarget) {
        if target == .from {
            focusedEndpointField = .to
        } else if target == .boardStation || target == .alightStation {
            // 역이 정해지면 그 칸이 새로 생긴다(빈 칸 없음) — 메뉴·추가 버튼은 사라졌으니 새 칸에 착지한다.
            focusedEndpointField = target
        } else {
            focusedEndpointField = nil
            submitFocused = true
        }
    }

    /// 거리 추적 대상. 도착지가 좌표를 가진 장소일 때만 성립한다
    /// ("현재 위치"가 목적지면 자기까지의 거리라 무의미).
    /// ⚠ **승격본(A11)이 있으면 그쪽이 목적지다.** 입력 필드는 사용자가 고른 원명을
    /// 유지하고(최근 경로·URL도 원명), 안내·경로 층만 승격본을 쓴다 — 그 비대칭이
    /// 의도이며, 결과 이름(승격본) 자체가 차이의 유일한 표시다(spec §4·N1. 별도 고지
    /// 문장은 2026-08-18 폐기).
    private var trackedDestination: (label: String, dest: BeaconDest)? {
        if let promoted = model.promotedDestination {
            return (promoted.label, BeaconDest(lat: promoted.lat, lng: promoted.lng))
        }
        guard case .place(let label, let lat, let lng, _) = model.endpoint(for: .to) else { return nil }
        return (label, BeaconDest(lat: lat, lng: lng))
    }

    /// 안내 세션에 넘길 경유지(N4) — 폼의 경유지 그대로(경로 조회와 같은 좌표·라벨).
    /// 안내 시작 버튼 4곳이 전부 이 값을 쓴다(한 곳이 빠지면 경유지 없는 안내가 조용히
    /// 시작된다 — `StartRequest.waypoint`에 기본값이 없는 이유).
    private var sessionWaypoint: BeaconModel.Waypoint? {
        guard case .place(let label, let lat, let lng, let roman) = model.via else { return nil }
        return BeaconModel.Waypoint(dest: BeaconDest(lat: lat, lng: lng), label: label, labelRoman: roman)
    }

    /// 마지막 도보 구간이 가리킬 목적지 이름(spec §4.3). "현재 위치"는 좌표이지
    /// 장소 이름이 아니라 nil이고, 그때 표시 계층이 "목적지까지"라는 구간 의미로
    /// 떨어진다(이름 부재와 구간 의미 부재는 다른 층이다).
    private var destinationPlaceName: String? {
        if let promoted = model.promotedDestination { return promoted.label }
        guard case .place(let label, _, _, _) = model.endpoint(for: .to) else { return nil }
        return label
    }

    /// 위 목적지 이름의 라틴 표기(E28 `labelRoman`) — en 브리핑의 마지막 도보 줄이 싣는다(A52).
    /// 승격본(A11)은 ko 데이터 로케일에서만 서므로 영어 줄을 만들 일이 없어 nil이다.
    private var destinationPlaceRoman: String? {
        guard model.promotedDestination == nil,
              case .place(_, _, _, let roman) = model.endpoint(for: .to) else { return nil }
        return roman
    }

    /// 갈아탈 역 입력이 서는 조건(E70 ko 데이터 로케일 — D2, 조회가 여정으로 가는 조건과 같다).
    private var journeyInputEnabled: Bool {
        AppLanguage.dataLocale == "ko"
    }

    /// 역 칸이 보이는가 — 칸은 역이 정해졌을 때만 있다(빈 칸 없음). 이때 경유지 행·입력 메뉴는 없다(D14).
    private var showsStationFields: Bool { journeyInputEnabled && model.hasJourneyStations }

    /// 역 칸 한 줄 = 한 객체(E70): "칸 이름, 역 이름". 칸은 역이 정해졌을 때만 그려진다.
    private func stationFieldText(_ target: DirectionsFieldTarget) -> String {
        // 키는 호출마다 리터럴로 쓴다 — 삼항을 호출 안에 넣으면 카탈로그 키 린터가 참조로 세지 못한다.
        // 채운 칸 이름은 종류별(역/정류장, E77 §3.3) — 칸은 값이 정해졌을 때만 그려진다.
        if target == .boardStation {
            let name = model.boardStation?.kind == .busStop
                ? appLocalized("ios.journey.boardFieldStop") : appLocalized("ios.journey.boardFieldStation")
            return joinText(name, model.boardStation?.label)
        }
        let name = model.alightStation?.kind == .busStop
            ? appLocalized("ios.journey.alightFieldStop") : appLocalized("ios.journey.alightFieldStation")
        return joinText(name, model.alightStation?.label)
    }

    /// 역 칸 비우기(밀기 「삭제」). 비운 칸은 사라지므로 커서를 남는 요소로 선점한다(헌장 §5): 다른 칸이 남으면 그 칸,
    /// 둘 다 비면 조회 버튼.
    private func clearStationField(board: Bool) {
        let remaining: DirectionsFieldTarget? = board
            ? (model.alightStation != nil ? .alightStation : nil)
            : (model.boardStation != nil ? .boardStation : nil)
        if let remaining {
            focusedEndpointField = remaining
        } else {
            submitFocused = true
        }
        model.clearJourneyStation(board: board)
    }

    /// 필드 한 줄 = 한 객체: "출발지, 현재 위치"처럼 라벨+값 단일 텍스트(쉼표 결합).
    /// 미확정 필드는 검색 유도 라벨이 곧 버튼 이름.
    /// `accessible`은 병기 변종이다(E28): false=시각 `Roman (한글)`, true=낭독(괄호 없이). 한글 원문만이면 둘이 같다.
    private func fieldText(_ target: DirectionsFieldTarget, accessible: Bool, now: Date) -> String {
        let label = target == .from ? appLocalized("directions.from") : appLocalized("directions.to")  // via는 위 폼 인라인
        // 지금 탄 열차(E71): 「출발지, 지금 탄 열차, {역 장소 이름}」, 방면이 정해지면 「…, {방면}」. 한 줄 = 한 객체.
        if target == .from, let aboard = model.aboardOrigin {
            let value = aboard.direction.map { appLocalized("ios.journey.aboardFieldDirection", aboard.station.label, $0.name) }
                ?? appLocalized("ios.journey.aboardField", aboard.station.label)
            return joinText(label, value)
        }
        switch model.endpoint(for: target) {
        case .current:
            return "\(label), \(currentLocationText(accessible: accessible, now: now))"
        case .place(let name, _, _, let roman):
            // 확정 필드도 후보 목록과 같은 이름으로 들려야 한다(a11y 감사 2026-09-02 — 후보는 로마자,
            // 필드는 한글이면 같은 곳이라는 근거가 SR 사용자에게 없다). 결과 행·세션 요청의 라벨은
            // 원명 그대로다(조인·안내 문구 계약, `viaLabel`·`trackedDestination`).
            let bilingualName = bilingual(name, roman: roman)
            return "\(label), \(accessible ? bilingualName.primary : bilingualName.display)"
        case nil:
            return target == .from ? appLocalized("directions.searchFrom") : appLocalized("directions.searchTo")
        }
    }

    /// 경유지 필드의 병기 이름(E28) — 위 `fieldText`의 `.place` 분기와 같은 계약. `model.viaLabel`은 원명.
    private var viaFieldName: BilingualName? {
        guard case .place(let label, _, _, let roman) = model.via else { return nil }
        return bilingual(label, roman: roman)
    }

    /// 현재 위치 값 텍스트(F-B): 수동 위치가 켜져 있으면 그 라벨(표시줄과 **같은 훅**을
    /// 써 검증 가능/불가 판정선이 갈리지 않게 한다 — 3-state 정직성), 그 외 재측위 중 →
    /// 진행 라벨, 주소 확보 → 주소 병기, 기본 "현재 위치". 한 줄 = 한 객체(필드
    /// 버튼 단일 텍스트에 흡수). 주소는 비-ko에서 영문·로마자 병기(E28, `LocationBarView` 동형).
    private func currentLocationText(accessible: Bool, now: Date) -> String {
        if let manual = manualLocationLabel(manualLocationStore, accessible: accessible) { return manual }
        if model.isRefreshingCurrent { return appLocalized("directions.refreshingCurrent") }
        // 옛 위치(stale-origin): 표시줄과 같은 문장 함수 — 판정선이 갈리면 화면으로 확인 불가.
        if let staleAt = model.currentStaleAt {
            // 권한을 거두면(스토어의 옛 위치가 사라지면) 옛 위치도 옛 주소도 말하지 않는다 — "없음"은
            // 주소 없는 "현재 위치"다(웹과 같음, 재리뷰 N-1). 새 좌표로 풀린 경우는 `syncCurrentFromStore`가
            // 표식을 내리고 새 주소를 받는다. 권한 축은 관찰되는 미러를 읽어 회수 즉시 다시 그린다.
            _ = (locationService.observedAuthorization, locationService.observedAccuracy)
            guard locationService.staleFix != nil else { return appLocalized("directions.currentLocation") }
            let name = model.currentAddress.map { bilingual($0, en: model.currentAddressEnglish, roman: nil) }
            return staleLocationText(address: accessible ? name?.primary : name?.display, fixedAt: staleAt, now: now)
        }
        if let address = model.currentAddress {
            let name = bilingual(address, en: model.currentAddressEnglish, roman: nil)
            return appLocalized("directions.currentLocationNear", accessible ? name.primary : name.display)
        }
        return appLocalized("directions.currentLocation")
    }

    /// 진행 중 라벨 전환이 상태 신호(채팅 보내기 버튼 관례, disabled 금지).
    private var submitText: String {
        model.isBusy ? appLocalized("ios.directions.searching") : appLocalized("directions.submit")
    }

    private var statusText: String {
        switch model.phase {
        case .idle: ""
        case .needEndpoints: appLocalized("directions.needEndpoints")
        case .locating: appLocalized("directions.locating")
        case .loading: appLocalized("directions.loading")
        case .geoDenied: appLocalized("ios.common.geoDeniedDesc")
        case .geoReduced: appLocalized("ios.common.geoReducedDesc")
        case .geoError: appLocalized("directions.geoError")
        case .outOfCoverage: appLocalized("ios.common.outOfCoverage")
        case .settled where model.journeyOutcome == .noRoute: appLocalized("route.transit.noRoute")
        case .settled where model.journeyOutcome == .failed: appLocalized("route.transit.error")
        case .settled where model.journeyAboardNoRoute != nil:
            journeyAboardNoRouteText(opposite: model.journeyAboardNoRoute == true)
        case .settled where model.journeyFound:
            [appLocalized("directions.journeyReady"), model.resultsStaleNotice].compactMap { $0 }.joined(separator: " ")
        case .settled(let count):
            [count > 0 ? appLocalized("directions.readySummary", count) : appLocalized("directions.allFailed"),
             model.resultsStaleNotice].compactMap { $0 }.joined(separator: " ")
        }
    }

    private func headingText(_ mode: DirectionsMode) -> String {
        switch mode {
        case .transit: appLocalized("route.public")
        case .walk: appLocalized("route.pedestrian.heading")
        case .car: appLocalized("route.car")
        }
    }

    private func errorText(_ mode: DirectionsMode) -> String {
        switch mode {
        case .transit: appLocalized("route.transit.error")
        case .walk: appLocalized("route.pedestrian.error")
        case .car: appLocalized("route.briefing.error")
        }
    }

    /// car는 경로 없음 상태가 없어(브리핑 직접 응답, empty 미생성) 도달하지 않는다.
    private func noRouteText(_ mode: DirectionsMode) -> String {
        switch mode {
        case .transit: appLocalized("route.transit.noRoute")
        case .walk, .car: appLocalized("route.pedestrian.noRoute")
        }
    }

    /// 재조회 한 축의 행들(E50 §4.3). 문구 키는 린터가 보도록 리터럴로 둔다.
    @ViewBuilder
    private func requeryRows(_ axis: TransitModeAxis) -> some View {
        let bus = axis == .busOnly
        switch model.transitRequery[axis] {
        case .found?:
            EmptyView()
        case .notFound?:
            Text(bus
                ? appLocalized("route.transit.requeryBusOnlyNone")
                : appLocalized("route.transit.requerySubwayOnlyNone"))
                .accessibilityFocused($requeryFocused, equals: .notFound(axis))
        case .failed?:
            // 시각 표시(포커스는 버튼에 머문다 — 통지는 모델이 `.high`로 냈다).
            Text(bus
                ? appLocalized("route.transit.requeryBusOnlyFailed")
                : appLocalized("route.transit.requerySubwayOnlyFailed"))
            requeryButton(axis)
        case .loading?, nil:
            requeryButton(axis)
        }
    }

    /// 조회 중 재탭은 모델이 무시한다(disabled 금지 — 포커스를 떨군다).
    private func requeryButton(_ axis: TransitModeAxis) -> some View {
        Button(axis == .busOnly
            ? appLocalized("route.transit.requeryBusOnly")
            : appLocalized("route.transit.requerySubwayOnly")) {
            model.requery(axis)
        }
    }

    /// 재조회가 끝난 뒤 결과 요소로 포커스를 옮긴다(웹 동형: 찾음 = 새 경로 행, 없음 = 그 문장, 실패 = 이동 없음).
    /// 찾음·없음은 포커스를 쥔 버튼이 사라지는 전이라 반드시 선점한다(헌장 §5). 지연·검증·1회 재시도는
    /// `landBeaconStartFocus`와 같은 패턴이다(동기 대입은 새 행이 AX 트리에 오르기 전이라 되돌려진다).
    private func landRequeryFocus() {
        guard let last = model.lastRequeryResult else { return }
        let target: RequeryFocus
        switch last.state {
        case .found(let route): target = .route(route.routeKey)
        case .notFound: target = .notFound(last.axis)
        case .failed, .loading: return
        }
        // 두 축 결과가 가까이 오면 앞 착지를 취소한다(재시도 단계에서 서로 되돌리지 않게).
        requeryLandingTask?.cancel()
        requeryLandingTask = Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(400))
            guard !Task.isCancelled else { return }
            requeryFocused = target
            try? await Task.sleep(for: .milliseconds(600))
            guard !Task.isCancelled, requeryFocused != target else { return }
            requeryFocused = target
        }
    }

    /// 수단 섹션 본문. 대중교통은 추천 경로 전체 + 대안은 요약 라벨 DisclosureGroup
    /// (웹 disclosure 버튼 동형) — 펼치면 추천 수준의 구간 상세. 라벨이 이미 요약이라
    /// 펼침 본문은 구간만(includeSummary=false, 인접 중복 금지).
    @ViewBuilder
    private func outcomeRows(_ mode: DirectionsMode, _ outcome: DirectionsModeOutcome?) -> some View {
        switch outcome {
        case .transit(let result):
            // 추천·대안을 한 목록으로 낸다(disclosure를 쌓은 accordion). 라벨·컨트롤·
            // 본문 구성이 모두 같고 **초기 펼침 상태만** 다르다 — 추천만 펼친 채로
            // 시작한다. 종전엔 추천만 라벨 없이 통째로 펼쳐져 있어 같은 지위의
            // 경로들이 서로 다른 컨트롤로 보였다(위원장 지적 2026-08-07).
            ForEach(transitRouteEntries(result, requeried: model.requeriedRoutes), id: \.route.routeKey) { entry in
                DisclosureGroup(isExpanded: Binding(
                    get: {
                        expandedAlts.contains(entry.route.routeKey)
                            ? !entry.defaultExpanded : entry.defaultExpanded
                    },
                    set: { expanded in
                        if expanded == entry.defaultExpanded {
                            expandedAlts.remove(entry.route.routeKey)
                        } else {
                            expandedAlts.insert(entry.route.routeKey)
                        }
                    }
                )) {
                    // 안내 시작은 경로에 귀속된다. 세션 UI는 별도 시트라 disclosure
                    // 접힘이 세션을 죽이지 않는다(웹과 다름. 웹은 세션 UI가 접힘
                    // 안에 있어 활성 경로의 접힘 클릭을 무시해야 한다).
                    if altTransitGuideStartable(entry.route), let tracked = trackedDestination {
                        Button(appLocalized("beacon.guideStartTransitAlt", entry.name)) {
                            lastGuideStart = .transitAlt(entry.route.routeKey)
                            session.startTransit(
                                route: entry.route, destinationLabel: tracked.label,
                                // 브리핑과 같은 라틴 표기(승격본이면 nil, A53 ①) — 조망 "다른 경로"의 영어 도보 줄.
                                destinationRoman: destinationPlaceRoman,
                                // 승차 전 도보의 계단 회피 출처였던 토글이 E42로 사라졌다(spec §8 미결 1).
                                dest: tracked.dest, accessible: false
                            )
                        }
                        .accessibilityFocused(
                            $guideStartFocused, equals: .transitAlt(entry.route.routeKey))
                    }
                    // 라벨이 이미 요약이라 본문은 구간만(인접 중복 금지).
                    // 역 로터 진입점은 이 화면만 켠다(E45 §3.5) — push 스택이 여기에만 있다.
                    TransitRouteRows(
                        route: entry.route, includeSummary: false,
                        destinationName: destinationPlaceName,
                        destinationRoman: destinationPlaceRoman,
                        stationEntry: { stop, lineName in
                            stationPath.append(StationDestination(
                                place: transitStopPlace(stop), lineName: lineName))
                        })
                } label: {
                    Text(joinText(entry.name, transitSummaryText(entry.route.summary)))
                }
                .accessibilityFocused($requeryFocused, equals: .route(entry.route.routeKey))
            }
            // 수단 재조회(E50 §4.2·§4.3): 강등 뒤 전체 후보에 그 수단만 타는 경로가 없을 때만(서버 `requeryAxes`).
            // 찾음 = 버튼이 사라지고 경로가 위 목록 끝에(포커스 이동), 없음 = 버튼 자리의 문장(포커스 이동),
            // 실패 = 버튼 앞 문장 + 버튼 유지(재시도, 포커스 유지 + `.high` 통지).
            ForEach(result.knownRequeryAxes, id: \.self) { axis in
                requeryRows(axis)
            }
        case .walk:
            // 도보 줄 목록(E42, 대중교통 대안 동형 disclosure). 라벨은 위원장 확정 렌더("최단 경로,
            // 총 850m, 약 12분") — 한 줄 = 한 접근성 객체(쉼표 결합)이고 본문은 안내 시작 버튼 + 단계.
            // 첫 줄 기본 펼침은 종전 문턱 판정 유지(장거리 도보 상세는 페이지 끝단을 수백 행으로
            // 채운다 — 위원장 판정 2026-08-07), 나머지 줄은 기본 접힘(줄마다 따로). 안내 시작 버튼은 줄 **안**에
            // 있다 — 라벨이 그 줄 이름이라 로터 버튼 목록에서 어느 경로의 안내인지 구분된다.
            ForEach(Array(model.walkLines.enumerated()), id: \.element.kind) { index, line in
                if let kind = line.lineKind {
                    DisclosureGroup(isExpanded: index == 0
                        ? Binding(
                            get: {
                                walkExpandedOverride
                                    ?? (walkDisplayMinutes(line.route) <= walkCollapseThresholdMinutes)
                            },
                            set: { walkExpandedOverride = $0 })
                        : Binding(
                            get: { walkLaterExpanded.contains(kind) },
                            set: { if $0 { walkLaterExpanded.insert(kind) } else { walkLaterExpanded.remove(kind) } })
                    ) {
                        if walkGuideStartable, let tracked = trackedDestination {
                            Button(appLocalized(WalkLineText.startKey(kind))) {
                                lastGuideStart = .walkLine(kind)
                                announceGuideStartIfManualOrigin()
                                session.startBeacon(BeaconModel.walkLineRequest(
                                    dest: tracked.dest, label: tracked.label, labelRoman: destinationPlaceRoman,
                                    line: kind, among: model.walkLines.compactMap(\.lineKind),
                                    waypoint: sessionWaypoint))
                            }
                            .accessibilityFocused($guideStartFocused, equals: .walkLine(kind))
                        }
                        WalkRouteRows(briefing: line.route, includeSummary: false, omitNoticeStep: true,
                                      waypointLabel: model.viaBriefingName)
                    } label: {
                        distanceText(joinText(
                            appLocalized(WalkLineText.nameKey(kind)),
                            walkSummaryText(line.route)))
                    }
                }
            }
            // 조회가 실패해 빠진 줄(E52 위원장 판정 (나)) — 줄 목록의 마지막 객체 하나, 평문. 조회 완료 통지는
            // 기존 창구 그대로라 따로 통지하지 않는다(보이는 문장을 복제하지 않는다).
            if let key = WalkLineText.failedKey(model.walkLinesFailed) {
                Text(appLocalized(key))
            }
        case .car(let briefing): CarRouteRows(briefing: briefing, waypointLabel: model.viaBriefingName)
        case .empty: Text(noRouteText(mode))
        case .error: Text(errorText(mode))
        // 경유지 미지원(N4, 대중교통) — 실패도 경로 없음도 아닌 정직 상태 한 문장.
        case .unsupportedWaypoint: Text(appLocalized("directions.unsupportedWaypoint"))
        case .gated, .outOfCoverage, nil: EmptyView()  // displayedModes가 걸러 도달하지 않는다
        }
    }
}

/// 대중교통 경로 목록의 한 항목(추천·대안 공통 — 컨트롤이 같고 초기 펼침만 다르다).
/// TransitTrackingSheet의 목적지 전환 후보 섹션도 공유한다(스펙 2026-08-12 §4.1 —
/// 같은 라벨 조립이라 private 해제).
struct TransitRouteEntry {
    let route: TransitRoute
    let name: String
    let defaultExpanded: Bool
}

/// 대중교통 안내를 시작할 수 있는 경로인가(B2 §3.1): 탑승 구간이 하나라도 있어야 한다(도보 전용 제외).
/// 길찾기 화면의 경로별 시작 버튼과 채팅 경로 카드의 대중교통 버튼(E83 R10)이 함께 쓴다.
func transitGuideStartable(_ route: TransitRoute) -> Bool {
    buildTransitGuideRoute(route) != nil
}

/// 추천은 축 라벨을 갖지 않는다(`annotateHighlights`: "자기보다 나은 자기는 없다") —
/// 고정 이름이 정답이다. 대안은 축 이름(가장 빠른·환승이 가장 적은)이 번호보다 구분에
/// 강하고, 같은 이름을 라벨과 안내 시작 버튼이 공유해야 VO 로터에서 고른 버튼과 화면의
/// 항목이 같은 것으로 들린다(spec §4.1·§4.2).
///
/// `requeried`는 길찾기 탭의 수단 재조회(E50 §4.3)로 찾은 경로 — 목록 끝에 대안으로 붙는다(웹 동형).
/// 안내 시트의 "다른 경로" 섹션은 재조회가 없어 빈 배열을 넘긴다.
func transitRouteEntries(_ result: TransitRouteResult, requeried: [TransitRoute] = []) -> [TransitRouteEntry] {
    [TransitRouteEntry(
        route: result.recommended,
        name: appLocalized("route.transit.recommended"),
        defaultExpanded: true)]
        + (result.alternatives + requeried).map {
            TransitRouteEntry(
                route: $0, name: transitAlternativeName($0), defaultExpanded: false)
        }
}
