import SwiftUI
import Accessibility
import GildongmuKit

struct SearchView: View {
    @State private var model = SearchModel()
    @State private var speech = SpeechService()
    /// 장소 섹션 분류·지역 필터(웹 bucket/region state 미러). 새 검색마다 초기화(runSearch).
    @State private var bucket: String?
    @State private var region: String?
    /// 검색 완료 후 첫 결과로 VoiceOver 포커스 이동(웹 "settled 후 1회 포커스" 원칙의 iOS 문법).
    /// 행 키는 섹션 접두("place-"·"address-"·"web-")로 List 전역 유일.
    @AccessibilityFocusState private var focusedRowID: String?
    /// 결과 행 커스텀 액션의 장소 채팅 sheet(내 주변 뷰들과 동형). 표시마다 새 대화.
    @State private var chatPlace: Place?
    /// 최근 검색(스펙 2026-07-26). 검색 전 초기 화면에만 노출, 기록은 runSearch 공용 경로.
    private let recentStore = RecentSearchStore()
    @State private var recentQueries: [RecentQuery] = []
    @AccessibilityFocusState private var focusedRecentQuery: RecentQuery?
    /// 목록 소멸 시 포커스 착지점 — 항상 존재하는 마이크 행(스펙 §5).
    @AccessibilityFocusState private var micRowFocused: Bool
    @State private var rowFocusTask: Task<Void, Never>?
    /// 고정 항목 이동 뒤 커서 유지 재시도(E67).
    @State private var reorderFocusTask: Task<Void, Never>?
    /// 장소 상세 등 깊은 화면의 쌓임. 흔들기(E87, 실험판)가 목록 루트로 되돌릴 때만 비운다.
    @State private var path = NavigationPath()
    /// 장소 검색 입력 창의 키보드 초점(E87 흔들기, 실험판). 키보드 초점이 VoiceOver 커서를 끈다.
    @FocusState private var searchFieldFocused: Bool
    /// 마지막으로 검색을 실행한 말 — 실패 화면의 「다시 시도」가 이 말로 다시 검색한다.
    @State private var lastRunQuery = ""
    /// 「다시 시도」로 시작한 검색이 도는 중인가. 그동안만 실패 화면과 버튼을 남긴다(키보드로 낸 새 검색은 종전처럼 진행 표시).
    @State private var retrying = false

