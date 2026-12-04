package space.dodoplanet.gildongmu.settings

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** spec §14-1 — 행 목록(논리 항목)은 순수 함수(iOS `SettingsView` 순서), 진입 착지 대상도 순수. */
class SettingsRowsTest {
    @Test fun `정식판 9행 iOS 순서(받아쓰기 방식은 숨김 — B22, 백그라운드 음성 안내는 길 안내 맨 앞), 실험판은 언어 뒤 탭 순서(E68)와 체중 뒤 결과 진동이 들어 11행`() {
        val release = listOf(
            SettingsRow.Theme, SettingsRow.Language, SettingsRow.ListenSpeed, SettingsRow.BackgroundSpeech, SettingsRow.Weight,
            SettingsRow.AiConsent, SettingsRow.PrivacyPolicy, SettingsRow.ReportProblem, SettingsRow.DataSources,
        )
        assertEquals(release, settingsRows(experimental = false, tabOrder = false))
        val experimental = release.toMutableList().apply {
            add(indexOf(SettingsRow.Language) + 1, SettingsRow.TabOrder)
            add(indexOf(SettingsRow.Weight) + 1, SettingsRow.ResultHaptics)
        }
        assertEquals(experimental, settingsRows(experimental = true, tabOrder = true))
        // 「받아쓰기 방식」은 두 구성 모두에서 빠진다(B22 판정: 탭 방식만). 저장 키는 남아 있다(SettingsStoreTest).
        for (flag in listOf(false, true)) assert(SettingsRow.Dictation !in settingsRows(flag, flag))
    }

    @Test fun `묶음 다섯이 판정 순서로 한 번씩 이어진다(E59) — 헤딩은 묶음이 바뀌는 자리에만`() {
        for (experimental in listOf(false, true)) {
            val runs = settingsRows(experimental, experimental).map { it.group }.fold(listOf<SettingsGroup>()) { acc, g -> if (acc.lastOrNull() == g) acc else acc + g }
            assertEquals(SettingsGroup.entries.toList(), runs) // 묶음이 쪼개지면 같은 헤딩이 두 번 나온다
        }
        // 행 → 묶음 전수(위원장 판정 묶음표). 이웃 묶음으로 옮겨도 이어짐 검사는 통과하므로 행마다 고정한다.
        val judged = mapOf(
            SettingsRow.Theme to SettingsGroup.General, SettingsRow.Language to SettingsGroup.General, SettingsRow.TabOrder to SettingsGroup.General,
            SettingsRow.Dictation to SettingsGroup.Voice, SettingsRow.ListenSpeed to SettingsGroup.Voice,
            SettingsRow.BackgroundSpeech to SettingsGroup.Guidance, SettingsRow.Weight to SettingsGroup.Guidance, SettingsRow.ResultHaptics to SettingsGroup.Guidance,
            SettingsRow.AiConsent to SettingsGroup.AiChat, SettingsRow.PrivacyPolicy to SettingsGroup.AiChat, SettingsRow.ReportProblem to SettingsGroup.AiChat,
            SettingsRow.DataSources to SettingsGroup.About,
        )
        assertEquals(judged, SettingsRow.entries.associateWith { it.group })
    }

    @Test fun `진입 착지 — 정보 출처·탭 순서 복귀가 먼저, focusRow는 첫 진입 한 번만, 그 밖은 제목(null)`() {
        assertNull(settingsEntryTarget(returnKey = null, focusRow = null, focusRowConsumed = false))
        assertEquals(SettingsRow.Weight, settingsEntryTarget(returnKey = null, focusRow = SettingsRow.Weight, focusRowConsumed = false))
        assertNull(settingsEntryTarget(returnKey = null, focusRow = SettingsRow.Weight, focusRowConsumed = true)) // 언어 변경 재생성
        assertEquals(SettingsRow.DataSources, settingsEntryTarget(returnKey = DATA_SOURCES_RETURN_KEY, focusRow = SettingsRow.Weight, focusRowConsumed = false))
        assertNull(settingsEntryTarget(returnKey = "other", focusRow = null, focusRowConsumed = false))
        assertEquals(SettingsRow.TabOrder, settingsEntryTarget(returnKey = TAB_ORDER_RETURN_KEY, focusRow = null, focusRowConsumed = true)) // 탭 순서 화면에서 돌아옴
    }
}
