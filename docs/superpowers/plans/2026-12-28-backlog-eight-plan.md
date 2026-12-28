# 백로그 여덟 묶음 구현 계획 (2026-12-28)

요구사항의 정본은 `docs/BACKLOG.md`의 각 항목(A94, A92, A95, E93, B16, A96, B21 ⑨, E94)이다. 이 문서는 작업 단위, 순서, 파일 경계만 정한다.

설계 리뷰 판정: 생략. 여덟 항목 모두 위원장 판정이 끝났거나 iOS에 이미 있는 동작을 옮기는 일이고, 새 저장 형식이나 상태 머신이 없다. 화면 접근성이 바뀌는 작업(1, 4, 5, 7, 9, 10)은 구현 뒤 다른 모델의 접근성 리뷰를 받는다. 나머지는 테스트와 실호출, 실기기로 확인한다.

위임 판정: 작업 1, 2, 3, 5, 8은 고치는 파일이 겹치지 않아 동시에 맡긴다. 4는 1과 2 뒤(같은 `DirectionsView`와 채팅 경로 코드), 6은 5 뒤, 7은 6 뒤(같은 안드로이드 안내 시트와 한소네 한 대), 9는 4 뒤, 10은 7 뒤다.

## 공통 제약

- 자기 worktree와 자기 브랜치에서만 일한다. push, main 병합, 배포, App Store와 Play 업로드는 하지 않는다. 주 세션이 통합한다.
- 다른 서브에이전트를 부르지 않는다.
- 형제 worktree에는 `.claude/rules/*.md`가 자동으로 실리지 않는다. 작업에 적힌 규칙 파일을 먼저 직접 읽고, 항목 끝 화살표가 가리키는 `docs/INTEGRATIONS.md`·`docs/PATTERNS.md`의 같은 제목 절도 고칠 코드에 걸리면 읽는다.
- `docs/BACKLOG.md`, `CHANGELOG.md`, `PROGRESS.md`, `docs/FIELD-TEST.md`, `CLAUDE.md`, `.claude/rules/`는 고치지 않는다. 적을 내용은 보고서에 쓴다(주 세션이 모아 적는다).
- 코드와 테스트를 같은 커밋에 담는다. `git add -A`와 `git add .`를 쓰지 않고 `git commit -- <경로>`로 담는다. 커밋 전에 `python3 ~/.claude/skills/sanitize-for-release/scripts/scan_traces.py <worktree> --added`를 돌린다.
- 커밋 메시지는 한국어이고 끝에 `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`을 붙인다. 작성자 메일은 저장소 설정(`engccer@gmail.com`) 그대로다.
- 저장소는 공개다. 실기기 좌표, 자택 근처 이름, 키 값을 코드, 테스트, 보고서에 적지 않는다.
- 새 사용자 문구가 필요하면 먼저 기존 문자열 자원에서 같은 뜻의 문장을 찾아 쓴다. 없으면 만들지 말고 보고서의 「판정 필요」에 후보를 적는다.
- 고친 곳만 가장 작게 바꾼다. 지나가다 본 다른 결함은 고치지 않고 보고서에 적는다.
- Gradle은 모두 `python3 ~/.claude/skills/parallel-sessions/scripts/gate-lock.py <이름> -- <명령>`으로 돌린다(`android/README.md` §7). Vitest 전체 실행은 `VITEST_MAX_WORKERS=2`로 돌린다. 판정은 출력이 아니라 종료 코드로 한다.
- ODsay 실호출은 하지 않는다(호출 수가 비용이다). 필요하면 저장된 corpus나 fixture를 쓴다.

## Task 1: A94 웹 통지 줄을 10초 뒤에 비운다

규칙: `.claude/rules/screens.md`, 접근성 헌장 §5(`~/.claude/charters/ACCESSIBILITY.md`), 구현 예 `~/.claude/charters/reference/accessibility.md`의 「웹의 보이는 통지 줄은 10초 뒤에 비운다」, 참고 구현 `~/Mac-Projects/dodo-tripbook/web/src/lib/announce.ts`.

