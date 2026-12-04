package space.dodoplanet.gildongmu.search

import kotlinx.coroutines.delay
import androidx.lifecycle.withStateAtLeast
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import space.dodoplanet.gildongmu.a11y.tapTarget
import space.dodoplanet.gildongmu.a11y.landingTarget
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.VerticalDivider
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.activity.compose.LocalActivity
import space.dodoplanet.gildongmu.speech.DictationActivity
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import android.util.Log
import space.dodoplanet.gildongmu.R
import space.dodoplanet.gildongmu.place.LocalPlaceRowNav
import space.dodoplanet.gildongmu.place.placeRowActions
import space.dodoplanet.gildongmu.a11y.pinnedMoves
import space.dodoplanet.gildongmu.a11y.reorderCustomActions
import space.dodoplanet.gildongmu.a11y.reorderLabels
import space.dodoplanet.gildongmu.a11y.rememberMovedRowLanding
import space.dodoplanet.gildongmu.kit.ReorderMove
import space.dodoplanet.gildongmu.chat.DictationControls
import space.dodoplanet.gildongmu.chat.dictationNoticeText
import space.dodoplanet.gildongmu.chat.rememberDictation
import space.dodoplanet.gildongmu.nav.AppSession
import space.dodoplanet.gildongmu.location.CurrentAddressStore
import space.dodoplanet.gildongmu.location.LOCATION_BAR_KEY
import space.dodoplanet.gildongmu.location.LocationBarRow
import space.dodoplanet.gildongmu.location.ManualLocationStore
import space.dodoplanet.gildongmu.settings.SETTINGS_RETURN_KEY
import space.dodoplanet.gildongmu.settings.SettingsAction
import space.dodoplanet.gildongmu.a11y.AppScreenScaffold
import space.dodoplanet.gildongmu.a11y.StatusLine
import space.dodoplanet.gildongmu.a11y.WIDE_CONTROLS_WEIGHT
import space.dodoplanet.gildongmu.a11y.rememberWideLowWindow
import space.dodoplanet.gildongmu.a11y.headingText
import space.dodoplanet.gildongmu.i18n.AppLocale
import space.dodoplanet.gildongmu.kit.RecentQuery
import space.dodoplanet.gildongmu.kit.SearchOutcome
import space.dodoplanet.gildongmu.kit.SearchSection
import space.dodoplanet.gildongmu.kit.bucketLabel
import space.dodoplanet.gildongmu.kit.bucketsPresent
import space.dodoplanet.gildongmu.a11y.SourceLine
import space.dodoplanet.gildongmu.kit.showsSeoulNamesSource
import space.dodoplanet.gildongmu.kit.filterPlacesByBucket
import space.dodoplanet.gildongmu.kit.filterPlacesByRegion
import space.dodoplanet.gildongmu.kit.models.Place
import space.dodoplanet.gildongmu.kit.models.PlaceSort
import space.dodoplanet.gildongmu.kit.regionLabel
import space.dodoplanet.gildongmu.kit.regionsPresent

