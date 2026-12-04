import GildongmuKit
import SwiftUI

// MARK: - 능력 프로토콜 (E15-1 spec 2026-08-23 §2)

/// 진행 상황 조망 능력. 뷰(셸)는 이 프로토콜만 안다. 능력이 없는 세션은 트리거 자체가
/// 안 나온다(죽은 버튼 금지 — 키 게이트 동형).
///
/// ⚠ **조망 전용으로 봉인한다.** 다음 능력(주변 확인·추세 톤)은 자기 프로토콜을 새로
/// 둔다 — 이 프로토콜을 넓히면 셸이 능력 종류별 분기 주머니가 된다(설계 리뷰 P1).
/// 판정(어느 행을·어느 순서로·어디가 지금인가)은 Kit 순수 계층(`transitProgressOverview`,
/// 도보는 `BeaconModel`의 기존 파생값)이 하고, 여기는 **배선**이다(spec §2.2).
@MainActor
protocol GuideOverviewCapability: AnyObject, Observable {
    /// 헤더 한 문장 — 시스템 헤더 착지가 이 문장을 낭독한다(별도 통지 없음).
    var overviewHeaderText: String { get }
    /// 본문 행(한 행 = 한 접근성 객체). 순서가 읽기 순서다. `id`는 조망이 열려 있는
    /// 동안 안정적이어야 한다(폴마다 문구가 바뀌어도 정체성은 유지 — 포커스가 튕기지 않게).
    var overviewRows: [GuideOverviewRow] { get }
    /// 행 목록 뒤 슬롯의 행동(대안 보기). 없으면 [].
    var overviewActions: [GuideOverviewAction] { get }
    /// 행동 실행 — **활성화 시점에 최신 상태로 재검증**한다. 만든 시점과 누른 시점 사이에
    /// 국면이 바뀌었으면 `.stale`(셸은 아무것도 덧붙이지 않는다 — 그 전이가 이미 통지·
    /// 착지를 했다). 조망을 떠나야 하는 행동은 `.dismissThen`으로 부모에 위임한다.
    func perform(_ actionId: String) -> GuideOverviewActionResult
    /// 하위 시트를 띄우기 직전 — 조회 시작(도보 프리뷰는 여는 즉시 반대 축을 조회한다).
    func subsheetWillPresent(_ subsheet: GuideOverviewSubsheet)
    /// 하위 시트가 닫혔다 — 진행 중 조회 폐기(latest-wins).
    func subsheetDismissed(_ subsheet: GuideOverviewSubsheet)
}

enum GuideOverviewRow: Identifiable, Equatable {
    case text(id: String, String)
    /// 버튼 행(침묵 탈출구 등) — 실행은 `perform(id)`.
    case action(id: String, label: String)
    /// 구획 헤딩(나들이 조망의 앞·옆·지나온, E51 §8.2) — 헤딩 로터로 구획 사이를 뛴다.
    case heading(id: String, String)

    var id: String {
        switch self {
        case let .text(id, _), let .action(id, _), let .heading(id, _): id
        }
    }
}

struct GuideOverviewAction: Identifiable {
    let id: String
    let label: String
    /// 눌렀을 때 셸이 띄울 하위 화면.
    let presents: GuideOverviewSubsheet
}

/// 하위 화면 둘 — 도보 대안 프리뷰(2026-08-14 §3)·대중교통 대안 목록(2026-08-23 §5).
/// 국면·데이터가 달라 한 뷰로 합치지 않는다(spec 전제 1의 하위판).
enum GuideOverviewSubsheet: String, Identifiable {
    case walkAlternativePreview, transitAltRoutes
    var id: String { rawValue }
}

/// 조망을 닫은 **뒤** 부모가 실행할 것(spec §4.3 "닫힌 뒤 행동" 계약). 모달 뒤의
/// 컨트롤에 착지하면 조용히 되돌아가고, 조망이 열린 채 `beginReboard()`를 부르면 부모의
/// waiting 착지와 프롬프트 착지가 경쟁한다 — 그래서 행동·착지는 dismiss 완료 뒤다.
enum GuideOverviewFollowUp: Equatable {
    case beginReboard
    case routeSwitched
}

enum GuideOverviewActionResult {
    /// 만든 시점과 누른 시점 사이에 국면이 바뀌었다 — 셸은 아무것도 덧붙이지 않는다.
    case stale
    case dismissThen(GuideOverviewFollowUp)
    /// 후속 없이 닫는다 — 부모가 할 일은 능력 쪽이 이미 부모에게 넘겼다(나들이 장소 상세, E51 §8.2).
    /// `GuideOverviewFollowUp`에 케이스를 더하지 않는 이유: 대중교통 시트가 그 enum을 망라 switch한다.
    case dismiss
}

extension GuideOverviewCapability {
    /// 행동 행이 없는 능력(도보)의 기본 구현.
    func perform(_ actionId: String) -> GuideOverviewActionResult { .stale }
    func subsheetWillPresent(_ subsheet: GuideOverviewSubsheet) {}
}

// MARK: - 공유 셸

