package space.dodoplanet.gildongmu.nearby

import android.content.res.Resources
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.ViewModelProvider
import android.util.Log
import kotlinx.coroutines.launch
import space.dodoplanet.gildongmu.BuildConfig
import space.dodoplanet.gildongmu.a11y.landingTarget
import space.dodoplanet.gildongmu.a11y.rememberPopReturnWait
import space.dodoplanet.gildongmu.R
import space.dodoplanet.gildongmu.a11y.AppScreenScaffold
import space.dodoplanet.gildongmu.a11y.StatusLine
import space.dodoplanet.gildongmu.a11y.InlineTargetText
import space.dodoplanet.gildongmu.a11y.InlineTargets
import space.dodoplanet.gildongmu.a11y.headingText
import space.dodoplanet.gildongmu.a11y.mergedRow
import space.dodoplanet.gildongmu.a11y.tapTarget
import space.dodoplanet.gildongmu.i18n.AppLocale
import space.dodoplanet.gildongmu.i18n.appLocalized
import space.dodoplanet.gildongmu.kit.NearbyLoadPhase
import space.dodoplanet.gildongmu.kit.SubwayArrivalSegment
import space.dodoplanet.gildongmu.kit.bilingualName
import space.dodoplanet.gildongmu.kit.UnavailableHereReason
import space.dodoplanet.gildongmu.kit.buildOverviewLines
import space.dodoplanet.gildongmu.kit.formatDistance
import space.dodoplanet.gildongmu.kit.joinText
import space.dodoplanet.gildongmu.kit.barrierFreePlaceToPlace
import space.dodoplanet.gildongmu.kit.cultureEventToPlace
import space.dodoplanet.gildongmu.kit.kidsPlaceToPlace
import space.dodoplanet.gildongmu.kit.models.BarrierFreePlace
import space.dodoplanet.gildongmu.kit.models.BikeStation
import space.dodoplanet.gildongmu.kit.models.CultureEvent
import space.dodoplanet.gildongmu.kit.models.KidsPlace
import space.dodoplanet.gildongmu.kit.nightClinicToPlace
import space.dodoplanet.gildongmu.kit.models.BusRouteStop
import space.dodoplanet.gildongmu.kit.models.BusStop
import space.dodoplanet.gildongmu.kit.models.Place
import space.dodoplanet.gildongmu.kit.models.SubwayArrival
import space.dodoplanet.gildongmu.kit.models.SubwayNearbyResult
import space.dodoplanet.gildongmu.kit.surroundingPlaceToPlace
import space.dodoplanet.gildongmu.location.appDetailsSettingsIntent
import space.dodoplanet.gildongmu.location.locationSourceSettingsIntent
import space.dodoplanet.gildongmu.nav.tryStartActivity
import space.dodoplanet.gildongmu.place.PlaceDomain
import space.dodoplanet.gildongmu.search.PlaceRow
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import space.dodoplanet.gildongmu.a11y.AppNotices
import space.dodoplanet.gildongmu.directions.DirectionsPrefill
import space.dodoplanet.gildongmu.directions.DirectionsPrefillRole
import space.dodoplanet.gildongmu.kit.StationPhoneResult
import space.dodoplanet.gildongmu.kit.models.NearbySubwayStation
import space.dodoplanet.gildongmu.kit.models.TransitLegStop
import space.dodoplanet.gildongmu.kit.nearbyStationLineHint
import space.dodoplanet.gildongmu.kit.overviewAnchorPlace
import space.dodoplanet.gildongmu.kit.OverviewDetailTarget
import space.dodoplanet.gildongmu.kit.overviewDetailTargets
import space.dodoplanet.gildongmu.kit.transitStopPlace
import space.dodoplanet.gildongmu.place.LocalPlaceRowNav
import space.dodoplanet.gildongmu.place.StationPhoneStore
import space.dodoplanet.gildongmu.place.callStationPhone
import space.dodoplanet.gildongmu.place.dial
import space.dodoplanet.gildongmu.place.placeRowActions

/** 화면이 요청하는 스택 이동(내비게이션은 `AppRoot` 몫). */
class NearbyNav(
    val onBack: () -> Unit,
    /** 상세 열기. `stationLineHint`는 역 상세의 전화 조회 노선 힌트(E44) — 역이 아니면 null. */
    val onOpenPlace: (Place, PlaceDomain?, stationLineHint: String?) -> Unit,
    val onOpenRouteStops: (BusRouteStopsRoute) -> Unit,
)

