package space.dodoplanet.gildongmu.a11y

import android.view.HapticFeedbackConstants
import android.view.View
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner

// 접근성 기본형(spec §3, 헌장 정본 ~/.claude/ACCESSIBILITY.md). 다음 화면(M2~)도 이 셋을 반복한다.

/**
 * 한 줄 = 한 접근성 객체. 자식 `Text`들을 병합해 TalkBack·점자가 한 번에 읽는다. 낭독이 시각과 달라야 할 때만
 * (비-ko 병기 `Roman (한글)` → 괄호 없이) `spoken`을 준다 — **병합 컨테이너 한 곳에만**. 자식에 `contentDescription`을
 * 주면 나머지 자식 텍스트가 낭독에서 사라진다. 키보드(점자 단말기) 순회를 위해 `focusable`, 타깃 48dp.
 *
 * ⚠ 착지 대상이면 `focus`를 **여기에** 준다. `FocusRequester`는 자기 뒤(자식 방향)의 포커스 타깃만 찾으므로
 * `.mergedRow(...).focusRequester(r)` 순서로 붙이면 안에 든 `focusable()`을 못 찾아 `requestFocus()`가 조용히 실패한다
 * (M2 리뷰 BLOCKER — 소스 가드 `AppSourceGuardTest`가 그 순서를 막는다).
 *
 * ⚠ `spoken`이 있으면 자식 글자를 지우고 낭독 이름만 남긴다(A77 — 병합하면 한소네가 낭독 이름 뒤에 자식 글자를 이어 붙여 한 줄을 두 번 낸다).
 * 그 지우기(`clearAndSetSemantics`)는 같은 노드에서 **자기 뒤에** 붙은 시맨틱도 지우므로, 작업 메뉴·헤딩은 반드시 `mergedRow` **앞**에 둔다
 * (`.semantics { customActions = … }.headingText().mergedRow(…)`, 소스 가드 `MergedRowOrderGuardTest`).
 */
fun Modifier.mergedRow(tag: String, spoken: String? = null, focus: FocusRequester? = null): Modifier = this
    .let { m -> if (focus != null) m.focusRequester(focus) else m } // 반드시 focusable() 앞
    .testTag(tag)
    .defaultMinSize(minHeight = 48.dp)
    .focusable()
    .then(if (spoken != null) Modifier.clearAndSetSemantics { contentDescription = spoken } else Modifier.semantics(mergeDescendants = true) {})

/** 터치 타깃 48dp(헌장). Material3 `Button` 기본 높이는 40dp라 버튼마다 건다. */
fun Modifier.tapTarget(): Modifier = defaultMinSize(minHeight = 48.dp)

/** 헤딩 시맨틱 — 스크린 리더의 헤딩 점프가 유일한 빠른 이동 수단인 자리(제목·섹션·최근 검색). */
fun Modifier.headingText(): Modifier = semantics { heading() }

/**
 * 단일 polite 통지 창구(화면에 하나). 항상 존재하는 `Text`이고 발화 단위가 바뀌면 한 프레임 빈 문자열을 거쳐
 * 다시 쓴다 — Compose 라이브 리전은 텍스트가 **바뀔 때만** 발화하므로 같은 문장의 연속 통지(삭제 두 번)가
 * 침묵하지 않게 한다. 빈 문자열은 TalkBack·점자가 건너뛴다.
 *
 * 앱 통지(`AppNotices`, spec §13-5)는 **스스로** 읽어 화면 통지와 한 문장으로 병합한다(화면마다 배선하지 않아 총체적 — 소스 가드가
 * `AppScreenScaffold` 화면마다 `StatusLine` 하나를 강제한다).
 * - 발화 단위 `SpokenUnit(rev, text, app)`의 `rev`는 0에서 시작하는 **단조 세대**로 화면 seq 공간과 무관하다(화면 seq를 시작값으로 쓰면 병합 seq가
 *   이미 쓰인 화면 seq와 같아져 발화·소비 없이 큐가 영구 점유된다 — 구현 리뷰 BLOCKER). 초기 seq 억제(재마운트 재발화 방지)는 화면 통지만.
 * - 새 단위는 화면 통지가 바뀌었거나 새로 집은 앱 통지가 있을 때만 만든다 — 앱 통지가 소비돼 `pending`이 null로 돌아가는 변화는 단위를
 *   만들지 않는다(화면 문장이 다시 낭독되지 않게). 아직 발화되지 않은 단위의 앱 통지는 다음 단위로 넘겨 잃지 않는다.
 * - 소유자는 `RESUMED`인 `StatusLine` 하나(전환 프레임 이중 낭독 방지). 그 판정은 `LifecycleEventObserver`로 **관측 가능한 상태**로 든다 —
 *   `currentState`를 컴포지션에서 그냥 읽으면 구독이 없어 claim이 한 번만 시도되고, 재생성 직후 첫 컴포지션은 아직 `STARTED`라 언어 변경 통지가
 *   영영 침묵한다. claim은 컴포지션 안이 아니라 효과에서(적용되지 않은 컴포지션의 claim은 복구 경로가 돌지 않는다).
 * - 합치는 화면 문장은 **아직 발화되지 않은 것**뿐 — 이미 읽힌 화면 문장을 앱 통지 뒤에 다시 붙이면 뻔한 꼬리다(CLAUDE.md).
 * - 모달(다이얼로그)이 떠 있는 화면은 claim하지 않는다(`LocalModalOpen`) — 모달 뒤 라이브 리전은 읽히지 않을 수 있어 `consume`이 "낭독됐다"가 아니라
 *   "텍스트를 썼다"로 퇴화한다. 큐는 덮이지 않으므로 모달을 닫는 순간 같은 화면이 집어 읽는다.
 * - `consume`은 발화 효과의 끝(발화 성공 시점)에서만, 발화 전에 떠나면 `restore`(발화 성공 latch).
 */
