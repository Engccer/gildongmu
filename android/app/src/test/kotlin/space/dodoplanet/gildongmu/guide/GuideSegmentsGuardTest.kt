package space.dodoplanet.gildongmu.guide

import space.dodoplanet.gildongmu.guide.ui.viewPressRemovesButton
import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * E97 구간 보기·자동 넘김의 배선 가드(spec `2026-12-26-e97-segment-view-and-auto-advance-design.md` D2~D9, iOS `guide-segments-ios-guard.test.ts` 대응). 동작은
 * `GuideSegmentsSessionTest`가 밟고, 여기서는 게이트의 자리와 순서가 곧 계약인 줄을 소스로 잠근다.
 */
class GuideSegmentsGuardTest {
    private val pkg = Fixtures.repoRoot.resolve("android/app/src/main/kotlin/space/dodoplanet/gildongmu")
    private fun read(name: String): String = code(pkg.resolve(name).readText())
    private val session = read("guide/GuideSession.kt")
    private val transit = read("guide/TransitGuideModel.kt")
    private val walk = read("guide/WalkGuideModel.kt")
    private val trip = read("guide/GuideTrip.kt")
    private val views = read("guide/ui/GuideSegmentViews.kt")
    private val transitSheet = read("guide/ui/TransitGuideSheet.kt")
    private val transitRows = read("guide/ui/TransitSheetRows.kt")
    private val guideSheet = read("guide/ui/GuideSheet.kt")
    private val assign = read("guide/ui/SheetLandingAssign.kt")
    private val journeySheet = read("guide/ui/JourneySheet.kt")
    private val bottomBar = read("guide/ui/GuideBottomBar.kt")

    /** 주석을 뺀 코드 — 판정이 주석의 예시 문장에 속지 않게. */
    private fun code(text: String): String = text.replace(Regex("""/\*[\s\S]*?\*/"""), "").replace(Regex("""(?m)(^|\s)//.*$"""), "$1")

    /** `name`을 선언한 함수·게터의 본문(첫 `{`부터 짝이 맞는 `}`까지). */
    private fun body(source: String, name: String): String {
        val decl = Regex("""\b(?:fun|val) (?:\w+\.)?$name\b""").find(source) ?: error("$name 선언을 찾지 못했다")
        var open = source.indexOf('(', decl.range.last).takeIf { it >= 0 && source.substring(decl.range.last + 1, it).isBlank() }
            ?.let { close(source, it, '(', ')') } ?: decl.range.last
        open = source.indexOf('{', open)
        return source.substring(open, close(source, open, '{', '}') + 1)
    }

    private fun close(source: String, open: Int, up: Char, down: Char): Int {
        var depth = 0
        for (i in open until source.length) {
            if (source[i] == up) depth++
            if (source[i] == down && --depth == 0) return i
        }
        error("짝이 맞지 않는다")
    }

    /** 조각들이 모두 있고 적은 순서로 나온다. */
    private fun inOrder(source: String, vararg parts: String) {
        var from = 0
        for (part in parts) {
            val at = source.indexOf(part, from)
            assertTrue(at >= 0, "순서대로 나오지 않는다: $part\n${source.take(900)}")
            from = at + part.length
        }
    }

    private fun count(source: String, pattern: String): Int = Regex(pattern).findAll(source).count()

    // ── 게이트(D9) ──

    @Test fun `플래그는 빌드 변형이 가르고, 세션 조립 한 곳만 읽는다`() {
        assertTrue(Regex("""val experimentalGuideSegmentsEnabled(: Boolean)? = BuildConfig\.EXPERIMENTAL\b""").containsMatchIn(read("AppConfig.kt")))
        val readers = pkg.walkTopDown().filter { it.extension == "kt" && it.name != "AppConfig.kt" && "experimentalGuideSegmentsEnabled" in code(it.readText()) }.map { it.name }.toList()
        assertEquals(listOf("GuideSession.kt"), readers)
        assertEquals(1, count(session, "experimentalGuideSegmentsEnabled"))
        // 모델은 세션이 읽은 그 값을 받는다 — 둘이 어긋나면 도착 창도 자동 넘김도 없는 안내가 된다.
        assertTrue("segmentsEnabled = segmentsEnabled," in session)
        assertFalse(Regex("""segmentsEnabled: Boolean = """).containsMatchIn(transit + session), "기본값 없음")
    }

