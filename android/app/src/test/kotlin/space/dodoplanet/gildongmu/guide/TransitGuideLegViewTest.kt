package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import org.junit.jupiter.api.extension.RegisterExtension
import space.dodoplanet.gildongmu.MainDispatcherExtension
import space.dodoplanet.gildongmu.guide.TransitGuideHarness.PathReply
import space.dodoplanet.gildongmu.kit.TransitLabel
import space.dodoplanet.gildongmu.kit.TransitPhase
import space.dodoplanet.gildongmu.kit.TransitSignal
import space.dodoplanet.gildongmu.kit.models.TransitLegStop
import space.dodoplanet.gildongmu.kit.models.TransitRoute
import space.dodoplanet.gildongmu.kit.models.TransitRouteLeg
import space.dodoplanet.gildongmu.kit.models.TransitRouteSummary
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
private fun TestScope.settle() { runCurrent(); advanceTimeBy(1); runCurrent() }

/** 톤 뒤로 미룬 도착 문장까지 흘려보낸다. */
@OptIn(ExperimentalCoroutinesApi::class)
private fun TestScope.settleTone() { runCurrent(); advanceTimeBy(3_000); runCurrent() }

private fun leg(from: String, mid: String, to: String, line: String) = TransitRouteLeg(
    mode = "subway", lineName = line, fromName = from, toName = to, stationCount = 2, minutes = 10, serviceWayCode = 2,
    stops = listOf(from, mid, to).mapIndexed { i, n -> TransitLegStop(name = n, lat = 37.5 + i * 0.01, lng = 127.0 + i * 0.01) },
)

private val FIRST = leg("천호", "강동", "여의도", "수도권 5호선")
private val SECOND = leg("여의도", "노량진", "강남", "수도권 9호선")
private fun walk(minutes: Int) = TransitRouteLeg(mode = "walk", minutes = minutes)

private fun route(vararg legs: TransitRouteLeg, key: String = "a93") = TransitRoute(
    summary = TransitRouteSummary(totalMinutes = 40, fare = 1500, transfers = 1, walkMinutes = 8, departName = "천호", arriveName = "강남"),
    legs = legs.toList(), routeKey = key,
)

/** 도보 3분 → 5호선 → 도보 4분 → 9호선 → 도보 5분. */
private fun twoLegs() = route(walk(3), FIRST, walk(4), SECOND, walk(5))

private fun track(code: String, msg: String, vehicleId: String = "v1") =
    """{"mode":"subway","status":"ok","rawCount":1,"items":[{"vehicleId":"$vehicleId","direction":"하행","message":"$msg","remainingStops":null,"destinationName":"방화","express":false,"arrivalCode":"$code"}]}"""

/** A93 모델 계약: 구간을 시작하는 한 길(`startLeg`), 도착 창의 유도와 수명, 창과 통지의 분담, 위치로 본 추정 도착의 배선. */
@OptIn(ExperimentalCoroutinesApi::class)
class TransitGuideLegViewTest {
    private val dispatcher = StandardTestDispatcher()

    @JvmField
    @RegisterExtension
    val main = MainDispatcherExtension(dispatcher)

    private val TransitGuideHarness.state get() = assertNotNull(model.ui.value.state)
    private fun TransitGuideHarness.begin(r: TransitRoute = twoLegs()) = model.start(r, "강남역", null, dest, accessible = false, aboard = null)

    /** 시트가 펼쳐져 있고 화면 읽기가 켜진 채 첫 구간에서 하차역을 선언한다(확정 도착). */
    private fun TestScope.arrive(h: TransitGuideHarness, r: TransitRoute = twoLegs()) {
        h.env.screenReader = true
        h.model.setArrivalPromptHost(ready = true)
        h.begin(r)
        settleTone()
        h.speaker.spoken.clear()
        h.model.declareArrived()
        assertEquals(TransitPhase.arrived, h.state.phase)
        settleTone()
    }

    // ── startLeg ──

    @Test fun `다음 구간을 시작하면 그 구간의 대기다`() = transitTest(dispatcher) { h ->
        h.begin()
        settle()
        assertFalse(h.model.startLeg(1, byUser = true, fresh = null), "말미 도보 인계가 아니다")
        assertEquals(1, h.state.legIndex)
        assertEquals(TransitPhase.waiting, h.state.phase)
        assertEquals(1, h.model.ui.value.userTransitionSeq, "국면이 같아도 사용자 전이다")
    }