    var body: some View {
        NavigationStack(path: $path) {
            ScrollViewReader { proxy in
            // 넓고 낮은 창(가로)에서는 앞 칸(받아쓰기·위치·정렬)과 뒤 칸(최근 검색·결과)으로 나뉜다(E91).
            TwoPaneList {
                // 마이크는 검색 필드 바로 다음 행(위원장 판정 2026-09-04: 시스템 검색창
                // 옆에는 버튼을 붙일 자리가 없고, toolbar(내비 바)에 두면 VoiceOver가
                // 제목보다 먼저 읽는다 — 실기기 실측). WhatsApp식 홀드(2026-07-20 탭 토글
                // 대체): 검색어는 짧아 홀드 단일 동작만(잠금·취소 슬라이드는 채팅 전용).
                // 최종 텍스트를 검색어로 넣고 즉시 검색(웹 음성 검색 계약). partial은
                // 필드에 실시간 반영하지 않는다(필드 값 경합 회피, 최종만). 포커스 이동은
                // 하지 않는다 — 검색이 자동 실행되는 설계라 다음 행동(결과 확인)의
                // 목적지는 settled 후 첫 결과 행 포커스(resultsRevision onChange)가 담당.
                Section {
                    HoldDictationButton(
                        speech: speech,
                        hint: appLocalized("ios.voice.holdHintSearch"),
                        showsTitle: true,
                        onTranscript: { text in
                            // 후행 마침표 제거 — 통지·입력값·질의가 같은 문자열이어야
                            // 들은 것과 검색된 것이 어긋나지 않는다(VoiceQuery.swift 실측).
                            let query = normalizeVoiceQuery(text)
                            model.query = query
                            AccessibilityNotification.Announcement(query).post()
                            runSearch()
                        },
                        onPause: nil
                    )
                    .accessibilityFocused($micRowFocused)
                }
                Section { LocationBarView() }
                // 리뷰순 토글(spec 2026-08-17 §6): ko + 네이버 키(응답 provider 관측)일 때만.
                // 라벨 전환이 곧 상태 신호. 섹션 밖에 두는 이유 — 리뷰순 0건이면 장소 섹션이
                // 사라지는데 토글은 남아 있어야 되돌아갈 수 있다. 칩(클라 필터)과 다른 층이라
                // 칩 행에 넣지 않는다. 최근 검색과는 동시에 서지 않으므로(결과 전·후) 앞 칸에 둔다.
                if model.canSortByReview, model.outcome != nil {
                    Button(appLocalized(model.sort == .review ? "search.sortByAccuracy" : "search.sortByReview")) {
                        bucket = nil
                        region = nil
                        model.toggleSort()
                    }
                }
            } trailing: {
                // 최근 검색(스펙 2026-07-26): 검색 전 초기 상태에만. 행 활성화=재검색,
                // swipeActions(고정 토글·삭제 — 고정이 앞, 위원장 지시 2026-08-12)가
                // VoiceOver 로터 커스텀 액션으로 자동 노출된다. 고정 항목은 라벨 접미사
                // "고정됨" 하나로 시각·낭독 동시 전달(한 줄 = 한 객체, 스펙 §4). 고정이 둘
                // 이상이면 고정 행에 순서 바꾸기 로터 액션(E67)이 더해진다.
                if model.outcome == nil && !model.isSearching && !recentQueries.isEmpty {
                    Section(appLocalized("recent.title")) {
                        // ⚠ id: \.self 금지 — pinned가 Hashable에 포함되어 토글이 행을
                        // 파괴(포커스 이탈)한다. Identifiable(text 키)로 행을 제자리 유지.
                        ForEach(recentQueries) { query in
                            Button(query.pinned
                                ? joinText(query.text, appLocalized("recent.pinned"))
                                : query.text
                            ) {
                                model.query = query.text
                                runSearch()
                            }
                            .accessibilityFocused($focusedRecentQuery, equals: query)
                            .reorderActions(pinnedMoves(query)) { move in
                                moveRecent(query, move, reveal: { proxy.scrollTo(query.id) })
                            }
                            .swipeActions {
                                Button(appLocalized(query.pinned ? "recent.unpin" : "recent.pin")) {
                                    togglePinRecent(query)
                                }
                                Button(appLocalized("recent.delete"), role: .destructive) {
                                    deleteRecent(query)
                                }
                            }
                        }
                        Button(appLocalized("recent.clearAll")) { clearRecent() }
                    }
                }
                if let outcome = model.outcome {
                    ForEach(Array(outcome.orderedSections.enumerated()), id: \.offset) { _, section in
                        sectionView(section)
                    }
                }
            } trailingOverlay: {
                // 다시 시도가 받아쓰기 중에 끝나면 받아쓰기가 끝날 때까지 이 화면과 「검색 중」 버튼을 남긴다(A78 spec §1.3):
                // 두 손가락 두 번 탭은 커서를 이 버튼에 둔 채 녹음해, 버튼이 사라지거나 라벨이 바뀌면 녹음 중에 낭독된다.
                // `retrying`은 결과 도착과 같은 갱신에서 이미 참이라 한 프레임도 버튼이 빠지지 않는다.
                if (model.failed || retryHeldOpen) && (!model.isSearching || retrying) {
                    // 3-state: "조회 실패"는 "결과 없음"과 다른 화면·문장(뭉개기 금지)
                    // 다시 시도 버튼(감사 2026-12-03 §4.1): 실패 화면에서 상단 줄 「새로고침」을 다시 시도로 알고 누르면
                    // 검색어까지 지워진다. 다시 검색하는 동안에도 이 화면과 버튼을 남긴다 — 버튼이 사라지면 커서가 떨어진다
                    // (헌장 §5). 진행은 라벨 전환이 알린다(길찾기 조회 버튼 관례, disabled 금지).
                    ContentUnavailableView {
                        Label(appLocalized("ios.search.failedTitle"), systemImage: "wifi.exclamationmark")
                    } actions: {
                        Button {
                            retrySearch()
                        } label: {
                            // 이 자리의 버튼은 글자 높이만큼만 눌린다 — 터치 타깃 44pt를 채운다. 크기는 라벨 **안**에 건다
                            // (버튼 바깥의 frame은 칸만 키우고 눌리는 영역은 그대로다).
                            Text(appLocalized(model.isSearching || retryHeldOpen ? "ios.search.searching" : "ios.transitGuide.recoveryRetry"))
                                .frame(minWidth: 44, minHeight: 44)
                                .contentShape(Rectangle())
                        }
                    }
                } else if model.isSearching {
                    ProgressView(appLocalized("ios.search.searching"))
                } else if model.outcome != nil && model.totalCount == 0 {
                    ContentUnavailableView.search
                }
            }
            .navigationDestination(for: Place.self) { PlaceDetailView(place: $0) }
            // navigationTitle은 유지(상세 push 시 뒤로 버튼 라벨 "길동무" 보존),
            // 중앙 표시는 공통 길동무 메뉴가 대체(새로고침·설정).
            .navigationTitle(appLocalized("app.title"))
            .navigationBarTitleDisplayMode(.inline)
            .gildongmuTitleMenu()
            .searchable(text: $model.query, prompt: Text(appLocalized("ios.search.prompt")))
            .onSubmit(of: .search) { runSearch() }
            #if EXPERIMENTAL
            // 흔들기(E87): 검색 화면의 덮개(장소 채팅)를 걷고 목록 루트로 되돌린 뒤 검색 창에 초점을 둔다.
            .shakeSearchFocusTarget(focused: $searchFieldFocused) {
                chatPlace = nil
                path = NavigationPath()
            }
            #endif
            // 단축어 "음성 검색" 진입: App이 리셋·탭 전환을 마친 뒤 세운 플래그를
            // 재생성된 이 뷰가 소비해 마이크 시작(시작음·햅틱·권한은 기존 경로 그대로).
            // 홀드 없이 시작된 이 세션의 정지는 마이크 행 탭(HoldDictationButton의
            // 외부 시작 세션 공용 정지 경로)이 담당한다.
            .task {
                // 결과 보류 판정은 결과가 도착한 순간의 받아쓰기 상태를 직접 읽는다(A78 spec §1.1).
                let speech = speech
                // 다른 화면(재생성된 새 검색 화면·채팅)의 녹음도 센다: 단축어 진입은 탭 트리를 새로 만들어 옛 화면의 검색이 새 녹음 중에 끝난다.
                model.isDictating = { speech.phase != .idle || SpeechService.isAnyActive }
                recentQueries = recentStore.queries()
                let store = LaunchActionStore.shared
                if store.voiceStartRequested {
                    store.voiceStartRequested = false
                    // 이 세션의 정지는 마이크 행 짧은 탭이므로 VO 커서를 미리 그 행에
                    // 놓는다(위원장 지시 2026-07-26). 화면 최상단에서 마이크까지
                    // 스와이프로 찾아가야 정지할 수 있던 번거로움을 없앤다. 홀드 경로엔
                    // 없던 문제다: 거기선 손가락이 이미 버튼 위에 있다.
                    micRowFocused = true
                    await speech.start()
                    // 권한·모델 다운로드 대기 중 커서가 밀려났으면 되돌린다.
                    // @AccessibilityFocusState는 양방향이라 이탈 시 false로 내려오므로
                    // 재대입이 no-op이 아니다(이미 마이크에 있으면 무발화 no-op).
                    if speech.isListening {
                        micRowFocused = true
                        // 커서가 실제로 이동했다면 라벨 낭독이 시작되는데, 여기는 이미
                        // 녹음 중이라 그 발화가 전사에 혼입된다(단축어 진입 혼입과 동일
                        // 계열) — 무음 통지로 즉시 삼킨다(녹음 중 SR 발화 0 계약, 헌장 §6).
                        interruptVoiceOverSpeech()
                    }
                }
            }
            .onChange(of: model.resultsRevision) { landFirstRowFocus(proxy) }
            // 받아쓰기가 대기로 돌아오면 녹음 중에 쥔 결과의 통지·착지를 낸다(A78). 실패 안내창은 닫혀야(확인·설정 열기) 대기로 돌아온다.
            .onChange(of: speech.phase) { _, phase in
                guard phase == .idle else { return }
                model.releaseHeldDelivery()
                // 받아쓰기 중에 끝난 다시 시도를 이제 마무리한다(아래 isSearching 처리와 같다).
                if retrying, !model.isSearching { finishRetry() }
            }
            // 화면이 다시 나타났고 앱 어디에도 받아쓰기가 없다 — 다른 화면의 녹음 때문에 쥔 결과를 낸다(A78 spec §1.1).
            .onAppear {
                if speech.phase == .idle, !SpeechService.isAnyActive { model.releaseHeldDelivery() }
            }
            .onChange(of: model.isSearching) { _, searching in
                // 받아쓰기 중이면 받아쓰기가 대기로 돌아올 때 마무리한다(위 phase 처리, A78 spec §1.3).
                guard !searching, retrying, speech.phase == .idle else { return }
                finishRetry()
            }
            // 마이크는 항상 폐기(화면을 떠난 뒤 유령 청취 방지 — 탭 전환·새로고침 재생성 포함).
            // ChatConversationView 동형 teardown: 없으면 오디오 세션·인식 Task가 고아로 남는다.
            .onDisappear {
                rowFocusTask?.cancel()
                reorderFocusTask?.cancel()
                // 떠나며 받아쓰기를 폐기하는 대기 복귀는 「녹음을 마쳤다」가 아니다 — 쥔 통지·착지가 다른 화면에서 나가지 않게
                // 먼저 버린다(A78, 코드 리뷰 검출). 떠난 뒤 도착한 결과는 다시 나타날 때 낸다(onAppear).
                model.discardHeldDelivery()
                Task { await speech.cancel() }
            }
            .alert(speechAlertMessage ?? "", isPresented: speechAlertBinding) {
                // 권한 거부는 설정으로만 해결된다. 안내에 그 화면을 여는 버튼을 함께
                // (위치 안내와 같은 계약, 리뷰 M-2 수용)
                if case .denied = speech.phase {
                    Button(appLocalized("ios.common.openSettings")) { openAppSettings() }
                }
                Button(appLocalized("ios.common.ok")) {}
            }
            .sheet(item: $chatPlace) { ChatView(place: $0) }
            }
        }
    }

