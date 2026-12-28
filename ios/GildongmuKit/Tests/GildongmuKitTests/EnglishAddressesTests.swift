import Testing
import Foundation
@testable import GildongmuKit

/// 부른 묶음을 적고, 답을 테스트가 정한 때에 돌려주는 가짜 조회.
@MainActor
private final class Lookup {
    private(set) var asked: [[String]] = []
    private var waiting: [CheckedContinuation<[String?], any Error>] = []

    func call(_ batch: [String]) async throws -> [String?] {
        asked.append(batch)
        return try await withCheckedThrowingContinuation { waiting.append($0) }
    }
    func answer(_ index: Int, _ result: Result<[String?], any Error>) { waiting[index].resume(with: result) }
    func waitForCalls(_ count: Int) async { while waiting.count < count { await Task.yield() } }
}

private func roads(_ range: Range<Int>) -> [String] { range.map { "세종대로 \($0)" } }

@MainActor
@Suite struct EnglishAddressBookTests {
    @Test func koreanScreenNeverAsks() async {
        let lookup = Lookup()
        let book = EnglishAddressBook(lookup: lookup.call)
        await book.load(visible: roads(0..<10), lang: "ko")
        #expect(lookup.asked.isEmpty)
        #expect(book.english(for: "세종대로 0") == nil)
    }

    /// 처음 10곳, 「더 보기」 뒤에는 새로 보인 곳만. 앞 묶음의 답이 늦어도 버리지 않는다.
    @Test func asksOnlyNewlyVisibleAddresses() async {
        let lookup = Lookup()
        let book = EnglishAddressBook(lookup: lookup.call)
        async let first: Void = book.load(visible: roads(0..<10), lang: "en")
        await lookup.waitForCalls(1)
        async let second: Void = book.load(visible: roads(0..<15), lang: "en")
        await lookup.waitForCalls(2)
        #expect(lookup.asked == [roads(0..<10), roads(10..<15)])
        lookup.answer(1, .success((10..<15).map { "EN \($0)" }))
        lookup.answer(0, .success((0..<10).map { "EN \($0)" }))
        _ = await (first, second)
        #expect(book.english(for: "세종대로 0") == "EN 0")
        #expect(book.english(for: "세종대로 14") == "EN 14")
    }

    @Test func skipsDuplicateBlankAndTooLongAddresses() async {
        let lookup = Lookup()
        let book = EnglishAddressBook(lookup: lookup.call)
        let visible = ["세종대로 1", "세종대로 1", "", " ", String(repeating: "가", count: 101), "세종대로 2"]
        async let load: Void = book.load(visible: visible, lang: "en")
        await lookup.waitForCalls(1)
        lookup.answer(0, .success(["EN 1", nil]))
        await load
        #expect(lookup.asked == [["세종대로 1", "세종대로 2"]])
        #expect(book.english(for: "세종대로 1") == "EN 1")
        #expect(book.english(for: "세종대로 2") == nil)
    }

    /// 한 요청은 열 개를 넘지 않는다.
    @Test func splitsIntoBatchesOfTen() async {
        let lookup = Lookup()
        let book = EnglishAddressBook(lookup: lookup.call)
        async let load: Void = book.load(visible: roads(0..<12), lang: "en")
        await lookup.waitForCalls(1)
        lookup.answer(0, .success(Array(repeating: nil, count: 10)))
        await lookup.waitForCalls(2)
        lookup.answer(1, .success([nil, nil]))
        await load
        #expect(lookup.asked == [roads(0..<10), roads(10..<12)])
    }

    /// 실패한 묶음은 한국어로 남고, 같은 결과에서는 다시 묻지 않는다.
    @Test func failureLeavesKoreanWithoutRetry() async {
        let lookup = Lookup()
        let book = EnglishAddressBook(lookup: lookup.call)
        async let load: Void = book.load(visible: roads(0..<2), lang: "en")
        await lookup.waitForCalls(1)
        lookup.answer(0, .failure(APIError.badStatus(code: 429, message: nil)))
        await load
        await book.load(visible: roads(0..<2), lang: "en")
        #expect(lookup.asked.count == 1)
        #expect(book.english(for: "세종대로 0") == nil)
    }

    /// 새 목록이 선 뒤에 온 옛 답은 버리고, 새 목록은 같은 주소라도 다시 묻는다.
    @Test func resetDropsLateAnswerOfOldResult() async {
        let lookup = Lookup()
        let book = EnglishAddressBook(lookup: lookup.call)
        async let old: Void = book.load(visible: ["세종대로 1"], lang: "en")
        await lookup.waitForCalls(1)
        book.reset()
        async let new: Void = book.load(visible: ["세종대로 1"], lang: "en")
        await lookup.waitForCalls(2)
        lookup.answer(0, .success(["OLD"]))
        await old
        #expect(book.english(for: "세종대로 1") == nil)
        lookup.answer(1, .success(["NEW"]))
        await new
        #expect(book.english(for: "세종대로 1") == "NEW")
        book.reset()
        #expect(book.english(for: "세종대로 1") == nil)
    }
}

extension StubNetworkTests {
    @Test func englishAddressesSendsRepeatedParameterAndDecodesNull() async throws {
        var captured: URLComponents?
        StubURLProtocol.handler = { request in
            captured = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)
            return (200, Data(#"{"englishAddresses":["110 Sejong-daero",null]}"#.utf8))
        }
        let result = try await fetchEnglishAddresses(client: stubbedClient(), of: ["세종대로 110", "없는로 1"])
        #expect(captured?.path == "/api/address/english")
        #expect(captured?.queryItems == [URLQueryItem(name: "address", value: "세종대로 110"), URLQueryItem(name: "address", value: "없는로 1")])
        #expect(result == ["110 Sejong-daero", nil])
    }
}