/// 전 구간 조망 모달(판정 개정 2026-08-10) — 도보 `RouteOverviewSheet`를 능력 단위로
/// 일반화한 것(E15-1). 골격: 상단 닫기 → 행 → 행동 → 말미 닫기, 헤더가 조망 문장.
///
/// 조망 문장은 **섹션 헤더가 전달한다**: 시트 표시와 Announcement는 경합하므로(착지
/// 낭독이 통지를 잠식) 발화 채널 대신, 시스템이 섹션 헤딩에 착지하는 실기기 선례를
/// 그대로 쓴다. 헤더는 조용히 최신화된다(live region 아님 — 조회형 정보).
///
/// 상단 닫기(위원장 판정 2026-08-10): 행 수가 많으면 말미 닫기까지 스크롤 압박 —
/// 헤더 착지(조망 낭독) 다음 한 스와이프에 출구를 둔다. 나브바 toolbar 닫기를 쓰지
/// 않는 이유: 나브바 요소는 섹션 헤더보다 먼저 착지 후보가 되어 "모달 착지 = 조망
/// 낭독" 계약을 깬다. 말미 닫기는 유지(전 구간을 훑고 난 자리에서 되스크롤 방지).
struct GuideOverviewSheet<Capability: GuideOverviewCapability>: View {
    let capability: Capability
    /// 행동 슬롯 뒤에 지금 위치 주변(「주변 상황」)을 잇는가 — 도보·자동차 시트의 「지금 여기는 어디?」 창만 참(E75 판정 5·7).
    /// 능력 프로토콜에 넣지 않는다: 프로토콜은 조망 전용으로 봉인돼 있고(위 머리 주석), 주변은 세션 상태가 아니라 위치에서 나온다.
    var showsHereSurroundings = false
    /// 조망을 닫고 나서 부모가 실행할 것 — 셸은 기록만 하고 `dismiss()`한다.
    let onFollowUp: (GuideOverviewFollowUp) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var subsheet: GuideOverviewSubsheet?
    /// 지금 위치 주변 모델 — 셸이 소유하고 창이 열릴 때 한 번 조회한다(행의 `.task`에 걸면 행이 화면에 들어올 때마다 다시
    /// 측위·조회해 「더 보기」가 접히고, 긴 구간 목록에선 내려가기 전까지 조회가 시작되지 않는다).
    @State private var hereModel: SurroundingsSceneModel?

    var body: some View {
        // 주변 장소 행의 "더 보기" 가시화용 proxy(`SurroundingsSceneGroupsView`가 받는다).
        ScrollViewReader { proxy in
        List {
            Section {
                // 상단 닫기는 행이 있을 때만(행이 없으면 말미 닫기 하나로 족하다 — 도보
                // 종전 동작과 같다). 주변이 이어지면 간략 세션에서도 창이 길어지므로 둔다.
                if !capability.overviewRows.isEmpty || showsHereSurroundings {
                    Button(appLocalized("actions.close")) { dismiss() }
                }
                ForEach(capability.overviewRows) { row in
                    switch row {
                    case let .text(_, text):
                        distanceText(text)
                    case let .action(id, label):
                        // 라벨에 거리가 들 수 있다(나들이 조망 항목) — 낭독은 단위를 풀어 쓴다(`m`이 분으로 읽히는 오독).
                        Button { run(id) } label: { distanceText(label) }
                    case let .heading(_, text):
                        distanceText(text)
                            .accessibilityAddTraits(.isHeader)
                    }
                }
                // 행동 슬롯은 행 목록 뒤·말미 닫기 앞 — 조망의 주 목적(진행 확인)을 밀지
                // 않으면서 "조망하다 대안 탐색" 흐름과 읽기 순서가 일치한다(2026-08-14 §2).
                ForEach(capability.overviewActions) { action in
                    Button(action.label) {
                        capability.subsheetWillPresent(action.presents)
                        subsheet = action.presents
                    }
                }
                if showsHereSurroundings, let hereModel {
                    GuideHereSurroundingsRows(model: hereModel, proxy: proxy)
                }
                Button(appLocalized("actions.close")) { dismiss() }
            } header: {
                distanceText(capability.overviewHeaderText)
                    .accessibilityAddTraits(.isHeader)
            }
        }
        // 장소 상세를 열었다 돌아와도 다시 조회하지 않는다(A64 — 목록이 바뀌면 돌아온 커서가 갈 곳을 잃는다). 상세를 열기
        // 전에 취소돼 `idle`로 돌아간 조회만 다시 건다.
        .task {
            guard showsHereSurroundings else { return }
            let model = hereModel ?? SurroundingsSceneModel(coordinate: .current { _ in try await hereCoordinate() })
            hereModel = model
            if case .idle = model.phase { await model.load() }
        }
        }
        .sheet(item: $subsheet, onDismiss: {}) { which in
            subsheetView(which)
        }
        // 닫힘(스와이프·VO escape 포함) 시 진행 중 조회 폐기 — 늦은 응답이 닫힌 화면
        // 상태를 되살리지 않는다(2026-08-14 §3 latest-wins).
        .onChange(of: subsheet) { previous, current in
            if let previous, current == nil { capability.subsheetDismissed(previous) }
        }
    }