    /// 결과 도착 시 첫 행으로 커서를 보낸다.
    ///
    /// ⚠ **동기 대입만으로는 안 된다.** `List`의 오프스크린 행은 AX 트리에서 컬링되고,
    /// 대상이 트리에 없으면 SwiftUI가 대입을 조용히 되돌린다. 이 화면은 첫 결과 위에
    /// 마이크 행·최근 검색어·필터가 있어 첫 행이 화면 밖일 수 있다(길찾기 검색 시트에서
    /// 같은 결함을 실기기로 확정, 2026-08-02). 채팅의 검증된 순서를 그대로 따른다:
    /// **가시화(scrollTo) → 지연 → 경합 바인딩 해제 → 대입 → 되돌림 검증 → 1회 재시도.**
    ///
    /// 통지 완료는 기다리지 않는다(위원장 판정): 안내가 잘리더라도 즉시 결과로 가는
    /// 쪽이 실사용 탐색이 빠르다.
    private func landFirstRowFocus(_ proxy: ScrollViewProxy) {
        guard let first = firstRow else { return }
        rowFocusTask?.cancel()
        reorderFocusTask?.cancel()
        rowFocusTask = Task { @MainActor in
            proxy.scrollTo(first.scroll, anchor: .top)
            try? await Task.sleep(for: .milliseconds(400))
            // 착지가 걸린 뒤 받아쓰기를 시작했으면 그만둔다 — 녹음 중 커서 이동 0(A78 spec §1.3).
            guard !Task.isCancelled, speech.phase == .idle else { return }
            applyRowFocus(first.focus)

            try? await Task.sleep(for: .milliseconds(600))
            guard !Task.isCancelled, focusedRowID != first.focus else { return }
            proxy.scrollTo(first.scroll, anchor: .top)
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled, speech.phase == .idle else { return }
            applyRowFocus(first.focus)
        }
    }

