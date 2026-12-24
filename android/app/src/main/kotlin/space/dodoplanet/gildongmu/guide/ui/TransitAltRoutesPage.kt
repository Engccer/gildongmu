package space.dodoplanet.gildongmu.guide.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import space.dodoplanet.gildongmu.a11y.HeadingLine
import space.dodoplanet.gildongmu.a11y.landingTarget
import space.dodoplanet.gildongmu.a11y.requesterFor
import space.dodoplanet.gildongmu.a11y.tapTarget
import space.dodoplanet.gildongmu.directions.DisclosureRow
import space.dodoplanet.gildongmu.directions.Strings
import space.dodoplanet.gildongmu.directions.TextRow
import space.dodoplanet.gildongmu.directions.alightLine
import space.dodoplanet.gildongmu.directions.resourceStrings
import space.dodoplanet.gildongmu.directions.transitLegLine
import space.dodoplanet.gildongmu.directions.transitRouteEntries
import space.dodoplanet.gildongmu.directions.transitSummaryText
import space.dodoplanet.gildongmu.guide.AltFailReason
import space.dodoplanet.gildongmu.guide.AltOriginEvidence
import space.dodoplanet.gildongmu.guide.AltRouteCommit
import space.dodoplanet.gildongmu.guide.AltRoutesPhase
import space.dodoplanet.gildongmu.guide.GuideSession
import space.dodoplanet.gildongmu.guide.TransitGuideModel
import space.dodoplanet.gildongmu.guide.TransitGuideUiState
import space.dodoplanet.gildongmu.guide.transitGuideIsEn
import space.dodoplanet.gildongmu.i18n.AppLocale
import space.dodoplanet.gildongmu.kit.DataLocale
import space.dodoplanet.gildongmu.kit.TransitLabel
import space.dodoplanet.gildongmu.kit.TransitPhase
import space.dodoplanet.gildongmu.kit.joinText

/** 표시 라벨 한 개의 세션 언어 텍스트(en 표가 없으면 원문, iOS `displayLabelText`). */
fun transitDisplayLabelText(label: TransitLabel, isEn: Boolean): String = if (isEn) (label.en ?: label.ko) else label.ko

/**
 * 「다른 경로 보기」 행동을 세우는가. 여정(E70)의 대중교통 단계는 하차역·출구가 계획의 일부라 다른 경로로 바꾸지 않는다 —
 * 여정 중인가는 모델의 여정 훅이 걸려 있는가로 본다(`recoveryOffered` 선례).
 */
fun transitOverviewOffersAlternatives(model: TransitGuideModel): Boolean =
    transitOverviewOffersAlternatives(model.overview?.alternativesOffered == true, inJourney = model.onJourneyStopped != null)

/** 순수 판정 — 모델이 제안하고 ∧ 여정 밖. ⚠ `inJourney`는 기본값 없음. */
fun transitOverviewOffersAlternatives(alternativesOffered: Boolean, inJourney: Boolean): Boolean = alternativesOffered && !inJourney

/**
 * 「다른 경로」 페이지 헤더(iOS `TransitAltRoutesSheet.headerText`) — 무엇을 기준으로 한 목록인지가 SR 사용자의 유일한 정보원이라 근거(현재 위치·현재역·승차역 선언)를
 * 말한다. 이름이 비면 「… 기준」 틀이 끊기므로 기준 없는 헤더로 떨어진다.
 */
fun transitAltHeaderText(model: TransitGuideModel, ui: TransitGuideUiState, strings: Strings, isEn: Boolean): String {
    val plain = strings.get("android.transitGuide.altHeading")
    val leg = transitUiLeg(ui)
    return when (val origin = ui.pendingAltRoutes?.origin) {
        is AltOriginEvidence.Station -> {
            // 경유역 이름은 조인 원문(한국어)이다 — 표시 투영의 같은 index를 쓴다(E48 잔여 ⑤).
            val name = leg?.let { model.displayLeg(it, useOverride = false).stops.getOrNull(origin.stopIndex) }?.let { transitDisplayLabelText(it, isEn) }
            if (!name.isNullOrEmpty()) strings.get("android.transitGuide.altHeadingFrom", name) else plain
        }
        AltOriginEvidence.BoardStopDeclared -> {
            val name = leg?.let { transitDisplayLabelText(model.displayLeg(it, useOverride = false).board, isEn) }
            if (!name.isNullOrEmpty()) strings.get("android.transitGuide.altHeadingFrom", name) else plain
        }
        AltOriginEvidence.Gps, null -> plain
    }
}

