# E94 영어 지원 개선: 코디네이터 계획 (2026-12-02)

> **종료 상태(2026-12-02)**: 첫째·둘째 웨이브의 여섯 세션이 모두 main에 통합됐다(`e94-en` `e3d104c5`, `e94-via` `836cc55d`, `e94-car` `76c638dd`, `e94-web` `7d63c466`, `e94-data` `ea2c18b3`, `e94-copy` `31210edb`). 창과 worktree는 정리했다. 남은 일과 추가 판정은 `docs/BACKLOG.md` E94가 정본이다. 위원장이 영어에 남은 문제를 3.1에 전부 넣기로 해 연 셋째 웨이브(9절)도 같은 날 모두 통합됐다(`e94c-guide` `482aef77`, `e94c-data` `996dd313`, `e94c-web` `59a27eb0`, `e94c-chat` `0231b141`). 다음은 doc-audit과 3.1 릴리스 세션이다.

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

## 6. 첫째 웨이브 결과와 판정 (2026-12-02)

- `e94-en` 통합: main `e3d104c5`(문구 48문장과 용어 12줄, 용어표는 `docs/PATTERNS.md` 「영어 문구는 용어표를 따른다」). iPhone이 연결돼 있지 않아 실기기 설치는 하지 않았다.
- 위원장 판정 일곱 건은 `docs/BACKLOG.md` E94에 고르지 않은 안과 함께 적었다. 버전 번호는 관례대로 **3.1**이다.

## 7. 둘째 웨이브

| 세션 | 과제 | 모델·노력 |
|---|---|---|
| `e94-copy` | 첫 실행 공지를 3.0 내용으로 새로 쓰기(여섯 언어, 기존 사용자에게도 한 번 더), 소개 화면 FAQ와 공지에 한국어 전용 기능 고지, App Store 설명 한국어·영어 초안 | opus·medium |
| `e94-via` | 도보 실시간 안내 중 경유지를 한국어가 아닌 언어에 열기 | opus·medium |
| `e94-data` | 영어 화면에 한국어로 남는 닫힌 집합 자료의 번역표(지하철 시설 이름과 화장실 종류, 버스 종류, 문화 행사의 분류와 자치구) | opus·medium |
| `e94-car` | 자동차 경로의 영어 구간 문장 | opus·medium |

위임 근거: 네 과제의 진입점이 서로 다르다(문구 원천과 공지 화면, 안내 세션의 경유지 조건, 장소·역 자료 provider, 자동차 경로 provider). 3.1 제출과 doc-audit은 네 세션이 통합된 뒤 셋째 웨이브에서 새 세션으로 띄운다.

**파일 소유권**

| 소유 | 파일 |
|---|---|
| `e94-copy` | `ios/i18n/ios-extra/*.json`의 `ios.releaseNotice.*`, `android/i18n/android-extra/*.json`의 공지 키, `messages/*.json`의 `about.faq*`, `ios/Gildongmu/ReleaseNoticeSheet.swift`, 안드로이드 `guide/ui/ReleaseNoticeSheet.kt`, 새 문서 `docs/appstore/3.1-store-description.md`, 관련 테스트 |
| `e94-via` | `ios/Gildongmu/Directions/GuideSessionCoordinator.swift`·`BeaconTrackingSheet.swift`, `ios/Gildongmu/PlaceDetailView.swift`의 경유지 버튼 조건, 웹과 안드로이드의 같은 조건, 경유 도보 경로의 언어 분기, `docs/FIELD-TEST.md`의 새 행, 관련 테스트 |
| `e94-data` | 보고서 3.2의 닫힌 집합을 내는 서버 provider와 번역표(`src/lib/**`), 그 값을 그리는 화면 코드(iOS·웹·안드로이드), 번역표 문서 절, 관련 테스트 |
| `e94-car` | `src/lib/providers/ncp-directions.ts`와 테스트, 필요하면 `src/app/api/route/car/route.ts` |
| 코디네이터 | 이 계획 문서와 `docs/BACKLOG.md`의 E94 항목. 세션은 E94 항목을 고치지 않고 남은 일을 통합 보고에 적는다 |

