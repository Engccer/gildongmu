package space.dodoplanet.gildongmu.guide.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import space.dodoplanet.gildongmu.R
import space.dodoplanet.gildongmu.a11y.BodyLine
import space.dodoplanet.gildongmu.a11y.HeadingLine
import space.dodoplanet.gildongmu.a11y.mergedRow
import space.dodoplanet.gildongmu.guide.GuideDiag
import space.dodoplanet.gildongmu.guide.GuideSession
import space.dodoplanet.gildongmu.kit.NearbyLoadPhase
import space.dodoplanet.gildongmu.kit.UnavailableHereReason
import space.dodoplanet.gildongmu.kit.models.Place
import space.dodoplanet.gildongmu.kit.models.SurroundingsScene
import space.dodoplanet.gildongmu.nearby.SceneGroups
import space.dodoplanet.gildongmu.nearby.SceneLookup

/** 재개 착지 표식의 머리 — 「지금 여기는 어디?」 창의 주변 행에서 연 장소 상세. 뒤에 행 키가 붙는다. */
internal const val HERE_RETURN_PREFIX = "here:"

private const val HERE_HEADING = "here-heading"
private const val HERE_LOADING = "here-loading"
private const val HERE_MESSAGE = "here-message"

/** 결과 문장(3-state — 위치 실패·권한·정밀도·지역 밖·0건·조회 실패를 뭉개지 않는다). 조회 중·장면이면 null(iOS `GuideHereSurroundingsRows.message`). */
internal fun hereMessageId(phase: NearbyLoadPhase<SurroundingsScene>): Int? = when (phase) {
    NearbyLoadPhase.Idle, NearbyLoadPhase.Loading, is NearbyLoadPhase.Loaded -> null
    NearbyLoadPhase.Empty -> R.string.surroundings_empty
    NearbyLoadPhase.FailedServer -> R.string.surroundings_error
    NearbyLoadPhase.FailedLocation -> R.string.manualLocation_gpsFailed
    NearbyLoadPhase.Denied -> R.string.android_common_geoDeniedTitle
    NearbyLoadPhase.ReducedAccuracy -> R.string.android_common_geoReducedTitle
    NearbyLoadPhase.OutOfCoverage -> R.string.android_common_outOfCoverage
    is NearbyLoadPhase.UnavailableHere -> when (phase.reason) {
        UnavailableHereReason.seoulOnly -> R.string.android_common_unavailableHere_seoulOnly
        UnavailableHereReason.noBusData -> R.string.android_common_unavailableHere_noBusData
    }
}

/**
 * 「지금 여기는 어디?」 창의 주변 행(E75, iOS `GuideHereSurroundingsRows`): 「주변 상황」 헤딩 + 지금 위치의 주소 문장·방위 묶음. 조용히 나타나는
 * 행이라 헤딩이 발견 경로이고 커서를 옮기지 않는다. 예외 하나: 조회 중 줄에 커서가 있는 채 결과가 오면 그 줄이 사라지므로 결과 문장(장면이면
 * 헤딩)으로 옮긴다(헌장 §5). 조회 상태는 세션이 든다([GuideSession.hereLookup]).
 */
@Composable
internal fun HereSurroundingsRows(
    lookup: SceneLookup,
    requesterFor: (String) -> FocusRequester,
    bringFor: (String) -> BringIntoViewRequester,
    cursorTag: () -> String?,
    onOpenPlace: (Place, returnKey: String) -> Unit,
) {
    val phase by lookup.phase.collectAsState()
    val windows by lookup.windows.collectAsState()
    val revealLanding by lookup.revealLanding.collectAsState()
    val loading = phase == NearbyLoadPhase.Idle || phase == NearbyLoadPhase.Loading
    val message = hereMessageId(phase)

    var wasLoading by remember { mutableStateOf(loading) }
    LaunchedEffect(loading) {
        val finished = wasLoading && !loading
        wasLoading = loading
        if (finished && cursorTag() == HERE_LOADING) {
            val target = if (message == null) HERE_HEADING else HERE_MESSAGE
            landHere(requesterFor(target), bringFor(target), target)
        }
    }
    LaunchedEffect(revealLanding) {
        val (seq, key) = revealLanding ?: return@LaunchedEffect
        if (seq <= lookup.consumedReveal) return@LaunchedEffect
        lookup.consumedReveal = seq
        landHere(requesterFor(key), bringFor(key), key)
    }

    Box(Modifier.bringIntoViewRequester(bringFor(HERE_HEADING))) { HeadingLine(stringResource(R.string.surroundings_ready), HERE_HEADING, focus = requesterFor(HERE_HEADING)) }
    if (loading) {
        BodyLine(stringResource(R.string.surroundings_loading), HERE_LOADING)
    } else if (message != null) {
        Text(
            stringResource(message),
            Modifier.bringIntoViewRequester(bringFor(HERE_MESSAGE)).fillMaxWidth().mergedRow(HERE_MESSAGE, focus = requesterFor(HERE_MESSAGE)).padding(vertical = 8.dp),
        )
    }
    (phase as? NearbyLoadPhase.Loaded)?.let { loaded ->
        SceneGroups(loaded.payload, windows, showPlace = true, requesterFor, bringFor, onAskAbout = null, onOpenPlace) { bucket, total -> lookup.revealMore(bucket, total) }
    }
}

/** 새로 선 줄에 앉는다 — 한 프레임 뒤(줄이 배치된 다음) 화면 안으로 들이고 포커스를 준다. */
private suspend fun landHere(requester: FocusRequester, bring: BringIntoViewRequester, what: String) {
    withFrameNanos { }
    val result = assignSheetLanding(
        clears = false, blocker = { if (GuideSession.inForeground) null else "background" }, exists = { true }, clearFocus = {},
        reveal = { revealRow(bring, what) },
        focus = { runCatching { requester.requestFocus(FocusDirection.Enter) }.getOrDefault(false) },
        sleep = { delay(it) },
    )
    GuideDiag.log("hereFocus what=$what result=$result")
}
