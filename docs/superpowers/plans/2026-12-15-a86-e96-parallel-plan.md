# A86 기기 음성 무음과 E96 음성유도기: 코디네이터 계획 (2026-12-15)

> 종료(2026-12-15): 세 세션 모두 main에 통합했다. `e96-voiceguide` `721b7b84`, `a87-timetable` `1f7ba88d`, `a86-tts` `48d34e3b`. 결과와 남은 것은 `docs/BACKLOG.md`의 A86·A87·A88·E96에 있다.

위원장 지시(2026-12-15): A86(앱을 뒤에 두었다 돌아오면 기기 음성이 나지 않는다)은 할 수 있으면 실측하고 고친다. 길 안내 중에도 아주 가끔 음성이 죽은 적이 몇 번 있었다고 한다(같은 원인인지는 모른다). 같은 날 올린 E96(지하철역 음성유도기)도 함께 진행한다. 이 세션이 코디네이터와 판정을 맡고 작업은 병렬 세션으로 한다. 코디네이터는 `길동무 채팅 '듣기' 재생 지연 [9abbfc]`, 관측 기준 SHA는 `6433e4fc`다.

## 1. 마일스톤, 판정, 모델 배정

| 세션 | 항목 | 모델·노력 |
|---|---|---|
| `a86-tts` | BACKLOG A86 전부: 끝 신호 실측, 안내 음성으로 번지는지 실측, 수정 갈래 판정, 구현, 실기기 검증 | opus·medium |
| `e96-voiceguide` | BACKLOG E96 할 일 ①②와 ③의 판정 자료: 음성유도기 묶음이 앱 어디에서 보이는지 확인, 음성유도기 작동 방식과 휴대전화 연결(블루투스) 가능성 조사, 유지·노출·폐기 판정 요청 | opus·medium |
| `a87-timetable` | BACKLOG A87 전부(2026-12-15 추가. `e96-voiceguide`가 화면 확인 중 찾았고 위원장이 세 번째 세션으로 착수를 지시했다): 같은 이름의 역이 다른 도시에 있을 때 첫차·막차에 그 도시 열차가 섞이는 것 | opus·medium |

- 코디네이터 설계 판정(제품 판단 아님):
  1. A86의 수정 갈래(ⓐ 시작 신호 감시 뒤 재시도, ⓑ 전경 복귀 때 합성기 교체, 또는 실측이 가리키는 다른 안)는 `a86-tts`가 실측으로 고른다. 실측으로 갈리지 않으면 codex 적대적 설계 리뷰 1회로 가른다. 사용자가 듣는 문장이나 동작이 달라지는 선택(예: 놓친 안내를 뒤늦게 다시 말할지)이 나오면 판정 요청으로 올린다.
  2. 위원장이 말한 「길 안내 중 음성이 죽는 경우」는 A86과 같은 원인이라고 전제하지 않는다. `a86-tts`가 안내 경로(`speakGuidance`)에서 같은 조건을 재현해 보고, 같은지 다른지 못 가렸는지를 갈라 보고한다.
  3. E96은 이번 웨이브에서 조사, 화면 확인, 판정 자료까지 한다. 공개된 블루투스 규격이 확인되고 실험판 계측기(E20 음향신호기 진단)에 음성유도기 검색을 더하는 일이 작으면 실험판 구성에만 더한다. 정식판 화면과 서버 응답은 판정 전에는 바꾸지 않는다. 음성유도기를 작동시키는 UI는 이번 범위가 아니다(BACKLOG E96 「다음 단계」).
  4. A87의 갈래는 둘을 함께 한다(위원장은 착수만 지시했고 갈래는 고르지 않았다. 코디네이터 기본값이고 위원장에게 알렸다): 요청에 역의 위치가 오면 그 도시의 역만 남기고, 위치가 오지 않으면(옛 앱) 서울 밖 줄의 노선 이름에 도시를 붙여 구별한다. 붙는 이름의 문안은 `a87-timetable`이 판정 요청으로 올린다.
- 세션 안의 리뷰어는 `model: fable`·`effort: high`(작성 세션이 opus), 정해진 이식·빌드·탐색은 `model: sonnet`·`effort: medium`.
- 위임 판단 근거: 두 항목은 소유 파일이 겹치지 않고(기기 음성 합성기 대 역 시설·음향신호기 계측기) 서로 부르는 함수가 없다. 위원장이 병렬 세션을 지시했다.
- 이번 웨이브 밖: App Store 새 버전 제출(A86 수정이 정식판 사용자에게 닿으려면 필요하다. 통합 뒤 별도 판정), 음성유도기 조작 UI.

## 2. 파일 소유권

