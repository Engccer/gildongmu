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

/** A93 모델 계약: 구간을 시작하는 한 길(`startLeg`), 도착 통지와 그 상환, 위치로 본 추정 도착의 배선. */
@OptIn(ExperimentalCoroutinesApi::class)
class TransitGuideLegViewTest {
    private val dispatcher = StandardTestDispatcher()

    @JvmField
    @RegisterExtension
    val main = MainDispatcherExtension(dispatcher)

    private val TransitGuideHarness.state get() = assertNotNull(model.ui.value.state)
    private fun TransitGuideHarness.begin(r: TransitRoute = twoLegs()) = model.start(r, "강남역", null, dest, accessible = false, aboard = null)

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

    // ── 도착 통지 ──

    @Test fun `도착하면 도착 문장만 말하고 누를 버튼과 다음 구간은 말하지 않는다`() = transitTest(dispatcher) { h ->
        h.begin()
        settleTone()
        h.speaker.spoken.clear()
        h.model.declareArrived()
        settleTone()
        assertEquals(listOf("여의도에 도착했습니다."), h.speaker.texts.toList())
    }

    @Test fun `백그라운드에서 도착을 듣지 못했으면 돌아올 때 상태 문장이 말한다`() = transitTest(dispatcher) { h ->
        h.store.putString("backgroundSpeechEnabled", "false")
        h.begin()
        settleTone()
        h.env.foreground = false
        h.model.setForeground(false)
        h.model.declareArrived()
        settleTone()
        h.speaker.spoken.clear()
        h.env.foreground = true
        h.model.setForeground(true)
        settleTone()
        assertTrue(h.speaker.texts.any { it.contains(h.catalog.get("transitGuide.stateArrived")) }, "${h.speaker.texts}")
    }

    @Test fun `억제 중 버린 도착 문장은 억제가 풀릴 때 되살린다`() = transitTest(dispatcher) { h ->
        h.begin()
        settleTone()
        h.model.outputSuppressed = true
        h.model.declareArrived()
        settleTone()
        h.speaker.spoken.clear()
        h.model.outputSuppressed = false
        settleTone()
        assertEquals(listOf("여의도에 도착했습니다."), h.speaker.texts.toList())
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
        assertEquals("여의도에 도착한 것 같습니다.", h.speaker.texts.last())
        h.trackReplies += track("1", "여의도 도착") to 0L
        advanceTimeBy(60_000); runCurrent()
        assertEquals(TransitPhase.arrived, h.state.phase)
        assertTrue(h.state.arrivedCertain)
    }

    @Test fun `못 찾은 열차를 위치로 추정 도착했으면 돌아올 때 탑승 변경을 권하지 않는다`() = transitTest(dispatcher) { h ->
        h.store.putString("backgroundSpeechEnabled", "false")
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
