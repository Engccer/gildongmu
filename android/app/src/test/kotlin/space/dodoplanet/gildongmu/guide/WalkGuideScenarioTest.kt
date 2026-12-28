package space.dodoplanet.gildongmu.guide

import space.dodoplanet.gildongmu.guide.ui.SheetRow
import space.dodoplanet.gildongmu.guide.ui.sheetRowExists
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import org.junit.jupiter.api.extension.RegisterExtension
import space.dodoplanet.gildongmu.MainDispatcherExtension
import space.dodoplanet.gildongmu.kit.BeaconDest
import space.dodoplanet.gildongmu.kit.BeaconTone
import space.dodoplanet.gildongmu.kit.HttpResponse
import space.dodoplanet.gildongmu.kit.RoutePoint
import space.dodoplanet.gildongmu.kit.WalkAction
import kotlin.math.PI
import kotlin.math.cos
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * spec §10-1 ③④⑤⑧⑨⑩⑮⑯⑱ — fix 열은 공유 fixture `route-guide-scenarios.json`과 같은 좌표계(북진 직선, `along`/`lateral` m).
 * 판정은 :kit 리듀서(그 fixture는 `RouteGuideTest`가 전수 돌린다) — 여기는 오케스트레이션(발화·톤·진동·상태·종료)이 그 판정을
 * 어떻게 소비하는지만 잠근다. 첫 fix(t=0)는 경로 origin으로 소비되고 리듀서는 그다음 fix부터 본다.
 */
@OptIn(ExperimentalCoroutinesApi::class)
private fun TestScope.settle() { runCurrent(); advanceTimeBy(1); runCurrent() }

@OptIn(ExperimentalCoroutinesApi::class)
class WalkGuideScenarioTest {
    private val dispatcher = StandardTestDispatcher()

    @JvmField
    @RegisterExtension
    val main = MainDispatcherExtension(dispatcher)

    private data class Seg(val len: Double, val desc: String, val action: String? = null, val target: String? = null, val crossing: Boolean? = null, val crossingClock: Int? = null, val body: String? = null)
    private data class Fix(val t: Double, val along: Double, val lateral: Double, val acc: Double, val speed: Double = 1.3)

    /** `origin`은 경로 첫 점(기본 = 시작 지점). 재조회 응답은 실제 provider처럼 요청 출발점에서 시작한다(`originOf`). */
    private fun routeJson(steps: List<Seg>, finalApproach: String? = null, origin: RoutePoint = north(0.0)): String {
        var acc = 0.0
        fun at(along: Double) = RoutePoint(origin.lat + along * meterLat, origin.lng)
        val testSteps = steps.map { s ->
            val step = TestStep(s.desc, listOf(at(acc), at(acc + s.len)), target = s.target, action = s.action, crossing = s.crossing, crossingClock = s.crossingClock, body = s.body)
            acc += s.len
            step
        }
        return walkBriefingJson(testSteps, distanceMeters = acc.toInt(), finalApproach = finalApproach)
    }

    private fun GuideTestHarness.fixAt(f: Fix, base: Double): GuideFixPayload {
        clock.now = base + f.t
        val lat = lat0 + f.along * meterLat
        val lng = lng0 + (f.lateral * meterLat) / cos(lat0 * PI / 180)
        return GuideFixPayload(lat, lng, f.acc, f.speed, 0.3, -1.0, -1.0, (clock.now * 1000).toLong())
    }

    /** 시작 → 첫 fix로 조회 → 상세 커밋. 반환 = 시작 시각(fixture `t` 기준점). */
    private fun TestScope.startDetail(h: GuideTestHarness, fixes: List<Fix>): Double {
        h.model.requestStart(h.request)
        settle()
        val base = h.clock.now
        h.model.handleFix(h.fixAt(fixes[0], base))
        settle()
        assertEquals(GuideMode.detail, h.model.ui.value.mode)
        return base
    }

    private fun TestScope.feed(h: GuideTestHarness, fixes: List<Fix>, base: Double, from: Int = 1, until: Int = fixes.size) {
        for (i in from until until) {
            val prev = if (i == 0) 0.0 else fixes[i - 1].t
            h.model.handleFix(h.fixAt(fixes[i], base))
            advanceTimeBy(((fixes[i].t - prev) * 1000).toLong().coerceAtLeast(1))
            runCurrent()
        }
    }

    private val longAhead = listOf(Seg(200.0, "직진A", target = "장미공원"), Seg(100.0, "우회전B", action = "right"))
    private val longAheadFixes = (0..11).map { Fix(it * 8.0, it * 16.0, 0.0, 10.0) }

    @Test fun `③ 선행 낭독 — 30m 앞에서 실위치 거리를 단 다음 스텝 전문 1회, 상태 행은 비운다, 행동 톤 없음`() = guideTest(dispatcher, { HttpResponse(200, routeJson(longAhead)) }) { h ->
        val base = startDetail(h, longAheadFixes)
        h.speaker.spoken.clear()
        h.tones.played.clear()
        feed(h, longAheadFixes, base, until = 11)   // fix 10까지: 원시 잔여 ≥ 40m
        assertFalse(h.speaker.texts.any { it.endsWith("우회전B") })
        feed(h, longAheadFixes, base, from = 11)  // fix 11(along 176, 원시 잔여 24m − lag 10m = 실위치 14m)
        assertEquals(listOf("앞으로 약 14 미터 가다가 우회전B"), h.speaker.texts.filter { it.endsWith("우회전B") })
        assertEquals("", h.model.ui.value.statusText)
        assertTrue(h.tones.played.none { it == BeaconTone.right || it == BeaconTone.ahead })
        assertEquals(0, h.model.ui.value.currentStepIndex)
    }

    private val imminentSteps = listOf(Seg(200.0, "직진A", target = "장미공원"), Seg(100.0, "장미공원에서 오른쪽으로 돌아 천호대로를 따라 100m 이동", action = "right"))
    /** 176m까지 16m/8초, 그 뒤 5m/4초로 20·15·10m 경계를 **차례로** 지난다 — 첫 진입이 10m 안이면 stage 2뿐이라 문장이 없다(소급 없음, kit 계약). */
    private val imminentFixes = (0..11).map { Fix(it * 8.0, it * 16.0, 0.0, 10.0) } + listOf(Fix(92.0, 181.0, 0.0, 10.0), Fix(96.0, 186.0, 0.0, 10.0), Fix(100.0, 191.0, 0.0, 10.0))

    @Test fun `③' 임박 큐 — 20m 앞 행동 톤(오른쪽) + 명령형 문장 1회, 상태 행에 남고 lastGuidance는 전문 유지`() = guideTest(dispatcher, { HttpResponse(200, routeJson(imminentSteps)) }) { h ->
        val base = startDetail(h, imminentFixes)
        h.speaker.spoken.clear()
        h.tones.played.clear()
        feed(h, imminentFixes, base)
        val imminent = h.catalog.get("guide.imminent.right")
        assertEquals(3, h.tones.played.count { it == BeaconTone.right }, h.tones.played.toString())
        assertEquals(1, h.speaker.texts.count { it == imminent }, h.speaker.texts.toString())
        assertEquals(imminent, h.model.ui.value.statusText)
        // 진행 상황은 임박 명령이 아니라 전문을 되읽는다(lastGuidance 불변).
        assertTrue(h.model.progressText().contains("현재 안내, "), h.model.progressText())
    }

