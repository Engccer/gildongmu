package space.dodoplanet.gildongmu.guide.ui

import space.dodoplanet.gildongmu.directions.Strings
import space.dodoplanet.gildongmu.guide.PendingRecovery
import space.dodoplanet.gildongmu.guide.RecoveryOutcome
import space.dodoplanet.gildongmu.guide.TransitGuideModel
import space.dodoplanet.gildongmu.guide.TransitGuideTextRenderer
import space.dodoplanet.gildongmu.guide.TransitGuideUiState
import space.dodoplanet.gildongmu.kit.TransitGuideLeg
import space.dodoplanet.gildongmu.kit.TransitPhase
import space.dodoplanet.gildongmu.kit.TransitViewed
import space.dodoplanet.gildongmu.kit.joinText
import space.dodoplanet.gildongmu.kit.transitExitBoundLine
import space.dodoplanet.gildongmu.kit.transitOverviewLegLine

/*
 * 구간 보기(A93 D1~D4, iOS `TransitTrackingSheet`의 「구간 보기」 묶음)의 순수 판정. **보는 구간은 화면 상태다** — 안내·폴·통지·톤은 이 값을 모른다. 이웃 구간은
 * :kit `transitLegViewStep`이 낸다. `viewed`가 null이면 안내 중인 구간을 보고 있다.
 */

/** 보는 자리를 안내 중인 구간으로 되돌리는 키(D1) — 안내 구간·경로 세대가 바뀌거나 도착·복구가 시작되면 되돌아온다. */
data class TransitViewResetKey(
    val legIndex: Int?,
    val routeGen: Int,
    val arrival: Boolean,
    val recovery: PendingRecovery.Phase?,
    val recoveryOutcome: RecoveryOutcome?,
)

fun transitViewResetKey(ui: TransitGuideUiState): TransitViewResetKey =
    TransitViewResetKey(ui.state?.legIndex, ui.routeGen, ui.arrivalPromptDue || (ui.segmentsEnabled && ui.state?.phase == TransitPhase.arrived), ui.pendingRecovery?.phase, ui.recoveryOutcome)

/** 보기 버튼이 가리키는 자리를 화면 상태로 — 안내 중인 구간으로 되짚어 왔으면 null이다. */
fun transitViewedAt(target: TransitViewed, currentLegIndex: Int?): TransitViewed? =
    target.takeUnless { it is TransitViewed.Leg && it.index == currentLegIndex }

/** 정차역 목록이 지금 보여 주는 구간. 마지막 승차 뒤를 보는 중이면 없다. */
fun transitShownLeg(ui: TransitGuideUiState, viewed: TransitViewed?): TransitGuideLeg? = when (viewed) {
    null -> transitUiLeg(ui)
    is TransitViewed.Leg -> ui.route?.legs?.getOrNull(viewed.index)
    TransitViewed.AfterRide -> null
}

/** 마지막 승차 뒤로 넘어가는 버튼의 라벨 키 — 말미 도보면 도보 안내, 복합 경로면 다음 구간이다. 이어질 안내가 없으면 null. */
fun transitStartAfterRideKey(afterRide: TransitGuideModel.AfterRide?): String? = when (afterRide) {
    TransitGuideModel.AfterRide.walk -> "transitGuide.walkHandoffStart"
    TransitGuideModel.AfterRide.nextStep -> "transitGuide.startNextLeg"
    null -> null
}

/** 도착 국면의 버튼과 도착 창이 함께 쓰는 시작 버튼의 라벨 키. 이어질 안내가 없으면 null(창의 첫 버튼은 「안내 종료」). */
fun transitStartNextKey(ui: TransitGuideUiState, afterRide: TransitGuideModel.AfterRide?): String? {
    val state = ui.state ?: return null
    return if (state.legIndex + 1 < (ui.route?.legs?.size ?: 0)) "transitGuide.startNextLeg" else transitStartAfterRideKey(afterRide)
}

/** 넘겨 본 구간의 줄(D2) — 뷰와 착지 폴백이 같은 식을 읽는다. */
fun transitViewedLineText(
    viewed: TransitViewed?,
    ui: TransitGuideUiState,
    model: TransitGuideModel,
    renderer: TransitGuideTextRenderer,
    strings: Strings,
    isEn: Boolean,
): String = when (viewed) {
    null -> ""
    is TransitViewed.Leg -> {
        val leg = transitShownLeg(ui, viewed)
        val state = ui.state
        if (leg == null || state == null) "" else {
            val display = model.displayLeg(leg, useOverride = false)
            val summary = joinText(
                renderer.render(transitOverviewLegLine(isEn = isEn, line = display.line, board = display.board, alight = display.alight)),
                strings.get(if (viewed.index < state.legIndex) "transitGuide.overviewLegDone" else "transitGuide.overviewLegUpcoming"),
            )
            listOfNotNull(
                strings.get("transitGuide.overviewOrdinal", (ui.route?.legs?.size ?: 0).toString(), (viewed.index + 1).toString()),
                "$summary.",
                leg.stationCount?.let { strings.get("transitGuide.stationCountAbout", it.toString()) },
            ).joinToString(" ")
        }
    }
    TransitViewed.AfterRide ->
        if (model.afterRide == TransitGuideModel.AfterRide.nextStep) {
            model.journeyNextStepLine ?: strings.get("transitGuide.startNextLeg")
        } else {
            val exit = ui.route?.legs?.lastOrNull()?.let { model.displayLeg(it, useOverride = false).exitAlight }
            joinText(
                ui.route?.walkAfterMinutes?.let { strings.get("route.transit.legWalkToDestNoDistance", it.toString()) },
                exit?.let { renderer.render(transitExitBoundLine(isEn = isEn, exit = it, sentence = false)) },
            )
        }
}
