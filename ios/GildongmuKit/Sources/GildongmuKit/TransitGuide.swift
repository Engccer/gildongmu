import Foundation

/// 대중교통 실시간 길 안내 상태 머신 — 웹 `src/lib/transit-guide.ts`의 1:1 미러
/// (B2 스펙 §4.2). 공유 fixture(`transit-guide-scenarios.json`)가 동조를 강제한다.
///
/// 입력은 GPS fix가 아니라 폴링 응답·사용자 액션·시각이다(RouteGuide 리듀서와
/// 별개). 판정은 전부 여기서 하고 앱 `TransitGuideModel`은 폴링 I/O·통지만 한다.
///
/// 핵심 계약(웹 원본 주석 참조): leg 전환은 사용자 확인(advance), 신호 상태는
/// 배타 enum(데이터 없음 ≠ 조회 실패), 잠금은 복합 키(식별자 원문 무변형),
/// phaseGen·seq 커밋(늦은 응답 폐기), 이벤트는 입력당 최대 1개(원자 전이).

public enum TransitTrackMode: String, Codable, Sendable {
    case seoulBus, tagoBus, subway
}

/// boarding(2026-08-22 N3): 차량을 골랐고 그 차량의 **승차 정류소 도착**을 기다린다.
/// 폴링 대상은 waiting과 같다(승차 정류소). riding 승격은 도착 관측 또는 사용자
/// 선언(confirmBoarded·restoreBoarding) 두 길뿐 — 미등장을 탑승으로 추론하지 않는다.
public enum TransitPhase: String, Sendable {
    case waiting, boarding, riding, arrived, done
}

/// riding 진입 경위 — observed=승차 정류소 도착 관측(지하철 진입 0·도착 1), declared=사용자 선언·근사 잠금,
/// departed=서울버스 "곧 도착"(잔여 0) 뒤 소실 관측(A41 — 그 차량이 서고 떠났다. 정차 자체는 API에 없다).
public enum TransitBoardedCause: String, Sendable {
    case observed, declared, departed
}

public enum TransitSignal: String, Sendable {
    /// neverSeen: 잠금 이후 한 번도 관측되지 않은 채 상한 경과(A16 L2).
    /// signalLost(관측되다 소실)와 원인도 사용자 행동도 다르다 — 합치지 말 것.
    case tracking, notYetVisible, neverSeen, signalLost, upstreamFailed, untrackable
}

/// 잠금·매칭 복합 키(§4.2). vehicleId "" = 근사 잠금(차량 식별자 부재, §13.2).
public struct TransitLock: Codable, Sendable, Equatable {
    public let mode: TransitTrackMode
    public let routeId: String
    public let direction: String
    public let vehicleId: String
    /// 근사 잠금의 급행 선언(spec 2026-09-02 §6, 웹 미러) — 하차역 목록에서 급행 항목을 우선한다. 식별자 잠금엔 nil.
    public let express: Bool?

    public init(mode: TransitTrackMode, routeId: String, direction: String, vehicleId: String, express: Bool? = nil) {
        self.mode = mode
        self.routeId = routeId
        self.direction = direction
        self.vehicleId = vehicleId
        self.express = express
    }
}

/// 근사 잠금 판별(§13.2): tagoBus(식별자 자체가 없다)와 "이미 탔어요"
/// (seoulBus·subway에서 식별자 없이 선언)가 같은 소비 한계를 상속한다 —
/// arrived 전이 금지·advance 상시·기준 차량 교체 통지·근사 주석.
public func isApproxTransitLock(_ lock: TransitLock) -> Bool {
    lock.vehicleId.isEmpty
}

/// 비관측 잠금(A34 2026-09-11, spec `2026-09-11-transit-reboard-and-handoff-design.md` §4.2): 근사 잠금 중
/// 지방버스가 아닌 것 — 지하철·서울버스의 "열차 정보 없이 계속" 폴백. 어느 열차인지 모르므로 하차역 도착
/// 목록을 매칭하지 않고(잔여 최소 열차 = 하차역 코앞 열차를 내 열차로 잡던 어림값의 폐지) 폴도 하지 않는다.
/// 출구는 `advance` 상시 + 탑승 변경 + 안내 종료. 지방버스 근사는 설계상 유일한 추적이라 종전 그대로.
public func transitLockIsUnobserved(_ lock: TransitLock) -> Bool {
    isApproxTransitLock(lock) && lock.mode != .tagoBus
}

/// boarding 국면에서 **도착 관측이 끝났는가**(N3 ① 2026-09-10 판정, spec
/// `2026-09-11-boarding-manual-advance-design.md` §4.1). 참일 때만 수동 진행 수단
/// ([선택한 열차에 탔어요])을 세운다 — 그 밖에는 승차 정류소 도착 관측이 riding
/// 승격을 자동으로 하므로 선언 버튼을 세울 이유가 없다(위원장: 고른 직후에는 아직
/// 차량이 오지 않았다).
/// `signalLost`는 연속 미등장·`vehiclePassed`와 **심야·미제공**(빈 목록은 실패 분기를 지나지
/// 않고 미등장으로 쌓인다)이 모이는 자리이고, `upstreamFailed`는 조회 실패다. `neverSeen`은
/// riding 전용 축이라 이 국면에 없다.
/// 웹 `boardingObservationLost` 미러.
public func transitBoardingObservationLost(_ signal: TransitSignal) -> Bool {
    signal == .signalLost || signal == .upstreamFailed
}

/// boarding 국면에서 선언 버튼([선택한 열차에 탔어요])을 세우는가. 관측이 끝났거나(N3 ①), 고른 열차가 고르는 순간 이미
/// 승강장에 있어 자동 승격을 미룬 채 사용자 확인을 기다릴 때(A74)다. 웹 `boardingDeclareOffered` 미러.
public func transitBoardingDeclareOffered(
    signal: TransitSignal, boardConfirmPending: Bool, boardDepartedSeen: Bool
) -> Bool {
    transitBoardingObservationLost(signal) || boardConfirmPending || boardDepartedSeen
}

public func transitBoardingDeclareOffered(_ state: TransitGuideState) -> Bool {
    transitBoardingDeclareOffered(
        signal: state.signal, boardConfirmPending: state.boardConfirmPending,
        boardDepartedSeen: state.boardDepartedSeen)
}

/// 승차 대기 목록의 풀(A74): 조회 역을 이미 떠난 것으로 서버가 판정한 열차(`departedLikely`)를 뺀다 — 고르면 한 대
/// 앞 열차를 따라가게 된다. [이미 탔어요]의 열차 고르기(`transitAboardCandidates`)는 이 필터를 지나지 않는다
/// (그 열차에 타고 있는 사람의 길). 웹 `boardablePool` 미러.
public func transitBoardablePool(_ items: [TransitTrackItem]) -> [TransitTrackItem] {
    items.filter { $0.departedLikely != true }
}

/// "이미 탔어요" 흐름의 후보 필터(A34 ②, spec §4.2 리뷰 B2): 사용자가 "지금 지나는 역"이라 답한 역의
/// 도착 목록에서 **그 역에 있는 열차**(진입 0·도착 1·출발 2·전역 출발/진입/도착 3·4·5 — 한 정거장 안)만
/// 남긴다. `99`(N번째 전역, 두 정거장 이상 밖)는 사용자가 타고 있을 수 없다. 이 필터가 N3의 교차검증
/// (선택 열차의 승차 정류소 도착 관측)과 같은 급의 증거 — "내가 있다고 말한 역에 그 열차가 있다" — 를
/// 만들어, 선언 식별 잠금(`boardAboard`)이 확정 도착 권한을 갖는 근거다. 웹 `aboardCandidates` 미러.
public func transitAboardCandidates(_ items: [TransitTrackItem]) -> [TransitTrackItem] {
    items.filter { item in
        guard let code = item.arrivalCode else { return false }
        return ["0", "1", "2", "3", "4", "5"].contains(code)
    }
}

/// 안내 대상으로 조립된 탑승 leg(§4.1). 도보 leg는 대기 문맥으로 흡수된다.
public struct TransitGuideLane: Codable, Sendable, Equatable {
    public let lineName: String
    public let lineNameEn: String?
    public let key: String
}

public struct TransitGuideLeg: Codable, Sendable {
    public fileprivate(set) var lanes: [TransitGuideLane]?
    /// 재기준 정류장의 집합을 아직 모른다(E76 후속 ⓔ, 리뷰 M1) — `transitLegFromStop`이 세우고 `phase=lanes` 응답 반영이
    /// 지운다. 응답 전·실패·늦은 응답 폐기 뒤에도 남아 「노선 모름」(`transitRideLineUnconfirmed`)으로 읽힌다. 웹 `lanesPending` 미러.
    public fileprivate(set) var lanesPending: Bool = false
    public let mode: String // "bus" | "subway"
    public fileprivate(set) var lineName: String
    /// nil = 추적 불가(비수도권 지하철·정보 결손) — 수동 전진만 가능.
    public let trackMode: TransitTrackMode?
    public fileprivate(set) var boardName: String
    public let alightName: String
    /// 영문 표시 조각(E27 잔여 ①, `lang=en` 조회에만 — 웹 `TransitGuideLeg` 미러).
    ///
    /// ⚠ 위 한국어 필드는 en 세션에서도 한국어다 — 조인(매핑표·조회 쿼리·종착 검사)이 그 값으로
    /// 돌기 때문이고, 여기 영문을 넣으면 오류가 아니라 "실시간 정보가 영영 안 뜬다"가 된다.
    public fileprivate(set) var lineNameEn: String?
    public fileprivate(set) var boardNameEn: String?
    public let alightNameEn: String?
    public fileprivate(set) var boardStop: TransitLegStop?
    public let alightStop: TransitLegStop?
    /// 경유 전체(양 끝 포함, includeStops 미보유 시 []) — 종착 검사(§5.1) 축.
    public fileprivate(set) var viaStops: [TransitLegStop]
    public fileprivate(set) var stationCount: Int?
    public fileprivate(set) var routeId: String?
    public let wayCode: Int?
    public fileprivate(set) var walkBeforeMinutes: Int?
    /// 하차역 빠른하차 문 위치(E5). 판정 불가·미커버는 nil.
    public let quickExit: QuickExit?
    /// 급행 정차역 이름 집합(A16 L1, 단일 패턴 노선에만 — 부재 = 판정 불가). 웹 미러.
    public let expressStops: [String]?
    /// `expressStops`와 같은 순서의 ODsay `stationID` — 있으면 ID 판정이 정본.
    public let expressStopIds: [String]?
    /// 하차 출구 번호(E25, 서버 문맥 게이트 + 소비자 형식 게이트 통과값).
    public let exitAlight: String?
    /// 구간 소요 분(ODsay `TransitLeg.minutes`) — 유휴 폴 정지 한계의 근거(E36 §4.2.6). 표시엔 쓰지 않는다.
    /// 재기준(`transitLegFromStop`)이 그 정류장부터의 분으로 줄인다 — 그래서 파일 안에서만 쓴다.
    public fileprivate(set) var minutes: Int?

    /// `lanesPending`은 런타임 표식이라 디코딩·인코딩 대상이 아니다(공유 fixture에 없다).
    private enum CodingKeys: String, CodingKey {
        case lanes, mode, lineName, trackMode, boardName, alightName, lineNameEn, boardNameEn, alightNameEn
        case boardStop, alightStop, viaStops, stationCount, routeId, wayCode, walkBeforeMinutes
        case quickExit, expressStops, expressStopIds, exitAlight, minutes
    }

