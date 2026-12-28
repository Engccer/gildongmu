package space.dodoplanet.gildongmu.guide

import space.dodoplanet.gildongmu.guide.ui.transitOverviewOffersAlternatives
import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** 여정 중 숨김(B26 단계 3 묶음 B) — 판정은 순수 함수, 배선은 소스 가드. */
class JourneyHiddenItemsTest {
    private val pkg = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu")

    @Test fun `대중교통 다른 경로 보기 - 제안되고 여정 밖일 때만`() {
        assertTrue(transitOverviewOffersAlternatives(alternativesOffered = true, inJourney = false))
        assertFalse(transitOverviewOffersAlternatives(alternativesOffered = true, inJourney = true))
        assertFalse(transitOverviewOffersAlternatives(alternativesOffered = false, inJourney = false))
        assertFalse(transitOverviewOffersAlternatives(alternativesOffered = false, inJourney = true))
    }

    @Test fun `여정 중 숨김 배선 - 대중교통 시트 메뉴와 장소 상세 버튼이 여정 여부를 넘긴다`() {
        val transit = pkg.resolve("guide/ui/TransitGuideSheet.kt").readText()
        assertTrue(transit.contains("guideTitleMenuItems(destinationPhone, inJourney = model.onJourneyStopped != null)"), transit)
        val here = pkg.resolve("guide/ui/GuideHereButtons.kt").readText()
        assertTrue(here.contains("inJourney = GuideSession.journeyUi.value != null"), here)
        val walk = pkg.resolve("guide/WalkGuideModel.kt").readText()
        assertTrue(walk.contains("fun waypointAvailable(): Boolean = isTracking && (sessionKind == GuideSessionKind.walk || dataLocale() == DataLocale.ko) && !inJourney()"), walk)
    }
}