    private func run(_ id: String) {
        switch capability.perform(id) {
        case .stale:
            break
        case let .dismissThen(followUp):
            onFollowUp(followUp)
            subsheet = nil
            dismiss()
        case .dismiss:
            subsheet = nil
            dismiss()
        }
    }

    @ViewBuilder private func subsheetView(_ which: GuideOverviewSubsheet) -> some View {
        switch which {
        case .walkAlternativePreview:
            if let beacon = capability as? BeaconOverviewAdapter {
                WalkAlternativePreviewSheet(model: beacon.model)
            }
        case .transitAltRoutes:
            if let transit = capability as? TransitOverviewAdapter {
                TransitAltRoutesSheet(adapter: transit) { followUp in
                    onFollowUp(followUp)
                    subsheet = nil
                    dismiss()
                }
            }
        }
    }
}

// MARK: - 지금 위치 주변 (E75 「지금 여기는 어디?」)

/// 「지금 여기는 어디?」 창의 주변 행(E75 판정 5·6, spec 2026-10-27 §4): 「주변 상황」 헤딩 + 지금 위치의 주소 문장·방위
/// 묶음(둘러보기 장면 `/api/surroundings/scene`). 모델은 셸이 소유하고 창이 열릴 때 한 번 조회한다. 조용히 나타나는 행이라 헤딩이
/// 발견 경로이고(헌장 §3) 포커스를 옮기지 않는다 — 창의 착지는 머리(진행 문장)다. 예외 하나: 조회 중 행에 커서가 있는 채 결과가
/// 오면 그 행이 사라지므로 결과 문장(장면이면 헤딩)으로 옮긴다(헌장 §5).
///
/// 기준은 **지금 위치**다(종전 안내 시트 「주변 확인」은 목적지 앵커였다. 도착 종료 화면은 그대로 목적지). 좌표는
/// `currentCoordinate(force: true)`: 추적 중엔 스트림 최신 fix를 재사용 게이트로 거른 값이고(못 넘으면 실패 — 옛 좌표를 "지금"으로
/// 말하지 않는다), 추적 밖이면 캐시를 버리고 새로 잰다. 수동 위치는 거치지 않는다(실시간 안내는 실좌표).
struct GuideHereSurroundingsRows: View {
    let model: SurroundingsSceneModel
    let proxy: ScrollViewProxy
    @AccessibilityFocusState private var focusedID: String?

    private var isLoading: Bool {
        switch model.phase {
        case .idle, .loading: true
        default: false
        }
    }

    /// 결과 상태 문장(3-state — 위치 실패·권한·정밀도·지역 밖·0건·조회 실패를 뭉개지 않는다). 조회 중·장면이면 nil.
    private var message: String? {
        switch model.phase {
        case .idle, .loading, .loaded: nil
        case .empty: appLocalized("surroundings.empty")
        case .failedServer: appLocalized("surroundings.error")
        case .failedLocation: appLocalized("manualLocation.gpsFailed")
        case .denied: appLocalized("ios.common.geoDeniedTitle")
        case .reducedAccuracy: appLocalized("ios.common.geoReducedTitle")
        case .outOfCoverage: appLocalized("ios.common.outOfCoverage")
        case .unavailableHere(.seoulOnly): appLocalized("ios.common.unavailableHere.seoulOnly")
        case .unavailableHere(.noBusData): appLocalized("ios.common.unavailableHere.noBusData")
        }
    }

    var body: some View {
        Text(appLocalized("surroundings.ready"))
            .font(.headline)
            .accessibilityAddTraits(.isHeader)
            .id("here-heading")
            .accessibilityFocused($focusedID, equals: "here-heading")
            // 조회 중 행에 커서가 있는 채 그 행이 사라지면 결과 문장(없으면 헤딩)으로 옮긴다 — 행 id가 같으면 글자만 바뀌어
            // VoiceOver가 실패·0건을 읽지 않는다(헌장 §5).
            .onChange(of: isLoading) { wasLoading, loading in
                guard wasLoading, !loading, focusedID == "here-loading" else { return }
                let target = message == nil ? "here-heading" : "here-message"
                Task {
                    proxy.scrollTo(target)
                    try? await Task.sleep(for: .milliseconds(400))
                    focusedID = target
                    try? await Task.sleep(for: .milliseconds(600))
                    if focusedID != target { focusedID = target }
                }
            }
        if isLoading {
            Text(appLocalized("surroundings.loading"))
                .id("here-loading")
                .accessibilityFocused($focusedID, equals: "here-loading")
        } else if let message {
            Text(message)
                .id("here-message")
                .accessibilityFocused($focusedID, equals: "here-message")
        }
        if case .loaded(let scene) = model.phase {
            // 안내 중이라 길찾기 프리필·목적지 바꾸기는 싣지 않는다(안내 시트의 장소 상세와 같다, spec 2026-08-12 §2).
            SurroundingsSceneGroupsView(
                scene: scene, reveal: model.reveal, proxy: proxy, focusedID: $focusedID,
                showsDirectionsEntry: false)
        }
    }
}

