package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.advanceUntilIdle
import space.dodoplanet.gildongmu.R
import space.dodoplanet.gildongmu.guide.ui.hereMessageId
import space.dodoplanet.gildongmu.kit.Fixtures
import space.dodoplanet.gildongmu.kit.HttpResponse
import space.dodoplanet.gildongmu.kit.NearbyCoord
import space.dodoplanet.gildongmu.kit.NearbyCoordinateSource
import space.dodoplanet.gildongmu.kit.NearbyLoadPhase
import space.dodoplanet.gildongmu.kit.NearbyLocationError
import space.dodoplanet.gildongmu.kit.NearbyService
import space.dodoplanet.gildongmu.kit.UnavailableHereReason
import space.dodoplanet.gildongmu.kit.queryOf
import space.dodoplanet.gildongmu.kit.stubbedClient
import space.dodoplanet.gildongmu.nearby.SceneLookup
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** 「지금 여기는 어디?」(E75, B16) — 조망 창에 지금 위치 주변을 잇는다. 조회·문장은 여기서, 화면 배선은 소스 가드로 잠근다. */
@OptIn(ExperimentalCoroutinesApi::class)
class GuideHereSurroundingsTest {
    @Test fun `지금 위치로 조회한다 — 좌표 소스가 준 좌표가 요청에 실린다`() = runTest {
        val urls = mutableListOf<String>()
        val lookup = SceneLookup(NearbyCoordinateSource.Current { NearbyCoord(37.5, 127.1) }, this, NearbyService(stubbedClient { urls += it; HttpResponse(502, "{}") }))
        lookup.load(); advanceUntilIdle()
        assertTrue(queryOf(urls.single()).contains("lat=37.5") && queryOf(urls.single()).contains("lng=127.1"), urls.toString())
        assertEquals(R.string.surroundings_error, hereMessageId(lookup.phase.value))
    }

    @Test fun `위치 실패는 서버를 부르지 않고 조회 실패와 다른 문장이다`() = runTest {
        val urls = mutableListOf<String>()
        val lookup = SceneLookup(NearbyCoordinateSource.Current { throw NearbyLocationError.Unavailable }, this, NearbyService(stubbedClient { urls += it; HttpResponse(502, "{}") }))
        lookup.load(); advanceUntilIdle()
        assertTrue(urls.isEmpty())
        assertEquals(R.string.manualLocation_gpsFailed, hereMessageId(lookup.phase.value))
    }

    @Test fun `닫으면 진행 중 조회를 버린다`() = runTest {
        val urls = mutableListOf<String>()
        val lookup = SceneLookup(NearbyCoordinateSource.Current { kotlinx.coroutines.delay(5_000); NearbyCoord(37.5, 127.1) }, this, NearbyService(stubbedClient { urls += it; HttpResponse(502, "{}") }))
        lookup.load(); testScheduler.advanceTimeBy(1_000)
        lookup.cancel(); advanceUntilIdle()
        assertTrue(urls.isEmpty())
        assertFalse(lookup.busy.value)
    }

    @Test fun `결과 문장은 상태마다 다르다 — 조회 중과 장면은 문장이 없다`() {
        assertNull(hereMessageId(NearbyLoadPhase.Idle))
        assertNull(hereMessageId(NearbyLoadPhase.Loading))
        val ids = listOf(
            NearbyLoadPhase.Empty to R.string.surroundings_empty,
            NearbyLoadPhase.FailedServer to R.string.surroundings_error,
            NearbyLoadPhase.FailedLocation to R.string.manualLocation_gpsFailed,
            NearbyLoadPhase.Denied to R.string.android_common_geoDeniedTitle,
            NearbyLoadPhase.ReducedAccuracy to R.string.android_common_geoReducedTitle,
            NearbyLoadPhase.OutOfCoverage to R.string.android_common_outOfCoverage,
            NearbyLoadPhase.UnavailableHere(UnavailableHereReason.seoulOnly) to R.string.android_common_unavailableHere_seoulOnly,
        )
        for ((phase, id) in ids) assertEquals(id, hereMessageId(phase), phase.toString())
    }

    private val pkg = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu")
    private val sheet = pkg.resolve("guide/ui/GuideSheet.kt").readText()
    private val tracking = sheet.substringAfter("private fun TrackingContent(").substringBefore("\n}\n")

    @Test fun `좌표는 실좌표를 새로 잰다 — 수동 위치를 지나지 않는다`() {
        val here = pkg.resolve("guide/GuideSession.kt").readText().substringAfter("fun openHereScene()").substringBefore("\n    }\n")
        assertTrue(here.contains("AppConfig.locationStore.currentCoordinate(force = true)"), here)
        assertFalse(here.contains("effectiveLocation"))
    }

    @Test fun `시트 — 버튼은 모든 모드에서 창을 열고, 목적지 앵커 주변은 없다`() {
        assertTrue(tracking.contains("GuideSession.openHereScene(); page = GuidePage.Overview"))
        assertFalse(tracking.contains("SceneButtonSection("), "주변은 창 하나에만")
        assertFalse(sheet.contains("announceProgress"))
        // 장소 상세는 안내를 덮는 길찾기 진입 없이 열고, 돌아오면 창으로 돌아온다.
        assertTrue(sheet.contains("nav.onOpenPlace(place, false, HERE_RETURN_PREFIX + key, null)"))
        // 도착 화면의 주변 확인은 목적지 앵커 그대로다.
        assertTrue(sheet.contains("SceneButtonSection(GuideSession.sceneLookup(GuideSession.SceneSlot.end, arrival)"))
    }
}