    @Test fun `되돌아간 구간은 앞 도보를 지우고 환승 도보로 넘기지 않는다`() = transitTest(dispatcher) { h ->
        h.begin()
        settle()
        h.model.startLeg(1, byUser = true, fresh = null)
        var handed = 0
        h.model.onTransferWalk = { handed += 1 }
        assertFalse(h.model.startLeg(0, byUser = true, fresh = null))
        settle()
        assertEquals(0, h.state.legIndex)
        assertEquals(0, handed)
        val legs = assertNotNull(h.model.ui.value.route).legs
        assertNull(legs[0].walkBeforeMinutes, "이미 걸은 길이다")
        assertFalse(h.model.statusLineText(h.state, legs[0], now = h.model.ui.value.positionClock).contains("도보"))
    }

    @Test fun `같은 구간이나 없는 구간은 시작하지 않는다`() = transitTest(dispatcher) { h ->
        h.begin()
        settle()
        val before = h.state
        assertFalse(h.model.startLeg(0, byUser = true, fresh = null))
        assertFalse(h.model.startLeg(3, byUser = true, fresh = null))
        assertFalse(h.model.startLeg(-1, byUser = true, fresh = null))
        settle()
        assertEquals(before.legIndex, h.state.legIndex)
        assertEquals(before.phaseGen, h.state.phaseGen)
    }

    @Test fun `구간 수를 시작하면 말미 도보 인계가 남고 완료 문장은 없다`() = transitTest(dispatcher) { h ->
        h.begin()
        settleTone()
        h.speaker.spoken.clear()
        assertTrue(h.model.startLeg(2, byUser = true, fresh = null))
        settleTone()
        assertFalse(h.model.ui.value.isTracking)
        assertEquals(5, h.model.ui.value.pendingWalkHandoff?.walkMinutes)
        assertEquals(emptyList(), h.speaker.texts.toList())
    }

    @Test fun `이어질 도보가 없으면 완료 문장으로 끝낸다`() = transitTest(dispatcher) { h ->
        h.begin(route(walk(3), FIRST))
        settleTone()
        h.speaker.spoken.clear()
        assertFalse(h.model.startLeg(1, byUser = true, fresh = null))
        settleTone()
        assertFalse(h.model.ui.value.isTracking)
        assertEquals(listOf(h.catalog.get("transitGuide.done")), h.speaker.texts.toList())
    }

    @Test fun `대기 중 다른 구간을 시작하면 이미 탔어요 단계와 고른 역이 남지 않는다`() = transitTest(dispatcher) { h ->
        h.begin()
        settle()
        h.model.beginAboard()
        h.model.pickAboardStation(1)
        assertEquals(1, h.model.ui.value.boardOverrideIndex)
        h.model.startLeg(1, byUser = true, fresh = null)
        assertNull(h.model.ui.value.aboardStep)
        assertNull(h.model.ui.value.boardOverrideIndex)
        assertNull(h.model.ui.value.aboardDirection)
    }

    // ── 도착 창 ──

    @Test fun `도착하면 창이 서고 화면 읽기가 켜져 있으면 통지하지 않는다`() = transitTest(dispatcher) { h ->
        arrive(h)
        assertTrue(h.model.arrivalPromptPresented)
        assertEquals(emptyList(), h.speaker.texts.toList(), "창이 읽는다")
        val text = assertNotNull(h.model.arrivalPromptText)
        assertEquals("여의도에 도착했습니다.", text.title)
        assertTrue(text.message.startsWith("다음: "), text.message)
        assertTrue(text.message.endsWith(h.catalog.get("transitGuide.arrivalAskNext")), text.message)
    }

    @Test fun `화면 읽기가 꺼져 있으면 창과 함께 종전 통지도 나간다`() = transitTest(dispatcher) { h ->
        h.begin()
        h.model.setArrivalPromptHost(ready = true)
        settleTone()
        h.speaker.spoken.clear()
        h.model.declareArrived()
        settleTone()
        assertTrue(h.model.arrivalPromptPresented)
        assertTrue(h.speaker.texts.single().startsWith(h.catalog.get("transitGuide.arrived")), h.speaker.texts.toString())
    }

