package space.dodoplanet.gildongmu.guide.ui

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import space.dodoplanet.gildongmu.guide.GuideDiag

/**
 * 안내 시트의 행 — 정보 행 셋(첫 정보 행 후보, 순서가 곧 우선순위: 화면의 행 순서 그대로)과 제목 줄 경로 새로고침(착지 대상이 아니라 "커서가 사라지는
 * 버튼 위에 있었는가"를 읽는 자리). 직선거리 주석·아랫줄은 후보가 아니다(E57 spec §2.1).
 */
enum class SheetRow(val tag: String) {
    remaining("guide-remaining"), liveTop("guide-live-top"), status("guide-status"), refresh("guide-refresh"),
    /** 「출구로 나왔어요」(E84) — 착지 대상이 아니라 커서가 앉은 행을 아는 자리(iOS `.exitRelease`). */
    exitRelease("guide-exit-release"),
    /** 넘겨 본 구간의 줄(E97 D6) — 넘겨 보는 동안에는 정보 행이 없어 첫 정보 행 착지가 모두 이 줄로 온다. */
    segmentLine("guide-segment-line");

    companion object {
        val infoRows = listOf(segmentLine, remaining, liveTop, status)

        /** 커서가 앉은 채 사라지면 첫 정보 행으로 옮기는 행(iOS `presentInfoRows`) — 정보 행 셋과 「출구로 나왔어요」(E84, 출구 대기 창이 fix로 닫히면 버튼이
         * 사라진다), 경로 새로고침(E75, 최종 접근 진입·간략 강등이 버튼을 내린다). */
        val lossRecoveryRows = infoRows + exitRelease + refresh

        /** 초점 노드의 고정 표식(testTag = 리소스 id) → 행. 낭독 문장은 10m마다 바뀌어 표식으로 가른다. */
        fun forTag(tag: String?): SheetRow? = entries.firstOrNull { it.tag == tag }
    }
}

/**
 * 안내 시트 첫 정보 행 착지(E57, spec `2026-09-30-guide-sheet-info-row-landing-design.md` 안드로이드 이식). 시트가 열리거나 띠바에서 돌아오거나
 * 사용자 전이가 끝나면 커서를 **첫 정보 행**(남은 거리 → 윗줄 → 상태 문장)에 앉힌다. 입구는 [request] 하나다.
 *
 * - 경로 조회 중이면 조회가 끝날 때까지(상한 20초 — 넘기면 착지하지 않는다), 그다음 **안내가 낸 문장이 모두 끝날 때까지** 기다린다(상한 12초). 안드로이드는
 *   안내 문장이 앱 TTS 한 채널이라 끝을 발화 완료 콜백으로 직접 안다(`WalkGuideModel.announcementsSettled`) — iOS의 게시 장부가 필요 없다.
 * - E97 수동 구간 보기와 복귀는 음성을 기다리지 않는다. 재대입까지 사용자 이동을 지켜본다.
 * - 기다리는 동안 사용자가 커서를 옮겼으면 착지하지 않는다. 신호는 시트 윈도의 접근성 초점·입력 초점 이동이고([onA11yFocus]), 시스템이 커서를 두는
 *   요청(시트 표시·페이지 닫힘·전경 복귀·누른 버튼이 사라지는 전이 — 요청자가 `expectsSystemPlacement`로 밝힌다)만 직후 1초의 묶음과 창(2.5초) 안의
 *   **첫 이동 한 번**을 세지 않는다.
 * - 배경에선 대입하지 않고 전경 복귀에 한 번 다시 요청한다([onForegroundReturn], 복귀 요청은 모델이 복귀 상환을 낸 뒤에 온다). 배경 판정은 대입 시점의
 *   실제 앱 상태다(대기 끝·400ms 뒤·재시도 전) — 컴포지션 효과는 배경에서 프레임 시계가 멈춰 배경 전환을 보지 못한다.
 * - 커서가 앉아 있던 정보 행이 사라지면(이탈 확정·최종 접근 진입·간략 강등) 그 시점의 첫 정보 행으로 옮긴다([onRowsChanged]).
 *
 * Compose 밖의 일반 클래스라 JVM이 시간을 돌려 검증한다(`GuideSheetLandingTest`). 메인 스레드 전용(동기화 없음).
 */
