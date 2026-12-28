import SwiftUI
import GildongmuKit

/// 탭 정체성. selection이 TabView 밖(App 상태)에 살므로
/// 세션 리셋 시 `.id` 재생성만으론 기본 탭 복귀가 안 된다 — 명시 복귀 필요.
/// 탭 바 순서·기본 탭은 `AppTab.order(stored:)`·`AppTab.initial`이 정한다(기본 채팅 - 검색 - 길찾기 - 내 주변.
/// 설정 "탭 순서"에서 사용자가 정한 순서가 있으면 그 순서, E66 — 3.0 정식판 졸업).
/// `String` rawValue = 안정 식별자(스펙 10-A §8). 정수 인덱스였다면 탭 삽입 시
/// 순서가 밀려 저장된 값이 다른 탭을 가리키는 마이그레이션 결함이 생기지만,
/// 이름 기반 rawValue는 케이스를 어디에 끼워 넣어도 기존 값이 계속 같은 탭을 가리킨다.
enum AppTab: String {
    case chat
    case search
    case directions
    case nearby

    /// 기본 순서(저장값이 없을 때).
    static let defaultOrder: [AppTab] = [.chat, .search, .directions, .nearby]
    /// 사용자 지정 순서(E66): 탭 `rawValue` 배열의 JSON 문자열(spec 2026-10-05 §3.1 — 앱 루트가
    /// `@AppStorage`로 관찰해야 탭 바가 즉시 바뀌고, `@AppStorage`는 배열을 받지 않는다).
    static let orderKey = "tabOrder.v1"

    /// 탭 바 순서. 저장값은 Kit `Reorder.restoredOrder`로 복구한다(모르는 값·빠진 탭은 기본 순서로 메운다).
    /// 앱 루트는 `@AppStorage` 관찰값을 넘기고, 런치·리셋의 시작 탭만 `initial`이 저장소를 직접 읽는다.
    static func order(stored: String) -> [AppTab] {
        return Reorder.restoredOrder(json: stored, defaultOrder: defaultOrder.map(\.rawValue))
            .compactMap(AppTab.init(rawValue:))
    }

    /// 기본 탭 = 탭 바 첫 탭. 세션 리셋·콜드 런치 복귀 지점.
    static var initial: AppTab { order(stored: UserDefaults.standard.string(forKey: orderKey) ?? "")[0] }

    /// 탭 이름(탭 바와 설정 "탭 순서" 화면 공용).
    var title: String {
        switch self {
        case .chat: appLocalized("ios.tab.chat")
        case .search: appLocalized("ios.tab.search")
        case .directions: appLocalized("ios.tab.directions")
        case .nearby: appLocalized("ios.tab.nearby")
        }
    }
}