/// 지금 위치(`force: true`, 수동 위치 없이). 위치 오류를 코어 상태로 번역한다 — 취득 실패가 서버 실패 문장으로 새지 않게.
/// 나들이 「둘러보기」(`AroundNearbyView(host: .session)`)도 이 길을 쓴다.
@MainActor
func hereCoordinate() async throws -> NearbyCoord {
    do {
        return try await LocationService.shared.currentCoordinate(force: true)
    } catch let error as LocationService.LocationError {
        switch error {
        case .denied: throw NearbyLocationError.denied
        case .reducedAccuracy: throw NearbyLocationError.reducedAccuracy
        case .unavailable: throw NearbyLocationError.unavailable
        }
    }
}

// MARK: - 도보 어댑터 (동작 변경 0 — 종전 RouteOverviewSheet의 읽기를 그대로 투영)

@Observable @MainActor
final class BeaconOverviewAdapter: GuideOverviewCapability {
    let model: BeaconModel
    init(model: BeaconModel) { self.model = model }

    var overviewHeaderText: String { model.progressText() }

    var overviewRows: [GuideOverviewRow] {
        // 자동 인계 등으로 모달이 열린 채 상세가 풀리면 목록만 비고 헤더가 그 시점의
        // 정직한 진행 상황(직선거리)을 계속 전달한다(3-state).
        guard let steps = model.routeStepDescriptions else { return [] }
        var rows: [GuideOverviewRow] = []
        for (i, desc) in steps.enumerated() {
            // 경유지 구획 행(N4).
            if let row = model.routeWaypointRow, row.stepIndex == i {
                rows.append(.text(id: "waypoint-\(i)", row.text))
            }
            // 단계 번호는 붙이지 않는다(길찾기 탭 브리핑과 같은 모양).
            let text = i == model.currentStepIndex
                ? appLocalized("ios.guide.routeListCurrent", desc)
                : desc
            rows.append(.text(id: "step-\(i)", text))
        }
        return rows
    }

    var overviewActions: [GuideOverviewAction] {
        // 노출은 반대 축 성립 세션만(죽은 버튼 금지, 2026-08-14 §2).
        guard model.alternativePreviewAvailable else { return [] }
        return [GuideOverviewAction(
            id: "viewAlternative", label: appLocalized("guide.viewAlternative"),
            presents: .walkAlternativePreview)]
    }

    func subsheetWillPresent(_ subsheet: GuideOverviewSubsheet) {
        if subsheet == .walkAlternativePreview { model.openAlternativePreview() }
    }

    func subsheetDismissed(_ subsheet: GuideOverviewSubsheet) {
        if subsheet == .walkAlternativePreview { model.closeAlternativePreview() }
    }
}

/// 대안 경로 미리 보기(spec 2026-08-14 §3·§4). 헤더(요약·비교) → 전환 버튼 →
/// 스텝 행 → 말미 닫기. 시스템 헤더 착지가 요약을 낭독하고(조망 선례), 결과 도착은
/// 모델의 polite 통지 1회가 알린다(헤더는 조용 갱신 — 조회형 정보). 전환 버튼이
/// 헤더 다음 한 스와이프인 이유: 이 화면의 결정 행동이고, 사용자가 능동적으로 연
/// 화면이라 압박 문제가 없다(spec §0-1의 압박은 "걷는 내내 상시 노출"이었다).
struct WalkAlternativePreviewSheet: View {
    let model: BeaconModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        List {
            Section {
                // 전환은 ready에서만(조회 중·실패에 죽은 버튼 금지). 낡음 폴백
                // 재조회 중엔 라벨 병기(한 줄 = 한 객체, 쉼표).
                if case .ready = model.alternativePreviewState {
                    Button(model.isSwitchingVariant
                        ? joinText(appLocalized("guide.adoptAlternative"),
                                   appLocalized("ios.directions.searching"))
                        : appLocalized("guide.adoptAlternative")
                    ) {
                        model.adoptAlternativePreview()
                    }
                }
                if let steps = model.alternativePreviewSteps {
                    // "지금 이 구간" 표식 없음 — 대안 경로 위에 현재 위치가 없다.
                    ForEach(Array(steps.enumerated()), id: \.offset) { _, desc in
                        distanceText(desc)
                    }
                }
                Button(appLocalized("actions.close")) { dismiss() }
            } header: {
                distanceText(model.alternativePreviewHeaderText())
                    .accessibilityAddTraits(.isHeader)
            }
        }
    }
}

// MARK: - 대중교통 어댑터 (E15-1 spec §4.2)

