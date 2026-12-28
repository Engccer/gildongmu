package space.dodoplanet.gildongmu.guide.ui

import android.os.SystemClock
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.ModalBottomSheetProperties
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import space.dodoplanet.gildongmu.guide.sheetTitleTexts
import space.dodoplanet.gildongmu.kit.bilingualName
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import space.dodoplanet.gildongmu.AppConfig
import space.dodoplanet.gildongmu.a11y.BodyLine
import space.dodoplanet.gildongmu.a11y.HeadingLine
import space.dodoplanet.gildongmu.a11y.LocalModalOpen
import space.dodoplanet.gildongmu.a11y.landingTarget
import space.dodoplanet.gildongmu.a11y.mergedRow
import space.dodoplanet.gildongmu.a11y.requesterFor
import space.dodoplanet.gildongmu.a11y.tapTarget
import space.dodoplanet.gildongmu.directions.DirectionsFieldTarget
import space.dodoplanet.gildongmu.directions.EndpointPicker
import space.dodoplanet.gildongmu.directions.EndpointSearchContent
import space.dodoplanet.gildongmu.directions.Strings
import space.dodoplanet.gildongmu.directions.guideDestinationPhone
import space.dodoplanet.gildongmu.directions.noteDestination
import space.dodoplanet.gildongmu.place.dial
import space.dodoplanet.gildongmu.directions.resourceStrings
import space.dodoplanet.gildongmu.guide.GuideDiag
import space.dodoplanet.gildongmu.guide.GuideFormSync
import space.dodoplanet.gildongmu.guide.GuideMode
import space.dodoplanet.gildongmu.guide.GuideScreenKind
import space.dodoplanet.gildongmu.guide.GuideSession
import space.dodoplanet.gildongmu.guide.GuideSessionKind
import space.dodoplanet.gildongmu.guide.GuideText
import space.dodoplanet.gildongmu.guide.SessionEndKind
import space.dodoplanet.gildongmu.guide.WalkGuideUiState
import space.dodoplanet.gildongmu.kit.TransitLabel
import space.dodoplanet.gildongmu.kit.transitPrewalkArrivedButtonLine
import space.dodoplanet.gildongmu.i18n.AppLocale
import space.dodoplanet.gildongmu.kit.BeaconDest
import space.dodoplanet.gildongmu.kit.DirectionsEndpoint
import space.dodoplanet.gildongmu.kit.JourneyEvent
import space.dodoplanet.gildongmu.kit.JourneyPhase
import space.dodoplanet.gildongmu.kit.JourneyStage
import space.dodoplanet.gildongmu.kit.RecentSearchStore
import space.dodoplanet.gildongmu.kit.SearchService
import space.dodoplanet.gildongmu.kit.WalkHealth
import space.dodoplanet.gildongmu.kit.guideDestinationPlace
import space.dodoplanet.gildongmu.kit.joinText
import space.dodoplanet.gildongmu.kit.models.Place
import space.dodoplanet.gildongmu.kit.transitStopPlace
import space.dodoplanet.gildongmu.nearby.SceneButtonSection
import space.dodoplanet.gildongmu.storage.SharedPreferencesStore

/** 안내 시트가 앱 골격에 요청하는 이동 둘 — 설정(E31 체중)·장소 상세 중첩(M4b). `AppRoot`가 NavController로 채운다. */
class GuideNav(
    val onOpenSettings: () -> Unit,
    /**
     * 장소 상세 push(`openGuidePlace`) — 시트 최소화·재개·재개 착지(`returnTo`)는 그쪽 몫. `stationLineHint`는 경유역 상세의 전화 조회 노선 힌트(E44, 대중교통 시트만 싣고
     * 도보·자동차 호출부는 `null`을 명시한다 — 기본값이 없다).
     */
    val onOpenPlace: (place: Place, showsDirectionsEntry: Boolean, returnTo: String, stationLineHint: String?) -> Unit,
)

/**
 * 안내 시트(spec §7-3~§7-5, iOS `BeaconTrackingSheet` 도보부). 시트를 내리는 제스처(뒤로·스와이프)는 **최소화**이고 종료는
 * 최하단 고정 버튼뿐(N1). live region이 없다(§5-3 — 문장은 TTS 한 채널). 착지: 새로 열림·띠바 복귀·사용자 전이(경로 새로고침 채택·대안 채택·경유지
 * 삭제·목적지/경유지 검색에서 고름)·전경 복귀 = **첫 정보 행**(E57 `GuideSheetLanding`, 경로 조회와 안내 발화가 끝난 뒤), 장소 상세 복귀 = 그 자리,
 * 조망 닫힘 = 「지금 여기는 어디?」 버튼, 고르지 않고 닫은 메뉴·검색 = 제목, 도착 전이 = 종료 문장. 텍스트 행은 `mergedRow`, 버튼은 `landingTarget`.
 * 안내 중 변경(M4b spec 2026-09-27 §4): 조망·대안 프리뷰·끝점 검색은 **같은 시트 안의 페이지**다(시트는 자기 윈도라 그 위에 시트를 또 올리는 것보다
 * TalkBack 스코프를 한 곳에 가둔다). 장소 상세만 스택 화면(시트를 접고 push → 복귀 시 재개).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GuideSheet(ui: WalkGuideUiState, strings: Strings, nav: GuideNav) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    // 바깥 탭 접기를 끈다(2026-11-21 위원장 판정: 시트 줄이 「안내 종료」에서 끝난다). 머티리얼 스크림은 바깥 탭 처리와 「시트 닫기」 시맨틱을 한
    // 수식어로 달아(1.5.0) 이 설정이 둘을 함께 없앤다. 남는 접기는 「안내 시트 접기」 버튼, 뒤로 가기, 아래로 끌기(`ReleaseNoticeSheet` 선례).
    ModalBottomSheet(onDismissRequest = { GuideSession.isMinimized = true }, sheetState = sheetState, dragHandle = null, properties = ModalBottomSheetProperties(shouldDismissOnClickOutside = false)) {
        Box(Modifier.keepSheetOnReaderScroll()) {
            if (ui.arrivalDest != null) EndScreen(ui, strings, nav) else TrackingContent(ui, strings, nav)
        }
    }
}

/** 시트 안 페이지(M4b §4). 뒤로는 한 단계 위로. */
private sealed interface GuidePage {
    data object Tracking : GuidePage
    data object Overview : GuidePage
    data object AltPreview : GuidePage
    data class Search(val target: DirectionsFieldTarget) : GuidePage
}

/** 제목 메뉴 항목(iOS `GuideTitleMenu` — 전화 걸기 → 목적지 바꾸기 → 장소 상세, 2026-11-21 위원장 판정으로 아이폰 순서). 순서가 읽기 순서다(순수 함수로 잠근다). */
enum class GuideTitleMenuItem(val key: String, val tag: String) {
    call("android.place.call", "guide-menu-call"),
    change("android.guide.destMenuChange", "guide-menu-change"),
    detail("android.guide.destMenuDetail", "guide-menu-detail"),
}

/**
 * 「전화 걸기」(E90)는 목적지 전화번호를 알 때만 서고 언제나 첫 항목이다 — 번호를 모르면 항목이 없다(죽은 항목 금지). 「목적지 바꾸기」는 여정 중이면 없다
 * (iOS `onChangeDestination == nil` — 여정은 목적지가 계획의 일부), 항목이 하나만 남아도 메뉴 모양은 그대로다. ⚠ `inJourney`는 기본값 없음.
 */
