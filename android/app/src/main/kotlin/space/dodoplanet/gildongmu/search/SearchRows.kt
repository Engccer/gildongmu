package space.dodoplanet.gildongmu.search

import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Star
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import android.net.Uri
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import space.dodoplanet.gildongmu.a11y.mergedRow
import space.dodoplanet.gildongmu.place.addressCopyActions
import androidx.compose.ui.semantics.semantics
import space.dodoplanet.gildongmu.a11y.landingTarget
import space.dodoplanet.gildongmu.a11y.tapTarget
import space.dodoplanet.gildongmu.kit.formatDistance
import space.dodoplanet.gildongmu.i18n.appLocalized
import space.dodoplanet.gildongmu.R
import space.dodoplanet.gildongmu.kit.bilingualName
import space.dodoplanet.gildongmu.kit.joinText
import space.dodoplanet.gildongmu.kit.models.JusoAddress
import space.dodoplanet.gildongmu.kit.models.Place
import space.dodoplanet.gildongmu.kit.models.WebSearchResult
import space.dodoplanet.gildongmu.kit.models.pickAddress
import space.dodoplanet.gildongmu.kit.pickCategory

// 결과 행·최근 검색 행·칩 축(spec §3-5·§3-7·§3-8). 판정은 :kit, 여기는 시각·시맨틱 조립만.

/** 장소 행 보조 줄: 분류·주소(비-ko는 영문 우선)·거리(좌표 가중 검색이면 서버 주석 `distanceMeters`가 있다 — 재정렬 없이 표기만). */
fun placeSecondaryLine(place: Place, lang: String, distanceLabel: (String) -> String): String = joinText(
    pickCategory(lang, place.category, place.categoryEn),
    pickAddress(lang, place),
    place.distanceMeters?.let { distanceLabel(formatDistance(it.toInt())) },
)

/**
 * 장소 행: 이름 줄 + `분류, 주소, 거리` 줄을 한 객체로. `onClick`이 있으면 버튼(→ 상세), 없으면 텍스트 객체.
 * 작업 메뉴 `actions`는 기본값이 없다 — 호출부가 장소 줄 동작 묶음(B21, `placeRowActions`: 전화 → 여기까지 길찾기 → 주소 복사 → 물어보기)을
 * 넘기거나, 길찾기 진입이 없는 자리면 빈 목록으로 묶음째 달지 않는다(iOS `placeRowSwipeActions`를 거는 자리와 같다).
 */
@Composable
fun PlaceRow(
    place: Place,
    lang: String,
    actions: List<CustomAccessibilityAction>,
    secondaryOverride: String? = null,
    onClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val name = bilingualName(lang, place.name, en = null, roman = place.nameRoman)
    val res = LocalContext.current.resources
    // 도메인 화면(둘러보기)은 보조 줄을 대체한다.
    val secondary = secondaryOverride ?: placeSecondaryLine(place, lang) { appLocalized(res, R.string.place_distance, it) }
    // 낭독: 비-ko 병기만 괄호 없이 따로 준다. 거리는 보이는 글자 그대로(A75 판정 ⓐ — 낭독 이름이 글자와 다르면 한소네가 둘을 이어 붙인다).
    val spoken = if (name.secondary == null) null else joinText(name.primary, secondary)
    val base = modifier.fillMaxWidth()
    val rowModifier = if (onClick != null) base.clickable(role = Role.Button, onClick = onClick) else base
    Column(rowModifier.semantics { customActions = actions }.mergedRow("place-${place.id}", spoken).padding(vertical = 8.dp)) {
        Text(name.display, style = MaterialTheme.typography.bodyLarge)
        if (secondary.isNotEmpty()) Text(secondary, style = MaterialTheme.typography.bodyMedium)
    }
}

/**
 * 주소 행: `roadAddr, zipNo`. 비-ko는 시각 `engAddr (roadAddr), zipNo`, 낭독은 괄호 없이(E28 판정 ③).
 * 작업 메뉴는 복사 셋(도로명 → 지번 → 영문, B21 ②) — 검색·채팅 주소 카드 공용이라 행이 스스로 단다.
 */
@Composable
fun AddressRow(address: JusoAddress, lang: String, modifier: Modifier = Modifier) {
    val name = bilingualName(lang, address.roadAddr, en = address.engAddr, roman = null)
    val spoken = if (name.secondary == null) null else "${name.primary}, ${address.zipNo}"
    val actions = addressCopyActions(address)
    Column(modifier.fillMaxWidth().semantics { customActions = actions }.mergedRow("address-${address.roadAddr}", spoken).padding(vertical = 8.dp)) {
        Text("${name.display}, ${address.zipNo}", style = MaterialTheme.typography.bodyLarge)
    }
}

