import Foundation

/// 채팅 경로 카드의 [안내 시작] 재료(E83, spec `2026-11-14-e83-chat-route-start-design.md` §4, 웹 `RouteStartRenderPayload` 미러).
/// 도구 호출 하나가 렌더 하나이고, 한 답의 렌더를 `routeStartCardGroups`가 도착지별로 묶어 카드 하나로 그린다(R1).
public enum RouteStartMode: String, Decodable, Sendable, Hashable, CaseIterable {
    /// 선언 순서가 카드의 버튼 순서다(도보 → 자동차 → 대중교통).
    case walk, car, transit
}

public struct RouteStartChatPayload: Decodable, Sendable, Hashable {
    /// 경유지(도보·자동차만, 대중교통은 늘 nil).
    public struct Via: Decodable, Sendable, Hashable {
        public let lat: Double
        public let lng: Double
        public let label: String
        /// 영문 원천이 없을 때의 서버 로마자(`destRoman`과 같은 규칙, E94). 이 키가 없던 서버 응답(3.0 이전)도 nil로 읽는다.
        public let labelRoman: String?
    }

    /// 대중교통 조회 결과와 신선도 판정 재료(R5·R6, 여정 카드 D8과 같은 props-driven).
    public struct Transit: Decodable, Sendable, Hashable {
        /// 길찾기 화면이 쓰는 대중교통 조회 결과와 같은 모양.
        public let result: TransitRouteResult
        public let origin: RoutePoint
        /// 조회 시각(epoch ms). 신선도 판정(`journeyCardFreshness`)의 근거.
        public let queriedAt: Double
        /// 출발지가 수동 지정 위치였는가 — 참이면 그 결과로 시작하지 않고 기기 위치로 다시 조회한다.
        public let manualOrigin: Bool
    }

    public let mode: RouteStartMode
    public let dest: RoutePoint
    public let destLabel: String
    public let destRoman: String?
    /// 도착지 전화번호(E90, 없으면 nil — 이 키가 없던 서버 응답도 nil로 읽는다).
    public let destPhone: String?
    public let via: Via?
    /// 도보의 계단 회피. 그 밖의 수단은 false.
    public let accessible: Bool
    /// 자동차 경로의 provider(예: "tmap"). 그 밖의 수단은 nil.
    public let carProvider: String?
    public let transit: Transit?

    /// 계약에 맞는 렌더만 돌려준다. 디코딩 실패·모르는 수단·대중교통인데 결과가 없는(또는 다른 수단인데 결과가 실린) 렌더는
    /// nil이다(호출부가 `.unsupported`로 접는다 — 카드 한 장이 깨졌다고 답 전체를 잃지 않는다).
    static func decodeValid(from decoder: any Decoder) -> RouteStartChatPayload? {
        guard let payload = try? RouteStartChatPayload(from: decoder),
              (payload.mode == .transit) == (payload.transit != nil)
        else { return nil }
        return payload
    }
}

/// 말한 출발지의 경로 답에 다는 [길찾기에서 열기] 카드의 재료(E93, 웹 `RouteOpenRenderPayload` 미러). 안내는 지금 위치에서만 시작하므로
/// 시작 재료(수단, 대중교통 결과)가 없다.
public struct RouteOpenChatPayload: Decodable, Sendable, Hashable {
    public let origin: RoutePoint
    public let originLabel: String
    public let originRoman: String?
    public let dest: RoutePoint
    public let destLabel: String
    public let destRoman: String?
    public let destPhone: String?
    public let via: RouteStartChatPayload.Via?
}

/// 카드 하나의 재료: 출발지와 도착지, 수단별 렌더(없으면 nil). 버튼 순서는 `modes`가 정한다.
public struct RouteStartCardGroup: Sendable, Hashable {
    public struct Origin: Sendable, Hashable {
        public let point: RoutePoint
        public let label: String
        public let labelRoman: String?
    }