fun guideTitleMenuItems(destinationPhone: String?, inJourney: Boolean): List<GuideTitleMenuItem> =
    listOfNotNull(
        GuideTitleMenuItem.call.takeIf { !destinationPhone.isNullOrEmpty() },
        GuideTitleMenuItem.change.takeIf { !inJourney },
        GuideTitleMenuItem.detail,
    )

/** 여정 단계 버튼(iOS `journeyStageButton`) — 택시 단계 동안만 서는 한 개. 키는 안내 문자열 표, 이벤트는 누르면 보내는 여정 사건. */
enum class JourneyStageButton(val key: String, val tag: String, val event: JourneyEvent) {
    taxiDropped("android.journey.taxiDropped", "guide-journey-taxi-dropped", JourneyEvent.TaxiDropped),
    taxiBoarded("android.journey.taxiBoarded", "guide-journey-taxi-boarded", JourneyEvent.TaxiBoarded),
}

/** 도보·자동차 시트의 여정 단계 버튼 판정 — `Running(taxiIn)`이면 「자동차에서 내렸어요」, `Running(egress)`이면 「자동차에 탔어요」, 그 밖(준비 중·실패·여정 없음)은 없다. */
fun journeyStageButton(phase: JourneyPhase?): JourneyStageButton? = when ((phase as? JourneyPhase.Running)?.stage) {
    JourneyStage.taxiIn -> JourneyStageButton.taxiDropped
    JourneyStage.egress -> JourneyStageButton.taxiBoarded
    else -> null
}

/**
 * 행이 지금 렌더되는가 — 렌더 조건의 **정본**이다(행 렌더와 착지 판정이 같은 함수를 읽는다, iOS `rowExists`의 사본 문제를 구조로 막는다). 종료
 * 화면이면 전부 거짓. `viewing`(기본값 없음): 다른 구간을 넘겨 보는 중인가(E97 D6) — 그동안은 안내 중인 구간의 줄이 하나도 없고 구간 줄만 선다.
 * 제목 줄의 경로 새로고침은 넘겨 보는 동안에도 선다(제목 줄은 그대로다).
 */
fun sheetRowExists(ui: WalkGuideUiState, row: SheetRow, viewing: Boolean): Boolean {
    if (!ui.isTracking || ui.arrivalDest != null) return false
    if (row == SheetRow.refresh) return ui.canRequestDifferentRoute
    if (viewing || row == SheetRow.segmentLine) return viewing && row == SheetRow.segmentLine
    val detail = ui.mode == GuideMode.detail
    return when (row) {
        SheetRow.remaining -> detail && !ui.offRoute && !ui.remainingText.isNullOrEmpty()
        SheetRow.liveTop -> detail && !ui.liveTopText.isNullOrEmpty()
        // 출구 대기(E84) 동안은 출구 줄이 상태 행 자리를 쓴다(iOS `statusRowText`) — 모델의 statusText와 무관하게 선다.
        SheetRow.status -> if (ui.exitHoldExit != null) !detail else ui.statusText.isNotEmpty() && (!detail || ui.liveTopText.isNullOrEmpty())
        SheetRow.exitRelease -> !detail && ui.exitHoldExit != null
        SheetRow.refresh, SheetRow.segmentLine -> false  // 위에서 갈렸다
    }
}