/** kind로 갈라 타입이 맞는 ViewModel과 본문을 고른다. 껍데기는 공통(`NearbyShell`). */
@Composable
fun NearbyKindScreen(route: NearbyKindRoute, anchor: PlaceAnchor?, factory: ViewModelProvider.Factory, nav: NearbyNav, requestPrecise: suspend () -> Boolean, isLocationEnabled: () -> Boolean) {
    val title = nearbyTitle(stringResource(kindTitle(route.kind)), anchor, AppLocale.current(LocalContext.current.resources))
    when (route.kind) {
        NearbyKind.around -> {
            val vm: NearbyScreenViewModel<AroundPayload> = viewModel(factory = factory)
            NearbyShell(title, vm, nav.onBack, requestPrecise, isLocationEnabled) { p, req -> AroundBody(p, vm, req, route.directionsEntryAllowed) { place, key, domain, hint -> vm.returnFocus.remember(key); nav.onOpenPlace(place, domain, hint) } }
        }
        NearbyKind.subway -> {
            val vm: NearbyScreenViewModel<SubwayNearbyResult> = viewModel(factory = factory)
            NearbyShell(title, vm, nav.onBack, requestPrecise, isLocationEnabled) { p, req -> SubwayBody(p, req, route.directionsEntryAllowed) { place, key, hint -> vm.returnFocus.remember(key); nav.onOpenPlace(place, null, hint) } }
        }
        NearbyKind.bus -> {
            val vm: NearbyScreenViewModel<List<BusStop>> = viewModel(factory = factory)
            NearbyShell(title, vm, nav.onBack, requestPrecise, isLocationEnabled) { p, req -> BusBody(p, req, route.directionsEntryAllowed) { key, stops -> vm.returnFocus.remember(key); nav.onOpenRouteStops(stops) } }
        }
        NearbyKind.bike -> {
            val vm: NearbyScreenViewModel<List<BikeStation>> = viewModel(factory = factory)
            NearbyShell(title, vm, nav.onBack, requestPrecise, isLocationEnabled) { p, req -> BikeBody(p, req) }
        }
        NearbyKind.clinic -> {
            val vm: NearbyScreenViewModel<ClinicPayload> = viewModel(factory = factory)
            NearbyShell(title, vm, nav.onBack, requestPrecise, isLocationEnabled) { p, req -> ClinicBody(p, vm, req) { c -> vm.returnFocus.remember("place-${c.id}"); nav.onOpenPlace(nightClinicToPlace(c), PlaceDomain.Clinic(c), null) } }
        }
        NearbyKind.barrierFree -> {
            val vm: NearbyScreenViewModel<List<BarrierFreePlace>> = viewModel(factory = factory)
            NearbyShell(title, vm, nav.onBack, requestPrecise, isLocationEnabled) { p, req -> BarrierFreeBody(p, vm, req) { b -> vm.returnFocus.remember("place-${b.contentId}"); nav.onOpenPlace(barrierFreePlaceToPlace(b), null, null) } }
        }
        NearbyKind.kids -> {
            val vm: NearbyScreenViewModel<List<KidsPlace>> = viewModel(factory = factory)
            NearbyShell(title, vm, nav.onBack, requestPrecise, isLocationEnabled) { p, req -> KidsBody(p, vm, req) { k -> vm.returnFocus.remember("place-${k.id}"); nav.onOpenPlace(kidsPlaceToPlace(k), null, null) } }
        }
        NearbyKind.events -> {
            val vm: NearbyScreenViewModel<List<CultureEvent>> = viewModel(factory = factory)
            NearbyShell(title, vm, nav.onBack, requestPrecise, isLocationEnabled) { p, req -> EventsBody(p, vm, req) { e -> vm.returnFocus.remember("place-${e.id}"); nav.onOpenPlace(cultureEventToPlace(e), PlaceDomain.Event(e), null) } }
        }
        NearbyKind.walkInfra -> {
            val vm: NearbyScreenViewModel<WalkInfraPayload> = viewModel(factory = factory)
            NearbyShell(title, vm, nav.onBack, requestPrecise, isLocationEnabled, loadingText = stringResource(R.string.walkInfra_loading), failedText = stringResource(R.string.walkInfra_error)) { p, req -> WalkInfraBody(p, req) }
        }
        NearbyKind.conditions -> {
            val vm: NearbyScreenViewModel<ConditionsPayload> = viewModel(factory = factory)
            NearbyShell(title, vm, nav.onBack, requestPrecise, isLocationEnabled) { p, req -> ConditionsBody(p, req) }
        }
    }
}

/** 경유 정류소(파라미터형). 첫 로드 착지 없음(iOS 동형). */
@Composable
fun BusRouteStopsScreen(route: BusRouteStopsRoute, factory: ViewModelProvider.Factory, onBack: () -> Unit) {
    val vm: NearbyScreenViewModel<List<BusRouteStop>> = viewModel(factory = factory)
    val res = LocalContext.current.resources
    NearbyShell(appLocalized(res, R.string.android_nearby_routeStopsTitle, route.routeNo), vm, onBack, requestPrecise = { false }, isLocationEnabled = { true },
        loadingText = stringResource(R.string.android_nearby_routeStopsLoading), failedText = stringResource(R.string.android_nearby_routeStopsFailed)) { stops, _ ->
        for (stop in stops) {
            Text("${stop.order}, ${stop.name}", Modifier.fillMaxWidth().mergedRow("routeStop-${stop.nodeId}").padding(vertical = 8.dp))
        }
    }
}