/**
 * 검색 화면(spec §3 표 순서). 읽기 순서 = 시각 순서. 전부 `Column + verticalScroll` — 모든 행이 접근성 트리에
 * 있어야 하므로(헌장 §1) `LazyColumn`을 쓰지 않는다(수백 건이 생기는 M2 이후 재판정).
 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun SearchScreen(
    vm: SearchViewModel,
    onOpenPlace: (Place) -> Unit = {},
    onOpenSettings: () -> Unit = {},
    takeReturn: () -> String? = { null },
    onPickLocation: () -> Unit = {},
    location: Pair<CurrentAddressStore, ManualLocationStore>? = null,
) {
    val settingsFocus = remember { FocusRequester() }
    val dictationFocus = remember { FocusRequester() }
    val barFocus = remember { FocusRequester() }
    // pop 복귀 → 누른 버튼(spec §14-1): 상단 바 설정 또는 위치 표시줄(B27 ③ 위치 지정 복귀). 결과 행 슬롯과 별개 — 결과 없는 첫 진입에서도 살아 있다.
    LaunchedEffect(Unit) {
        val requester = when (takeReturn()) {
            SETTINGS_RETURN_KEY -> settingsFocus
            LOCATION_BAR_KEY -> barFocus
            else -> return@LaunchedEffect
        }
        withFrameNanos { }
        runCatching { requester.requestFocus() }.onFailure { Log.w("SearchScreen", "복귀 착지 실패", it) }
    }
    val s by vm.state.collectAsState()
    val res = LocalContext.current.resources
    // 받아쓰기(B22 ①, iOS `SearchView` 마이크 행): 탭 토글, 전사를 다듬어 바로 검색. 통지는 `submit`의 "‘…’ 검색 중"이 전사를 싣고,
    // 포커스는 옮기지 않는다 — 다음 행동(결과 확인)의 목적지는 결과 도착의 첫 결과 착지다(iOS 동형). 게이트 미충족이면 null = 버튼 0.
    val dictation = rememberDictation(
        onTranscript = vm::submitVoice,
        onNotice = { vm.announceDictationNotice(dictationNoticeText(res, it)) },
    )
    // 바로가기 음성 검색 신호는 이 화면이 처음 설 때 한 번만 읽는다(iOS `.task` 동형): 리셋으로 사라지는 옛 검색 화면은 이미 선 뒤라
    // false를 쥐고 있어 새 화면 하나만 받아쓰기를 시작한다. 받아쓰기 없는 기기면 신호만 버린다.
    val voiceStart = remember { AppSession.voiceStartRequested.value }
    LaunchedEffect(Unit) { if (dictation == null && voiceStart) AppSession.voiceStartRequested.value = false }
    val lang = remember(res) { AppLocale.current(res) }
    val fieldFocus = remember { FocusRequester() }
    val buttonFocus = remember { FocusRequester() }
    // 결과 행 requester는 행 키로 보관한다 — 첫 결과 착지와 pop 복귀 착지가 같은 맵을 쓴다.
    val rowFocus = remember { mutableMapOf<String, FocusRequester>() }
    val rowFocusFor: (String) -> FocusRequester = { key -> rowFocus.getOrPut(key) { FocusRequester() } }
    // 첫 결과 착지 전 스크롤용. 화면 밖 행에 포커스를 주면 한소네가 그 포커스 이벤트를 따르지 않는다(실기기 2026-11-21).
    val rowBring = remember { mutableMapOf<String, BringIntoViewRequester>() }
    val rowBringFor: (String) -> BringIntoViewRequester = { key -> rowBring.getOrPut(key) { BringIntoViewRequester() } }
    // 최근 검색 행의 requester는 검색어로 보관한다 — index로 들면 삭제 뒤 옛 목록의 자리를 가리켜 지워질 행에 착지한다.
    val recentFocus = remember { mutableMapOf<String, FocusRequester>() }
    var pendingRecentLanding by remember { mutableStateOf<String?>(null) }
    val movedRecent = rememberMovedRowLanding { recentFocus[it] }
    val searchingLabel = stringResource(R.string.android_search_searching)
    val scroll = rememberScrollState()
    val controlsScroll = rememberScrollState()
    val wide = rememberWideLowWindow()

    // 결과 도착 시 첫 결과 행 착지(한 프레임 뒤, 소비한 세대만 한 번). 통지가 착지 라벨에 잘리는 것은 iOS와 같이 수용.
    // 행을 먼저 화면 안으로 스크롤하고(끝날 때까지 기다림) 포커스를 준다: 위에 받아쓰기·위치 표시줄이 서면서 작은 화면(한소네 576dp)에서는
    // 첫 행이 화면 밖이고, 화면 밖 행의 포커스 이동은 한소네 커서가 따르지 않아 커서가 상태 줄에 남았다. 이 스크롤에 결과 수 통지가 밀려나지
    // 않도록 상태 줄은 스크롤 밖에 둔다(아래 배치).
    LaunchedEffect(s.resultsRevision) {
        if (s.resultsRevision > vm.consumedRevision) {
            vm.consumedRevision = s.resultsRevision
            if (s.totalCount > 0) {
                withFrameNanos { }
                s.outcome?.let { firstRowKey(it) }?.let { key ->
                    if (DictationActivity.anyActive.value) return@LaunchedEffect // 스크롤도 하지 않는다 — 누른 받아쓰기 버튼이 밀려나지 않게
                    runCatching { rowBring[key]?.bringIntoView() }.onFailure { Log.w("SearchScreen", "첫 결과 스크롤 실패", it) }
                    // 착지 사이에 받아쓰기가 시작됐으면 그만둔다(A78 — 녹음 중 커서 이동 0, 손가락·커서는 받아쓰기 버튼에 있다).
                    if (DictationActivity.anyActive.value) return@LaunchedEffect
                    runCatching { rowFocus[key]?.requestFocus() }.onFailure { Log.w("SearchScreen", "첫 결과 착지 실패", it) }
                }
            }
        }
    }
    // 받아쓰기 중에 쥔 결과는 받아쓰기가 끝나면 낸다(A78). 화면이 처음 설 때도 한 번 돈다 — 다른 탭의 녹음 때문에 쥔 칸은 돌아와서 낸다.
    // 받아쓴 말의 새 검색 제출은 세션 종결과 같은 호출 안에서 동기로 칸을 비우고, 이 수집은 다음 메시지에 재개하므로 언제나 그 뒤다.
    LaunchedEffect(vm) { DictationActivity.anyActive.collect { active -> if (!active) vm.releaseHeldDelivery() } }
    // 떠날 때 칸을 비우고 쥔 문장은 통지 줄 글자로만 남긴다(발화 없음). 구성 변경은 떠나는 것이 아니다 — 세션이 받아쓴 말을 넘기고 새 화면이 낸다.
    val activity = LocalActivity.current
    DisposableEffect(vm) { onDispose { if (activity?.isChangingConfigurations != true) vm.discardHeldDelivery() } }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val focusManager = LocalFocusManager.current
    // pop 복귀 착지: 상세에서 돌아오면 눌렀던 행으로(spec §3-1). 키는 한 번만 소비된다(결과가 없으면 null).
    LaunchedEffect(Unit) {
        val key = vm.takeReturnFocus() ?: return@LaunchedEffect
        // 전환 중에 준 포커스는 한소네 커서가 따르지 않고 「설정」 버튼에 앉았다(A76, 2026-12-05) — 전환이 끝난 뒤 비우고 간격을 둔다.
        lifecycle.withStateAtLeast(Lifecycle.State.RESUMED) { }
        focusManager.clearFocus()
        delay(POP_RETURN_FOCUS_GAP_MS)
        runCatching { rowFocus[key]?.requestFocus() }.onFailure { Log.w("SearchScreen", "복귀 착지 실패", it) }
    }
    // 최근 검색 삭제 뒤 착지: 재구성이 끝난 다음 프레임에 새 목록의 행으로(첫 결과 착지와 같은 꼴).
    LaunchedEffect(pendingRecentLanding) {
        val target = pendingRecentLanding ?: return@LaunchedEffect
        withFrameNanos { }
        recentFocus[target]?.let { r -> runCatching { r.requestFocus() }.onFailure { Log.w("SearchScreen", "최근 검색 착지 실패", it) } }
        pendingRecentLanding = null
    }

    AppScreenScaffold(stringResource(R.string.app_title), onBack = null, actions = { SettingsAction(onOpenSettings, settingsFocus) }) { padding ->
        // 입력·컨트롤 묶음과 목록 묶음(E91·B30): 세로 창에서는 한 스크롤에 차례로, 넓고 낮은 창에서는 두 칸으로 놓는다.
        // 정렬 버튼은 결과가 있을 때만, 최근 검색은 결과 전에만 서서 둘이 함께 서지 않는다(세로 순서는 종전과 같다).
        val controls: @Composable () -> Unit = {
                TextField(
                    state = vm.queryState,
                    lineLimits = TextFieldLineLimits.SingleLine,
                    label = { Text(stringResource(R.string.search_label)) },
                    placeholder = { Text(stringResource(R.string.android_search_prompt)) },
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    // 하드웨어 Enter도 단일행 필드에선 이 경로로 온다(Compose 문서) — 별도 키 폴백을 두면 이중 제출이다.
                    onKeyboardAction = { if (!s.isSearching) vm.submit() },
                    trailingIcon = if (vm.queryState.text.isNotEmpty()) {
                        {
                            IconButton(onClick = { vm.clearQuery(); fieldFocus.requestFocus() }, modifier = Modifier.testTag("clear")) {
                                Icon(Icons.Filled.Close, contentDescription = stringResource(R.string.search_clear))
                            }
                        }
                    } else null,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("query")
                        .landingTarget(fieldFocus),
                )

                Button(
                    onClick = { if (!s.isSearching) vm.submit() },
                    modifier = Modifier
                        .tapTarget().testTag("submit")
                        .landingTarget(buttonFocus)
                        // disabled는 포커스를 떨군다 — 클릭 무시 + 상태 설명(헌장 §5 ⓐ)
                        .semantics { if (s.isSearching) stateDescription = searchingLabel },
                ) { Text(stringResource(R.string.search_button)) }

                if (dictation != null) {
                    DictationControls(
                        dictation,
                        onNoApp = { vm.announce(res.getString(R.string.android_common_noAppToOpen)) },
                        tag = "search-dictation",
                        focus = dictationFocus,
                        autoStart = voiceStart,
                        onAutoStartConsumed = { AppSession.voiceStartRequested.value = false },
                        announce = { vm.announce(it) },
                    )
                }

                // 위치 표시줄(B27 ③, iOS `SearchView`의 `LocationBarView` 섹션): 검색의 거리 정렬 기준(유효 위치)을 밝히고 누르면 위치 지정.
                if (location != null) LocationBarRow(location.first, location.second, onPickLocation, barFocus)

                // 리뷰순 토글(iOS 동형): ko + 네이버 관측 + 결과 있음. 섹션 밖 — 리뷰순 0건이면 장소 섹션이 사라져도 토글은 남아 되돌아간다.
                if (s.canSortByReview && s.outcome != null) {
                    Button(onClick = vm::toggleSort, modifier = Modifier.tapTarget().testTag("sort")) {
                        Text(stringResource(if (s.sort == PlaceSort.review) R.string.search_sortByAccuracy else R.string.search_sortByReview))
                    }
                }

        }
        val list: @Composable () -> Unit = {
                if (s.outcome == null && !s.isSearching && s.recentQueries.isNotEmpty()) {
                    RecentSection(
                        queries = s.recentQueries,
                        requesterFor = { text -> recentFocus.getOrPut(text) { FocusRequester() } },
                        onRun = { vm.setQuery(it); vm.submit() },
                        onTogglePin = vm::togglePinRecent,
                        onDelete = { text ->
                            val target = vm.removeRecent(text)
                            recentFocus.remove(text)
                            if (target == null) buttonFocus.requestFocus() else pendingRecentLanding = target
                        },
                        bringFor = { movedRecent.bringFor(it) },
                        onMove = { text, move -> vm.moveRecent(text, move); movedRecent.pending = text },
                        onClearAll = { vm.clearRecent(); if (vm.state.value.recentQueries.isEmpty()) buttonFocus.requestFocus() },
                    )
                }

                s.outcome?.let { outcome ->
                    // 장소 줄 「물어보기」(B21): 돌아오면 그 줄로 착지한다(상세 열기와 같은 복귀 키).
                    val rowNav = LocalPlaceRowNav.current
                    val onAskPlace: ((Place) -> Unit)? = rowNav?.let { nav -> { place -> vm.rememberReturnFocus("place-${place.id}"); nav.openChat(place) } }
                    ResultSections(outcome, s.bucket, s.region, lang, rowFocusFor, rowBringFor, vm::setBucket, vm::setRegion, onAskPlace) { place ->
                        vm.rememberReturnFocus("place-${place.id}")
                        onOpenPlace(place)
                    }
                }
        }
        if (wide) {
            // 넓고 낮은 창(한소네·가로로 눕힌 폰): 왼쪽 칸에 입력과 결과 수 줄, 오른쪽 칸에 목록. 훑는 순서는 검색창 → 검색 버튼 →
            // 받아쓰기 → 결과 수 → 결과(E91). 결과 수 줄은 왼쪽 칸 맨 아래 스크롤 밖이라 첫 결과 착지 스크롤에 밀리지 않는다(A82).
            Row(Modifier.fillMaxSize().padding(padding).semantics { testTagsAsResourceId = true }) {
                // 칸마다 훑기 묶음으로 둔다: Compose는 기본으로 화면 좌표 순서(위에서 아래, 같은 높이면 왼쪽부터)로 훑어 두 칸의 줄이 섞인다.
                Column(Modifier.weight(WIDE_CONTROLS_WEIGHT).fillMaxHeight().semantics { isTraversalGroup = true }) {
                    Column(Modifier.fillMaxWidth().weight(1f).verticalScroll(controlsScroll).padding(horizontal = 16.dp)) { controls() }
                    StatusLine(s.notice, Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
                }
                VerticalDivider()
                Column(Modifier.weight(1f - WIDE_CONTROLS_WEIGHT).fillMaxHeight().semantics { isTraversalGroup = true }.verticalScroll(scroll).padding(horizontal = 16.dp)) { list() }
            }
        } else {
            Column(Modifier.fillMaxSize().padding(padding).semantics { testTagsAsResourceId = true }) {
            // 상태 줄은 스크롤 밖, 상단 바 바로 아래에 고정한다(A82): 한소네는 화면 밖으로 나간 실시간 알림 영역을 읽지 않는다. 결과가 많아 정렬
            // 버튼·분류 칩이 서면 첫 결과 착지 스크롤(547px, 576dp 화면)이 결과 수 통지를 낸 상태 줄을 화면 위로 밀어 통지가 통째로 빠졌다.
            StatusLine(s.notice, Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
            Column(
                Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .verticalScroll(scroll)
                    .padding(horizontal = 16.dp),
            ) {
                controls()
                list()
            }
        }
        }
    }
}

/** 첫 결과 착지 키 — 첫 섹션의 첫 항목 하나로 미리 정한다(재구성 순서에 기대지 않는다). */
fun firstRowKey(outcome: SearchOutcome): String? = when (val first = outcome.orderedSections.firstOrNull()) {
    is SearchSection.Places -> first.items.firstOrNull()?.let { "place-${it.id}" }
    is SearchSection.Addresses -> first.items.firstOrNull()?.let { "address-${it.roadAddr}" }
    is SearchSection.Web -> first.items.firstOrNull()?.let { "web-${it.url}" }
    null -> null
}