    public init(
        mode: String, lineName: String, trackMode: TransitTrackMode?,
        boardName: String, alightName: String,
        boardStop: TransitLegStop?, alightStop: TransitLegStop?,
        viaStops: [TransitLegStop], stationCount: Int?,
        routeId: String?, wayCode: Int?, walkBeforeMinutes: Int?,
        quickExit: QuickExit? = nil,
        lineNameEn: String? = nil, boardNameEn: String? = nil, alightNameEn: String? = nil,
        expressStops: [String]? = nil, expressStopIds: [String]? = nil, exitAlight: String? = nil,
        minutes: Int? = nil, lanes: [TransitGuideLane]? = nil, lanesPending: Bool = false
    ) {
        self.lanesPending = lanesPending
        self.mode = mode
        self.lineName = lineName
        self.trackMode = trackMode
        self.boardName = boardName
        self.alightName = alightName
        self.lineNameEn = lineNameEn
        self.boardNameEn = boardNameEn
        self.alightNameEn = alightNameEn
        self.boardStop = boardStop
        self.alightStop = alightStop
        self.viaStops = viaStops
        self.stationCount = stationCount
        self.routeId = routeId
        self.wayCode = wayCode
        self.walkBeforeMinutes = walkBeforeMinutes
        self.quickExit = quickExit
        self.expressStops = expressStops
        self.expressStopIds = expressStopIds
        self.exitAlight = exitAlight
        self.minutes = minutes
        self.lanes = lanes
    }
}

/// 출구 번호 소비자 형식 게이트(spec 2026-09-02 §5.1, 웹 `validExitNo` 미러): 양끝 공백만 제거한 뒤
/// `^\d+(-\d+)?$`. 가운데 공백을 지우면 `"1 2"`가 12번 출구로 둔갑하므로 trim만 한다.
public func transitValidExitNo(_ raw: String?) -> String? {
    guard let raw else { return nil }
    let t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    // `[0-9]`: ICU `\d`는 전각 숫자도 통과해 JS `\d`(ASCII)와 갈린다 — 문자 그대로 미러.
    return t.range(of: "^[0-9]+(-[0-9]+)?$", options: .regularExpression) != nil ? t : nil
}

public struct TransitGuideRoute: Codable, Sendable {
    public let legs: [TransitGuideLeg]
    /// 마지막 하차 뒤 목적지까지 도보(분) — 완료 문구 분기(§4.1).
    public let walkAfterMinutes: Int?
    /// 원래 경로(E95 ④ 진행 상황 전 과정 브리핑용). 인계를 지나도 남도록 경로를 다시 만드는 자리마다 옮겨 싣는다.
    /// 디코드 시 없으면 nil.
    public let briefing: TransitRoute?

    public init(legs: [TransitGuideLeg], walkAfterMinutes: Int?, briefing: TransitRoute? = nil) {
        self.legs = legs
        self.walkAfterMinutes = walkAfterMinutes
        self.briefing = briefing
    }
}

/// 폴링 항목(`/api/transit/track` 판별 union의 투영, §7). `message`는 **upstream 완성 문장 원문**이다
/// — 서버는 어느 국면에서도 다듬지 않는다(E39, 2026-09-12에 서울버스 승차 국면 재작성을 폐지했다).
/// 문장 조립은 `transitArrivalStatusLine`이 `parseBusArrmsgKind`로 구조를 읽어 한 자리에서 한다.
public struct TransitTrackItem: Codable, Sendable, Equatable {
    public let route: String?
    public let vehicleId: String?
    public let direction: String
    public let message: String
    /// 잔여 정거장 수(§6.2 서버 추출). 실패는 nil(사다리만 비활성).
    public let remainingStops: Int?
    public let destinationName: String?
    public let express: Bool
    public let arrivalCode: String?
    /// 현재 위치 역명(지하철 arvlMsg3, §12.2) — 미제공 수단은 nil.
    public let currentLocation: String?
    /// 데이터 수신 시각 원문(recptnDt, §12.1 스냅숏 정체성) — 미제공은 nil.
    public let dataStamp: String?
    /// 데이터 나이(초, 서버 계산·클램프). nil = 미제공·동결 판정 불가(§12.1 ⓑ).
    public let dataAgeSeconds: Int?
    /// 조회 역에 「도착」으로 실렸지만 이미 떠난 것으로 서버가 판정한 열차(A74, 지하철 arvlCd 1 한정). 참일 때만 실린다 —
    /// 부재는 nil이고 `!= true`로 읽는다. 승차 승격을 **막는 쪽으로만** 쓴다.
    public let departedLikely: Bool?
    /// 그 역 승강장에 선 뒤 지난 시간(초, A74 계측·로그용). 「도착」 항목에만, 알 수 없으면 nil.
    public let platformAgeSeconds: Int?
    /// 영문 조각(E27 잔여 ①, `lang=en` 요청에만 — 웹 `TrackItem` 미러, spec 2026-09-01 §3.2 행렬).
    ///
    /// ⚠ 위 한국어 필드는 en 응답에서도 한국어다 — 실시간 매핑·종착 검사·현재역 인덱스가
    /// 전부 그 값으로 조인한다.
    /// ⚠ **`messageEn`만 빈 문자열이 유효한 값이다**(TAGO는 ko도 완성 문장이 없어 `""`).
    /// 나머지 셋의 `""`는 정보 소실이라 서버가 부재로 정규화해 보낸다.
    public let messageEn: String?
    public let directionEn: String?
    public let destinationNameEn: String?
    public let currentLocationEn: String?

    public init(
        vehicleId: String?, direction: String, message: String, remainingStops: Int?,
        destinationName: String?, express: Bool, arrivalCode: String?,
        currentLocation: String? = nil, dataStamp: String? = nil, dataAgeSeconds: Int? = nil,
        messageEn: String? = nil, directionEn: String? = nil,
        destinationNameEn: String? = nil, currentLocationEn: String? = nil, route: String? = nil,
        departedLikely: Bool? = nil, platformAgeSeconds: Int? = nil
    ) {
        self.vehicleId = vehicleId
        self.route = route
        self.direction = direction
        self.message = message
        self.remainingStops = remainingStops
        self.destinationName = destinationName
        self.express = express
        self.arrivalCode = arrivalCode
        self.currentLocation = currentLocation
        self.dataStamp = dataStamp
        self.dataAgeSeconds = dataAgeSeconds
        self.messageEn = messageEn
        self.directionEn = directionEn
        self.destinationNameEn = destinationNameEn
        self.currentLocationEn = currentLocationEn
        self.departedLikely = departedLikely
        self.platformAgeSeconds = platformAgeSeconds
    }
}

public enum TransitTrackPoll: Sendable {
    case ok([TransitTrackItem])
    case empty
    case unsupported
    case failed
}

/// 대기 목록 0건 사유(§13.3): 진짜 0건 / 필터 전멸(rawCount>0) / 조회 실패·미지원.
public enum TransitWaitingEmptyReason: String, Sendable {
    case none, filtered, unavailable
}

/// 대기 폴 결과 → 0건 사유 판정(§13.3) — 웹 `waitingEmptyReason` 미러.
public func transitWaitingEmptyReason(
    poll: TransitTrackPoll, rawCount: Int?
) -> TransitWaitingEmptyReason? {
    switch poll {
    case let .ok(items) where !items.isEmpty: nil
    case .ok, .empty: (rawCount ?? 0) > 0 ? .filtered : TransitWaitingEmptyReason.none
    case .unsupported, .failed: .unavailable
    }
}

public enum TransitGuideInput: Sendable {
    case poll(seq: Int, phaseGen: Int, poll: TransitTrackPoll)
    case board(TransitLock)
    /// boarding → riding 사용자 선언. 입력 자체는 불변이고 UI가 이 입력을 낼 수 있는 때만
    /// 좁혔다(N3 ① 2026-09-11 — 관측이 끝난 국면의 [선택한 열차에 탔어요]).
    case confirmBoarded
    /// "탑승 변경 취소" — previousLock으로 previousPhase 복귀(종전 board(previousLock) 폐기).
    case restoreBoarding
    case changeBoarding
    case advance
    /// 하차역 선언(A37 ②, 2026-09-11): 역 선택에서 하차역을 고르면 그 leg를 확정 도착으로 끝낸다.
    /// waiting·riding에서만(대기 국면은 "이미 탑승" 흐름의 역 선택).
    case declareArrived
    /// "이미 탔어요" 흐름의 식별 잠금(A34 ②, 2026-09-11): 사용자가 지나는 역의 목록에서 고른 열차로
    /// waiting → riding(declared) 직행. boarding(승차 정류소 도착 대기)을 지나지 않는다 — 이미 탔다.
    case boardAboard(TransitLock)
    /// 구간 직접 시작(A93 D4) — 넘겨 본 구간에서 안내를 시작한다. 국면과 무관하고 뒤로도 간다.
    /// `legs.count`는 승차 종료.
    case startLeg(index: Int)
    /// 하차역에 온 것으로 보인다(A93 D7) — 판정은 이 머신 밖이 하고, 여기서는 받을 수 있는 상태인지만 본다.
    case alightPresumed(phaseGen: Int)
}

/// 구조화 안내 이벤트 — 문구 조립은 앱 몫(GuideText), 완성 문장은 원문 병치(§6.1).
public enum TransitGuideEvent: Sendable, Equatable {
    case boarded(legIndex: Int, cause: TransitBoardedCause)
    /// 차량 선택(boarding 진입) — 활성화 응답은 앱이 .high로 낭독.
    case vehicleSelected(legIndex: Int)
    /// boarding: 선택 차량의 승차 정류소 접근(첫 관측 + 사다리 3·2·1).
    case approaching(remaining: Int?, message: String, messageEn: String?)
    /// boarding: 잔여 1에서 소실(잔여 0 미관측) — 지나갔을 수 있다. 국면 유지, 사용자 선택 요청.
    case vehiclePassed
    /// boarding 지하철: 고른 뒤 첫 관측이 곧 「도착」(A74) — 그 도착은 관측이 아니라 이미 지난 일일 수 있어 승격하지 않고
    /// 사용자 확인을 청한다. 국면 유지, 선언 버튼이 선다(`transitBoardingDeclareOffered`).
    case boardConfirmNeeded
    /// boarding 지하철: 확인을 기다리던 열차가 떠났다(A74) — 탔다면 선언, 아니면 다른 차량을 고르게 다시 묻는다.
    case boardConfirmLapsed
    /// boarding 서울버스: 잔여 0("곧 도착" = 직전 정류소 출발, A41 spec 2026-09-12 §0) 첫 관측. 승격이 아니라
    /// 임박이다. payload 없음 — 문장에 항목 값이 필요 없다("곧 도착" 원문은 `lastMessage`로 이미 흐른다).
    case arrivingAtBoardStop
    /// riding 서울버스: 하차 정류소 기준 잔여 0 첫 관측(A41) — 직전 정류소 정차 중에도 켜진다(A69, 문장은 "다음 정류장").
    case arrivingAtAlightStop
    case trackingStarted(message: String, messageEn: String?, remaining: Int?, arrivalCode: String?)
    case countdown(
        remaining: Int, message: String, messageEn: String?,
        currentLocation: String?, currentLocationEn: String?, arrivalCode: String?)
    case messageChanged(message: String, messageEn: String?, arrivalCode: String?)
    case arrived(certain: Bool)
    case backOnTrack(message: String, messageEn: String?, arrivalCode: String?)
    case approxVehicleChanged(message: String, messageEn: String?)
    case signalLost
    case neverSeen
    case upstreamFailed
    case signalRecovered
    case legAdvanced(legIndex: Int, final: Bool)
    case boardingReset
    case capSlowed
}