대상: `src/components`의 보이는 통지 줄 전부(`NearbyPanelShell`, `SeoulSubwayArrival`, `CarRouteBriefing`, `SeoulMetroFacilities`, `NearbyHub`, `TransitRouteBriefing`, `PlaceSearch`, `ManualLocationPicker`, `StationFacilities`, `chat/MessageBubble`, `DirectionsView`, `PlaceDetail`의 `aria-live` 영역). `sr-only` 통지 자리(`VoiceRecordButton`, `ChatInterface`)는 가상 커서에 닿는지 보고 같은 기준으로 판단한다.

- 줄마다 담는 문장을 두 부류로 먼저 가른다. 지난 일의 통지(「…에 도착했습니다」, 「결과 N건」)는 10초 뒤에 비운다. 지금 상태를 말하는 문장(조회 중, 그 화면에 다른 표시가 없는 실패나 권한 안내처럼 지우면 화면에 아무 정보도 남지 않는 것)은 그 상태가 끝날 때까지 남긴다. 분류표를 보고서에 싣는다.
- 새 통지가 오면 10초를 다시 센다. 같은 문장을 다시 통지해도 스크린 리더가 다시 읽어야 한다(`DirectionsView`의 `seq` 계약 유지). 비우는 동작 자체는 낭독되지 않아야 한다.
- 화면이 사라지면 타이머를 정리한다. 창구는 지금처럼 화면이 소유하고 새 live region을 만들지 않는다.
- 공용 부품은 하나만 만든다(훅 하나, 순수한 타이머 규칙은 `src/lib`). 열 곳이 같은 부품을 쓴다.
- 테스트: 넣고 9.9초에 남아 있음, 10초 뒤 빔, 새 통지가 다시 셈, 상태 문장은 남음. `npm run test:a11y`도 통과한다.

## Task 2: A92 지명이 든 「근처」 검색을 그 지명에서 거리순으로 찾는다

규칙: `.claude/rules/chat.md`, `.claude/rules/integrations.md`, `docs/INTEGRATIONS.md` §장소 검색.

- `search_places`에 다른 좌표 도구와 같은 뜻의 `place` 인자(기준 지명)를 둔다. `sort: "distance"`이고 `place`가 있으면 `resolveCoord`로 푼 좌표에서 거리순으로 찾는다. 못 풀면 `placeNotFound`로 돌리고 기기 위치로 대신하지 않는다. 한국 밖으로 풀리면 이름으로 지목한 장소의 커버리지 안내(`namedPlaceCoverageGate`)를 쓴다.
- 결과에는 실제로 고른 기준 장소(`resolvedPlace`)를 실어 모델이 어긋남을 말할 수 있게 한다. 지명 기준 검색에서는 기기 위치에서 잰 거리와 지명에서 잰 거리가 섞여 읽히지 않게, 어디서 잰 거리인지 모델이 헷갈리지 않는 모양으로 싣는다(`placesToData` 참고).
- `sort` 설명의 「query에는 지명 없이」를 새 인자에 맞춰 고친다. 문구는 가장 짧은 긍정 조건으로 쓴다. `sort: "review"`와 `sort` 없는 검색은 지금과 같다.
- 베르길리우스(`src/lib/vergilius`)도 `search_places`를 쓴다. 새 인자가 그쪽 선언과 지침에 어떻게 닿는지 확인하고, 3.1 이하 앱의 응답과 지침을 지키는 잠금 테스트를 깨지 않는다.
- 카드 렌더 모양은 바꾸지 않는다.
- 실호출 비교: 고치기 전과 뒤에 같은 질문을 `openai`(Terra)와 Gemini 두 모델로 각 3회 부른다. 질문은 「역삼역 근처 호프집 알려줘」(역삼역에서, 길동에서), 「강남역 근처 약국」, 「가까운 약국」, 「길동 맛집」, 「리뷰 많은 강남역 맛집」, 「서울숲 근처 카페」 일곱 가지다. 도구 인자와 결과 앞 다섯 곳을 표로 `docs/evals/2026-12-28-a92-named-place-distance.md`에 남긴다. 유료 모델 호출은 모두 합쳐 100회를 넘기지 않는다.
- 통과 기준: 지명이 든 「근처」 질문은 그 지명에서 가장 가까운 곳이 먼저 나오고, 지명이 없는 질문과 리뷰순 질문의 도구 인자는 고치기 전과 같다.