@Composable
private fun TrackingContent(ui: WalkGuideUiState, strings: Strings, nav: GuideNav) {
    val context = LocalContext.current
    // 여정(E70) — 단계 버튼과 여정 중 숨김(목적지 바꾸기·경유지)의 근거. 여정이 있으면 `journeyUi`가 null이 아니다.
    val journeyUi by GuideSession.journeyUi.collectAsState()
    val inJourney = journeyUi != null
    // 목적지 전화번호(E90) — 전화번호부가 제목의 이름·좌표로 안다. 세션 통로를 타지 않는다.
    val destinationPhone = remember(ui.dest, ui.destinationLabel) { AppConfig.placePhoneBook.guideDestinationPhone(ui.dest, ui.destinationLabel) }
    val titleFocus = remember { FocusRequester() }
    val progressFocus = remember { FocusRequester() }
    val rowFocus = remember { SheetRow.infoRows.associateWith { FocusRequester() } }
    val sceneFocus = remember { mutableMapOf<String, FocusRequester>() }
    val requesterFor: (String) -> FocusRequester = { key -> if (key == GUIDE_TITLE_RETURN) titleFocus else sceneFocus.getOrPut(key) { FocusRequester() } }
    var page by remember { mutableStateOf<GuidePage>(GuidePage.Tracking) }
    LaunchedEffect(page) { if (page == GuidePage.Tracking && GuideSession.pendingSheetReturn?.startsWith(HERE_RETURN_PREFIX) != true) GuideSession.closeHereScene() }
    // 접근성 커서가 앉은 노드의 표식 — 창의 조회 중 줄이 사라질 때 읽는다(관찰자는 윈도에 하나뿐이라 여기서 받아 넘긴다).
    val cursorTag = remember { arrayOfNulls<String>(1) }
    // 넘겨 보기(E97 D6)는 화면 상태다. 안내 중인 구간은 위에서 수집한 상태가 바뀔 때마다 다시 센다.
    val trip = GuideSession.trip
    val guided = GuideSession.guidedIndex
    val segments = remember { GuideSegmentViewState.restored(guided, trip?.route) }
    val viewing = segments.viewed != null
    val rowBring = remember { mutableMapOf<String, BringIntoViewRequester>() }
    val titleBring = remember { BringIntoViewRequester() }
    val infoBring = remember { SheetRow.infoRows.associateWith { BringIntoViewRequester() } }
    val infoHeld = remember { mutableSetOf<SheetRow>() }
    val infoRowTarget: (SheetRow) -> Modifier = { row -> Modifier.bringIntoViewRequester(infoBring.getValue(row)).trackFocusHold(infoHeld, row) }
    val windowInfo by rememberUpdatedState(LocalWindowInfo.current)
    // 착지 요청 세대(페이지가 바뀐 뒤 그 페이지의 요소가 컴포지션에 올라온 다음 대입한다).
    var landTitleSeq by remember { mutableIntStateOf(0) }
    var landProgressSeq by remember { mutableIntStateOf(0) }
    // 조망 진입 착지 = 헤더(Tracking에서 들어옴) 또는 [대안 경로 보기](프리뷰에서 돌아옴). 조망은 돌아올 때 새로 컴포즈되므로 착지를 그 진입 효과 한 곳이
    // 고른다 — 부모에 따로 착지 효과를 두면 두 착지가 갈려 헤더가 이긴다(리뷰 MAJOR, iOS는 중첩 시트라 트리거로 복원된다).
    var overviewReturnsFromPreview by remember { mutableStateOf(false) }
    // 첫 정보 행 착지(E57) — 시트 열림·띠바 복귀·사용자 전이·소실 복구·전경 복귀의 한 입구. 판정 입력은 모델의 최신 상태를 읽는다.
    val scope = rememberCoroutineScope()
    val focusManager by rememberUpdatedState(LocalFocusManager.current)
    val landing = remember {
        GuideSheetLanding(
            scope = scope,
            clock = { SystemClock.elapsedRealtime() / 1000.0 },
            // 출구 대기(E84)는 몇 분짜리 창이라 조회를 기다리지 않는다: 출구 줄에 바로 앉는다(iOS `requestInfoLanding`).
            awaitingRoute = { segments.viewed == null && GuideSession.walk.ui.value.let { it.awaitingRoute && it.exitHoldExit == null } },
            announcementsSettled = { GuideSession.walk.announcementsSettled() },
            isForeground = { GuideSession.inForeground },
            isTracking = { GuideSession.walk.ui.value.let { it.isTracking && it.arrivalDest == null } },
            rowExists = { row -> page == GuidePage.Tracking && sheetRowExists(GuideSession.walk.ui.value, row, segments.viewed != null) },
            holdsFocus = { it in infoHeld },
            clearFocus = { clearSheetFocus(titleBring, focusManager) },
            reveal = { row -> revealRow(infoBring.getValue(row), row.name) },
            // 성패는 `requestFocus(FocusDirection.Enter)`의 Boolean(`ChatLanding` 관용구) — 초점을 못 받으면 600ms 뒤 한 번 더.
            focus = { row -> runCatching { rowFocus.getValue(row).requestFocus(FocusDirection.Enter) }.getOrDefault(false) },
        )
    }
    DisposableEffect(Unit) { onDispose { landing.dispose() } }
    // 사용자 전이 뒤 시트 안 페이지가 닫히면 그 결과의 첫 정보 행으로(조망 채택·검색에서 고름 — iOS 자식 시트 onDismiss 동형). 고르지 않고 닫으면 제목.
    // 페이지가 닫히면 시스템이 커서를 새 페이지에 둔다 — 그 첫 이동 한 번은 사용자 이동으로 세지 않는다.
    val toTracking: (String?) -> Unit = { note -> page = GuidePage.Tracking; if (note != null) landing.request(note, expectsSystemPlacement = true) else landTitleSeq += 1 }

    BackHandler(enabled = page != GuidePage.Tracking) {
        when (page) {
            GuidePage.AltPreview -> { overviewReturnsFromPreview = true; page = GuidePage.Overview }
            GuidePage.Overview -> { page = GuidePage.Tracking; landProgressSeq++ }
            is GuidePage.Search -> toTracking(null)
            GuidePage.Tracking -> Unit
        }
    }

    // 스크린 리더 커서가 어느 행에 앉았는가 — 대기 중 사용자 이동·소실 복구·자동 채택 판정(시트 윈도의 초점 노드를 고정 표식으로 가린다. 표식은
    // 아래 `testTagsAsResourceId`가 리소스 id로 낸다).
    ObserveA11yFocus { tag -> cursorTag[0] = tag; landing.onA11yFocus(SheetRow.forTag(tag)?.takeIf { sheetRowExists(GuideSession.walk.ui.value, it, segments.viewed != null) }, tag) }

    // 진입 착지: 장소 상세(M4b 중첩)에서 돌아왔으면 그 자리(제목·주변 확인 행), 아니면 첫 정보 행(새로 열림·띠바 복귀 — E57 위원장 판정 Q1). 새로 열림은
    // 경로 조회 중이라 조회와 시작 요약을 기다리고, 띠바 복귀는 경로가 있어 곧장 앉는다(말하는 안내 문장이 있으면 그 끝까지).
    LaunchedEffect(Unit) {
        val back = GuideSession.pendingSheetReturn
        if (back?.startsWith(HERE_RETURN_PREFIX) == true) {
            // 「지금 여기는 어디?」 창에서 연 장소 상세 — 그 창으로 돌아간다(착지는 창이 한다). 시트가 이 창으로 곧장 뜨면 한소네에서 창 이름이 착지한 줄을
            // 덮는다. 안내 화면으로 세우고 창 이름이 나온 뒤 넘어간다.
            awaitWindowFocused { windowInfo.isWindowFocused }
            delay(TransitSheetLanding.SHEET_REOPEN_SETTLE_MS)
            // 기다리는 사이 사용자가 연 화면(검색)은 바꾸지 않는다. 표식을 비워야 안내 화면으로 돌아올 때 창의 조회가 닫힌다.
            if (GuideSession.pendingSheetReturn == back) {
                if (page == GuidePage.Tracking) page = GuidePage.Overview else GuideSession.pendingSheetReturn = null
            }
        } else if (back != null) {
            GuideSession.pendingSheetReturn = null
            // 돌아온 자리의 행이 없으면(앵커가 바뀌어 장면이 새로 시작됐다) 제목으로 물러난다 — 없는 키에 착지하면 커서가 어디에도 가지 않는다.
            val bring = rowBring[back]
            if (bring != null) landSheetReturn({ windowInfo.isWindowFocused }, { clearSheetFocus(titleBring, focusManager) }, bring, requesterFor(back), "장소 상세 복귀")
            else land(sceneFocus[back] ?: titleFocus, "장소 상세 복귀")
        } else {
            landing.request("open", expectsSystemPlacement = true, awaitsWindowName = GuideSession.consumeExpandedFromBand(GuideScreenKind.beacon))
        }
    }
    // 경로 새로고침 채택(E75): 경로를 바꾸는 제목 줄 동작은 새 경로의 첫 정보 행에 앉는다(채택 통지가 끝난 뒤). 실패는 무이동 — 커서는 버튼에 남는다.
    OnChange(ui.differentRouteAdoptedSeq) { _, _ -> if (page == GuidePage.Tracking) landing.request("differentRoute", expectsSystemPlacement = false) }
    // 대안 채택 성공(iOS `variantAdoptedSeq`): 조망·프리뷰가 통째로 사라지는 전이 — 닫고 첫 정보 행으로. 조망이 이미 닫힌 뒤 채택이 끝났으면(낡음 폴백) 곧장
    // 요청한다. 컴포지션 진입 값은 착지하지 않는다(전이에만).
    // 프리뷰가 사용자 조작 밖에서 비워지면(자동 채택·경유지 도착·최종 접근 — 원인 쪽이 이미 통지했다) 조망으로 물러나 [대안 경로 보기]에, 조망도 사라졌으면
    // 제목에 착지한다(iOS는 헤더가 "조회 중"에 갇히는 잠재 결함 — 옮기지 않는다, 설계 리뷰 #3). 두 신호는 모델의 한 동기 블록에서 바뀌므로 한 번에 본다.
    var seenAdopted by remember { mutableIntStateOf(ui.variantAdoptedSeq) }
    var wasAltOpen by remember { mutableStateOf(ui.altPreviewOpen) }
    LaunchedEffect(ui.variantAdoptedSeq, ui.altPreviewOpen) {
        val adopted = ui.variantAdoptedSeq != seenAdopted
        val dropped = wasAltOpen && !ui.altPreviewOpen && page == GuidePage.AltPreview
        seenAdopted = ui.variantAdoptedSeq
        wasAltOpen = ui.altPreviewOpen
        when {
            adopted -> if (page == GuidePage.Overview || page == GuidePage.AltPreview) toTracking("variantAdopted") else if (page == GuidePage.Tracking) landing.request("variantAdopted", expectsSystemPlacement = false)
            dropped -> if (ui.routeStepDescriptions != null) { overviewReturnsFromPreview = true; page = GuidePage.Overview } else toTracking(null)
        }
    }
    // 소실 복구(E57 §3.4): 커서가 앉아 있던 정보 행이 사라지면 그 시점의 첫 정보 행으로 — 판정은 행 집합이 바뀌는 순간의 커서 행이다.
    val presentRows = SheetRow.lossRecoveryRows.filter { sheetRowExists(ui, it, viewing) }.toSet()
    var lastRows by remember { mutableStateOf(presentRows) }
    LaunchedEffect(presentRows) {
        val old = lastRows
        lastRows = presentRows
        if (page == GuidePage.Tracking) landing.onRowsChanged(old, presentRows)
    }
    // 배경 경계: 착지가 대입 시점의 앱 상태로 이월하고(배경에선 프레임 시계가 멈춰 효과가 전환을 보지 못한다), 전경 복귀는 모델이 복귀 상환을 낸 뒤의
    // 신호에서 다시 요청한다(그 발화가 끝난 뒤 앉는다).
    var seenReturn by remember { mutableIntStateOf(GuideSession.sheetReturnSeq) }
    LaunchedEffect(GuideSession.sheetReturnSeq) {
        if (GuideSession.sheetReturnSeq == seenReturn) return@LaunchedEffect
        seenReturn = GuideSession.sheetReturnSeq
        landing.onForegroundReturn()
    }
    // 안내 구간이 바뀌면 안내 중인 구간으로 돌아온다(E97 D6). 커서가 구간 줄에 있었으면 위의 소실 복구가 첫 정보 행으로 옮긴다.
    OnChange(guided) { _, _ -> segments.reset() }
    OnChange(segments.expanded) { _, expanded -> if (expanded) prefetchStationPhones(segments.viewed?.let { trip?.legAt(it) }) }
    LaunchedEffect(landTitleSeq) { if (landTitleSeq > 0) land(titleFocus, "시트 제목") }
    LaunchedEffect(landProgressSeq) { if (landProgressSeq > 0) land(progressFocus, "지금 여기는 어디 버튼") }

    when (val p = page) {
        GuidePage.Overview -> {
            OverviewPage(ui, strings, overviewReturnsFromPreview, nav, cursorTag = { cursorTag[0] }, onViewAlternative = { page = GuidePage.AltPreview }, onClose = { page = GuidePage.Tracking; landProgressSeq++ })
            return
        }
        GuidePage.AltPreview -> {
            AltPreviewPage(ui, strings, onClose = { overviewReturnsFromPreview = true; page = GuidePage.Overview })
            return
        }
        is GuidePage.Search -> {
            SearchPage(p.target, onDone = toTracking)
            return
        }
        GuidePage.Tracking -> Unit
    }
    // 행 표식을 리소스 id로 낸다 — 초점 관찰이 커서가 앉은 행을 이것으로 가린다(`ObserveA11yFocus`).
    Column(Modifier.fillMaxSize().semantics { testTagsAsResourceId = true }) {
        // 정보 띠(E81): 스크롤 칸의 보이는 높이를 재서 띠 셋에 나눠 준다(`InfoBandColumn`).
        BoxWithConstraints(Modifier.weight(1f)) {
        InfoBandColumn(viewportHeight = constraints.maxHeight, modifier = Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
            Row(Modifier.fillMaxWidth().bringIntoViewRequester(titleBring), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    // 목적지는 앱의 다른 자리와 같은 병기(E94 넷째 웨이브 3): 시각 `Roman (한글)`, 낭독은 괄호 앞까지.
                    val (titleVisual, titleSpoken) = sheetTitleTexts(ui, AppLocale.current(context.resources), strings)
                    GuideTitleMenu(
                        title = titleVisual,
                        spokenTitle = titleSpoken,
                        strings = strings,
                        items = guideTitleMenuItems(destinationPhone, inJourney),
                        focus = titleFocus,
                        onSelect = { item ->
                            when (item) {
                                GuideTitleMenuItem.call -> destinationPhone?.let { phone ->
                                    // 장소 상세 전화 줄과 같은 창구(다이얼러). 메뉴가 닫혔으니 커서를 제목으로 되돌린다(받는 앱이 없을 때도 같다).
                                    context.dial(phone)
                                    landTitleSeq++
                                }
                                GuideTitleMenuItem.detail -> ui.dest?.let { nav.onOpenPlace(guideDestinationPlace(it, ui.destinationLabel, destinationPhone), false, GUIDE_TITLE_RETURN, null) }
                                GuideTitleMenuItem.change -> page = GuidePage.Search(DirectionsFieldTarget.to)
                            }
                        },
                        onDismissWithoutChoice = { landTitleSeq++ },
                        onOpenChange = {},  // 도보 시트엔 저절로 서는 창이 없다
                    )
                }
                // 경로 새로고침(E75) — 읽기 순서는 제목 → 새로고침 → 접기. 조회 중에도 라벨은 그대로이고 접수 문장이 상태 신호다.
                if (sheetRowExists(ui, SheetRow.refresh, viewing)) {
                    IconButton(onClick = { GuideSession.walk.requestDifferentRoute() }, modifier = Modifier.size(48.dp).testTag(SheetRow.refresh.tag)) {
                        Icon(Icons.Filled.Refresh, contentDescription = strings.get("android.guide.differentRoute"))
                    }
                }
                // 접기 버튼은 착지 대상이 아니다(E57 — 띠바 복귀도 첫 정보 행).
                IconButton(onClick = { GuideSession.isMinimized = true }, modifier = Modifier.size(48.dp).testTag("guide-minimize")) {
                    Icon(Icons.Filled.KeyboardArrowDown, contentDescription = strings.get("guide.minimize"))
                }
            }
            val viewed = segments.viewed
            if (viewed != null) {
                // 넘겨 본 화면(E97 D6): 남은 거리·지금 할 행동·주변 확인은 안내 중인 구간의 것이라 내린다.
                if (sheetRowExists(ui, SheetRow.segmentLine, viewing)) {
                    Text(
                        GuideSession.segmentLine(viewed, strings),
                        infoRowTarget(SheetRow.segmentLine).fillMaxWidth().mergedRow(SheetRow.segmentLine.tag, focus = rowFocus.getValue(SheetRow.segmentLine)).padding(vertical = 8.dp),
                        style = MaterialTheme.typography.bodyLarge,
                    )
                }
                val ride = GuideRideRows(
                    strings, GuideSession.transit.renderer, GuideSession.transit.transitGuideIsEn, requesterFor = requesterFor, bringFor = { rowBring.bringFor(it) },
                    openStation = { stop, lineName, returnTo ->
                        segments.rememberForReturn(guided, trip?.route)
                        nav.onOpenPlace(transitStopPlace(stop), false, returnTo, lineName)
                    },
                )
                GuideViewedSegment(trip?.legAt(viewed), segments.expanded, { segments.expanded = it }, ride) { GuideSession.startSegment(viewed) }
            } else {
            // 경유지(N4, iOS 위원장 판정: 목적지 메뉴와 「지금 여기는 어디?」 사이) — 라벨이 곧 상태. ko 전용(상세 조회가 없는 로케일엔 두지 않는다).
            if (GuideSession.walk.waypointAvailable()) {
                val waypoint = ui.waypointLabel
                Button(
                    onClick = { page = GuidePage.Search(DirectionsFieldTarget.via) },
                    modifier = Modifier.fillMaxWidth().tapTarget().testTag("guide-waypoint"),
                ) { Text(if (waypoint != null) strings.get("android.guide.waypointChange", waypoint) else strings.get("directions.addVia")) }
                if (waypoint != null) {
                    // 누르면 자신이 사라진다 — 새 경로의 첫 정보 행으로(E57, 재조회와 삭제 통지가 끝난 뒤).
                    Button(
                        onClick = { if (GuideSession.walk.removeWaypoint()) { GuideFormSync.postWaypointCleared(); landing.request("waypointRemoved", expectsSystemPlacement = false) } },
                        modifier = Modifier.fillMaxWidth().tapTarget().testTag("guide-waypoint-remove"),
                    ) { Text(strings.get("android.guide.waypointRemove")) }
                }
            }
            // 「지금 여기는 어디?」(E75): 모든 모드에서 창을 연다 — 진행(구간 목록·대안 경로) 뒤에 지금 위치 주변이 잇는다.
            Button(
                onClick = { overviewReturnsFromPreview = false; GuideSession.openHereScene(); page = GuidePage.Overview },
                modifier = Modifier.fillMaxWidth().tapTarget().landingTarget(progressFocus).testTag("guide-where-now"),
            ) { Text(strings.get("android.guide.whereNow")) }
            // 직선거리 주석은 출구 대기(E84)와 경로 조회 대기(시작·경유지·목적지 바꾸기) 중 숨긴다: 아직 거리를 안내하지 않는다(iOS 동형).
            // 조회 대기 중엔 그 자리에 기존 문장 「경로를 조회하고 있습니다.」(E94h 위원장 판정 2026-12-03). 화면 줄이라 통지로 다시 싣지 않는다.
            if (ui.mode == GuideMode.brief && ui.exitHoldExit == null && ui.awaitingRoute) BodyLine(strings.get("android.guide.destChangedFetching"), "guide-route-fetching")
            if (ui.mode == GuideMode.brief && ui.exitHoldExit == null && !ui.awaitingRoute) BodyLine(strings.get("beacon.straightLineNote"), "guide-brief-note")
            // 정보 행 셋(첫 정보 행 후보, 이 순서가 곧 착지 우선순위) — 렌더 조건은 `sheetRowExists` 한 곳.
            // 정보 띠(E81): 남은 거리 1 : 지금 할 행동(윗줄 또는 상태 문장) 2 : 다음 예고 1. 줄을 더하지 않고 키우기만 한다.
            val detail = ui.mode == GuideMode.detail
            if (sheetRowExists(ui, SheetRow.remaining, viewing)) InfoRow(ui.remainingText.orEmpty(), SheetRow.remaining, detail, rowFocus, infoRowTarget)
            // 자동차 "현재 도로, {이름}"(E56, iOS 동형) — 주행 중 "지금 어느 도로"가 정보다. 착지 후보·정보 띠가 아닌 고정 줄이고, 이탈 중엔 숨긴다.
            if (detail && ui.sessionKind == GuideSessionKind.car && !ui.offRoute) {
                ui.currentRoadText?.let { BodyLine(it, "guide-current-road") }
            }
            if (sheetRowExists(ui, SheetRow.liveTop, viewing)) InfoRow(ui.liveTopText.orEmpty(), SheetRow.liveTop, detail, rowFocus, infoRowTarget)
            if (detail) {
                ui.liveNextText?.takeIf { it.isNotEmpty() }?.let { BandText(it, "guide-live-next", InfoBand.next, detail, focus = null, target = Modifier) }
            }
            if (sheetRowExists(ui, SheetRow.status, viewing)) InfoRow(statusLine(ui, strings), SheetRow.status, detail, rowFocus, infoRowTarget)
            // 「출구로 나왔어요」(E84): 위치가 잡히기를 기다리지 않고 지금 경로를 조회한다. 출구 줄 바로 다음. 버튼이 사라지는 전이라 첫 정보 행에 앉는다.
            if (sheetRowExists(ui, SheetRow.exitRelease, viewing)) {
                Button(
                    onClick = { GuideSession.walk.declareExitedStation(); landing.request("exitDeclared", expectsSystemPlacement = false) },
                    modifier = Modifier.fillMaxWidth().tapTarget().testTag(SheetRow.exitRelease.tag),
                ) { Text(strings.get("android.guide.exitHoldRelease")) }
            }
            if (ui.soundDegraded) BodyLine(strings.get("android.guide.mediaVolumeZero"), "guide-sound-volume")
            if (ui.focusDenied) BodyLine(strings.get("android.guide.focusDenied"), "guide-sound-focus")
            if (ui.ttsUnavailable) BodyLine(strings.get("android.guide.ttsUnavailable"), "guide-sound-tts")
            if (ui.isSilenced) BodyLine(strings.get("android.beacon.soundUnavailable"), "guide-sound-silenced")
            }
        }
        }
        // 앞뒤 구간 보기(E97 D6)가 아래 선언 버튼들을 대신한다: 도착을 앱이 모르면 다음 구간을 보고 거기서 시작한다.
        if (trip != null) {
            GuideSegmentButtons(GuideSession.segmentStep(segments.viewed), strings) { index, pressedNext ->
                GuideSession.viewAdjacentSegment(segments.viewed, index, pressedNext) { viewed, buttonRemoved ->
                    segments.view(viewed)
                    landing.request(if (viewed == null) "segmentReturn" else "segmentView", expectsSystemPlacement = buttonRemoved, manualSegment = true)
                }
            }
        } else {
        // 승차 전 도보(A25 §4.3): 도착 판정이 닿지 않을 때의 사용자 선언. 라벨에 역명을 넣어 무엇을 선언하는지 말한다(오조작 방지의 1선).
        ui.prewalkTarget?.let { station ->
            Button(
                onClick = { GuideSession.walk.declarePrewalkArrival() },
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp).tapTarget().testTag("guide-prewalk-arrived"),
            ) { Text(prewalkArrivedButtonLabel(station)) }
        }
        // 여정 단계 버튼(E70 §6.3): 「안내 종료」 바로 위. 누르면 자신이 사라지는 전이지만 iOS처럼 커서를 따로 옮기지 않는다 — 다음 단계 시트가 착지를 맡는다.
        journeyStageButton(journeyUi?.phase)?.let { stageButton ->
            Button(
                onClick = { GuideSession.journeyAction(stageButton.event) },
                modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp).tapTarget().testTag(stageButton.tag),
            ) { Text(strings.get(stageButton.key)) }
        }
        }
        // 「안내 종료」는 두 배 높이(E81 판정 3·6) — 화면 맨 아래를 짚으면 바로 닿는다.
        Button(
            onClick = { GuideSession.walk.stopByUser() },
            modifier = Modifier.fillMaxWidth().padding(16.dp).defaultMinSize(minHeight = GuideStopTallHeight).testTag("guide-stop"),
        ) { Text(strings.get("beacon.stop")) }
    }
}

