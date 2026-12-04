import Foundation

/// 원래 경로 브리핑의 구간별 진행 표시(E95 ④) — 지난·지금·남은.
public enum TransitBriefingLegStatus: String, Sendable { case done, current, upcoming }

/// 원래 경로(`route.briefing`)의 구간마다 지난·지금·남은. briefing이 없거나 그 탑승 구간 수가 route.legs.count와 다르면 nil.
///
/// 탑승 구간은 탑승 순번 k로 센다. 도보 구간은 뒤에 탑승이 오면 그 탑승 순번의 승차 전 도보이고(대기 국면에서
/// `walkBeforeMinutes`가 남아 있으면 지금, 이미 소비됐으면 지난), 뒤에 탑승이 없으면 마지막 도보다.
public func transitBriefingLegStatuses(
    route: TransitGuideRoute, legIndex: Int, phase: TransitPhase
) -> [TransitBriefingLegStatus]? {
    guard let briefing = route.briefing else { return nil }
    let rideCount = briefing.legs.filter { $0.mode != "walk" }.count
    guard rideCount == route.legs.count, rideCount > 0 else { return nil }
    let cur = min(max(legIndex, 0), rideCount - 1)
    let finished = phase == .done

    var statuses: [TransitBriefingLegStatus] = []
    var k = 0
    for (i, leg) in briefing.legs.enumerated() {
        if leg.mode != "walk" {
            if finished || k < cur { statuses.append(.done) }
            else if k == cur { statuses.append(.current) }
            else { statuses.append(.upcoming) }
            k += 1
            continue
        }
        let hasLaterRide = briefing.legs[(i + 1)...].contains { $0.mode != "walk" }
        if hasLaterRide {
            // k = 이 도보 뒤 첫 탑승 순번(탑승을 지날 때만 늘어난다).
            let walkBefore = route.legs[k].walkBeforeMinutes
            if finished || k < cur || (k == cur && (phase != .waiting || walkBefore == nil)) {
                statuses.append(.done)
            } else if k == cur && phase == .waiting && walkBefore != nil {
                statuses.append(.current)
            } else {
                statuses.append(.upcoming)
            }
        } else {
            if finished { statuses.append(.done) }
            else if cur == rideCount - 1 && phase == .arrived { statuses.append(.current) }
            else { statuses.append(.upcoming) }
        }
    }
    return statuses
}