public struct TransitGuideState: Sendable {
    public var legIndex: Int
    public var phase: TransitPhase
    public var phaseGen: Int
    public var lastSeq: Int
    public var signal: TransitSignal
    public var lock: TransitLock?
    /// 탑승 변경으로 해제한 직전 잠금(§13.1) — "탑승 변경 취소"의 복귀 대상.
    public var previousLock: TransitLock?
    /// previousLock이 해제되기 전의 국면(boarding·riding) — restoreBoarding의 복귀 목적지.
    public var previousPhase: TransitPhase?
    public var remaining: Int?
    public var lastMessage: String?
    /// `lastMessage`의 영문(E27 잔여 ①) — 상시 표시 상태줄이 읽는다. 결측이면 그 줄은 ko.
    public var lastMessageEn: String?
    /// 잠금 항목의 도착 코드(지하철 arvlCd, A27) — 승차 국면 상태줄이 탑승자 시점 문장을 고르는 축.
    public var lastArrivalCode: String?
    public var lastUpdatedAt: Double?
    /// 잠금 항목의 현재 위치 역명(arvlMsg3, §12.2) — countdown 병치·M3 탑승 위치 축.
    public var currentLocation: String?
    /// 잠금 항목의 recptnDt 원문(§12.1 스냅숏 정체성 — 동일 스냅숏 무정보 폴 판정).
    public var dataStamp: String?
    /// 데이터 나이(초, 서버 계산). nil = 미제공·동결 판정 불가(§12.1) — 표기 생략.
    public var dataAgeSeconds: Int?
    public var arrivedCertain: Bool
    public var ladderAnnounced: Int?
    public var trackingAnnounced: Bool
    /// boarding에서 자동 승격을 미루고 사용자 확인을 기다리는 중(A74): 고른 뒤 첫 관측이 곧 「도착」이었다.
    /// 서 있는 동안 도착 관측(진입 0·도착 1)은 승격하지 않는다. 잠금 추적 초기화가 내린다.
    public var boardConfirmPending: Bool
    /// 이 잠금의 열차가 승차역을 떠난 것으로 한 번이라도 관측됐다(A74, 잠금 단위 래치). 서버의 「떠남」 판정은 폴마다
    /// 풀릴 수 있어 값을 매번 새로 읽으면 떠난 열차가 다음 폴에 승격된다. 한 번 서면 이 잠금으로는 자동 승격하지 않고,
    /// 탈출은 선언과 [다른 차량 선택]뿐이다. 떠남 통지의 1회 래치를 겸한다.
    public var boardDepartedSeen: Bool
    /// 이번 riding 진입 이후 하차역 목록 조회가 **결과(ok·empty)를 돌려준 횟수**(A36 ①).
    /// 한 번도 관측되지 않은 채 `transitNeverSeenPolls`에 닿으면 neverSeen. ⚠ 시간이 아니라
    /// 횟수인 이유: 벽시계는 주머니에 넣어 둔 시간·조회가 실패한 구간·앱이 재워진 구간을
    /// "차량 확인 안 됨"의 근거로 세어 멀쩡히 달리는 열차를 놓친 것으로 선언했다(09-05 실사고).
    /// 실패(failed·unsupported)는 관측이 아니므로 세지 않는다. riding 밖에서는 오르지 않는다.
    public var ridingPolls: Int
    public var missCount: Int
    public var failCount: Int
    public var failSince: Double?
    public var pollCount: Int
    public var capAnnounced: Bool
}

// === 상수 (§4.2·§7) — 웹 동일값 ===

public let transitLadderMax = 3
public let transitFailNotifyCount = 3
public let transitFailNotifyMs: Double = 90_000
public let transitMissLostCount = 3
public let transitMissArriveCount = 2
/// 첫 관측 전 미등장 상한(A16 L2) — riding 조회 **횟수**(A36 ①, 2026-09-11). 관측된 뒤의 소실은
/// `transitMissLostCount`가 맡고 이 축은 "한 번도 못 본" 상태 전용이라 두 축이 같은 결함을 잡지 않는다.
///
/// ⚠ 종전엔 시간(10분)이었고 그 근거는 "화면 잠금 중 폴이 멎으면 횟수 기반은 시한이 늦게 온다"였다.
/// 그 전제(백그라운드 폴 정지)가 A36에서 결함으로 판정됐다 — 조회하지 않은 시간을 "못 봤다"의
/// 근거로 세면 안 된다. 10회 = 미등장 riding 주기 60초 × 10 = 종전 10분과 등가.
/// ⚠ 잠정값 — 실승차 판정 대상(BACKLOG §2 A36 행).
public let transitNeverSeenPolls = 10
public let transitSessionPollCap = 240
/// boarding 도착 관측의 신선도 상한(초) — 서버 STALE_FROZEN_SECONDS와 같은 값. 종착
/// 코드(1·2)가 동결된 레코드는 선택 직후 폴에 "새 도착"으로 둔갑한다(설계 리뷰 C3).
public let transitBoardStopFreshSeconds = 120

/// A41(설계 리뷰 M1): 서울버스에서 잔여 0("곧 도착")을 본 뒤의 추정 도착 — 소실 지속은 새 정보가 아니라 예상된
/// 후속이다. 이 상태에선 `signalLost`를 내지 않고 폴을 60초로 늦춘다(0이 아닌 이유: 재관측 `backOnTrack`이
/// 가역성의 유일한 문). 지하철 추정은 종전대로 경고. 래치 0은 `resetLockTracking`을 지나지 않는 한 유지된다.
/// 웹 `seoulBusArrivedAfterSoon` 미러.
private func transitSeoulBusArrivedAfterSoon(_ state: TransitGuideState) -> Bool {
    state.phase == .arrived && !state.arrivedCertain
        && state.lock?.mode == .seoulBus && state.ladderAnnounced == 0
}

/// 폴링 주기(ms, §7 적응형). 0 = 폴링 없음(done·untrackable).
public func transitPollIntervalMs(_ state: TransitGuideState) -> Int {
    if state.phase == .done || state.signal == .untrackable { return 0 }
    // 확정 도착(관측·선언) 뒤의 폴은 상태를 바꿀 수 없다(backOnTrack은 추정 도착만) — 예산만 쓴다(A37 ②).
    if state.phase == .arrived, state.arrivedCertain { return 0 }
    // 비관측 잠금의 riding(A34 ①): 매칭하지 않기로 한 목록을 읽지 않는다.
    if state.phase == .riding, let lock = state.lock, transitLockIsUnobserved(lock) { return 0 }
    if state.capAnnounced { return 60_000 }
    // boarding은 waiting과 같은 엔드포인트(승차 정류소)라 같은 주기.
    if state.phase == .waiting || state.phase == .boarding { return 20_000 }
    // A41(설계 리뷰 M2): riding 첫 조회 한 번만 15초 — 서울버스 승격이 "곧 도착 뒤 소실"(출발 20~40초 뒤)로
    // 밀려 첫 하차 정류소 폴이 60초 뒤면 짧은 구간의 하차 신호를 통째로 놓친다. 즉폴이 아닌 이유는 승격
    // 문장의 지연 슬롯을 침범하지 않기 위해서(N3 ① H1). 웹 미러.
    if state.phase == .riding, !state.trackingAnnounced, state.ridingPolls == 0 { return 15_000 }
    if transitSeoulBusArrivedAfterSoon(state) { return 60_000 }
    // riding·arrived(재관측 감시): 미등장 60s / 추적 중 15s(§12 — 원거리 30s 폐지).
    return state.trackingAnnounced ? 15_000 : 60_000
}

public enum TransitGuideTone: String, Sendable {
    case start, ladder, imminent, arrive, weak
}

/// 이벤트 → 통지 채널·톤 매핑(§6.1). 잔여 1·도착만 interrupting.
public func transitEventProfile(_ event: TransitGuideEvent) -> (interrupt: Bool, tone: TransitGuideTone?) {
    switch event {
    case let .countdown(remaining, _, _, _, _, _):
        return remaining <= 1 ? (true, .imminent) : (false, .ladder)
    case let .approaching(remaining, _, _):
        // 내 정류소에 거의 왔다 — 지금 움직여야 하는 신호(riding 사다리와 같은 축).
        return (remaining ?? .max) <= 1 ? (true, .imminent) : (false, .ladder)
    case .arrivingAtBoardStop, .arrivingAtAlightStop:
        // 곧 온다/곧 내린다 — 잔여 ≤1 사다리와 같은 축(A41).
        return (true, .imminent)
    case .arrived:
        return (true, .arrive)
    case let .boarded(_, cause):
        // 도착 관측은 "지금 타라"라 interrupting, 선언·출발 관측(departed)은 사용자가 이미 행동한 뒤라 기본.
        return (cause == .observed, .start)
    case let .legAdvanced(_, final):
        // 마지막 구간 완료는 여정 종료라 도착 종(도보 도착 동형). 중간 구간은 다음 구간 시작.
        return (false, final ? .arrive : .start)
    case .vehiclePassed:
        return (false, .weak)
    case .boardConfirmNeeded:
        // 열차가 지금 승강장에 있을 수 있다 — 지금 움직여야 하는 신호(도착 관측 승격과 같은 축).
        return (true, .imminent)
    case .boardConfirmLapsed:
        // 답을 기다리는 질문이라 끼어든다. 탔다면 이 버튼이 하차 알림으로 가는 유일한 길이다.
        return (true, .weak)
    case .trackingStarted:
        return (false, .ladder)
    case .signalLost, .neverSeen, .upstreamFailed:
        return (false, .weak)
    default:
        return (false, nil)
    }
}

// === 노선 매핑표 (§5.1) — 웹 ODSAY_SUBWAY_LINES 미러 ===

private let odsaySubwayLines: [String: String] = [
    "1호선": "1001", "2호선": "1002", "3호선": "1003", "4호선": "1004",
    "5호선": "1005", "6호선": "1006", "7호선": "1007", "8호선": "1008",
    "9호선": "1009", "GTX-A": "1032", "중앙선": "1061", "경의중앙선": "1063",
    "공항철도": "1065", "경춘선": "1067", "수인분당선": "1075", "신분당선": "1077",
    "경강선": "1081", "우이신설선": "1092", "서해선": "1093", "신림선": "1094",
]

private func subwayLineCore(_ name: String) -> String {
    var s = name
    if s.hasPrefix("수도권") { s = String(s.dropFirst(3)) }
    // ODsay 급행 lane은 이름 끝에 "(급행)"을 붙인다(웹 subwayLineCore 미러 —
    // 근거 주석은 그쪽 정본). 괄호 일반이 아니라 이 한 토큰만 벗긴다.
    s = s.replacingOccurrences(of: "\\(급행\\)\\s*$", with: "", options: .regularExpression)
    return s.replacingOccurrences(of: "[.·\\s]", with: "", options: .regularExpression)
        .trimmingCharacters(in: .whitespaces)
}

/// ODsay 지하철 노선명 → 서울 실시간 subwayId(미수록 = 실시간 미커버 = nil).
public func subwayIdForOdsayLine(_ lineName: String) -> String? {
    odsaySubwayLines[subwayLineCore(lineName)]
}

// === 경로 조립 (§4.1) — Kit TransitRoute(API 디코딩)에서 안내 경로로 ===

/// 탑승 leg의 추적 수단 분류(§5.1 매핑표·§5.2 판별자). 웹 classifyTrackMode 미러.
public func classifyTransitTrackMode(
    mode: String, lineName: String, serviceRouteId: String?,
    boardStop: TransitLegStop?, alightStop: TransitLegStop?
) -> TransitTrackMode? {
    if mode == "subway" {
        return subwayIdForOdsayLine(lineName) != nil ? .subway : nil
    }
    let topis = serviceRouteId != nil
        && boardStop?.cityCode == "1000" && alightStop?.cityCode == "1000"
        && boardStop?.arsId?.isEmpty == false
        && boardStop?.localId?.isEmpty == false
        && alightStop?.localId?.isEmpty == false
    if topis { return .seoulBus }
    if alightStop != nil, !lineName.isEmpty { return .tagoBus }
    return nil
}

