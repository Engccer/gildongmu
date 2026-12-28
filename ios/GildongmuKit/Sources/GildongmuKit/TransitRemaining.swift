import Foundation

/// 대중교통 안내의 남은 정거장·환승·시간(E95 ③) — 웹 `src/lib/transit-remaining.ts` 미러. 순수, I/O 비의존.
/// 공유 fixture `src/lib/__tests__/fixtures/transit-remaining-cases.json`이 웹·Kit·`:kit` 동조를 잠근다.
///
/// **값을 모르는 조각은 nil이고 문장에서 빠진다** — 모르는 수를 0이나 계획값으로 채우면 「0정거장 남음」과 「모름」이
/// 한 문장으로 뭉개진다(3-state 불변식). 남은 분은 차량을 기다리는 시간을 세지 않는다.

/// 한국 표준시 24시간제 시·분.
public struct TransitClock: Equatable, Sendable {
    public let hour: Int
    public let minute: Int

    public init(hour: Int, minute: Int) {
        self.hour = hour
        self.minute = minute
    }
}

public enum TransitRemaining: Equatable, Sendable {
    case ride(stops: Int?, transfers: Int, minutes: Int?, arrival: TransitClock?)
    case walk(minutes: Int, arrival: TransitClock)
}

private let kstOffsetMs: Double = 9 * 60 * 60 * 1000

/// 기기 시각대와 무관하게 한국 표준시(UTC+9, 일광 절약 없음)로 굳힌다 — fixture가 결정적이다.
public func transitKstClock(_ epochMs: Double) -> TransitClock {
    let totalMinutes = ((epochMs + kstOffsetMs) / 60_000).rounded(.down)
    var minuteOfDay = totalMinutes.truncatingRemainder(dividingBy: 1440)
    if minuteOfDay < 0 { minuteOfDay += 1440 }
    let m = Int(minuteOfDay)
    return TransitClock(hour: m / 60, minute: m % 60)
}

/// 승차 중 하차역까지 실시간 분 — 서울버스 도착 문장만 시간을 준다. 「곧 도착」은 0분, 초는 올림. 그 밖은 nil.
public func transitRidingEtaMinutes(mode: String, message: String?) -> Int? {
    guard mode == "bus", let message, !message.isEmpty else { return nil }
    switch parseBusArrmsgKind(message) {
    case .soon: return 0
    case let .eta(minutes, seconds):
        let total = (minutes ?? 0) * 60 + (seconds ?? 0)
        return Int((Double(total) / 60).rounded(.up))
    default: return nil
    }
}

private func sumOrNil(_ values: [Int?]) -> Int? {
    var total = 0
    for v in values {
        guard let v else { return nil }
        total += v
    }
    return total
}

/// 승차 중 상태 문장 「약 N개 정거장.」의 수(A95, 웹 `transitRidingStops` 미러) — 이 구간의 하차역까지. 지금 역에서, 모르면 탄
/// 역에서 센다. 둘 다 모르거나 계획한 승차역이면 구간 전체, 셀 정거장이 없으면 nil. 공유 fixture `transit-riding-stops-cases.json`.
public func transitRidingStops(leg: TransitGuideLeg, hereStopIndex: Int?, boardedStopIndex: Int?) -> Int? {
    let viaLast = leg.viaStops.count - 1
    let here = hereStopIndex.flatMap { viaLast > 0 && $0 <= viaLast ? $0 : nil }
    let boarded = boardedStopIndex.flatMap { $0 > 0 && $0 < viaLast ? $0 : nil }
    var stops = leg.stationCount
    if let from = here ?? boarded {
        stops = leg.stationCount.map { min(viaLast - from, $0) } ?? viaLast - from
    }
    return stops.flatMap { $0 > 0 ? $0 : nil }
}

