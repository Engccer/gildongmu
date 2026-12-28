package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.extension.RegisterExtension
import space.dodoplanet.gildongmu.MainDispatcherExtension
import space.dodoplanet.gildongmu.kit.BackgroundSpeech
import space.dodoplanet.gildongmu.kit.BeaconTone
import space.dodoplanet.gildongmu.kit.GuideSegment
import space.dodoplanet.gildongmu.kit.GuideSegmentStep
import space.dodoplanet.gildongmu.kit.JourneyEvent
import space.dodoplanet.gildongmu.kit.JourneyPhase
import space.dodoplanet.gildongmu.kit.JourneyStage
import space.dodoplanet.gildongmu.kit.TransitLabel
import space.dodoplanet.gildongmu.kit.TransitPhase
import space.dodoplanet.gildongmu.kit.models.EgressKind
import space.dodoplanet.gildongmu.kit.models.TransitRoute
import space.dodoplanet.gildongmu.location.LocationPermission
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
private fun TestScope.settle() { runCurrent(); advanceTimeBy(1); runCurrent() }

@OptIn(ExperimentalCoroutinesApi::class)
private fun TestScope.after(ms: Long) { advanceTimeBy(ms); runCurrent() }

/**
 * E97 세션 계약(D2~D5·D7): 도착하면 넘어가고, 고른 구간에서 시작하고, 그 사이 전경 서비스를 놓지 않는다. 두 모델이 한 벌의 포트를 공유하는 앱 조립 모양이다.
 * 계획의 「놓치기 쉬운 입력」 다섯 줄은 이름 앞 번호로 표시한다.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class GuideSegmentsSessionTest {
    private val dispatcher = StandardTestDispatcher()

    @JvmField
    @RegisterExtension
    val main = MainDispatcherExtension(dispatcher)

    private fun joint(relay: Boolean = false, body: suspend TestScope.(J) -> Unit) = runTest(dispatcher) {
        val rig = if (relay) RelayRig() else null
        val w = GuideTestHarness(dispatcher, walkResponder = ::respond, controllerOverride = rig?.controller)
        val t = TransitGuideHarness(dispatcher, shared = w)
        val j = J(w, t, rig)
        w.controller.route = GuideSession::serviceStartFailed
        GuideSession.attachForTest(
            w.model, w.coordinator, t.model, w.speaker, relay = rig?.relay, clockMs = { j.nowMs }, coordinate = { j.coordinateCalls++; j.here },
        )
        GuideSession.isMinimized = false
        t.model.setSheetClearOfModals(true)  // 펼친 시트에 다른 창이 없다
        try { body(j) } finally {
            w.close()
            t.close()
            GuideSession.isMinimized = false
            GuideSession.attachForTest(w.model, w.coordinator)
        }
    }

    private fun J.start(route: TransitRoute = e97TwoRides()) =
        GuideSession.startTransit(TransitStartRequest(route, "가상목적지", null, t.dest, accessible = false))

    private val J.leg: Int? get() = t.model.ui.value.state?.legIndex?.takeIf { t.model.isTracking }
    private val J.transitPhase: TransitPhase? get() = t.model.ui.value.state?.phase

    /** 첫 승차의 대기까지. */
    private fun TestScope.toFirstRide(j: J, route: TransitRoute = e97TwoRides()) {
        j.start(route)
        settle()
        j.w.model.debugArrive()
        settle()
        after(610)
        assertEquals(0, j.leg)
    }

    /** 타고 내릴 역에 닿는다. */
    private fun TestScope.arrive(j: J) {
        j.t.model.boardAlready(express = null)
        settle()
        j.t.model.declareArrived()
        settle()
        assertEquals(TransitPhase.arrived, j.transitPhase)
    }

    // ── 도보 중 목적지 변경 ──

    /** 연결이 끊긴 보통 도보: 목적지를 바꾸고 도착하면 도착 화면이 서고 대중교통이 시작되지 않는다. */
    private fun TestScope.assertPlainWalkAfterDestinationChange(j: J) {
        assertTrue(j.w.model.changeDestination(j.t.dest, "새 목적지", null))
        settle()
        assertNull(GuideSession.trip)
        assertNull(j.w.model.ui.value.prewalkTarget)
        assertTrue(j.w.model.isTracking, "걷던 안내는 그대로다")
        j.w.model.debugArrive()
        settle()
        after(10_000)
        assertNotNull(j.w.model.ui.value.arrivalDest, "보통 도착 화면")
        assertEquals(j.w.catalog.get("guide.arrived"), j.w.model.ui.value.statusText)
        assertFalse(j.t.model.isTracking)
        // 옛 연결로 다시 잇지 않는다(A68).
        GuideSession.restartBeacon()
        settle()
        assertNull(j.w.model.ui.value.prewalkTarget)
    }

    @Test fun `승차 전 도보 중 목적지를 바꾸면 대중교통 연결이 끊기고 보통 도착이 된다`() = joint { j ->
        j.start()
        settle()
        assertNotNull(j.w.model.ui.value.prewalkTarget)
        assertPlainWalkAfterDestinationChange(j)
    }

    @Test fun `승차 전 도보 중 같은 목적지를 다시 고르면 대중교통 연결이 그대로다`() = joint { j ->
        j.start()
        settle()
        val target = assertNotNull(j.w.model.ui.value.prewalkTarget)
        assertTrue(j.w.model.changeDestination(assertNotNull(j.w.model.ui.value.dest), "같은 곳", null))
        settle()
        assertNotNull(GuideSession.trip)
        assertEquals(target, j.w.model.ui.value.prewalkTarget)
        j.w.model.debugArrive()
        settle()
        after(610)
        assertEquals(0, j.leg, "도착하면 첫 승차로 이어진다")
    }

    @Test fun `환승 도보 중 목적지를 바꿔도 연결이 끊기고 보통 도착이 된다`() = joint { j ->
        toFirstRide(j)
        arrive(j)
        after(110)
        after(610)
        assertNotNull(j.w.model.ui.value.prewalkTarget, "환승 도보")
        assertPlainWalkAfterDestinationChange(j)
    }

    // ── 자동 넘김(D4) ──

    @Test fun `도착하면 환승 도보, 다음 승차, 말미 도보까지 저절로 이어지고 안내 중인 구간이 함께 간다`() = joint { j ->
        j.start()
        settle()
        assertEquals(0, GuideSession.guidedIndex)
        j.w.model.debugArrive()
        settle()
        after(610)
        assertEquals(1, GuideSession.guidedIndex)
        arrive(j)
        after(110)
        assertFalse(j.t.model.isTracking)
        assertTrue(GuideSession.isHandingOff)
        after(610)
        assertTrue(j.w.model.isTracking, "환승 도보")
        assertEquals(2, GuideSession.guidedIndex)
        j.w.model.debugArrive()
        settle()
        after(610)
        assertEquals(1, j.leg)
        assertEquals(TransitPhase.waiting, j.transitPhase)
        assertEquals(3, GuideSession.guidedIndex)
        arrive(j)
        after(110)
        after(610)
        assertTrue(j.w.model.isTracking, "말미 도보")
        assertFalse(j.t.model.isTracking)
        assertEquals(4, GuideSession.guidedIndex)
        assertEquals("3", j.w.model.ui.value.exitHoldExit, "마지막 승차에서 바로 이어진 도보는 출구를 싣는다")
        assertEquals(GuideSegmentStep(previous = 3, next = null), GuideSession.segmentStep(null))
    }

    @Test fun `도착 문장은 도착 사실만 말하고 문장이 끝날 때까지 기다렸다가 넘긴다`() = joint { j ->
        toFirstRide(j)
        j.w.speaker.spoken.clear()
        j.w.speaker.isSpeaking = true
        arrive(j)
        assertTrue(j.w.speaker.texts.any { it == "가상환승에 도착했습니다." }, j.w.speaker.texts.toString())
        after(5_000)
        assertEquals(TransitPhase.arrived, j.transitPhase, "말하는 동안 넘기지 않는다")
        j.w.speaker.isSpeaking = false
        after(110)
        assertFalse(j.t.model.isTracking)
    }

    @Test fun `끝 신호가 오지 않으면 8초에 넘긴다`() = joint { j ->
        toFirstRide(j)
        j.w.speaker.isSpeaking = true
        arrive(j)
        after(7_900)
        assertTrue(j.t.model.isTracking)
        after(300)
        assertFalse(j.t.model.isTracking)
    }

    @Test fun `받아쓰기나 검색이 덮고 있으면 닫힐 때까지 넘기지 않는다`() = joint { j ->
        toFirstRide(j)
        val owner = Any()
        GuideSession.setOutputSuppressed(true, owner)
        arrive(j)
        after(30_000)
        assertEquals(TransitPhase.arrived, j.transitPhase)
        GuideSession.setOutputSuppressed(false, owner)
        after(9_000)
        assertFalse(j.t.model.isTracking)
    }

    @Test fun `펼친 시트 위에 다른 창이 있으면 기다리고, 접으면 창을 기다리지 않는다`() = joint { j ->
        toFirstRide(j)
        j.t.model.setSheetClearOfModals(false)
        arrive(j)
        after(30_000)
        assertEquals(TransitPhase.arrived, j.transitPhase)
        GuideSession.isMinimized = true
        after(200)
        assertFalse(j.t.model.isTracking)
    }

    /** 첫 승차에서 내려 새 목적지의 후보까지. */
    private fun TestScope.changeDestOnArrival(j: J) {
        toFirstRide(j)
        arrive(j)
        j.t.queueRoute(found())
        j.t.model.prepareDestinationChange(j.t.dest, "가상새목적지", null)
        settle()
        assertTrue(j.t.model.ui.value.pendingDestChange?.phase is DestChangePhase.Loaded)
        after(30_000)
        assertEquals(TransitPhase.arrived, j.transitPhase, "후보를 고르는 동안 넘어가지 않는다")
        assertNotNull(j.t.model.ui.value.pendingDestChange)
    }

    @Test fun `새 목적지의 후보가 있는 동안 넘기지 않고, 취소하면 넘긴다`() = joint { j ->
        changeDestOnArrival(j)
        j.t.model.cancelDestinationChange()
        after(9_000)
        assertTrue(j.w.model.isTracking, "환승 도보")
        assertEquals(2, GuideSession.guidedIndex)
    }

    @Test fun `새 목적지의 후보를 고르면 걸어 둔 넘김은 버려진다`() = joint { j ->
        changeDestOnArrival(j)
        assertTrue(j.t.model.commitDestinationChange(found()))
        after(30_000)
        assertEquals("가상새목적지", j.t.model.ui.value.destinationLabel)
        assertEquals(0, j.leg)
        assertEquals(TransitPhase.waiting, j.transitPhase)
        assertFalse(GuideSession.isHandingOff)
    }

    @Test fun `접었거나 화면을 껐으면 새 목적지의 후보를 기다리지 않는다`() {
        val leaves = listOf<(J) -> Unit>({ GuideSession.isMinimized = true }, { it.w.env.foreground = false })
        for (leave in leaves) joint { j ->
            changeDestOnArrival(j)
            leave(j)
            after(200)
            assertFalse(j.t.model.isTracking)
        }
    }

    // ── 넘기는 중에 서는 도보의 권한(D5) ──

    private fun J.asked() = listOf(w.perms.locationRequests, w.perms.notificationRequests, w.perms.activityRequests)

    /** 첫 승차 도착에서 환승 도보, 둘째 승차 도착에서 말미 도보로 저절로 넘어갈 때 묻는 횟수. */
    private fun TestScope.askedByAdvances(j: J, foreground: Boolean): List<List<Int>> {
        toFirstRide(j)
        return listOf(2, 4).map { index ->
            j.t.model.boardAlready(express = null)
            settle()
            val before = j.asked()
            j.w.env.foreground = foreground
            j.t.model.declareArrived()
            settle()
            after(110)
            after(610)
            assertEquals(index, GuideSession.guidedIndex)
            assertTrue(j.w.model.isTracking)
            val asked = j.asked().zip(before) { a, b -> a - b }
            j.w.env.foreground = true
            if (index == 2) {
                j.w.model.debugArrive()
                settle()
                after(610)
            }
            asked
        }
    }

    @Test fun `화면을 끈 채 저절로 넘어가는 도보는 권한을 묻지 않고, 이미 허용한 걸음은 센다`() = joint { j ->
        val starts = j.w.steps.starts
        assertEquals(List(2) { listOf(0, 0, 0) }, askedByAdvances(j, foreground = false))
        assertEquals(starts + 3, j.w.steps.starts, "승차 전 도보, 환승 도보, 말미 도보")
    }

    @Test fun `화면을 끈 채 넘어갈 때 걸음 권한이 없으면 묻지도 세지도 않는다`() = joint { j ->
        j.w.perms.activity = false
        assertEquals(List(2) { listOf(0, 0, 0) }, askedByAdvances(j, foreground = false))
        assertEquals(0, j.w.steps.starts)
    }

    @Test fun `전경에서 저절로 넘어가는 도보는 종전대로 묻는다`() = joint { j ->
        assertEquals(List(2) { listOf(0, 1, 1) }, askedByAdvances(j, foreground = true))
    }

    @Test fun `1 도착 문장을 기다리는 사이 직접 다음 구간을 시작하면 한 구간만 넘어간다`() = joint { j ->
        val route = e97Route(
            e97Ride("가상출발", "가상환승", "수도권 5호선"), e97Ride("가상환승", "가상셋", "수도권 9호선"), e97Ride("가상셋", "가상종점", "수도권 2호선"),
        )
        j.start(route)
        settle()
        j.w.speaker.isSpeaking = true
        arrive(j)
        after(3_000)
        GuideSession.startSegment(1)
        settle()
        assertEquals(1, j.leg)
        j.w.speaker.isSpeaking = false
        after(15_000)
        assertEquals(1, j.leg)
        assertEquals(TransitPhase.waiting, j.transitPhase)
    }

    @Test fun `2 환승 도보를 지난 뒤 첫 승차를 다시 시작하면 도착했을 때 환승 도보가 또 이어진다`() = joint { j ->
        toFirstRide(j)
        arrive(j)
        after(110)
        after(610)
        j.w.model.debugArrive()
        settle()
        after(610)
        assertEquals(1, j.leg)
        GuideSession.startSegment(1)
        settle()
        assertEquals(0, j.leg)
        assertEquals(1, GuideSession.guidedIndex)
        assertEquals(5, GuideSession.trip?.segments?.size)
        arrive(j)
        after(110)
        after(610)
        assertTrue(j.w.model.isTracking, "환승 도보가 또 선다")
        assertEquals(2, GuideSession.guidedIndex)
    }

    @Test fun `3 화면을 끄고 백그라운드 음성도 꺼 두었으면 8초를 기다리지 않는다`() = joint { j ->
        toFirstRide(j)
        j.t.store.putString(BackgroundSpeech.storageKey, "false")
        j.t.model.boardAlready(express = null)
        settle()
        j.w.env.foreground = false
        j.w.speaker.spoken.clear()
        j.t.model.declareArrived()
        settle()
        assertEquals(emptyList(), j.w.speaker.texts, "꺼 둔 음성은 나가지 않는다")
        after(300)
        assertFalse(j.t.model.isTracking)
        assertTrue(GuideSession.isHandingOff)
    }

    @Test fun `4 위치 권한이 없으면 보유를 새로 올리지 않고, 말미 도보의 실패 문장을 내고 멈춘다`() = joint(relay = true) { j ->
        val rig = assertNotNull(j.rig)
        j.w.perms.location = LocationPermission.None
        j.w.perms.requestResult = LocationPermission.None
        j.start(e97Route(e97Ride("가상출발", "가상종점", "수도권 5호선"), e97Walk(5)))
        settle()
        assertEquals(0, j.leg)
        arrive(j)
        rig.runPosts()
        assertEquals(emptyList(), rig.launches)
        after(110)
        after(610)
        rig.runPosts()
        assertFalse(j.t.model.isTracking)
        assertFalse(j.w.model.isTracking)
        assertTrue(j.w.speaker.texts.any { it.contains(j.w.catalog.get("beacon.denied")) }, j.w.speaker.texts.toString())
        after(25_000)
        rig.runPosts()
        assertFalse(GuideSession.isOccupied)
        assertFalse(GuideSession.isHandingOff)
        assertEquals(emptyList(), rig.launches)
    }

    @Test fun `5 승차 구간 하나뿐이면 보기 버튼이 없고 도착해도 저절로 끝나지 않는다`() = joint(relay = true) { j ->
        j.start(e97Route(e97Ride("가상출발", "가상종점", "수도권 5호선")))
        settle()
        assertEquals(GuideSegmentStep(null, null), GuideSession.segmentStep(null))
        arrive(j)
        after(30_000)
        assertTrue(j.t.model.isTracking)
        assertEquals(TransitPhase.arrived, j.transitPhase)
        assertFalse(GuideSession.isHandingOff)
    }

    // ── 넘기는 사이의 보유(D5) ──

    @Test fun `구간 사이에 서비스를 내리지도 다시 올리지도 않고, 승차 대기 문장이 끝나면 놓는다`() = joint(relay = true) { j ->
        val rig = assertNotNull(j.rig)
        j.start()
        settle()
        rig.runPosts()
        assertEquals(listOf(1), rig.launches)
        j.w.speaker.isSpeaking = true
        j.w.model.debugArrive()
        settle()
        rig.runPosts()
        assertEquals(0, rig.shutdowns, "도보가 끝난 순간 보유자가 이어받는다")
        assertNotNull(GuideSession.serviceOwner())
        after(3_000)
        rig.runPosts()
        assertFalse(j.t.model.isTracking, "도착 문장이 끝나기 전에 승차 문장을 내면 뒤늦은 도착 문장이 그것을 끊는다")
        assertTrue(GuideSession.isHandingOff)
        assertEquals(0, rig.shutdowns, "도착 문장을 기다리는 동안에도 든다")
        j.w.speaker.isSpeaking = false
        after(110)
        rig.runPosts()
        assertEquals(0, j.leg)
        j.w.speaker.isSpeaking = true
        after(2_000)
        rig.runPosts()
        assertEquals(0, rig.shutdowns, "승차 대기 문장이 나가는 동안 든다")
        j.w.speaker.isSpeaking = false
        after(400)
        rig.runPosts()
        assertEquals(1, rig.shutdowns)
        assertFalse(GuideSession.isHandingOff)
        assertEquals(listOf(1), rig.launches)
    }

    @Test fun `화면을 끈 채 승차에서 환승 도보로 넘어가도 서비스를 새로 시작하지 않는다`() = joint(relay = true) { j ->
        val rig = assertNotNull(j.rig)
        j.t.trackReplies += TransitGuideHarness.okTrack("v1") to 0L
        j.start(e97Route(e97Ride("가상출발", "가상환승", "수도권 5호선"), e97Walk(4), e97Ride("가상환승", "가상종점", "수도권 9호선")))
        settle()
        j.t.model.board(j.t.model.ui.value.waitingLive.single(), null)
        settle()
        j.t.model.confirmBoarded()
        settle()
        rig.runPosts()
        val launched = rig.launches.toList()
        assertEquals(1, launched.size, "승차가 서비스를 쥔다")
        j.w.env.foreground = false
        j.t.model.declareArrived()
        settle()
        rig.runPosts()
        assertEquals(0, rig.shutdowns, "도착 문장을 기다리는 동안에도 든다")
        after(610)
        after(610)
        rig.runPosts()
        assertTrue(j.w.model.isTracking)
        assertEquals(launched, rig.launches)
        assertEquals(0, rig.shutdowns)
        after(400)
        assertFalse(GuideSession.isHandingOff, "도보가 서비스를 쥐면 보유가 끝난다")
        assertEquals(j.w.model.serviceGeneration, rig.relay.current)
    }

    @Test fun `인계 보유 중 알림의 안내 종료는 예약까지 끝낸다`() = joint(relay = true) { j ->
        val rig = assertNotNull(j.rig)
        j.start()
        settle()
        j.w.model.debugArrive()
        settle()
        GuideSession.serviceStopFromNotification(assertNotNull(rig.relay.current))
        after(2_000)
        rig.runPosts()
        assertFalse(j.t.model.isTracking)
        assertFalse(GuideSession.isOccupied)
        assertEquals(1, rig.shutdowns)
    }

    @Test fun `접어 둔 채 넘어가면 접힌 그대로다 - 새 안내는 펼친다`() = joint { j ->
        toFirstRide(j)
        GuideSession.isMinimized = true
        arrive(j)
        after(110)
        after(610)
        assertTrue(j.w.model.isTracking)
        assertTrue(GuideSession.isMinimized)
        j.w.model.stopByUser()
        settle()
        after(2_000)
        GuideSession.startWalk(j.w.request)
        settle()
        assertFalse(GuideSession.isMinimized)
        assertNull(GuideSession.trip, "바깥에서 시작한 안내는 앞 문맥을 쓰지 않는다")
    }

    // ── 구간 시작(D3) ──

    @Test fun `앞 도보를 건너뛰고 승차부터, 다시 앞 도보로 - 정지음도 종료 화면도 없다`() = joint { j ->
        j.start()
        settle()
        assertTrue(j.w.model.isTracking)
        GuideSession.startSegment(1)
        settle()
        assertFalse(j.w.model.isTracking)
        after(610)
        assertEquals(0, j.leg)
        after(5_000)
        assertEquals(0, j.leg, "끊은 도보의 종료 훅이 대중교통을 또 잇지 않는다")
        GuideSession.startSegment(0)
        settle()
        assertFalse(j.t.model.isTracking)
        after(610)
        assertTrue(j.w.model.isTracking)
        assertEquals(0, GuideSession.guidedIndex)
        assertFalse(j.w.tones.played.contains(BeaconTone.stop))
        assertNull(j.w.model.ui.value.arrivalDest)
    }

    @Test fun `말미 도보를 골라 시작하면 출구 대기 없이 지금 위치에서 열고, 거기서 승차로 돌아간다`() = joint { j ->
        toFirstRide(j)
        GuideSession.startSegment(4)
        settle()
        after(610)
        assertTrue(j.w.model.isTracking)
        assertFalse(j.t.model.isTracking)
        assertNull(j.w.model.ui.value.exitHoldExit)
        assertEquals(4, GuideSession.guidedIndex)
        GuideSession.startSegment(3)
        settle()
        after(610)
        assertEquals(1, j.leg)
        assertFalse(j.w.model.isTracking)
    }

    @Test fun `600ms 안에 두 번 고르면 마지막에 고른 구간만 선다`() = joint { j ->
        j.start()
        settle()
        GuideSession.startSegment(1)
        after(200)
        GuideSession.startSegment(3)
        after(3_000)
        assertEquals(1, j.leg)
        assertFalse(j.w.model.isTracking)
    }

    @Test fun `복합 경로 - 뒤 자동차로 건너뛰었다가 승차로 돌아오면 단계와 훅이 다시 선다`() = joint { j ->
        GuideSession.startJourney(plan(taxiIn = true, egress = EgressKind.exit))
        settle()
        assertEquals(0, GuideSession.guidedIndex)
        GuideSession.startSegment(4)
        settle()
        assertEquals(JourneyPhase.Transitioning(JourneyStage.taxiOut), j.phase)
        after(610)
        assertEquals(JourneyPhase.Running(JourneyStage.taxiOut), j.phase)
        assertEquals(GuideSessionKind.car, j.w.model.ui.value.sessionKind)
        GuideSession.startSegment(2)
        settle()
        after(610)
        assertEquals(JourneyPhase.Running(JourneyStage.transit), j.phase)
        assertEquals(0, j.leg)
        arrive(j)
        after(110)
        assertEquals(JourneyPhase.Transitioning(JourneyStage.egress), j.phase, "도착하면 출구 도보로 저절로 간다")
        after(610)
        assertEquals(3, GuideSession.guidedIndex)
        GuideSession.journeyAction(JourneyEvent.UserEnded)
        settle()
        assertFalse(GuideSession.isOccupied)
        assertFalse(GuideSession.isHandingOff)
    }

    @Test fun `복합 경로 - 접근 도보의 도착 문장이 끝난 뒤 승차 단계를 연다`() = joint { j ->
        GuideSession.startJourney(plan(taxiIn = true, egress = EgressKind.exit))
        settle()
        GuideSession.startSegment(1)
        settle()
        after(610)
        assertEquals(JourneyPhase.Running(JourneyStage.access), j.phase)
        j.w.speaker.isSpeaking = true
        j.w.model.debugArrive()
        settle()
        after(3_000)
        assertEquals(JourneyPhase.Transitioning(JourneyStage.transit), j.phase, "말하는 동안 열지 않는다")
        j.w.speaker.isSpeaking = false
        after(110)
        assertEquals(JourneyPhase.Running(JourneyStage.transit), j.phase)
    }

    @Test fun `복합 경로 - 첫 자동차에서 둘째 승차를 고르면 그 승차로 바로 연다`() = joint { j ->
        GuideSession.startJourney(plan(taxiIn = true, egress = EgressKind.exit, transit = e97TwoRides()))
        settle()
        assertEquals(JourneyPhase.Running(JourneyStage.taxiIn), j.phase)
        GuideSession.startSegment(assertNotNull(GuideSession.trip).segments.indexOf(GuideSegment.Ride(1)))
        settle()
        after(3_000)
        assertEquals(JourneyPhase.Running(JourneyStage.transit), j.phase, "끊은 자동차의 끝이 단계를 넘기지 않는다")
        assertEquals(1, j.leg)
        assertFalse(j.w.model.isTracking)
    }

    // ── 다시 길찾기(D7) ──

    @Test fun `한 번도 타지 않은 대기에는 다시 길찾기가 없고, 탄 뒤의 대기에는 마지막으로 탄 구간에서 찾는다`() = joint { j ->
        toFirstRide(j)
        assertFalse(j.t.model.recoveryOffered)
        arrive(j)
        after(110)
        after(610)
        j.w.model.debugArrive()
        settle()
        after(610)
        assertEquals(TransitPhase.waiting, j.transitPhase)
        assertTrue(j.t.model.recoveryOffered)
        assertEquals("수도권 5호선", j.t.model.recoveryLeg?.lineName)
        j.t.model.beginRecovery()
        assertEquals(PendingRecovery.Phase.pickStation, j.t.model.ui.value.pendingRecovery?.phase, "하차 역 지정이 없으면 목적지를 묻지 않는다")
    }

    @Test fun `도착 뒤 다시 길찾기를 누르면 걸어 둔 넘김을 거둔다`() = joint { j ->
        toFirstRide(j)
        j.w.speaker.isSpeaking = true
        arrive(j)
        j.t.model.beginRecovery()
        j.w.speaker.isSpeaking = false
        after(20_000)
        assertEquals(0, j.leg)
        assertNotNull(j.t.model.ui.value.pendingRecovery)
    }

    @Test fun `도착 뒤 다시 길찾기가 곧장 실패해도 결과 줄이 구간 이동에 지워지지 않는다`() = joint { j ->
        val bus = e97Ride("가상출발", "가상환승", "가상1").copy(mode = "bus", serviceWayCode = null)
        j.start(e97Route(bus, e97Ride("가상환승", "가상종점", "수도권 9호선")))
        settle()
        j.t.coordinateFails = true
        arrive(j)
        j.t.model.beginRecovery()
        settle()
        assertEquals(RecoveryOutcome.noLocation, j.t.model.ui.value.recoveryOutcome)
        after(20_000)
        assertEquals(0, j.leg)
        assertEquals(RecoveryOutcome.noLocation, j.t.model.ui.value.recoveryOutcome)
    }

    /** 첫 승차에서 내려 다시 길찾기의 역 질문까지. */
    private fun TestScope.askStationOnArrival(j: J) {
        toFirstRide(j)
        arrive(j)
        j.t.model.beginRecovery()
        settle()
        assertEquals(PendingRecovery.Phase.pickStation, j.t.model.ui.value.pendingRecovery?.phase)
        after(5_000)
        assertEquals(TransitPhase.arrived, j.transitPhase, "질문이 떠 있는 동안에는 넘어가지 않는다")
        assertEquals(0, j.leg)
    }

    @Test fun `도착 화면에서 다시 길찾기를 거두면 자동 넘김을 다시 건다`() = joint { j ->
        askStationOnArrival(j)
        j.t.model.cancelRecovery()
        after(110)
        after(610)
        assertTrue(j.w.model.isTracking, "환승 도보")
        assertEquals(2, GuideSession.guidedIndex)
    }

    @Test fun `목적지 바꾸기나 다른 경로 보기가 질문을 밀어내도 자동 넘김을 다시 건다`() {
        // 목적지 바꾸기는 후보를 거둔 뒤에 넘어간다.
        val pushes = listOf<(J) -> Unit>(
            { it.t.model.prepareDestinationChange(it.t.dest, "가상새목적지", null) },
            { it.t.model.prepareAltRoutes(declaredBoardStop = false) },
        )
        for (push in pushes) joint { j ->
            askStationOnArrival(j)
            push(j)
            assertNull(j.t.model.ui.value.pendingRecovery)
            j.t.model.cancelDestinationChange()
            after(110)
            after(610)
            assertTrue(j.w.model.isTracking)
        }
    }

    @Test fun `질문을 둔 채 시한이 지나면 안내를 멈추었다고 하지 않고 다음 구간으로 간다`() = joint { j ->
        // 확정 도착은 폴이 없어 유휴 정지 판정까지 가지 않는다 — 위치로 본 추정 도착이라야 두 일이 겹칠 수 있다.
        fun train(code: String) =
            """{"mode":"subway","status":"ok","rawCount":1,"items":[{"vehicleId":"v1","direction":"하행","message":"진입","remainingStops":null,"destinationName":"방화","express":false,"arrivalCode":"$code"}]}"""
        fun at(station: String) = TransitGuideHarness.PathReply(200, """{"status":"found","station":"$station","dataAgeSeconds":10,"trainStatus":"1"}""")
        j.t.trackReplies += train("2") to 0L
        toFirstRide(j)
        j.t.queuePath("/api/transit/position", at("가상중간"))
        j.t.trackReplies += train("0") to 0L
        j.t.model.board(j.t.model.ui.value.waitingLive.single(), TransitLabel("방화행", "To Banghwa"))
        settle()
        j.w.speaker.isSpeaking = true
        j.t.queuePath("/api/transit/position", at("가상환승"))
        repeat(60) { if (j.transitPhase == TransitPhase.riding) after(1_000) }
        assertEquals(TransitPhase.arrived, j.transitPhase)
        assertEquals(false, j.t.model.ui.value.state?.arrivedCertain)
        j.t.model.beginRecovery()
        j.w.speaker.isSpeaking = false
        settle()
        assertEquals(PendingRecovery.Phase.pickStation, j.t.model.ui.value.pendingRecovery?.phase)
        j.t.model.ui.value.recoveryWithdrawnSeq.let { before ->
            var waited = 0
            while (j.t.model.ui.value.recoveryWithdrawnSeq == before && waited < 7_200) { after(1_000); waited++ }
            assertEquals(before + 1, j.t.model.ui.value.recoveryWithdrawnSeq)
        }
        after(710)
        assertTrue(j.w.model.isTracking)
        assertFalse(j.w.speaker.texts.any { it == j.t.catalog.get("transitGuide.idlePaused") }, j.w.speaker.texts.toString())
    }

    /** 역 B를 지정한 복합 경로의 승차 중 — 목적지 질문까지. */
    private fun TestScope.askGoal(j: J) {
        GuideSession.startJourney(plan(taxiIn = false, egress = EgressKind.exit))
        settle()
        j.t.model.boardAlready(express = null)
        settle()
        j.t.model.beginRecovery()
        assertEquals(PendingRecovery.Phase.pickGoal, j.t.model.ui.value.pendingRecovery?.phase)
    }

    private fun found() = e97Route(e97Ride("가상중간", "가상도착", "수도권 9호선"), key = "r1")

    @Test fun `하차 역까지 다시 찾으면 복합 경로와 뒤쪽 구간이 남는다`() = joint { j ->
        askGoal(j)
        j.t.queueRoute(found())
        j.t.model.recoverTo(PendingRecovery.Goal.transitEnd)
        assertEquals(PendingRecovery.Phase.pickStation, j.t.model.ui.value.pendingRecovery?.phase)
        j.t.model.recoverFrom(1)
        settle()
        assertEquals("수도권 9호선", j.t.model.currentLeg?.lineName)
        assertEquals(JourneyPhase.Running(JourneyStage.transit), j.phase)
        assertEquals("가상도착역", GuideSession.trip?.transitEnd?.label)
        assertEquals(3, GuideSession.trip?.segments?.size, "승차, 출구 도보, 자동차")
    }

    @Test fun `최종 목적지까지 다시 찾으면 복합 경로를 풀고 목적지가 바뀐다`() = joint { j ->
        askGoal(j)
        j.t.queueRoute(found())
        j.t.model.recoverTo(PendingRecovery.Goal.finalDest)
        j.t.model.recoverFrom(1)
        settle()
        assertNull(j.phase)
        assertTrue(j.t.model.isTracking)
        assertEquals("가상목적지", j.t.model.ui.value.destinationLabel)
        assertEquals("가상목적지", GuideSession.trip?.transitEnd?.label)
        assertEquals(1, GuideSession.trip?.segments?.size)
        val url = j.t.routeCalls.last()
        val dest = assertNotNull(GuideSession.trip).finalDest.dest
        assertTrue(url.contains("${dest.lat}") && url.contains("${dest.lng}"), url)
    }

    @Test fun `경로가 없을 때 걸어가기는 최종 목적지까지 찾던 때만 서고 그리로 걷는다`() = joint { j ->
        askGoal(j)
        j.t.queueRoute(null)
        j.t.model.recoverTo(PendingRecovery.Goal.transitEnd)
        j.t.model.recoverFrom(1)
        settle()
        assertEquals(RecoveryOutcome.noRoute, j.t.model.ui.value.recoveryOutcome)
        assertFalse(j.t.model.recoveryWalkOffered)
        j.t.queueRoute(null)
        j.t.model.beginRecovery()
        j.t.model.recoverTo(PendingRecovery.Goal.finalDest)
        j.t.model.recoverFrom(1)
        settle()
        assertTrue(j.t.model.recoveryWalkOffered)
        GuideSession.acceptWalkHandoff()
        settle()
        after(610)
        assertNull(j.phase)
        assertTrue(j.w.model.isTracking)
        assertEquals("가상목적지", j.w.model.ui.value.destinationLabel)
        assertNull(GuideSession.trip)
    }

    @Test fun `목적지 질문을 거두면 안내가 그대로 이어진다`() = joint { j ->
        askGoal(j)
        j.t.model.cancelRecovery()
        settle()
        assertNull(j.t.model.ui.value.pendingRecovery)
        assertEquals(0, j.leg)
        assertEquals(JourneyPhase.Running(JourneyStage.transit), j.phase)
    }
}