    @Test fun `문맥을 세우는 자리는 게이트를 지난 한 함수뿐이다`() {
        val makers = pkg.walkTopDown().filter { it.extension == "kt" }.sumOf { count(code(it.readText()), """\bGuideTrip\.of\(""") }
        assertEquals(1, makers)
        assertTrue("trip = if (segmentsEnabled) GuideTrip.of(" in body(session, "setTrip"))
        assertEquals(1, count(trip, """(?<!class )\bGuideTrip\((?!val)"""), "생성자는 `of` 안 한 번")
        // 그 밖의 대입은 비우기와 있는 문맥을 고친 사본뿐이다.
        val assigns = Regex("""(?m)(?<![\w.])(?<!val )(?<!var )trip = (.*)$""").findAll(session).map { it.groupValues[1].trim() }.toList()
        assertTrue(assigns.size >= 6, "$assigns")
        assertEquals(emptyList(), assigns.filterNot { it.startsWith("null") || it.startsWith("trip?.") || it.startsWith("if (segmentsEnabled) GuideTrip.of(") })
    }

    @Test fun `구간 시작·자동 넘김·도보 도착의 입구는 저마다 게이트가 첫 판정이다`() {
        for (name in listOf("transitArrived", "beaconArrived")) assertTrue(Regex("""^\{\s*if \(!segmentsEnabled \|\| trip == null""").containsMatchIn(body(session, name)), name)
        assertTrue(Regex("""^\{\s*val trip = trip\s*if \(!segmentsEnabled \|\| trip == null\) return""").containsMatchIn(body(session, "startSegment")))
    }

    @Test fun `게이트 안에서는 도착 창이 서지 않고, 도착 문장은 도착 사실과 확정 도착의 출구뿐이다`() {
        assertTrue(Regex("""val arrivalPromptDue: Boolean\s*get\(\) = !segmentsEnabled && """).containsMatchIn(read("guide/TransitGuideUiState.kt")))
        inOrder(body(transit, "afterArrivalPieces"), "transitExitBoundLine", "if (segmentsEnabled) return out", "\"transitGuide.nextLeg\"")
        inOrder(transit.substringAfter("is TransitGuideEvent.Arrived ->"), "if (segmentsEnabled && leg != null) {", "parts += arrivalTitle(leg, certain = event.certain)", "} else if (finalWalk != null)")
    }

    // ── 자동 넘김(D4)과 보유(D5) ──

    @Test fun `도착은 서비스를 내리는 판정보다 먼저, 도착 이탈은 되받은 뒤에 알린다`() {
        inOrder(
            transit.substringAfter("private fun dispatch(input: TransitGuideInput, userAction: Boolean)"),
            "result.state.phase == TransitPhase.arrived && state.phase != TransitPhase.arrived) tripHost?.transitArrived()", "updateKeepAlive()",
            "state.phase == TransitPhase.arrived && result.state.phase != TransitPhase.arrived) tripHost?.transitLeftArrival()",
        )
        inOrder(body(walk, "stop"), "if (pendingEndReason == BeaconEndReason.arrived) onArrivedStop?.invoke()", "controller.stop(it)")
        inOrder(body(session, "transitArrived"), "segmentStep(viewed = null).next == null) return false", "beginHold()", "advanceJob = uiScope.launch")
        assertTrue("walk.onArrivedStop" !in session, "배선은 `wireWalkHooks` 한 곳")
        inOrder(body(session, "wireWalkHooks"), "onArrivedStop = ::beaconArrived", "onDestinationChanged = { trip = null }")
        assertEquals(3, count(session, """\bwireWalkHooks\("""), "정의, 앱 조립, 테스트 조립")
        assertTrue("model.tripHost = this" in body(session, "wireTransitHooks"))
    }

