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
        h.model.requestStart(CarStartRequest(BeaconDest(north(1000.0).lat, lng0), "길동역", labelRoman = null, waypoint = null))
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

    // ── 목적지 이름(E94): 안내가 말하는 모든 문장이 영어에서 라틴 표기를 쓴다(iOS `spokenDestinationName`) ──

    private val startRoman = "Seoul City Hall"

    @Test fun `영어에서 시작 통지는 목적지 로마자를 쓰고 한글 원명을 말하지 않는다`() = guideTest(dispatcher, locale = DataLocale.en) { h ->
        h.model.requestStart(h.request.copy(label = "서울시청", labelRoman = startRoman))
        settle()
        h.model.handleFix(h.fix(0.0)); settle()
        h.clock.now += 1; h.model.handleFix(h.fix(0.0)); settle()
        val spoken = h.speaker.spoken.map { it.first }
        assertTrue(spoken.any { it.contains(startRoman) }, spoken.toString())
        assertFalse(spoken.any { it.contains("서울시청") }, spoken.toString())
    }

    @Test fun `한국어에서 시작 통지는 로마자가 있어도 한글 원명이다`() = guideTest(dispatcher) { h ->
        h.model.requestStart(h.request.copy(label = "서울시청", labelRoman = startRoman))
        settle()
        h.model.handleFix(h.fix(0.0)); settle()
        h.clock.now += 1; h.model.handleFix(h.fix(0.0)); settle()
        val spoken = h.speaker.spoken.map { it.first }
        assertTrue(spoken.any { it.contains("서울시청") }, spoken.toString())
        assertFalse(spoken.any { it.contains(startRoman) }, spoken.toString())
    }

    @Test fun `영어에서 목적지 변경 통지는 로마자이고 로마자가 없으면 이름 없는 문구다`() = guideTest(dispatcher, locale = DataLocale.en) { h ->
        startWalk(h)
        val other = BeaconDest(north(600.0).lat, lng0)
        h.speaker.spoken.clear()
        assertTrue(h.model.changeDestination(other, "경복궁", "Gyeongbokgung Palace"))
        assertEquals(h.catalog.get("android.guide.destChanged", "Gyeongbokgung Palace") + " " + h.catalog.get("android.guide.destChangedFetching"), h.speaker.spoken.first().first)
        // 같은 좌표 재선택(재조회 없음)도 같은 판정이고, 라틴 표기가 없으면 한글을 읽지 않고 이름 없는 문구로 간다.
        h.speaker.spoken.clear()
        assertTrue(h.model.changeDestination(other, "경복궁", null))
        assertEquals(h.catalog.get("android.guide.destChangedNoName"), h.speaker.spoken.first().first)
    }

    @Test fun `한국어에서 목적지 변경 통지는 한글 원명이다`() = guideTest(dispatcher) { h ->
        startWalk(h)
        h.speaker.spoken.clear()
        assertTrue(h.model.changeDestination(BeaconDest(north(600.0).lat, lng0), "경복궁", "Gyeongbokgung Palace"))
        assertEquals(h.catalog.get("android.guide.destChanged", "경복궁") + " " + h.catalog.get("android.guide.destChangedFetching"), h.speaker.spoken.first().first)
    }

    @Test fun `목적지 변경 뒤 재시작도 로마자 이름으로 시작 통지를 한다`() = guideTest(dispatcher, locale = DataLocale.en) { h ->
        startWalk(h)
        h.model.changeDestination(BeaconDest(north(600.0).lat, lng0), "경복궁", "Gyeongbokgung Palace")
        h.model.stopByUser()
        h.speaker.spoken.clear()
        h.model.restart(); settle()
        h.model.handleFix(h.fix(0.0)); settle()
        h.clock.now += 1; h.model.handleFix(h.fix(0.0)); settle()
        val spoken = h.speaker.spoken.map { it.first }
        assertTrue(spoken.any { it.contains("Gyeongbokgung Palace") }, spoken.toString())
        assertFalse(spoken.any { it.contains("경복궁") }, spoken.toString())
    }

    @Test fun `영어에서 경유지 도착 뒤 목적지까지 줄은 목적지 로마자다`() = guideTest(dispatcher, { HttpResponse(200, walkBriefingJson(listOf(TestStep("Go", listOf(north(0.0), north(150.0)), target = "Jangmi Park"), TestStep("Go on", listOf(north(150.0), north(400.0)))), distanceMeters = 400, waypointStepIndex = 1)) }, locale = DataLocale.en) { h ->
        h.model.requestStart(h.request.copy(label = "서울역", labelRoman = "Seoul Station", waypoint = GuideWaypoint(via, "장미공원", "Jangmi Park")))
        settle()
        h.model.handleFix(h.fix(0.0)); settle()
        for (m in 1..240) { h.clock.now += 1; h.model.handleFix(h.fix(m.toDouble())); settle() }
        val spoken = h.speaker.spoken.map { it.first }
        assertTrue(spoken.any { it == h.catalog.get("directions.viaArrivedContinue", "Jangmi Park", "Seoul Station") }, spoken.toString())
        assertNoKorean(h, "서울역")
    }

    // ── 나머지 다섯 자리: 간략 전환·주기 안내(도보·자동차)·최종 접근 진입·진행 상황 ──

    private fun assertNoKorean(h: GuideTestHarness, label: String) {
        val spoken = h.speaker.spoken.map { it.first }
        assertFalse(spoken.any { it.contains(label) }, spoken.toString())
    }

    private fun oneStep(finalApproach: String? = null) =
        HttpResponse(200, walkBriefingJson(listOf(TestStep("Go", listOf(north(0.0), north(300.0)), target = "A")), finalApproach = finalApproach))

    @Test fun `영어에서 간략 전환 문장은 목적지 로마자이고 로마자가 없으면 원명이다`() = guideTest(dispatcher, { HttpResponse(200, "{\"result\":null}") }, locale = DataLocale.en) { h ->
        h.model.requestStart(h.request.copy(label = "서울시청", labelRoman = startRoman))
        settle()
        h.walkTo(0.0); settle()
        assertEquals(h.catalog.get("guide.detailUnavailable", startRoman), h.model.ui.value.statusText)
        assertNoKorean(h, "서울시청")
        h.model.stopByUser()
        h.model.requestStart(h.request.copy(label = "서울시청", labelRoman = null))
        settle()
        h.walkTo(0.0); settle()
        assertEquals(h.catalog.get("guide.detailUnavailable", "서울시청"), h.model.ui.value.statusText)
    }

    @Test fun `영어에서 주기 안내·진행 상황·최종 접근 진입은 목적지 로마자다`() =
        guideTest(dispatcher, { oneStep("{\"offsetMeters\":20,\"relativeBearing\":0,\"bearingUnavailable\":null}") }, locale = DataLocale.en) { h ->
            h.model.requestStart(h.request.copy(dest = BeaconDest(north(320.0).lat, lng0), label = "서울시청", labelRoman = startRoman))
            settle()
            h.model.handleFix(h.fix(0.0)); settle()
            for (m in 1..150) { h.clock.now += 1; h.model.handleFix(h.fix(m.toDouble())); settle() }
            val destinationFrame = h.catalog.get("guide.nextDestination", startRoman, "").trim()
            assertTrue(h.speaker.spoken.any { it.first.contains(destinationFrame) }, h.speaker.spoken.toString())
            val progress = h.model.progressText()
            assertTrue(progress.contains(startRoman), progress)
            assertFalse(progress.contains("서울시청"), progress)
            for (m in 151..300) { h.clock.now += 1; h.model.handleFix(h.fix(m.toDouble())); settle() }
            val intro = h.speaker.spoken.map { it.first }.single { it.startsWith(h.catalog.get("guide.finalApproachRouteEnd")) }
            assertTrue(intro.contains(startRoman), intro)
            assertNoKorean(h, "서울시청")
        }

    @Test fun `영어 자동차 주기 안내의 마지막 구간은 목적지 로마자다`() = guideTest(dispatcher, walkResponder = { HttpResponse(200, carJsonEn()) }, locale = DataLocale.en) { h ->
        h.model.requestStart(CarStartRequest(BeaconDest(north(1000.0).lat, lng0), "서울시청", labelRoman = startRoman, waypoint = null))
        settle()
        h.model.handleFix(h.fix(0.0, speed = 8.0)); settle()
        h.speaker.spoken.clear()
        for (m in 1..90) { h.clock.now += 1; h.model.handleFix(h.fix(m * 8.0, speed = 8.0)); settle() }
        assertTrue(h.speaker.spoken.any { it.first.contains(startRoman) }, h.speaker.spoken.toString())
        assertNoKorean(h, "서울시청")
    }
}