## Task 3: A95 승차 중 상태 문장에서 「약 N개 정거장.」을 뺀다

규칙: `.claude/rules/guidance.md`, `.claude/rules/i18n.md`, `.claude/rules/android.md`, `.claude/rules/ios-build.md`.

- 자리: iOS `ios/Gildongmu/Directions/TransitGuideModel.swift` `statusLineText`, 웹 `src/hooks/useTransitGuide.ts`, 안드로이드 `android/app/src/main/kotlin/space/dodoplanet/gildongmu/guide/TransitGuideModel.kt`.
- 넘겨 본 구간 화면의 「약 N개 정거장.」(안드로이드 `TransitLegView.kt`, iOS와 웹의 같은 자리)은 그대로 둔다. 그래서 문자열 키 `transitGuide.stationCountAbout`은 지우지 않는다. 쓰는 곳이 한 플랫폼에서 사라졌는지 확인하고, 그러면 그 플랫폼의 표 정리 여부를 보고한다.
- 그 문장을 기대하던 테스트를 새 동작으로 고치고, 남은 정거장을 받지 못한 승차 중 상태에서 정거장 수가 나오지 않는지 확인하는 테스트를 세 플랫폼에 둔다(그 층에 테스트가 있는 곳만).
- 이 문장을 설명하는 낡은 주석(누락 드리프트 언급 등)도 새 동작에 맞춘다.
- iOS는 시뮬레이터 대상으로 빌드하고, 웹 게이트와 안드로이드 게이트를 돌린다.

## Task 4: E93 출발지를 말한 경로 답에 [길찾기에서 열기] 카드를 단다 (작업 1·2 통합 뒤)

규칙: `.claude/rules/chat.md`, `.claude/rules/screens.md`, `.claude/rules/i18n.md`, `.claude/rules/ios-build.md`, spec `2026-11-14-e83-chat-route-start-design.md`·`2026-11-14-e88-chat-tool-gaps-design.md`.

- 지금 위치에서 100m 밖의 출발지를 말한 세 경로 도구(도보, 자동차, 대중교통)의 답에 [안내 시작] 없이 「길찾기에서 열기」 버튼 하나만 있는 카드를 낸다. 경로를 찾은 때에만 낸다.
- **위원장 판정(2026-12-28)**: 카드에 출발지 이름을 보이지 않는다. 버튼 하나만 둔다.
- 버튼을 누르면 길찾기 화면에 출발지, 도착지, 경유지를 모두 채워 조회한다.
- 이미 출시된 앱(2.x~3.3)은 `route-start`를 신고하지만 이 카드를 모른다. 옛 앱에 새 모양을 보내면 [안내 시작]이 잘못 서거나 디코딩이 깨질 수 있다. 옛 앱의 응답이 바이트까지 그대로이게 새 능력 신고 값을 따로 두고, 신고한 클라이언트에만 싣는다. 이 판단이 코드와 맞지 않으면 구현 전에 보고한다.
- 모델에게 주는 `guideStart` 안내(「안내 시작 버튼이 없습니다」)는 카드가 있을 때의 사실에 맞춘다.
- 카드용 ODsay 추가 조회는 하지 않는다. 버튼을 누르면 길찾기 화면이 조회한다.
- 웹 `RouteStartCard`·`route-start-groups.ts`·`PlaceSearch`·`DirectionsView`, iOS `RouteStartChatCardView`·Kit `routeStartCardGroups`·`DirectionsPrefill`을 함께 고치고 공유 fixture를 넓힌다. 한 답에 말한 출발지가 다른 경로가 섞일 때의 묶기를 정하고 테스트한다.
- 안드로이드는 `route-start`를 신고하지 않으므로 화면을 만들지 않는다. Kit 파일이 바뀌면 `android/kit/mirrors`와 `:kit` 모델 디코딩을 확인한다.
- 실호출: 말한 출발지 질문을 두 모델로 각 2회. 대중교통 질문은 ODsay 호출이 드니 모두 합쳐 4회까지다.

## Task 5: B16 안드로이드 안내 시트에 「경로 새로고침」과 「지금 여기는 어디?」

