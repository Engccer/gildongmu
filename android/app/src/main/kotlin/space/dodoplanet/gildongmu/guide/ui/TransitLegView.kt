package space.dodoplanet.gildongmu.guide.ui

import space.dodoplanet.gildongmu.guide.PendingRecovery
import space.dodoplanet.gildongmu.guide.RecoveryOutcome
import space.dodoplanet.gildongmu.guide.TransitGuideUiState
import space.dodoplanet.gildongmu.kit.TransitPhase

/** 넘겨 본 자리를 안내 중인 구간으로 되돌리는 키 — 안내 구간·경로 세대가 바뀌거나 도착·복구가 시작되면 되돌아온다. */
data class TransitViewResetKey(
    val legIndex: Int?,
    val routeGen: Int,
    val arrival: Boolean,
    val recovery: PendingRecovery.Phase?,
    val recoveryOutcome: RecoveryOutcome?,
)

fun transitViewResetKey(ui: TransitGuideUiState): TransitViewResetKey =
    TransitViewResetKey(ui.state?.legIndex, ui.routeGen, ui.state?.phase == TransitPhase.arrived, ui.pendingRecovery?.phase, ui.recoveryOutcome)