@main
struct GildongmuApp: App {
    @Environment(\.scenePhase) private var scenePhase
    /// 세션 세대. 증가하면 .id로 TabView 전체(모델 포함)가 재생성돼
    /// 초기 화면으로 복귀한다 — 유휴 복귀·단축어 진입이 공유.
    @State private var sessionEpoch = 0
    /// 탭별 새로고침 세대. 해당 탭 콘텐츠만 .id 재생성한다(전체 리셋 sessionEpoch과 별개).
    @State private var chatEpoch = 0
    @State private var searchEpoch = 0
    @State private var directionsEpoch = 0
    @State private var nearbyEpoch = 0
    @State private var backgroundedAt: Date?
    @State private var selectedTab: AppTab = .initial
    /// 채팅 탭 대화 모델은 App 소유 — 리셋 경로에서 스트림을 요청째 폐기하기 위함
    /// (idle-reset 불변식: `.id` 재생성만으론 진행 중 Task가 취소되지 않는다).
    @State private var chatModel = ChatModel()
    /// 설정 시트 표시 상태를 App이 소유한다 — 아래 `.id` 재생성(언어 전환) 밖이라
    /// 설정 중 언어를 바꿔도 시트가 닫히지 않는다(SR 맥락 유지).
    @State private var showsSettings = false
    /// 2.0 공지(spec 2026-10-01-release-2.0-graduation-design.md §1). 저장은 확인 버튼만 — 시스템 닫기
    /// (드래그·VoiceOver 탈출)는 저장하지 않아 다음 실행에 다시 뜬다.
    @State private var releaseNoticePresented = false
    /// 이번 실행의 공지 표시 판정(`.task`)을 마쳤는가. 콜드 런치에서 단축어 `onChange`가 그 판정보다 먼저 돌 수 있어,
    /// 판정 전이면 「미확인 = 곧 뜬다」로 읽는다(A79 `releaseNoticeShowing`).
    @State private var releaseNoticeDecided = false
    @AppStorage("themePreference") private var themeRaw = ThemePreference.system.rawValue
    /// 언어 선택 값. 바뀌면 `languageEpoch`를 올려 전환 즉시 탭 트리를 재생성한다.
    /// 재생성이 필요한 이유: 표시 문자열은 `appLocalized`가 매번 조회하지만
    /// SwiftUI는 UserDefaults 변경을 모르므로 스스로 다시 그리지 않는다.
    /// (탭 내용 초기화는 부작용이 아니라 의도 — 검색 결과·주변 데이터는 로케일
    /// 의존이라 새 언어로 다시 받아야 한다.)
    @AppStorage(AppLanguage.selectionKey) private var languageRaw = ""
    /// 탭 순서(E66, 실험판만 쓰인다). 설정 "탭 순서" 화면이 떠날 때와 백그라운드 전환 때 쓴다.
    @AppStorage(AppTab.orderKey) private var tabOrderRaw = ""
    /// 탭 순서가 실제로 바뀌면 증가해 `.id`로 탭 트리를 재생성한다 — `ForEach` 순서 변경만으로 `TabView`가 탭 바를
    /// 다시 배치한다는 보장이 없어 언어 전환과 같은 재생성으로 결정론을 택했다(spec §3.2).
    @State private var tabOrderEpoch = 0
    /// 언어가 바뀌면 증가해 `.id`로 탭 트리를 재생성한다(A61). 원시 값을 `.id`에 직접 넣으면 재생성이 프리필 소거보다
    /// 먼저 일어나 새 길찾기 탭이 남은 프리필로 경로를 다시 조회한다 — 탭 순서(`tabOrderEpoch`)와 같은 묶음.
    @State private var languageEpoch = 0
    private let launchStore = LaunchActionStore.shared
    private let directionsPrefillStore = DirectionsPrefillStore.shared
    /// 장소 상세·검색 "길찾기" 진입이 넘긴 프리필 한 끝(Task I4·E32). directionsEpoch와
    /// 함께 갱신되어야 DirectionsTabView 재생성 시점에 반영된다. SwiftUI는 `.id` 불변이면
    /// init 인자가 바뀌어도 기존 `@State`를 그대로 유지하므로, 값만 바꾸면 무시된다.
    @State private var directionsPrefill: DirectionsPrefill?
    /// 실시간 안내 세션(N1) — 앱 수명. 시트·띠바도 여기서 띄운다(`.id` 바깥이라
    /// 언어 전환·세션 리셋에도 유지).
    private let guideSession = GuideSession.shared
    /// 띠바 버튼 착지(최소화 직후). 시트 dismiss가 VO 커서를 최상단으로 떨어뜨리는 것이
    /// 실기기 확정이라 지연·대입·검증·1회 재시도로 이긴다.
    /// 값 = 띠바를 든 탭(항목 정체성 옵셔널 바인딩). 18~25 폴백은 탭마다 띠바가 하나씩이라
    /// `Bool`이면 여러 뷰가 같은 참을 들어 탭 전환마다 커서를 끌어간다(리뷰 2026-08-23).
    @AccessibilityFocusState private var bandFocusedTab: AppTab?
    @State private var bandFocusTask: Task<Void, Never>?
    /// 흔들기(E87, 실험판)와 길찾기 진입(A89)이 접은 최소화는 띠바로 착지하지 않는다 — 커서는 검색 창·길찾기 화면으로 간다
    /// (두 착지가 다툰다).
    @State private var skipBandLanding = false

