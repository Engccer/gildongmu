package space.dodoplanet.gildongmu.guide

import kotlinx.coroutines.delay
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import space.dodoplanet.gildongmu.directions.Strings
import space.dodoplanet.gildongmu.guide.ui.TransitPhaseButton
import space.dodoplanet.gildongmu.guide.ui.TransitPhaseKey
import space.dodoplanet.gildongmu.guide.ui.TransitSheetControl
import space.dodoplanet.gildongmu.guide.ui.TransitSheetLanding
import space.dodoplanet.gildongmu.guide.ui.transitControlExists
import space.dodoplanet.gildongmu.guide.ui.transitLandingFallbackText
import space.dodoplanet.gildongmu.guide.ui.transitPhaseTransitionLanding
import space.dodoplanet.gildongmu.guide.ui.transitTransitionExpectsPlacement
import space.dodoplanet.gildongmu.kit.BeaconDest
import space.dodoplanet.gildongmu.kit.Fixtures
import space.dodoplanet.gildongmu.kit.TransitPhase
import space.dodoplanet.gildongmu.kit.TransitSignal
import space.dodoplanet.gildongmu.kit.TransitViewed
import space.dodoplanet.gildongmu.kit.buildTransitGuideRoute
import space.dodoplanet.gildongmu.kit.initTransitGuide
import space.dodoplanet.gildongmu.kit.models.TransitRoute
import space.dodoplanet.gildongmu.kit.models.TransitRouteLeg
import space.dodoplanet.gildongmu.kit.models.TransitRouteSummary
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * 대중교통 시트 착지(M5 단계 5-A, iOS `TransitTrackingSheet` E38·A47·E57) — 착지 상태 머신은 가상 시계로, 전이 판정·렌더 조건·폴백 문장·시트 선택은 순수 함수로.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class TransitSheetLandingTest {
    private class H(val scope: TestScope) {
        var settled = true
        var foreground = true
        var tracking = true
        var pageOpen = false
        var viewing = false
        var present = TransitSheetControl.entries.toSet()
        var focusOk = true
        var fallback = "상태 문장"
        val focused = mutableListOf<TransitSheetControl>()
        val revealed = mutableListOf<TransitSheetControl>()
        val announced = mutableListOf<String>()
        var windowReturnMs = 0L
        val clearedAt = mutableListOf<Long>()
        var rereads = false
        var holds: TransitSheetControl? = null
        val focusedAt = mutableListOf<Long>()
        val logs = mutableListOf<String>()
        val landing = TransitSheetLanding(
            scope = scope,
            clock = { scope.testScheduler.currentTime / 1000.0 },
            announcementsSettled = { settled },
            isForeground = { foreground },
            isTracking = { tracking },
            pageOpen = { pageOpen },
            viewing = { viewing },
            rereadsLegLine = { rereads },
            exists = { it in present },
            reveal = { revealed += it },
            focus = { c -> if (focusOk) { focused += c; focusedAt += scope.testScheduler.currentTime; true } else false },
            holdsFocus = { it == holds },
            awaitWindowReturn = { delay(windowReturnMs) },
            clearFocus = { clearedAt += scope.testScheduler.currentTime },
            fallbackText = { fallback },
            announceFallback = { announced += it },
            log = { logs += it },
        )
        val last: String get() = logs.last()
    }

    @Test fun `진입 — 안내 문장이 끝난 뒤 상태 문장 행에 앉고, 대입 전에 화면 안으로 들인다`() = runTest {
        val h = H(this)
        h.settled = false
        h.landing.land(TransitSheetControl.status, "open", expectsSystemPlacement = true)
        advanceTimeBy(3_000); runCurrent()
        assertEquals(emptyList(), h.focused, "시작 문장이 말하는 동안 앉지 않는다")
        h.settled = true
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.status), h.focused)
        assertEquals(listOf(TransitSheetControl.status), h.revealed)
        assertEquals(TransitSheetControl.status.tag, h.landing.cursorTag)
        assertTrue(h.last.contains("target=status landed=true") && h.last.contains("note=open"), h.last)
    }

    @Test fun `대기 중 사용자가 커서를 옮기면 앉지 않는다 — 시스템 배치를 기대한 요청의 첫 이동은 제외`() = runTest {
        val h = H(this)
        h.settled = false
        h.landing.land(TransitSheetControl.status, "open", expectsSystemPlacement = true)
        advanceTimeBy(500); runCurrent()
        h.landing.onA11yFocus("guide-title")        // 시트 표시의 시스템 배치
        h.settled = true
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.status), h.focused)

        h.settled = false
        h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = false)
        advanceTimeBy(500); runCurrent()
        h.landing.onA11yFocus("transit-via")        // 사용자 이동
        h.settled = true
        advanceUntilIdle()
        assertEquals(1, h.focused.size)
        assertTrue(h.last.contains("reason=userMoved"), h.last)
    }

    @Test fun `시스템 배치를 기다리던 요청을 대신하는 새 요청은 그 기대를 물려받아 첫 이동을 사용자 이동으로 세지 않는다`() = runTest {
        val h = H(this)
        h.settled = false
        h.landing.land(TransitSheetControl.status, "overviewClose", expectsSystemPlacement = true)
        advanceTimeBy(500); runCurrent()
        assertTrue(h.landing.awaitingSystemPlacement, "첫 이동 전에는 시스템 배치를 기다린다")
        val inherits = h.landing.awaitingSystemPlacement
        h.landing.cancel()
        h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = inherits)
        advanceTimeBy(100); runCurrent()
        h.landing.onA11yFocus("guide-title")        // 페이지 교체의 시스템 배치
        h.settled = true
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.status), h.focused)
        assertFalse(h.logs.any { it.contains("reason=userMoved") }, h.logs.toString())
    }

    @Test fun `누른 버튼이 사라지는 전이(사용자·국면 버튼 소실)는 시스템의 첫 커서 이동을 세지 않고 상태 문장에 앉는다`() = runTest {
        // 한소네 실측: 「이미 탔어요」 열차 선택 → 탑승 중. 버튼이 사라진 47ms 뒤 커서가 아래 헤딩으로 옮겨졌고, 종전 착지는 이를 사용자 이동으로 보고 포기했다.
        assertTrue(transitTransitionExpectsPlacement(byUser = true, lostFocus = false, inherited = false))
        assertTrue(transitTransitionExpectsPlacement(byUser = false, lostFocus = true, inherited = false))
        assertTrue(transitTransitionExpectsPlacement(byUser = false, lostFocus = false, inherited = true))
        assertFalse(transitTransitionExpectsPlacement(byUser = false, lostFocus = false, inherited = false), "관측 전이는 커서를 건드리지 않았다 — 첫 이동이 곧 사용자 이동")
        val h = H(this)
        h.settled = false
        h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = transitTransitionExpectsPlacement(byUser = true, lostFocus = false, inherited = false))
        advanceTimeBy(47); runCurrent()
        h.landing.onA11yFocus(null)                 // 사라진 버튼 대신 시스템이 고른 노드
        advanceTimeBy(35); runCurrent()
        h.landing.onA11yFocus(null)                 // 같은 배치의 두 번째 이벤트(한소네 실측 82ms)
        h.settled = true
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.status), h.focused)
        assertFalse(h.logs.any { it.contains("reason=userMoved") }, h.logs.toString())
        assertTrue(Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu/guide/ui/TransitGuideSheet.kt").readText()
            .contains("landing.landTransition(old, new, ui.segmentsEnabled, lostRow,"), "시트의 전이 착지가 이 판정을 지난다")
    }

    // ── 자동 넘김이 끊은 도착 착지(E97) ──

    private val riding = TransitPhaseKey(TransitPhase.riding, 3)
    private val arrived = TransitPhaseKey(TransitPhase.arrived, 3)
    private val nextWaiting = TransitPhaseKey(TransitPhase.waiting, 3)
    private fun H.go(old: TransitPhaseKey, new: TransitPhaseKey, segments: Boolean = true, lostRow: Boolean = false) =
        landing.landTransition(old, new, segmentsEnabled = segments, lostRow = lostRow, waitingLabelExists = true)

    @Test fun `도착 착지가 기다리는 중이나 400ms 사이에 다음 구간으로 넘어가면 이어받아 상태 문장에 앉는다`() = runTest {
        for (gapMs in listOf(0L, 100L)) {
            val h = H(this)
            h.settled = false
            h.go(riding, arrived)
            advanceTimeBy(3_000); runCurrent()
            h.settled = true
            advanceTimeBy(gapMs); runCurrent()
            assertEquals(emptyList(), h.focused)
            h.settled = false                       // 다음 구간의 대기 문장
            h.go(arrived, nextWaiting)
            advanceTimeBy(2_000); runCurrent()
            h.settled = true
            advanceUntilIdle()
            assertEquals(listOf(TransitSheetControl.status), h.focused, "gap=$gapMs")
        }
    }

    @Test fun `기다리는 동안 사용자가 커서를 옮긴 도착 착지는 이어받지 않는다`() = runTest {
        val h = H(this)
        h.settled = false
        h.go(riding, arrived)
        advanceTimeBy(1_500); runCurrent()
        h.landing.onA11yFocus("guide-stop")
        h.go(arrived, nextWaiting)
        h.settled = true
        advanceUntilIdle()
        assertEquals(emptyList(), h.focused)
        // 이어받은 뒤에 옮겨도 앉지 않는다.
        h.settled = false
        h.go(riding, arrived)
        advanceTimeBy(1_500); runCurrent()
        h.go(arrived, nextWaiting)
        advanceTimeBy(1_500); runCurrent()
        h.landing.onA11yFocus("guide-stop")
        h.settled = true
        advanceUntilIdle()
        assertEquals(emptyList(), h.focused)
    }

    @Test fun `넘겨 보던 중 도착하면 줄이 사라지며 시스템이 옮긴 첫 이동을 세지 않고, 그 기대는 넘어간 뒤에도 이어진다`() = runTest {
        for (advances in listOf(false, true)) {
            val h = H(this)
            h.settled = false
            h.go(riding, arrived, lostRow = true)
            advanceTimeBy(47); runCurrent()
            h.landing.onA11yFocus(null)
            advanceTimeBy(3_000); runCurrent()
            if (advances) {
                h.go(arrived, nextWaiting)
                advanceTimeBy(47); runCurrent()
                h.landing.onA11yFocus(null)
            }
            h.settled = true
            advanceUntilIdle()
            assertEquals(listOf(TransitSheetControl.status), h.focused, "advances=$advances")
        }
    }

    @Test fun `이어받기는 자동 넘김에만 있다 - 정식 변형, 이미 앉은 착지, 다른 대상, 다른 전이는 종전 그대로`() = runTest {
        val cuts = listOf<(H) -> Unit>(
            { it.go(riding, arrived, segments = false); it.go(arrived, nextWaiting, segments = false) },
            { it.go(riding, arrived); it.go(arrived, riding) },
            { it.landing.land(TransitSheetControl.destChangeStatus, "destChange", expectsSystemPlacement = false); it.go(arrived, nextWaiting) },
        )
        for ((n, cut) in cuts.withIndex()) {
            val h = H(this)
            h.settled = false
            cut(h)
            h.settled = true
            advanceUntilIdle()
            assertEquals(emptyList(), h.focused, "$n")
        }
        val h = H(this)
        h.go(riding, arrived)
        advanceUntilIdle()
        assertEquals(1, h.focused.size)
        h.landing.onA11yFocus("guide-title")
        h.go(arrived, nextWaiting)
        advanceUntilIdle()
        assertEquals(1, h.focused.size, "앉은 뒤에 떠난 커서는 데려오지 않는다")
    }

    @Test fun `시스템 배치 묶음이 지난 뒤의 이동은 사용자 이동이다`() = runTest {
        val h = H(this)
        h.settled = false
        h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = true)
        advanceTimeBy(50); runCurrent()
        h.landing.onA11yFocus(null)                 // 시스템 배치
        advanceTimeBy(1_000); runCurrent()
        h.landing.onA11yFocus("transit-via")        // 사람이 쓸었다
        h.settled = true
        advanceUntilIdle()
        assertEquals(emptyList(), h.focused)
        assertTrue(h.last.contains("reason=userMoved"), h.last)
    }

    @Test fun `기대 없는 새 요청은 같은 첫 이동에 사용자 이동으로 끝난다 — 이미 이동을 본 요청은 기다리지 않는다`() = runTest {
        val h = H(this)
        h.settled = false
        h.landing.land(TransitSheetControl.status, "x", expectsSystemPlacement = false)
        advanceTimeBy(100); runCurrent()
        assertFalse(h.landing.awaitingSystemPlacement)
        h.landing.onA11yFocus("guide-title")
        h.settled = true
        advanceUntilIdle()
        assertEquals(emptyList(), h.focused)
        assertTrue(h.last.contains("reason=userMoved"), h.last)
    }

    @Test fun `배경에서 온 요청은 이월되고 전경 복귀가 한 번만 소비한다`() = runTest {
        val h = H(this)
        h.foreground = false
        h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = false)
        advanceUntilIdle()
        assertEquals(emptyList(), h.focused)
        assertEquals(TransitSheetControl.status, h.landing.deferred)
        h.foreground = true
        h.landing.onForegroundReturn()
        advanceUntilIdle()
        h.landing.onForegroundReturn()
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.status), h.focused, "복귀 착지는 한 번")
        assertNull(h.landing.deferred)
    }

    @Test fun `배경 판정은 대입 시점 — 400ms 사이 잠기면 이월`() = runTest {
        val h = H(this)
        h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = false)
        runCurrent()
        h.foreground = false
        advanceUntilIdle()
        assertEquals(emptyList(), h.focused)
        assertEquals(TransitSheetControl.status, h.landing.deferred)
        assertTrue(h.last.contains("reason=background deferred=true phase=inFlight"), h.last)
    }

    @Test fun `시트 안 페이지 위에선 이월하고 페이지 닫힘이 소비한다`() = runTest {
        val h = H(this)
        h.pageOpen = true
        h.landing.land(TransitSheetControl.recoveryStatus, "recoveryOutcome", expectsSystemPlacement = false)
        advanceUntilIdle()
        assertEquals(emptyList(), h.focused)
        h.pageOpen = false
        assertTrue(h.landing.landDeferred("deferred"))
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.recoveryStatus), h.focused)
        assertFalse(h.landing.landDeferred("deferred"), "이월은 한 번 소비된다")
    }

    @Test fun `대상이 사라졌으면 폴백 없이 끝난다`() = runTest {
        val h = H(this)
        h.present = emptySet()
        h.landing.land(TransitSheetControl.expressPrompt, "express", expectsSystemPlacement = false)
        advanceUntilIdle()
        assertEquals(emptyList(), h.focused)
        assertEquals(emptyList(), h.announced)
        assertTrue(h.last.contains("reason=vanished"), h.last)
    }

    @Test fun `두 번 다 초점을 받지 못하면 그 자리 라벨을 통지한다 — 빈 문장은 건너뛴다`() = runTest {
        val h = H(this)
        h.focusOk = false
        h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = false)
        advanceUntilIdle()
        assertEquals(listOf("상태 문장"), h.announced)
        assertTrue(h.logs.any { it.contains("target=status landed=false attempts=2") })
        h.fallback = ""
        h.landing.land(TransitSheetControl.destChangeStatus, "destChange", expectsSystemPlacement = false)
        advanceUntilIdle()
        assertEquals(1, h.announced.size)
        assertTrue(h.last.contains("skipped=emptyText"), h.last)
    }

    @Test fun `화면이 통째로 바뀌면 시스템 배치의 둘째 이벤트가 0_5초를 넘겨 온다(A93)`() = runTest {
        // 한소네 실측: 「이 구간 안내 시작」 뒤 첫 이동은 이웃 버튼, 540ms에 시트 제목.
        val h = H(this)
        h.settled = false
        h.landing.land(TransitSheetControl.waitingLabel, "transition", expectsSystemPlacement = true)
        advanceTimeBy(100); h.landing.onA11yFocus("guide-stop")
        advanceTimeBy(440); h.landing.onA11yFocus("guide-title")
        h.settled = true
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.waitingLabel), h.focused)
        // 그 뒤의 이동은 사용자다.
        h.settled = false
        h.landing.land(TransitSheetControl.waitingLabel, "transition", expectsSystemPlacement = true)
        advanceTimeBy(100); h.landing.onA11yFocus("guide-stop")
        advanceTimeBy(1_000); h.landing.onA11yFocus("transit-view-next")
        h.settled = true
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.waitingLabel), h.focused)
    }

    @Test fun `도착 창이 닫힌 뒤에는 창이 돌아오고 커서가 놓인 다음 비우고 앉는다(A93)`() = runTest {
        // 한소네 실측: 닫는 순간 준 포커스는 landed=true로 끝나고 커서는 창 제목 「길동무」로 덮였다.
        val h = H(this)
        h.windowReturnMs = 300
        h.landing.onDialogClosing()
        h.landing.land(TransitSheetControl.status, "arrivalLater", expectsSystemPlacement = true)
        advanceTimeBy(350); h.landing.onA11yFocus(null)
        advanceTimeBy(500); h.landing.onA11yFocus("guide-title")
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.status), h.focused)
        assertTrue(h.clearedAt.single() >= 300 + TransitSheetLanding.DIALOG_SETTLE_MS, "${h.clearedAt}")
        assertEquals(h.clearedAt.single() + TransitSheetLanding.REREAD_GAP_MS, h.focusedAt.single())
        // 다음 착지는 종전 그대로다(비우지 않는다).
        h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = false)
        advanceUntilIdle()
        assertEquals(1, h.clearedAt.size)
    }

    @Test fun `장소 상세에서 돌아온 시트는 화면 읽기가 창 이름을 낸 뒤에 비우고 앉는다`() = runTest {
        // 한소네 실측: 「하단 시트」 출력은 창이 돌아오고 1.61~1.98초 뒤다. 그보다 먼저 앉으면 커서는 와도 줄이 읽히지 않는다.
        val h = H(this)
        h.windowReturnMs = 300
        h.landing.onSheetReopening()
        h.landing.land(TransitSheetControl.status, "placeReturn", expectsSystemPlacement = true)
        advanceTimeBy(400); h.landing.onA11yFocus("transit-view-next")
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.status), h.focused)
        assertTrue(h.clearedAt.single() >= 300 + 2_000, "${h.clearedAt}")
    }

    @Test fun `전경 복귀의 이월 착지도 창 이름이 나온 뒤에 비우고 앉는다 — 이월이 없었으면 다음 착지는 기다리지 않는다(A96)`() = runTest {
        val h = H(this)
        h.foreground = false
        h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = false)
        h.foreground = true
        h.landing.onForegroundReturn()
        advanceTimeBy(1_500); h.landing.onA11yFocus("guide-title")
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.status), h.focused)
        assertTrue(h.clearedAt.single() >= TransitSheetLanding.SHEET_REOPEN_SETTLE_MS, "${h.clearedAt}")
        h.landing.onForegroundReturn()
        h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = false)
        advanceUntilIdle()
        assertEquals(1, h.clearedAt.size)
    }

    @Test fun `전경 복귀 — 시스템이 커서를 돌려놓기 전이라도 다른 줄로 옮겼으면 되돌리지 않는다(A96)`() = runTest {
        for ((tag, lands) in listOf("transit-view-next" to true, "guide-title" to true, "guide-stop" to false)) {
            val h = H(this)
            h.landing.onA11yFocus("transit-view-next")
            h.foreground = false
            h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = false)
            h.foreground = true
            h.landing.onForegroundReturn()
            advanceTimeBy(100); h.landing.onA11yFocus("guide-minimize")   // 직후에는 엉뚱한 줄에도 둔다
            advanceTimeBy(1_100); h.landing.onA11yFocus(tag)
            advanceUntilIdle()
            assertEquals(lands, h.focused.isNotEmpty(), tag)
        }
    }

    @Test fun `도착 창 대기 중 새 착지가 오면 그 대기를 물려받는다(A93)`() = runTest {
        val h = H(this)
        h.landing.onDialogClosing()
        h.landing.land(TransitSheetControl.status, "arrivalLater", expectsSystemPlacement = true)
        advanceTimeBy(100)
        h.landing.land(TransitSheetControl.waitingLabel, "transition", expectsSystemPlacement = false)
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.waitingLabel), h.focused)
        assertEquals(1, h.clearedAt.size)
    }

    @Test fun `수동 구간 보기와 복귀는 발화 중에도 1초 안에 앉고 사용자 이동은 존중한다(E97)`() = runTest {
        val h = H(this)
        h.settled = false
        h.rereads = true
        for (row in listOf(TransitSheetControl.legLine, TransitSheetControl.status)) {
            h.viewing = row == TransitSheetControl.legLine
            h.landing.land(row, "segmentView", expectsSystemPlacement = false, manualSegment = true)
            advanceTimeBy(100)
            h.landing.onA11yFocus("guide-title")
            advanceTimeBy(900)
            assertEquals(row, h.focused.lastOrNull())
            assertTrue("speechWait=skipped" in h.last)
        }
        h.landing.land(TransitSheetControl.status, "segmentView", expectsSystemPlacement = false, manualSegment = true)
        advanceTimeBy(200)
        h.landing.onA11yFocus("guide-stop")
        advanceUntilIdle()
        assertEquals(2, h.focused.size)
    }

    @Test fun `마지막 구간의 자동 배치 뒤 사용자 이동은 재대입과 대체 낭독까지 취소한다(E97)`() = runTest {
        for (ms in listOf(250L, 700L, 2_000L)) {
            val h = H(this)
            h.settled = false
            h.focusOk = false
            h.viewing = true
            h.landing.land(TransitSheetControl.legLine, "segmentView", expectsSystemPlacement = true, manualSegment = true)
            advanceTimeBy(50)
            h.landing.onA11yFocus("guide-stop")
            h.landing.onA11yFocus("transit-view-previous")
            advanceTimeBy(ms - 50)
            h.landing.onA11yFocus("guide-minimize")
            h.settled = true
            advanceUntilIdle()
            assertEquals(listOf(350L, 950L).count { it < ms }, h.revealed.size)
            assertTrue(h.announced.isEmpty())
        }
    }

    @Test fun `수동 착지 실패 통지는 안내를 끊지 않고 아직 있는 대상만 읽는다(E97)`() = runTest {
        for (stillPresent in listOf(true, false)) {
            val h = H(this)
            h.settled = false
            h.focusOk = false
            h.landing.land(TransitSheetControl.status, "segmentView", expectsSystemPlacement = false, manualSegment = true)
            advanceTimeBy(2_000)
            assertEquals(2, h.revealed.size)
            assertTrue(h.announced.isEmpty())
            if (!stillPresent) h.present -= TransitSheetControl.status
            h.settled = true
            advanceUntilIdle()
            assertEquals(if (stillPresent) listOf(h.fallback) else emptyList(), h.announced)
        }
    }

    @Test fun `안내 전체를 이어 넘기면 구간 줄은 비우고 다시 앉는다 - 정식 변형의 넘겨 보기는 종전 그대로(E97)`() = runTest {
        val h = H(this)
        h.present += TransitSheetControl.legLine
        h.viewing = true
        h.landing.land(TransitSheetControl.legLine, "legView", expectsSystemPlacement = false)
        advanceUntilIdle()
        assertEquals(emptyList(), h.clearedAt)
        h.rereads = true
        repeat(2) {
            h.landing.land(TransitSheetControl.legLine, "segmentView", expectsSystemPlacement = false)
            advanceUntilIdle()
            assertEquals(h.clearedAt.last() + TransitSheetLanding.REREAD_GAP_MS, h.focusedAt.last())
        }
        assertEquals(2, h.clearedAt.size)
    }

    @Test fun `상태 문장이 이미 입력 포커스를 쥐고 있어도 커서가 다른 곳이면 비우고 다시 준다`() = runTest {
        // 한소네 실측: 버스 「이미 탔어요」 뒤 landed=true인데 커서는 오지 않았다(엔터는 입력 포커스를 버튼으로 옮기지 않는다).
        val h = H(this)
        h.holds = TransitSheetControl.status
        h.landing.onA11yFocus("transit-board-already")
        h.landing.landTransition(TransitPhaseKey(TransitPhase.waiting, 1), TransitPhaseKey(TransitPhase.riding, 2), segmentsEnabled = true, lostRow = false, waitingLabelExists = false)
        advanceTimeBy(47); h.landing.onA11yFocus("guide-title")
        advanceUntilIdle()
        assertEquals(h.clearedAt.single() + TransitSheetLanding.REREAD_GAP_MS, h.focusedAt.single())
        // 커서도 그 줄에 있으면 비우지 않는다 — 비우면 제목이 끼어들어 듣던 문장을 끊는다.
        h.landing.onA11yFocus(TransitSheetControl.status.tag)
        h.landing.land(TransitSheetControl.status, "transition", expectsSystemPlacement = false)
        advanceUntilIdle()
        assertEquals(1, h.clearedAt.size)
    }

    @Test fun `목적지 질문은 복구가 열려 있고 그 국면일 때만 서고, 넘겨 보는 동안에는 없다(E97)`() {
        val pending = PendingRecovery(token = 1, routeGen = 0, phase = PendingRecovery.Phase.pickGoal, goal = PendingRecovery.Goal.transitEnd)
        val asking = TransitGuideUiState(pendingRecovery = pending)
        fun exists(ui: TransitGuideUiState, offered: Boolean, viewing: Boolean) =
            transitControlExists(ui, TransitSheetControl.recoveryGoal, expressPromptActive = false, recoveryOffered = offered, viewing = viewing)
        assertTrue(exists(asking, offered = true, viewing = false))
        assertFalse(exists(asking, offered = false, viewing = false))
        assertFalse(exists(asking, offered = true, viewing = true))
        assertFalse(exists(TransitGuideUiState(pendingRecovery = pending.copy(phase = PendingRecovery.Phase.pickStation)), offered = true, viewing = false))
    }

    @Test fun `넘겨 보는 동안 상태 문장 착지는 구간 줄로 온다(A93)`() = runTest {
        val h = H(this)
        h.present += TransitSheetControl.legLine
        h.viewing = true
        h.landing.land(TransitSheetControl.status, "x", expectsSystemPlacement = false)
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.legLine), h.focused)
        // 구간 줄로 이월된 사이 안내 중인 구간으로 되돌아왔으면 상태 문장이다.
        h.pageOpen = true
        h.landing.land(TransitSheetControl.legLine, "legView", expectsSystemPlacement = false)
        h.viewing = false
        h.pageOpen = false
        assertTrue(h.landing.landDeferred("deferred"))
        advanceUntilIdle()
        assertEquals(listOf(TransitSheetControl.legLine, TransitSheetControl.status), h.focused)
    }

    @Test fun `재시도를 기다리는 사이 도착 창이 서면 이월한다(A93)`() = runTest {
        val h = H(this)
        h.focusOk = false
        h.landing.land(TransitSheetControl.status, "x", expectsSystemPlacement = false)
        advanceTimeBy(500); runCurrent()
        h.pageOpen = true
        advanceUntilIdle()
        assertEquals(TransitSheetControl.status, h.landing.deferred)
        assertEquals(emptyList(), h.announced, "창이 읽는 동안 폴백 문장을 겹치지 않는다")
    }

    @Test fun `국면 변화는 진행 중 착지를 끊는다`() = runTest {
        val h = H(this)
        h.settled = false
        h.landing.land(TransitSheetControl.reboardPrompt, "reboardPicker", expectsSystemPlacement = false)
        runCurrent()
        h.landing.cancel()
        h.settled = true
        advanceUntilIdle()
        assertEquals(emptyList(), h.focused)
    }

    @Test fun `전이 착지 — 사용자 전이는 전부, 관측 전이는 도착과 소실 복구만(A47)`() {
        // 사용자 전이: 차량 선택 목록으로 가면 그 질문 라벨, 라벨이 서지 않으면 상태 문장, 그 밖은 상태 문장.
        assertEquals(TransitSheetControl.waitingLabel, transitPhaseTransitionLanding(TransitPhase.boarding, TransitPhase.waiting, byUser = true, lostFocus = false, waitingLabelExists = true))
        assertEquals(TransitSheetControl.status, transitPhaseTransitionLanding(TransitPhase.boarding, TransitPhase.waiting, byUser = true, lostFocus = false, waitingLabelExists = false))
        assertEquals(TransitSheetControl.status, transitPhaseTransitionLanding(TransitPhase.waiting, TransitPhase.boarding, byUser = true, lostFocus = false, waitingLabelExists = true))
        // 관측 boarding → riding은 포커스 강탈이라 앉지 않는다.
        assertNull(transitPhaseTransitionLanding(TransitPhase.boarding, TransitPhase.riding, byUser = false, lostFocus = false, waitingLabelExists = true))
        assertEquals(TransitSheetControl.status, transitPhaseTransitionLanding(TransitPhase.riding, TransitPhase.arrived, byUser = false, lostFocus = false, waitingLabelExists = true))
        assertNull(transitPhaseTransitionLanding(TransitPhase.arrived, TransitPhase.arrived, byUser = false, lostFocus = false, waitingLabelExists = true))
        // 커서를 쥔 국면 버튼이 사라졌으면 잃은 포커스의 복구.
        assertEquals(TransitSheetControl.status, transitPhaseTransitionLanding(TransitPhase.boarding, TransitPhase.riding, byUser = false, lostFocus = true, waitingLabelExists = true))
        assertNull(transitPhaseTransitionLanding(TransitPhase.arrived, TransitPhase.done, byUser = true, lostFocus = false, waitingLabelExists = true))
        assertNull(transitPhaseTransitionLanding(TransitPhase.riding, null, byUser = false, lostFocus = true, waitingLabelExists = true))
        assertEquals(TransitPhase.boarding, TransitPhaseButton.forTag("transit-reselect")?.phase)
        assertEquals(TransitPhase.arrived, TransitPhaseButton.forTag("transit-advance")?.phase)
        assertNull(TransitPhaseButton.forTag(TransitSheetControl.status.tag))
    }

    private fun route() = buildTransitGuideRoute(rawRoute())!!

    private fun rawRoute() = (
        TransitRoute(
            summary = TransitRouteSummary(totalMinutes = 30, fare = 1500, transfers = 0, walkMinutes = 8, departName = "천호", arriveName = "여의도"),
            legs = listOf(
                TransitRouteLeg(mode = "walk", minutes = 3),
                TransitRouteLeg(mode = "subway", lineName = "수도권 5호선", fromName = "천호", toName = "여의도", stationCount = 8, minutes = 20, serviceWayCode = 2),
                TransitRouteLeg(mode = "walk", minutes = 5),
            ),
            routeKey = "p0",
        )
    )

    private fun waiting(): TransitGuideUiState {
        val r = route()
        return TransitGuideUiState(state = initTransitGuide(r, 0.0), route = r, destinationLabel = "여의도", dest = BeaconDest(37.52, 126.92))
    }

    @Test fun `렌더 조건 정본 — transitControlExists`() {
        val ui = waiting()
        fun has(u: TransitGuideUiState, c: TransitSheetControl, express: Boolean = false, recovery: Boolean = false, viewed: TransitViewed? = null) = transitControlExists(u, c, express, recovery, viewing = viewed != null)
        assertTrue(has(ui, TransitSheetControl.status))
        assertFalse(has(TransitGuideUiState(), TransitSheetControl.status), "세션이 없으면 상태 문장도 없다")
        assertTrue(has(ui, TransitSheetControl.waitingLabel))
        assertFalse(has(ui.copy(state = ui.state!!.copy(signal = TransitSignal.untrackable)), TransitSheetControl.waitingLabel), "추적 불가는 목록이 없다")
        val pick = ui.copy(aboardStep = TransitAboardStep.pickStation)
        assertFalse(has(pick, TransitSheetControl.waitingLabel))
        assertTrue(has(pick, TransitSheetControl.reboardPrompt), "이미 탑승 역 선택")
        assertFalse(has(ui, TransitSheetControl.reboardPrompt))
        assertTrue(has(ui.copy(state = ui.state.copy(phase = TransitPhase.riding), reboardPickerActive = true), TransitSheetControl.reboardPrompt))
        assertTrue(has(ui, TransitSheetControl.expressPrompt, express = true))
        assertFalse(has(ui, TransitSheetControl.expressPrompt, express = false))
        assertTrue(has(ui.copy(expressBlockedNote = "급행은 서지 않아요"), TransitSheetControl.expressBlocked))
        val dest = PendingDestChange(BeaconDest(1.0, 2.0), "강남", null, DestChangePhase.Loading, null)
        assertTrue(has(ui.copy(pendingDestChange = dest), TransitSheetControl.destChangeStatus))
        assertFalse(has(ui, TransitSheetControl.destChangeStatus))
        val failed = ui.copy(recoveryOutcome = RecoveryOutcome.noRoute)
        assertTrue(has(failed, TransitSheetControl.recoveryStatus, recovery = true))
        assertFalse(has(failed, TransitSheetControl.recoveryStatus, recovery = false), "복구가 제공되지 않으면 행이 없다")
        val picking = ui.copy(state = ui.state.copy(phase = TransitPhase.riding), pendingRecovery = PendingRecovery(1, 0, PendingRecovery.Phase.pickStation, goal = PendingRecovery.Goal.finalDest))
        assertTrue(has(picking, TransitSheetControl.reboardPrompt, recovery = true))
        assertFalse(has(picking, TransitSheetControl.recoveryStatus, recovery = true), "역 고르기 중엔 상태 행이 아니라 질문 헤딩")
        // 넘겨 보는 동안(A93): 구간 줄이 상태 문장 자리를 대신하고, 안내 중인 구간의 줄·질문은 하나도 없다. 목적지 전환 상태 행은 남는다.
        assertFalse(has(ui, TransitSheetControl.legLine))
        val all = ui.copy(expressBlockedNote = "급행은 서지 않아요", pendingDestChange = dest, recoveryOutcome = RecoveryOutcome.noRoute)
        val shown = TransitSheetControl.entries.filter { has(all, it, express = true, recovery = true, viewed = TransitViewed.AfterRide) }
        assertEquals(setOf(TransitSheetControl.legLine, TransitSheetControl.destChangeStatus), shown.toSet())
    }

    @Test fun `폴백 문장은 그 자리에서 낭독됐을 라벨의 키`() {
        val strings = Strings { key, _ -> key }
        val ui = waiting()
        fun text(u: TransitGuideUiState, c: TransitSheetControl) = transitLandingFallbackText(c, u, strings, statusText = { "상태" }, legLineText = { "구간 줄" })
        assertEquals("상태", text(ui, TransitSheetControl.status))
        assertEquals("구간 줄", text(ui, TransitSheetControl.legLine))
        assertEquals("transitGuide.waitingLabel", text(ui, TransitSheetControl.waitingLabel))
        assertEquals("transitGuide.waitingLabelAboard", text(ui.copy(aboardStep = TransitAboardStep.pickVehicle), TransitSheetControl.waitingLabel))
        assertEquals("transitGuide.aboardStationPrompt", text(ui.copy(aboardStep = TransitAboardStep.pickStation), TransitSheetControl.reboardPrompt))
        assertEquals("transitGuide.reboardStationPrompt", text(ui, TransitSheetControl.reboardPrompt))
        assertEquals("transitGuide.expressPrompt", text(ui, TransitSheetControl.expressPrompt))
        assertEquals("", text(ui, TransitSheetControl.expressBlocked))
        val dest = PendingDestChange(BeaconDest(1.0, 2.0), "강남", null, DestChangePhase.Empty, null)
        assertEquals("android.transitGuide.destChangeNone", text(ui.copy(pendingDestChange = dest), TransitSheetControl.destChangeStatus))
        assertEquals("", text(ui.copy(pendingDestChange = dest.copy(phase = DestChangePhase.Loaded(dummyResult()))), TransitSheetControl.destChangeStatus))
        assertEquals("android.transitGuide.recoveryNoLocation", text(ui.copy(recoveryOutcome = RecoveryOutcome.noLocation), TransitSheetControl.recoveryStatus))
        assertEquals("android.transitGuide.destChangeLoading", text(ui.copy(pendingRecovery = PendingRecovery(1, 0, PendingRecovery.Phase.loading, goal = PendingRecovery.Goal.finalDest)), TransitSheetControl.recoveryStatus))
        // 폴백 키는 전부 매핑돼 있어야 한다(가드 ⑧과 같은 축).
        for (key in listOf("transitGuide.waitingLabel", "transitGuide.waitingLabelAboard", "transitGuide.aboardStationPrompt", "transitGuide.reboardStopPrompt",
            "transitGuide.reboardStationPrompt", "transitGuide.expressPrompt", "android.transitGuide.destChangeNone", "android.transitGuide.destChangeLoading",
            "android.transitGuide.destChangeError", "android.transitGuide.recoveryNoLocation", "android.transitGuide.recoveryNoRoute", "android.transitGuide.recoveryNoGuidable")) {
            assertTrue(guideStringId(key) != null, key)
        }
    }

    private fun dummyResult() = space.dodoplanet.gildongmu.kit.models.TransitRouteResult(recommended = rawRoute(), alternatives = emptyList(), totalCandidates = 1)

    @Test fun `시트 선택 — 도보가 먼저, 대중교통은 추적 중이거나 하차 인계 신호가 남았을 때`() {
        val walk = WalkGuideUiState(status = GuideStatus.tracking, destinationLabel = "길동역")
        val transit = waiting()
        assertEquals(GuideScreenKind.beacon, guideScreenKind(walk, transit, null), "인계 창에서 도보가 이긴다")
        assertEquals(GuideScreenKind.transit, guideScreenKind(WalkGuideUiState(), transit, null))
        val handoff = TransitGuideUiState(pendingWalkHandoff = TransitWalkHandoff("여의도", 5, null, null, null))
        assertEquals(GuideScreenKind.transit, guideScreenKind(WalkGuideUiState(), handoff, null))
        assertNull(guideScreenKind(WalkGuideUiState(), TransitGuideUiState(), null))
        assertNull(guideScreenKind(null, null, null))
    }

    private val guideUi = File("src/main/kotlin/space/dodoplanet/gildongmu/guide/ui")
    private val sheet = guideUi.resolve("TransitGuideSheet.kt").readText()

    @Test fun `시트 행 순서와 배선 — 제목, 상태 문장 또는 넘겨 본 구간, 다른 경로 보기, 최하단 안내 종료`() {
        val order = listOf("GuideTitleMenu(", "ViewedRows(rows)", "StatusRows(ui", "RemainingRow(ui", "ViaStopsRows(rows)", "PhaseControls(rows)", "AlightPrepRow(rows)", "SurroundingsSection(rows", "DestChangeSection(rows", "strings.get(\"transitGuide.viewAlternatives\")", "strings.get(\"beacon.stop\")")
        val at = order.map { sheet.indexOf(it) }
        assertTrue(at.all { it >= 0 } && at == at.sorted(), "행 순서 $order → $at")
        // 종료는 대중교통 모델 종료(알림 종료와 같은 톤 재생), 제스처는 최소화.
        assertTrue(sheet.contains("onClick = { model.stop(playStopTone = true) }"))
        assertTrue(sheet.contains("ModalBottomSheet(onDismissRequest = { GuideSession.isMinimized = true }"))
        // 렌더와 착지가 같은 정본을 읽는다.
        assertTrue(sheet.contains("transitControlExists(model.ui.value, c, expressPromptActive, model.recoveryOffered, viewing = viewed != null || viewedSegment != null)"))
        // 장소 상세는 길찾기 진입 버튼을 숨긴다.
        assertTrue(sheet.contains("nav.onOpenPlace(place, false, returnTo, stationLineHint)"))
    }

    @Test fun `5-A 표식이 남지 않는다`() {
        val left = requireNotNull(guideUi.parentFile).walkTopDown().filter { it.extension == "kt" && it.readText().contains("// 5-" + "A:") }.map { it.name }.toList()
        assertEquals(emptyList(), left)
    }
}
