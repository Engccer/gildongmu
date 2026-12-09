import AVFoundation
import CoreLocation
import CoreMotion
import GildongmuKit
import SwiftUI
import UIKit

/// 나들이 — 도착지 없는 도보 안내의 세션 모델(E51, spec `2026-09-26-outing-mode-design.md`).
///
/// 도보 안내(`BeaconModel`)와 **다른 모델**이다: 그쪽은 `StartRequest.dest`가 필수이고 fix 처리·종료 화면·
/// 띠바 문구가 목적지에 결박돼 있어, 늘리면 목적지 가드를 하나씩 풀어야 한다(spec §4). 부품(위치 스트림·
/// 만보계·톤 재생기·기기 음성·둘러보기·역지오코딩)은 재사용하고, **판정은 전부 Kit 순수 함수**다
/// (`OutingProjection`·`OutingPassBy`·`OutingRequery`·`OutingOrigin`·`OutingDistanceTone`·`OutingLandmark`).
/// 이 파일은 I/O와 상태 보관만 한다.
///
/// 세션 수명: 시작은 `GuideSession.startOuting` 한 곳, 단일 세션 잠금은 `GuideSessionCoordinator.claim`
/// 공유, 귀환은 `GuideSession.acceptOutingReturn`이 도보 안내로 인계한다(A25 동형).
///
/// ⚠ **백그라운드 음성은 명시 예외다**(spec §7.3): 도보 안내는 백그라운드에서 소리만 내지만 나들이는
/// 지나침이 한 번뿐이고 주변을 듣는 것이 목적이라 문장을 기기 음성으로 낸다. 전경 ∧ VoiceOver면
/// VoiceOver 창구로 — 두 목소리가 겹치지 않게 채널은 게시 시점에 하나만 고른다(`post`).
@Observable @MainActor
final class OutingModel {
    enum Status: Equatable { case idle, tracking }

    /// 종료 화면(spec §8.3). 세션이 끝나도 걸음 요약과 귀환 버튼을 남긴다. 소거는 "닫기"(`clearEnd`)·
    /// 새 세션·귀환 인계·백그라운드 뒤 30분 만료뿐.
    struct EndScreen: Equatable {
        let reason: String
        let health: WalkHealthSummary?
        /// 귀환 목표(출발점이 확정됐을 때만).
        let origin: ReturnTarget?
    }

    struct ReturnTarget: Equatable {
        let lat: Double
        let lng: Double
        let label: String
    }

    private(set) var status: Status = .idle
    /// 시작 재진입·권한 대기 창. `GuideSession.isActive`가 함께 본다(그 창에서 다른 시작이 통과하지 않게).
    private(set) var starting = false
    var isTracking: Bool { status == .tracking }
    private(set) var endScreen: EndScreen?
    /// 받아쓰기·검색 시트가 켜는 출력 억제(톤·문장). 세션 경계에서 해제한다.
    ///
    /// 막힘이 풀리는 길은 여럿이지만(받아쓰기의 끝남·취소·실패, 세대가 어긋난 시작을 정리한 취소, 시트 닫힘) 전부 이
    /// 값이 참에서 거짓으로 바뀌는 한 자리를 지난다 — 막힌 동안 쥔 횡단보도 경고를 여기서 낸다(E82 V25·V26).
    var outputSuppressed = false {
        didSet {
            tones.isSuppressed = outputSuppressed
            if oldValue, !outputSuppressed { releaseHeldCrosswalk() }
        }
    }

    // MARK: 출발점

    private(set) var origin: RouteOriginFix?
    /// 출발점 역지오코딩 라벨. nil이면 "출발점"으로 부른다(조회 중·실패 공통 — 귀환은 좌표로 동작한다).
    private(set) var originLabel: String?
    /// 출발점 라벨 조회가 끝났는가(성공·실패). 끝나기 전엔 상태 행이 "출발점 잡는 중"을 유지한다 — 확정 순간과
    /// 라벨 도착 순간에 착지 행이 두 번 바뀌지 않게(접근성 감사 m4). 귀환 버튼은 좌표만 있으면 되므로 `origin`을 본다.
    private(set) var originLabelDone = false
    private var originBest: RouteOriginFix?
    private var originBestAt: Double?

    // MARK: 걸음

    /// 만보계 누적 거리(m). nil = 아직 값이 없다(권한 거부·미지원이면 계속 nil).
    private(set) var walkedMeters: Double?
    private(set) var pedometerUnavailable = false
    private var liveHealthSample: (steps: Int, distance: Double?)?
    private let pedometer: PedometerQuerying

    // MARK: 방위·주변

    private var derivation = initialDerivationState
    private var headingState = OutingHeadingState()
    private var motionState = MotionJudgeState.initial
    private(set) var heading: OutingHeading = .none
    /// 둘러보기 장소(id 키, 재조회를 넘어 누적 — 조망·지나침 판정이 목록 교체로 관계를 잃지 않게).
    private(set) var places: [String: SurroundingPlace] = [:]
    /// 마지막 fix에서의 진행축 관계(장소 id 키). 지나침 판정의 `previous`이자 조망의 원천.
    private(set) var relations: [String: OutingRelation] = [:]
    /// 지나쳤지만 아직 말하지 못한 가게의 묶음과 「말했다」 표시(E82 V4·V5, Kit `OutingBundle`). 가게는 문장이 아니라 id로
    /// 쥐고, 문장은 채널이 빌 때 그 순간의 위치와 방향으로 만든다(`flushAmbient`).
    private var bundle = OutingBundle()
    /// 아파트 단지의 모양(E82 아파트, spec 2026-12-09 §3, 실험판 전용). 이름·기록은 `places`에 함께 두고 여기엔 점들과 큰 단지
    /// 여부만 쥔다. `relations`의 단지 값은 점들을 합친 관계 하나다.
    private var apartmentShapes: [String: OutingApartment] = [:]
    private var apartmentPass = OutingApartmentPassState()
    /// 아파트 원천 상태. 실패면 윗줄이 「이정표 없음」을 말하지 않는다(`outingLandmarkListStatus`).
    private var apartmentsStatus: OutingApartmentsStatus = .absent
    /// 「방금 말한 것」 기록(E82 V10) — 끝까지 말한 문장과 말하지 못하고 지나온 가게. 세션 메모리에만 있고 세션이
    /// 끝나면 지운다(가게 이름·좌표가 들어 있다). 시트가 이 값으로 목록을 그린다.
    private(set) var history = OutingHistory()
    // MARK: 말로 묻기 (E82 S6, spec §3.3 V14~V24·V28~V30)

    /// 묻기 국면. `waiting`(질문을 보내고 첫 문장을 기다림)·`reading`(답·실패 문장을 읽음) 동안이 묻고 답하는 구간이다
    /// (V0c — 전경에서 VoiceOver가 켜져 있어도 기기 음성 한 채널, 주변 문장은 묶음에 쌓인다 V28).
    enum AskPhase: Equatable { case idle, waiting, reading }
    private(set) var askPhase: AskPhase = .idle
    /// 받아쓰기(V14·V15) — 시트가 아니라 모델이 소유한다(시트를 내려도 이어진다). 세션이 끝나면 거둔다.
    @ObservationIgnored let speech = SpeechService()
    /// 마지막 답 아래의 버튼 재료(V21·V22) — 그 답의 기록 줄 순번에 붙는다. 다음 질문·세션 끝에서 지운다.
    struct AskFollowUp: Equatable {
        let entryID: Int
        /// 경로 도구가 낸 수단 버튼(도착지별 묶음, E83 `routeStartCardGroups`).
        let routeGroups: [RouteStartCardGroup]
        /// 제안 도구가 지목한 가게 — 「도보 안내 시작」 하나다.
        let proposal: OutingHistoryPlace?
    }
    private(set) var askFollowUp: AskFollowUp?
    /// 답 줄에 나온 장소(답의 기록 순번 → 장소, spec 2026-12-09 A6·A9) — 「물어본 것」 줄의 밀기 동작과 다음 질문의 가리킬 수 있는 곳.
    /// 실험판만 채워진다. 기록과 같은 축이라 세션이 끝나면 지운다(기록 순번이 처음으로 돌아간다).
    private(set) var answerPlaces: [Int: [OutingHistoryPlace]] = [:]
    /// 나들이 시트 위에 겹쳐 여는 장소 상세(spec 2026-12-09 A10). 시트가 이 값으로 연다.
    var detailPlace: Place?
    /// 말로 한 동작 가운데 답 문장이 끝난 뒤 할 일(전화 열기·상세 열기, A13) — 묻고 답하는 구간이 끝날 때 한 번 한다.
    @ObservationIgnored private var afterAnswer: (() -> Void)?
    /// 질문의 세대(V15) — 거둔 요청의 늦은 이벤트·시한·끝 신호를 버린다.
    private var askEpoch = 0
    @ObservationIgnored private var askTask: Task<Void, Never>?
    @ObservationIgnored private var askTimeoutTask: Task<Void, Never>?
    /// 묻고 답하는 구간 전체의 상한(질문 뒤 90초). 다른 화면의 받아쓰기가 출력 억제를 오래 쥐면 답이 기다리는 동안 주변 묶음
    /// 보류(V28)가 끝없이 이어진다 — 넘으면 남은 문장을 버리고 구간을 닫는다(답의 글은 기록 목록에 있다).
    @ObservationIgnored private var askWindowCapTask: Task<Void, Never>?
    private var askReader = VergiliusReader()
    /// 읽을 줄 — 한 문장씩 낸다(기기 음성 대기 칸은 한 칸이라 미리 넣으면 앞 문장이 사라진다).
    private var answerQueue: [String] = []
    /// 채널에 실려 끝 신호를 기다리는 답 문장의 표식.
    private var answerInFlight: Int?
    /// 끝 신호가 오지 않는 답 문장의 상한(주변 문장과 같은 30초) — 넘으면 끊긴 것으로 친다. 구간이 열린 채 남으면 주변 묶음이
    /// 세션 끝까지 보류된다(V28).
    @ObservationIgnored private var answerInFlightTimeout: Task<Void, Never>?
    private var answerSentenceSeq = 0
    /// 끊긴 답 문장을 한 번 다시 읽었는가(질문마다 한 번 — 횡단보도 경고가 끊은 문장을 경고 뒤에 다시 읽는다, V29).
    private var answerRetried = false
    /// 두 번 끊겨 읽기를 그만뒀다 — 나머지는 기록 목록에 글로 남는다.
    private var answerAbandoned = false
    /// 서버가 끝을 알렸다(done·실패). 읽을 줄이 비면 구간이 끝난다.
    private var answerStreamDone = false
    /// 서버가 연 답변 모델(세션마다 한 번 묻는다, V23). nil이면 아직 묻지 않았거나 실패했다.
    @ObservationIgnored private var providerChoices: [String]?
    /// 대기음 재생기(V30) — 안내 효과음 재생기와 따로다. 경고가 오면 멈춘다.
    @ObservationIgnored private var waitPlayer: AVAudioPlayer?
    private let vergilius = VergiliusService(baseURL: AppConfig.apiBaseURL)

    /// 채널에 실려 끝 신호(말했다·버림)를 기다리는 주변 문장 하나. 있는 동안은 다음 주변 문장을 내지 않는다.
    /// `record`·`line`: 끝까지 말해졌을 때 기록에 적을 재료(한 줄 문장의 재료, 묶음 문장의 좌우 배치).
    /// `cutByGuide`: 이 문장이 실린 동안 안내가 스스로 더 높은 서열의 문장(횡단보도·갈림길·종료)을 냈다 — 그 문장이
    /// 끊은 것이니 끊김 횟수에 세지 않는다(사용자의 화면 탐색 낭독이 끊은 것만 센다).
    private var ambientInFlight: (
        at: Double, isBundle: Bool, text: String, retried: Bool, cutByGuide: Bool,
        record: OutingHistoryContent?, line: OutingBundleLine?
    )?
    /// 주변 문장의 세대 — 끝난 세션이나 이미 닫은 문장의 늦은 끝 신호를 버린다.
    private var ambientEpoch = 0
    /// 끝 신호가 이 시간 안에 오지 않은 주변 문장은 말하지 않은 것으로 닫는다(초). VoiceOver 통지의 전달 장부 만료
    /// (`VoiceOverDeliveryLedger.maxExpirySeconds` 30초)보다 길다 — 채널이 닫아 주는 것이 먼저고 이것은 마지막 안전망이다.
    private let ambientSettleLimit = 45.0
    /// 주변 문장이 끊기거나 버려진 뒤 다음 주변 문장을 미루는 시각. 끊은 쪽(안전 문장, 사용자의 화면 탐색 낭독)이 말하는
    /// 동안 같은 묶음을 매 fix 다시 밀어 넣지 않는다. 가게 묶음은 끊길수록 길게 쉬고(3·6·12초) 세 번 끊긴 가게는
    /// 「지나옴」으로 넘긴다(Kit `OutingBundle.finishDropped`). 도로명·출발점 문장은 보호 창만큼 쉰다.
    private var ambientHoldUntil: Double = 0
    /// 횡단보도 후보(OSM·서울 도보 네트워크·탐침을 좌표 근접으로 합친 것, id는 좌표 유도 — `outingMergeCrosswalks`).
    private var crosswalks: [String: OutingCrosswalk] = [:]
    private var audioSignals: [RoutePoint] = []
    /// 횡단보도 예고 장부(Kit `OutingCrosswalkLedger`): 끝까지 말한 것·낸 채 끝 신호를 기다리는 것·쥔 것·진동을 낸 것
    /// (E82 V0a·V25). 「말했다」는 끝 신호에서만 선다.
    private var crosswalkLedger = OutingCrosswalkLedger()
    /// 쥔 횡단보도를 다시 낼 예약(풀림 지연 또는 버림 뒤 재시도) — 한 번에 하나다. 세션 경계에서 취소한다.
    @ObservationIgnored private var heldCrosswalkTask: Task<Void, Never>?
    /// VoiceOver 대기열 뒤(낮은 우선순위)로 낼 문장 — 막힘이 풀려 내는 횡단보도 경고다(`post`가 한 번 소비한다).
    @ObservationIgnored private var queuedText: String?
    /// 교차점 후보(OSM 도로망·서울 도보 네트워크·탐침 꺾임 지점, `outingMergeJunctions`). 세션 메모리에만 — 탐침 결과를
    /// 디스크에 남기지 않는다(카카오 약관, spec §6.6).
    private var junctions: [String: OutingJunction] = [:]
    private var spokenJunctions: Set<String> = []
    private var lastJunctionNoticeAt: Double?
    /// 마지막 탐침 시도 좌표 — 직선 `outingProbeDistanceMeters`마다 1건(`outingProbeStep`, 실패도 같은 간격).
    private var lastProbe: RoutePoint?
    /// 탐침 연속 실패 수. 키 없음(404)·한국 밖은 곧장 상한으로 둔다(그 세션은 다시 묻지 않는다).
    private var probeFailures = 0
    /// 탐침을 끈 사유(로그 `probe=off(none|fail)` — 키 없음·옛 서버·한국 밖과 연속 실패를 가른다).
    private var probeOffReason: String?
    /// 마지막으로 주변 문장(지나침·도로명·출발점)을 실제로 게시한 시각 — 교차로 예고가 그 직후 3초 안에 끼어들어 말하던
    /// 문장을 끊지 않게(`outingJunctionAfterAmbientSeconds`, 접근성 감사 M1).
    private var lastAmbientAt: Double?
    /// 예고 로그의 세션 순번(좌표 유도 id 대신 — id에 좌표가 들어 있어 탐침 좌표가 로그(디스크)에 남는다, 설계 리뷰 M6).
    private var nodeLogSeq: [String: Int] = [:]
    private(set) var surroundingsStatus: OutingSurroundingsStatus = .loading
    private var surroundingsFailures = 0
    private var lastQuery: RoutePoint?
    /// 직전 조회가 실패한 시각 — 제자리에서도 재시도한다(`outingRequeryStep`).
    private var lastQueryFailedAt: Double?
    private var queryTask: Task<Void, Never>?
    private var road = OutingRoadState()
    /// 앞 상황 두 줄의 재료(E82 판정 4, Kit `outingAheadPick`) — 매 fix 정한다. 방위가 valid가 아니면 nil이고, 그동안 두 줄은
    /// 「앞」을 말하지 않는다(첫 판 판정 3).
    private(set) var aheadPick: OutingAheadPick?
    /// 걷던 중 위치가 끊겨 앞 상황을 내린 상태(E82 위원장 판정 2026-11-17, Kit `outingAheadLocationLost`). 내리는 자리
    /// `dropStaleAhead`가 세우고, 다음 쓸 수 있는 fix가 방위를 다시 정하는 자리에서 내린다. 두 줄은 이 동안
    /// 「마지막 진행 방향 {방위}」·「위치 확인 중」이다.
    private(set) var aheadLocationLost = false
    /// 보행 노드(횡단보도·교차로) 원천의 준비 상태(마지막 조회 결과, Kit `outingNodesStatus`). 아랫줄의 「없음」은 이것도 준비일 때만.
    private(set) var nodesStatus: OutingSurroundingsStatus = .loading
    private(set) var lastFix: (lat: Double, lng: Double, accuracy: Double)?
    /// 잠금·백그라운드에서 소리가 날 수 없는 상태(오디오 세션 승격 실패·지연). 나들이는 화면이 꺼진 뒤 기기 음성으로
    /// 주변을 말하는 것이 핵심이라 도보 안내와 같은 문장으로 알리고 시트에 행으로 남긴다(spec §13).
    private(set) var soundDegraded = false
    private var silencedNoticed = false
    /// 시작 문장이 나갔는가 — 그 뒤의 무음 전이(인터럽션·route 변경 뒤 재승격 실패)는 따로 알린다.
    private var startAnnounced = false
    /// 안전 문장(시작·횡단보도)과 교차로 예고가 나간 뒤 이 시각까지는 주변 문장을 미룬다 — 두 대기 칸(톤 뒤 지연·기기 음성)이
    /// 모두 새 문장이 옛 문장을 버리는 방식이라, 같은 fix의 지나침이 횡단보도 예고를 지울 수 있다(spec 준수 리뷰 M-2).
    private var protectedUntil: Double = 0
    private var deferredLow: String?
    /// `deferredLow`가 끝까지 말해지면 기록에 적을 재료(도로명). 출발점 상태 문장은 적지 않는다(nil).
    private var deferredLowRecord: OutingHistoryContent?
    /// `deferredLow`가 한 번 버려져 다시 넣은 문장인가 — 도로명·출발점 문장은 한 번만 다시 낸다(끝 신호가 오지 않는
    /// 채널에서 같은 문장이 되풀이되지 않게).
    private var deferredLowRetried = false
    /// 마지막 안전 문장 — 기기 음성 대기 칸이 유효 시간에서 제외한다(버려지면 안 되는 문장).
    private var protectedText: String?

