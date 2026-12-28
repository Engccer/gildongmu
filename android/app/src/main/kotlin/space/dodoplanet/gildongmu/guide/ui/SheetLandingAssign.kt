package space.dodoplanet.gildongmu.guide.ui

import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusManager
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.onFocusChanged
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import space.dodoplanet.gildongmu.guide.GuideDiag

/*
 * 안내 시트의 대입 한 벌 — 도보·자동차 시트([GuideSheetLanding])와 대중교통 시트([TransitSheetLanding]), 장소 상세 복귀([landSheetReturn])가 함께 쓴다.
 * 순서는 비우기 → 간격 → 화면 안으로 들이기 → 포커스 → 600ms 뒤 한 번 더. 언제 앉을지(대기·사용자 이동·이월)는 각 착지 클래스가 정한다.
 */

// 같은 시트 안에서 구간을 넘길 때는 화면 교체를 기다린 뒤 250ms 재낭독 간격을 둔다.
internal const val SEGMENT_SETTLE_MS = 100L

// 한소네가 정보 행을 교체할 때 제목으로, 끝에서 버튼이 사라질 때 남은 구간 버튼이나 종료 버튼으로 커서를 옮긴다.
internal fun segmentSystemPlacement(tag: String?, buttonRemoved: Boolean, elapsed: Double): Boolean =
    elapsed <= GuideSheetLanding.SYSTEM_PLACEMENT_BURST_SECONDS &&
        when (tag) {
            "guide-title" -> true
            SEGMENT_PREVIOUS_TAG, SEGMENT_NEXT_TAG, "guide-stop", null -> buttonRemoved
            else -> false
        }

/**
 * 전경 복귀(A96) — 한소네가 커서를 돌려놓는 시각은 3.8초까지 흔들린다. 직후 1초는 어느 줄이든 시스템 배치이고, 그 뒤에는 떠나기 전 줄(`leftTag`)과 제목만
 * 시스템 배치다(실측). 다른 줄로 간 것은 사용자의 이동이다.
 */
internal class ForegroundReturn(private val leftTag: String?) {
    fun isSystemPlacement(tag: String?, elapsed: Double): Boolean =
        elapsed <= GuideSheetLanding.SYSTEM_PLACEMENT_BURST_SECONDS || tag == GUIDE_TITLE_RETURN || tag == leftTag
}

internal sealed interface SheetAssign {
    val attempts: Int

    /** 대입 직전에 잠겼거나 그 위에 다른 화면이 섰다. */
    data class Blocked(val reason: String, override val attempts: Int) : SheetAssign

    /** 대상이 그 사이 사라졌다. */
    data class Vanished(override val attempts: Int) : SheetAssign

    data class Done(val ok: Boolean, override val attempts: Int) : SheetAssign
}

internal suspend fun assignSheetLanding(
    /** 입력 포커스를 비우고 간격을 둔 뒤 주는가 — 이미 쥔 줄에 다시 요청하면 화면 읽기 커서가 오지 않는다. */
    clears: Boolean,
    blocker: () -> String?,
    exists: () -> Boolean,
    clearFocus: suspend () -> Unit,
    reveal: suspend () -> Unit,
    focus: () -> Boolean,
    sleep: suspend (Long) -> Unit,
): SheetAssign {
    for (attempt in 1..2) {
        if (attempt > 1) sleep(GuideSheetLanding.RETRY_DELAY_MS)
        blocker()?.let { return SheetAssign.Blocked(it, attempt) }
        if (!exists()) return SheetAssign.Vanished(attempt)
        if (attempt == 1 && clears) { clearFocus(); sleep(TransitSheetLanding.REREAD_GAP_MS) }
        reveal()
        if (focus()) return SheetAssign.Done(ok = true, attempts = attempt)
    }
    return SheetAssign.Done(ok = false, attempts = 2)
}

/** 화면 안으로 들인다 — 실패는 기록만 하고 대입으로 넘어간다. */
internal suspend fun revealRow(bring: BringIntoViewRequester, what: String) {
    try { bring.bringIntoView() } catch (e: CancellationException) { throw e } catch (e: Exception) { GuideDiag.log("reveal failed what=$what ${e::class.simpleName}") }
}

/**
 * 시트의 입력 포커스를 비운다. 터치 모드가 아닌 기기(한소네)는 비운 포커스를 화면에 **보이는** 첫 객체에 곧바로 되준다. 스크롤로 제목이 밀려나 있으면 그 객체가
 * 착지할 줄 자신일 수 있어 다시 준 포커스가 무동작이 된다 — 제목을 먼저 들인다.
 */
internal suspend fun clearSheetFocus(titleBring: BringIntoViewRequester, focusManager: FocusManager) {
    revealRow(titleBring, "title")
    focusManager.clearFocus()
}

/** 착지 대상이 입력 포커스를 쥐고 있는지 적는다. 한소네의 엔터는 접근성 누르기라 누른 버튼으로 입력 포커스가 옮겨 가지 않아, 한 번 앉은 줄이 계속 쥐고 있다. */
internal fun <K> Modifier.trackFocusHold(held: MutableSet<K>, key: K): Modifier =
    onFocusChanged { if (it.isFocused) held += key else held -= key }

/** 닫힌 대화상자·화면에서 이 창으로 포커스가 돌아올 때까지(상한 안에서). */
internal suspend fun awaitWindowFocused(isWindowFocused: () -> Boolean) {
    withTimeoutOrNull(TransitSheetLanding.DIALOG_RETURN_TIMEOUT_MS) { snapshotFlow(isWindowFocused).first { it } }
}

/**
 * 장소 상세에서 돌아온 시트의 착지 — 시트는 새 창이라 화면 읽기가 창 이름을 늦게 내고, 그 전에 준 포커스는 커서를 데려오지 못하거나 그 줄이
 * 읽히지 않는다(한소네). 창 이름이 나온 뒤 비우고 준다. 행에는 `bringIntoViewRequester(bring)`과 `landingTarget(requester)`가 함께 달려 있어야 한다.
 */
internal suspend fun landSheetReturn(isWindowFocused: () -> Boolean, clearFocus: suspend () -> Unit, bring: BringIntoViewRequester, requester: FocusRequester, what: String) {
    awaitWindowFocused(isWindowFocused)
    delay(TransitSheetLanding.SHEET_REOPEN_SETTLE_MS)
    val result = assignSheetLanding(
        clears = true, blocker = { null }, exists = { true }, clearFocus = clearFocus,
        reveal = { revealRow(bring, what) },
        focus = { runCatching { requester.requestFocus(FocusDirection.Enter) }.getOrDefault(false) },
        sleep = { delay(it) },
    )
    GuideDiag.log("returnFocus what=$what result=$result")
}
