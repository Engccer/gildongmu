package space.dodoplanet.gildongmu.guide.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import space.dodoplanet.gildongmu.a11y.landingTarget
import space.dodoplanet.gildongmu.a11y.mergedRow
import space.dodoplanet.gildongmu.a11y.selectionTick
import space.dodoplanet.gildongmu.a11y.tapTarget
import space.dodoplanet.gildongmu.directions.DisclosureRow
import space.dodoplanet.gildongmu.directions.Strings
import space.dodoplanet.gildongmu.guide.GuideSession
import space.dodoplanet.gildongmu.guide.TransitGuideTextRenderer
import space.dodoplanet.gildongmu.i18n.AppLocale
import space.dodoplanet.gildongmu.kit.GuideSegmentStep
import space.dodoplanet.gildongmu.kit.GuideSpeechClass
import space.dodoplanet.gildongmu.kit.StationPhoneResult
import space.dodoplanet.gildongmu.kit.TransitGuideLeg
import space.dodoplanet.gildongmu.kit.TransitGuideRoute
import space.dodoplanet.gildongmu.kit.models.TransitLegStop
import space.dodoplanet.gildongmu.kit.transitDisplayLeg
import space.dodoplanet.gildongmu.place.StationPhoneStore
import space.dodoplanet.gildongmu.place.callStationPhone
import space.dodoplanet.gildongmu.place.dial

/*
 * 구간 보기의 공용 뷰(E97 D6, spec `2026-12-26-e97-segment-view-and-auto-advance-design.md`, iOS `GuideSegmentViews.swift` 미러) — 도보·자동차 시트, 대중교통 시트, 복합 경로 시트가
 * 함께 쓴다. 넘겨 본 화면의 순서는 셋이 같다: 구간 줄(착지, 각 시트가 자기 착지 기구로 붙인다) → 「이 구간 안내 시작」 → 승차 구간이면 정차역 목록과 하차 준비 줄 →
 * 하단 고정 「이전 구간 보기」 → 「다음 구간 보기」 → 「안내 종료」.
 */

/** 정적 한 줄(한 줄 = 한 접근성 객체, 시각 분절 span 없음). `secondary`는 iOS `.secondary` 색. */
@Composable
internal fun StaticLine(text: String, tag: String, secondary: Boolean = false) {
    Text(
        text,
        Modifier.fillMaxWidth().mergedRow(tag).padding(vertical = 8.dp),
        style = MaterialTheme.typography.bodyLarge,
        color = if (secondary) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
    )
}

@Composable
internal fun SheetButton(label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Button(onClick = onClick, modifier = modifier.fillMaxWidth().padding(vertical = 4.dp).tapTarget()) { Text(label) }
}

internal const val SEGMENT_START_TAG = "transit-start-this-leg"
internal const val SEGMENT_NEXT_TAG = "transit-view-next"
internal const val SEGMENT_PREVIOUS_TAG = "transit-view-previous"
internal const val VIA_TOGGLE_TAG = "transit-via-toggle"
internal const val ALIGHT_PREP_TAG = "transit-alight-prep"
private const val VIA_ROW_PREFIX = "transit-via-"

/**
 * 안내 중인 구간으로 되돌아오며 커서가 있던 줄이 사라지는가(E97 D6) — 넘겨 보던 화면의 줄이나 펼쳐 둔 정차역이 그렇다. 제목·상태 문장·「안내 종료」에 있던 커서는 옮기지 않는다.
 * `legChanged`: 안내 구간이 바뀌었는가 — 그대로면(넘겨 보던 중 도착) 넘겨 보던 화면의 줄만 사라진다.
 * `viewing`: 바뀌기 직전에 다른 구간을 넘겨 보고 있었는가.
 * `stepAfter`: 돌아올 안내 중인 구간에서 하단에 남는 버튼들.
 */
