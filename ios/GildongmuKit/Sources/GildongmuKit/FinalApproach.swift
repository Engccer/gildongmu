import Foundation

/// 경로 종점 → 목적지 오프셋 기하 — 웹 `src/lib/final-approach.ts`의 1:1 미러
/// (spec 2026-08-08 §3.1). 공유 fixture `final-approach-scenarios.json`이 동조를 강제한다.
///
/// **정적 계산이라 GPS와 무관하다.** 도보 경로는 목적지가 아니라 가장 가까운 보행로
/// 지점에서 끝나므로(실측 16~89m), 그 구간의 거리·방향을 경로 수신 시점에 확정한다.

/// 이 미만이면 방향을 주장하지 않는다 — 좌표 반올림 ±5.5m에서 방위가 뒤집힌다.
public let offsetMinMeters = 10.0
/// 종점 진행 방위를 평균할 역방향 창(m).
public let bearingWindowMeters = 15.0
/// 도착 확정 반경(m). Soundscape `enterImmediateVicinityDistance`와 같은 값.
///
/// **수치 없이 "목적지 근처"라고만 말하는 반경이기도 하다**(spec §3.6 사다리) —
/// 두 이름을 두지 않는 이유는 spec이 둘을 같은 15m로 정했고 이름이 갈리면 드리프트가
/// 생기기 때문이다. 주기 루프에서는 도착이 먼저 발화하므로 "근처" 분기가 실제로
/// 쓰이는 곳은 오프셋 자체가 10~15m인 진입 서술이다.
///
/// ⚠ Soundscape의 이탈 히스테리시스(30m)는 **일부러 쓰지 않는다.** 목적지를 지나친
/// 사용자에게 안내가 사라지는 것이 초판 결함이었고, 도착이 세션을 끝내므로 되돌아오는
/// 전이 자체가 없어 히스테리시스가 할 일이 없다(상수를 두면 죽은 코드다).
/// ⚠ 실보행 판정 전까지 동결(spec §6-3).
public let finalApproachArriveMeters = 15.0
/// 최종 접근 주기 통지 간격(초). Sendero "Getting Warmer" 실사양. 동결(spec §6-2).
public let finalApproachIntervalSeconds = 15.0

public enum BearingUnavailable: String, Sendable, Equatable {
    case tooClose
    case degenerateGeometry
}

public enum RelativeDirection: String, Sendable, Equatable {
    case ahead
    case left
    case right
    case behind
}

public struct FinalApproachGeometry: Sendable, Equatable {
    public let offsetMeters: Double
    public let relativeBearing: Double?
    public let bearingUnavailable: BearingUnavailable?

    public init(
        offsetMeters: Double,
        relativeBearing: Double?,
        bearingUnavailable: BearingUnavailable?,
    ) {
        self.offsetMeters = offsetMeters
        self.relativeBearing = relativeBearing
        self.bearingUnavailable = bearingUnavailable
    }
}

/// 4분할 경계 소유권. **부등호까지 계약이다**(웹 `relativeDirection` 미러) —
/// 웹과 Swift가 각각 `>`와 `>=`를 고르면 경계 좌표에서 서로 다른 방향을 말한다.
public func relativeDirection(_ theta: Double) -> RelativeDirection {
    let a = abs(theta)
    if a <= 45 { return .ahead }
    if a <= 135 { return theta > 0 ? .right : .left }
    return .behind
}

public func computeFinalApproach(
    route: GuideRoute, dest: RoutePoint
) -> FinalApproachGeometry? {
    let points = route.polyline.points
    let cum = route.polyline.cum
    guard points.count >= 2 else { return nil }
    let end = points[points.count - 1]
    let offset = haversineMeters(lat1: end.lat, lng1: end.lng, lat2: dest.lat, lng2: dest.lng)
    guard offset.isFinite else { return nil }

    if offset < offsetMinMeters {
        return FinalApproachGeometry(
            offsetMeters: offset, relativeBearing: nil,
            bearingUnavailable: .tooClose
        )
    }

    // 종점에서 역방향 bearingWindowMeters 창의 길이 가중 단위벡터 합.
    //
    // ⚠ 각도를 산술 평균하지 않는다(+179/-179 → 0°로 뒤집힘).
    // ⚠ 창에 걸치는 세그먼트는 **겹치는 길이만** 가중치로 쓴다. 통째로 넣으면
    //   "100m 직진 후 모퉁이를 돌아 10m" 경로에서 100m가 가중치를 지배해 방위가
    //   직진 방향으로 남고, 이미 목적지를 향해 선 사용자에게 "오른쪽"을 말한다.
    let total = cum[cum.count - 1]
    let from = max(0, total - bearingWindowMeters)
    var sx = 0.0
    var sy = 0.0
    var i = points.count - 1
    while i > 0 {
        let d0 = cum[i - 1]
        let d1 = cum[i]
        if d1 <= from { break } // 창보다 앞선 세그먼트 — 누적이라 더 볼 것이 없다
        let weight = d1 - max(d0, from)
        if weight > 0 {
            let theta = bearingDegrees(
                fromLat: points[i - 1].lat, fromLng: points[i - 1].lng,
                toLat: points[i].lat, toLng: points[i].lng
            ) * .pi / 180
            sx += weight * cos(theta)
            sy += weight * sin(theta)
        }
        i -= 1
    }
    guard (sx * sx + sy * sy).squareRoot() >= 1e-9 else {
        return FinalApproachGeometry(
            offsetMeters: offset, relativeBearing: nil,
            bearingUnavailable: .degenerateGeometry
        )
    }
    let heading = (atan2(sy, sx) * 180 / .pi + 360).truncatingRemainder(dividingBy: 360)
    let toDest = bearingDegrees(
        fromLat: end.lat, fromLng: end.lng, toLat: dest.lat, toLng: dest.lng
    )
    let rel = (toDest - heading + 540).truncatingRemainder(dividingBy: 360) - 180
    return FinalApproachGeometry(
        offsetMeters: offset, relativeBearing: rel,
        bearingUnavailable: nil
    )
}