/// TransitRoute(+stops) → 안내 경로. 탑승 leg가 없으면 nil(시작 게이트 축).
public func buildTransitGuideRoute(_ route: TransitRoute) -> TransitGuideRoute? {
    var legs: [TransitGuideLeg] = []
    var pendingWalk: Int?
    for leg in route.legs {
        if leg.mode == "walk" {
            pendingWalk = (pendingWalk ?? 0) + leg.minutes
            continue
        }
        let stops = leg.stops ?? []
        let boardStop = stops.first
        let alightStop = stops.count > 1 ? stops.last : nil
        legs.append(TransitGuideLeg(
            mode: leg.mode,
            lineName: leg.lineName ?? "",
            trackMode: classifyTransitTrackMode(
                mode: leg.mode, lineName: leg.lineName ?? "",
                serviceRouteId: leg.serviceRouteId,
                boardStop: boardStop, alightStop: alightStop),
            boardName: leg.fromName ?? boardStop?.name ?? "",
            alightName: leg.toName ?? alightStop?.name ?? "",
            boardStop: boardStop,
            alightStop: alightStop,
            viaStops: stops,
            stationCount: leg.stationCount,
            routeId: leg.serviceRouteId,
            wayCode: leg.serviceWayCode,
            walkBeforeMinutes: pendingWalk,
            quickExit: leg.quickExit,
            // ⚠ ko/en 폴백 순서 짝(웹 주석과 같은 근거): ko가 `fromName`을 골랐으면 en도
            // `fromNameEn`만 본다. 원천이 갈리면 같은 자리가 서로 다른 정류소를 가리킨다.
            lineNameEn: leg.lineNameEn,
            boardNameEn: leg.fromName != nil ? leg.fromNameEn : boardStop?.nameEn,
            alightNameEn: leg.toName != nil ? leg.toNameEn : alightStop?.nameEn,
            expressStops: (leg.expressStops?.isEmpty == false) ? leg.expressStops : nil,
            expressStopIds: (leg.expressStopIds?.isEmpty == false) ? leg.expressStopIds : nil,
            exitAlight: transitValidExitNo(leg.exit?.alight),
            minutes: leg.minutes, lanes: transitGuideLanesOf(leg)
        ))
        pendingWalk = nil
    }
    if legs.isEmpty { return nil }
    return TransitGuideRoute(legs: legs, walkAfterMinutes: pendingWalk, briefing: route)
}

// === 승차 전 도보 핸드오프 판정 (A25, spec 2026-08-30 §3) — 순수, 웹 미러 ===

/// 첫 탑승 leg 앞 도보를 도보 실시간 안내로 돌릴 대상. nil = 종전 경로(도보 없음·정보 결손).
public struct TransitPrewalkTarget: Codable, Sendable, Equatable {
    public let name: String
    /// 영문 승차역명(E27 잔여 ①) — 도보 세션 목적지 라벨·통지가 읽는다. 결측이면 그 줄은 ko.
    public let nameEn: String?
    public let lat: Double
    public let lng: Double
    public let minutes: Int

    public init(name: String, nameEn: String? = nil, lat: Double, lng: Double, minutes: Int) {
        self.name = name
        self.nameEn = nameEn
        self.lat = lat
        self.lng = lng
        self.minutes = minutes
    }
}

/// 하한은 `walkBeforeMinutes ≥ 1`(0분은 역 안 이동), 좌표는 유한·(0,0) 아님. 거리 축을
/// 따로 두지 않는다(같은 정보의 두 임계는 drift). 두 번째 leg 이후의 도보는 대상이 아니다.
public func transitPrewalkTarget(_ route: TransitGuideRoute) -> TransitPrewalkTarget? {
    guard let leg = route.legs.first,
          let minutes = leg.walkBeforeMinutes, minutes >= 1,
          let stop = leg.boardStop,
          stop.lat.isFinite, stop.lng.isFinite,
          !(stop.lat == 0 && stop.lng == 0)
    else { return nil }
    return TransitPrewalkTarget(
        name: leg.boardName, nameEn: leg.boardNameEn,
        lat: stop.lat, lng: stop.lng, minutes: minutes)
}

/// 도보를 안내로 소비한 뒤의 경로 — legs[0].walkBeforeMinutes만 nil. 값 타입 재구성(원본 불변).
/// 대기 문맥·조망·legAdvanced가 같은 필드를 읽으므로 한 곳에서 지운다(문장마다 분기 금지).
public func withoutPrewalk(_ route: TransitGuideRoute) -> TransitGuideRoute {
    guard let first = route.legs.first else { return route }
    let stripped = TransitGuideLeg(
        mode: first.mode, lineName: first.lineName, trackMode: first.trackMode,
        boardName: first.boardName, alightName: first.alightName,
        boardStop: first.boardStop, alightStop: first.alightStop,
        viaStops: first.viaStops, stationCount: first.stationCount,
        routeId: first.routeId, wayCode: first.wayCode, walkBeforeMinutes: nil,
        quickExit: first.quickExit,
        lineNameEn: first.lineNameEn, boardNameEn: first.boardNameEn, alightNameEn: first.alightNameEn,
        expressStops: first.expressStops, expressStopIds: first.expressStopIds, exitAlight: first.exitAlight,
        minutes: first.minutes, lanes: first.lanes, lanesPending: first.lanesPending)
    return TransitGuideRoute(
        legs: [stripped] + route.legs.dropFirst(), walkAfterMinutes: route.walkAfterMinutes, briefing: route.briefing)
}

// === 열차 선택 목록 필터 (§5.1) — 순수 판정, 시트가 소비 ===

/// 급행 후보의 하차역 정차 판정(A16 L1, spec 2026-09-02 §4.2, 웹 `ExpressVerdict` 미러).
public enum TransitExpressVerdict: String, Sendable, Equatable {
    case skips, stops, unknown
}

/// 활성화 차단의 단일 사유(웹 `UnreachableReason` 미러) — 소비자는 `unreachable != nil`로만 버튼을 만들지 않는다.
public enum TransitUnreachableReason: String, Sendable, Equatable {
    case terminatesEarly, expressSkipsAlight
}

public struct TransitBoardingCandidate: Sendable {
    public let item: TransitTrackItem
    /// 결정적 미도달 사유(종착 앞 / 급행 통과). nil이면 선택 가능. 겹치면 종착이 앞이다.
    public let unreachable: TransitUnreachableReason?
    /// 급행 판정. 급행이 아니면 nil.
    public let express: TransitExpressVerdict?
    public let directionMatched: Bool

    // 목록 정체성 키는 소비자(시트·패널) 몫 — vehId, 없으면 슬롯 위치 폴백(§13.4.
    // 종전 완성 문장 폴백은 문장 갱신마다 remount를 만들어 폐기, 감사 L2).
}

/// 2호선 계열 방향 표기. 내선·외선은 2호선 본선 순환과 두 지선(성수·신정)만 쓰고,
/// **그 계열의 종착 필드는 잔여 경로 판정에 쓸 수 없다**(실호출 2026-08-16).
///
/// - 본선: 13개 역 52표본이 전부 `"성수"`인 **상수**라, 경유 목록에서 성수가
///   하차역보다 앞선 구간이 통째로 오차단됐다. 닫힌 고리엔 종착 검사가 기대는
///   전제("경유 순서 = 잔여 경로")가 없다 — 진행 방향 어느 역이든 앞에 있다.
/// - 지선: 종착이 `"성수지선"`·`"신도림지선"`(역명이 아님) 또는 `"신설동"`·`"까치산"`
///   (그 지선의 종점)이라 어느 쪽도 하차역보다 앞설 수 없다. 지선은 선형이지만
///   검사가 잡아낼 조기 종착이 애초에 존재하지 않아 제외해도 잃는 보호가 없다.
///
/// 웹 isLine2Direction 미러.
private func isLine2Direction(_ updnLine: String) -> Bool {
    updnLine == "내선" || updnLine == "외선"
}

/// wayCode(1 상행·2 하행) ↔ updnLine 원문 대응. **실호출로 확정한 표기만 판정**하고
/// 나머지는 유보한다(오필터가 과노출보다 나쁘다).
///
/// 순환선 대응(내선=2·외선=1)은 2026-08-16 실호출로 확정했다: 순환선 반대편 4개 역
/// 에서 뽑은 ODsay leg 8건이 방향별로 갈렸고, 13개 역 도착 표본 52건의 직전 역이
/// 같은 순환 순서를 어긋남 없이 따랐다. 웹 directionMatchesWayCode 미러.
private func directionMatchesWayCode(_ updnLine: String, _ wayCode: Int?) -> Bool? {
    guard let wayCode else { return nil }
    switch updnLine {
    case "상행", "외선": return wayCode == 1
    case "하행", "내선": return wayCode == 2
    default: return nil
    }
}

/// 승차 목록 후보 판정(§5.1): 반대 방향이 확실한 열차는 언제나 빼고, 판정할 수 없는 방향 표기만 매칭이 없을 때 남긴다.
///
/// `directionUncertain`은 **"방향 축이 있는데 매칭이 전멸했다"**로 좁힌다(A17,
/// 2026-08-17). 후보 전원의 `direction`이 비어 있으면(버스 — upstream이 방향 필드를
/// 주지 않는다) 방향 축 자체가 없는 것이라 uncertain이 아니다. 종전엔 빈 문자열이
/// 매칭 실패로 분류돼 모든 버스 세션에 "방면을 확인해 주세요"가 붙었는데, 버스
/// 목록엔 방면 정보가 없어 확인할 대상 없는 지시문이었다. 웹 classifyBoardingCandidates 미러.
public func classifyTransitBoardingCandidates(
    _ items: [TransitTrackItem], leg: TransitGuideLeg
) -> (candidates: [TransitBoardingCandidate], directionUncertain: Bool) {
    let plausible = items.filter { directionMatchesWayCode($0.direction, leg.wayCode) != false }
    let decorated = plausible.map { item in
        TransitBoardingCandidate(
            item: item,
            unreachable: transitUnreachableReason(item, leg: leg),
            express: transitExpressVerdict(item, leg: leg),
            directionMatched: directionMatchesWayCode(item.direction, leg.wayCode) == true
        )
    }
    let anyMatched = decorated.contains { $0.directionMatched }
    let hasDirectionAxis = decorated.contains { !$0.item.direction.isEmpty }
    let candidates = anyMatched ? decorated.filter(\.directionMatched) : decorated
    return (candidates, hasDirectionAxis && !anyMatched)
}

/// 급행 판정(웹 `expressVerdict` 미러). **ID 판정이 1순위**(`expressStopIds` ∧ `alightStop.stationId`,
/// 정규화 없음), 이름 판정은 폴백이고 자격이 붙는다: ⓐ하차역 이름이 `viaStops` 표기와 조인되고
/// ⓑ집합이 `viaStops`와 이름을 공유해야 한다 — 그 밖의 미포함은 별칭일 수 있어 `unknown`.
public func transitExpressVerdict(_ item: TransitTrackItem, leg: TransitGuideLeg) -> TransitExpressVerdict? {
    guard item.express else { return nil }
    // `""` ID는 부재다(웹 falsy 미러) — `contains("")`가 거짓 차단이 되지 않게.
    if let ids = leg.expressStopIds, !ids.isEmpty, let alightId = leg.alightStop?.stationId, !alightId.isEmpty {
        return ids.contains(alightId) ? .stops : .skips
    }
    guard let names = leg.expressStops, !names.isEmpty else { return .unknown }
    let alight = normalizeStopName(leg.alightName)
    guard !alight.isEmpty else { return .unknown }
    let viaNames = Set(leg.viaStops.map { normalizeStopName($0.name) })
    let expressNames = Set(names.map(normalizeStopName))
    guard viaNames.contains(alight) else { return .unknown }                 // ⓐ
    guard !expressNames.isDisjoint(with: viaNames) else { return .unknown }  // ⓑ
    return expressNames.contains(alight) ? .stops : .skips
}