    @Test fun `넘기기 직전에 표·다시 길찾기·덮임·세 신호를 모두 Kit 판정에 넘긴다`() {
        val loop = body(session, "transitArrived")
        for (arg in listOf(
            "ticketRouteGen = routeGen", "ticketLeg = leg", "routeGen = ui.routeGen", "legIndex = ui.state?.legIndex", "arrived = ui.state?.phase == TransitPhase.arrived",
            "recovering = ui.pendingRecovery != null", "covered = advanceCovered", "speechQueued = transit.speechQueued", "announcementsFinished = !transit.speaker.isSpeaking",
            "deviceSpeaking = transit.deviceSpeaking",
        )) assertTrue(arg in loop, arg)
    }

    @Test fun `넘기는 주체는 세션 소유자이고 사용자 조작이 아니다`() {
        assertTrue("if (transit.startLeg(leg + 1, byUser = false, fresh = null)) acceptWalkHandoff()" in body(session, "advanceNow"))
        assertEquals(1, count(session, "byUser = false"))
        // 화면이 부르는 시작은 언제나 사용자 조작이다.
        assertEquals(listOf("model.startLeg(index, byUser = true, fresh = null)"), Regex("""model\.startLeg\([^)]*\)""").findAll(transitSheet + transitRows).map { it.value }.toList())
        assertFalse(Regex("""fun startLeg\([^)]* = """).containsMatchIn(transit), "기본값 없음")
    }

    @Test fun `구간 시작 입력은 분류를 밝힌 한 자리에서만 들어가고, 유휴 시계를 먼저 새로 잰다`() {
        assertEquals(1, count(transit, """dispatch\(TransitGuideInput\.StartLeg\("""))
        assertTrue("dispatch(TransitGuideInput.StartLeg(to), userAction = byUser)" in body(transit, "completeOrAdvance"))
        inOrder(body(transit, "startLeg"), "noteUserAction()", "completeOrAdvance(to = index, byUser = byUser)")
    }

    @Test fun `세션 종료와 다시 길찾기가 예약을 거두고, 넘기는 중이면 보유를 놓지 않는다`() {
        assertTrue("tripHost?.transitLeftArrival()" in body(transit, "stop"))
        assertTrue("tripHost?.transitLeftArrival()" in body(transit, "startRecovery"))
        inOrder(body(session, "transitLeftArrival"), "cancelAdvance()", "if (!isHandingOff) endHold()")
        assertTrue("if (!holding) releaseJourneyService()" in body(session, "finishJourney"))
        assertTrue("(journey != null || holding) && JourneyServiceHolder.serviceGeneration != null -> JourneyServiceHolder" in session)
        assertTrue("if (releasingJourneyService || !(journeyHolds || holding)) return null" in body(session, "retainServiceForJourney"))
    }

    // ── 구간 시작(D3) ──

    @Test fun `고른 구간으로 갈 때 종료 훅을 먼저 떼고 정지음 없이 끝낸다`() {
        val end = body(session, "endForSegment")
        inOrder(end, "walk.onSessionEnd = null", "walk.stop()")
        inOrder(end, "transit.onJourneyStopped = null", "transit.stop(playStopTone = false)")
        assertFalse("playStopTone = true" in end)
        // 서비스를 이어 쥐기 시작하는 것이 앞 세션의 정지보다 먼저다.
        inOrder(body(session, "startSegment"), "beginHandoff()", "endForSegment()")
    }