// ── 도착 추정(잊힌 세션 정리, spec 2026-08-13) ──
// 웹 `final-approach.ts` 미러. 공유 fixture `presumed-arrival-scenarios.json`이 동조 강제.

/// 진행 관측 앵커 이탈 하한(m). 직전 fix 비교 금지 — 저속 연속 보행이 제자리로 오판된다.
public let progressEpsilonMeters = 10.0

/// 도착 추정 임계 프로파일(수단별, spec 2026-08-31 §3, 웹 `PresumedArrivalThresholds` 미러).
/// 값은 전부 잠정 — 실보행·실주행 재판정. `presumedArrivalStep`의 필수 인자라 호출자가
/// 어느 수단인지를 생략할 수 없다.
public struct PresumedArrivalThresholds: Sendable, Equatable {
    /// usable fix 두절이 이만큼 지속되면 실내(지하) 진입으로 간주.
    public let noFixSeconds: Double
    /// usable fix는 오는데 무진행이 이만큼 지속되면 고정 좌표로 간주.
    public let stationarySeconds: Double
    /// 마지막 확인 거리 캡(m). 이 밖은 이탈이지 도착이 아니다.
    public let maxDistanceMeters: Double

    public init(noFixSeconds: Double, stationarySeconds: Double, maxDistanceMeters: Double) {
        self.noFixSeconds = noFixSeconds
        self.stationarySeconds = stationarySeconds
        self.maxDistanceMeters = maxDistanceMeters
    }

    /// 도보: 건물 진입 뒤 wifi 측위가 드문드문 이어지는 180초, 오프셋 실측 상한 89m + GPS 여유 150m.
    public static let walk = PresumedArrivalThresholds(
        noFixSeconds: 180, stationarySeconds: 300, maxDistanceMeters: 150
    )
    /// 자동차: 지하 주차장 진입은 fix가 끊기는 순간 운전이 끝나므로 두절 120초(08-22 짧은 공백
    /// 46~96초가 하한 근거). 무이동 300초는 관측 최장 신호 대기 73초의 4배 — 40m 안 정차는
    /// 확정 도착(`carArrivalStep`)이 먼저 잡으므로 이 축의 몫은 40~150m뿐. 도보와 같은 값도
    /// 별 프로파일에 둔다(도보 재판정이 자동차를 끌고 가면 안 된다).
    public static let car = PresumedArrivalThresholds(
        noFixSeconds: 120, stationarySeconds: 300, maxDistanceMeters: 150
    )
}

public enum PresumedArrivalReason: String, Sendable, Equatable {
    case noFix
    case stationary
}

private func finiteNonNegative(_ x: Double) -> Bool { x.isFinite && x >= 0 }

/// 도착 추정 판정. 판정 순서(국면 → 거리 캡 → noFix → stationary)까지 계약이다 —
/// 국면 게이트가 경로 중간 자동 종료 금지의 1선 방어다(spec §3).
///
/// `inFinalApproach` = **도착 창** 안인가 — 최종 접근 국면 또는 간략 근처 창(`briefArrivalWindowStep`,
/// spec 2026-09-02 §2). 이름은 도착 추정 도입 시점의 것이고 뜻만 넓어졌다.
public func presumedArrivalStep(
    inFinalApproach: Bool,
    secondsSinceUsableFix: Double,
    secondsSinceProgress: Double,
    lastKnownDistanceToDestMeters: Double?,
    thresholds: PresumedArrivalThresholds
) -> PresumedArrivalReason? {
    guard inFinalApproach else { return nil }
    guard finiteNonNegative(secondsSinceUsableFix),
          finiteNonNegative(secondsSinceProgress)
    else { return nil }
    guard let dist = lastKnownDistanceToDestMeters,
          finiteNonNegative(dist), dist <= thresholds.maxDistanceMeters
    else { return nil }
    if secondsSinceUsableFix >= thresholds.noFixSeconds { return .noFix }
    if secondsSinceProgress >= thresholds.stationarySeconds { return .stationary }
    return nil
}

