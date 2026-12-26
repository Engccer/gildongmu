import Foundation
import Testing
@testable import GildongmuKit

// E97 구간 목록·이웃 공유 fixture(웹 `src/lib/__tests__/guide-segments.test.ts` 미러). 세 플랫폼이 같은 파일을 읽는다.

private struct SegmentCase: Decodable, Sendable, CustomTestStringConvertible {
    struct Leg: Decodable, Sendable {
        let walk: Int?
        let board: [Double]?
        let alight: [Double]?
    }
    struct Journey: Decodable, Sendable {
        let startsWithTaxi: Bool
        let alightDesignated: Bool
        let hasEgressWalk: Bool
    }
    /// `expected`는 fn마다 모양이 다르다.
    enum Expected: Decodable, Sendable, Equatable {
        case keys([String])
        case step(previous: Int?, next: Int?)
        case number(Int)
        case key(String)

        private struct Step: Decodable {
            let previous: Int?
            let next: Int?
        }
        init(from decoder: Decoder) throws {
            let c = try decoder.singleValueContainer()
            if let v = try? c.decode([String].self) { self = .keys(v) }
            else if let v = try? c.decode(Int.self) { self = .number(v) }
            else if let v = try? c.decode(String.self) { self = .key(v) }
            else {
                let s = try c.decode(Step.self)
                self = .step(previous: s.previous, next: s.next)
            }
        }
    }

    let name: String
    let fn: String
    let legs: [Leg]?
    let walkAfter: Int?
    let journey: Journey?
    let startsAboard: Bool?
    let dest: [Double]?
    let expected: Expected?
    let viewed: Int?
    let current: Int?
    let count: Int?
    let segments: [String]?
    let target: String?
    let leg: Int?
    let expectedWalks: [Int?]?
    let index: Int?
    let newWalk: Int?
    let journeyStage: String?
    let walkingToLeg: Int?
    let rideLeg: Int?
    let walkingToDest: Bool?

    var testDescription: String { name }
}

private struct SegmentFile: Decodable {
    let cases: [SegmentCase]
}

private func loadSegmentCases() -> [SegmentCase] {
    var url = URL(fileURLWithPath: #filePath)
    for _ in 0..<5 { url.deleteLastPathComponent() }
    url.appendPathComponent("src/lib/__tests__/fixtures/guide-segments-cases.json")
    // 읽기 실패는 조용한 0건이 아니라 크래시여야 한다.
    return try! JSONDecoder().decode(SegmentFile.self, from: Data(contentsOf: url)).cases
}

/// fixture의 구간 글자("ride:1") ↔ 구간.
private func toKey(_ s: GuideSegment) -> String {
    switch s {
    case .taxiIn: "taxiIn"
    case .accessWalk: "accessWalk"
    case .walkBefore(let leg): "walkBefore:\(leg)"
    case .ride(let leg): "ride:\(leg)"
    case .finalWalk: "finalWalk"
    case .egressWalk: "egressWalk"
    case .taxiOut: "taxiOut"
    }
}

private func fromKey(_ key: String) -> GuideSegment {
    let parts = key.split(separator: ":").map(String.init)
    switch parts[0] {
    case "taxiIn": return .taxiIn
    case "accessWalk": return .accessWalk
    case "walkBefore": return .walkBefore(Int(parts[1])!)
    case "ride": return .ride(Int(parts[1])!)
    case "finalWalk": return .finalWalk
    case "egressWalk": return .egressWalk
    case "taxiOut": return .taxiOut
    default: preconditionFailure("모르는 구간: \(key)")
    }
}

private func stop(_ name: String, _ at: [Double]?) -> TransitLegStop? {
    at.map { TransitLegStop(name: name, lat: $0[0], lng: $0[1]) }
}

private func routeOf(_ c: SegmentCase) -> TransitGuideRoute {
    let legs = c.legs!.enumerated().map { i, l in
        TransitGuideLeg(
            mode: "bus", lineName: "100", trackMode: .seoulBus,
            boardName: "승차\(i)", alightName: "하차\(i)",
            boardStop: stop("승차\(i)", l.board), alightStop: stop("하차\(i)", l.alight),
            viaStops: [], stationCount: nil, routeId: nil, wayCode: nil, walkBeforeMinutes: l.walk)
    }
    return TransitGuideRoute(legs: legs, walkAfterMinutes: c.walkAfter)
}

struct GuideSegmentsSharedTests {
    @Test func fixtureIsLoaded() {
        #expect(loadSegmentCases().count >= 42)
    }

    @Test(arguments: loadSegmentCases())
    fileprivate func sharedCase(_ c: SegmentCase) throws {
        switch c.fn {
        case "segments":
            let got = guideSegments(
                route: routeOf(c),
                journey: c.journey.map {
                    JourneyShape(
                        startsWithTaxi: $0.startsWithTaxi, alightDesignated: $0.alightDesignated,
                        hasEgressWalk: $0.hasEgressWalk)
                },
                startsAboard: try #require(c.startsAboard as Bool?), dest: c.dest.map { RoutePoint(lat: $0[0], lng: $0[1]) })
            #expect(SegmentCase.Expected.keys(got.map(toKey)) == c.expected)
        case "step":
            let got = guideSegmentStep(
                viewed: c.viewed, current: try #require(c.current), count: try #require(c.count))
            #expect(SegmentCase.Expected.step(previous: got.previous, next: got.next) == c.expected)
        case "index":
            let got = guideSegmentIndex(
                try #require(c.segments).map(fromKey), target: fromKey(try #require(c.target)))
            #expect(got.map { SegmentCase.Expected.number($0) } == c.expected)
        case "rideRoute":
            let got = guideRideRoute(
                route: routeOf(c), segments: try #require(c.segments).map(fromKey),
                leg: try #require(c.leg), current: c.current)
            #expect(got.legs.map(\.walkBeforeMinutes) == c.expectedWalks)
            #expect(got.walkAfterMinutes == c.walkAfter)
        case "withLeg":
            let route = routeOf(c)
            let index = try #require(c.index)
            let first = route.legs[0]
            let leg = TransitGuideLeg(
                mode: first.mode, lineName: "바뀐 노선", trackMode: first.trackMode,
                boardName: first.boardName, alightName: first.alightName,
                boardStop: first.boardStop, alightStop: first.alightStop,
                viaStops: first.viaStops, stationCount: first.stationCount,
                routeId: first.routeId, wayCode: first.wayCode, walkBeforeMinutes: c.newWalk)
            let got = guideRouteWithLeg(route, index: index, leg: leg)
            #expect(got.legs.map(\.walkBeforeMinutes) == c.expectedWalks)
            if index < route.legs.count {
                #expect(got.legs[index].lineName == "바뀐 노선")
            } else {
                #expect(got.legs.map(\.lineName) == route.legs.map(\.lineName))
                #expect(got.walkAfterMinutes == route.walkAfterMinutes)
            }
        case "guided":
            let got = guideGuidedSegment(
                journeyStage: c.journeyStage.map { JourneyStage(rawValue: $0)! },
                walkingToLeg: c.walkingToLeg, rideLeg: c.rideLeg,
                walkingToDest: try #require(c.walkingToDest as Bool?))
            #expect(got.map { SegmentCase.Expected.key(toKey($0)) } == c.expected)
        default:
            Issue.record("모르는 fn: \(c.fn)")
        }
    }
}