    @Test fun `복합 경로의 대중교통 단계는 고른 자리로 열고, 그 자리는 한 번만 쓴다`() {
        assertTrue(Regex("""val entry = tripEntry\s*tripEntry = null\s*when \(entry\)""").containsMatchIn(body(session, "startJourneyStage")))
        assertTrue("tripEntry = null" in body(session, "finishJourney"))
    }

    @Test fun `바깥 시작은 문맥을 비우고, 말미 도보 인계만 이어 쓴다`() {
        assertTrue("if (!continuingTrip) leaveTrip()" in body(session, "startWalk"))
        for (name in listOf("startCar", "startTransit", "startJourney", "restartBeacon")) assertTrue("leaveTrip()" in body(session, name), name)
        inOrder(body(session, "startTripWalk"), "continuingTrip = true", "startWalk(", "finally", "continuingTrip = false")
        assertEquals(1, count(session, "continuingTrip = true"))
        assertFalse("continuingTrip" in body(session, "acceptCarWalkHandoff"))
        assertTrue("onDestinationChanged?.invoke()" in body(walk, "changeDestination"))
    }

    @Test fun `세션의 경로가 바뀌면 문맥도 바뀐다`() {
        assertTrue("tripHost?.tripLegReplaced(leg, s.legIndex)" in body(transit, "replaceCurrentLeg"))
        assertTrue("tripHost?.tripRouteReplaced(guideRoute, " in body(transit, "changeRoute"))
        inOrder(body(transit, "commitRecovery"), "tripHost?.tripRouteReplaced(guideRoute, end)", "handoffHook(")
    }

    @Test fun `넘기는 사이 화면이 없어져도 접힘을 풀지 않는다`() {
        assertTrue(Regex("""^\{\s*if \(!isHandingOff\) isMinimized = false\s*\}$""").containsMatchIn(body(session, "expandForNewSession")))
        for (name in listOf("beginBeacon", "beginTransit")) {
            assertTrue("expandForNewSession()" in body(session, name), name)
            assertFalse("isMinimized = false" in body(session, name), name)
        }
        assertTrue("if (minimized && (hasScreen || GuideSession.isHandingOff))" in bottomBar)
    }

    // ── 화면(D6) ──

    @Test fun `세 시트는 구간 줄과 시작 버튼 뒤 고정 하단에 이전, 다음, 안내 종료를 둔다`() {
        inOrder(body(views, "GuideViewedSegment"), "\"transitGuide.startThisLeg\"", "onStart", "LegViaStopsRows(", "LegAlightPrepRow(")
        inOrder(body(views, "GuideSegmentButtons"), "\"transitGuide.viewPrevLeg\"", "\"transitGuide.viewNextLeg\"")
        inOrder(body(transitRows, "ViewedSegmentRows"), "GuideSession.segmentLine(index", "GuideViewedSegment(")
        assertFalse("GuideSegmentButtons(" in transitRows)
        inOrder(body(transitSheet, "TransitTrackingContent"), "ViewedSegmentRows(rows)", "GuideSegmentButtons(", "\"guide-stop\"")
        inOrder(body(guideSheet, "TrackingContent"), "GuideSession.segmentLine(viewed", "GuideViewedSegment(", "GuideSegmentButtons(", "\"guide-stop\"")
        inOrder(body(journeySheet, "JourneySheetContent"), "GuideSession.segmentLine(it", "GuideViewedSegment(", "GuideSegmentButtons(", "\"journey-stop\"")
    }

    @Test fun `없앤 버튼은 문맥이 없을 때(정식 변형)만 선다`() {
        inOrder(body(guideSheet, "TrackingContent"), "if (trip != null) {", "GuideSegmentButtons(", "} else {", "declarePrewalkArrival()", "journeyStageButton(", "\"guide-stop\"")
        inOrder(body(transitRows, "CurrentLegViewControls"), "if (GuideSession.trip != null) return", "if (state.phase == TransitPhase.arrived)")
        assertTrue("journeySheetButtons(phase, ui.failure, hasTrip = trip != null)" in journeySheet)
    }

