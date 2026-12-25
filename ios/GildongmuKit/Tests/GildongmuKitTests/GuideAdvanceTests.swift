import Foundation
import Testing
@testable import GildongmuKit

// E97 자동 넘김·인계 보유·다시 길찾기 판정 공유 fixture(웹 `src/lib/__tests__/guide-advance.test.ts` 미러).

private struct AdvanceCase: Decodable, Sendable, CustomTestStringConvertible {
    /// `expected`는 문자열·불리언·null이다.
    enum Expected: Decodable, Sendable, Equatable {
        case word(String)
        case flag(Bool)

        init(from decoder: Decoder) throws {
            let c = try decoder.singleValueContainer()
            if let v = try? c.decode(Bool.self) { self = .flag(v) } else { self = .word(try c.decode(String.self)) }
        }
    }

    let name: String
    let fn: String
    let expected: Expected?
    let ticketRouteGen: Int?
    let ticketLeg: Int?
    let routeGen: Int?
    let legIndex: Int?
    let arrived: Bool?
    let recovering: Bool?
    let covered: Bool?
    let speechQueued: Bool?
    let announcementsFinished: Bool?
    let deviceSpeaking: Bool?
    let waitedMs: Int?
    let walkStreaming: Bool?
    let rideStreaming: Bool?
    let waitingSpoken: Bool?
    let idle: Bool?
    let elapsedMs: Int?
    let phase: String?
    let untrackable: Bool?
    let hasRidden: Bool?

    var testDescription: String { name }
}

private struct AdvanceFile: Decodable {
    let cases: [AdvanceCase]
}

private func loadAdvanceCases() -> [AdvanceCase] {
    var url = URL(fileURLWithPath: #filePath)
    for _ in 0..<5 { url.deleteLastPathComponent() }
    url.appendPathComponent("src/lib/__tests__/fixtures/guide-advance-cases.json")
    return try! JSONDecoder().decode(AdvanceFile.self, from: Data(contentsOf: url)).cases
}

struct GuideAdvanceSharedTests {
    @Test func fixtureIsLoaded() {
        #expect(loadAdvanceCases().count >= 34)
    }

    @Test(arguments: loadAdvanceCases())
    fileprivate func sharedCase(_ c: AdvanceCase) throws {
        switch c.fn {
        case "advance":
            let got = guideAdvanceVerdict(
                ticketRouteGen: try #require(c.ticketRouteGen), ticketLeg: try #require(c.ticketLeg),
                routeGen: try #require(c.routeGen), legIndex: c.legIndex,
                arrived: try #require(c.arrived as Bool?), recovering: try #require(c.recovering as Bool?),
                covered: try #require(c.covered as Bool?), speechQueued: try #require(c.speechQueued as Bool?),
                announcementsFinished: try #require(c.announcementsFinished as Bool?),
                deviceSpeaking: try #require(c.deviceSpeaking as Bool?), waitedMs: try #require(c.waitedMs))
            #expect(AdvanceCase.Expected.word("\(got)") == c.expected)
        case "release":
            let got = guideHoldRelease(
                walkStreaming: try #require(c.walkStreaming as Bool?), rideStreaming: try #require(c.rideStreaming as Bool?),
                waitingSpoken: try #require(c.waitingSpoken as Bool?), idle: try #require(c.idle as Bool?),
                elapsedMs: try #require(c.elapsedMs))
            #expect(got.map { AdvanceCase.Expected.word($0.rawValue) } == c.expected)
        case "recovery":
            let got = guideRecoveryOffered(
                phase: try #require(c.phase.flatMap { TransitPhase(rawValue: $0) }),
                untrackable: try #require(c.untrackable as Bool?), hasRidden: try #require(c.hasRidden as Bool?))
            #expect(AdvanceCase.Expected.flag(got) == c.expected)
        case "lastRide":
            let got = guideRecoveryUsesLastRide(
                phase: try #require(c.phase.flatMap { TransitPhase(rawValue: $0) }),
                untrackable: try #require(c.untrackable as Bool?))
            #expect(AdvanceCase.Expected.flag(got) == c.expected)
        default:
            Issue.record("모르는 fn: \(c.fn)")
        }
    }
}