/// 진행 관측 앵커 전진. **직전 fix가 아니라 앵커 기준 누적 변위**다 — 직전 비교는
/// 1m/s 연속 보행(fix 간 1m)을 5분 300m 걷고도 제자리로 오판한다(설계 리뷰 C2).
public func advanceProgressAnchor(
    anchor: RoutePoint?,
    fix: RoutePoint,
    epsilonMeters: Double = progressEpsilonMeters
) -> (anchor: RoutePoint, progressed: Bool) {
    guard let anchor else { return (fix, false) }
    let moved = haversineMeters(
        lat1: anchor.lat, lng1: anchor.lng, lat2: fix.lat, lng2: fix.lng
    )
    if moved >= epsilonMeters { return (fix, true) }
    return (anchor, false)
}

// ── 간략 창 자격(spec 2026-09-02 §2.1·§2.2) — 웹 `final-approach.ts` `briefArrivalWindowStep` 미러 ──
// 공유 fixture `brief-arrival-window-cases.json`.

/// 간략 창 정확도 상한(m). 비콘 `nearby` 래치는 정확도로 스케일돼(진입 `max(20, acc)`, 유지 `+max(15, acc)`)
/// usable 상한 100m fix에서는 관측 200m까지 켜져 있으므로 그대로는 종료 권한이 될 수 없다(설계 리뷰 BLOCKER).
/// `carArrivalMaxAccuracyMeters`와 같은 뜻("도착을 선언할 만큼 믿을 수 있는 정확도")의 같은 값 — 테스트가 동일을 단언.
/// 이 상한 아래에서 창의 공간 범위는 관측 ≤60m·참 위치 ≤90m(최종 접근 오프셋 실측 상한 89m와 같은 규모).
public let briefArrivalWindowMaxAccuracyMeters = 30.0

public struct BriefArrivalWindowStep: Sendable, Equatable {
    public let active: Bool
    public let entered: Bool
    public let exited: Bool

    public init(active: Bool, entered: Bool, exited: Bool) {
        self.active = active
        self.entered = entered
        self.exited = exited
    }
}

/// 복합 술어(래치 ∧ 정확도 ≤ 30)의 이전·이후 값으로 진입·이탈을 정한다 — raw `nearby` 변화로 관리하면
/// 모드 전환·래치 초기화 뒤 옛 에피소드가 살아남는다(설계 리뷰 MAJOR ①). 자격 없는 fix는 "무시"가 아니라
/// "창 밖"이다: 무시하면 두절 축이 그 fix들을 건너뛰고 계속 센다. ≤0·NaN 정확도는 자격 없음.
public func briefArrivalWindowStep(active: Bool, nearby: Bool, accuracy: Double) -> BriefArrivalWindowStep {
    let qualifies = nearby && accuracy > 0 && accuracy <= briefArrivalWindowMaxAccuracyMeters
    return BriefArrivalWindowStep(active: qualifies, entered: qualifies && !active, exited: !qualifies && active)
}

// ── 이탈 중 도착 창의 두 번째 입구(A70 spec 2026-10-19 §4.1) — 웹 `final-approach.ts` 미러 ──
// 판정은 리듀서 돌아가기 국면이 쓴다. 공유 fixture `off-route-arrival-cases.json`.

/// 자격이 이만큼 이어져야 연다(초). 최종 접근은 단방향 래치라 단발 fix로 들어가면 안 된다(설계 리뷰 high ②).
public let offRouteArrivalHoldSeconds = 5.0

/// 간략 창 기준을 직선거리로 읽은 자격: 정확도 `(0, 30]` ∧ 목적지 직선거리 ≤ `max(20, 정확도)`(비콘 도착 존 진입 임계).
/// `briefArrivalWindowStep`(래치 ∧ 정확도)과 같은 두 문턱이고 그 함수는 바뀌지 않는다. 공간 범위는 관측 30m 이하.
public func offRouteArrivalQualifies(distance: Double, accuracy: Double) -> Bool {
    guard distance.isFinite, distance >= 0 else { return false }
    guard accuracy > 0, accuracy <= briefArrivalWindowMaxAccuracyMeters else { return false }
    return distance <= max(BeaconConstants.arrivalBase, accuracy)
}

