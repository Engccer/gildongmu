import Foundation
import Testing
@testable import GildongmuKit

// E78 다시 길찾기 판정 공유 fixture(웹 `src/lib/__tests__/transit-recovery.test.ts` 미러,
// spec 2026-11-07-e78-wrong-stop-recovery-design.md §3·§5·§8). 좌표는 합성이다.

private struct RecoveryCase: Decodable, Sendable, CustomTestStringConvertible {
    struct Leg: Decodable, Sendable {
        let mode: String
        let trackMode: String?
    }
    struct Route: Decodable, Sendable {
        let key: String
        let lines: [String?]
    }
    /// `expected`는 불리언·정수·문자열·null이다.
    enum Expected: Decodable, Sendable, Equatable {
        case flag(Bool)
        case index(Int)
        case word(String)

        init(from decoder: Decoder) throws {
            let c = try decoder.singleValueContainer()
            if let v = try? c.decode(Bool.self) { self = .flag(v) }
            else if let v = try? c.decode(Int.self) { self = .index(v) }
            else { self = .word(try c.decode(String.self)) }
        }
    }

    let name: String
    let fn: String
    let expected: Expected?
    let phase: String?
    let untrackable: Bool?
    let inJourney: Bool?
    let legs: [Leg]?
    let candidates: [[Leg]?]?
    let recommended: Route?
    let alternatives: [Route]?

    var testDescription: String { "\(fn): \(name)" }
}

private struct RecoveryFile: Decodable {
    let cases: [RecoveryCase]
}

private func loadRecoveryCases() -> [RecoveryCase] {
    var url = URL(fileURLWithPath: #filePath)
    for _ in 0..<5 { url.deleteLastPathComponent() }
    url.appendPathComponent("src/lib/__tests__/fixtures/transit-recovery-cases.json")
    return try! JSONDecoder().decode(RecoveryFile.self, from: Data(contentsOf: url)).cases
}

private func guideLeg(_ c: RecoveryCase.Leg) -> TransitGuideLeg {
    let board = TransitLegStop(name: "가", lat: 37.5, lng: 127.0)
    let alight = TransitLegStop(name: "나", lat: 37.51, lng: 127.0)
    return TransitGuideLeg(
        mode: c.mode, lineName: c.mode == "bus" ? "100" : "수도권 2호선",
        trackMode: c.trackMode.map { TransitTrackMode(rawValue: $0)! },
        boardName: "가", alightName: "나", boardStop: board, alightStop: alight, viaStops: [board, alight],
        stationCount: 1, routeId: nil, wayCode: nil, walkBeforeMinutes: nil, quickExit: nil)
}

private func guideRoute(_ legs: [RecoveryCase.Leg]) -> TransitGuideRoute {
    TransitGuideRoute(legs: legs.map(guideLeg), walkAfterMinutes: nil)
}

private func transitRoute(_ r: RecoveryCase.Route) -> TransitRoute {
    TransitRoute(
        summary: TransitRouteSummary(
            totalMinutes: 20, fare: 1500, transfers: 0, walkMinutes: 0, departName: nil, arriveName: nil),
        legs: r.lines.map { line in
            TransitRouteLeg(
                mode: "bus", lineName: line, fromName: "가", toName: "나", stationCount: 1, minutes: 5,
                serviceStatus: nil, firstServiceTime: nil, lastServiceTime: nil,
                stops: [TransitLegStop(name: "가", lat: 37.5, lng: 127.0), TransitLegStop(name: "나", lat: 37.51, lng: 127.0)])
        }, routeKey: r.key)
}

struct TransitRecoverySharedTests {
    @Test func fixtureIsLoaded() {
        #expect(loadRecoveryCases().count >= 27)
    }

    @Test(arguments: loadRecoveryCases())
    fileprivate func sharedCase(_ c: RecoveryCase) throws {
        switch c.fn {
        case "offered":
            let raw = try #require(c.phase)
            let phase = try #require(TransitPhase(rawValue: raw))
            #expect(.flag(transitRecoveryOffered(
                phase: phase, untrackable: try #require(c.untrackable), inJourney: try #require(c.inJourney))) == c.expected)
        case "origin":
            let word = switch transitRecoveryOrigin(guideLeg(try #require(c.legs?.first))) {
            case .deviceFix: "deviceFix"
            case .askStation: "askStation"
            }
            #expect(.word(word) == c.expected)
        case "guidable":
            #expect(.flag(transitRouteGuidable(guideRoute(try #require(c.legs)))) == c.expected)
        case "pick":
            let candidates = try #require(c.candidates).map { $0.map(guideRoute) }
            #expect(transitRecoveryPickIndex(candidates).map(RecoveryCase.Expected.index) == c.expected)
        case "route":
            let result = TransitRouteResult(
                recommended: transitRoute(try #require(c.recommended)),
                alternatives: try #require(c.alternatives).map(transitRoute), totalCandidates: 2)
            #expect((transitRecoveryRoute(result)?.routeKey).map(RecoveryCase.Expected.word) == c.expected)
        default:
            Issue.record("모르는 fn: \(c.fn)")
        }
    }
}