@Observable @MainActor
final class TransitOverviewAdapter: GuideOverviewCapability, Identifiable {
    let model: TransitGuideModel
    /// `.sheet(item:)` 정체성 — 열 때마다 새 인스턴스라 표시 1회 = 어댑터 1개.
    nonisolated var id: ObjectIdentifier { ObjectIdentifier(self) }
    /// 조망 수명 동안 래치된 침묵 신호(spec §4.1): 한 번 렌더된 silence·탈출구 행은
    /// 추적이 회복돼도 사라지지 않는다 — 포커스가 얹힌 행이 폴 한 번에 사라지는 경로를
    /// 구조로 막는다. 회복되면 문구만 바뀐다.
    /// ⚠ 관측 제외 — body 평가 중 갱신되는 래치라 관측 대상이면 렌더 루프를 만든다.
    @ObservationIgnored private var latchedSilence: TransitOverviewSilenceSignal?
    @ObservationIgnored private var latchedReboard = false

    static let reboardActionId = "reboard"
    static let altRoutesActionId = "altRoutes"

    init(model: TransitGuideModel) { self.model = model }

    var overviewHeaderText: String {
        guard let state = model.state, let leg = model.currentLeg, let overview = model.overview else {
            return ""
        }
        // 상시 표시·진행 상황 통지·조망 헤더가 한 조립기를 지난다(§12.3 드리프트 차단).
        return [
            appLocalized("transitGuide.overviewOrdinal",
                         String(overview.legOrdinal.count), String(overview.legOrdinal.n)),
            // 조망 머리 문장은 현재역을 말하지 않는다(위원장 판정 2026-09-23) — 안내 행과 정차역 행이 말한다.
            model.statusLineText(state: state, leg: leg, now: model.positionClock, speaksLocated: false),
        ].joined(separator: " ")
    }

    var overviewRows: [GuideOverviewRow] {
        guard let overview = model.overview else { return [] }
        // 종전 행(도보·구간 요약 + 현재 구간의 침묵·탈출구·정차역). 요약 행 표식은 전 과정 브리핑이 있으면 빼기 위한 것이다.
        var rows: [GuideOverviewRow] = []
        var summaryIds: Set<String> = []
        let silenceNow: TransitOverviewSilenceSignal? = overview.rows.lazy.compactMap {
            if case let .silence(signal) = $0 { signal } else { nil }
        }.first
        for (sourceIndex, row) in overview.rows.enumerated() {
            switch row {
            case let .walk(minutes):
                // id는 원본 행 인덱스 — 래치로 silence·탈출구가 늦게 끼어도 움직이지 않는다.
                rows.append(.text(id: "walk-\(sourceIndex)",
                                  appLocalized("transitGuide.overviewWalk", String(minutes))))
                summaryIds.insert("walk-\(sourceIndex)")
            case let .leg(legIndex, _, lineName, boardName, alightName, status, stationCount):
                let statusText = switch status {
                case .done: appLocalized("transitGuide.overviewLegDone")
                case .current: appLocalized("transitGuide.overviewLegCurrent")
                case .upcoming: appLocalized("transitGuide.overviewLegUpcoming")
                }
                // ⚠ 영문 라벨은 **행이 아니라 leg에서** 가져온다(E27 잔여 ①). 순수 판정 계층
                // (`transitProgressOverview`)과 그 공유 fixture를 건드리지 않기 위한 배치다 —
                // 행은 조인 문자열을 그대로 나르고 표시 언어 선택만 여기서 한다.
                let legDisplay = model.route?.legs.indices.contains(legIndex) == true
                    ? model.displayLeg(model.route!.legs[legIndex], useOverride: false)
                    : nil
                rows.append(.text(id: "leg-\(legIndex)", joinText(
                    legDisplay.map {
                        TransitGuideTextRenderer.render(transitOverviewLegLine(
                            isEn: transitGuideIsEn, n: legIndex + 1,
                            line: $0.line, board: $0.board, alight: $0.alight))
                    // guard:allow — 경로를 못 찾았을 때의 **의도된 한국어 폴백**이다(행이 나르는
                    // 조인 문자열을 그대로 쓴다). 표시 라벨 경로는 바로 위 `legDisplay` 분기다.
                    } ?? appLocalized("transitGuide.overviewLeg",
                                      String(legIndex + 1), lineName, boardName, alightName),
                    statusText,
                    status == .current
                        ? stationCount.map { appLocalized("transitGuide.stationCountAbout", $0) } ?? ""
                        : "")))
                summaryIds.insert("leg-\(legIndex)")
                if status == .current {
                    // silence·탈출구는 현재 leg 행 바로 뒤(순수 계층이 같은 자리에 낸다).
                    if let signal = silenceNow ?? latchedSilence {
                        latchedSilence = signal
                        rows.append(.text(id: "silence", silenceText(signal, recovered: silenceNow == nil)))
                    }
                    if overview.reboardOffered || latchedReboard {
                        latchedReboard = true
                        rows.append(.action(id: Self.reboardActionId,
                                            label: appLocalized("transitGuide.changeBoarding")))
                    }
                }
            case let .stop(stopIndex, name, role, here):
                // 정차역 행도 같은 배치 — 현재 leg의 표시 투영에서 이름을 고른다.
                let stopLabel = model.currentLeg.map { model.displayLeg($0, useOverride: false) }
                    .flatMap { $0.stops.indices.contains(stopIndex) ? $0.stops[stopIndex] : nil }
                    ?? TransitLabel(ko: name)
                rows.append(.text(id: "stop-\(stopIndex)", TransitGuideTextRenderer.render(
                    transitViaStopLine(
                        isEn: transitGuideIsEn, stop: stopLabel,
                        role: role == .board ? "board" : role == .alight ? "alight" : "via",
                        here: here))))
            case .stopsUnavailable:
                rows.append(.text(id: "stopsUnavailable",
                                  appLocalized("transitGuide.overviewStopsUnavailable")))
            case .silence:
                break  // 현재 leg 행에서 처리(래치 포함)
            }
        }
        // 남은 정거장·시간(E95 ③)은 머리 문장 바로 다음 — 조망을 연 사람의 첫 질문 「얼마나 남았나」의 답이다.
        let remaining = model.remainingText(now: max(Date().timeIntervalSince1970 * 1000, model.positionClock))
            .map { [GuideOverviewRow.text(id: "remaining", $0)] } ?? []
        guard let route = model.route, let briefing = route.briefing, let state = model.state,
              let statuses = transitBriefingLegStatuses(route: route, legIndex: state.legIndex, phase: state.phase),
              statuses.count == briefing.legs.count
        else { return remaining + rows }
        return remaining + briefingRows(
            briefing, statuses: statuses, currentExtras: rows.filter { !summaryIds.contains($0.id) })
    }