@Composable
private fun RecentSection(
    queries: List<RecentQuery>,
    requesterFor: (String) -> FocusRequester,
    onRun: (String) -> Unit,
    onTogglePin: (String) -> Unit,
    onDelete: (String) -> Unit,
    bringFor: (String) -> BringIntoViewRequester,
    onMove: (String, ReorderMove) -> Unit,
    onClearAll: () -> Unit,
) {
    val labels = RecentRowLabels(
        pinned = stringResource(R.string.recent_pinned), pin = stringResource(R.string.recent_pin),
        unpin = stringResource(R.string.recent_unpin), delete = stringResource(R.string.recent_delete),
    )
    Text(stringResource(R.string.recent_title), Modifier.headingText().padding(top = 16.dp, bottom = 4.dp), style = MaterialTheme.typography.titleMedium)
    val reorder = reorderLabels()
    // key + 옮긴 행 다시 착지(iOS `keepFocusAfterMove` 대응, a11y/ReorderActions.kt `MovedRowLanding`).
    for (q in queries) key(q.text) {
        val moves = pinnedMoves(queries, q, { it.pinned }) { a, b -> a.text == b.text }
        RecentRow(
            query = q.text, pinned = q.pinned, labels = labels, focusRequester = requesterFor(q.text),
            modifier = Modifier.bringIntoViewRequester(bringFor(q.text)),
            onRun = { onRun(q.text) }, onTogglePin = { onTogglePin(q.text) }, onDelete = { onDelete(q.text) },
            moveActions = reorderCustomActions(moves, reorder) { onMove(q.text, it) },
        )
    }
    Button(onClick = onClearAll, modifier = Modifier.tapTarget().testTag("recent-clear")) { Text(stringResource(R.string.recent_clearAll)) }
}