fun guideSegmentRowLost(cursorTag: String?, legChanged: Boolean, viewing: Boolean, stepAfter: GuideSegmentStep): Boolean = when {
    cursorTag == null || !(legChanged || viewing) -> false
    cursorTag.startsWith(VIA_ROW_PREFIX) && cursorTag != VIA_TOGGLE_TAG -> true
    cursorTag == SEGMENT_PREVIOUS_TAG -> stepAfter.previous == null
    cursorTag == SEGMENT_NEXT_TAG -> stepAfter.next == null
    else -> viewing && cursorTag in setOf(
        TransitSheetControl.legLine.tag, SEGMENT_START_TAG, VIA_TOGGLE_TAG, ALIGHT_PREP_TAG,
    )
}

/** 안내 종료 바로 위 두 칸. 경계의 빈 칸에는 접근성 객체가 없다. */
@Composable
internal fun GuideSegmentButtons(step: GuideSegmentStep, strings: Strings, onView: (index: Int, pressedNext: Boolean) -> Boolean) {
    if (step.previous == null && step.next == null) return
    val haptics = LocalHapticFeedback.current
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        val previous = step.previous
        if (previous == null) Spacer(Modifier.weight(1f))
        else SegmentButton(strings.get("transitGuide.viewPrevLeg"), Modifier.weight(1f).testTag(SEGMENT_PREVIOUS_TAG)) {
            if (onView(previous, false)) haptics.selectionTick()
        }

        val next = step.next
        if (next == null) Spacer(Modifier.weight(1f))
        else SegmentButton(strings.get("transitGuide.viewNextLeg"), Modifier.weight(1f).testTag(SEGMENT_NEXT_TAG)) {
            if (onView(next, true)) haptics.selectionTick()
        }
    }
}

@Composable
private fun SegmentButton(label: String, modifier: Modifier, onClick: () -> Unit) {
    Button(onClick = onClick, modifier = modifier.padding(vertical = 4.dp).tapTarget()) {
        Text(label, textAlign = TextAlign.Center)
    }
}

/** 누른 보기 버튼이 그 누름으로 사라지는가 — 끝 구간에 닿으면 그 방향 버튼이 없어지고, 화면 읽기가 커서를 곧 다른 곳에 놓는다(그 이동은 사용자 이동이 아니다). */
internal fun viewPressRemovesButton(pressedNext: Boolean, nextAfter: Any?, previousAfter: Any?): Boolean = if (pressedNext) nextAfter == null else previousAfter == null

/** 넘겨 본 구간의 구간 줄 아래. `leg`는 승차 구간이면 그 구간, 도보·자동차 구간이면 null. */
@Composable
internal fun GuideViewedSegment(leg: TransitGuideLeg?, expanded: Boolean, setExpanded: (Boolean) -> Unit, rows: GuideRideRows, onStart: () -> Unit) {
    SheetButton(rows.strings.get("transitGuide.startThisLeg"), Modifier.testTag(SEGMENT_START_TAG), onStart)
    if (leg == null) return
    LegViaStopsRows(leg, hereIndex = null, expanded = expanded, setExpanded = setExpanded, rows = rows)
    LegAlightPrepRow(leg, rows)
}

/** 승차 구간의 줄이 읽는 값 묶음 — 세 시트가 자기 착지 요청자와 상세 열기를 넣어 만든다. */
class GuideRideRows(
    val strings: Strings,
    val renderer: TransitGuideTextRenderer,
    val isEn: Boolean,
    /** 역 상세에서 돌아올 줄의 요청자. */
    val requesterFor: (String) -> FocusRequester,
    /** 같은 키의 들이기 요청자 — 화면 밖일 수 있는 줄이 단다. */
    val bringFor: (String) -> BringIntoViewRequester,
    /** 역 상세를 연다(역, 노선 이름, 돌아올 줄의 표식). */
    val openStation: (stop: TransitLegStop, lineName: String, returnTo: String) -> Unit,
)