/// "이미 탔어요"에서 급행 확인을 물어야 하는 leg인가 — 급행 집합이 있는 노선만(spec §6, 웹 미러).
public func transitNeedsExpressPrompt(_ leg: TransitGuideLeg) -> Bool {
    (leg.expressStopIds?.isEmpty == false) || (leg.expressStops?.isEmpty == false)
}

/// 사용자가 "급행"이라 선언했을 때의 하차역 정차 판정 — 후보 항목 없이 leg만으로(§6, 웹 미러).
public func transitDeclaredExpressVerdict(leg: TransitGuideLeg) -> TransitExpressVerdict? {
    transitExpressVerdict(
        TransitTrackItem(vehicleId: nil, direction: "", message: "", remainingStops: nil,
                         destinationName: nil, express: true, arrivalCode: nil),
        leg: leg)
}

/// 결정적 미도달 사유(단일 술어, 웹 `unreachableReason` 미러). 2호선 계열은 종착 축에서만 제외되고
/// 급행 축은 순환선과 무관하다. 선택 진입점(`TransitGuideModel.board(item:)`)도 이 함수로 다시 판정한다.
public func transitUnreachableReason(_ item: TransitTrackItem, leg: TransitGuideLeg) -> TransitUnreachableReason? {
    let terminates = isLine2Direction(item.direction)
        ? false
        : transitTerminatesBeforeAlight(item.destinationName, leg: leg)
    if terminates { return .terminatesEarly }
    if transitExpressVerdict(item, leg: leg) == .skips { return .expressSkipsAlight }
    return nil
}

/// 역명 표기 차이 흡수(부역명 괄호·"역" 접미) — 종착 검사·현재 위치 매칭 공용.
func normalizeStopName(_ s: String) -> String {
    var out = s.replacingOccurrences(of: "\\s*\\([^)]*\\)", with: "", options: .regularExpression)
    if out.hasSuffix("역") { out = String(out.dropLast()) }
    return out.trimmingCharacters(in: .whitespaces)
}

/// 경유 목록에서 현재 위치 역명(arvlMsg3, §12.2)의 인덱스(§14.1 경유역 탑승 위치).
/// 지하철 잠금 추적에서만 값이 오고, 미매칭(노선 밖 표기·버스)은 무표기가 정답이라
/// nil. 표기 차이는 종착 검사와 같은 정규화로 흡수한다. 웹 viaStopCurrentIndex 미러.
public func viaStopCurrentIndex(leg: TransitGuideLeg, currentLocation: String?) -> Int? {
    guard let currentLocation else { return nil }
    let target = normalizeStopName(currentLocation)
    guard !target.isEmpty else { return nil }
    return leg.viaStops.firstIndex { normalizeStopName($0.name) == target }
}

/// 종착역이 경유 목록에서 하차역보다 앞이면 그 열차는 하차역에 가지 않는다(§5.1).
public func transitTerminatesBeforeAlight(_ destinationName: String?, leg: TransitGuideLeg) -> Bool {
    guard let destinationName, !leg.viaStops.isEmpty else { return false }
    let dest = normalizeStopName(destinationName)
    guard let destIdx = leg.viaStops.firstIndex(where: { normalizeStopName($0.name) == dest }),
          let alightIdx = leg.viaStops.firstIndex(where: {
              normalizeStopName($0.name) == normalizeStopName(leg.alightName)
          })
    else { return false }
    return destIdx < alightIdx
}

// === 상태 머신 ===

/// 세션 시작 상태 — legIndex 0의 waiting. 시작 통지는 오케스트레이터 몫.
public func initTransitGuide(route: TransitGuideRoute, now: Double) -> TransitGuideState {
    TransitGuideState(
        legIndex: 0,
        phase: .waiting,
        phaseGen: 0,
        lastSeq: 0,
        signal: route.legs.first?.trackMode != nil ? .notYetVisible : .untrackable,
        lock: nil,
        previousLock: nil,
        previousPhase: nil,
        remaining: nil,
        lastMessage: nil,
        lastMessageEn: nil,
        lastArrivalCode: nil,
        lastUpdatedAt: nil,
        currentLocation: nil,
        dataStamp: nil,
        dataAgeSeconds: nil,
        arrivedCertain: false,
        ladderAnnounced: nil,
        trackingAnnounced: false,
        boardConfirmPending: false,
        boardDepartedSeen: false,
        ridingPolls: 0,
        missCount: 0,
        failCount: 0,
        failSince: nil,
        pollCount: 0,
        capAnnounced: false
    )
}

/// 복합 키 매칭(§4.2): 식별자 원문 동일 ∧ 방향(양측 보유 시) 동일.
public func transitLockMatches(_ item: TransitTrackItem, lock: TransitLock) -> Bool {
    guard let vid = item.vehicleId, !vid.isEmpty, vid == lock.vehicleId else { return false }
    if !item.direction.isEmpty, !lock.direction.isEmpty, item.direction != lock.direction {
        return false
    }
    return true
}

public func transitGuideStep(
    state: TransitGuideState,
    input: TransitGuideInput,
    route: TransitGuideRoute,
    now: Double
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    switch input {
    case let .board(lock):
        return handleBoard(state, lock: lock)
    case .confirmBoarded:
        return handleConfirmBoarded(state)
    case .restoreBoarding:
        return handleRestoreBoarding(state)
    case .changeBoarding:
        return handleChangeBoarding(state)
    case .advance:
        return handleAdvance(state, route: route)
    case let .startLeg(index):
        return handleStartLeg(state, route: route, index: index)
    case let .alightPresumed(phaseGen):
        return handleAlightPresumed(state, phaseGen: phaseGen)
    case .declareArrived:
        return handleDeclareArrived(state)
    case let .boardAboard(lock):
        return handleBoardAboard(state, lock: lock)
    case let .poll(seq, phaseGen, poll):
        return handlePoll(state, seq: seq, phaseGen: phaseGen, poll: poll, now: now)
    }
}

/// 하차역 선언(A37 ②) — 사용자가 "지금 하차역을 지나고 있다"고 답했다. 확정 도착: 선언은 되돌릴 대상이
/// 아니라 `certain`이고(추정이면 늦은 폴의 재관측이 `backOnTrack`으로 riding에 되돌린다 — 막다른 길의
/// 재진입), 세대를 올려 선언 전에 나간 폴의 응답을 폐기한다. `lock`은 유지(급행 선언 상시 문장의 근거).
/// 웹 `handleDeclareArrived` 미러.
private func handleDeclareArrived(
    _ state: TransitGuideState
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    guard state.phase == .waiting || state.phase == .riding, state.signal != .untrackable else {
        return (state, nil)
    }
    var next = resetLockTracking(state)
    next.phase = .arrived
    next.phaseGen += 1
    next.arrivedCertain = true
    next.ridingPolls = 0
    next.lastUpdatedAt = nil
    return (next, .arrived(certain: true))
}

/// "이미 탔어요" 흐름의 식별 잠금(A34 ②) — 지나는 역의 목록에서 고른 열차로 riding 직행.
/// 근사 잠금은 이 입력의 대상이 아니다(그쪽은 `board`의 종전 경로). 웹 `handleBoardAboard` 미러.
private func handleBoardAboard(
    _ state: TransitGuideState, lock: TransitLock
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    guard state.phase == .waiting, state.signal != .untrackable, !isApproxTransitLock(lock) else {
        return (state, nil)
    }
    return enterRiding(state, lock: lock, cause: .declared)
}

/// 잠금 추적 필드 초기화(국면 진입 공용). failCount/failSince도 함께 비운다 — 폴링
/// 대상이 바뀌는 전이(boarding→riding)에서 이전 대상의 실패 이력을 이월하면 새 대상
/// 첫 실패가 곧장 upstreamFailed가 된다(설계 리뷰 M6).
private func resetLockTracking(_ state: TransitGuideState) -> TransitGuideState {
    var next = state
    next.remaining = nil
    next.lastMessage = nil
    next.lastMessageEn = nil
    next.lastArrivalCode = nil
    next.lastUpdatedAt = nil
    next.currentLocation = nil
    next.dataStamp = nil
    next.dataAgeSeconds = nil
    next.arrivedCertain = false
    next.ladderAnnounced = nil
    next.trackingAnnounced = false
    next.boardConfirmPending = false
    next.boardDepartedSeen = false
    next.missCount = 0
    next.failCount = 0
    next.failSince = nil
    return next
}

/// riding 진입 — 미관측 상한 카운터(`ridingPolls`, A16 L2·A36 ①)를 0에서 다시 센다(탑승 변경 취소 복귀 포함).
private func enterRiding(
    _ state: TransitGuideState, lock: TransitLock, cause: TransitBoardedCause
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    var next = resetLockTracking(state)
    next.phase = .riding
    next.phaseGen += 1
    next.signal = .notYetVisible
    next.lock = lock
    next.previousLock = nil
    next.previousPhase = nil
    next.ridingPolls = 0
    return (next, .boarded(legIndex: state.legIndex, cause: cause))
}

/// boarding 진입 — 승차 정류소 폴링은 riding 카운터에 세지 않는다(0 유지).
private func enterBoarding(
    _ state: TransitGuideState, lock: TransitLock
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    var next = resetLockTracking(state)
    next.phase = .boarding
    next.phaseGen += 1
    next.signal = .notYetVisible
    next.lock = lock
    next.previousLock = nil
    next.previousPhase = nil
    next.ridingPolls = 0
    return (next, .vehicleSelected(legIndex: state.legIndex))
}

/// "탑승" = 차량 선택(N3). 근사 잠금(tagoBus·"이미 탔어요")만 종전대로 riding —
/// 식별자가 없어 고를 차량도, 기다릴 도착도 없다.
private func handleBoard(
    _ state: TransitGuideState, lock: TransitLock
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    guard state.phase == .waiting, state.signal != .untrackable else { return (state, nil) }
    return isApproxTransitLock(lock)
        ? enterRiding(state, lock: lock, cause: .declared)
        : enterBoarding(state, lock: lock)
}

private func handleConfirmBoarded(
    _ state: TransitGuideState
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    guard state.phase == .boarding, let lock = state.lock else { return (state, nil) }
    return enterRiding(state, lock: lock, cause: .declared)
}

/// 탑승 변경 취소 — 해제 전 국면으로 복귀(boarding이면 다시 승차 정류소 대기).
private func handleRestoreBoarding(
    _ state: TransitGuideState
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    guard state.phase == .waiting, let lock = state.previousLock else { return (state, nil) }
    if state.previousPhase == .boarding { return enterBoarding(state, lock: lock) }
    return enterRiding(state, lock: lock, cause: .declared)
}

private func handleChangeBoarding(
    _ state: TransitGuideState
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    guard state.phase == .boarding || state.phase == .riding || state.phase == .arrived else {
        return (state, nil)
    }
    // 확정 도착(관측·선언) 뒤의 탑승 변경은 없다(A37 ② 리뷰 관찰): 허용하면 previousPhase = riding으로
    // 복귀해 선언이 막은 막다른 길이 되살아난다. UI가 arrived에서 그 버튼을 세우지 않지만 리듀서가 막는다.
    if state.phase == .arrived, state.arrivedCertain { return (state, nil) }
    var next = state
    next.phase = .waiting
    next.phaseGen += 1
    next.lock = nil
    // 직전 잠금·국면 보존(§13.1) — "탑승 변경 취소"(restoreBoarding)의 복귀 대상.
    next.previousLock = state.lock
    next.previousPhase = state.phase == .boarding ? .boarding : .riding
    next.remaining = nil
    next.lastMessage = nil
    next.lastMessageEn = nil
    next.lastArrivalCode = nil
    next.currentLocation = nil
    next.dataStamp = nil
    next.dataAgeSeconds = nil
    next.arrivedCertain = false
    next.ladderAnnounced = nil
    next.trackingAnnounced = false
    next.boardConfirmPending = false
    next.boardDepartedSeen = false
    // 대기 국면엔 카운터가 없다 — 다음 riding 진입이 0에서 다시 센다.
    next.ridingPolls = 0
    next.missCount = 0
    return (next, .boardingReset)
}