/** 상태 행 문장 — 출구 대기면 「N번 출구로 나가기」(iOS `statusRowText`), 주기 예고면 "다음 안내," 라벨을 붙인다. */
internal fun statusLine(ui: WalkGuideUiState, strings: Strings): String =
    if (ui.exitHoldExit != null) strings.get("android.guide.exitHoldAction", ui.exitHoldExit)
    else if (ui.statusIsNextPreview) strings.get("guide.progressNext", ui.statusText) else ui.statusText

/** 승차 전 도보 「{역} 도착」 버튼 라벨(iOS `transitPrewalkArrivedButtonLine` + 렌더러). */
private fun prewalkArrivedButtonLabel(station: TransitLabel): String =
    GuideSession.transit.renderer.render(transitPrewalkArrivedButtonLine(GuideSession.transit.transitGuideIsEn, station))

/** 착지 대상 정보 행 = 정보 띠(E81) 하나 + 착지 requester, 표식은 행의 고정 tag. 낭독은 보이는 글자 그대로(A75). */
@Composable
private fun InfoRow(text: String, row: SheetRow, detail: Boolean, focus: Map<SheetRow, FocusRequester>, target: (SheetRow) -> Modifier) {
    val band = if (row == SheetRow.remaining) InfoBand.remaining else InfoBand.action
    BandText(text, row.tag, band, detail, focus.getValue(row), target(row))
}