/** 승차 전 GPS 실패 행의 「{승차역} 기준으로 조회」를 세우는가(iOS 조건: 승차 전 국면 ∧ 승차 정류장 있음). 이름은 표시 라벨이다(E27 잔여 ①). */
fun transitAltFromBoardStopLabel(model: TransitGuideModel, ui: TransitGuideUiState, strings: Strings, isEn: Boolean): String? {
    val leg = transitUiLeg(ui) ?: return null
    val phase = ui.state?.phase ?: return null
    if ((phase != TransitPhase.waiting && phase != TransitPhase.boarding) || leg.boardStop == null) return null
    return strings.get("android.transitGuide.altFromBoardStop", transitDisplayLabelText(model.displayLeg(leg, useOverride = false).board, isEn))
}

/**
 * 「다른 경로」 페이지(iOS `TransitAltRoutesSheet`, E15-1 spec §5.5) — 안내 화면 목록 끝의 「다른 경로 보기」가 연다(A93 D7). 시트 위에 시트를 올리지 않아 같은 시트 안의 페이지다(M4b): 헤더(기준 위치) → 상태 행 또는 후보 펼침(라벨 = 이름+요약, 본문 = 구간 행 + 「이 경로로 전환」) → 닫기.
 * **미리 보고 전환**(A안)이 이 펼침이다. 무엇을 기준으로 한 목록인지가 SR 사용자의 유일한 정보원이라 헤더가 근거를 말한다. 착지: 진입 = 헤더, 후보 도착 = 첫 후보, 없음·실패 =
 * 상태 행, 실패 행의 「{승차역} 기준으로 조회」가 자기를 지운 전이 = 조회 중 행(헌장 §5), 전환 불발 = 그 자리 문구 행. 페이지가 어떤 경로로 사라져도 진행 중 조회를 폐기한다.
 * `onClose(switched)`: 새 경로로 바꿨으면 참 — 닫힌 뒤의 착지는 안내 시트가 맡는다.
 */