    @Test fun `시트가 접혔거나 다른 창이 떠 있으면 창 대신 통지하고 닫히면 창이 선다`() = transitTest(dispatcher) { h ->
        h.env.screenReader = true
        h.begin()
        settleTone()
        h.speaker.spoken.clear()
        h.model.declareArrived()
        settleTone()
        assertFalse(h.model.arrivalPromptPresented, "시트가 창을 세울 수 없다")
        assertEquals(1, h.speaker.texts.size)
        h.model.setArrivalPromptHost(ready = true)
        assertTrue(h.model.arrivalPromptPresented, "기다렸다가 선다")
        h.minimized = true
        assertFalse(h.model.arrivalPromptPresented)
        assertTrue(h.model.ui.value.arrivalPromptDue, "접힌 것은 답이 아니다")
    }

    @Test fun `창은 도착 소리가 끝나야 선다`() = transitTest(dispatcher) { h ->
        h.env.screenReader = true
        h.model.setArrivalPromptHost(ready = true)
        h.begin()
        settleTone()
        h.tones.toneDurationSeconds = 1.0
        h.model.declareArrived()
        settle()
        assertTrue(h.model.ui.value.arrivalPromptDue)
        assertFalse(h.model.arrivalPromptPresented)
        settleTone()
        assertTrue(h.model.arrivalPromptPresented)
    }

    @Test fun `백그라운드에서 도착을 듣지 못했으면 돌아올 때 창이 말하고 창이 못 서면 상태 문장이 말한다`() = transitTest(dispatcher) { h ->
        h.store.putString("backgroundSpeechEnabled", "false")
        for (hostReady in listOf(true, false)) {
            h.env.screenReader = true
            h.model.setArrivalPromptHost(ready = hostReady)
            h.begin()
            settleTone()
            h.env.foreground = false
            h.model.setForeground(false)
            h.model.declareArrived()
            settleTone()
            assertFalse(h.model.arrivalPromptPresented)
            h.speaker.spoken.clear()
            h.env.foreground = true
            h.model.setForeground(true)
            assertEquals(hostReady, h.model.arrivalPromptPresented)
            settleTone()
            assertEquals(!hostReady, h.speaker.texts.any { it.contains(h.catalog.get("transitGuide.stateArrived")) }, "hostReady=$hostReady ${h.speaker.texts}")
            h.model.stop(playStopTone = false)
        }
    }

    @Test fun `답하면 내려가고 구간을 시작해 다시 도착하면 다시 묻는다`() = transitTest(dispatcher) { h ->
        arrive(h)
        h.model.answerArrivalPrompt()
        assertFalse(h.model.arrivalPromptPresented)
        assertFalse(h.model.ui.value.arrivalPromptDue)
        h.model.startLeg(1, byUser = true, fresh = null)
        settleTone()
        h.model.declareArrived()
        settleTone()
        assertTrue(h.model.arrivalPromptPresented)
        assertEquals("강남에 도착했습니다.", h.model.arrivalPromptText?.title)
    }

    @Test fun `억제가 풀릴 때 도착 문장은 창이 말하고 창이 못 서면 되살린다`() = transitTest(dispatcher) { h ->
        for (minimized in listOf(false, true)) {
            h.minimized = minimized
            h.env.screenReader = true
            h.model.setArrivalPromptHost(ready = false)
            h.begin()
            settleTone()
            h.model.outputSuppressed = true
            h.model.declareArrived()
            settleTone()
            h.speaker.spoken.clear()
            h.model.outputSuppressed = false
            settleTone()
            assertEquals(if (minimized) 1 else 0, h.speaker.texts.size, "minimized=$minimized ${h.speaker.texts}")
            h.model.setArrivalPromptHost(ready = true)
            assertEquals(!minimized, h.model.arrivalPromptPresented, "버려진 문장도 창은 세운다")
            h.model.stop(playStopTone = false)
        }
    }

    @Test fun `이어질 안내가 없으면 도착만 말하고 종료를 묻는다`() = transitTest(dispatcher) { h ->
        h.begin(route(walk(3), FIRST))
        h.model.setArrivalPromptHost(ready = true)
        settleTone()
        h.speaker.spoken.clear()
        h.model.declareArrived()
        settleTone()
        assertNull(h.model.afterRide)
        assertEquals(listOf("여의도에 도착했습니다."), h.speaker.texts.toList())
        assertEquals(h.catalog.get("transitGuide.arrivalAskStop"), h.model.arrivalPromptText?.message)
    }