    var body: some Scene {
        WindowGroup {
            // 아이콘은 SFSymbol(장식) — 시스템이 탭 라벨을 낭독한다
            // 탭 순서 = `AppTab.order(stored:)`. 18~25 폴백 띠바는 각 탭 콘텐츠에 붙는다
            // (`withGuideBand`) — TabView 자체에 `safeAreaInset`을 걸면 inset이 탭 바
            // 자리에 그려져 탭 바를 시각·VoiceOver 모두에서 덮었다(실기기 2026-08-22).
            TabView(selection: $selectedTab) {
                ForEach(tabOrder, id: \.self) { tab in
                    switch tab {
                    case .search:
                        Tab(tab.title, systemImage: "magnifyingglass", value: AppTab.search) { withGuideBand(.search, SearchView().id(searchEpoch)) }
                    case .directions:
                        Tab(tab.title, systemImage: "signpost.right.and.left", value: AppTab.directions) { withGuideBand(.directions, DirectionsTabView(prefill: directionsPrefill).id(directionsEpoch)) }
                    case .nearby:
                        Tab(tab.title, systemImage: "location", value: AppTab.nearby) { withGuideBand(.nearby, NearbyHubView().id(nearbyEpoch)) }
                    case .chat:
                        Tab(tab.title, systemImage: "message", value: AppTab.chat) { withGuideBand(.chat, ChatTabView(model: chatModel).id(chatEpoch)) }
                    }
                }
            }
            .id("\(sessionEpoch)#\(languageEpoch)#\(tabOrderEpoch)")
            // 재생성과 프리필 소거를 한 갱신에 묶는다: 남은 "길찾기" 프리필이 재생성된 길찾기 탭에 다시 적용되면
            // 순서만 바꿨는데 경로 조회가 돈다(Task I4 resetSession과 같은 이유). 같은 순서로의 쓰기는 무시한다.
            .onChange(of: tabOrderRaw) { old, new in
                guard AppTab.order(stored: old) != AppTab.order(stored: new) else { return }
                directionsPrefill = nil
                tabOrderEpoch += 1
            }
            // 언어 전환도 같은 규율(A61): 재생성된 길찾기 탭이 남은 프리필로 다시 조회하지 않게 한 갱신에 묶는다.
            .onChange(of: languageRaw) { _, _ in
                directionsPrefill = nil
                languageEpoch += 1
            }
            // 최소화된 안내의 띠바(N1 spec §2.3) — 탭 바 바로 위, 모든 탭 공통. iOS 26은
            // 탭 바 액세서리가 그 자리(콘텐츠 → 띠바 → 탭 바)를 시스템이 보장한다.
            // 접근성 객체 하나(버튼). live region이 아니다 — 안내 통지는 모델 창구가 낸다.
            .modifier(GuideBandAccessory(isShown: showsGuideBand) { guideBand(tab: selectedTab) })
            // 나들이 첫 진입 안내(E92, 3.0): 확인해야 시작한다. 시스템 대화상자라 VoiceOver가 제목·본문·버튼을 읽는다.
            .alert(appLocalized("ios.outing.noticeTitle"), isPresented: Binding(
                get: { guideSession.outingNoticePending },
                set: { guideSession.outingNoticePending = $0 }
            )) {
                Button(appLocalized("ios.outing.noticeConfirm")) { guideSession.acceptOutingNotice() }
                Button(appLocalized("ios.outing.noticeCancel"), role: .cancel) {}
            } message: {
                Text(appLocalized("ios.outing.noticeBody"))
            }
            // 안내 중 다른 안내를 시작하려 할 때의 거절 문장 — VoiceOver가 꺼져 있을 때만 선다(통지와 같은 문장, 감사 §3.4).
            .alert(
                guideSession.startRefusalNotice ?? "",
                isPresented: Binding(
                    get: { guideSession.startRefusalNotice != nil },
                    set: { if !$0 { guideSession.startRefusalNotice = nil } })
            ) {
                Button(appLocalized("actions.close"), role: .cancel) {}
            }
            // 안내 시트(N1 §2.2). item 하나로 두 시트를 직렬화한다(설계 리뷰 M2). 내리는
            // 제스처는 전부 최소화다 — 콜백 시점의 모델 상태로 뜻을 정하지 않는다(C3·C4).
            .sheet(item: Binding(
                get: { guideSession.presentedScreen },
                set: { screen in
                    if screen == nil, guideSession.hasScreen { guideSession.isMinimized = true }
                }
            )) { screen in
                switch screen {
                case .beacon:
                    BeaconTrackingSheet(
                        model: guideSession.beacon,
                        onStop: { guideSession.beacon.stopByUser() },
                        onMinimize: { guideSession.isMinimized = true },
                        onDestinationCommitted: { GuideFormSyncStore.shared.post($0) },
                        onWaypointCommitted: { GuideFormSyncStore.shared.postWaypoint($0) },
                        onWaypointRemoved: { GuideFormSyncStore.shared.postWaypointCleared(at: $0) },
                        onCarWalkHandoff: { guideSession.acceptCarWalkHandoff() },
                        journeyButton: journeyStageButton
                    )
                case .transit:
                    TransitTrackingSheet(
                        model: guideSession.transit,
                        onStop: { guideSession.transit.stop(playStopTone: true) },
                        onWalkHandoff: guideSession.transit.dest == nil
                            ? nil : { guideSession.acceptWalkHandoff() },
                        detailDest: guideSession.transit.dest,
                        onDestinationCommitted: { GuideFormSyncStore.shared.post($0) },
                        onMinimize: { guideSession.isMinimized = true }
                    )
                case .outing:
                    OutingSheet(
                        model: guideSession.outing,
                        onMinimize: { guideSession.isMinimized = true },
                        onReturn: { guideSession.acceptOutingReturn() },
                        // 기록 줄의 「도보 안내 시작」과 답 아래 버튼 — 넘기는 길은 `handOverOuting` 하나다(E82 V13).
                        onHandOver: { guideSession.handOverOuting(to: $0, start: $1) }
                    )
                case .journey:
                    JourneySheet(session: guideSession, onMinimize: { guideSession.isMinimized = true })
                }
            }
            // 화면이 사라지면 최소화·띠바 포커스를 되돌린다(설계 리뷰 M1·M9). 다음 구간으로 넘기는 사이(E97)의 짧은 공백은 사라진
            // 것이 아니다 — 접어 둔 안내가 저절로 펼쳐져 쓰던 화면을 덮지 않게 한다.
            .onChange(of: guideSession.hasScreen || guideSession.isHandingOff) { _, has in
                guard !has else { return }
                guideSession.isMinimized = false
                bandFocusTask?.cancel()
                bandFocusTask = nil
                bandFocusedTab = nil
                skipBandLanding = false
            }
            .onChange(of: guideSession.isMinimized) { _, minimized in
                bandFocusTask?.cancel()
                // 펼치면 바인딩을 비운다 — 안 비우면 다음 최소화의 대입이 같은 값이라
                // 포커스 전이가 걸리지 않는다(리뷰 2026-08-23).
                guard minimized else { bandFocusTask = nil; bandFocusedTab = nil; return }
                if skipBandLanding { skipBandLanding = false; bandFocusTask = nil; return }
                let target = selectedTab
                bandFocusTask = Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(450))
                    guard !Task.isCancelled else { return }
                    bandFocusedTab = target
                    try? await Task.sleep(for: .milliseconds(600))
                    guard !Task.isCancelled, bandFocusedTab != target else { return }
                    bandFocusedTab = target
                }
            }
            .preferredColorScheme(ThemePreference(rawValue: themeRaw)?.colorScheme)
            .environment(\.refreshTab, refreshCurrentTab)
            .environment(\.openSettings, { showsSettings = true })
            // `.id` 바깥이라 언어 전환의 트리 재생성에도 열린 채로 유지된다.
            .sheet(isPresented: $showsSettings) { SettingsView() }
            // 2.0 공지 — 앱을 열면 바로, 어느 탭이든(위원장 판정 2026-10-01). 콜드 런치에는 어느 시트도
            // 떠 있지 않아 경합이 없다. ⚠ `interactiveDismissDisabled`를 붙이지 않는다(도보 공지 V1과 같은
            // 계약, spec 2026-08-15 §5.1) — 탈출 제스처는 이 앱 1급 사용자가 모달에서 빠져나오는 표준 수단이다.
            .sheet(isPresented: $releaseNoticePresented) {
                ReleaseNoticeSheet {
                    UserDefaults.standard.set(true, forKey: ReleaseNotice.key)
                    releaseNoticePresented = false
                }
            }
            // 콜드 런치에서 인텐트 perform()이 첫 body보다 먼저 끝난 경우를 소비.
            // 이후(웜 진입)는 onChange가 받는다. pending을 즉시 비우므로
            // epoch 재생성으로 .task가 다시 돌아도 멱등.
            .task {
                #if DEBUG
                // 계측을 앱 수명 1회 설치로 올린다(종전엔 채팅 진입 시에만 설치돼,
                // 검색·길찾기 탭에서 시작된 받아쓰기가 로그에서 통째로 누락됐다 —
                // 2026-08-01 무음 통지 판정이 그 사각에 막혔던 실측).
                installChatFocusObserverOnce()
                #endif
                // 2.0 공지(미확인이면). 앱 수명 1회 판정 — `.id` 재생성 밖이라 언어 전환·세션 리셋에 다시 돌지 않는다.
                // 단축어 소비보다 먼저 정한다: 「음성 검색」 소비가 공지가 떠 있는지를 읽는다(A79, `releaseNoticeShowing`).
                if !ReleaseNotice.confirmed {
                    releaseNoticePresented = true
                }
                releaseNoticeDecided = true
                consumeLaunchAction()
                // 수동 위치 자동 해제 통지 채널. 사용자가 요청하지 않은 상태 변경이라
                // polite로 낸다. ⚠ 이 통지가 없으면 해제가 조용한 실패가 된다 —
                // VoiceOver는 포커스 밖 텍스트 변경을 읽지 않으므로 "표시줄이 말한다"는
                // 그 줄로 돌아갈 때만 성립하고, 표시줄이 없는 화면에서 복귀하면 아예
                // 만나지 못한다.
                ManualLocationJudge.announcer = {
                    AccessibilityNotification.Announcement(
                        appLocalized("manualLocation.autoCleared")
                    ).post()
                }
                // 판정 트리거 ③(앱 시작). onChange는 *변화*에만 발화하므로 콜드 런치의
                // 첫 .active를 놓칠 수 있다 — 그 창을 이 .task가 닫는다.
                await ManualLocationJudge.run()
            }
            .onChange(of: launchStore.pending) { _, _ in consumeLaunchAction() }
            #if EXPERIMENTAL
            // 흔들면 어느 화면에서나 장소 검색 창으로(E87, 실험판). 리셋 없이 초점만 옮긴다(단축어 진입과 다르다).
            .onDeviceShake(perform: handleShake)
            #endif
            // 인앱 "길찾기" 진입(장소 상세·검색): 단축어와 달리 세션 리셋 없음(다른 탭
            // 상태 보존). 콜드 런치 레이스가 없어(버튼은 앱 실행 중에만 눌린다)
            // .task 대응짝은 불필요하다. .onChange만으로 충분하다.
            .onChange(of: directionsPrefillStore.pending) { _, newValue in consumeDirectionsPrefill(newValue) }
            .onChange(of: scenePhase) { _, phase in
                // 세션이 탭 밖에 살므로 전경·배경 전환도 여기서 전달한다(N1). 유휴 리셋보다 **앞**이다
                // (A31 축 ②): 오래된 종료 화면을 먼저 걷어야 리셋의 TabView 재생성에서 옛 시트가
                // 한 프레임 떴다 닫히며 VoiceOver 포커스를 흔들지 않는다. 추적 중 세션은 리셋 대상이
                // 아니라(`!guideSession.isActive` 가드) 순서가 그쪽에 영향을 주지 않는다.
                guideSession.handleScenePhaseChange(to: phase)
                switch phase {
                case .background:
                    backgroundedAt = .now
                case .active:
                    // .inactive(전화·알림센터 등 짧은 인터럽션)는 기록하지 않아
                    // 오리셋이 없다 — .background 경유 복귀만 판정.
                    // 실시간 안내 세션이 살아 있으면 리셋하지 않는다(피드백 라운드1
                    // 11-가): 리셋의 TabView 재생성이 진행 중인 안내를 소멸시킨다 —
                    // 안내 중 복귀는 "유휴"가 아니다. 웹 IdleReset 동일 예외.
                    // 여정(E70)의 단계 사이(준비·실패)도 안내 중이다 — 결정을 기다리는 시트를 재생성하지 않는다.
                    if IdleReset.shouldReset(backgroundedAt: backgroundedAt, now: .now),
                       !guideSession.isOccupied {
                        resetSession()
                    }
                    backgroundedAt = nil
                    // 판정 트리거 ①(포그라운드 복귀). 유휴 리셋 여부와 무관하다 —
                    // 짧게 나갔다 와도 그 사이에 이동했을 수 있다.
                    Task { await ManualLocationJudge.run() }
                default:
                    break
                }
            }
        }
    }

    /// 여정(E70 §6.3) 택시·출구 도보 단계의 시트 버튼 — 그 단계가 도는 동안만. 누른 순간의 token으로 전이한다.
    private var journeyStageButton: (label: String, action: () -> Void)? {
        guard guideSession.trip == nil else { return nil }  // 앞뒤 구간 보기가 대신한다(E97)
        switch guideSession.journey?.phase {
        case .running(.taxiIn)?:
            return (appLocalized("ios.journey.taxiDropped"), { guideSession.journeyAction(.taxiDropped) })
        case .running(.egress)?:
            return (appLocalized("ios.journey.taxiBoarded"), { guideSession.journeyAction(.taxiBoarded) })
        default:
            return nil
        }
    }

    private var showsGuideBand: Bool { guideSession.hasScreen && guideSession.isMinimized }

    private var tabOrder: [AppTab] { AppTab.order(stored: tabOrderRaw) }

    /// 띠바 본체 — 26 액세서리와 18~25 폴백이 같은 뷰를 쓴다. 착지 바인딩은 항목 정체성
    /// 옵셔널(`bandFocusedTab == tab`)이라 18~25에서 탭마다 인스턴스가 있어도 최소화 시점의
    /// 선택 탭 것만 반응한다(CLAUDE.md "Bool 바인딩을 여러 행에 붙이지 말 것"). 26 액세서리는
    /// 인스턴스 하나라 현재 선택 탭을 정체성으로 쓴다.
    @ViewBuilder private func guideBand(tab: AppTab) -> some View {
        if showsGuideBand {
            GuideBandView(session: guideSession) {
                guideSession.isMinimized = false
            }
            .accessibilityFocused($bandFocusedTab, equals: tab)
        }
    }

    /// 18~25 폴백: 탭 **콘텐츠**의 하단 safe area에 띠바를 얹는다. 콘텐츠 safe area는
    /// 탭 바를 제외하므로 탭 바 바로 위에 놓이고, 콘텐츠 트리 안이라 VoiceOver 순서도
    /// 콘텐츠 → 띠바 → 탭 바다. 26은 액세서리가 맡으므로 여기선 아무것도 하지 않는다.
    @ViewBuilder private func withGuideBand(_ tab: AppTab, _ content: some View) -> some View {
        if #available(iOS 26, *) {
            content
        } else {
            content.safeAreaInset(edge: .bottom) { guideBand(tab: tab) }
        }
    }

    /// 초기 화면 복귀(유휴 복귀·단축어 공용): 뷰 전체 재생성 + 기본 탭 복귀.
    /// directionsPrefill도 함께 비운다(Task I4). 안 비우면 지난 "길찾기" 진입의
    /// 도착지가 리셋 후에도 살아남아 다음 길찾기 탭 진입에 유령으로 재적용된다.
    private func resetSession() {
        sessionEpoch += 1
        selectedTab = .initial
        resetChatModel()
        directionsPrefill = nil
    }

    /// 현재 탭만 초기 상태로(제목 메뉴 "새로고침"): 탭 이동 없음, 해당 탭 epoch만 증가.
    /// 채팅은 진행 중 스트림을 요청째 취소하고 새 대화로 교체한다(idle-reset 불변식 공유).
    /// 다른 탭은 `.id` 재생성만으로 충분하다. 뷰가 소멸하며 그 아래 Task도 함께 취소된다
    /// (SwiftUI 자식 뷰 소멸 시 `.task`가 캔슬 신호를 받는 계약, 명시 cancel 불필요).
    private func refreshCurrentTab() {
        switch selectedTab {
        case .chat:
            chatEpoch += 1
            resetChatModel()
        case .search:
            searchEpoch += 1
        case .directions:
            directionsEpoch += 1
            // "새로고침"은 완전한 빈 상태로 돌아가는 계약이라 프리필도 함께 비운다
            // (Task I4). 안 비우면 지난 "길찾기" 도착지가 새로고침 후에도 되살아난다.
            directionsPrefill = nil
        case .nearby:
            nearbyEpoch += 1
        }
    }

    /// 채팅 대화 폐기: 진행 중 스트림을 요청째 취소하고 새 대화로 교체(일회성 대화 계약).
    /// 뷰 재생성(.id)만으론 스트림 Task가 살아남아 유령 햅틱·낭독을 주입하므로 명시 취소가 필수.
    private func resetChatModel() {
        chatModel.cancel()
        chatModel = ChatModel()
    }

    /// 단축어 진입 라우팅. 두 액션 모두 초기 화면 리셋 후 목적 탭으로
    /// (딥 내비게이션에 머물던 화면 위에 탭만 바뀌는 어정쩡함 방지).
    /// voiceSearch는 마이크 시작을 재생성된 SearchView에 플래그로 위임.
    /// 새 소식 창이 지금 떠 있다(또는 이번 실행의 판정 전이라 곧 뜬다).
    private var releaseNoticeShowing: Bool {
        releaseNoticePresented || (!releaseNoticeDecided && !ReleaseNotice.confirmed)
    }

    private func consumeLaunchAction() {
        guard let action = launchStore.pending else { return }
        launchStore.pending = nil
        // 직전 voiceSearch의 잔존 플래그를 액션 무관하게 소거(유령 마이크 시작 차단)
        launchStore.voiceStartRequested = false
        // 인텐트 진입 자체가 리셋이므로 같은 포그라운드 전환의 유휴 복귀 판정을
        // 무효화 — 실행 순서와 무관하게 인텐트가 고른 탭이 최종 승자.
        backgroundedAt = nil
        sessionEpoch += 1
        resetChatModel() // 인텐트 진입도 세션 리셋 — 채팅 스트림·대화 동반 폐기
        directionsPrefill = nil // 길찾기 프리필도 동반 폐기(Task I4, 유령 재적용 차단)
        switch action {
        case .voiceSearch:
            selectedTab = .search
            // 새 소식 창이 지금 떠 있으면 받아쓰기를 저절로 시작하지 않는다 — 녹음 중에 창 제목이 낭독되고 중지 버튼이 창
            // 뒤에 갇힌다. 창을 닫은 뒤에도 시작하지 않고 사용자가 버튼을 직접 누른다(A79 위원장 판정 2026-12-05).
            // 판정은 「확인하지 않았다」가 아니라 「지금 떠 있다」다: 쓸어 닫은 뒤 같은 실행의 바로가기는 창 없이 들어온다.
            launchStore.voiceStartRequested = !releaseNoticeShowing
        case .nearby:
            selectedTab = .nearby
        }
    }

    #if EXPERIMENTAL
    /// 흔들기 → 장소 검색 창(E87, 위원장 판정 2026-11-16·17). 세션 리셋 없이(다른 탭 상태 보존) 덮개를 걷고 검색 탭으로 가서
    /// 검색 창 초점을 요청한다. 안내 시트는 접기만 한다 — 안내는 뒤에서 계속(종료·소거 없음, 판정 ②). 접기는 나들이 받아쓰기도
    /// 끝내고 보낸다(`GuideSession.isMinimized`). 받아쓰기를 켜지 않고 통지를 겹치지 않는다(판정 2026-11-17: 초점이 신호다).
    /// 설정·2.0 공지는 루트가 띄운 시트라 상태로 닫는다(공지는 확인하지 않은 것이라 다음 실행에 다시 뜬다). 다른 탭이 띄운
    /// 시트는 루트 상태가 아니라 창에서 닫는다(`dismissLeftoverModals`).
    private func handleShake() {
        // 손으로 접은 직후의 늦은 띠바 착지 대입이 흔든 뒤 초점을 끌어가지 않게 한다.
        bandFocusTask?.cancel()
        bandFocusTask = nil
        if guideSession.hasScreen, !guideSession.isMinimized {
            skipBandLanding = true
            guideSession.isMinimized = true
        }
        showsSettings = false
        releaseNoticePresented = false
        selectedTab = .search
        ShakeToSearch.shared.requestFocus()
        ShakeToSearch.dismissLeftoverModals()
    }
    #endif

    /// 장소 상세·검색 결과 "길찾기" 진입 소비(Task I4). 세션 리셋 없이 길찾기 탭으로만
    /// 전환한다. 사용자가 이미 채팅·검색을 쓰던 중일 수 있어 단축어 진입과 달리 그
    /// 상태를 보존해야 한다. directionsEpoch 갱신이 DirectionsTabView를 새로 만들어
    /// 이전 도착지·결과를 원자 교체한다(브리프 §4).
    /// 최근 장소 기록(스펙 2026-07-26)도 여기서 1회 수행한다 — 프리필 이벤트가
    /// 정확히 한 번 발생하는 지점이라, DirectionsModel.init(App body 재평가마다
    /// 반복 호출)에서 기록하면 삭제한 최근 장소가 다음 재평가에서 부활하는
    /// 부수효과가 있었다(2026-07-26 리뷰 발견).
    private func consumeDirectionsPrefill(_ prefill: DirectionsPrefill?) {
        guard let prefill else { return }
        directionsPrefillStore.pending = nil
        // 안내가 바꾼 목적지·경유지가 아직 폼에 닿지 못하고 남아 있으면 버린다(A100). 새 화면이 그 값을 받으면 방금 채운 값을 덮는다.
        GuideFormSyncStore.shared.discard()
        directionsPrefill = prefill
        directionsEpoch += 1
        // 안내 시트 위(장소 상세 → 장소 채팅)에서 넘어온 길찾기면 안내 시트는 접고 안내는 이어 간다. 커서는 길찾기 화면 몫이다.
        if guideSession.hasScreen, !guideSession.isMinimized {
            skipBandLanding = true
            guideSession.isMinimized = true
        }
        selectedTab = .directions
        directionsPrefillStore.recordEntry()
        // 채팅 여정 카드가 결과를 조회 없이 넘긴 진입은 여기서 최근 경로에 남긴다(E70-b S5 — 정확히 한 번 일어나는 자리).
        // 재조회로 넘긴 진입은 `performJourney`가 기록한다.
        if let journey = prefill.journey, journey.result != nil,
           case .place(let label, let lat, let lng, let roman) = prefill.endpoint {
            recordJourneyRecentRoute(
                dest: RecentEndpoint(label: label, lat: lat, lng: lng, labelRoman: roman),
                board: journey.board, alight: journey.alight)
        }
        if case .place(let label, let lat, let lng, let roman) = prefill.endpoint {
            // 프리필은 그 필드의 확정이므로 같은 스코프에 기록한다(분리 저장) —
            // "여기부터"를 출발지 최근 목록에 넣지 않으면 다음에 그 장소를 출발지로
            // 다시 고를 때 검색부터 해야 한다.
            RecentSearchStore().recordEndpoint(
                RecentEndpoint(label: label, lat: lat, lng: lng, labelRoman: roman),
                scope: prefill.role == .from ? .from : .to)
        }
        // 말한 출발지의 채팅 경로 카드가 함께 넘긴 출발지(E93)도 그 칸의 확정이다.
        if case .place(let label, let lat, let lng, let roman)? = prefill.origin {
            RecentSearchStore().recordEndpoint(
                RecentEndpoint(label: label, lat: lat, lng: lng, labelRoman: roman), scope: .from)
        }
        // 채팅 경로 카드가 함께 넘긴 경유지(E83 R8)도 그 칸의 확정이라 경유지 최근 목록에 남긴다.
        if case .place(let label, let lat, let lng, let roman)? = prefill.via {
            RecentSearchStore().recordEndpoint(
                RecentEndpoint(label: label, lat: lat, lng: lng, labelRoman: roman), scope: .via)
        }
    }
}