/** 결과 섹션들(건수 내림차순, `SearchOutcome.orderedSections`). 첫 행에만 착지 requester. 섹션이 둘 이상일 때만 헤딩(웹 미러). */
@Composable
private fun ResultSections(
    outcome: SearchOutcome,
    bucket: String?,
    region: String?,
    lang: String,
    rowFocusFor: (String) -> FocusRequester,
    rowBringFor: (String) -> BringIntoViewRequester,
    onBucket: (String?) -> Unit,
    onRegion: (String?) -> Unit,
    onAskPlace: ((Place) -> Unit)?,
    onOpenPlace: (Place) -> Unit,
) {
    val sections = outcome.orderedSections
    val showHeadings = sections.size > 1
    // 모든 행이 키로 requester를 받는다(첫 결과 착지·pop 복귀 착지가 같은 맵).
    fun rowModifier(key: String): Modifier = Modifier.bringIntoViewRequester(rowBringFor(key)).landingTarget(rowFocusFor(key))

    for (section in sections) {
        when (section) {
            is SearchSection.Places -> {
                if (showHeadings) SectionHeading(stringResource(R.string.search_placeSection))
                PlacesSection(section.items, bucket, region, lang, onBucket, onRegion, ::rowModifier, onAskPlace, onOpenPlace)
            }
            is SearchSection.Addresses -> {
                if (showHeadings) SectionHeading(stringResource(R.string.search_addressSection))
                for (address in section.items) AddressRow(address, lang, rowModifier("address-${address.roadAddr}"))
            }
            is SearchSection.Web -> {
                if (showHeadings) SectionHeading(stringResource(R.string.android_search_webSection))
                for (result in section.items) WebRow(result, rowModifier("web-${result.url}"))
            }
        }
    }
}