    @Test fun `보기는 화면만 바꾸고, 시작은 세션의 한 입구를 화면마다 한 번 부른다`() {
        val viewers = listOf(
            transitSheet.substringAfter("val viewSegment: (Int, Boolean) -> Boolean = {").substringBefore("\n    }\n"),
            guideSheet.substringAfter("GuideSegmentButtons(").substringBefore("\n            }\n"),
            journeySheet.substringAfter("GuideSegmentButtons(").substringBefore("\n                }\n"),
            body(views, "view"),
        )
        for ((sheet, viewer) in listOf(transitSheet, guideSheet).zip(viewers)) {
            assertTrue("manualSegment = true" in viewer)
            assertEquals(1, count(sheet, "manualSegment = true"))
        }
        for (viewer in viewers) assertFalse(Regex("startSegment|startLeg|dispatch|announce").containsMatchIn(viewer), viewer)
        for (sheet in listOf(transitSheet, guideSheet, journeySheet)) assertEquals(1, count(sheet, """\bGuideSession\.viewAdjacentSegment\("""))
        inOrder(body(session, "viewAdjacentSegment"), "!= target) return false", "onView(newViewed", "segmentViewFeedback?.invoke(pressedNext)", "return true")
        assertEquals(1, count(session, """segmentViewFeedback\?\.invoke\("""))
        for (sheet in listOf(transitSheet, guideSheet, journeySheet)) assertEquals(1, count(sheet, """\bGuideSession\.startSegment\("""))
        assertEquals(0, count(transitRows, """\bGuideSession\.startSegment\("""))
    }

    @Test fun `안내 구간이 바뀌면 안내 중인 구간으로 돌아온다`() {
        for (sheet in listOf(guideSheet, journeySheet)) assertTrue("OnChange(guided) { _, _ -> segments.reset() }" in sheet)
        inOrder(
            transitSheet.substringAfter("OnChange(transitViewResetKey(ui))"),
            "val lost = ui.segmentsEnabled && guideSegmentRowLost(", "legChanged = old.legIndex != new.legIndex, viewing = viewedSegment != null,",
            "stepAfter = GuideSession.segmentStep(viewed = null)",
            "segmentRowLost[0] = if (lost) TransitPhaseKey(ui.state?.phase, ui.userTransitionSeq) else null", "viewedSegment = null",
        )
        inOrder(transitSheet.substringAfter("OnChange(TransitPhaseKey("), "val lostRow = segmentRowLost[0] == new", "segmentRowLost[0] = null", "landing.landTransition(old, new, ui.segmentsEnabled, lostRow,")
        assertTrue("rereadsLegLine = { viewedSegment != null }" in transitSheet, "이어 넘길 때만 비우고 다시 앉는다")
    }

    /** 한소네 실측(2026-12-26): 스크롤로 제목이 밀려난 채 비우면 비운 포커스가 구간 줄로 곧장 돌아가 착지가 무동작이 된다. */
    @Test fun `도보 시트는 제목을 화면에 들인 뒤에 포커스를 비운다`() {
        for (sheet in listOf(guideSheet, transitSheet)) {
            inOrder(sheet, "clearFocus = { clearSheetFocus(titleBring, focusManager) }", ".bringIntoViewRequester(titleBring)")
            assertEquals(0, count(sheet, """focusManager\.clearFocus\(\)"""))
        }
        inOrder(assign.substringAfter("suspend fun clearSheetFocus("), "revealRow(titleBring", "focusManager.clearFocus()")
    }