규칙: `.claude/rules/android.md`, `.claude/rules/guidance.md`, `android/README.md`, spec `2026-10-27-e75-guide-sheet-refresh-design.md`·`2026-10-19-e74-guide-title-actions-design.md`, 스킬 `~/.claude/skills/hansone-control/SKILL.md`.

- iOS 정식판의 지금 코드를 기준으로 옮긴다(spec 뒤에 바뀐 것이 있으면 코드가 이긴다). 대상은 도보와 자동차 안내 시트다. 대중교통 시트에는 넣지 않는다.
- 「경로 새로고침」: 제목 줄에 두고, 노출 조건, 접수 문장, 조회 중 재누름, 채택과 실패의 통지와 착지, 자동 재조회 예산과의 관계를 iOS와 맞춘다. 종전 「경로 다시 조회」 버튼은 iOS처럼 없앤다.
- 「지금 여기는 어디?」: 주변 확인의 기준을 목적지가 아니라 지금 위치로 하고, 「진행 상황」과의 관계를 iOS와 맞춘다. 위치 조회는 새로 받는다.
- 제목 행 동작(장소 상세, 목적지 바꾸기, 전화 걸기)은 이미 제목 메뉴에, 경유지 동작은 보이는 버튼으로 있다. 다시 만들지 않는다.
- 착지는 `a11y/Landing.kt`와 `SheetLandingAssign.kt`만 쓴다.
- 한소네 7(연결돼 있음)에 `debug`를 설치해 확인한다: 제목 줄 버튼 도달, 새로고침 뒤 통지와 커서, 「지금 여기는 어디?」 결과 착지. 한소네가 터미널 모드면 시험을 멈추고 보고한다. 끝나면 안내를 종료하고 홈으로 돌려놓는다.

## Task 6: A96 홈에서 돌아왔을 때 점자 줄에 상태 문장이 나오게 한다 (작업 5와 같은 worktree, 뒤)

- 백로그의 추정(역 상세 복귀와 같은 원인)을 먼저 한소네에서 잰다: 홈에서 돌아올 때 창 이름이 나오는 시각, 착지 시각, 복귀 문장이 있을 때와 없을 때.
- 잰 값으로 고칠 방법을 정한다. `SHEET_REOPEN_SETTLE_MS`의 기다림을 쓰면 되는지, 더 짧은 기다림으로 되는지 비교하고 근거를 보고서에 남긴다.
- 통과 기준: 복귀 문장이 없는 회차 5회 가운데 5회 점자 줄에 상태 문장이 나온다. 복귀 문장을 말한 회차와 역 상세 복귀는 지금처럼 동작한다. 사용자가 그 사이 커서를 옮겼으면 되돌리지 않는다.

## Task 7: B21 ⑨ 안드로이드 화면 이름 링크 (작업 5와 같은 worktree, 6 뒤)

규칙: `.claude/rules/android.md`, `.claude/rules/chat.md`, spec `2026-10-17-e72-visible-row-actions-design.md`·`2026-09-18-briefing-station-entry-design.md`.

- 경로 브리핑의 역 이름, 채팅 답과 한눈에 보기 문장 속의 이름을 화면에서 눌러 여는 길을 만든다. iOS 정식판의 지금 동작이 기준이다.
- Kit `InlineTargetSpans.swift`를 `:kit`으로 옮기고 등록부 `android/kit/mirrors/core.json`의 `pending`을 푼다. 공유 fixture나 같은 표본의 테스트를 함께 옮긴다.
- 한 줄은 하나의 접근성 객체로 남는다. 링크 때문에 줄이 조각나지 않아야 하고, 이미 있는 작업 메뉴의 동작은 그대로 쓴다. 링크와 작업 메뉴가 같은 것을 두 번 들려주지 않게 한다.
- 한소네에서 줄 낭독이 그대로인지, 링크가 줄을 나누지 않는지, 작업 메뉴와 엔터가 어떻게 동작하는지, 열었다 돌아왔을 때 커서 자리를 확인한다.

## Task 8: E94 서버 자료의 영어

규칙: `.claude/rules/integrations.md`, `.claude/rules/i18n.md`, `docs/INTEGRATIONS.md`의 해당 절. 배경은 `docs/BACKLOG.md` E94의 「밋업 뒤로 남긴 것」이다.