/// advance가 유효한 국면(§4.2): arrived 확인 / 추적 불가 수동 전진 / 근사 잠금 상시(§13.2).
private func canAdvance(_ state: TransitGuideState, route _: TransitGuideRoute) -> Bool {
    if state.phase == .arrived { return true }
    if state.signal == .untrackable { return true }
    guard let lock = state.lock else { return false }
    return state.phase == .riding && isApproxTransitLock(lock)
}

/// 다음 구간 전환 — 사용자 확인(§4.2 원자 전이). 유효 국면 밖의 advance는 no-op
/// (UI 버튼 노출 조건에만 의존하면 웹·iOS 가드가 드리프트한다 — 독립 리뷰).
private func handleAdvance(
    _ state: TransitGuideState, route: TransitGuideRoute
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    guard state.phase != .done, canAdvance(state, route: route) else { return (state, nil) }
    return enterLeg(state, route: route, nextIndex: state.legIndex + 1)
}

/// 구간 직접 시작(A93 D4) — `advance`와 달리 국면을 묻지 않는다. 도착이 관측되지 않아도 사용자가 구간을 정할 수 있어야
/// 하기 때문이다. 지금 구간·범위 밖은 no-op, `legs.count`는 승차 종료다. 웹 `handleStartLeg` 미러.
private func handleStartLeg(
    _ state: TransitGuideState, route: TransitGuideRoute, index: Int
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    guard state.phase != .done, index != state.legIndex, index >= 0, index <= route.legs.count else {
        return (state, nil)
    }
    return enterLeg(state, route: route, nextIndex: index)
}

/// 추정 도착(A93 D7) — 도착 피드가 그 열차를 한 번도 못 본 식별 잠금 지하철에서만 받는다. 세대는 올리지 않는다(소실로 난
/// 추정 도착과 같다): 뒤의 폴이 재관측으로 확정하거나 되돌린다. 웹 `handleAlightPresumed` 미러.
private func handleAlightPresumed(
    _ state: TransitGuideState, phaseGen: Int
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    guard state.phase == .riding, phaseGen == state.phaseGen,
          state.signal == .notYetVisible || state.signal == .neverSeen,
          let lock = state.lock, lock.mode == .subway, !isApproxTransitLock(lock)
    else { return (state, nil) }
    var next = state
    next.phase = .arrived
    next.arrivedCertain = false
    return (next, .arrived(certain: false))
}

/// 구간 진입의 리셋 본체 — `advance`와 `startLeg`가 공유한다. `nextIndex`가 끝을 넘으면 승차 종료.
private func enterLeg(
    _ state: TransitGuideState, route: TransitGuideRoute, nextIndex: Int
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    let final = nextIndex >= route.legs.count
    var next = state
    next.legIndex = final ? state.legIndex : nextIndex
    next.phase = final ? .done : .waiting
    next.phaseGen += 1
    if !final {
        next.signal = route.legs[nextIndex].trackMode != nil ? .notYetVisible : .untrackable
    }
    next.lock = nil
    next.previousLock = nil
    next.previousPhase = nil
    next.remaining = nil
    next.lastMessage = nil
    next.lastMessageEn = nil
    next.lastArrivalCode = nil
    next.lastUpdatedAt = nil
    next.currentLocation = nil
    next.dataStamp = nil
    next.dataAgeSeconds = nil
    next.arrivedCertain = false
    next.ladderAnnounced = nil
    next.trackingAnnounced = false
    next.boardConfirmPending = false
    next.boardDepartedSeen = false
    // 다음 leg는 아직 승차 전이다.
    next.ridingPolls = 0
    next.missCount = 0
    next.failCount = 0
    next.failSince = nil
    return (next, .legAdvanced(legIndex: final ? state.legIndex : nextIndex, final: final))
}

private func handlePoll(
    _ state: TransitGuideState, seq: Int, phaseGen: Int, poll: TransitTrackPoll, now: Double
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    // 세대·순번 불일치 — 늦은 응답 폐기(§4.2).
    if phaseGen != state.phaseGen || seq <= state.lastSeq { return (state, nil) }
    if state.phase == .done || state.signal == .untrackable { return (state, nil) }

    var next = state
    next.lastSeq = seq
    next.pollCount += 1
    var event: TransitGuideEvent?

    if !next.capAnnounced, next.pollCount >= transitSessionPollCap {
        next.capAnnounced = true
        event = .capSlowed
    }

    switch poll {
    case .failed, .unsupported:
        next.failCount += 1
        if next.failSince == nil { next.failSince = now }
        let notify = next.signal != .upstreamFailed
            && (next.failCount >= transitFailNotifyCount
                || now - (next.failSince ?? now) >= transitFailNotifyMs)
        if notify {
            next.signal = .upstreamFailed
            return (next, .upstreamFailed)
        }
        return (next, event)
    case .ok, .empty:
        break
    }

    let recovered = next.signal == .upstreamFailed
    next.failCount = 0
    next.failSince = nil
    if recovered {
        next.signal = state.trackingAnnounced ? .signalLost : .notYetVisible
        event = .signalRecovered
    }

    if state.phase == .waiting {
        next.lastUpdatedAt = now
        return (next, event)
    }

    // 비관측 잠금(A34 ①): 매칭·미등장 판정을 지나지 않는다 — trackingStarted·countdown·approxVehicleChanged·
    // signalLost·neverSeen이 구조적으로 나지 않는다(표시만 가리면 톤 계층이 잔여 앵커로 소리를 낸다).
    // 폴 주기 0이라 정상 경로에선 도달하지 않는 방어선.
    if state.phase == .riding, let lock = state.lock, transitLockIsUnobserved(lock) {
        next.lastUpdatedAt = now
        return (next, event)
    }

    // A36 ①: riding에서 결과를 받은 조회를 센다(실패 폴은 위에서 반환됐다). 국면 가드가 필수다 —
    // 이 자리는 boarding·추정 arrived 폴도 지나는데, enterRiding이 0으로 리셋해 실해는 없어도
    // 필드 이름("riding 조회 수")을 거짓으로 만든다. 그 위반은 어떤 fixture도 잡지 못한다(검출력 0).
    if next.phase == .riding { next.ridingPolls += 1 }
    let items: [TransitTrackItem] = if case let .ok(list) = poll { list } else { [] }
    let matched = state.lock.flatMap { transitFindLockedItem(items, lock: $0) }

    if state.phase == .boarding {
        if let matched {
            return commitBoardingMatched(next, base: state, item: matched, carriedEvent: event, now: now)
        }
        return boardingUnmatched(next, base: state, carriedEvent: event, now: now)
    }

    if let matched {
        return commitMatched(next, base: state, item: matched, carriedEvent: event, now: now)
    }

    if !next.trackingAnnounced {
        // ⚠ neverSeen을 이 목록에서 빼면 매 폴마다 notYetVisible로 되돌아가 아래
        // 1회성 가드가 무력화된다(반복 발화). 확정된 신호는 여기서 덮지 않는다.
        if next.signal != .upstreamFailed, next.signal != .signalLost,
           next.signal != .neverSeen {
            next.signal = .notYetVisible
        }
        next.lastUpdatedAt = now
        // 그 상태를 빠져나오는 문(A16 L2) — 웹 transit-guide.ts 미러.
        // 판정하지 않는 경우 둘: 방금 조회가 살아난 폴(recovered — 최소 한 번은
        // 실제로 보고 말한다, 그리고 signalRecovered를 덮지 않는다) · 원인이 다른
        // 신호(upstreamFailed·signalLost·자기 자신). 축은 조회 횟수(A36 ①) — 시계가 아니다.
        //
        // ⚠ phase == .riding은 현재 **도달 불가 방어**다(위 waiting 조기 반환 + boarding 분기).
        // 웹에서 변이 주입으로 실측했고 어느 게이트도 그 제거를 잡지 못했다 —
        // 검증된 가드가 아니라는 사실을 알고 남긴다(불변식의 자립적 표현).
        if !recovered, next.signal == .notYetVisible, next.phase == .riding,
           next.ridingPolls >= transitNeverSeenPolls {
            next.signal = .neverSeen
            return (next, .neverSeen)
        }
        return (next, event)
    }
    next.missCount += 1
    next.lastUpdatedAt = now
    // 근사 잠금은 도착 추정 제외(§13.2 — 식별자가 없어 "소실"이 하차 신호가 아니다).
    if state.phase == .riding,
       let remaining = state.remaining, remaining <= 1,
       next.missCount >= transitMissArriveCount,
       let lock = state.lock, !isApproxTransitLock(lock) {
        next.phase = .arrived
        next.arrivedCertain = false
        return (next, .arrived(certain: false))
    }
    // A41(설계 리뷰 M1): 서울버스 "0을 본 뒤의 추정 도착"에선 소실 지속이 예상된 후속이라 signalLost를 내지 않는다
    // — 내리는 중에 "차량 신호를 찾지 못하고 있습니다"가 거짓이 된다(종전 확정 도착이 침묵하던 자리). 웹 미러.
    if transitSeoulBusArrivedAfterSoon(state) { return (next, event) }
    if next.missCount >= transitMissLostCount, next.signal != .signalLost {
        next.signal = .signalLost
        return (next, .signalLost)
    }
    return (next, event)
}