/** 정보 띠(E81, iOS `BeaconTrackingSheet.InfoBand`). 지금 할 행동 자리는 상세의 윗줄과 간략·보조의 상태 문장이 번갈아 쓴다(함께 서지 않는다). */
internal enum class InfoBand { remaining, action, next }

/** 띠의 몫(합 4, iOS `bandWeight`). 남은 거리·다음 예고는 있을 때 1씩, 나머지는 전부 지금 할 행동이다. */
internal fun infoBandWeight(band: InfoBand, present: Set<InfoBand>): Int = when (band) {
    InfoBand.remaining, InfoBand.next -> 1
    InfoBand.action -> 4 - (if (InfoBand.remaining in present) 1 else 0) - (if (InfoBand.next in present) 1 else 0)
}

/** 「안내 종료」 두 배 높이(종전 48dp의 두 배, iOS `GuideStopButton(tall:)`). */
internal val GuideStopTallHeight = 96.dp

/**
 * 띠 한 줄 = 접근성 객체 하나. 높이를 키운 띠 **전체**가 그 객체라 빈 곳을 짚어도 읽힌다(병합 노드가 바깥 `Box`에 있고 글자는 그 자식).
 * 배정 높이는 [InfoBandColumn]이 최소 높이 제약으로 준다 — 글자를 줄이거나 자르지 않고, 큰 글자면 넘쳐 스크롤된다.
 */
