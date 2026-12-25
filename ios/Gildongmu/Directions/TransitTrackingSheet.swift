import GildongmuKit
import SwiftUI

/// 대중교통 실시간 안내 시트(B2 §3.2·§5). BeaconTrackingSheet와 같은 계약 —
/// **시작이 곧 표시, 중지가 곧 닫힘(1:1)**, 스와이프·VoiceOver escape 닫기 = 최소화(N1).
///
/// 컨트롤은 국면별 집합(§4.2·§5): 대기=열차·차량 선택 목록(행위구 라벨·종착 차단·
/// 급행 병기), 승차 중=탑승 변경(잠금형), 도착=다음 구간 안내 시작. 공통=중지·상시 표시(신호 상태·마지막 갱신 —
/// 무통지 구간에도 상태가 보인다, §6.1)·구간 보기(A93: 도착 전에는 넘겨 보기만 하고 안내를 옮기지 않는다).
///
/// **착지 대상의 기본은 상태 문장 행이다**(E38 위원장 판정 2026-09-12): 시트 진입도, 국면 전이도,
/// 역 선택 취소 복귀도, 띠바 복귀도(E57 위원장 판정 Q1 2026-09-30) 전부 `SheetControl.status`. 예외는 **자기 질문을
/// 여는 화면**(역 선택·급행 확인·차량 선택 라벨)과 목적지 전환 상태 행뿐이다 — 그 자리는 착지 낭독이 곧 질문이라
/// 상태 문장으로 옮기면 무엇을 고르는지 모른 채 목록 위에 선다.
/// ⚠ 상태 문장과 국면 컨트롤 사이에는 **경유역 목록이 있다**(행 순서: 상태 → 경유역 → 컨트롤).
/// 다음 행동 버튼은 목록이 접혀 있으면 두 번, 펼쳐 두었으면 정차역 수 + 2번 스와이프 아래다
/// (판정 문언의 "한 번"은 사실이 아니었다 — a11y 감사 H2, 실승차 대본이 그 비용을 묻는다).
struct TransitTrackingSheet: View {
    let model: TransitGuideModel
    let onStop: () -> Void
    /// "남은 도보 안내 시작"(E34, spec 2026-09-11 §4.3)이 leg 종료 뒤 부르는 인계(`GuideSession.acceptWalkHandoff`).
    let onWalkHandoff: (() -> Void)?
    /// 장소 상세 앵커(스펙 2026-08-12 §2) — 모델은 라벨만 알므로 탭의
    /// trackedDestination 좌표를 받는다. nil이면 상세 시트는 열리지 않는다.
    let detailDest: BeaconDest?
    /// 목적지 전환 확정 통보(스펙 §5) — 후보 선택으로 세션이 실제 교체됐을 때만.
    let onDestinationCommitted: (DirectionsEndpoint) -> Void
    /// 최소화(N1) — 루트가 `isMinimized`를 올린다.
    let onMinimize: () -> Void

    /// 목적지 검색 시트(스펙 §4.1 1단) — 열린 동안 통지·톤 억제(받아쓰기 마이크).
    @State private var changeDestPresented = false
    /// 잘못 내림 복구의 「목록에 없는 역 찾기」 검색 시트(E78 §5-2).
    @State private var recoverySearchPresented = false
    /// 장소 상세 시트(스펙 2026-08-12 §2 + E33) — 안내 신호 유지(억제 없음). 목적지(제목 메뉴)와
    /// 지하철 경유역(경유역 행·상태 문장 언급)이 **같은 중첩 시트 하나**를 지난다(`.sheet(item:)`).
    /// ⚠ N1 M3가 기각한 것은 반대 방향(장소 상세가 떠 있는데 루트 안내 시트를 올리기)이다 —
    /// 안내 시트 위 장소 상세는 현행 정본(spec 2026-09-11 §1.2).
    @State private var detailPlace: Place?
    @Environment(\.openURL) private var openURL
    /// 경유역 상세의 노선 힌트(E44 spec §5.2) — 행을 누르는 순간의 leg `lineName`으로 확정한다. 시트 클로저에서
    /// `currentLeg`를 읽으면 목적지 상세에도 붙고, 상세가 열린 채 구간이 바뀌면 힌트가 바뀐다(설계 리뷰 M4).
    @State private var detailLineHint: String?
    /// 후보 항목 착지 — 항목 정체성 = routeKey(Bool equals 금지 정본).
    @AccessibilityFocusState private var focusedDestChangeRoute: String?
    /// 시트 고정 컨트롤의 착지 대상(A19, 2026-08-22). 종전엔 컨트롤마다 `Bool`
    /// 바인딩이 따로 있어, 사라진 버튼의 `true`가 남은 채 새 대상에 `true`를 대입하면
    /// 둘이 경합해 대입이 조용히 되돌아갔다(실승차 `reboardPromptFocus landed=false`
    /// 2/2). 옵셔널 단일 바인딩은 "다른 바인딩을 먼저 놓는다"를 구조로 만든다
    /// (`SearchView.applyRowFocus`의 교훈). 후보·경로 목록은 정체성 바인딩을 따로 둔다.
    ///
    /// ⚠ **전이 착지의 대상은 `status` 하나다**(E38 위원장 판정 2026-09-12: "시트에서 무엇을 누르든
    /// 커서는 상태 문장 행에 앉는다. 예외 없음"). 나머지 대상은 **자기 질문 화면을 여는 착지**만 남았다 —
    /// 그 화면의 헤딩·라벨이 곧 질문이라 착지 낭독이 답을 유도하는 자리다(상태 문장으로 옮기면 사용자가
    /// 무엇을 고르는지 모른 채 목록 위에 선다). 종전 대상 `advance`·`changeBoarding`·`boardAlready`·`title`은
    /// 그래서 사라졌다 — 되살리려면 위원장 판정부터 뒤집어야 한다.
    enum SheetControl: Hashable {
        /// 상태 문장 줄 — **모든 국면 전이·복귀 착지의 유일한 대상**(E38). 폴마다 내용이 바뀌지만 뷰
        /// 종류·정체성은 불변이라 포커스가 재생성으로 튕기지 않는다(E33과 같은 근거).
        case status
        /// 대기 목록 라벨 — pickVehicle 단계에선 라벨이 곧 질문("타고 계신 차량을 선택하세요")이고,
        /// 폴링으로 포커스가 얹힌 후보 행이 사라졌을 때의 목록 안 복귀 자리다(§13.4).
        case waitingLabel
        /// 역 선택 질문 헤딩 — 두 흐름 공용(승차 중 탑승 변경 A16 L3 · "이미 탑승" A34 ②).
        case reboardPrompt
        /// 급행 확인 프롬프트 헤딩(§6) — 펼친 직후 착지.
        case expressPrompt
        /// 급행 거절 상시 문장(§6) — 프롬프트 질문의 답이라 헤딩과 한 묶음(버튼이 사라진 자리).
        case expressBlocked
        /// 목적지 전환 후보 상태 행(조회 중·0건·오류, 스펙 §4.4).
        case destChangeStatus
        /// 잘못 내림 복구 상태 행(E78 §3.3 — 조회 중·위치 실패·조회 실패·경로 없음·안내 가능 경로 없음). 행이 사라지는 전이
        /// (역 목록·「다시 시도」)와 결과 도착의 착지 자리다.
        case recoveryStatus
        /// 넘겨 본 화면의 구간 줄(A93 D2). 보기 버튼을 누르면 그 버튼의 뜻이 바뀌므로 여기에 앉는다. 넘겨 보는 동안에는 상태
        /// 문장 행이 없어 상태 문장 착지도 이 줄로 온다.
        case legLine
    }
    @AccessibilityFocusState private var focusedControl: SheetControl?
    /// 착지 대상 중 지금 List에 **실현된** 것(A35 spec §4.1 ①). `landingTarget`의 onAppear/onDisappear가
    /// 유지한다 — List는 lazy라 화면 밖 행은 실현되지 않고 AX 트리에도 없다. 착지 헬퍼는 대입 전에
    /// 이것을 기다리고, 실패 사유(`notRendered`/`stolen`)를 이것으로 가른다.
    /// ⚠ **관찰 대상이 아닌 참조 상자**다(설계 리뷰 L2): `@State Set`이면 스와이프로 행이 실현 창을 드나들 때마다
    /// 시트 전체가 재렌더돼 고치려는 결함(포커스 흔들림)과 같은 계열이 된다. 착지 Task는 값을 읽기만 한다.
    /// **참조 카운트**인 이유(L3): 같은 대상이 뷰 둘로 교체될 때(전환 상태 3형·픽커 두 호출부) SwiftUI가 새 뷰의
    /// onAppear와 옛 뷰의 onDisappear 순서를 보장하지 않아 Set이면 화면에 있는데 빠질 수 있다.
    @State private var rendered = RenderedControls()
    /// 백그라운드에서 난 국면 전이의 착지 대상(A35 L4). VO 커서가 없는 배경에서 시도하지 않고 여기 적어 두었다가
    /// 전경 복귀에 한 번 착지한다(latest-wins). 시트 `.task`는 재표시에만 돌아 이 자리를 대신하지 못한다.
    @State private var deferredLanding: SheetControl?
    /// 커서가 올라탄 **국면 전용 버튼**(A47 소실 복구 — 웹 `focusLost` 동형). 읽기 전용이다: 대입하지 않고 관측 전이가
    /// 그 버튼의 국면을 끝낼 때 커서를 쥐고 있었는지만 본다(후보 행의 `focusedCandidate`와 같은 기제). 버튼마다 값이
    /// 다르다 — 같은 값을 두 버튼에 달면 한쪽이 새로 설 때 SwiftUI가 커서를 옮길 여지가 생긴다(증분 리뷰 M1).
    @AccessibilityFocusState private var focusedPhaseButton: PhaseButton?
    private enum PhaseButton: Hashable {
        case boardSelected, reselect, advance
        /// 이 버튼이 서는 국면. `advance`는 도착 국면의 [다음 구간 안내 시작]이다.
        var phase: TransitPhase {
            switch self {
            case .boardSelected, .reselect: .boarding
            case .advance: .arrived
            }
        }
    }
    /// 진행 중 착지의 대상 — 배경 전환·모달 등장이 그 시도를 끊고 `deferredLanding`으로 이월할 때 읽는다(코드 리뷰 M1).
    @State private var landingInFlight: SheetControl?
    /// 그 표식의 **소유자**(E38 코드 리뷰 MEDIUM-1). 종전엔 정리 시점에 `landingInFlight == target`으로
    /// 소유권을 판별했는데, E38로 대상이 대개 `.status` 하나가 되면서 **취소된 옛 Task가 새 Task의 표식을
    /// 자기 것으로 오인해 지운다**(목적지 전환 확정처럼 두 착지가 연달아 나는 경로에서 실재). 그러면
    /// 배경 전환이 진행 중 착지를 끊지 못해 VO 커서 없는 배경에서 3회 전부 실패로 기록되고, E38·A35의
    /// 유일한 합격 판정 축(`controlFocus … landed=`)이 오염된다. 세대는 대상과 달리 매 착지마다 다르다.
    @State private var landingGen = 0
    @Environment(\.scenePhase) private var scenePhase
    /// 포커스가 얹힌 후보의 정체성(항목 정체성 옵셔널 바인딩 — Bool equals 금지 정본).
    @AccessibilityFocusState private var focusedCandidate: String?
    /// 진행 중인 컨트롤 착지 작업 — 새 착지·국면 전이가 먼저 취소한다(지연 착지가
    /// 국면 전이를 추월해 사라진 컨트롤을 좇는 경로 차단, 설계 리뷰 M8).
    @State private var controlFocusTask: Task<Void, Never>?
    /// 경유역 목록 펼침(§14.1) — leg가 바뀌면 접는다(다음 구간의 목록은 다른 목록).
    @State private var viaExpanded = false
    /// 넘겨 본 자리(A93 D1). nil이면 안내 중인 구간이다. 안내·통지·톤은 이 값을 모른다.
    @State private var viewed: TransitViewed?
    /// 다른 경로 시트(E15-1 §5) — 목록 마지막 버튼이 연다.
    @State private var altRoutesPresented = false
    /// 역 전화 결과를 화면으로 띄우는 알림창(VoiceOver가 꺼져 있을 때만, E72). 도착 창과 동시에 서지 않게 시트가 든다.
    @State private var phoneNotice: String?
    /// 도착 창보다 먼저 떠 있는 것이 있는가.
    private var modalUp: Bool {
        detailPlace != nil || changeDestPresented || recoverySearchPresented || altRoutesPresented || phoneNotice != nil
    }

