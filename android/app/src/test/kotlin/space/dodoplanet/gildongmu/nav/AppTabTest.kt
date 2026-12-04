package space.dodoplanet.gildongmu.nav

import kotlin.test.Test
import kotlin.test.assertEquals

/** iOS `AppTab.order(stored:)` 미러(E68 spec 2026-12-05-and-tab-order-design.md §1) — 정식판은 기본 순서 고정, 실험판은 저장값 복구. */
class AppTabTest {
    private val default = listOf(AppTab.chat, AppTab.search, AppTab.directions, AppTab.nearby)

    @Test fun `기본 순서는 채팅-검색-길찾기-내 주변(iOS 정식판과 같다)`() {
        assertEquals(default, AppTab.defaultOrder)
    }

    @Test fun `정식판은 저장값이 있어도 기본 순서`() {
        assertEquals(default, AppTab.order("", experimental = false))
        assertEquals(default, AppTab.order("""["nearby","chat","search","directions"]""", experimental = false))
    }

    @Test fun `실험판 미지정은 기본 순서 — K1 검색 맨 앞은 사라졌다`() {
        assertEquals(default, AppTab.order("", experimental = true))
    }

    @Test fun `실험판 저장값 복구 — 모르는 값·중복은 버리고 빠진 탭은 기본 순서대로 뒤에`() {
        assertEquals(listOf(AppTab.nearby, AppTab.chat, AppTab.search, AppTab.directions), AppTab.order("""["nearby","chat","search","directions"]""", experimental = true))
        assertEquals(listOf(AppTab.directions, AppTab.chat, AppTab.search, AppTab.nearby), AppTab.order("""["directions","map","directions"]""", experimental = true))
        assertEquals(default, AppTab.order("not json", experimental = true))
    }

    @Test fun `저장할 값 — 기본 순서면 빈 문자열, 아니면 JSON 배열이고 복구와 왕복한다`() {
        assertEquals("", AppTab.storedValue(default))
        val custom = listOf(AppTab.search, AppTab.chat, AppTab.directions, AppTab.nearby)
        assertEquals(custom, AppTab.order(AppTab.storedValue(custom), experimental = true))
    }

    @Test fun `rawValue는 이름 그대로(안정 식별자)`() {
        assertEquals(listOf("chat", "search", "directions", "nearby"), AppTab.entries.map { it.rawValue })
    }
}