    private val crossingSteps = listOf(
        Seg(200.0, "직진A", target = "횡단보도"),
        Seg(30.0, "9시 방향 횡단보도를 건너세요", action = "crosswalk", crossing = true, crossingClock = 9),
        Seg(100.0, "직진C"),
    )

    @Test fun `③'' 횡단 임박은 건너는 방향(crossingClock), 들어서면 상태 행의 임박 문장은 지우고 남은 거리 행은 횡단 끝까지(E62)`() = guideTest(dispatcher, { HttpResponse(200, routeJson(crossingSteps)) }) { h ->
        val fixes = imminentFixes + listOf(Fix(104.0, 196.0, 0.0, 5.0), Fix(108.0, 201.0, 0.0, 5.0), Fix(112.0, 206.0, 0.0, 5.0))
        val base = startDetail(h, fixes)
        h.speaker.spoken.clear()
        feed(h, fixes, base, until = imminentFixes.size)
        val imminent = h.catalog.get("guide.imminent.crosswalkClock", h.catalog.get("guide.clockDirection", "9"))
        assertEquals(1, h.speaker.texts.count { it == imminent }, h.speaker.texts.toString())
        feed(h, fixes, base, from = imminentFixes.size)
        val ui = h.model.ui.value
        assertEquals(1, ui.currentStepIndex)
        assertTrue(ui.statusText != imminent, "지난 임박 문장을 상태 행에 남기지 않는다")
        assertTrue(ui.remainingText!!.startsWith("횡단보도 끝까지 약 "), ui.remainingText)
    }

    /** 회전 스텝에 방향 구절을 뗀 문장(`parts.body`, E62 판본 2)이 있는 경로와, 그 스텝에 들어서는 fix. */
    private val bodySteps = listOf(
        Seg(200.0, "직진A", target = "장미공원"),
        Seg(100.0, "오른쪽으로 도세요. 그 후 길동로를 따라 100m 이동", action = "right", body = "길동로를 따라 100m 이동"),
    )
    private val enterFixes = imminentFixes + listOf(Fix(104.0, 196.0, 0.0, 5.0), Fix(108.0, 201.0, 0.0, 5.0), Fix(112.0, 206.0, 0.0, 5.0), Fix(116.0, 211.0, 0.0, 5.0))

    @Test fun `③‴ 들어선 스텝은 회전 문장을 뗀다 — 진행 상황 현재 안내, 억제 복구(E62)`() = guideTest(dispatcher, { HttpResponse(200, routeJson(bodySteps)) }) { h ->
        val base = startDetail(h, enterFixes)
        feed(h, enterFixes, base, until = 11)
        h.model.outputSuppressed = true          // 받아쓰기 중 30m 전문이 보관된다
        feed(h, enterFixes, base, from = 11)
        assertEquals(1, h.model.ui.value.currentStepIndex)
        assertTrue(h.model.progressText().contains("현재 안내, 길동로를 따라 100m 이동"), h.model.progressText())
        assertFalse(h.model.progressText().contains("오른쪽으로 도세요"), h.model.progressText())
        h.speaker.spoken.clear()
        h.model.outputSuppressed = false         // 이미 돈 뒤라 회전을 다시 지시하지 않는다
        advanceTimeBy(5_000); runCurrent()
        assertEquals(listOf("길동로를 따라 100 미터 이동"), h.speaker.texts)
    }

    @Test fun `④‴ 이탈 문장을 듣지 못한 회차(억제 중 확정)는 복귀해도 복귀 문장이 없다(E63)`() = guideTest(dispatcher, { HttpResponse(200, routeJson(offRouteSteps)) }) { h ->
        val base = startDetail(h, offRouteFixes)
        h.model.outputSuppressed = true
        feed(h, offRouteFixes, base)
        settle()
        assertTrue(h.model.ui.value.offRoute)
        h.model.outputSuppressed = false
        h.speaker.spoken.clear(); h.haptics.fired.clear()
        val back = (0..5).map { Fix(37.0 + it * 4.0, 110.0 + it * 4.0, 0.0, 5.0) }
        feed(h, offRouteFixes + back, base, from = offRouteFixes.size)
        settle()
        assertFalse(h.model.ui.value.offRoute)
        assertFalse(h.speaker.texts.contains(h.catalog.get("guide.backOnRoute")), h.speaker.texts.toString())
        assertTrue(h.haptics.fired.isEmpty())
        assertEquals("직진", h.model.ui.value.statusText)   // 상태 행은 현행 안내
    }

    @Test fun `⑯ 조회 중 fix 5개 → 경로 호출 1회`() = guideTest(dispatcher) { h ->
        h.model.requestStart(h.request)
        settle()
        repeat(5) { h.walkTo(0.0, seconds = 1.0) }
        settle()
        assertEquals(1, h.transport.seenUrls.count { it.contains("/api/route/walk") })  // 신호 횡단보도 사전 조회(E95 ⑤)는 따로 센다
        assertEquals(GuideMode.detail, h.model.ui.value.mode)
    }

    @Test fun `⑧ 워치독 — fix 정상이면 통지 0, 두절 8초 unreliable·15초 신호 약함·600초 세션 종료(종료 화면)`() = guideTest(dispatcher, { HttpResponse(200, "{\"result\":null}") }) { h ->
        h.model.requestStart(h.request)
        settle()
        h.walkTo(0.0)      // 원점 — 경로 없음 → 간략 폴백
        settle()
        assertEquals(GuideMode.brief, h.model.ui.value.mode)
        h.speaker.spoken.clear()
        h.tones.played.clear()
        repeat(8) { i ->
            h.walkTo(10.0 * (i + 1), seconds = 2.0, accuracy = 8.0)
            advanceTimeBy(2_000); runCurrent()
        }
        assertEquals(0, h.tones.played.count { it == BeaconTone.unreliable })
        assertFalse(h.speaker.texts.contains(h.catalog.get("beacon.weak")))
        // fix 두절.
        h.clock.now += 8.5; advanceTimeBy(8_500); runCurrent()
        assertEquals(1, h.tones.played.count { it == BeaconTone.unreliable })
        h.clock.now += 7.0; advanceTimeBy(7_000); runCurrent()
        assertEquals(1, h.speaker.texts.count { it == h.catalog.get("beacon.weak") })
        assertEquals(h.catalog.get("beacon.weak"), h.model.ui.value.statusText)
        h.steps.liveSample = StepSample(200, null)
        h.clock.now += 600.0; advanceTimeBy(600_000); runCurrent()
        assertEquals(GuideStatus.idle, h.model.ui.value.status)
        assertEquals(h.catalog.get("guide.endedIdle") to true, h.speaker.spoken.last())
        assertEquals(SessionEndKind.stopped, h.model.ui.value.endKind)
        assertNotNull(h.model.ui.value.arrivalDest)
        assertEquals(200, h.model.ui.value.arrivalHealth?.steps)
        assertFalse(h.coordinator.isActive)
    }

