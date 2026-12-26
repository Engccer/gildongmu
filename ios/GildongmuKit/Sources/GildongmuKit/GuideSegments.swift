import Foundation

// 안내 전체의 구간 목록과 이웃 계산(E97 D1, spec `2026-12-26-e97-segment-view-and-auto-advance-design.md`) — 순수.
// 웹 `src/lib/guide-segments.ts` 미러. 자동차·도보·승차를 모두 한 구간으로 센다(위원장 판정 ①). 공유 fixture
// `guide-segments-cases.json`이 동조를 강제한다.
//
// ⚠ 경로는 **앞 도보 분을 지우지 않은 것**을 넘긴다. 걸어온 구간의 도보 분을 지운 세션 경로(`withoutWalkBefore`)를 넘기면
// 진행 중에 구간 수가 줄어든다.

public enum GuideSegment: Hashable, Sendable {
    /// 승차 지점까지 자동차.
    case taxiIn
    /// 자동차에서 내린 자리에서 승차 지점까지. 30m 안이면 시작할 때 건너뛰지만 목록에는 있다.
    case accessWalk
    /// 승차 구간 앞의 도보(0이면 승차 전, 그 밖은 환승).
    case walkBefore(Int)
    case ride(Int)
    /// 마지막 하차 뒤 목적지까지.
    case finalWalk
    /// 내린 역의 출구나 승강장까지.
    case egressWalk
    case taxiOut
}

/// 마지막 하차 뒤의 도보를 한 구간으로 세는가. 환승 도보와 같은 기준이다: 하차 지점에서 목적지까지 직선 30m 미만이면 세지 않고,
/// 하차 좌표를 모르면 센다. 역을 목적지로 고르면 경로 제공자는 1m짜리 도보를 붙여 준다 — 세면 도착한 사람을 다시 걷게 한다.
private func countsFinalWalk(_ route: TransitGuideRoute, dest: RoutePoint?) -> Bool {
    guard let dest, route.walkAfterMinutes != nil else { return false }
    guard let from = route.legs.last?.alightStop, isUsableStopCoord(from) else { return true }
    return transferWalkDistanceQualifies(haversineMeters(lat1: from.lat, lng1: from.lng, lat2: dest.lat, lng2: dest.lng))
}

/// 구간 목록. 걷기 안내가 따로 서지 않는 도보는 세지 않고 다음 승차 구간에 붙는다.
/// `startsAboard`: 지금 탄 열차에서 시작한다(E71) — 첫 승차 앞에 걸을 길이 없다.
public func guideSegments(
    route: TransitGuideRoute, journey: JourneyShape?, startsAboard: Bool, dest: RoutePoint?
) -> [GuideSegment] {
    var out: [GuideSegment] = []
    if journey?.startsWithTaxi == true { out += [.taxiIn, .accessWalk] }
    for leg in route.legs.indices {
        let walks = leg == 0
            ? journey?.startsWithTaxi != true && !startsAboard && transitPrewalkTarget(route) != nil
            : transitTransferWalkTarget(route, legIndex: leg) != nil
        if walks { out.append(.walkBefore(leg)) }
        out.append(.ride(leg))
    }
    if let journey, journey.alightDesignated {
        if journey.hasEgressWalk { out.append(.egressWalk) }
        out.append(.taxiOut)
    } else if countsFinalWalk(route, dest: dest) {
        out.append(.finalWalk)
    }
    return out
}

/// 지금 보는 자리의 앞뒤 순번. `viewed`가 nil이면 안내 중인 구간을 보고 있다.
public func guideSegmentStep(viewed: Int?, current: Int, count: Int) -> (previous: Int?, next: Int?) {
    let at = viewed ?? current
    return (previous: at > 0 ? at - 1 : nil, next: at + 1 < count ? at + 1 : nil)
}

/// 구간의 순번. 따로 세지 않는 도보(`walkBefore`)는 그 승차 구간의 순번이다. 목록에 없으면 nil.
public func guideSegmentIndex(_ segments: [GuideSegment], target: GuideSegment) -> Int? {
    if let found = segments.firstIndex(of: target) { return found }
    if case .walkBefore(let leg) = target { return guideSegmentIndex(segments, target: .ride(leg)) }
    return nil
}

/// 지금 안내 중인 구간. 저장하지 않고 상태에서 유도한다 — 저장하면 자동 연결마다 갱신을 빠뜨릴 자리가 생긴다(D2).
/// `walkingToLeg`: 승차 전·환승 도보로 걸어가는 승차 구간. 복합 경로의 대중교통 단계 안에서도 선다.
public func guideGuidedSegment(
    journeyStage: JourneyStage?, walkingToLeg: Int?, rideLeg: Int?, walkingToDest: Bool
) -> GuideSegment? {
    if let walkingToLeg { return .walkBefore(walkingToLeg) }
    switch journeyStage {
    case .taxiIn: return .taxiIn
    case .access: return .accessWalk
    case .egress: return .egressWalk
    case .taxiOut: return .taxiOut
    case .transit: return .ride(rideLeg ?? 0)
    case nil:
        if let rideLeg { return .ride(rideLeg) }
        return walkingToDest ? .finalWalk : nil
    }
}

/// 문맥 경로의 구간 하나를 바꾼다(노선·정류장 재선택, E76). 앞 도보 분은 문맥의 값을 지킨다. 범위 밖이면 그대로.
public func guideRouteWithLeg(_ route: TransitGuideRoute, index: Int, leg: TransitGuideLeg) -> TransitGuideRoute {
    guard route.legs.indices.contains(index) else { return route }
    var legs = route.legs
    legs[index] = leg.withWalkBeforeMinutes(legs[index].walkBeforeMinutes)
    return TransitGuideRoute(legs: legs, walkAfterMinutes: route.walkAfterMinutes)
}

/// 승차 구간 `leg`부터 안내할 때 쓸 경로 — 문맥의 경로에서 그 구간 앞 도보 분만 지운다. 지우는 때는 그 도보가 따로 센 구간일
/// 때(걷기를 건너뛰고 골랐거나 막 걸었다)와 뒤로 갈 때(이미 걸었다)다. 자동차로 시작하면 첫 승차 앞은 접근 도보가 맡는다.
///
/// ⚠ `route`는 세션의 경로가 아니라 문맥의 경로다. 세션의 경로는 걸어온 도보 분을 지우며 가므로, 그것으로 뒤로 갔다가 다시 오면
/// 환승 도보가 빠진다.
public func guideRideRoute(
    route: TransitGuideRoute, segments: [GuideSegment], leg: Int, current: Int?
) -> TransitGuideRoute {
    let ride = guideSegmentIndex(segments, target: .ride(leg))
    let backward = if let current, let ride { ride < current } else { false }
    let walked = segments.contains(.walkBefore(leg)) || (leg == 0 && segments.contains(.accessWalk)) || backward
    return walked ? withoutWalkBefore(route, legIndex: leg) : route
}