    /// 전 과정 브리핑(E95 ④): 안내를 시작할 때 받은 경로 전체를 길찾기 결과와 같은 구간 줄·하차 줄로 다시 들려준다(출발 도보·
    /// 빠른 환승·출구·목적지까지 도보 포함). 지난·지금 구간은 줄 앞에 그 말을 붙인다(한 줄 = 한 객체). 지금 탑승 구간의
    /// 침묵·탈출구·정차역 행은 그 구간의 하차 줄 바로 뒤다. 종전 도보·구간 요약 행은 같은 정보라 싣지 않는다.
    private func briefingRows(
        _ briefing: TransitRoute, statuses: [TransitBriefingLegStatus], currentExtras: [GuideOverviewRow]
    ) -> [GuideOverviewRow] {
        var rows: [GuideOverviewRow] = []
        var placed = false
        for (index, leg) in briefing.legs.enumerated() {
            let prefix = switch statuses[index] {
            case .done: appLocalized("transitGuide.briefingPast")
            case .current: appLocalized("transitGuide.briefingCurrent")
            case .upcoming: ""
            }
            // 낭독판(영문만, 병기 없음)을 쓴다 — 조망 행은 글줄 하나라 시각·낭독을 가를 자리가 없다.
            let line = transitLegLine(
                briefing.legs, at: index, destinationName: model.destinationLabel,
                destinationRoman: model.destinationRoman).spoken
            rows.append(.text(id: "briefing-\(index)", joinText(prefix, line)))
            guard leg.mode != "walk" else { continue }
            if let alight = alightLineText(
                leg.quickExit,
                station: transitAlightStationName(leg, lang: AppLanguage.dataLocaleValue),
                exitAlight: leg.exit?.alight,
                lang: AppLanguage.current,
                exitBound: { appLocalized("transitGuide.exitBound", $0) })
            {
                rows.append(.text(id: "briefing-alight-\(index)", alight))
            }
            if statuses[index] == .current, !placed {
                rows += currentExtras
                placed = true
            }
        }
        // 지금 탑승 구간이 없으면(마지막 도보 국면) 남은 행은 끝에 — 행이 사라지면 그 위의 포커스가 튄다.
        if !placed { rows += currentExtras }
        return rows
    }

    private func silenceText(_ signal: TransitOverviewSilenceSignal, recovered: Bool) -> String {
        if recovered { return appLocalized("transitGuide.signalRecovered") }
        // 승차 중 현재역(E35 §6 판정 1): 상시 표시와 같은 선택 — 위치가 잡혀 있으면 신호 문장 대신 현재역 문장.
        // 행은 그대로 둔다(래치·탈출구 불변 — 행이 사라지면 그 위의 포커스가 튄다).
        if let state = model.state, let leg = model.currentLeg,
           let located = model.positionStatusText(state: state, leg: leg, now: model.positionClock) {
            return located
        }
        // 상시 표시와 같은 선택기(A33 수단 축·A34 비관측 축) — 리뷰 M1: 이 행이 따로 키를 부르면 비관측 riding에서
        // "하차역에 가까워지면 표시됩니다"가 거짓으로 남는다. neverSeen만 통지 문장(탈출구 안내)을 쓴다.
        let isTrain = model.currentLeg?.mode == "subway"
        let unobserved = model.state?.lock.map(transitLockIsUnobserved) ?? false
        let mapped: TransitSignal = switch signal {
        case .neverSeen: .neverSeen
        case .notYetVisible: .notYetVisible
        case .signalLost: .signalLost
        case .upstreamFailed: .upstreamFailed
        }
        if signal == .neverSeen, !unobserved { return appLocalized("transitGuide.neverSeen") }
        return model.signalStatusText(mapped, phase: .riding, isTrain: isTrain, unobserved: unobserved)
    }

