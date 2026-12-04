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

// MARK: - briefing

private func rLeg(_ mode: String, minutes: Int = 5) -> TransitRouteLeg {
    TransitRouteLeg(
        mode: mode, lineName: mode == "walk" ? nil : "2호선", fromName: "가", toName: "나",
        stationCount: mode == "walk" ? nil : 3, minutes: minutes, serviceStatus: nil,
        firstServiceTime: nil, lastServiceTime: nil,
        stops: mode == "walk" ? nil : [TransitLegStop(name: "가", lat: 37.5, lng: 127.0), TransitLegStop(name: "나", lat: 37.51, lng: 127.01)])
}

/// 도보-지하철-도보-지하철-도보.
private func briefingRoute() -> TransitRoute {
    TransitRoute(
        summary: TransitRouteSummary(totalMinutes: 30, fare: 1400, transfers: 1, walkMinutes: 9, departName: "가", arriveName: "나"),
        legs: [rLeg("walk"), rLeg("subway"), rLeg("walk"), rLeg("subway"), rLeg("walk")],
        routeKey: "r1")
}

@Test func buildCarriesBriefingAndRebuildsKeepIt() throws {
    let src = briefingRoute()
    let guide = try #require(buildTransitGuideRoute(src))
    #expect(guide.briefing == src)
    #expect(withoutPrewalk(guide).briefing == src)
    #expect(withoutWalkBefore(guide, legIndex: 1).briefing == src)
    // Codable 왕복 + briefing 없는 옛 JSON 디코드
    let back = try JSONDecoder().decode(TransitGuideRoute.self, from: JSONEncoder().encode(guide))
    #expect(back.briefing == src)
    let legacy = TransitGuideRoute(legs: guide.legs, walkAfterMinutes: nil)
    #expect(legacy.briefing == nil)
}

@Test func briefingStatuses() throws {
    let guide = try #require(buildTransitGuideRoute(briefingRoute()))
    // walkBefore: leg0 = 있음(5), leg1 = 있음(5)
    typealias S = TransitBriefingLegStatus
    #expect(transitBriefingLegStatuses(route: guide, legIndex: 0, phase: .waiting)! == [S.current, .current, .upcoming, .upcoming, .upcoming])
    let consumed = withoutWalkBefore(guide, legIndex: 0)
    #expect(transitBriefingLegStatuses(route: consumed, legIndex: 0, phase: .waiting)! == [S.done, .current, .upcoming, .upcoming, .upcoming])
    #expect(transitBriefingLegStatuses(route: guide, legIndex: 1, phase: .riding)! == [S.done, .done, .done, .current, .upcoming])
    #expect(transitBriefingLegStatuses(route: guide, legIndex: 1, phase: .arrived)! == [S.done, .done, .done, .current, .current])
    #expect(transitBriefingLegStatuses(route: guide, legIndex: 1, phase: .done)! == [S](repeating: .done, count: 5))
    // 탑승 수 불일치·briefing 없음
    let mismatch = TransitGuideRoute(legs: [guide.legs[0]], walkAfterMinutes: nil, briefing: briefingRoute())
    #expect(transitBriefingLegStatuses(route: mismatch, legIndex: 0, phase: .waiting) == nil)
    #expect(transitBriefingLegStatuses(route: TransitGuideRoute(legs: guide.legs, walkAfterMinutes: nil), legIndex: 0, phase: .waiting) == nil)
}