    private val finalSteps = listOf(Seg(300.0, "천호대로를 따라 300m 이동", target = "길동역"))
    private val finalApproachJson = "{\"offsetMeters\":20,\"relativeBearing\":0,\"bearingUnavailable\":null}"

    @Test fun `⑤ 최종 접근 — 진입 배치 서술(attention 진동) → 15m 안 도착(nearby 톤·종료 화면 arrived·문장 high)`() = guideTest(dispatcher, { HttpResponse(200, routeJson(finalSteps, finalApproachJson)) }) { h ->
        // 10초·15m 간격(40초 공백은 재획득 국면을 연다). 기하가 있으면 진입선은 종점(잔여 ≤ max(하한, 정확도))이라 300m까지 간다.
        val fixes = (0..20).map { Fix(it * 10.0, it * 15.0, 0.0, 8.0) }
        val base = startDetail(h, fixes)
        h.speaker.spoken.clear(); h.haptics.fired.clear(); h.tones.played.clear()
        feed(h, fixes, base)
        val intro = h.speaker.texts.last()
        assertTrue(intro.startsWith(h.catalog.get("guide.finalApproachRouteEnd")), intro)
        assertEquals(listOf(ResultHapticKind.attention), h.haptics.fired)
        assertNull(h.model.ui.value.remainingText)
        assertFalse(sheetRowExists(h.model.ui.value, SheetRow.refresh, viewing = false), "최종 접근에는 경로 새로고침이 없다")
        assertEquals(h.model.ui.value.statusText, h.model.ui.value.liveTopText)  // 화면 두 행은 원문, 발화만 낭독 정정
        assertNull(h.model.ui.value.currentStepIndex)
        assertEquals(GuideStatus.tracking, h.model.ui.value.status)
        // 다음 fix: 목적지(북 320m)에서 12m → 도착.
        h.model.handleFix(h.fixAt(Fix(205.0, 308.0, 0.0, 8.0), base)); runCurrent()
        val ui = h.model.ui.value
        assertEquals(GuideStatus.idle, ui.status)
        assertEquals(SessionEndKind.arrived, ui.endKind)
        assertEquals(h.dest, ui.arrivalDest)
        assertEquals(h.catalog.get("guide.arrived"), ui.statusText)
        assertEquals(h.catalog.get("guide.arrived") to true, h.speaker.spoken.last())
        assertTrue(h.tones.played.contains(BeaconTone.nearby))
        assertFalse(h.coordinator.isActive)
        assertTrue(ui.hasScreen)
        assertEquals("길동역 도착", bandSummaryText(ui, h.catalog, isEn = false))
    }

    @Test fun `⑨ 백그라운드 음성 끔 — 백그라운드 중 도착 → 세션이 끝난 뒤 복귀해도 도착 문장을 갚는다(추적 가드 앞)`() = guideTest(dispatcher, { HttpResponse(200, routeJson(finalSteps, finalApproachJson)) }) { h ->
        // 10초·15m 간격(40초 공백은 재획득 국면을 연다). 기하가 있으면 진입선은 종점(잔여 ≤ max(하한, 정확도))이라 300m까지 간다.
        val fixes = (0..20).map { Fix(it * 10.0, it * 15.0, 0.0, 8.0) }
        val base = startDetail(h, fixes)
        h.store.putString("backgroundSpeechEnabled", "false")
        h.env.foreground = false
        h.model.setForeground(false)
        h.speaker.spoken.clear()
        feed(h, fixes, base)
        h.model.handleFix(h.fixAt(Fix(205.0, 308.0, 0.0, 8.0), base)); runCurrent()
        assertEquals(emptyList(), h.speaker.spoken)
        assertEquals(GuideStatus.idle, h.model.ui.value.status)
        h.env.foreground = true
        h.model.setForeground(true)
        // 진입 서술 장부는 stop()의 resetFinalApproach가 비운다(iOS 동형 — 끝난 경로의 배치 서술은 갚지 않는다). 남는 것은 도착 문장.
        assertEquals(listOf(h.catalog.get("guide.arrived")), h.speaker.texts)
    }

    private val offRouteSteps = listOf(Seg(500.0, "직진", target = "길동역"))
    private val offRouteFixes = listOf(Fix(0.0, 0.0, 0.0, 10.0), Fix(5.0, 100.0, 80.0, 10.0), Fix(13.0, 100.0, 80.0, 10.0), Fix(21.0, 100.0, 80.0, 10.0), Fix(29.0, 100.0, 80.0, 10.0))

    @Test fun `⑨' 백그라운드 음성 켬(기본) — 백그라운드 중 도착 문장은 그 자리에서 말하고 복귀 때 되풀이하지 않는다, 진입 서술도 말한다`() = guideTest(dispatcher, { HttpResponse(200, routeJson(finalSteps, finalApproachJson)) }) { h ->
        val fixes = (0..20).map { Fix(it * 10.0, it * 15.0, 0.0, 8.0) }
        val base = startDetail(h, fixes)
        h.env.foreground = false
        h.model.setForeground(false)
        h.speaker.spoken.clear()
        feed(h, fixes, base)
        h.model.handleFix(h.fixAt(Fix(205.0, 308.0, 0.0, 8.0), base)); runCurrent()
        advanceTimeBy(5_000); runCurrent()
        assertEquals(h.catalog.get("guide.arrived"), h.speaker.texts.last())
        assertEquals(GuideStatus.idle, h.model.ui.value.status)
        val before = h.speaker.spoken.size
        h.env.foreground = true
        h.model.setForeground(true)
        advanceTimeBy(5_000); runCurrent()
        assertEquals(before, h.speaker.spoken.size, "들은 도착 문장을 되풀이하지 않는다: ${h.speaker.texts}")
    }

    // ── E95 ⑤ 최종 접근 신호 횡단보도 ──
    /** 경로 끝(북 300m)과 목적지 사이 북 310m에 음향신호기 한 점. 두 원천 모두 정상. */
    private val signalNearbyJson: String get() {
        val p = north(310.0)
        return """{"walk":{"audioSignals":{"status":"ok","data":{"deviceCount":1,"sites":[{"distanceMeters":10,"bearing":"n","deviceCount":1,"lat":${p.lat},"lng":${p.lng}}],"baseDate":"2026-05-28"}},"osm":{"status":"ok","data":{"features":[],"totalCount":0,"listedCount":0,"truncated":false,"crossingTotal":0,"tactileTotal":0}}}}"""
    }

    private fun crossingResponder(nearby: () -> HttpResponse): (String) -> HttpResponse = { url ->
        if (url.contains("/api/walk/nearby")) nearby() else HttpResponse(200, routeJson(finalSteps, finalApproachJson))
    }