/**
 * 공통 껍데기(spec §3-5): 상단 바(제목 헤딩·뒤로·새로고침) → StatusLine → phase 본문(오버레이가 아니라 본문 교체). 착지 셋 —
 * 첫 로드(도메인 첫 키), 더 보기(첫 새 항목), 전락·실패(원인 헤딩). 전부 한 프레임 뒤 `requestFocus`(M1 관용구).
 */
@Composable
fun <P : Any> NearbyShell(
    title: String,
    vm: NearbyScreenViewModel<P>,
    onBack: () -> Unit,
    requestPrecise: suspend () -> Boolean,
    isLocationEnabled: () -> Boolean,
    loadingText: String = stringResource(R.string.android_common_checking),
    failedText: String = stringResource(R.string.android_common_failedTitle),
    body: @Composable (payload: P, requesterFor: (String) -> FocusRequester) -> Unit,
) {
    val phase by vm.phase.collectAsState()
    val notice by vm.notice.collectAsState()
    val landing by vm.landing.collectAsState()
    val isLoading by vm.isLoading.collectAsState()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    // 키 → requester. 커밋마다 비우지 않는다(같은 키가 다시 오면 재사용, 화면 수명이라 누수 규모 무시).
    val requesters = remember { mutableMapOf<String, FocusRequester>() }
    val requesterFor: (String) -> FocusRequester = { key -> requesters.getOrPut(key) { FocusRequester() } }
    fun land(key: String, what: String) = runCatching { requesters[key]?.requestFocus() }.onFailure { Log.w("Nearby", "$what 착지 실패 $key", it) }
    val causeFocus = remember { FocusRequester() }
    val refreshFocus = remember { FocusRequester() }
    val checking = stringResource(R.string.android_common_checking)

    LaunchedEffect(Unit) { vm.loadOnEnter() }
    // pop 복귀 착지(spec §3-1): 소비는 효과 안에서 한 번.
    val awaitPopReturn = rememberPopReturnWait()
    LaunchedEffect(Unit) {
        val key = vm.returnFocus.take() ?: return@LaunchedEffect
        awaitPopReturn()
        land(key, "복귀")
    }

    LaunchedEffect(landing) {
        val l = landing as? Landing.Key ?: return@LaunchedEffect
        if (l.rev <= vm.consumedLanding) return@LaunchedEffect
        vm.consumedLanding = l.rev
        withFrameNanos { }
        land(l.key, "첫 로드/더 보기")
    }
    // 원인 헤딩 착지: 목록이 통째로 사라지는 전락과 첫 로드 실패 — 진입 뒤 첫 낭독이 원인이 되게(spec §3-5).
    val causeKind = phase is NearbyLoadPhase.Denied || phase is NearbyLoadPhase.ReducedAccuracy || phase is NearbyLoadPhase.OutOfCoverage || phase is NearbyLoadPhase.UnavailableHere || phase is NearbyLoadPhase.FailedLocation || phase is NearbyLoadPhase.FailedServer || phase is NearbyLoadPhase.Empty
    LaunchedEffect(phase::class, causeKind) {
        if (!causeKind) return@LaunchedEffect
        withFrameNanos { }
        runCatching { causeFocus.requestFocus() }.onFailure { Log.w("Nearby", "원인 헤딩 착지 실패", it) }
    }

    // 컴포지션 시점에 읽는다 — semantics 람다 안에서만 읽으면 값이 바뀌어도 재구성·시맨틱 무효화가 일어나지 않는다(M2 리뷰).
    val refreshState = if (isLoading) checking else null
    AppScreenScaffold(
        title = title,
        onBack = onBack,
        actions = {
            IconButton(
                onClick = {
                    // 「더 보기」가 착지한 줄은 다시 불러오면 접혀 사라진다. 그 줄이 쥔 포커스를 먼저 이 버튼으로 옮겨야 한소네 커서가 「뒤로」로 튀지 않는다.
                    runCatching { refreshFocus.requestFocus() }
                    vm.load(force = true)
                },
                modifier = Modifier.testTag("refresh").landingTarget(refreshFocus).semantics { refreshState?.let { stateDescription = it } },
            ) { Icon(Icons.Filled.Refresh, contentDescription = stringResource(R.string.android_common_refresh)) }
        },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).semantics { testTagsAsResourceId = true }) {
            // 상태 줄은 스크롤 밖에 고정한다(A82): 본문을 내려 읽은 뒤 상단 바의 새로고침을 누르면 한소네가 화면 밖 상태 줄의 결과를 읽지 않는다.
            StatusLine(notice, Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
            Column(Modifier.fillMaxWidth().weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
                val cause = Modifier.fillMaxWidth().mergedRow("cause", focus = causeFocus).headingText().padding(vertical = 8.dp)
                when (val p = phase) {
                    NearbyLoadPhase.Idle, NearbyLoadPhase.Loading -> Text(loadingText, Modifier.fillMaxWidth().mergedRow("loading").padding(vertical = 8.dp))
                    is NearbyLoadPhase.Loaded -> {
                        if (vm.isEmpty(p.payload)) {
                            val copy = vm.emptyCopy(p.payload)
                            Text(copy, Modifier.fillMaxWidth().mergedRow("empty").padding(vertical = 8.dp))
                        } else {
                            body(p.payload, requesterFor)
                        }
                    }
                    NearbyLoadPhase.Denied -> {
                        Text(stringResource(R.string.android_common_geoDeniedTitle), cause, style = MaterialTheme.typography.titleMedium)
                        Text(stringResource(R.string.android_common_geoDeniedDesc), Modifier.fillMaxWidth().mergedRow("cause-desc").padding(vertical = 8.dp))
                        Button(onClick = { if (!context.tryStartActivity(appDetailsSettingsIntent(context))) vm.notifyNoApp() }, Modifier.tapTarget().testTag("openSettings")) { Text(stringResource(R.string.android_common_openSettings)) }
                    }
                    NearbyLoadPhase.ReducedAccuracy -> {
                        Text(stringResource(R.string.android_common_geoReducedTitle), cause, style = MaterialTheme.typography.titleMedium)
                        Text(stringResource(R.string.android_common_geoReducedDesc), Modifier.fillMaxWidth().mergedRow("cause-desc").padding(vertical = 8.dp))
                        Button(
                            onClick = {
                                scope.launch {
                                    // 재요청이 업그레이드 다이얼로그를 띄운다(Android 12). 여전히 대략이면 설정으로.
                                    if (requestPrecise()) vm.load(force = true) else if (!context.tryStartActivity(appDetailsSettingsIntent(context))) vm.notifyNoApp()
                                }
                            },
                            Modifier.tapTarget().testTag("allowPrecise"),
                        ) { Text(stringResource(R.string.android_common_allowPrecise)) }
                    }
                    NearbyLoadPhase.OutOfCoverage -> Text(stringResource(R.string.android_common_outOfCoverage), cause)
                    is NearbyLoadPhase.UnavailableHere -> Text(
                        stringResource(when (p.reason) { UnavailableHereReason.seoulOnly -> R.string.android_common_unavailableHere_seoulOnly; UnavailableHereReason.noBusData -> R.string.android_common_unavailableHere_noBusData }),
                        cause,
                    )
                    NearbyLoadPhase.FailedLocation -> {
                        // 기기 위치 서비스 꺼짐은 렌더 시 다시 판정한다(spec §3-5) — 원인이 다르면 문장도 다르다.
                        if (!isLocationEnabled()) {
                            Text(stringResource(R.string.android_common_locationOff), cause, style = MaterialTheme.typography.titleMedium)
                            Button(onClick = { if (!context.tryStartActivity(locationSourceSettingsIntent())) vm.notifyNoApp() }, Modifier.tapTarget().testTag("openLocationSettings")) { Text(stringResource(R.string.android_common_openSettings)) }
                        } else {
                            Text(stringResource(R.string.android_common_locationFailed), cause, style = MaterialTheme.typography.titleMedium)
                        }
                    }
                    NearbyLoadPhase.FailedServer -> Text(failedText, cause, style = MaterialTheme.typography.titleMedium)
                    // 모든 kind(11종)의 fetch는 non-null이라 도달 불가(spec §3-5). 도달하게 되면 "부재"와 "실패"를 가르는 문장을 따로 둔다 — 지금은 방어.
                    NearbyLoadPhase.Empty -> Text(failedText, cause, style = MaterialTheme.typography.titleMedium)
                }
            }
        }
    }
}