@Composable
private fun BandText(text: String, tag: String, band: InfoBand, detail: Boolean, focus: FocusRequester?, target: Modifier) {
    val style = when (band) {
        InfoBand.remaining, InfoBand.next -> MaterialTheme.typography.titleLarge
        InfoBand.action -> if (detail) MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.SemiBold) else MaterialTheme.typography.headlineSmall
    }
    val color = if (band == InfoBand.next) MaterialTheme.colorScheme.onSurfaceVariant else Color.Unspecified
    Box(target.layoutId(band).fillMaxWidth().mergedRow(tag, focus = focus).padding(vertical = 8.dp), contentAlignment = Alignment.CenterStart) {
        Text(text, style = style, color = color)
    }
}

/**
 * 정보 띠 배치(E81): 위에서 아래로 쌓는 `Column`과 같되, 띠가 아닌 줄을 먼저 재고 **보이는 높이 - 고정 줄**을 띠 셋이
 * 남은 거리 1 : 지금 할 행동 2 : 다음 예고 1로 나눠 최소 높이로 갖는다. 없는 띠의 몫은 지금 할 행동이 받는다(합 4).
 * iOS는 두 측정값이 서로 다른 순간에 갱신돼 120ms 뒤 재계산(`scheduleRebalance`)이 필요했지만, 여기는 한 측정 패스에서 고정 줄을
 * 먼저 재므로 되먹임이 없다. 줄 수·순서는 자식 그대로라 접근성 객체 수와 스와이프 순서가 바뀌지 않는다.
 */
@Composable
private fun InfoBandColumn(viewportHeight: Int, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Layout(content, modifier) { measurables, constraints ->
        val loose = constraints.copy(minHeight = 0, maxHeight = Constraints.Infinity)
        val bands = measurables.map { it.layoutId as? InfoBand }
        val fixed = measurables.mapIndexed { i, m -> if (bands[i] == null) m.measure(loose) else null }
        val present = bands.filterNotNull().toSet()
        val viewport = if (viewportHeight == Constraints.Infinity) 0 else viewportHeight
        val total = (viewport - fixed.sumOf { it?.height ?: 0 }).coerceAtLeast(0)
        val placeables = measurables.mapIndexed { i, m ->
            fixed[i] ?: run {
                // 몫이 줄 하한(48dp)보다 작아도 하한은 지킨다 — 최소 제약이 0보다 크면 `mergedRow`의 `defaultMinSize`가 꺼진다.
                m.measure(loose.copy(minHeight = maxOf(total * infoBandWeight(bands[i]!!, present) / 4, 48.dp.roundToPx())))
            }
        }
        val width = placeables.maxOfOrNull { it.width }?.coerceIn(constraints.minWidth, constraints.maxWidth) ?: constraints.minWidth
        layout(width, placeables.sumOf { it.height }.coerceAtLeast(constraints.minHeight)) {
            var y = 0
            for (p in placeables) { p.placeRelative(0, y); y += p.height }
        }
    }
}

/**
 * 제목 메뉴(iOS `GuideTitleMenu`): 제목 행이 **헤딩 + 버튼** 한 객체(라벨 = 종전 제목, 헤딩 점프 보존)이고 누르면 두 항목 메뉴. 고르지 않고 닫으면 호출부가
 * 제목으로 되돌린다(팝업이 닫힌 뒤 커서가 어디로 갈지 시스템에 맡기지 않는다). `onOpenChange`: 메뉴가 떠 있는가 — 대중교통 시트의 도착 창이 기다린다(A93). 착지 requester는 clickable의 focusable 앞.
 */
@Composable
internal fun GuideTitleMenu(title: String, spokenTitle: String? = null, strings: Strings, items: List<GuideTitleMenuItem>, focus: FocusRequester, onSelect: (GuideTitleMenuItem) -> Unit, onDismissWithoutChoice: () -> Unit, onOpenChange: (Boolean) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    val firstItemFocus = remember { FocusRequester() }
    // 메뉴가 열리면 첫 항목에 착지한다 — 팝업 윈도로 커서를 옮기는 것은 TalkBack 관례이지 보장이 아니다(설계 리뷰 #10).
    LaunchedEffect(expanded) { if (expanded) land(firstItemFocus, "제목 메뉴 첫 항목") }
    // 항목이 페이지를 바꾸면 이 컴포저블이 사라지므로 닫힘은 정리 자리에서도 알린다.
    DisposableEffect(expanded) {
        onOpenChange(expanded)
        onDispose { onOpenChange(false) }
    }
    Text(
        title,
        Modifier
            .fillMaxWidth()
            .landingTarget(focus)
            .clickable(role = Role.Button) { expanded = true }
            .testTag("guide-title")
            .defaultMinSize(minHeight = 48.dp)
            .padding(top = 12.dp, bottom = 4.dp)
            .semantics(mergeDescendants = true) { heading(); spokenTitle?.let { contentDescription = it } },
        style = MaterialTheme.typography.titleMedium,
    )
    DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false; onDismissWithoutChoice() }) {
        items.forEachIndexed { i, item ->
            DropdownMenuItem(
                text = { Text(strings.get(item.key)) },
                onClick = { expanded = false; onSelect(item) },
                modifier = (if (i == 0) Modifier.landingTarget(firstItemFocus) else Modifier).testTag(item.tag),
            )
        }
    }
}

/**
 * 조망 페이지(「지금 여기는 어디?」, iOS `GuideOverviewSheet` 도보부): 헤더 = `progressText()`(진입 착지 — 낭독이 곧 조망 문장), 행, [대안 경로 보기](다른 줄이 있는
 * 상세 세션만, 행 목록 뒤 — 조망의 주 목적을 밀지 않는다), 지금 위치 주변([HereSurroundingsRows]), 닫기 두 곳.
 */
