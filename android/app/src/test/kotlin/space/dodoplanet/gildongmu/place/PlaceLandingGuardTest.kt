package space.dodoplanet.gildongmu.place

import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertTrue

/**
 * A81(2026-12-05 한소네 7 재현): 탭 전환 복원은 상세 본문 스크롤을 중간에 되살리고, 한소네는 화면 위로 잘린 줄에 「다음」으로 닿지 못한다.
 * 제목에 앉히는 진입 착지는 본문을 맨 위로 돌린 뒤 포커스를 준다. 계측 테스트는 이 차이를 잡지 못하므로 순서를 소스로 지킨다.
 */
class PlaceLandingGuardTest {
    @Test fun `제목 착지는 본문을 맨 위로 돌린 뒤 준다`() {
        val code = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu/place/PlaceDetailScreen.kt").readText()
        val entry = code.substringAfter("val key = takeReturnFocus()").substringBefore("fun copy(")
        val top = entry.indexOf("if (target === titleFocus) scroll.scrollTo(0)")
        val focus = entry.indexOf("target.requestFocus()")
        assertTrue(top in 0 until focus, "맨 위로 → 포커스")
        assertTrue(code.contains(".verticalScroll(scroll)"), "착지가 돌리는 스크롤이 본문의 스크롤이다")
    }
}
