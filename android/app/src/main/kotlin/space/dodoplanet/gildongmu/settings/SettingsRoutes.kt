package space.dodoplanet.gildongmu.settings

import kotlinx.serialization.Serializable

/**
 * 설정 화면(스택, spec §14-1) — 탭 루트 4개의 상단 바 `SettingsAction`이 연다. `AppRoot`에 한 줄 등록.
 * `focusRow`가 있으면 진입 착지가 제목이 아니라 그 행이다(iOS `SettingsView(focusWeightOnAppear:)` — 도착 화면 "체중 입력하기").
 */
@Serializable data class SettingsRoute(val focusRow: SettingsRow? = null)

/** 정보 출처(설정 → 스택, spec §14-4). */
@Serializable data object DataSourcesRoute

/** 탭 순서(설정 → 스택, E68 — iOS `TabOrderView`). 실험판만 설정에 줄이 있다. */
@Serializable data object TabOrderRoute

/** 문제 신고·지도 자료 사본 요청의 메일 주소(iOS 동일). */
const val REPORT_MAILTO = "mailto:engccer@gmail.com"