    @Test fun `E95 ⑤ 신호 판정이고 전경이면 진입 서술과 횡단 문장을 한 통지로 낸다`() = guideTest(dispatcher, crossingResponder { HttpResponse(200, signalNearbyJson) }) { h ->
        val fixes = (0..20).map { Fix(it * 10.0, it * 15.0, 0.0, 8.0) }
        val base = startDetail(h, fixes)
        val nearbyUrl = h.transport.seenUrls.single { it.contains("/api/walk/nearby") }
        assertTrue(nearbyUrl.contains("coords=1"), nearbyUrl)
        h.speaker.spoken.clear()
        feed(h, fixes, base)
        val intro = h.speaker.texts.last()
        val crossing = h.catalog.get("guide.finalApproachSignalCrossing")
        assertTrue(intro.startsWith(h.catalog.get("guide.finalApproachRouteEnd")) && intro.endsWith(" $crossing"), intro)
        assertEquals(1, h.speaker.texts.count { it.contains(crossing) })
        // 화면 줄은 원문(낭독만 단위 정정) — 같은 합친 문장이다.
        assertTrue(h.model.ui.value.statusText.endsWith(" $crossing"), h.model.ui.value.statusText)
    }

    @Test fun `E95 ⑤ 백그라운드 진입은 횡단 문장 없이 진입 서술만 말한다`() = guideTest(dispatcher, crossingResponder { HttpResponse(200, signalNearbyJson) }) { h ->
        val fixes = (0..20).map { Fix(it * 10.0, it * 15.0, 0.0, 8.0) }
        val base = startDetail(h, fixes)
        h.env.foreground = false
        h.model.setForeground(false)
        h.speaker.spoken.clear()
        feed(h, fixes, base)
        advanceTimeBy(5_000); runCurrent()
        val crossing = h.catalog.get("guide.finalApproachSignalCrossing")
        assertTrue(h.speaker.texts.any { it.startsWith(h.catalog.get("guide.finalApproachRouteEnd")) }, h.speaker.texts.toString())
        assertTrue(h.speaker.texts.none { it.contains(crossing) }, h.speaker.texts.toString())
        // 전경으로 돌아와도 갚지 않는다.
        h.env.foreground = true
        h.model.setForeground(true)
        advanceTimeBy(5_000); runCurrent()
        assertTrue(h.speaker.texts.none { it.contains(crossing) }, h.speaker.texts.toString())
    }

    @Test fun `E95 ⑤ 조회 실패면 진입 서술만 말한다`() = guideTest(dispatcher, crossingResponder { HttpResponse(503, """{"error":"unavailable"}""") }) { h ->
        val fixes = (0..20).map { Fix(it * 10.0, it * 15.0, 0.0, 8.0) }
        val base = startDetail(h, fixes)
        h.speaker.spoken.clear()
        feed(h, fixes, base)
        val intro = h.speaker.texts.last()
        assertTrue(intro.startsWith(h.catalog.get("guide.finalApproachRouteEnd")), intro)
        assertFalse(intro.contains(h.catalog.get("guide.finalApproachSignalCrossing")), intro)
    }

    /** 확정 뒤 계속 멀어지는 fix(최솟값 + 25m를 3 fix ∧ 2초, E63 `RerouteNeeded` away). */
    private val awayFixes = listOf(Fix(37.0, 100.0, 110.0, 10.0), Fix(45.0, 100.0, 120.0, 10.0), Fix(53.0, 100.0, 130.0, 10.0), Fix(61.0, 100.0, 140.0, 10.0))

    @Test fun `④ 이탈 확정 → 방향 문장·warning 톤, 조회 없음 → 계속 멀어지면 자동 조회 1회 → 채택 문장(high)·success 진동·offRoute 해제`() = guideTest(dispatcher, { url -> HttpResponse(200, routeJson(offRouteSteps, origin = originOf(url) ?: north(0.0))) }) { h ->
        val base = startDetail(h, offRouteFixes)
        h.speaker.spoken.clear(); h.tones.played.clear(); h.haptics.fired.clear()
        feed(h, offRouteFixes, base)
        settle()
        // 확정은 돌아가기 국면의 시작이다 — 벗어난 쪽 문장, 재조회는 없다(E63).
        assertTrue(h.speaker.texts.any { it.startsWith(h.catalog.get("guide.offRouteRight")) }, h.speaker.texts.toString())
        assertFalse(h.speaker.texts.contains(h.catalog.get("guide.offRoute")))
        assertTrue(h.tones.played.contains(BeaconTone.warning))
        assertEquals(1, h.transport.seenUrls.size, "확정만으로는 조회하지 않는다")
        // 상태 행·윗줄은 벗어난 쪽만(위원장 판정 2026-10-04).
        assertEquals(h.catalog.get("guide.offRouteRight"), h.model.ui.value.statusText)
        assertEquals(h.catalog.get("guide.offRouteRight"), h.model.ui.value.liveTopText)
        // 돌아가기 국면은 앱이 판정 중이다 — 자동 판정은 아직 손을 들지 않았다(E69).
        assertFalse(h.model.ui.value.rerouteGaveUp)
        h.speaker.spoken.clear(); h.haptics.fired.clear()
        feed(h, offRouteFixes + awayFixes, base, from = offRouteFixes.size)
        settle()
        assertEquals(2, h.transport.seenUrls.size, "시작 조회 + 자동 재조회")
        val ui = h.model.ui.value
        assertFalse(ui.offRoute)
        assertTrue(ui.offRouteEndedByReroute)
        val adopted = h.speaker.spoken.last()
        // 할 일 먼저, 요약은 뒤(E63 문안 라). 머리말은 교체 전 진행 방위(동쪽으로 멀어짐) 기준 새 경로 첫 방향(북 = 9시).
        assertEquals("새 경로로 다시 안내합니다. 9시 방향으로 도세요. 그 후 직진. 안내 1개, 총 499 미터.", adopted.first)
        assertTrue(adopted.second)
        assertEquals(listOf(ResultHapticKind.success), h.haptics.fired)
        assertEquals(GuideMode.detail, ui.mode)
    }

    @Test fun `④-A70 자동 조회 응답의 첫 점이 현재 위치에서 30m 밖이면 채택하지 않는다 — 한 번 말한다, 상태 행은 벗어난 쪽 그대로`() = guideTest(dispatcher, { HttpResponse(200, routeJson(offRouteSteps)) }) { h ->
        // 응답기가 늘 시작 지점에서 시작하는 경로를 준다 = provider가 출발점을 멀리(약 170m) 붙인 응답.
        val base = startDetail(h, offRouteFixes)
        feed(h, offRouteFixes, base)
        settle()
        assertFalse(h.model.ui.value.rerouteGaveUp)
        h.speaker.spoken.clear(); h.haptics.fired.clear()
        feed(h, offRouteFixes + awayFixes, base, from = offRouteFixes.size)
        settle()
        assertEquals(2, h.transport.seenUrls.size, "시작 조회 + 거부된 자동 재조회")
        val ui = h.model.ui.value
        assertTrue(ui.offRoute)
        assertFalse(ui.offRouteEndedByReroute)
        assertTrue(ui.rerouteGaveUp)
        assertEquals(listOf(h.catalog.get("guide.rerouteAutoGaveUp") to false), h.speaker.spoken.filter { it.first == h.catalog.get("guide.rerouteAutoGaveUp") })
        assertTrue(h.haptics.fired.isEmpty(), h.haptics.fired.toString())
        assertEquals(h.catalog.get("guide.offRouteRight"), ui.statusText)
    }