    /** 한소네 실측(2026-12-26): 시트가 다시 뜨는 동안 준 포커스는 커서를 데려오지 못한다. */
    @Test fun `역 상세에서 돌아온 세 시트는 창이 돌아온 뒤 비우고 앉는다`() {
        inOrder(assign.substringAfter("suspend fun landSheetReturn("), "awaitWindowFocused(", "delay(TransitSheetLanding.SHEET_REOPEN_SETTLE_MS)", "assignSheetLanding(", "clears = true")
        for (sheet in listOf(guideSheet, transitSheet, journeySheet)) assertEquals(1, count(sheet, """landSheetReturn\("""))
        // 「지금 여기는 어디?」 창으로 돌아올 때도 시트는 안내 화면으로 서고, 창 이름이 나온 뒤 넘어간다.
        inOrder(guideSheet, "mutableStateOf<GuidePage>(GuidePage.Tracking)", "if (back?.startsWith(HERE_RETURN_PREFIX) == true) {", "awaitWindowFocused {", "delay(TransitSheetLanding.SHEET_REOPEN_SETTLE_MS)", "page = GuidePage.Overview")
        inOrder(transitSheet, "if (control != null) {", "landing.onSheetReopening()", "\"placeReturn\"")
    }

    @Test fun `누른 버튼이 사라지는 자리는 시스템 배치를 기대한다`() {
        for (note in listOf("reboardPicker", "aboardPickStation", "recoveryGoal", "recoveryPick", "recoveryLoading", "recoveryWithdrawn", "destChangeCommitted", "destChangeStale", "destChangeCancel")) {
            assertTrue("\"$note\", expectsSystemPlacement = true)" in transitSheet, note)
        }
        for (note in listOf("reboardCancel", "recoveryCancel", "recoveryRetry", "aboardPicked", "aboardCancel", "expressBlocked")) {
            assertTrue("\"$note\", expectsSystemPlacement = true)" in transitRows, note)
        }
        assertTrue(viewPressRemovesButton(pressedNext = true, nextAfter = null, previousAfter = 1), "마지막 구간")
        assertTrue(viewPressRemovesButton(pressedNext = false, nextAfter = 1, previousAfter = null), "첫 구간")
        assertFalse(viewPressRemovesButton(pressedNext = true, nextAfter = 2, previousAfter = 0), "가운데 구간은 버튼이 남는다")
    }

    @Test fun `구간 줄 문장은 문맥 한 곳이 만든다`() {
        val line = body(trip, "lineText")
        inOrder(line, "\"transitGuide.segmentReview\"", "\"transitGuide.segmentPreview\"", "strings.get(ordinal", "\"transitGuide.segmentStationCount\"")
        assertFalse("stationCountAbout" in line || "overviewLegUpcoming" in line || "overviewLegDone" in line)
        assertTrue("trip?.lineText(index, guided = guidedIndex" in session)
        assertTrue("legLineText = { viewedSegment?.let { GuideSession.segmentLine(it, strings) }" in transitSheet, "착지 폴백도 같은 식")
    }

    // ── 다시 길찾기(D7) ──

    @Test fun `넓힌 판정은 문맥이 있을 때만 쓰고, 출발점은 문맥이 기억한 구간이다`() {
        val offered = transit.substringAfter("val recoveryOffered: Boolean").substringBefore("val recoveryLeg")
        inOrder(offered, "tripHost?.trip?.let { return guideRecoveryOffered(", "hasRidden = it.lastRide != null", "return transitRecoveryOffered(")
        inOrder(transit.substringAfter("val recoveryLeg: TransitGuideLeg?"), "?: return currentLeg", "guideRecoveryUsesLastRide(", "trip.lastRide else currentLeg")
        assertTrue("val leg = recoveryLeg" in body(transit, "startRecovery"))
        assertTrue("val leg = recoveryLeg" in body(transit, "recoverFrom"))
        inOrder(body(transitRows, "RecoveryControls"), "c.model.recoveryLeg?.let { leg ->", "StationPicker(")
    }