/**
 * 웹 결과 행: 제목+요약 한 객체. 외부 URL은 비신뢰 데이터라 `http`/`https`만 브라우저로 열고(다른 스킴은 타 앱
 * 딥링크가 될 수 있다) 그 밖은 비활성 텍스트 객체로 남긴다. 열 앱이 없어도 행은 남는다.
 */
@Composable
fun WebRow(result: WebSearchResult, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val uri = Uri.parse(result.url)
    val openable = uri.scheme?.lowercase() in setOf("http", "https")
    Column(
        modifier
            .fillMaxWidth()
            .then(
                if (openable) {
                    Modifier.clickable(role = Role.Button) {
                        try {
                            context.startActivity(Intent(Intent.ACTION_VIEW, uri))
                        } catch (_: ActivityNotFoundException) {
                            // 열 앱이 없다 — 정보는 텍스트로 이미 전달됐다
                        }
                    }
                } else {
                    Modifier.mergedRow("web-${result.url}")
                },
            )
            .testTag("web-${result.url}")
            .defaultMinSize(minHeight = 48.dp)
            .padding(vertical = 8.dp),
    ) {
        Text(result.title, style = MaterialTheme.typography.bodyLarge)
        Text(result.snippet, style = MaterialTheme.typography.bodyMedium)
    }
}

/**
 * 최근 검색 행(spec §3-5): 활성화 = 재검색. 고정은 라벨이 아니라 `stateDescription`("고정됨"), 고정/해제·삭제는
 * 커스텀 액션(TalkBack 작업 메뉴). 시각 핀 아이콘은 `clearAndSetSemantics`로 별도 노드가 되지 않는다.
 * ⚠ 실기기 판정 조건(spec §8-8): 한소네 점자 탐색이 커스텀 액션에 못 닿으면 보이는 버튼으로 바꾼다.
 */
@Composable
fun RecentRow(
    query: String,
    pinned: Boolean,
    labels: RecentRowLabels,
    focusRequester: FocusRequester,
    onRun: () -> Unit,
    onTogglePin: () -> Unit,
    onDelete: () -> Unit,
    modifier: Modifier = Modifier,
    moveActions: List<CustomAccessibilityAction> = emptyList(),
) {
    Row(
        modifier
            .fillMaxWidth()
            .landingTarget(focusRequester)
            // clickable이 clearAndSetSemantics보다 바깥이라 onClick 액션은 살아남고, 안쪽(아이콘 등)만 지워진다.
            .clickable(role = Role.Button, onClick = onRun)
            .testTag("recent-$query")
            .defaultMinSize(minHeight = 48.dp)
            .padding(vertical = 8.dp)
            .clearAndSetSemantics {
                contentDescription = query
                if (pinned) stateDescription = labels.pinned
                // 이동 셋이 먼저(B23, iOS E67 「이동 셋 → 고정 해제 → 삭제」) — 비고정 행·고정 1개면 비어 있다.
                customActions = moveActions + listOf(
                    CustomAccessibilityAction(if (pinned) labels.unpin else labels.pin) { onTogglePin(); true },
                    CustomAccessibilityAction(labels.delete) { onDelete(); true },
                )
            },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(query, Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
        if (pinned) Icon(Icons.Filled.Star, contentDescription = null)
    }
}

class RecentRowLabels(val pinned: String, val pin: String, val unpin: String, val delete: String)

/** 필터 축 하나(분류·지역 공용). 항목이 1개 이하면 그리지 않는다(웹 ChipFilter 미러). 칩 목록·건수는 전체 결과 기준 고정. `axisKey`는 로케일 무관 testTag용. */
@Composable
fun ChipAxis(
    axisKey: String,
    axisLabel: String,
    allLabel: String,
    items: List<ChipItem>,
    selected: String?,
    onSelect: (String?) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (items.size <= 1) return
    Column(modifier.fillMaxWidth()) {
        Text(axisLabel, style = MaterialTheme.typography.labelLarge)
        FlowRow(Modifier.selectableGroup()) {
            FilterChip(selected = selected == null, onClick = { onSelect(null) }, label = { Text(allLabel) }, modifier = Modifier.testTag("chip-$axisKey-all"))
            for (item in items) {
                FilterChip(
                    selected = selected == item.key,
                    onClick = { onSelect(item.key) },
                    label = { Text("${item.label} ${item.count}") },
                    modifier = Modifier.testTag("chip-$axisKey-${item.key}"),
                )
            }
        }
    }
}

class ChipItem(val key: String, val label: String, val count: Int)