    /// 경합하는 포커스 바인딩을 먼저 놓아야 대입이 먹는다.
    private func applyRowFocus(_ id: String) {
        micRowFocused = false
        focusedRecentQuery = nil
        focusedRowID = id
    }

    /// 새 검색 시작 지점(제출·음성 확정) 공용 경로. 분류·지역 필터를 초기화한 뒤
    /// 제출한다(웹 performSearch의 setBucket(null)/setRegion(null) 미러) — 필터
    /// 리셋은 결과 도착 전에 끝나므로 포커스 이동 시점엔 항상 무필터 상태다.
    private func runSearch() {
        recentQueries = recentStore.recordQuery(model.query)  // 제출 = 기록 시점(음성 경로 포함)
        // 공백뿐인 제출은 `submit`이 검색하지 않는다 — 그때는 다시 시도할 말을 덮어쓰지 않는다.
        if !model.query.trimmingCharacters(in: .whitespaces).isEmpty { lastRunQuery = model.query }
        // 새 검색은 다시 시도가 아니다(다시 시도 중 키보드로 새로 검색하면 그 검색이 화면을 소유한다). `retrySearch`가 이 뒤에 세운다.
        retrying = false
        bucket = nil
        region = nil
        model.submit()
    }

    /// 다시 시도가 받아쓰기 중에 끝나 마무리를 받아쓰기가 끝날 때로 미뤘다.
    private var retryHeldOpen: Bool { retrying && !model.isSearching && speech.phase != .idle }

    /// 다시 시도가 끝났다. 또 실패면 버튼이 남아 커서도 그대로다. 결과가 있으면 첫 행 착지가 맡고, 0건이면 버튼이 사라지는데
    /// 착지할 행이 없으므로 늘 있는 마이크 행으로 보낸다(최근 검색 소멸과 같은 착지점).
    private func finishRetry() {
        retrying = false
        if !model.failed, firstRow == nil { landEmptyRetry() }
    }

    /// 다시 시도가 0건으로 끝나 버튼이 사라졌다. 커서가 옮겨 가므로 모델의 기본 우선순위 「결과 없음」 통지는 착지 라벨 낭독에
    /// 묻힌다 — 같은 문장을 `.high`로 다시 낸다(`clearRecent`와 같은 판별선: 포커스가 움직이고 착지 라벨이 통지를 대신하지 못한다).
    /// 착지할 행이 없으므로 늘 있는 마이크 행으로 보낸다(최근 검색 소멸과 같은 착지점).
    private func landEmptyRetry() {
        var empty = AttributedString(appLocalized("ios.search.announceEmpty"))
        empty.accessibilitySpeechAnnouncementPriority = .high
        AccessibilityNotification.Announcement(empty).post()
        micRowFocused = true
    }

    /// 실패 화면의 「다시 시도」: 마지막으로 검색한 말로 다시 검색한다(검색 칸을 그 사이 고쳤어도 실패한 그 검색을 다시 한다 —
    /// 정렬 토글이 마지막 제출 질의로 재조회하는 것과 같다). 진행 중 재탭은 무시한다(in-flight 가드, `isSearching`은
    /// `submit`이 같은 턴에 세운다).
    private func retrySearch() {
        // `retrying`: 받아쓰기 중에 끝나 「검색 중」으로 남은 버튼의 재탭도 무시한다(A78).
        guard !model.isSearching, !retrying, !lastRunQuery.isEmpty else { return }
        model.query = lastRunQuery
        runSearch()
        // 표식은 검색이 실제로 걸렸을 때만 선다 — 먼저 세우면 검색이 걸리지 않은 경로에서 표식만 남아 화면이 갇힌다.
        retrying = model.isSearching
    }