공용 파일 규약: 문구 원천은 자기 키만 고친다. 생성물(`Localizable.xcstrings`, 안드로이드 `strings.xml`, `:kit` 카탈로그, `arg-order.json`)은 rebase 뒤 저장소 스크립트로 다시 만든다. `CHANGELOG.md`에는 자기 줄만 더한다. `.claude/rules/*`와 `docs/PATTERNS.md`·`docs/INTEGRATIONS.md`는 자기 절만 고친다. 버전과 빌드 번호는 올리지 않는다(릴리스 세션 몫).

**경계 인터페이스**

- `e94-copy`가 적는 한국어 전용 기능 목록은 「도보 안내 중 경유지가 열린다」를 전제로 한다(경유지는 목록에 넣지 않는다). 영어 실보행에서 경유지가 3.1에서 빠지면 릴리스 세션이 목록을 고친다.
- `e94-data`와 `e94-car`가 서버 응답을 바꿀 때는 기존 문자열과 `CarRouteBriefing` 꼴을 그대로 두고 필드를 더하는 방식만 쓴다(출시된 iOS 3.0이 같은 서버를 쓴다).

**문안과 낱말 확인**: `e94-copy`의 문안(`wording-draft.txt`)과 `e94-data`의 번역 낱말(`terms-draft.csv`), `e94-car`의 예문(`judgment-*.md`)은 코디네이터가 위원장에게 Windows 컴퓨터에서 열어 확인받고 확정 파일을 보고 디렉터리에 둔다.

착수 프롬프트는 `~/gildongmu-wt/<세션>-reports/prompt.md`, 보고 디렉터리는 `~/gildongmu-wt/<세션>-reports/`다.

## 8. 둘째 웨이브 추가: `e94-web` (2026-12-02 위원장 지시)

밋업에서 웹앱도 시연할 수 있어, 미뤘던 3.15(웹앱 설치 정보가 한국어로 고정)와 웹에서만 드러나는 영어 문제를 이 웨이브에서 함께 고친다. 진단은 iOS 3.0을 중심으로 봤고 웹은 공용 문구까지만 봤으므로, 이 세션이 영어 웹 화면을 실제 브라우저로 과업 경로를 따라가며 먼저 점검한다.

| 세션 | 과제 | 모델·노력 |
|---|---|---|
| `e94-web` | 언어별 웹앱 설치 정보(3.15), 영어 웹 화면 점검과 거기서 나온 웹 전용 문제 수정 | opus·medium |

소유: `src/app/manifest.ts`와 설치 정보를 언어별로 내는 데 필요한 `src/app/**` 파일, 웹에서만 쓰는 화면 코드와 문구 키 가운데 다른 세션의 소유가 아닌 것, 새 점검 기록 `docs/ux-audits/2026-12-02-lang-english-web.md`, 관련 테스트. 다른 세션 소유(경유지 조건, 3.2 자료를 그리는 화면, `about.faq*`, 자동차 경로 문장)에 걸리는 문제는 고치지 않고 통합 보고에 적는다.

## 9. 셋째 웨이브 (2026-12-02 위원장 판정: 영어에 남은 문제를 3.1에 전부 넣는다)

고르지 않은 안: 새 문장 없이 고칠 수 있는 것만 고친다, 지금 상태로 제출한다. 대상은 `docs/BACKLOG.md` E94 「영어에 남은 문제」의 전부다.