// ── 도메인 본문(spec §3-6~3-9). 한 줄 = 한 객체, 거리는 보이는 글자 그대로(A75 판정 ⓐ). 낭독 이름은 병기처럼 글자와 다를 때만.

@Composable
private fun SubwayBody(
    result: SubwayNearbyResult,
    requesterFor: (String) -> FocusRequester,
    directionsEntryAllowed: Boolean,
    onOpenStation: (Place, returnKey: String, lineHint: String?) -> Unit,
) {
    val res = LocalContext.current.resources
    val lang = AppLocale.current(res)
    val isEn = AppLocale.dataLocale(res) == "en"
    for (station in result.stations) {
        val line = subwayStationLine(isEn, lang, station.stationName, station.nameEn, station.lines, station.linesEn)
        val distance = formatDistance(station.distanceMeters)
        val key = "station-${station.stationName}"
        StationTitle(
            station, joinText(line.visual, distance), joinText(line.spoken, distance).takeIf { it != joinText(line.visual, distance) }, key, requesterFor(key),
            spokenName = subwayStationSpokenName(isEn, lang, station.stationName, station.nameEn, station.lines, station.linesEn),
            directionsEntryAllowed = directionsEntryAllowed, onOpenStation = onOpenStation,
        )
        // 4-state를 뭉개지 않는다: 조회 실패 / 운행 시간 밖 / 실시간 미제공 / 정상(0건 포함)
        when {
            station.arrivalStatus == "unavailable" -> Text(stringResource(R.string.android_nearby_arrivalUnavailable), Modifier.fillMaxWidth().mergedRow("$key-status").padding(vertical = 8.dp))
            station.arrivalStatus == "closed" && station.firstTime != null -> Text(appLocalized(res, R.string.android_nearby_subwayClosed, station.firstTime!!), Modifier.fillMaxWidth().mergedRow("$key-status").padding(vertical = 8.dp))
            station.arrivalStatus == "closed" || station.arrivalStatus == "unknown" -> Text(stringResource(R.string.android_nearby_subwayNoRealtime), Modifier.fillMaxWidth().mergedRow("$key-status").padding(vertical = 8.dp))
            station.arrivals.isEmpty() -> Text(stringResource(R.string.android_station_noArrivals), Modifier.fillMaxWidth().mergedRow("$key-status").padding(vertical = 8.dp))
            else -> station.arrivals.forEachIndexed { i, arrival ->
                Text(
                    subwayArrivalText(res, isEn, arrival),
                    Modifier.fillMaxWidth().mergedRow("$key-arrival-$i").padding(vertical = 8.dp),
                )
            }
        }
    }
}