    /// 급행 확인 프롬프트 표시(spec 2026-09-02 §6) — "이미 탔어요" 뒤, 급행 집합이 있는 노선만.
    @State private var expressPromptActive = false

    var body: some View {
        // 접기 버튼은 제목 행 우측 아이콘(BeaconTrackingSheet 동형, 위원장 판정 2026-08-23).
        sheetBody
    }

    private var sheetBody: some View {
        ScrollViewReader { proxy in
            arrivalLayer(searchLayer(guideList(proxy: proxy), proxy: proxy), proxy: proxy)
        }
    }

    /// 도착 창·역 전화 알림창·다른 경로 시트(A93). 본문의 수식어가 한 식에 다 있으면 컴파일러가 타입을 풀지 못해 갈랐다.
    private func arrivalLayer(_ content: some View, proxy: ScrollViewProxy) -> some View {
        content
            // 도착 창을 세울 수 있는가(A93 D6): 시트가 다 펼쳐진 뒤, 그 위의 모달이 다 닫힌 뒤에만 참이다 — 전환 중에 알림창을 올리면
            // SwiftUI가 조용히 버린다.
            .task(id: modalUp) {
                model.setArrivalPromptHost(ready: false)
                guard !modalUp else { return }
                try? await Task.sleep(for: .milliseconds(600))
                guard !Task.isCancelled else { return }
                model.setArrivalPromptHost(ready: true)
            }
            // 도착 창(A93 D5) — 도착 국면에서 유도한다. 안내 시트에 붙인다(루트에 붙이면 시트 위로 서지 못한다).
            .alert(
                model.arrivalPromptText?.title ?? "",
                isPresented: Binding(
                    get: { model.arrivalPromptPresented }, set: {
                        // 앱이 가려지거나 재관측으로 스스로 닫힌 것은 답이 아니다.
                        if !$0, model.arrivalPromptPresented { model.answerArrivalPrompt() }
                    })
            ) {
                if let startNextLabel {
                    Button(startNextLabel) { startNext() }
                } else {
                    Button(appLocalized("beacon.stop")) { onStop() }
                }
                Button(appLocalized("transitGuide.arrivalLater"), role: .cancel) {
                    model.answerArrivalPrompt()
                    landControlFocus(.status, proxy: proxy)
                }
            } message: {
                Text(model.arrivalPromptText?.message ?? "")
            }
            // 재관측으로 창이 스스로 닫혔다(도착 → 승차 중) — 창에 있던 커서가 갈 곳은 상태 문장이다.
            .onChange(of: model.arrivalPromptPresented) { _, presented in
                if !presented, model.state?.phase == .riding { landControlFocus(.status, proxy: proxy) }
            }
            .alert(
                phoneNotice ?? "",
                isPresented: Binding(get: { phoneNotice != nil }, set: { if !$0 { phoneNotice = nil } })
            ) {
                Button(appLocalized("actions.close"), role: .cancel) {}
            }
            // 다른 경로(E15-1 §5). 바꿨으면 새 경로의 상태 문장에 앉는다(E38).
            .sheet(isPresented: $altRoutesPresented, onDismiss: {
                // 하위 시트가 연 조회를 폐기한다 — 늦은 응답이 모델에 남지 않게.
                if let token = model.pendingAltRoutes?.token { model.cancelAltRoutes(token: token) }
                guard let target = deferredLanding else { return }
                deferredLanding = nil
                landControlFocus(target, proxy: proxy, note: "note=deferred")
            }) {
                TransitAltRoutesSheet(model: model) { deferredLanding = .status }
            }
    }

    /// 목적지 검색과 복구 역 검색 시트.
    private func searchLayer(_ content: some View, proxy: ScrollViewProxy) -> some View {
        content
            // 목적지 검색(스펙 §4.1 1단): 선택은 아직 아무것도 확정하지 않는다 —
            // 사이드 채널 후보 조회만 시작한다(취소 시 전체 무효).
            .sheet(isPresented: $changeDestPresented) {
                DirectionsEndpointSearchView(target: .to) { endpoint in
                    guard case .place(let label, let lat, let lng, let roman) = endpoint else { return }
                    model.prepareDestinationChange(
                        dest: BeaconDest(lat: lat, lng: lng), label: label, labelRoman: roman)
                }
            }
            .onChange(of: changeDestPresented) { _, presented in
                // 검색 시트에 받아쓰기 마이크가 있다 — 열린 동안 통지·톤 억제(스펙 §5.4).
                model.outputSuppressed = presented
                // 시트가 닫히고 전환이 준비 중이면 상태 행 착지(스펙 §4.4). 그 밖엔 시트가 떠 있던 동안 이월된 착지.
                if !presented, model.pendingDestChange != nil {
                    landControlFocus(.destChangeStatus, proxy: proxy)
                } else if !presented, let target = deferredLanding {
                    deferredLanding = nil
                    landControlFocus(target, proxy: proxy, note: "note=deferred")
                }
            }
            // 잘못 내림 복구의 역 검색(E78 §5-2) — 지하철역만 받는다. 고르면 그 역에서 다시 조회한다(취소면 역 목록 그대로).
            .sheet(isPresented: $recoverySearchPresented) {
                DirectionsEndpointSearchView(recoveryStation: { station in
                    model.recoverFrom(searchedStation: station.lat, lng: station.lng)
                })
            }
            .onChange(of: recoverySearchPresented) { _, presented in
                // 검색 시트에 받아쓰기 마이크가 있다 — 열린 동안 통지·톤 억제(목적지 검색과 같은 계약).
                model.outputSuppressed = presented
                // 떠 있던 동안 이월된 착지(대개 조회 중 행) — 취소로 닫혔으면 이월이 없고 시스템이 「목록에 없는 역 찾기」로 되돌린다.
                if !presented, let target = deferredLanding {
                    deferredLanding = nil
                    landControlFocus(target, proxy: proxy, note: "note=deferred")
                }
            }
    }

