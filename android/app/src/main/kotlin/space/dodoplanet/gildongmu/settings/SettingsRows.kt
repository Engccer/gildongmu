package space.dodoplanet.gildongmu.settings

import kotlinx.serialization.Serializable

/** 설정 화면의 논리 항목(iOS `SettingsView` 순서, spec §14-1). 업데이트 이력은 안드로이드 출시 노트 정본이 없어 넣지 않는다(판정 43). 라우트 인자라 직렬화한다. */
@Serializable
enum class SettingsRow { Theme, Language, TabOrder, Dictation, ListenSpeed, BackgroundSpeech, ResultHaptics, Weight, AiConsent, PrivacyPolicy, ReportProblem, DataSources }

/** 설정의 주제 묶음(E59, iOS 섹션 헤딩 미러) — 헤딩은 묶음에만 있고 설정 하나는 한 줄이다. 순서가 곧 화면 순서다. */
enum class SettingsGroup { General, Voice, Guidance, AiChat, About }

/** 행이 속한 묶음. 백그라운드 음성 안내는 길 안내 묶음 맨 앞이다(iOS 같은 자리). */
val SettingsRow.group: SettingsGroup
    get() = when (this) {
        SettingsRow.Theme, SettingsRow.Language, SettingsRow.TabOrder -> SettingsGroup.General
        SettingsRow.Dictation, SettingsRow.ListenSpeed -> SettingsGroup.Voice
        SettingsRow.BackgroundSpeech, SettingsRow.Weight, SettingsRow.ResultHaptics -> SettingsGroup.Guidance
        SettingsRow.AiConsent, SettingsRow.PrivacyPolicy, SettingsRow.ReportProblem -> SettingsGroup.AiChat
        SettingsRow.DataSources -> SettingsGroup.About
    }

/**
 * 순수 — iOS 순서(E59 묶음): 일반(테마 → 언어 → 실험판 탭 순서, E68) · 음성(듣기 속도) · 길 안내(백그라운드 음성 안내 → 체중 → 실험판 결과 진동) ·
 * AI 채팅(동의 → 개인정보 처리방침 → 문제 신고) · 앱 정보(정보 출처). 정식판 9·실험판 11.
 * 「받아쓰기 방식」(`Dictation`)은 싣지 않는다(B22 위원장 판정 2026-11-20: 탭 방식만 둔다 — 「길게 누르기」 구현 전에는 골라도 동작이 같다).
 * 행·저장 키(`SettingsStore.dictationStyle`)는 그 구현 때 다시 싣도록 남긴다.
 */
fun settingsRows(experimental: Boolean, tabOrder: Boolean): List<SettingsRow> = buildList {
    add(SettingsRow.Theme)
    add(SettingsRow.Language)
    if (tabOrder) add(SettingsRow.TabOrder) // `AppConfig.experimentalTabOrderEnabled` — iOS 언어 다음 자리
    add(SettingsRow.ListenSpeed)
    add(SettingsRow.BackgroundSpeech)
    add(SettingsRow.Weight)
    if (experimental) add(SettingsRow.ResultHaptics)
    add(SettingsRow.AiConsent)
    add(SettingsRow.PrivacyPolicy)
    add(SettingsRow.ReportProblem)
    add(SettingsRow.DataSources)
}

/**
 * 진입 착지 대상(순수, null = 제목 헤딩). 정보 출처·탭 순서에서 돌아오면 그 행이 먼저이고, 라우트의 `focusRow`(도착 화면 "체중 입력하기" 류)는
 * 첫 진입에서 한 번만 쓴다 — 언어 변경 재생성·pop 복귀에서 다시 그 행으로 끌려가지 않게(`focusRowConsumed`).
 */
fun settingsEntryTarget(returnKey: String?, focusRow: SettingsRow?, focusRowConsumed: Boolean): SettingsRow? = when {
    returnKey == DATA_SOURCES_RETURN_KEY -> SettingsRow.DataSources
    returnKey == TAB_ORDER_RETURN_KEY -> SettingsRow.TabOrder
    !focusRowConsumed -> focusRow
    else -> null
}