@Composable
private fun BusBody(stops: List<BusStop>, requesterFor: (String) -> FocusRequester, directionsEntryAllowed: Boolean, onOpenRouteStops: (returnKey: String, BusRouteStopsRoute) -> Unit) {
    val res = LocalContext.current.resources
    val lang = AppLocale.current(res)
    val hint = stringResource(R.string.android_nearby_routeStopsHint)
    val lowFloor = stringResource(R.string.android_nearby_lowFloor)
    val toHere = stringResource(R.string.directions_toHere)
    val rowNav = LocalPlaceRowNav.current
    for (stop in stops) {
        val heading = busStopHeading(stop, lang)
        val key = "stop-${stop.nodeId}"
        // 정류소 제목 작업 메뉴(B21 ⑤, iOS E65 → E72): 정류소 상세 화면이 없어 「여기까지 길찾기」 하나뿐. 길찾기 진입을 숨긴 자리엔 없다.
        val actions = if (directionsEntryAllowed && rowNav != null) listOf(
            CustomAccessibilityAction(toHere) { rowNav.openDirections(DirectionsPrefill(DirectionsPrefillRole.to, stop.name, stop.lat, stop.lng, stop.nameRoman)); true },
        ) else emptyList()
        Text(
            heading.visual,
            Modifier.fillMaxWidth().semantics { if (actions.isNotEmpty()) customActions = actions }.headingText().mergedRow(key, heading.spoken.takeIf { it != heading.visual }, focus = requesterFor(key)).padding(top = 12.dp, bottom = 4.dp),
            style = MaterialTheme.typography.titleMedium,
        )
        when {
            stop.arrivalStatus == "unavailable" -> Text(stringResource(R.string.android_nearby_arrivalUnavailable), Modifier.fillMaxWidth().mergedRow("$key-status").padding(vertical = 8.dp))
            stop.arrivals.isEmpty() -> Text(stringResource(R.string.android_nearby_noBusArrivals), Modifier.fillMaxWidth().mergedRow("$key-status").padding(vertical = 8.dp))
            else -> stop.arrivals.forEachIndexed { i, arrival ->
                val line = busArrivalLine(
                    AppLocale.dataLocale(res) == "en",
                    arrival,
                    routeNo = { appLocalized(res, R.string.android_nearby_routeNo, it) },
                    lowFloorLabel = lowFloor,
                    stopsBefore = { appLocalized(res, R.string.android_nearby_stopsBefore, it) },
                    minutesAway = { appLocalized(res, R.string.android_nearby_minutesAway, it) },
                )
                // 도착 행은 경유 정류소로 가는 버튼 — onClickLabel이 "두 번 탭하여 경유 정류소 보기"로 읽힌다(별도 hint 축 없음).
                Text(
                    line,
                    Modifier
                        .fillMaxWidth()
                        .landingTarget(requesterFor("$key-arrival-$i")) // pop 복귀 착지 대상(clickable의 focusable 앞)
                        .clickable(onClickLabel = hint, role = Role.Button) {
                            onOpenRouteStops("$key-arrival-$i", BusRouteStopsRoute(stop.source, if (stop.source == "tago") stop.cityCode else null, arrival.routeId, arrival.routeNo))
                        }
                        .testTag("$key-arrival-$i")
                        .defaultMinSize(minHeight = 48.dp)
                        .padding(vertical = 8.dp),
                )
            }
        }
    }
}

