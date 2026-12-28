import Foundation
import GildongmuKit
import Observation
import SwiftUI

/// 완료 후 도보 핸드오프 제안(A안, §14.2 — 피드백 #6). done의 stop()이 세션 상태를
/// 소거하므로 시트가 이 값으로 살아남아 "남은 도보 안내 시작"을 제안한다.
struct TransitWalkHandoff: Equatable {
    let destinationLabel: String
    let walkMinutes: Int
    /// 마지막 구간의 하차 출구 번호(E84). 없으면 nil. ⚠ 기본값 없음: 이 값은 정상 완료(`completeOrAdvance`)만 세운다.
    /// 잘못 내림 복구의 「걸어가기」는 이 인계 값 없이 도보를 시작하므로 계획한 역의 출구가 다른 역에서 나가지 않는다.
    let exitAlight: String?
    /// 그 하차역 좌표(E84 다른 역 판정). 좌표가 없으면 nil.
    let alightLat: Double?
    let alightLng: Double?
}

/// 환승 도보 인계(E73 spec D3·D4) — 「다음 구간」이 걷기 안내 대상 도보 앞 구간으로 넘어갈 때 대중교통 모델이 세션 소유자에게
/// 넘기는 한 벌. 경로는 처음 경로 전체이고 `legIndex`는 걸어서 닿을 승차 구간이다(재개가 그 구간의 대기 국면부터 연다).
struct TransitTransferWalkHandoff {
    let route: TransitGuideRoute
    let legIndex: Int
    let target: TransitPrewalkTarget
    let destinationLabel: String
    let destinationRoman: String?
    let dest: BeaconDest
    let accessible: Bool
    /// 도보 시작 문장 앞에 붙일 한 문장(E78 잘못 내림 복구의 「경로를 바꿨습니다.」). 환승 도보(E73)는 nil.
    let lead: String?
}

/// 지금 탄 열차에서 시작하는 대중교통 안내(E71 R8) — 여정 결과의 「지금 탄 열차」 시작이 싣는다. `direction`은 고른 방면의
/// `updnLine` 원문이고(조인 축 — 표시 이름이 아니다), 열차 목록은 그 방향에 잠긴다(R14). 모델 `start`의 `aboard`가 nil이면
/// 종전 대기 시작이다.
struct TransitAboardStart: Equatable {
    let direction: String
}

/// 대중교통 실시간 안내 오케스트레이터(B2 §4·§7). **판정은 전부 Kit이 하고 여기는
/// 배선만 한다**(BeaconModel 관례): 상태 머신은 `transitGuideStep`, 폴 대상·주기·
/// 잠금·사다리 전부 Kit, 이 클래스는 폴링 I/O·통지 게시·수명만 담당한다.
///
/// - **단일 비행**: 한 Task 루프가 폴 → 커밋 → sleep(적응 주기)을 반복한다.
///   국면 전이(탑승·전환)는 루프를 재시작해 즉폴한다.
/// - 통지: 앱 단일 Announcement 채널. **잔여 1·도착만 .high**(§6.1 예외 둘 —
///   놓친 하차의 회수 비용이 커서 사용자 여정의 직접 응답으로 정당화. 실승차 판정
///   대상). 게시 전 코얼레싱은 최신 이벤트가 이전 문자열을 대체하는 구조로 성립.
/// - 전경 전용(§3.2): 백그라운드는 폴 정지, 복귀는 즉폴 + 재개 통지.
/// - 세션 단일성: GuideSessionCoordinator(도보·자동차와 상호 배제).
@Observable @MainActor
final class TransitGuideModel {
    private(set) var state: TransitGuideState?
    /// 사용자 입력 유래 국면 전이의 순번(A47, 웹 `userTransitionSeq` 동형). 폴 응답은 올리지 않는다 —
    /// 오르는 자리는 `dispatch`와 경로 전환(`changeRoute`) 두 곳이다.
    private(set) var userTransitionSeq = 0
    /// 이 세션이 시작한 구간(E73) — 승차 전 도보·처음 시작은 0, 환승 도보 뒤 재개는 그 구간. "탔다"(A68 `transitPassedPrewalk`)는
    /// 이 구간을 넘었을 때다(재개 세션은 시작부터 legIndex > 0이라 0 기준이면 전이로 잡히지 않는다, spec D8).
    private var sessionStartLeg = 0
    private(set) var route: TransitGuideRoute?
    private(set) var destinationLabel = ""
    /// 그 목적지의 라틴 표기(E28 `labelRoman`, A53 ①). 조망 "다른 경로"의 영어 마지막 도보 줄이 쓴다 —
    /// 판정은 `transitWalkDestinationName`(없거나 라틴이 아니면 "목적지까지"). `destinationLabel`과 함께만 바뀐다.
    private(set) var destinationRoman: String?
    /// 통지(시작·목적지 변경)에 실을 목적지 이름(A53 iOS 잔여). 조망 도보 줄과 **같은 판정**이다 — 데이터 언어가 en이면
    /// 라틴 표기만, 없으면 nil(이름 없는 문구로 떨어진다). 한글 라벨이 영어 문장에 섞이지 않게(E27 한 줄 한 언어).
    var spokenDestinationName: String? {
        TransitWalkLegText.destinationName(
            label: destinationLabel, roman: destinationRoman, english: transitGuideIsEn)
    }
    /// 목적지 좌표(N1) — 세션이 탭과 분리되면서 도보 핸드오프·장소 상세가 탭 폼이
    /// 아니라 여기서 읽는다. `stop()`이 비우지 않는다(핸드오프 제안이 세션 뒤에 읽는다).
    private(set) var dest: BeaconDest?
    /// 세션 시작 시점의 계단 회피 여부 — 도보 핸드오프가 승계한다(세션 내내 유효,
    /// `BeaconModel.begin` 계약 동형). ⚠ 기본값 없음(안전 인자).
    private(set) var accessible = false
    /// 대기 목록 스냅숏(§5.1): 현재 폴 항목 + 소실 항목(3분 유지, 관측 경과 분).
    private(set) var waitingLive: [TransitTrackItem] = []
    private(set) var waitingDeparted: [(item: TransitTrackItem, minutes: Int)] = []
    /// 마지막 대기 폴의 0건 사유(§13.3) — 항목이 있으면 nil.
    private(set) var waitingReason: TransitWaitingEmptyReason?
    /// 완료 후 도보 핸드오프 제안(§14.2) — 세션 밖 수명(stop()이 소거하는 상태와
    /// 별도 보존). 시트 presentation이 isTracking ∨ 이 값으로 확장된다.
    private(set) var pendingWalkHandoff: TransitWalkHandoff?
    /// 여정(E70 §6.3) 마지막 leg 완료 콜백 — 역 B를 지정한 여정의 대중교통 단계에만 걸린다. 걸려 있으면 `.done` 갈래가
    /// 말미 도보(`walkAfterMinutes`)와 무관하게 이것을 **정확히 한 번** 부르고 `pendingWalkHandoff`를 세우지 않는다 —
    /// 여정 경로는 B 쪽 말미 도보를 잘라 냈으므로(D3) 그 신호에 기대면 인계가 사라진다.
    var onJourneyRideCompleted: (() -> Void)?
    /// 여정의 대중교통 단계가 `.done` 갈래가 아닌 경로로 끝났을 때(시트 「안내 종료」·그 밖의 `stop()`) 한 번 — 여정 전체
    /// 종료(D11). `.done` 갈래는 이것을 먼저 비운다. 역 B 미지정 여정은 이것만 걸려 `.done`의 `stop()`에서도 불린다(여정이
    /// 그 자리에서 끝나고 종전 말미 도보 인계가 이어진다).
    var onJourneyStopped: (() -> Void)?
    /// 복합 경로 마지막 승차 뒤의 다음 단계 한 줄(결과 화면의 출구 선택 줄, A93 D2). 그 경로는 하차역에서 잘려 말미 도보 분이
    /// 없으므로 보기 화면·도착 창·통지가 이 줄을 대신 싣는다. nil = 하차 역을 정한 복합 경로가 아님.
    var journeyNextStepLine: String?

    // MARK: 도착 창 (A93 D5·D6)

    /// 도착 창에 답했는가 — 창은 상태에서 유도하고 저장하는 것은 이 값이다. 시트를 접었다 펴도 다시 묻지 않게 모델이 든다.
    private var arrivalAnswered = false
    /// 도착에 들어설 때의 확정 여부. 추정이 확정으로 바뀌어도 이미 선 창의 글은 바꾸지 않는다.
    private var arrivalPromptCertain = false
    /// 도착 소리가 끝나 창을 세워도 되는가 — 도착 문장의 게시 시점(또는 그 문장이 버려진 시점)에 선다.
    private var arrivalSettled = false
    /// 이번 도착의 통지 문장 — `post`가 창과 겹치는 문장을 이것으로 알아본다.
    private var arrivalText: String?
    /// 안내 시트가 지금 알림창을 세울 수 있는가(펼쳐져 있고 그 위에 다른 모달이 없다). 시트만 아는 값이라 시트가 알린다.
    private(set) var arrivalPromptHostReady = false

    /// ⚠ `ready`는 기본값이 없다 — 시트가 사라질 때 거짓을 알리지 않으면 창도 통지도 나가지 않는다.
    func setArrivalPromptHost(ready: Bool) {
        arrivalPromptHostReady = ready
    }

    /// 물을 도착이 있는가. 참인 동안 시트는 착지하지 않는다(창이 서 있거나 곧 선다). 자동 넘김(E97)이 켜져 있으면 묻지 않는다.
    var arrivalPromptDue: Bool {
        guard !AppConfig.experimentalGuideSegmentsEnabled, let state else { return false }
        return transitArrivalPromptDue(
            phase: state.phase, answered: arrivalAnswered, recoveryPending: pendingRecovery != nil)
    }

    /// 창을 세운다 — 전경 ∧ 시트가 펼쳐져 있고 다른 모달이 없음 ∧ 도착 소리가 끝남.
    var arrivalPromptPresented: Bool {
        arrivalPromptDue && arrivalSettled && arrivalPromptHostReady && !speechBackgrounded
            && GuideSession.shared.presentedScreen == .transit
    }

    /// 창에 답했다(「나중에」·시작 버튼·창 닫기).
    func answerArrivalPrompt() {
        arrivalAnswered = true
        touchUserAction()
    }

    /// 창의 글 — 첫 문장이 제목, 나머지(출구·다음 구간·질문)가 본문이다.
    var arrivalPromptText: (title: String, message: String)? {
        guard let state, let route, let leg = currentLeg else { return nil }
        let hasNext = state.legIndex < route.legs.count - 1 || afterRide != nil
        let pieces = afterArrivalPieces(
            leg: leg, route: route, legIndex: state.legIndex, certain: arrivalPromptCertain, includeWalk: true)
            + [hasNext ? appLocalized("transitGuide.arrivalAskNext") : appLocalized("transitGuide.arrivalAskStop")]
        return (arrivalTitle(leg, certain: arrivalPromptCertain), pieces.joined(separator: " "))
    }

    private func resetArrivalPrompt() {
        arrivalAnswered = false
        arrivalPromptCertain = false
        arrivalSettled = false
        arrivalText = nil
    }

    /// 마지막 승차 뒤에 이어질 안내(A93 D1). 없으면 nil이고 보기 화면에도 그 자리가 없다.
    enum AfterRide: Equatable { case nextStep, walk }
    var afterRide: AfterRide? {
        if onJourneyRideCompleted != nil { return .nextStep }
        return route?.walkAfterMinutes == nil ? nil : .walk
    }
    /// 톤 뒤로 미룬 문장이 남았는가(E97 D4 — 자동 넘김이 기다리는 세 신호 중 이 모델이 아는 둘).
    var speechQueued: Bool { deferredAnnouncer.hasPending }
    /// 기기 음성이 말하는 중이거나 대기 칸에 문장이 있는가. 잠근 화면의 도착 문장은 VoiceOver 장부에 적히지 않는다.
    var deviceSpeaking: Bool { GuideSpeechOutput.speechBusy(deviceSpeech) }
    /// 목적지 전환 준비 상태(스펙 2026-08-12 §4). nil = 진행 중인 전환 없음.
    /// 확정 전에는 세션·폼 어느 것도 변하지 않는다(2단 확정 단위).
    struct PendingDestChange {
        let dest: BeaconDest
        let label: String
        let labelRoman: String?
        var phase: Phase
        var fetchedAt: Date?
        var spokenLabel: String { spokenPlaceName(label: label, roman: labelRoman) }
        enum Phase: Equatable { case loading, loaded(TransitRouteResult), empty, failed }
    }
    private(set) var pendingDestChange: PendingDestChange?

    /// 조망 "다른 경로"(E15-1 spec §5) — 목적지 전환과 **별도 슬롯**. 한 슬롯을 source
    /// 플래그로 나눠 쓰면 메뉴에서 고른 새 목적지 후보가 조망 요청에 덮이고, 한쪽의
    /// 지연된 dismiss가 다른 쪽의 새 요청을 취소한다(설계 리뷰 A3·A4). 슬롯이 다르면
    /// 둘 다 구조적으로 불가능하다.
    struct PendingAltRoutes {
        /// 출발점의 근거 — 커밋 가드가 이 값의 변화를 본다(§5.4 "시간이 아니라 근거").
        enum OriginEvidence: Equatable {
            case gps
            /// 신선한 추적 관측의 현재역(조망 here == station).
            case station(stopIndex: Int)
            /// 사용자가 "{승차역} 기준으로 조회"를 눌러 선언했다(앱이 추정하지 않는다).
            case boardStopDeclared
        }
        enum FailReason: Equatable { case noLocation, fetch }
        enum Phase: Equatable { case loading, loaded(TransitRouteResult), empty, failed(FailReason) }
        let token: Int
        /// 조회 시작 시점의 국면 세대·구간 — 커밋 시 현재와 다르면 재조회.
        let phaseGen: Int
        let legIndex: Int
        var origin: OriginEvidence?
        var phase: Phase
        var fetchedAt: Date?
    }
    private(set) var pendingAltRoutes: PendingAltRoutes?
    private var altRoutesToken = 0

    /// 조망 디스크립터(Kit 순수 계층) — 세션이 없으면 nil. 승차 중 현재역(E35)은 기존 판정 위에 **후처리**로
    /// 얹는다(`transitProgressOverview`·그 fixture·안드로이드 이식본은 그대로). 이 값을 읽는 조망·다른 경로
    /// 출발점이 같은 "현재역"을 본다. ⚠ 주변 확인 앵커는 이 값을 읽지 않는다(원시 판정 — 시트 `surroundingsSection`).
    var overview: TransitOverview? {
        guard let state, let route else { return nil }
        let base = transitOverviewApplyingPosition(
            transitProgressOverview(state: state, route: route),
            state: state, position: ridingPosition, now: positionClock)
        // 버스 승차 중 현재 정류장(E48) — 기기 위치 표식. E35 후처리와는 다른 leg 종류에서만 일한다.
        guard let leg = currentLeg else { return base }
        return transitOverviewApplyingBusStop(base, state: state, leg: leg, mark: busStopMark)
    }

    /// 승차 중 현재역(E35 spec §4) — 상태 머신 **밖**의 표시 상태. 리듀서는 이 값을 모르고 판정에 쓰지 않는다.
    private(set) var ridingPosition: TransitRidingPosition?
    /// 보존 창 판정의 "지금"(ms) — 조회 시점에 굳힌다(뷰가 렌더마다 시계를 읽지 않게, 웹 `positionClock` 동형).
    private(set) var positionClock: Double = 0
    /// 버스 승차 중 현재 정류장(E48 spec 2026-09-23 bus-current-stop §2·§4.3) — keep-alive fix로 채우는 **표시 전용**
    /// 상태(리듀서 밖). 뷰가 읽는 것은 시각이 빠진 표식이고 **바뀔 때만** 쓴다(추적 상태는 fix마다 바뀌어 관측 밖에
    /// 둔다 — 설계 리뷰 m3). 만료는 폴 시계가 아니라 마지막 관측 + 보존 창에 맞춘 타이머가 판정한다(설계 리뷰 M2).
    private(set) var busStopMark: TransitBusStopMark?
    @ObservationIgnored private var busStopTracker: TransitBusStopTracker?
    /// 하차 정류장 도착 한 마디(A69 spec 2026-10-19 §2)의 구간 기록 — 판정은 Kit `transitBusAlightNoticeStep`.
    /// 세션 시작·경로 변경·종료에서 비우고 유휴 진입은 비우지 않는다(같은 세션·같은 구간). `reached`는 늦은 「다음 정류장」을 거른다.
    @ObservationIgnored private var busAlightNotice: TransitBusAlightNotice?
    @ObservationIgnored private var busStopExpiryTask: Task<Void, Never>?
    /// 계측 `busFix` 줄의 직전 (판정, 최근접, 래치) — 바뀔 때만 쓴다(fix는 초 단위로 온다).
    @ObservationIgnored private var lastBusFixLog: (verdict: TransitBusStopVerdict, nearest: Int?, latched: Int?)?
    /// 현재역이 잡혀 있어 보류한 `neverSeen` 경고의 결박(spec §6 판정 2) — 폴마다 처분한다.
    @ObservationIgnored private var neverSeenPending: TransitPositionBinding?
    @ObservationIgnored private let positionService = TransitPositionService(
        client: APIClient(baseURL: AppConfig.apiBaseURL))

    /// 경유역 목록의 "현재 위치" index — 도착 `arvlMsg3`·실시간 열차 위치(E35)·버스 기기 위치(E48) 중 큰 값
    /// (조인은 한국어 원문).
    var viaStopHereIndex: Int? {
        guard let state, let leg = currentLeg else { return nil }
        return transitViaStopHereIndexWithBusStop(
            state: state, leg: leg, position: ridingPosition, busStop: busStopMark, now: positionClock)
    }

    /// 신호 문장 자리를 차지할 현재역 문장(E35 §6 판정 1) — 도착 피드 미관측 구간에 위치가 잡혀 있을 때만.
    /// 상시 표시·조망 silence 행·복귀 낭독이 같은 선택을 지난다. `now`는 호출자가 고른다(렌더는 조회 시계,
    /// 복귀 낭독은 지금 — 백그라운드 동안 창이 지났을 수 있다).
    func positionStatusText(state: TransitGuideState, leg: TransitGuideLeg, now: Double) -> String? {
        guard let index = transitPositionStatusIndex(state: state, position: ridingPosition, now: now)
        else { return nil }
        let stops = displayLeg(leg, useOverride: false).stops
        guard stops.indices.contains(index) else { return nil }
        return TransitGuideTextRenderer.render(transitCurrentStationLine(isEn: transitGuideIsEn, location: stops[index]))
    }

    enum AltRouteCommit { case committed, refetching, invalidCandidate, sessionEnded }

    var isTracking: Bool { state != nil }
    var currentLeg: TransitGuideLeg? {
        guard let state, let route else { return nil }
        return route.legs.indices.contains(state.legIndex) ? route.legs[state.legIndex] : nil
    }

    private let trackService = TransitTrackService(client: APIClient(baseURL: AppConfig.apiBaseURL))
    private let tones = BeaconTonePlayer(label: "transit")
    /// 추세 톤 계층 상태(E15 ②, spec 2026-09-02 §2). 판정은 Kit `transitToneStep`, 여기는 재생만.
    private var toneState = TransitToneState.initial
    /// 발화 지연 슬롯(spec 2026-08-14, BeaconModel 동형 — 2026-09-02 E15 ② 설계 리뷰 #5로 채택):
    /// 안내 효과음이 재생 중이면 그 잔여만큼 통지를 미룬다. 종전엔 톤 직후 즉시 게시라 임박
    /// 0.73초·도착 종 2.25초가 문장 앞머리를 잘라 먹었다. 수명 계약(latest-wins·세대·재평가)은
    /// Kit 타입이 소유하고 여기는 톤 잔여·실제 게시를 클로저로 주입만 한다.
    @ObservationIgnored private lazy var deferredAnnouncer = DeferredAnnouncer(
        clock: { ProcessInfo.processInfo.systemUptime },
        toneEndsAt: { [weak self] in self?.tones.toneEndsAt },
        post: { [weak self] text, high, bypass, speechClass, onLateDrop in
            self?.post(
                text, highPriority: high, bypassSuppression: bypass, speechClass: speechClass,
                onLateDrop: onLateDrop) ?? false
        }
    )
    /// 기기 음성 대기 한 칸(E53, spec 2026-09-30 §4.2 — 세 안내 모델 공유 타입). 백그라운드 ∧ 토글 켬의 행동 문장만
    /// 여기로 온다(정식판에선 오지 않는다). 세션 경계는 `deferredAnnouncer.advanceGeneration()`과 같은 자리에서 `reset()`.
    @ObservationIgnored private lazy var deviceSpeech = GuideSpeechOutput.makeDeviceQueue(
        foregroundDeviceSpeech: false,
        isSuppressed: { [weak self] in self?.outputSuppressed ?? true },
        toneEndsAt: { [weak self] in self?.tones.toneEndsAt },
        backgroundAudible: { [weak self] in self?.tones.isBackgroundAudible ?? false },
        askWindowActive: { false },  // 묻고 답하는 구간은 나들이에만 있다(E82 V0c)
        deviceOverVoiceOver: { false }  // 전경 기기 음성은 나들이에만 있다(E82 판정 7)
    )
    /// 직전 폴 시작의 단조 시각(초) — `pollStart sinceLast=` 계측(A16 미확정 ②).
    private var lastPollStartAt: Double?
    /// 이 폴을 예약한 주기(ms). 즉폴은 nil — 로그에 `planned=-`.
    private var plannedIntervalMs: Int?
    private var sessionToken: Int?
    private var pollTask: Task<Void, Never>?
    private var seq = 0
    private var retained: [String: (item: TransitTrackItem, lastSeenAt: Date)] = [:]
    /// 서울버스 정류장 재기준(E76 후속 ⓔ)의 되돌림 원본과 세대. `snapshot`은 승차 중 [탑승 변경] 직전의 leg(집합 포함)이고
    /// 취소가 그것을 되돌린다. `gen`은 `phase=lanes` 응답의 결박 — 다른 정류장을 고르거나 세션이 바뀌면 오른다. 웹 `reanchorRef` 미러.
    private var reanchor: (legIndex: Int, snapshot: TransitGuideLeg, gen: Int)?
    private var reanchorGen = 0
    // ⚠ 키는 (legIndex, 대상 정류소) 복합 — legIndex만 쓰면 waiting에서 해석한
    // 승차 정류소가 riding 캐시로 적중해 하차 카운트다운이 승차 정류소 도착을
    // 읽는다(독립 리뷰 BLOCKER).
    private var tagoResolved: [String: TransitTrackResolvedStop] = [:]
    private var tagoUnsupported: Set<String> = []
    /// 백그라운드를 거쳤는가 — 복귀 낭독 분기(`BeaconModel.wasBackgrounded` 동형). `.inactive` 왕복은 세지 않는다.
    /// ⚠ 종전 `pausedInBackground`(백그라운드 = 폴 정지)는 E36(2026-09-11)으로 폐지 — 폴은 국면·주기·유휴만 본다.
    private var wasBackgrounded = false
    /// 백그라운드에서 게시하지 못한 통지가 있었는가. 복귀 시 **현재 상태 하나만** 낭독한다(spec 2026-09-11 §4.2.4).
    private var missedAnnouncement = false
    /// 백그라운드를 거쳤는가(기기 음성 복귀 인계용). `wasBackgrounded`와 달리 추적 여부와 무관하게 선다 — 세션이
    /// 백그라운드에서 끝나도 말하는 중인 완료 문장을 넘겨야 한다.
    private var speechBackgrounded = false
    /// 유휴 재개 복귀에서 재개 문장 앞에 실을 인계 문장(`handleScenePhaseChange` → `resumeIfIdle` 한 턴 수명).
    private var resumePrefix: [String] = []
    /// 마지막 사용자 조작의 단조 시각(초) — 유휴 폴 정지 축(spec §4.2.6). 세션 시작·모든 사용자 입력·전경 복귀가 갱신.
    private var lastUserActionAt: Double = 0
    /// 유휴 폴 정지 중(잊힌 세션 안전망 — 세션은 유지, 폴·keep-alive만 멈춘다). 어떤 조작·전경 복귀든 푼다.
    private(set) var idlePaused = false
    /// 대중교통 keep-alive 위치 스트림을 우리가 열어 두었는가((boarding ∨ riding) ∧ 폴 주기 > 0 ∧ 유휴 아님).
    private var keepAliveActive = false
    private var keepAliveDeniedLogged = false
    /// 승격 실패("화면이 꺼지면 소리가 나지 않는다") 문장 세션당 1회 latch — 판정은 매 톤(M7), 문장은 한 번.
    private var soundDegradedAnnounced = false
    /// 백그라운드 소리 불가 진동의 세션당 1회 래치(문장 래치와 분리, `start`에서 리셋).
    private var soundDegradedHapticFired = false
    /// 다음 대기 폴 결과를 직접 응답으로 통지(새로고침, §13.2) — 폴 1회 소비.
    private var refreshAnnounce = false
    /// 목적지 전환 조회의 latest-wins 토큰(스펙 §4.1) — 취소·재시도가 늦은 응답을 폐기.
    private var destChangeToken = 0
    /// 검색 시트가 열린 동안 통지·톤 억제(스펙 §5.4, BeaconModel 동형 — 받아쓰기
    /// 전사 오염 방지). stop()이 무조건 해제한다(잔류 억제로 다음 세션 무음 방지).
    var outputSuppressed = false {
        didSet {
            tones.isSuppressed = outputSuppressed
            // 억제 해제(a11y 감사 W2, 2026-09-02): 억제 중 게시하지 못한 **마지막** 자동 문장을 되살린다.
            // 도착·neverSeen처럼 세션에 1회뿐인 문장은 다음 폴이 대신 말해 주지 않고, 그 문장만이
            // 행동("탑승 변경을 눌러 주세요")을 담는다(memory once-only-warning-delivery-contract).
            if !outputSuppressed, let dropped = droppedWhileSuppressed {
                droppedWhileSuppressed = nil
                // 도착 문장은 시트가 닫히면 도착 창이 말한다(A93 D6) — 되살리면 같은 내용을 두 번 듣는다. 안내 시트를 접어 둔 채
                // (다른 화면의 받아쓰기) 풀렸거나 화면이 꺼져 있으면 창이 서지 않으므로 되살린다.
                let promptSpeaks = arrivalPromptDue && !speechBackgrounded && GuideSession.shared.presentedScreen == .transit
                if !(promptSpeaks && dropped.text == arrivalText) {
                    announce(dropped.text, speechClass: dropped.speechClass)
                }
            }
        }
    }
    /// 억제 중 `post`가 버린 마지막 자동 문장(latest-wins) — 해제 시 1회 복구. stop()이 지운다. 분류를 함께 둔다(E53 —
    /// 복구가 그 문장의 백그라운드 채널을 바꾸지 않게).
    private var droppedWhileSuppressed: (text: String, speechClass: GuideSpeechClass)?
    private let routeService = RouteService(client: APIClient(baseURL: AppConfig.apiBaseURL))