    // MARK: 세션 기계

    private var sessionToken: Int?
    private var startTask: Task<Void, Never>?
    private var watchdog: Task<Void, Never>?
    private var startedAt: Double?
    private var lastFixAt: Double?
    private var lastStaleNoticeAt: Double?
    private var sessionProgressAnchor: RoutePoint?
    private var sessionLastProgressAt: Double?
    private var toneState = ToneLayerState.initial
    private var lastBeepMeters: Double = 0
    private var wasBackgrounded = false
    private var endedAt: ContinuousClock.Instant?
    private var uptimeNow: Double { ProcessInfo.processInfo.systemUptime }
    private var isForeground: Bool { UIApplication.shared.applicationState != .background }

    private let tones = BeaconTonePlayer(label: "outing")
    /// 톤 뒤 발화 지연(spec 2026-08-14 `speechDeferStep`) — 두 채널 공통의 앞단.
    @ObservationIgnored private lazy var announcer = DeferredAnnouncer(
        clock: { ProcessInfo.processInfo.systemUptime },
        toneEndsAt: { [weak self] in self?.tones.toneEndsAt },
        post: { [weak self] text, high, bypass, speechClass, onLateDrop in
            self?.post(
                text, highPriority: high, bypassSuppression: bypass, speechClass: speechClass,
                onLateDrop: onLateDrop) ?? false
        }
    )
    /// 기기 음성 대기 한 칸(spec §7.3 — 선점하지 않는다, 유효 6초, 꺼낼 때 채널 재선택). E53(2026-09-30)부터 세 안내
    /// 모델이 같은 Kit 타입(`DeviceSpeechQueue`)을 쓴다. 나들이만 전경 ∧ VoiceOver 꺼짐에서도 기기 음성이다.
    @ObservationIgnored private lazy var deviceSpeech = GuideSpeechOutput.makeDeviceQueue(
        foregroundDeviceSpeech: true,
        isSuppressed: { [weak self] in self?.outputSuppressed ?? true },
        toneEndsAt: { [weak self] in self?.tones.toneEndsAt },
        backgroundAudible: { [weak self] in self?.tones.isBackgroundAudible ?? false },
        askWindowActive: { [weak self] in (self?.askPhase ?? .idle) != .idle },
        // 칸에 든 문장은 자동 안내로 본다(E82 판정 7): 전이 문장(종료·복귀 상환)은 `.high`라 대기 칸에 서지 않고 선점하며, 전경
        // VoiceOver에서는 시작·응답 문장이 VoiceOver로 나가 칸에 들지 않는다. 단 백그라운드에서 말하던 종료 사유 문장은 전경
        // 복귀 때 이 판정을 타서, 스위치가 켜져 있으면 VoiceOver로 넘기지 않고 기기 음성으로 끝까지 말한다(문장 손실 없음).
        deviceOverVoiceOver: {
            outingDeviceOverVoiceOver(
                switchEnabled: GuideSpeechOutput.outingForegroundSpeechEnabled, origin: .automatic)
        }
    )
    /// 전하지 못한 종료 사유 문장(E53 spec §3.4, 설계 리뷰 M6) — 백그라운드에서 버려진(안전망 종료는 미룸 문장, 토글 끔이면
    /// 전부) 종료 문장을 복귀 때 한 번 갚는다. 종료 화면이 없는 종료(출발점 미확정 ∧ 의미 없는 걸음)도 갚아야 해서 화면이
    /// 아니라 이 장부에 건다. 30분이 지나면(`isEndScreenStale`) 갚지 않는다 — 맥락 밖 낭독. 새 세션 시작이 지운다.
    private var owedEndReason: (text: String, at: ContinuousClock.Instant)?
    /// 보호 창(초) — 시작·횡단보도 문장 뒤 주변 문장을 미루는 길이.
    private let protectSeconds = 3.0

    /// 무-fix 톤 임계·약신호 통지·재통지(초) — 도보 안내 `BeaconModel`과 같은 값.
    private let noFixSeconds = 8.0
    private let noFixTimeout = 15.0
    private let staleRenotifyInterval = 30.0

    private let nearby = NearbyService(client: APIClient(baseURL: AppConfig.apiBaseURL))
    private let walkInfra = WalkInfraService(client: APIClient(baseURL: AppConfig.apiBaseURL))
    private let search = SearchService(client: APIClient(baseURL: AppConfig.apiBaseURL))

    init(pedometer: PedometerQuerying = PedometerService()) {
        self.pedometer = pedometer
    }

    /// 낭독 단계(설정은 시트의 `@AppStorage`, 매 판정 시 읽는다).
    private var narration: OutingNarration {
        OutingNarration(rawValue: UserDefaults.standard.string(forKey: OutingNarration.storageKey) ?? "")
            ?? .default
    }

    /// 귀환 목표 — 세션 중이면 확정된 출발점, 종료 화면이면 그 화면의 것.
    var returnTarget: ReturnTarget? {
        if isTracking, let origin { return ReturnTarget(lat: origin.lat, lng: origin.lng, label: originDisplayName) }
        return endScreen?.origin
    }

    var originDisplayName: String { originLabel ?? appLocalized("ios.outing.originFallback") }

    // MARK: - 시작

    /// `GuideSession.startOuting`만 부른다(거부 게이트는 그쪽).
    func requestStart() {
        guard !starting, !isTracking else { return }
        starting = true
        startTask = Task { [weak self] in
            await self?.start()
            self?.starting = false
        }
    }

    private func start() async {
        // 권한·정밀 위치 검사는 claim **앞**(도보 안내 순서, spec §5.1). 실패 문장은 도보 안내와 같다(§12).
        guard LocationService.shared.isLocationServiceEnabled else { return refuse("beacon.weak") }
        switch LocationService.shared.authorizationSnapshot {
        case .denied, .restricted: return refuse("beacon.denied")
        case .notDetermined:
            await LocationService.shared.primeAuthorization()
            guard !Task.isCancelled else { return }
            switch LocationService.shared.authorizationSnapshot {
            case .authorizedWhenInUse, .authorizedAlways: break
            default: return refuse("beacon.denied")
            }
        default: break
        }
        guard LocationService.shared.accuracySnapshot != .reducedAccuracy else { return refuse("beacon.reduced") }
        guard !Task.isCancelled else { return }
        guard let token = GuideSession.shared.coordinator.claim(stop: { [weak self] in self?.stop() }) else {
            return refuse("guide.alreadyActive")
        }
        sessionToken = token
        announcer.advanceGeneration()
        deviceSpeech.reset()
        owedEndReason = nil
        resetSessionState()
        clearEnd()
        startedAt = uptimeNow
        status = .tracking
        outputSuppressed = false
        UIApplication.shared.isIdleTimerDisabled = true
        guideDiagLog("outingStart")

        let sessionStart = Date()
        pedometer.requestAuthorizationIfNeeded()
        pedometerUnavailable = !CMPedometer.isStepCountingAvailable()
            || [.denied, .restricted].contains(CMPedometer.authorizationStatus())
        pedometer.startLiveUpdates(from: sessionStart) { [weak self] steps, distance in
            guard let self, self.isTracking else { return }
            self.handlePedometer(steps: steps, distance: distance)
        }

        tones.beginSession()
        playTone(.start)  // 가청 판정(`soundDegraded`)도 여기서 처음 선다 — 통지는 아래 시작 문장이 함께 낸다
        LocationService.shared.startBeaconUpdates(
            onFix: { [weak self] fix in self?.handle(fix: fix) },
            onError: { [weak self] code in self?.handle(locationError: code) },
            onAuthChange: { [weak self] status in self?.handle(authorization: status) },
            onAccuracyChange: { [weak self] accuracy in self?.handle(accuracy: accuracy) }
        )
        startWatchdog()
        // 전경 VoiceOver에선 시트 제목과 상태 행 착지가 시작을 알린다 — 통지는 착지와 경합만 한다(접근성 감사 m2).
        // VoiceOver가 꺼졌거나 백그라운드에서 시작한 경우에만 기기 음성으로 말한다. 잠금 무음 경고는 시작 문장과 **한
        // 문장**으로 낸다 — 따로 내면 지연 슬롯의 최신 우선 규칙에 경고가 지워진다(구현 검증 N3).
        let warning = soundDegraded ? appLocalized("ios.beacon.soundBackgroundUnavailable") : nil
        if soundDegraded { ResultHaptic.fire(.attention) }
        if !(isForeground && UIAccessibility.isVoiceOverRunning) {
            sayProtected(
                [appLocalized("ios.outing.started"), warning].compactMap { $0 }.joined(separator: ". "), record: nil,
                origin: .transition)
        } else if let warning {
            sayProtected(warning, record: nil, origin: .transition)
        }
        startAnnounced = true
    }

    /// 시작 거절 — 버튼 활성화의 직접 응답이라 `.high`(헌장 §5).
    private func refuse(_ key: String) {
        announcer.announceNow(appLocalized(key), highPriority: true, bypassSuppression: true)
    }

    private func resetSessionState() {
        origin = nil
        originLabel = nil
        originLabelDone = false
        originBest = nil
        originBestAt = nil
        walkedMeters = nil
        pedometerUnavailable = false
        liveHealthSample = nil
        derivation = initialDerivationState
        headingState = OutingHeadingState()
        motionState = .initial
        heading = .none
        places = [:]
        relations = [:]
        apartmentShapes = [:]
        apartmentPass = OutingApartmentPassState()
        apartmentsStatus = .absent
        resetAmbient()
        history.clear()
        answerPlaces = [:]
        // 지난 나들이의 상세가 새 세션 시트에 뜨지 않게(종료 뒤에는 둘러보기처럼 열린 채 두고 닫을 때 착지한다).
        detailPlace = nil
        crosswalks = [:]
        audioSignals = []
        crosswalkLedger = OutingCrosswalkLedger()
        heldCrosswalkTask?.cancel()
        heldCrosswalkTask = nil
        junctions = [:]
        spokenJunctions = []
        lastJunctionNoticeAt = nil
        lastProbe = nil
        probeFailures = 0
        probeOffReason = nil
        lastAmbientAt = nil
        nodeLogSeq = [:]
        surroundingsStatus = .loading
        surroundingsFailures = 0
        nodesStatus = .loading
        lastQuery = nil
        lastQueryFailedAt = nil
        queryTask?.cancel()
        queryTask = nil
        road = OutingRoadState()
        aheadPick = nil
        aheadLocationLost = false
        lastFix = nil
        lastFixAt = nil
        lastStaleNoticeAt = nil
        sessionProgressAnchor = nil
        sessionLastProgressAt = nil
        toneState = .initial
        lastBeepMeters = 0
        soundDegraded = false
        silencedNoticed = false
        startAnnounced = false
        protectedUntil = 0
        deferredLow = nil
        providerChoices = nil
        deviceSpeech.reset()
    }

    // MARK: - 종료

    /// 세션 정리(세 종료 경로 공통). 종료 화면은 호출부가 정한다. `holdSeconds`는 이어질 종료 문장이 말하기 시작할 때까지
    /// 오디오 원복을 붙드는 다리다 — 그 뒤는 `endSession`의 발화 대기가 문장이 끝날 때까지 잇는다(E53 §7).
    func stop(playStopTone: Bool = false, holdSeconds: Double = 0) {
        // 보류 문장 폐기 — 종료 뒤에 끝난 세션의 지나침이 나오지 않게(도보 `stop()` 동형). 종료 문장은 이 호출 **뒤에**
        // 새로 예약되므로 소실되지 않는다(호출 순서가 계약).
        announcer.advanceGeneration()
        deviceSpeech.reset()
        resetAmbient()
        // 기다리던 질문과 받아쓰기를 거둔다(V15) — 끝난 세션에 늦은 답이 읽히지 않게.
        withdrawPendingRequest()
        askFollowUp = nil
        // 멱등: 이미 끝난 세션(종료 화면 → 귀환)에서 다시 불려도 오디오·위치를 두 번 원복하지 않는다 — 두 번째
        // `endSession(0)`이 첫 번째가 미룬 원복보다 먼저 떨어져 종료 문장을 자른다(구현 리뷰 m3).
        let wasActive = isTracking || starting || sessionToken != nil
        if let token = sessionToken {
            sessionToken = nil
            GuideSession.shared.coordinator.release(token)
        }
        startTask?.cancel()
        startTask = nil
        starting = false
        watchdog?.cancel()
        watchdog = nil
        queryTask?.cancel()
        queryTask = nil
        // 탐침 결과(카카오)는 세션 메모리에만 — 세션이 끝나면 다음 시작을 기다리지 않고 버린다(spec §6.6, spec 리뷰 MAJOR-1).
        // 횡단보도·교차점 후보와 그 id 집합(좌표 유도 id라 탐침 좌표가 들어 있다)을 함께 비운다(종료 화면·귀환 인계는 쓰지 않는다).
        crosswalks = [:]
        junctions = [:]
        crosswalkLedger = OutingCrosswalkLedger()
        heldCrosswalkTask?.cancel()
        heldCrosswalkTask = nil
        spokenJunctions = []
        nodeLogSeq = [:]
        lastProbe = nil
        // 둘러보기 장소(카카오)와 거기서 유도한 관계·이름 문장도 같은 축(E58 후속 ④): 종료 화면은 사유·걸음 요약·출발점만
        // 읽으므로 종료 즉시 비운다.
        places = [:]
        relations = [:]
        // 단지의 동 좌표(도로명주소 자료)도 같은 축이다 — 종료 즉시 비운다.
        apartmentShapes = [:]
        apartmentPass = OutingApartmentPassState()
        apartmentsStatus = .absent
        bundle = OutingBundle()
        // 기록도 같은 축이다(가게 이름·좌표) — 세션이 끝나면 지운다(E82 V10).
        history.clear()
        answerPlaces = [:]
        aheadPick = nil
        aheadLocationLost = false
        guard wasActive else { return }
        LocationService.shared.stopBeaconUpdates()
        pedometer.stopLiveUpdates()
        UIApplication.shared.isIdleTimerDisabled = false
        if playStopTone, isTracking { playTone(.stop) }
        tones.endSession(
            holdSeconds: holdSeconds,
            speechBusy: { [weak self] in GuideSpeechOutput.speechBusy(self?.deviceSpeech) })
        status = .idle
        outputSuppressed = false
    }