    /// 말한 출발지(E93). nil이면 지금 위치다. 값이 있는 묶음에는 수단이 없어 카드가 [길찾기에서 열기] 하나로 선다.
    public let origin: Origin?
    public let dest: RoutePoint
    public let destLabel: String
    public let destRoman: String?
    public let destPhone: String?
    public fileprivate(set) var walk: RouteStartChatPayload?
    public fileprivate(set) var car: RouteStartChatPayload?
    public fileprivate(set) var transit: RouteStartChatPayload?
    /// 말한 출발지의 묶음이 든 경유지. 지금 위치의 묶음은 늘 nil이다(수단 렌더가 든다).
    fileprivate var openVia: RouteStartChatPayload.Via?

    /// 버튼 순서대로의 렌더(도보 → 자동차 → 대중교통, 없는 수단은 빠진다).
    public var modes: [RouteStartChatPayload] { [walk, car, transit].compactMap { $0 } }

    /// [길찾기에서 열기]가 싣는 경유지: 버튼 순서로 처음 만나는 경유지(대중교통 렌더에는 없다). 말한 출발지의 묶음은 온 순서로 처음 만나는 것이다.
    public var via: RouteStartChatPayload.Via? { openVia ?? modes.lazy.compactMap(\.via).first }
}

/// 한 답의 `route-start`·`route-open` 렌더를 출발지와 도착지 좌표로 묶는다(R1·R12, E93, 웹 `route-start-groups.ts`와 같은 규칙) — 순수 함수.
/// `route-start`의 출발지는 지금 위치라, 말한 출발지의 답과는 도착지가 같아도 늘 다른 묶음이다.
/// 묶음 순서는 처음 나온 순서이고, 같은 수단이 둘이면 첫 것만 쓴다. 이름·로마자·전화번호는 묶음의 첫 렌더 것이다.
public func routeStartCardGroups(_ renders: [ChatRenderPayload]) -> [RouteStartCardGroup] {
    var groups: [RouteStartCardGroup] = []
    /// 그 출발지와 도착지의 묶음 자리(없으면 새로 만든다).
    func index(_ fresh: RouteStartCardGroup) -> Int {
        if let at = groups.firstIndex(where: { $0.origin?.point == fresh.origin?.point && $0.dest == fresh.dest }) { return at }
        groups.append(fresh)
        return groups.count - 1
    }
    for render in renders {
        switch render {
        case .routeStart(let payload):
            let at = index(RouteStartCardGroup(
                origin: nil, dest: payload.dest, destLabel: payload.destLabel, destRoman: payload.destRoman,
                destPhone: payload.destPhone))
            switch payload.mode {
            case .walk: groups[at].walk = groups[at].walk ?? payload
            case .car: groups[at].car = groups[at].car ?? payload
            case .transit: groups[at].transit = groups[at].transit ?? payload
            }
        case .routeOpen(let payload):
            let at = index(RouteStartCardGroup(
                origin: .init(point: payload.origin, label: payload.originLabel, labelRoman: payload.originRoman),
                dest: payload.dest, destLabel: payload.destLabel, destRoman: payload.destRoman, destPhone: payload.destPhone))
            groups[at].openVia = groups[at].openVia ?? payload.via
        default:
            continue
        }
    }
    return groups
}

/// 카드 첫 줄: 출발지와 도착지(`route`), 도착지 이름(`dest`). 줄이 없으면 nil이다.
public enum RouteStartCardLine: String, Sendable, Hashable, Decodable {
    case route, dest
}

/// 한 답의 카드들 가운데 이 카드의 첫 줄(웹 `routeCardLine`과 같은 판정). 출발지 수도 묶기처럼 좌표로 세고, 지금 위치도 하나로 센다.
/// - 출발지가 둘 이상이면 말한 출발지의 카드마다 「…에서 …까지」를 둔다(E93, 위원장 판정 2026-12-28). 도착지가 그 줄에 있어
///   도착지 이름 줄은 겹치지 않는다.
/// - 아니면 서로 다른 도착지가 둘 이상일 때만 도착지 이름을 둔다(R12).
public func routeStartCardLine(_ group: RouteStartCardGroup, in groups: [RouteStartCardGroup]) -> RouteStartCardLine? {
    if group.origin != nil, Set(groups.map(\.origin?.point)).count > 1 { return .route }
    return Set(groups.map(\.dest)).count > 1 ? .dest : nil
}
