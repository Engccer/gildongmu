import Testing
import Foundation
@testable import GildongmuKit

/// 받아쓰기 중 검색 결과 보류 칸(A78, spec 2026-12-05-dictation-search-hold-design.md §1.2 표).
@Suite struct DictationDeliveryHoldTests {
    @Test func notDictatingDeliversNowAndHoldsNothing() {
        var hold = DictationDeliveryHold<String>()
        #expect(hold.arrive("검색 결과 8건", dictating: false) == "검색 결과 8건")
        #expect(hold.held == nil)
        #expect(hold.release() == nil)
    }

    @Test func dictatingHoldsUntilReleaseThenDeliversOnce() {
        var hold = DictationDeliveryHold<String>()
        #expect(hold.arrive("검색 결과 8건", dictating: true) == nil)
        #expect(hold.held == "검색 결과 8건")
        #expect(hold.release() == "검색 결과 8건")
        // 두 번째 해제는 아무것도 내지 않는다(대기 전이가 여러 번 관찰돼도 통지는 한 번).
        #expect(hold.release() == nil)
    }

    /// 받아쓴 말로 새 검색이 나가면 옛 결과의 통지·착지는 버린다.
    @Test func newSearchDiscardsHeldDelivery() {
        var hold = DictationDeliveryHold<String>()
        _ = hold.arrive("검색 결과 8건", dictating: true)
        hold.discard()
        #expect(hold.release() == nil)
    }

    /// 녹음 중에 결과가 두 번 도착하면 최신 것만 남는다.
    @Test func laterArrivalReplacesEarlier() {
        var hold = DictationDeliveryHold<String>()
        _ = hold.arrive("검색 결과 8건", dictating: true)
        _ = hold.arrive("검색 결과 3건", dictating: true)
        #expect(hold.release() == "검색 결과 3건")
    }
}