    /// 사용자 종료("나들이 종료" 버튼). 종료 화면을 남기고 사유를 알린다(포커스를 쥔 버튼이 사라지는 전이라 `.high`).
    func stopByUser() {
        guideDiagLog("outingEnd reason=user")
        let text = appLocalized("ios.outing.endedByUser")
        silenceForegroundDeviceSpeech()
        endLeavingScreen(reason: text, playStopTone: true)
        say(text, highPriority: true, speechClass: .actionable, origin: .transition)
    }

    /// 안전망 종료(두절·무이동 5분). 정지 톤은 화면이 꺼져 있어도 낸다(E53 위원장 판정 — 도보와 다르다, 아래 본문).
    private func endIdle(reason: SessionIdleReason) {
        guideDiagLog("outingEnd reason=\(reason.rawValue)")
        let text = appLocalized("guide.endedIdle")
        // 나들이만 예외(E53 위원장 판정 2026-09-30): 화면이 꺼져 있어도 종료음을 내고, 백그라운드 음성 안내가 켜져 있으면
        // 문장도 기기 음성으로 말한다(행동 문장). 나들이는 잠근 채 비프를 듣고 걷는 모드라 조용히 끝나면 비프가 끊긴 이유를
        // 모른다. 도보·자동차·대중교통의 안전망 종료는 백그라운드에서 무음 그대로다. 문장을 전하지 못하면(토글 끔) 복귀 때
        // 한 번 갚는다(`sayEnd` 장부 — 전한 문장은 되풀이하지 않는다).
        endLeavingScreen(reason: text, playStopTone: true)
        sayEnd(text, speechClass: .actionable)
    }

    /// 종료 화면을 남기는 종료. 걸음 요약과 귀환 버튼 중 하나라도 있으면 화면이 성립한다(spec §8.3).
    private func endLeavingScreen(reason: String, playStopTone: Bool) {
        let target = returnTarget
        let sample = liveHealthSample
        // 종료 문장이 기기 음성으로 나가면(백그라운드·VoiceOver 꺼짐) 원복이 그 문장을 자르지 않게 다리를 두고, 문장이 끝날
        // 때까지는 `endSession`의 발화 대기가 잇는다(E53 §7 — 글자 수 어림은 앞 문장이 길면 모자랐다).
        stop(playStopTone: playStopTone, holdSeconds: deviceSpeechEndBridgeSeconds)
        let health = sample.flatMap { s -> WalkHealthSummary? in
            guard WalkHealth.isMeaningfulWalk(steps: s.steps, distanceMeters: s.distance) else { return nil }
            return WalkHealth.summary(steps: s.steps, distanceMeters: s.distance, weightKg: Self.storedWeight())
        }
        guard health != nil || target != nil else { return }
        endScreen = EndScreen(reason: reason, health: health, origin: target)
        endedAt = .now
    }

    /// 안내로 넘기기 직전(`GuideSession.handOverOuting`, E82 V13): 세션을 끝내고 종료 화면을 치운다. 「출발점으로」는
    /// 종료 화면에서, 기록 줄의 「여기까지 도보 안내」은 세션 중에 온다.
    func endForHandover() {
        if isTracking { guideDiagLog("outingEnd reason=handover") }
        silenceForegroundDeviceSpeech()
        stop()
        clearEnd()
    }

    /// 전경 VoiceOver에서 사용자가 세션을 끝내는 순간(종료 버튼·안내 인계), 말하던 자동 안내(전경 기기 음성, E82 판정 7)를
    /// 멈춘다. 이 조합에서는 종료 문장이 VoiceOver로 나가 기기 음성을 끊어 줄 다음 발화가 없어, 끝난 세션의 문장이 종료
    /// 문장·착지 낭독과 겹친다. 백그라운드·VoiceOver 꺼짐은 종료 문장이 기기 음성 선점이라 손대지 않는다(`stop()` 공통에 넣지 말 것).
    private func silenceForegroundDeviceSpeech() {
        guard isForeground, UIAccessibility.isVoiceOverRunning else { return }
        deviceSpeech.silenceSpoken()
    }

    /// 기다리던 질문 요청과 받아쓰기를 거둔다(E82 V13·V15) — 안내로 넘기기 직전과 세션 끝(`stop`)이 부른다.
    func withdrawPendingRequest() {
        cancelAsk()
        if speech.phase != .idle { Task { await speech.cancel() } }
    }

    /// 종료 화면 소거 — 닫기·새 세션·귀환 인계·30분 만료가 전부 여기를 지난다.
    func clearEnd() {
        // 체중 권유 응답 표식은 그 화면의 것이다 — 닫기 밖의 소거(만료·인계·새 세션)에서 다음 화면으로 새지 않게(E31).
        // 도보 종료 화면과 같은 키라, 나들이 종료 화면이 있을 때만 지운다(코디네이터가 도보·대중교통 시작마다 부른다).
        if endScreen != nil { UserDefaults.standard.set(false, forKey: WalkHealth.weightPromptEngagedKey) }
        endScreen = nil
        endedAt = nil
    }

    /// 체중을 입력하고 돌아왔을 때 같은 표본으로 요약을 다시 계산한다(도보 종료 화면 동형).
    func recomputeHealth() {
        guard let screen = endScreen, let s = liveHealthSample,
              WalkHealth.isMeaningfulWalk(steps: s.steps, distanceMeters: s.distance) else { return }
        endScreen = EndScreen(
            reason: screen.reason,
            health: WalkHealth.summary(steps: s.steps, distanceMeters: s.distance, weightKg: Self.storedWeight()),
            origin: screen.origin)
    }

    private static func storedWeight() -> Double? {
        WalkHealth.normalizedWeight(UserDefaults.standard.object(forKey: WalkHealth.weightStorageKey) as? Double)
    }

    // MARK: - 앱 생명주기

    func handleScenePhaseChange(to phase: ScenePhase) {
        switch phase {
        case .background:
            wasBackgrounded = true
            if isTracking { UIApplication.shared.isIdleTimerDisabled = false }
        case .active:
            let returned = wasBackgrounded
            wasBackgrounded = false
            if isTracking { UIApplication.shared.isIdleTimerDisabled = true }
            // 오래된 종료 화면은 백그라운드를 거친 복귀에서만 버린다(도보 A31 축 ② 동형).
            if returned, !isTracking, endScreen != nil, let endedAt {
                let age = endedAt.duration(to: .now)
                let seconds = Double(age.components.seconds) + Double(age.components.attoseconds) / 1e18
                if isEndScreenStale(secondsSinceEnd: seconds) { clearEnd() }
            }
            // 복귀(E53 spec §3.4·§4.2 ⑥): 채널이 VoiceOver로 바뀐 기기 음성(인계)과 전하지 못한 종료 사유(장부 `owedEndReason`,
            // 종료 화면 유무와 무관 — 설계 리뷰 M6)를 **한 통지**로 낸다(두 통지를 잇달아 내면 뒤의 것이 앞의 것을 자른다).
            // 30분 넘은 종료 사유는 갚지 않는다(맥락 밖 낭독). 추적 중 복귀엔 장부가 없다 — 지나침·횡단보도는 자리에 묶인
            // 문장이라 나중에 말하면 거짓이다. 화면 변화 없는 통지라 `.high`.
            if returned {
                let handed = deviceSpeech.handOver()
                var owed = handed.texts
                var repaidEnd: (text: String, at: ContinuousClock.Instant)?
                if let end = owedEndReason {
                    owedEndReason = nil
                    let age = end.at.duration(to: .now)
                    let seconds = Double(age.components.seconds) + Double(age.components.attoseconds) / 1e18
                    if !isTracking, !isEndScreenStale(secondsSinceEnd: seconds), !owed.contains(end.text) {
                        owed.append(end.text)
                        repaidEnd = end
                    }
                }
                // 합본이 억제로 버려지면(복귀 순간 받아쓰기 시트) 실은 장부를 되돌린다 — 종료 사유와 인계받은 문장(횡단 리뷰 F6).
                // 인계받은 문장이 있으면 합본의 끝 신호를 그 문장들에 잇는다(E82 V0a): 끝까지 말했으면 `spoken()`, 끊겼으면
                // 버림이다. 잇지 않으면 인계받은 횡단보도 경고는 끝 신호를 영영 받지 못해 장부가 그 경고에 묶인 채 남은 산책의
                // 경고를 모두 막는다(한 번에 하나, `OutingCrosswalkLedger.busy`).
                if !owed.isEmpty {
                    say(
                        owed.joined(separator: " "), highPriority: true, speechClass: .actionable, origin: .transition,
                        onDropped: { [weak self] in
                            if let repaidEnd { self?.owedEndReason = repaidEnd }
                            handed.undelivered()
                        },
                        onSpoken: handed.isEmpty ? nil : { handed.spoken() })
                }
            }
        default:
            break
        }
    }

    // MARK: - 만보계

    private func handlePedometer(steps: Int, distance: Double?) {
        liveHealthSample = (steps, distance)
        // 걸음은 오는데 거리가 없으면(거리 미지원·보정 전) "0m"가 아니라 "정보 없음"이다(3-state).
        guard let distance else {
            if walkedMeters == nil { pedometerUnavailable = true }
            return
        }
        pedometerUnavailable = false
        let previous = walkedMeters ?? 0
        walkedMeters = distance
        // 10m 경계를 넘으면 **한 번만**(spec §6.5 — 한 콜백에 20m가 와도 연타하지 않는다).
        if outingDistanceToneStep(previousMeters: max(previous, lastBeepMeters), currentMeters: distance) > 0 {
            lastBeepMeters = distance
            playTone(.tick)
        }
    }

    /// 만보계 가용성 재판정 — 시작 시점엔 권한이 미확정일 수 있고 팝업에서 거부하면 갱신이 영영 오지 않는다(리뷰 M3·M5).
    private func refreshPedometerAvailability() {
        guard walkedMeters == nil else { return }
        let unavailable = !CMPedometer.isStepCountingAvailable() || !CMPedometer.isDistanceAvailable()
            || [.denied, .restricted].contains(CMPedometer.authorizationStatus())
        if unavailable { pedometerUnavailable = true }
    }

    // MARK: - fix 처리

    private func handle(fix: LocationService.BeaconFixPayload) {
        guard isTracking else { return }
        let now = uptimeNow
        let age = Date().timeIntervalSince(fix.timestamp)
        let motion: MotionState
        if abs(age) <= BeaconConstants.freshnessWindow {
            let out = motionStep(
                state: motionState,
                sample: MotionSample(lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, at: now),
                speed: fix.speed, speedAccuracy: fix.speedAccuracy,
                maxSpeedMps: MotionConstants.maxWalkSpeedMps)
            motionState = out.state
            motion = out.motion
        } else {
            motion = .speedUnknown
        }
        guard isUsableFix(accuracy: fix.accuracy, ageSeconds: age) else {
            routeUnreliableTone(now: now)
            dropStaleAhead(now: now)
            return
        }
        lastFixAt = now
        lastStaleNoticeAt = nil
        lastFix = (fix.lat, fix.lng, fix.accuracy)
        // 신뢰 회복을 톤 계층에 알린다 — 안 알리면 `wasUnreliable`이 래치돼 다음 두절의 "진입 즉시 1회"가 사라진다.
        toneState = toneLayerStep(state: toneState, input: ToneLayerInput(), now: now).state
        let anchorStep = advanceProgressAnchor(
            anchor: sessionProgressAnchor, fix: RoutePoint(lat: fix.lat, lng: fix.lng),
            epsilonMeters: sessionProgressEpsilonMeters)
        sessionProgressAnchor = anchorStep.anchor
        if anchorStep.progressed { sessionLastProgressAt = now }

        if origin == nil {
            decideOrigin(fix: RouteOriginFix(lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, ageSeconds: age), now: now)
        }

        let derived = deriveCourse(derivation, lat: fix.lat, lng: fix.lng, at: now)
        derivation = derived.state
        if let obs = derived.obs { headingState = outingHeadingRecord(headingState, course: obs, at: now) }
        heading = outingHeading(headingState, motion: motion, now: now)
        // 쓸 수 있는 fix가 방위를 다시 정했다 — 위치 끊김이 끝났다(같은 fix의 `evaluate`가 앞 상황을 다시 고른다).
        if aheadLocationLost { aheadLocationLost = false }
        // 열 뜻은 로그 색인(`docs/superpowers/specs/logs/README.md`): `walked=` 만보계 누적 거리(m, 값 없음은 `-`),
        // `bg=` 백그라운드(1)·전경(0), `narr=` 그 fix의 낭독 단계. 걸은 거리·잠금 여부·단계를 로그만으로 가르기 위해서다(E58 ⑥).
        guideDiagLog(
            "outingFix t=\(String(format: "%.1f", now)) lat=\(String(format: "%.6f", fix.lat)) "
                + "lng=\(String(format: "%.6f", fix.lng)) acc=\(String(format: "%.1f", fix.accuracy)) "
                + "motion=\(motion) heading=\(headingLog) "
                + "walked=\(walkedMeters.map { String(format: "%.1f", $0) } ?? "-") bg=\(isForeground ? 0 : 1) "
                + "narr=\(narration.rawValue)")

        // 첫 조회는 출발점 확정 fix에서(spec §6.2 — 세션 첫 fix는 가장 나쁜 fix다).
        let here = RoutePoint(lat: fix.lat, lng: fix.lng)
        if origin != nil, queryTask == nil,
           outingRequeryStep(lastQuery: lastQuery, fix: here, lastFailureAt: lastQueryFailedAt, now: now) {
            requery(at: here, reason: lastQuery == nil ? "origin" : (lastQueryFailedAt != nil ? "retry" : "distance"))
        }
        evaluate(fix: fix, stopped: motion == .stopped)
    }

    private var headingLog: String {
        switch heading {
        case .none: "none"
        case .stale(let b): "stale(\(Int(b)))"
        case .valid(let b, let u): "valid(\(Int(b)),U=\(Int(u)))"
        }
    }

    private func decideOrigin(fix: RouteOriginFix?, now: Double) {
        guard let startedAt else { return }
        // 보관한 최선값은 받은 순간의 나이를 들고 있다 — 판정에는 지난 시간만큼 늙힌 사본을 넘기고 보관은 원본으로
        // 둔다(늙힌 값을 저장하면 다음 틱에 또 더해져 복리로 불어난다, 구현 리뷰 m1. 도보 routeOriginBestAt 동형).
        var aged = originBest
        if var b = aged, let at = originBestAt { b.ageSeconds += now - at; aged = b }
        if fix == nil, aged == nil { return }
        let window = now - startedAt < outingOriginWindowSeconds ? "in" : "after"
        switch outingOriginStep(best: aged, fix: fix, elapsedSeconds: now - startedAt) {
        case .confirm(let chosen):
            confirmOrigin(chosen, window: fix == nil ? "end" : window)
        case .wait(let next):
            guard next != aged else { return }  // 보관 후보 불변
            originBest = next
            originBestAt = now
        }
    }

    private func confirmOrigin(_ fix: RouteOriginFix, window: String) {
        origin = fix
        originBest = nil
        originBestAt = nil
        guideDiagLog("outingOrigin acc=\(String(format: "%.1f", fix.accuracy)) window=\(window)")
        // 첫 조회는 확정 좌표에서(spec §6.2) — 창 끝 타이머로 확정됐을 때 다음 fix의 좌표로 나가지 않게.
        if queryTask == nil, lastQuery == nil { requery(at: RoutePoint(lat: fix.lat, lng: fix.lng), reason: "origin") }
        let lang = AppLanguage.dataLocale
        Task { [weak self, search] in
            let resolved = try? await search.reverseGeocode(lat: fix.lat, lng: fix.lng, lang: lang)
            guard let self, self.isTracking, self.origin == fix else { return }
            let label = lang == "ko" ? resolved?.address : (resolved?.english ?? resolved?.address)
            self.originLabel = label
            self.originLabelDone = true
            self.sayLow(self.statusLine, record: nil)
        }
    }

    // MARK: - 주변 조회

