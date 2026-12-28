package space.dodoplanet.gildongmu.a11y

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.style.TextDecoration
import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** E72 줄 안 이름 누르기(B21 ⑨) — 범위 환산·누른 자리 판정과, 줄을 조각내지 않는 구현인지의 소스 가드. */
class InlineTargetsTest {
    private val pkg = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu")

    /** 주석 줄을 뺀 소스. */
    private fun code(path: String): String =
        pkg.resolve(path).readLines().filterNot { it.trimStart().let { l -> l.startsWith("//") || l.startsWith("*") || l.startsWith("/*") } }.joinToString("\n")

    @Test fun `문자 단위 범위를 UTF-16 범위로 옮긴다`() {
        val text = "\uD83D\uDE00 신림선, 신림 승차"
        val ranges = inlineTargetRanges(text, names = listOf("신림"), avoiding = listOf("신림선"))
        assertEquals(listOf(InlineTargetRange(8..9, 0)), ranges)
        assertEquals("신림", text.substring(ranges.single().range))
    }

    @Test fun `이름 구간에만 스팬을 더하고 링크 주석은 만들지 않는다`() {
        val style = SpanStyle(textDecoration = TextDecoration.Underline)
        val out = AnnotatedString("천호 승차").withTargets(listOf(InlineTargetRange(0..1, 0)), style)
        assertEquals("천호 승차", out.text)
        assertEquals(listOf(AnnotatedString.Range(style, 0, 2)), out.spanStyles)
        assertFalse(out.hasLinkAnnotations(0, out.length))
    }

    /** 글자 하나가 10×20인 줄, 다섯 글자마다 줄바꿈. */
    private val box = { i: Int -> Rect(Offset((i % 5) * 10f, (i / 5) * 20f), androidx.compose.ui.geometry.Size(10f, 20f)) }

    @Test fun `글자 상자 안을 눌렀을 때만 그 이름이다`() {
        val ranges = listOf(InlineTargetRange(0..1, 1), InlineTargetRange(4..5, 0)) // 둘째 이름은 줄바꿈에 걸쳐 있다
        assertEquals(1, inlineTargetAt(Offset(19f, 10f), ranges, box)) // 마지막 글자의 오른쪽 절반도 이름이다
        assertEquals(0, inlineTargetAt(Offset(45f, 10f), ranges, box))
        assertEquals(0, inlineTargetAt(Offset(5f, 30f), ranges, box))
        assertNull(inlineTargetAt(Offset(25f, 10f), ranges, box), "이름 사이 글자")
        assertNull(inlineTargetAt(Offset(80f, 10f), ranges, box), "줄 끝 빈자리")
        assertNull(inlineTargetAt(Offset(25f, 30f), ranges, box), "줄바꿈에 걸친 이름의 둘레 사각형 안이지만 글자 밖")
    }

    /** Compose는 링크마다 누를 수 있고 포커스를 받는 자식 노드를 만든다 — 한 줄이 여러 접근성 객체로 갈린다. */
    @Test fun `앱은 줄을 쪼개는 링크 주석을 쓰지 않는다`() {
        val link = Regex("""LinkAnnotation|UrlAnnotation|\bwithLink\(|\baddLink\(""")
        val files = pkg.walkTopDown().filter { it.isFile && it.extension == "kt" }.map { it.relativeTo(pkg).path }.toList()
        assertTrue(files.size > 50)
        assertEquals(emptyList(), files.filter { link.containsMatchIn(code(it)) })
    }

    @Test fun `누르기 판정은 시맨틱과 포커스를 더하지 않고 꾸미기 전 글자를 낭독에 준다`() {
        val body = code("a11y/InlineTargets.kt").substringAfter("fun InlineTargetText(").substringBefore("\n}\n")
        assertFalse(Regex("""\.(clickable|combinedClickable|focusable|clearAndSetSemantics)\b""").containsMatchIn(body))
        assertTrue(body.contains(".semantics { this[SemanticsProperties.Text] = listOf(text) }"))
        assertTrue(body.contains("isTouchExplorationEnabled != true"))
    }

    /** 작업 메뉴와 같은 대상 목록·같은 여는 동작이라 순번이 어긋나지 않는다. */
    @Test fun `세 화면이 작업 메뉴와 같은 목록에서 이름을 건다`() {
        assertTrue(code("directions/BriefingStations.kt").contains("InlineTargets(actions.map { it.name }, avoiding) { open(actions[it]) }"))
        assertTrue(code("directions/RouteRows.kt").contains("if (row is TransitBriefingRow.Alight) emptyList() else listOfNotNull(leg.lineName, leg.lineNameEn)"))
        assertTrue(code("chat/ChatRenders.kt").contains("InlineTargets(mentions.map { it.name }) { onOpenPlace(mentions[it], key) }"))
        assertTrue(code("nearby/NearbyKindScreen.kt").contains("InlineTargets(targets.map { it.name }, targets.mapNotNull { it.lineHint }) { open(targets[it]) }"))
    }
}