/**
 * 도보·자동차 시트와 복합 경로 시트의 넘겨 보기 상태(E97 D6). 대중교통 시트는 같은 값을 자기 상태로 들고 있다(목적지 상세·착지 이월과 함께 다룬다).
 * 역 상세는 스택 화면이라 시트의 컴포지션이 사라진다 — 여는 자리에서 [rememberForReturn]을 부르고, 돌아온 시트는 [restored]로 만든다.
 */
@Stable
class GuideSegmentViewState private constructor(viewed: Int?, expanded: Boolean) {
    /** 넘겨 본 순번. null이면 안내 중인 구간이다. */
    var viewed by mutableStateOf(viewed)
        private set
    var expanded by mutableStateOf(expanded)

    fun view(index: Int?) {
        viewed = index
        expanded = false
    }

    fun reset() {
        viewed = null
        expanded = false
    }

    fun rememberForReturn(guided: Int?, route: TransitGuideRoute?) {
        memo = Memo(viewed, expanded, guided, route)
    }

    private class Memo(val viewed: Int?, val expanded: Boolean, val guided: Int?, val route: TransitGuideRoute?)

    companion object {
        private var memo: Memo? = null

        /** 역 상세에서 돌아왔고 그 사이 안내 구간과 경로가 그대로면 보던 자리를, 아니면 안내 중인 구간을 보인다. 한 번 쓰면 사라진다. */
        fun restored(guided: Int?, route: TransitGuideRoute?): GuideSegmentViewState {
            val saved = memo
            memo = null
            return if (saved != null && saved.guided == guided && saved.route == route) GuideSegmentViewState(saved.viewed, saved.expanded)
            else GuideSegmentViewState(viewed = null, expanded = false)
        }
    }
}

/** 정차역 목록을 펼치는 순간 그 구간 역의 전화번호를 일괄 조회한다(E44 spec §6). 지하철 구간만. */
internal fun prefetchStationPhones(leg: TransitGuideLeg?) {
    if (leg?.mode == "subway") StationPhoneStore.shared.prefetch(stops = leg.viaStops, lineName = leg.lineName)
}

// ─────────────────────────────── 승차 구간의 줄 ───────────────────────────────

/**
 * 경유역 목록(iOS `TransitViaStopsRows`) — 펼침 행(라벨 = 「경유역 N개」, 접힘이 기본), 본문은 펼친 동안만. 단계 공개(더 보기) 비적용: 정적 텍스트라 절단 너머가
 * 행동을 바꾸지 않는다. **지하철 leg의 각 행은 행 전체가 그 역의 장소 상세를 여는 버튼**(E33)이고, 버스 leg는 종전 줄(정류장 상세는 범위 밖, spec §2).
 * `hereIndex`는 지금 있는 역의 자리다 — 넘겨 본 구간에는 없다(null).
 */
@Composable
internal fun LegViaStopsRows(leg: TransitGuideLeg, hereIndex: Int?, expanded: Boolean, setExpanded: (Boolean) -> Unit, rows: GuideRideRows) {
    if (leg.viaStops.isEmpty()) return
    val label = rows.strings.get(if (leg.mode == "subway") "transitGuide.viaStopsTrain" else "transitGuide.viaStopsBus", transitViaCount(leg))
    DisclosureRow(label, VIA_TOGGLE_TAG, expanded, onToggle = { setExpanded(!expanded) }, strings = rows.strings) {
        val display = transitDisplayLeg(leg, boardOverrideIndex = null)
        // `display.stops`는 `leg.viaStops.map(stopLabel)`이라 인덱스가 1:1 — 상세 진입은 원본 stop(좌표·ID).
        display.stops.indices.forEach { index ->
            val text = transitViaRowText(rows.renderer, rows.isEn, display, index, hereIndex)
            val key = "$VIA_ROW_PREFIX$index"
            if (leg.mode == "subway") {
                ViaStopStationRow(leg.viaStops[index], leg.lineName, text, key, rows, openable = true)
            } else {
                StaticLine(text, key)
            }
        }
    }
}

/**
 * 하차 준비 줄(E84, iOS `TransitAlightPrepRow`) — 내릴 문과 나갈 출구를 한 줄로. 정적 정보라 통지·착지가 없다. 문 위치도 출구도 없으면 줄이 없다(부재 문구를 만들지 않는다).
 */