    private func requery(at point: RoutePoint, reason: String) {
        lastQuery = point
        let lang = AppLanguage.dataLocale
        // 탐침은 재조회(50m)마다가 아니라 직선 100m마다 1건이고 방위가 valid일 때만(spec §6.6). 간격은 시도 기준이다.
        let probeBearing = outingProbeStep(lastProbe: lastProbe, failures: probeFailures, at: point, heading: heading)
        if probeBearing != nil { lastProbe = point }
        queryTask = Task { [weak self, nearby, walkInfra, search] in
            async let aroundResult: Result<OutingAroundResult, Error> = {
                do {
                    if AppConfig.experimentalOutingApartmentsEnabled {
                        return .success(try await nearby.outingSurroundingsWithApartments(lat: point.lat, lng: point.lng))
                    }
                    return .success(OutingAroundResult(places: try await nearby.outingSurroundings(lat: point.lat, lng: point.lng)))
                } catch { return .failure(error) }
            }()
            async let walkResult = try? await walkInfra.outingNodes(lat: point.lat, lng: point.lng)
            async let addressResult = try? await search.reverseGeocode(lat: point.lat, lng: point.lng, lang: lang)
            async let probeResult: Result<OutingProbe, Error>? = {
                guard let probeBearing else { return nil }
                do { return .success(try await walkInfra.outingProbe(lat: point.lat, lng: point.lng, bearing: probeBearing)) }
                catch { return .failure(error) }
            }()
            let (around, walk, address, probe) = await (aroundResult, walkResult, addressResult, probeResult)
            guard let self, !Task.isCancelled, self.isTracking else { return }
            self.queryTask = nil
            self.commit(
                around: around, walk: walk, probe: probe, address: address, lang: lang, reason: reason, at: point)
        }
    }

    private func commit(
        around: Result<OutingAroundResult, Error>, walk: OutingWalkNodes?, probe: Result<OutingProbe, Error>?,
        address: ReverseGeocodeResponse?, lang: String, reason: String, at point: RoutePoint
    ) {
        let outcome: OutingQueryOutcome
        var received = 0
        switch around {
        case .success(let result):
            for p in result.places { places[p.id] = p }
            received = result.places.count
            for entry in result.apartments {
                places[entry.place.id] = entry.place
                apartmentShapes[entry.place.id] = entry.apartment
            }
            apartmentsStatus = result.apartmentsStatus
            outcome = .success
        case .failure(let error):
            if case APIError.outOfCoverage = error { outcome = .outOfCoverage } else { outcome = .failure }
        }
        let next = outingSurroundingsStep(status: surroundingsStatus, failures: surroundingsFailures, result: outcome)
        surroundingsStatus = next.status
        surroundingsFailures = next.failures
        nodesStatus = outingNodesStatus(walk)
        lastQueryFailedAt = outcome == .failure ? uptimeNow : nil
        // 원천 합성(spec §6.6): 횡단보도 OSM → 서울망 → 탐침, 교차점 OSM → 서울망 → 탐침 꺾임. 같은 자리는 먼저 온
        // 점의 id로 흡수된다(latch 하나). 탐침 결과는 이 세션 메모리에만 남는다.
        if case .ok(let osm) = walk?.infra.osm {
            crosswalks = outingMergeCrosswalks(crosswalks, adding: osm.features.compactMap { f in
                guard f.crossing, let lat = f.lat, let lng = f.lng else { return nil }
                return RoutePoint(lat: lat, lng: lng)
            }, fromProbe: false)
        }
        crosswalks = outingMergeCrosswalks(crosswalks, adding: walk?.seoulCrosswalks.value ?? [], fromProbe: false)
        junctions = outingMergeJunctions(junctions, adding: walk?.osmJunctions.value ?? [], fromProbe: false)
        junctions = outingMergeJunctions(junctions, adding: walk?.seoulJunctions.value ?? [], fromProbe: false)
        let probeLabel: String
        switch probe {
        case .none: probeLabel = probeOffReason.map { "off(\($0))" } ?? "skip"
        case .failure(APIError.badStatus(code: 404, message: _)), .failure(APIError.outOfCoverage):
            // 서버에 카카오 키가 없다(또는 옛 서버)·한국 밖 — 탐침 원천 미제공. 이 세션은 다시 묻지 않는다.
            probeLabel = "none"
            probeFailures = outingProbeFailureLimit
            probeOffReason = "none"
        case .failure:
            probeLabel = "fail"
            probeFailures += 1
            if probeFailures >= outingProbeFailureLimit { probeOffReason = "fail" }
        case .success(let p):
            probeLabel = "ok"
            probeFailures = 0
            crosswalks = outingMergeCrosswalks(crosswalks, adding: p.crosswalks, fromProbe: true)
            junctions = outingMergeJunctions(junctions, adding: p.turns, fromProbe: true)
            // 개수만 남긴다 — 탐침 좌표를 로그(디스크)에 쓰지 않는다(카카오 약관, spec §6.6).
            guideDiagLog("probe cw=\(p.crosswalks.count) turns=\(p.turns.count)")
        }
        if case .ok(let signals) = walk?.infra.audioSignals {
            let points = signals.sites.compactMap { s in s.lat.flatMap { lat in s.lng.map { RoutePoint(lat: lat, lng: $0) } } }
            for p in points where !audioSignals.contains(p) { audioSignals.append(p) }
        }
        // 역지오코딩 실패(`address == nil`)는 지번 응답과 다르다 — 지번은 "도로명 없음"이라는 응답이고 실패는 응답이 없다.
        // 실패를 지번처럼 넘기면 보류 중인 도로명이 거리만으로 확정돼 말해진다(구현 리뷰 M1). 실패는 판정을 건너뛴다.
        let observed = (lang == "ko" ? address?.address : (address?.english ?? address?.address))
            .flatMap(outingRoadName(fromAddress:))
        let roadStep = address == nil
            ? (state: road, announce: nil)
            : outingRoadNameStep(road, observed: observed, at: point)
        road = roadStep.state
        guideDiagLog(
            "roadName value=\(address == nil ? "fail" : (observed ?? "-")) confirmed=\(road.confirmed ?? "-") pending=\(road.pending ?? "-")")
        guideDiagLog(
            "requery reason=\(reason) got=\(received) n=\(places.count) fail=\(surroundingsFailures) "
                + "apts=\(apartmentsStatus.rawValue):\(apartmentShapes.count) "
                + "crosswalks=\(crosswalks.count) junctions=\(junctions.count) probe=\(probeLabel) "
                + "osmJn=\(walk?.osmJunctions.logLabel ?? "fail") seoul=\(walk?.seoulJunctions.logLabel ?? "fail") "
                + "road=\(road.confirmed ?? "-")")
        if let name = roadStep.announce, narration.speaks(.landmark) {
            sayLow(appLocalized("ios.outing.roadEntered", name), record: .road(name: name))
        }
    }

    // MARK: - 판정 → 낭독

    /// `stopped`(정지 판정)는 기본값이 없다 — 빠뜨리면 서 있는 동안 GPS 흔들림으로 가게가 쏟아진다(E82 V3).
    private func evaluate(fix: LocationService.BeaconFixPayload, stopped: Bool) {
        var next: [String: OutingRelation] = [:]
        var aptPoints: [String: [OutingRelation]] = [:]
        for (id, p) in places {
            // 단지는 점마다 관계를 내고, 단지 하나의 관계는 가장 가까운 점에서 좌우만 다시 정한 것이다(spec 2026-12-09 §3.1).
            if let apt = apartmentShapes[id] {
                let rels = outingApartmentPointRelations(
                    apt, fixLat: fix.lat, fixLng: fix.lng, accuracy: fix.accuracy, heading: heading)
                guard let merged = outingApartmentRelation(rels) else { continue }
                aptPoints[id] = rels
                next[id] = merged
                continue
            }
            next[id] = outingProject(
                fixLat: fix.lat, fixLng: fix.lng, accuracy: fix.accuracy,
                heading: heading, placeLat: p.lat, placeLng: p.lng)
        }
        let level = narration
        let now = uptimeNow
        // 지나침은 매 fix 묶음에 **더하기만** 한다(E82 V1·V4): 자격 있는 가게 전부, 덮어쓰지 않고. 말하는 것은 채널이
        // 빌 때다(`flushAmbient`). 판정이 발화와 떨어졌으므로 예고가 나간 fix와 보호 창 동안에도 판정하고 관계를 갱신한다 —
        // 그 사이의 "앞 → 옆" 전이가 묶음에 남는다.
        if level != .off {
            let candidates = next.compactMap { id, cur -> OutingPassByCandidate? in
                guard apartmentShapes[id] == nil, let tier = tier(of: id), level.speaks(tier) else { return nil }
                return OutingPassByCandidate(id: id, previous: relations[id], current: cur)
            }
            for added in bundle.observe(candidates: candidates, stopped: stopped) {
                guideDiagLog("bundleAdd id=\(added.id) by=\(added.byApproach ? "approach" : "bearing")")
            }
            // 단지는 점 하나라도 지나치면 한 번(spec 2026-12-09 §3.2). 지나옴 거리는 아파트 상수다.
            let aptCurrent = aptPoints.filter { id, _ in tier(of: id).map(level.speaks) ?? false }
            let aptStep = outingApartmentPassStep(apartmentPass, current: aptCurrent, stopped: stopped, held: bundle.held)
            apartmentPass = aptStep.state
            for id in bundle.enqueue(aptStep.passed, staleMeters: outingApartmentStaleMeters) {
                guideDiagLog("bundleAdd id=\(id) by=apartment")
            }
        }
        relations = next
        // 한 fix에 한 문장, 횡단보도 예고가 먼저다 — 안전 정보(spec §6.3). 예고가 나간 fix와 그 뒤 보호 창 동안은
        // 주변 문장을 내지 않는다.
        var crosswalkSpoken = false
        if level.speaks(.landmark) {
            let pairs = crosswalks.values.map { c in
                (crosswalk: c, relation: outingProject(
                    fixLat: fix.lat, fixLng: fix.lng, accuracy: fix.accuracy,
                    heading: heading, placeLat: c.lat, placeLng: c.lng))
            }
            if let notice = outingCrosswalkNoticeStep(
                crosswalks: pairs, audioSignals: audioSignals, spoken: crosswalkLedger.spoken) {
                // 같은 진행선의 근접 짝(넓은 도로의 연석점·중심점)은 함께 침묵(설계 리뷰 M4).
                let silencing = outingCrosswalkSilenced(after: notice.id, crosswalks: pairs)
                // 받아쓰기가 발화를 막고 있으면 문장을 버리지 않는다(E82 V25): 진동은 지금 한 번, 문장은 쥐었다가
                // 막힘이 풀릴 때 낸다(`releaseHeldCrosswalk`). 「말했다」 표시는 끝 신호에서만 선다(`crosswalkSpokenToEnd`).
                // 다른 횡단보도 경고가 끝나지 않았으면(쥐었거나 낸 채 끝 신호를 기다린다) 장부가 받지 않는다(한 번에 하나).
                switch crosswalkLedger.notice(notice, silencing: silencing, suppressed: outputSuppressed) {
                case .speak:
                    // 횡단보도 예고도 교차로 간격 시계를 돌린다 — 같은 자리에서 "앞에 횡단보도" 바로 뒤 "앞에 사거리"가
                    // 이어지지 않게(m2).
                    lastJunctionNoticeAt = now
                    guideDiagLog("crosswalk n=\(logSeq(notice.id)) audio=\(notice.hasAudioSignal)")
                    speakCrosswalk(notice, queued: false)
                    crosswalkSpoken = true
                case .vibrate:
                    guideDiagLog("crosswalkHeld n=\(logSeq(notice.id)) haptic=1")
                    ResultHaptic.fire(.attention)
                case .hold:
                    break
                }
            }
        }
        if crosswalkSpoken || now < protectedUntil {
            aheadPick = pickAhead(next, fix: fix)
            return
        }
        // 교차로 예고(spec §6.6) — 횡단보도 다음, 주변 문장 앞. 같은 보호 창을 세우고 그 fix는 주변 문장을 내지 않는다.
        if level.speaks(.landmark) {
            let candidates = outingJunctionRelations(
                Array(junctions.values), fixLat: fix.lat, fixLng: fix.lng, accuracy: fix.accuracy, heading: heading)
            if let notice = outingJunctionNoticeStep(
                junctions: candidates, spoken: spokenJunctions, lastNoticeAt: lastJunctionNoticeAt,
                lastAmbientAt: lastAmbientAt, now: now) {
                spokenJunctions.insert(notice.id)
                lastJunctionNoticeAt = now
                // 상대 거리(s·t)도 쓰지 않는다 — 같은 로그의 fix 좌표·방위와 합치면 탐침 꺾임 지점 좌표가 복원된다(spec §6.6).
                guideDiagLog("junction n=\(logSeq(notice.id)) shape=\(Self.junctionLog(notice.shape))")
                sayGuarded(Self.junctionLine(notice.shape), record: .junction(notice.shape))
                aheadPick = pickAhead(next, fix: fix)
                return
            }
        }
        aheadPick = pickAhead(next, fix: fix)
        flushAmbient()
    }

    // MARK: 주변 문장 — 채널이 빌 때만 (E82 V4~V7)

    /// 주변 문장(도로명·출발점 한 칸, 가게 묶음)을 채널이 비었을 때 하나 낸다. 매 fix와 워치독 틱이 부른다.
    ///
    /// 「비었다」: 끝 신호를 기다리는 주변 문장 없음 ∧ 보호 창 밖 ∧ 톤 뒤로 미룬 문장 없음 ∧ 톤이 울리지 않음 ∧ 안내가
    /// 게시한 VoiceOver 통지가 끝남 ∧ 기기 음성 칸이 빔 ∧ 지금 주변 문장이 실릴 채널이 있음. 하나라도 아니면 아무것도 하지
    /// 않는다 — 가게는 묶음에 남아 다음 기회에 그 순간의 자리로 다시 문장이 된다. 뒤쪽 칸(지연 슬롯·대기 칸)에 미리 넣지
    /// 않는다: 거기는 최신이 이기는 한 칸이라 앞 문장이 사라진다.
    private func flushAmbient() {
        guard isTracking else { return }
        let now = uptimeNow
        if let flight = ambientInFlight {
            guard now - flight.at > ambientSettleLimit else { return }
            guideDiagLog("ambientTimeout")
            finishAmbient(epoch: ambientEpoch, spoken: false)
        }
        // 묻고 답하는 구간(V28): 지나친 가게는 묶음에 쌓아 두고 답을 먼저 읽는다 — 이 틱은 답 읽기를 잇는다. 구간이 끝나면
        // (`endAskWindow`) 쌓인 묶음이 한 문장으로 나간다.
        if askPhase != .idle {
            pumpAnswer()
            return
        }
        guard !outputSuppressed, now >= protectedUntil, now >= ambientHoldUntil, !announcer.hasPending,
              speechDeferStep(now: now, toneEndsAt: tones.toneEndsAt) == 0,
              GuideSpeechOutput.announcementsFinished, deviceSpeech.isIdle,
              ambientChannelOpen
        else { return }
        if let low = deferredLow {
            let record = deferredLowRecord
            deferredLow = nil
            deferredLowRecord = nil
            emitAmbient(low, isBundle: false, retried: deferredLowRetried, record: record, line: nil)
            return
        }
        guard narration != .off else { return }
        // 좌우는 지금의 위치와 방향으로 다시 읽는다(V6). 40m 넘게 지나온 가게는 말하지 않고 넘긴다.
        let out = bundle.compose(relations: relations)
        if !out.passedBy.isEmpty { notePassedBy(out.passedBy) }
        guard let line = out.line else { return }
        for id in line.ids {
            guard let p = places[id], let rel = relations[id] else { continue }
            // 단지 점은 도로명주소 자료라 상대 거리(s·t·d)를 쓰지 않는다 — 같은 로그의 fix 좌표·방위와 합치면 동 좌표가
            // 복원된다(보안각서 가항, spec 2026-12-09 §2).
            let relLog = apartmentShapes[id] == nil ? "s=\(Int(rel.s)) t=\(Int(rel.t)) side=\(rel.side.rawValue) d=\(Int(rel.d))"
                : "side=\(rel.side.rawValue)"
            guideDiagLog("passBy id=\(id) tier=\((tier(of: p.id) ?? .shop).rawValue) " + relLog)
        }
        let name: (String) -> String? = { [places] id in places[id].map { bilingual($0.name, roman: $0.nameRoman).primary } }
        emitAmbient(
            Self.bundleLine(
                left: line.left.compactMap(name), right: line.right.compactMap(name), beside: line.beside.compactMap(name)),
            isBundle: true, retried: false, record: nil, line: line)
    }

