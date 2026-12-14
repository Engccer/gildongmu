package space.dodoplanet.gildongmu.directions

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import space.dodoplanet.gildongmu.a11y.HapticKind
import space.dodoplanet.gildongmu.a11y.Notice
import space.dodoplanet.gildongmu.kit.APIError
import space.dodoplanet.gildongmu.kit.BeaconDest
import space.dodoplanet.gildongmu.kit.PlacePhoneBook
import space.dodoplanet.gildongmu.kit.DataLocale
import space.dodoplanet.gildongmu.kit.DirectionsEndpoint
import space.dodoplanet.gildongmu.kit.DirectionsAddressState
import space.dodoplanet.gildongmu.kit.ManualLocation
import space.dodoplanet.gildongmu.kit.ManualVerdict
import space.dodoplanet.gildongmu.location.manualLocationLabel
import space.dodoplanet.gildongmu.location.StaleFix
import space.dodoplanet.gildongmu.location.staleWords
import space.dodoplanet.gildongmu.kit.DirectionsMode
import space.dodoplanet.gildongmu.kit.DirectionsModeOutcome
import space.dodoplanet.gildongmu.kit.DirectionsOutcomeClassifier
import space.dodoplanet.gildongmu.kit.DirectionsResults
import space.dodoplanet.gildongmu.kit.JourneyAboardDirection
import space.dodoplanet.gildongmu.kit.JourneyStationQuery
import space.dodoplanet.gildongmu.kit.JourneyTransferMode
import space.dodoplanet.gildongmu.kit.journeyTransferGuess
import space.dodoplanet.gildongmu.kit.KoreanParticle
import space.dodoplanet.gildongmu.kit.NearbyCoord
import space.dodoplanet.gildongmu.kit.RecentEndpoint
import space.dodoplanet.gildongmu.kit.RecentRoute
import space.dodoplanet.gildongmu.kit.RecentStation
import space.dodoplanet.gildongmu.kit.ReorderMove
import space.dodoplanet.gildongmu.a11y.pinnedOrderAfterMove
import space.dodoplanet.gildongmu.kit.RecentSearchStore
import space.dodoplanet.gildongmu.kit.RoutePoint
import space.dodoplanet.gildongmu.kit.RouteService
import space.dodoplanet.gildongmu.kit.SearchService
import space.dodoplanet.gildongmu.kit.StationService
import space.dodoplanet.gildongmu.kit.journeyAboardDirections
import space.dodoplanet.gildongmu.kit.journeyStationDisplayName
import space.dodoplanet.gildongmu.kit.joinText
import space.dodoplanet.gildongmu.kit.bilingualName
import space.dodoplanet.gildongmu.kit.isInKorea
import space.dodoplanet.gildongmu.kit.models.JourneyResponse
import space.dodoplanet.gildongmu.kit.models.JusoAddress
import space.dodoplanet.gildongmu.kit.models.Place
import space.dodoplanet.gildongmu.kit.models.SubwayArrival
import space.dodoplanet.gildongmu.kit.models.TransitModeAxis
import space.dodoplanet.gildongmu.kit.models.TransitRoute
import space.dodoplanet.gildongmu.kit.models.WalkRouteLine
import space.dodoplanet.gildongmu.location.LocationException
import space.dodoplanet.gildongmu.guide.GuideFormSync
import space.dodoplanet.gildongmu.guide.GuideWaypointSync

/** 조회 국면(iOS `DirectionsModel.Phase` 미러). 커버리지 밖은 실패가 아니다. */
sealed class DirectionsPhase {
    data object Idle : DirectionsPhase()
    data object NeedEndpoints : DirectionsPhase()
    data object Locating : DirectionsPhase()
    data object Loading : DirectionsPhase()
    data object GeoDenied : DirectionsPhase()
    data object GeoReduced : DirectionsPhase()
    data object GeoError : DirectionsPhase()
    data object OutOfCoverage : DirectionsPhase()
    data class Settled(val successCount: Int) : DirectionsPhase()
}

/** 출입구 승격본(A11) — 입력 필드가 아니라 여기 산다(승격은 경로·안내 층의 목적지이고 필드는 사용자가 고른 원명). */
data class PromotedDestination(val label: String, val lat: Double, val lng: Double)

/** 화면이 커서를 옮길 자리(spec §3-5). 한 요청 = 한 착지, seq가 바뀌면 화면이 한 프레임 뒤 대입한다. */
sealed class LandingTarget {
    data class Field(val field: DirectionsFieldTarget) : LandingTarget()
    data object Submit : LandingTarget()
    data class RecentRoute(val id: String) : LandingTarget()
    /** 수단 재조회로 찾은 경로의 펼침 행(E50 §4.3 — 라벨이 이름 + 요약이라 그것이 곧 결과 통지다). */
    data class RequeriedRoute(val routeKey: String) : LandingTarget()
    /** 수단 재조회 "없음" 문장(버튼 자리). */
    data class RequeryNone(val axis: TransitModeAxis) : LandingTarget()
    /** 지금 탄 열차 역을 고른 뒤 방면·노선 단계 줄(E71, iOS `beginAboardLanding`) — 시트가 닫힌 뒤 화면이 그 줄로 커서를 보낸다. */
    data object AboardStep : LandingTarget()
    /** 채팅 여정 카드가 넘긴 결과의 첫머리(E70-b2 ④ — 변형 제목, 변형이 하나면 결과의 첫 줄). */
    data object JourneyResult : LandingTarget()
}

/** 수단 재조회 한 축의 상태(E50 §4.3, iOS `TransitRequeryState` 미러). 부재 = 아직 누르지 않음(버튼). */
sealed class TransitRequeryState {
    data object Loading : TransitRequeryState()
    /** 이름 축(`highlight = [요청 축]`)을 실은 경로 — 목록 끝에 접힌 대안으로 붙는다. */
    data class Found(val route: TransitRoute) : TransitRequeryState()
    data object NotFound : TransitRequeryState()
    data object Failed : TransitRequeryState()
}

data class LandingRequest(val seq: Int, val target: LandingTarget)

data class DirectionsUiState(
    val from: DirectionsEndpoint? = DirectionsEndpoint.Current,
    val to: DirectionsEndpoint? = null,
    val via: DirectionsEndpoint.Place? = null,
    val phase: DirectionsPhase = DirectionsPhase.Idle,
    /** 결과·도보 줄·승격본은 **같은 순간에만** 커밋한다(중간 return에서 한쪽만 선 상태가 관찰되지 않게). */
    val results: DirectionsResults? = null,
    /**
     * 도보 줄 목록(E42·E52, `lines=2`). 서버 순서가 화면 순서이고 첫 줄이 기본 펼침이다. `results`의 도보 결과(= 첫 줄)와 같은
     * 응답에서 온 것만 노출한다(스냅샷 교체). 빈 목록 = 미조회·경로 없음·조회 실패.
     */
    val walkLines: List<WalkRouteLine> = emptyList(),
    /** 조회가 실패해 빠진 줄(서버 `failedLines`, E52 판정 (나)) — `walkLines`와 같은 응답에서만 커밋한다. */
    val walkLinesFailed: List<String> = emptyList(),
    val promotedDestination: PromotedDestination? = null,
    /** 조회 완료 세대(화면 펼침 상태 초기화 신호). */
    val resultsRevision: Int = 0,
    val isRefreshingCurrent: Boolean = false,
    /** "정확한 위치 허용" 재요청이 거부된 뒤에만 설정 열기 폴백을 낸다(spec §3-1 표 8). 새 조회·필드 변경에 리셋. */
    val preciseRetryFailed: Boolean = false,
    val isRequestingPrecise: Boolean = false,
    val currentAddress: String? = null,
    val currentAddressEnglish: String? = null,
    /** "현재 위치" 끝점이 옛 위치로 풀렸을 때 그 좌표의 측정 시각(epoch 초, spec 2026-09-23 stale-origin §4.3). 이때 `currentAddress`는 그 옛 좌표의 주소다. */
    val currentStaleAt: Double? = null,
    val recentRoutes: List<RecentRoute> = emptyList(),
    /**
     * `results`가 확정될 때 출발지가 수동 위치 **또는 옛 위치**였는가(iOS `resultsOriginNeedsStartNotice`) — 안내 시작 순간 "현재 위치에서 시작한다"
     * 고지의 근거. "지금 수동 위치가 켜져 있는가"가 아니라 **화면에 보이는 이 경로가 어느 좌표에서 계산됐는가**가 판정 축이다. `results`와 같은 순간에만 커밋한다.
     */
    val resultsOriginNeedsStartNotice: Boolean = false,
    /** 수단 재조회(E50). `results`와 같은 세대에만 산다 — 새 조회·결과 폐기가 비운다. */
    val transitRequery: Map<TransitModeAxis, TransitRequeryState> = emptyMap(),
    /** 자동차로 갈아탈 역(E70). 칸은 역이 정해졌을 때만 있고 하나라도 있으면 조회가 여정만 한다. 경유지·지금 탄 열차와 배타다(D14·R12). */
    val boardStation: RecentStation? = null,
    val alightStation: RecentStation? = null,
    /** 지금 탄 열차 출발(E71). 서 있는 동안 `from`은 그 역 좌표를 든다. */
    val aboardOrigin: AboardOrigin? = null,
    val aboardDirectionsState: AboardDirectionsState = AboardDirectionsState.Idle,
    /** 여정 조회 결과 3-state. `results`와 같은 세대에만 산다(결과 폐기·재조회 시작이 비운다). */
    val journeyOutcome: JourneyQueryOutcome? = null,
    /** 입구 검색(E77)에서 역·정류장을 골라 답을 기다리는 질문. 질문은 시트가 닫힌 뒤 화면이 띄우고, 답·취소가 비운다. */
    val pendingTransfer: PendingTransfer? = null,
    val journeyVariantIndex: Int = 0,
    val journeyEgressIndex: Int = 0,
    val landing: LandingRequest? = null,
    val notice: Notice = Notice(0, ""),
) {
    val hasJourneyStations: Boolean get() = boardStation != null || alightStation != null

    /** 지금 탄 열차 출발인데 방면이 아직 없다 — 조회는 하지 않고 화면이 단계 줄로 커서를 보낸다. */
    val aboardNeedsDirection: Boolean get() = aboardOrigin != null && aboardOrigin.direction == null

    val journeyFound: Boolean get() = journeyOutcome is JourneyQueryOutcome.Found

    /** 지금 탄 열차 출발의 경로 없음 갈래(`opposite`). 그 결과가 아니면 null. */
    val journeyAboardNoRoute: Boolean? get() = (journeyOutcome as? JourneyQueryOutcome.AboardNoRoute)?.opposite

    val isBusy: Boolean get() = phase == DirectionsPhase.Locating || phase == DirectionsPhase.Loading

    /** 찾은 재조회 경로(서버 `requeryAxes` 순서) — 목록 끝에 대안으로 붙는다. */
    val requeriedRoutes: List<TransitRoute>
        get() {
            val transit = results?.outcomes?.get(DirectionsMode.transit) as? DirectionsModeOutcome.Transit ?: return emptyList()
            return transit.result.knownRequeryAxes.mapNotNull { (transitRequery[it] as? TransitRequeryState.Found)?.route }
        }
}

