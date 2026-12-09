import Foundation

// ── 나들이 아파트 단지(E82, spec `docs/superpowers/specs/2026-12-09-e82-apartment-landmark-design.md`) ──
// 단지는 점 하나가 아니라 넓은 면이다. 그래서 단지 = 이름 하나 + 점 여러 개(원천에 따라 동마다 점, 또는 단지 대표 점)
// + 큰 단지 여부로 받고, 판정은 원천과 무관하게 그 모양만 본다(§1).
//
// 좌우는 `OutingSide`에서만 온다(§3.1): 가까운 부분에 왼쪽 점과 오른쪽 점이 함께 있으면(단지 사이·단지 안 통로) 모른다.

/// ⚠ 잠정값(spec §3.2). 단지 점의 지나침 옆 거리 상한(m)이자 좌우를 합칠 「가까운 부분」의 폭.
public let outingApartmentLateralMeters = 60.0
/// ⚠ 잠정값(spec §3.2). 단지 점의 방향 없는 다가옴 판정 길가 거리(m).
public let outingApartmentRoadsideMeters = 40.0
/// ⚠ 잠정값(spec §3.2). 지나친 단지가 문장이 될 때 이보다 멀어졌으면 말하지 않고 「지나옴」으로 넘긴다(m).
public let outingApartmentStaleMeters = 80.0

/// 단지 하나. `large`는 원천이 준 큰 단지 여부이고 nil은 모름이다.
public struct OutingApartment: Sendable, Equatable {
    public let id: String
    public let points: [RoutePoint]
    public let large: Bool?

    public init(id: String, points: [RoutePoint], large: Bool?) {
        self.id = id
        self.points = points
        self.large = large
    }
}

/// 단지의 등급: 큰 단지만 이정표다(2026-11-16 판정 ⑤). 모름은 이정표가 아니다(병원 판정 3과 같은 규칙).
public func outingApartmentTier(large: Bool?) -> OutingLandmarkTier {
    large == true ? .landmark : .shop
}

/// 단지의 점마다 진행축 관계(`outingProject` 그대로). 순서는 `points` 순서다.
public func outingApartmentPointRelations(
    _ apartment: OutingApartment, fixLat: Double, fixLng: Double, accuracy: Double, heading: OutingHeading
) -> [OutingRelation] {
    apartment.points.map {
        outingProject(fixLat: fixLat, fixLng: fixLng, accuracy: accuracy, heading: heading, placeLat: $0.lat, placeLng: $0.lng)
    }
}

/// 단지 하나의 관계(§3.1): 가장 가까운 점의 관계에서 좌우만 다시 정한다. 가까운 부분(종·횡 모두
/// `outingApartmentLateralMeters` 안)에 왼쪽 확정 점과 오른쪽 확정 점이 함께 있으면 좌우 모름. 가장 가까운 점이 모름이면 모름.
/// 점이 없으면 nil.
public func outingApartmentRelation(_ relations: [OutingRelation]) -> OutingRelation? {
    guard let nearest = relations.min(by: { $0.d < $1.d }) else { return nil }
    let near = relations.filter {
        $0.validBearing != nil && abs($0.s) <= outingApartmentLateralMeters && abs($0.t) <= outingApartmentLateralMeters
    }
    let mixed = near.contains { $0.side == .left } && near.contains { $0.side == .right }
    guard mixed, nearest.side != .unknown else { return nearest }
    return OutingRelation(
        s: nearest.s, t: nearest.t, d: nearest.d, zone: nearest.zone, side: .unknown, validBearing: nearest.validBearing)
}

/// 단지 지나침 판정의 상태: 점별 직전 관계와 점별 다가옴 기록.
public struct OutingApartmentPassState: Sendable, Equatable {
    var previous: [String: [OutingRelation]] = [:]
    var approach = OutingApproachState()

    public init() {}
}

private func pointKey(_ id: String, _ index: Int) -> String { "\(id)#\(index)" }