/// boarding 매칭(승차 정류소 기준 도착 정보, N3 spec §3.3). riding의 commitMatched와
/// 달리 ①동일 스냅숏도 missCount를 올리고(동결 레코드가 국면을 영구 고착시키는 것을
/// 막는다 — 이 국면엔 neverSeen 시간축이 없다) ②도착 관측(지하철)이 riding 승격이다 — 서울버스는
/// 잔여 0이 임박이고 승격은 그 뒤 소실(A41, boardingUnmatched).
/// 웹 commitBoardingMatched 미러.
private func commitBoardingMatched(
    _ next: TransitGuideState,
    base: TransitGuideState,
    item: TransitTrackItem,
    carriedEvent: TransitGuideEvent?,
    now: Double
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    // A74: 같은 스냅숏이어도 서버의 "떠났다" 판정은 새 정보다(「도착」 레코드는 떠난 뒤에도 그대로 남는다) — 아직 알리지
    // 않았으면 조기 반환이 그 전이를 삼키지 않게 한다.
    let departedNow = base.lock?.mode == .subway
        && (item.departedLikely == true || (item.arrivalCode == "2" && base.boardConfirmPending))
    let departureNews = departedNow && !base.boardDepartedSeen
    if !departureNews, let stamp = item.dataStamp, stamp == base.dataStamp, item.message == base.lastMessage {
        var unchanged = next
        unchanged.missCount = base.missCount + 1
        unchanged.lastUpdatedAt = now
        unchanged.dataAgeSeconds = item.dataAgeSeconds
        return (unchanged, carriedEvent)
    }
    let prevRemaining = base.remaining
    let wasTracking = base.trackingAnnounced
    var out = next
    out.signal = .tracking
    out.missCount = 0
    out.remaining = item.remainingStops
    out.lastMessage = item.message
    out.lastMessageEn = item.messageEn
    out.lastArrivalCode = item.arrivalCode
    out.lastUpdatedAt = now
    out.currentLocation = item.currentLocation
    out.dataStamp = item.dataStamp
    out.dataAgeSeconds = (item.dataStamp != nil && item.dataStamp == base.dataStamp)
        ? nil : item.dataAgeSeconds
    out.trackingAnnounced = true

    // A41(spec 2026-09-12 §0): 서울버스 잔여 0("곧 도착")은 **직전 정류소 출발**이지 정차가 아니다(실호출
    // 2,430행에서 `isArrive1`은 0 고정 — 정차 신호가 API에 없다). 임박 1회(`ladderAnnounced = 0` 래치)만
    // 내고 국면을 유지한다. 승격은 그 뒤 소실(boardingUnmatched)이 맡는다. 첫 관측이 곧 잔여 0이어도
    // 이 문장이 "추적합니다"보다 먼저다(재선택 직후 실사고 2026-09-11 20:43).
    if base.lock?.mode == .seoulBus, item.remainingStops == 0 {
        // 래치 0은 매칭 커밋에서만 서고 리셋 전이는 trackingAnnounced와 함께 지우므로 "첫 관측인데 래치 0"은 없다.
        let announced = base.ladderAnnounced == 0
        out.ladderAnnounced = 0
        if !announced { return (out, .arrivingAtBoardStop) }
        if base.signal == .signalLost, carriedEvent == nil { return (out, .signalRecovered) }
        return (out, carriedEvent)
    }
    // 도착 관측 = riding 승격(지하철 진입 0·도착 1). 출발 2는 제외 — 이미 떠난 열차에 "탑승하세요"를
    // 말하지 않는다. 동결 레코드(나이 > transitBoardStopFreshSeconds)는 도착으로 보지 않는다(설계 리뷰 C3·M1).
    let fresh = (item.dataAgeSeconds ?? 0) <= transitBoardStopFreshSeconds
    let arrivedAtBoardStop = base.lock?.mode == .subway
        && (item.arrivalCode == "0" || item.arrivalCode == "1")
    // A74 ①: 떠난 열차(서버 판정 `departedLikely`, 또는 확인을 기다리던 중에 본 출발 2)는 승격하지 않는다(따라가면 한 대 앞
    // 열차의 도착을 알린다). **잠금 단위 래치**라 한 번 서면 다음 폴에 판정이 풀려도 이 잠금으로는 자동 승격이 없다. 표시는
    // 관측이 끝난 자리(signalLost)에 두고, 처음 한 번만 말한다 — 확인을 기다리던 중이면 다시 묻는 문장으로.
    if departedNow || base.boardDepartedSeen {
        out.signal = .signalLost
        out.boardDepartedSeen = true
        if !base.boardDepartedSeen {
            // 기다리며 지켜보던 열차라면 탔을 수 있다 — 「이미 출발」만 말하지 않고 다시 묻는다(구현 리뷰 M1).
            return (out, base.boardConfirmPending || wasTracking ? .boardConfirmLapsed : .vehiclePassed)
        }
        // 이미 말했다. 장애 회복 통지("신호가 회복됐습니다")는 떠난 열차에 싣지 않는다.
        if case .signalRecovered? = carriedEvent { return (out, nil) }
        return (out, carriedEvent)
    }
    if let lock = base.lock, fresh, arrivedAtBoardStop {
        // A74 ②: 고른 뒤 첫 관측이 곧 「도착」이면 그것은 관측이 아니라 이미 지난 일일 수 있다. 승격을 미루고 확인을
        // 청한다. 진입(0)과 기다리다 본 도착은 종전대로.
        if base.boardConfirmPending || (item.arrivalCode == "1" && !wasTracking) {
            out.boardConfirmPending = true
            return (out, base.boardConfirmPending ? carriedEvent : .boardConfirmNeeded)
        }
        return enterRiding(out, lock: lock, cause: .observed)
    }

    // 첫 관측 — signalLost 뒤의 재발견도 이 문장이 이긴다(문장 자체가 "찾았다", 리뷰 M4).
    if !wasTracking {
        out.ladderAnnounced = item.remainingStops
        return (out, .approaching(remaining: item.remainingStops, message: item.message, messageEn: item.messageEn))
    }
    guard let remaining = item.remainingStops else {
        if let last = base.lastMessage, item.message != last {
            return (out, .messageChanged(message: item.message, messageEn: item.messageEn, arrivalCode: item.arrivalCode))
        }
        return (out, carriedEvent)
    }
    let latch = out.ladderAnnounced
    if remaining <= transitLadderMax, remaining >= 0,
       latch == nil || remaining < latch!,
       let prev = prevRemaining, remaining < prev {
        out.ladderAnnounced = remaining
        return (out, .approaching(remaining: remaining, message: item.message, messageEn: item.messageEn))
    }
    if base.signal == .signalLost, carriedEvent == nil {
        return (out, .signalRecovered)
    }
    return (out, carriedEvent)
}

/// boarding 미등장 — 선택 시점에 목록에 있던 차량이라 첫 관측 전에도 센다. **순서가 곧 3-state다**:
/// ①signalLost면 조기 반환(장애 구간에 걸친 소실은 어떤 증거도 아니다) ②서울버스 잔여 0을 본 뒤의
/// 연속 미등장 = 서고 떠났다 → riding 승격(departed, A41) ③잔여 1(0 미관측)에서 사라지면 "지나갔을
/// 수 있다"(vehiclePassed)이지 탑승이 아니다(설계 리뷰 C2) ④그 밖 연속 미등장은 signalLost. ③④는
/// signalLost 상태로 떨어져 1회만 말하고, **그 신호가 곧 수동 진행 수단의 등장 조건이다**(N3 ①
/// `transitBoardingObservationLost`) — 탈출은 [선택한 열차에 탔어요] 또는 [다른 차량 선택]이다.
/// 웹 boardingUnmatched 미러.
private func boardingUnmatched(
    _ next: TransitGuideState,
    base: TransitGuideState,
    carriedEvent: TransitGuideEvent?,
    now: Double
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    var out = next
    out.missCount = base.missCount + 1
    out.lastUpdatedAt = now
    if out.signal == .signalLost { return (out, carriedEvent) }
    // A41: 잔여 0("곧 도착")을 본 뒤의 소실 = 그 차량이 서고 떠났다 → riding 승격(departed). 놓쳤으면
    // [탑승 변경]이 boarding으로 되돌린다(restoreBoarding). 0을 못 본 소실(마을버스 짧은 구간·데이터 공백)은
    // "서고 떠났다"의 증거가 아니라 아래 vehiclePassed 그대로다.
    if base.remaining == 0, let lock = base.lock, lock.mode == .seoulBus,
       out.missCount >= transitMissArriveCount {
        return enterRiding(out, lock: lock, cause: .departed)
    }
    if let remaining = base.remaining, remaining <= 1, out.missCount >= transitMissArriveCount {
        out.signal = .signalLost
        // A74: 확인을 기다리던 열차가 사라졌다 = 떠났다. 래치를 세워 재등장해도 자동 승격하지 않고, 다시 묻는다.
        if base.boardConfirmPending {
            out.boardDepartedSeen = true
            return (out, .boardConfirmLapsed)
        }
        return (out, .vehiclePassed)
    }
    if out.missCount >= transitMissLostCount {
        out.signal = .signalLost
        return (out, .signalLost)
    }
    return (out, carriedEvent)
}

/// 잠금 항목 매칭(리듀서 정본, 웹 `findLockedItem` 미러). 앱 계측(`logRidingPoll`)이 같은 함수·같은
/// 입력(dispatch 전 lock)으로 매칭 여부를 기록한다 — 판정을 복제하면 드리프트한다(spec 2026-09-02 §3).
public func transitFindLockedItem(_ items: [TransitTrackItem], lock: TransitLock) -> TransitTrackItem? {
    if isApproxTransitLock(lock) {
        // 근사(§5.2·§13.2): 방향 일치(양측 보유 시) 항목 중 최근접 접근 차량(잔여
        // 최소). tagoBus는 방향이 ""라 무필터 — 기존 행동 불변.
        let byDirection = items.filter {
            lock.direction.isEmpty || $0.direction.isEmpty || $0.direction == lock.direction
        }
        // ⚠ 급행 선언 근사 잠금의 "급행 항목 우선" 분기는 2026-09-11 은퇴했다(A34 ① — 지하철 근사 잠금이
        // 비관측이 되어 유일한 소비자가 사라졌다). 급행 확인에 남는 가치는 통과 급행 잠금 거절과 상시 문장.
        let pool = byDirection
        let withRemaining = pool.filter { $0.remainingStops != nil }
        if let best = withRemaining.min(by: { ($0.remainingStops ?? .max) < ($1.remainingStops ?? .max) }) {
            return best
        }
        return pool.first
    }
    return items.first { transitLockMatches($0, lock: lock) }
}

private func commitMatched(
    _ next: TransitGuideState,
    base: TransitGuideState,
    item: TransitTrackItem,
    carriedEvent: TransitGuideEvent?,
    now: Double
) -> (state: TransitGuideState, event: TransitGuideEvent?) {
    let prevRemaining = base.remaining
    let wasTracking = base.trackingAnnounced

    // 동일 스냅숏 무정보 폴(§12.1): recptnDt와 완성 문장이 직전 커밋과 같으면 새
    // 정보가 없다 — phase·signal 불변, 이벤트 없음(동결 레코드 재등장의 재발화
    // 차단). ⚠ 문장 동일 조건 필수: 신분당선은 stamp 동결 + 문장 정상 갱신(실측).
    if let stamp = item.dataStamp, stamp == base.dataStamp, item.message == base.lastMessage {
        // 무정보여도 매칭은 매칭 — 연속 미등장 카운터는 끊는다(독립 리뷰 MAJOR:
        // 미리셋 시 미등장↔동결재등장 반복에서 signalLost·도착 추정 조기 오발화).
        var unchanged = next
        unchanged.missCount = 0
        unchanged.lastUpdatedAt = now
        unchanged.dataAgeSeconds = item.dataAgeSeconds
        return (unchanged, carriedEvent)
    }

    var out = next
    out.signal = .tracking
    out.missCount = 0
    out.remaining = item.remainingStops
    out.lastMessage = item.message
    out.lastMessageEn = item.messageEn
    out.lastArrivalCode = item.arrivalCode
    out.lastUpdatedAt = now
    out.currentLocation = item.currentLocation
    out.dataStamp = item.dataStamp
    // stamp 동결 감지(신분당선형): 같은 stamp인데 문장이 갱신됐다면 recptnDt 고장 —
    // 그 나이는 거짓 정밀이라 nil(§12.1, 접근성 감사 반영).
    out.dataAgeSeconds = (item.dataStamp != nil && item.dataStamp == base.dataStamp)
        ? nil : item.dataAgeSeconds
    out.trackingAnnounced = true

    // 도착 추정 상태에서 재관측 — riding 복귀(추정은 가역, §4.2).
    if base.phase == .arrived, !base.arrivedCertain {
        // 지하철은 조회 역이 하차역이라 도착(1)·출발(2)이면 추정이 맞았던 것이다 — 되돌리지 않고 확정한다. 이미 한 번
        // 알렸으므로 사건은 없다(A93 D7).
        if base.lock?.mode == .subway, item.arrivalCode == "1" || item.arrivalCode == "2" {
            out.arrivedCertain = true
            return (out, carriedEvent)
        }
        out.phase = .riding
        return (out, .backOnTrack(message: item.message, messageEn: item.messageEn, arrivalCode: item.arrivalCode))
    }
    if base.phase != .riding {
        return (out, carriedEvent)
    }

    // 도착 관측(§4.2): 지하철 arvlCd "1"(도착)만 확정. 근사 잠금은 arrived 전이
    // 없음(§5.2·§13.2 — 식별자가 없어 그 도착이 내 차량이라는 확정이 불가능하다).
    let approx = base.lock.map(isApproxTransitLock) ?? false
    // A41: 서울버스 잔여 0("곧 도착")은 차량이 하차 정류소 직전 구간에 든 상태이지 도착이 아니다(실호출 spec 2026-09-12 §0).
    // ⚠ 직전 정류소에 **정차한 순간**에 이미 켜진다(A69 실승차) — 그래서 문장은 "이번"이 아니라 "다음 정류장 {하차}"다. 임박 1회(`ladderAnnounced = 0` 래치)만 내고 riding 유지.
    // 확정 도착은 없다(정차 신호가 API에 없다) — 소실이 종전 도착 추정(가역)으로 간다.
    if !approx, base.lock?.mode == .seoulBus, item.remainingStops == 0 {
        // 래치 0은 매칭 커밋에서만 서고 리셋 전이는 trackingAnnounced와 함께 지우므로 "첫 관측인데 래치 0"은 없다.
        let announced = base.ladderAnnounced == 0
        out.ladderAnnounced = 0
        if !announced { return (out, .arrivingAtAlightStop) }
        if base.signal == .signalLost, carriedEvent == nil { return (out, .signalRecovered) }
        return (out, carriedEvent)
    }
    let arrivedObserved = !approx && base.lock?.mode == .subway && item.arrivalCode == "1"
    if arrivedObserved {
        out.phase = .arrived
        out.arrivedCertain = true
        return (out, .arrived(certain: true))
    }

    if !wasTracking {
        out.ladderAnnounced = item.remainingStops
        return (out, .trackingStarted(
            message: item.message, messageEn: item.messageEn,
            remaining: item.remainingStops, arrivalCode: item.arrivalCode))
    }

    guard let remaining = item.remainingStops else {
        // 잔여 추출 실패(§6.2) — 완성 문장 변화 통지로 폴백.
        if let last = base.lastMessage, item.message != last {
            return (out, .messageChanged(message: item.message, messageEn: item.messageEn, arrivalCode: item.arrivalCode))
        }
        return (out, carriedEvent)
    }

    // 근사 기준 차량 교체(§5.2·§13.2): 잔여 역행 관측.
    if approx, let prev = prevRemaining, remaining > prev {
        out.ladderAnnounced = nil
        return (out, .approxVehicleChanged(message: item.message, messageEn: item.messageEn))
    }

    // 사다리(§6.1): {3,2,1} 도달, 건너뜀은 현재 값 하나만, 증가에 래치 비가역.
    let latch = out.ladderAnnounced
    if remaining <= transitLadderMax, remaining >= 0,
       latch == nil || remaining < latch!,
       let prev = prevRemaining, remaining < prev {
        out.ladderAnnounced = remaining
        return (out, .countdown(
            remaining: remaining, message: item.message, messageEn: item.messageEn,
            currentLocation: item.currentLocation, currentLocationEn: item.currentLocationEn,
            arrivalCode: item.arrivalCode))
    }
    // 소실 후 재관측 회복(§4.2) — 상위 이벤트가 없을 때만.
    if base.signal == .signalLost, carriedEvent == nil {
        return (out, .signalRecovered)
    }
    return (out, carriedEvent)
}


