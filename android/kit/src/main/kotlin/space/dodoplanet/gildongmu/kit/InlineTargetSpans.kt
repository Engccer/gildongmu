package space.dodoplanet.gildongmu.kit

import java.text.BreakIterator
import java.text.Normalizer
import java.util.Locale

/**
 * 줄 안 대상 이름 하나의 링크 범위(E72). Kit `InlineTargetSpans.swift` 미러. 위치는 Swift `Character`(확장 자소 덩어리) 단위
 * 오프셋이다 — UTF-16으로 자르려면 [characterBoundaries]로 환산한다.
 */
data class InlineTargetSpan(
    val start: Int,
    val length: Int,
    /** `names`의 순번(= 소비자의 대상 순번, 누른 이름이 이 값으로 대상을 고른다). */
    val target: Int,
)

/** 문자(확장 자소 덩어리) 경계의 UTF-16 위치. 첫 값은 0, 끝 값은 `text.length`이고 크기는 문자 수 + 1이다. */
fun characterBoundaries(text: String): List<Int> {
    val iterator = BreakIterator.getCharacterInstance(Locale.ROOT)
    iterator.setText(text)
    return generateSequence(iterator.first()) { iterator.next().takeIf { it != BreakIterator.DONE } }.toList()
}

/** Swift `Array(text)` — 문자마다 NFC로 맞춰 `Character`의 정준 등가 비교를 옮긴다. */
private fun characters(text: String): List<String> =
    characterBoundaries(text).zipWithNext { from, to -> Normalizer.normalize(text.substring(from, to), Normalizer.Form.NFC) }

/**
 * 각 이름의 모든 등장에 링크 범위를 낸다(시작 위치 순).
 *
 * - **`avoiding`의 등장은 먼저 막는다**: 노선 이름 안의 역 이름(「신림선」 안의 「신림」)처럼 대상이 아닌 낱말 속에 이름이 들어
 *   있으면 그 자리는 링크가 아니다.
 * - **긴 이름부터** 걸고 이미 잡힌 범위와 겹치는 등장은 건너뛴다(「강남」과 「강남구청」이 함께 대상이면 「강남구청」 안의
 *   「강남」을 걸지 않는다).
 * - 못 찾은 이름·빈 이름은 범위가 없다(소비자의 작업 메뉴는 그대로 남는다).
 */
fun inlineTargetSpans(text: String, names: List<String>, avoiding: List<String>): List<InlineTargetSpan> {
    val chars = characters(text)
    val occupied = BooleanArray(chars.size)
    val spans = ArrayList<InlineTargetSpan>()

    /** `needle`이 나오는 시작 위치 전부(겹치지 않게 앞에서부터). */
    fun occurrences(needle: List<String>): List<Int> {
        if (needle.isEmpty()) return emptyList()
        val found = ArrayList<Int>()
        var i = 0
        while (i + needle.size <= chars.size) {
            if (chars.subList(i, i + needle.size) == needle) {
                found.add(i)
                i += needle.size
            } else {
                i += 1
            }
        }
        return found
    }

    for (word in avoiding.map(::characters).sortedByDescending { it.size }) {
        for (start in occurrences(word)) occupied.fill(true, start, start + word.size)
    }
    val needles = names.map(::characters)
    for (target in names.indices.sortedByDescending { needles[it].size }) {
        val needle = needles[target]
        for (start in occurrences(needle)) {
            if ((start until start + needle.size).any { occupied[it] }) continue
            occupied.fill(true, start, start + needle.size)
            spans.add(InlineTargetSpan(start, needle.size, target))
        }
    }
    return spans.sortedBy { it.start }
}
