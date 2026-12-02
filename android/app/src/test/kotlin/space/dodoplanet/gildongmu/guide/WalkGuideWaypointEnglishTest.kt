package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import org.junit.jupiter.api.extension.RegisterExtension
import space.dodoplanet.gildongmu.MainDispatcherExtension
import space.dodoplanet.gildongmu.kit.BeaconDest
import space.dodoplanet.gildongmu.kit.DataLocale
import space.dodoplanet.gildongmu.kit.HttpResponse
import space.dodoplanet.gildongmu.kit.RoutePoint
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
private fun TestScope.settle() { runCurrent(); advanceTimeBy(1); runCurrent() }

private fun pt(r: RoutePoint) = "{\"lat\":${r.lat},\"lng\":${r.lng}}"

private fun carJsonEn(): String {
    val end = north(1000.0)
    return "{\"distanceMeters\":1000,\"durationSeconds\":300,\"taxiFare\":0,\"tollFare\":0,\"guides\":[" +
        "{\"name\":\"A\",\"guidance\":\"Go 1000m\",\"distanceMeters\":1000,\"durationSeconds\":300," +
        "\"pathCoords\":[${pt(north(0.0))},${pt(end)}],\"roadLinks\":[{\"name\":\"Cheonho-daero\",\"distanceMeters\":1000}]}" +
        "],\"provider\":\"tmap\",\"terminalCoord\":${pt(end)}}"
}

/** E94: 도보 경유지는 모든 언어로 열리고(자동차는 ko 전용), 영어에서 통지·화면 이름은 라틴 표기다(iOS `waypointAvailable`·`Waypoint.spokenName`). */
@OptIn(ExperimentalCoroutinesApi::class)
class WalkGuideWaypointEnglishTest {
    private val dispatcher = StandardTestDispatcher()

    @JvmField
    @RegisterExtension
    val main = MainDispatcherExtension(dispatcher)

    private val via = BeaconDest(north(150.0).lat, lng0)

    private fun TestScope.startWalk(h: GuideTestHarness) {
        h.model.requestStart(h.request)
        settle()
        h.model.handleFix(h.fix(0.0)); settle()
        h.clock.now += 1; h.model.handleFix(h.fix(0.0)); settle()
    }

    @Test fun `영어 도보 세션에서 경유지 진입점이 선다`() = guideTest(dispatcher, locale = DataLocale.en) { h ->
        startWalk(h)
        assertTrue(h.model.waypointAvailable())
    }

    @Test fun `영어 자동차 세션에서는 경유지 진입점이 닫힌다`() = guideTest(dispatcher, walkResponder = { HttpResponse(200, carJsonEn()) }, locale = DataLocale.en) { h ->
        h.model.requestStart(CarStartRequest(BeaconDest(north(1000.0).lat, lng0), "길동역", waypoint = null))
        settle()
        h.model.handleFix(h.fix(0.0, speed = 8.0)); settle()
        assertEquals(GuideSessionKind.car, h.model.ui.value.sessionKind)
        assertFalse(h.model.waypointAvailable())
    }

    @Test fun `영어에서 경유지 통지와 화면 이름은 로마자이고 로마자가 없으면 한글 라벨로 물러난다`() = guideTest(dispatcher, locale = DataLocale.en) { h ->
        startWalk(h)
        h.speaker.spoken.clear()
        assertTrue(h.model.setWaypoint(via, "장미공원", "Jangmi Park"))
        assertEquals(h.catalog.get("android.guide.waypointSet", "Jangmi Park"), h.speaker.spoken.first().first)
        assertEquals("Jangmi Park", h.model.ui.value.waypointLabel)
        h.speaker.spoken.clear()
        assertTrue(h.model.setWaypoint(via, "장미공원", "Jangmi Park"))
        assertEquals(h.catalog.get("android.guide.waypointKept", "Jangmi Park"), h.speaker.spoken.first().first)
        h.speaker.spoken.clear()
        h.model.removeWaypoint()
        assertEquals(h.catalog.get("android.guide.waypointRemoved", "Jangmi Park"), h.speaker.spoken.first().first)
        h.model.setWaypoint(via, "장미공원", null)
        assertEquals("장미공원", h.model.ui.value.waypointLabel)
    }

    @Test fun `한국어에서는 로마자가 있어도 한글 라벨을 쓴다`() = guideTest(dispatcher) { h ->
        startWalk(h)
        assertTrue(h.model.setWaypoint(via, "장미공원", "Jangmi Park"))
        assertEquals("장미공원", h.model.ui.value.waypointLabel)
    }
}
