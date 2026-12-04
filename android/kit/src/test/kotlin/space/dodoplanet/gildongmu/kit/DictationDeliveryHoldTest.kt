package space.dodoplanet.gildongmu.kit

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** 받아쓰기 중 검색 결과 보류 칸(A78, spec 2026-12-05-dictation-search-hold-design.md §1.2 표) — Kit `DictationDeliveryHoldTests.swift` 미러. */
class DictationDeliveryHoldTest {
    @Test
    fun notDictatingDeliversNowAndHoldsNothing() {
        val hold = DictationDeliveryHold<String>()
        assertEquals("검색 결과 8건", hold.arrive("검색 결과 8건", dictating = false))
        assertNull(hold.held)
        assertNull(hold.release())
    }

    @Test
    fun dictatingHoldsUntilReleaseThenDeliversOnce() {
        val hold = DictationDeliveryHold<String>()
        assertNull(hold.arrive("검색 결과 8건", dictating = true))
        assertEquals("검색 결과 8건", hold.held)
        assertEquals("검색 결과 8건", hold.release())
        // 두 번째 해제는 아무것도 내지 않는다(대기 전이가 여러 번 관찰돼도 통지는 한 번).
        assertNull(hold.release())
    }

    /** 받아쓴 말로 새 검색이 나가면 옛 결과의 통지·착지는 버린다. */
    @Test
    fun newSearchDiscardsHeldDelivery() {
        val hold = DictationDeliveryHold<String>()
        hold.arrive("검색 결과 8건", dictating = true)
        hold.discard()
        assertNull(hold.release())
    }

    /** 녹음 중에 결과가 두 번 도착하면 최신 것만 남는다. */
    @Test
    fun laterArrivalReplacesEarlier() {
        val hold = DictationDeliveryHold<String>()
        hold.arrive("검색 결과 8건", dictating = true)
        hold.arrive("검색 결과 3건", dictating = true)
        assertEquals("검색 결과 3건", hold.release())
    }
}