/// iOS 26 탭 바 액세서리(`tabViewBottomAccessory`)로 띠바를 탭 바 바로 위에 둔다.
/// 모디파이어를 조건부로 붙였다 뗐다 하지 않는다(TabView 정체성이 바뀌어 탭 상태가
/// 소멸) — 항상 붙이고 내용을 조건으로 비운다. 26 미만은 no-op(폴백은 `withGuideBand`).
private struct GuideBandAccessory<Band: View>: ViewModifier {
    let isShown: Bool
    @ViewBuilder let band: () -> Band

    func body(content: Content) -> some View {
        if #available(iOS 26.1, *) {
            // `isEnabled`가 꺼지면 액세서리 자리 자체가 사라진다(빈 캡슐 없음).
            content.tabViewBottomAccessory(isEnabled: isShown) { band() }
        } else if #available(iOS 26, *) {
            // 26.0엔 `isEnabled` 오버로드가 없다 — 내용을 비우는 것이 최선(`band`가
            // 조건으로 비어 있다).
            content.tabViewBottomAccessory { band() }
        } else {
            content
        }
    }
}

/// 띠바(N1) — 최소화된 안내를 탭 바 위 한 줄로 대표한다. 버튼 하나 = 접근성 객체 하나.
/// 라벨 = 수단별 요약 + "안내 시트 펼치기". 거리 낭독은 `spokenDistanceUnits`(VO가 `850m`을
/// minutes로 읽는다 — 설계 리뷰 M6), 시각은 `formatDistance` 원문.
struct GuideBandView: View {
    let session: GuideSession
    let onReturn: () -> Void