    private func guideList(proxy: ScrollViewProxy) -> some View {
        List {
            if model.state != nil {
                Section {
                    // 제목 행(E74, 정식판 졸업 E75): 제목·접기 + 밀기 동작(목적지 바꾸기·상세). 경유지·경로 새로고침은
                    // 대중교통에 없다(ODsay가 경유역을 받지 않는다, N4 · E75 판정 7). 여정 단계(E70)는 하차역·출구가 계획의
                    // 일부라 목적지를 바꾸지 않는다.
                    GuideTitleActionsRow(
                        heading: appLocalized("beacon.transitHeading"),
                        label: bilingual(model.destinationLabel, roman: model.destinationRoman),
                        onCall: destinationTelURL.map { url in { model.touchUserAction(); openURL(url) } },
                        waypoint: nil,
                        onRemoveWaypoint: nil,
                        onChangeDestination: GuideSession.shared.journey == nil
                            ? { changeDestPresented = true } : nil,
                        onShowDetail: showDestinationDetail,
                        onMinimize: onMinimize)
                    if let viewed {
                        viewedRows(viewed, proxy: proxy)
                    } else {
                        statusRows
                        remainingRow
                        if let leg = model.currentLeg { viaStopsRows(leg: leg, currentIndex: model.viaStopHereIndex) }
                        phaseControls(proxy: proxy)
                        // 대기 국면은 상태 문장이 탈 칸을 말하고(E95 ①), 도착 국면은 도착 창이 출구를 말한다.
                        if let state = model.state, state.phase == .boarding || state.phase == .riding,
                           let leg = model.currentLeg {
                            alightPrepRow(leg)
                        }
                    }
                }
                if viewed == nil { surroundingsSection(proxy: proxy) }
                destChangeSection(proxy: proxy)
                // 복합 경로(E70)의 대중교통 단계는 하차역·출구가 계획의 일부라 다른 경로로 바꾸지 않는다.
                if viewed == nil, model.overview?.alternativesOffered == true, GuideSession.shared.journey == nil {
                    Section {
                        Button(appLocalized("transitGuide.viewAlternatives")) {
                            model.touchUserAction()
                            altRoutesPresented = true
                        }
                    }
                }
            }
            // ⚠ 인계 제안 화면("대중교통 구간이 끝났습니다…" + 시작·닫기)은 2026-09-11 E34로 삭제됐다 —
            // 마지막 leg의 버튼이 곧 인계라 도달 경로가 없다(`onWalkHandoff`는 세션 시작 뒤 항상 non-nil).
        }
        // 안내 종료는 목록 밖 최하단 고정(GuideStopButton 주석).
        .safeAreaInset(edge: .bottom) {
            if model.state != nil {
                GuideStopButton(tall: false, action: onStop)
            }
        }
        // 시트 열림 착지 — 띠바에서 돌아온 시트도 같다(E57 위원장 판정 Q1 2026-09-30, 종전 접기 버튼 착지 폐기).
        // 지금 탄 열차에서 시작한 안내(E71 R9)의 첫 열림만 첫 행동이 열차 고르기라 그 질문 라벨에 앉는다(일회성 표식 —
        // 띠바 복귀는 E38대로 상태 문장). 라벨이 서지 않는 갈래(`controlExists`)는 기본값인 상태 문장으로(안 그러면
        // `vanished`로 끝나 착지도 폴백도 없다).
        // List 수준 `.task`라 대상 뷰 `.task` 금지(A35 트리거 결손)의 예외다(가드가 이 한 줄을 면제한다).
        .task { landControlFocus(model.consumeAboardStartLanding() && controlExists(.waitingLabel) ? .waitingLabel : .status, proxy: proxy) }
        .onChange(of: model.state?.legIndex) { viaExpanded = false }
        // 안내 구간·경로가 바뀌거나 도착·복구가 시작되면 안내 중인 구간으로 돌아온다(A93 D1). 아래 착지들보다 먼저다.
        .onChange(of: ViewResetKey(
            legIndex: model.state?.legIndex, routeGen: model.routeGen, arrival: model.arrivalPromptDue,
            recovery: model.pendingRecovery?.phase, recoveryOutcome: model.recoveryOutcome)) { viewed = nil }
        // 경유역 목록을 펼치는 순간 그 구간 역의 전화번호를 일괄 조회한다(E44 spec §6, 리뷰 M6).
        .onChange(of: viaExpanded) { _, expanded in
            if expanded { prefetchViaPhones() }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background:
                // 진행 중 착지는 VO 커서 없는 배경에서 전부 실패로 기록된다 — 끊고 전경 복귀로 이월(코드 리뷰 M1).
                if let inFlight = landingInFlight {
                    controlFocusTask?.cancel()
                    landingInFlight = nil
                    deferredLanding = inFlight
                    transitGuideLog("controlFocus target=\(inFlight) reason=background deferred=true note=inFlight")
                }
            case .active:
                if let target = deferredLanding {
                    deferredLanding = nil
                    landControlFocus(target, proxy: proxy, note: "note=deferred")
                }
            default:
                break
            }
        }
        // 시트 최소화(N1)는 콘텐츠 뷰 파괴다 — `@State` Task 핸들은 사라져도 Task는 돈다(코드 리뷰 M2). 끊는다.
        .onDisappear {
            controlFocusTask?.cancel()
            model.setArrivalPromptHost(ready: false)
        }
        // 역 선택 화면 착지(A35 §4.1 ③): 트리거는 **화면이 열리는 상태 변화**다. 종전엔 프롬프트 헤딩 자체의
        // `.task`가 불렀는데, 헤딩이 경유역 목록 아래라 실현되지 않으면 시도 자체가 없었다(로그에 남는
        // 시도는 실현된 것만 — 표본 편향). 두 흐름(승차 중 탑승 변경·이미 탑승 pickStation) 공용.
        .onChange(of: model.reboardPickerActive) { _, active in
            if active { landControlFocus(.reboardPrompt, proxy: proxy) }
        }
        .onChange(of: model.aboardStep) { _, step in
            if step == .pickStation { landControlFocus(.reboardPrompt, proxy: proxy) }
        }
        // 잘못 내림 복구(E78): 역 질문이 버튼 자리를 대신하면 질문 헤딩으로, 역을 골라 목록이 사라지면 조회 중 행으로. 버스의 첫
        // 누름은 버튼이 그대로라 착지하지 않는다(모델의 `.high` 통지가 응답이다). 검색 시트 위의 선택은 닫힘 이월이 맡는다.
        .onChange(of: model.pendingRecovery?.phase) { old, new in
            if new == .pickStation {
                landControlFocus(.reboardPrompt, proxy: proxy)
            } else if new == .loading, old == .pickStation {
                landControlFocus(.recoveryStatus, proxy: proxy)
            }
        }
        // 시한이 역 질문을 거뒀다(누른 버튼 없이 목록이 사라진다) — 열린 역 검색 시트를 닫고(거기서 고른 역은 버려진다) 상태 문장으로.
        // 시트가 떠 있으면 착지는 이월돼 닫힘이 소비한다.
        .onChange(of: model.recoveryWithdrawnSeq) {
            if recoverySearchPresented {
                deferredLanding = .status
                recoverySearchPresented = false
            } else {
                landControlFocus(.status, proxy: proxy)
            }
        }
        // 결과 행(실패·경로 없음) — 조회 중 행이 바뀐 같은 자리에 착지. 채택은 국면 전이 착지가 맡는다(결과 nil).
        .onChange(of: model.recoveryOutcome) { _, outcome in
            if outcome != nil { landControlFocus(.recoveryStatus, proxy: proxy) }
        }
        // 급행 확인 프롬프트(§6)는 연 국면 세대에 묶인다 — 경로 교체(waiting→waiting)도 세대가 바뀐다(코드 리뷰 #4).
        .onChange(of: model.state?.phaseGen) { expressPromptActive = false }
        // 키는 국면 + 사용자 전이 순번(A47) — 순번만 바뀐 커밋(대기 → 다음 구간 대기처럼 국면이 같은 사용자
        // 전이)도 여기로 온다. 순번이 그대로인 국면 변화가 관측 전이다.
        .onChange(of: PhaseTransitionKey(phase: model.state?.phase, userSeq: model.userTransitionSeq)) { old, new in
            // 국면이 바뀌면 진행 중 착지는 낡은 대상을 좇는다 — 먼저 끊는다.
            controlFocusTask?.cancel()
            // 급행 확인 프롬프트는 대기 국면 전용(§6) — 국면이 바뀌면 접는다.
            expressPromptActive = false
            let byUser = new.userSeq != old.userSeq
            let lostFocus = old.phase != nil && focusedPhaseButton?.phase == old.phase
            let target = phaseTransitionLanding(
                previous: old.phase, phase: new.phase, byUser: byUser, lostFocus: lostFocus)
            // 소실 복구 착지는 로그로 가른다 — 실기기에서 바인딩이 그 순간 값을 들고 있는지가 판정 축이다.
            if let target {
                landControlFocus(target, proxy: proxy, note: !byUser && lostFocus ? "lost=phaseButton" : "")
            }
        }
        .onChange(of: model.pendingDestChange?.phase) { _, phase in
            guard let phase else { return }
            switch phase {
            case .loaded(let result):
                landFirstDestChangeRouteFocus(proxy, result: result)
            case .empty, .failed:
                // 조회 중 행이 사라지는 전이(헌장 §5) — 같은 자리 문구 행에 착지.
                landControlFocus(.destChangeStatus, proxy: proxy)
            case .loading:
                break  // 검색 시트 닫힘 onChange가 이미 착지를 맡았다
            }
        }
        // 장소 상세(스펙 §2·E33): 표준 중첩 시트, 안내 신호 유지. 길찾기 진입 버튼은 숨긴다 —
        // 목적지는 이미 그곳으로 안내 중이고, 경유역은 시트 뒤 길찾기 폼을 조작해 보이지 않는 상태
        // 변화를 만든다(같은 게이트라 "여기로 목적지 변경"도 숨는다 — 그 일은 제목 메뉴가 맡는다).
        // 닫힌 뒤 VO 커서 복원은 시스템 몫(표시 직전 요소) — 별도 착지 코드 없음(실기기 판정 §7 ②).
        .sheet(item: $detailPlace, onDismiss: {
            // 상세가 떠 있던 동안의 국면 전이 착지는 여기서 한 번(a11y 감사 A1).
            // 이월이 없으면 시스템이 표시 직전 요소(눌렀던 행)로 커서를 되돌린다(실기기 판정 §7 ②).
            guard let target = deferredLanding else { return }
            deferredLanding = nil
            landControlFocus(target, proxy: proxy, note: "note=deferred")
        }) { place in
            PlaceDetailSheet(place: place, showsDirectionsEntry: false, stationLineHint: detailLineHint)
        }
    }

    /// 주변 확인(E15-2, spec 2026-08-23-transit-surroundings-anchor §4). 앵커는 Kit 판정
    /// (`transitSurroundingsAnchor(state:leg:)`) — **원시** 조망 판정(`transitOverviewHere`, 실시간 열차 위치 후처리 전)이
    /// 역으로 확정됐을 때만 현재역, 그 밖은
    /// 하차역. 도보 시트와 달리 앵커가 둘 중 하나로 바뀌므로 **어느 역 주변인지가 곧
    /// 정보**라 헤더가 그 역을 말한다. 본 Section 뒤에 두는 이유: 대기 후보·탑승 변경
    /// 같은 자주 쓰는 컨트롤 앞에 끼우면 SR 읽기 순서 비용이 커진다. 하차역 좌표가
    /// 없으면(정차역 목록 미보유) 섹션 자체를 내지 않는다. 앵커가 바뀌면
    /// `SurroundingsSceneSection`의 `onChange(of: anchorKey)`가 지난 역 장면을 버린다.
    @ViewBuilder private func surroundingsSection(proxy: ScrollViewProxy) -> some View {
        // ⚠ 앵커는 도착 유래 판정 그대로다(E35 접근성 감사 M1) — 실시간 위치를 따르면 승차 내내 역마다 앵커가
        // 바뀌어 사용자가 연 장면을 읽는 도중에 버리고(포커스 튐), 하차역 주변 미리 듣기가 막힌다.
        if let state = model.state, let leg = model.currentLeg,
           let anchor = transitSurroundingsAnchor(state: state, leg: leg) {
            Section {
                SurroundingsSceneSection(
                    anchor: (lat: anchor.stop.lat, lng: anchor.stop.lng), proxy: proxy)
            } header: {
                Text(surroundingsHeading(anchor))
                    .accessibilityAddTraits(.isHeader)
            }
        }
    }

    private func surroundingsHeading(_ anchor: TransitSurroundingsAnchor) -> String {
        switch anchor {
        case let .currentStation(s): appLocalized("transitGuide.surroundingsAnchorCurrent", s.name)
        case let .alightStop(s): appLocalized("transitGuide.surroundingsAnchorAlight", s.name)
        }
    }

    /// 새 경로 후보 섹션(스펙 §4). 확정 전이라 메인 컨트롤(옛 목적지 안내)은 그대로
    /// 남는다 — 중간 상태를 만들지 않는 것이 계약이고, 두 섹션 공존이 그 표현이다.
    @ViewBuilder private func destChangeSection(proxy: ScrollViewProxy) -> some View {
        if let pending = model.pendingDestChange {
            Section {
                switch pending.phase {
                case .loading:
                    landingTarget(Text(appLocalized("ios.transitGuide.destChangeLoading")), .destChangeStatus)
                case .empty:
                    // 3-state: 경로 없음 ≠ 조회 실패. 출구는 취소뿐(재시도는 메뉴 재진입).
                    landingTarget(Text(appLocalized("ios.transitGuide.destChangeNone")), .destChangeStatus)
                case .failed:
                    landingTarget(Text(appLocalized("ios.transitGuide.destChangeError")), .destChangeStatus)
                case .loaded(let result):
                    ForEach(transitRouteEntries(result), id: \.route.routeKey) { entry in
                        // 후보 선택 = 확정(§4.1 2단). 라벨은 결과 목록과 같은 조립
                        // (이름+요약)이라 VO 로터에서 같은 것으로 들린다.
                        Button(joinText(entry.name, transitSummaryText(entry.route.summary))) {
                            if model.commitDestinationChange(entry.route) {
                                onDestinationCommitted(.place(
                                    label: pending.label,
                                    lat: pending.dest.lat, lng: pending.dest.lng))
                                // 넘겨 보던 화면은 새 경로와 함께 사라진다 — 먼저 되돌려야 착지 대상이 상태 문장이다.
                                viewed = nil
                                landControlFocus(.status, proxy: proxy)
                            } else {
                                // stale 재조회(§4.2) — 선택 행들이 사라지고 조회 중
                                // 상태 행으로 돌아간다(헌장 §5 선점).
                                landControlFocus(.destChangeStatus, proxy: proxy)
                            }
                        }
                        .accessibilityFocused($focusedDestChangeRoute, equals: entry.route.routeKey)
                    }
                }
                Button(appLocalized("ios.transitGuide.destChangeCancel")) {
                    model.cancelDestinationChange()
                    landControlFocus(.status, proxy: proxy)
                }
            } header: {
                Text(appLocalized("ios.transitGuide.destChangeHeading", pending.label))
                    .accessibilityAddTraits(.isHeader)
            }
        }
    }

    /// 국면 전이 관측 키(A47) — 국면과 사용자 전이 순번(`TransitGuideModel.userTransitionSeq`).
    private struct PhaseTransitionKey: Equatable {
        let phase: TransitPhase?
        let userSeq: Int
    }

    /// 보는 자리를 되돌리는 키(A93 D1).
    private struct ViewResetKey: Equatable {
        let legIndex: Int?
        let routeGen: Int
        let arrival: Bool
        let recovery: TransitGuideModel.PendingRecovery.Phase?
        let recoveryOutcome: TransitGuideModel.RecoveryOutcome?
    }

    /// 국면 전이의 착지 대상 — **기본은 상태 문장 하나이고**(E38 위원장 판정 2026-09-12: "시트에서
    /// 무엇을 누르든 커서는 상태 문장 행에 앉는다"), 예외는 **차량 선택 목록으로 가는 사용자 전이 하나**뿐이다.
    /// 종전처럼 전이마다 다음 행동 버튼을 고르지 않는다(arrived→"다음 구간 안내 시작", →riding→탑승 변경은 폐기).
    ///
    /// **착지 여부는 전이의 출처가 가른다**(A47 위원장 판정 2026-09-26, 웹 `TransitGuidePanel` 동형): 사용자
    /// 입력이 일으킨 전이(차량 선택·[선택한 열차에 탔어요]·고른 열차로 직행·탑승 변경과 그 취소·[다음 구간 안내 시작]·
    /// 하차역 선언 — 누른 버튼이 사라진다)는 전부 착지하고, 폴 응답이 일으킨 관측 전이는 도착만 착지한다.
    /// ⚠ **관측 boarding → riding 승격은 착지가 아니다**(N3 ① 구현 리뷰 M1): 커서는 이미 상태 문장에 앉아
    /// 있으므로 착지시키면 듣던 문장을 끊는 포커스 강탈이 된다. 승격 사실은 통지가 말한다(arrived→riding
    /// 자동 복귀도 같은 이유). 같은 쌍의 사용자 선언은 누른 버튼이 사라지므로 착지한다 — 그래서 쌍이 아니라 출처다.
    /// 관측 전이가 **커서를 쥔 국면 버튼**을 없앴으면(boarding의 [선택한 열차에 탔어요]·[다른 차량 선택] 위에서 승격,
    /// 추정 도착의 [다음 구간 안내 시작] 위에서 재관측) 강탈이 아니라 잃은 포커스의 복구다(헌장 §5, 웹 a11y 감사 M1 동형 —
    /// SwiftUI List는 사라진 요소 대신 시트 맨 위로 커서를 보내기도 한다). 남은 컨트롤 위의 커서는 그대로.
    private func phaseTransitionLanding(
        previous: TransitPhase?, phase: TransitPhase?, byUser: Bool, lostFocus: Bool
    ) -> SheetControl? {
        guard let phase, phase != .done else { return nil }
        if byUser {
            if phase == .waiting {
                // 차량 선택 목록으로 가는 전이라 **그 화면의 질문 라벨**에 앉는다(위원장 판정 2026-09-12 —
                // "이미 탑승" 흐름이 같은 목록에 다른 문으로 들어가면서 라벨에 착지하므로, 두 문의 착지를
                // 같은 자리로 맞춘다. 목록 라벨은 곧 "어느 차량을 고르는가"라는 질문이다).
                // ⚠ 목록이 서지 않는 갈래(지방버스 근사 잠금·추적 불가·역 선택 단계)엔 그 라벨이 없다 —
                // 그때는 기본값인 상태 문장으로(안 그러면 `vanished`로 끝나 착지도 폴백도 없다).
                return controlExists(.waitingLabel) ? .waitingLabel : .status
            }
            return .status
        }
        // 관측 도착 — [다음 구간 안내 시작]이 아니라 도착을 말하는 문장이 착지점이다(E38 판정 문언).
        if phase == .arrived, previous != .arrived { return .status }
        if lostFocus { return .status }
        return nil
    }

    /// 첫 후보 착지(스펙 §4.4) — 도착 통지는 내지 않는다(착지 낭독이 첫 후보를 읽는다).
    private func landFirstDestChangeRouteFocus(_ proxy: ScrollViewProxy, result: TransitRouteResult) {
        guard let first = transitRouteEntries(result).first?.route.routeKey else { return }
        Task { @MainActor in
            proxy.scrollTo(first)
            try? await Task.sleep(for: .milliseconds(400))
            focusedDestChangeRoute = first
            try? await Task.sleep(for: .milliseconds(600))
            guard focusedDestChangeRoute != first else { return }
            focusedDestChangeRoute = first
        }
    }

    /// 경유역 목록 1단계(§14.1, 피드백 #3): 기보유 viaStops의 정적 표시 — 추가
    /// upstream 0회. 항목 무헤딩(도착편 관례)·단일 텍스트, 승차·하차 라벨과 현재
    /// 위치(arvlMsg3 매칭, 지하철 잠금 추적에서만)를 쉼표로 흡수. 펼침 시맨틱은
    /// DisclosureGroup이 정본(시뮬 무라벨 셰브런은 아티팩트 — 실기기 비문제).
    /// 단계 공개(더 보기) 비적용: 정적 텍스트라 절단 너머가 행동을 바꾸지 않는다.
    ///
    /// **지하철 leg의 각 행은 행 전체가 그 역의 장소 상세를 여는 버튼**(E33 — 행 하나 = 역 하나인 목록 행이라
    /// 장소 목록 행의 링크 행과 같은 모양이다). 라벨 뷰는 종전 단일 `Text` 그대로라 한 줄 = 한 객체가 유지되고, VO는
    /// "{역}, 승차, 버튼"으로 읽는다. 버스 leg는 종전 `Text`(정류장 상세는 범위 밖, spec §2).
    /// 지하철 행의 "전화 걸기"(E44 → E72 밀기 버튼)는 하위 뷰 `ViaStopStationRow`가 단다 — 저장소를 시트 본문이 읽지 않게.
    /// `currentIndex`는 지금 있는 역의 자리다 — 넘겨 본 구간엔 없다(nil).
    @ViewBuilder private func viaStopsRows(leg: TransitGuideLeg, currentIndex: Int?) -> some View {
        if !leg.viaStops.isEmpty {
            DisclosureGroup(isExpanded: $viaExpanded) {
                // 현재역 인덱스(E35): 도착 `arvlMsg3`와 실시간 열차 위치 중 큰 값 — 판정은 모델 한 곳(조인은 한국어 원문).
                let display = model.displayLeg(leg, useOverride: false)
                // `display.stops`는 `leg.viaStops.map(stopLabel)`이라 인덱스가 1:1 — 상세 진입은 원본 stop(좌표·ID).
                ForEach(Array(display.stops.enumerated()), id: \.offset) { index, stop in
                    let isAlight = index == display.stops.count - 1
                    let line = Text(TransitGuideTextRenderer.render(transitViaStopLine(
                        isEn: transitGuideIsEn, stop: stop,
                        role: index == 0 ? "board" : isAlight ? "alight" : "via",
                        here: index == currentIndex,
                        // 하차역 행에 출구 번호 병기(E25) — 정적 표시, 통지 없음.
                        exit: isAlight ? display.exitAlight : nil)))
                    if leg.mode == "subway" {
                        ViaStopStationRow(
                            stop: leg.viaStops[index], lineName: leg.lineName, label: line,
                            onNotice: { phoneNotice = $0 }
                        ) {
                            openStationDetail(leg.viaStops[index], lineName: leg.lineName, source: "via")
                        }
                    } else {
                        line
                    }
                }
            } label: {
                // 개수는 이동 역 수(승차역 제외 = viaStops − 1) — 목록은 승차·하차역을 다 싣지만 "경유역 N개"의
                // 관례와 경로 브리핑의 ODsay `stationCount`가 이 수다(웹 `TransitGuidePanel`과 동일).
                Text(appLocalized(
                    leg.mode == "subway" ? "transitGuide.viaStopsTrain" : "transitGuide.viaStopsBus",
                    max(0, leg.viaStops.count - 1)
                ))
            }
        }
    }

    @ViewBuilder private var statusRows: some View {
        if let state = model.state, let leg = model.currentLeg {
            // 상시 표시(통지 채널 밖) — 통지와 같은 조립기 공유(§12.3: 완성 문장
            // 공백 연결, 쉼표 조립(joinText)은 이중 구두점을 만들어 폐기). 여전히
            // 한 줄 = 한 접근성 객체(단일 텍스트).
            let text = model.statusLineText(state: state, leg: leg, now: model.positionClock)
            // 문장 안 역명(E33 → E72 위원장 판정 3, 2026-10-17): 이름에만 링크(시각 탭) + 커스텀 액션
            // "{역} 상세 보기"(VO, 역순 선언 = 등장 순 노출). 뷰는 언제나 같은 `Text`라(줄 전체 버튼 갈래 없음) 폴마다
            // 언급 수가 오가도 포커스가 얹힌 줄이 파괴·재생성되지 않는다(헌장 §5, 설계 리뷰 E2). 지하철 leg에서만 판정한다.
            let mentions = leg.mode == "subway" ? transitStationMentions(in: text, stops: leg.viaStops) : []
            let display = model.displayLeg(leg, useOverride: false)
            // 링크는 **역 정체성**(`viaStops` 순번)에 결박한다 — 문장이 폴마다 바뀌어도 링크 글자와 여는 역은 같은 렌더의
            // 같은 값이라, 누른 이름의 역이 열린다. 문장엔 그 역의 한국어·영문 이름 중 하나가 들어 있으므로 둘 다 넘긴다.
            let linkNames = mentions.flatMap { i in [leg.viaStops[i].name, leg.viaStops[i].nameEn].compactMap { $0 } }
            let linkOwners = mentions.flatMap { i in Array(repeating: i, count: leg.viaStops[i].nameEn == nil ? 1 : 2) }
            let viaStops = leg.viaStops
            // 착지 대상(N3 ① §4.3): 차량 선택 전이가 여기 앉는다. 줄 내용은 폴마다 바뀌지만
            // 뷰 종류·정체성은 불변이라 포커스가 재생성으로 튕기지 않는다(E33과 같은 근거).
            // guard:allow — 노선 이름(조인 필드)은 표시하지 않고 링크를 걸지 않을 자리로만 쓴다(「신림선」 안의 「신림」).
            landingTarget(
                distanceText(
                    InlineTargets.linked(
                        AttributedString(text), names: linkNames, avoiding: [leg.lineName, leg.lineNameEn].compactMap { $0 }),
                    spoken: text),
                .status)
                .foregroundStyle(.secondary)
                .inlineTargetTaps(count: linkOwners.count) { position in
                    openStationDetail(viaStops[linkOwners[position]], lineName: leg.lineName, source: "statusLink")
                }
                // 역마다 「상세 보기」(E72)와 「전화 걸기」(E95 ②). 상세 라벨은 문장 계층(descriptor)을 지나 영문이 없으면
                // 라벨 전체가 ko(설계 리뷰 E1). 전화 라벨은 번호 상태로 갈려 저장소를 읽으므로 수정자 안에서 만든다.
                .modifier(StatusStationActions(
                    stations: mentions.map { index in
                        StatusStationActions.Station(
                            stop: leg.viaStops[index],
                            openLabel: TransitGuideTextRenderer.render(
                                transitOpenStationLine(isEn: transitGuideIsEn, station: display.stops[index])),
                            name: transitGuideIsEn
                                ? (display.stops[index].en ?? display.stops[index].ko) : display.stops[index].ko)
                    },
                    lineName: leg.lineName,
                    onOpen: { stop in openStationDetail(stop, lineName: leg.lineName, source: "status") }))
        }
    }

    /// 남은 정거장·환승·시간 한 줄(E95 ③) — 상태 문장 바로 다음. 도착 시각이 흐르는 시간을 따라가도록 30초마다 다시 센다
    /// (뷰 종류는 언제나 같은 `Text`라 포커스가 얹혀 있어도 튀지 않는다). 조회형 정보라 통지하지 않는다.
    @ViewBuilder private var remainingRow: some View {
        // 줄이 있는지는 시각과 무관하다(국면·남은 도보만 가른다) — 밖에서 갈라 빈 행이 생기지 않게.
        if model.remainingText(now: model.positionClock) != nil {
            TimelineView(.periodic(from: .now, by: 30)) { context in
                if let text = model.remainingText(
                    now: max(context.date.timeIntervalSince1970 * 1000, model.positionClock)) {
                    Text(text).foregroundStyle(.secondary)
                }
            }
        }
    }

    /// 지하철 경유역의 장소 상세(E33): 좌표·ID·한국어 이름으로 곧장 연다(이름 재검색 없음). 사용자 조작이라
    /// 유휴 시계를 되돌린다(E36 `touchUserAction`). 노선 힌트는 여기서 확정한다(E44 §5.2).
    private func openStationDetail(_ stop: TransitLegStop, lineName: String, source: String) {
        model.touchUserAction()
        transitGuideLog("stationDetail open station=\(stop.name) source=\(source)")
        detailLineHint = lineName
        detailPlace = transitStopPlace(stop)
    }

    /// 펼친 경유역 목록의 전화번호 일괄 조회(E44 §6). 지하철 leg만.
    private func prefetchViaPhones() {
        guard let leg = shownLeg, leg.mode == "subway" else { return }
        StationPhoneStore.shared.prefetch(stops: leg.viaStops, lineName: leg.lineName)
    }

    @ViewBuilder private func phaseControls(proxy: ScrollViewProxy) -> some View {
        if let state = model.state, let leg = model.currentLeg {
            if state.signal == .untrackable {
                Text(appLocalized("transitGuide.untrackable"))
                    .foregroundStyle(.secondary)
            } else if state.phase == .waiting {
                waitingList(leg: leg, previousLock: state.previousLock, proxy: proxy)
            } else if state.phase == .boarding {
                // 차량을 골랐고 승차 정류소 도착을 기다린다(N3). 도착 관측이 riding 승격을
                // **자동으로** 하므로 선언 버튼은 서지 않는다(위원장 판정 2026-09-10) —
                // 관측이 끝났거나 고른 열차의 확인을 기다리거나 그 열차가 떠난 것으로 관측된 뒤
                // (`boardingManualAvailable` 래치, Kit `transitBoardingDeclareOffered`)에만 수동 진행 수단을 낸다.
                // 그 사이 실제로 타 버렸으면 [다른 차량 선택] → 대기 국면 [이미 탔어요]가
                // 탈출구다(spec §5 — 실제 탄 열차를 다시 지목하므로 더 정확한 잠금이 된다).
                if model.boardingManualAvailable {
                    // 키는 호출마다 리터럴로 쓴다 — 삼항을 호출 안에 넣으면 카탈로그 키 린터가 참조로 세지 못한다.
                    Button(leg.mode == "subway"
                        ? appLocalized("transitGuide.boardSelected")
                        : appLocalized("transitGuide.boardSelectedBus")) { model.confirmBoarded() }
                    .accessibilityFocused($focusedPhaseButton, equals: .boardSelected)
                }
                Button(appLocalized("transitGuide.reselectVehicle")) { model.changeBoarding() }
                    .accessibilityFocused($focusedPhaseButton, equals: .reselect)
            } else {
                if state.phase == .riding, leg.trackMode != .tagoBus {
                    if model.reboardPickerActive {
                        // 승차 중 탑승 변경(A16 L3): 하차역이면 도착 선언(A37 ②), 그 밖은 그 역 기준 재선택.
                        stationPicker(
                            leg: leg, proxy: proxy,
                            onPick: { index in
                                if index == leg.viaStops.count - 1 {
                                    model.cancelReboard()
                                    model.declareArrived()
                                } else {
                                    model.changeBoarding(at: index)
                                }
                            },
                            onCancel: {
                                model.cancelReboard()
                                landControlFocus(.status, proxy: proxy)
                            })
                    } else {
                        Button(appLocalized("transitGuide.changeBoarding")) { model.beginReboard() }
                    }
                }
            }
            currentLegViewControls(phase: state.phase, proxy: proxy)
            recoveryControls(leg: leg, proxy: proxy)
        }
    }

    // MARK: - 구간 보기 (A93 D1~D3)

    private var legCount: Int { model.route?.legs.count ?? 0 }

    /// 정차역 목록이 지금 보여 주는 구간.
    private var shownLeg: TransitGuideLeg? {
        guard case let .leg(index)? = viewed else { return viewed == nil ? model.currentLeg : nil }
        guard let legs = model.route?.legs, legs.indices.contains(index) else { return nil }
        return legs[index]
    }

    private var viewStep: (previous: TransitViewed?, next: TransitViewed?) {
        transitLegViewStep(
            viewed: viewed, current: model.state?.legIndex ?? 0, legCount: legCount, hasAfterRide: model.afterRide != nil)
    }

    /// 넘겨 보기 — 누른 버튼의 뜻이 바뀌므로 구간 줄에 앉는다(통지는 없다). 안내 중인 구간으로 되짚어 오면 nil이다.
    private func view(_ target: TransitViewed, proxy: ScrollViewProxy) {
        model.touchUserAction()
        viaExpanded = false
        viewed = target == model.state.map { .leg($0.legIndex) } ? nil : target
        transitGuideLog("legView target=\(target) current=\(model.state?.legIndex ?? -1)")
        landControlFocus(viewed == nil ? .status : .legLine, proxy: proxy)
    }

    /// 그 구간부터 안내한다(D4). 말미 도보가 남았을 때만 인계를 부른다 — 복합 경로는 모델의 완주 콜백이 다음 단계를 연다.
    private func startLeg(_ index: Int) {
        viewed = nil
        if model.startLeg(index, byUser: true, route: nil) { onWalkHandoff?() }
    }

    /// 도착 국면의 버튼과 도착 창이 함께 부른다.
    private func startNext() {
        guard let state = model.state else { return }
        startLeg(state.legIndex + 1)
    }

    /// 도착 국면의 버튼과 도착 창의 시작 버튼 이름. 이어질 안내가 없으면 nil이다.
    private var startNextLabel: String? {
        guard let state = model.state else { return nil }
        return state.legIndex + 1 < legCount ? appLocalized("transitGuide.startNextLeg") : startAfterRideLabel
    }

    /// 마지막 승차 뒤로 넘어가는 버튼 이름 — 말미 도보면 도보 안내, 복합 경로면 다음 구간이다.
    private var startAfterRideLabel: String? {
        switch model.afterRide {
        case .walk: appLocalized("transitGuide.walkHandoffStart")
        case .nextStep: appLocalized("transitGuide.startNextLeg")
        case nil: nil
        }
    }

    /// 안내 화면의 앞뒤 버튼(D3) — 도착 전에는 보기, 도착하면 안내 시작이 같은 자리에 선다.
    @ViewBuilder private func currentLegViewControls(phase: TransitPhase, proxy: ScrollViewProxy) -> some View {
        if phase == .arrived {
            if let startNextLabel {
                Button(startNextLabel) { startNext() }
                    .accessibilityFocused($focusedPhaseButton, equals: .advance)
            }
        } else {
            viewNextButton(proxy: proxy)
        }
        viewPreviousButton(proxy: proxy)
    }

    @ViewBuilder private func viewNextButton(proxy: ScrollViewProxy) -> some View {
        if let next = viewStep.next {
            Button(appLocalized("transitGuide.viewNextLeg")) { view(next, proxy: proxy) }
        }
    }

    @ViewBuilder private func viewPreviousButton(proxy: ScrollViewProxy) -> some View {
        if let previous = viewStep.previous {
            Button(appLocalized("transitGuide.viewPrevLeg")) { view(previous, proxy: proxy) }
        }
    }

    /// 넘겨 본 화면(D2) — 이미 받은 경로 정보만 보인다(추가 조회 0건, 실시간 줄 없음).
    @ViewBuilder private func viewedRows(_ viewed: TransitViewed, proxy: ScrollViewProxy) -> some View {
        landingTarget(Text(viewedLineText), .legLine)
        if let leg = shownLeg {
            viaStopsRows(leg: leg, currentIndex: nil)
            alightPrepRow(leg)
        }
        switch viewed {
        case let .leg(index):
            Button(appLocalized("transitGuide.startThisLeg")) { startLeg(index) }
        case .afterRide:
            if let startAfterRideLabel {
                Button(startAfterRideLabel) { startLeg(legCount) }
            }
        }
        viewNextButton(proxy: proxy)
        viewPreviousButton(proxy: proxy)
    }

    /// 넘겨 본 구간의 줄. 뷰와 착지 폴백이 같은 식을 읽는다.
    private var viewedLineText: String {
        switch viewed {
        case let .leg(index)?:
            guard let leg = shownLeg, let state = model.state else { return "" }
            let display = model.displayLeg(leg, useOverride: false)
            let summary = joinText(
                TransitGuideTextRenderer.render(transitOverviewLegLine(
                    isEn: transitGuideIsEn, line: display.line, board: display.board, alight: display.alight)),
                index < state.legIndex
                    ? appLocalized("transitGuide.overviewLegDone") : appLocalized("transitGuide.overviewLegUpcoming"))
            return [
                appLocalized("transitGuide.overviewOrdinal", String(legCount), String(index + 1)),
                "\(summary).",
                leg.stationCount.map { appLocalized("transitGuide.stationCountAbout", $0) },
            ].compactMap { $0 }.joined(separator: " ")
        case .afterRide?:
            if model.afterRide == .nextStep {
                return model.journeyNextStepLine ?? appLocalized("transitGuide.startNextLeg")
            }
            let exit = model.route?.legs.last.flatMap { model.displayLeg($0, useOverride: false).exitAlight }
            return joinText(
                model.route?.walkAfterMinutes.map {
                    appLocalized("route.transit.legWalkToDestNoDistance", String($0))
                },
                exit.map { TransitGuideTextRenderer.render(transitExitBoundLine(isEn: transitGuideIsEn, exit: $0, sentence: false)) })
        case nil:
            return ""
        }
    }

    /// 「여기서 다시 길찾기」(E78 spec §3·§8) — 국면 버튼과 구간 보기 버튼 바로 다음. 지하철은 역부터
    /// 묻고(버튼 자리를 역 목록이 대신한다), 상태 행은 버튼 아래 한 줄 + 그 결과의 다음 행동 하나다.
    @ViewBuilder private func recoveryControls(leg: TransitGuideLeg, proxy: ScrollViewProxy) -> some View {
        if model.recoveryOffered {
            if model.pendingRecovery?.phase == .pickStation {
                stationPicker(
                    leg: leg, proxy: proxy,
                    onPick: { index in model.recoverFrom(stationAt: index) },
                    onFindStation: { recoverySearchPresented = true },
                    onCancel: {
                        model.cancelRecovery()
                        landControlFocus(.status, proxy: proxy)
                    })
            } else {
                Button(appLocalized("ios.transitGuide.recoveryStart")) { model.beginRecovery() }
            }
            if let text = recoveryStatusText {
                landingTarget(Text(text), .recoveryStatus)
            }
            switch model.recoveryOutcome {
            case .noLocation, .fetchFailed:
                // 누르면 이 행이 사라진다 — 상태 행(조회 중)으로 커서를 옮긴다(헌장 §5).
                Button(appLocalized("ios.transitGuide.recoveryRetry")) {
                    model.retryRecovery()
                    landControlFocus(.recoveryStatus, proxy: proxy)
                }
            case .noRoute, .noGuidable:
                Button(appLocalized("ios.transitGuide.recoveryWalk")) { onWalkHandoff?() }
            case nil:
                EmptyView()
            }
        }
    }

    /// 복구 상태 행 문장 — 뷰와 착지 폴백이 같은 식을 읽는다. 역 고르기 중엔 행이 없다(질문 헤딩이 그 자리다).
    private var recoveryStatusText: String? {
        if model.pendingRecovery?.phase == .loading { return appLocalized("ios.transitGuide.destChangeLoading") }
        switch model.recoveryOutcome {
        case .noLocation: return appLocalized("ios.transitGuide.recoveryNoLocation")
        case .fetchFailed: return appLocalized("ios.transitGuide.destChangeError")
        case .noRoute: return appLocalized("ios.transitGuide.recoveryNoRoute")
        case .noGuidable: return appLocalized("ios.transitGuide.recoveryNoGuidable")
        case nil: return nil
        }
    }

    @ViewBuilder private func waitingList(
        leg: TransitGuideLeg, previousLock: TransitLock?, proxy: ScrollViewProxy
    ) -> some View {
        if leg.trackMode == .tagoBus {
            Button(appLocalized("transitGuide.boardApprox")) { model.boardApprox() }
        } else if model.aboardStep == .pickStation {
            // "이미 탑승" 흐름 1단(A34 ②): 지나는 역을 묻는다 — 역 선택 화면 재사용, 질문만 전용 키
            // (목록이 성립하는 조건이 "내 열차가 그 역에 접근·정차·출발 중"이라 L3의 "지금 있는 역"과 다른 질문).
            stationPicker(
                leg: leg, proxy: proxy,
                onPick: { index in
                    expressPromptActive = false
                    model.pickAboardStation(at: index)
                    // 하차역이면 국면 전이 착지(arrived → 상태 문장)가 맡는다.
                    if model.aboardStep == .pickVehicle { landControlFocus(.waitingLabel, proxy: proxy) }
                },
                onCancel: {
                    model.cancelAboard()
                    landControlFocus(.status, proxy: proxy)
                })
        } else {
            let aboardPicking = model.aboardStep == .pickVehicle
            let classified = classifyTransitBoardingCandidates(model.waitingCandidatesPool(), leg: leg)
            // 항목 정체성 = 차량·열차 식별자(폴링 갱신이 포커스를 흔들지 않게, §5.1).
            // vehId 없는 후보의 키를 완성 문장으로 두면 문장 갱신마다 remount되어
            // 포커스가 폴마다 튕긴다(감사 L2) — 슬롯 위치 폴백(웹 동형).
            let rows = classified.candidates.enumerated().map { index, candidate in
                (id: candidate.item.vehicleId.flatMap { $0.isEmpty ? nil : $0 } ?? "slot-\(index)",
                 candidate: candidate)
            }
            // pickVehicle 단계(A34 ②)는 라벨이 곧 질문("타고 계신 차량을 선택하세요") — 착지 낭독이 답한다.
            landingTarget(Text(waitingLabelText), .waitingLabel)
                // 목록 포커스 소실 복귀(§13.4, 헌장 §5): 폴링 갱신으로 포커스가 얹힌
                // 항목이 사라지면 라벨로 선점 복귀(목록 밖 포커스는 강탈 금지).
                .onChange(of: rows.map(\.id)) { _, ids in
                    guard let focused = focusedCandidate, !ids.contains(focused) else { return }
                    landControlFocus(.waitingLabel, proxy: proxy, note: "lost=\(focused)")
                }
            if classified.directionUncertain, !classified.candidates.isEmpty {
                Text(appLocalized("transitGuide.directionCheck")).foregroundStyle(.secondary)
            }
            // 빠른하차 줄은 E95 ①에서 뺐다 — 상태 문장이 대기 문맥 뒤에 「빠른 환승 8-4 문.」을 싣고, 커서가 상태 문장에서
            // 몇 번 밀면 같은 문 번호를 다시 듣는다. 하차역 이름은 하차 준비 줄이 계속 준다.
            if classified.candidates.isEmpty {
                // 0건 사유 3-state(§13.3): 진짜 0건 / 필터 전멸 / 조회 실패. pickVehicle의 "그 역에 있는 열차가
                // 없다"(원 목록엔 후보가 있다)는 진짜 0건과 다른 상태라 따로 말한다(코드 리뷰 M3).
                let rawHasCandidates = aboardPicking && !classifyTransitBoardingCandidates(
                    model.waitingLive + model.waitingDeparted.map(\.item), leg: leg).candidates.isEmpty
                Text(rawHasCandidates
                    ? appLocalized("transitGuide.noCandidatesAboard")
                    : model.reasonText(model.waitingReason ?? TransitWaitingEmptyReason.none))
                    .foregroundStyle(.secondary)
            }
            ForEach(rows, id: \.id) { row in
                candidateRow(row.candidate, leg: leg)
                    .accessibilityFocused($focusedCandidate, equals: row.id)
            }
            // 대기 국면 탈출구(§13.2) + 탑승 변경 취소(§13.1).
            Button(appLocalized("transitGuide.refresh")) { model.refreshWaiting() }
            if aboardPicking {
                // 목록이 빌 때만 근사(비관측) 잠금으로(A34 판정) — 급행 집합 노선이면 급행 확인이 먼저.
                if classified.candidates.isEmpty {
                    Button(appLocalized("transitGuide.continueWithoutTrain")) { boardAlreadyOrAskExpress(leg, proxy: proxy) }
                }
                Button(appLocalized("transitGuide.pickAnotherStation")) {
                    expressPromptActive = false
                    model.pickAnotherAboardStation()
                    // 착지는 픽커 헤딩의 .task가 맡는다.
                }
            } else {
                // [이미 탔어요]: 지하철은 역부터 묻고(A34 ②), 그 밖(서울버스)은 종전대로 곧장 잠금.
                Button(appLocalized("transitGuide.boardAlready")) {
                    if leg.trackMode == .subway, !leg.viaStops.isEmpty {
                        expressPromptActive = false
                        model.beginAboard()
                    } else {
                        boardAlreadyOrAskExpress(leg, proxy: proxy)
                    }
                }
            }
            if expressPromptActive {
                // 버튼으로 펼친 것이라 헤딩이 발견 경로(헌장 §3). 답하면 프롬프트는 사라지고 착지는 국면 전이
                // (riding → 다음 구간) 또는 거절 문장이 맡는다.
                landingTarget(
                    Text(appLocalized("transitGuide.expressPrompt")).accessibilityAddTraits(.isHeader),
                    .expressPrompt)
                Button(appLocalized("transitGuide.expressYes")) {
                    expressPromptActive = false
                    model.boardAlready(express: true)
                    // 거절이면 문장 행 착지(착지 낭독 = 답). 착지 실패 폴백(`.high` 통지)은 전 대상 공용(A35).
                    if model.expressBlockedNote != nil {
                        landControlFocus(.expressBlocked, proxy: proxy)
                    }
                }
                Button(appLocalized("transitGuide.expressNo")) {
                    expressPromptActive = false
                    model.boardAlready(express: false)
                }
            }
            if let note = model.expressBlockedNote {
                landingTarget(Text(note), .expressBlocked)
            }
            if previousLock != nil, !aboardPicking {
                Button(appLocalized("transitGuide.cancelChangeBoarding")) {
                    model.cancelChangeBoarding()
                }
            }
        }
    }

    /// 근사(비관측) 잠금 진입 — 급행 집합이 있는 노선만 급행 확인을 묻는다(§6), 없으면 즉시 잠금.
    /// [이미 탔어요](서울버스)와 [열차 정보 없이 계속](지하철 pickVehicle 0건) 공용.
    private func boardAlreadyOrAskExpress(_ leg: TransitGuideLeg, proxy: ScrollViewProxy) {
        if transitNeedsExpressPrompt(leg) {
            expressPromptActive = true
            landControlFocus(.expressPrompt, proxy: proxy)
        } else {
            model.boardAlready()
        }
    }

    // 착지 대상 라벨 — 뷰와 착지 폴백(`landingFallbackText`)이 **같은 식**을 읽는다(둘로 적으면 드리프트한다).
    private var waitingLabelText: String {
        appLocalized(model.aboardStep == .pickVehicle ? "transitGuide.waitingLabelAboard" : "transitGuide.waitingLabel")
    }
    /// 역 선택 질문 키 — riding 픽커 "지금 어느 역에 계신가요?", waiting pickStation "지금 어느 역을 지나고 계신가요?".
    private var reboardPromptKey: String {
        if model.aboardStep == .pickStation { return "transitGuide.aboardStationPrompt" }
        // 서울버스(E76 후속 ⓔ)는 정류장을 묻는다 — 고른 정류장 기준으로 다시 기다린다.
        return reboardAsksStop ? "transitGuide.reboardStopPrompt" : "transitGuide.reboardStationPrompt"
    }
    private var reboardCancelKey: String {
        reboardAsksStop ? "transitGuide.reboardStopCancel" : "transitGuide.reboardCancel"
    }
    private var reboardAsksStop: Bool {
        model.aboardStep != .pickStation && model.currentLeg?.trackMode == .seoulBus
    }

    /// 역 선택 화면 — 두 흐름이 재사용한다: 승차 중 탑승 변경(A16 L3, "지금 어느 역에 계신가요?")과
    /// "이미 탑승"(A34 ②, "지금 어느 역을 지나고 계신가요?"). 질문·선택 응답만 다르고 행·취소·착지는 같다.
    /// 마지막 행(하차역)은 두 흐름 모두 도착 선언이다(A37 ②).
    ///
    /// ⚠ 위치가 아니라 목록인 근거(위원장 판정): 지하철 안에서는 GPS가 잡히지
    /// 않는다. 역 이름은 안내방송으로 사용자가 이미 아는 정보라 목록이 지하·지상
    /// 무관하게 항상 성립한다.
    @ViewBuilder private func stationPicker(
        leg: TransitGuideLeg, proxy: ScrollViewProxy,
        onPick: @escaping (Int) -> Void, onFindStation: (() -> Void)? = nil, onCancel: @escaping () -> Void
    ) -> some View {
        // 질문은 흐름별(`reboardPromptKey` — 뷰·폴백이 같은 식). 착지는 이 뷰가 아니라 화면이 열리는 상태 변화
        // (`reboardPickerActive`·`aboardStep`)가 부른다(A35 §4.1 ③).
        landingTarget(Text(appLocalized(reboardPromptKey)).accessibilityAddTraits(.isHeader), .reboardPrompt)
        // 항목 정체성은 순번(웹은 순번+이름 복합) — 동명 정차가 있어도 행이 합쳐지지
        // 않는다. 두 표기가 다르지만 고유성은 양쪽 다 순번이 보장한다.
        // ⚠ **라벨은 표시(en 가능)이고 값은 인덱스**다 — 조회 쿼리는 모델이 인덱스로
        // viaStops의 한국어 원문을 되찾는다(조인/표시 분리, spec §3.5·§3.6).
        ForEach(Array(model.displayLeg(leg, useOverride: false).stops.enumerated()), id: \.offset) { index, stop in
            // ⚠ 언어 축은 로케일(`transitGuideIsEn`)이지 **데이터 유무가 아니다** — 데이터로
            // 고르면 세션 도중 ko로 바꿨을 때 이 버튼만 영어로 남는다(spec §3.9가 세션 재시작을
            // 하지 않기로 했다).
            Button(transitGuideIsEn ? (stop.en ?? stop.ko) : stop.ko) { onPick(index) }
        }
        // 잘못 내림 복구만(E78 §5-2): 하차역을 지나쳐 목록에 없는 역 — 목록 맨 끝, 취소 앞.
        if let onFindStation {
            Button(appLocalized("ios.transitGuide.recoveryFindStation")) { onFindStation() }
        }
        Button(appLocalized(reboardCancelKey)) { onCancel() }
    }

    /// 제목의 「장소 상세 보기」(종전 메뉴·실험판 제목 행 공용).
    private func showDestinationDetail() {
        guard let dest = detailDest else { return }
        model.touchUserAction()
        detailLineHint = nil
        detailPlace = guideDestinationPlace(
            dest: dest, label: model.destinationLabel,
            phone: guideDestinationPhone(dest: dest, label: model.destinationLabel))
    }

    /// 제목 행 「전화 걸기」의 주소(E90) — 목적지 번호를 모르면 nil이고 동작이 없다.
    private var destinationTelURL: URL? {
        placeTelURL(guideDestinationPhone(dest: detailDest, label: model.destinationLabel))
    }

    /// 착지 대상 부착 헬퍼(A35 spec §4.1 ①) — `focusedControl` 바인딩의 **유일한 부착 자리**(소스 가드
    /// `transit-landing-guard.test.ts`). 셋을 한 번에 단다: 정체성 옵셔널 바인딩 · `scrollTo` 키(`.id`) ·
    /// 실현 관측(onAppear/onDisappear → `rendered`). 대상마다 따로 달면 하나가 빠지고, 빠진 대상은 가시화나
    /// 사유 판정 없이 조용히 실패한다(종전 `default: break` 5대상이 정확히 그 자리였다).
    private func landingTarget<V: View>(_ view: V, _ control: SheetControl) -> some View {
        view
            .accessibilityFocused($focusedControl, equals: control)
            .id(Self.controlId(control))
            .onAppear { rendered.appear(control) }
            .onDisappear { rendered.disappear(control) }
    }

    /// `scrollTo` 키 — `SheetControl`마다 하나(exhaustive switch 대신 case 이름으로 유도해 새 대상 누락이 없다).
    private static func controlId(_ control: SheetControl) -> String { "transit-control-\(control)" }

    /// 실현 관측 상자(설계 리뷰 L2·L3 — 비관찰 참조 + 카운트). `@Observable` 아님이 의도다.
    /// ⚠ SwiftUI가 트랜잭션 중 제거된 서브트리의 `onDisappear`를 건너뛰면 카운트가 남아 `contains`가 참으로 굳고,
    /// 그때 실패 사유는 `notRendered` 대신 `stolen`으로 적힌다(코드 리뷰 m9 — `reason` 집계 때 감안, 리셋 지점 없음).
    @MainActor final class RenderedControls {
        private var counts: [SheetControl: Int] = [:]
        func appear(_ c: SheetControl) { counts[c, default: 0] += 1 }
        func disappear(_ c: SheetControl) { counts[c] = max(0, (counts[c] ?? 0) - 1) }
        func contains(_ c: SheetControl) -> Bool { (counts[c] ?? 0) > 0 }
    }

    /// 착지 시도의 끝. 로그 `reason=`의 값이고 다음 로그 회수가 이것으로 원인을 가른다(§4.5).
    private enum LandingOutcome: String { case ok, notRendered, stolen, vanished, background, modal, cancelled }

    /// 컨트롤 착지 정본 시퀀스(`docs/PATTERNS.md` "iOS 목록 포커스 이동", A35 재설계 spec 2026-09-11 §4.1):
    /// 직전 착지 취소 → 경합 바인딩 해제 → [가시화(scrollTo, 실현될 때까지 150ms마다 반복) → **실현 대기**(≤500ms) →
    /// 존재 재검증 → 대입 → **늦은 검증**(600·900·1200ms 체증, 100ms마다 조기 확정)] × 최대 3회 → 로그 →
    /// 실패면 **폴백 통지**(`.high`).
    ///
    /// 세 실패 기제(spec §1.1)에 하나씩 대응한다: ①오프스크린 AX 컬링(가설 — `vo=`로 판정) → 전수 가시화 + 실현 관측
    /// ②VoiceOver 자체 재배치(프레젠테이션·전경 복귀 뒤 screen-changed가 헤더로 옮김)가 대입 뒤에 오는 경합 → 검증을
    /// 늦추고 재시도(`stolen`) ③트리거 결손 → 호출부 규칙(대상 뷰 `.task` 금지).
    /// **동기 대입 한 줄은 실패한다**(실기기 확정). 폴백은 그 자리에서 낭독됐을 라벨 — 착지 못 하면 통지가 유일한
    /// 증거(헌장 §5). 국면 전이·새 착지는 이 Task를 즉시 취소한다(latest-wins, 설계 리뷰 M8).
    /// ⚠ 배경에선 시도하지 않는다(L4) — VO 커서가 없어 전부 실패로 기록돼 판정 축을 오염시킨다. 전경 복귀에 한 번 착지.
    /// 도착 창이 서 있거나 곧 서는 동안(A93 D6)도 이월한다 — 창이 닫힌 뒤의 착지는 「나중에」와 시작 버튼이 맡는다.
    private func landControlFocus(_ requested: SheetControl, proxy: ScrollViewProxy, note: String = "") {
        // 넘겨 보는 동안에는 상태 문장 행이 없다 — 그 화면의 첫 줄이 대신한다.
        let target: SheetControl = requested == .status && viewed != nil ? .legLine : requested
        controlFocusTask?.cancel()
        landingInFlight = nil
        // 배경(VO 커서 없음)·모달 위(장소 상세·목적지 검색 — 커서가 모달 안이라 대입이 먹어도 `stolen`으로 끝나고 폴백만
        // 남는다, a11y 감사 A1)에선 시도하지 않고 이월한다.
        let blocker: LandingOutcome? = !model.isForeground ? .background
            : (modalUp || model.arrivalPromptDue) ? .modal : nil
        if let blocker {
            deferredLanding = target
            transitGuideLog("controlFocus target=\(target) reason=\(blocker.rawValue) deferred=true"
                + (note.isEmpty ? "" : " \(note)"))
            return
        }
        deferredLanding = nil
        landingGen += 1
        let gen = landingGen
        landingInFlight = target
        controlFocusTask = Task { @MainActor in
            // 내 세대일 때만 표식을 거둔다 — 뒤이은 착지가 세운 표식을 지우지 않게(코드 리뷰 MEDIUM-1).
            defer { if landingGen == gen { landingInFlight = nil } }
            let started = ProcessInfo.processInfo.systemUptime
            // 취소(국면 전이·새 착지·배경·최소화)도 표본이다 — 무기록이면 표본 편향(코드 리뷰 m1).
            func logCancelled(_ attempts: Int) {
                transitGuideLog("controlFocus target=\(target) reason=\(LandingOutcome.cancelled.rawValue) attempts=\(attempts)"
                    + (note.isEmpty ? "" : " \(note)"))
            }
            // 경합 바인딩 해제(설계 리뷰 M7) — 후보·경로 정체성 바인딩이 사라진 항목을
            // 계속 가리키면 새 대상 대입과 경쟁한다.
            focusedCandidate = nil
            focusedDestChangeRoute = nil
            let verifyDelaysMs = [600, 900, 1200]
            var outcome = LandingOutcome.notRendered
            var attempts = 0
            var wasRendered = false
            attemptLoop: for delay in verifyDelaysMs {
                attempts += 1
                // 실현 대기: 아직 없는 id에 `scrollTo`는 조용히 무효라(설계 리뷰 L1) 실현될 때까지 150ms마다 다시 부른다.
                var waited = 0
                scrollTo(target, proxy)
                while !rendered.contains(target), waited < 500 {
                    try? await Task.sleep(for: .milliseconds(50))
                    guard !Task.isCancelled else { logCancelled(attempts); return }
                    waited += 50
                    if waited % 150 == 0 { scrollTo(target, proxy) }
                }
                wasRendered = rendered.contains(target)
                guard controlExists(target) else { outcome = .vanished; break }
                if wasRendered { scrollTo(target, proxy) }
                focusedControl = target
                // 늦은 검증 — 100ms마다 본다: 착지 확정은 조기 종료, 대상 소멸은 지연 끝이 아니라 그 시점에(L6).
                var verified = 0
                while verified < delay {
                    try? await Task.sleep(for: .milliseconds(100))
                    guard !Task.isCancelled else { logCancelled(attempts); return }
                    verified += 100
                    if focusedControl == target { outcome = .ok; break attemptLoop }
                    guard controlExists(target) else { outcome = .vanished; break attemptLoop }
                }
                outcome = wasRendered ? .stolen : .notRendered
            }
            let elapsedMs = Int((ProcessInfo.processInfo.systemUptime - started) * 1000)
            let landed = focusedControl == target
            let voLabel = voFocusedLabel()
            transitGuideLog(
                "controlFocus target=\(target) landed=\(landed)"
                    + " actual=\(focusedControl.map { "\($0)" } ?? "nil")"
                    + " attempts=\(attempts) elapsedMs=\(elapsedMs) rendered=\(wasRendered) reason=\(outcome.rawValue)"
                    + " vo=\(voLabel.map { "\"\($0)\"" } ?? "nil")"
                    + (note.isEmpty ? "" : " \(note)"))
            // 폴백은 `outcome`으로 가른다(`landed` 재계산과 어긋날 수 있다 — 코드 리뷰 m3): `ok`는 착지, `vanished`는
            // 대상이 사라져 그 라벨을 읽으면 거짓(새 국면의 착지가 대신한다).
            guard outcome != .ok, outcome != .vanished else { return }
            // 착지 못 했으면 그 자리에서 낭독됐을 라벨을 통지한다(헌장 §5 — 통지가 유일한 증거).
            let text = landingFallbackText(target)
            guard !text.isEmpty else {
                transitGuideLog("landingFallback target=\(target) skipped=emptyText")
                return
            }
            // VO 커서가 실제로는 대상 위인데 바인딩만 늦은 경우는 이중 낭독이라 내지 않는다(L5 일부). 비교는 **대상 라벨과
            // 같은 40자 절단** 일치 — 빈 라벨·접두 우연 일치("대중교통 안내"만 읽는 요소)가 침묵을 만들지 않게(spec 리뷰 M1·a11y A4).
            if let voLabel, !voLabel.isEmpty, voLabel == String(text.prefix(40)) {
                transitGuideLog("landingFallback target=\(target) skipped=voMatchesLabel")
                return
            }
            // 시도 중 배경으로 내려갔으면 게시하지 않고 이월한다(배경에서는 VoiceOver 통지가 들리지 않는다 — a11y A2).
            guard model.isForeground else {
                deferredLanding = target
                transitGuideLog("landingFallback target=\(target) skipped=background deferred=true")
                return
            }
            transitGuideLog("landingFallback target=\(target) text=\(text.prefix(40))")
            model.announceLandingFallback(text)
        }
    }

    /// 가시화 — 전 대상(A35 §4.1 ①). 종전 "섹션 상단 버튼은 첫 화면 안"이라는 전제는 거짓이었다(`advance`·
    /// `changeBoarding`은 상태 문장·경유역 목록 뒤). anchor 미지정(sticky 헤더 뒤로 잘리지 않게).
    private func scrollTo(_ target: SheetControl, _ proxy: ScrollViewProxy) {
        proxy.scrollTo(Self.controlId(target))
    }

    /// 착지 실패 폴백 문장 — **그 대상에 착지했다면 VoiceOver가 읽었을 라벨**(같은 키). 대상별로 갈리는 라벨은
    /// 그 시점 상태로 고른다(`advance`의 E34 라벨·대기 라벨의 pickVehicle·프롬프트의 두 흐름·전환 상태 3형).
    private func landingFallbackText(_ target: SheetControl) -> String {
        switch target {
        case .status:
            // 화면의 그 줄은 `distanceText`가 `spokenUnits`로 낭독 라벨을 바꾼다 — 폴백은 "그 자리에서
            // 낭독됐을 라벨"이라는 계약이라 같은 변환을 지나야 한다(a11y 감사 L1: 지금은 no-op이지만
            // 상태 문장에 미터 값이 들어오는 순간 폴백이 "m"으로 읽히고 이중 낭독 억제 비교도 빗나간다).
            guard let state = model.state, let leg = model.currentLeg else { return "" }
            // 착지했다면 읽었을 라벨 = 화면의 그 줄이라 화면 시계로.
            return spokenUnits(model.statusLineText(state: state, leg: leg, now: model.positionClock))
        case .waitingLabel: return waitingLabelText
        case .reboardPrompt: return appLocalized(reboardPromptKey)
        case .expressPrompt: return appLocalized("transitGuide.expressPrompt")
        case .expressBlocked: return model.expressBlockedNote ?? ""
        case .destChangeStatus:
            switch model.pendingDestChange?.phase {
            case .loading: return appLocalized("ios.transitGuide.destChangeLoading")
            case .empty: return appLocalized("ios.transitGuide.destChangeNone")
            case .failed: return appLocalized("ios.transitGuide.destChangeError")
            case .loaded, .none: return ""
            }
        case .recoveryStatus: return recoveryStatusText ?? ""
        case .legLine: return viewedLineText
        }
    }

    /// 대상이 현재 국면에 렌더되는지(지연 중 국면이 바뀌었으면 대입하지 않는다).
    private func controlExists(_ target: SheetControl) -> Bool {
        let phase = model.state?.phase
        switch target {
        case .status: return viewed == nil && model.state != nil && model.currentLeg != nil
        case .waitingLabel:
            // 대기 목록은 untrackable·지방버스 분기에선 렌더되지 않는다(`phaseControls`·`waitingList` 바깥 두 분기, 코드 리뷰 M3).
            return phase == .waiting && model.aboardStep != .pickStation
                && model.state?.signal != .untrackable && model.currentLeg?.trackMode != .tagoBus
        case .reboardPrompt:
            return (phase == .riding && model.reboardPickerActive)
                || (phase == .waiting && model.aboardStep == .pickStation)
                || (model.recoveryOffered && model.pendingRecovery?.phase == .pickStation)
        case .expressPrompt: return phase == .waiting && expressPromptActive
        case .expressBlocked: return phase == .waiting && model.expressBlockedNote != nil
        case .destChangeStatus:
            if case .loaded = model.pendingDestChange?.phase { return false }
            return model.pendingDestChange != nil
        case .recoveryStatus: return model.recoveryOffered && recoveryStatusText != nil
        case .legLine: return viewed != nil && model.state != nil
        }
    }

    /// 하차역 표시 라벨: 하차 준비 줄이 쓴다(조인 필드를 문장에 넣지 않는다, E27).
    private func alightStationLabel(_ leg: TransitGuideLeg) -> String {
        let alight = model.displayLeg(leg, useOverride: false).alight
        return transitGuideIsEn ? (alight.en ?? alight.ko) : alight.ko
    }

    /// 하차 준비 줄(E84): 내릴 문과 나갈 출구를 한 줄로. 길찾기 결과의 하차 줄과 같은 함수·같은 문장이다. 안내 화면에서는 타려는
    /// 순간과 타고 가는 동안(국면 버튼 다음, 주변 섹션 앞), 넘겨 본 화면에서는 그 구간의 정차역 목록 다음에 선다(A93). 정적 정보라
    /// 통지·착지가 없다. 문 위치도 출구도 없으면 줄이 없다(부재 문구를 만들지 않는다).
    /// 지하철이면 행 뿌리에 하차역 「전화 걸기」 밀기 버튼(E95 ②) — 경유역 행과 같은 하위 뷰라 저장소를 시트 본문이 읽지 않는다.
    @ViewBuilder private func alightPrepRow(_ leg: TransitGuideLeg) -> some View {
        if let text = alightLineText(
               leg.quickExit, station: alightStationLabel(leg),
               exitAlight: model.displayLeg(leg, useOverride: false).exitAlight,
               lang: AppLanguage.current,
               exitBound: { appLocalized("transitGuide.exitBound", $0) })
        {
            if leg.mode == "subway", let alight = leg.viaStops.last {
                // guard:allow — 노선 이름(조인 필드)은 전화번호 조회 키로만 쓴다. 글줄은 위에서 표시 라벨로 만든 `text`다.
                ViaStopStationRow(stop: alight, lineName: leg.lineName, label: Text(text),
                    onNotice: { phoneNotice = $0 }, onOpen: nil)
            } else {
                Text(text)
            }
        }
    }

    /// 선택 차량 설명을 ko·en 쌍으로 얼린다. **비면 nil** — 서울버스는 행선·방향이 둘 다 없어
    /// 설명이 빈 문자열인데, 빈 라벨은 non-nil이라 상시 표시에 "선택한 차량: ." 빈 슬롯이 뜬다.
    private func vehicleDescLabel(_ item: TransitDisplayItem) -> TransitLabel? {
        let ko = TransitGuideTextRenderer.render(transitVehicleDescLine(isEn: false, item: item))
        guard !ko.isEmpty else { return nil }
        let en = transitVehicleDescLine(isEn: true, item: item)
        return TransitLabel(ko: ko, en: en.lang == "en" ? TransitGuideTextRenderer.render(en) : nil)
    }

    @ViewBuilder private func candidateRow(
        _ candidate: TransitBoardingCandidate, leg: TransitGuideLeg
    ) -> some View {
        let item = candidate.item
        let departedMinutes = model.waitingDeparted.first {
            $0.item.vehicleId == item.vehicleId
        }?.minutes
        let displayLeg = model.displayLeg(leg, useOverride: false)
        let displayItem = transitDisplayItem(item)
        // 차단 행은 급행 조각을 빼고 사유 줄만 결정 문장으로 둔다(a11y 감사 2026-09-02 — 종착 앞 + 급행
        // 정차/미결 조각이 함께 붙으면 "정차한다, 가지 않는다" 모순 낭독).
        let desc = TransitGuideTextRenderer.render(transitCandidateDescLine(
            isEn: transitGuideIsEn, leg: displayLeg, item: displayItem,
            express: candidate.unreachable == nil ? candidate.express : nil,
            departedMinutes: departedMinutes, route: transitLaneLabel(transitLaneForItem(leg, item: item))))
        // 결정적 미도달 사유는 vehId 유무보다 앞이다(웹과 같은 순서) — "왜 못 고르는가"가 먼저다.
        if let reason = candidate.unreachable {
            // 결정적 미도달(§5.1·A16 L1) — 활성화 차단의 단일 술어, 사유별 문장 병기.
            let note: TransitTextLine = switch reason {
            case .terminatesEarly:
                transitTerminatesEarlyLine(isEn: transitGuideIsEn, leg: displayLeg, item: displayItem)
            case .expressSkipsAlight:
                transitExpressSkipsAlightLine(isEn: transitGuideIsEn, leg: displayLeg)
            }
            Text(joinText(desc, TransitGuideTextRenderer.render(note)))
                .foregroundStyle(.secondary)
        } else if item.vehicleId == nil || item.vehicleId?.isEmpty == true {
            // vehId 없는 슬롯은 잠금 불가(§5.1 "vehId 보유 슬롯만 활성화") — 빈 잠금은
            // 어떤 항목과도 매칭되지 않는 조용한 고장이 된다(독립 리뷰 BLOCKER).
            Text(desc).foregroundStyle(.secondary)
        } else {
            // 라벨은 "선택"이다(N3) — 탑승 여부는 앱이 승차 정류소 도착으로 판정한다.
            // 선택 차량 설명은 폴마다 바뀌는 완성 문장을 뺀 안정 조각(행선·방향)만.
            Button(appLocalized(
                leg.mode == "subway" ? "transitGuide.selectTrain" : "transitGuide.selectBus", desc
            )) {
                // 설명은 ko·en 쌍으로 얼린다 — 렌더 문자열을 저장하면 세션 도중 언어를
                // 바꿨을 때 그 조각만 옛 언어로 남는다.
                if model.aboardStep == .pickVehicle {
                    model.boardAboard(item: item, description: vehicleDescLabel(displayItem))
                } else {
                    model.board(item: item, description: vehicleDescLabel(displayItem))
                }
            }
        }
    }

}

