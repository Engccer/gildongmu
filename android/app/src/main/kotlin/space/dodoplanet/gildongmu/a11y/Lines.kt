package space.dodoplanet.gildongmu.a11y

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.unit.dp

// 본문 한 줄·섹션 헤딩의 공용 모양(M2b — 여섯 화면·자동 섹션이 같은 행을 반복한다). 한 줄 = 한 접근성 객체.

/** 평문 한 줄(`mergedRow`). 낭독이 시각과 다를 때만 `spoken`. */
@Composable
fun BodyLine(text: String, key: String, spoken: String? = null) {
    Text(text, Modifier.fillMaxWidth().mergedRow(key, spoken).padding(vertical = 8.dp))
}

/**
 * 서울시 표기사전 출처 한 줄(E94) — `BodyLine`과 같은 한 객체(`mergedRow`, 자기 글자 하나뿐이라 다른 요소와 합쳐지지 않는다)이되
 * 작고 흐린 글꼴. 버튼·헤딩·통지는 달지 않는다(정적 출처 문장).
 */
@Composable
fun SourceLine(text: String, key: String) {
    Text(
        text,
        Modifier.fillMaxWidth().mergedRow(key).padding(vertical = 8.dp),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

/** 섹션 헤딩 — 자동 등장 섹션의 유일한 발견 경로. 착지 대상이면 `focus`(mergedRow 안, focusable 앞). */
@Composable
fun HeadingLine(text: String, key: String, focus: FocusRequester? = null, spoken: String? = null) {
    Text(
        text,
        Modifier.fillMaxWidth().headingText().mergedRow(key, spoken, focus = focus).padding(top = 12.dp, bottom = 4.dp),
        style = MaterialTheme.typography.titleMedium,
    )
}