@Composable
internal fun TransitAltRoutesPage(ui: TransitGuideUiState, strings: Strings, onClose: (switched: Boolean) -> Unit) {
    val model = GuideSession.transit
    val res = LocalContext.current.resources
    val dataLocale = remember(res) { DataLocale.fromRawValue(AppLocale.dataLocale(res)) ?: DataLocale.ko }
    val isEn = transitGuideIsEn(dataLocale)
    // 길찾기 문장(구간 줄·경로 이름·요약)은 길찾기 문자열 창구의 키다 — 안내 문자열 창구와 키 표가 다르다.
    val routeStrings = remember(res) { resourceStrings(res) }
    val lang = remember(res) { AppLocale.current(res) }
    val scope = rememberCoroutineScope()
    val headerFocus = remember { FocusRequester() }
    val statusFocus = remember { FocusRequester() }
    val routeFocus = remember { mutableMapOf<String, FocusRequester>() }
    val invalidFocus = remember { mutableMapOf<String, FocusRequester>() }
    // 이 페이지가 연 요청의 토큰 — 취소·커밋에 되돌려 자기 요청만 건드린다.
    var token by remember { mutableStateOf<Int?>(null) }
    var invalidRouteKeys by remember { mutableStateOf(emptySet<String>()) }
    var expanded by remember { mutableStateOf(emptySet<String>()) }
    val previousPhase = remember { arrayOfNulls<AltRoutesPhase>(1) }

    DisposableEffect(Unit) {
        token = model.prepareAltRoutes(declaredBoardStop = false)
        onDispose { GuideSession.transit.ui.value.pendingAltRoutes?.token?.let { GuideSession.transit.cancelAltRoutes(it) } }
    }
    LaunchedEffect(Unit) { land(headerFocus, "다른 경로 헤더") }
    val pending = ui.pendingAltRoutes?.takeIf { it.token == token }
    LaunchedEffect(token, pending?.phase) {
        val phase = pending?.phase ?: return@LaunchedEffect
        val previous = previousPhase[0]
        previousPhase[0] = phase
        when (phase) {
            // 첫 후보 착지 — 도착 통지는 내지 않는다(착지 낭독이 첫 후보를 읽는다).
            is AltRoutesPhase.Loaded -> transitRouteEntries(phase.result, emptyList(), routeStrings).firstOrNull()?.let { land(routeFocus.requesterFor(it.route.routeKey), "첫 후보") }
            AltRoutesPhase.Empty, is AltRoutesPhase.Failed -> land(statusFocus, "상태 행")
            // 실패 행의 「{승차역} 기준으로 조회」가 자기를 지운 전이 — 조회 중 행에 선점(헌장 §5). 첫 조회(페이지 열림)는 헤더 착지가 정본이라 제외.
            AltRoutesPhase.Loading -> if (previous is AltRoutesPhase.Failed) land(statusFocus, "조회 중 행")
        }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        HeadingLine(transitAltHeaderText(model, ui, strings, isEn), "transit-alt-header", focus = headerFocus)
        when (val phase = pending?.phase) {
            AltRoutesPhase.Loading -> TextRow(strings.get("android.transitGuide.destChangeLoading"), "transit-alt-status", focus = statusFocus)
            AltRoutesPhase.Empty -> TextRow(strings.get("android.transitGuide.altNone"), "transit-alt-status", focus = statusFocus)
            is AltRoutesPhase.Failed -> {
                TextRow(
                    strings.get(if (phase.reason == AltFailReason.noLocation) "android.transitGuide.altNoLocation" else "android.transitGuide.destChangeError"),
                    "transit-alt-status", focus = statusFocus,
                )
                // 승차 전 GPS 실패: 승차역을 앱이 추정하지 않고 사용자가 선언한다(§5.3).
                if (phase.reason == AltFailReason.noLocation) {
                    transitAltFromBoardStopLabel(model, ui, strings, isEn)?.let { label ->
                        Button(
                            onClick = { token = model.prepareAltRoutes(declaredBoardStop = true) },
                            modifier = Modifier.fillMaxWidth().tapTarget().testTag("transit-alt-from-board"),
                        ) { Text(label) }
                    }
                }
            }
            is AltRoutesPhase.Loaded -> for (entry in transitRouteEntries(phase.result, emptyList(), routeStrings)) {
                val key = entry.route.routeKey
                DisclosureRow(
                    label = joinText(entry.name, transitSummaryText(entry.route.summary, lang, routeStrings)),
                    tag = "transit-alt-$key",
                    expanded = key in expanded,
                    onToggle = { expanded = if (key in expanded) expanded - key else expanded + key },
                    strings = routeStrings,
                    modifier = Modifier.landingTarget(routeFocus.requesterFor(key)),
                ) {
                    // 라벨이 이미 요약이라 본문은 구간만(인접 중복 금지). 영어 줄의 마지막 도보는 목적지 라틴 표기, 없으면 「목적지까지」(A52·A53).
                    val legs = entry.route.legs
                    for (index in legs.indices) {
                        val line = transitLegLine(legs, index, ui.destinationLabel, null, lang, dataLocale, routeStrings)
                        TextRow(line.visual, "transit-alt-$key-leg-$index", spoken = line.spoken.takeIf { it != line.visual })
                        alightLine(legs[index], lang, dataLocale, routeStrings)?.let { TextRow(it, "transit-alt-$key-alight-$index") }
                    }
                    if (key in invalidRouteKeys) {
                        TextRow(strings.get("android.transitGuide.altInvalid"), "transit-alt-$key-invalid", focus = invalidFocus.requesterFor(key))
                    } else {
                        Button(
                            onClick = {
                                val mine = token ?: return@Button
                                when (model.commitAltRoute(entry.route, mine)) {
                                    AltRouteCommit.committed -> onClose(true)
                                    // 근거 변화·stale 재조회 — 선택 행들이 사라지고 조회 중 행으로 돌아간다(헌장 §5 선점). 토큰은 새 요청의 것으로 갈아탄다.
                                    AltRouteCommit.refetching -> {
                                        token = model.ui.value.pendingAltRoutes?.token
                                        scope.launch { land(statusFocus, "재조회 상태 행") }
                                    }
                                    // 사라진 버튼 대신 그 문구 행에 선점.
                                    AltRouteCommit.invalidCandidate -> {
                                        invalidRouteKeys = invalidRouteKeys + key
                                        scope.launch { land(invalidFocus.requesterFor(key), "전환 불발 행") }
                                    }
                                    AltRouteCommit.sessionEnded -> onClose(false)
                                }
                            },
                            modifier = Modifier.fillMaxWidth().tapTarget().testTag("transit-alt-adopt-$key"),
                        ) { Text(strings.get("android.transitGuide.adoptRoute")) }
                    }
                }
            }
            null -> Unit
        }
        Button(onClick = { onClose(false) }, modifier = Modifier.fillMaxWidth().tapTarget().testTag("transit-alt-close")) { Text(strings.get("actions.close")) }
    }
}