| 세션 | 과제 | 모델·노력 |
|---|---|---|
| `e94c-guide` | 채팅 카드와 나들이에서 넘어온 경유지의 영문 이름, 안드로이드 도보 안내의 목적지 영문 이름, iOS 출발 전 브리핑의 경유지 도착 줄 이름, 자동차 구간 줄의 거리 꼬리 | opus·medium |
| `e94c-data` | 둘러보기의 노선 이름 영문(W8), 영문 관광공사 장소의 주소 중복(W7), 한눈에 보기에서 연 문화행사의 자치구, 시설 층 표기, CLI 텍스트 출력의 번역표 적용, 네이버 이름의 대괄호 표기 | opus·medium |
| `e94c-web` | 없는 주소 화면과 오류 화면(W9, 여섯 언어 새 문장), 탭 제목과 Open Graph(W10), 보행 인프라 항목의 소문자 방위(W12), 스페인어·프랑스어·이탈리아어 패널 머리줄 | opus·medium |
| `e94c-chat` | 채팅 답의 요금 표기(W11, 지시문과 실호출 평가), 채팅 도구 결과의 번역표 적용 | opus·medium |

위임 근거: 진입점이 넷으로 갈린다(안내 세션과 경로 화면, 서버 자료 provider, 웹 껍데기, 채팅 지시문과 도구).

**파일 소유권**

| 소유 | 파일 |
|---|---|
| `e94c-guide` | `ios/Gildongmu/Directions/**`, 채팅 카드와 나들이가 경유지를 넘기는 코드, Kit과 `:kit`의 안내·경유지 모델, 안드로이드 `guide/**`, 자동차 구간 줄을 그리는 웹·iOS·안드로이드 화면 코드, `docs/FIELD-TEST.md`의 해당 행 |
| `e94c-data` | `src/lib/providers/**`(채팅 전용 제외), `src/lib/data-terms-en.ts`, 한눈에 보기와 역 정보의 서버 라우트, 그 값을 그리는 화면 줄(웹·iOS·안드로이드), Kit과 `:kit`의 해당 모델 필드, `packages/cli`·`packages/mcp` |
| `e94c-web` | `src/app/**`의 껍데기(없는 주소, 오류, 메타데이터), 보행 인프라 항목 줄과 패널 머리줄의 문구 키와 조립 코드 |
| `e94c-chat` | `src/lib/chat/**`, `src/lib/gemini/**`, 채팅 모델 호출과 도구 결과 조립, 채팅 평가 하네스와 `docs/evals/` |
| 코디네이터 | 이 계획 문서와 `docs/BACKLOG.md`의 E94 항목 |

공용 파일 규약과 경계 인터페이스는 7절과 같다. `e94c-chat`은 `data-terms-en.ts`를 읽기만 하고, 표에 낱말이 더 필요하면 `e94c-data`에 요청한다. 서버 응답은 기존 값을 그대로 두고 필드를 더하는 방식만 쓴다. 새로 쓰는 문장(없는 주소 화면, 오류 화면, 자동차 구간 줄)은 코디네이터가 위원장에게 확인받는다.

## 10. 넷째 웨이브 (2026-12-02 밤, 실기기 미러링 점검에서 나온 여섯 건)

iPhone 13 Pro에 main `9ecdcffa`를 설치하고 실험판을 영어로 둔 채 미러링으로 본 결과다(점검 기록 `~/gildongmu-wt/e94-en-reports/mirroring-check-202612022300.md`, 시뮬레이터 측정 `title-menu-sim-check.md`). 위원장 판정: 여섯 건 모두 3.1에 넣는다(고르지 않은 안: 작은 것 넷만, 설정 메뉴만).

| 번호 | 문제 | 세션 |
|---|---|---|
| 1 | 한국어가 아닌 화면에서 위쪽 막대 가운데 「Gildongmu」 메뉴(설정으로 가는 유일한 길)가 사라진다. 영어는 실기기와 글자 크기 한 단계 위부터, 프랑스어·이탈리아어·스페인어는 기본 글자 크기에서도 | `e94d-app` |
| 2 | 경유지를 넣으면 영어 자동차 구간 줄이 한국어다(서버가 경유지가 있으면 영어 경로를 쓰지 않는다) | `e94d-srv` |
| 3 | 내 주변 버스 도착 줄의 도착 문구가 한국어다(「곧 도착」, 「15분후[8번째 전]」, 「운행종료」, 「[막차]」) | `e94d-app` |
| 4 | 도보 안내 화면 제목 줄의 목적지가 한글이다(「Walking guidance, 서울특별시청」) | `e94d-app` |
| 5 | 역 실시간 도착 줄은 「Line 6 Down」, 시간표는 「Line 6 Downbound」다 | `e94d-srv` |
| 6 | iOS 대중교통 구간 줄이 소문자로 시작한다(「bus 370, board at …」) | `e94d-app` |