/// 지하철 경유역 행(E33 행 전체 버튼 + E44 "전화 걸기", E72부터 밀기 버튼). **저장소는 이 하위 뷰만 관찰한다** — 번호 도착이
/// 시트 본문 재렌더가 되지 않게(spec §6, `rendered` 참조 상자와 같은 계열). 번호가 늦게 와도 뷰 종류는 언제나
/// 같은 `Button`이라 포커스가 튀지 않는다. **액션은 저장소 상태와 무관하게 항상 하나**이고 라벨만 갈린다
/// (E45 판정 ⑤ — 종전 "번호가 확정된 행에만"은 3상태를 액션 부재로 뭉갰다).
private struct ViaStopStationRow: View {
    let stop: TransitLegStop
    let lineName: String
    let label: Text
    /// 전화 결과 문장을 화면으로 띄울 자리(VoiceOver가 꺼져 있을 때만, E72 — 역 목록 제목과 같은 계약). 알림창은 시트가 든다:
    /// 행이 따로 들면 도착 창과 동시에 설 수 있다(A93 D6).
    let onNotice: (String) -> Void
    /// 행 전체가 여는 상세. nil이면 행은 글줄 그대로다(하차 준비 줄, E95 ② — 밀기 버튼만 얹는다).
    let onOpen: (() -> Void)?
    @Environment(\.openURL) private var openURL
    private let phoneStore = StationPhoneStore.shared