@Composable
internal fun LegAlightPrepRow(leg: TransitGuideLeg, rows: GuideRideRows) {
    val display = transitDisplayLeg(leg, boardOverrideIndex = null)
    val text = transitAlightPrepText(leg, display, rows.isEn, AppLocale.current(LocalContext.current.resources), rows.strings) ?: return
    // 지하철이면 하차역 「전화 걸기」 작업 메뉴(E95 ②, iOS 행 뿌리 밀기 버튼의 안드로이드 관용) — 경유역 행과 같은 하위 컴포저블이라 저장소를 시트 본문이
    // 읽지 않는다. 줄이 역 하나라 라벨에 이름을 넣지 않는다. 줄을 누르는 동작(상세 열기)은 없다.
    val alight = leg.viaStops.lastOrNull()
    if (leg.mode == "subway" && alight != null) ViaStopStationRow(alight, leg.lineName, text, ALIGHT_PREP_TAG, rows, openable = false)
    else StaticLine(text, ALIGHT_PREP_TAG)
}

/**
 * 지하철 경유역 행(E33 행 전체 버튼 + E44 「전화 걸기」, E72부터 작업 메뉴). **액션은 저장소 상태와 무관하게 항상 하나**이고 라벨만 갈린다(E45 판정 ⑤ — 번호가
 * 확정된 행에만 두면 「번호 없음」·「찾는 중」·「조회 실패」가 전부 액션 부재로 뭉개져 3상태가 사라진다). 저장소는 이 하위 컴포저블만 구독한다 — 번호 도착이
 * 시트 본문 재구성이 되지 않게. 행이 떠 있는 동안(앱이 보이는 동안만) 저장소를 신선하게 유지한다(`keepFresh`, iOS 행의 `recheckSeconds` 루프).
 */
@Composable
private fun ViaStopStationRow(
    stop: TransitLegStop,
    lineName: String,
    text: String,
    key: String,
    rows: GuideRideRows,
    /** 행 전체가 그 역 상세를 여는가. 하차 준비 줄(E95 ②)은 false — 작업 메뉴 「전화 걸기」만 얹는다(iOS `onOpen: nil`). 기본값 없음. */
    openable: Boolean,
) {
    val context = LocalContext.current
    val store = StationPhoneStore.shared
    val results by store.results.collectAsState()
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(stop.name, lineName, lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { store.keepFresh(stop.name, stop.lat, stop.lng, lineName) }
    }
    val representative = StationPhoneStore.key(stop.name, stop.lat, stop.lng, lineName)?.let { results[it] } is StationPhoneResult.Representative
    val callLabel = rows.strings.get(transitViaCallLabelKey(representative))
    val call = CustomAccessibilityAction(callLabel) {
        val model = GuideSession.transit
        model.touchUserAction()
        // 브리핑 로터와 같은 창구 — 번호면 걸고, 그 밖이면 3상태를 통지로 알린다. 시트엔 live region이 없어(가드 ⑨) 모델의 TTS 한 채널로 말한다.
        callStationPhone(store, stop, lineName, context::dial)?.let { notice ->
            model.announceExternalResult(context.getString(notice.text), highPriority = true, speechClass = GuideSpeechClass.actionable, haptic = notice.haptic.toGuideHaptic())
        }
        true
    }
    val base = Modifier.fillMaxWidth()
        .bringIntoViewRequester(rows.bringFor(key))
        .landingTarget(rows.requesterFor(key))
    Text(
        text,
        (if (openable) base.clickable(role = Role.Button) { rows.openStation(stop, lineName, key) } else base.focusable()) // 누르지 않는 줄도 키보드 순회에 남는다(StaticLine과 같다)
            .testTag(key)
            .semantics(mergeDescendants = true) { customActions = listOf(call) }
            .padding(vertical = 12.dp),
        style = MaterialTheme.typography.bodyLarge,
    )
}