/**
 * 길찾기 상태 머신(iOS `DirectionsModel` 미러, spec §4). 필드는 원자 확정, 조회는 3수단 병렬 + 수단별 상태 분류(:kit),
 * 통지는 단일 polite 창구(`notice`), 착지는 `landing` 요청. 탭 이탈은 조회를 취소하지 않는다(ViewModel이 산다).
 */
class DirectionsViewModel(
    private val routes: RouteService,
    private val search: SearchService,
    /** 지금 탄 열차의 방면 조회(E71) — 역 도착 목록(`arrivals`). 기본값이 없다. */
    private val stations: StationService,
    private val store: RecentSearchStore,
    private val locator: EndpointLocator,
    private val dataLocale: () -> String,
    private val strings: Strings,
    private val savedState: SavedStateHandle,
    /** 안내 목적지 전화번호부(E90) — 끝점 검색 선택과 정문 승격이 적는다. 기본값이 없다. */
    private val phoneBook: PlacePhoneBook,
    prefill: StateFlow<DirectionsPrefill?> = DirectionsPrefillStore.pending,
    private val takePrefill: (DirectionsPrefill) -> Boolean = DirectionsPrefillStore::take,
    private val io: CoroutineDispatcher = Dispatchers.IO,
    private val queryTimeoutMs: Long = 15_000,
    /** 수동 위치(spec §13-4) — 출발지 "현재 위치" 필드가 표시줄과 같은 문장을 낸다. 호출 시점 읽기(앱 싱글턴 캡처 없음). */
    private val manual: () -> ManualLocation? = { null },
    private val verdict: () -> ManualVerdict? = { null },
    /** 수동 위치 해제 — 출발지 「현재 위치로 되돌리기」가 부른다(웹 `clearManualLocation`). */
    private val clearManual: () -> Unit = {},
    /** epoch 초 — 옛 위치 경과 계산용(테스트가 고정한다). */
    private val epochNow: () -> Double = { System.currentTimeMillis() / 1000.0 },
    /** 옛 위치 전이(`LocationStore.staleChanges`) — 다른 화면의 측위 성공·실패를 칸이 따라가게 한다(구현 리뷰 M-2). */
    staleChanges: StateFlow<StaleFix?> = MutableStateFlow(null),
    /** 안내 주도 목적지·경유지 변경(M4b §3, iOS `GuideFormSyncStore`). 값이 오면 `applyGuideFormSync`가 읽고 비운다(`take`). */
    guideFormPending: Flow<Any?> = merge(GuideFormSync.pending, GuideFormSync.pendingWaypoint),
    private val takeGuideDestination: () -> DirectionsEndpoint.Place? = GuideFormSync::take,
    private val takeGuideWaypoint: () -> GuideWaypointSync? = GuideFormSync::takeWaypoint,
) : ViewModel() {
    private val staleWords = staleWords { key, args -> strings.get(key, *args) }

    private val _state = MutableStateFlow(
        DirectionsUiState(
            from = if (savedState.contains(KEY_FROM)) endpointFromJson(savedState[KEY_FROM]) else DirectionsEndpoint.Current,
            to = endpointFromJson(savedState[KEY_TO]),
            via = endpointFromJson(savedState[KEY_VIA]) as? DirectionsEndpoint.Place,
        ),
    )
    val state: StateFlow<DirectionsUiState> = _state.asStateFlow()

    /** 화면이 소비한 착지 seq(비저장 — 재생성 뒤 다시 착지하지 않는다). */
    var consumedLanding: Int = 0

    private var queryJob: Job? = null
    /** 무통지 조회 표식(M4b §3) — `runQuery` 진입이 매번 다시 정한다. 진행 중 조회는 하나뿐이라(`isInFlight`) 혼선이 없다. */
    private var silentQuery = false

    /** 재진입 가드(웹 in-flight ref) — 진행 중 재탭은 무시한다. */
    private var isInFlight = false
    /** 채팅 여정 카드의 재조회(B29)가 넘긴 기기 측위 — `runQuery`가 동기로 꺼내 그 조회 하나에만 쓴다. */
    private var pendingRealOrigin: CardOriginFix? = null
    /** 재조회 사유 통지를 측위·불러오기 국면 문장이 덮지 않게 잡는다(완료·실패 문장은 그대로 나간다). 다른 국면이 오면 풀린다. */
    private var holdRequeryNotice = false
    private var holdNextQueryNotice = false
    private val screenShown = MutableStateFlow(false)
    private var journeyPrefillJob: Job? = null

    /** 길찾기 화면이 컴포지션에 있는가(화면의 `DisposableEffect`가 알린다). 채팅 여정 카드 프리필은 화면이 선 뒤에 적용한다. */
    fun setScreenShown(shown: Boolean) { screenShown.value = shown }
    private var addressState = DirectionsAddressState()
    private var addressLanguage = dataLocale()
    private var addressJob: Job? = null
    /** 사용자가 최근 경로 목록을 건드렸으면 늦게 끝난 init 로드가 그 결과를 덮지 않는다. */
    private var recentRoutesTouched = false

    /** 방면·노선 묶음의 원천 — 역 도착 목록 한 번분(노선을 고르면 같은 목록에서 다시 묶는다). */
    private var aboardArrivals: List<SubwayArrival> = emptyList()
    /** 방면 조회 세대 — 늦은 응답이 새 지정·해제 뒤의 상태를 덮지 않게 한다. */
    private var aboardGeneration = 0
    private var aboardJob: Job? = null

    /** 여정 입력의 게이트(E70 D2) — 데이터 로케일 ko 하나(`canStartCarGuide`와 같은 관용구). 입력·조회 분기·최근 경로 문장·역 복원이 모두 이것을 본다. */
    val journeyInputEnabled: Boolean get() = dataLocale() == "ko"

    /** 지금 탄 열차 출발인데 방면이 아직 없다(화면이 조회 버튼에서 이것을 보고 단계 줄로 커서를 보낸다). */
    val aboardNeedsDirection: Boolean get() = _state.value.aboardNeedsDirection

    private class QueryTimeout : Exception("query timeout")

    /** 조회 시점의 출발·도착 좌표와 데이터 언어 — 재조회가 **같은 출발지·같은 언어**로 부른다(현재 위치를 다시 재면 다른 출발지의 경로가 섞인다). `results`와 같은 순간에만 커밋. */
    private data class ResultsCoords(val origin: NearbyCoord, val dest: NearbyCoord, val lang: String)
    private var resultsCoords: ResultsCoords? = null
    /** 진행 중인 재조회(축별). 새 조회·결과 폐기·화면 이탈이 함께 취소한다. */
    private val requeryJobs = HashMap<TransitModeAxis, Job>()

    private val initJob: Job = viewModelScope.launch {
        val recent = withContext(io) { store.routes() }
        if (!recentRoutesTouched) _state.update { it.copy(recentRoutes = recent) }
    }

    init {
        // 프리필(spec §5): 값이 오는 즉시 소비 — 탭이 이미 보이는 상태라 재컴포지션이 없어도 남는 값이 없다.
        viewModelScope.launch {
            prefill.collect { p -> if (p != null && takePrefill(p)) applyPrefill(p) }
        }
        // 안내 주도 폼 동기화(M4b §3): 탭이 안 보이는 동안 쌓인 값도 VM이 생기거나 살아 있는 즉시 소비한다(iOS는 TabView가 탭을 살려 둔다).
        viewModelScope.launch { guideFormPending.collect { if (it != null) applyGuideFormSync() } }
        // 첫 값은 진입 때 `loadCurrentAddressIfAuthorized`가 맡는다 — 전이만 따라간다.
        viewModelScope.launch { staleChanges.drop(1).collect(::syncCurrentFromStore) }
    }

    // ── 필드 ──────────────────────────────────────────────────────────────────

    /** 필드 확정은 엔드포인트 전체 교체(원자). 장소면 스코프 최근 목록에 기록, 이전 결과는 폐기. */
    fun setEndpoint(endpoint: DirectionsEndpoint, target: DirectionsFieldTarget) {
        // 입구 검색(`transfer`)의 역이 아닌 장소는 종전대로 경유지 확정이다.
        if (target == DirectionsFieldTarget.via || target == DirectionsFieldTarget.transfer) {
            (endpoint as? DirectionsEndpoint.Place)?.let(::setVia)
            return
        }
        // 지금 탄 열차는 출발지 칸의 값이라 다른 끝점이 들어오면 사라진다(R12).
        if (target == DirectionsFieldTarget.from) clearAboard()
        _state.update { if (target == DirectionsFieldTarget.from) it.copy(from = endpoint) else it.copy(to = endpoint) }
        recordRecent(endpoint, target)
        saveFields()
        clearResults()
    }

    /** 경유지 확정(N4) — 장소만(현재 위치는 경유지가 될 수 없다). */
    fun setVia(place: DirectionsEndpoint.Place) {
        // 경유지와 갈아탈 역은 함께 쓰지 않는다(D14) — 경유지가 서면 역 칸을 비운다. 지금 탄 열차 출발도 같다(R12).
        clearAboard()
        _state.update { it.copy(via = place, boardStation = null, alightStation = null) }
        recordRecent(place, DirectionsFieldTarget.via)
        saveFields()
        clearResults()
    }

    fun clearVia() {
        if (_state.value.via == null) return
        _state.update { it.copy(via = null) }
        saveFields()
        clearResults()
    }

    // ── 여정 입력(E70·E71, iOS `DirectionsModel` 여정 몫) ──────────────────────────

    /** 역 칸 하나를 정한다. 역이 서는 순간 여정이 되므로 경유지를 비운다(D14). 승차 쪽 지정과 지금 탄 열차는 배타다(R12 — 화면은 이미 그 입구를 숨긴다). */
    fun setJourneyStation(station: RecentStation, board: Boolean) {
        if (board) clearAboard()
        _state.update { if (board) it.copy(via = null, boardStation = station) else it.copy(via = null, alightStation = station) }
        saveFields()
        clearResults()
    }

    /** 「갈아탈 역 지우기」 — 두 칸을 함께 비워 세 수단 조회로 돌아간다(판정 21). */
    fun clearJourneyStations() {
        _state.update { it.copy(boardStation = null, alightStation = null) }
        clearResults()
    }

    /** 칸 하나만 비운다(밀기 「삭제」·남은 쪽 정리). */
    fun clearJourneyStation(board: Boolean) {
        _state.update { if (board) it.copy(boardStation = null) else it.copy(alightStation = null) }
        clearResults()
    }

    /** 최근 경로 복원(E70 §5.3) — 두 칸을 함께 정한다(없는 쪽은 비운다 — 이전 질의의 역이 딸려 가지 않게). 지금 탄 열차·경유지도 비운다. */
    fun setJourneyStations(board: RecentStation?, alight: RecentStation?) {
        clearAboard()
        _state.update { it.copy(via = null, boardStation = board, alightStation = alight) }
        saveFields()
        clearResults()
    }

    /** 변형 선택(결과에 변형이 둘일 때). 고르면 출구 선택은 처음으로 돌아간다. 범위 밖 값과 여정 결과가 없을 때는 무시한다. */
    fun selectJourneyVariant(index: Int) {
        val found = _state.value.journeyOutcome as? JourneyQueryOutcome.Found ?: return
        if (index !in found.result.variants.indices) return
        _state.update { it.copy(journeyVariantIndex = index, journeyEgressIndex = 0) }
    }

    /** 출구 선택(결과에 출구가 둘 이상일 때). 개수는 고른 변형이 정하므로 음수만 거른다. */
    fun selectJourneyEgress(index: Int) {
        if (_state.value.journeyOutcome !is JourneyQueryOutcome.Found || index < 0) return
        _state.update { it.copy(journeyEgressIndex = index) }
    }

    /**
     * 데이터 로케일이 ko 밖으로 바뀌었을 때 화면이 부른다(iOS `onChange(of: journeyInputEnabled)`) — 지금 탄 열차를 푼다.
     * 푼 뒤 조회가 일반 세 수단으로 떨어져 aboard 역이 최근 경로에 저장되는 일이 없게 한다.
     */
    fun onJourneyInputEnabledChanged(enabled: Boolean) {
        if (!enabled) clearAboard()
    }

    /**
     * 출발지를 지금 탄 열차로 바꾼다(E71). 출발지 칸을 대체하고 경유지·역 A는 비운다(열차 출발과 배타 — R12). 역 B는 그대로.
     * 노선은 장소 힌트, 없으면 도착 목록의 노선이 하나일 때 그것, 둘 이상이면 질문한다(`Lines`).
     */
    fun startAboard(station: RecentStation) {
        _state.update {
            it.copy(
                via = null, boardStation = null,
                from = DirectionsEndpoint.Place(station.label, station.lat, station.lng, labelRoman = null),
                aboardOrigin = AboardOrigin(station, station.line, direction = null),
            )
        }
        saveFields()
        clearResults()
        loadAboardDirections()
    }

    fun chooseAboardLine(line: String) {
        val s = _state.value
        val origin = s.aboardOrigin ?: return
        if (s.aboardDirectionsState !is AboardDirectionsState.Lines) return
        _state.update {
            it.copy(
                aboardOrigin = origin.copy(line = line),
                aboardDirectionsState = AboardDirectionsState.Loaded(journeyAboardDirections(aboardArrivals, line)),
            )
        }
    }

    fun chooseAboardDirection(direction: JourneyAboardDirection) {
        val s = _state.value
        val origin = s.aboardOrigin ?: return
        val state = s.aboardDirectionsState as? AboardDirectionsState.Loaded ?: return
        if (direction !in state.directions) return
        _state.update { it.copy(aboardOrigin = origin.copy(direction = direction)) }
    }

    /** 실패와 오는 열차 없음(열차는 잠시 뒤 올 수 있다)에서 다시 조회한다. */
    fun retryAboardDirections() {
        val s = _state.value
        if (s.aboardOrigin == null) return
        if (s.aboardDirectionsState != AboardDirectionsState.Failed && s.aboardDirectionsState != AboardDirectionsState.Loaded(emptyList())) return
        loadAboardDirections()
    }

    /**
     * 지금 탄 열차 출발을 지운다 — 출발지 칸에 다른 끝점을 고르는 `setEndpoint(_, from)`가 부른다. 칸 값을 대신하던 `from`은 기본 출발지
     * (현재 위치)로 되돌린다(호출부가 곧 다른 끝점을 넣는다).
     */
    fun clearAboard() {
        if (_state.value.aboardOrigin == null) return
        aboardGeneration += 1
        aboardJob?.cancel()
        aboardJob = null
        aboardArrivals = emptyList()
        _state.update { it.copy(aboardOrigin = null, aboardDirectionsState = AboardDirectionsState.Idle, from = DirectionsEndpoint.Current) }
        saveFields()
        clearResults()
    }

    /** 화면을 다시 띄울 때 로딩 중에 끊겼던 방면 조회를 이어 한다(`Idle`로 남은 것 — 실패와 미완료를 뭉개지 않는다). */
    fun resumeAboardDirections() {
        val s = _state.value
        if (s.aboardOrigin == null || !s.aboardNeedsDirection || s.aboardDirectionsState != AboardDirectionsState.Idle) return
        loadAboardDirections()
    }

    /** 방면 조회: 15초 상한·세대 가드. 응답 null(미커버)은 `Unavailable`, 예외(만료 포함)는 `Failed`, 취소는 무시한다. */
    private fun loadAboardDirections() {
        val origin = _state.value.aboardOrigin ?: return
        aboardGeneration += 1
        val generation = aboardGeneration
        aboardJob?.cancel()
        _state.update { it.copy(aboardDirectionsState = AboardDirectionsState.Loading) }
        val name = journeyStationDisplayName(origin.station.label)
        aboardJob = viewModelScope.launch {
            val settled = withContext(io) { timed { stations.arrivals(name, "ko", origin.station.lat, origin.station.lng) } }
            currentCoroutineContext().ensureActive()
            if (generation != aboardGeneration) return@launch
            settled.fold(
                onSuccess = { response ->
                    if (response == null) {
                        _state.update { it.copy(aboardDirectionsState = AboardDirectionsState.Unavailable) }
                    } else {
                        aboardArrivals = response.arrivals
                        val current = _state.value.aboardOrigin ?: return@fold
                        val result = settleAboardDirections(aboardArrivals, current.line)
                        _state.update { it.copy(aboardOrigin = current.copy(line = result.line), aboardDirectionsState = result.state) }
                    }
                },
                onFailure = { _state.update { it.copy(aboardDirectionsState = AboardDirectionsState.Failed) } },
            )
        }
    }

    /** 단계 줄의 문장(`Idle`이면 줄이 없다). */
    fun aboardStepText(): String? = space.dodoplanet.gildongmu.directions.aboardStepText(_state.value.aboardDirectionsState, strings)

    fun aboardDirectionRowText(direction: JourneyAboardDirection): String =
        space.dodoplanet.gildongmu.directions.aboardDirectionRowText(direction, strings)

    /** 역 칸 한 줄(「칸 이름, 역 이름」) — 칸은 역이 정해졌을 때만 그려진다. */
    fun stationFieldText(board: Boolean): String {
        val s = _state.value
        return space.dodoplanet.gildongmu.directions.stationFieldText(if (board) s.boardStation else s.alightStation, board, strings)
    }

    /**
     * 안내 주도 목적지·경유지 변경의 폼 반영(M4b §3, iOS `consumeGuideFormSync`) — 이 VM의 유일한 진입점. 목적지: 출발지 = 현재 위치(안내 세션이
     * 실제로 그렇다 — 재조회 결과의 출발점 의미 일치) + 도착지 확정(`setEndpoint` — 최근 기록 경로 그대로). 경유지: `setVia`, 안내 중 삭제는 `clearVia`
     * (E94h 위원장 판정 2026-12-03). 같은 값 재선택·없는 경유지 비우기는 전부 생략하고, 바뀐 것이 있으면 무통지 조회.
     */
    fun applyGuideFormSync() {
        var changed = false
        takeGuideDestination()?.let { endpoint ->
            if (endpoint != _state.value.to) {
                if (_state.value.from != DirectionsEndpoint.Current) setEndpoint(DirectionsEndpoint.Current, DirectionsFieldTarget.from)
                setEndpoint(endpoint, DirectionsFieldTarget.to)
                changed = true
            }
        }
        when (val via = takeGuideWaypoint()) {
            is GuideWaypointSync.Set -> if (via.place != _state.value.via) {
                setVia(via.place)
                changed = true
            }
            GuideWaypointSync.Cleared -> if (_state.value.via != null) {
                clearVia()
                changed = true
            }
            null -> {}
        }
        if (changed) runQuery(silently = true)
    }

    /** 출발↔도착 원자 교환(미확정 null도 그대로). 기록 없음 — 재배치일 뿐 새 확정이 아니다. */
    fun swap() {
        // 지금 탄 열차는 출발지 전용이라 도착지와 바꿀 수 없다(R12 — 화면은 항목을 숨긴다).
        if (_state.value.aboardOrigin != null) return
        // 출발↔도착이 뒤집히면 역 칸의 방향도 뒤집힌다(웹 swapFields 동형).
        _state.update { it.copy(from = it.to, to = it.from, boardStation = it.alightStation, alightStation = it.boardStation) }
        saveFields()
        clearResults()
    }

    private fun recordRecent(endpoint: DirectionsEndpoint, target: DirectionsFieldTarget) {
        if (endpoint is DirectionsEndpoint.Place) {
            store.recordEndpoint(RecentEndpoint(endpoint.label, endpoint.lat, endpoint.lng, labelRoman = endpoint.labelRoman), target.recentScope)
        }
    }

    private fun saveFields() {
        val s = _state.value
        // 지금 탄 열차는 저장하지 않으므로(R11) 그 역 좌표를 든 `from`도 저장하지 않는다 — 프로세스 재생성 뒤 지나간 역이 일반 출발지로 되살아나 조회·최근 경로에 남지 않게 현재 위치로 쓴다.
        val from = if (s.aboardOrigin != null) DirectionsEndpoint.Current else s.from
        savedState[KEY_FROM] = from?.toJson() ?: ""
        savedState[KEY_TO] = s.to?.toJson() ?: ""
        savedState[KEY_VIA] = s.via?.toJson() ?: ""
    }

    /** 필드가 바뀌면 이전 결과·상태를 폐기하고 진행 조회를 취소한다(늦은 응답이 초기화 화면을 되채우지 않게). */
    private fun clearResults() {
        queryJob?.cancel()
        cancelCurrentAddress()
        isInFlight = false
        cancelRequeries()
        _state.update {
            it.copy(
                results = null, walkLines = emptyList(), walkLinesFailed = emptyList(), promotedDestination = null, resultsOriginNeedsStartNotice = false,
                journeyOutcome = null, phase = DirectionsPhase.Idle, notice = next(""), preciseRetryFailed = false,
            )
        }
    }

    // ── 조회 ──────────────────────────────────────────────────────────────────

    /**
     * `silently`(M4b, iOS `runQuery(silently:)` spec 2026-08-12 §5.3) = 안내 주도 폼 동기화 재조회 — 국면·완료 문장으로 `notice`(상태 줄 = 라이브 리전)를
     * 올리지 않는다. 결과는 안내 시트 뒤 화면 최신화용이라 통지가 안내 발화와 경합할 이유가 없다. 표식은 다음 진입이 매번 다시 정한다.
     */
    fun runQuery(silently: Boolean = false) {
        if (isInFlight) return
        // 사유 통지 보류는 카드 재조회 그 한 번에만 걸린다 — 성공 완료는 `setPhase`를 지나지 않으므로 다음 조회가 시작할 때 다시 정한다.
        holdRequeryNotice = holdNextQueryNotice
        holdNextQueryNotice = false
        silentQuery = silently
        // 방면 전에는 조회하지 않는다(화면이 질문으로 안내한다).
        if (_state.value.aboardNeedsDirection) return
        val s = _state.value
        val from = s.from
        val to = s.to
        if (from == null || to == null) {
            setPhase(DirectionsPhase.NeedEndpoints)
            return
        }
        isInFlight = true
        val realOrigin = pendingRealOrigin
        pendingRealOrigin = null
        _state.update { it.copy(preciseRetryFailed = false) }
        // iOS와 같이 진행 국면에 동기로 들어간다 — 버튼 가드·상태 문장이 첫 디스패치를 기다리지 않는다(M1 판정).
        setPhase(if (from == DirectionsEndpoint.Current || to == DirectionsEndpoint.Current) DirectionsPhase.Locating else DirectionsPhase.Loading)
        val addressRequest = if (from == DirectionsEndpoint.Current || to == DirectionsEndpoint.Current) beginCurrentAddress() else null
        queryJob = viewModelScope.launch {
            try {
                performQuery(from, to, s.via, addressRequest, realOrigin)
            } finally {
                // 취소된(옛) 조회가 새 조회의 가드를 풀지 않도록 — 살아 있을 때만 리셋.
                if (currentCoroutineContext().isActive) isInFlight = false
            }
        }
    }

    /** `realOrigin`: 채팅 여정 카드의 재조회만 넘긴다 — 「현재 위치」를 수동 지정 위치가 아니라 카드가 잰 기기 위치로 푼다(iOS `runQuery(realOrigin:)`). */
    private suspend fun performQuery(from: DirectionsEndpoint, to: DirectionsEndpoint, via: DirectionsEndpoint.Place?, addressRequest: DirectionsAddressState.Request?, realOrigin: CardOriginFix?) {
        cancelRequeries()
        // 여정 결과도 같은 스냅샷 교체(옛 결과의 「안내 시작」이 측위·조회 동안 남지 않게).
        _state.update { it.copy(results = null, journeyOutcome = null, walkLines = emptyList(), walkLinesFailed = emptyList(), promotedDestination = null, resultsOriginNeedsStartNotice = false) }
        var current: NearbyCoord? = null
        // 현재 위치 끝점이 옛 위치로 풀렸으면 그 좌표의 측정 시각(완료 통지 뒷문장·안내 시작 고지).
        var staleAt: Double? = null
        // 이 조회의 **출발지**가 수동 위치였는가(안내 시작 고지 근거). 측위 호출 직전 스냅샷 — 대기 중 수동 위치가 새로 켜지는 경합에서 GPS 좌표를
        // 수동 기원으로 오분류하지 않는다. 로컬로 들고 있다가 `results`와 같은 순간에만 커밋한다.
        var usedManualOrigin = false
        if (from == DirectionsEndpoint.Current || to == DirectionsEndpoint.Current) {
            val request = requireNotNull(addressRequest)
            usedManualOrigin = realOrigin == null && from == DirectionsEndpoint.Current && manual() != null
            var handedOff = false
            try {
                current = try {
                    when (realOrigin) {
                        null -> locator.currentCoordinate(force = false)
                        is CardOriginFix.Fix -> realOrigin.coord
                        // 카드의 측위가 실패했으면 같은 사유로 — 아래 실패 갈래(옛 위치 폴백 포함)가 그대로 가른다.
                        is CardOriginFix.Failed -> throw LocationException(realOrigin.kind)
                    }
                } catch (e: LocationException) {
                    currentCoroutineContext().ensureActive()
                    // 취득 실패인데 옛 좌표가 있으면 그 옛 위치로 계속한다(위원장 판정 2026-09-23). 권한 축은 옛 위치로 답하지 않는다.
                    val stale = if (e.kind == LocationException.Kind.Unavailable) locator.staleFix() else null
                    if (stale == null) {
                        // 거부·정밀 꺼짐·취득 실패는 다른 문장(3-state).
                        setPhase(
                            when (e.kind) {
                                LocationException.Kind.Denied -> DirectionsPhase.GeoDenied
                                LocationException.Kind.ReducedAccuracy -> DirectionsPhase.GeoReduced
                                LocationException.Kind.Unavailable -> DirectionsPhase.GeoError
                            },
                        )
                        return
                    }
                    staleAt = stale.fixedAtEpoch
                    NearbyCoord(stale.lat, stale.lng)
                }
                currentCoroutineContext().ensureActive()
                // 현재 위치가 서비스 지역 밖이면 조회 자체를 중단(upstream 0 호출). 오류가 아니라 커버리지 안내.
                if (!isInKorea(current.lat, current.lng)) {
                    setPhase(DirectionsPhase.OutOfCoverage)
                    return
                }
                val acquired = current
                if (acceptsCurrentAddress(request)) {
                    val stalePin = staleAt
                    markStale(stalePin?.let { StaleFix(acquired.lat, acquired.lng, it) })
                    addressJob = viewModelScope.launch {
                        try { syncCurrentAddress(acquired, request) }
                        finally { finishCurrentAddress(request) }
                    }
                    handedOff = true
                }
                setPhase(DirectionsPhase.Loading)
            } finally {
                if (!handedOff) finishCurrentAddress(request)
            }
        }
        currentCoroutineContext().ensureActive()
        // `Current`가 있으면 위에서 `current`가 채워졌으므로 도달 불가 — 도달하면 침묵 고착이 아니라 사유 있는 상태로(3-state).
        val origin = coordinateOf(from, current)
        val queried = coordinateOf(to, current)
        if (origin == null || queried == null) {
            setPhase(DirectionsPhase.GeoError)
            return
        }
        val viaCoord = via?.let { RoutePoint(it.lat, it.lng) }
        if (viaCoord != null && !isInKorea(viaCoord.lat, viaCoord.lng)) {
            setPhase(DirectionsPhase.OutOfCoverage)
            return
        }

        // 역을 하나라도 지정했으면 여정만 조회한다(E70 D12). 출입구 승격(A11)은 하지 않는다 — 마지막 택시가 목적지까지 가므로 뜻이 없다.
        // 지금 탄 열차인데 여정 조회가 막힌 조건(ko 밖)이면 일반 세 수단 조회로 떨어져 aboard 역이 최근 경로에 저장되지 않도록 조회하지 않는다(R11).
        val journeyState = _state.value
        if (journeyState.aboardOrigin != null && !journeyInputEnabled) {
            setPhase(DirectionsPhase.Idle)
            return
        }
        if (journeyInputEnabled && (journeyState.hasJourneyStations || journeyState.aboardOrigin != null)) {
            performJourney(from, to, origin, queried, usedManualOrigin || (from == DirectionsEndpoint.Current && staleAt != null), staleAt)
            return
        }

        // 승격 왕복도 이 조회의 일부라 loading 안에서 돈다(직전 settled에 머물면서 결과만 빈 창 방지).
        val lang = dataLocale()
        var promoted: PromotedDestination? = null
        if (to is DirectionsEndpoint.Place && lang == "ko") {
            val entrance = withContext(io) { search.destinationEntrance(to.label, queried.lat, queried.lng, origin.lat, origin.lng) }
            currentCoroutineContext().ensureActive()
            if (entrance != null) promoted = PromotedDestination(entrance.name, entrance.lat, entrance.lng)
        }
        // 정문으로 승격하면 안내 제목의 이름·좌표가 정문 것이 된다 — 고른 장소의 전화번호를 그 열쇠로도 적는다(E90).
        if (promoted != null && to is DirectionsEndpoint.Place) {
            phoneBook.guideDestinationPhone(BeaconDest(queried.lat, queried.lng), to.label)
                ?.let { phoneBook.note(promoted.label, promoted.lat, promoted.lng, it) }
        }
        val dest = promoted?.let { NearbyCoord(it.lat, it.lng) } ?: queried

        val dl = if (lang == "ko") DataLocale.ko else DataLocale.en
        val settled = coroutineScope {
            // 대중교통은 경유지가 있으면 호출하지 않는다(ODsay 미지원) — 실패도 경로 없음도 아닌 별도 상태.
            val transit = async(io) {
                if (viaCoord == null) timed { routes.transit(origin.lat, origin.lng, dest.lat, dest.lng, includeStops = true, lang = lang) } else null
            }
            // 도보 줄 목록(E42). 첫 줄 실패는 서버 502(→ 실패), 둘째 줄 실패는 서버가 그 줄만 빼서 흡수한다. 빈 목록 = 경로 없음.
            val walk = async(io) { timed { routes.walkLines(origin.lat, origin.lng, dest.lat, dest.lng, dl, viaCoord) } }
            val car = async(io) { timed { routes.car(origin.lat, origin.lng, dest.lat, dest.lng, lang, via = viaCoord, traffic = true) } }
            Triple(transit.await(), walk.await(), car.await())
        }
        currentCoroutineContext().ensureActive()
        val (transit, walk, car) = settled
        val outcomes = mapOf(
            DirectionsMode.transit to (transit?.let(DirectionsOutcomeClassifier::classifyTransit) ?: DirectionsModeOutcome.UnsupportedWaypoint),
            DirectionsMode.car to DirectionsOutcomeClassifier.classifyCar(car),
            DirectionsMode.walk to DirectionsOutcomeClassifier.classifyWalk(walk.map { it.lines.firstOrNull()?.route }),
        )
        // 서버 마커 이중 방어 — place 종단점이 한국 밖일 수 있다. 하나라도 감지하면 화면 전체를 전환한다.
        if (outcomes.values.any { it.isOutOfCoverage }) {
            setPhase(DirectionsPhase.OutOfCoverage)
            return
        }
        val results = DirectionsResults(outcomes)
        val needsStartNotice = usedManualOrigin || (from == DirectionsEndpoint.Current && staleAt != null)
        // 경로를 하나도 못 찾았으면 붙이지 않는다 — "찾지 못했습니다. … 찾았습니다."가 되어 앞뒤가 모순된다(위원장 판정 2026-09-23).
        val staleNotice = staleAt?.takeIf { results.successCount > 0 }?.let { strings.get("directions.staleOriginNotice", staleWords.age(it, epochNow())) }
        initJob.join()
        val recent = store.recordRoute(RecentRoute(recentSide(from), recentSide(to), via?.let(::recentSide), boardStation = null, alightStation = null))
        resultsCoords = ResultsCoords(origin, dest, lang)
        _state.update {
            it.copy(
                results = results, walkLines = walk.getOrNull()?.lines.orEmpty(), walkLinesFailed = walk.getOrNull()?.failedLines.orEmpty(),
                promotedDestination = promoted,
                resultsOriginNeedsStartNotice = needsStartNotice,
                phase = DirectionsPhase.Settled(results.successCount), resultsRevision = it.resultsRevision + 1,
                recentRoutes = recent,
                // 완료 통지는 합산 1문장(수단별 개별 통지 금지). 포커스는 옮기지 않는다(위원장 판정 2026-08-02).
                // 옛 위치로 찾았으면 같은 통지의 뒷문장으로 밝힌다(출발지 칸에만 있으면 칸으로 되돌아가야 안다).
                notice = queryNotice(
                    it.notice,
                    isFailure = results.successCount == 0,
                    text =
                    listOfNotNull(
                        if (results.successCount > 0) strings.get("directions.readySummary", results.successCount) else strings.get("directions.allFailed"),
                        staleNotice,
                    ).joinToString(" "),
                ),
            )
        }
    }

    /**
     * 여정 조회(E70 §5.2, iOS `performJourney`). 결과는 3-state(찾음·경로 없음·조회 실패)이고 완료 통지는 합산 한 문장(기존 창구)이다.
     * 포커스는 옮기지 않는다 — 조회 완료 시 조회 버튼에 머무는 이 화면의 규칙(위원장 판정 2026-08-02) 그대로다. 이 시점 국면은 이미 Loading이다.
     */
    private suspend fun performJourney(from: DirectionsEndpoint, to: DirectionsEndpoint, origin: NearbyCoord, dest: NearbyCoord, originNeedsStartNotice: Boolean, staleAt: Double?) {
        val s = _state.value
        val aboard = s.aboardOrigin
        // 지금 탄 열차(E71)는 승차 쪽 질의에 고른 방향을 싣는다(`boardKind=aboard`). 이름은 역 표시 이름, 좌표는 고른 역이다.
        val board = aboard?.let { a ->
            JourneyStationQuery(journeyStationDisplayName(a.station.label), a.station.lat, a.station.lng, a.line, kind = null, aboardDirection = a.direction?.direction)
        } ?: s.boardStation?.let { JourneyStationQuery(it.label, it.lat, it.lng, it.line, it.kind, aboardDirection = null) }
        val alight = s.alightStation?.let { JourneyStationQuery(it.label, it.lat, it.lng, it.line, it.kind, aboardDirection = null) }
        val settled = withContext(io) { timed { routes.journey(origin.lat, origin.lng, dest.lat, dest.lng, board, alight) } }
        currentCoroutineContext().ensureActive()
        val outcome: JourneyQueryOutcome = settled.fold(
            onSuccess = { response ->
                when (response) {
                    JourneyResponse.OutOfCoverage -> {
                        setPhase(DirectionsPhase.OutOfCoverage)
                        return
                    }
                    is JourneyResponse.Result -> when {
                        response.result.variants.isNotEmpty() -> JourneyQueryOutcome.Found(response.result)
                        aboard != null -> JourneyQueryOutcome.AboardNoRoute(opposite = response.result.designatedMissing?.oppositeDirection == true)
                        else -> JourneyQueryOutcome.NoRoute
                    }
                }
            },
            onFailure = { JourneyQueryOutcome.Failed },
        )
        val found = outcome is JourneyQueryOutcome.Found
        // 옛 위치로 찾았으면 같은 통지·상태 줄의 뒷문장으로 밝힌다(일반 조회와 같은 계약).
        val staleNotice = staleAt?.takeIf { found }?.let { strings.get("directions.staleOriginNotice", staleWords.age(it, epochNow())) }
        // 지금 탄 열차 출발은 저장하지 않는다(R11 — 열차 위치는 그때뿐이다).
        val recent = if (found && aboard == null) {
            initJob.join()
            store.recordRoute(RecentRoute(recentSide(from), recentSide(to), null, boardStation = s.boardStation, alightStation = s.alightStation))
        } else null
        val phase = DirectionsPhase.Settled(if (found) 1 else 0)
        val text = journeyOutcomeText(outcome, strings)
            ?: listOfNotNull(strings.get("directions.readySummary", 1), staleNotice).joinToString(" ")
        _state.update {
            val notice = queryNotice(it.notice, text, isFailure = !found)
            it.copy(
                journeyOutcome = outcome, journeyVariantIndex = 0, journeyEgressIndex = 0,
                resultsOriginNeedsStartNotice = originNeedsStartNotice,
                phase = phase, resultsRevision = it.resultsRevision + 1,
                recentRoutes = recent ?: it.recentRoutes,
                notice = if (notice === it.notice) notice else notice.copy(haptic = if (found) HapticKind.success else HapticKind.failure),
            )
        }
    }

    /**
     * 수단 조회 15초 상한. ⚠ 블록이 `Result`를 돌려주므로 바깥 null은 **만료만** 뜻한다 — 블록 값을 그대로 두면 transit의
     * 정상 "경로 없음"(null)이 만료 null과 같은 값이 되어 `Error`로 낭독된다(3-state 붕괴). `withTimeout`의 예외는
     * `CancellationException`이라 분류기가 다시 던지므로 `OrNull` 판이 필수.
     */
    private suspend fun <T> timed(block: suspend () -> T): Result<T> =
        withTimeoutOrNull(queryTimeoutMs) { settle(block) } ?: Result.failure(QueryTimeout())

    /** 취소는 삼키지 않는다(`runCatching` 금지, README §3). */
    private suspend fun <T> settle(block: suspend () -> T): Result<T> = try {
        Result.success(block())
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        Result.failure(e)
    }

    /** "정확한 위치 허용"(GeoReduced 해결 버튼): 재요청이 FINE이면 재조회, 아니면 통지만. */
    fun requestPreciseLocation() {
        if (_state.value.isRequestingPrecise) return
        _state.update { it.copy(isRequestingPrecise = true) }
        viewModelScope.launch {
            val granted = try {
                locator.requestPreciseLocation()
            } finally {
                _state.update { it.copy(isRequestingPrecise = false) }
            }
            if (granted) {
                runQuery()
            } else {
                _state.update { it.copy(preciseRetryFailed = true, notice = next(strings.get("android.common.geoReducedDesc"))) }
            }
        }
    }

    // ── 수단 재조회(E50 §4.3) ─────────────────────────────────────────────────

    /**
     * 수단 재조회 1회 — 사용자가 버튼을 눌렀을 때만(ODsay 호출당 과금, 자동 조회 금지). 조회 중 재탭은 무시한다(버튼은 `enabled=false`가 아니라
     * 이 가드 — 비활성은 포커스를 떨군다). 끝나면 그 세대가 살아 있을 때만 커밋한다: 찾음·없음은 결과 요소로 착지(결과 요소가 읽히므로 통지 없음),
     * 실패는 버튼이 남아 포커스가 그대로라 통지 + 실패 진동(화면 변화 없는 활성화 응답 — 통지가 유일한 증거, iOS `.high` 동형·E45 선례).
     */
    fun requery(axis: TransitModeAxis) {
        val coords = resultsCoords ?: return
        if (_state.value.transitRequery[axis] == TransitRequeryState.Loading) return
        val revision = _state.value.resultsRevision
        _state.update { it.copy(transitRequery = it.transitRequery + (axis to TransitRequeryState.Loading)) }
        requeryJobs[axis] = viewModelScope.launch {
            val settled = withContext(io) {
                timed { routes.transitModeRequery(coords.origin.lat, coords.origin.lng, coords.dest.lat, coords.dest.lng, axis, coords.lang) }
            }
            // 화면 이탈로 취소됐거나 그 사이 새 조회·결과 폐기가 있었으면 옛 세대 결과는 버린다(통지·포커스 이동도 없다). 세대를 끝내는
            // 경로는 전부 `cancelRequeries()`로 먼저 끊으므로 아래 세대 비교는 취소 누락 대비다.
            currentCoroutineContext().ensureActive()
            if (revision != _state.value.resultsRevision || resultsCoords == null) return@launch
            requeryJobs.remove(axis)
            // 이름은 서버 파라미터가 이미 판정한 그 축이다(판정 복제 없음) — 싣는 경로에는 `displayIndex`가 없다.
            val state = settled.fold(
                onSuccess = { found ->
                    found?.recommended?.let { TransitRequeryState.Found(it.copy(highlight = listOf(axis.rawValue), displayIndex = null)) }
                        ?: TransitRequeryState.NotFound
                },
                onFailure = { TransitRequeryState.Failed },
            )
            _state.update {
                val updated = it.copy(transitRequery = it.transitRequery + (axis to state))
                when (state) {
                    is TransitRequeryState.Found -> updated.copy(landing = landingNext(LandingTarget.RequeriedRoute(state.route.routeKey)))
                    TransitRequeryState.NotFound -> updated.copy(landing = landingNext(LandingTarget.RequeryNone(axis)))
                    TransitRequeryState.Failed -> updated.copy(
                        notice = next(strings.get(if (axis == TransitModeAxis.busOnly) "route.transit.requeryBusOnlyFailed" else "route.transit.requerySubwayOnlyFailed"))
                            .copy(haptic = HapticKind.failure),
                    )
                    TransitRequeryState.Loading -> updated
                }
            }
        }
    }

    /** 결과 세대가 끝날 때(폐기·새 조회) 재조회를 모두 끊고 비운다. */
    private fun cancelRequeries() {
        requeryJobs.values.forEach { it.cancel() }
        requeryJobs.clear()
        resultsCoords = null
        _state.update { if (it.transitRequery.isEmpty()) it else it.copy(transitRequery = emptyMap()) }
    }

    /**
     * 화면 이탈(탭 전환·역 상세 push·재생성) — 진행 중 재조회를 끊고 조회 중이던 축은 버튼으로 되돌린다(`Loading`에 남으면 돌아왔을 때 눌리지 않는다).
     * 끊지 않으면 돌아왔을 때 늦은 결과의 착지가 커서를 빼앗는다. 본 조회는 끊지 않는다(탭 이탈은 조회를 취소하지 않는다 — ViewModel이 산다).
     */
    fun onScreenExit() {
        if (requeryJobs.isEmpty()) return
        requeryJobs.values.forEach { it.cancel() }
        requeryJobs.clear()
        _state.update { s -> s.copy(transitRequery = s.transitRequery.filterValues { it != TransitRequeryState.Loading }) }
    }

    // ── 안내 시작 고지(stale-origin §4.4) ─────────────────────────────────────

    /**
     * 수동 위치·옛 위치로 계산한 경로에서 안내를 시작할 때 "현재 위치에서 안내를 시작합니다"를 한 번 통지한다(iOS `announceGuideStartIfManualOrigin`).
     * 안내는 실좌표에서 시작하므로 화면의 경로와 어긋난다는 것을 시작 순간에 알린다. 세션이 이미 살아 있으면 그 탭은 거부 통지로 끝나므로 말하지 않는다
     * (가드를 호출부가 아니라 여기 둔다 — 호출부마다 검사하면 하나가 빠진다).
     */
    fun announceGuideStartIfManualOrigin(sessionActive: Boolean) {
        if (sessionActive || !_state.value.resultsOriginNeedsStartNotice) return
        _state.update { it.copy(notice = next(strings.get("manualLocation.guideStartsFromCurrent"))) }
    }

    // ── 현재 위치 라벨(F-B) ──────────────────────────────────────────────────

    /** 이미 허가된 세션에서만 조용히 주소를 병기한다(탭 진입만으론 권한 팝업 금지). */
    fun loadCurrentAddressIfAuthorized() {
        resetAddressLanguageIfNeeded()
        if (addressState.hasLoaded || addressState.isLoading) return
        val s = _state.value
        if (s.from != DirectionsEndpoint.Current && s.to != DirectionsEndpoint.Current) return
        val request = beginCurrentAddress()
        addressJob = viewModelScope.launch {
            try {
                // 표시용 좌표(저장 좌표 폴백 없음 — iOS 등가). 없고 직전 측위가 취득 실패였으면 옛 위치로 표기한다(stale-origin).
                val fresh = locator.coordinateForDisplay()
                val stale = if (fresh == null) locator.staleFix() else null
                val coord = fresh ?: stale?.let { NearbyCoord(it.lat, it.lng) } ?: return@launch
                if (!acceptsCurrentAddress(request)) return@launch
                markStale(stale)
                syncCurrentAddress(coord, request)
            } finally { finishCurrentAddress(request) }
        }
    }

    /**
     * 다른 화면의 측위 성공·실패로 옛 위치가 서거나 풀렸을 때 칸이 따라가게 한다 — **측위 없이**(구현 리뷰 M-2). 섰으면 그 옛 좌표의 주소,
     * 풀렸으면 방금 쓰인 보관 좌표의 주소다.
     */
    private fun syncCurrentFromStore(stale: StaleFix?) {
        val s = _state.value
        if (manual() != null || s.isRefreshingCurrent) return
        if (s.from != DirectionsEndpoint.Current && s.to != DirectionsEndpoint.Current) return
        if (stale == null) {
            if (s.currentStaleAt == null) return
            // 풀림 = 새 좌표가 쓰였다. **측위 없이** 그 보관 좌표의 주소를 받는다 — 여기서 다시 재면 흐린 GPS에서
            // 방금 풀린 옛 위치를 스스로 다시 세운다(재리뷰 N-2). 보관 좌표가 없으면(권한 회수) 주소 없이 둔다.
            val coord = locator.storedCoordinate()
            resetAddressLanguageIfNeeded()
            val request = beginCurrentAddress()
            markStale(null)
            if (coord == null) { finishCurrentAddress(request); return }
            addressJob = viewModelScope.launch {
                try { syncCurrentAddress(coord, request) }
                finally { finishCurrentAddress(request) }
            }
            return
        }
        if (stale.lat == shownStaleCoord?.lat && stale.lng == shownStaleCoord?.lng) return
        resetAddressLanguageIfNeeded()
        val request = beginCurrentAddress()
        markStale(stale)
        addressJob = viewModelScope.launch {
            try { syncCurrentAddress(NearbyCoord(stale.lat, stale.lng), request) }
            finally { finishCurrentAddress(request) }
        }
    }

    /** 칸이 옛 위치로 말하는 좌표(전이 중복 판정용 — 측정 시각은 epoch 환산이라 호출마다 미세하게 달라 비교 축이 못 된다). */
    private var shownStaleCoord: NearbyCoord? = null

    /**
     * 옛 위치 표식을 세우거나 내린다. 좌표가 바뀌면 주소를 먼저 비운다 — 표식은 즉시인데 주소는 비동기라, 그 사이 다른 좌표의 주소가 옛 위치
     * 문장에 실리지 않게(구현 리뷰 L-3).
     */
    private fun markStale(stale: StaleFix?) {
        val coord = stale?.let { NearbyCoord(it.lat, it.lng) }
        val changed = coord != shownStaleCoord
        shownStaleCoord = coord
        // 완료 표식도 함께 내린다 — 비운 뒤 요청이 취소되면 재진입이 주소를 다시 받아야 한다(iOS `clearAddress` 동형, F-3).
        if (changed) addressState.clearAddress()
        _state.update {
            if (changed) it.copy(currentStaleAt = stale?.fixedAtEpoch, currentAddress = null, currentAddressEnglish = null)
            else it.copy(currentStaleAt = stale?.fixedAtEpoch ?: it.currentStaleAt)
        }
    }

    /**
     * "현재 위치 사용" 재선택 = 강제 재측위 + 주소 새로고침. 취득 실패면 옛 좌표를 옛 위치로 표기하고(stale-origin), 옛 좌표도 없으면
     * (권한 없음 등) 주소를 비운다 — 직전 라벨을 "현재 위치"로 남기면 옛 주소를 현재로 말한다.
     */
    fun refreshCurrentLocation() {
        resetAddressLanguageIfNeeded()
        if (_state.value.isRefreshingCurrent) return
        val request = beginCurrentAddress()
        _state.update { it.copy(isRefreshingCurrent = true) }
        addressJob = viewModelScope.launch {
            try {
                var staleAt: Double? = null
                val coord = try {
                    locator.currentCoordinate(force = true)
                } catch (e: LocationException) {
                    val stale = if (e.kind == LocationException.Kind.Unavailable) locator.staleFix() else null
                    staleAt = stale?.fixedAtEpoch
                    stale?.let { NearbyCoord(it.lat, it.lng) }
                }
                if (!acceptsCurrentAddress(request)) return@launch
                val stalePin = staleAt
                markStale(stalePin?.let { at -> coord?.let { StaleFix(it.lat, it.lng, at) } })
                if (coord == null) {
                    if (addressState.commit(null, request, dataLocale(), !currentCoroutineContext().isActive)) {
                        _state.update { it.copy(currentAddress = null, currentAddressEnglish = null) }
                    }
                    return@launch
                }
                syncCurrentAddress(coord, request)
            } finally {
                finishCurrentAddress(request)
            }
        }
    }

    /** 역지오코딩 실패·매칭 없음은 null로 비운다(옛 좌표의 주소를 남기지 않는다). 주소는 조회 흐름을 막지 않는다. */
    private suspend fun syncCurrentAddress(coord: NearbyCoord, request: DirectionsAddressState.Request) {
        if (!acceptsCurrentAddress(request)) return
        val resolved = try {
            withContext(io) { search.reverseGeocode(coord.lat, coord.lng, request.language) }
        } catch (_: APIError) {
            null
        }
        if (addressState.commit(resolved, request, dataLocale(), !currentCoroutineContext().isActive)) {
            _state.update { it.copy(currentAddress = addressState.address.original, currentAddressEnglish = addressState.address.english) }
        }
    }

    private fun cancelCurrentAddress() {
        addressState.cancel()
        addressJob?.cancel()
        addressJob = null
        _state.update { it.copy(isRefreshingCurrent = false) }
    }

    private fun resetAddressLanguageIfNeeded() {
        val language = dataLocale()
        if (addressLanguage == language) return
        cancelCurrentAddress()
        addressState = DirectionsAddressState()
        addressLanguage = language
        _state.update { it.copy(currentAddress = null, currentAddressEnglish = null) }
    }

    private fun beginCurrentAddress(): DirectionsAddressState.Request {
        resetAddressLanguageIfNeeded()
        cancelCurrentAddress()
        return addressState.begin(dataLocale())
    }

    private suspend fun acceptsCurrentAddress(request: DirectionsAddressState.Request): Boolean =
        addressState.accepts(request, dataLocale(), !currentCoroutineContext().isActive)

    private fun finishCurrentAddress(request: DirectionsAddressState.Request) {
        if (addressState.finish(request)) _state.update { it.copy(isRefreshingCurrent = false) }
    }

    /**
     * 필드 한 줄 = 한 객체: "출발지, 현재 위치"처럼 라벨+값 단일 텍스트(쉼표 결합). 미확정 필드는 검색 유도 라벨이 곧
     * 버튼 이름. `accessible`은 병기 변종(E28): false = 시각 `Roman (한글)`, true = 낭독(괄호 없이).
     */
    fun fieldText(target: DirectionsFieldTarget, accessible: Boolean, lang: String, nowEpoch: Double = epochNow()): String {
        val s = _state.value
        val label = when (target) {
            DirectionsFieldTarget.from -> strings.get("directions.from")
            DirectionsFieldTarget.to -> strings.get("directions.to")
            DirectionsFieldTarget.via -> strings.get("directions.via")
            DirectionsFieldTarget.manualLocation, DirectionsFieldTarget.transfer, DirectionsFieldTarget.boardStation, DirectionsFieldTarget.alightStation ->
                error("${target.name}은 길찾기 폼 끝점 필드가 아니다")
        }
        val endpoint = when (target) {
            DirectionsFieldTarget.from -> s.from
            DirectionsFieldTarget.to -> s.to
            DirectionsFieldTarget.via -> s.via
            DirectionsFieldTarget.manualLocation, DirectionsFieldTarget.transfer, DirectionsFieldTarget.boardStation, DirectionsFieldTarget.alightStation ->
                error("${target.name}은 길찾기 폼 끝점 필드가 아니다")
        }
        // 지금 탄 열차(E71): 「출발지, 지금 탄 열차, {역 장소 이름}」, 방면이 정해지면 「…, {방면}」. 한 줄 = 한 객체.
        if (target == DirectionsFieldTarget.from) s.aboardOrigin?.let { return joinText(label, aboardFieldValue(it, strings)) }
        return when (endpoint) {
            DirectionsEndpoint.Current -> "$label, ${currentLocationText(accessible, lang, nowEpoch)}"
            is DirectionsEndpoint.Place -> {
                val name = bilingualName(lang, endpoint.label, en = null, roman = endpoint.labelRoman)
                "$label, ${if (accessible) name.primary else name.display}"
            }
            null -> when (target) {
                DirectionsFieldTarget.from -> strings.get("directions.searchFrom")
                DirectionsFieldTarget.to -> strings.get("directions.searchTo")
                DirectionsFieldTarget.via -> strings.get("directions.addVia")
                DirectionsFieldTarget.manualLocation, DirectionsFieldTarget.transfer, DirectionsFieldTarget.boardStation, DirectionsFieldTarget.alightStation ->
                    error("${target.name}은 길찾기 폼 끝점 필드가 아니다")
            }
        }
    }

    private fun currentLocationText(accessible: Boolean, lang: String, nowEpoch: Double): String {
        // 수동 위치가 있으면 표시줄과 같은 문장(spec §13-4 — 한 함수). 진행 문구보다 먼저: 그때의 재측위는 판정용이고 조회 기준은 여전히 수동이다.
        manual()?.let { m ->
            return manualLocationLabel(m, verdict(), lang, accessible, { strings.get("manualLocation.manual", it) }, { strings.get("manualLocation.manualUnverifiable", it) })
        }
        val s = _state.value
        if (s.isRefreshingCurrent) return strings.get("directions.refreshingCurrent")
        // 옛 위치(stale-origin): 표시줄과 같은 문장(`StaleWords`) — 판정선이 갈리면 화면으로 확인 불가.
        // 권한을 거두면(스토어의 옛 위치가 사라지면) 옛 위치도 옛 주소도 말하지 않는다 — "없음"은 주소 없는 "현재 위치"다
        // (웹과 같음, 재리뷰 N-1). 새 좌표로 풀린 경우는 `syncCurrentFromStore`가 표식을 내리고 새 주소를 받는다.
        if (s.currentStaleAt != null && locator.staleFix() == null) return strings.get("directions.currentLocation")
        s.currentStaleAt?.let { at ->
            val name = s.currentAddress?.let { bilingualName(lang, it, en = s.currentAddressEnglish, roman = null) }
            return staleWords.line(if (accessible) name?.primary else name?.display, at, nowEpoch)
        }
        val address = s.currentAddress ?: return strings.get("directions.currentLocation")
        val name = bilingualName(lang, address, en = s.currentAddressEnglish, roman = null)
        return strings.get("directions.currentLocationNear", if (accessible) name.primary else name.display)
    }

    /** 마지막 도보 구간이 가리킬 목적지 이름(spec §3-4-a): 승격본 → 도착지 장소 → 현재 위치면 null("목적지까지"). */
    val destinationName: String?
        get() = _state.value.promotedDestination?.label ?: (_state.value.to as? DirectionsEndpoint.Place)?.label

    /** 위 목적지 이름의 라틴 표기(E28) — 영어 줄의 마지막 도보가 싣는다(A52). 승격본은 ko 데이터 로케일에서만 서서 null. */
    val destinationRoman: String?
        get() = if (_state.value.promotedDestination != null) null else (_state.value.to as? DirectionsEndpoint.Place)?.labelRoman

    // ── 최근 경로 ─────────────────────────────────────────────────────────────

    fun recentRouteLabel(route: RecentRoute, lang: String): String {
        val from = route.from?.label ?: strings.get("directions.currentLocation")
        val to = route.to?.label ?: strings.get("directions.currentLocation")
        // 여정 경로(E70 판정 20)는 역이 있을 때만 여정 문장이다 — 활성화가 역을 쓰는 조건(ko)과 같다.
        recentJourneyLabel(route, from, to, journeyInputEnabled, strings)?.let { return it }
        val via = route.via?.label ?: return strings.get("recentRoutes.item", from, to)
        // ko 목적격 조사는 받침에 따라 갈려 자원에 못 박는다 — 호출부가 붙이고 한글이 아니면 조사 없이.
        val viaText = if (lang == "ko") via + (KoreanParticle.objectMarker(via) ?: "") else via
        return strings.get("recentRoutes.itemVia", from, to, viaText)
    }

    /** 활성화 = 두 필드(+경유지) 원자 확정 + 즉시 조회. 화면이 조회 버튼을 먼저 선점한다(결과 도착 시 섹션 소멸). */
    fun activateRecentRoute(route: RecentRoute) {
        setEndpoint(route.from?.let(::endpointOf) ?: DirectionsEndpoint.Current, DirectionsFieldTarget.from)
        setEndpoint(route.to?.let(::endpointOf) ?: DirectionsEndpoint.Current, DirectionsFieldTarget.to)
        route.via?.let { setVia(endpointOf(it)) } ?: clearVia()
        // 여정(E70 §5.3): 역이 있으면 칸을 채워 조회, 없으면 비운다(이전 질의의 역이 딸려 가 조용히 여정이 되지 않게).
        if (journeyInputEnabled && (route.boardStation != null || route.alightStation != null)) {
            setJourneyStations(route.boardStation, route.alightStation)
        } else if (_state.value.hasJourneyStations) {
            clearJourneyStations()
        }
        runQuery()
    }

    /** 삭제 — 착지 대상은 다음 → 이전(항목 키), 소멸이면 null(화면이 조회 버튼으로). */
    fun removeRecentRoute(route: RecentRoute): String? {
        recentRoutesTouched = true
        val before = _state.value.recentRoutes
        val index = before.indexOfFirst { it.id == route.id }
        if (index < 0) return null
        val after = store.removeRoute(route)
        val target = after.getOrNull(minOf(index, after.size - 1))?.id
        _state.update {
            it.copy(
                recentRoutes = after, notice = next(strings.get("recent.deleted")),
                landing = landingNext(target?.let(LandingTarget::RecentRoute) ?: LandingTarget.Submit),
            )
        }
        return target
    }

    /** 고정 토글: 화면 자리는 유지(정렬은 다음 로드부터), 통지 없음 — `stateDescription` 변화가 신호. */
    fun togglePinRecentRoute(route: RecentRoute) {
        recentRoutesTouched = true
        val list = _state.value.recentRoutes.toMutableList()
        val index = list.indexOfFirst { it.id == route.id }
        if (index < 0) return
        val pinned = !list[index].pinned
        store.setRoutePinned(route, pinned)
        list[index] = route.copy(pinned = pinned)
        _state.update { it.copy(recentRoutes = list) }
    }

    /**
     * 고정 최근 경로 순서 바꾸기(B23, iOS `DirectionsTabView.moveRecentRoute`): 화면의 고정 순서에 이동을 적용해 저장소에 넘기고(경로 정체성은
     * 출발·도착·경유 전부) 돌려받은 저장 배열을 채택한다. 착지는 발급하지 않는다 — 행이 `key`로 옮겨져 커서가 그대로 남고, 새 자리는 통지로 말한다.
     */
    fun moveRecentRoute(route: RecentRoute, move: ReorderMove) {
        recentRoutesTouched = true
        val current = _state.value.recentRoutes
        val order = pinnedOrderAfterMove(current, route, move, { it.pinned }) { a, b -> a.id == b.id } ?: return
        val after = store.reorderPinnedRoutes(order)
        val position = after.indexOfFirst { it.id == route.id }
        if (position < 0) return
        _state.update { it.copy(recentRoutes = after, notice = next(strings.get("android.reorder.moved", position + 1))) }
    }

    /** 모두 지우기 — 고정은 보존. 비면 섹션이 소멸해 조회 버튼으로 착지. */
    fun clearRecentRoutes() {
        recentRoutesTouched = true
        val after = store.clearRoutes()
        _state.update {
            it.copy(
                recentRoutes = after,
                notice = next(if (after.isEmpty()) strings.get("recentRoutes.cleared") else strings.get("recent.clearedExceptPinned")),
                landing = if (after.isEmpty()) landingNext(LandingTarget.Submit) else it.landing,
            )
        }
    }

    /**
     * 화면 변화가 없는 활성화 응답의 결과 통지(E45 브리핑 역 전화 — 없음·찾는 중·실패). 단일 통지 창구로 싣고 진동을 함께(문장이 나가는
     * 조건 = 진동이 나가는 조건). 통지가 그 활성화의 유일한 증거다.
     */
    fun announceResult(text: String, haptic: HapticKind) {
        _state.update { it.copy(notice = next(text).copy(haptic = haptic)) }
    }

    // ── 끝점 검색(EndpointPicker 합성, spec §13-3·판정 32) ────────────────────

    /** 후보·최근 목록·통지는 `EndpointPicker`; 확정의 의미(필드 확정·재측위·착지)는 아래 `onSelect`가 정한다. */
    val picker = EndpointPicker(search, store, strings, io, viewModelScope, dataLocale, ranking = { locator.coordinateForRanking() }, closesOnSelect = true, noteDestinationPhone = phoneBook::noteDestination) { endpoint, target ->
        // 수동 위치가 켜져 있으면 출발지 「현재 위치 사용」은 「현재 위치로 되돌리기」다 — 지정을 풀지 않으면 현재 위치를 골랐는데 출발지가 지정 위치로 남는다.
        if (target == DirectionsFieldTarget.from && endpoint == DirectionsEndpoint.Current && manual() != null) clearManual()
        setEndpoint(endpoint, target)
        // "현재 위치 사용" 재선택 = 강제 재측위 + 주소 새로고침(F-B) — from에서만(지정 화면의 되돌리기는 이 부수효과가 없다).
        if (target == DirectionsFieldTarget.from && endpoint == DirectionsEndpoint.Current) refreshCurrentLocation()
        // 확정 뒤 착지: 출발지 → 도착지 버튼, 도착지·경유지 → 조회 버튼(셋 다 "다음에 할 일").
        val landing = when (target) {
            DirectionsFieldTarget.from -> LandingTarget.Field(DirectionsFieldTarget.to)
            else -> LandingTarget.Submit
        }
        _state.update { it.copy(landing = landingNext(landing)) }
    }.also { it.journey = ::journeyPickerHooks; it.manualActive = { manual() != null } }
    val endpointSearch: StateFlow<EndpointSearchState?> get() = picker.state

    fun openPicker(target: DirectionsFieldTarget) {
        // 다른 칸의 시트가 열리면 답 없는 질문은 버린다 — 대기가 남으면 이후 시트 닫힘의 커서 착지를 가로챈다(iOS `presentTransferQuestion`).
        if (_state.value.pendingTransfer != null) _state.update { it.copy(pendingTransfer = null) }
        picker.open(target)
    }

    // ── 여정 입력의 끝점 검색 자리(B26 단계 5, iOS `DirectionsEndpointSearchView` 콜백) ──────────

    /** 정류장 이름 검색의 지역 근거(E70-e) — 현재 위치 출발이면 위치 스토어의 마지막 좌표다(없으면 null). */
    private fun endpointCoordinate(endpoint: DirectionsEndpoint?): RoutePoint? = when (endpoint) {
        is DirectionsEndpoint.Place -> RoutePoint(endpoint.lat, endpoint.lng)
        DirectionsEndpoint.Current -> locator.storedCoordinate()?.let { RoutePoint(it.lat, it.lng) }
        null -> null
    }

    /** 시트를 열 때마다 새로 만든다 — 출발·도착 좌표와 「지하철역 검색」 행의 조건(`journeyInputEnabled`)이 그때 값이어야 한다. */
    private fun journeyPickerHooks(): JourneyPickerHooks {
        val s = _state.value
        return JourneyPickerHooks(
            routes = routes,
            stopOrigin = endpointCoordinate(s.from),
            stopDest = endpointCoordinate(s.to),
            onSelectStation = { station, target ->
                // 역 칸 확정 — 시트가 역이나 정류장만 돌려준다(그 밖이면 시트가 통지하고 닫지 않는다). 착지는 그 칸이다.
                setJourneyStation(station, board = target == DirectionsFieldTarget.boardStation)
                _state.update { it.copy(landing = landingNext(LandingTarget.Field(target))) }
            },
            onSelectAboardStation = if (journeyInputEnabled) {
                { station: RecentStation ->
                    // 지금 탄 열차(E71) — 출발지 칸이 바뀌고 방면 단계가 선다. 착지는 시트가 닫힌 뒤 단계 줄이다.
                    startAboard(station)
                    _state.update { it.copy(landing = landingNext(LandingTarget.AboardStep)) }
                }
            } else null,
            onSelectTransfer = ::beginTransfer,
        )
    }

    /** 입구 검색(E77) — 확정하지 않고 대기에 담는다(짐작은 지금 정한다, 답 버튼 순서가 흔들리지 않게). 질문은 시트가 닫힌 뒤 화면이 띄운다. */
    private fun beginTransfer(station: RecentStation, mode: JourneyTransferMode) {
        val s = _state.value
        val guess = journeyTransferGuess(station.lat, station.lng, endpointCoordinate(s.from), endpointCoordinate(s.to))
        _state.update { it.copy(pendingTransfer = PendingTransfer(station, mode, guess)) }
    }

    /** 질문 문장(짐작 쪽). 대기가 없으면 빈 문장이다. */
    fun transferQuestionText(): String = _state.value.pendingTransfer?.let { transferQuestionText(it, strings) } ?: ""

    /** 답 버튼(짐작이 첫 버튼, 반대편, 경유만, 닫기). 대기가 없으면 빈 목록이다. */
    fun transferQuestionButtons(): List<TransferChoice> = _state.value.pendingTransfer?.let { transferChoices(it, strings) } ?: emptyList()

    /**
     * 질문에 답한다. `board`는 `TransferChoice.board` 그대로: 값이 있으면 그 쪽 역 칸(true = 승차 쪽), null이면 경유지로만 둔다.
     * 대기를 먼저 비우고, 화면이 커서를 보낼 자리를 돌려주며(상태의 `landing`에도 같은 요청을 싣는다) 대기가 없으면 null이다(멱등).
     */
    fun answerTransfer(board: Boolean?): LandingTarget? {
        val ask = _state.value.pendingTransfer ?: return null
        _state.update { it.copy(pendingTransfer = null) }
        val field = if (board != null) {
            setJourneyStation(ask.station, board)
            if (board) DirectionsFieldTarget.boardStation else DirectionsFieldTarget.alightStation
        } else {
            setVia(DirectionsEndpoint.Place(ask.station.label, ask.station.lat, ask.station.lng, labelRoman = null))
            DirectionsFieldTarget.via
        }
        val landing = LandingTarget.Field(field)
        _state.update { it.copy(landing = landingNext(landing)) }
        return landing
    }

    /** 질문을 답 없이 닫았다 — 아무것도 바꾸지 않고 입구 버튼으로 돌아간다(E77 판정 5). 대기가 이미 비었으면 무동작(멱등). */
    fun cancelTransfer() {
        if (_state.value.pendingTransfer == null) return
        _state.update { it.copy(pendingTransfer = null, landing = landingNext(LandingTarget.Field(DirectionsFieldTarget.via))) }
    }

    /** 닫힘은 진행 중 검색을 취소하고(picker) 열었던 필드로 착지한다(여기). */
    fun closePicker() {
        val target = picker.close() ?: return
        _state.update { it.copy(landing = landingNext(LandingTarget.Field(target))) }
    }

    fun submitCandidates() = picker.submitCandidates()
    fun selectPlace(place: Place) = picker.selectPlace(place)
    fun selectStop(row: StopRow) = picker.selectStop(row)
    fun startAboardSearch() = picker.startAboardSearch()
    fun selectRecentEndpoint(endpoint: RecentEndpoint) = picker.selectRecentEndpoint(endpoint)
    fun selectCurrent() = picker.selectCurrent()
    fun selectAddress(address: JusoAddress) = picker.selectAddress(address)
    fun removeRecentEndpoint(endpoint: RecentEndpoint): String? = picker.removeRecentEndpoint(endpoint)
    fun togglePinRecentEndpoint(endpoint: RecentEndpoint) = picker.togglePinRecentEndpoint(endpoint)
    fun clearRecentEndpoints() = picker.clearRecentEndpoints()

    // ── 프리필(spec §5) ───────────────────────────────────────────────────────

    private fun applyPrefill(prefill: DirectionsPrefill) {
        journeyPrefillJob?.cancel() // 아직 화면을 기다리는 카드 프리필은 뒤에 온 프리필이 대신한다
        prefill.journey?.let { journey ->
            // 카드는 채팅 탭에서 누르므로 이 순간 길찾기 화면은 아직 없다. 화면이 그려지기 전에 쓴 통지는 `StatusLine`의 첫 통지(표시만)가 되어
            // 사유·실패 문장과 성공 진동이 나가지 않는다 — 화면이 선 뒤에 적용한다(iOS는 화면의 `.task`에서 통지한다).
            journeyPrefillJob = viewModelScope.launch {
                screenShown.first { it }
                applyJourneyPrefill(prefill, journey)
            }
            return
        }
        val place = DirectionsEndpoint.Place(prefill.label, prefill.lat, prefill.lng, prefill.labelRoman)
        val from = if (prefill.role == DirectionsPrefillRole.from) place else DirectionsEndpoint.Current
        val to = if (prefill.role == DirectionsPrefillRole.to) place else null
        // iOS는 프리필마다 새 모델을 세운다 — 남아 있던 지금 탄 열차·역 칸이 딸려 가지 않게 비운다.
        clearAboard()
        _state.update { it.copy(from = from, to = to, via = null, boardStation = null, alightStation = null) }
        recordRecent(place, if (prefill.role == DirectionsPrefillRole.from) DirectionsFieldTarget.from else DirectionsFieldTarget.to)
        saveFields()
        clearResults()
        // 양끝이 다 있으면 즉시 조회(E32), 도착지가 비면 조회 대신 도착지 버튼 착지.
        if (to != null) runQuery() else _state.update { it.copy(landing = landingNext(LandingTarget.Field(DirectionsFieldTarget.to))) }
    }

    /**
     * 채팅 여정 카드 프리필(B29, iOS `DirectionsModel.init`의 `prefill.journey` 갈래 + `runPrefillQueryIfPending`·`consumeJourneyCardLandingIfPending`).
     * 출발은 현재 위치, 도착은 카드의 도착지, 역 칸은 카드가 지정한 역이다. 결과가 있으면 조회 없이 결과 상태를 세우고 그 첫머리에 착지하며 성공 진동 한 번
     * (조회가 없어 완료 통지·진동이 따로 오지 않는다). 없으면 같은 여정을 카드가 잰 기기 위치로 다시 조회하고, 사유를 조회 시작 때 한 번 말한다.
     */
    private fun applyJourneyPrefill(prefill: DirectionsPrefill, journey: DirectionsJourneyPrefill) {
        val place = DirectionsEndpoint.Place(prefill.label, prefill.lat, prefill.lng, prefill.labelRoman)
        clearAboard()
        _state.update { it.copy(from = DirectionsEndpoint.Current, to = place, via = null, boardStation = journey.board, alightStation = journey.alight) }
        recordRecent(place, DirectionsFieldTarget.to)
        saveFields()
        clearResults()
        val result = journey.result
        if (result != null) {
            _state.update {
                it.copy(
                    journeyOutcome = JourneyQueryOutcome.Found(result), journeyVariantIndex = 0, journeyEgressIndex = 0,
                    resultsOriginNeedsStartNotice = journey.manualOrigin,
                    phase = DirectionsPhase.Settled(1), resultsRevision = it.resultsRevision + 1,
                    landing = landingNext(LandingTarget.JourneyResult),
                    notice = next("").copy(haptic = HapticKind.success),
                )
            }
            // 카드로 연 여정도 최근 경로에 남긴다(iOS E70-b S5: 출발은 현재 위치라 null 투영, 갈아탈 역 포함). 저장소 첫 로드 뒤에(`performJourney`와 같다).
            viewModelScope.launch {
                initJob.join()
                val recent = store.recordRoute(RecentRoute(null, recentSide(place), null, boardStation = journey.board, alightStation = journey.alight))
                _state.update { it.copy(recentRoutes = recent) }
            }
            return
        }
        pendingRealOrigin = journey.realOrigin
        val notice = journey.requeryNotice
        if (notice != null && !isInFlight) {
            _state.update { it.copy(notice = next(notice)) }
            holdNextQueryNotice = true
        }
        runQuery()
        holdNextQueryNotice = false
        // 진행 중 조회가 흡수했으면 이 재료는 쓰이지 않았다 — 다음 조회로 새지 않게 비운다.
        pendingRealOrigin = null
    }

    // ── 공용 ──────────────────────────────────────────────────────────────────

    private fun setPhase(phase: DirectionsPhase) {
        val inProgress = phase == DirectionsPhase.Locating || phase == DirectionsPhase.Loading
        if (holdRequeryNotice && inProgress) {
            _state.update { it.copy(phase = phase) }
            return
        }
        holdRequeryNotice = false
        _state.update { it.copy(phase = phase, notice = queryNotice(it.notice, phaseText(phase), isFailure = phase.isFailureNotice)) }
    }

    /**
     * 조회 경로의 통지 — 무통지 조회면 직전 통지를 그대로 둔다(세대를 올리지 않으면 상태 줄이 낭독하지 않는다). 단 **실패는 무통지를 무시한다**: 이 화면에서
     * 국면 문장이 보이는 자리는 상태 줄 하나라, 삼키면 실패가 이유 없는 빈 화면으로 보인다(3-state, 리뷰 MINOR — 실패는 드물고 한 번 읽혀도 거짓이 아니다).
     */
    private fun queryNotice(current: Notice, text: String, isFailure: Boolean): Notice = if (silentQuery && !isFailure) current else next(text)

    private val DirectionsPhase.isFailureNotice: Boolean
        get() = this is DirectionsPhase.GeoDenied || this is DirectionsPhase.GeoReduced || this is DirectionsPhase.GeoError ||
            this is DirectionsPhase.OutOfCoverage || this is DirectionsPhase.NeedEndpoints || (this is DirectionsPhase.Settled && successCount == 0)

    private fun phaseText(phase: DirectionsPhase): String = when (phase) {
        DirectionsPhase.Idle -> ""
        DirectionsPhase.NeedEndpoints -> strings.get("directions.needEndpoints")
        DirectionsPhase.Locating -> strings.get("directions.locating")
        DirectionsPhase.Loading -> strings.get("directions.loading")
        DirectionsPhase.GeoDenied -> strings.get("android.common.geoDeniedDesc")
        DirectionsPhase.GeoReduced -> strings.get("android.common.geoReducedDesc")
        DirectionsPhase.GeoError -> strings.get("directions.geoError")
        DirectionsPhase.OutOfCoverage -> strings.get("android.common.outOfCoverage")
        is DirectionsPhase.Settled ->
            if (phase.successCount > 0) strings.get("directions.readySummary", phase.successCount) else strings.get("directions.allFailed")
    }

    private fun next(text: String): Notice = Notice(_state.value.notice.seq + 1, text)

    private fun landingNext(target: LandingTarget): LandingRequest = LandingRequest((_state.value.landing?.seq ?: 0) + 1, target)

    private fun coordinateOf(endpoint: DirectionsEndpoint, current: NearbyCoord?): NearbyCoord? = when (endpoint) {
        DirectionsEndpoint.Current -> current
        is DirectionsEndpoint.Place -> NearbyCoord(endpoint.lat, endpoint.lng)
    }

    private fun recentSide(endpoint: DirectionsEndpoint): RecentEndpoint? =
        (endpoint as? DirectionsEndpoint.Place)?.let { RecentEndpoint(it.label, it.lat, it.lng, labelRoman = it.labelRoman) }

    private fun endpointOf(side: RecentEndpoint): DirectionsEndpoint.Place = DirectionsEndpoint.Place(side.label, side.lat, side.lng, side.labelRoman)

    companion object {
        const val KEY_FROM = "directions.from"
        const val KEY_TO = "directions.to"
        const val KEY_VIA = "directions.via"
    }
}