    /// 항목 삭제(스펙 §5 포커스 계약): 다음 항목 → 이전 항목 → 목록 소멸 시 마이크 행.
    /// 통지는 `.high`(위원장 판정 2026-08-16 — 판별선은 **포커스가 움직이는지**다):
    /// 이 핸들러는 자기를 누른 행을 사라지게 해 **포커스가 반드시 옮겨가고**, 기본
    /// 우선순위면 VO가 착지 라벨을 낭독하며 통지를 잠식한다(헌장 §6).
    /// ⚠ 종전 주석의 "polite 큐라 순서 무해"가 바로 그 잘못된 전제였다.
    private func deleteRecent(_ query: RecentQuery) {
        guard let index = recentQueries.firstIndex(of: query) else { return }
        recentQueries = recentStore.removeQuery(query.text)
        var deletedMessage = AttributedString(appLocalized("recent.deleted"))
        deletedMessage.accessibilitySpeechAnnouncementPriority = .high
        AccessibilityNotification.Announcement(deletedMessage).post()
        if recentQueries.isEmpty {
            micRowFocused = true
            return
        }
        focusedRecentQuery = recentQueries[min(index, recentQueries.count - 1)]
    }

    /// 고정 토글(스펙 2026-08-12 §4): 화면 자리는 유지하고(정렬은 다음 로드부터 —
    /// 토글 순간 행이 이동하면 VO 포커스가 유실된다) 그 항목만 교체한다. 포커스를
    /// 갱신된 값으로 재확정하면 새 라벨("…, 고정됨") 낭독이 곧 상태 신호다(헌장 §5,
    /// pinned가 정체성에 포함되어 같은 값 no-op이 아니다).
    private func togglePinRecent(_ query: RecentQuery) {
        guard let index = recentQueries.firstIndex(of: query) else { return }
        let updated = RecentQuery(text: query.text, pinned: !query.pinned)
        recentQueries[index] = updated
        recentStore.setQueryPinned(query.text, pinned: updated.pinned)
        focusedRecentQuery = updated
    }

    /// 고정 행에서 할 수 있는 이동(E67). 기준은 화면의 고정 순서다(spec §2.2 — 토글 직후엔 저장 순서와 다를 수 있다).
    private func pinnedMoves(_ query: RecentQuery) -> [ReorderMove] {
        guard query.pinned else { return [] }
        let pins = recentQueries.filter(\.pinned)
        guard let index = pins.firstIndex(where: { $0.text == query.text }) else { return [] }
        return Reorder.availableMoves(index: index, count: pins.count)
    }

    /// 고정 항목 이동(E67, spec §2.2·§2.3): 화면의 고정 순서에 이동을 적용해 저장하고, 돌려받은 저장 배열을
    /// 화면 배열로 채택한다(고정 토글의 "자리 유지"도 여기서 정렬된다). 새 자리를 통지하고, 채택으로 행이 화면 밖에
    /// 뛰어 커서가 떨어졌으면 가시화 뒤 그 행에 다시 앉힌다(이동은 값을 바꾸지 않아 즉시 재대입은 효과가 없다).
    private func moveRecent(_ query: RecentQuery, _ move: ReorderMove, reveal: @escaping () -> Void) {
        let pins = recentQueries.filter(\.pinned).map(\.text)
        guard let index = pins.firstIndex(of: query.text) else { return }
        recentQueries = recentStore.reorderPinnedQueries(Reorder.moved(pins, from: index, move))
        guard let position = recentQueries.firstIndex(where: { $0.text == query.text }) else { return }
        let moved = recentQueries[position]
        announceReorderPosition(position + 1)
        reorderFocusTask?.cancel()
        reorderFocusTask = keepFocusAfterMove(
            reveal: reveal, isLanded: { focusedRecentQuery == moved }, assign: { focusedRecentQuery = moved })
    }

    private func clearRecent() {
        recentQueries = recentStore.clearQueries()
        if recentQueries.isEmpty {
            // 섹션 소멸로 포커스가 마이크 행으로 옮겨간다 — 기본 우선순위면 착지 라벨
            // 낭독에 통지가 잠식된다(헌장 §6, DirectionsTabView clear와 정합화 2026-08-12).
            var cleared = AttributedString(appLocalized("recent.cleared"))
            cleared.accessibilitySpeechAnnouncementPriority = .high
            AccessibilityNotification.Announcement(cleared).post()
            micRowFocused = true
        } else {
            // 고정이 남아 섹션·버튼이 그대로다 — "모두 지웠습니다"는 거짓, 포커스 무이동
            // (이동이 없으니 잠식도 없다 — 기본 우선순위).
            AccessibilityNotification.Announcement(appLocalized("recent.clearedExceptPinned")).post()
        }
    }

