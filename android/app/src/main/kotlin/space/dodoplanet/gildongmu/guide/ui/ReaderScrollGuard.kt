package space.dodoplanet.gildongmu.guide.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput

/**
 * 화면 읽기가 보낸 스크롤이 시트를 끌어내리지 않게 한다. 화면 읽기는 위로 거슬러 갈 때 한 화면만큼 스크롤을 보내고, 머티리얼 시트는 목록 끝에서 남은
 * 거리를 손가락 끌기로 받는다. 손을 떼는 순간이 없어 시트가 화면 아래로 밀린 채 멈추고 가려진 버튼에 닿지 못한다. 손가락으로 끌어 접기는 그대로 둔다.
 */
@Composable
internal fun Modifier.keepSheetOnReaderScroll(): Modifier {
    val guard = remember { ReaderScrollGuard() }
    return nestedScroll(guard).pointerInput(guard) {
        awaitPointerEventScope { while (true) guard.touching = awaitPointerEvent(PointerEventPass.Initial).changes.any { it.pressed } }
    }
}

internal class ReaderScrollGuard : NestedScrollConnection {
    var touching = false

    // 접근성 스크롤도 손가락 끌기와 같이 출처가 `UserInput`이라 닿았는지로 가른다. 손을 뗀 뒤의 관성(`SideEffect`)은 시트가 접는 데 쓴다.
    override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset =
        if (source == NestedScrollSource.UserInput && !touching && available.y > 0f) Offset(0f, available.y) else Offset.Zero
}
