package space.dodoplanet.gildongmu.kit

import kotlin.test.Test
import kotlin.test.assertEquals

/** E72 줄 안 대상 링크 범위 — Kit `InlineTargetSpansTests.swift` 미러(같은 입력·같은 기대값). */
class InlineTargetSpansTest {
    /** 오프셋이 문자 단위인지까지 함께 본다 — 앱이 쓰는 환산(`characterBoundaries`)으로 잘라 낸다. */
    private fun linked(text: String, spans: List<InlineTargetSpan>): List<String> {
        val at = characterBoundaries(text)
        return spans.map { "${text.substring(at[it.start], at[it.start + it.length])}#${it.target}" }
    }

    @Test fun linksEveryOccurrenceInOrder() {
        val text = "천호에서 강동까지, 다시 천호"
        val spans = inlineTargetSpans(text, names = listOf("강동", "천호"), avoiding = emptyList())
        assertEquals(listOf("천호#1", "강동#0", "천호#1"), linked(text, spans))
    }

    @Test fun longerNameWinsOverItsPrefix() {
        val text = "강남구청과 강남, 강남 300m"
        val spans = inlineTargetSpans(text, names = listOf("강남", "강남구청"), avoiding = emptyList())
        assertEquals(listOf("강남구청#1", "강남#0", "강남#0"), linked(text, spans))
    }

    @Test fun avoidedWordBlocksNameInside() {
        // 브리핑 구간 줄은 노선 이름이 먼저 온다 — 「신림선」 안의 「신림」은 링크가 아니다.
        val text = "신림선, 신림 승차, 관악산 하차"
        val spans = inlineTargetSpans(text, names = listOf("신림", "관악산"), avoiding = listOf("신림선"))
        assertEquals(listOf("신림#0", "관악산#1"), linked(text, spans))
        assertEquals(5, spans.first().start)
    }

    @Test fun missingAndEmptyNamesHaveNoSpan() {
        val text = "Gangnam (강남), Line 2"
        val spans = inlineTargetSpans(text, names = listOf("", "Yeouido", "Gangnam"), avoiding = emptyList())
        assertEquals(listOf("Gangnam#2"), linked(text, spans))
    }

    @Test fun offsetsAreCharacterCounts() {
        // 한글 음절·결합 문자는 문자 하나다. 결합 문자와 이형 선택자는 소스에서 보이게 이스케이프로 적는다.
        val text = "e\u0301 카페 ☕\uFE0E 카페"
        val spans = inlineTargetSpans(text, names = listOf("카페"), avoiding = emptyList())
        assertEquals(listOf(2, 7), spans.map { it.start })
        assertEquals(listOf("카페#0", "카페#0"), linked(text, spans))
    }

    /** Swift `Character`는 정준 등가로 비교한다 — 풀어 쓴 한글(NFD) 문장에서도 완성형 이름이 걸리고 범위는 원문 길이다. */
    @Test fun canonicallyEquivalentNamesMatch() {
        val nfd = java.text.Normalizer.normalize("천호", java.text.Normalizer.Form.NFD)
        val spans = inlineTargetSpans("다시 $nfd 하차", names = listOf("천호"), avoiding = emptyList())
        assertEquals(listOf(InlineTargetSpan(start = 3, length = 2, target = 0)), spans)
        assertEquals(listOf("$nfd#0"), linked("다시 $nfd 하차", spans))
    }

    @Test fun boundariesCoverTheWholeText() {
        assertEquals(listOf(0), characterBoundaries(""))
        assertEquals(listOf(0, 1, 3, 4), characterBoundaries("가\uD83D\uDE00나")) // 서로게이트 쌍은 문자 하나
    }
}
