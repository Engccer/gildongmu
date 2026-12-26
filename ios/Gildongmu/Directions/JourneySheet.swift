import SwiftUI
import GildongmuKit

/// 여정(E70) 단계 사이의 시트 — 다음 세션 준비 중이거나 실패해 사용자의 결정을 기다리는 동안(spec §6.3·§6.4).
/// 상태 문장 한 줄 + (실패면) 해결 수단·[경로 다시 조회]·단계 버튼 + [안내 종료]. 착지는 상태 문장이다.
/// 단계 세션이 서면 루트 `.sheet(item:)`이 그 세션의 시트로 바꾼다(시트를 더하지 않는다, N1).
struct JourneySheet: View {
    let session: GuideSession
    let onMinimize: () -> Void

    /// 첫 줄(상태 문장, 넘겨 보는 동안은 구간 줄).
    @AccessibilityFocusState private var statusFocused: Bool
    /// 넘겨 보기(E97 D6) — 실패 화면에서만 선다.
    @State private var segmentView = GuideSegmentViewState()

    var body: some View {
        NavigationStack {
            List {
                // 한 줄 = 한 객체. 통지는 하지 않는다 — 실패 문장은 그 모델이 이미 냈고, 준비 중은 곧 다음 세션의 시작 통지가 온다.
                // 넘겨 보는 동안은 같은 줄이 구간 줄이 된다 — 줄이 바뀌지 않아 착지할 자리가 늘 있다.
                Text(segmentLine ?? journeyStatusText(session))
                    .accessibilityFocused($statusFocused)
                if let failedStage {
                    if let index = segmentView.viewed {
                        GuideViewedSegment(
                            leg: session.trip?.leg(at: index), stopsExpanded: $segmentView.stopsExpanded, focus: nil,
                            onStart: { start(index) },
                            onNotice: { segmentView.phoneNotice = $0 },
                            onOpen: { stop, lineName in
                                segmentView.station = GuideSegmentViewState.Station(
                                    place: transitStopPlace(stop), lineName: lineName)
                            })
                    } else {
                        failedControls(failedStage)
                    }
                }
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { GuideMinimizeButton(action: onMinimize) }
            }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 0) {
                    if failedStage != nil, session.trip != nil {
                        GuideSegmentButtons(
                            step: { session.segmentStep(viewed: segmentView.viewed) }, focus: nil, onView: view)
                    }
                    GuideStopButton(tall: false) { session.journeyAction(.userEnded) }
                }
            }
        }
        .onChange(of: session.guidedIndex) { segmentView = GuideSegmentViewState() }
        .modifier(GuideSegmentWindows(view: $segmentView, trip: session.trip))
        // 착지는 실패일 때만이다. 준비 중 시트는 곧 다음 단계 시트가 덮고, 그 사이 강제 착지 낭독이 직전 문장(택시 자동
        // 도착의 「…역에 도착했습니다.」)을 끊는다(접근성 감사 M1). 준비 중 → 실패는 버튼이 새로 생기는 전이라 착지가 안내다.
        .task { if failedStage != nil { await landStatus() } }
        .onChange(of: failedStage) { _, stage in
            guard stage != nil else { return }
            Task { await landStatus() }
        }
    }

    private var failedStage: JourneyStage? {
        if case .failed(let stage)? = session.journey?.phase { stage } else { nil }
    }

    private var segmentLine: String? {
        failedStage == nil ? nil : segmentView.viewed.map(session.segmentLine)
    }

    /// 넘겨 보기 — 첫 줄이 그 구간의 줄(돌아오면 실패 문장)로 바뀌고 커서가 거기 앉는다.
    private func view(_ index: Int) {
        segmentView.view(index, guided: session.guidedIndex)
        Task { await landStatus() }
    }

    /// 고른 구간부터 안내한다. 누른 버튼이 사라지므로 커서를 첫 줄로 먼저 옮긴다(`act`와 같다).
    private func start(_ index: Int) {
        statusFocused = true
        segmentView = GuideSegmentViewState()
        session.startSegment(index)
    }

    @ViewBuilder private func failedControls(_ stage: JourneyStage) -> some View {
        // 해결 수단(권한 철회·정밀 위치 꺼짐으로 끊긴 경우, §6.1) — 길찾기 탭의 같은 자리와 같은 버튼.
        switch session.journeyFailure?.resolution {
        case .settings?:
            Button(appLocalized("ios.common.openSettings")) { openAppSettings() }
        case .precise?:
            Button(appLocalized("ios.common.allowPrecise")) {
                Task { @MainActor in
                    if await LocationService.shared.requestTemporaryPreciseAccuracy() == .granted {
                        act(.retry)
                    }
                }
            }
        default:
            EmptyView()
        }
        // 출구 도보 시작 실패는 「자동차에 탔어요」가 곧 다음 단계라 재시도를 두지 않는다(§6.4 표) — 끊긴 경우는 둔다. 그 버튼이 없는
        // 안내(E97)에서는 늘 둔다.
        if stage != .egress || session.journeyFailure != nil || session.trip != nil {
            Button(appLocalized("guide.rerouteButton")) { act(.retry) }
        }
        if session.trip == nil {
            if stage == .taxiIn {
                Button(appLocalized("ios.journey.taxiDropped")) { act(.taxiDropped) }
            }
            if stage == .egress {
                Button(appLocalized("ios.journey.taxiBoarded")) { act(.taxiBoarded) }
            }
        }
    }

    /// 실패 버튼은 누르면 자기가 사라진다(실패 → 준비 중) — 커서를 남을 상태 문장으로 먼저 옮긴 뒤 전이한다(헌장 §5).
    /// 상태 문장이 「경로를 찾는 중입니다.」로 바뀌는 것이 곧 눌렸다는 신호다.
    private func act(_ event: JourneyEvent) {
        statusFocused = true
        session.journeyAction(event)
    }

    /// 시트 표시 애니메이션이 끝난 뒤 대입하고, 먹지 않았으면 한 번만 다시(`landBeaconStartFocus` 동형).
    private func landStatus() async {
        try? await Task.sleep(for: .milliseconds(400))
        statusFocused = true
        try? await Task.sleep(for: .milliseconds(600))
        if !statusFocused { statusFocused = true }
    }
}

/// 여정 시트의 상태 문장 — 띠바 요약도 같은 문장을 쓴다(둘로 적으면 드리프트한다).
@MainActor
func journeyStatusText(_ session: GuideSession) -> String {
    guard case .failed(let stage)? = session.journey?.phase else {
        return appLocalized("directions.loading")
    }
    // 그 모델이 낸 원인 문장(권한·정밀 위치)이 있으면 그것 — 다른 원인을 말하지 않는다(접근성 감사 M5).
    if let failure = session.journeyFailure { return appLocalized(failure.key) }
    switch stage {
    case .egress: return appLocalized("ios.journey.egressStartFailed")
    case .taxiIn, .taxiOut: return appLocalized("ios.journey.taxiOutFailed")
    // 대중교통 단계 준비가 복귀 시 30초를 넘긴 경우 — 택시 문장이 아니다.
    case .transit, .access: return appLocalized("route.transit.error")
    }
}