    private static let retainSeconds: TimeInterval = 180
    /// stale 후보 문턱(스펙 §4.2, 잠정값 — 실사용 판정 대상): 조회 시점 위치의
    /// 스냅샷인 후보를 이동 후에도 확정하는 경로를 막는다.
    private static let destChangeStaleSeconds: TimeInterval = 120

    // MARK: - 세션 수명

    /// 시작. 거부 판정(N1 §2.4)이 route 변환보다 먼저다(설계 리뷰 m2 — 변환 실패가
    /// 먼저 조용히 반환하면 요구된 거부 통지조차 없다).
    /// `aboard`(E71)가 있으면 이미 탄 열차에서 시작한다 — 첫 leg의 첫 정류소 기준 열차 고르기(A34 둘째 단계)로 열고 목록은 그
    /// 방향에 잠긴다. nil이면 종전 대기 시작. ⚠ 기본값 없음(안전 인자 — 생략이 조용히 종전 대기 시작이 된다).
    func start(
        transitRoute: TransitRoute, destinationLabel: String, destinationRoman: String?, dest: BeaconDest,
        accessible: Bool, aboard: TransitAboardStart?
    ) {
        guard !GuideSession.shared.isActive,
              let token = GuideSession.shared.coordinator.claim(stop: { [weak self] in self?.stop() })
        else {
            // 거부는 버튼 활성화의 직접 응답이라 받아쓰기 억제를 우회한다(비콘
            // `requestStart` 동형 — 코드 리뷰 m1). 창구는 GuideSession의 단일 창구.
            GuideSession.shared.beacon.announceNow(
                appLocalized("guide.alreadyActive"), highPriority: true, bypassSuppression: true)
            return
        }
        guard let guideRoute = buildTransitGuideRoute(transitRoute) else {
            GuideSession.shared.coordinator.release(token)
            return
        }
        beginSession(guideRoute: guideRoute, startLeg: 0, token: token, destinationLabel: destinationLabel,
                     destinationRoman: destinationRoman, dest: dest, accessible: accessible, aboard: aboard)
    }

    /// 승차 전 도보(A25 spec 2026-08-30 §4.1)·환승 도보(E73) 뒤의 시작 — `start`와 같은 게이트, 같은 세션 초기화.
    /// `startLeg`는 걸어서 닿은 승차 지점의 구간이다(승차 전 도보 0, 환승 도보 그 구간). 경로는 언제나 처음 경로 전체다 —
    /// 구간 순번·조망이 이어진다(E73 spec D1). `prewalkCompleted`가 true면 그 구간의 도보 문맥을 지운 경로로 시작한다(걸어서
    /// 도착한 뒤 "도보 5분 이동 후"를 다시 말하면 지난 일을 미래형으로 말하는 거짓). 시작 실패로 넘어온 경우는 false — 사용자는
    /// 아직 걷지 않았다. ⚠ 기본값 없음(안전 인자).
    func startAfterPrewalk(
        guideRoute: TransitGuideRoute, startLeg: Int, destinationLabel: String, destinationRoman: String?,
        dest: BeaconDest, accessible: Bool, prewalkCompleted: Bool
    ) {
        guard !GuideSession.shared.isActive,
              let token = GuideSession.shared.coordinator.claim(stop: { [weak self] in self?.stop() })
        else {
            GuideSession.shared.beacon.announceNow(
                appLocalized("guide.alreadyActive"), highPriority: true, bypassSuppression: true)
            return
        }
        guard guideRoute.legs.indices.contains(startLeg) else {
            transitGuideLog("startAfterPrewalk rejected startLeg=\(startLeg) legs=\(guideRoute.legs.count)")
            GuideSession.shared.coordinator.release(token)
            return
        }
        beginSession(
            guideRoute: prewalkCompleted ? withoutWalkBefore(guideRoute, legIndex: startLeg) : guideRoute,
            startLeg: startLeg, token: token, destinationLabel: destinationLabel,
            destinationRoman: destinationRoman, dest: dest, accessible: accessible, aboard: nil)
    }

    /// 게이트를 지난 뒤의 세션 초기화 공통부(`start`·`startAfterPrewalk`).
    /// `startLeg`가 0이 아니면 환승 도보 뒤의 재개다(E73) — 상태는 그 구간의 대기 국면, 시작 통지는 그 구간의 대기 문맥만.
    /// `aboard`(E71)는 첫 구간 시작에서만 선다(`startAfterPrewalk`는 언제나 nil).
    private func beginSession(
        guideRoute: TransitGuideRoute, startLeg: Int, token: Int, destinationLabel: String,
        destinationRoman: String?, dest: BeaconDest, accessible: Bool, aboard: TransitAboardStart?
    ) {
        pendingWalkHandoff = nil
        resetArrivalPrompt()
        sessionToken = token
        routeGen += 1
        self.route = guideRoute
        self.destinationLabel = destinationLabel
        self.destinationRoman = destinationRoman
        self.dest = dest
        self.accessible = accessible
        seq = 0
        retained = [:]
        reanchor = nil
        tagoResolved = [:]
        tagoUnsupported = []
        // 다음 세션의 phaseGen도 0에서 시작한다 — 옛 위치 결박이 같은 세대·열차로 되살아나지 않게.
        ridingPosition = nil
        clearBusStop()
        busAlightNotice = nil
        neverSeenPending = nil
        toneState = .initial
        lastPollStartAt = nil
        plannedIntervalMs = nil
        deferredAnnouncer.advanceGeneration()
        deviceSpeech.reset()  // 기기 음성 대기 칸도 같은 경계(E53 §4.2 ⑤)
        wasBackgrounded = !isForeground  // 배경에서 저절로 시작했으면(E97) 돌아올 때 즉폴과 복귀 낭독이 돌아야 한다
        missedAnnouncement = false
        idlePaused = false
        soundDegradedAnnounced = false
        soundDegradedHapticFired = false
        keepAliveDeniedLogged = false
        lastUserActionAt = ProcessInfo.processInfo.systemUptime
        sessionStartLeg = startLeg
        state = initTransitGuide(route: guideRoute, startingAt: startLeg, now: nowMs())
        // E71 R8: 지금 탄 열차에서 시작 — 첫 leg가 지하철 추적 가능이면 A34 `pickAboardStation(at: 0)`과 같은 상태로 연다
        // (첫 정류소 기준 열차 고르기, 스냅숏·3분 버퍼 비움). 목록은 고른 방향에 잠긴다(R14). 조건이 안 서면 종전 대기 시작.
        waitingLive = []
        waitingDeparted = []
        waitingReason = nil
        let first = guideRoute.legs[state?.legIndex ?? 0]
        let aboardStarted = aboard != nil && startLeg == 0 && first.trackMode == .subway && !first.viaStops.isEmpty
        aboardStartLandingPending = false
        if aboardStarted, let aboard {
            aboardDirection = aboard.direction
            aboardStartLandingPending = true
            aboardStep = .pickVehicle
            boardOverrideIndex = 0
            transitGuideLog("aboard start direction=\(aboard.direction)")
        } else {
            if let aboard { transitGuideLog("aboard start skipped direction=\(aboard.direction) untrackable first leg") }
            aboardDirection = nil
            aboardStep = nil
            boardOverrideIndex = nil
        }
        UIApplication.shared.isIdleTimerDisabled = true
        // 오디오 승격은 **첫 톤보다 먼저**(BeaconModel 동형, E36 §4.2.1). 종전엔 대중교통이 승격을 한 번도
        // 하지 않아 톤이 전부 `.ambient`였고 — `.ambient`는 정의상 백그라운드 무음이다.
        tones.beginSession()
        playTone(.start, allowedInBackground: false)
        // E40: 시작 통지가 목적지를 말한다 — 시트 진입 착지는 상태 문장이라(E38) 목적지를 만날 채널이 없다.
        // 환승 도보 뒤 재개(E73 spec D5)는 이미 돌던 안내라 「안내를 시작합니다. 탑승 구간 N개.」를 다시 말하지 않는다 — 걷기 전
        // `legAdvanced`가 냈을 대기 문맥(도보를 뺀 것)만 낸다.
        // E71 R8: 지금 탄 열차에서 시작하면 대기 문맥(「{역}에서 {노선} 탑승.」)은 승차 중인 사람에게 거짓이라 뺀다.
        // E95 ①: 대기 문맥 뒤에 탈 칸(「빠른 환승 8-4 문.」)을 잇는다 — 대기 문맥을 말하는 갈래만(지금 탄 열차 시작은 이미 탔다).
        var parts: [String]
        if startLeg > 0 {
            parts = [waitContextText(first, isCurrentLeg: true)] + [quickBoardLine(first)].compactMap { $0 }
        } else {
            parts = [
                spokenDestinationName.map { appLocalized("transitGuide.startedAt", $0, guideRoute.legs.count) }
                    ?? appLocalized("transitGuide.started", guideRoute.legs.count),
            ]
            if !aboardStarted {
                parts.append(waitContextText(first, isCurrentLeg: true))
                if let quick = quickBoardLine(first) { parts.append(quick) }
            }
        }
        if first.trackMode == nil { parts.append(appLocalized("transitGuide.untrackable")) }
        announce(parts.joined(separator: " "), speechClass: .actionable)
        restartPollLoop(immediate: true)
    }

    func stop(playStopTone: Bool = false) {
        GuideSession.shared.transitLeftArrival()  // 걸어 둔 자동 넘김(E97)도 세션과 함께 끝난다
        if let token = sessionToken {
            sessionToken = nil
            GuideSession.shared.coordinator.release(token)
        }
        pollTask?.cancel()
        pollTask = nil
        UIApplication.shared.isIdleTimerDisabled = false
        // 세션 경계 — 보류 문장을 버린다(끝난 세션의 문장이 다음 세션 안에서 나오지 않게). 기기 음성 대기 칸도(E53 §4.2 ⑤).
        deferredAnnouncer.advanceGeneration()
        deviceSpeech.reset()
        toneState = .initial
        lastPollStartAt = nil
        plannedIntervalMs = nil
        if playStopTone, state != nil { playTone(.stop, allowedInBackground: false) }
        // 원복은 정지 톤 **뒤에**(재생 잔여만큼 미뤄진다). 다른 재생기가 그 사이 세션을 시작하면
        // 원복 의무가 그쪽으로 넘어간다(`.ownershipTransferred`, 설계 리뷰 B2). 백그라운드 ∧ 토글 켬이면 이어질
        // 완료 문장이 기기 음성이라 그 길이만큼 더 미룬다(E53 §7, 그 밖 0초 — 정식판 불변).
        tones.endSession(
            holdSeconds: GuideSpeechOutput.sessionEndHoldSeconds(),
            // 다음 구간으로 넘기는 중(E97)이면 원복하지 않고 그 세션에 넘긴다 — 배경에서는 낮춘 뒤 다시 올리지 못한다.
            speechBusy: { [weak self] in GuideSpeechOutput.speechBusy(self?.deviceSpeech) || GuideSession.shared.isHandingOff })
        if keepAliveActive {
            LocationService.shared.stopKeepAliveUpdates()
            keepAliveActive = false
            transitGuideLog("keepAlive stop reason=sessionEnd")
        }
        state = nil
        route = nil
        ridingPosition = nil
        clearBusStop()
        busAlightNotice = nil
        neverSeenPending = nil
        waitingLive = []
        waitingDeparted = []
        waitingReason = nil
        retained = [:]
        reanchor = nil
        tagoResolved = [:]
        tagoUnsupported = []
        wasBackgrounded = false
        missedAnnouncement = false
        idlePaused = false
        refreshAnnounce = false
        pendingWalkHandoff = nil
        droppedWhileSuppressed = nil
        expressBlockedNote = nil
        boardOverrideIndex = nil
        aboardStep = nil
        aboardDirection = nil
        aboardStartLandingPending = false
        boardingManualAvailable = false
        selectedDescription = nil
        reboardPickerActive = false
        // 목적지 전환 준비·억제도 세션과 함께 소거(스펙 §5.4 — 잔류 억제 금지).
        destChangeToken += 1
        pendingDestChange = nil
        altRoutesToken += 1
        pendingAltRoutes = nil
        invalidateRecovery()
        outputSuppressed = false
        resetArrivalPrompt()
        onJourneyRideCompleted = nil
        journeyNextStepLine = nil
        if let stopped = onJourneyStopped {
            onJourneyStopped = nil
            stopped()
        }
    }

    /// 환승 도보로 넘기며 세션을 끝낸다(E73 spec D4) — 정지음 없음(곧 도보 시작음이 난다). 여정 훅 셋은 보존한다: `stop()`은
    /// 그것을 지우고 `onJourneyStopped`를 부르므로 그대로 부르면 여정이 끝난다. 걸어서 닿으면 같은 모델이 그 구간부터 다시
    /// 시작하며(`startAfterPrewalk`) 훅이 그 세션에 그대로 걸려 있다. 도보 중 정지면 코디네이터 `endPrewalk`가 여정을 끝낸다.
    func stopForTransferWalk() {
        let stopped = onJourneyStopped
        let rideCompleted = onJourneyRideCompleted
        let nextStepLine = journeyNextStepLine
        onJourneyStopped = nil
        stop()
        onJourneyStopped = stopped
        onJourneyRideCompleted = rideCompleted
        journeyNextStepLine = nextStepLine
    }

    /// 핸드오프 제안 소거(§14.2) — 시트 닫기·수락 시 호출(세션은 이미 종료 상태).
    func clearWalkHandoff() {
        pendingWalkHandoff = nil
    }

    func teardown() {
        stop()
        tones.shutdown()
    }

    /// E36(2026-09-11): 백그라운드에서도 폴은 계속된다(정지 축은 국면·주기·유휴뿐). 여기서 하는 일은
    /// 복귀 낭독과 복귀 즉폴이다. ⚠ 복귀 즉폴은 예산 항목이 아니라 **3-state 정직성의 방어선** —
    /// 프로세스가 재워진 동안 끊긴 요청은 `.failed`로 도착하는데, 즉폴이 옛 태스크를 취소하고
    /// `pollOnce`의 취소 가드가 그 결과를 버린다(설계 리뷰 O2).
    func handleScenePhaseChange(to phase: ScenePhase) {
        // 복귀 인계(E53 §4.2 ⑥, 설계 리뷰 m4)는 **추적 가드 앞**이다 — 세션이 백그라운드에서 끝났어도(완료 문장이 기기
        // 음성으로 말하는 중) 그 문장을 VoiceOver로 넘긴다. 받은 문장은 아래 복귀 낭독과 **한 통지**(`.high`)로 합친다(구현
        // 리뷰 M-2·M-3). 합칠 자리를 지나지 않는 경로(비추적·유휴 재개·전경 전이 없음)는 함수 끝에서 따로 낸다(`defer`).
        // 유휴 재개 복귀는 재개 문장 앞에 싣는다(`resumePrefix` — 유휴 정지 직전 폴의 문장이 아직 말하는 중일 수 있다, 검증
        // 리뷰 N4). 정식판은 늘 빈 목록이다.
        var handed: [String] = []
        switch phase {
        case .background: speechBackgrounded = true
        case .active where speechBackgrounded:
            speechBackgrounded = false
            // 합본이 억제로 버려져도 되돌리지 않는다(`.texts`만) — 억제 버림은 `droppedWhileSuppressed`가 해제 때 합본째 다시
            // 내므로 장부까지 되살리면 두 번 말한다(E53 spec §4.2 ⑧, 횡단 리뷰 F6 기각).
            handed = deviceSpeech.handOver().texts
        default: break
        }
        defer {
            if !handed.isEmpty {
                announce(handed.joined(separator: " "), highPriority: true, speechClass: .actionable)
            }
        }
        guard isTracking else { return }
        // 계측(A16 미확정 ②): 백그라운드 구간의 폴 지속은 `pollStart sinceLast`가 증거다.
        transitGuideLog("scene phase=\(phase) tracking=\(isTracking) idle=\(idlePaused)")
        switch phase {
        case .background:
            wasBackgrounded = true
        case .inactive:
            break
        case .active:
            guard wasBackgrounded else { return }
            wasBackgrounded = false
            let resumedFromIdle = idlePaused
            if resumedFromIdle {
                resumePrefix = handed
                handed = []
            }
            // 화면을 켠 것은 조작이다 — 유휴 정지 중이었으면 여기서 "안내를 재개합니다. {상태}"와 즉폴.
            touchUserAction()
            resumePrefix = []
            if !resumedFromIdle {
                // 복귀 낭독은 백그라운드에서 버린 통지가 있을 때만, 현재 상태 하나(누적 재생 금지).
                // 인계 문장(옛 → 새) 뒤에 현재 상태(버린 통지가 있을 때만, 인계와 같은 문장이면 뺀다)를 한 통지로.
                // 도착 창이 서면 창이 지금 상태다(A93 D6).
                let status = missedAnnouncement && !arrivalPromptPresented ? returnStatusText() : ""
                // 인계 문장은 낭독 정정(`spokenUnits`)을 지난 뒤라 같은 층끼리 비교한다(검증 리뷰 N2).
                let owed = handed + (status.isEmpty || handed.contains(spokenUnits(status)) ? [] : [status])
                handed = []
                if !owed.isEmpty {
                    // 화면 변화 없는 통지라 `.high`(CLAUDE.md 통지 우선순위 판별선 — 착지 라벨로 대체될 수 없다).
                    announce(owed.joined(separator: " "), highPriority: true, speechClass: .actionable)
                }
                restartPollLoop(immediate: true)
            }
            missedAnnouncement = false
        @unknown default:
            break
        }
    }

    /// 복귀 낭독 문장: 신호가 `neverSeen`(식별 잠금)이면 탈출구를 담은 1회성 행동 문장, 그 밖은 상태 문장.
    /// 상태 문장 `stateNeverSeen`("열차 위치를 끝내 확인하지 못했습니다.")에는 "탑승 변경을 눌러 주세요"가
    /// 없다 — 억제 해제 복구(`droppedWhileSuppressed`)와 같은 근거(memory once-only-warning-delivery-contract).
    private func returnStatusText() -> String {
        // 잘못 내림 복구 중엔 복구 상태만(E78 §8-5) — 틀렸다고 선언한 옛 안내 상태를 말하지 않는다.
        if let pending = pendingRecovery { return recoveryStatusText(pending) }
        guard let s = state, let leg = currentLeg else { return "" }
        // 현재역이 잡혀 있으면 그것이 상태다(E35 §6). 창은 **지금** 시각으로 — 백그라운드 동안 지났을 수 있다.
        if let located = positionStatusText(state: s, leg: leg, now: nowMs()) { return located }
        let unobserved = s.lock.map(transitLockIsUnobserved) ?? false
        // 승차 중에만이다 — 위치로 추정한 도착(A93 D7)엔 이 신호가 남아 있고 「탑승 변경」 버튼은 없다.
        if s.phase == .riding, s.signal == .neverSeen, !unobserved { return appLocalized("transitGuide.neverSeen") }
        return signalStatusText(s.signal, phase: s.phase, isTrain: leg.mode == "subway", unobserved: unobserved)
    }

    // MARK: - 유휴 폴 정지·keep-alive (E36 spec 2026-09-11 §4.2.3·§4.2.6)

    /// 게시 시점 조회(캐시 플래그 금지 — BeaconModel 동형): `scenePhase` 전이를 한 번 놓쳐도 전경 발화가
    /// 영구 소실되지 않는다. `.inactive`(제어센터·알림 센터)는 화면을 보고 있는 중이라 전경이다.
    /// 시트의 착지 헬퍼도 본다(A35 L4) — 백그라운드엔 VO 커서가 없어 착지 시도가 무의미하고 판정 로그를 오염시킨다.
    var isForeground: Bool {
        UIApplication.shared.applicationState != .background
    }

    /// 사용자 조작 표식 — 모든 사용자 입력(`dispatch` 비폴 입력·새로고침·역 선택·조망·목적지/경로 변경)과
    /// 전경 복귀가 부른다. 유휴 정지 중이었으면 재개한다. 시트가 직접 부르는 자리는 역 상세 열기(E33)
    /// 하나 — 착지 재시도(A35)는 조작이 아니라 부르지 않는다.
    func touchUserAction() {
        noteUserAction()
        resumeIfIdle()
    }

    private func noteUserAction() {
        lastUserActionAt = ProcessInfo.processInfo.systemUptime
    }

    /// 유휴 정지 중이었으면 재개. 재개 문장은 **즉시 창구·`.high`** — 사용자 조작의 직접 응답이고 화면 변화
    /// 없이 "폴이 멈춰 있었다"를 전하는 유일한 증거다(지연 창구에 두면 바로 뒤 `announceNow`(새로고침·조망)가
    /// 선점해 버린다 — 코드 리뷰 C5).
    private func resumeIfIdle() {
        guard idlePaused else { return }
        idlePaused = false
        transitGuideLog("idleResume")
        // "안내를 재개합니다."는 폴이 실제로 멈췄던 이 자리에서만 참이다(백그라운드 복귀에서는 뗐다).
        // 복귀 인계 문장(옛 것)이 있으면 앞에 싣는다 — 재개 문장과 한 통지(검증 리뷰 N4). 복귀 밖의 재개엔 비어 있다.
        var parts = resumePrefix + [appLocalized("transitGuide.resumed")]
        resumePrefix = []
        let status = returnStatusText()
        if !status.isEmpty { parts.append(status) }
        announceNow(parts.joined(separator: " "), highPriority: true)
        updateKeepAlive()
        restartPollLoop(immediate: true)
    }

