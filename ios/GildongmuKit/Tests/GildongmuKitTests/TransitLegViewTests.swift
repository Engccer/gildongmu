import Foundation
import Testing
@testable import GildongmuKit

/// 웹 정본과 같은 공유 fixture(`src/lib/__tests__/fixtures/transit-leg-view-cases.json`)를 돈다(A93 D1·D5).
private struct FixtureViewed: Decodable {
    let kind: String
    let index: Int?

    func value() throws -> TransitViewed {
        switch kind {
        case "leg": .leg(try #require(index))
        case "afterRide": .afterRide
        default: throw CocoaError(.coderInvalidValue)
        }
    }
}
private struct FixtureStepExpected: Decodable {
    let previous: FixtureViewed?
    let next: FixtureViewed?
}
private struct LegViewCase: Decodable {
    let name: String
    let fn: String
    let viewed: FixtureViewed?
    let current: Int?
    let legCount: Int?
    let hasAfterRide: Bool?
    let phase: String?
    let answered: Bool?
    let recoveryPending: Bool?
    let expectedStep: FixtureStepExpected?
    let expectedBool: Bool?

    enum CodingKeys: String, CodingKey {
        case name, fn, viewed, current, legCount, hasAfterRide, phase, answered, recoveryPending, expected
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decode(String.self, forKey: .name)
        fn = try c.decode(String.self, forKey: .fn)
        viewed = try c.decodeIfPresent(FixtureViewed.self, forKey: .viewed)
        current = try c.decodeIfPresent(Int.self, forKey: .current)
        legCount = try c.decodeIfPresent(Int.self, forKey: .legCount)
        hasAfterRide = try c.decodeIfPresent(Bool.self, forKey: .hasAfterRide)
        phase = try c.decodeIfPresent(String.self, forKey: .phase)
        answered = try c.decodeIfPresent(Bool.self, forKey: .answered)
        recoveryPending = try c.decodeIfPresent(Bool.self, forKey: .recoveryPending)
        expectedStep = fn == "step" ? try c.decode(FixtureStepExpected.self, forKey: .expected) : nil
        expectedBool = fn == "promptDue" ? try c.decode(Bool.self, forKey: .expected) : nil
    }
}
private struct LegViewCaseFile: Decodable {
    let cases: [LegViewCase]
}

@Test func transitLegViewSharedCases() throws {
    var url = URL(fileURLWithPath: #filePath)
    for _ in 0..<5 { url.deleteLastPathComponent() }
    url.appendPathComponent("src/lib/__tests__/fixtures/transit-leg-view-cases.json")
    let file = try JSONDecoder().decode(LegViewCaseFile.self, from: Data(contentsOf: url))
    #expect(file.cases.count >= 16)
    for c in file.cases {
        switch c.fn {
        case "step":
            let out = transitLegViewStep(
                viewed: try c.viewed?.value(), current: try #require(c.current),
                legCount: try #require(c.legCount), hasAfterRide: try #require(c.hasAfterRide))
            let expected = try #require(c.expectedStep)
            #expect(out.previous == (try expected.previous?.value()), "\(c.name)")
            #expect(out.next == (try expected.next?.value()), "\(c.name)")
        case "promptDue":
            let raw = try #require(c.phase)
            let out = transitArrivalPromptDue(
                phase: try #require(TransitPhase(rawValue: raw)),
                answered: try #require(c.answered), recoveryPending: try #require(c.recoveryPending))
            #expect(out == c.expectedBool, "\(c.name)")
        default:
            Issue.record("unknown fn \(c.fn)")
        }
    }
}