    var overviewActions: [GuideOverviewAction] {
        // 여정(E70)의 대중교통 단계는 하차역·출구가 계획의 일부라 다른 경로로 바꾸지 않는다.
        guard model.overview?.alternativesOffered == true, GuideSession.shared.journey == nil else { return [] }
        return [GuideOverviewAction(
            id: Self.altRoutesActionId, label: appLocalized("transitGuide.viewAlternatives"),
            presents: .transitAltRoutes)]
    }

    func perform(_ actionId: String) -> GuideOverviewActionResult {
        switch actionId {
        case Self.reboardActionId:
            // 재검증: riding에서만 유효(탑승 변경은 riding 컨트롤). 국면이 바뀌었으면 그
            // 전이가 이미 통지·착지를 했다.
            guard model.state?.phase == .riding else { return .stale }
            return .dismissThen(.beginReboard)
        default:
            return .stale
        }
    }

    func subsheetDismissed(_ subsheet: GuideOverviewSubsheet) {
        if subsheet == .transitAltRoutes, let token = model.pendingAltRoutes?.token {
            model.cancelAltRoutes(token: token)
        }
    }
}

/// "다른 경로" 하위 시트(E15-1 spec §5.5). 헤더(기준 위치) → 상태 행 또는 후보
/// disclosure(라벨 = 이름+요약, 본문 = 구간 행 + "이 경로로 전환") → 닫기. **미리 보고
/// 전환**(A안)이 이 펼침이다. 무엇을 기준으로 한 목록인지가 SR 사용자의 유일한
/// 정보원이라 헤더가 근거(현재 위치·현재역·승차역 선언)를 말한다.
/// 승차역 표시 문자열 — 영문 조각이 있으면 그것, 없으면 한국어 원문(E27 잔여 ①).
/// 한 버튼·한 헤딩이 각각 한 접근성 객체라 조각 하나짜리 줄이고, 여기서는 언어 태그를 두지
/// 않는다(iOS 줄 단위 태깅은 E28-① 실기기 판정 선행 — spec §3.8 수용 위험).
private func boardLabelText(_ leg: TransitDisplayLeg) -> String {
    displayLabelText(leg.board)
}

/// 표시 라벨 한 개의 세션 언어 텍스트(en 표가 없으면 원문 — `boardLabelText`와 같은 규칙).
private func displayLabelText(_ label: TransitLabel) -> String {
    transitGuideIsEn ? (label.en ?? label.ko) : label.ko
}

struct TransitAltRoutesSheet: View {
    let adapter: TransitOverviewAdapter
    let onFollowUp: (GuideOverviewFollowUp) -> Void
    @Environment(\.dismiss) private var dismiss
    /// 이 시트가 연 요청의 토큰 — 취소·커밋에 되돌려 자기 요청만 건드린다.
    @State private var token: Int?
    /// 첫 후보 착지(항목 정체성 = routeKey, Bool equals 금지 정본).
    @AccessibilityFocusState private var focusedRoute: String?
    @AccessibilityFocusState private var statusFocused: Bool
    /// 전환 불발 후보(`.invalidCandidate`) — 그 자리 문구 행으로 교체(활성화의 직접 응답).
    /// 사라진 버튼 대신 그 문구 행에 선점(항목 정체성 = routeKey).
    @State private var invalidRouteKeys: Set<String> = []
    @AccessibilityFocusState private var focusedInvalid: String?

    private var model: TransitGuideModel { adapter.model }

    var body: some View {
        ScrollViewReader { proxy in
            List {
                Section {
                    if let pending = model.pendingAltRoutes, pending.token == token {
                        switch pending.phase {
                        case .loading:
                            Text(appLocalized("ios.transitGuide.destChangeLoading"))
                                .accessibilityFocused($statusFocused)
                                .id("status")
                        case .empty:
                            Text(appLocalized("ios.transitGuide.altNone"))
                                .accessibilityFocused($statusFocused)
                                .id("status")
                        case let .failed(reason):
                            Text(reason == .noLocation
                                 ? appLocalized("ios.transitGuide.altNoLocation")
                                 : appLocalized("ios.transitGuide.destChangeError"))
                                .accessibilityFocused($statusFocused)
                                .id("status")
                            // 승차 전 GPS 실패: 승차역을 앱이 추정하지 않고 사용자가 선언한다(§5.3).
                            if reason == .noLocation, let leg = model.currentLeg,
                               let phase = model.state?.phase, phase == .waiting || phase == .boarding,
                               leg.boardStop != nil {
                                // 승차역명은 **표시 라벨**이다(E27 잔여 ①) — 영문이 없으면 한국어 원문.
                                Button(appLocalized(
                                    "ios.transitGuide.altFromBoardStop",
                                    boardLabelText(model.displayLeg(leg, useOverride: false)))) {
                                    token = model.prepareAltRoutes(declaredBoardStop: true)
                                }
                            }
                        case let .loaded(result):
                            ForEach(transitRouteEntries(result), id: \.route.routeKey) { entry in
                                candidate(entry, proxy: proxy)
                            }
                        }
                    }
                    Button(appLocalized("actions.close")) { dismiss() }
                } header: {
                    Text(headerText)
                        .accessibilityAddTraits(.isHeader)
                }
            }
            .task {
                token = model.prepareAltRoutes(declaredBoardStop: false)
            }
            .onChange(of: model.pendingAltRoutes?.phase) { previous, phase in
                guard let phase, model.pendingAltRoutes?.token == token else { return }
                switch phase {
                case let .loaded(result):
                    landFirstRoute(result, proxy: proxy)
                case .empty, .failed:
                    landStatus(proxy: proxy)
                case .loading:
                    // 실패 행의 "{승차역} 기준으로 조회"가 자기를 지운 전이 — 조회 중 행에
                    // 선점(헌장 §5). 첫 조회(시트 열림)는 헤더 착지가 정본이라 제외.
                    if case .failed = previous { landStatus(proxy: proxy) }
                }
            }
        }
    }