    /// denied·failed 안내(3-state: 거부와 실패, 실패는 다시 원인별로 다른 문장).
    /// 판정 정본은 speechAlertText — 확인 시 idle 복귀.
    private var speechAlertMessage: String? { speechAlertText(speech) }

    private var speechAlertBinding: Binding<Bool> {
        Binding(
            get: { speechAlertMessage != nil },
            set: { if !$0 { speech.reset() } }
        )
    }

    /// 포커스 이동 목표: 첫 섹션의 첫 행(orderedSections는 건수 내림차순).
    private var firstRowID: String? { firstRow?.focus }

    /// 첫 결과 행. `focus`는 포커스 바인딩 값(접두사 포함), `scroll`은 **ForEach 정체성**
    /// (= `scrollTo` 인자)이다. 둘은 다르다 — 접두사 붙은 키를 scrollTo에 넘기면
    /// 아무 행에도 안 걸려 가시화가 조용히 실패한다.
    private var firstRow: (focus: String, scroll: String)? {
        guard let outcome = model.outcome else { return nil }
        for section in outcome.orderedSections {
            switch section {
            case .places(let places):
                if let first = places.first { return ("place-\(first.id)", first.id) }
            case .addresses(let addresses):
                if let first = addresses.first { return ("address-\(first.roadAddr)", first.roadAddr) }
            case .web(let results):
                if let first = results.first { return ("web-\(first.url)", first.url) }
            }
        }
        return nil
    }

    @ViewBuilder
    private func sectionView(_ section: SearchSection) -> some View {
        switch section {
        case .places(let places):
            // 둘 이상 섹션 공존 시에만 장소 섹션 헤더(웹 showSectionHeadings 미러) —
            // 주소·웹 형제 섹션과 헤딩 점프 대칭을 맞춘다. 단독 섹션은 헤더 없이(과잉 방지).
            if (model.outcome?.orderedSections.count ?? 0) > 1 {
                Section(appLocalized("search.placeSection")) {
                    placesSectionView(places)
                }
            } else {
                placesSectionView(places)
            }
        case .addresses(let addresses):
            Section(appLocalized("search.addressSection")) {
                ForEach(addresses, id: \.roadAddr) { address in
                    // 한 줄=한 객체: 도로명+우편번호를 단일 텍스트로(웹 joinText 동형).
                    // 비-ko는 juso 공식 영문이 1순위, 한글 도로명은 괄호(시각 전용, E28).
                    addressRowText(address)
                        .accessibilityFocused($focusedRowID, equals: "address-\(address.roadAddr)")
                        .addressCopyActions(address)
                }
            }
        case .web(let results):
            Section(appLocalized("ios.search.webSection")) {
                ForEach(results, id: \.url) { result in
                    webRow(result)
                        .accessibilityFocused($focusedRowID, equals: "web-\(result.url)")
                }
            }
        }
    }