    /// 폴 루프가 다음 폴 직전에 부른다. 마지막 조작 이후 한계(`transitIdlePollLimitMs`: max(30분, 2×구간 소요))를
    /// 넘겼으면 폴·keep-alive를 멈춘다(세션 유지). 잊힌 세션이 밤새 공유 쿼터를 태우고 위치 스트림을 켜 두는
    /// 것을 막는다 — 종전엔 `pausedInBackground`가 우연히 막고 있었다(설계 리뷰 B3).
    private func enterIdleIfDue() -> Bool {
        let now = ProcessInfo.processInfo.systemUptime
        let limitSeconds = transitIdlePollLimitMs(legMinutes: currentLeg?.minutes) / 1000
        let sinceAction = now - lastUserActionAt
        guard sinceAction >= limitSeconds else { return false }
        idlePaused = true
        // 폴·keep-alive가 멈추면 fix도 만료 판정도 오지 않는다 — 표식을 남기면 재개 전까지 옛 정류장을 무기한 말한다
        // (설계 리뷰 M4). 재개 뒤 첫 fix들이 다시 세운다.
        clearBusStop()
        // 승차 중 현재역(E35)도 같다(E48 잔여 ⑥) — 보존 창을 재는 폴 시계도 멈춘다. 판정은 Kit(미관측 구간만, 래치만).
        ridingPosition = transitRidingPositionOnIdlePause(ridingPosition, state: state)
        transitGuideLog("idlePause sinceAction=\(Int(sinceAction))s limit=\(Int(limitSeconds))s")
        // 정지 톤(도보 유휴 종료 동형 — 종전엔 문장만 있어 소리·진동 채널이 비어 있었다). 전경에서만:
        // 잠근 채 잊은 휴대전화가 한참 뒤 울리면 당황스럽다(BeaconModel 유휴 종료와 같은 판정).
        playTone(.stop, allowedInBackground: false)
        // 정지 사실은 화면이 바뀌지 않아 통지가 유일한 증거다(CLAUDE.md 통지 우선순위 → `.high`).
        // 재개 문장(`resumeIfIdle`)과 달리 **자동 통지 창구**로 보낸다 — 사용자 활성화의 응답이 아니라
        // 타이머 판정이라 톤이 울리는 중이면 그 뒤에 말해야 한다(`announceNow`는 즉시 창구 전용).
        // 재개 방법을 덧붙이지 않는다(위원장 판정 2026-09-11 — BACKLOG E36).
        // 백그라운드 정지는 `post`의 채널 술어가 버리고(미룸 문장), 전경 복귀가 곧 조작이라
        // `resumeIfIdle`의 재개 문장이 그 자리를 대신한다(뒤늦은 "멈추었습니다"를 남기지 않는다).
        // 분류는 미룸(E53 spec §3.3 — 잊힌 세션 안전망이라 백그라운드에서 말하지 않는다, 코디네이터 판정의 유도).
        announce(appLocalized("transitGuide.idlePaused"), highPriority: true, speechClass: .deferrable)
        transitGuideLog("idlePaused announced fg=\(isForeground)")
        updateKeepAlive()
        return true
    }

    /// (boarding ∨ riding) ∧ 폴 주기 > 0 ∧ 유휴 아님이면 keep-alive 스트림을 켜고, 아니면 끈다. 권한이 없으면
    /// 열지 않고 로그 한 줄(세션당 1회) — 권한 팝업을 새로 띄우지 않는다. boarding을 넣은 것은 A46(위원장 판정
    /// 2026-09-23): 고른 차량을 기다리다 화면을 끄면 앱이 잠들어 도착 관측(`boarded(observed)`)을 놓쳤다.
    private func updateKeepAlive() {
        let wants: Bool = if let state, state.phase == .boarding || state.phase == .riding, !idlePaused,
            transitPollIntervalMs(state) > 0 {
            true
        } else {
            false
        }
        if wants {
            // 버스 승차 중이면 정류장을 가를 수 있는 정밀도로 올린다(E48 §4.2) — 그 밖(지하철·boarding)은 저정밀 그대로.
            // 켜는 조건은 표식의 적용 조건 그 자체다(경유 정류장이 없는 구간에 배터리를 쓰지 않게, 구현 리뷰 m4).
            // 국면 전이·구간 전진·유휴 정지가 모두 이 함수를 지나므로 매번 반영한다. ⚠ 버스 승차의 정상 흐름은
            // boarding에서 이미 켜진 keep-alive를 riding에서 올리는 이 분기다(A46) — 시작 분기만 보고 빼지 말 것.
            let busRiding: Bool = if let state, let leg = currentLeg {
                transitBusStopApplies(state: state, leg: leg)
            } else {
                false
            }
            if keepAliveActive {
                if LocationService.shared.setKeepAliveBusRiding(busRiding) {
                    transitGuideLog("keepAlive profile=\(busRiding ? "bus" : "default")")
                }
                return
            }
            if LocationService.shared.startKeepAliveUpdates() {
                keepAliveActive = true
                LocationService.shared.keepAliveFixSink = { [weak self] fix in self?.ingestKeepAliveFix(fix) }
                LocationService.shared.setKeepAliveBusRiding(busRiding)
                transitGuideLog("keepAlive start profile=\(busRiding ? "bus" : "default")")
            } else if !keepAliveDeniedLogged {
                keepAliveDeniedLogged = true
                transitGuideLog("keepAlive denied")
            }
        } else if keepAliveActive {
            LocationService.shared.stopKeepAliveUpdates()
            keepAliveActive = false
            transitGuideLog("keepAlive stop reason=\(idlePaused ? "idle" : "phase")")
        }
    }

