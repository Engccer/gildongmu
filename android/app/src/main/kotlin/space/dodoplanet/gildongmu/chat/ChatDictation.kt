package space.dodoplanet.gildongmu.chat

import android.Manifest
import android.content.pm.PackageManager
import android.content.res.Resources
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import android.os.SystemClock
import kotlinx.coroutines.CancellationException
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.geometry.Offset
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerId
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.delay
import space.dodoplanet.gildongmu.AppConfig
import space.dodoplanet.gildongmu.settings.SettingsStore
import space.dodoplanet.gildongmu.speech.HoldAnnouncement
import space.dodoplanet.gildongmu.speech.HoldDictationController
import space.dodoplanet.gildongmu.speech.HoldHaptic
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import space.dodoplanet.gildongmu.R
import space.dodoplanet.gildongmu.a11y.holdGestureHaptic
import space.dodoplanet.gildongmu.a11y.landingTarget
import space.dodoplanet.gildongmu.a11y.tapTarget
import space.dodoplanet.gildongmu.i18n.AppLocale
import space.dodoplanet.gildongmu.location.appDetailsSettingsIntent
import space.dodoplanet.gildongmu.nav.tryStartActivity
import space.dodoplanet.gildongmu.speech.DictationFailure
import space.dodoplanet.gildongmu.speech.DictationNotice
import space.dodoplanet.gildongmu.speech.DictationPhase
import space.dodoplanet.gildongmu.speech.DictationSession
import space.dodoplanet.gildongmu.speech.dictationSessionOrNull
import space.dodoplanet.gildongmu.speech.speechLanguageTag

/**
 * 받아쓰기 세션을 이 화면 컴포지션에 둔다(spec §6). 게이트(API 33·온디바이스) 미충족이면 null = 버튼 0.
 * 화면이 떠나면 마이크를 폐기하고(탭 전환·pop), 구성 변경(회전 등 재생성)이면 정상 정지로 누적분을 살아남는 초안에 넘긴다.
 */
@Composable
fun rememberDictation(onTranscript: (String) -> Unit, onNotice: (DictationNotice) -> Unit): DictationSession? {
    val context = LocalContext.current
    val activity = LocalActivity.current
    val latestTranscript by rememberUpdatedState(onTranscript)
    val latestNotice by rememberUpdatedState(onNotice)
    val session = remember {
        dictationSessionOrNull(
            context,
            languageTag = { speechLanguageTag(AppLocale.current(context.resources)) },
            onTranscript = { latestTranscript(it) },
            onNotice = { latestNotice(it) },
        )
    } ?: return null
    DisposableEffect(session) {
        onDispose { if (activity?.isChangingConfigurations == true) session.detach() else session.dispose() }
    }
    return session
}

/**
 * 받아쓰기 버튼 + 거부 상태에서만 설정 열기. 방식은 설정 「받아쓰기 방식」(`SettingsStore.dictationStyle`)이 정한다.
 * - 탭 토글(기본, 헌장 §6 ⓐ — 라벨 전환이 상태 신호, `enabled = false` 금지).
 * - 길게 누르기(B22, iOS `HoldDictationButton`): 누르는 동안 녹음, 놓으면 확정. 라벨은 세션 내내 「받아쓰기」로 같고, 짧은 누르기는
 *   사용법 안내(`announce`)와 3초 가시 안내다. [onPause]가 있는 화면(채팅)만 위로 밀어 잠금·왼쪽으로 밀어 취소. 판정은 [HoldDictationController].
 * 권한은 비활성 세션에서 누를 때 묻는다(허용 → 시작, 거부 → Denied 통지). 채팅·검색 탭·끝점 검색이 같은 버튼을 쓴다(`tag`로 가른다).
 * `autoStart`는 앱 바로가기 「음성 검색」 진입(iOS `voiceStartRequested`): 버튼에 먼저 착지한 뒤 누른 것과 같은 경로로 시작한다 —
 * 착지 낭독은 청취 시작의 스크린 리더 끊기(`DictationSession`)가 삼킨다. 소비는 [onAutoStartConsumed]로 한 번만.
 */