    /// 장소 섹션: 분류·지역 두 축 필터(AND 결합) + 정확도순 플랫 리스트.
    /// 버킷 Section 분할은 폐지(2026-07-21) — 고정 섹션 서열이 정확도 1위를
    /// 최하단에 매몰시키는 회귀 실측(웹 ResultList 미러). 버킷은 필터 축일 뿐이다.
    @ViewBuilder
    private func placesSectionView(_ places: [Place]) -> some View {
        let base = places
        if !base.isEmpty {
            // 칩/픽커 목록·카운트는 전체 결과(base) 기준 고정 — 선택해도 목록이 줄지
            // 않아 SR 탐색이 안정적이다(웹 bucketItems/regionItems 미러).
            let bucketItems = bucketsPresent(base).map { key in
                FilterChip(id: key, label: bucketLabel(key, lang: AppLanguage.current), count: filterPlaces(base, bucket: key).count)
            }
            let regionItems = regionsPresent(base).map { key in
                FilterChip(id: key, label: regionLabel(key, lang: AppLanguage.current), count: filterPlaces(base, region: key).count)
            }
            // 축 항목이 1개 이하면 그 축은 숨김(웹 ChipFilter "items.length <= 1" 미러)
            // 라벨·"전체"/"전국"은 ko.json category.filterLabel/all·region.filterLabel/all 정본 미러.
            if bucketItems.count > 1 {
                Picker(appLocalized("category.filterLabel"), selection: $bucket) {
                    Text(appLocalized("category.all")).tag(nil as String?)
                    ForEach(bucketItems) { item in
                        Text("\(item.label) (\(item.count))").tag(item.id as String?)
                    }
                }
                .pickerStyle(.menu)
            }
            if regionItems.count > 1 {
                Picker(appLocalized("region.filterLabel"), selection: $region) {
                    Text(appLocalized("region.all")).tag(nil as String?)
                    ForEach(regionItems) { item in
                        Text("\(item.label) (\(item.count))").tag(item.id as String?)
                    }
                }
                .pickerStyle(.menu)
            }
            let filtered = filterPlaces(filterPlaces(base, bucket: bucket), region: region)
            if filtered.isEmpty {
                Text(appLocalized("search.noFilterResults"))
            } else {
                ForEach(filtered) { place in
                    NavigationLink(value: place) {
                        PlaceRow(place: place)
                    }
                    .placeRowSwipeActions(place, onAskAbout: { chatPlace = place })
                    .accessibilityFocused($focusedRowID, equals: "place-\(place.id)")
                }
                // 서울시 표기사전 이름이 보일 때의 출처 문장(약관 요구, E94). 장소 행들 바로 다음.
                if showsSeoulNamesSource(lang: AppLanguage.dataLocale, places: filtered) {
                    Text(appLocalized("place.seoulNamesSource"))
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
        }
    }

    /// 웹 결과 행. 외부 응답 URL은 비신뢰 데이터라 강제 언래핑 금지: 무효 URL은 텍스트로 강등.
    @ViewBuilder
    private func webRow(_ result: WebSearchResult) -> some View {
        if let url = URL(string: result.url) {
            Link(destination: url) { webRowContent(result) }
        } else {
            webRowContent(result)
        }
    }

    private func webRowContent(_ result: WebSearchResult) -> some View {
        VStack(alignment: .leading) {
            Text(result.title)
            Text(result.snippet)
        }
        .accessibilityElement(children: .combine)
    }
}

/// 장소 행. 이름·카테고리를 하나의 접근성 객체로 합친다.
/// 동작(주소 복사·길찾기·전화·물어보기)은 행을 만드는 호출부가 행의 뿌리에 단다(`placeRowSwipeActions`, E72) —
/// `swipeActions`는 `List` 행에 붙어야 동작하므로 링크 라벨 안쪽인 이 뷰에는 두지 않는다.
struct PlaceRow: View {
    let place: Place
    /// 도메인 화면(내 주변)이 보조 줄을 대체할 때 주입(진료 상태·실내외·방위 등).
    /// nil이면 기본 조합(카테고리·주소·거리) — 검색 탭·채팅 카드 무변경.
    var secondaryOverride: String? = nil

    /// 비-ko 병기(E28): 시각 `Roman (한글)`, 낭독은 로마자만(`accessibilityLabel`).
    private var bilingualTitle: BilingualName { bilingual(place.name, roman: place.nameRoman) }

    var body: some View {
        VStack(alignment: .leading) {
            Text(bilingualTitle.display)
                .accessibilityLabel(Text(bilingualTitle.primary))
            // 낭독만 거리 단위 풀어쓰기(m→minutes 오독 대응). combine이 자식 라벨을 합친다.
            distanceText(joined)
                .font(.subheadline)
                .foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
    }

    /// falsy 조각 제거+쉼표 결합(웹 joinText 미러). 거리는 있을 때만 마지막 조각으로.
    private var joined: String {
        if let secondaryOverride { return secondaryOverride }
        // 분류는 비-ko에서 서버 영문(categoryEn, A28)을 우선하고 없으면 원문(웹 PlaceCard 미러).
        var parts = [
            pickCategory(lang: AppLanguage.current, category: place.category, categoryEn: place.categoryEn),
            // 주소도 비-ko는 서버 영문 주소 우선(없으면 한국어, 웹 PlaceCard 미러).
            pickAddress(lang: AppLanguage.current, place: place),
        ]
        if let distance = place.distanceMeters {
            // ko.json place.distance "약 {distance}" 정본 미러.
            parts.append(appLocalized("place.distance", formatDistance(Int(distance.rounded()))))
        }
        return parts.filter { !$0.isEmpty }.joined(separator: ", ")
    }
}

/// 장소 하나인 행의 동작 묶음(E65 → E72 위원장 판정 1·2). 장소 하나를 가리키는 행이면 화면이 달라도 같은 묶음이다.
/// 네 동작(주소 복사·여기까지 길찾기·전화 걸기·물어보기)이고 보유한 데이터만 낸다(빈 도로명·빈 전화 = 죽은 동작).
/// 카카오맵·네이버 지도 딥링크는 행에 두지 않는다 — 장소 상세의 보조 출구다.
///
/// 그리는 방식은 호스트가 고른다. `List` 행은 밀기 버튼(iOS가 같은 버튼을 VoiceOver 동작 목록에 넣는다),
/// `List` 밖(채팅 카드, `ScrollView`)은 로터. 한 행에 둘을 같이 두지 않는다(동작 목록에 두 번 선다).
/// 들리는 순서는 전화 걸기 → 여기까지 길찾기 → 주소 복사 → 물어보기(위원장 판정 2026-10-17, 적극적 행동이 먼저).
/// 밀기 버튼은 오른쪽 밀기 묶음이 먼저 오르고 묶음 안은 선언 순이다(실기기 VoiceOver 관측, 거는 순서는 관측 조건 그대로,
/// spec 2026-10-17-e72 §2.2).
struct PlaceRowActions: ViewModifier {
    enum Style { case swipe, rotor }

    let place: Place
    /// 장소 채팅 진입(sheet 상태를 가진 화면만 넘긴다). nil이면 동작 미노출(채팅 안 재진입 순환 방지).
    let onAskAbout: (() -> Void)?
    let style: Style
    @Environment(\.openURL) private var openURL

    @ViewBuilder
    func body(content: Content) -> some View {
        switch style {
        case .swipe:
            // ⚠ 거는 순서는 왼쪽 밀기(안쪽) → 오른쪽 밀기(바깥)로 둔다. 관측 빌드가 이 순서였고 오른쪽 묶음이 먼저
            // 들렸다 — 그 관측은 "오른쪽 묶음이 먼저"와 "바깥 수정자가 먼저"를 가르지 못하므로, 두 해석이 같은 답을
            // 내는 이 순서를 지킨다.
            content
                // 왼쪽 밀기, 가장자리부터. 끝까지 밀면 첫 버튼이 실행된다 — 주소 복사(클립보드만 바뀐다)든, 도로명이
                // 없을 때의 물어보기(채팅 시트를 열 뿐 보내지 않는다, 닫기로 돌아온다)든 되돌릴 수 있다.
                .swipeActions(edge: .trailing) {
                    copyAddressButton
                    askButton
                }
                // 오른쪽 밀기. 끝까지 밀기 실행을 끈다 — 첫 버튼이 전화든(앱의 tel: 열기에 iOS 확인창이 뜨는지는
                // 버전마다 달라 왔다) 여기까지 길찾기든(프리필은 길찾기 탭을 새로 만들어 앞서 조회한 경로를 지우고
                // 최근 도착지에 기록하며 자동 조회(유료 호출 포함)를 낸다) 되돌릴 수 없다.
                .swipeActions(edge: .leading, allowsFullSwipe: false) {
                    callButton
                    directionsButton
                }
        case .rotor:
            // ⚠ 선언은 역순: VoiceOver 쓸기 메뉴가 빌더 선언의 역순으로 노출된다(실기기 관측).
            content.accessibilityActions {
                askButton
                copyAddressButton
                directionsButton
                callButton
            }
        }
    }

    @ViewBuilder
    private var copyAddressButton: some View {
        if !place.roadAddress.isEmpty {
            Button(appLocalized("ios.place.copyAddress")) { copyAddressToPasteboard(place.roadAddress) }
        }
    }

    /// 길찾기 탭 도착지 프리필 진입(Task I4).
    private var directionsButton: some View {
        Button(appLocalized("directions.toHere")) {
            noteDestinationPhone(place)
            DirectionsPrefillStore.shared.pending = DirectionsPrefill(
                role: .to, endpoint: .place(label: place.name, lat: place.lat, lng: place.lng, labelRoman: place.nameRoman))
        }
    }

    @ViewBuilder
    private var callButton: some View {
        if let telURL = placeTelURL(place.phone) {
            Button(appLocalized("ios.place.call")) { openURL(telURL) }
        }
    }

    @ViewBuilder
    private var askButton: some View {
        if let onAskAbout {
            Button(appLocalized("ios.place.askAbout", bilingual(place.name, roman: place.nameRoman).primary)) { onAskAbout() }
        }
    }
}

/// 장소 줄 「전화 걸기」의 `tel:` 주소 — 번호가 없거나 비었으면 nil이고 호출부는 버튼을 세우지 않는다(죽은 동작 금지).
/// 장소 행 묶음과 나들이 「지나온 곳」 줄이 같이 쓴다.
func placeTelURL(_ phone: String?) -> URL? {
    guard let phone, !phone.isEmpty else { return nil }
    return URL(string: "tel:\(phone.replacingOccurrences(of: "-", with: ""))")
}

extension View {
    /// `List` 행의 뿌리(행이 `NavigationLink`면 그 링크)에 단다.
    func placeRowSwipeActions(_ place: Place, onAskAbout: (() -> Void)?) -> some View {
        modifier(PlaceRowActions(place: place, onAskAbout: onAskAbout, style: .swipe))
    }

    /// `List` 밖(채팅 카드)의 장소 행에 단다.
    func placeRowActions(_ place: Place, onAskAbout: (() -> Void)?) -> some View {
        modifier(PlaceRowActions(place: place, onAskAbout: onAskAbout, style: .rotor))
    }
}

/// 장소 필터 픽커 항목(분류·지역 공용). 라벨은 이미 로컬라이즈된 문자열.
private struct FilterChip: Identifiable {
    let id: String
    let label: String
    let count: Int
}

/// 주소 결과 행 텍스트(검색·채팅 공용): `roadAddr, zipNo`, 비-ko는 `engAddr (roadAddr), zipNo`이고
/// 낭독은 괄호 없이(E28 판정 ③).
@MainActor
func addressRowText(_ address: JusoAddress) -> some View {
    let name = bilingual(address.roadAddr, en: address.engAddr, roman: nil)
    return bilingualLine(
        visible: "\(name.display), \(address.zipNo)",
        accessible: "\(name.primary), \(address.zipNo)")
}