    var body: some View {
        row
        // ⚠ 전화 액션은 **저장소 상태와 무관하게 항상 있다**(E45 판정 ⑤ — E44 §5.5 개정). 종전엔 번호가
        // 확정된 행에만 섰는데, 그러면 "번호 없음"·"찾는 중"·"조회 실패"가 전부 **액션 부재**로 뭉개져
        // 3상태가 사라진다(헌장 §1). 지하는 통신이 끊기기 쉬워 이 화면에서 특히 필요하다. 액션 목록
        // 길이가 불변이라 로터를 열어 둔 사이 목록이 변하지도 않는다.
        // 밀기 버튼(E72 판정 1): iOS가 같은 버튼을 VoiceOver 동작 목록에 넣는다. 오른쪽 밀기이고 전화는 되돌릴 수
        // 없어 끝까지 밀기 실행을 끈다(역 목록 제목과 같은 배치).
        .swipeActions(edge: .leading, allowsFullSwipe: false) {
            Button(callLabel) { call() }
        }
        // 행이 떠 있는 동안 `recheckSeconds`마다 다시 부른다(펼침 일괄 조회가 1차) — 신선하면 네트워크 없이 돌아오고,
        // 낡으면 저장소 보관 한도 전에 갱신한다. 같은 키 중복은 저장소가 막는다.
        .task(id: "\(stop.name)|\(lineName)") {
            while !Task.isCancelled {
                await phoneStore.resolve(stationName: stop.name, lat: stop.lat, lng: stop.lng, lineName: lineName)
                try? await Task.sleep(for: .seconds(StationPhoneStore.recheckSeconds))
            }
        }
    }