public func transitRemaining(
    route: TransitGuideRoute, legIndex: Int, phase: TransitPhase,
    remaining: Int?, hereStopIndex: Int?, lastMessage: String?,
    /// 추적 중이 아니면 승차 중 실시간 잔여·분은 낡은 값이라 모름으로 본다(웹 `signal`, 리뷰 #2).
    signal: TransitSignal,
    /// 대기·승차 대기 국면의 재선택 승차역 순번(`viaStops` 순번). 계획 승차역이 아니면 그 역부터 센다(웹 `boardStopIndex`, 리뷰 #1).
    boardStopIndex: Int?,
    nowMs: Double
) -> TransitRemaining? {
    if phase == .done || route.legs.isEmpty { return nil }
    let index = min(max(legIndex, 0), route.legs.count - 1)
    let leg = route.legs[index]
    let later = Array(route.legs.dropFirst(index + 1))
    let isLast = index == route.legs.count - 1
    let walkAfter = route.walkAfterMinutes ?? 0

    // 마지막 구간 도착 = 마지막 도보 구간. 남은 도보가 없으면 줄이 없다.
    if phase == .arrived && isLast {
        if walkAfter <= 0 { return nil }
        return .walk(minutes: walkAfter, arrival: transitKstClock(nowMs + Double(walkAfter) * 60_000))
    }

    let count = leg.stationCount
    let viaLast = leg.viaStops.count - 1
    /// 구간 분을 정거장 비율로 나눈다(모르면 nil). JS Math.round와 같게 .5는 올림(음수 없음).
    func share(_ stops: Int?) -> Int? {
        guard let stops, let count, count > 0, let minutes = leg.minutes else { return nil }
        return Int((Double(minutes * stops) / Double(count)).rounded(.toNearestOrAwayFromZero))
    }
    let moved = boardStopIndex.flatMap { $0 > 0 && $0 < viaLast ? $0 : nil }
    var currentStops: Int?
    var currentMinutes: Int?
    /// 도착 시각을 말할 수 있는가(위원장 판정 2026-12-05): 대기 국면은 빼고, 승차 대기 국면은 고른 차가 승차 정류장에 오는
    /// 분을 더할 수 있을 때만(웹 `arrivalKnown`).
    var arrivalKnown = true
    switch phase {
    case .waiting, .boarding:
        if let moved {
            currentStops = viaLast - moved
            currentMinutes = share(currentStops)
        } else {
            currentStops = count
            currentMinutes = leg.minutes.map { (phase == .waiting ? (leg.walkBeforeMinutes ?? 0) : 0) + $0 }
        }
        if phase == .waiting {
            arrivalKnown = false
        } else if signal == .tracking, let wait = transitRidingEtaMinutes(mode: leg.mode, message: lastMessage) {
            currentMinutes = currentMinutes.map { $0 + wait }
        } else {
            arrivalKnown = false
        }
    case .riding:
        let live = signal == .tracking
        var raw: Int? = live ? remaining : nil
        if raw == nil, let here = hereStopIndex, viaLast > 0, here <= viaLast {
            raw = viaLast - here
        }
        if let raw {
            if let count { currentStops = min(max(raw, 0), count) } else { currentStops = max(raw, 0) }
        } else {
            currentStops = nil
        }
        currentMinutes = (live ? transitRidingEtaMinutes(mode: leg.mode, message: lastMessage) : nil) ?? share(currentStops)
    case .arrived:
        currentStops = 0
        currentMinutes = 0
    case .done:
        return nil
    }

    let laterStops = sumOrNil(later.map { $0.stationCount })
    let laterMinutes = sumOrNil(later.map { l in l.minutes.map { (l.walkBeforeMinutes ?? 0) + $0 } })
    let stops: Int? = (currentStops == nil || laterStops == nil) ? nil : currentStops! + laterStops!
    let minutes: Int? = (currentMinutes == nil || laterMinutes == nil) ? nil : currentMinutes! + laterMinutes! + walkAfter
    return .ride(
        stops: stops, transfers: later.count, minutes: minutes,
        arrival: arrivalKnown ? minutes.map { transitKstClock(nowMs + Double($0) * 60_000) } : nil)
}