@Composable
private fun OverviewPage(ui: WalkGuideUiState, strings: Strings, returnsFromPreview: Boolean, nav: GuideNav, cursorTag: () -> String?, onViewAlternative: () -> Unit, onClose: () -> Unit) {
    val headerFocus = remember { FocusRequester() }
    val viewAltFocus = remember { FocusRequester() }
    val header = remember(ui) { GuideSession.walk.progressText() }
    val hereFocus = remember { mutableMapOf<String, FocusRequester>() }
    val hereBring = remember { mutableMapOf<String, BringIntoViewRequester>() }
    // 진입 착지는 여기 한 곳. 프리뷰에서 돌아왔는데 버튼이 없으면(최종 접근 등으로 노출이 꺼졌다) 헤더로 물러난다 — 없는 버튼에 착지하면 커서가 어디에도 가지 않는다.
    // 주변 장소의 상세에서 돌아왔으면 그 행이다.
    LaunchedEffect(Unit) {
        val back = GuideSession.pendingSheetReturn?.takeIf { it.startsWith(HERE_RETURN_PREFIX) }?.removePrefix(HERE_RETURN_PREFIX)
        if (back != null) {
            GuideSession.pendingSheetReturn = null
            val bring = hereBring[back]
            if (bring != null) landRevealed(bring, hereFocus.requesterFor(back), "장소 상세 복귀")
            else land(headerFocus, "조망 헤더")
        } else if (returnsFromPreview && ui.alternativePreviewAvailable) land(viewAltFocus, "대안 경로 보기 버튼") else land(headerFocus, "조망 헤더")
    }
    // 행 표식을 리소스 id로 낸다 — 커서가 조회 중 줄에 있었는지를 이것으로 가린다.
    Column(Modifier.fillMaxSize().semantics { testTagsAsResourceId = true }.verticalScroll(rememberScrollState()).padding(16.dp)) {
        Button(onClick = onClose, modifier = Modifier.fillMaxWidth().tapTarget().testTag("guide-overview-close-top")) { Text(strings.get("actions.close")) }
        HeadingLine(header, "guide-overview-header", focus = headerFocus)
        val steps = ui.routeStepDescriptions.orEmpty()
        val waypointRow = ui.routeWaypointRow
        steps.forEachIndexed { i, desc ->
            if (waypointRow != null && waypointRow.first == i) BodyLine(waypointRow.second, "guide-overview-waypoint")
            val line = if (ui.currentStepIndex == i) strings.get("android.guide.routeListCurrent", desc) else desc
            BodyLine(line, "guide-overview-step-$i")
        }
        if (ui.alternativePreviewAvailable) {
            Button(onClick = onViewAlternative, modifier = Modifier.fillMaxWidth().tapTarget().landingTarget(viewAltFocus).testTag("guide-view-alternative")) {
                Text(strings.get("android.guide.viewAlternative"))
            }
        }
        GuideSession.hereLookup?.let { here ->
            // 안내 중이라 장소 상세에 길찾기 진입을 싣지 않는다(iOS `showsDirectionsEntry: false`).
            HereSurroundingsRows(here, requesterFor = { hereFocus.requesterFor(it) }, bringFor = { hereBring.bringFor(it) }, cursorTag) { place, key ->
                nav.onOpenPlace(place, false, HERE_RETURN_PREFIX + key, null)
            }
        }
        Button(onClick = onClose, modifier = Modifier.fillMaxWidth().tapTarget().testTag("guide-overview-close")) { Text(strings.get("actions.close")) }
    }
}

/**
 * 대안 경로 미리 보기(iOS `WalkAlternativePreviewSheet`, spec 2026-08-14 §3·§4): 헤더(요약·비교 — 진입 착지가 낭독) → 전환(준비됨에서만, 이 화면의 결정
 * 행동이라 헤더 다음 한 스와이프) → 단계 → 닫기. 결과 도착은 모델의 polite 통지 1회, 헤더는 조용히 갱신된다. 페이지가 어떤 경로로든 사라지면
 * (닫기·뒤로·채택·도착·최소화) 진행 중 조회를 폐기한다(latest-wins).
 */
@Composable
private fun AltPreviewPage(ui: WalkGuideUiState, strings: Strings, onClose: () -> Unit) {
    val headerFocus = remember { FocusRequester() }
    val header = remember(ui) { GuideSession.walk.altPreviewHeaderText() }
    DisposableEffect(Unit) {
        GuideSession.walk.openAlternativePreview()
        onDispose { GuideSession.walk.closeAlternativePreview() }
    }
    LaunchedEffect(Unit) { land(headerFocus, "대안 프리뷰 헤더") }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        HeadingLine(header, "guide-alt-header", focus = headerFocus)
        if (ui.altPreviewReady) {
            // 낡음 폴백 재조회 중엔 상태 설명(라벨 불변 — 포커스를 쥔 노드의 텍스트 교체는 TalkBack이 다시 읽는다는 보장이 없다, E50·주변 확인 관례).
            val searching = strings.get("android.directions.searching")
            Button(
                onClick = { GuideSession.walk.adoptAlternativePreview() },
                modifier = Modifier.fillMaxWidth().tapTarget().testTag("guide-alt-adopt").semantics { if (ui.isSwitchingVariant) stateDescription = searching },
            ) { Text(strings.get("android.guide.adoptAlternative")) }
        }
        // "지금 이 구간" 표식 없음 — 대안 경로 위에 현재 위치가 없다.
        ui.altPreviewSteps?.forEachIndexed { i, desc ->
            BodyLine(desc, "guide-alt-step-$i")
        }
        Button(onClick = onClose, modifier = Modifier.fillMaxWidth().tapTarget().testTag("guide-alt-close")) { Text(strings.get("actions.close")) }
    }
}

/**
 * 끝점 검색 페이지(M4b §4.3): `EndpointSearchContent`를 그대로 쓴다. 확정은 대상별 모델 함수 → 세션에 반영됐을 때만 폼 동기화 게시(`GuideFormSync`) →
 * 제목으로. 열린 동안 안내 출력을 억제한다(iOS 검색 시트 동형 — TalkBack 입력 반향과 안내 TTS가 겹친다; 보류된 실행 안내는 해제 때 복구 발화). 해제는
 * `onDispose` — 도착으로 페이지가 통째로 사라져도 풀린다.
 */
@Composable
private fun SearchPage(target: DirectionsFieldTarget, onDone: (committed: String?) -> Unit) {
    val context = LocalContext.current
    val res = context.resources
    val scope = rememberCoroutineScope()
    val picker = remember {
        EndpointPicker(
            search = SearchService(AppConfig.apiClient),
            store = RecentSearchStore(SharedPreferencesStore(context.applicationContext)),
            strings = resourceStrings(res),
            io = Dispatchers.IO,
            scope = scope,
            dataLocale = { AppLocale.dataLocale(res) },
            ranking = { null },   // 근접 가중치일 뿐 — 세션 fix는 모델 밖으로 내지 않는다
            closesOnSelect = true,
            noteDestinationPhone = AppConfig.placePhoneBook::noteDestination,
        ) { endpoint, field -> onDone(commitGuideEndpoint(endpoint, field)) }
    }
    val state by picker.state.collectAsState()
    // 이 페이지의 상태 줄은 검색 화면 통지(후보 수·좌표 실패) 전용이다 — 앱 통지(`AppNotices`)를 집지 않는다(설계 리뷰 #1: 시트 윈도와 밑 탭이 둘 다
    // RESUMED라 소유자가 둘이 되고, 집으면 "위치 해제"가 후보 수와 한 문장으로 붙는다). 앱 통지는 시트가 닫힌 뒤 밑 화면이 집는다.
    DisposableEffect(Unit) {
        val owner = Any()
        picker.open(target)
        GuideSession.setOutputSuppressed(true, owner)
        onDispose {
            picker.close()
            GuideSession.setOutputSuppressed(false, owner)
        }
    }
    // 시트는 IME를 밀어 올리지 않는다 — 입력 착지와 함께 뜨는 키보드가 후보·상태 줄을 가리지 않게(비-TalkBack 사용자).
    CompositionLocalProvider(LocalModalOpen provides true) {
        Box(Modifier.fillMaxSize().imePadding()) { state?.let { EndpointSearchContent(picker, it, onBack = { onDone(null) }, titleOverride = null, stationsOnly = false) } }
    }
}