    @Test fun `하차 역을 지정한 복합 경로만 먼저 어디까지인지 묻고, 역 질문은 하나만 뜬다`() {
        val start = body(transit, "startRecovery")
        inOrder(start, "if (aboardStep == TransitAboardStep.pickStation) aboardStep = null", "goal ?: if (asksRecoveryGoal) null else PendingRecovery.Goal.transitEnd", "PendingRecovery.Phase.pickGoal", "transitRecoveryOrigin(leg)")
        assertEquals(2, count(start, """scheduleRecoveryPickTimeout\("""), "두 질문 모두 시한이 있다")
        assertTrue("asksRecoveryGoal: Boolean get() = tripHost?.trip?.alightDesignated == true" in transit)
        inOrder(body(transit, "recoverTo"), "!= PendingRecovery.Phase.pickGoal) return", "startRecovery(announcesLoading = false, goal = goal)")
        inOrder(
            body(transitRows, "RecoveryGoalPicker"),
            "\"transitGuide.recoveryAskGoal\"", ".headingText()", "trip.transitEnd.label", "recoverTo(PendingRecovery.Goal.transitEnd)", "trip.finalDest.label",
            "recoverTo(PendingRecovery.Goal.finalDest)", "\"transitGuide.recoveryCancel\"",
        )
    }

    @Test fun `저절로 넘기는 중이라는 신호는 배선 두 곳이 같다`() {
        assertEquals(2, count(session, """\.handingOff = \{ isHandingOff \}"""))
    }

    @Test fun `뒤에 구간이 있는가는 배선 두 곳이 같다`() {
        assertEquals(2, count(session, """\.leadsToNextSegment = \{ segmentStep\(viewed = null\)\.next != null \}"""))
    }

    @Test fun `결과 줄 없이 거두면 도착 화면의 자동 넘김을 다시 걸고, 결과 줄이 선 종료는 걸지 않는다`() {
        assertTrue("if (state?.phase == TransitPhase.arrived) tripHost?.transitArrived()" in body(transit, "resumeAfterRecovery"))
        assertTrue("resumeAfterRecovery()" in body(transit, "cancelRecovery"))
        for (name in listOf("prepareDestinationChange", "prepareAltRoutes")) assertTrue("if (invalidateRecovery()) resumeAfterRecovery()" in body(transit, name), name)
        inOrder(
            body(transit, "scheduleRecoveryPickTimeout"), "recoveryWithdrawnSeq += 1",
            "if (state?.phase == TransitPhase.arrived && tripHost?.transitArrived() == true) return@launch", "enterIdleIfDue()",
        )
        assertFalse(Regex("resumeAfterRecovery|transitArrived").containsMatchIn(body(transit, "finishRecovery")))
    }

    @Test fun `최종 목적지까지면 새 경로를 받은 뒤 복합 경로를 풀고, 경로 교체와 도보 인계보다 앞선다`() {
        val commit = body(transit, "commitRecovery")
        inOrder(
            commit, "buildTransitGuideRoute(newRoute)", "if (pending.goal == PendingRecovery.Goal.finalDest) tripHost?.leaveJourney()", "tripHost?.tripRouteReplaced(", "handoffHook(",
            "changeRoute(newRoute",
        )
        assertFalse(Regex("""destinationLabel = destinationLabel|dest = dest\b""").containsMatchIn(commit), "목적지는 고른 값에서만 온다")
        assertTrue("fetchTransitCandidates(origin = start, dest = end.dest)" in body(transit, "runRecovery"))
        inOrder(body(session, "leaveJourney"), "finishJourney(stopSessions = false)", "trip = trip?.withoutJourney()")
        inOrder(body(session, "acceptWalkHandoff"), "transit.walkHandoffEnd", "transit.recoveryWalksToFinalDest", "leaveJourney()", "transit.stop(")
        assertTrue("walkAvailable = c.ui.dest != null && c.model.recoveryWalkOffered" in transitRows)
    }
}
