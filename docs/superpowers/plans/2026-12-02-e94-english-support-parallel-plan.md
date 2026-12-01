# E94 영어 지원 개선: 코디네이터 계획 (2026-12-02)

진단 정본은 [`docs/ux-audits/2026-12-02-lang-english.md`](../../ux-audits/2026-12-02-lang-english.md)다. 이 문서의 절 번호(3.1, 4.2 등)는 그 보고서의 번호다. 시한은 2026-12-15 Dev Korea 서울 iOS 밋업이다.

## 1. 마일스톤, 판정, 모델 배정

| 세션 | 과제 | 모델·노력 |
|---|---|---|
| 코디네이터 `gildongmu-f2 [fd77c0]` | 판정 문답, 문안 왕복(TextEdit), 판정 전달, 통합 확인 | 사용자가 연 세션 |
| `e94-en` | 판정 없이 고칠 수 있는 영어 문구와 그에 딸린 코드(3.1, 3.3, 3.5, 3.7~3.13), 영어 용어표 | opus·medium |

위임 근거: 코드 변경이 한 저장소의 문구 원천과 호출부 두세 곳에 모여 있어 세션 하나로 충분하다. 판정이 필요한 항목은 코디네이터 창에서 묻고, 그동안 세션은 판정과 무관한 항목을 진행한다.

**코디네이터가 정한 것(제품 판단이 아닌 사항)**

- 영어 용어표를 저장소에 둔다(4.4). 요지는 `.claude/rules/i18n.md`, 상세는 `docs/PATTERNS.md`의 같은 제목 절.
- 한국어만 고쳤을 때 알려 주는 검사(4.5)는 이 세션 범위에서 뺀다. 모든 작업이 끝난 뒤 `ux-polish` 스킬에 언어 지원 감사 절차를 반영할 때 함께 다룬다.
- 도보 기본 경로 불일치(4.3)는 BACKLOG E83 「남은 것 ⓑ」가 정본이라 여기서 다루지 않는다.
- 스페인어·프랑스어·이탈리아어·일본어는 구조 결함(3.1, 3.3, 3.5와 같은 꼴)만 함께 고치고 문구 다듬기는 하지 않는다.

**위원장 판정 대기(코디네이터 창에서 하나씩 묻는다)**

1. 밋업 전에 iOS 새 버전을 심사에 제출하는가(iOS 문구 수정은 새 빌드가 나가야 청중에게 닿는다. 웹과 서버 쪽 수정은 push하면 바로 닿는다).
2. 첫 실행의 2.0 공지(3.6).
3. 영어에서 닫힌 기능을 소개 화면 FAQ에 알리는가(4.1 ②, 4.2).
4. 도보 안내 중 경유지를 영어에 여는가(4.1 ①).
5. 영어 화면에 한국어로 남는 자료를 어디까지 채우는가(3.2).
6. App Store 영어 설명(3.4). 외부 발신이라 승인이 필요하고 새 버전 제출과 함께 나간다.
7. 자동차 경로의 영어 문장(3.14).

판정 결과는 코디네이터가 `~/gildongmu-wt/e94-en-reports/decisions.md`에 적고, 통합 뒤 BACKLOG E94에 분배한다.

## 2. 파일 소유권

| 소유 | 파일 |
|---|---|
| `e94-en` | `messages/*.json`, `ios/i18n/ios-extra/*.json`, `ios/Gildongmu/Resources/InfoPlist.xcstrings`, 생성물(`Localizable.xcstrings`, 안드로이드 `strings.xml`, `ios/i18n/arg-order.json`), 3.1·3.3의 호출부(`ios/Gildongmu/Nearby/ClinicNearbyView.swift`, `ConditionsView.swift`, `src/lib/providers/weather.ts`와 미러), 관련 테스트, `.claude/rules/i18n.md`, `docs/PATTERNS.md`의 영어 용어표 절, `CHANGELOG.md`·`docs/BACKLOG.md`의 E94 항목 |
| 코디네이터 | 이 계획 문서. 세션이 도는 동안 저장소에 커밋하지 않는다 |

세션이 하나라 경계 인터페이스는 없다. 키 이름과 자리표시자(이름·개수·순서)는 바꾸지 않는다(안드로이드 strings와 iOS 인자 순서 잠금이 걸려 있다).

## 3. git 절차

main 직접 push 정책이다(push하면 웹이 자동 배포된다). 세션은 worktree `~/gildongmu-wt/e94-en`(브랜치 `feat/e94-en`)에서 일하고, **문안이 확정되기 전에는 push하지 않는다.** 통합 순서는 `parallel-sessions` Claude 지침 §3의 main 직접 push 절차를 따른다.

## 4. 웨이브

1. `e94-en`: 문안 대조표 초안 → (코디네이터가 위원장과 TextEdit 왕복) → 확정 문안 반영 → 게이트 → 통합.
2. 판정 결과에 따라 다음 세션을 새로 띄운다(공지, FAQ, 자료 번역표, 릴리스). 한 세션에 이어 붙이지 않는다.

## 5. 착수 프롬프트와 보고 경로

- 착수 프롬프트: `~/gildongmu-wt/e94-en-reports/prompt.md`
- 보고 디렉터리: `~/gildongmu-wt/e94-en-reports/`