    /// 표식을 다시 판정해 **바뀔 때만** 쓰고(@Observable은 같은 값 대입에도 뷰를 다시 그린다), 표식이 서 있으면
    /// 마지막 관측 + 보존 창에 한 번 더 판정하도록 타이머를 건다 — fix가 끊긴 터널에서도 창이 정확히 닫힌다.
    private func refreshBusStopMark(now: Double) {
        let mark: TransitBusStopMark? = if let state, let leg = currentLeg {
            transitBusStopMark(state: state, leg: leg, tracker: busStopTracker, now: now)
        } else {
            nil
        }
        if mark != busStopMark { busStopMark = mark }
        busStopExpiryTask?.cancel()
        busStopExpiryTask = nil
        guard mark != nil, let at = busStopTracker?.lastObservedAt else { return }
        let delayMs = max(0, at + transitBusStopHoldMs - now) + 1
        busStopExpiryTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(delayMs))
            guard !Task.isCancelled, let self else { return }
            self.refreshBusStopMark(now: self.nowMs())
        }
    }

    private func clearBusStop() {
        busStopTracker = nil
        busStopMark = nil
        busStopExpiryTask?.cancel()
        busStopExpiryTask = nil
        lastBusFixLog = nil
    }

    /// keep-alive fix 한 건(E48 §4.3) — 판정은 Kit, 여기는 반영·계측만.
    private func ingestKeepAliveFix(_ fix: LocationService.BeaconFixPayload) {
        guard let state, let leg = currentLeg else { return }
        let age = -fix.timestamp.timeIntervalSinceNow
        let now = nowMs()
        let deviceFix = TransitDeviceFix(lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, ageSeconds: age)
        let result = transitBusStopStep(busStopTracker, state: state, leg: leg, fix: deviceFix, now: now)
        busStopTracker = result.tracker
        refreshBusStopMark(now: now)
        // A69: 표시 전용 계약의 의도된 예외 하나 — 통지만 내고 리듀서 입력(dispatch)으로 흘러가지 않는다.
        // 잘못 내림 복구 중엔 판정째 건너뛴다(E78 §5-1) — 장부를 세운 채 말만 막으면 복구 취소 뒤에도 영영 말하지 않는다.
        if pendingRecovery == nil {
            let notice = transitBusAlightNoticeStep(
                busAlightNotice, state: state, leg: leg, result: result, fix: deviceFix, now: now)
            busAlightNotice = notice.notice
            if notice.speak { announceAlightReached(leg: leg, legIndex: state.legIndex, phaseGen: state.phaseGen) }
        }
        guard result.verdict != .notApplicable else { return }
        // 계측: 판정 종류나 래치가 바뀔 때만 1줄 — 실승차 사후에 부정확·노선 밖·모호를 가르는 유일한 증거.
        let latched = result.tracker?.stopIndex
        if lastBusFixLog?.verdict != result.verdict || lastBusFixLog?.nearest != result.nearestIndex
            || lastBusFixLog?.latched != latched {
            lastBusFixLog = (result.verdict, result.nearestIndex, latched)
            transitGuideLog("busFix verdict=\(result.verdict.rawValue)"
                + " idx=\(result.nearestIndex.map(String.init) ?? "-") latched=\(latched.map(String.init) ?? "-")"
                + " acc=\(Int(fix.accuracy.rounded())) age=\(String(format: "%.1f", age))s")
        }
    }

    /// 하차 정류장 도착 한 마디(A69 판정 ②) — 「{하차 정류장} 도착. 내리세요.」 리듀서 `arrived`와 같은 도착 톤 뒤
    /// 지연 창구(톤 뒤 발화)로, 진행 중 낭독을 끊는다(늦으면 문이 닫힌다). 백그라운드에서도 도착 톤을 낸다(E79) — 문장은
    /// 그 톤이 끝난 뒤 채널 술어(E53)를 따른다.
    /// 전경에서 문장이 버려지면 전달 장부만 되돌린다 — 정류장에 서 있는 동안 다음 적격 fix가 다시 말한다(설계 리뷰 H4).
    /// ⚠ 재시도의 소유자는 그 하나다: 억제(받아쓰기) 중 버려진 이 문장은 일반 억제 복구(`droppedWhileSuppressed`)에서
    /// 뺀다 — 해제 때 위치 재검증 없이 재생되면 정류장을 벗어난 뒤의 "도착. 내리세요."나 중복이 된다(설계 리뷰 2차).
    private func announceAlightReached(leg: TransitGuideLeg, legIndex: Int, phaseGen: Int) {
        transitGuideLog("busAlightReached leg=\(legIndex)")
        playTone(.nearby, allowedInBackground: transitToneAllowedInBackground(.alightReached))
        let text = TransitGuideTextRenderer.render(transitAlightStopReachedLine(
            isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: false)))
        deferredAnnouncer.announce(text, highPriority: true, speechClass: .actionable) { [weak self] in
            guard let self else { return }
            if self.droppedWhileSuppressed?.text == text { self.droppedWhileSuppressed = nil }
            // 백그라운드 버림은 복귀 시 현재 상태 낭독(`missedAnnouncement`, E53 §4.3)이 갚는다 — 장부를 되돌리면 음성 토글이
            // 꺼진 채 정류장에 서 있는 동안 fix마다 재시도하고, 복귀 낭독과 이 문장이 연달아 나가 서로 끊는다(a11y 감사 M2).
            guard GuideSpeechOutput.isForeground, let notice = self.busAlightNotice,
                  notice.legIndex == legIndex, notice.phaseGen == phaseGen else { return }
            self.busAlightNotice?.announced = false
            transitGuideLog("busAlightReached dropped leg=\(legIndex)")
        }
    }

    // MARK: - 사용자 액션

    /// "탑승" = 차량 선택(N3). 식별자 잠금은 boarding으로 들어가 승차 정류소 도착을
    /// 기다린다 — riding 승격은 상태 머신이 관측으로 한다. `description`은 선택 차량의
    /// 안정 설명(행선·방향 — 폴마다 바뀌는 완성 문장은 제외)으로 상시 표시·통지에 쓴다.
    /// dispatch **전에** 동기로 보관해 vehicleSelected 통지가 빈 설명을 읽지 않는다.
    private func replaceCurrentLeg(_ leg: TransitGuideLeg) {
        guard let route, let state, route.legs.indices.contains(state.legIndex) else { return }
        var legs = route.legs
        legs[state.legIndex] = leg
        self.route = TransitGuideRoute(legs: legs, walkAfterMinutes: route.walkAfterMinutes)
        GuideSession.shared.tripLegReplaced(leg, at: state.legIndex)
    }

    func board(item: TransitTrackItem, description: TransitLabel?) {
        guard let state, state.phase == .waiting, state.signal != .untrackable else { return }
        guard var leg = currentLeg, let trackMode = leg.trackMode else { return }
        // 선택 진입점의 차단 재판정(A16 L1, 설계 리뷰 2차 #3): 시트 버튼 유무에만 기대면 다른 호출
        // 경로가 결정적 미도달 열차를 잠근다. 같은 술어(`transitUnreachableReason`)로 여기서도 거른다.
        guard transitUnreachableReason(item, leg: leg) == nil else {
            transitGuideLog("board rejected unreachable vehicle=\(item.vehicleId ?? "-")")
            return
        }
        // 지방버스 집합의 키는 노선 번호라 `routeId`로 쓸 수 없다 — 노선 교체는 서울버스만(E76 후속 ⓓ).
        if trackMode == .seoulBus, let lane = transitLaneForItem(leg, item: item) {
            leg = transitLegWithLane(leg, lane: lane)
            replaceCurrentLeg(leg)
        }
        let lock = TransitLock(
            mode: trackMode,
            routeId: leg.routeId ?? subwayIdForOdsayLine(leg.lineName) ?? "",
            direction: item.direction,
            vehicleId: item.vehicleId ?? ""
        )
        selectedDescription = description
        logVehiclePick(kind: "board", chosen: item, leg: leg)
        dispatch(.board(lock))
        restartPollLoop(immediate: true)
    }

    /// 차량을 고르는 순간의 계측(A74, 실험판) — 그때 화면에 있던 후보 전부와 고른 항목을 한 줄씩. 사후에 "고른 열차가 이미
    /// 떠난 열차였는가"를 가르는 유일한 증거다. 좌표·개인 정보는 싣지 않는다(열차 번호·문장·나이·판정만).
    private func logVehiclePick(kind: String, chosen: TransitTrackItem, leg: TransitGuideLeg) {
        transitGuideLog({
            func row(_ item: TransitTrackItem) -> String {
                "train=\(item.vehicleId ?? "-") code=\(item.arrivalCode ?? "-") msg=\(item.message)"
                    + " age=\(item.dataAgeSeconds.map(String.init) ?? "-")"
                    + " departedLikely=\(item.departedLikely.map(String.init) ?? "-")"
                    + " platformAge=\(item.platformAgeSeconds.map(String.init) ?? "-")"
            }
            let shown = classifyTransitBoardingCandidates(waitingCandidatesPool(), leg: leg).candidates
            // 대기 목록에서 빠진(떠난 것으로 판정된) 열차도 함께 남긴다 — 걸러낸 판정이 맞았는지 사후에 가른다.
            let hidden = (waitingLive + waitingDeparted.map(\.item)).filter { $0.departedLikely == true }
            return "vehiclePick kind=\(kind) chosen[\(row(chosen))] shown=\(shown.count) hidden=\(hidden.count)"
                + shown.enumerated().map { "\n  shown[\($0.offset)] \(row($0.element.item))" }.joined()
                + hidden.enumerated().map { "\n  hidden[\($0.offset)] \(row($0.element))" }.joined()
        }())
    }

    /// 선택 차량 설명(boarding 상시 표시·통지). 탑승 변경으로 waiting에 돌아가도
    /// 남긴다 — "탑승 변경 취소"(restoreBoarding)가 같은 차량으로 복귀하기 때문이다.
    /// 소거는 새 선택·전진·세션 종료.
    /// ⚠ **문자열이 아니라 ko·en 쌍이다**(E27 잔여 ①). 선택 시점의 렌더 문자열을 얼려 두면 세션
    /// 도중 언어를 바꿨을 때 그 조각만 옛 언어로 남는다 — 값을 쌍으로 들고 렌더가 고른다.
    private(set) var selectedDescription: TransitLabel?

    /// boarding 국면에 수동 진행 수단([선택한 열차에 탔어요])을 세울 것인가(N3 ①, spec
    /// `2026-09-11-boarding-manual-advance-design.md` §4.1). 판정은 Kit 순수 술어이고 여기서
    /// **래치**한다 — 신호가 회복하면(`upstreamFailed`→`notYetVisible`, `signalLost`→`tracking`)
    /// 버튼이 사라져 포커스를 쥔 컨트롤이 폴 한 번에 제거된다(헌장 §5). 관측이 돌아와도 수동
    /// 수단이 남는 것은 해롭지 않다(실제로 탔다면 여전히 맞는 버튼이다).
    private(set) var boardingManualAvailable = false

    /// "선택한 열차에 탔어요"(boarding → riding 사용자 선언). 종전 [탑승했습니다]와 같은 입력이고
    /// **언제 낼 수 있는가**만 좁혔다(N3 ①).
    func confirmBoarded() {
        guard state?.phase == .boarding else { return }
        dispatch(.confirmBoarded)
        restartPollLoop(immediate: true)
    }

    func boardApprox() {
        guard let leg = currentLeg, leg.trackMode == .tagoBus else { return }
        dispatch(.board(TransitLock(mode: .tagoBus, routeId: leg.lineName, direction: "", vehicleId: "")))
        restartPollLoop(immediate: true)
    }

    /// 그 구간부터 안내한다(A93 D4) — 「다음 구간 안내 시작」·「이 구간 안내 시작」·「남은 도보 안내 시작」과 도착 창, 자동 넘김(E97)이
    /// 함께 쓰는 한 길. `index`가 구간 수와 같으면 승차가 끝난 것이다. 반환 = 말미 도보 인계가 남았는가: 참이면 부른 쪽이 인계를 잇는다.
    /// `byUser`는 커서를 옮길 사용자 조작인가다(자동 넘김만 거짓). `fresh`가 있으면 세션의 경로를 그것으로 먼저 바꾼다 — 세션의 경로는
    /// 걸어온 도보 분을 지우며 가므로, 앞 구간으로 갔다가 다시 올 때 환승 도보가 빠지지 않게 문맥의 경로를 받는다. 둘 다 기본값 없음.
    @discardableResult
    func startLeg(_ index: Int, byUser: Bool, route fresh: TransitGuideRoute?) -> Bool {
        guard let state, var route, index != state.legIndex else { return false }
        if let fresh {
            route = fresh
            self.route = fresh
        }
        // 자동으로 넘어온 것도 살아 있는 안내의 증거다 — 유휴 시계를 새로 재지 않으면 긴 승차 뒤 짧은 구간으로 넘어가자마자 조회가 멈춘다.
        noteUserAction()
        // 되돌아간 승차 지점까지는 이미 걸었다 — 「도보 N분 이동 후」를 다시 말하지 않고 환승 도보도 걸리지 않는다.
        if index < state.legIndex { self.route = withoutWalkBefore(route, legIndex: index) }
        completeOrAdvance(to: index, byUser: byUser)
        let pending = pendingWalkHandoff != nil
        transitGuideLog("startLeg index=\(index) from=\(state.legIndex) byUser=\(byUser ? 1 : 0) handoff=\(pending)")
        return pending
    }

    /// 마지막 leg면 목적지까지의 말미 도보 분(E34 도착 문장 조건), 아니면 nil.
    var finalLegWalkMinutes: Int? {
        guard let state, let route, state.legIndex == route.legs.count - 1 else { return nil }
        return route.walkAfterMinutes
    }

    private func completeOrAdvance(to index: Int, byUser: Bool) {
        // 환승 도보(E73 spec D3): 리듀서를 순수하게 미리 돌려 다음 구간으로 넘어가는지 보고, 그 구간 앞 도보가 걷기 안내 대상이면
        // 전진을 커밋하지 않고 세션 소유자에게 넘긴다. `legAdvanced` 통지(「도보 N분 이동 후 …」)는 즉시 창구라 뒤의 세대
        // 증가로 취소되지 않는다 — 걷기 안내가 붙는 이 경우엔 내면 안 되는 문장이다. 버튼 유효 국면은 리듀서가 정본으로 남는다.
        if let state, let route, let dest,
           case let .legAdvanced(nextIndex, final: false)? =
               transitGuideStep(state: state, input: .startLeg(index: index), route: route, now: nowMs()).event {
            let target = transitTransferWalkTarget(route, legIndex: nextIndex)
            // 실승차 판정 재료(spec §5-3): 걷기가 있는 전진은 대상 여부와 무관하게 직선 거리를 남긴다(`-` = 좌표 결손).
            if let minutes = route.legs[nextIndex].walkBeforeMinutes, minutes >= 1 {
                let meters = transitTransferWalkMeters(route, legIndex: nextIndex).map { String(format: "%.1f", $0) } ?? "-"
                transitGuideLog("transferWalk leg=\(nextIndex) minutes=\(minutes) meters=\(meters) target=\(target == nil ? 0 : 1)")
            }
            if let target {
                // 다음 구간으로 넘어간다 = 탔다(A68) — 전진을 커밋하지 않으니 `dispatch`의 전이 대신 여기서 알린다(구현·안전 리뷰 L1:
                // 빠지면 600ms 창에 남은 [정확한 위치 허용]이 지나온 승차역으로 걷기를 다시 잇는다).
                GuideSession.shared.transitPassedPrewalk()
                GuideSession.shared.transitTransferWalk(TransitTransferWalkHandoff(
                    route: route, legIndex: nextIndex, target: target, destinationLabel: destinationLabel,
                    destinationRoman: destinationRoman, dest: dest, accessible: accessible, lead: nil))
                return
            }
        }
        dispatch(.startLeg(index: index), userAction: byUser)
        if state?.phase == .done {
            // 여정(E70 §6.3): 말미 도보와 무관하게 다음 단계로. 완료 문장은 다음 세션의 시작 통지가 대신한다(뻔한 꼬리 금지).
            if let rideCompleted = onJourneyRideCompleted {
                onJourneyRideCompleted = nil
                onJourneyStopped = nil
                stop()
                rideCompleted()
                return
            }
            // 완료 통지는 legAdvanced 이벤트가 이미 냈다 — 자원만 회수한다.
            // 말미 도보가 있으면 핸드오프 제안(§14.2)을 stop() **뒤에** 남긴다
            // (stop()이 pendingWalkHandoff까지 nil로 지우는 단일 소거 경로라 순서 필수).
            // ⚠ E34(2026-09-11)부터 이 값은 인계 화면의 근거가 아니라 **한 턴 수명 신호**다 — 같은 턴에
            // `GuideSession.acceptWalkHandoff`가 소비한다(인계 제안 화면은 도달 경로가 없어 삭제됐다).
            // 출구·하차역 좌표(E84)는 `stop()`이 경로를 지우기 전에 마지막 구간에서 읽는다(확정 도착 통지와 같은 원천).
            let finalLeg = route?.legs.last
            let handoff = route?.walkAfterMinutes.map {
                TransitWalkHandoff(
                    destinationLabel: destinationLabel, walkMinutes: $0,
                    exitAlight: finalLeg?.exitAlight,
                    alightLat: finalLeg?.alightStop?.lat, alightLng: finalLeg?.alightStop?.lng)
            }
            // 완료 문장은 stop() **뒤에** 낸다(BeaconModel 도착 문장 선례, 코드 리뷰 B1 2026-09-02):
            // `handle(event:)`가 start 톤 뒤로 미룬 문장은 stop()의 세대 증가가 취소하므로, 그 자리는
            // 발화하지 않고 여기서 stop()이 지우는 route를 지역 변수로 캡처해 새 세대에 게시한다.
            let doneText = finalLegText()
            stop()
            pendingWalkHandoff = handoff
            // 말미 도보로 이어지면 완료 문장을 내지 않는다(E34 — 도착 통지와 도착 창이 도보 분을 이미 말했다).
            if handoff == nil { announce(doneText, speechClass: .actionable) }
        } else {
            waitingLive = []
            waitingDeparted = []
            waitingReason = nil
            retained = [:]
            restartPollLoop(immediate: true)
        }
    }

    /// 탑승 변경의 조회 기준 역(A16 L3). nil이면 leg 원래 승차역.
    ///
    /// ⚠ 이 상태가 Kit이 아니라 앱에 사는 이유: 상태 머신은 **어느 역을 조회할지
    /// 모른다**(폴 결과만 받는다). 조회 대상은 `fetchPoll`이 정하므로 L3는 공유
    /// 계약도 fixture도 건드리지 않는다.
    /// ⚠ **이름이 아니라 인덱스다**(E27 잔여 ①, spec §3.6). 이름으로 들면 표시 영문을
    /// `viaStops`에서 역조회해야 하는데, 정규화 후 동명 역이 둘이면 첫 일치를 골라 다른 역의
    /// 영문명이 오류 없이 표시된다. 인덱스는 그 모호함이 구조적으로 없다.
    private(set) var boardOverrideIndex: Int?
    /// 탄 역의 `viaStops` 순번(A95) — `boardOverrideIndex`는 승차하면 지워지므로 상태 문장의 정거장 수가 따로 든다. nil = 계획한 승차역.
    private var boardedStopIndex: Int?
    /// 조회 쿼리용 한국어 원문(조인 축) — 인덱스가 가리키는 정류소 이름.
    var boardOverrideName: String? {
        guard let i = boardOverrideIndex, let leg = currentLeg,
              leg.viaStops.indices.contains(i) else { return nil }
        return leg.viaStops[i].name
    }
    /// 역·정류장 선택 단계 표시 여부(지하철·서울버스 — 아래 beginReboard 주석).
    private(set) var reboardPickerActive = false

    /// "탑승 변경" 진입. 지하철은 지금 있는 역을, 서울버스는 지금 있는 정류장을(E76 후속 ⓔ — 한 정거장 전에 내린 뒤 원래
    /// 승차 정류소 도착만 듣던 420 사례) 먼저 묻고, 그 밖은 종전대로 곧장 재선택으로 간다. 판정은 `transitReboardStopPickable`.
    ///
    /// ⚠ 지하철은 조회 파라미터가 역 *이름*이라 표시 인덱스(`boardOverrideIndex`)를 덧씌우고, 서울버스는 정류소 ID를 쓰므로
    /// leg 자체를 바꾼다(`changeBoarding(at:)`).
    func beginReboard() {
        if invalidateRecovery() { restartPollLoop(immediate: true) }
        touchUserAction()
        // 승차 중의 새 [탑승 변경]은 새 원본을 잡는다 — 지난 재기준의 원본이 남으면 다음 취소가 옛 leg를 되살린다.
        if state?.phase != .waiting { reanchor = nil }
        guard let leg = currentLeg, transitReboardStopPickable(leg) else {
            changeBoarding()
            return
        }
        reboardPickerActive = true
    }

    func cancelReboard() {
        reboardPickerActive = false
    }

    /// 하차역 선언(A37 ②, spec 2026-09-11 §4.1): 역 선택(승차 중 탑승 변경·"이미 탑승" 흐름 둘 다)에서
    /// 하차역을 고르면 그 leg를 확정 도착으로 끝낸다 — 대기 국면으로 되돌리지 않는다. 통지는 관측 도착과
    /// 같은 지연 창구(`.arrived` 이벤트, 도착 종 뒤 발화). 폴 주기 0(리듀서) + 즉폴 게이트로 폴이 나가지 않는다.
    func declareArrived() {
        guard let state, state.phase == .waiting || state.phase == .riding else { return }
        transitGuideLog("declareArrived from=\(state.phase.rawValue) leg=\(state.legIndex)")
        aboardDirection = nil
        aboardStartLandingPending = false
        dispatch(.declareArrived)
        waitingLive = []
        waitingDeparted = []
        waitingReason = nil
        restartPollLoop(immediate: false)
    }

    // MARK: - "이미 탔어요" 흐름 (A34 ②+①, spec 2026-09-11 §4.2)

    /// 대기 국면의 두 단계: 지나는 역 묻기 → 그 역에 있는 열차 고르기. 국면이 waiting을 벗어나면 소거(`dispatch`).
    enum AboardStep: Equatable { case pickStation, pickVehicle }
    private(set) var aboardStep: AboardStep?
    /// E71 R14: 지금 탄 열차에서 시작한 세션이 고른 방향(`updnLine` 원문). 있는 동안 열차 목록은 그 방향만 후보로 삼고
    /// `boardAboard`가 다시 확인한다 — 방면을 밝히지 않은 A34 흐름(nil)의 "방향 일치 0이면 전체 복원"은 그대로다.
    /// [다른 역 선택] 뒤에도 유지하고, riding 진입·도착 선언·경로 교체·세션 종료에서 푼다.
    private(set) var aboardDirection: String?
    /// E71 R9: 시트 첫 착지가 질문 라벨(`.waitingLabel`)이어야 하는 일회성 표식 — aboard 시작이 섰을 때만 true이고 시트의 열림
    /// 착지가 `consumeAboardStartLanding()`으로 읽으며 false로 돌린다. 띠바 복귀·일반 A34 둘째 단계의 시트 재열림은 E38
    /// 판정대로 상태 문장이다(`aboardStep`을 보면 그 둘도 질문 라벨로 간다). `aboardDirection`을 푸는 자리에서 함께 푼다.
    private(set) var aboardStartLandingPending = false

    func consumeAboardStartLanding() -> Bool {
        defer { aboardStartLandingPending = false }
        return aboardStartLandingPending
    }
    /// 이 dispatch의 입력이 `boardAboard`였다 — `boarded(declared)` 통지에 선택 차량 조각을 붙일지의 판별
    /// (`firstObservationInStep` 동형. `confirmBoarded`의 declared는 `vehicleSelected`가 이미 말했다).
    private var aboardBoardInStep = false

    /// [이미 탔어요] — 지하철이면 역부터 묻는다. 그 밖(서울버스)은 종전대로 곧장 근사(비관측) 잠금
    /// (서울버스는 정류소 ID 조회라 역 이름 질문이 성립하지 않는다 — [탑승 변경]의 정류장 질문과 다른 흐름이다).
    func beginAboard() {
        if invalidateRecovery() { restartPollLoop(immediate: true) }  // 역 질문이 둘 뜨지 않게(E97 D7 — 대기 화면에도 다시 길찾기가 선다)
        touchUserAction()
        guard state?.phase == .waiting, let leg = currentLeg else { return }
        guard leg.trackMode == .subway, !leg.viaStops.isEmpty else {
            boardAlready()
            return
        }
        aboardStep = .pickStation
        transitGuideLog("aboard step=pickStation")
    }

    func cancelAboard() {
        aboardStep = nil
        transitGuideLog("aboard step=cancel")
    }

    /// 역 선택(pickStation) 응답. 하차역이면 도착 선언(§4.1), 그 밖은 그 역 기준 목록으로(스냅숏·3분 버퍼 소거 —
    /// 승차역 목록이 다른 역 목록에 섞이지 않게, 리뷰 m1).
    func pickAboardStation(at stopIndex: Int) {
        touchUserAction()
        guard aboardStep == .pickStation, let leg = currentLeg else { return }
        if stopIndex == leg.viaStops.count - 1 {
            aboardStep = nil
            declareArrived()
            return
        }
        boardOverrideIndex = stopIndex
        aboardStep = .pickVehicle
        waitingLive = []
        waitingDeparted = []
        waitingReason = nil
        retained = [:]
        transitGuideLog("aboard step=pickVehicle station=\(stopIndex)")
        restartPollLoop(immediate: true)
    }

    func pickAnotherAboardStation() {
        guard aboardStep == .pickVehicle else { return }
        if invalidateRecovery() { restartPollLoop(immediate: true) }
        aboardStep = .pickStation
        transitGuideLog("aboard step=pickStation again")
    }

    /// pickVehicle 목록에서 고른 열차로 riding 직행(식별 잠금, 선언). boarding을 지나지 않는다 — 이미 탔다.
    /// 차단 재판정은 `board()`와 같은 술어.
    func boardAboard(item: TransitTrackItem, description: TransitLabel?) {
        guard aboardStep == .pickVehicle, let leg = currentLeg, let trackMode = leg.trackMode else { return }
        // E71 R14: 시작 때 고른 방향과 다른 열차로는 식별 잠금을 세우지 않는다(조회와 시작 사이에 열차가 바뀌어도).
        if let aboardDirection, item.direction != aboardDirection {
            transitGuideLog("boardAboard rejected direction vehicle=\(item.vehicleId ?? "-") locked=\(aboardDirection)")
            return
        }
        guard transitUnreachableReason(item, leg: leg) == nil else {
            transitGuideLog("boardAboard rejected unreachable vehicle=\(item.vehicleId ?? "-")")
            return
        }
        let lock = TransitLock(
            mode: trackMode,
            routeId: leg.routeId ?? subwayIdForOdsayLine(leg.lineName) ?? "",
            direction: item.direction,
            vehicleId: item.vehicleId ?? ""
        )
        selectedDescription = description
        transitGuideLog("boardAboard vehicle=\(item.vehicleId ?? "-")")
        logVehiclePick(kind: "boardAboard", chosen: item, leg: leg)
        aboardBoardInStep = true
        dispatch(.boardAboard(lock))
        aboardBoardInStep = false
        restartPollLoop(immediate: true)
    }

    /// 사용자가 고른 현재 역으로 재선택한다(A16 L3). 인자는 **세션 경로 `viaStops`의 인덱스**다 —
    /// 이름을 받는 판을 남기면 그것이 다시 동명 역 모호 경로가 된다(spec §3.6).
    func changeBoarding(at stopIndex: Int) {
        if let state, let leg = currentLeg, leg.trackMode == .seoulBus {
            reboardPickerActive = false
            reseatSeoulBus(legIndex: state.legIndex, leg: leg, stopIndex: stopIndex)
            return
        }
        boardOverrideIndex = stopIndex
        reboardPickerActive = false
        changeBoarding()
    }

    /// 서울버스 정류장 재기준(E76 후속 ⓔ §2.2): 고른 정류장 기준 leg로 바꾸고 다시 기다린다. 첫 정류장(원래 승차)은 종전대로
    /// 원래 leg 대기다. ⚠ 3분 보관 후보를 비운다(설계 리뷰 H1) — 옛 정류장 차량이 새 목록에 섞이면 그 차량을 지금 노선으로 잠근다.
    private func reseatSeoulBus(legIndex: Int, leg: TransitGuideLeg, stopIndex: Int) {
        guard let next = transitLegFromStop(leg, index: stopIndex) else {
            reanchor = nil
            changeBoarding()
            return
        }
        reanchorGen += 1
        let gen = reanchorGen
        reanchor = (legIndex, leg, gen)
        replaceCurrentLeg(next)
        retained = [:]
        changeBoarding()
        Task { [weak self] in await self?.fetchReanchorLanes(next, gen: gen) }
    }

    /// 재기준 정류장의 노선 집합(E76 후속 ⓔ §2.4). 결박: 세션·재기준 세대·대기 국면·같은 leg 그대로일 때만 반영한다(차량을
    /// 골랐거나 다른 정류장을 골랐으면 버린다 — 그 leg는 `lanesPending`이 남아 「노선 모름」으로 정직하다). 실패는 조용하다.
    private func fetchReanchorLanes(_ leg: TransitGuideLeg, gen: Int) async {
        guard let arsId = leg.boardStop?.arsId, let boardId = leg.boardStop?.localId,
              let alightId = leg.alightStop?.localId, let routeId = leg.routeId else { return }
        let session = sessionToken
        do {
            let env = try await trackService.seoulLanes(
                arsId: arsId, boardId: boardId, alightId: alightId, routeId: routeId,
                lang: AppLanguage.dataLocale)
            guard sessionToken == session, let reanchor, reanchor.gen == gen,
                  let state, state.phase == .waiting, state.legIndex == reanchor.legIndex,
                  let current = currentLeg, current.lanesPending, current.boardStop == leg.boardStop,
                  env.status == "ok", let routes = env.routes else { return }
            let lanes = transitLanesWithRoutes(current, routes: routes)
            // 확인된 다른 노선 0 ∧ 미확인 있음(예산 소진·경유 조회 실패)은 「단일 노선 확정」이 아니다 — 「노선 모름」을 남긴다.
            if lanes == nil && (env.unverified ?? 0) > 0 { return }
            replaceCurrentLeg(transitLegWithLanes(current, lanes: lanes))
            if lanes != nil { restartPollLoop(immediate: true) }
        } catch {
            // 네트워크·502 — 조용히(`lanesPending` 유지).
        }
    }

    func changeBoarding() {
        dispatch(.changeBoarding)
        // §13.1: 소실 항목 3분 버퍼(retained)는 비우지 않는다 — 잘못 잠근 채 이동한
        // 뒤 돌아온 목록에서 원래 열차가 사라지던 경로. 스냅숏만 비우고 즉폴이 재구성.
        waitingLive = []
        waitingDeparted = []
        waitingReason = nil
        restartPollLoop(immediate: true)
    }

    /// 탑승 변경 취소(§13.1) — 직전 잠금·국면으로 복귀(머신이 previousLock·previousPhase
    /// 소유). ⚠ `board(previousLock)`으로 돌리면 식별자 잠금은 boarding으로 가서 이미
    /// 탄 사용자가 승차 정류소 폴링으로 되돌아간다(설계 리뷰 M5) — 전용 입력이 정본.
    func cancelChangeBoarding() {
        guard let state, state.phase == .waiting, let previous = state.previousLock else { return }
        // 정류장 재기준(E76 후속 ⓔ)을 취소하면 [탑승 변경] 직전 leg(원래 정류장·집합)로 되돌린 뒤 노선을 맞춘다.
        let origin = reanchor
        reanchor = nil
        if let origin, origin.legIndex == state.legIndex {
            replaceCurrentLeg(origin.snapshot)
            retained = [:]
        }
        if previous.mode == .seoulBus, let leg = currentLeg,
           let lane = leg.lanes?.first(where: { $0.key == previous.routeId }) {
            replaceCurrentLeg(transitLegWithLane(leg, lane: lane))
        }
        dispatch(.restoreBoarding)
        restartPollLoop(immediate: true)
    }

    /// "이미 탔어요"(§13.2) — 식별자 없는 근사 잠금(tagoBus 계약 동형).
    ///
    /// `express`는 급행 확인 프롬프트(spec 2026-09-02 §6, 위원장 판정 — 급행 집합이 있는 노선에서만 시트가
    /// 묻는다)의 답. true면 하차역 정차를 판정해 통과 급행이면 잠그지 않고 차단 문장(결정적 문장 재사용)을
    /// 남기고, 정차하면 급행 선언 잠금(상시 문장 근거 — 하차역 목록의 급행 우선 매칭은 2026-09-11 비관측 잠금으로
    /// 은퇴). 프롬프트가 없는 노선은 nil로 종전 그대로.
    func boardAlready(express: Bool? = nil) {
        guard let leg = currentLeg, let trackMode = leg.trackMode, trackMode != .tagoBus else {
            return
        }
        if express == true, transitDeclaredExpressVerdict(leg: leg) == .skips {
            let note = TransitGuideTextRenderer.render(
                transitExpressSkipsAlightLine(isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: false)))
            expressBlockedNote = note
            transitGuideLog("boardAlready rejected express skips alight")
            // 통지는 시트의 착지가 대신한다(문장 행 착지 = 답). 착지 실패 폴백만 `announceLandingFallback`(전 대상 공용, A35).
            return
        }
        expressBlockedNote = nil
        let direction = leg.wayCode == 1 ? "상행" : leg.wayCode == 2 ? "하행" : ""
        dispatch(.board(TransitLock(
            mode: trackMode,
            routeId: leg.routeId ?? subwayIdForOdsayLine(leg.lineName) ?? "",
            direction: direction,
            vehicleId: "",
            express: express == true ? true : nil
        )))
        restartPollLoop(immediate: true)
    }

    /// 급행 확인에서 잠금을 거절한 뒤 남는 상시 문장("이 급행은 {하차역}에 서지 않습니다", §6).
    /// 국면 전이(잠금·전진·탑승 변경)·경로 교체·세션 종료가 지운다.
    private(set) var expressBlockedNote: String?

    /// 거절 문장 행 착지가 실패했을 때만(List 컬링) 부르는 폴백 — 활성화 응답이 침묵으로 끝나지 않게 `.high`.
    /// 착지가 성공하면 착지 낭독이 답이라 부르지 않는다(같은 문장 이중 낭독 금지, a11y 감사 2026-09-02).
    /// 착지 실패 폴백(A35 spec §4.1): 시트가 대상에 커서를 앉히지 못했을 때 **그 자리에서 낭독됐을 라벨**을
    /// 즉시 `.high`로 통지한다(헌장 §5 — 착지 못 하면 통지가 유일한 증거). 종전 `announceExpressBlockedFallback`
    /// (급행 거절 문장 한 곳)을 전 대상으로 일반화한 창구. 빈 문장은 내지 않는다.
    func announceLandingFallback(_ text: String) {
        guard !text.isEmpty else { return }
        announceNow(text, highPriority: true)
    }

    /// 새로고침(§13.2) — 즉폴 + 결과를 직접 응답으로 통지(자동 폴 무낭독의 예외).
    func refreshWaiting() {
        guard state?.phase == .waiting else { return }
        if pendingRecovery != nil { invalidateRecovery() }  // 남겨 두면 아래 즉폴이 막혀 새로고침이 말없이 끝난다(E97 D7)
        touchUserAction()
        refreshAnnounce = true
        restartPollLoop(immediate: true)
    }

    // MARK: - 잘못 내림 복구 「여기서 다시 길찾기」(E78 spec 2026-11-07 §3·§5·§8)

    /// 진행 중인 복구 — 이 슬롯이 있는 동안 옛 세션은 조용하다(폴·버스 하차 위치 통지 정지, §5-1). `pendingAltRoutes`·
    /// `pendingDestChange`와 공유하지 않는다(서로 덮거나 지연 취소가 다른 요청을 지우지 않게, E15-1 §5.2와 같은 근거).
    struct PendingRecovery: Equatable {
        /// 역 고르기(지하철 — 목록·검색 포함) → 조회 중. 버스는 곧장 조회 중이다. 하차 역을 지정한 복합 경로는 그 앞에 목적지부터
        /// 묻는다(E97 D7).
        enum Phase: Equatable { case pickGoal, pickStation, loading }
        let token: Int
        /// 누른 시점의 경로 세대(커밋 가드 ③) — 그 사이 목적지 바꾸기·다른 경로 전환이 커밋되면 다르다.
        let routeGen: Int
        var phase: Phase
        /// 어디까지 다시 찾는가. 목적지를 묻는 동안(`pickGoal`)에는 읽지 않는다.
        let goal: RecoveryGoal
    }
    /// 다시 찾을 경로의 끝(E97 D7). 하차 역을 지정한 복합 경로만 둘이 다르다.
    enum RecoveryGoal: Equatable { case transitEnd, finalDest }
    /// 슬롯이 끝난 뒤 버튼 아래에 남는 결과 한 줄(§3.3 3-state). 채택이면 nil — 착지는 국면 전이가 맡는다.
    enum RecoveryOutcome: Equatable {
        /// 버스 구간 새 측위 실패 — 「다시 시도」.
        case noLocation
        /// 조회 실패(502·네트워크) — 「다시 시도」.
        case fetchFailed
        /// 조회 0건(출·도착 700m 안 포함) — 「목적지까지 걸어가기」.
        case noRoute
        /// 경로는 있으나 안내 가능 후보 0(§8-2) — 「목적지까지 걸어가기」.
        case noGuidable
    }
    private(set) var pendingRecovery: PendingRecovery?
    /// 시한이 역 질문을 거둔 순번 — 시트가 이 변화로 열린 역 검색 시트를 닫고 상태 문장으로 착지한다(누른 버튼 없이 질문이 사라진다).
    private(set) var recoveryWithdrawnSeq = 0
    private(set) var recoveryOutcome: RecoveryOutcome?
    private var recoveryToken = 0
    /// 지하철 구간에서 고른 역 좌표 — 조회 실패의 「다시 시도」가 같은 역으로 다시 조회한다. 버스는 매번 새 측위라 nil.
    private var recoveryRetryOrigin: (lat: Double, lng: Double)?
    /// 결과 행이 말하는 조회의 목적지 — 「다시 시도」와 「목적지까지 걸어가기」가 이어 쓴다. `recoveryOutcome`이 있을 때만 읽는다.
    private var recoveryGoal: RecoveryGoal = .transitEnd
    /// 경로 세대 — 세션 시작·경로 교체마다 오른다(복구 커밋 가드의 "누른 시점의 경로 그대로" 축).
    private(set) var routeGen = 0

    /// 「여기서 다시 길찾기」를 세우는가(Kit 판정). 안내 전체의 문맥이 있으면(E97, 실험 구성) 복합 경로와 한 번이라도 탄 뒤의 대기
    /// 화면까지, 없으면 승차 중·도착 뒤이고 여정 단계 밖일 때만이다.
    var recoveryOffered: Bool {
        guard let state else { return false }
        let untrackable = state.signal == .untrackable
        if let trip = GuideSession.shared.trip {
            return guideRecoveryOffered(phase: state.phase, untrackable: untrackable, hasRidden: trip.lastRide != nil)
        }
        return transitRecoveryOffered(
            phase: state.phase, untrackable: untrackable, inJourney: GuideSession.shared.journey != nil)
    }

    /// 출발점을 찾을 구간(E97 D7) — 대기·승차 확인 중이면 지금 구간은 아직 타지 않았으므로 마지막으로 탄 구간이다. 수단(측위냐 역
    /// 질문이냐)과 역 목록이 여기서 나온다.
    var recoveryLeg: TransitGuideLeg? {
        guard let state else { return nil }
        if let trip = GuideSession.shared.trip,
           guideRecoveryUsesLastRide(phase: state.phase, untrackable: state.signal == .untrackable) {
            return trip.lastRide
        }
        return currentLeg
    }

    /// 어디까지 다시 찾을지 먼저 묻는가. 하차 역을 지정하지 않은 복합 경로는 대중교통의 끝이 목적지라 묻지 않는다.
    private var asksRecoveryGoal: Bool { GuideSession.shared.trip?.alightDesignated == true }

    private func recoveryEnd(_ goal: RecoveryGoal) -> GuideTrip.Place? {
        switch goal {
        case .transitEnd: dest.map { GuideTrip.Place(label: destinationLabel, roman: destinationRoman, dest: $0) }
        case .finalDest: GuideSession.shared.trip?.finalDest
        }
    }

    /// 결과 행의 「목적지까지 걸어가기」를 세우는가. 하차 역까지 찾던 복합 경로에서는 걸어갈 곳이 목적지가 아니고, 뒤쪽 구간은 구간 보기로
    /// 바로 시작할 수 있다.
    var recoveryWalkOffered: Bool { !(asksRecoveryGoal && recoveryGoal == .transitEnd) }
    /// 그 버튼이 복합 경로를 풀고 최종 목적지로 걷는가.
    var recoveryWalksToFinalDest: Bool { recoveryOutcome != nil && recoveryGoal == .finalDest }
    /// 내린 뒤 걸어갈 곳.
    var walkHandoffEnd: GuideTrip.Place? { recoveryEnd(recoveryWalksToFinalDest ? .finalDest : .transitEnd) }

    /// 버튼. 버스는 곧장 새 측위·조회, 지하철은 역부터 묻는다(Q3). 조회 중 다시 누르면 같은 문장만 다시 말한다(E74 규칙).
    func beginRecovery() {
        startRecovery(announcesLoading: true, goal: nil)
    }

    /// 「어디까지 다시 찾을까요?」의 답(E97 D7). 그 버튼이 사라지므로 응답은 통지가 아니라 다음 질문이나 조회 중 행의 착지다.
    func recoverTo(_ goal: RecoveryGoal) {
        guard pendingRecovery?.phase == .pickGoal else { return }
        pendingRecovery = nil
        startRecovery(announcesLoading: false, goal: goal)
    }

    /// `announcesLoading`: 버스 갈래의 조회 중 `.high` 통지를 낼까 — 버튼이 그대로 남는 첫 누름은 통지가 유일한 응답이고,
    /// 「다시 시도」는 그 행이 사라져 시트가 조회 중 행으로 착지하므로 통지를 겹치지 않는다(헌장 §5, 접근성 감사 M1). 기본값 없음.
    /// `goal`: 이미 고른 목적지. nil이면 아직 묻지 않았다 — 물어야 하는 경로면 질문부터 세운다(E97 D7).
    private func startRecovery(announcesLoading: Bool, goal: RecoveryGoal?) {
        guard let leg = recoveryLeg, recoveryOffered else { return }
        if let pending = pendingRecovery {
            if pending.phase == .loading {
                announceNow(appLocalized("ios.transitGuide.destChangeLoading"), highPriority: true)
            }
            return
        }
        // 유휴 재개 문장(「안내를 재개합니다. {옛 상태}」)은 내지 않는다 — 옛 안내를 틀렸다고 선언한 자리다. 슬롯이 끝나면
        // 폴이 주기 0·유휴 게이트를 지나 다시 선다(§8-4).
        noteUserAction()
        idlePaused = false
        reboardPickerActive = false
        if aboardStep == .pickStation { aboardStep = nil }  // 「이미 탔어요」의 역 질문과 함께 뜨지 않게(E97 D7)
        recoveryOutcome = nil
        recoveryRetryOrigin = nil
        recoveryToken += 1
        // 걸어 둔 자동 넘김(E97 D4)도 여기서 거둔다. 넘김의 주기 확인에 맡기면 조회가 그 사이에 실패로 끝난 때 놓쳐, 결과 행이 구간 이동에
        // 지워진다.
        GuideSession.shared.transitLeftArrival()
        quietForRecovery()
        updateKeepAlive()  // 유휴 정지 중 누름이면 꺼져 있던 스트림을 다시 켠다(코드 리뷰 NIT-2)
        guard let goal = goal ?? (asksRecoveryGoal ? nil : .transitEnd) else {
            transitGuideLog("recovery askGoal leg=\(state?.legIndex ?? -1)")
            pendingRecovery = PendingRecovery(
                token: recoveryToken, routeGen: routeGen, phase: .pickGoal, goal: .transitEnd)
            scheduleRecoveryPickTimeout(token: recoveryToken)
            return
        }
        let origin = transitRecoveryOrigin(leg)
        transitGuideLog("recovery begin phase=\(state?.phase.rawValue ?? "-") leg=\(state?.legIndex ?? -1) origin=\(origin)")
        switch origin {
        case .askStation:
            pendingRecovery = PendingRecovery(
                token: recoveryToken, routeGen: routeGen, phase: .pickStation, goal: goal)
            scheduleRecoveryPickTimeout(token: recoveryToken)
        case .deviceFix:
            pendingRecovery = PendingRecovery(token: recoveryToken, routeGen: routeGen, phase: .loading, goal: goal)
            // 버튼이 그대로 남아 커서가 움직이지 않는다 — 통지가 유일한 응답이다(.high).
            if announcesLoading {
                announceNow(appLocalized("ios.transitGuide.destChangeLoading"), highPriority: true)
            }
            let token = recoveryToken
            Task { await runRecovery(token: token, origin: nil) }
        }
    }

    /// 지하철 역 고르기 응답 — 역을 물은 구간(`recoveryLeg`)의 경유역 순번.
    func recoverFrom(stationAt index: Int) {
        guard let leg = recoveryLeg, leg.viaStops.indices.contains(index) else { return }
        let stop = leg.viaStops[index]
        transitGuideLog("recovery station source=list index=\(index)")
        startRecoveryFetch(origin: (stop.lat, stop.lng))
    }

    /// 「목록에 없는 역 찾기」 검색 응답(하차역을 지나친 경우, §5-2).
    func recoverFrom(searchedStation lat: Double, lng: Double) {
        transitGuideLog("recovery station source=search")
        startRecoveryFetch(origin: (lat, lng))
    }

    private func startRecoveryFetch(origin: (lat: Double, lng: Double)) {
        guard let pending = pendingRecovery, pending.phase == .pickStation else { return }
        noteUserAction()
        pendingRecovery?.phase = .loading
        recoveryRetryOrigin = origin
        Task { await runRecovery(token: pending.token, origin: origin) }
    }

    /// 역 질문(E97 D7의 목적지 질문 포함)을 연 채 잊힌 세션의 안전망(코드 리뷰 MAJOR-1): 슬롯이 있는 동안 폴이 없어 유휴 판정(`enterIdleIfDue`, 폴 루프 안)이
    /// 돌지 않는다 — 유휴 상한이 지나도록 역을 고르지 않으면 질문을 거두고 폴을 다시 세운다. 마지막 조작이 그 누름이라 재개된 첫 폴
    /// 직전에 기존 유휴 정지(폴·keep-alive 정지, 「한동안 조작이 없어 …」)가 판정된다.
    /// 시한의 축은 누른 시각이 아니라 마지막 조작(`lastUserActionAt`, 유휴 판정과 같은 시계)이다 — 질문을 다시 보고 있는 사용자 밑에서
    /// 거두면 「틀렸다」고 선언한 옛 안내가 그대로 재개된다(재검토 MINOR-A). 닿으면 폴 재개를 거치지 않고 곧장 유휴 정지로 간다.
    /// 검색 시트(받아쓰기 억제 중)가 열려 있으면 미룬다 — 거두면 그 시트에서 고른 역이 조용히 버려진다.
    private func scheduleRecoveryPickTimeout(token: Int, after seconds: Double? = nil) {
        let limitSeconds = transitIdlePollLimitMs(legMinutes: currentLeg?.minutes) / 1000
        let wait = seconds ?? limitSeconds
        Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(wait))
            guard let self, self.isTracking, let pending = self.pendingRecovery, pending.token == token,
                  pending.phase != .loading else { return }
            let remaining = limitSeconds - (ProcessInfo.processInfo.systemUptime - self.lastUserActionAt)
            // 검색 시트 미룸은 전경에서만 — 백그라운드에선 그 시트에 입력이 일어날 수 없고, 미루면 안전망이 무기한 꺼진다(재재검토 MAJOR-B).
            if remaining > 0 || (self.outputSuppressed && self.isForeground) {
                self.scheduleRecoveryPickTimeout(token: token, after: max(remaining, 60))
                return
            }
            transitGuideLog("recovery pickTimeout")
            self.pendingRecovery = nil
            self.recoveryWithdrawnSeq += 1
            // 도착해 있었으면 자동 넘김이 다음 할 일이다(E97 D7) — 유휴 정지를 함께 하면 「멈추었습니다」 뒤에 다음 구간이 시작된다.
            if self.state?.phase == .arrived, GuideSession.shared.transitArrived() { return }
            // 주기 0 국면(확정 도착·비관측 riding)은 원래 유휴 정지가 없다 — 멈출 폴이 없으니 「안내를 멈추었습니다」는 사실이 아니다.
            // 질문만 조용히 거둔다(재재검토 MINOR-D).
            if let state = self.state, transitPollIntervalMs(state) <= 0 { return }
            if !self.enterIdleIfDue() { self.restartPollLoop(immediate: true) }
        }
    }

    /// 역·목적지 고르기 취소 — 옛 문장을 재생하지 않고 즉폴로 현재 상태를 다시 판정한다(§8-5).
    func cancelRecovery() {
        guard pendingRecovery != nil else { return }
        noteUserAction()
        transitGuideLog("recovery cancel")
        pendingRecovery = nil
        resumeAfterRecovery()
    }

    /// 결과 줄 없이 끝난 다시 길찾기에서 옛 안내로 돌아간다. 도착해 있었으면 누를 때 거둔 자동 넘김을 다시 건다(E97 D7) — 걸지 않으면
    /// 평소 저절로 넘어가던 화면이 말없이 멈춘다. 결과 줄이 선 종료(`finishRecovery`)는 그 줄이 구간 이동에 지워지므로 걸지 않는다.
    private func resumeAfterRecovery() {
        restartPollLoop(immediate: true)
        if state?.phase == .arrived { GuideSession.shared.transitArrived() }
    }

    /// 결과 행의 「다시 시도」 — 지하철은 같은 역으로, 버스는 새 측위부터(누름당 ODsay 1회).
    func retryRecovery() {
        guard recoveryOutcome == .noLocation || recoveryOutcome == .fetchFailed else { return }
        guard let origin = recoveryRetryOrigin, recoveryOffered else {
            startRecovery(announcesLoading: false, goal: recoveryGoal)
            return
        }
        noteUserAction()
        idlePaused = false
        recoveryOutcome = nil
        recoveryToken += 1
        quietForRecovery()
        updateKeepAlive()
        pendingRecovery = PendingRecovery(
            token: recoveryToken, routeGen: routeGen, phase: .loading, goal: recoveryGoal)
        // 「다시 시도」 행이 사라지고 상태 행이 조회 중으로 바뀐다 — 착지는 시트(상태 행), 통지는 내지 않는다.
        transitGuideLog("recovery retry origin=station")
        let token = recoveryToken
        Task { await runRecovery(token: token, origin: origin) }
    }

    /// 사용자 조작이 복구를 이긴다(§8-3) — 토큰을 무효화하고 슬롯·결과를 비운다. 반환 = 진행 중 슬롯이 있었는가(폴을 멈춘 채였다).
    /// 폴 재개는 호출부가 한다(대개 바로 뒤 `restartPollLoop`).
    @discardableResult
    private func invalidateRecovery() -> Bool {
        let wasPending = pendingRecovery != nil
        if wasPending { transitGuideLog("recovery invalidated") }
        recoveryToken += 1
        pendingRecovery = nil
        recoveryOutcome = nil
        recoveryRetryOrigin = nil
        return wasPending
    }

    /// 복구 진입 때 옛 세션의 자동 통지 장부를 무효화한다(§8-5) — 폴 정지, 보류 슬롯·기기 음성 칸, 복귀 상환 표식, 억제 중
    /// 버린 문장, 보류한 `neverSeen` 경고. 이미 "틀렸다"고 선언한 안내가 새 안내와 섞이지 않게.
    private func quietForRecovery() {
        pollTask?.cancel()
        pollTask = nil
        deferredAnnouncer.advanceGeneration()
        deviceSpeech.reset()
        missedAnnouncement = false
        droppedWhileSuppressed = nil
        neverSeenPending = nil
    }

    /// 출발점 → 고른 목적지 재조회 → 안내 가능한 첫 경로로 자동 채택(Q4 나). `origin`이 nil이면 새 측위(`force: true`).
    private func runRecovery(token: Int, origin: (lat: Double, lng: Double)?) async {
        guard let pending = pendingRecovery, pending.token == token, isTracking else { return }
        guard let end = recoveryEnd(pending.goal) else {
            finishRecovery(token: token, outcome: .fetchFailed)
            return
        }
        let start: (lat: Double, lng: Double)
        if let origin {
            start = origin
        } else {
            do {
                start = try await LocationService.shared.currentCoordinate(force: true)
            } catch {
                finishRecovery(token: token, outcome: .noLocation)
                return
            }
        }
        guard pendingRecovery?.token == token, isTracking else { return }
        do {
            let result = try await fetchTransitCandidates(origin: start, dest: end.dest)
            guard pendingRecovery?.token == token, isTracking else { return }
            guard let result else {
                finishRecovery(token: token, outcome: .noRoute)
                return
            }
            guard let route = transitRecoveryRoute(result) else {
                finishRecovery(token: token, outcome: .noGuidable)
                return
            }
            commitRecovery(route, token: token)
        } catch {
            finishRecovery(token: token, outcome: .fetchFailed)
        }
    }

    /// 채택 없이 끝난 자기 슬롯을 비우고 결과 행을 세운다. 폴은 주기 0·유휴 게이트를 지나 다시 선다(§8-4).
    private func finishRecovery(token: Int, outcome: RecoveryOutcome) {
        guard let pending = pendingRecovery, pending.token == token, isTracking else { return }
        pendingRecovery = nil
        recoveryGoal = pending.goal
        recoveryOutcome = outcome
        transitGuideLog("recovery outcome=\(outcome)")
        // 결과 문장의 정본은 시트의 결과 행 착지다(백그라운드면 시트가 이월해 복귀 때 착지한다). 시트가 최소화돼 있으면 콘텐츠 뷰가
        // 파괴돼 착지가 없다 — 같은 문장을 자동 통지 창구로 낸다(백그라운드는 E53 채널 술어가 기기 음성/버림을 가르고, 버리면 복귀 때
        // 현재 상태를 말한다 — 결과 행은 시트를 다시 열면 그대로 있다). 시트가 떠 있을 때 둘 다 내면 착지 낭독과 겹친다.
        // ⚠ 모델이 최소화를 읽는 유일한 자리(코디네이터 머리 주석의 예외, 코드 리뷰 MINOR-2·재검토 MINOR-C).
        if GuideSession.shared.isMinimized, let text = recoveryOutcomeText(outcome) {
            announce(text, highPriority: true, speechClass: .actionable)
        }
        // 문장이 나가는 조건 = 진동 조건(결과 행 착지가 문장이다).
        switch outcome {
        case .noLocation, .fetchFailed: ResultHaptic.fire(.failure)
        case .noRoute, .noGuidable: ResultHaptic.fire(.attention)
        }
        restartPollLoop(immediate: true)
    }

    /// 커밋(§3.3·§8-1): ① 토큰 최신 ② 추적 중 ③ 누른 시점의 경로 세대 그대로일 때만. 국면 세대·구간 번호 변화로는 버리지 않는다 —
    /// 누름 자체가 "옛 세션의 위치 판단이 틀렸다"는 선언이다. 새 경로의 첫 승차 지점이 걸어가야 하는 곳이면 승차 전 도보부터(§5-5).
    private func commitRecovery(_ route: TransitRoute, token: Int) {
        guard let pending = pendingRecovery, pending.token == token, isTracking,
              pending.routeGen == routeGen, let end = recoveryEnd(pending.goal),
              let guideRoute = buildTransitGuideRoute(route) else {
            // 실질 도달 불가(경쟁 커밋은 `invalidateRecovery`가 토큰부터 무효화한다)지만, 닿으면 조회 중 행이 말없이 사라지지 않게
            // 결과로 수렴한다(접근성 감사 N4). 변환 실패는 조회 실패가 아니라 안내 불가다(「다시 시도」가 같은 결과를 다시 받는다).
            transitGuideLog("recovery dropped reason=guard")
            finishRecovery(token: token, outcome: buildTransitGuideRoute(route) == nil ? .noGuidable : .fetchFailed)
            return
        }
        // 슬롯을 먼저 비운다 — 경로 교체가 부르는 폴 재개가 복구 게이트에 막히지 않게.
        pendingRecovery = nil
        recoveryRetryOrigin = nil
        // 최종 목적지까지면 복합 경로를 푼다(E97 D7) — 하차 역까지면 훅과 뒤쪽 구간(출구 도보·자동차)이 그대로 남아 대중교통 단계만 바뀐다.
        if pending.goal == .finalDest { GuideSession.shared.leaveJourney() }
        if let target = transitPrewalkTarget(guideRoute) {
            // 대중교통보다 도보가 먼저 세션을 갖는다(§8-1): 이 모델은 인계에서 정지음 없이 끝나고, 걸어서 닿으면 새 경로 0번 구간
            // 대기부터 다시 연다(`startAfterPrewalk`). 대기 착지·시작 통지를 먼저 내지 않는다.
            transitGuideLog("recovery adopted route=\(route.routeKey) prewalk=1 minutes=\(target.minutes)")
            // 경로가 바뀌었다 — 옛 승차 전 도보가 남긴 실패 줄의 재시작은 옛 경로를 잇는다(A68 판정 2, `changeRoute`와 같은 자리).
            GuideSession.shared.transitPassedPrewalk()
            ResultHaptic.fire(.success)
            GuideSession.shared.tripRouteReplaced(guideRoute, transitEnd: end)
            GuideSession.shared.transitTransferWalk(TransitTransferWalkHandoff(
                route: guideRoute, legIndex: 0, target: target, destinationLabel: end.label,
                destinationRoman: end.roman, dest: end.dest, accessible: accessible,
                lead: appLocalized("ios.transitGuide.routeSwitched")))
            return
        }
        let phaseBefore = state?.phase
        guard changeRoute(transitRoute: route, destinationLabel: end.label,
                          destinationRoman: end.roman, dest: end.dest,
                          announcement: .routeSwitched) else {
            recoveryGoal = pending.goal
            recoveryOutcome = .noGuidable
            ResultHaptic.fire(.attention)
            restartPollLoop(immediate: true)
            return
        }
        transitGuideLog("recovery adopted route=\(route.routeKey) prewalk=0")
        // 추적 불가 구간(대기 국면 고정)에서 채택하면 waiting → waiting이라 `changeRoute`가 순번을 올리지 않는다 — 그런데 버튼·조회 중
        // 행이 사라지고(새 경로는 추적 가능) 착지를 세운 핸들러도 없다(비동기 조회의 끝). 전이 착지(대기 라벨)를 여기서 소유한다(재검토 4차 MAJOR-K).
        if state?.phase == phaseBefore { userTransitionSeq += 1 }
        ResultHaptic.fire(.success)
    }

    /// 결과 행 문장 — 시트 `recoveryStatusText`와 같은 키(최소화 중 통지용).
    private func recoveryOutcomeText(_ outcome: RecoveryOutcome) -> String? {
        switch outcome {
        case .noLocation: appLocalized("ios.transitGuide.recoveryNoLocation")
        case .fetchFailed: appLocalized("ios.transitGuide.destChangeError")
        case .noRoute: appLocalized("ios.transitGuide.recoveryNoRoute")
        case .noGuidable: appLocalized("ios.transitGuide.recoveryNoGuidable")
        }
    }

    /// 복구 중 복귀 낭독의 문장 — 옛 안내 상태가 아니라 복구 상태만 말한다(§8-5).
    private func recoveryStatusText(_ pending: PendingRecovery) -> String {
        switch pending.phase {
        case .pickGoal: appLocalized("transitGuide.recoveryAskGoal")
        case .pickStation: appLocalized("transitGuide.reboardStationPrompt")
        case .loading: appLocalized("ios.transitGuide.destChangeLoading")
        }
    }

    // MARK: - 목적지 전환(스펙 2026-08-12 §4)

    /// 1단(목적지 선택): 아직 아무것도 확정하지 않는다 — 사이드 채널로 현재 위치 →
    /// 새 목적지 대중교통 경로를 조회해 후보 목록만 준비한다(폼·세션 불변).
    func prepareDestinationChange(dest: BeaconDest, label: String, labelRoman: String?) {
        guard isTracking else { return }
        if invalidateRecovery() { resumeAfterRecovery() }
        destChangeToken += 1
        let token = destChangeToken
        pendingDestChange = PendingDestChange(
            dest: dest, label: label, labelRoman: labelRoman, phase: .loading, fetchedAt: nil)
        Task { await fetchDestChangeCandidates(token: token) }
    }

    private func fetchDestChangeCandidates(token: Int) async {
        guard let pending = pendingDestChange else { return }
        do {
            let origin = try await LocationService.shared.currentCoordinate()
            guard token == destChangeToken, isTracking else { return }
            let result = try await fetchTransitCandidates(origin: origin, dest: pending.dest)
            guard token == destChangeToken, isTracking else { return }
            if let result {
                pendingDestChange?.phase = .loaded(result)
                pendingDestChange?.fetchedAt = Date()
            } else {
                pendingDestChange?.phase = .empty  // 3-state: 경로 없음 ≠ 조회 실패
            }
        } catch {
            guard token == destChangeToken, isTracking else { return }
            pendingDestChange?.phase = .failed
        }
    }

    /// 후보 조회 공용(목적지 전환·조망 대안). includeStops: 안내용 승차·하차 정류소
    /// 데이터원(§4.1 — 브리핑 조회 동형).
    private func fetchTransitCandidates(
        origin: (lat: Double, lng: Double), dest: BeaconDest
    ) async throws -> TransitRouteResult? {
        try await routeService.transit(
            originLat: origin.lat, originLng: origin.lng,
            destLat: dest.lat, destLng: dest.lng,
            includeStops: true, lang: AppLanguage.dataLocale)
    }

    // MARK: 조망 "다른 경로" (E15-1 spec §5)

    /// 조망에서 "다른 경로 보기"(또는 실패 행의 "{승차역} 기준으로 조회"). 반환 토큰은
    /// 호출부(하위 시트)가 취소·커밋에 되돌려준다 — 자기 요청만 건드리게.
    @discardableResult
    func prepareAltRoutes(declaredBoardStop: Bool) -> Int? {
        guard let state, isTracking else { return nil }
        if invalidateRecovery() { resumeAfterRecovery() }
        altRoutesToken += 1
        let token = altRoutesToken
        pendingAltRoutes = PendingAltRoutes(
            token: token, phaseGen: state.phaseGen, legIndex: state.legIndex,
            origin: nil, phase: .loading, fetchedAt: nil)
        Task { await fetchAltRoutes(token: token, declaredBoardStop: declaredBoardStop) }
        return token
    }

    /// 출발점 정책(§5.3): GPS → 신선한 추적 관측의 현재역 좌표 → 실패(.noLocation).
    /// 승차역은 앱이 추정하지 않고 사용자 선언(`declaredBoardStop`)일 때만 쓴다 —
    /// 승차 전은 도보 중일 수 있어 "지금 여기"를 찍지 않는 §3 규칙 3의 조회판.
    private func resolveAltOrigin(declaredBoardStop: Bool) async -> (origin: (lat: Double, lng: Double), evidence: PendingAltRoutes.OriginEvidence)? {
        guard let leg = currentLeg else { return nil }
        if declaredBoardStop, let stop = leg.boardStop,
           let phase = state?.phase, phase == .waiting || phase == .boarding {
            return ((stop.lat, stop.lng), .boardStopDeclared)
        }
        if let fix = try? await LocationService.shared.currentCoordinate() {
            return ((fix.lat, fix.lng), .gps)
        }
        if let here = overview?.here, case let .station(idx) = here, leg.viaStops.indices.contains(idx) {
            let stop = leg.viaStops[idx]
            return ((stop.lat, stop.lng), .station(stopIndex: idx))
        }
        return nil
    }

    private func fetchAltRoutes(token: Int, declaredBoardStop: Bool) async {
        guard let dest else {
            // 세션 불변식(비옵셔널 시작 인자)이라 도달하지 않지만, 조용한 loading 방치 금지.
            if token == altRoutesToken { pendingAltRoutes?.phase = .failed(.fetch) }
            return
        }
        guard let resolved = await resolveAltOrigin(declaredBoardStop: declaredBoardStop) else {
            guard token == altRoutesToken, isTracking else { return }
            pendingAltRoutes?.phase = .failed(.noLocation)
            ResultHaptic.fire(.failure)
            return
        }
        guard token == altRoutesToken, isTracking else { return }
        pendingAltRoutes?.origin = resolved.evidence
        do {
            let result = try await fetchTransitCandidates(origin: resolved.origin, dest: dest)
            guard token == altRoutesToken, isTracking else { return }
            // 결과 진동(E30 확장): 시트가 착지로만 알리는 전이라 진동이 결과 종류를 먼저 말한다.
            if let result {
                pendingAltRoutes?.phase = .loaded(result)
                pendingAltRoutes?.fetchedAt = Date()
                ResultHaptic.fire(.success)
            } else {
                pendingAltRoutes?.phase = .empty
                ResultHaptic.fire(.attention)
            }
        } catch {
            guard token == altRoutesToken, isTracking else { return }
            pendingAltRoutes?.phase = .failed(.fetch)
            ResultHaptic.fire(.failure)
        }
    }

    /// 캡처한 토큰이 현재 슬롯과 같을 때만 폐기 — 지연된 dismiss가 새 요청을 지우지 않게.
    func cancelAltRoutes(token: Int) {
        guard pendingAltRoutes?.token == token else { return }
        altRoutesToken += 1
        pendingAltRoutes = nil
    }

    /// 전환(§5.4). 주 가드는 **근거 변화**(국면 세대·구간·앵커역), 시간(120초)은 보조.
    /// 둘 중 하나라도 걸리면 같은 근거 정책으로 재조회(`.refetching`).
    func commitAltRoute(_ route: TransitRoute, token: Int) -> AltRouteCommit {
        guard isTracking, let state else { return .sessionEnded }
        guard let pending = pendingAltRoutes, pending.token == token,
              case .loaded = pending.phase else { return .sessionEnded }
        let hereNow: Int? = if let here = overview?.here, case let .station(idx) = here { idx } else { nil }
        let evidenceChanged: Bool = switch pending.origin {
        case .station(let idx): hereNow != idx
        case .gps, .boardStopDeclared, nil: false
        }
        let stale = pending.fetchedAt.map { Date().timeIntervalSince($0) > Self.destChangeStaleSeconds } ?? true
        if pending.phaseGen != state.phaseGen || pending.legIndex != state.legIndex || evidenceChanged || stale {
            let declared = pending.origin == .boardStopDeclared
            // 재조회 사유는 이 통지가 유일한 전달 경로(활성화한 버튼이 사라진다, 헌장 §6).
            // 사유가 넷(근거 변화·국면·구간·시간)이라 "위치가 바뀌어"가 거짓일 수 있다 — 중립 문구(감사 M1).
            announceNow(appLocalized("ios.transitGuide.altRefetching"), highPriority: true)
            altRoutesToken += 1
            let next = altRoutesToken
            pendingAltRoutes = PendingAltRoutes(
                token: next, phaseGen: state.phaseGen, legIndex: state.legIndex,
                origin: nil, phase: .loading, fetchedAt: nil)
            Task { await fetchAltRoutes(token: next, declaredBoardStop: declared) }
            return .refetching
        }
        guard let dest else { return .sessionEnded }
        guard changeRoute(transitRoute: route, destinationLabel: destinationLabel,
                          destinationRoman: destinationRoman, dest: dest,
                          announcement: .routeSwitched) else { return .invalidCandidate }
        altRoutesToken += 1
        pendingAltRoutes = nil
        return .committed
    }

    /// 2단(후보 선택) = 확정(§4.1·§4.3). false = 확정 불발(세션 사망·stale 재조회) —
    /// 호출부는 폼 동기화를 하지 않는다.
    func commitDestinationChange(_ route: TransitRoute) -> Bool {
        guard isTracking, let pending = pendingDestChange,
              case .loaded = pending.phase else { return false }
        // stale 후보 가드(§4.2): 조회 후 문턱 경과면 그 후보로 확정하지 않고 재조회 —
        // 이동 중 지나친 정류장을 첫 승차 지점으로 확정하는 경로 차단.
        if let fetchedAt = pending.fetchedAt,
           Date().timeIntervalSince(fetchedAt) > Self.destChangeStaleSeconds {
            destChangeToken += 1
            let token = destChangeToken
            pendingDestChange?.phase = .loading
            pendingDestChange?.fetchedAt = nil
            // .high(리뷰 MINOR): 활성화한 후보 버튼이 사라지고 로딩 행 착지 낭독이
            // 뒤따른다 — 재조회 사유는 이 통지가 유일한 전달 경로다(헌장 §6).
            announceNow(appLocalized("ios.transitGuide.destChangeRefetched"), highPriority: true)
            Task { await fetchDestChangeCandidates(token: token) }
            return false
        }
        guard changeRoute(transitRoute: route, destinationLabel: pending.label,
                          destinationRoman: pending.labelRoman, dest: pending.dest,
                          announcement: .destinationChanged) else { return false }
        pendingDestChange = nil
        return true
    }

    /// 취소 = 전체 무효(§4.1): 세션·폼·최근 목록 모두 옛 목적지 그대로.
    func cancelDestinationChange() {
        destChangeToken += 1
        pendingDestChange = nil
    }

    /// 세션 연속 경로 교체(§4.3). pollTask 취소가 곧 세대 경계다 — 루프의
    /// `Task.isCancelled`·`self.state` 재조회 가드가 옛 응답 커밋을 이미 막는다
    /// (별도 세대 카운터 불요, 스펙 "최소 보강"). `state`는 이 동기 함수 안에서만
    /// 갈아끼워 nil을 스치지 않는다(시트 presentation이 `state != nil`에 묶여 있다).
    /// 전환 통지의 종류 — 커밋 검증을 통과한 시점에 값으로 넘긴다(전역 pending을
    /// 되읽지 않는다, 설계 리뷰 A7).
    enum RouteChangeAnnouncement { case destinationChanged, routeSwitched }

    private func changeRoute(
        transitRoute: TransitRoute, destinationLabel: String, destinationRoman: String?, dest: BeaconDest,
        announcement: RouteChangeAnnouncement
    ) -> Bool {
        guard let guideRoute = buildTransitGuideRoute(transitRoute) else { return false }
        invalidateRecovery()  // 경쟁 커밋(목적지 바꾸기·다른 경로 전환)이 복구를 이긴다 — 폴은 아래 `restartPollLoop`가 다시 세운다(§8-4)
        routeGen += 1
        // 경로·목적지가 바뀌었다 — 승차 전 도보가 남긴 실패 줄의 재시작은 옛 경로·옛 목적지를 잇는다(A68 판정 2).
        GuideSession.shared.transitPassedPrewalk()
        GuideSession.shared.tripRouteReplaced(
            guideRoute, transitEnd: GuideTrip.Place(label: destinationLabel, roman: destinationRoman, dest: dest))
        touchUserAction()  // 목적지 변경·경로 교체는 사용자 조작(유휴 정지 축 — 없으면 유휴 뒤 이 경로가 폴을 못 되살린다)
        pollTask?.cancel()
        pollTask = nil
        pendingWalkHandoff = nil  // 옛 목적지의 핸드오프 제안 무효
        resetArrivalPrompt()
        aboardStep = nil  // 새 경로의 대기 국면은 처음부터
        aboardDirection = nil  // 옛 경로에서 고른 방향은 새 경로에 닿지 않는다
        aboardStartLandingPending = false
        boardingManualAvailable = false
        // 같은 목적지의 경로 전환이면 메뉴 쪽 목적지 후보는 낡았다(출발점이 바뀌었다).
        destChangeToken += 1
        pendingDestChange = nil
        self.route = guideRoute
        self.destinationLabel = destinationLabel
        self.destinationRoman = destinationRoman
        self.dest = dest
        seq = 0
        retained = [:]
        tagoResolved = [:]
        tagoUnsupported = []
        waitingLive = []
        waitingDeparted = []
        waitingReason = nil
        refreshAnnounce = false
        expressBlockedNote = nil  // 옛 경로의 하차역 이름이 든 문장(코드 리뷰 #4)
        ridingPosition = nil  // 새 경로는 phaseGen 0부터 — 옛 결박이 되살아나지 않게(E35)
        clearBusStop()  // 같은 이유(E48)
        busAlightNotice = nil  // 새 경로의 구간 번호는 옛 경로와 무관하다(A69)
        neverSeenPending = nil
        toneState = .initial
        lastPollStartAt = nil
        plannedIntervalMs = nil
        deferredAnnouncer.advanceGeneration()
        deviceSpeech.reset()
        let previousPhase = state?.phase
        sessionStartLeg = 0  // 새 경로는 0번 구간부터다 — 환승 도보 뒤 재개 세션의 시작 구간이 남으면 "탔다"를 놓친다(E73 D8)
        state = initTransitGuide(route: guideRoute, now: nowMs())
        // 경로 전환도 사용자 입력(후보 버튼이 사라진다, A47) — dispatch 밖이라 여기서 순번을 올린다. 국면이 그대로(대기 →
        // 대기)면 올리지 않는다: 그때 착지는 누른 버튼의 핸들러가 이미 세웠다(상태 문장).
        if state?.phase != previousPhase { userTransitionSeq += 1 }
        let first = guideRoute.legs[0]
        // 목적지가 같은 경로 전환에 "목적지가 바뀌었다"를 말하면 거짓이다 — 종류별 첫 문장.
        let lead = switch announcement {
        case .destinationChanged:
            spokenDestinationName.map { appLocalized("ios.guide.destChanged", $0) }
                ?? appLocalized("ios.guide.destChangedNoName")
        case .routeSwitched: appLocalized("ios.transitGuide.routeSwitched")
        }
        var parts = [
            lead,
            appLocalized("transitGuide.started", guideRoute.legs.count),
            waitContextText(first, isCurrentLeg: true),
        ] + [quickBoardLine(first)].compactMap { $0 }  // E95 ① — 새 경로의 시작 통지도 같다
        if first.trackMode == nil { parts.append(appLocalized("transitGuide.untrackable")) }
        // 활성화 응답(후보 버튼이 사라지는 전이) — .high(헌장 §6).
        announceNow(parts.joined(separator: " "), highPriority: true)
        restartPollLoop(immediate: true)
        return true
    }

    /// 상시 표시 조립기(§12.3) — 완성 문장 파트를 공백으로 연결하는
    /// 단일 헬퍼. 종전엔 시트가 쉼표 조립(joinText)을 따로 해 "기준., " 이중
    /// 구두점과 stationCountAbout·lastUpdated 누락 드리프트가 났었다(피드백 #9).
    /// `now`(ms)는 위치 보존 창을 판정할 시각이다 — 화면은 `positionClock`(기본값 없음).
    func statusLineText(state: TransitGuideState, leg: TransitGuideLeg, now: Double) -> String {
        let boarding = state.phase == .boarding
        let riding = state.phase == .riding
        let arrived = state.phase == .arrived
        // 비관측 잠금(A34 ①): 어느 열차인지 모르는 상태라 잔여·도착 문장·신선도를 내지 않는다.
        let unobserved = state.lock.map(transitLockIsUnobserved) ?? false
        // 도착 조각을 낼 수 있는 국면 — 도착 뒤의 접근 정보는 낡은 값이라 `arrived`는 제외한다(E39).
        let live = (boarding || riding) && !unobserved
        var parts: [String] = switch state.phase {
        // E95 ①: 대기 국면은 탈 칸을 대기 문맥 뒤에 싣는다(승차 대기·승차 중은 하차 준비 줄이 같은 문을 말한다).
        case .waiting: [waitContextText(leg, isCurrentLeg: true)] + [quickBoardLine(leg)].compactMap { $0 }
        case .boarding: [boardingContextText(leg)]
        default: [contextText(leg, lock: state.lock)]
        }
        // 잔여 + 도착 서술을 한 줄 두 조각으로(E39) — 렌더가 쉼표로 이어 한 문장이 된다.
        let message = live ? state.lastMessage.flatMap { m -> TransitLabel? in
            m.isEmpty ? nil : transitMessageLabel(m, state.lastMessageEn)
        } : nil
        let arrival = live
            ? TransitGuideTextRenderer.render(transitArrivalStatusLine(
                isEn: transitGuideIsEn,
                leg: displayLeg(leg, useOverride: boarding),
                message: message, arrivalCode: state.lastArrivalCode,
                remaining: state.remaining, phase: boarding ? .boarding : .riding))
            : ""
        // 신호 문구(E39 위원장 판정): 대기 국면의 `notYetVisible`은 그 국면 내내 고정이라 정보가
        // 0이고(목록 자리가 0건 사유를 3-state로 말한다), 추적 중은 도착 조각이 그 사실을 이미
        // 말한다. 추적 중인데 도착 조각이 비면 그것이 정보다 — "차량이 없다"가 아니라 "언제
        // 오는지 못 받았다"(3-state의 unknown).
        // ⚠ `noArrivalInfo`는 **관측된 도달 사례가 없는 방어선**이다(웹 미러 주석 참조) — 실제
        // 도달 여부는 실승차가 답한다(BACKLOG §2 E39 행 ④).
        if let located = positionStatusText(state: state, leg: leg, now: now) {
            // 승차 중 현재역(E35 §6 판정 1): 도착 피드 미관측 구간에 위치가 잡혀 있으면 신호 문장("하차역에
            // 가까워지면 열차 위치가 표시됩니다." 등) 자리를 현재역 문장이 차지한다 — 그대로 두면 경유역 목록의
            // "현재 위치"와 모순된다.
            parts.append(located)
        } else if state.phase == .waiting, state.signal == .notYetVisible {
            // 없음
        } else if state.signal == .tracking, live {
            if arrival.isEmpty { parts.append(appLocalized("transitGuide.noArrivalInfo")) }
        } else {
            parts.append(signalStatusText(
                state.signal, phase: state.phase, isTrain: leg.mode == "subway", unobserved: unobserved))
        }
        // 선택 차량 조각: boarding 종전대로 + riding(A34 ② — 목록에서 고른 열차를 확인하는 자리, 리뷰 m5).
        if boarding || riding, let desc = selectedDescription {
            parts.append(TransitGuideTextRenderer.render(
                transitSelectedVehicleLine(isEn: transitGuideIsEn, desc: desc)))
        }
        if !arrival.isEmpty { parts.append(arrival) }
        // 잔여를 못 받은 승차 중의 어림 정거장 수 — 도착 조각과 겹치지 않는 별도 문장이다. 구간 전체가 아니라 지금 역(모르면
        // 탄 역)부터 센다(A95).
        if riding, !unobserved, state.remaining == nil,
           let count = transitRidingStops(
               leg: leg,
               hereStopIndex: transitViaStopHereIndexWithBusStop(
                   state: state, leg: leg, position: ridingPosition, busStop: busStopMark, now: now),
               boardedStopIndex: boardedStopIndex) {
            parts.append(appLocalized("transitGuide.stationCountAbout", count))
        }
        // 근사 주석(`approxNote`)은 지방버스만(대기 중에도 근사 예고). 지하철·서울버스 근사는
        // 2026-09-11부터 비관측이라 접근 차량 기준이 아니다 — 국면을 보지 않는 잠금 술어로 갈라 선언 도착
        // 뒤에도 상속되지 않게(리뷰 m2).
        // 집합이 있으면(E76 후속 ⓓ) 탄 노선을 모르므로 `approxNoteLanes`(추천 노선 기준임을 말한다) — 승차 중 폴은 추천 노선 하나다.
        if leg.trackMode == .tagoBus {
            parts.append(appLocalized(
                (leg.lanes?.count ?? 0) >= 2 ? "transitGuide.approxNoteLanes" : "transitGuide.approxNote"))
        }
        // 급행 선언 잠금(§6)은 판정을 상시 표시에 남긴다 — 답한 직후의 침묵이 "확인됨"으로 읽히지 않게.
        if state.lock?.express == true {
            parts.append(TransitGuideTextRenderer.render(transitExpressStatusLine(
                isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: false),
                verdict: transitDeclaredExpressVerdict(leg: leg))))
        }
        // 신선도 문장은 정확히 1개(§12.3, 감사 H2·M1): 추적 중이면 데이터 나이,
        // 그 외엔 마지막 폴 시각만 — 낡은 나이를 신선한 값처럼 이월하지 않는다.
        // 비관측 잠금은 폴이 없어 신선도가 정보가 아니다(동결 시각은 "앱이 멈췄다"로 읽힌다, 리뷰 m4).
        // 도착 국면도 같다 — 내린 뒤의 갱신 시각은 행동을 바꾸지 않는다(E39).
        if unobserved || arrived {
            // 없음
        } else if state.signal == .tracking, let age = state.dataAgeSeconds {
            parts.append(appLocalized("transitGuide.dataAge", age))
        } else if let updatedAt = state.lastUpdatedAt {
            parts.append(appLocalized("transitGuide.lastUpdated", Self.timeText(updatedAt)))
        }
        return parts.filter { !$0.isEmpty }.joined(separator: " ")
    }

    private static func timeText(_ epochMs: Double) -> String {
        let formatter = DateFormatter()
        // 고정 포맷은 로케일 고정이 규칙(QA1480) — 기기 12시간제 설정에 흔들리지 않게.
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "HH:mm"
        return formatter.string(from: Date(timeIntervalSince1970: epochMs / 1000))
    }

    // MARK: - 폴링 루프

    private func restartPollLoop(immediate: Bool) {
        pollTask?.cancel()
        guard let state else { return }
        // 잘못 내림 복구 중엔 예약하지 않는다(E78 §5-1, 즉폴 포함) — 슬롯이 끝나는 자리가 다시 부른다(§8-4).
        if pendingRecovery != nil { return }
        // 유휴 정지 중엔 예약하지 않는다 — 어떤 조작·전경 복귀(`touchUserAction`)가 풀며 다시 부른다.
        if idlePaused { return }
        let interval = transitPollIntervalMs(state)
        // 주기 0 = 폴 없음이고 **즉폴도 예외가 아니다**(A37 ② 설계 리뷰 B1 — 종전엔 `!immediate`에만 걸려
        // 선언 도착·백그라운드 복귀의 즉폴이 새 세대로 나가 remaining·lastMessage를 되살렸다).
        if interval <= 0 { return }
        // 계측: 이 폴을 예약한 주기(즉폴은 nil → `planned=-`).
        plannedIntervalMs = immediate ? nil : interval
        pollTask = Task { [weak self] in
            if !immediate {
                try? await Task.sleep(for: .milliseconds(interval))
            }
            while !Task.isCancelled {
                guard let self else { return }
                // 잊힌 세션 안전망(spec §4.2.6): 다음 폴 직전에 유휴를 판정한다.
                if self.enterIdleIfDue() { return }
                await self.pollOnce()
                guard !Task.isCancelled else { return }
                // 승차 중 현재역(E35): 도착 폴의 계측(`pollEnd elapsed`) **밖**에서 — 위치 조회 시간이 도착 지연으로
                // 섞이지 않게(구현 리뷰 m4). dispatch 뒤 상태로 켜는 조건을 판정한다.
                await self.refreshPosition(seq: self.seq)
                guard let s = self.state, !Task.isCancelled else { return }
                let next = transitPollIntervalMs(s)
                if next <= 0 { return }
                self.plannedIntervalMs = next
                try? await Task.sleep(for: .milliseconds(next))
            }
        }
    }

    private func pollOnce() async {
        guard let state, let leg = currentLeg else { return }
        guard state.phase != .done, state.signal != .untrackable else { return }
        let phaseGen = state.phaseGen
        seq += 1
        let mySeq = seq
        // 계측(A16 미확정 ②, spec 2026-09-02 §3): 시작·종료 1쌍/폴. 종료는 `defer`라 조기 반환·취소
        // 어느 경로든 정확히 한 번 남는다(설계 리뷰 2차 #6). 시각은 단조(systemUptime).
        let startedAt = ProcessInfo.processInfo.systemUptime
        let previousStart = lastPollStartAt
        let planned = plannedIntervalMs
        lastPollStartAt = startedAt
        transitGuideLog({
            let sinceLast = previousStart.map { String(format: "%.1f", startedAt - $0) } ?? "-"
            // 정수 초(ms 주기는 1000 배수), 즉폴은 "-".
            let plannedText = planned.map { "\($0 / 1000)s" } ?? "-"
            return "pollStart seq=\(mySeq) phase=\(state.phase.rawValue) sinceLast=\(sinceLast)s planned=\(plannedText)"
        }())
        var endStatus = "cancelled"
        defer {
            let elapsed = ProcessInfo.processInfo.systemUptime - startedAt
            transitGuideLog("pollEnd seq=\(mySeq) status=\(endStatus) elapsed=\(String(format: "%.2f", elapsed))s")
        }
        let (poll, rawCount) = await fetchPoll(leg: leg, phase: state.phase)
        endStatus = Self.pollStatusText(poll)
        guard !Task.isCancelled else { endStatus = "cancelled"; return }
        // 잠금 국면 계측(A16 미확정 ①): boarding·riding·arrived 응답을 dispatch 전에 남긴다.
        if state.phase != .waiting {
            logRidingPoll(seq: mySeq, poll: poll, rawCount: rawCount, state: state)
        }
        // 대기 목록 스냅숏(§5.1) — 소실 유지·경과 계산은 폴 시점에.
        var refreshResponse: String?
        if self.state?.phase == .waiting, self.state?.phaseGen == phaseGen {
            updateWaitingSnapshot(poll: poll, rawCount: rawCount)
            logWaitingPoll(seq: mySeq, poll: poll, rawCount: rawCount, leg: leg)
            // 새로고침 직접 응답(§13.2): 자동 폴 무낭독 규칙의 대상이 아니다 —
            // 사용자 요청의 응답이라 후보 수(0 포함)로 답한다. 조회 실패·미지원만
            // 사유 문장(실패를 "0개"로 말하지 않는다 — 3-state). 0건의 왜는 목록
            // 자리 지속 문장이 담당한다(통지·화면 중복 금지, 감사 M4).
            if refreshAnnounce, leg.trackMode != .tagoBus {
                refreshAnnounce = false
                let candidates = classifyTransitBoardingCandidates(
                    waitingCandidatesPool(), leg: leg
                ).candidates
                refreshResponse = waitingReason == .unavailable
                    ? reasonText(.unavailable)
                    : appLocalized("transitGuide.waitingCount", candidates.count)
                // A74 계측: 새로고침 응답으로 낭독한 대기 목록 문장(떠난 열차를 뺀 풀의 후보 수).
                transitGuideLog("refreshResponse text=\(refreshResponse ?? "-") candidates=\(candidates.count)"
                    + " pool=\(waitingLive.count + waitingDeparted.count)")
            }
        }
        refreshAnnounce = false
        dispatch(.poll(seq: mySeq, phaseGen: phaseGen, poll: poll))
        // 응답은 dispatch 뒤에 .high로 게시한다 — 같은 폴의 신호 이벤트 통지가
        // 먼저 나가고 .high가 큐를 끊어 응답이 최종 승자가 된다(감사 M1: 역순이면
        // 동어반복 두 문장이 연달아 나가거나 응답이 잠식된다). 사용자 활성화(새로고침)의
        // 직접 응답이라 즉시 창구(보류 슬롯 무효화 — 이벤트 문장이 뒤늦게 발화하는 역전 차단).
        if let refreshResponse { announceNow(refreshResponse, highPriority: true) }
    }

    /// 승차 중 현재역 조회(E35 spec §5) — 도착 폴 한 번에 최대 1회, **dispatch 뒤** 상태로 켜는 조건을
    /// 판정한다(그 폴로 추적이 시작됐으면 묻지 않는다). 별도 타이머가 없어 폴 주기·백그라운드 폴·유휴
    /// 정지·즉폴 금지를 그대로 상속한다. 위치 실패는 도착 폴을 흔들지 않는다(throw 없음).
    /// 계측 `posPoll`은 3-state(found·notFound·failed)와 조인 결과를 가른다 — 실승차 사후 판정의 유일한 증거.
    private func refreshPosition(seq: Int) async {
        guard let state, let leg = currentLeg else { return }
        if let requested = transitPositionBinding(of: state),
           transitPositionLookupDue(state: state, leg: leg, position: ridingPosition) {
            let startedAt = ProcessInfo.processInfo.systemUptime
            let outcome: TransitPositionOutcome
            do {
                outcome = TransitPositionService.outcome(
                    from: try await positionService.lookup(line: leg.lineName, train: requested.vehicleId))
            } catch {
                outcome = TransitPositionService.outcome(from: error)
            }
            guard !Task.isCancelled, let stateNow = self.state, let legNow = currentLeg else { return }
            let at = nowMs()
            let elapsed = ProcessInfo.processInfo.systemUptime - startedAt
            // 늦은 응답(조회 중 탑승 변경·다음 구간)은 순수 계층이 요청 결박으로 버린다(설계 리뷰 M1).
            let alightPresumed = transitAlightPresumed(
                prev: ridingPosition, state: stateNow, leg: legNow, requested: requested, outcome: outcome, now: at)
            ridingPosition = transitRidingPositionStep(
                ridingPosition, state: stateNow, leg: legNow, requested: requested, outcome: outcome, now: at)
            transitGuideLog({
                let kind: String = switch outcome {
                case let .found(station, age, status):
                    "found station=\(station) age=\(age.map(String.init) ?? "-") status=\(status ?? "-")"
                case let .notFound(lineEmpty): "notFound lineEmpty=\(lineEmpty)"
                case .unsupported: "unsupported"
                case .failed: "failed"
                }
                let latched = ridingPosition?.stopIndex.map(String.init) ?? "-"
                let shown = transitPositionShownIndex(state: stateNow, position: ridingPosition, now: at)
                    .map(String.init) ?? "-"
                return "posPoll seq=\(seq) train=\(requested.vehicleId) \(kind) latched=\(latched) shown=\(shown)"
                    + " lookups=\(ridingPosition?.lookups ?? 0) signal=\(stateNow.signal.rawValue)"
                    + " elapsed=\(String(format: "%.2f", elapsed))s alightPresumed=\(alightPresumed)"
            }())
            // 하차역에 온 것으로 보이면 추정 도착(A93 D7) — 위치가 리듀서에 닿는 유일한 자리다(소스 가드).
            if alightPresumed { dispatch(.alightPresumed(phaseGen: requested.phaseGen)) }
        }
        positionClock = nowMs()
        // 보류한 경고의 처분 — 조회하지 않은 폴(상한·추적 시작)에서도 본다.
        if let pending = neverSeenPending, let current = self.state {
            let verdict = transitNeverSeenPendingStep(
                pending, state: current, position: ridingPosition, now: positionClock)
            if verdict != .keep {
                neverSeenPending = nil
                transitGuideLog("neverSeen pending=\(verdict.rawValue)")
            }
            if verdict == .fire { handle(event: .neverSeen) }
        }
    }

    private static func pollStatusText(_ poll: TransitTrackPoll) -> String {
        switch poll {
        case let .ok(items): "ok(\(items.count))"
        case .empty: "empty"
        case .unsupported: "unsupported"
        case .failed: "failed"
        }
    }

    /// 잠금 국면 계측(A16 미확정 ①, spec 2026-09-02 §3) — 폴이 `empty`였는지, 항목은 있는데 잠금
    /// 열차가 없었는지(L1 기제), 매칭됐는데 잔여 추출이 실패했는지를 가른다. 매칭은 리듀서와
    /// **같은 순수 함수·같은 입력**(dispatch 전 `state.lock`)이라 결과가 같다(리뷰 #7).
    private func logRidingPoll(
        seq: Int, poll: TransitTrackPoll, rawCount: Int?, state: TransitGuideState
    ) {
        transitGuideLog({
            let items: [TransitTrackItem] = if case let .ok(list) = poll { list } else { [] }
            let matched = state.lock.flatMap { transitFindLockedItem(items, lock: $0) }
            let m = matched.map { (item: TransitTrackItem) -> String in
                let remaining = item.remainingStops.map(String.init) ?? "-"
                let age = item.dataAgeSeconds.map(String.init) ?? "-"
                var text = "yes remaining=\(remaining)"
                text += " code=\(item.arrivalCode ?? "-") loc=\(item.currentLocation ?? "-")"
                text += " age=\(age) stamp=\(item.dataStamp ?? "-")"
                // A74 계측: 서버의 떠남 판정과 승강장 나이(boarding 폴에서 판정 근거를 가른다).
                text += " departedLikely=\(item.departedLikely.map(String.init) ?? "-")"
                text += " platformAge=\(item.platformAgeSeconds.map(String.init) ?? "-")"
                return text
            } ?? "no"
            return "ridePoll seq=\(seq) phase=\(state.phase.rawValue) status=\(Self.pollStatusText(poll))"
                + " raw=\(rawCount.map(String.init) ?? "-") matched=\(m) signal=\(state.signal.rawValue)"
        }())
    }

    private func fetchPoll(
        leg: TransitGuideLeg, phase: TransitPhase
    ) async -> (poll: TransitTrackPoll, rawCount: Int?) {
        do {
            switch leg.trackMode {
            case .seoulBus:
                if phase == .waiting || phase == .boarding {
                    guard let arsId = leg.boardStop?.arsId, let routeId = leg.routeId else {
                        return (.unsupported, nil)
                    }
                    let env = try await trackService.seoulWait(
                        arsId: arsId, routeId: routeId,
                        routeIds: phase == .waiting ? leg.lanes?.map(\.key) : nil,
                        lang: AppLanguage.dataLocale)
                    return (TransitTrackService.poll(from: env), env.rawCount)
                }
                guard let boardId = leg.boardStop?.localId,
                      let alightId = leg.alightStop?.localId,
                      let routeId = leg.routeId
                else { return (.unsupported, nil) }
                let env = try await trackService.seoulRide(
                    routeId: routeId, boardId: boardId, alightId: alightId,
                    lang: AppLanguage.dataLocale)
                return (TransitTrackService.poll(from: env), env.rawCount)
            case .tagoBus:
                guard let resolved = await resolveTagoIfNeeded(leg: leg, phase: phase) else {
                    guard let state else { return (.failed, nil) }
                    let unsupported = tagoUnsupported.contains(
                        tagoCacheKey(state.legIndex, phase: phase))
                    return (unsupported ? .unsupported : .failed, nil)
                }
                let env = try await trackService.tagoTrack(
                    cityCode: resolved.cityCode, nodeId: resolved.nodeId, routeNo: leg.lineName,
                    // 대기 국면만 노선 집합(E76 후속 ⓓ). 승차 중은 추천 노선 하나다 — 집합 최솟값은 폴마다 다른 노선
                    // 버스로 튀어 리듀서가 그것을 카운트다운·임박으로 읽는다(설계 리뷰 H3).
                    routeNos: phase == .waiting && (leg.lanes?.count ?? 0) >= 2 ? leg.lanes?.map(\.key) : nil,
                    lang: AppLanguage.dataLocale)
                return (TransitTrackService.poll(from: env), env.rawCount)
            case .subway:
                // waiting 국면의 기준 역은 사용자가 고른 현재 역이 이긴다(A16 L3).
                // riding(alightName)은 건드리지 않는다 — 그쪽은 L1 영역이다.
                let station = (phase == .waiting || phase == .boarding)
                    ? (boardOverrideName ?? leg.boardName)
                    : leg.alightName
                guard !station.isEmpty else { return (.unsupported, nil) }
                let env = try await trackService.subwayTrack(
                    station: station, line: leg.lineName, lang: AppLanguage.dataLocale,
                    // A74: 승차역 폴(대기·승차 국면)만 떠난 열차 판정을 옵트인한다. 하차역 폴은 붙이지 않는다.
                    departCheck: phase == .waiting || phase == .boarding)
                return (TransitTrackService.poll(from: env), env.rawCount)
            case nil:
                return (.unsupported, nil)
            }
        } catch {
            return (.failed, nil)
        }
    }

    /// 대기 목록의 입력 풀(시트·새로고침 응답 공용). "이미 탑승" pickVehicle 단계는 그 역에 있는 열차만
    /// (`transitAboardCandidates`, A34 ② 후보 필터) — 두 소비자가 다른 풀을 보면 "탑승 후보 N개"가 화면과 어긋난다.
    func waitingCandidatesPool() -> [TransitTrackItem] {
        let all = waitingLive + waitingDeparted.map(\.item)
        // 대기 목록은 조회 역을 이미 떠난 열차를 뺀다(A74) — [이미 탔어요]의 열차 고르기는 빼지 않는다(그 열차에 타고 있는 사람의 길).
        guard aboardStep == .pickVehicle else { return transitBoardablePool(all) }
        let candidates = transitAboardCandidates(all)
        // E71 R14: 지금 탄 열차에서 시작한 세션은 고른 방향만(반대 방향을 되살리지 않는다).
        return aboardDirection.map { journeyAboardTrainItems(candidates, direction: $0) } ?? candidates
    }

    /// 0건 사유 문구(§13.3 3-state) — 목록 자리(시트)·새로고침 응답 공용.
    func reasonText(_ reason: TransitWaitingEmptyReason) -> String {
        switch reason {
        case .none: appLocalized("transitGuide.noCandidates")
        case .filtered: appLocalized("transitGuide.noCandidatesFiltered")
        case .unavailable: appLocalized("transitGuide.noCandidatesUnavailable")
        }
    }

    /// 대기 국면 계측(§13.5) — 실험판 전용, 폴마다 status·원시 건수·필터 단계별
    /// 잔존·비활성 사유를 남겨 #4 원인 6후보를 다음 실승차 로그로 가른다.
    private func logWaitingPoll(
        seq: Int, poll: TransitTrackPoll, rawCount: Int?, leg: TransitGuideLeg
    ) {
        transitGuideLog({
            let status = switch poll {
            case let .ok(items): "ok(\(items.count))"
            case .empty: "empty"
            case .unsupported: "unsupported"
            case .failed: "failed"
            }
            // 화면과 같은 풀이라야 한다 — 떠난 열차까지 넣으면 화면이 반대 방향만 보일 때도 정상으로 남는다.
            let classified = classifyTransitBoardingCandidates(waitingCandidatesPool(), leg: leg)
            let vehIdless = classified.candidates
                .count(where: { $0.item.vehicleId?.isEmpty != false })
            let terminates = classified.candidates.count(where: { $0.unreachable != nil })
            return "waitPoll seq=\(seq) status=\(status) raw=\(rawCount.map(String.init) ?? "-")"
                + " live=\(waitingLive.count) departed=\(waitingDeparted.count)"
                + " candidates=\(classified.candidates.count) vehIdless=\(vehIdless)"
                + " unreachable=\(terminates)"
                + " directionUncertain=\(classified.directionUncertain)"
                + " reason=\(waitingReason?.rawValue ?? "-")"
        }())
    }

    /// 지방버스 정류소 해석(세션·leg당 1회, §5.2). 모호·부재는 unsupported 캐시.
    private func tagoCacheKey(_ legIndex: Int, phase: TransitPhase) -> String {
        "\(legIndex):\(phase == .waiting || phase == .boarding ? "board" : "alight")"
    }

    private func resolveTagoIfNeeded(
        leg: TransitGuideLeg, phase: TransitPhase
    ) async -> TransitTrackResolvedStop? {
        guard let legIndex = state?.legIndex else { return nil }
        let key = tagoCacheKey(legIndex, phase: phase)
        if tagoUnsupported.contains(key) { return nil }
        if let cached = tagoResolved[key] { return cached }
        let target = (phase == .waiting || phase == .boarding) ? leg.boardStop : leg.alightStop
        guard let target else { return nil }
        do {
            let envelope = try await trackService.resolveTagoStop(lat: target.lat, lng: target.lng)
            if envelope.status == "ok", let stop = envelope.stop {
                tagoResolved[key] = stop
                return stop
            }
            tagoUnsupported.insert(key)
            return nil
        } catch {
            return nil // 일시 실패 — 캐시하지 않고 다음 폴에서 재시도
        }
    }

    private func updateWaitingSnapshot(poll: TransitTrackPoll, rawCount: Int?) {
        waitingReason = transitWaitingEmptyReason(poll: poll, rawCount: rawCount)
        let items: [TransitTrackItem] = if case let .ok(list) = poll { list } else { [] }
        let now = Date()
        for item in items {
            if let vid = item.vehicleId, !vid.isEmpty { retained[vid] = (item, now) }
        }
        retained = retained.filter { now.timeIntervalSince($0.value.lastSeenAt) <= Self.retainSeconds }
        let liveKeys = Set(items.compactMap(\.vehicleId))
        waitingLive = items
        waitingDeparted = retained.compactMap { key, value in
            guard !liveKeys.contains(key) else { return nil }
            let minutes = max(1, Int((now.timeIntervalSince(value.lastSeenAt) / 60).rounded()))
            return (value.item, minutes)
        }
    }

    // MARK: - 상태 머신 배선·통지

    /// `userAction`: 유휴 시계·착지 순번·복구 폐기를 움직이는 사용자 조작인가. 같은 구간 시작이라도 자동 넘김(E97)은 아니라서
    /// 입력만으로 가를 수 없다 — 구간 시작은 이 인자를 밝히는 이 길로만 온다.
    private func dispatch(_ input: TransitGuideInput, userAction: Bool) {
        guard let state, let route else { return }
        // 표식은 여기, 유휴 재개(주기 산정·재개 문장)는 **상태 대입 뒤**(코드 리뷰 C4 — 입력 전 상태로 주기를 재지 않게).
        if userAction { noteUserAction() }
        // 사용자 조작(다음 구간·탑승 변경·차량 선택·이미 탔어요·하차 선언)이 복구를 이긴다(§8-3). 폴 재개는 상태 대입 뒤(아래) —
        // 전이 전 상태로 주기를 재면 주기 0 전이(riding → arrived)에서 옛 주기로 즉폴이 나간다(코드 리뷰 NIT-1).
        let recoveryWasPending = userAction && invalidateRecovery()
        let result = transitGuideStep(state: state, input: input, route: route, now: nowMs())
        // A47: 사용자 입력이 국면을 바꿨다(누른 버튼이 사라진다) — 시트가 이 순번의 변화로 착지를 가른다.
        // 국면 쌍으로 추정하면 boarding→riding 선언과 관측 승격이 같은 쌍이라 한쪽을 반드시 틀린다.
        if userAction, result.state.phase != state.phase || result.state.phaseGen != state.phaseGen {
            userTransitionSeq += 1
        }
        self.state = result.state
        // 도착에 **새로** 들어설 때만 다시 묻는다(A93 D5) — 추정이 확정으로 바뀌는 것은 새 도착이 아니다.
        if result.state.phase == .arrived, state.phase != .arrived {
            resetArrivalPrompt()
            arrivalPromptCertain = result.state.arrivedCertain
            GuideSession.shared.transitArrived()  // ⚠ 아래 `updateKeepAlive()`가 승차 스트림을 끄기 전이어야 한다(E97 D5)
        }
        if userAction { resumeIfIdle() }
        if recoveryWasPending { restartPollLoop(immediate: true) }
        // 자동 전이(국면·구간)가 지나간 결과 행은 낡았다 — 새 국면에 옛 「다시 시도」가 붙어 읽히지 않게 거둔다(spec 리뷰 NIT-3).
        if recoveryOutcome != nil, result.state.phase != state.phase || result.state.legIndex != state.legIndex {
            recoveryOutcome = nil
            recoveryRetryOrigin = nil
        }
        updateKeepAlive()
        // ⚠ 푸는 쪽은 반대로 뒤다: 다시 승차 중이면(`backOnTrack`) 승차 스트림이 먼저 이어받아야 배경에서 끊기지 않는다(E97 D5).
        if state.phase == .arrived, result.state.phase != .arrived { GuideSession.shared.transitLeftArrival() }
        if case .neverSeen = result.event {
            // A36 ① 판정 재료(spec §4.6·§7): 상한에 닿은 조회 수와 그 시점 잔여(대본 §5-3이 이 문자열을 읽는다).
            transitGuideLog("neverSeen polls=\(result.state.ridingPolls) remaining=\(result.state.remaining.map(String.init) ?? "-")")
        }
        // 추세 톤 계층(E15 ②, spec 2026-09-02 §2.5): `state`(대입 전 캡처 = before)와 `result.state`
        // (after)를 넘긴다 — 입력 조립·phaseGen 리셋은 Kit 순수 함수 몫이다(설계 리뷰 #2).
        // 이벤트가 있는 스텝은 층이 nil을 내므로 한 dispatch에 `tones.play`는 최대 1회다.
        let toned = transitToneStep(
            state: toneState, before: state, after: result.state, event: result.event,
            now: ProcessInfo.processInfo.systemUptime)
        toneState = toned.state
        // 사용자가 고른 기준 역(A16 L3)의 수명은 딱 한 번의 재선택이다. 재잠금·전진
        // 뒤에도 남으면 다음 대기 국면이 엉뚱한 역을 조회한다. ⚠ 소거를 호출부마다
        // 흩뿌리지 않는 이유가 그것이다 — board 디스패치만 네 곳이라 하나만 빠져도
        // 조용히 틀린다.
        // N3: boarding이 재선택 역을 계속 조회해야 하므로 `.board`가 아니라 **riding
        // 진입**(선언·관측 어느 길이든)에서 지운다. 국면 기반이라 폴이 일으키는 승격도 잡는다.
        let enteredRiding = result.state.phase == .riding && state.phase != .riding
        switch input {
        case .advance, .startLeg:
            boardOverrideIndex = nil; selectedDescription = nil; aboardDirection = nil; aboardStartLandingPending = false
        case .board, .boardAboard, .confirmBoarded, .restoreBoarding, .changeBoarding, .declareArrived, .poll,
             .alightPresumed: break
        }
        if enteredRiding {
            // 탄 역은 새로 탈 때만 바뀐다 — 탑승 변경 취소와 도착에서 승차로 되돌아온 것은 타고 있던 차 그대로다(A95).
            var sameRide = state.phase == .arrived
            if case .restoreBoarding = input { sameRide = true }
            if !sameRide { boardedStopIndex = boardOverrideIndex }
            boardOverrideIndex = nil
        }
        // 탔다(A68 판정 2): riding에 들어섰거나 riding을 거치지 않고 그 뒤로 갔다(대기에서 하차역 선언 → arrived, 추적 불가
        // [다음 구간] → 다음 leg·done). 국면과 leg 순번만 본다. 승차 전 도보가 남긴 길찾기 탭의 실패 줄과 재시작 버튼은 이제
        // 지나온 승차역을 가리킨다.
        // 다음 leg는 이 세션이 시작한 구간 기준이다 — 환승 도보 뒤 재개 세션(E73 spec D8)은 시작부터 legIndex > 0이다.
        func boarded(_ s: TransitGuideState) -> Bool {
            [.riding, .arrived, .done].contains(s.phase) || s.legIndex > sessionStartLeg
        }
        if boarded(result.state), !boarded(state) { GuideSession.shared.transitPassedPrewalk() }
        // 탄 구간을 문맥이 기억한다(E97 D7). 대기 화면에서 하차역을 고른 도착도 탄 것이다.
        func riding(_ s: TransitGuideState) -> Bool { s.phase == .riding || s.phase == .arrived }
        if riding(result.state), !riding(state) || result.state.legIndex != state.legIndex,
           route.legs.indices.contains(result.state.legIndex) {
            GuideSession.shared.transitRode(route.legs[result.state.legIndex])
        }
        // "이미 탑승" 흐름은 대기 국면 전용 UI — 국면이 바뀌면 소거(`reboardPickerActive`와 같은 국면 기반 규칙). 다른 구간을 바로
        // 시작하면 대기 → 대기라 국면만 보면 새 구간에 남는다(A93).
        let leftWaiting = result.state.phase != .waiting || result.state.legIndex != state.legIndex
        if leftWaiting { aboardStep = nil; aboardDirection = nil; aboardStartLandingPending = false }
        // boarding 수동 진행 수단의 래치(N3 ①): 국면에 **들어올 때** 지우고(재진입 = 새 차량 대기),
        // 그 국면 안에서 관측이 끝나면 세운다. 국면 밖에선 언제나 false.
        if result.state.phase != .boarding || state.phase != .boarding {
            boardingManualAvailable = false
        }
        // A74: 관측이 끝났을 때뿐 아니라 고른 열차가 이미 승강장에 있어 확인을 기다릴 때·떠난 것을 본 잠금일 때도 선다.
        if result.state.phase == .boarding, transitBoardingDeclareOffered(result.state) {
            boardingManualAvailable = true
        }
        // 급행 거절 문장은 그 대기 국면에 묶인다 — 국면 세대가 바뀌면 낡았다.
        if result.state.phaseGen != state.phaseGen { expressBlockedNote = nil }
        // 픽커는 riding 국면 전용 UI다. 국면이 바뀌면 화면에서는 사라지지만 플래그가
        // 남아, 다음 riding 진입에서 **묻지도 않은 역 선택 화면이 되살아나고** 포커스를
        // 강탈한다(독립 리뷰 MAJOR: 픽커를 연 채 폴이 도착 추정으로 전이 → advance →
        // 다음 leg 탑승). ⚠ 국면 기반인 이유: `.board`/`.advance`만 열거하면 폴이
        // 일으키는 arrived 전이를 놓친다. `boardOverrideIndex`는 waiting에서 쓰이므로
        // 같은 축으로 묶을 수 없고, 그래서 둘의 소거 조건이 다르다.
        if result.state.phase != .riding { reboardPickerActive = false }
        // 정류장 재기준 원본(E76 후속 ⓔ)의 수명은 그 대기 국면 하나다 — 잠금으로 대기를 벗어난 뒤 [다른 차량 선택]→[취소]가
        // 옛 정류장 leg를 되살리면 새 정류장에서 고른 차량을 옛 정류장 기준으로 추적한다.
        if leftWaiting { reanchor = nil }
        // 계측(§13.5): 국면·신호 전이와 이벤트만 기록(무이벤트 폴 소음 제외).
        if result.event != nil || result.state.phase != state.phase
            || result.state.signal != state.signal {
            transitGuideLog(
                "step phase=\(state.phase.rawValue)→\(result.state.phase.rawValue)"
                    + " signal=\(state.signal.rawValue)→\(result.state.signal.rawValue)"
                    + " event=\(result.event.map { String(describing: $0) } ?? "-")")
        }
        // approaching 첫 관측 판별(직전 상태의 trackingAnnounced) — 이벤트는 첫 관측과
        // 사다리를 구분하지 않으므로 문구 조립이 전이 전 상태를 본다.
        firstObservationInStep = !state.trackingAnnounced && result.state.trackingAnnounced
        if let event = result.event {
            // A69 역순 방지: 기기 위치가 이 구간의 하차 정류장 도착을 이미 관측했으면 「다음 정류장 …」은 톤·문장 모두
            // 내지 않는다(그 사람에게 "다음"은 한 정거장 더다). 리듀서 래치는 그대로 섰다 — 출력만 거른다.
            if case .arrivingAtAlightStop = event, let notice = busAlightNotice, notice.reached,
               notice.legIndex == result.state.legIndex, notice.phaseGen == result.state.phaseGen {
                transitGuideLog("arrivingAtAlightStop suppressed reason=alightReached")
            // 승차 중 현재역(E35 §6 판정 2): `neverSeen` 순간 현재역이 잡혀 있으면 "찾지 못하고 있다"는 전제가
            // 거짓이라 경고(문장·약한 톤)를 결박째 보류한다. 처분(발화·폐기)은 폴마다 `refreshPosition` 끝에서.
            } else if case .neverSeen = event,
               let deferred = transitNeverSeenWarningDeferred(
                   state: result.state, position: ridingPosition, now: nowMs()) {
                neverSeenPending = deferred
                transitGuideLog("neverSeen deferred reason=positionShown")
            } else {
                handle(event: event)
            }
        }
        if let tone = toned.tone {
            transitGuideLog("tone kind=\(tone.rawValue) anchor=\(toned.state.anchorRemaining.map(String.init) ?? "-")")
            // 추세 closer·farther는 백그라운드에서도, 신호 잃음 60초 반복음은 전경만(E79 판정 ①, Kit 판정).
            playTone(tone, allowedInBackground: transitToneAllowedInBackground(.trend(tone)))
        }
    }

    /// 입력만으로 분류가 정해지는 자리: 폴과 폴이 부른 관측(`alightPresumed`)을 제외한 모든 입력은 사용자 조작이다(유휴 정지 축).
    private func dispatch(_ input: TransitGuideInput) {
        let userAction: Bool = switch input {
        case .poll, .alightPresumed: false
        default: true
        }
        dispatch(input, userAction: userAction)
    }

    private var firstObservationInStep = false

    private func handle(event: TransitGuideEvent) {
        let profile = transitEventProfile(event)
        // 백그라운드 톤 허용 집합은 Kit `transitToneAllowedInBackground` 하나가 가른다(E79 위원장 판정 2026-11-07 —
        // 승차 중 사다리·임박·도착과 첫 관측, 경고음 제외). 이 파일엔 리터럴 `true`가 없다(소스 가드
        // `transit-background-guards.test.ts`).
        let allowedInBackground = transitToneAllowedInBackground(.event(event))
        switch profile.tone {
        case .start: playTone(.start, allowedInBackground: allowedInBackground)
        case .ladder: playTone(.closer, allowedInBackground: allowedInBackground)
        case .imminent: playTone(.ahead, allowedInBackground: allowedInBackground)
        case .arrive: playTone(.nearby, allowedInBackground: allowedInBackground)
        case .weak: playTone(.warning, allowedInBackground: allowedInBackground)
        case nil: break
        }
        let text = announcementText(for: event)
        guard !text.isEmpty else { return }
        // 사용자 활성화의 직접 응답(탑승 선언·다음 구간 버튼)은 즉시 창구다(a11y 감사 W1): 지연 슬롯에
        // 두면 같은 함수가 부르는 즉폴의 `trackingStarted`가 latest-wins로 그 문장을 버려, 웜 응답이면
        // 탑승 문장이 사라지고 콜드면 살아남는 비결정이 된다. 도착 관측(`observed`)은 폴 유래라 지연이고,
        // ⚠ **그 전제는 "관측 승격 뒤 다음 riding 폴이 한참 뒤"라는 것이다** — 승격 직후 즉폴을 넣으면
        // 이 문장이 그 창 안에서 버려진다(N3 ① 구현 리뷰 H1으로 즉폴 철회, spec §9).
        switch event {
        case .boarded(legIndex: _, cause: .declared), .legAdvanced:
            announceNow(text, highPriority: profile.interrupt)
        case .arrived:
            // 도착 창은 이 문장과 같은 지연 뒤에 선다(A93 D6). 문장이 버려져도(억제·백그라운드·선점) 창은 설 수 있어야 한다.
            arrivalText = text
            deferredAnnouncer.announce(
                text, highPriority: profile.interrupt, speechClass: transitEventSpeechClass(event)
            ) { [weak self] in
                self?.arrivalSettled = true
            }
        default:
            announce(text, highPriority: profile.interrupt, speechClass: transitEventSpeechClass(event))
        }
    }

    /// 톤 재생 단일 창구 — 억제 가드는 여기 한 곳(BeaconModel.playTone 동형). 종전엔 이벤트 톤이
    /// `tones.play`를 직접 불러 검색 시트(받아쓰기 마이크)가 열린 동안에도 소리가 났다(설계 리뷰 #4).
    /// 층 상태(앵커·타이머)는 억제 중에도 전진한다 — 억제는 출력 게이트이지 판정 게이트가 아니다.
    /// `allowedInBackground`(기본값 없음 — 호출부가 뜻을 밝힌다): 백그라운드에서도 낼 톤인가. 층 상태(앵커·
    /// 타이머)는 백그라운드에서도 전진한다 — 억제와 같은 출력 게이트 원칙.
    private func playTone(_ tone: BeaconTone, allowedInBackground: Bool) {
        guard !outputSuppressed else { return }
        if !isForeground {
            transitGuideLog("bgTone kind=\(tone.rawValue) allowed=\(allowedInBackground)")
            guard allowedInBackground else { return }
        }
        tones.play(tone)
        // 가청 판정은 매 톤(세션 중에도 바뀐다 — 인터럽션·route·억제 해제·소유권 이전), 문장은 세션당 1회.
        // 승격 실패는 전경에서 보이지 않으므로(`.ambient`로도 들린다) 잠그기 전에 한 번은 말해야 한다.
        // ⚠ latch는 **발화 성공**에 건다(memory once-only-warning-delivery-contract, 구현 리뷰 C1·A-1): 이 문장은
        // 톤 직후 큐잉되어 바로 뒤 이벤트 문장에 latest-wins로 선점되거나 백그라운드 게이트에 버려진다.
        // 그때 `onDropped`가 latch를 풀어 다음 톤이 다시 시도한다 — 지연 창구의 상환 계약 그대로.
        if isTracking, !tones.isBackgroundAudible, !soundDegradedAnnounced {
            soundDegradedAnnounced = true
            // 진동은 세션당 1회 별도 래치(E30 확장): 문장 래치는 버려지면 풀려 재시도하지만 진동은
            // 버려지지 않으므로 같은 래치에 묶으면 문장이 도달할 때까지 톤마다 반복된다(리뷰 검출).
            if !soundDegradedHapticFired {
                soundDegradedHapticFired = true
                ResultHaptic.fire(.attention)
            }
            deferredAnnouncer.announce(
                appLocalized("ios.beacon.soundBackgroundUnavailable"), speechClass: .actionable
            ) { [weak self] in
                self?.soundDegradedAnnounced = false
            }
        }
    }

    /// 이벤트가 실어 온 완성 문장 → **상태 문장과 같은 도착 서술**(E39). 통지와 상시 표시가 한
    /// 조립기를 공유해야 같은 사실이 두 문장으로 갈리지 않는다(§12.3 드리프트 차단).
    /// `remaining`이 nil이면 잔여 조각 없이 도착 서술만 낸다.
    private func arrivalText(
        _ leg: TransitGuideLeg, message: String, messageEn: String?, arrivalCode: String?,
        remaining: Int?, phase: TransitStatusPhase
    ) -> String {
        TransitGuideTextRenderer.render(transitArrivalStatusLine(
            isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: phase == .boarding),
            message: message.isEmpty ? nil : transitMessageLabel(message, messageEn),
            arrivalCode: arrivalCode, remaining: remaining, phase: phase))
    }

    private func announcementText(for event: TransitGuideEvent) -> String {
        let leg = currentLeg
        var parts: [String] = []
        switch event {
        case let .vehicleSelected:
            if let leg {
                parts.append(TransitGuideTextRenderer.render(transitVehicleSelectedLine(
                    isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: true),
                    desc: selectedDescription)))
            }
        case let .approaching(remaining, message, messageEn):
            // 첫 관측만 "추적합니다"를 앞세운다(래치 nil→값). 이후 사다리는 도착 서술만.
            if firstObservationInStep { parts.append(appLocalized("transitGuide.approachingStarted")) }
            if let leg {
                parts.append(arrivalText(
                    leg, message: message, messageEn: messageEn, arrivalCode: nil,
                    remaining: remaining, phase: .boarding))
            }
        case .vehiclePassed:
            if let leg {
                parts.append(TransitGuideTextRenderer.render(transitVehiclePassedLine(
                    isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: true))))
            }
        case .boardConfirmNeeded:
            if let leg {
                parts.append(TransitGuideTextRenderer.render(transitBoardConfirmNeededLine(
                    isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: true))))
            }
        case .boardConfirmLapsed:
            if let leg {
                parts.append(TransitGuideTextRenderer.render(transitBoardConfirmLapsedLine(
                    isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: true))))
            }
        case .arrivingAtBoardStop:
            // A41: "곧 도착" = 직전 정류소 출발. 승격 없이 임박만 — 탑승 문장은 소실 뒤 boarded(departed)가 낸다.
            if let leg {
                parts.append(TransitGuideTextRenderer.render(transitArrivingAtBoardStopLine(
                    isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: false))))
            }
        case .arrivingAtAlightStop:
            // A69: 「곧 도착」은 직전 정류장 정차 순간에 이미 켜진다 — "다음 정류장 {하차 정류장}"은 서 있든 떠났든 참이다.
            // 도착 문장은 소실 뒤 arrived(certain: false)가 낸다.
            if let leg {
                parts.append(TransitGuideTextRenderer.render(transitArrivingAtAlightStopLine(
                    isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: false))))
            } else {
                parts.append(appLocalized("transitGuide.arrivingAtAlightStopUnnamed"))
            }
        case let .boarded(_, cause):
            if let leg {
                let d = displayLeg(leg, useOverride: false)
                // E41: 정거장 수는 착지가 앉는 상태 문장이 매 폴 말하므로 뺀다. 하차역은 **자동
                // 승격에만** 남긴다 — `boarding → riding`은 착지 대상이 아니라(N3 ①) 상태 문장이
                // 다시 낭독되지 않아 통지가 그 순간의 유일한 채널이다(a11y 감사 2026-09-12).
                // 관측 승격은 "도착했으니 타세요"가 그 순간의 지시라 그것을 앞세우고(departed는
                // 차량이 이미 떠났으므로 내지 않는다, A41), departed는 탑승 사실을 말한다.
                if cause == .observed {
                    parts.append(TransitGuideTextRenderer.render(
                        transitArrivedAtBoardStopLine(isEn: transitGuideIsEn, leg: d)))
                } else {
                    parts.append(TransitGuideTextRenderer.render(
                        transitBoardedLine(isEn: transitGuideIsEn)))
                }
                if cause != .declared {
                    parts.append(TransitGuideTextRenderer.render(
                        transitBoardedAlightLine(isEn: transitGuideIsEn, leg: d)))
                }
                // "이미 탑승" 식별 잠금(A34 ②)은 vehicleSelected를 내지 않으므로 어느 열차를 잠갔는지 여기서 말한다.
                if aboardBoardInStep, let desc = selectedDescription {
                    parts.append(TransitGuideTextRenderer.render(
                        transitSelectedVehicleLine(isEn: transitGuideIsEn, desc: desc)))
                }
            }
        case let .trackingStarted(message, messageEn, remaining, arrivalCode):
            if let leg { parts.append(contextText(leg, lock: self.state?.lock)) }
            parts.append(appLocalized("transitGuide.trackingStarted"))
            if let leg {
                parts.append(arrivalText(
                    leg, message: message, messageEn: messageEn, arrivalCode: arrivalCode,
                    remaining: remaining, phase: .riding))
            }
        case let .countdown(remaining, message, messageEn, currentLocation, currentLocationEn, arrivalCode):
            // §12.3: 매 사다리마다 문맥 문장을 반복하지 않는다 — 도착 서술이 잔여와 시간을 함께 말한다.
            // 지하철 99(운행중)는 도착 조각이 비어 잔여 수만 남는다(A27).
            if let leg {
                parts.append(arrivalText(
                    leg, message: message, messageEn: messageEn, arrivalCode: arrivalCode,
                    remaining: remaining, phase: .riding))
            }
            // 한 정거장 전 현재 역 병치(§12.2, 피드백 #10) — 잔여 ≥ 2 문장은 원문이
            // 현재 역을 이미 담아 병치하지 않는다(중복 금지).
            if remaining <= 1,
               let location = transitLocationLabel(currentLocation, currentLocationEn) {
                parts.append(TransitGuideTextRenderer.render(
                    transitCurrentStationLine(isEn: transitGuideIsEn, location: location)))
            }
        case let .messageChanged(message, messageEn, arrivalCode):
            // 잔여는 바뀌지 않은 전이라 도착 서술만 낸다(잔여 조각 없음).
            if let leg {
                parts.append(arrivalText(
                    leg, message: message, messageEn: messageEn, arrivalCode: arrivalCode,
                    remaining: nil, phase: state?.phase == .boarding ? .boarding : .riding))
            }
        case let .arrived(certain):
            if AppConfig.experimentalGuideSegmentsEnabled, let leg {
                // 자동으로 넘어간다(E97 D4) — 누를 버튼도 다음 구간 예고도 말하지 않는다. 넘어간 구간이 자기 문장을 말한다.
                parts.append(arrivalTitle(leg, certain: certain))
            } else if let walk = finalLegWalkMinutes {
                // 마지막 leg + 말미 도보(E34): 그 자리 버튼이 "남은 도보 안내 시작" 하나라 지시 문장이 그 이름을
                // 부르고 도보 분을 담는다("다음: 대중교통 구간이 끝났습니다…" 조각은 내지 않는다 — 내리기 전이다).
                parts.append(appLocalized(
                    certain ? "transitGuide.arrivedWalkNext" : "transitGuide.arrivedGuessWalkNext", walk))
            } else if let leg, let state, let route, state.legIndex >= route.legs.count - 1, afterRide == nil {
                // 시작할 다음 안내가 없으면 「다음 구간 안내 시작」 버튼도 없다 — 도착만 말한다.
                parts.append(arrivalTitle(leg, certain: certain))
            } else {
                parts.append(appLocalized(certain ? "transitGuide.arrived" : "transitGuide.arrivedGuess"))
            }
            if let leg, let state, let route {
                parts += afterArrivalPieces(
                    leg: leg, route: route, legIndex: state.legIndex, certain: certain,
                    includeWalk: finalLegWalkMinutes == nil)
            }
        case let .backOnTrack(message, messageEn, arrivalCode):
            parts.append(appLocalized("transitGuide.backOnTrack"))
            if let leg {
                parts.append(arrivalText(
                    leg, message: message, messageEn: messageEn, arrivalCode: arrivalCode,
                    remaining: nil, phase: .riding))
            }
        case .approxVehicleChanged:
            parts.append(appLocalized("transitGuide.approxVehicleChanged"))
        case .signalLost:
            // boarding의 소실은 "아직 안 탔는데 차량이 안 보인다"라 riding 문구와 다르다.
            parts.append(appLocalized(
                state?.phase == .boarding ? "transitGuide.boardingSignalLost" : "transitGuide.signalLost"))
        case .neverSeen:
            // 기본 우선순위로 둔다(A16 §3.4): 자기 소멸 버튼이 없고 포커스 이동을
            // 유발하지 않아 잠식 패턴에 해당하지 않는다.
            parts.append(appLocalized("transitGuide.neverSeen"))
        case .upstreamFailed:
            // boarding에서는 이 순간 수동 진행 수단이 조용히 선다(N3 ①) — 통지가 유일한
            // 발견 경로라 그 버튼 이름을 부른다(헌장 §3).
            parts.append(appLocalized(
                state?.phase == .boarding
                    ? "transitGuide.boardingUpstreamFailed" : "transitGuide.upstreamFailed"))
        case .signalRecovered:
            parts.append(appLocalized("transitGuide.signalRecovered"))
        case .capSlowed:
            parts.append(appLocalized("transitGuide.capSlowed"))
        case let .legAdvanced(legIndex, final):
            if final {
                // 발화는 startLeg가 stop() 뒤에 한다(B1) — 여기서 내면 세대 증가에 취소된다.
                break
            } else if let route, route.legs.indices.contains(legIndex) {
                // ⚠ **다음 구간 문맥은 통지가 말한다**(E41 a11y 감사로 철회한 축소): 이 전이의 착지
                // 대상은 상태 문장이 아니라 차량 선택 목록 라벨(E38 예외)이라, 문맥을 빼면 새 구간의
                // 승차 정류소·노선·선행 도보가 어느 채널에도 남지 않는다.
                let next = route.legs[legIndex]
                parts.append(waitContextText(next, isCurrentLeg: false))
                if next.trackMode == nil { parts.append(appLocalized("transitGuide.untrackable")) }
            }
        case .boardingReset:
            parts.append(appLocalized("transitGuide.changeBoardingDone"))
        }
        return parts.filter { !$0.isEmpty }.joined(separator: " ")
    }

    /// 「{역}에 도착했습니다.」, 추정이면 「{역}에 도착한 것 같습니다.」(A93 D5).
    private func arrivalTitle(_ leg: TransitGuideLeg, certain: Bool) -> String {
        TransitGuideTextRenderer.render(transitArrivalTitleLine(
            isEn: transitGuideIsEn, station: displayLeg(leg, useOverride: false).alight, certain: certain))
    }

    /// 도착 문장 뒤에 잇는 안내(A93 D5) — 확정 도착의 출구, 그다음 다음 구간 문맥·복합 경로의 다음 단계·말미 도보 중 하나.
    /// 도착 창과 창 없이 나가는 통지가 함께 쓴다. `includeWalk`는 앞 문장이 도보 분을 이미 말했는지를 가른다(기본값 없음).
    private func afterArrivalPieces(
        leg: TransitGuideLeg, route: TransitGuideRoute, legIndex: Int, certain: Bool, includeWalk: Bool
    ) -> [String] {
        var out: [String] = []
        // 출구 방면(E25)은 **확정** 도착에만 — 추정 도착은 전 역에서 신호를 잃은 것일 수 있어
        // 확정형 출구 안내가 잘못 내리게 한다(설계 리뷰 #14). 서버가 역 밖 하차에만 실은 값.
        if certain, let exit = displayLeg(leg, useOverride: false).exitAlight {
            out.append(TransitGuideTextRenderer.render(
                transitExitBoundLine(isEn: transitGuideIsEn, exit: exit, sentence: true)))
        }
        if AppConfig.experimentalGuideSegmentsEnabled { return out }
        if route.legs.indices.contains(legIndex + 1) {
            out.append(appLocalized(
                "transitGuide.nextLeg", waitContextText(route.legs[legIndex + 1], isCurrentLeg: false)))
        } else if let line = journeyNextStepLine {
            out.append("\(line).")
        } else if includeWalk, let walk = route.walkAfterMinutes {
            out.append("\(appLocalized("route.transit.legWalkToDestNoDistance", String(walk))).")
        }
        return out
    }

    /// 완료 문장(마지막 구간을 끝냈고 이어질 도보가 없다).
    private func finalLegText() -> String { appLocalized("transitGuide.done") }

    /// 노선·하차 전문 문맥(§6.1 M1 개정) — 추적 시작·상시 표시가 담당.
    /// `lock`은 기본값 없는 인자다(E76 후속 ⓕ): 근사 잠금 ∧ 노선 여럿이면 번호 없는 문장이라, 생략이 통과하면 모르는 번호를 말한다.
    func contextText(_ leg: TransitGuideLeg, lock: TransitLock?) -> String {
        TransitGuideTextRenderer.render(
            transitContextLine(
                isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: false),
                lineUnconfirmed: transitRideLineUnconfirmed(leg, lock: lock)))
    }

    /// leg → 표시 투영(E27 잔여 ①, spec §3.5). 조인 필드가 타입에 없어 이 아래에서는
    /// 노선명·역명을 조회 쿼리로 쓸 수 없다(1선은 구조).
    func displayLeg(_ leg: TransitGuideLeg, useOverride: Bool) -> TransitDisplayLeg {
        transitDisplayLeg(leg, boardOverrideIndex: useOverride ? boardOverrideIndex : nil)
    }

    /// boarding 문맥(N3) — 승차 정류소에서 선택 차량을 기다리는 중. 재선택 역이 있으면 그 역.
    func boardingContextText(_ leg: TransitGuideLeg) -> String {
        TransitGuideTextRenderer.render(
            transitBoardingContextLine(isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: true)))
    }

    /// 대기 문맥(§4.1): 선행 도보 + 승차 지점 + 노선.
    ///
    /// ⚠ **재선택한 기준 역이 있으면 그 역이 승차 지점이다**(A16 L3, 독립 리뷰 MAJOR).
    /// 이 문장은 상시 표시라, 조회 대상과 어긋나면 화면은 "천호역
    /// 대기"라고 말하는데 그 아래 목록은 왕십리 도착 정보인 상태가 된다. 목록 항목에
    /// 역명이 없으므로(전 목록이 한 역 기준이라는 전제) **SR 사용자에게는 이 문장이
    /// 그 화면의 유일한 역 정보원**이다.
    /// - Parameter isCurrentLeg: 이 문맥이 **지금 안내 중인 구간**을 설명하는가.
    ///   ⚠ 기본값을 두지 않는 이유: 다음 구간 안내(`nextLeg`·`legAdvanced`)가 이전
    ///   구간에서 고른 역을 말하면 안 되는데, 생략이 컴파일을 통과하면 그 결함이
    ///   조용히 들어온다([[no-default-for-safety-parameters]]).
    /// 탈 칸 문장(E95 ①) — 「빠른 환승 8-4 문.」, 마지막 구간은 「엘리베이터 3-3 문, 계단 2-4 문.」. 문안은 Kit 카탈로그
    /// `route.transit.quickBoard*` 한 자리다. 역 이름이 없어 언어 폴백이 없다. 값이 없으면 nil(부재 문구 없음).
    func quickBoardLine(_ leg: TransitGuideLeg) -> String? {
        quickBoardText(leg.quickExit, lang: AppLanguage.current)
    }

    /// 남은 정거장·환승·시간 한 줄(E95 ③, Kit `transitRemaining`). 시트 상태 문장 아래 줄과 조망 머리가 읽는다.
    /// `now`(ms)는 도착 시각의 기준이다 — 화면은 주기 갱신 시계, 기본값 없음. 줄이 없으면 nil.
    func remainingText(now: Double) -> String? {
        guard let state, let route else { return nil }
        let text = TransitGuideTextRenderer.render(transitRemainingLine(
            isEn: transitGuideIsEn,
            transitRemaining(
                route: route, legIndex: state.legIndex, phase: state.phase, remaining: state.remaining,
                hereStopIndex: viaStopHereIndex, lastMessage: state.lastMessage, signal: state.signal,
                boardStopIndex: boardOverrideIndex, nowMs: now)))
        return text.isEmpty ? nil : text
    }

    func waitContextText(_ leg: TransitGuideLeg, isCurrentLeg: Bool) -> String {
        TransitGuideTextRenderer.render(
            transitWaitContextLine(
                isEn: transitGuideIsEn, leg: displayLeg(leg, useOverride: isCurrentLeg),
                isCurrentLeg: isCurrentLeg))
    }

    /// 신호 → 상시 표시 문구. ⚠ notYetVisible은 국면으로 갈린다 — "차량 접근 대기"는
    /// 대기 국면 어휘라 승차 중에 뜨면 "아직 못 탔다"로 뒤집혀 읽힌다(A16).
    ///
    /// 승차 뒤 세 문장(미관측·소실·확인 불가)은 **수단별 키**다(A33, 웹 `signalText` 미러) — 대중교통
    /// 추적은 GPS를 쓰지 않으므로 문장이 "열차/버스 위치"를 주어로 말해야 "앱이 내 위치를 못 잡는다"로
    /// 읽히지 않는다. 3-state: 아직 안 잡힘(정상, 하차역 부근에서 등장) / 잠시 끊김 / 끝내 확인 불가.
    /// ⚠ `isTrain`에 기본값을 두지 않는다 — 생략이 컴파일을 통과하면 버스 승차에 "열차"가 조용히 붙는다.
    /// `unobserved`(비관측 잠금, A34 ①)도 같다 — 호출 지점 셋(상시 표시·복귀 통지·조망 침묵 행)이 컴파일로
    /// 강제되어야 "하차역에 가까워지면 표시됩니다"가 폴을 하지 않는 상태에서 거짓으로 남지 않는다(리뷰 M1).
    /// 도착 국면은 신호와 무관하게 "하차 지점 도착."(관측·선언 공통, A37 ②).
    func signalStatusText(
        _ signal: TransitSignal, phase: TransitPhase, isTrain: Bool, unobserved: Bool
    ) -> String {
        if unobserved, phase == .riding {
            return isTrain
                ? appLocalized("transitGuide.stateRidingUnobserved")
                : appLocalized("transitGuide.stateRidingUnobservedBus")
        }
        if phase == .arrived { return appLocalized("transitGuide.stateArrived") }
        // 키는 리터럴로 쓴다 — 카탈로그 키 린터(`check-xcstrings-keys.mjs`)가 보간 키를 못 본다.
        return switch signal {
        case .tracking:
            phase == .boarding
                ? appLocalized("transitGuide.stateApproaching")
                : appLocalized("transitGuide.stateTracking")
        case .notYetVisible:
            switch phase {
            case .riding:
                isTrain
                    ? appLocalized("transitGuide.stateRidingNotYetVisible")
                    : appLocalized("transitGuide.stateRidingNotYetVisibleBus")
            case .boarding: appLocalized("transitGuide.stateBoardingNotYetVisible")
            default: appLocalized("transitGuide.stateNotYetVisible")
            }
        case .neverSeen:
            isTrain
                ? appLocalized("transitGuide.stateNeverSeen")
                : appLocalized("transitGuide.stateNeverSeenBus")
        case .signalLost:
            isTrain
                ? appLocalized("transitGuide.stateSignalLost")
                : appLocalized("transitGuide.stateSignalLostBus")
        case .upstreamFailed: appLocalized("transitGuide.stateUpstreamFailed")
        case .untrackable: appLocalized("transitGuide.stateUntrackable")
        }
    }

    private func nowMs() -> Double {
        Date().timeIntervalSince1970 * 1000
    }

    /// 세션 밖 오케스트레이터(`GuideSession`)의 통지 창구 — 승차 전 도보 시작·취소·불가 문장(A25).
    /// 같은 억제 규칙을 지난다. 분류는 호출부가 밝힌다(E53 spec §3.3).
    /// ⚠ `highPriority`는 기본값 없음 — 환승 도보 시작(E73)은 시트가 내려가 커서가 옮겨 가는 자리라 `.high`다.
    func announceExternal(_ message: String, highPriority: Bool, speechClass: GuideSpeechClass) {
        announce(message, highPriority: highPriority, speechClass: speechClass)
    }

    /// 자동 통지 창구(spec 2026-08-14 §4-6 동형). 안내 효과음이 재생 중이면 그 소리가 끝난 뒤에
    /// 게시한다(지연·latest-wins·세대는 `DeferredAnnouncer` 소유). 하차 임박·도착만 .high(§6.1).
    /// `speechClass`는 기본값 없는 필수 인자다(E53 spec §3 — 백그라운드에서 말하는가를 가른다). 이벤트는 Kit
    /// `transitEventSpeechClass`가 정본이다.
    private func announce(_ message: String, highPriority: Bool = false, speechClass: GuideSpeechClass) {
        deferredAnnouncer.announce(message, highPriority: highPriority, speechClass: speechClass)
    }

    /// 사용자 활성화의 **직접 응답** 전용 즉시 창구(새로고침 응답·재조회 통지·경로 교체).
    /// 즉시성이 문장의 본질이라 톤과 겹치더라도 미루지 않고, 보류 슬롯은 진입 즉시 버린다.
    private func announceNow(_ message: String, highPriority: Bool = false) {
        deferredAnnouncer.announceNow(message, highPriority: highPriority)
    }

    /// 실제 게시. 지연은 타이밍만 바꾸고 억제 계약은 바꾸지 않는다 — 대기가 끝난 게시 시도도
    /// 같은 가드를 지난다. 반환 = 실제로 게시했는가.
    @discardableResult
    private func post(
        _ message: String, highPriority: Bool, bypassSuppression: Bool,
        speechClass: GuideSpeechClass, onLateDrop: (() -> Void)?
    ) -> Bool {
        // 검색 시트(받아쓰기 마이크)가 열린 동안은 발화 0(스펙 §5.4) — 마지막 문장은 해제 시 복구(W2).
        guard bypassSuppression || !outputSuppressed else {
            droppedWhileSuppressed = (message, speechClass)
            return false
        }
        // 채널 선택은 게시 시점 상태로(E53 spec §2, 판정은 Kit). 백그라운드에서 버리는 문장은 **발화만** 막는다(E36
        // §4.2.4, BeaconModel 동형 — 백그라운드 무발화는 실측이지 API 계약이 아니라 명시 게이트로). 복귀 시 현재 상태
        // 하나만 낭독한다(`missedAnnouncement`). 정식판은 토글 실효값이 거짓이라 종전 그대로다.
        let channel = GuideSpeechOutput.channel(
            speechClass, foregroundDeviceSpeech: false, backgroundAudible: tones.isBackgroundAudible,
            askWindowActive: false, deviceOverVoiceOver: false)
        // 도착 문장의 게시 시점이 곧 도착 창이 설 때다(A93 D6). VoiceOver가 창을 읽으면 같은 내용을 통지하지 않는다 — VoiceOver가
        // 꺼져 있거나 기기 음성으로 나가면 통지도 그대로 낸다.
        if message == arrivalText {
            arrivalSettled = true
            if channel == .voiceOver, UIAccessibility.isVoiceOverRunning, arrivalPromptPresented { return true }
        }
        // 계측(E53 실사용 판정 — 백그라운드 문장 빈도): 전경 VoiceOver 게시는 종전처럼 남기지 않고 백그라운드 판정만.
        if !GuideSpeechOutput.isForeground {
            transitGuideLog("bgSpeech channel=\(channel.rawValue) class=\(speechClass.rawValue) text=\(message)")
        }
        switch channel {
        case .voiceOver:
            GuideSpeechOutput.postVoiceOver(spokenUnits(message), highPriority: highPriority)
            return true
        case .device:
            // 들은 문장을 복귀 때 또 말하지 않는다(E53 §4.3). 대기 칸이 나중에 버리면 상환 표식과 장부(latch)를 되살린다.
            missedAnnouncement = false
            deviceSpeech.submit(
                spokenUnits(message), highPriority: highPriority, protected: false,
                bypassSuppression: bypassSuppression, speechClass: speechClass,
                onDropped: { [weak self] reason in
                    // 교체(더 새 문장이 이었다)는 상환 표식을 세우지 않는다 — 설계 리뷰 M1. 장부는 어느 쪽이든 되살린다.
                    if reason == .undelivered { self?.missedAnnouncement = true }
                    onLateDrop?()
                })
            return true
        case .drop:
            missedAnnouncement = true
            return false
        }
    }
}