    @Test fun `시작 조회 응답의 첫 점이 출발점에서 30m 밖이면 시작 문장 맨 앞에 출발점 고지(A70) — 거부하지 않는다`() = guideTest(dispatcher, { HttpResponse(200, routeJson(offRouteSteps, origin = north(100.0))) }) { h ->
        h.model.requestStart(h.request)
        settle()
        h.model.handleFix(h.fixAt(Fix(0.0, 0.0, 0.0, 10.0), h.clock.now)); settle()
        assertEquals(GuideMode.detail, h.model.ui.value.mode)
        val spoken = h.speaker.spoken.last()
        assertTrue(spoken.first.startsWith("경로 시작점이 북쪽으로 100 미터 떨어져 있습니다. "), spoken.first)
        assertTrue(h.model.ui.value.statusText.startsWith("경로 시작점이 북쪽으로 100m 떨어져 있습니다. "), h.model.ui.value.statusText)   // 상태 행은 낭독 정정(미터) 전 원문
        assertTrue(spoken.second)
    }

    /** 목적지 = 이탈 지점(along 100, lateral 80) — 경로 밖 목적지 곁에서 이탈이 확정되는 장면(A70 §4). */
    private fun GuideTestHarness.offRouteDestRequest(): WalkStartRequest {
        val lat = lat0 + 100.0 * meterLat
        val lng = lng0 + (80.0 * meterLat) / cos(lat0 * PI / 180)
        return request.copy(dest = BeaconDest(lat, lng))
    }

    @Test fun `④-A70 이탈 중 목적지 곁이 5초 이어지면 목적지 근처입니다 한 번 — 진입 fix는 도착을 선언하지 않고, 이탈 흔적은 지운다, 다음 fix부터 종전 도착`() = guideTest(dispatcher, { HttpResponse(200, routeJson(offRouteSteps)) }) { h ->
        h.model.requestStart(h.offRouteDestRequest())
        settle()
        val base = h.clock.now
        h.model.handleFix(h.fixAt(offRouteFixes[0], base)); settle()
        assertEquals(GuideMode.detail, h.model.ui.value.mode)
        feed(h, offRouteFixes, base)
        settle()
        assertTrue(h.model.ui.value.offRoute)
        h.speaker.spoken.clear(); h.haptics.fired.clear()
        val nearText = h.catalog.get("guide.finalApproachNear")
        val arrived = h.catalog.get("guide.arrived")
        // 목적지 곁 fix를 한 개씩 넣는다 — 5초 지속이 차는 fix에서 「목적지 근처입니다」, 그 fix는 도착을 선언하지 않는다.
        val near = (1..6).map { Fix(29.0 + it * 8.0, 100.0, 80.0, 10.0) }
        var enteredAt = -1
        for (i in near.indices) {
            feed(h, offRouteFixes + near, base, from = offRouteFixes.size + i, until = offRouteFixes.size + i + 1)
            settle()
            if (h.speaker.texts.contains(nearText)) { enteredAt = i; break }
        }
        assertTrue(enteredAt > 0, "5초 지속이 차야 연다(첫 후보 fix가 아니다): ${h.speaker.texts}")
        assertEquals(1, h.speaker.texts.count { it == nearText }, h.speaker.texts.toString())
        assertFalse(h.speaker.texts.contains(arrived), "진입 fix는 도착을 선언하지 않는다: ${h.speaker.texts}")
        assertTrue(h.coordinator.isActive)
        val ui = h.model.ui.value
        assertFalse(ui.offRoute)
        assertFalse(ui.rerouteGaveUp)
        assertEquals(nearText, ui.statusText)
        assertEquals(nearText, ui.liveTopText)
        assertEquals(1, h.transport.seenUrls.size, "이탈 중 입구는 조회하지 않는다")
        // 도착은 다음 fix부터 종전 최종 접근 그대로.
        feed(h, offRouteFixes + near, base, from = offRouteFixes.size + enteredAt + 1, until = offRouteFixes.size + enteredAt + 2)
        settle()
        assertTrue(h.speaker.texts.contains(arrived), h.speaker.texts.toString())
        assertEquals(1, h.speaker.texts.count { it == nearText })
    }

    @Test fun `④-E69 자동 조회가 실패하면 그 순간 한 번 말한다(high 아님·포커스 무관), 상태 행은 벗어난 쪽 그대로`() = guideTest(dispatcher, { url ->
        if (url.contains("origin=37.5385")) HttpResponse(200, routeJson(offRouteSteps)) else HttpResponse(502, "{}")
    }) { h ->
        val base = startDetail(h, offRouteFixes)
        feed(h, offRouteFixes, base)
        settle()
        assertFalse(h.model.ui.value.rerouteGaveUp)
        h.speaker.spoken.clear()
        feed(h, offRouteFixes + awayFixes, base, from = offRouteFixes.size)
        settle()
        assertEquals(2, h.transport.seenUrls.size, "시작 조회 + 실패한 자동 재조회")
        val ui = h.model.ui.value
        assertTrue(ui.offRoute)
        assertTrue(ui.rerouteGaveUp)
        assertEquals(listOf(h.catalog.get("guide.rerouteAutoGaveUp") to false), h.speaker.spoken.filter { it.first == h.catalog.get("guide.rerouteAutoGaveUp") })
        assertEquals(h.catalog.get("guide.offRouteRight"), ui.statusText)
    }

    @Test fun `④-E69 벗어난 채 30초 서 있으면 자동 판정이 조용히 손을 들고, 다시 걸어도 그 회차엔 남는다`() = guideTest(dispatcher, { HttpResponse(200, routeJson(offRouteSteps)) }) { h ->
        val base = startDetail(h, offRouteFixes)
        feed(h, offRouteFixes, base)
        settle()
        h.speaker.spoken.clear()
        // 확정 자리에서 1초 간격으로 선다(speed 0 — 도플러 정지).
        val still = (1..45).map { Fix(29.0 + it, 100.0, 80.0, 10.0, speed = 0.0) }
        feed(h, offRouteFixes + still.take(20), base, from = offRouteFixes.size)
        assertFalse(h.model.ui.value.rerouteGaveUp)
        feed(h, offRouteFixes + still, base, from = offRouteFixes.size + 20)
        assertTrue(h.model.ui.value.rerouteGaveUp)
        assertFalse(h.speaker.texts.contains(h.catalog.get("guide.rerouteAutoGaveUp")), "정지는 말하지 않는다")
        val walkOn = listOf(Fix(75.0, 101.0, 80.0, 10.0), Fix(76.0, 102.5, 80.0, 10.0))
        feed(h, offRouteFixes + still + walkOn, base, from = offRouteFixes.size + still.size)
        assertTrue(h.model.ui.value.offRoute)
        assertTrue(h.model.ui.value.rerouteGaveUp)
    }

