# 백로그 처리: 코디네이터 계획 (2026-12-05)

> **종료(2026-12-05)**: 세션 여덟 개가 모두 통합됐다(main `6ddd9b6b`까지). 계획과 달라진 것: `dictation-ios`(A78·A79 iOS), `and-e95`(B31 안드로이드 E95 배선)를 더했고 `and-hold-dictation`은 `and-dictation`으로 띄웠다. `and-hansone`은 05:42 터미널 비정상 종료 뒤 새 세션이 이어받았다. 남은 것은 `docs/BACKLOG.md`의 각 항목(E95·B31·B22·A76·A78·A79·A80·A81·B29·E68)에 있다.

위원장 지시(2026-12-05): 백로그를 서브에이전트 또는 병렬 세션 중 효율적인 방식으로 처리한다. 독립 마일스톤이 넷 이상이라 병렬 터미널 세션으로 정했다(스킬 `parallel-sessions`). 코디네이터는 `gildongmu-7b`, 관측 기준 SHA는 `8bc5d30e`다.

## 1. 마일스톤, 판정, 모델 배정

착수 순서 표와 §1 결함에서 코드로 지금 착수할 수 있는 것만 골랐다. E92 홍보, E89·E91 위원장 실기기 확인, E82 실보행, E94 승인 뒤 스위치는 위원장 몫이라 넣지 않았다.

| 세션 | 항목 | 모델·노력 | 웨이브 |
|---|---|---|---|
| `e95-transit` | E95 ①②③④ (빠른 환승 문 번호, 승하차역 전화 걸기, 남은 정거장·시간 줄, 진행 상황 전 과정 브리핑) | opus·medium | 1 |
| `e95-approach` | E95 ⑤ (ⓒ 경로가 97m 앞에서 끝난 이유 확인, ⓐ 최종 접근 진입 때 목적지 앞 횡단보도 조회) | opus·medium | 1 |
| `and-chat-journey` | B29 안드로이드 채팅 여정 카드 | opus·medium | 1 |
| `and-tab-order` | E68 안드로이드 탭 순서 설정 | opus·medium | 1 |
| `and-hold-dictation` | B22 안드로이드 받아쓰기 「길게 누르기」, A78·A79(판정 뒤) | opus·medium | 2 |
| `and-hansone` | A76·A80·A81 한소네 커서·이름 없는 버튼 원인 조사와 수정 | opus·medium | 2 (한소네가 비어야 한다) |

- 세션 안의 리뷰어는 `model: fable`·`effort: high`(작성 세션이 opus), 정해진 이식·빌드는 `model: sonnet`·`effort: medium`.
- E95의 판정 여섯 건은 BACKLOG E95에 있다(2026-12-04). ①의 문안은 코디네이터가 TextEdit 왕복으로 확정해 세션에 전한다.
- 코디네이터가 물을 판정: E95 새 동작을 정식판·웹에 바로 넣을지, A78(녹음 중 도착한 검색 결과)과 A79(바로가기 진입 때 새 소식 창)의 갈래.
- 이번에 넣지 않은 것: B30의 남은 것(TalkBack 폰 가로)은 TalkBack 폰이 연결돼 있지 않아 보류, E82 남은 설계(아파트 이정표)는 위원장 판정이 먼저다.
- 위임 판단 근거: 네 마일스톤은 소유 파일이 겹치지 않고 각자 spec부터 통합까지 완결된다. 웨이브 2의 둘은 웨이브 1과 같은 파일(`chat/ChatDictation.kt`·`settings/**`, `search/SearchScreen.kt`·`nav/**`)을 고쳐 차례로 둔다.

## 2. 파일 소유권

| 세션 | 소유 |
|---|---|
| `e95-transit` | `src/lib/transit-*.ts`, `src/hooks/useTransitGuide.ts`, 웹 대중교통 안내 시트 컴포넌트, `ios/Gildongmu/Directions/Transit*.swift`·`GuideOverviewSheet.swift`, Kit `Transit*.swift`, `:kit` `Transit*.kt`, 각 테스트·fixture |
| `e95-approach` | `src/lib/final-approach.ts`·`route-guide.ts`·`entrance.ts`, `src/hooks/useRouteGuide.ts`, `src/app/api/route/walk/**`·`places/entrance/**`, Kit `FinalApproach.swift`·`RouteGuide.swift`, `ios/Gildongmu/Directions/BeaconModel.swift`·`GuideSessionCoordinator.swift`·`GuideText.swift`, `:kit` `FinalApproach.kt`·`RouteGuide.kt`, 각 테스트·fixture |
| `and-chat-journey` | `android/app/**/chat/**`(단 `ChatDictation.kt` 제외), `:kit` 여정 카드 신선도 이식분과 `core.json`의 그 행, 여정 시작 호출부 소스 가드 |
| `and-tab-order` | `android/app/**/nav/AppRoot.kt`·`AppTab.kt`, `settings/**`, `AppConfig.kt`, 탭 위치를 전제한 한소네 대본·계측 테스트 |

- 공유 자원: 문자열 자원과 그 생성물은 자기 키만 더하고 rebase 뒤 다시 생성한다. `CHANGELOG.md`는 자기 줄만. `docs/BACKLOG.md`·`PROGRESS.md`·`docs/FIELD-TEST.md`는 코디네이터만 고친다.
- 경계 인터페이스: 세션 사이에 서로 부르는 새 함수는 없다. E95 두 세션은 안드로이드에서 `:kit` 미러까지만 하고 앱 배선은 백로그로 남긴다. 그래서 안드로이드 두 세션과 `android/app/**/guide/**`에서 만나지 않는다.
- 실기기: iPhone 설치는 세션이 하지 않고 코디네이터가 마지막에 한 번 한다. 한소네는 기기 전용 락으로 한 번에 한 세션만 쓴다. 착수 시점에 한소네가 터미널 모드라 안드로이드 세션은 구현을 먼저 하고 점검 직전에 다시 본다.

## 3. git 절차

main 직접 push다. 절차는 `2026-11-20-android-parity-m5-parallel-plan.md` §3(고정 `base` rebase, `comm -23` 대조, 게이트 락, 한소네 점검)과 같고, 세션별 착수 프롬프트의 「공통 규칙」에 다시 적었다. 웹 게이트 기준선 기록은 `~/.claude/parallel-sessions/gildongmu/baseline-8bc5d30eb268.log`(종료 코드 0)다. Gradle 기준선은 따로 재지 않았다.

## 4. 웨이브

1. `e95-transit`, `e95-approach`, `and-chat-journey`, `and-tab-order`를 함께 띄운다.
2. `and-tab-order`와 `and-chat-journey`가 통합된 뒤 `and-hold-dictation`, 한소네가 비고 `and-tab-order`가 통합된 뒤 `and-hansone`을 띄운다.
3. 전 웨이브가 끝나면 코디네이터가 백로그·PROGRESS를 분배하고 iPhone 실험판·정식판 구성을 설치한 뒤 `doc-audit`를 돌린다.

## 5. 착수 프롬프트와 보고 경로

착수 프롬프트 사본은 `~/gildongmu-wt/coordinator-20261205/<이름>.prompt.txt`와 레지스트리 `~/.claude/parallel-sessions/gildongmu/<이름>.prompt.txt`에 있다. 보고는 `~/gildongmu-wt/<이름>-reports/`로 받는다.