이미 쓰는 낱말과 공식 영문 표기로 고칠 수 있는 것만 고친다. 새 영어 낱말이나 표기 선택이 필요한 것은 후보와 근거를 보고서의 「판정 필요」에 적는다.

1. 지하철 도착 줄: 8호선 도착 코드 불일치, 역 이름 자료에 없는 역과 표기, 「전전역 출발」, 「한대앞」 영문 오타(「Hangyang」), 소문자 「hyochang park」, 노선 없이 물은 「증산역」. GTX-A는 위원장 판정으로 그대로 둔다. 역 이름 자료(seed)는 다시 만들지 않는다(좌표 11건이 어긋나 스크립트가 멈춘다). 이름 교정은 생성 스크립트의 교정 표와 seed 값을 함께 고쳐 다음 생성에서도 남게 한다.
2. 역 시설 줄: 다른 이름이나 옛 이름 때문에 역을 못 찾는 방향 값(「총신대입구 방면」과 Isu, 옛 이름 「뚝섬유원지」 등).
3. 무장애 관광지와 아이 놀 곳 줄의 영문 주소: 서버가 싣지 않는다. 검색 결과가 `englishAddress`를 싣는 방식과 같은 원천으로 영어 요청에만 더한다. 외부 호출 수가 줄마다 늘면 구현하지 말고 숫자를 보고한다.
4. 한국어 자동차 경로에서 Tmap이 실패해 카카오로 넘어간 구간 줄 끝의 거리(「…좌회전, 905m」). 영어 줄에서 이미 고친 문제와 같은 뜻의 문제인지 확인하고, Tmap 기본 경로와 같은 모양으로 맞춘다.
5. Kit `StationService.swift` 머리의 낡은 주석.

고치기 전과 뒤에 영문이 빠진 줄 수를 저장된 원자료로 세어 보고한다. 한국어 요청의 응답은 바이트까지 그대로여야 한다(4번 제외). 서울 실시간 지하철 키는 하루 1,000회를 운영과 함께 쓰므로 실호출은 100회까지다.

## Task 9: E94 웹 화면 (작업 4 통합 뒤)

- 역 정보 `StationMeta.tsx`의 조용한 실패를 「없음」과 갈라 보인다. iOS 역 상세가 실패한 구역을 제목과 실패 문장으로 남기는 방식과 기존 문구를 쓴다.
- 머리글 「길동무」 링크의 터치 영역을 44px 이상으로 만든다.
- 웹 실시간 안내가 영어 화면에서 목적지와 경유지 이름을 한글로 읽는 것을 iOS와 같은 규칙(영문 원천, 없으면 서버 로마자)으로 고친다.

## Task 10: E94 안드로이드 화면 (작업 7 통합 뒤)

- 역 상세: 조회에 실패한 구역을 제목과 실패 문장으로 남기고 「새로고침」으로 다시 받는다(`StationLines.kt` `loadStationSections`). iOS `ux31-station`의 동작이 기준이다.
- 영어 화면의 검색 결과 줄과 길찾기 장소 검색 줄이 `englishAddress`를 보인다(`search/SearchRows.kt`, `directions/EndpointSearchContent.kt`). 없으면 한국어 주소다.
- 복합 경로의 마지막 자동차 단계가 목적지 영문 이름을 넘긴다(iOS와 같게).
- `android/kit/mirrors/core.json`의 `Directions.swift` 항목에 「도보 15분 이하면 도보를 맨 앞에」가 지금 iOS 전용임을 적는다.
- 한소네에서 역 상세의 실패 구역과 새로고침 뒤 커서를 확인한다.

## 주 세션이 할 일

- 작업마다 diff를 읽고, 요구사항 대조와 게이트를 거쳐 main에 통합하고 push한다. 접근성이 바뀐 작업은 리뷰를 거친다.
- iOS가 바뀐 뒤 iPhone에 정식판과 실험판을 설치한다.
- `e97-web`에 main을 합쳐 웹 실험 브랜치가 뒤처지지 않게 한다.
- E94의 「판정 필요」를 모아 위원장께 한 건씩 묻는다.
- 문서를 분배한다(CHANGELOG, BACKLOG, FIELD-TEST, PROGRESS, 규칙과 PATTERNS·INTEGRATIONS).
