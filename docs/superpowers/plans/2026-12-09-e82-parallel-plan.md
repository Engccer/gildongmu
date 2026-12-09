# E82 남은 코드 두 갈래: 코디네이터 계획 (2026-12-09)

> **종료(2026-12-09)**: 두 세션 모두 통합됐다(`e82-ask` main `6e7a1eff`, `e82-apt` `47bd046b`). 계획과 달라진 것: 아파트 원천은 위원장 판정으로 도로명주소 건물 자료가 됐고 7월 자료로 켰다. 최신 자료(202611) 신청은 별도 세션 `navi-db`가 냈다(심사 중). 남은 것은 `docs/BACKLOG.md` E82 「2026-12-09 구현 뒤 열린 것」.

위원장 지시(2026-12-09): E82(베르길리우스)의 남은 코드 두 갈래를 모두 하고, 병렬 세션으로 진행할 수 있으면 그렇게 한다. 코디네이터는 `gildongmu-61 [bcebdd]`, 관측 기준 SHA는 `06e0fb06`이다. 실보행 몫(잠정 상수, 실기기 판정 ①~㉞)은 넣지 않았다.

## 1. 마일스톤, 판정, 모델 배정

| 세션 | 항목 | 모델·노력 |
|---|---|---|
| `e82-ask` | 「말로 묻기」 답 줄 밀기 동작(전화 걸기·주소 복사·장소 상세), 말로 하는 동작, 웹 검색(BACKLOG E82 「위원장 판정 2026-11-19」 1~6과 「접수 세션이 채운 것」 ⓐ~ⓖ, 「착수 때 확인할 것」 ①~⑧) | opus·medium |
| `e82-apt` | 아파트 이정표(BACKLOG E82 「2026-11-16 구현 뒤 열린 것」 첫 줄, 판정 2026-11-16 6번과 구현 뒤 ⑤) | opus·medium |

- 위원장 판정 2026-12-09(이 계획을 세우며): 아파트 원천은 `e82-apt` 세션이 카카오 키워드 검색(2026-11-16 판정)과 도로명주소 건물 자료(동별 중심점, 2026-12-05 서울 저장소 배치 판정으로 다시 열린 후보)를 같은 표본에서 재고 판정 요청을 올린다. 코디네이터가 위원장에게 묻는다.
- 세션 안의 리뷰어는 `model: fable`·`effort: high`(작성 세션이 opus), 정해진 이식·빌드는 `model: sonnet`·`effort: medium`.
- 위임 판단 근거: 두 갈래는 서버 쪽 소유가 겹치지 않고(`src/lib/vergilius/**` 대 주변 자료 provider), iOS에서는 `OutingModel.swift` 한 파일을 영역으로 나눠 쓴다. 서로 부르는 새 함수가 없다.

## 2. 파일 소유권

| 세션 | 소유 |
|---|---|
| `e82-ask` | `src/lib/vergilius/**`, `src/app/api/vergilius/**`, 웹 개인정보 처리방침(`src/app/[locale]/privacy/**`와 그 문자열 키), Kit `Vergilius.swift`, `ios/Gildongmu/Directions/OutingSheet.swift`, `OutingModel.swift`의 말로 묻기·「물어본 것」·답 줄 영역, 장소 상세를 나들이 위에 겹쳐 여는 배선, `PrivacyInfo.xcprivacy`, spec `2026-11-14-e82-vergilius-v1-design.md`, 새 eval 리포트 |
| `e82-apt` | `src/lib/providers/surroundings.ts`, `src/lib/providers/kakao-local.ts`의 새 아파트 조회 함수, `src/lib/providers/navi-buildings.ts`와 `scripts/*navi-buildings*`(도로명주소가 뽑히면), `src/app/api/places/around/**`, Kit `Outing{Landmark,PassBy,Ahead,Bundle,Nodes}.swift`, `OutingModel.swift`의 주변 자료 받기·이정표·지나침 영역, `docs/research/RESEARCH-2026-11-16-e82-apartment-source.md`, 새 spec |

- 공유 자원: `OutingModel.swift`는 자기 영역만 고친다. 문자열 자원(`messages/*.json`, `ios/i18n/**`, 생성되는 `.xcstrings`)은 자기 키만 더하고 rebase 뒤 생성물을 다시 만든다. `CHANGELOG.md`는 자기 줄만. `docs/BACKLOG.md`·`PROGRESS.md`·`docs/FIELD-TEST.md`는 코디네이터만 고친다. `.claude/rules/*.md`와 `docs/INTEGRATIONS.md`·`docs/PATTERNS.md`는 자기 행·자기 절만.
- 경계 인터페이스: 없다. `e82-ask`가 주변 목록의 가게를 가리킬 때는 지금 앱이 서버에 보내는 주변 목록 형식을 그대로 읽는다. `e82-apt`가 그 형식에 아파트를 더하면 새 필드는 선택 필드로 더하고 기존 필드의 뜻을 바꾸지 않는다.
- 정식판 경계: 나들이는 3.0 정식판에 베타로 나가 있다. 서버 변경은 push 즉시 정식판에 닿으므로, 새 동작은 실험판이 보내는 옵트인 값이나 스위치 뒤에 둔다. 정식판에 닿아야 하는 변경이면 판정 요청을 올린다.
- 실기기: iPhone 설치는 세션이 하지 않고 코디네이터가 마지막에 한 번 한다(실험판·정식판 두 구성).
- 비용·발신: Blob 업로드와 프로덕션 env 변경은 판정 요청으로 코디네이터에 올린 뒤 위원장 승인으로 한다. 유료 실호출(OpenAI·Anthropic·Gemini·Perplexity·카카오)은 게이트에 필요한 만큼만 하고 건수를 보고한다.

## 3. git 절차

main 직접 push다. 절차는 착수 프롬프트의 「공통 규칙」에 적었다(고정 `base` rebase, `comm -23` 대조, 게이트 락). 웹 게이트 기준선 기록은 `~/.claude/parallel-sessions/gildongmu/baseline-1906bd8a9e6a.log`다.

## 4. 웨이브

1. 두 세션을 함께 띄운다. 통합은 먼저 끝난 쪽부터이고, 뒤 세션이 rebase 뒤 문자열 생성물을 다시 만든다.
2. 둘 다 통합되면 코디네이터가 백로그·PROGRESS·FIELD-TEST를 분배하고 iPhone 실험판·정식판 구성을 설치한 뒤 `doc-audit`를 돌린다.

## 5. 착수 프롬프트와 보고 경로

착수 프롬프트 사본은 `~/gildongmu-wt/coordinator-20261209/<이름>.prompt.txt`와 레지스트리 `~/.claude/parallel-sessions/gildongmu/<이름>.prompt.txt`에 있다. 보고는 `~/gildongmu-wt/<이름>-reports/`로 받는다.