    var body: some View {
        Button(action: onReturn) {
            VStack(alignment: .leading, spacing: 2) {
                Text(summaryText)
                    .font(.subheadline)
                Text(appLocalized("guide.band.return"))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal)
            .padding(.vertical, 8)
            .frame(minHeight: 44)
            // 글자 없는 자리도 눌리게(plain 버튼은 그린 글자만 받는다).
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
        // ⚠ `ignoresSafeAreaEdges: []` 필수. 기본값(.all)은 배경을 아래 safe area까지 늘리는데
        // 탭 콘텐츠 inset 안에서 그 아래는 **탭 바**라, 버튼의 AX 프레임이 탭 바를 덮었다
        // (AXe 실측 2026-08-23: 높이 133pt, 자동화 탭이 탭 바에 떨어짐).
        .background(.bar, ignoresSafeAreaEdges: [])
        .accessibilityLabel(joinText(spokenUnits(summaryText), appLocalized("guide.band.return")))
    }

    /// 수단별 요약(spec §2.3 표). 비콘이 우선(핸드오프 600ms 창에서 `screen`과 같은 순서).
    private var summaryText: String {
        let beacon = session.beacon
        let beaconDest = beacon.spokenDestinationName ?? beacon.destinationLabel
        if beacon.isTracking {
            if let meters = beacon.bandDistanceMeters {
                return appLocalized("guide.band.remaining", beaconDest, formatDistance(meters))
            }
            return appLocalized("guide.band.starting", beaconDest)
        }
        if beacon.arrivalDest != nil {
            return appLocalized(
                beacon.endKind == .stopped ? "guide.band.ended" : "guide.band.arrived",
                beaconDest)
        }
        // 나들이(E51) — 비콘 다음·대중교통 앞(`GuideSession.screen`과 같은 순서).
        let outing = session.outing
        if outing.isTracking || outing.endScreen != nil { return outing.bandLine }
        // 여정 단계 사이(E70) — 대중교통 세션이 없을 때만(`GuideSession.screen`과 같은 순서).
        if session.journey != nil, !session.transit.isTracking { return journeyStatusText(session) }
        let transit = session.transit
        let leg = transit.currentLeg
        // 노선을 모르면(E76 후속 ⓕ) 번호 자리가 없는 전용 문장을 쓴다(조각 조립이 아니라 키 하나 — 언어별 어순).
        let lineUnconfirmed = leg.map { transitRideLineUnconfirmed($0, lock: transit.state?.lock) } == true
        // 재선택한 역이 있으면 시트의 대기 문장처럼 그 역을 말한다.
        let shown = leg.map { transit.displayLeg($0, useOverride: true) }
        switch guideBandSummary(
            phase: transit.state?.phase, boardStop: shown.map { displayLabelText($0.board) },
            line: shown.map { displayLabelText($0.line) },
            remaining: transit.state?.remaining, hasWalkHandoff: transit.pendingWalkHandoff != nil,
            destChangeLabel: transit.pendingDestChange?.spokenLabel,
            destChangeFailed: {
                switch transit.pendingDestChange?.phase {
                case .failed, .empty: true
                default: false
                }
            }()
        ) {
        case .waiting(let stop, let line):
            return appLocalized("guide.band.transitWaiting", stop, line)
        case .riding(_, let remaining?) where lineUnconfirmed:
            return appLocalized("guide.band.transitRidingBusUnconfirmed", remaining)
        case .riding(_, nil) where lineUnconfirmed:
            return appLocalized("guide.band.transitRidingBusUnconfirmedNoCount")
        case .riding(let line, let remaining?):
            return appLocalized("guide.band.transitRiding", line, remaining)
        case .riding(let line, nil):
            return appLocalized("guide.band.transitRidingNoCount", line)
        case .arrived:
            // 닿은 곳은 이 구간의 하차역이다 — 목적지로 말하면 갈아탈 역에서도 다 왔다고 들린다(A93).
            return appLocalized(
                "guide.band.transitArrived",
                leg.map { displayLabelText(transit.displayLeg($0, useOverride: false).alight) }
                    ?? transit.spokenDestinationName ?? transit.destinationLabel)
        case .destChangePending(let label):
            return appLocalized("guide.band.transitDestChangePending", label)
        case .destChangeFailed(let label):
            return appLocalized("guide.band.transitDestChangeFailed", label)
        case nil:
            return ""
        }
    }
}
