import Testing
import Foundation
@testable import GildongmuKit

// E93 말한 출발지의 [길찾기에서 열기] 카드(Kit): 렌더 디코딩, 깨진 렌더의 강등, 출발지가 섞인 답의 묶기.
// Fixtures/chat-route-open-render.json은 웹 `route-start-groups.test.ts`와 공유한다 — 두 플랫폼의 묶기가 갈리면 한쪽이 깨진다.

private struct OpenFixture: Decodable {
    struct Group: Decodable, Equatable {
        let origin: String?
        let dest: String
        let modes: [RouteStartMode]
        let via: String?
    }
    struct Case: Decodable {
        let name: String
        let renders: [ChatRenderPayload]
        let groups: [Group]
        let showsDestinationName: Bool
    }
    let renders: [ChatRenderPayload]
    let groupCases: [Case]
}

private func fixtureData() throws -> Data {
    try Data(contentsOf: #require(Bundle.module.url(forResource: "Fixtures/chat-route-open-render", withExtension: "json")))
}

private func openFixture() throws -> OpenFixture { try JSONDecoder().decode(OpenFixture.self, from: fixtureData()) }

@Suite struct RouteOpenChatTests {
    @Test func 출발지와_도착지와_경유지가_디코딩된다() throws {
        let payloads = try openFixture().renders.compactMap { if case .routeOpen(let payload) = $0 { payload } else { nil } }
        #expect(payloads.count == 2)
        #expect(payloads[0].origin == RoutePoint(lat: 37.5547, lng: 126.9707))
        #expect(payloads[0].originLabel == "서울역")
        #expect(payloads[0].originRoman == "Seoul Station")
        #expect(payloads[0].dest == RoutePoint(lat: 37.5796, lng: 126.977))
        #expect(payloads[0].destLabel == "경복궁")
        #expect(payloads[0].destRoman == "Gyeongbokgung")
        #expect(payloads[0].destPhone == "1600-0000")
        #expect(payloads[0].via?.labelRoman == "Jamsil Station")
        #expect(payloads[1].originRoman == nil)
        #expect(payloads[1].destPhone == nil)
        #expect(payloads[1].via == nil)
    }

    @Test func 깨진_렌더는_답을_잃지_않고_unsupported로_접힌다() throws {
        let object = try #require(try JSONSerialization.jsonObject(with: fixtureData()) as? [String: Any])
        var broken = try #require((object["renders"] as? [[String: Any]])?.first)
        broken.removeValue(forKey: "originLabel")
        let line = try JSONSerialization.data(withJSONObject: ["type": "done", "text": "답", "renders": [broken], "sources": []])
        guard case .done(let text, let renders, _) = try decodeChatEventLine(String(decoding: line, as: UTF8.self)) else {
            Issue.record("done 이벤트여야 한다")
            return
        }
        #expect(text == "답")
        guard case .unsupported = renders[0] else { Issue.record("깨진 렌더는 .unsupported"); return }
        #expect(routeStartCardGroups(renders).isEmpty)
    }

    @Test func 섞인_답의_묶기는_웹과_같다() throws {
        let cases = try openFixture().groupCases
        #expect(!cases.isEmpty)
        for item in cases {
            let groups = routeStartCardGroups(item.renders)
            let got = groups.map {
                OpenFixture.Group(origin: $0.origin?.label, dest: $0.destLabel, modes: $0.modes.map(\.mode), via: $0.via?.label)
            }
            #expect(got == item.groups, "\(item.name)")
            #expect(routeCardsShowDestinationName(groups) == item.showsDestinationName, "\(item.name)")
        }
    }

    @Test func 말한_출발지의_묶음은_좌표와_로마자와_도착지_전화번호를_든다() throws {
        let group = try #require(routeStartCardGroups([try openFixture().renders[0]]).first)
        #expect(group.origin == RouteStartCardGroup.Origin(
            point: RoutePoint(lat: 37.5547, lng: 126.9707), label: "서울역", labelRoman: "Seoul Station"))
        #expect(group.destPhone == "1600-0000")
        #expect(group.modes.isEmpty)
    }
}