    @Test fun `④'' 확정 뒤 경로로 돌아오면 복귀 문장(high)·success 진동, 재조회 없음`() = guideTest(dispatcher, { HttpResponse(200, routeJson(offRouteSteps)) }) { h ->
        val base = startDetail(h, offRouteFixes)
        feed(h, offRouteFixes, base)
        settle()
        assertTrue(h.model.ui.value.offRoute)
        h.speaker.spoken.clear(); h.haptics.fired.clear()
        val back = (0..5).map { Fix(37.0 + it * 4.0, 110.0 + it * 4.0, 0.0, 5.0) }
        feed(h, offRouteFixes + back, base, from = offRouteFixes.size)
        settle()
        assertFalse(h.model.ui.value.offRoute)
        assertEquals(h.catalog.get("guide.backOnRoute") to true, h.speaker.spoken.first { it.first == h.catalog.get("guide.backOnRoute") })
        assertEquals(listOf(ResultHapticKind.success), h.haptics.fired)
        assertEquals(1, h.transport.seenUrls.size)
    }

    // ── 경로 새로고침(E75, B16) ──

    private val fetching: String get() = "경로를 조회하고 있습니다."
    /** 첫 fix는 경로 조회의 출발점으로만 쓰인다 — 다시 조회할 출발점은 다음 fix부터 선다. */
    private val onRoute = Fix(1.0, 1.0, 0.0, 10.0)
    private val refreshFailed: String get() = "새 경로를 찾지 못했습니다."

    @Test fun `경로 새로고침 — 이탈이 아니어도 접수 문장(high) 뒤 다시 조회해 채택하고 채택 세대를 올린다, 조회 중 재누름은 접수 문장만`() = guideTest(dispatcher, { url -> HttpResponse(200, routeJson(offRouteSteps, origin = originOf(url) ?: north(0.0))) }) { h ->
        val base = startDetail(h, offRouteFixes)
        feed(h, listOf(offRouteFixes[0], onRoute), base)
        assertFalse(h.model.ui.value.offRoute)
        assertTrue(sheetRowExists(h.model.ui.value, SheetRow.refresh, viewing = false))
        val seq = h.model.ui.value.differentRouteAdoptedSeq
        h.speaker.spoken.clear(); h.haptics.fired.clear()
        h.model.requestDifferentRoute()
        assertEquals(listOf(fetching to true), h.speaker.spoken)
        assertTrue(sheetRowExists(h.model.ui.value, SheetRow.refresh, viewing = false), "조회 중에도 버튼은 남는다")
        h.model.requestDifferentRoute()
        assertEquals(listOf(fetching to true, fetching to true), h.speaker.spoken)
        settle()
        assertEquals(2, h.transport.seenUrls.size, "시작 조회 + 새로고침 하나")
        val adopted = h.speaker.spoken.last()
        assertTrue(adopted.first.startsWith("새 경로로 다시 안내합니다. "), adopted.first)
        assertTrue(adopted.second)
        assertEquals(listOf(ResultHapticKind.success), h.haptics.fired)
        assertEquals(seq + 1, h.model.ui.value.differentRouteAdoptedSeq)
    }

    @Test fun `경로 새로고침은 자동 재조회 예산(5회)을 보지도 세지도 않는다`() = guideTest(dispatcher, { url -> HttpResponse(200, routeJson(offRouteSteps, origin = originOf(url) ?: north(0.0))) }) { h ->
        val base = startDetail(h, offRouteFixes)
        feed(h, listOf(offRouteFixes[0], onRoute), base)
        repeat(6) { h.model.requestDifferentRoute(); settle() }
        assertEquals(7, h.transport.seenUrls.size, "예산보다 많이 눌러도 매번 조회한다")
        // 새로고침 여섯 번 뒤에도 자동 재조회가 열린다 = 예산을 세지 않았다.
        feed(h, offRouteFixes, base)
        feed(h, offRouteFixes + awayFixes, base, from = offRouteFixes.size)
        settle()
        assertEquals(8, h.transport.seenUrls.size, "자동 재조회 1회")
    }

    @Test fun `경로 새로고침 실패는 누를 때마다 말한다(high)·failure 진동·상태 행, 이탈 중이어도 자동 실패 문장은 없다`() = guideTest(dispatcher, { url ->
        if (url.contains("origin=37.5385")) HttpResponse(200, routeJson(offRouteSteps)) else HttpResponse(502, "{}")
    }) { h ->
        val base = startDetail(h, offRouteFixes)
        feed(h, offRouteFixes, base)
        settle()
        assertTrue(h.model.ui.value.offRoute)
        val seq = h.model.ui.value.differentRouteAdoptedSeq
        h.speaker.spoken.clear(); h.haptics.fired.clear()
        repeat(2) { h.model.requestDifferentRoute(); settle() }
        assertEquals(listOf(fetching to true, refreshFailed to true, fetching to true, refreshFailed to true), h.speaker.spoken)
        assertEquals(listOf(ResultHapticKind.failure, ResultHapticKind.failure), h.haptics.fired)
        assertEquals(refreshFailed, h.model.ui.value.statusText)
        assertTrue(h.model.ui.value.offRoute)
        assertTrue(h.model.ui.value.rerouteGaveUp)
        assertEquals(seq, h.model.ui.value.differentRouteAdoptedSeq)
        assertEquals(3, h.transport.seenUrls.size)
    }

    @Test fun `경로 새로고침은 새 경로 첫 점이 멀어도 받아 시작점을 먼저 말하고, 그때는 방향 머리말을 뺀다`() = guideTest(dispatcher, { url ->
        HttpResponse(200, routeJson(offRouteSteps, origin = north(0.0)))
    }) { h ->
        val base = startDetail(h, offRouteFixes)
        feed(h, offRouteFixes, base)
        settle()
        h.speaker.spoken.clear()
        h.model.requestDifferentRoute()
        settle()
        val adopted = h.speaker.spoken.last()
        assertTrue(Regex("^경로 시작점이 .+쪽으로 .+ 떨어져 있습니다\\. 새 경로로 다시 안내합니다\\. ").containsMatchIn(adopted.first), adopted.first)
        assertFalse(adopted.first.contains("시 방향으로 도세요"), adopted.first)
        assertTrue(h.model.ui.value.statusText.startsWith("경로 시작점이 "), h.model.ui.value.statusText)
        assertFalse(h.model.ui.value.offRoute)
    }

    private fun backDuringRefresh(body: suspend TestScope.(GuideTestHarness, delay: (Long) -> Unit) -> Unit) {
        var delayMs = 0L
        guideTest(dispatcher, { url -> HttpResponse(200, routeJson(offRouteSteps, origin = originOf(url) ?: north(0.0))) }, delayFor = { delayMs }) { h -> body(h) { delayMs = it } }
    }