    @Test fun `마지막 승차 뒤 도보와 복합 경로의 다음 단계를 창이 싣는다`() = transitTest(dispatcher) { h ->
        arrive(h, route(walk(3), FIRST, walk(5)))
        assertEquals(TransitGuideModel.AfterRide.walk, h.model.afterRide)
        assertEquals("목적지까지 도보 5분. ${h.catalog.get("transitGuide.arrivalAskNext")}", h.model.arrivalPromptText?.message)
        h.model.stop(playStopTone = false)
        h.model.onJourneyRideCompleted = {}
        h.model.journeyNextStepLine = "3번 출구로 나가 자동차로 8분"
        arrive(h, route(walk(3), FIRST))
        assertEquals(TransitGuideModel.AfterRide.nextStep, h.model.afterRide)
        assertEquals("3번 출구로 나가 자동차로 8분. ${h.catalog.get("transitGuide.arrivalAskNext")}", h.model.arrivalPromptText?.message)
    }

    // ── 위치로 본 추정 도착 ──

    private fun found(station: String, status: String?) =
        """{"status":"found","station":"$station","dataAgeSeconds":10${status?.let { ",\"trainStatus\":\"$it\"" } ?: ""}}"""

    private suspend fun TestScope.ride(h: TransitGuideHarness) {
        h.trackReplies += TransitGuideHarness.okTrack("v1") to 0L
        h.begin()
        settle()
        h.trackReplies += track("0", "진입") to 0L
        h.model.board(h.model.ui.value.waitingLive.single(), TransitLabel("방화행", "To Banghwa"))
        settle()
    }

    @Test fun `열차가 하차역에 온 것으로 보이면 추정 도착이고 사용자 조작이 아니다`() = transitTest(dispatcher) { h ->
        h.model.setArrivalPromptHost(ready = true)
        h.queuePath("/api/transit/position", PathReply(200, found("강동", "1")))
        ride(h)
        assertEquals(TransitPhase.riding, h.state.phase)
        val seq = h.model.ui.value.userTransitionSeq
        h.queuePath("/api/transit/position", PathReply(200, found("여의도", "1")))
        advanceTimeBy(60_000); runCurrent()
        settleTone()
        assertEquals(TransitPhase.arrived, h.state.phase)
        assertFalse(h.state.arrivedCertain)
        assertEquals(seq, h.model.ui.value.userTransitionSeq)
        assertEquals("여의도에 도착한 것 같습니다.", h.model.arrivalPromptText?.title)
        // 추정이 확정으로 바뀌어도 이미 선 창의 글과 답은 그대로다.
        h.model.answerArrivalPrompt()
        h.trackReplies += track("1", "여의도 도착") to 0L
        advanceTimeBy(60_000); runCurrent()
        assertEquals(TransitPhase.arrived, h.state.phase)
        assertTrue(h.state.arrivedCertain)
        assertFalse(h.model.ui.value.arrivalPromptDue, "새 도착이 아니다")
    }

    @Test fun `못 찾은 열차를 위치로 추정 도착했으면 돌아올 때 탑승 변경을 권하지 않는다`() = transitTest(dispatcher) { h ->
        h.store.putString("backgroundSpeechEnabled", "false")
        h.model.setArrivalPromptHost(ready = false)
        h.queuePath("/api/transit/position", PathReply(200, found("강동", "1")))
        ride(h)
        repeat(12) {
            h.queuePath("/api/transit/position", PathReply(200, found("강동", "1")))
            advanceTimeBy(60_000); runCurrent()
        }
        assertEquals(TransitPhase.riding, h.state.phase)
        assertEquals(TransitSignal.neverSeen, h.state.signal)
        h.env.foreground = false
        h.model.setForeground(false)
        h.queuePath("/api/transit/position", PathReply(200, found("여의도", "1")))
        advanceTimeBy(60_000); runCurrent()
        settleTone()
        assertEquals(TransitPhase.arrived, h.state.phase)
        h.speaker.spoken.clear()
        h.env.foreground = true
        h.model.setForeground(true)
        settleTone()
        assertFalse(h.speaker.texts.any { it.contains(h.catalog.get("transitGuide.neverSeen")) }, "${h.speaker.texts}")
        assertTrue(h.speaker.texts.any { it.contains(h.catalog.get("transitGuide.stateArrived")) }, "${h.speaker.texts}")
    }
}