    /// 지금 주변 문장이 실릴 채널이 있는가(백그라운드에서 음성 토글이 꺼졌거나 소리가 나지 않으면 없다).
    private var ambientChannelOpen: Bool {
        GuideSpeechOutput.channel(
            .ambient, foregroundDeviceSpeech: true, backgroundAudible: tones.isBackgroundAudible,
            askWindowActive: askPhase != .idle, deviceOverVoiceOver: deviceOverVoiceOver(.automatic)) != .drop
    }

    private func emitAmbient(
        _ text: String, isBundle: Bool, retried: Bool, record: OutingHistoryContent?, line: OutingBundleLine?
    ) {
        ambientEpoch += 1
        let epoch = ambientEpoch
        ambientInFlight = (uptimeNow, isBundle, text, retried, false, record, line)
        // 갈림길 예고와의 간격은 주변 문장의 **끝**에서 잰다(V7): 말하는 중에는 예고가 끊고 나가고(V0b), 끝난 직후에만 미룬다.
        lastAmbientAt = nil
        say(
            text, speechClass: .ambient, origin: .automatic,
            onDropped: { [weak self] in self?.finishAmbient(epoch: epoch, spoken: false) },
            onSpoken: { [weak self] in self?.finishAmbient(epoch: epoch, spoken: true) })
    }

    /// 주변 문장의 끝(발화 전달 계약 V0a). 끝까지 말했을 때만 「말했다」가 서고(V5), 끊기거나 버려진 묶음은 되돌아온다(V0d).
    private func finishAmbient(epoch: Int, spoken: Bool) {
        guard epoch == ambientEpoch, let flight = ambientInFlight else { return }
        ambientInFlight = nil
        ambientEpoch += 1
        guideDiagLog("ambientDone spoken=\(spoken ? 1 : 0) kind=\(flight.isBundle ? "bundle" : "line")")
        var hold = protectSeconds
        if flight.isBundle {
            if spoken {
                noteSpoken(bundle.finishSpoken(), line: flight.line)
            } else {
                // 끊길수록 길게 쉬고, 세 번 끊긴 가게는 말하기를 그만둔다 — 상한이 없으면 같은 문장이 끝없이 다시 나간다.
                let drop = bundle.finishDropped(counted: !flight.cutByGuide)
                hold = drop.holdSeconds
                if !drop.givenUp.isEmpty { notePassedBy(drop.givenUp) }
            }
        } else if spoken {
            if let record = flight.record { recordHistory(record) }
        } else if !flight.retried, deferredLow == nil {
            deferredLow = flight.text
            deferredLowRecord = flight.record
            deferredLowRetried = true
        }
        if spoken {
            lastAmbientAt = uptimeNow
        } else {
            ambientHoldUntil = uptimeNow + hold
        }
    }

    /// 끝까지 말한 가게 — 기록(「방금 말한 것」)에 말한 좌우 그대로 적는다(`line`은 그 문장의 좌우 배치).
    private func noteSpoken(_ ids: [String], line: OutingBundleLine?) {
        guideDiagLog("bundleSpoken n=\(ids.count)")
        for id in ids {
            let side: OutingSide =
                line?.left.contains(id) == true ? .left : line?.right.contains(id) == true ? .right : .unknown
            recordPlace(id, side: side, passedBy: false)
        }
    }

    /// 말하지 않고 넘긴 가게(40m 넘게 지나왔거나 실린 문장이 세 번 끊겼다) — 기록에만 「지나옴」으로 남긴다(V6).
    private func notePassedBy(_ ids: [String]) {
        guideDiagLog("bundlePassedBy n=\(ids.count)")
        for id in ids { recordPlace(id, side: relations[id]?.side ?? .unknown, passedBy: true) }
    }

    private func recordPlace(_ id: String, side: OutingSide, passedBy: Bool) {
        guard let p = places[id] else { return }
        recordHistory(.place(
            OutingHistoryPlace(
                id: id, name: p.name, nameRoman: p.nameRoman, lat: p.lat, lng: p.lng, phone: p.phone, address: p.roadAddress),
            side: side, passedBy: passedBy))
    }

    /// 기록에 한 줄 적는다(E82 V10) — 「말했다」가 선 자리와 「지나옴」으로 넘긴 자리만 부른다. 로그에는 종류와
    /// 건수만 쓴다(가게 이름·좌표·답의 글은 쓰지 않는다).
    private func recordHistory(_ content: OutingHistoryContent) {
        guard isTracking else { return }
        history.record(content, at: Date().timeIntervalSince1970)
        guideDiagLog("history kind=\(content.kindLabel) \(history.logSummary)")
    }

    private func resetAmbient() {
        // 끝난 세션의 주변 문장이 다음 세션에 끝 신호를 통지하지 않게 전달 장부도 비운다(세대 가드와 한 쌍).
        GuideSpeechOutput.resetDeliveries()
        bundle = OutingBundle()
        ambientInFlight = nil
        ambientEpoch += 1
        ambientHoldUntil = 0
        deferredLow = nil
        deferredLowRecord = nil
        deferredLowRetried = false
    }

    /// 예고 로그의 세션 순번(처음 말한 순서). 좌표 유도 id를 로그에 쓰지 않는다(탐침 좌표 비저장, spec §6.6).
    private func logSeq(_ id: String) -> Int {
        if let n = nodeLogSeq[id] { return n }
        let n = nodeLogSeq.count + 1
        nodeLogSeq[id] = n
        return n
    }

    /// 앞 상황 두 줄의 재료(E82 판정 4) — 다음 이정표(앞 구역 폭·거리 상한)와 앞 30m 안의 가게·횡단보도·교차로. 판정은 Kit
    /// `outingAheadPick` 하나이고, 방위가 valid가 아니면 nil이다.
    private func pickAhead(_ rels: [String: OutingRelation], fix: LocationService.BeaconFixPayload) -> OutingAheadPick? {
        guard case .valid = heading else { return nil }
        // 단지는 합친 관계 하나(가장 가까운 점, spec 2026-12-09 §3.3) — 이미 옆에 있는 단지가 앞쪽 동으로 윗줄에 남지 않는다.
        let candidates = rels.compactMap { id, r -> (id: String, tier: OutingLandmarkTier, relation: OutingRelation)? in
            guard let tier = tier(of: id) else { return nil }
            return (id: id, tier: tier, relation: r)
        }
        let crosswalkRelations = crosswalks.values.map { c in
            outingProject(
                fixLat: fix.lat, fixLng: fix.lng, accuracy: fix.accuracy, heading: heading, placeLat: c.lat, placeLng: c.lng)
        }
        let nearJunctions = outingNearJunctions(
            Array(junctions.values), fixLat: fix.lat, fixLng: fix.lng, accuracy: fix.accuracy, heading: heading)
        return outingAheadPick(
            heading: heading, places: candidates, crosswalks: crosswalkRelations, junctions: nearJunctions)
    }

    /// 장소의 등급. 단지는 큰 단지만 이정표다(spec 2026-12-09 §3.3) — 분류 이름이 아니라 원천이 준 `large`로 가른다.
    private func tier(of id: String) -> OutingLandmarkTier? {
        if let apt = apartmentShapes[id] { return outingApartmentTier(large: apt.large) }
        guard let p = places[id] else { return nil }
        return outingLandmarkTier(category: p.category, categoryRaw: p.categoryRaw)
    }

    func displayName(_ p: SurroundingPlace) -> String {
        bilingual(p.name, roman: p.nameRoman).primary
    }

    // MARK: 좌우 문구 — 좌우는 `OutingSide`에서만 나온다(spec §14 소스 가드)

    static func passByLine(name: String, side: OutingSide) -> String {
        switch side {
        case .left: appLocalized("ios.outing.passLeft", name)
        case .right: appLocalized("ios.outing.passRight", name)
        case .unknown: appLocalized("ios.outing.passSide", name)
        }
    }

    /// 묶음 문장의 한 쪽: 쪽을 앞에 두고 이름을 늘어놓는다(「왼쪽에 A, B」, en 「On your left: A, B」). 한 곳 문장
    /// (`passByLine`)과 틀이 다르다 — 이름이 여럿이면 쪽이 뒤에 오는 언어에서 어느 이름까지가 그 쪽인지 들리지 않는다.
    static func bundleSideLine(names: String, side: OutingSide) -> String {
        switch side {
        case .left: appLocalized("ios.outing.bundleLeft", names)
        case .right: appLocalized("ios.outing.bundleRight", names)
        case .unknown: appLocalized("ios.outing.bundleSide", names)
        }
    }

    /// 가게 묶음 한 문장(E82 V2): 「왼쪽에 A, B. 오른쪽에 C」, 좌우를 모르는 가게는 「옆에 D」. 이름 사이와 쪽 사이의
    /// 구분은 언어마다 문자열 자원에서 온다(일본어는 「、」와 「。」). 가게가 한 곳뿐이면 종전 한 곳 문장 그대로다.
    /// 좌우 낱말은 `OutingSide`를 가르는 두 틀 함수에서만 나온다. 「앞」은 쓰지 않는다.
    static func bundleLine(left: [String], right: [String], beside: [String]) -> String {
        let groups = [(OutingSide.left, left), (.right, right), (.unknown, beside)].filter { !$0.1.isEmpty }
        if groups.count == 1, groups[0].1.count == 1 { return passByLine(name: groups[0].1[0], side: groups[0].0) }
        let between = appLocalized("ios.outing.bundleNameSeparator")
        return groups
            .map { bundleSideLine(names: $0.1.joined(separator: between), side: $0.0) }
            .joined(separator: appLocalized("ios.outing.bundleSideSeparator"))
    }

    /// 교차로 예고 문장(spec §6.6). 좌우는 `OutingSide`에서만 — `.unknown`은 갈림길 문장으로 접는다.
    static func junctionLine(_ shape: OutingJunctionShape) -> String {
        switch shape {
        case .side(let side, let alley):
            switch side {
            case .left: appLocalized(alley ? "ios.outing.junctionLeftAlley" : "ios.outing.junctionLeftPath")
            case .right: appLocalized(alley ? "ios.outing.junctionRightAlley" : "ios.outing.junctionRightPath")
            case .unknown: appLocalized("ios.outing.junctionAhead")
            }
        case .cross: appLocalized("ios.outing.junctionCross")
        case .tee: appLocalized("ios.outing.junctionTee")
        case .branching: appLocalized("ios.outing.junctionAhead")
        }
    }

    private static func junctionLog(_ shape: OutingJunctionShape) -> String {
        switch shape {
        case .side(let side, let alley): "\(side.rawValue)\(alley ? "Alley" : "Path")"
        case .cross: "cross"
        case .tee: "tee"
        case .branching: "branching"
        }
    }

    // MARK: - 말로 묻기 (E82 S6)