@Composable
fun StatusLine(notice: Notice, modifier: Modifier = Modifier) {
    val app by AppNotices.pending.collectAsState()
    val modalOpen = LocalModalOpen.current
    val hapticsOn = LocalResultHaptics.current
    val haptics = LocalHapticFeedback.current
    val owner = LocalLifecycleOwner.current
    var resumed by remember(owner) { mutableStateOf(owner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) }
    DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, _ -> resumed = owner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
    var unit by remember { mutableStateOf(SpokenUnit(0, notice, null)) }
    var spokenRev by remember { mutableIntStateOf(0) }
    // 재마운트(회전·언어 변경·탭 복귀)에서 마지막 문장을 다시 발화하지 않는다 — 첫 seq는 재게시 없이 그대로 둔다(화면 통지에만).
    var lastScreenSeq by remember { mutableIntStateOf(notice.seq) }
    var shown by remember { mutableStateOf(notice) }

    LaunchedEffect(notice.seq, app?.seq, resumed, modalOpen, spokenRev) {
        val screenChanged = notice.seq != lastScreenSeq
        lastScreenSeq = notice.seq
        val current = unit
        val carried = current.app?.takeIf { spokenRev < current.rev } // 아직 발화되지 않은 앱 통지는 넘긴다
        val claimed = carried ?: app?.takeIf { resumed && !modalOpen }?.let { AppNotices.claim(it.seq) }
        if (!screenChanged && (claimed == null || claimed === carried)) return@LaunchedEffect
        val rev = current.rev + 1
        unit = SpokenUnit(rev, mergeNotices(if (screenChanged) notice else Notice(notice.seq, "", null), claimed, rev), claimed)
    }
    LaunchedEffect(unit.rev) {
        val u = unit
        if (u.rev == 0) return@LaunchedEffect
        shown = Notice(u.rev, "", null)
        withFrameNanos { }
        shown = u.text
        // 결과 진동(spec §14-3 판정 40): 문장이 나가는 조건 = 진동이 나가는 조건 — 발화 효과 안, 첫 세대·빈 문자열 프레임 제외. 이 호출은 이 파일 한 곳(소스 가드).
        // `hapticsOn`은 효과 시작 시점 값(키에 넣으면 빈 문자열 프레임을 다시 돌린다) — 스위치를 끈 직후 마지막 한 건은 진동할 수 있다(의도).
        if (hapticsOn) u.text.haptic?.let { kind ->
            haptics.performHapticFeedback(
                when (kind) {
                    HapticKind.success -> HapticFeedbackType.Confirm
                    HapticKind.attention -> HapticFeedbackType.ContextClick
                    HapticKind.failure -> HapticFeedbackType.Reject
                },
            )
        }
        spokenRev = u.rev
        u.app?.let { AppNotices.consume(it.seq) }
    }
    DisposableEffect(Unit) {
        onDispose { val u = unit; if (u.app != null && spokenRev < u.rev) AppNotices.restore(u.app.seq) }
    }
    // 시각은 원문, 낭독형이 따로 있으면 contentDescription(라이브 리전도 그것을 읽는다) — 화면과 낭독이 제 역할을 나눈다.
    val spoken = shown.spoken?.takeIf { it != shown.text }
    Text(
        text = shown.text,
        modifier = modifier
            .testTag("status")
            .semantics {
                liveRegion = LiveRegionMode.Polite
                if (spoken != null) contentDescription = spoken
            },
    )
}

/** 다이얼로그를 여는 화면이 참으로 제공한다 — 그 동안 `StatusLine`은 앱 통지를 집지 않는다(spec §13-5). */
val LocalModalOpen = compositionLocalOf { false }

/** 결과 진동 스위치(실험판 설정, spec §14-3) — `AppRoot`가 `AppConfig.settings.resultHapticsEnabled`로 제공한다(`a11y`는 `settings`를 모른다). */
val LocalResultHaptics = compositionLocalOf { false }

/** `StatusLine`의 발화 단위 — 세대(단조)·표시/낭독 문장·집은 앱 통지. */
private class SpokenUnit(val rev: Int, val text: Notice, val app: Notice?)

/**
 * 홀드 받아쓰기의 잠금·취소 제스처 확인 진동(B22, iOS `HoldDictationButton`의 제너레이터 직접 생성 미러). 녹음 중이라 소리 대신 쓴다.
 * 결과 진동(`StatusLine`, 설정 스위치 뒤)이 아니라 손가락 아래의 조작 확인이라 스위치를 보지 않는다.
 */
fun View.holdGestureHaptic(lock: Boolean) {
    performHapticFeedback(if (lock) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.REJECT)
}

/** 직접 선택이 바뀔 때의 짧은 진동. 시스템 터치 진동 설정을 따른다. */
internal fun HapticFeedback.selectionTick() = performHapticFeedback(HapticFeedbackType.SegmentTick)