    @ViewBuilder private var row: some View {
        if let onOpen {
            Button(action: onOpen) {
                label.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        } else {
            label
        }
    }

    /// **라벨만** 상태로 갈린다. 행 이름이 곧 역명이라 라벨에는 역 이름을 넣지 않는다.
    private var callLabel: String {
        if case .representative? = phoneStore.result(
            stationName: stop.name, lat: stop.lat, lng: stop.lng, lineName: lineName) {
            return appLocalized("ios.place.callRepresentative")
        }
        return appLocalized("ios.place.call")
    }

    /// 브리핑 로터와 같은 창구를 지난다 — 번호면 걸고, 그 밖이면 3상태를 통지·진동으로 알린다.
    private func call() {
        callStationPhone(
            stationName: stop.name, lat: stop.lat, lng: stop.lng, lineName: lineName, openURL: openURL,
            onNotice: { text in
                // VoiceOver 사용자는 같은 문장을 통지로 이미 들었다(알림창까지 내면 두 번 듣는다).
                if !UIAccessibility.isVoiceOverRunning { onNotice(text) }
            })
    }
}

/// 상태 문장의 역 로터(E72 「{역} 상세 보기」 + E95 ② 「{역} 전화 걸기」). **저장소는 이 수정자만 관찰한다** — 전화 라벨이
/// 직통·대표번호로 갈려 `phoneStore.result`를 읽어야 하는데, 그 읽기가 시트 본문에 있으면 번호 도착·재확인마다 시트 전체가
/// 다시 그려진다(`BriefingStationRow`와 같은 격리). 액션 수는 문장에 나온 역 수로만 정해진다(번호 상태와 무관, E45 판정 ⑤).
private struct StatusStationActions: ViewModifier {
    struct Station: Hashable {
        let stop: TransitLegStop
        let openLabel: String
        /// 전화 라벨에 넣을 이름 — 상세 라벨과 같은 언어.
        let name: String
    }
    let stations: [Station]
    let lineName: String
    let onOpen: (TransitLegStop) -> Void
    @Environment(\.openURL) private var openURL

