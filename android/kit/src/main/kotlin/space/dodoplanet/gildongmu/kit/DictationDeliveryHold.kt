package space.dodoplanet.gildongmu.kit

/**
 * iOS Kit `DictationDeliveryHold.swift` 미러. 메인 스레드 전용이다(동기화 없음).
 *
 * 받아쓰기 중에 도착한 검색 결과의 「낼 것」(통지·진동·첫 결과 착지)을 받아쓰기가 끝날 때까지 쥐는 칸 하나(A78,
 * spec 2026-12-05-dictation-search-hold-design.md §1.2). 녹음 중에는 스크린 리더 발화와 커서 이동이 없어야 한다(헌장 §6).
 *
 * - 결과 도착: 받아쓰기 중이 아니면 그대로 돌려주고(지금 낸다), 받아쓰기 중이면 칸에 넣고 null(최신이 앞선 것을 덮는다).
 * - 새 검색 제출: 칸을 비운다. 옛 결과의 통지·착지는 영영 나가지 않는다(화면에는 새 검색의 결과만 남는다).
 * - 받아쓰기가 대기로 돌아옴: 칸에 남은 것을 한 번 돌려준다.
 *
 * 판정(받아쓰기 중인가)은 호출부가 결과 도착 순간의 받아쓰기 상태를 직접 읽어 넘긴다.
 */
class DictationDeliveryHold<Delivery : Any> {
    var held: Delivery? = null
        private set

    /** 결과 도착. 지금 낼 것이면 돌려주고, 받아쓰기 중이라 쥐었으면 null. */
    fun arrive(delivery: Delivery, dictating: Boolean): Delivery? {
        if (!dictating) return delivery
        held = delivery
        return null
    }

    /** 새 검색 제출: 쥔 것을 버린다. */
    fun discard() {
        held = null
    }

    /** 받아쓰기가 대기로 돌아왔다: 쥔 것을 한 번만 돌려준다. */
    fun release(): Delivery? {
        val out = held
        held = null
        return out
    }
}