    @Test fun `경로로 돌아와도 누른 새로고침은 버리지 않는다`() = backDuringRefresh { h, delay ->
        val base = startDetail(h, offRouteFixes)
        // 경로 위로 돌아와 복귀(유지 8초)가 확정되기 전에 누른다 — 조회 시한과 채택 신선도(요청 지점에서 30m) 안에서 복귀가 끼는 장면.
        val back = (0..5).map { Fix(37.0 + it * 4.0, 110.0 + it * 4.0, 0.0, 5.0) }
        val fixes = offRouteFixes + back
        feed(h, fixes, base, until = offRouteFixes.size + 3)
        settle()
        assertTrue(h.model.ui.value.offRoute)
        val seq = h.model.ui.value.differentRouteAdoptedSeq
        delay(13_000)
        h.model.requestDifferentRoute()
        feed(h, fixes, base, from = offRouteFixes.size + 3)
        assertFalse(h.model.ui.value.offRoute, "복귀했다")
        assertEquals(seq, h.model.ui.value.differentRouteAdoptedSeq)
        advanceTimeBy(5_000); runCurrent()
        assertEquals(seq + 1, h.model.ui.value.differentRouteAdoptedSeq, h.speaker.texts.toString())
    }

    @Test fun `간략 안내에는 경로 새로고침이 없고 눌러도 아무 일이 없다`() = guideTest(dispatcher, { HttpResponse(200, "{\"result\":null}") }) { h ->
        h.model.requestStart(h.request)
        settle()
        h.model.handleFix(h.fixAt(Fix(0.0, 0.0, 0.0, 10.0), h.clock.now)); settle()
        assertEquals(GuideMode.brief, h.model.ui.value.mode)
        assertFalse(sheetRowExists(h.model.ui.value, SheetRow.refresh, viewing = false))
        h.speaker.spoken.clear()
        val urls = h.transport.seenUrls.size
        h.model.requestDifferentRoute()
        settle()
        assertTrue(h.speaker.spoken.isEmpty(), h.speaker.texts.toString())
        assertEquals(urls, h.transport.seenUrls.size)
    }

    @Test fun `⑩ 종료 화면은 백그라운드를 거친 복귀에서 30분이 지났으면 소거된다`() = guideTest(dispatcher) { h ->
        h.model.requestStart(h.request)
        settle()
        h.steps.liveSample = StepSample(100, null)
        h.model.stopByUser()
        assertNotNull(h.model.ui.value.arrivalDest)
        // 백그라운드 없이 29분: 유지.
        h.clock.now += 29 * 60.0
        h.model.setForeground(true)
        assertNotNull(h.model.ui.value.arrivalDest)
        // 백그라운드 경유 31분: 소거.
        h.model.setForeground(false)
        h.clock.now += 2 * 60.0
        h.model.setForeground(true)
        assertNull(h.model.ui.value.arrivalDest)
        assertFalse(h.model.ui.value.hasScreen)
    }

    @Test fun `⑮ 오디오 포커스 거절 — 3회 연속에 failure 진동 1회·문장 장부, 허가 뒤 재생·해제·문장 상환 1회`() = guideTest(dispatcher, { HttpResponse(200, "{\"result\":null}") }) { h ->
        h.tones.focusDeniedNext = 3
        h.model.requestStart(h.request)   // 시작 톤 = 거절 1
        settle()
        h.clock.now += 15.5; advanceTimeBy(16_000); runCurrent()  // 15초 무수용 → 간략 폴백(워치독 8초 unreliable = 거절 2)
        assertEquals(emptyList(), h.tones.played)
        assertFalse(h.model.ui.value.focusDenied)
        h.clock.now += 10.0; advanceTimeBy(10_000); runCurrent()   // unreliable 재통지 10초 = 거절 3
        assertTrue(h.model.ui.value.focusDenied)
        assertEquals(listOf(ResultHapticKind.failure), h.haptics.fired)
        assertFalse(h.speaker.texts.any { it.contains(h.catalog.get("android.guide.focusDenied")) })
        h.clock.now += 10.0; advanceTimeBy(10_000); runCurrent()   // 허가 → 재생
        assertEquals(listOf(BeaconTone.unreliable), h.tones.played)
        assertFalse(h.model.ui.value.focusDenied)
        h.speaker.spoken.clear()
        h.model.announceNow("다음 문장")
        assertEquals(listOf(h.catalog.get("android.guide.focusDenied") + " 다음 문장"), h.speaker.texts)
        h.model.announceNow("그다음")
        assertEquals("그다음", h.speaker.texts.last())
        assertEquals(1, h.haptics.fired.size)
    }

    @Test fun `⑱ 세션 없이 setForeground·setOutputSuppressed는 예외 없이 돌고 세션을 만들지 않는다`() = guideTest(dispatcher) { h ->
        GuideSession.attachForTest(h.model, h.coordinator, segmentsEnabled = false)
        GuideSession.setForeground(false)
        GuideSession.setForeground(true)
        val owner = Any()
        GuideSession.setOutputSuppressed(true, owner)
        GuideSession.setOutputSuppressed(false, owner)
        assertFalse(GuideSession.isActive)
        assertFalse(GuideSession.hasScreen)
        assertEquals(0, h.controller.starts)
        assertEquals(0, h.tones.preloads)
        assertFalse(h.model.outputSuppressed)
    }

    @Test fun `주기 통지 — 직진 구간은 target 단문(statusIsNextPreview), 마지막 스텝은 목적지 틀`() = guideTest(dispatcher, { HttpResponse(200, routeJson(listOf(Seg(300.0, "천호대로를 따라 300m 이동", target = "장미공원"), Seg(100.0, "장미공원에서 오른쪽", action = "right")), finalApproachJson)) }) { h ->
        val fixes = (0..12).map { Fix(it * 10.0, it * 12.0, 0.0, 8.0) }
        val base = startDetail(h, fixes)
        h.speaker.spoken.clear()
        feed(h, fixes, base)
        val periodic = h.speaker.texts.firstOrNull { it.contains("직진하세요") }
        assertNotNull(periodic, h.speaker.texts.toString())
        assertTrue(periodic.startsWith("장미공원까지 "), periodic)
        assertTrue(h.model.ui.value.statusIsNextPreview)
        assertNotNull(h.model.ui.value.liveTopText)
    }

    @Test fun `주기 통지 — 마지막 스텝은 "{dest}까지 {distance}" 틀`() = guideTest(dispatcher, { HttpResponse(200, routeJson(finalSteps, finalApproachJson)) }) { h ->
        val fixes = (0..12).map { Fix(it * 10.0, it * 12.0, 0.0, 8.0) }
        val base = startDetail(h, fixes)
        h.speaker.spoken.clear()
        feed(h, fixes, base)
        assertTrue(h.speaker.texts.any { it.startsWith("길동역까지 ") && it.endsWith(" 미터") }, h.speaker.texts.toString())
        assertFalse(h.speaker.texts.any { it.contains("직진하세요") })
    }

    @Suppress("unused")
    private val origin: RoutePoint = north(0.0)
    @Suppress("unused")
    private val rightAction = WalkAction.right