@Composable
fun DictationControls(
    session: DictationSession,
    onNoApp: () -> Unit,
    onPress: () -> Unit = {},
    tag: String = "chat-dictation",
    focus: FocusRequester? = null,
    autoStart: Boolean = false,
    onAutoStartConsumed: () -> Unit = {},
    /** 화면의 단일 통지 창구(홀드 방식의 사용법·취소 안내). 버튼은 자기 통지 줄을 두지 않는다. */
    announce: (String) -> Unit,
    /** 홀드 잠금의 전사 전달처(채팅만, null이면 밀기 없음). */
    onPause: ((String?) -> Unit)? = null,
) {
    val context = LocalContext.current
    val view = LocalView.current
    val phase by session.phase.collectAsState()
    val style by AppConfig.settings.dictationStyle.collectAsState()
    val holdStyle = style == SettingsStore.DICTATION_HOLD
    val guideText = stringResource(R.string.android_voice_holdGuide)
    // 짧은 누르기의 사용법 안내는 화면별 힌트 문장 전체다 — 안드로이드엔 힌트 칸이 없고, 상태 칸에 실으면 한소네엔 안 나오고 TalkBack은 이름 앞에 읽는다
    val hintText = stringResource(if (onPause != null) R.string.android_voice_holdHintChat else R.string.android_voice_holdHintSearch)
    val cancelledText = stringResource(R.string.voice_cancelled)
    val latestAnnounce by rememberUpdatedState(announce)
    val latestPress by rememberUpdatedState(onPress)
    val latestPause by rememberUpdatedState(onPause)
    // 권한 창을 연 것이 탭(시작하려던 것)인가, 홀드(누름이 끊겼다)인가 — 홀드는 허용 뒤 다시 누르라고만 말한다
    var permissionForTap by rememberSaveable { mutableStateOf(true) } // 권한 창 중 액티비티 재생성을 건넌다
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        when {
            !granted -> session.markDenied()
            permissionForTap -> session.toggle()
            else -> latestAnnounce(guideText)
        }
    }
    val label = when {
        // 홀드는 세션 내내 같다(녹음 중 라벨 변화 낭독 0). 모델 내려받기 대기는 마이크가 꺼져 있어 탭 방식처럼 알린다
        holdStyle && phase != DictationPhase.Preparing -> stringResource(R.string.android_voice_hold)
        phase == DictationPhase.Preparing -> stringResource(R.string.android_voice_preparing)
        phase == DictationPhase.Listening -> stringResource(R.string.voice_stop)
        else -> stringResource(R.string.android_voice_start)
    }
    fun press() {
        onPress()
        val idle = phase == DictationPhase.Idle || phase == DictationPhase.Denied
        if (!idle || context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            session.toggle()
        } else {
            permissionForTap = true
            launcher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }
    var hintShows by remember { mutableIntStateOf(0) }
    val hasPause = onPause != null
    val controller = remember(session, hasPause) {
        HoldDictationController(
            session = session,
            hasMicPermission = { context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED },
            requestMicPermission = { permissionForTap = false; launcher.launch(Manifest.permission.RECORD_AUDIO) },
            onPress = { latestPress() },
            announce = { latestAnnounce(if (it == HoldAnnouncement.Guide) hintText else cancelledText) },
            haptic = { view.holdGestureHaptic(lock = it == HoldHaptic.Lock) },
            showVisibleHint = { hintShows += 1 },
            onPause = if (hasPause) ({ t -> latestPause?.invoke(t) }) else null,
        )
    }
    // 신호는 착지·시작 뒤에 내린다 — 먼저 내리면 그 재구성이 이 효과를 프레임 대기 중에 취소해 착지·시작이 영영 오지 않는다.
    LaunchedEffect(autoStart) {
        if (!autoStart) return@LaunchedEffect
        withFrameNanos { }
        focus?.let { f -> runCatching { f.requestFocus() } }
        if (session.phase.value == DictationPhase.Idle || session.phase.value == DictationPhase.Denied) press()
        onAutoStartConsumed()
    }
    if (holdStyle) {
        // 손가락 누름이 끝난 시각 — 버튼 자체의 누르기가 같은 누름을 한 번 더 받으면 거른다(접근성 누르기는 터치가 없어 통과).
        var lastGestureEnd by remember { mutableLongStateOf(0L) }
        // 밀기 거리는 창 좌표로 잰다 — 누르는 동안 버튼이 옆으로 밀리면(가시 안내·설정 버튼이 사라짐) 로컬 좌표가 밀기로 읽힌다
        var windowOrigin by remember { mutableStateOf(Offset.Zero) }
        OutlinedButton(
            onClick = { if (SystemClock.uptimeMillis() - lastGestureEnd > GESTURE_CLICK_GRACE_MS) controller.tapped() },
            modifier = Modifier.tapTarget().testTag(tag).let { m -> if (focus != null) m.landingTarget(focus) else m }
                .onGloballyPositioned { windowOrigin = it.positionInWindow() }
                .holdGestures(controller, { windowOrigin }) { lastGestureEnd = SystemClock.uptimeMillis() },
        ) { Text(label) }
        var visibleHint by remember { mutableStateOf(false) }
        LaunchedEffect(hintShows) {
            if (hintShows == 0) return@LaunchedEffect
            visibleHint = true
            delay(VISIBLE_HINT_MS)
            visibleHint = false
        }
        // 비-스크린 리더 사용자용(짧게 눌러도 반응이 보이게 — iOS App Store 반려 원인). 스크린 리더는 통지로 듣는다.
        if (visibleHint) Text(stringResource(R.string.android_voice_holdHintVisible), Modifier.clearAndSetSemantics { })
    } else {
        OutlinedButton(
            onClick = ::press,
            modifier = Modifier.tapTarget().testTag(tag).let { m -> if (focus != null) m.landingTarget(focus) else m },
        ) { Text(label) }
    }
    if (phase == DictationPhase.Denied) {
        OutlinedButton(
            onClick = { if (!context.tryStartActivity(appDetailsSettingsIntent(context))) onNoApp() },
            modifier = Modifier.tapTarget().testTag("$tag-settings"),
        ) { Text(stringResource(R.string.android_common_openSettings)) }
    }
}

