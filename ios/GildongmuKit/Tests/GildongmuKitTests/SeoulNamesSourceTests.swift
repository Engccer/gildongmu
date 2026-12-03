import Foundation
import Testing
@testable import GildongmuKit

/// E94: `nameRomanSource` 디코딩과 출처 문장 판정(웹 `showsSeoulNamesSource` 미러).
struct SeoulNamesSourceTests {
    private func place(source: String?) throws -> Place {
        let sourceField = source.map { #","nameRomanSource":"\#($0)""# } ?? ""
        let json = #"{"id":"1","name":"서울특별시청","nameRoman":"Seoul City Hall","category":"공공기관","address":"서울 중구 태평로1가","roadAddress":"서울 중구 세종대로 110","englishAddress":null,"lat":37.5663,"lng":126.9779,"phone":null,"link":null,"distanceMeters":null\#(sourceField)}"#
        return try JSONDecoder().decode(Place.self, from: Data(json.utf8))
    }

    @Test func decodesPresentAbsentAndUnknownSource() throws {
        #expect(try place(source: "seoul-dictionary").nameRomanSource == "seoul-dictionary")
        #expect(try place(source: nil).nameRomanSource == nil)
        #expect(try place(source: "future-source").nameRomanSource == "future-source")
    }

    @Test func showsSourceOnlyForNonKoreanWithDictionaryPlace() throws {
        let dict = try place(source: "seoul-dictionary")
        let plain = try place(source: nil)
        #expect(!showsSeoulNamesSource(lang: "ko", places: [dict]))
        #expect(showsSeoulNamesSource(lang: "en", places: [plain, dict]))
        #expect(!showsSeoulNamesSource(lang: "en", places: [plain]))
        #expect(!showsSeoulNamesSource(lang: "en", places: [try place(source: "future-source")]))
        #expect(!showsSeoulNamesSource(lang: "en", places: []))
    }
}