/// 도보 최종 접근 도착 판정(A70 안전 검토 M1, 웹 `walkFinalApproachArrived` 미러): 정확도 `(0, uncertainAccuracyMeters]` ∧
/// 목적지 직선거리 ≤ `finalApproachArriveMeters`. `isUsableFix`는 상한이 없어(비콘 앵커·최종 접근 틱의 느슨함이 의도다) 정확도 90m
/// 멀티패스 fix 하나가 15m 안에 떨어지면 도착으로 끝났다 — 도착 선언만 웹 uncertain 게이트와 같은 값으로 조인다.
/// 공유 판정표 `final-approach-arrival-cases.json`. 자동차는 `carArrivalStep`(정확도 ≤ 30)이 정본이다.
public func walkFinalApproachArrived(distance: Double, accuracy: Double) -> Bool {
    accuracy > 0 && accuracy <= uncertainAccuracyMeters && distance <= finalApproachArriveMeters
}

// MARK: - 최종 접근의 신호 횡단보도 (E95 ⑤)
// 웹 `final-approach.ts`의 같은 이름 블록 미러. spec `docs/superpowers/specs/2026-12-05-e95-approach-crossing-design.md` §2.2.
// 공유 판정표 `src/lib/__tests__/fixtures/approach-crossing-cases.json`이 동조를 강제한다.

/// 경로 끝 → 목적지 선분에서 이 거리(m, 같음 포함) 안의 신호 증거만 센다.
public let approachCrossingCorridorMeters: Double = 15
/// 보행 인프라 조회 상한(초). 웹·`:kit`과 같은 값.
public let approachCrossingTimeoutSeconds: Double = 3

/// `signal` = 신호 증거 있음, `none` = 두 원천이 정상인데 증거 없음, `unknown` = 그 밖.
/// 말하는 것은 `signal`뿐이다(spec §2.3).
public enum ApproachCrossingVerdict: String, Sendable {
    case signal
    case none
    case unknown
}

/// 조회점: 경로 끝과 목적지의 중점.
public func approachCrossingQueryPoint(end: RoutePoint, dest: RoutePoint) -> RoutePoint {
    RoutePoint(lat: (end.lat + dest.lat) / 2, lng: (end.lng + dest.lng) / 2)
}

/// 점 → 선분(경로 끝 → 목적지) 거리(m). 경로 끝을 원점으로 한 국소 평면이고 상수는 웹과 같다.
public func approachCrossingDistance(point p: RoutePoint, end: RoutePoint, dest: RoutePoint) -> Double {
    let kx = 111320 * cos(end.lat * Double.pi / 180)
    let ky = 110540.0
    let px = (p.lng - end.lng) * kx
    let py = (p.lat - end.lat) * ky
    let bx = (dest.lng - end.lng) * kx
    let by = (dest.lat - end.lat) * ky
    let len2 = bx * bx + by * by
    let t = len2 > 0 ? max(0, min(1, (px * bx + py * by) / len2)) : 0
    return hypot(px - t * bx, py - t * by)
}

/// 신호 증거 판정(spec §2.2). 증거 하나가 원천 오류를 이긴다.
/// 웹과 다른 점 하나: 좌표 없는 횡단보도 feature가 있으면 `none`을 내지 않는다(보수).
public func approachCrossingVerdict(
    walk: WalkInfrastructure, end: RoutePoint, dest: RoutePoint
) -> ApproachCrossingVerdict {
    func near(_ lat: Double, _ lng: Double) -> Bool {
        approachCrossingDistance(point: RoutePoint(lat: lat, lng: lng), end: end, dest: dest)
            <= approachCrossingCorridorMeters
    }
    var audioComplete = false
    if case .ok(let audio) = walk.audioSignals {
        audioComplete = true
        for s in audio.sites {
            guard let lat = s.lat, let lng = s.lng else {
                audioComplete = false
                continue
            }
            if near(lat, lng) { return .signal }
        }
    }
    var osmComplete = false
    if case .ok(let osm) = walk.osm {
        osmComplete = !osm.truncated
        for f in osm.features where f.crossing {
            guard let lat = f.lat, let lng = f.lng else {
                osmComplete = false
                continue
            }
            if f.crossingSignal == "yes" && near(lat, lng) { return .signal }
        }
    }
    return audioComplete && osmComplete ? .none : .unknown
}

extension WalkInfraService {
    /// 최종 접근용 조회: 좌표를 싣는 `coords=1` 옵트인, 상한 `approachCrossingTimeoutSeconds`.
    public func approachCrossingInfra(lat: Double, lng: Double) async throws -> WalkInfrastructure {
        let envelope: WalkInfraEnvelope = try await client.get(
            "/api/walk/nearby",
            query: coordQuery(lat: lat, lng: lng) + [URLQueryItem(name: "coords", value: "1")],
            timeout: approachCrossingTimeoutSeconds)
        return envelope.walk
    }
}