@Composable
private fun BikeBody(stations: List<BikeStation>, requesterFor: (String) -> FocusRequester) {
    val res = LocalContext.current.resources
    val lang = AppLocale.current(res)
    for (station in stations) {
        val line = bikeLine(
            station, lang,
            bikesAvailable = { appLocalized(res, R.string.android_nearby_bikesAvailable, it) },
            racksTotal = { appLocalized(res, R.string.android_nearby_racksTotal, it) },
        )
        val key = "bike-${station.stationId}"
        // 헤딩 없음 — 한 줄에 전부 흡수, 첫 행이 착지 지점.
        Text(line.visual, Modifier.fillMaxWidth().mergedRow(key, line.spoken.takeIf { it != line.visual }, focus = requesterFor(key)).padding(vertical = 8.dp))
    }
}

@Composable
private fun AroundBody(
    payload: AroundPayload,
    vm: NearbyScreenViewModel<AroundPayload>,
    requesterFor: (String) -> FocusRequester,
    directionsEntryAllowed: Boolean,
    onOpenDetail: (Place, returnKey: String, PlaceDomain?, stationLineHint: String?) -> Unit,
) {
    val res = LocalContext.current.resources
    val lang = AppLocale.current(res)
    val visibleCount by vm.visibleCount.collectAsState()
    val overview = payload.overview
    val onOpenPlace: (Place, String) -> Unit = { place, key -> onOpenDetail(place, key, null, null) }
    // 「물어보기」(장소 줄·이 위치): 돌아오면 누른 줄로 착지한다. 행 묶음에 「여기까지 길찾기」가 들어 있어 길찾기 진입이 없는 자리에서는
    // 묶음째 달지 않는다(iOS `directionsEntryAllowed`).
    val rowNav = LocalPlaceRowNav.current?.takeIf { directionsEntryAllowed }
    val askAbout: ((Place, String) -> Unit)? = rowNav?.let { nav -> { place, key -> vm.returnFocus.remember(key); nav.openChat(place) } }

    // 1. 위치 문장(헤딩, 첫 로드 착지 지점) — 내가 어디 서 있는지가 먼저 오는 질문이다. 수동 좌표로 조회했으면 "지정한 위치 기준"(spec §13-4, 완료 통지와 같은 술어).
    val placeName = overview?.place?.let { bilingualName(lang, it, en = null, roman = overview.placeRoman) }
    val hereRes = aroundHereResId(payload, hasPlace = placeName != null)
    val hereVisual = placeName?.let { appLocalized(res, hereRes, it.display) } ?: stringResource(hereRes)
    val hereSpoken = placeName?.let { appLocalized(res, hereRes, it.primary) }?.takeIf { it != hereVisual } // 같으면 넘기지 않는다(넘기면 글자를 지운다, A77)
    Text(hereVisual, Modifier.fillMaxWidth().headingText().mergedRow("around-top", hereSpoken, focus = requesterFor("around-top")).padding(vertical = 8.dp), style = MaterialTheme.typography.titleMedium)

    // 2. 한눈에 보기 — 헤딩 + 반경, 불릿 6개(각 한 객체, 낭독은 text, 시각은 한글 병기 꼬리)
    val overviewHeading = stringResource(R.string.whereAmI_overview_heading)
    if (overview != null) {
        Text("$overviewHeading ${appLocalized(res, R.string.whereAmI_overview_radius, formatDistance(overview.radiusMeters))}", Modifier.fillMaxWidth().mergedRow("overview").headingText().padding(top = 12.dp, bottom = 4.dp), style = MaterialTheme.typography.titleMedium)
        overview.bullets.zip(buildOverviewLines(overview, lang)).forEachIndexed { i, (bullet, line) ->
            // 문장이 부른 장소·역마다 「○○ 상세 보기」(B21 ⑥, iOS E65 — 채팅 산문·브리핑 동형, 문장 등장 순). 문장은 한 객체로 남는다.
            // 같은 대상의 이름은 화면에서 눌러도 열린다(E72). 노선 이름 안의 역 이름(「신림선 신림」의 앞 「신림」)은 누르는 자리가 아니다.
            val key = "overview-$i"
            val targets = overviewDetailTargets(bullet, lang)
            val open = { target: OverviewDetailTarget -> onOpenDetail(target.place, key, target.event?.let { PlaceDomain.Event(it) }, target.lineHint) }
            val actions = targets.map { target ->
                val label = appLocalized(res, if (target.isStation) R.string.transitGuide_openStation else R.string.android_chat_openPlace, target.name)
                CustomAccessibilityAction(label) { open(target); true }
            }.distinctBy { it.label } // 같은 라벨은 첫 동작만 실행된다(Compose는 라벨로 고른다) — 둘째는 닿지 않는 죽은 항목이라 뺀다(채팅 답변 줄 `AnswerBlock`과 같다)
            val row = Modifier.fillMaxWidth().semantics { if (actions.isNotEmpty()) customActions = actions }
                .mergedRow(key, line.text.takeIf { it != line.display }, focus = requesterFor(key)).padding(vertical = 8.dp)
            if (targets.isEmpty()) Text(line.display, row)
            else InlineTargetText(AnnotatedString(line.display), InlineTargets(targets.map { it.name }, targets.mapNotNull { it.lineHint }) { open(targets[it]) }, row)
        }
    } else if (payload.overviewFailed) {
        Text(overviewHeading, Modifier.fillMaxWidth().mergedRow("overview").headingText().padding(top = 12.dp, bottom = 4.dp), style = MaterialTheme.typography.titleMedium)
        Text(stringResource(R.string.whereAmI_overview_failed), Modifier.fillMaxWidth().mergedRow("overview-failed").padding(vertical = 8.dp))
    }

    // 3. 주변 상황(M4 자동 펼침) — 한눈에 보기 다음, 가게 목록 앞(iOS 순서). 조용히 나타나는 섹션이라 헤딩이 발견 경로.
    SceneAutoSection(payload, vm, requesterFor, askAbout, onOpenPlace)

    // 4. 이 위치에 관해 물어보기(B21 ⑦, iOS `ios.nearby.whereAmIChat`). 조망이 있을 때만(앵커 이름이 그 문장 재료다).
    if (rowNav != null && overview != null) {
        Button(
            onClick = { vm.returnFocus.remember(WHERE_AM_I_CHAT_KEY); rowNav.openChat(overviewAnchorPlace(overview, payload.lat, payload.lng, lang)) },
            Modifier.fillMaxWidth().tapTarget().testTag(WHERE_AM_I_CHAT_KEY).landingTarget(requesterFor(WHERE_AM_I_CHAT_KEY)),
        ) { Text(stringResource(R.string.android_nearby_whereAmIChat)) }
    }

    // 5. 주변 가게와 시설 — 장소 행은 버튼(상세) + 장소 줄 동작(B21 ③), 더 보기
    Text(stringResource(R.string.android_nearby_aroundPlacesHeading), Modifier.fillMaxWidth().mergedRow("places").headingText().padding(top = 12.dp, bottom = 4.dp), style = MaterialTheme.typography.titleMedium)
    val places = payload.places
    if (places == null) {
        Text(stringResource(R.string.android_nearby_aroundPlacesFailed), Modifier.fillMaxWidth().mergedRow("places-failed").padding(vertical = 8.dp))
    } else if (places.isEmpty()) {
        Text(stringResource(R.string.android_nearby_aroundEmpty), Modifier.fillMaxWidth().mergedRow("places-empty").padding(vertical = 8.dp))
    } else {
        for (p in places.take(visibleCount)) {
            val secondary = aroundSecondary(
                p, lang,
                direction = { bearingResId(it)?.let { id -> res.getString(id) } },
                suffixed = { appLocalized(res, R.string.android_nearby_directionSuffixed, it) },
                distance = { appLocalized(res, R.string.place_distance, it) },
            )
            val place = surroundingPlaceToPlace(p)
            val key = "place-${place.id}"
            val actions = if (askAbout != null) placeRowActions(place) { askAbout(place, key) } else emptyList()
            PlaceRow(place, lang, actions, secondaryOverride = secondary, onClick = { onOpenPlace(place, key) }, modifier = Modifier.landingTarget(requesterFor(key)))
        }
        if (places.size > visibleCount) {
            Button(onClick = { vm.revealMore(places.size) { i -> "place-${places[i].id}" } }, Modifier.tapTarget().testTag("showMore")) { Text(stringResource(R.string.actions_showMore)) }
        }
    }
}