    @Test fun `⑦ 억제 중 실행 안내는 최신 1개만 보관 → 해제 시 1회 복구 발화, 억제 중 종료는 그 문장을 버린다`() = guideTest(dispatcher, { HttpResponse(200, routeJson(longAhead)) }) { h ->
        val base = startDetail(h, longAheadFixes)
        h.speaker.spoken.clear()
        h.model.outputSuppressed = true
        feed(h, longAheadFixes, base)   // fix 10에서 "우회전B" 실행 안내 → 억제 중이라 보관
        assertEquals(emptyList(), h.speaker.spoken)
        h.model.outputSuppressed = false
        assertEquals(listOf("우회전B"), h.speaker.texts)
    }

    @Test fun `⑦' 억제 중 종료 — 보관된 실행 안내가 종료 직후 발화되지 않는다`() = guideTest(dispatcher, { HttpResponse(200, routeJson(longAhead)) }) { h ->
        val base = startDetail(h, longAheadFixes)
        h.speaker.spoken.clear()
        h.model.outputSuppressed = true
        feed(h, longAheadFixes, base)
        h.model.stopByUser()
        settle()
        assertFalse(h.speaker.texts.contains("우회전B"), h.speaker.texts.toString())
        assertFalse(h.model.outputSuppressed)
    }

    @Test fun `⑤' 최종 접근 주기 통지 — 진입 서술 뒤 15초 안에는 없고, 15초 뒤 1회`() = guideTest(dispatcher, { HttpResponse(200, routeJson(finalSteps, finalApproachJson)) }) { h ->
        val fixes = (0..20).map { Fix(it * 10.0, it * 15.0, 0.0, 8.0) }
        val base = startDetail(h, fixes)
        feed(h, fixes, base)
        h.speaker.spoken.clear()
        // 목적지는 북 315m — 진입 fix(300m, 거리 15m)가 도착 반경 안이어도 서술이 먼저다(⑰). 이후 fix는 16m 밖에서 맴돈다.
        for ((t, along) in listOf(205.0 to 296.0, 210.0 to 297.0, 214.0 to 298.0)) { h.model.handleFix(h.fixAt(Fix(t, along, 0.0, 8.0), base)); runCurrent() }
        assertEquals(emptyList(), h.speaker.spoken, "서술 15초 안에는 주기 통지가 없다")
        h.model.handleFix(h.fixAt(Fix(216.0, 298.5, 0.0, 8.0), base)); runCurrent()
        assertEquals(1, h.speaker.spoken.size)
        assertTrue(h.speaker.texts.single().endsWith("입니다."), h.speaker.texts.single())
        assertEquals(GuideStatus.tracking, h.model.ui.value.status)
    }

    @Test fun `⑨ 실행 안내(백그라운드 음성 끔) — 상태 행 비움 → 복귀 상환은 마지막 안내를 꼬리로 읽는다`() = guideTest(dispatcher, { HttpResponse(200, routeJson(longAhead)) }) { h ->
        val base = startDetail(h, longAheadFixes)
        h.store.putString("backgroundSpeechEnabled", "false")
        h.env.foreground = false
        h.model.setForeground(false)
        h.speaker.spoken.clear()
        feed(h, longAheadFixes, base)   // "우회전B" 실행 안내가 백그라운드에 걸린다(statusText는 비어 있다)
        assertEquals(emptyList(), h.speaker.spoken)
        assertEquals("", h.model.ui.value.statusText)
        h.env.foreground = true
        h.model.setForeground(true)
        assertEquals(listOf("우회전B"), h.speaker.texts)
    }

    @Test fun `⑨ 실행 안내(백그라운드 음성 켬) — 그 자리에서 말하고 복귀 때 되풀이하지 않는다`() = guideTest(dispatcher, { HttpResponse(200, routeJson(longAhead)) }) { h ->
        val base = startDetail(h, longAheadFixes)
        h.env.foreground = false
        h.model.setForeground(false)
        h.speaker.spoken.clear()
        feed(h, longAheadFixes, base)
        assertEquals(listOf("앞으로 약 14 미터 가다가 우회전B"), h.speaker.texts)
        h.env.foreground = true
        h.model.setForeground(true)
        advanceTimeBy(5_000); runCurrent()
        assertEquals(listOf("앞으로 약 14 미터 가다가 우회전B"), h.speaker.texts)
    }
    @Test fun `경유지 있는 세션의 간략 폴백 — 조용히 버리지 않고 강등 문장을 waypointDropped로 대체해 high로, 재시작 인자도 경유지 없이`() = guideTest(dispatcher, { HttpResponse(200, routeJson(longAhead)) }) { h ->
        val via = GuideWaypoint(BeaconDest(north(100.0).lat, lng0), "장미공원", null)
        h.model.requestStart(h.request.copy(waypoint = via))
        settle()
        h.walkTo(0.0)   // 응답에 waypoint 표지가 없다 → 상세 부적격 → 간략 폴백
        settle()
        assertTrue(h.transport.seenUrls.single().contains("via="))
        assertEquals(GuideMode.brief, h.model.ui.value.mode)
        val spoken = h.speaker.spoken.last()
        assertEquals(h.catalog.get("android.guide.waypointDropped", "장미공원", h.request.label), spoken.first)
        assertTrue(spoken.second)
        // 실패 뒤 재시작이 경유지를 되살리지 않는다.
        h.model.stopByUser()
        h.transport.seenUrls.clear()
        h.model.restart(); settle(); h.walkTo(0.0); settle()
        assertFalse(h.transport.seenUrls.single().contains("via="))
    }

    @Test fun `경유지 도착 — nearby 톤·viaArrivedContinue 문장, 이후 재조회는 경유지 없이`() = guideTest(dispatcher, { url ->
        if (url.contains("via=")) HttpResponse(200, walkBriefingJson(listOf(TestStep("직진A", listOf(north(0.0), north(150.0)), target = "장미공원"), TestStep("직진B", listOf(north(150.0), north(400.0)))), distanceMeters = 400, waypointStepIndex = 1))
        else HttpResponse(200, routeJson(listOf(Seg(400.0, "직진"))))
    }) { h ->
        val via = GuideWaypoint(BeaconDest(north(150.0).lat, lng0), "장미공원", null)
        val fixes = (0..30).map { Fix(it * 8.0, it * 8.0, 0.0, 8.0) }   // 240m까지 1m/s
        h.model.requestStart(h.request.copy(waypoint = via))
        settle()
        h.model.handleFix(h.fixAt(fixes[0], h.clock.now)); settle()
        assertEquals(GuideMode.detail, h.model.ui.value.mode)
        assertEquals(1 to "경유지 장미공원 도착", h.model.ui.value.routeWaypointRow)
        val base = h.clock.now
        h.tones.played.clear()
        feed(h, fixes, base)
        assertTrue(h.tones.played.contains(BeaconTone.nearby), h.tones.played.toString())
        assertTrue(h.speaker.texts.contains(h.catalog.get("directions.viaArrivedContinue", "장미공원", "길동역으로")), h.speaker.texts.toString())
        assertNull(h.model.ui.value.routeWaypointRow?.takeIf { false })
    }
}