/**
 * 검색 확정 — 세션에 반영됐을 때만 폼에 보낸다(세션이 이미 죽었으면 선택을 폐기, iOS §3.2). 도착지·경유지는 장소만 온다(현재 위치 선택지가 없다).
 * 반영됐으면 착지 표식(시트가 페이지를 닫은 뒤 첫 정보 행으로, E57), 아니면 null(제목).
 */
private fun commitGuideEndpoint(endpoint: DirectionsEndpoint, field: DirectionsFieldTarget): String? {
    val place = endpoint as? DirectionsEndpoint.Place ?: return null
    val dest = BeaconDest(place.lat, place.lng)
    when (field) {
        DirectionsFieldTarget.to -> if (GuideSession.walk.changeDestination(dest, place.label, place.labelRoman)) GuideFormSync.post(place) else return null
        DirectionsFieldTarget.via -> if (GuideSession.walk.setWaypoint(dest, place.label, place.labelRoman)) GuideFormSync.postWaypoint(place) else return null
        DirectionsFieldTarget.from, DirectionsFieldTarget.manualLocation, DirectionsFieldTarget.transfer,
        DirectionsFieldTarget.boardStation, DirectionsFieldTarget.alightStation -> return null
    }
    return if (field == DirectionsFieldTarget.to) "destinationChanged" else "waypointChanged"
}

/**
 * 종료 화면(§7-5): 헤딩·종료 문장(착지)·걸음·칼로리 문장(있을 때만)·체중 입력 권유 두 줄(E31 — 기본 체중 ∧ 무시 2회 미만)·주변 확인(도착·추정만 —
 * 중지 종료엔 없다, iOS 동형)·닫기. [체중 입력하기]는 시트를 접고 설정으로 간다(시트는 자기 윈도라 그 위에 설정을 띄울 수 없다). 돌아와 이 화면에
 * 다시 들어오면 요약을 다시 계산하고, 체중을 입력했으면 사라진 버튼 대신 요약 문장에, 아니면 그 버튼에 착지한다(iOS `landHealthSummaryFocus` 동형).
 * 주변 확인 행에서 장소 상세에 다녀오면 그 행에 착지한다.
 */
@Composable
private fun EndScreen(ui: WalkGuideUiState, strings: Strings, nav: GuideNav) {
    val text = remember(strings) { GuideText(strings) }
    val arrivedFocus = remember { FocusRequester() }
    val healthFocus = remember { FocusRequester() }
    val enterWeightFocus = remember { FocusRequester() }
    val sceneFocus = remember { mutableMapOf<String, FocusRequester>() }
    val requesterFor: (String) -> FocusRequester = { key -> sceneFocus.getOrPut(key) { FocusRequester() } }
    val headingKey = when (ui.endKind) {
        SessionEndKind.arrived -> "android.beacon.arrivedHeading"
        SessionEndKind.presumed -> "android.beacon.arrivedPresumedHeading"
        SessionEndKind.stopped -> "android.beacon.endedHeading"
    }
    val sentence = when (ui.endKind) {
        SessionEndKind.arrived -> strings.get("guide.arrived")
        SessionEndKind.presumed -> strings.get("guide.arrivedPresumed")
        SessionEndKind.stopped -> ui.endText
    }
    // 도착 문장 착지 대기 중 사용자가 커서를 옮겼는가(종료 화면이 뜬 직후 첫 이동 한 번은 시스템 배치).
    var cursorMoves by remember { mutableIntStateOf(0) }
    ObserveA11yFocus { cursorMoves += 1 }
    LaunchedEffect(Unit) {
        val model = GuideSession.walk
        val back = GuideSession.pendingSheetReturn
        GuideSession.pendingSheetReturn = null
        if (model.takeWeightSettingsReturn()) {
            model.recomputeArrivalHealth()
            if (model.ui.value.weightPromptShown) land(enterWeightFocus, "체중 입력 버튼") else land(healthFocus, "걸음 요약")
        } else if (back != null && back != GUIDE_TITLE_RETURN) {
            land(sceneFocus[back] ?: arrivedFocus, "장소 상세 복귀")
        } else {
            // 안내 TTS(도착 문장·배경에서 끝났으면 복귀 상환)가 끝난 뒤 앉는다(최대 12초) — 안드로이드는 TalkBack 착지 낭독과 앱 TTS가 다른 소리라
            // 겹치면 둘 다 알아듣기 어렵다(E57 §3.2 이월 도착 착지의 안드로이드판). 배경에선 컴포지션이 멈춰 이 효과가 전경 복귀 뒤에 돈다.
            // 기다리는 동안 커서를 옮겼거나 잠겼으면 앉지 않는다(첫 정보 행 착지와 같은 계약).
            val start = SystemClock.elapsedRealtime()
            while (!model.announcementsSettled() && SystemClock.elapsedRealtime() - start < GuideSheetLanding.SPEECH_WAIT_MS) delay(GuideSheetLanding.POLL_MS)
            if (cursorMoves > 1) { GuideDiag.log("sheetFocus sheet=beacon target=arrived reason=userMoved"); return@LaunchedEffect }
            if (!GuideSession.inForeground) { GuideDiag.log("sheetFocus sheet=beacon target=arrived reason=background"); return@LaunchedEffect }
            land(arrivedFocus, "종료 문장")
        }
    }
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp)) {
        // 제목 줄과 같은 병기(E94 넷째 웨이브 3).
        val endName = bilingualName(AppLocale.current(LocalContext.current.resources), ui.destinationLabel, en = null, roman = ui.destinationRoman)
        HeadingLine(joinText(strings.get(headingKey), endName.display), "guide-end-title", spoken = joinText(strings.get(headingKey), endName.primary))
        Text(sentence, Modifier.fillMaxWidth().mergedRow("guide-end", focus = arrivedFocus).padding(vertical = 8.dp))
        ui.arrivalHealth?.let { health ->
            Text(text.healthLine(health, ui.weightPromptShown), Modifier.fillMaxWidth().mergedRow("guide-end-health", focus = healthFocus).padding(vertical = 8.dp))
            if (ui.weightPromptShown) {
                BodyLine(strings.get("android.beacon.healthWeightNotice", WalkHealth.defaultWeightKg.toInt()), "guide-end-weight-notice")
                Button(
                    onClick = {
                        GuideSession.walk.engageWeightPrompt()
                        GuideSession.suppressNextBandLanding = true
                        GuideSession.isMinimized = true
                        nav.onOpenSettings()
                    },
                    modifier = Modifier.fillMaxWidth().tapTarget().landingTarget(enterWeightFocus).testTag("guide-end-enter-weight"),
                ) { Text(strings.get("android.beacon.healthEnterWeight")) }
            }
        }
        // 자동차 도착 → 도보 인계(K2 §6.4, iOS 동형): 같은 목적지로 도보 안내를 이어 시작한다. 걸음 요약은 없다.
        if (ui.arrivalSessionKind == GuideSessionKind.car) {
            Button(
                onClick = { GuideSession.acceptCarWalkHandoff() },
                modifier = Modifier.fillMaxWidth().tapTarget().testTag("guide-end-car-walk-handoff"),
            ) { Text(strings.get("android.beacon.carWalkHandoffStart")) }
        }
        val arrival = ui.arrivalDest
        if (ui.endKind != SessionEndKind.stopped && arrival != null) {
            SceneButtonSection(GuideSession.sceneLookup(GuideSession.SceneSlot.end, arrival), requesterFor, bringFor = null) { place, key -> nav.onOpenPlace(place, true, key, null) }
        }
        Button(onClick = { GuideSession.walk.closeEndScreen() }, modifier = Modifier.fillMaxWidth().tapTarget().testTag("guide-end-close")) { Text(strings.get("actions.close")) }
    }
}