/** 둘러보기 「이 위치에 관해 물어보기」 버튼의 testTag이자 복귀 착지 키. */
private const val WHERE_AM_I_CHAT_KEY = "whereAmIChat"

/**
 * 역 제목(헤딩) + 작업 메뉴(B21 ④, iOS `StationTitleActions` E65 → E72): 전화 걸기 → 여기까지 길찾기 → 상세 보기. 좌표(옵트인 `coords=1`)가 없는
 * 응답이면 셋 다 없다. 전화 동작은 늘 있고 라벨만 직통·대표번호로 갈린다(E45 판정 ④) — 결과(없음·찾는 중·실패)는 화면 통지 창구로 문장·진동.
 * **전화 저장소는 이 하위 컴포저블만 관찰한다** — 목록 본문이 읽으면 번호 도착·재확인마다 목록 전체가 다시 그려진다(`BriefingStationRow` 동형).
 * 좌표 유무로 본문을 가르지 않는다(가르면 좌표가 생기는 순간 헤딩 노드가 바뀌어 커서가 풀린다).
 */
@Composable
private fun StationTitle(
    station: NearbySubwayStation,
    visual: String,
    spoken: String?,
    key: String,
    focus: FocusRequester,
    spokenName: String,
    directionsEntryAllowed: Boolean,
    onOpenStation: (Place, returnKey: String, lineHint: String?) -> Unit,
    store: StationPhoneStore = StationPhoneStore.shared,
) {
    val context = LocalContext.current
    val res = context.resources
    val rowNav = LocalPlaceRowNav.current
    val results by store.results.collectAsState()
    val lineHint = nearbyStationLineHint(station.lines)
    val lat = station.lat
    val lng = station.lng
    // 목록이 보이는 동안(STARTED) 이 역의 번호를 신선하게 유지한다(저장소는 갱신되지 않은 값을 6분에 지운다, 브리핑 E45 동형).
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    if (lat != null && lng != null) LaunchedEffect(station.stationName, lineHint, lat, lng, lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { store.keepFresh(station.stationName, lat, lng, lineHint.orEmpty()) }
    }
    val actions = if (lat == null || lng == null) emptyList() else {
        val stop = TransitLegStop(name = station.stationName, lat = lat, lng = lng, nameEn = station.nameEn)
        val looked = StationPhoneStore.key(station.stationName, lat, lng, lineHint.orEmpty())?.let { results[it] }
        buildList {
            add(CustomAccessibilityAction(appLocalized(res, if (looked is StationPhoneResult.Representative) R.string.transitGuide_callStationRepresentative else R.string.transitGuide_callStation, spokenName)) {
                callStationPhone(store, stop, lineHint.orEmpty(), context::dial)?.let { AppNotices.post(res.getString(it.text), haptic = it.haptic) }
                true
            })
            if (directionsEntryAllowed && rowNav != null) add(CustomAccessibilityAction(res.getString(R.string.directions_toHere)) {
                rowNav.openDirections(DirectionsPrefill(DirectionsPrefillRole.to, station.stationName, lat, lng, station.nameEn))
                true
            })
            add(CustomAccessibilityAction(appLocalized(res, R.string.transitGuide_openStation, spokenName)) { onOpenStation(transitStopPlace(stop), key, lineHint); true })
        }
    }
    Text(
        visual,
        Modifier.fillMaxWidth().semantics { if (actions.isNotEmpty()) customActions = actions }.headingText().mergedRow(key, spoken, focus = focus).padding(top = 12.dp, bottom = 4.dp),
        style = MaterialTheme.typography.titleMedium,
    )
}

