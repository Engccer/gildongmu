package space.dodoplanet.gildongmu.settings

import android.util.Log
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import space.dodoplanet.gildongmu.AppConfig
import space.dodoplanet.gildongmu.R
import space.dodoplanet.gildongmu.a11y.AppScreenScaffold
import space.dodoplanet.gildongmu.a11y.Notice
import space.dodoplanet.gildongmu.a11y.StatusLine
import space.dodoplanet.gildongmu.a11y.mergedRow
import space.dodoplanet.gildongmu.a11y.rememberMovedRowLanding
import space.dodoplanet.gildongmu.a11y.reorderCustomActions
import space.dodoplanet.gildongmu.a11y.reorderLabels
import space.dodoplanet.gildongmu.a11y.requesterFor
import space.dodoplanet.gildongmu.a11y.tapTarget
import space.dodoplanet.gildongmu.i18n.appLocalized
import space.dodoplanet.gildongmu.kit.Reorder
import space.dodoplanet.gildongmu.kit.ReorderMove
import space.dodoplanet.gildongmu.nav.AppTab

/**
 * 설정 「탭 순서」(E68, iOS `TabOrderView` 미러 — spec 2026-12-05-and-tab-order-design.md). 한 줄 = 한 탭이고 TalkBack 작업 메뉴로 옮긴다
 * (고정한 최근 경로 B23과 같은 조작법, `a11y/ReorderActions.kt`). 옮기면 커서는 그 줄에 남고 새 자리를 통지한다. 맨 아래 「기본 순서로
 * 되돌리기」는 커서가 버튼에 남아 목록 변화를 듣지 못하므로 결과를 통지한다(이미 기본 순서여도 같은 문장 — 결과 상태를 말한다).
 *
 * iOS와 달리 옮길 때마다 저장한다(§2.2): 하단 탭 줄은 Compose 목록이라 순서만 바뀌고 탭 내용은 그대로다. 실험판에서만 설정에 줄이 있다.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun TabOrderScreen(store: SettingsStore = AppConfig.settings, onBack: () -> Unit) {
    val res = LocalContext.current.resources
    val raw by store.tabOrderRaw.collectAsState()
    val order = AppTab.order(raw, experimental = true) // 이 화면에 왔다면 설정이 노출된 구성이다
    var notice by remember { mutableStateOf(Notice(0, "")) }
    val titleFocus = remember { FocusRequester() }
    val rowFocus = remember { mutableMapOf<AppTab, FocusRequester>() }
    val labels = reorderLabels()
    val movedTab = rememberMovedRowLanding { rowFocus[it as AppTab] }
    // 옮긴 줄이 입력 포커스를 그대로 쥐고 있으면(같은 `key` 노드라 보통 그렇다) 다시 앉히지 않는다: 다시 앉히기의 「비우기」가 한소네
    // 커서를 「뒤로」 버튼에 한 번 보냈다 오게 해 그 줄이 출력되고 이동 통지가 지워졌다(2026-12-05 실측). 쥐고 있으면 화면 안으로 들이고
    // 통지를 바로 낸다. 포커스를 잃었을 때만 종전대로 다시 앉히고, 통지는 앉힌 뒤에 낸다(줄 이름 출력이 통지를 지우지 않게).
    var focusedTab by remember { mutableStateOf<AppTab?>(null) }
    val scope = rememberCoroutineScope()
    var movedNotice by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(movedTab.pending, movedNotice) {
        val text = movedNotice ?: return@LaunchedEffect
        if (movedTab.pending != null) return@LaunchedEffect // 다시 앉히는 중
        delay(MOVED_NOTICE_DELAY_MS) // 줄 이름 출력이 먼저 나가게
        notice = Notice(notice.seq + 1, text)
        movedNotice = null // 일을 마친 뒤 끈다
    }

    // push 진입 착지 = 제목(정보 출처와 같다)
    LaunchedEffect(Unit) {
        withFrameNanos { }
        runCatching { titleFocus.requestFocus() }.onFailure { Log.w("TabOrder", "진입 착지 실패", it) }
    }

    fun move(tab: AppTab, move: ReorderMove) {
        val index = order.indexOf(tab)
        if (index < 0) return
        val moved = Reorder.moved(order, index, move)
        store.setTabOrderRaw(AppTab.storedValue(moved))
        val text = appLocalized(res, R.string.android_reorder_moved, moved.indexOf(tab) + 1)
        Log.i("TabOrder", "move ${tab.rawValue} $move rowFocused=${focusedTab == tab}")
        if (focusedTab == tab) {
            scope.launch {
                withFrameNanos { } // 새 자리에 배치된 뒤
                runCatching { movedTab.bringFor(tab).bringIntoView() }.onFailure { Log.w("TabOrder", "옮긴 줄 스크롤 실패", it) }
            }
            notice = Notice(notice.seq + 1, text)
        } else {
            movedTab.pending = tab
            movedNotice = text
        }
    }

    AppScreenScaffold(stringResource(R.string.android_settings_tabOrder), onBack = onBack, titleFocus = titleFocus) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).semantics { testTagsAsResourceId = true }) {
            // 통지 줄은 스크롤 밖, 상단 바 바로 아래에 고정한다(A82): 이 화면은 결과를 통지로만 알리는데, 띠바·큰 글꼴·가로 화면에서 버튼이나
            // 옮긴 줄로 가는 스크롤이 통지 줄을 화면 밖으로 밀면 한소네가 그 변경을 읽지 않는다.
            StatusLine(notice, Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
            Column(Modifier.fillMaxWidth().weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
            for ((i, tab) in order.withIndex()) key(tab) {
                // 줄 정체성 = 탭 값이라 이동이 같은 노드를 옮긴다(커서 유지). 작업 메뉴는 할 수 있는 이동만.
                val actions = reorderCustomActions(Reorder.availableMoves(i, order.size), labels) { move(tab, it) }
                Text(
                    stringResource(tab.label),
                    Modifier
                        .fillMaxWidth()
                        .bringIntoViewRequester(movedTab.bringFor(tab))
                        .onFocusChanged { if (it.isFocused) focusedTab = tab else if (focusedTab == tab) focusedTab = null }
                        .mergedRow("taborder-${tab.rawValue}", focus = rowFocus.requesterFor(tab))
                        .semantics { customActions = actions }
                        .padding(vertical = 12.dp),
                )
            }
            Button(
                onClick = {
                    movedNotice = null
                    movedTab.pending = null // 직전 이동의 재착지가 커서를 버튼에서 탭 줄로 끌어가 이 통지를 끊지 않게(iOS `focusTask?.cancel()`)
                    store.setTabOrderRaw(AppTab.storedValue(AppTab.defaultOrder))
                    notice = Notice(notice.seq + 1, appLocalized(res, R.string.android_settings_tabOrderResetDone))
                },
                modifier = Modifier.padding(vertical = 8.dp).tapTarget().testTag("taborder-reset"),
            ) { Text(stringResource(R.string.android_settings_tabOrderReset)) }
            }
        }
    }
}

/** 옮긴 줄에 다시 앉힌 뒤 이동 통지까지의 간격(줄 이름 출력이 먼저 나가게, 접근성 이벤트 묶음 간격과 같다). */
private const val MOVED_NOTICE_DELAY_MS = 250L
