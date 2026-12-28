import Foundation
import Testing
@testable import GildongmuKit

/// 웹 정본과 같은 공유 fixture(`src/lib/__tests__/fixtures/transit-remaining-cases.json`)로 남은 정거장·시간 판정과
/// 줄 조각(키·인자)을 함께 대조한다(E95 ③). 탈 칸 문장·원래 경로 브리핑 진행 표시도 함께 시험한다.
private struct FxLeg: Decodable {
    let mode: String
    let stationCount: Int?
    let minutes: Int?
    let walkBeforeMinutes: Int?
    let viaStopCount: Int
}
private struct FxRoute: Decodable {
    let legs: [FxLeg]
    let walkAfterMinutes: Int?
}
private struct FxClock: Decodable { let hour: Int; let minute: Int }
private struct FxExpected: Decodable {
    let kind: String
    let stops: Int?
    let transfers: Int?
    let minutes: Int?
    let arrival: FxClock?
}
private struct FxPart: Decodable { let key: String; let args: [String] }
private struct FxCase: Decodable {
    let name: String
    let route: FxRoute
    let legIndex: Int
    let phase: String
    let remaining: Int?
    let hereStopIndex: Int?
    let lastMessage: String?
    let signal: String
    let boardStopIndex: Int?
    let nowMs: Double
    let expected: FxExpected?
    let lineParts: [FxPart]
}
private struct FxFile: Decodable { let cases: [FxCase] }

private func repoURL(_ rel: String) -> URL {
    var url = URL(fileURLWithPath: #filePath)
    for _ in 0..<5 { url.deleteLastPathComponent() }
    url.appendPathComponent(rel)
    return url
}

private func guideLeg(
    mode: String, stationCount: Int?, minutes: Int?, walkBefore: Int?, via: Int
) -> TransitGuideLeg {
    TransitGuideLeg(
        mode: mode, lineName: "노선", trackMode: mode == "subway" ? .subway : .seoulBus,
        boardName: "서울역", alightName: "시청", boardStop: nil, alightStop: nil,
        viaStops: (0..<via).map { TransitLegStop(name: "역\($0)", lat: 0, lng: 0) },
        stationCount: stationCount, routeId: nil, wayCode: nil, walkBeforeMinutes: walkBefore,
        minutes: minutes)
}

@Test func transitRemainingSharedFixture() throws {
    let file = try JSONDecoder().decode(
        FxFile.self, from: Data(contentsOf: repoURL("src/lib/__tests__/fixtures/transit-remaining-cases.json")))
    #expect(file.cases.count >= 15)
    for c in file.cases {
        let route = TransitGuideRoute(
            legs: c.route.legs.map {
                guideLeg(mode: $0.mode, stationCount: $0.stationCount, minutes: $0.minutes,
                         walkBefore: $0.walkBeforeMinutes, via: $0.viaStopCount)
            },
            walkAfterMinutes: c.route.walkAfterMinutes)
        let result = transitRemaining(
            route: route, legIndex: c.legIndex, phase: try #require(TransitPhase(rawValue: c.phase)),
            remaining: c.remaining, hereStopIndex: c.hereStopIndex, lastMessage: c.lastMessage,
            signal: try #require(TransitSignal(rawValue: c.signal)), boardStopIndex: c.boardStopIndex, nowMs: c.nowMs)
        let expected: TransitRemaining?
        if let e = c.expected {
            let clock = e.arrival.map { TransitClock(hour: $0.hour, minute: $0.minute) }
            if e.kind == "walk" {
                expected = .walk(minutes: try #require(e.minutes), arrival: try #require(clock))
            } else {
                expected = .ride(stops: e.stops, transfers: try #require(e.transfers), minutes: e.minutes, arrival: clock)
            }
        } else {
            expected = nil
        }
        #expect(result == expected, "case \(c.name)")
        let line = transitRemainingLine(isEn: false, result)
        #expect(line.parts.map { $0.key } == c.lineParts.map { $0.key }, "keys \(c.name)")
        #expect(line.parts.map { $0.args ?? [] } == c.lineParts.map { $0.args }, "args \(c.name)")
    }
}

private struct FxRidingStops: Decodable {
    struct Case: Decodable {
        let name: String
        let stationCount: Int?
        let viaStopCount: Int
        let hereStopIndex: Int?
        let boardedStopIndex: Int?
        let expected: Int?
    }
    let cases: [Case]
}

@Test func transitRidingStopsSharedFixture() throws {
    let file = try JSONDecoder().decode(
        FxRidingStops.self,
        from: Data(contentsOf: repoURL("src/lib/__tests__/fixtures/transit-riding-stops-cases.json")))
    #expect(file.cases.count >= 11)
    for c in file.cases {
        let leg = guideLeg(mode: "subway", stationCount: c.stationCount, minutes: nil, walkBefore: nil, via: c.viaStopCount)
        #expect(
            transitRidingStops(leg: leg, hereStopIndex: c.hereStopIndex, boardedStopIndex: c.boardedStopIndex) == c.expected,
            "case \(c.name)")
    }
}

@Test func transitRemainingLineNilIsOmitted() {
    #expect(transitRemainingLine(isEn: false, nil).parts.isEmpty)
    #expect(transitRemainingLine(isEn: true, .walk(minutes: 3, arrival: TransitClock(hour: 9, minute: 5))).lang == "en")
}

@Test func transitKstClockFixesTimeZone() {
    #expect(transitKstClock(1796446800000) == TransitClock(hour: 14, minute: 0))
    #expect(transitKstClock(0) == TransitClock(hour: 9, minute: 0))
}

// MARK: - quickBoardText

private func door(_ n: String) -> QuickExitDoor { QuickExitDoor(kind: "door", doors: [n]) }

@Test func quickBoardTextBranches() {
    #expect(quickBoardText(QuickExit(transfer: door("8-4")), lang: "ko") == "빠른 환승 8-4 문.")
    #expect(quickBoardText(QuickExit(elevator: door("3-3"), stairs: door("2-4")), lang: "ko") == "엘리베이터 3-3 문, 계단 2-4 문.")
    #expect(quickBoardText(QuickExit(stairs: door("2-4")), lang: "ko") == "계단 2-4 문.")
    #expect(quickBoardText(QuickExit(transfer: door("8-4"), stairs: door("2-4")), lang: "ko") == "빠른 환승 8-4 문.")
    #expect(quickBoardText(nil, lang: "ko") == nil)
    #expect(quickBoardText(QuickExit(), lang: "ko") == nil)
}