/** 지하철 도착 한 줄(§3-7 `subwayArrivalLine`) — 내 주변 지하철 화면과 장소 상세 역 도착 섹션이 공유한다. */
internal fun subwayArrivalText(res: Resources, isEn: Boolean, arrival: SubwayArrival): String {
    val segmentText = { seg: SubwayArrivalSegment ->
        val id = subwayArrivalSegmentResId(seg.key)
        if (id == null) {
            if (BuildConfig.DEBUG) error("subwayArrivalProseSegments 키 미매핑: ${seg.key}")
            seg.key // 릴리스는 키를 노출해 침묵을 피한다(빈 문자열 금지)
        } else appLocalized(res, id, *seg.args.toTypedArray())
    }
    return subwayArrivalLine(arrival, isEn, AppLocale.usesLooseSubwayProse(res), segmentText, res.getString(R.string.subwayArrival_express)) { appLocalized(res, R.string.subwayArrival_currentLocation, it) }
}

/** 소문자 8방위 → 리소스(`surroundingsNearby.direction.*` 재사용). 미지 값 null → 호출부가 방위 조각을 생략한다. */
internal fun bearingResId(bearing: String): Int? = when (bearing) {
    "n" -> R.string.surroundingsNearby_direction_n
    "ne" -> R.string.surroundingsNearby_direction_ne
    "e" -> R.string.surroundingsNearby_direction_e
    "se" -> R.string.surroundingsNearby_direction_se
    "s" -> R.string.surroundingsNearby_direction_s
    "sw" -> R.string.surroundingsNearby_direction_sw
    "w" -> R.string.surroundingsNearby_direction_w
    "nw" -> R.string.surroundingsNearby_direction_nw
    else -> null
}