1번 판정: 한국어가 아닌 다섯 언어에서 왼쪽 버튼 이름을 줄인다(「Stroll (beta)」처럼 「시작」 낱말을 뺀다). 한국어 화면은 그대로 둔다. 고르지 않은 안: 설정을 오른쪽 메뉴로 옮긴다(한국어 화면도 바뀌고 새로고침이 두 번 누르기가 된다), 둘 다 한다. 시뮬레이터 측정으로 한국어는 가장 큰 글자에서도 메뉴가 남았다.

| 세션 | 모델·노력 |
|---|---|
| `e94d-app` | opus·medium |
| `e94d-srv` | opus·medium |

위임 근거: 진입점이 둘로 갈린다(앱 화면과 문구 원천, 서버의 자동차 경로와 지하철 도착 영문 표).

**파일 소유권**

| 소유 | 파일 |
|---|---|
| `e94d-app` | `ios/**`, `messages/*.json`, `ios/i18n/**`, 생성물(`Localizable.xcstrings`, 안드로이드 `strings.xml`, `arg-order.json`), 버스 도착 문구를 만드는 서버·웹·Kit·`:kit` 코드, 대중교통 구간 줄을 그리는 화면 코드, `docs/FIELD-TEST.md`의 해당 행 |
| `e94d-srv` | `src/app/api/route/car/route.ts`, `src/lib/providers/ncp-directions.ts`, `src/lib/subway-arrival-en.ts`와 그 값을 읽는 미러, 관련 테스트와 `docs/INTEGRATIONS.md`의 해당 절 |
| 코디네이터 | 이 계획 문서와 `docs/BACKLOG.md`의 E94 항목 |

공용 파일 규약은 7절과 같다. 서버 응답은 꼴을 바꾸지 않는다(출시된 iOS 3.0이 같은 서버를 쓴다). 버전과 빌드 번호는 올리지 않는다(릴리스 세션 `rel-31` 몫). 새로 쓰는 문장(버스 도착 문구의 영어, 줄인 버튼 이름 다섯)은 코디네이터가 위원장에게 확인받는다.

통합 뒤: `e94d-app`이 정식판과 실험판을 iPhone에 다시 설치하고, 코디네이터가 미러링으로 여섯 건을 다시 본다. 그 뒤가 위원장의 영어 실보행과 `rel-31`의 「빌드 진행」이다.

**1번 재판정과 후속(2026-12-03 새벽)**: 줄인 이름만으로는 이탈리아어가 기본 글자 크기에서, 프랑스어·스페인어·일본어가 큰 글자에서 메뉴를 잃었다. 위원장 판정: 이름을 줄이고, 그래도 자리가 모자라면 왼쪽 버튼 글자를 화면에서만 자른다(VoiceOver는 전체 이름). 고르지 않은 안: 이름만 더 줄인다, 설정을 오른쪽 메뉴로 옮긴다. `e94d-app`이 `63880ddc`로 통합한 뒤 다른 모델의 리뷰가 다시 재지 못하고 굳는 길과 한국어가 잘릴 수 있는 길을 찾아, 세션 `e94e-title`(opus·medium, 소유: `ios/Gildongmu/TitleMenu.swift`와 가드 테스트, `docs/PATTERNS.md`의 해당 절)이 고쳤다(`cb44a751`, `e7f6478f`, `b82c02d0`). `e94d-srv`에는 채팅의 영어 자동차 길찾기 경유지(`src/lib/chat/router.ts`의 `get_car_route` 분기)를 한 번 더 맡겼다(`c2d704ad`).

**종료 상태**: 여섯 건 모두 main `b82c02d0`에 들어갔다. 통합 SHA와 확정 문장, 남은 실기기 확인은 `docs/BACKLOG.md` E94 항목에 있다.