// MARK: - 승차 국면 지하철 상태줄 (A27) — 웹 `subwayRidingMessage` 미러

/// 지하철 `arvlMsg2`는 조회역(=하차역) 기준 열차 위치 서술이라 `messageFrame`("{stop}까지 {message}")에
/// 넣으면 뜻이 뒤집힌다("충정로까지 전역 도착", 위원장 실승차 2026-08-29). 승차 국면은 코드로 탑승자
/// 시점 문장을 고른다. 99(운행중)는 잔여 수가 이미 말하므로 생략, 미지·결측은 원문을 틀 없이 그대로.
/// ⚠ 대기 국면 후보 목록·내 주변 도착 목록은 완성 문장 정본 불변 — riding 상태줄뿐.
public enum SubwayRidingMessage: Equatable, Sendable {
    case key(String)
    case omit
    case raw
}

public func subwayRidingMessage(_ arrivalCode: String?) -> SubwayRidingMessage {
    switch arrivalCode {
    case "0": return .key("subwayArriving")
    case "1": return .key("subwayAtStop")
    case "2": return .key("subwayDeparted")
    case "3", "4", "5": return .key("subwayNextStop")
    case "99": return .omit
    default: return .raw
    }
}

/// 서울버스는 키가 TOPIS ID이고 첫 노선 정체성과 서버 상한 12를 지킨다. 지방버스(E76 후속 ⓓ)는 키가 **노선 번호**(`lineName`)다 —
/// TAGO 도착 `routeno`와 같은 축이고, 이름 중복은 한 번만 세며, 둘 이상이면서 첫 항목이 leg 자신일 때만 집합이다. 웹 `guideLanesOf` 미러.
public func transitGuideLanesOf(_ leg: TransitRouteLeg) -> [TransitGuideLane]? {
    let stops = leg.stops ?? []
    let mode = classifyTransitTrackMode(mode: leg.mode, lineName: leg.lineName ?? "",
        serviceRouteId: leg.serviceRouteId, boardStop: stops.first,
        alightStop: stops.count > 1 ? stops.last : nil)
    guard let source = leg.lanes else { return nil }
    if mode == .tagoBus {
        guard let own = leg.lineName, !own.isEmpty else { return nil }
        var seen = Set<String>()
        var lanes: [TransitGuideLane] = []
        for lane in source where !lane.lineName.isEmpty && !seen.contains(lane.lineName) {
            seen.insert(lane.lineName)
            lanes.append(TransitGuideLane(lineName: lane.lineName, lineNameEn: lane.lineNameEn, key: lane.lineName))
        }
        guard lanes.count >= 2, lanes.first?.key == own else { return nil }
        return Array(lanes.prefix(12))
    }
    guard mode == .seoulBus, let id = leg.serviceRouteId else { return nil }
    let lanes = source.compactMap { lane -> TransitGuideLane? in
        guard let key = lane.serviceRouteId, !key.isEmpty else { return nil }
        return TransitGuideLane(lineName: lane.lineName, lineNameEn: lane.lineNameEn, key: key)
    }
    guard lanes.count >= 2, lanes.first?.key == id else { return nil }
    return Array(lanes.prefix(12))
}

public func transitLaneForItem(_ leg: TransitGuideLeg, item: TransitTrackItem) -> TransitGuideLane? {
    guard let key = item.route else { return nil }
    return leg.lanes?.first { $0.key == key }
}

public func transitLegWithLane(_ leg: TransitGuideLeg, lane: TransitGuideLane) -> TransitGuideLeg {
    var next = leg
    next.lineName = lane.lineName
    next.lineNameEn = lane.lineNameEn
    next.routeId = lane.key
    return next
}

// === 서울버스 정류장 재기준·번호 없는 문장 (E76 후속 ⓔⓕ) — 순수, 웹 미러 ===

/// 승차 중 [탑승 변경]이 「지금 어느 역·정류장」을 먼저 묻는가(A16 L3, 서울버스는 E76 후속 ⓔ). 지하철은 역 이름으로 조회하고,
/// 서울버스는 경유 정류장 전부에 `arsId`(대기 폴)·`localId`(하차 순번)가 있어야 그 정류장 기준으로 다시 기다릴 수 있다.
/// 지방버스는 [탑승 변경]이 없다. 웹 `reboardStopPickable` 미러.
public func transitReboardStopPickable(_ leg: TransitGuideLeg) -> Bool {
    if leg.viaStops.isEmpty { return false }
    switch leg.trackMode {
    case .subway: return true
    case .seoulBus:
        return leg.viaStops.allSatisfy { !($0.arsId ?? "").isEmpty && !($0.localId ?? "").isEmpty }
    default: return false
    }
}

/// 고른 정류장 기준으로 바꾼 leg(서울버스 재기준, spec `2026-11-07-e76-followup-design.md` §2.2). 승차·경유·정거장 수가 그
/// 정류장부터이고 선행 도보·집합은 지우며(`lanesPending`) 노선·하차는 그대로다. 첫 정류장·하차 정류장·범위 밖은 nil.
/// 웹 `legFromStop` 미러.
public func transitLegFromStop(_ leg: TransitGuideLeg, index: Int) -> TransitGuideLeg? {
    guard index > 0, index < leg.viaStops.count - 1 else { return nil }
    let stop = leg.viaStops[index]
    // 바꿀 필드만 대입한다 — 필드를 새로 더해도 복사에서 빠지지 않는다(웹 `...leg`와 같은 구조).
    var next = leg
    next.boardStop = stop
    next.boardName = stop.name
    next.boardNameEn = stop.nameEn
    next.viaStops = Array(leg.viaStops[index...])
    next.stationCount = leg.stationCount == nil ? nil : leg.viaStops.count - 1 - index
    next.walkBeforeMinutes = nil
    // 소요 분도 그 정류장부터 — 정거장 비율로 줄인다(E95 리뷰 #1, 웹 `rebasedMinutes`). 모르면 nil.
    let stops = leg.viaStops.count - 1 - index
    if let minutes = leg.minutes, let count = leg.stationCount, count > 0 {
        next.minutes = Int((Double(minutes * stops) / Double(count)).rounded(.toNearestOrAwayFromZero))
    } else {
        next.minutes = nil
    }
    next.lanes = nil
    next.lanesPending = true
    return next
}

/// 재기준 집합 응답을 leg에 반영한다 — 미조회 표식을 지우고, 집합이 있으면(둘 이상) 채운다. 웹 `filled` 조립 미러.
public func transitLegWithLanes(_ leg: TransitGuideLeg, lanes: [TransitGuideLane]?) -> TransitGuideLeg {
    var next = leg
    next.lanesPending = false
    if let lanes { next.lanes = lanes }
    return next
}

/// 재기준 집합 서버 응답의 노선 하나(`/api/transit/track?phase=lanes`).
public struct TransitLaneRoute: Codable, Sendable, Equatable {
    public let routeId: String
    public let lineName: String
    public let lineNameEn: String?

    public init(routeId: String, lineName: String, lineNameEn: String? = nil) {
        self.routeId = routeId
        self.lineName = lineName
        self.lineNameEn = lineNameEn
    }
}

/// `[지금 노선] + 서버 노선` → 안내 집합(§2.4). 첫 항목은 언제나 leg 자신이다. 둘 미만이면 nil, 상한 12.
/// 웹 `lanesWithRoutes` 미러.
public func transitLanesWithRoutes(_ leg: TransitGuideLeg, routes: [TransitLaneRoute]) -> [TransitGuideLane]? {
    guard let own = leg.routeId, !own.isEmpty else { return nil }
    var lanes = [TransitGuideLane(lineName: leg.lineName, lineNameEn: leg.lineNameEn, key: own)]
    var seen: Set<String> = [own]
    for r in routes where !r.routeId.isEmpty && !r.lineName.isEmpty && !seen.contains(r.routeId) {
        seen.insert(r.routeId)
        lanes.append(TransitGuideLane(lineName: r.lineName, lineNameEn: r.lineNameEn, key: r.routeId))
    }
    lanes = Array(lanes.prefix(12))
    return lanes.count >= 2 ? lanes : nil
}

/// 승차 중 노선을 모르는가(ⓕ·ⓓ) — 근사 잠금 ∧ (같은 하차 정류소로 가는 노선이 둘 이상 ∨ 재기준 집합 미조회). 상태에서
/// 유도한다(leg에 표식을 저장하지 않는다). 웹 `rideLineUnconfirmed` 미러.
public func transitRideLineUnconfirmed(_ leg: TransitGuideLeg, lock: TransitLock?) -> Bool {
    guard let lock, isApproxTransitLock(lock), leg.mode == "bus" else { return false }
    return (leg.lanes?.count ?? 0) >= 2 || leg.lanesPending
}