class GuideSheetLanding(
    private val scope: CoroutineScope,
    /** 단조 시각(초). */
    private val clock: () -> Double,
    private val awaitingRoute: () -> Boolean,
    private val announcementsSettled: () -> Boolean,
    private val isForeground: () -> Boolean,
    /** 추적 중이고 종료 화면이 아닌가. */
    private val isTracking: () -> Boolean,
    private val rowExists: (SheetRow) -> Boolean,
    /** 행이 입력 포커스를 이미 쥐고 있는가 — 쥔 줄에 다시 요청하면 화면 읽기 커서가 오지 않는다. */
    private val holdsFocus: (SheetRow) -> Boolean,
    /** 입력 포커스를 비운다([clearSheetFocus]). */
    private val clearFocus: suspend () -> Unit,
    /** 행을 화면 안으로 들인다 — 화면 밖 행의 포커스 이동은 한소네 커서가 따르지 않는다. */
    private val reveal: suspend (SheetRow) -> Unit,
    /** 대입 — 초점을 받지 못했으면 false(`requestFocus(FocusDirection.Enter)`의 Boolean). 지연은 여기서 두지 않는다(이 클래스가 400ms를 센다). */
    private val focus: (SheetRow) -> Boolean,
    private val log: (String) -> Unit = { GuideDiag.log(it) },
    private val sleep: suspend (Long) -> Unit = { delay(it) },
) {
    private class Pending(val since: Double, val note: String, val expectsSystemPlacement: Boolean, val manualSegment: Boolean, val awaitsWindowName: Boolean = false, val foregroundReturn: ForegroundReturn? = null) {
        var systemPlacementSeen = !expectsSystemPlacement
        var movedAfter: Double? = null
    }

    private var pending: Pending? = null
    private var job: Job? = null
    private var deferredNote: String? = null
    private var cursorTag: String? = null

    /** 접근성 커서가 지금 앉은 행(시트 윈도의 초점 이벤트로 안다). 모르면 null. */
    var cursorRow: SheetRow? = null
        private set

    /**
     * 첫 정보 행 착지 요청 — 시트 열림·띠바 복귀·사용자 전이·소실 복구·전경 복귀의 공통 입구. 새 요청이 앞 요청을 대신한다(latest-wins).
     * `expectsSystemPlacement`(기본값 없음): 시스템이 곧 커서를 둘 요청인가(시트 표시·페이지 닫힘·전경 복귀·누른 버튼이 사라짐) — 참이면 창 안 첫 이동 한 번을 시스템
     * 배치로 보고 세지 않는다. 시트 안 버튼 전이·소실 복구는 거짓(사용자의 첫 스와이프를 삼키지 않는다). `awaitsWindowName`: 화면 읽기가
     * 창 이름을 낸 뒤에 앉는가(띠바에서 펼침·전경 복귀).
     */
    fun request(note: String, expectsSystemPlacement: Boolean, manualSegment: Boolean = false, awaitsWindowName: Boolean = false) =
        start(Pending(clock(), note, expectsSystemPlacement, manualSegment, awaitsWindowName))

    private fun start(p: Pending) {
        job?.cancel()
        pending = p
        job = scope.launch {
            run(p)
            if (pending === p) pending = null
        }
    }

    private suspend fun run(p: Pending) {
        val start = clock()
        while (awaitingRoute()) {
            if (clock() - start >= ROUTE_WAIT_SECONDS) {
                if (pending === p) pending = null
                log("sheetFocus sheet=beacon target=pending reason=timeout note=${p.note}")
                return
            }
            sleep(POLL_MS)
        }
        var speechWait = "settled"
        if (p.manualSegment) {
            sleep(SEGMENT_SETTLE_MS)
            speechWait = "skipped"
        } else {
            val speechStart = clock()
            while (!announcementsSettled()) {
                if ((clock() - speechStart) * 1000 >= SPEECH_WAIT_MS) { speechWait = "cap"; break }
                sleep(POLL_MS)
            }
        }
        // 화면 읽기가 늦게 내는 창 이름이 착지한 줄을 덮는다(A96) — 창 이름이 나온 뒤에 앉는다.
        if (p.awaitsWindowName) sleep((TransitSheetLanding.SHEET_REOPEN_SETTLE_MS - ((clock() - p.since) * 1000).toLong()).coerceAtLeast(0))
        if (pending !== p) return
        if (!p.manualSegment) pending = null
        if (!isTracking()) return
        val waitedMs = ((clock() - p.since) * 1000).toInt()
        p.movedAfter?.let { moved ->
            log("sheetFocus sheet=beacon target=pending reason=userMoved movedMs=${(moved * 1000).toInt()} waitedMs=$waitedMs note=${p.note}")
            return
        }
        land(p, waitedMs, speechWait)
    }

    private suspend fun land(p: Pending, waitedMs: Int, speechWait: String) {
        val note = p.note
        if (!isForeground()) { defer(note, "wait"); return }
        if (!p.manualSegment) sleep(LAND_DELAY_MS)
        // 대입 직전 전경 재확인 — 400ms 사이 잠겼으면 이월한다.
        if (!isForeground()) { defer(note, "inFlight"); return }
        val row = SheetRow.infoRows.firstOrNull(rowExists)
        if (row == null) {
            log("sheetFocus sheet=beacon target=none reason=noInfoRow note=$note")
            return
        }
        // 구간 줄은 늘 비운다: 이어 넘기면 같은 줄의 문장만 바뀐다.
        val result = assignSheetLanding(
            clears = p.manualSegment || p.awaitsWindowName || row == SheetRow.segmentLine || (holdsFocus(row) && cursorRow != row),
            blocker = { if (isForeground()) null else "background" }, exists = { rowExists(row) },
            clearFocus = clearFocus, reveal = { reveal(row) }, focus = { focus(row) }, sleep = sleep,
        )
        if (result is SheetAssign.Blocked) { defer(note, "inFlight"); return }
        val ok = (result as? SheetAssign.Done)?.ok == true
        val attempts = result.attempts
        if (ok) { cursorRow = row; cursorTag = row.tag }
        log("sheetFocus sheet=beacon target=$row landed=$ok attempts=$attempts waitedMs=$waitedMs speechWait=$speechWait actual=${cursorRow?.name ?: "none"} note=$note")
    }

    private fun defer(note: String, phase: String) {
        deferredNote = note
        log("sheetFocus sheet=beacon target=pending reason=background deferred=true phase=$phase note=$note")
    }

    /**
     * 시트 윈도의 접근성 초점·입력 초점 이동 — `row`는 그 노드가 정보 행·경로 새로고침이면 그 행, 아니면 null. 대기 중이면 사용자 이동으로 센다(시스템
     * 배치를 기대한 요청이면 창 안 첫 이동은 제외).
     */
    fun onA11yFocus(row: SheetRow?, tag: String? = row?.tag) {
        cursorRow = row
        cursorTag = tag
        val p = pending ?: return
        val elapsed = clock() - p.since
        if (p.foregroundReturn != null) { if (!p.foregroundReturn.isSystemPlacement(tag, elapsed) && p.movedAfter == null) p.movedAfter = elapsed; return }
        if (p.manualSegment) {
            val placement = segmentSystemPlacement(tag, p.expectsSystemPlacement, elapsed)
            log("segmentFocus tag=$tag system=$placement elapsedMs=${(elapsed * 1000).toInt()}")
            if (placement) return
            // 사용자가 다른 줄로 이동하면 재시도와 대체 낭독도 취소한다.
            pending = null
            job?.cancel()
            return
        }
        // 착지 자신의 대입이 낸 초점 이벤트는 대기 밖이라(대기는 대입 전에 끝난다) 여기 오지 않는다.
        // 요청 직후의 묶음은 몇 번이든 시스템 배치다(한소네 실측: 누른 버튼이 사라진 뒤 408·466ms). 사람이 쓸 수 없는 간격이다.
        if (p.expectsSystemPlacement && elapsed <= SYSTEM_PLACEMENT_BURST_SECONDS) { p.systemPlacementSeen = true; return }
        if (!p.systemPlacementSeen && elapsed <= SYSTEM_PLACEMENT_SECONDS) p.systemPlacementSeen = true
        else if (p.movedAfter == null) p.movedAfter = elapsed
    }

    /**
     * 정보 행 집합이 바뀌었다 — 커서가 앉아 있던 행이 사라졌으면 그 시점의 첫 정보 행으로(spec §3.4). 판정은 바인딩의 변화가 아니라 **행 집합이
     * 바뀌는 순간의 커서 행**이다. 스와이프로 떠난 경우는 커서가 그 행에 없어 걸리지 않는다. 같은 커밋이 낸 통지(이탈 경고 등)가 끝난 뒤에 앉는다.
     */
    fun onRowsChanged(old: Set<SheetRow>, new: Set<SheetRow>) {
        val row = cursorRow ?: return
        if (row !in SheetRow.lossRecoveryRows || row !in old || row in new || !isTracking()) return
        // 수동 전환이 직접 옮기는 구간 줄과 원래 정보 행의 교체를 소실 복구로 덮지 않는다.
        if (pending?.manualSegment == true && (SheetRow.segmentLine in old) != (SheetRow.segmentLine in new)) return
        request("lost=$row", expectsSystemPlacement = false)
    }

    /** 전경 복귀 — 모델이 복귀 상환을 낸 뒤에 온다(그 발화가 끝난 뒤 앉는다). 이월된 착지가 있을 때만. */
    fun onForegroundReturn() {
        deferredNote ?: return
        deferredNote = null
        start(Pending(clock(), "deferred", expectsSystemPlacement = true, manualSegment = false, awaitsWindowName = true, foregroundReturn = ForegroundReturn(cursorTag)))
    }

    /** 시트 컴포지션이 떠난다(최소화·도착 화면) — 대기를 끊는다. 이월 표식도 버린다(띠바 복귀는 새 요청이다). */
    fun dispose() {
        job?.cancel()
        pending = null
        deferredNote = null
    }

    companion object {
        /** 경로 조회 대기 상한 — 위치 대기 15초 + 조회 왕복. 넘기면 착지하지 않는다. */
        const val ROUTE_WAIT_SECONDS = 20.0
        /** 안내 발화가 끝나기를 기다리는 상한(ms). 첫 안내를 담은 긴 요약도 이 안에 끝난다. */
        const val SPEECH_WAIT_MS = 12_000L
        /** 대기를 세운 뒤 첫 초점 이동을 시스템 배치로 인정하는 창(초). */
        const val SYSTEM_PLACEMENT_SECONDS = 2.5
        /** 시스템 배치 묶음(초) — 이 안의 이동은 몇 번이든 세지 않는다. */
        const val SYSTEM_PLACEMENT_BURST_SECONDS = 1.0
        const val POLL_MS = 100L
        /** 시트 표시 애니메이션 뒤 대입(`land` 관용구 동형). */
        const val LAND_DELAY_MS = 400L
        const val RETRY_DELAY_MS = 600L
    }
}