| 세션 | 소유 |
|---|---|
| `a86-tts` | `ios/Gildongmu/Chat/TtsPlayer.swift`, `ios/Gildongmu/Directions/GuideSpeechOutput.swift`, Kit `DeviceSpeechQueue.swift`와 그 테스트, 기기 음성 진단용 새 파일(실험판 전용), 새 spec(필요하면), `docs/PATTERNS.md`·`.claude/rules/*.md`의 자기 절 |
| `e96-voiceguide` | `docs/research/RESEARCH-2026-12-15-voice-guide-device.md`(새 파일)와 `docs/research/refs/`의 새 사본, `ios/Gildongmu/Nearby/AudioSignal{Controller,Diag,ProbeSection}.swift`, Kit `AudioSignalProtocol.swift`와 그 테스트(실험판 계측기 보강을 할 때만) |
| `a87-timetable` | `src/lib/providers/tago-subway.ts`, `src/lib/station-match.ts`, `src/app/api/station/timetable/**`, `src/components/StationTimetable.tsx`, 첫차·막차를 답하는 채팅 도구와 CLI `station` 명령의 해당 부분, Kit `StationService.swift`의 첫차·막차 조회와 그 호출부(`ios/Gildongmu/StationSections.swift`에서는 첫차·막차 조회에 위치를 넘기는 줄만), 안드로이드 `:kit`의 같은 조회, 그 테스트들 |

- 읽기만 하는 곳: `e96-voiceguide`에게 `src/lib/voice-guides.ts`, `src/lib/providers/seoul-metro-facilities.ts`, `src/components/SeoulMetroFacilities.tsx`, `ios/Gildongmu/StationSections.swift`는 확인 대상이고 판정 전에는 고치지 않는다.
- 공유 자원: `docs/BACKLOG.md`, `PROGRESS.md`, `docs/FIELD-TEST.md`는 코디네이터만 고친다(세션은 넣을 문장을 완료 보고에 적는다). `CHANGELOG.md`는 자기 줄만. 문자열 자원(`messages/*.json`, `ios/i18n/**`, 생성되는 `.xcstrings`)은 자기 키만 더하고 rebase 뒤 생성물을 다시 만든다. `CLAUDE.md`는 고치지 않고 반영 요청으로 올린다.
- 경계 인터페이스: 없다.
- 실기기(iPhone 13 Pro): `a86-tts`만 쓴다. `e96-voiceguide`는 웹과 시뮬레이터로 확인하고 실기기에 설치하지 않는다. 위원장이 기기에서 해 줘야 하는 조작은 `a86-tts`가 `device-request-<시각>.md`에 쉬운 말로 한 번에 모아 적고, 코디네이터가 위원장에게 전한다.
- 무거운 게이트(`swift test`, `xcodebuild`, `test:run`, `tsc`, `build`)는 `gate-lock.py`로 감싼다. 두 세션 모두 Xcode 빌드를 쓸 수 있어 겹치지 않게 한다.
- 정식판 경계: `a86-tts`의 수정은 정식판 코드(채팅 [듣기], 안내 기기 음성)다. 진단 계측은 실험판 구성에만 넣는다. 서버 변경은 없다.
- 공개 저장소 규율: 기기 시스템 기록(다른 앱 정보가 들어 있다)과 실기기 계측 로그는 커밋하지 않는다. 보고에는 필요한 줄만 옮긴다.

## 3. git 절차

main 직접 push다. 절차는 착수 프롬프트의 「공통 규칙」에 적었다(고정 `base` rebase, `comm -23` 대조, 게이트 락). Kit 게이트 기준선 기록은 `~/.claude/parallel-sessions/gildongmu/baseline-6433e4fc*.log`(코디네이터 계획 커밋 뒤의 SHA로 남으면 그 이름)다.

## 4. 웨이브

1. 두 세션을 함께 띄운다. 통합은 먼저 끝난 쪽부터다. `a87-timetable`은 2026-12-15 03시쯤 뒤따라 띄웠다(기준 SHA는 이 줄을 넣은 커밋).
2. `a86-tts`는 실측 결과와 고른 갈래를 통합 전에 보고한다. 수정 뒤 실기기에서 같은 재현 절차로 소리가 나는지 확인하고, 통합 뒤 실험판·정식판 두 구성을 기기에 설치한다.
3. `e96-voiceguide`의 판정 요청은 코디네이터가 위원장에게 하나씩 묻는다. 판정이 코드 변경을 부르면 새 세션으로 띄운다.
4. 둘 다 통합되면 코디네이터가 BACKLOG·PROGRESS·FIELD-TEST를 분배하고 `doc-audit`를 돌린다.

## 5. 착수 프롬프트와 보고 경로

착수 프롬프트 사본은 `~/gildongmu-wt/coordinator-20261215/<이름>.prompt.txt`와 레지스트리 `~/.claude/parallel-sessions/gildongmu/<이름>.prompt.txt`에 둔다. 보고는 `~/gildongmu-wt/<이름>-reports/`로 받는다.
