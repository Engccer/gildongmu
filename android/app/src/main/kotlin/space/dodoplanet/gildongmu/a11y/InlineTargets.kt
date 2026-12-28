package space.dodoplanet.gildongmu.a11y

import android.view.accessibility.AccessibilityManager
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextDecoration
import space.dodoplanet.gildongmu.kit.characterBoundaries
import space.dodoplanet.gildongmu.kit.inlineTargetSpans

// 줄 안에서 여는 대상의 이름만 눌러 연다(E72, iOS `InlineTargets.swift` 대응). 소비자는 셋: 둘러보기 「한눈에 보기」 문장,
// 경로 브리핑 지하철 구간 줄, 채팅 산문 블록.
//
// ⚠ `LinkAnnotation`을 쓰지 않는다. Compose는 링크마다 누를 수 있고 포커스를 받는 자식 노드를 따로 만들어(foundation
// `TextLinkScope.LinksComposables`) 한 줄이 여러 접근성 객체로 갈린다. 여기서는 글자 스팬과 손가락 탭 판정만 두므로 시맨틱
// 노드도 포커스 대상도 늘지 않는다. 화면 읽기 사용자의 길은 소비자가 같은 대상 목록에서 다는 작업 메뉴다.

/** 한 줄이 여는 대상들. [onOpen]의 인자는 [names]의 순번이다. [avoiding]은 이름을 품었지만 대상이 아닌 낱말(노선 이름). */
class InlineTargets(val names: List<String>, val avoiding: List<String> = emptyList(), val onOpen: (Int) -> Unit)

/** 누를 수 있는 이름 구간 — [range]는 줄 글자의 UTF-16 범위, [target]은 대상 순번. */
data class InlineTargetRange(val range: IntRange, val target: Int)

/** `:kit` 판정(문자 단위)을 줄 글자의 UTF-16 범위로 옮긴다. */
fun inlineTargetRanges(text: String, names: List<String>, avoiding: List<String>): List<InlineTargetRange> {
    val at = characterBoundaries(text)
    return inlineTargetSpans(text, names, avoiding).map { InlineTargetRange(at[it.start] until at[it.start + it.length], it.target) }
}

/** 이름 구간에만 [style]을 입힌다. */
fun AnnotatedString.withTargets(ranges: List<InlineTargetRange>, style: SpanStyle): AnnotatedString =
    AnnotatedString.Builder(this).apply { ranges.forEach { addStyle(style, it.range.first, it.range.last + 1) } }.toAnnotatedString()

/**
 * 누른 자리의 대상 순번. 글자 상자 안일 때만 잡는다 — 가장 가까운 글자로 맞추는 `getOffsetForPosition`은 줄 끝 빈자리를 마지막
 * 글자로 본다.
 */
fun inlineTargetAt(position: Offset, ranges: List<InlineTargetRange>, charBox: (Int) -> Rect): Int? =
    ranges.firstOrNull { r -> r.range.any { charBox(it).contains(position) } }?.target

/**
 * 이름을 눌러 여는 한 줄. 줄의 시맨틱(`mergedRow`·작업 메뉴·헤딩·안쪽 여백)은 소비자가 [modifier]로 그대로 준다.
 * 밑줄은 누를 수 있음을 색에만 맡기지 않기 위해서다(WCAG 1.4.1).
 */
@Composable
fun InlineTargetText(text: AnnotatedString, targets: InlineTargets, modifier: Modifier = Modifier, style: TextStyle = LocalTextStyle.current) {
    val accent = MaterialTheme.colorScheme.primary
    val ranges = remember(text, targets.names, targets.avoiding) { inlineTargetRanges(text.text, targets.names, targets.avoiding) }
    val shown = remember(text, ranges, accent) { text.withTargets(ranges, SpanStyle(color = accent, textDecoration = TextDecoration.Underline)) }
    var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
    val accessibility = LocalContext.current.getSystemService(AccessibilityManager::class.java)
    val onTap by rememberUpdatedState { position: Offset ->
        val current = layout
        // 배치가 지금 글자의 것일 때만 판정한다(글자가 바뀌는 사이의 범위 밖 첨자 방지).
        // 터치 탐색 중에는 받지 않는다 — 누르기 동작이 없는 줄을 두 번 탭하면 시스템이 줄 위 한 점에 터치를 흉내 내(AOSP
        // `TouchExplorer.onDoubleTap`) 그 자리에 걸린 아무 이름이나 열린다.
        if (current != null && current.layoutInput.text == shown && accessibility?.isTouchExplorationEnabled != true) {
            inlineTargetAt(position, ranges, current::getBoundingBox)?.let(targets.onOpen)
        }
    }
    Text(
        shown,
        modifier
            .pointerInput(Unit) { detectTapGestures { onTap(it) } }
            // 접근성 트리에는 꾸미기 전 글자를 준다 — 밑줄 스팬도 접근성 글자에 실린다(`toAccessibilitySpannableString`).
            .semantics { this[SemanticsProperties.Text] = listOf(text) },
        style = style,
        onTextLayout = { layout = it },
    )
}