/// 이 fix의 단지 지나침(§3.2): 점 하나라도 지나치면 그 단지를 지나친 것이다. 점별 판정은 가게와 같은 두 규칙(진행 방향,
/// 방향 없는 다가옴)이고 거리만 아파트 상수다. `current`는 단지 id → 점별 관계(`outingApartmentPointRelations`)이고 호출부가
/// 낭독 단계로 이미 거른 단지만 넣는다. `held`는 다시 후보가 되지 않는 단지(묶음의 `held`). `stopped`는 기본값이 없다(정지
/// fix는 다가옴을 세지도 거리를 갱신하지도 않는다). 돌려주는 단지는 지나친 점의 거리가 가까운 순이다.
///
/// 단지 id와 점 순서는 자료 판본 안에서 바뀌지 않는다(spec §2). 점 수가 직전과 다른 단지(판본이 바뀐 재조회)는 이번 fix에
/// 진행 방향 판정을 하지 않고 다가옴 기록을 지운다 — 다른 점끼리 이어 「앞 → 옆」이나 「다가갔다 멀어짐」을 만들지 않는다.
public func outingApartmentPassStep(
    _ state: OutingApartmentPassState, current: [String: [OutingRelation]], stopped: Bool, held: Set<String>
) -> (state: OutingApartmentPassState, passed: [String]) {
    var passedAt: [String: Double] = [:]
    var distances: [String: Double] = [:]
    var heldPoints: Set<String> = []
    var approachState = state.approach
    // 점 목록이 바뀐 단지(자료 판본이 바뀐 재조회)는 점별 다가옴 기록을 지운다 — 다른 점의 가장 가까웠던 거리와 견주지 않는다.
    for (id, relations) in current {
        guard let previous = state.previous[id], previous.count != relations.count else { continue }
        let prefix = "\(id)#"
        approachState.nearest = approachState.nearest.filter { !$0.key.hasPrefix(prefix) }
        approachState.approached = approachState.approached.filter { !$0.hasPrefix(prefix) }
    }
    for (id, relations) in current {
        let previous = state.previous[id]
        for (i, cur) in relations.enumerated() {
            let key = pointKey(id, i)
            distances[key] = cur.d
            if held.contains(id) { heldPoints.insert(key) }
            guard !held.contains(id), let previous, previous.count == relations.count else { continue }
            let candidate = OutingPassByCandidate(id: key, previous: previous[i], current: cur)
            if outingPassedByBearing(candidate, lateralMeters: outingApartmentLateralMeters) {
                passedAt[id] = min(passedAt[id] ?? .infinity, cur.d)
            }
        }
    }
    let approach = outingApproachStep(
        approachState, distances: distances, stopped: stopped, held: heldPoints,
        roadsideMeters: outingApartmentRoadsideMeters)
    for key in approach.passed {
        guard let hash = key.lastIndex(of: "#") else { continue }
        let id = String(key[..<hash])
        if let d = distances[key] { passedAt[id] = min(passedAt[id] ?? .infinity, d) }
    }
    var next = state
    next.approach = approach.state
    for (id, relations) in current { next.previous[id] = relations }
    let passed = passedAt.sorted { ($0.value, $0.key) < ($1.value, $1.key) }.map(\.key)
    return (next, passed)
}

/// 아파트 원천의 상태(서버 `apartmentsStatus`). `absent`는 서버가 필드를 주지 않았다(옵트인하지 않음, 원천 꺼짐, 옛 서버) —
/// 앱은 아파트를 모르는 것으로 치고 지금과 같이 동작한다.
public enum OutingApartmentsStatus: String, Sendable, Equatable {
    case ok, error, absent
}

/// 「없음」을 판정할 목록 상태(§3.3 3-state): 목록 상태(윗줄은 장소, 아랫줄은 보행 노드)에, 아파트 원천이 실패면 `failed`를
/// 겹친다 — 아파트를 받지 못한 재조회로 「이정표 없음」·「안내할 곳 없음」을 단정하지 않는다. 아파트를 모르는 앱(`absent`)은
/// 그대로다.
public func outingLandmarkListStatus(
    places: OutingSurroundingsStatus, apartments: OutingApartmentsStatus
) -> OutingSurroundingsStatus {
    guard places == .ready, apartments == .error else { return places }
    return .failed
}

// MARK: - 응답

/// 단지 한 항목(서버 `apartments[]`): 둘러보기 장소 필드 그대로 + 점들 + 큰 단지 여부.
public struct OutingApartmentEntry: Decodable, Sendable, Equatable {
    public let place: SurroundingPlace
    public let points: [RoutePoint]
    public let large: Bool?

    private enum CodingKeys: String, CodingKey { case points, large }

    public init(from decoder: Decoder) throws {
        place = try SurroundingPlace(from: decoder)
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let raw = try c.decode([[Double]].self, forKey: .points)
        points = raw.compactMap { $0.count == 2 ? RoutePoint(lat: $0[0], lng: $0[1]) : nil }
        large = try c.decodeIfPresent(Bool.self, forKey: .large)
    }

    public var apartment: OutingApartment { OutingApartment(id: place.id, points: points, large: large) }
}

/// 나들이 조회 한 번의 응답(아파트 옵트인).
public struct OutingAroundResult: Decodable, Sendable {
    public let places: [SurroundingPlace]
    public let apartments: [OutingApartmentEntry]
    public let apartmentsStatus: OutingApartmentsStatus

    /// 아파트를 묻지 않은 조회(정식판)의 결과.
    public init(places: [SurroundingPlace]) {
        self.places = places
        apartments = []
        apartmentsStatus = .absent
    }

    private enum CodingKeys: String, CodingKey { case places, apartments, apartmentsStatus }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        places = try c.decode([SurroundingPlace].self, forKey: .places)
        let status = try c.decodeIfPresent(String.self, forKey: .apartmentsStatus)
        switch status {
        case "ok":
            apartments = try c.decodeIfPresent([OutingApartmentEntry].self, forKey: .apartments) ?? []
            apartmentsStatus = .ok
        case nil:
            apartments = []
            apartmentsStatus = .absent
        default:
            // 「error」와 모르는 값은 실패다 — 부분 목록으로 「없음」을 단정하지 않는다.
            apartments = []
            apartmentsStatus = .error
        }
    }
}

extension NearbyService {
    /// 나들이 둘러보기 + 아파트 단지(E82, 실험판 전용 옵트인 `apartments=1`). 정식판은 `outingSurroundings`를 그대로 쓴다.
    public func outingSurroundingsWithApartments(lat: Double, lng: Double) async throws -> OutingAroundResult {
        try await client.get(
            "/api/places/around",
            query: coordQuery(lat: lat, lng: lng) + [
                URLQueryItem(name: "groups", value: "all"),
                URLQueryItem(name: "limit", value: String(outingSurroundingsLimit)),
                URLQueryItem(name: "apartments", value: "1"),
            ])
    }
}