    /// 받아쓴 질문을 보낸다(V16): 대기음 → 서버에 질문과 재료 → 답을 문장이 완결되는 대로 기기 음성으로 읽는다 → 기록에 남긴다.
    /// 동의 전이면 시트가 이 함수 대신 동의 화면을 연다(V14). 새 질문은 기다리던 질문을 거둔다.
    func ask(_ question: String) {
        guard isTracking, AIChatConsent.granted else { return }
        cancelAsk()
        askFollowUp = nil
        askEpoch += 1
        let epoch = askEpoch
        askPhase = .waiting
        guideDiagLog("askStart chars=\(question.count)")
        playWaitSound()
        // 첫 문장 시한(V17)은 질문이 끝난 때부터 잰다 — 모델 선택지 조회 시간도 사용자에게는 같은 침묵이다.
        askTimeoutTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(vergiliusFirstSentenceTimeoutSeconds))
            guard !Task.isCancelled, let self, self.askEpoch == epoch else { return }
            self.applyAsk(self.askReader.timedOut(), epoch: epoch, event: "timeout")
        }
        askWindowCapTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(90))
            guard !Task.isCancelled, let self, self.askEpoch == epoch, self.askPhase != .idle else { return }
            self.endAskWindow(reason: "cap")
        }
        askTask = Task { [weak self] in await self?.runAsk(question, epoch: epoch) }
    }

    /// 받아쓴 말이 없이 끝났다 — 침묵으로 끝내지 않는다(헌장 §6). 질문을 보내지 않았으니 묻고 답하는 구간이 아니다.
    func askHeardNothing() {
        guard isTracking else { return }
        guideDiagLog("askNoSpeech")
        say(appLocalized("ios.outing.askNoSpeech"), speechClass: .answer, origin: .response)
    }

    /// 시트를 접는 순간 「말로 묻기」 받아쓰기를 끝내고 그때까지 말한 내용으로 질문을 보낸다(E82 위원장 판정 2026-11-17).
    /// 접힌 동안 버튼이 화면에 없어 두 손가락 두 번 탭(등록부는 화면에 있는 버튼만 고른다)도, 버튼 탭도 닿지 않는다 — 녹음이
    /// 조용히 이어지다 삼켜졌다. 버튼(뷰)은 접으면 파괴되므로 이 종료는 뷰 수명이 아니라 세션의 접기 사건이 부른다
    /// (`GuideSession.isMinimized`). 말한 것이 없으면(빈 전사·문장부호뿐) 보내지 않고 정지음만으로 조용히 끝낸다. 시작 준비 중
    /// (권한·모델 준비)이면 아직 말한 것이 없으므로 거둔다. 버튼이 이미 정지·전달 중이면 `stop()`이 nil이라 겹쳐 보내지 않는다.
    func finishAskOnSheetMinimized() {
        guard isTracking else { return }
        if speech.isStarting {
            guideDiagLog("askMinimize starting=1")
            Task { await speech.cancel() }
            return
        }
        guard speech.isListening else { return }
        Task { [weak self] in
            guard let self else { return }
            let text = await self.speech.stop()
            guideDiagLog("askMinimize chars=\(text?.count ?? 0)")
            guard let text else { return }
            self.ask(text)
        }
    }

    private func runAsk(_ question: String, epoch: Int) async {
        guard let fix = lastFix else {
            return finishAskEarly(appLocalized("ios.outing.askNoLocation"), epoch: epoch, reason: "noFix")
        }
        guard let provider = await resolveProvider(), askEpoch == epoch else {
            guard askEpoch == epoch else { return }
            return applyAsk(askReader.streamEnded(), epoch: epoch, event: "noProvider")
        }
        let body = askBody(question, provider: provider, fix: fix)
        guideDiagLog("askSend provider=\(provider) places=\(body.places.count) log=\(body.log.count) heading=\(body.headingKnown ? 1 : 0)")
        do {
            for try await event in vergilius.ask(body) {
                guard askEpoch == epoch else { return }
                applyAsk(askReader.receive(event), epoch: epoch, event: Self.eventLog(event))
            }
            guard askEpoch == epoch else { return }
            applyAsk(askReader.streamEnded(), epoch: epoch, event: "end")
        } catch {
            guard askEpoch == epoch, !Task.isCancelled else { return }
            // 상태 코드만 남긴다(오류 본문에는 요청 글이 되비칠 수 있다).
            var status = "net"
            if case .badStatus(let code, _)? = error as? APIError { status = "\(code)" }
            applyAsk(askReader.streamEnded(), epoch: epoch, event: "failed status=\(status)")
        }
    }

    /// 실험판: 서버가 연 답변 모델 중 설정 값(없으면 맨 앞, V23). 선택지 조회가 실패하면 저장값(없으면 처음 값)으로 그대로 묻는다 —
    /// 그 모델이 닫혀 있으면 서버가 502로 답하고 「답을 받지 못했습니다」가 된다.
    /// 정식판(E92 3.0): Terra(`openai`) 고정이고 저장값을 읽지 않는다. 고르는 줄(설정 「나들이 답변 모델」)이 실험판에만 있어
    /// 정식판의 저장값은 사용자가 고른 값이 아니다(실험판에서 옮겨 온 값이 정식판 요청에 닿지 않게, 가드 `outing-guard.test.ts`).
    private func resolveProvider() async -> String? {
        #if DEBUG || EXPERIMENTAL
        let stored = UserDefaults.standard.string(forKey: VergiliusProvider.storageKey)
        // 질문 경로의 조회는 3초까지(첫 문장 12초 시한 안이다). 실패하면 다음 질문에서 다시 묻는다.
        if providerChoices == nil, let server = try? await vergilius.providers(timeout: 3) {
            providerChoices = VergiliusProvider.choices(server: server)
        }
        guard let choices = providerChoices else { return stored ?? VergiliusProvider.displayOrder.first }
        return VergiliusProvider.effective(stored: stored, choices: choices)
        #else
        return "openai"
        #endif
    }

    /// 재료(V18): 앱이 계산한 것만. 가게 관계는 마지막 fix의 것이다(매 fix 갱신).
    private func askBody(
        _ question: String, provider: String, fix: (lat: Double, lng: Double, accuracy: Double)
    ) -> VergiliusAskBody {
        let headingKnown: Bool = if case .valid = heading { true } else { false }
        let sources = places.compactMap { id, p -> VergiliusPlaceSource? in
            // 아파트 단지는 싣지 않는다 — 도로명주소 자료의 이름·거리가 국외 모델로 나간다(보안각서 나항, spec 2026-12-09 §2).
            guard apartmentShapes[id] == nil, let relation = relations[id] else { return nil }
            // 분류는 카카오 분류 경로의 마지막 마디(「카페」) — 키(`cafe`)보다 모델이 그대로 말하기 좋다.
            let category = p.categoryRaw.split(separator: ">").last.map { String($0) } ?? p.category
            return VergiliusPlaceSource(
                id: id, name: p.name, category: category, lat: p.lat, lng: p.lng, relation: relation)
        }
        let project: (Double, Double) -> OutingRelation = { [heading] lat, lng in
            outingProject(
                fixLat: fix.lat, fixLng: fix.lng, accuracy: fix.accuracy, heading: heading, placeLat: lat, placeLng: lng)
        }
        let junctionRelations = junctions.values.map { j in
            (junction: j, relation: project(j.lat, j.lng), branches: [OutingRelation]())
        }
        return VergiliusAskBody(
            question: question, locale: AppLanguage.current, provider: provider, lat: fix.lat, lng: fix.lng,
            headingKnown: headingKnown, places: vergiliusPlaces(sources, headingKnown: headingKnown),
            junctionAhead: vergiliusJunctionAhead(junctionRelations),
            nextCrosswalkMeters: vergiliusNextCrosswalkMeters(crosswalks.values.map { project($0.lat, $0.lng) }),
            roadName: road.confirmed,
            log: vergiliusLog(askLogEntries, now: Date().timeIntervalSince1970, text: Self.historyText),
            // 실험판만 능력을 신고한다(spec 2026-12-09 A7) — 정식판 요청 본문은 키가 없어 종전과 같다.
            capabilities: AppConfig.experimentalAskActionsEnabled ? vergiliusExperimentalCapabilities : nil,
            pointable: AppConfig.experimentalAskActionsEnabled
                ? vergiliusPointable(askLogEntries, answerPlaces: answerPlaces) : nil)
    }

    /// 말로 묻기 기록 재료(`log`·`pointable`): 아파트 단지 줄은 뺀다(재료의 장소 목록과 같은 이유 — 도로명주소 자료의 이름이
    /// 국외 모델로 나간다).
    private var askLogEntries: [OutingHistoryEntry] {
        history.entries.filter { entry in
            guard case .place(let place, _, _) = entry.content else { return true }
            return apartmentShapes[place.id] == nil
        }
    }

    /// 로그용 이벤트 이름(글은 쓰지 않는다 — 글자 수만).
    private static func eventLog(_ event: VergiliusStreamEvent) -> String {
        switch event {
        case .text(let delta, let final): "text final=\(final ? 1 : 0) chars=\(delta.count)"
        case .reset: "reset"
        case .done(let text, let renders, let proposal, let extras):
            "done chars=\(text.count) renders=\(renders.count) proposal=\(proposal == nil ? 0 : 1)"
                + " places=\(extras.places.count) action=\(extras.action?.action.rawValue ?? "-") web=\(extras.webSearch ? 1 : 0)"
        case .error(let code): "error code=\(code)"
        case .outOfCoverage: "outOfCoverage"
        case .unknown: "unknown"
        }
    }

    /// 읽기 진행(Kit `VergiliusReader`)이 낸 할 일을 한다.
    private func applyAsk(_ actions: [VergiliusReaderAction], epoch: Int, event: String) {
        guard askEpoch == epoch, askPhase != .idle else { return }
        guideDiagLog("askEvent \(event) actions=\(actions.count)")
        for action in actions {
            switch action {
            case .speak(let sentence):
                if !answerAbandoned { answerQueue.append(sentence) }
            case .discardUnread:
                // 읽기를 그만둔 뒤의 큐는 「끊겼습니다」 하나뿐이다 — 군말을 버리는 reset이 그것까지 지우면 침묵으로 끝난다.
                if !answerAbandoned { answerQueue.removeAll() }
            case .finish(let text, let renders, let proposalPlaceId, let extras):
                answerStreamDone = true
                askTimeoutTask?.cancel()
                if let proposalPlaceId {
                    finishWithProposal(proposalPlaceId)
                } else if let action = extras.action {
                    finishWithAction(action)
                } else {
                    // 웹 검색으로 답했으면 줄 끝에 꼬리를 붙이고 기기 음성도 끝에 한 번 말한다(spec 2026-12-09 A18, ⓑ).
                    let tail = extras.webSearch ? appLocalized("ios.outing.askWebTail") : nil
                    if let tail, !answerAbandoned { answerQueue.append(tail) }
                    let line = [text.trimmingCharacters(in: .whitespacesAndNewlines), tail].compactMap { $0 }.filter { !$0.isEmpty }
                        .joined(separator: " ")
                    let mentioned = extras.places.compactMap { vergiliusMergeAnswerPlace($0, local: localPlace($0.id)) }
                    if let entryID = recordAnswer(line, places: mentioned) {
                        let groups = routeStartCardGroups(renders.map { .routeStart($0) })
                        if !groups.isEmpty { askFollowUp = AskFollowUp(entryID: entryID, routeGroups: groups, proposal: nil) }
                    }
                }
            case .fail(let failure):
                answerStreamDone = true
                askTimeoutTask?.cancel()
                askTask?.cancel()  // 시한으로 끝낸 질문의 스트림도 거둔다(늦은 답은 어차피 읽지 않는다)
                // 받지 못함은 읽을 것이 없다. 끊김은 이미 완결된 문장을 마저 읽고 끊겼다고 말한다.
                // 읽기를 그만둔 뒤(이미 「끊겼습니다」를 세웠다)의 끊김은 더 말하지 않는다.
                if failure == .noAnswer {
                    answerQueue = [appLocalized("ios.outing.askNoAnswer")]
                } else if !answerAbandoned {
                    answerQueue.append(appLocalized("ios.outing.askCutOff"))
                }
            }
        }
        pumpAnswer()
    }

    /// 제안(V22): 모델의 글이 아니라 앱의 틀 문장을 읽고 「도보 안내 시작」 버튼을 보인다. 가게는 요청에 실은 목록의 것이다
    /// (서버가 그 id만 통과시킨다). 목록에서 사라졌으면(세션 안에서는 지우지 않으므로 오지 않는다) 받지 못한 것으로 친다.
    private func finishWithProposal(_ placeId: String) {
        guard let p = places[placeId] else {
            answerQueue = [appLocalized("ios.outing.askNoAnswer")]
            return
        }
        let line = appLocalized("ios.outing.askProposal", bilingual(p.name, roman: p.nameRoman).primary)
        if !answerAbandoned { answerQueue = [line] }  // 그만둔 뒤면 세워 둔 「끊겼습니다」를 남긴다
        let place = OutingHistoryPlace(
            id: placeId, name: p.name, nameRoman: p.nameRoman, lat: p.lat, lng: p.lng, phone: p.phone, address: p.roadAddress)
        // 제안 줄에도 그 가게의 밀기 동작이 붙는다(실험판, spec 2026-12-09 A9 — 답에 나온 장소다).
        let mentioned = AppConfig.experimentalAskActionsEnabled ? [place] : []
        if let entryID = recordAnswer(line, places: mentioned) {
            askFollowUp = AskFollowUp(entryID: entryID, routeGroups: [], proposal: place)
        }
    }

    /// 말로 한 동작(spec 2026-12-09 A12~A14): 모델의 글이 아니라 앱의 틀 문장을 읽는다. 동작 목록은 밀기 동작과 같은 함수
    /// (`vergiliusPlaceActions`)라 한쪽에만 있는 동작이 없다. 전화와 상세는 문장이 끝난 뒤(구간이 닫힐 때) 연다 — 전화 앱이
    /// 오디오를 가져가 이름을 말하기 전에 끊지 않게. 주소는 곧바로 붙여넣기 칸에 넣는다. 말로는 안내를 시작하지 않는다(ⓕ).
    private func finishWithAction(_ request: VergiliusActionRequest) {
        guard let place = localPlace(request.placeId) else {
            // 서버는 앱이 보낸 id만 통과시키므로 원래 오지 않는다 — 그래도 침묵으로 끝내지 않는다.
            let line = appLocalized("ios.outing.askPlaceNotFound")
            if !answerAbandoned { answerQueue = [line] }
            _ = recordAnswer(line, places: [])
            return
        }
        let name = bilingual(place.name, roman: place.nameRoman).primary
        let available = vergiliusPlaceActions(phone: place.phone, address: place.address)
        let line: String
        if !available.contains(request.action) {
            line = request.action == .call
                ? appLocalized("ios.outing.askNoPhone", name) : appLocalized("ios.outing.askNoAddress", name)
        } else {
            switch request.action {
            case .call:
                line = appLocalized("ios.outing.askCalling", name)
                // 이름을 말하지 못하는 갈래(읽기를 그만둔 뒤)에서는 걸지 않는다 — 말이 먼저라야 잘못 알아들었을 때 안다(판정 4).
                if !answerAbandoned, let url = placeTelURL(place.phone) { afterAnswer = { UIApplication.shared.open(url) } }
            case .copyAddress:
                UIPasteboard.general.string = place.address
                line = appLocalized("ios.outing.askCopied", name)
            case .details:
                line = appLocalized("ios.outing.askOpeningDetails", name)
                afterAnswer = { [weak self] in
                    // 그사이 세션이 끝났으면 열지 않는다(다음 나들이에 지난 상세가 뜨지 않게).
                    guard let self, self.isTracking else { return }
                    self.detailPlace = vergiliusDetailPlace(place)
                }
            }
        }
        guideDiagLog("askAction action=\(request.action.rawValue) done=\(available.contains(request.action) ? 1 : 0)")
        if !answerAbandoned { answerQueue = [line] }
        _ = recordAnswer(line, places: [place])
    }

    /// 답 줄의 밀기 동작(spec 2026-12-09 A9). 전화는 시트가 바로 연다(기록 줄의 전화 걸기와 같다). 주소 복사는 화면이 바뀌지 않아
    /// 결과를 한 문장으로 알린다. 상세는 나들이 시트 위에 겹쳐 연다.
    func copyAnswerPlaceAddress(_ place: OutingHistoryPlace) {
        guard let address = place.address else { return }
        UIPasteboard.general.string = address
        say(
            appLocalized("ios.outing.askCopied", bilingual(place.name, roman: place.nameRoman).primary),
            highPriority: true, speechClass: .answer, origin: .response)  // 화면이 바뀌지 않는 활성화 응답(PATTERNS 둘째 판별선)
    }

    func openAnswerPlaceDetails(_ place: OutingHistoryPlace) {
        detailPlace = vergiliusDetailPlace(place)
    }

    /// 앱이 쥔 같은 id의 장소(주변 목록 → 기록의 가게 → 앞선 답의 장소 순). 주변 목록의 가게는 도로명 주소까지 싣는다(A8).
    private func localPlace(_ id: String) -> OutingHistoryPlace? {
        if let p = places[id] {
            return OutingHistoryPlace(
                id: id, name: p.name, nameRoman: p.nameRoman, lat: p.lat, lng: p.lng, phone: p.phone, address: p.roadAddress)
        }
        for entry in history.entries {
            if case .place(let p, _, _) = entry.content, p.id == id { return p }
        }
        for list in answerPlaces.values {
            if let p = list.first(where: { $0.id == id }) { return p }
        }
        return nil
    }

    /// 답을 기록에 적는다(V10 — 답은 끝에서 한 번). 글이 비면 적지 않는다. `places`는 그 답에 나온 장소다(A9, 정식판은 빈 배열).
    private func recordAnswer(_ text: String, places mentioned: [OutingHistoryPlace]) -> Int? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard isTracking, !trimmed.isEmpty else { return nil }
        let entry = history.record(.answer(text: trimmed), at: Date().timeIntervalSince1970)
        if !mentioned.isEmpty { answerPlaces[entry.id] = mentioned }
        // 답 묶음의 상한(V12)으로 밀려난 줄의 장소도 함께 버린다.
        let live = Set(history.entries.map(\.id))
        answerPlaces = answerPlaces.filter { live.contains($0.key) }
        guideDiagLog("history kind=answer places=\(mentioned.count) \(history.logSummary)")
        return entry.id
    }

    /// 묻기 전에 끝나는 질문(위치를 아직 모름) — 서버에 보내지 않고 그 사유를 읽는다.
    private func finishAskEarly(_ text: String, epoch: Int, reason: String) {
        guard askEpoch == epoch else { return }
        guideDiagLog("askEvent \(reason)")
        askTimeoutTask?.cancel()
        answerStreamDone = true
        answerQueue = [text]
        pumpAnswer()
    }

    /// 읽을 줄에서 한 문장을 낸다 — 앞 문장의 끝 신호가 온 뒤에만(대기 칸은 한 칸이다). 매 fix·워치독 틱(`flushAmbient`)과
    /// 끝 신호가 부른다.
    private func pumpAnswer() {
        guard askPhase != .idle, answerInFlight == nil else { return }
        guard !answerQueue.isEmpty else {
            if answerStreamDone { endAskWindow() }
            return
        }
        // 보낼 수 없는 동안은 기다린다(매 fix·워치독 틱과 억제 해제가 다시 부른다): 톤 뒤로 미룬 안내 문장(횡단보도 경고 등)이
        // 슬롯에 있으면 답이 그 슬롯을 밀어내 안전 문장이 늦어지고, 기기 음성 대기 칸에 문장이 있으면 같은 서열 규칙으로
        // 거절되며, 받아쓰기 억제 중이면 채널이 버린다. 어느 쪽이든 보내면 재시도를 헛되이 쓴다.
        // 쥐었거나 낸 횡단보도 경고가 끝나기 전에도 기다린다(V25 — 막힘이 풀리면 경고가 답보다 먼저다. 풀린 경고는 잠시 뒤
        // 슬롯에 들므로 슬롯만 보면 답이 앞선다).
        guard !announcer.hasPending, !deviceSpeech.hasPending, !outputSuppressed, !crosswalkLedger.busy else { return }
        let sentence = answerQueue.removeFirst()
        askPhase = .reading
        stopWaitSound()
        answerSentenceSeq += 1
        let seq = answerSentenceSeq
        answerInFlight = seq
        answerInFlightTimeout?.cancel()
        answerInFlightTimeout = Task { [weak self] in
            try? await Task.sleep(for: .seconds(30))
            guard !Task.isCancelled, let self else { return }
            guideDiagLog("askSentenceTimeout")
            self.answerSentenceEnded(seq, sentence: sentence, spoken: false)
        }
        say(
            sentence, speechClass: .answer, origin: .response,
            onDropped: { [weak self] in self?.answerSentenceEnded(seq, sentence: sentence, spoken: false) },
            onSpoken: { [weak self] in self?.answerSentenceEnded(seq, sentence: sentence, spoken: true) })
    }

    /// 답 문장 하나의 끝(V0a). 끊긴 문장은 질문마다 한 번 다시 읽고(V29 — 경고가 끊은 문장을 경고 뒤에), 또 끊기면 나머지를
    /// 그만두고 「답이 끊겼습니다」만 말한다(답의 글은 기록 목록에 남는다, 판정 13). 그 문장마저 끊기면 그대로 끝낸다.
    ///
    /// ⚠ 다음 문장은 한 틱 미뤄 낸다: 버림 신호는 새 안내 문장의 `announce`가 슬롯을 비우는 도중에 동기로 온다. 여기서 바로
    /// 다시 `announce`하면 그 바깥 호출이 이어서 자기 문장으로 슬롯을 덮어써, 답 문장은 끝 신호 없이 사라지고 구간이 열린 채
    /// 남는다.
    private func answerSentenceEnded(_ seq: Int, sentence: String, spoken: Bool) {
        guard answerInFlight == seq else { return }
        answerInFlight = nil
        answerInFlightTimeout?.cancel()
        answerInFlightTimeout = nil
        if !spoken {
            if answerAbandoned {
                answerQueue.removeAll()
            } else if !answerRetried {
                answerRetried = true
                answerQueue.insert(sentence, at: 0)
            } else {
                guideDiagLog("askAbandoned left=\(answerQueue.count)")
                answerAbandoned = true
                // 끊긴 것이 실패 문장 자체였으면 그것으로 끝낸다(「받지 못함」을 「끊김」으로 바꿔 말하지 않는다).
                let failureLines = [appLocalized("ios.outing.askNoAnswer"), appLocalized("ios.outing.askCutOff")]
                answerQueue = failureLines.contains(sentence) ? [] : [appLocalized("ios.outing.askCutOff")]
            }
        }
        schedulePumpAnswer()
    }

    /// 다음 답 문장을 한 틱 뒤에 낸다 — 끝 신호 콜백 안에서 바로 `announce`하지 않는다(위 ⚠).
    private func schedulePumpAnswer() {
        let epoch = askEpoch
        Task { [weak self] in
            guard let self, self.askEpoch == epoch else { return }
            self.pumpAnswer()
        }
    }

    /// 묻고 답하는 구간의 끝 — 쌓인 주변 묶음이 이제 나간다(V28). 말로 한 동작의 남은 일(전화·상세 열기)을 여기서 한다(A13).
    private func endAskWindow(reason: String = "done") {
        guideDiagLog("askEnd reason=\(reason)")
        let pending = afterAnswer
        afterAnswer = nil
        resetAskReading()
        askPhase = .idle
        flushAmbient()
        pending?()
    }

    /// 기다리던 질문을 거둔다(세대를 올려 늦은 이벤트·시한·끝 신호를 버린다).
    private func cancelAsk() {
        afterAnswer = nil
        askEpoch += 1
        askTask?.cancel()
        askTask = nil
        resetAskReading()
        askPhase = .idle
    }

    private func resetAskReading() {
        askTimeoutTask?.cancel()
        askTimeoutTask = nil
        askWindowCapTask?.cancel()
        askWindowCapTask = nil
        askReader = VergiliusReader()
        answerQueue = []
        answerInFlight = nil
        answerInFlightTimeout?.cancel()
        answerInFlightTimeout = nil
        answerRetried = false
        answerAbandoned = false
        answerStreamDone = false
        stopWaitSound()
    }

    /// 대기음(V30) — 질문을 보낸 때 한 번. 채팅 전송음과 같은 소리다(「질문을 보냈다」). 받아쓰기가 막 끝나 출력 억제는 풀려 있다.
    private func playWaitSound() {
        if waitPlayer == nil, let url = Bundle.main.url(forResource: "chat-send", withExtension: "mp3") {
            waitPlayer = try? AVAudioPlayer(contentsOf: url)
            waitPlayer?.prepareToPlay()
        }
        waitPlayer?.currentTime = 0
        waitPlayer?.play()
    }

    private func stopWaitSound() {
        waitPlayer?.stop()
    }

    /// 기록 한 줄의 문장(시각 꼬리 없이) — 시트의 목록과 질문 재료(V18 「방금 말한 것」)가 같은 문장을 쓴다.
    /// 가게 줄: 「○○카페, 왼쪽」(말한 가게의 방향 모름은 「옆」으로 말했다, 지나온 가게는 방향을 알 때만).
    static func historyText(_ content: OutingHistoryContent) -> String {
        switch content {
        case .place(let place, let side, let passedBy):
            let sideWord: String? = switch side {
            case .left: appLocalized("ios.outing.historyLeft")
            case .right: appLocalized("ios.outing.historyRight")
            case .unknown: passedBy ? nil : appLocalized("ios.outing.historyBeside")
            }
            return joinText(
                bilingual(place.name, roman: place.nameRoman).primary, sideWord,
                passedBy ? appLocalized("ios.outing.historyPassedBy") : nil)
        case .crosswalk(let audioSignal):
            return audioSignal ? appLocalized("ios.outing.crosswalkAheadAudio") : appLocalized("ios.outing.crosswalkAhead")
        case .junction(let shape):
            return junctionLine(shape)
        case .road(let name):
            return appLocalized("ios.outing.roadEntered", name)
        case .answer(let text):
            return text
        }
    }

    // MARK: - 화면용 문장

    /// 상태 행(착지 대상, 이벤트로만 바뀐다 — spec §8.1).
    var statusLine: String {
        guard origin != nil, originLabelDone else { return appLocalized("ios.outing.originPending") }
        // 라벨이 없으면(조회 중·실패) 대체 라벨을 틀에 넣지 않는다 — "출발점 출발점"이 된다.
        guard let originLabel else { return appLocalized("ios.outing.originSet") }
        return appLocalized("ios.outing.originLabel", originLabel)
    }

    var walkedLine: String {
        guard let walkedMeters else {
            return pedometerUnavailable
                ? appLocalized("ios.outing.walkedUnavailable")
                : appLocalized("ios.outing.walked", formatDistance(0))
        }
        return appLocalized("ios.outing.walked", formatDistance(outingDisplayMeters(walkedMeters)))
    }

    /// 진행 방위 문구(방향 행 뒤 절반·조망 머리글).
    var headingLine: String {
        switch heading {
        case .none: appLocalized("ios.outing.headingUnknown")
        case .valid(let b, _): appLocalized("ios.outing.moving", compassWord(b))
        case .stale(let b): appLocalized("ios.outing.lastHeading", compassWord(b))
        }
    }

    /// 앞 상황 윗줄(E82 판정 4): 다음 이정표와 거리, 줄 끝에 진행 방위. 방위가 valid가 아니면 방위 문구만이고(「앞」을 말하지
    /// 않는다), 「앞에 이정표 없음」은 받아 둔 목록에서만(준비되지 않은 상태는 아랫줄이 말한다). 거리는 10m 양자화.
    var directionLine: String {
        let status = outingLandmarkListStatus(places: surroundingsStatus, apartments: apartmentsStatus)
        switch outingAheadUpper(heading: heading, status: status, pick: aheadPick, locationLost: aheadLocationLost) {
        case .headingOnly:
            return headingLine
        case .lastHeading:
            // 위치가 끊긴 동안 쥔 방위는 valid로 남아 있다 — 방위 문구(`headingLine`)는 「이동 중」이라 이 자리에서 고른다.
            guard let b = heading.bearing else { return headingLine }
            return appLocalized("ios.outing.lastHeading", compassWord(b))
        case .noLandmark:
            return joinText(appLocalized("ios.outing.aheadNone"), headingLine)
        case .landmark(let next):
            guard let p = places[next.id] else { return headingLine }
            return joinText(appLocalized("ios.outing.aheadLandmark", displayName(p), formatDistance(next.meters)), headingLine)
        }
    }

    /// 앞 상황 아랫줄(E82 판정 4): 앞 30m 안 길가의 가까운 두세 곳을 한 문장으로. 「없음」(받아 둔 목록에서 비었다)과 모름(확인
    /// 중·실패·지역 밖)·방향 모름을 문장으로 가른다. 줄마다 거리를 싣지 않는다 — 걸을 때마다 글이 바뀌면 커서가 머문 줄을
    /// VoiceOver가 다시 읽는다(spec 리뷰 M9). 글은 실린 곳이 바뀔 때만 바뀐다.
    var nearAheadLine: String {
        let range = formatDistance(Int(outingNearAheadMeters))
        let nodes = outingLandmarkListStatus(places: nodesStatus, apartments: apartmentsStatus)
        switch outingAheadLower(
            heading: heading, status: surroundingsStatus, nodes: nodes, pick: aheadPick, locationLost: aheadLocationLost
        ) {
        case .noHeading:
            return appLocalized("ios.outing.nearAheadNoHeading")
        case .locating:
            return appLocalized("ios.outing.nearAheadLocating")
        case .empty, .surroundings(.ready):
            return appLocalized("ios.outing.nearAheadEmpty", range)
        case .surroundings(.loading):
            return appLocalized("ios.outing.surroundingsLoading")
        case .surroundings(.failed):
            return appLocalized("ios.outing.surroundingsFailed")
        case .surroundings(.outOfCoverage):
            return appLocalized("ios.outing.outOfCoverage")
        case .items(let items):
            let parts = items.compactMap(nearItemText)
            guard !parts.isEmpty else { return appLocalized("ios.outing.nearAheadEmpty", range) }
            return appLocalized(
                "ios.outing.nearAhead", range, parts.joined(separator: appLocalized("ios.outing.bundleNameSeparator")))
        }
    }

    private func nearItemText(_ item: OutingNearItem) -> String? {
        switch item {
        case .place(let id, let side): places[id].map { Self.nearPlaceLine(name: displayName($0), side: side) }
        case .crosswalk: appLocalized("ios.outing.nearCrosswalk")
        case .junction(let shape): Self.nearJunctionLine(shape)
        }
    }

    /// 아랫줄의 장소 한 곳 — 좌우는 `OutingSide`에서만(spec §14 소스 가드). 모르면 이름만.
    static func nearPlaceLine(name: String, side: OutingSide) -> String {
        switch side {
        case .left: appLocalized("ios.outing.nearLeft", name)
        case .right: appLocalized("ios.outing.nearRight", name)
        case .unknown: name
        }
    }

    /// 아랫줄의 교차로 한 곳(「앞에」 없는 낱말 — 줄 머리가 이미 앞 30m를 말한다).
    static func nearJunctionLine(_ shape: OutingJunctionShape) -> String {
        switch shape {
        case .side(let side, let alley):
            switch side {
            case .left: appLocalized(alley ? "ios.outing.nearJunctionLeftAlley" : "ios.outing.nearJunctionLeftPath")
            case .right: appLocalized(alley ? "ios.outing.nearJunctionRightAlley" : "ios.outing.nearJunctionRightPath")
            case .unknown: appLocalized("ios.outing.nearJunctionBranch")
            }
        case .cross: appLocalized("ios.outing.nearJunctionCross")
        case .tee: appLocalized("ios.outing.nearJunctionTee")
        case .branching: appLocalized("ios.outing.nearJunctionBranch")
        }
    }

    /// 띠바 요약(걸은 거리 1m 단위, E54 — 비프만 10m).
    var bandLine: String {
        if !isTracking { return appLocalized("ios.outing.ended") }
        guard let walkedMeters else { return appLocalized("ios.outing.heading") }
        return appLocalized("ios.outing.band", formatDistance(outingDisplayMeters(walkedMeters)))
    }

    private func compassWord(_ bearing: Double) -> String {
        switch Int(((bearing.truncatingRemainder(dividingBy: 360) + 360 + 22.5) / 45).rounded(.down)) % 8 {
        case 0: appLocalized("ios.outing.dir.n")
        case 1: appLocalized("ios.outing.dir.ne")
        case 2: appLocalized("ios.outing.dir.e")
        case 3: appLocalized("ios.outing.dir.se")
        case 4: appLocalized("ios.outing.dir.s")
        case 5: appLocalized("ios.outing.dir.sw")
        case 6: appLocalized("ios.outing.dir.w")
        default: appLocalized("ios.outing.dir.nw")
        }
    }

    // MARK: - 무-fix 감시·안전망

    private func startWatchdog() {
        watchdog?.cancel()
        watchdog = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(2))
                guard let self else { return }
                guard self.isTracking else { continue }
                self.tickWatchdog()
            }
        }
    }

    private func tickWatchdog() {
        let now = uptimeNow
        guard let startedAt else { return }
        let fixRef = max(startedAt, lastFixAt ?? startedAt)
        if now - fixRef >= noFixSeconds { routeUnreliableTone(now: now) }
        dropStaleAhead(now: now)
        if origin == nil { decideOrigin(fix: nil, now: now) }
        refreshPedometerAvailability()
        flushAmbient()
        // 국면 무관 안전망(spec §5.3·§9). 나들이엔 도착 창이 없으므로 두 축 모두 산다.
        let progressRef = max(startedAt, sessionLastProgressAt ?? startedAt)
        if let reason = sessionIdleStep(
            secondsSinceUsableFix: now - fixRef, secondsSinceProgress: now - progressRef,
            noFixSeconds: GuideTuning.walk.sessionIdleNoFixSeconds
        ) {
            endIdle(reason: reason)
            return
        }
        // 약신호 통지(도보 안내 동형) — 전경 ∧ VoiceOver일 때만 낸다(spec §13). VoiceOver를 쓰지 않거나 화면이 꺼진
        // 사용자에게 기기 음성으로 30초마다 "신호 약함"을 말하지 않는다. 전경 기기 음성 스위치가 켜져 있어도 상태 알림이라
        // VoiceOver로 낸다(`OutingSpeechOrigin.status`).
        if now - fixRef >= noFixTimeout, isForeground, UIAccessibility.isVoiceOverRunning {
            if let last = lastStaleNoticeAt, now - last < staleRenotifyInterval { return }
            lastStaleNoticeAt = now
            announcer.announce(
                appLocalized("beacon.weak"), speechClass: .deferrable, deviceOverVoiceOver: deviceOverVoiceOver(.status))
        }
    }

    /// fix가 끊기거나 못 쓰는 동안 쥐고 있던 앞 상황을 내린다(E82 판정 4: 「앞」은 지금 걷는 방향을 알 때만). 방위 상태 자체와
    /// 다른 판정(지나침·횡단보도·조망)은 건드리지 않는다 — 다음 쓸 수 있는 fix가 방위와 앞 상황을 다시 정한다. 내린 사유가 위치
    /// 끊김이라는 표식(`aheadLocationLost`)을 함께 세운다(2026-11-17 판정의 두 줄). 같은 값을 다시 쓰지 않는다 — 관찰 갱신이
    /// 감시 타이머마다 시트를 다시 그리게 된다.
    private func dropStaleAhead(now: Double) {
        guard outingAheadLocationLost(heading, state: headingState, lastUsableFixAt: lastFixAt, now: now) else { return }
        if aheadPick != nil { aheadPick = nil }
        if !aheadLocationLost { aheadLocationLost = true }
    }

    private func routeUnreliableTone(now: Double) {
        let out = toneLayerStep(state: toneState, input: ToneLayerInput(unreliable: true), now: now)
        toneState = out.state
        if let tone = out.tone { playTone(tone) }
    }

    // MARK: - 권한·오류

    private func handle(locationError code: CLError.Code) {
        guard code == .denied else { return }
        endOnFailure("beacon.denied")
    }

    private func handle(authorization status: CLAuthorizationStatus) {
        switch status {
        case .denied, .restricted: endOnFailure("beacon.denied")
        default: break
        }
    }

    private func handle(accuracy: CLAccuracyAuthorization) {
        if accuracy == .reducedAccuracy { endOnFailure("beacon.reduced") }
    }

    private func endOnFailure(_ key: String) {
        guard isTracking else { return }
        let text = appLocalized(key)
        endLeavingScreen(reason: text, playStopTone: false)
        sayEnd(text, speechClass: .actionable)
    }

    // MARK: - 출력

    private func playTone(_ tone: BeaconTone) {
        guard !outputSuppressed else { return }
        tones.play(tone)
        // 가청 상태는 세션 중에도 바뀐다 — 톤마다 다시 판정한다(도보 `playTone` 동형, 구현 검증 N4). 시작 뒤의
        // "들림 → 안 들림" 전이만 알린다(시작 때는 시작 문장이 함께 말한다).
        let degraded = isTracking && !tones.isBackgroundAudible
        if degraded != soundDegraded {
            soundDegraded = degraded
            if degraded, startAnnounced {
                ResultHaptic.fire(.attention)
                // 소리 상태 알림은 자동 안내가 아니다(E82 구현 뒤 판정 ③ 「신호 약함」과 같은 성격) — 전경 VoiceOver에서는 VoiceOver로.
                say(appLocalized("ios.beacon.soundBackgroundUnavailable"), speechClass: .actionable, origin: .status)
            }
        }
        // 재생 수단이 죽었으면 침묵의 원인을 알린다(도보 안내와 같은 문장·같은 진입 1회 진동).
        if tones.isSilenced {
            guard !silencedNoticed else { return }
            silencedNoticed = true
            ResultHaptic.fire(.failure)
            // 「소리를 낼 수 없다」를 방금 실패한 소리 채널로 말하지 않는다 — 들리지 않으면 다시 알리지도 않는다(`silencedNoticed`).
            say(appLocalized("ios.beacon.soundUnavailable"), speechClass: .actionable, origin: .status)
        } else {
            silencedNoticed = false
        }
    }

    /// 문장 창구 — 톤 뒤 지연(`DeferredAnnouncer`)을 지나 `post`에서 채널이 갈린다. `speechClass`는 기본값 없는 필수
    /// 인자다(E53 spec §3.4). 주변 문장(가게·도로명·출발점)은 `.ambient`(E82 V0b — 백그라운드 발화 여부는 행동 문장과
    /// 같고, 서열은 맨 아래라 안전 문장이 끊는다), 안전망 종료만 미룸이다.
    ///
    /// 발화 전달 계약(E82 V0a): `onSpoken`은 그 문장이 **끝까지 말해졌을 때**, `onDropped`는 채널에 실리지 못했거나
    /// 말해지기 전에 밀려났거나 말하다 끊겼을 때 불린다 — 한 문장에 둘 중 많아야 하나, 한 번이다. 세션 경계(`stop()`)가
    /// 버린 문장은 어느 쪽도 불리지 않는다. 「말했다」 표시와 기록은 `onSpoken`에서 넣는다(V5).
    ///
    /// `origin`(E82 판정 7)은 기본값 없는 필수 인자다: 자동 안내(`.automatic`)만 전경 기기 음성 스위치를 따르고, 화면 전이에 딸린
    /// 시작·종료 문장(`.transition`)과 조작의 직접 응답(`.response`)은 전경 VoiceOver에 남는다.
    private func say(
        _ text: String, highPriority: Bool = false, speechClass: GuideSpeechClass, origin: OutingSpeechOrigin,
        onDropped: (() -> Void)? = nil, onSpoken: (() -> Void)? = nil
    ) {
        // 주변 문장이 실려 있는 동안 내는 다른 문장은 그 문장을 끊는다(V0b) — 누가 끊었는지를 여기서 적어 둔다.
        if speechClass != .ambient { ambientInFlight?.cutByGuide = true }
        announcer.announce(
            text, highPriority: highPriority, speechClass: speechClass,
            deviceOverVoiceOver: deviceOverVoiceOver(origin), onDropped: onDropped, onSpoken: onSpoken)
    }

    /// 이 자리의 문장을 전경 ∧ VoiceOver에서도 기기 음성으로 낼 것인가(E82 판정 7) — 스위치 실효값과 문장의 자리(Kit 판정).
    private func deviceOverVoiceOver(_ origin: OutingSpeechOrigin) -> Bool {
        outingDeviceOverVoiceOver(switchEnabled: GuideSpeechOutput.outingForegroundSpeechEnabled, origin: origin)
    }

    /// 종료 문장 — 전하지 못하면(백그라운드 버림·대기 칸에서 사라짐) 장부에 남겨 복귀 때 갚는다(설계 리뷰 M6).
    private func sayEnd(_ text: String, speechClass: GuideSpeechClass) {
        // 장부 시각은 종료 시각이다 — 되돌릴 때의 시각이면 30분 만료(맥락 밖 낭독 가드)가 되돌림마다 미뤄진다(코드 품질 리뷰 n1).
        let endedAt = ContinuousClock.now
        say(text, highPriority: true, speechClass: speechClass, origin: .transition) { [weak self] in
            self?.owedEndReason = (text, endedAt)
        }
    }

    /// 길 구조 문장(교차로 예고) — 보호 창만 세운다(주변 문장을 3초 미룸). 기기 음성 칸의 보호(유효 시간 면제)는 받지
    /// 않는다: 20m 앞에서 말하는 위치 문장이라 6초 넘게 늦으면 이미 지난 골목을 말한다(접근성 감사 MINOR-1).
    /// `record`: 끝까지 말해지면 기록에 적을 재료(기본값 없음 — 적지 않을 문장은 nil을 밝힌다).
    private func sayGuarded(_ text: String, record: OutingHistoryContent?) {
        protectedUntil = uptimeNow + protectSeconds
        say(text, speechClass: .actionable, origin: .automatic, onSpoken: spokenRecorder(record))
    }

    /// 안전 문장(시작·횡단보도) — 나간 뒤 보호 창 동안 주변 문장을 미룬다.
    private func sayProtected(_ text: String, record: OutingHistoryContent?, origin: OutingSpeechOrigin) {
        protectedUntil = uptimeNow + protectSeconds
        protectedText = text
        say(text, speechClass: .actionable, origin: origin, onSpoken: spokenRecorder(record))
    }

    /// 횡단보도 예고 한 문장(안전 문장). 끝까지 말해지면 「말했다」를 세우고(`crosswalkSpokenToEnd`), 실리지 못했거나 끊기면
    /// 다시 쥔다(`crosswalkDropped`) — 받아쓰기 시작·완료가 막 낸 경고를 끊어도 사라지지 않는다(E82 V25).
    /// `queued`: VoiceOver 대기열 뒤(낮은 우선순위)로 낸다 — 막힘이 풀려 내는 경고만 참이다(`speakHeldCrosswalk`).
    private func speakCrosswalk(_ notice: OutingCrosswalkNotice, queued: Bool) {
        let text = appLocalized(notice.hasAudioSignal ? "ios.outing.crosswalkAheadAudio" : "ios.outing.crosswalkAhead")
        stopWaitSound()  // 경고가 오면 대기음을 멈춘다(V30)
        protectedUntil = uptimeNow + protectSeconds
        protectedText = text
        queuedText = queued ? text : nil
        say(
            text, speechClass: .actionable, origin: .automatic,
            onDropped: { [weak self] in self?.crosswalkDropped(notice) },
            onSpoken: { [weak self] in self?.crosswalkSpokenToEnd(notice) })
    }

    private func crosswalkSpokenToEnd(_ notice: OutingCrosswalkNotice) {
        guard isTracking else { return }
        crosswalkLedger.spoke(notice.id)
        guideDiagLog("crosswalkSpoken n=\(logSeq(notice.id))")
        recordHistory(.crosswalk(audioSignal: notice.hasAudioSignal))
        if askPhase != .idle { schedulePumpAnswer() }  // 경고를 기다리던 답을 잇는다(그 밖에는 매 fix·2초 틱)
    }

    /// 낸 경고가 버려졌다 — 막힘 여부와 무관하게 다시 쥔다(Kit `OutingCrosswalkLedger.dropped`). 받아쓰기 시작은 기기 음성을
    /// 억제보다 먼저 멈추므로 막히기 직전의 버림도 여기 온다: 그때는 잠시 뒤 다시 내려다 막혀 있으면 진동하고 풀릴 때를
    /// 기다린다. 화면 탐색 낭독이 끊은 것도 같은 길이다(횡단보도마다 재시도 상한 `outingCrosswalkRetryLimit`).
    private func crosswalkDropped(_ notice: OutingCrosswalkNotice) {
        guard isTracking else { return }
        let action = crosswalkLedger.dropped(notice, suppressed: outputSuppressed)
        switch action {
        case .hold(let vibrate):
            guideDiagLog("crosswalkDropped n=\(logSeq(notice.id)) action=hold haptic=\(vibrate ? 1 : 0)")
            if vibrate { ResultHaptic.fire(.attention) }
        case .retry:
            guideDiagLog("crosswalkDropped n=\(logSeq(notice.id)) action=retry")
            scheduleHeldCrosswalk(after: outingCrosswalkRetryDelaySeconds, queued: false, mayDefer: true)
        case .giveUp:
            guideDiagLog("crosswalkDropped n=\(logSeq(notice.id)) action=giveUp")
            if askPhase != .idle { schedulePumpAnswer() }
        case .superseded:
            guideDiagLog("crosswalkDropped n=\(logSeq(notice.id)) action=superseded")
        }
    }

    /// 발화 막힘이 풀렸다 — 쥔 횡단보도 경고를 낸다(E82 V25). 받아쓰기를 끝낸 화면은 같은 순간 포커스를 옮기고 받아쓴 원문을
    /// 통지하므로, 그 통지가 먼저 게시되게 잠시 미루고 VoiceOver 대기열 뒤로 낸다(원문 통지 → 경고 순서. `.high`로 내면
    /// 끊기지는 않지만 시작한 뒤 끊을 수 없어 원문 통지가 밀리거나 버려진다 — 사용자가 방금 말한 내용 전체를 잃는다).
    private func releaseHeldCrosswalk() {
        guard isTracking, crosswalkLedger.held != nil else { return }
        scheduleHeldCrosswalk(after: outingCrosswalkReleaseDelaySeconds, queued: true, mayDefer: false)
    }

    /// `mayDefer`: 낼 순간 다른 안내 문장이 아직 끝나지 않았으면 한 번 더 미룬다 — 버림 뒤 재시도만 참이다. 재시도는 기본
    /// 우선순위라 말하는 중인 갈림길 예고(VoiceOver)를 끊고, 지연 슬롯에 기다리던 문장을 버린다(그 갈림길은 이미 말한 것으로
    /// 적혀 다시 나오지 않는다). 풀림은 대기열 뒤(.low)로 내므로 끊지 않는다.
    private func scheduleHeldCrosswalk(after seconds: Double, queued: Bool, mayDefer: Bool) {
        heldCrosswalkTask?.cancel()
        heldCrosswalkTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(seconds))
            guard !Task.isCancelled else { return }
            self?.speakHeldCrosswalk(queued: queued, mayDefer: mayDefer)
        }
    }

    /// 쥔 경고를 지금 낸다(풀림·재시도 공통). 그 사이 다시 막혔으면 쥔 채 진동만 하고 풀릴 때를 기다린다. 사람은 물을 때
    /// 서므로 방향을 새로 판정할 수 없다: 후보에서 사라졌거나, 예고 범위 밖으로 멀어졌거나, 마지막으로 알던 위치와 방향으로
    /// 보아 뒤쪽이 확실하면 말하지 않고, 모르면 말한다(Kit `outingHeldCrosswalkVerdict`).
    private func speakHeldCrosswalk(queued: Bool, mayDefer: Bool) {
        heldCrosswalkTask = nil
        guard isTracking, let held = crosswalkLedger.held else { return }
        if outputSuppressed {
            let vibrate = crosswalkLedger.stillSuppressed()
            guideDiagLog("crosswalkHeld n=\(logSeq(held.id)) haptic=\(vibrate ? 1 : 0) after=retry")
            if vibrate { ResultHaptic.fire(.attention) }
            return
        }
        if mayDefer, announcer.hasPending || !GuideSpeechOutput.announcementsFinished
            || GuideSpeechOutput.speechBusy(deviceSpeech) {
            guideDiagLog("crosswalkHeld n=\(logSeq(held.id)) deferred=1")
            scheduleHeldCrosswalk(after: outingCrosswalkRetryDelaySeconds, queued: queued, mayDefer: false)
            return
        }
        let verdict = outingHeldCrosswalkVerdict(fix: lastFix, heading: heading, crosswalk: crosswalks[held.id])
        var silencing: [String] = []
        if let fix = lastFix {
            let pairs = crosswalks.values.map { c in
                (crosswalk: c, relation: outingProject(
                    fixLat: fix.lat, fixLng: fix.lng, accuracy: fix.accuracy,
                    heading: heading, placeLat: c.lat, placeLng: c.lng))
            }
            silencing = outingCrosswalkSilenced(after: held.id, crosswalks: pairs)
        }
        guard let notice = crosswalkLedger.release(verdict: verdict, silencing: silencing) else {
            guideDiagLog("crosswalkReleased n=\(logSeq(held.id)) spoken=0 reason=\(verdict.rawValue)")
            if askPhase != .idle { schedulePumpAnswer() }
            return
        }
        lastJunctionNoticeAt = uptimeNow
        guideDiagLog("crosswalkReleased n=\(logSeq(notice.id)) spoken=1 audio=\(notice.hasAudioSignal) queued=\(queued ? 1 : 0)")
        speakCrosswalk(notice, queued: queued)
    }

    /// 그 문장이 끝까지 말해졌을 때 기록에 적는 콜백(V10). 적을 재료가 없으면 끝 신호를 추적하지 않는다.
    private func spokenRecorder(_ record: OutingHistoryContent?) -> (() -> Void)? {
        record.map { record in { [weak self] in self?.recordHistory(record) } }
    }

    /// 주변 문장 중 한 줄짜리(도로명·출발점) — 한 칸에 두고(최신이 이긴다) 채널이 빌 때 낸다(`flushAmbient`). 가게는
    /// 이 칸이 아니라 묶음(`bundle`)에 id로 쥔다.
    private func sayLow(_ text: String, record: OutingHistoryContent?) {
        deferredLow = text
        deferredLowRecord = record
        deferredLowRetried = false
        flushAmbient()
    }

    /// 실제 게시. 채널은 게시 시점에 하나만(spec §7.3, E53 spec §2): 전경 ∧ VoiceOver면 VoiceOver 통지(전경 기기 음성 스위치가
    /// 켜졌고 자동 안내이며 소리가 들리는 상태면 기기 음성, E82 판정 7 — 지연 슬롯이 나른 `deviceOverVoiceOver`), 전경 ∧
    /// VoiceOver 꺼짐은 기기 음성, 백그라운드는 토글 켬 ∧ 행동·주변 문장이면 기기 음성이고 그 밖은 버린다(판정 ② — 끄면
    /// 화면이 꺼진 동안은 효과음만).
    ///
    /// 돌려주는 값은 「채널에 실렸는가」다(E82 V0a). 실린 뒤의 끝은 채널이 알린다: 끝까지 말했으면 창구가 넘긴
    /// `onSpoken`(지연 슬롯에서 `claimSpokenHandler()`로 가져온다), 밀려나거나 끊겼으면 `onLateDrop`.
    @discardableResult
    private func post(
        _ message: String, highPriority: Bool, bypassSuppression: Bool,
        speechClass: GuideSpeechClass, onLateDrop: (() -> Void)?
    ) -> Bool {
        let onSpoken = announcer.claimSpokenHandler()
        let deviceOverVoiceOver = announcer.claimDeviceOverVoiceOver()
        let queued = message == queuedText
        if queued { queuedText = nil }
        guard bypassSuppression || !outputSuppressed else { return false }
        let channel = GuideSpeechOutput.channel(
            speechClass, foregroundDeviceSpeech: true, backgroundAudible: tones.isBackgroundAudible,
            askWindowActive: askPhase != .idle, deviceOverVoiceOver: deviceOverVoiceOver)
        // `channel=`의 값은 종전 로그와 같은 소문자(voiceover·device) + E53의 drop. `fg=`·`class=`는 E53 판독용 —
        // 종전 로그는 기기 음성이 잠금 때문인지 VoiceOver가 꺼져서인지 가르지 못했다(로그 색인 09-30 행).
        // 말한 글은 쓰지 않는다 — 종류(`class=`)와 글자 수만(가게·도로 이름이 디스크 로그에 남지 않게, E82 V10).
        guideDiagLog(
            "outingSpeak channel=\(channel == .voiceOver ? "voiceover" : channel.rawValue) "
                + "fg=\(GuideSpeechOutput.isForeground ? 1 : 0) class=\(speechClass.rawValue) "
                + "chars=\(message.count) queued=\(queued ? 1 : 0) dov=\(deviceOverVoiceOver ? 1 : 0)")
        switch channel {
        case .voiceOver:
            // 전달을 묻는 문장만 끝 신호를 추적한다 — 끝까지 말했으면 `onSpoken`, 끊겼거나 신호가 없으면 버림이다.
            GuideSpeechOutput.postVoiceOver(
                spokenUnits(message), highPriority: highPriority, queued: queued,
                outcome: onSpoken.map { onSpoken in
                    { outcome in
                        switch outcome {
                        case .spoken: onSpoken()
                        case .dropped: onLateDrop?()
                        }
                    }
                })
            return true
        case .device:
            // 보호 문장(시작·횡단보도)은 유효 시간으로 버리지 않고 주변 문장에 밀리지 않는다(구현 검증 N6·보호 창).
            // 종료·거절(.high)은 대기하지 않고 선점한다(설계 리뷰 M2). 안전·행동 문장은 말하는 중인 주변 문장을 끊는다
            // (E82 V0b, 대기 칸 계약 8).
            deviceSpeech.submit(
                spokenUnits(message), highPriority: highPriority, protected: message == protectedText,
                bypassSuppression: bypassSuppression, speechClass: speechClass,
                onDropped: { _ in onLateDrop?() }, onSpoken: onSpoken)
            return true
        case .drop:
            return false
        }
    }
}