    private var headerText: String {
        switch model.pendingAltRoutes?.origin {
        case let .station(idx):
            // 경유역 이름은 조인 원문(한국어)이다 — 표시 투영의 같은 index를 쓴다(E48 잔여 ⑤, `.boardStopDeclared`와 같은 경로).
            if let leg = model.currentLeg {
                let stops = model.displayLeg(leg, useOverride: false).stops
                // 이름이 비면 "… 기준" 틀이 이름 없이 끊긴다 — 기준 없는 헤더로(a11y 감사 참고 3).
                if stops.indices.contains(idx), case let name = displayLabelText(stops[idx]), !name.isEmpty {
                    return appLocalized("ios.transitGuide.altHeadingFrom", name)
                }
            }
            return appLocalized("ios.transitGuide.altHeading")
        case .boardStopDeclared:
            guard let leg = model.currentLeg,
                  case let name = boardLabelText(model.displayLeg(leg, useOverride: false)), !name.isEmpty
            else { return appLocalized("ios.transitGuide.altHeading") }
            return appLocalized("ios.transitGuide.altHeadingFrom", name)
        case .gps, nil:
            return appLocalized("ios.transitGuide.altHeading")
        }
    }

    @ViewBuilder private func candidate(_ entry: TransitRouteEntry, proxy: ScrollViewProxy) -> some View {
        let key = entry.route.routeKey
        DisclosureGroup {
            // 라벨이 이미 요약이라 본문은 구간만(인접 중복 금지).
            // 영어 줄의 마지막 도보는 세션이 든 라틴 표기, 없으면 "목적지까지"(A52·A53 ①).
            TransitRouteRows(route: entry.route, includeSummary: false,
                             destinationName: model.destinationLabel, destinationRoman: model.destinationRoman)
            if invalidRouteKeys.contains(key) {
                Text(appLocalized("ios.transitGuide.altInvalid")).foregroundStyle(.secondary)
                    .accessibilityFocused($focusedInvalid, equals: key)
            } else {
                Button(appLocalized("ios.transitGuide.adoptRoute")) {
                    guard let token else { return }
                    switch model.commitAltRoute(entry.route, token: token) {
                    case .committed:
                        onFollowUp(.routeSwitched)
                        dismiss()
                    case .refetching:
                        // 근거 변화·stale 재조회 — 선택 행들이 사라지고 조회 중 행으로
                        // 돌아간다(헌장 §5 선점). 토큰은 새 요청의 것으로 갈아탄다.
                        self.token = model.pendingAltRoutes?.token
                        landStatus(proxy: proxy)
                    case .invalidCandidate:
                        invalidRouteKeys.insert(key)
                        Task { @MainActor in
                            try? await Task.sleep(for: .milliseconds(300))
                            focusedInvalid = key
                        }
                    case .sessionEnded:
                        dismiss()
                    }
                }
            }
        } label: {
            Text(joinText(entry.name, transitSummaryText(entry.route.summary)))
        }
        .accessibilityFocused($focusedRoute, equals: key)
        .id(key)
    }

    /// 첫 후보 착지 — 도착 통지는 내지 않는다(착지 낭독이 첫 후보를 읽는다). 정본
    /// 시퀀스: 가시화 → 지연 → 대입 → 검증 → 1회 재시도.
    private func landFirstRoute(_ result: TransitRouteResult, proxy: ScrollViewProxy) {
        guard let first = transitRouteEntries(result).first?.route.routeKey else { return }
        Task { @MainActor in
            statusFocused = false
            proxy.scrollTo(first)
            try? await Task.sleep(for: .milliseconds(400))
            focusedRoute = first
            try? await Task.sleep(for: .milliseconds(600))
            guard focusedRoute != first else { return }
            focusedRoute = first
        }
    }

    private func landStatus(proxy: ScrollViewProxy) {
        Task { @MainActor in
            focusedRoute = nil
            proxy.scrollTo("status")
            try? await Task.sleep(for: .milliseconds(400))
            statusFocused = true
        }
    }
}