@Composable
private fun SectionHeading(text: String) {
    Text(text, Modifier.headingText().padding(top = 16.dp, bottom = 4.dp), style = MaterialTheme.typography.titleMedium)
}

/** 장소 섹션: 두 축 칩(AND) + 정확도순 플랫 리스트. 칩 목록·건수는 전체 결과(base) 기준 고정. */
@Composable
private fun PlacesSection(
    base: List<Place>,
    bucket: String?,
    region: String?,
    lang: String,
    onBucket: (String?) -> Unit,
    onRegion: (String?) -> Unit,
    rowModifier: (String) -> Modifier,
    onAskPlace: ((Place) -> Unit)?,
    onOpenPlace: (Place) -> Unit,
) {
    val bucketItems = bucketsPresent(base).map { key -> ChipItem(key, bucketLabel(key, lang), filterPlacesByBucket(base, key).size) }
    val regionItems = regionsPresent(base).map { key -> ChipItem(key, regionLabel(key, lang), filterPlacesByRegion(base, key).size) }
    ChipAxis("bucket", stringResource(R.string.category_filterLabel), stringResource(R.string.category_all), bucketItems, bucket, onBucket)
    ChipAxis("region", stringResource(R.string.region_filterLabel), stringResource(R.string.region_all), regionItems, region, onRegion)
    val filtered = filterPlacesByRegion(filterPlacesByBucket(base, bucket), region)
    if (filtered.isEmpty()) {
        Text(stringResource(R.string.search_noFilterResults), Modifier.padding(vertical = 8.dp))
    } else {
        // 장소 행은 버튼 → 상세(M1 §9-3 해제)
        for (place in filtered) PlaceRow(place, lang, actions = placeRowActions(place, onAskPlace?.let { ask -> { ask(place) } }), onClick = { onOpenPlace(place) }, modifier = rowModifier("place-${place.id}"))
        // 보이는 장소 행 바로 다음 한 줄(E94): 필터를 거친 행에 서울시 표기사전 이름이 있을 때만.
        if (showsSeoulNamesSource(lang, filtered)) SourceLine(stringResource(R.string.place_seoulNamesSource), "seoul-names-source")
    }
}

private const val POP_RETURN_FOCUS_GAP_MS = 250L