private const val GESTURE_CLICK_GRACE_MS = 600L
private const val VISIBLE_HINT_MS = 3_000L

/**
 * 홀드 제스처(B22): 처음 단계(`Initial`)에서 누름을 가로채 소비한다 — 버튼 자체의 누르기가 길게 누른 뒤 놓음을 탭으로 오인하지 않게.
 * [HoldDictationController.HOLD_THRESHOLD_MS] 안에 놓으면 짧은 누르기, 넘으면 홀드 시작, 놓거나 누름이 끊기면(취소·화면 이탈) 홀드 끝.
 */
private fun Modifier.holdGestures(controller: HoldDictationController, windowOrigin: () -> Offset, onGestureEnd: () -> Unit): Modifier = pointerInput(controller) {
    val slide = HoldDictationController.SLIDE_THRESHOLD_DP.dp.toPx()
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        down.consume()
        var began = false
        val downInWindow = down.position + windowOrigin()
        try {
            val early = withTimeoutOrNull(HoldDictationController.HOLD_THRESHOLD_MS) { awaitRelease(down.id) }
            if (early != null) {
                if (early) controller.tapped()
                return@awaitEachGesture
            }
            began = true
            controller.holdBegan()
            while (true) {
                val change = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id } ?: break
                change.consume()
                if (!change.pressed) break
                val d = change.position + windowOrigin() - downInWindow
                controller.slid(d.x, d.y, slide)
            }
        } catch (e: CancellationException) {
            // 누른 채 화면이 떠났다 — 놓음(확정)이 아니라 폐기
            if (began) controller.holdAbandoned()
            began = false
            throw e
        } finally {
            if (began) controller.holdEnded()
            onGestureEnd()
        }
    }
}

/** 그 누름이 놓이면 참, 다른 이유로 사라지면 거짓. */
private suspend fun AwaitPointerEventScope.awaitRelease(id: PointerId): Boolean {
    while (true) {
        val change = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == id } ?: return false
        change.consume()
        if (!change.pressed) return true
    }
}

/** 받아쓰기 안내 → 통지 문장(리터럴 매핑). 실패는 사용자가 다음에 할 일이 달라 종류별로 가른다(iOS `speechAlertText` 미러). */
fun dictationNoticeText(res: Resources, notice: DictationNotice): String = res.getString(
    when (notice) {
        DictationNotice.DownloadRequested -> R.string.android_voice_downloadRequested
        DictationNotice.DownloadReady ->
            if (AppConfig.settings.dictationStyle.value == SettingsStore.DICTATION_HOLD) R.string.android_voice_downloadReadyHold else R.string.android_voice_downloadReady
        DictationNotice.DownloadFailed -> R.string.android_voice_errorDownload
        DictationNotice.Denied -> R.string.android_voice_denied
        is DictationNotice.Failure -> when (notice.kind) {
            DictationFailure.StartFailed -> R.string.android_voice_failed
            DictationFailure.Interrupted -> R.string.voice_errors_stt_failed
            DictationFailure.Locale -> R.string.android_voice_errorLocale
            DictationFailure.OnDevice -> R.string.android_voice_errorOnDevice
            DictationFailure.Audio -> R.string.android_voice_errorAudio
        }
    },
)
