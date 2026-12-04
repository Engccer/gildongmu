package space.dodoplanet.gildongmu.nav

import androidx.annotation.StringRes
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Send
import androidx.compose.ui.graphics.vector.ImageVector
import space.dodoplanet.gildongmu.R
import space.dodoplanet.gildongmu.kit.Reorder

/**
 * 탭 정체성(iOS `AppTab` 미러). `rawValue`는 안정 식별자 — 정수 인덱스였다면 탭 삽입 시 저장된 값이 다른 탭을
 * 가리키는 마이그레이션 결함이 생긴다(iOS 스펙 10-A §8). 아이콘은 장식(라벨이 이름을 다 말한다).
 */
enum class AppTab(@param:StringRes val label: Int, val icon: ImageVector) {
    chat(R.string.android_tab_chat, Icons.Filled.Send),
    search(R.string.android_tab_search, Icons.Filled.Search),
    directions(R.string.android_tab_directions, Icons.Filled.Place),
    nearby(R.string.android_tab_nearby, Icons.Filled.LocationOn),
    ;

    val rawValue: String get() = name

    companion object {
        /** 기본 순서(iOS `AppTab.defaultOrder`, 정식판과 실험판 미지정이 같다). 기본 탭은 맨 앞. */
        val defaultOrder: List<AppTab> = listOf(chat, search, directions, nearby)

        /**
         * 탭 바 순서(iOS `AppTab.order(stored:)`, E66·E68 spec 2026-12-05-and-tab-order-design.md §1): 실험판은 저장값(`SettingsStore.tabOrderRaw`)을
         * :kit `Reorder.restoredOrder`로 복구하고(모르는 값·빠진 탭은 기본 순서로 메운다), 정식판은 기본 순서 고정이다.
         */
        fun order(stored: String, experimental: Boolean): List<AppTab> {
            if (!experimental) return defaultOrder
            val byRaw = entries.associateBy { it.rawValue }
            return Reorder.restoredOrder(stored, defaultOrder.map { it.rawValue }).mapNotNull { byRaw[it] }
        }

        /** 저장할 값(기본 순서와 같으면 빈 문자열 = 미지정 — 탭이 늘면 새 탭이 기본 자리에 선다, iOS `Reorder.storedValue`). */
        fun storedValue(order: List<AppTab>): String =
            Reorder.storedValue(order.map { it.rawValue }, defaultOrder.map { it.rawValue })
    }
}