    private struct RotorItem: Identifiable {
        let id: String
        let label: String
        let action: () -> Void
    }

    func body(content: Content) -> some View {
        content
            // ⚠ 선언은 **역순**이다: VoiceOver 로터가 빌더 선언의 역순으로 노출된다(PlaceRow·채팅·E33 실측).
            //   역별 묶음 안의 (상세 → 전화)도 함께 뒤집혀 「A 상세 → A 전화 → B 상세 → B 전화」로 들린다.
            .accessibilityActions {
                ForEach(rotorItems) { item in
                    Button(item.label, action: item.action)
                }
            }
            // 문장에 역이 나오는 동안 그 역 번호를 미리·주기적으로 조회한다(저장소가 신선하면 네트워크 없이 돌아온다).
            .task(id: stations.map(\.stop.name).joined(separator: ",")) {
                guard !stations.isEmpty else { return }
                while !Task.isCancelled {
                    StationPhoneStore.shared.prefetch(stops: stations.map(\.stop), lineName: lineName)
                    try? await Task.sleep(for: .seconds(StationPhoneStore.recheckSeconds))
                }
            }
    }

    private var rotorItems: [RotorItem] {
        stations.flatMap { station -> [RotorItem] in
            [
                RotorItem(id: "open|\(station.stop.name)", label: station.openLabel,
                          action: { onOpen(station.stop) }),
                RotorItem(
                    id: "call|\(station.stop.name)",
                    label: stationCallLabel(
                        name: station.name, stationName: station.stop.name,
                        lat: station.stop.lat, lng: station.stop.lng, lineName: lineName),
                    action: {
                        callStationPhone(
                            stationName: station.stop.name, lat: station.stop.lat, lng: station.stop.lng,
                            lineName: lineName, openURL: openURL)
                    }),
            ]
        }.reversed()
    }
}
