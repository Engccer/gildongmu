# B31 안드로이드 대중교통 안내의 E95 다섯 건 배선

- 근거: `docs/BACKLOG.md` B31, E95 판정 두 묶음(2026-12-04, 2026-12-05). 정본 설계는 `2026-12-05-e95-transit-progress-design.md`(①~④)와 `2026-12-05-e95-approach-crossing-design.md`(⑤), 정본 구현은 iOS(main `60c7a8c1`까지).
- 설계 리뷰 판별: 별도 설계 리뷰는 하지 않는다. 새 판정 계층이 없다(판정 함수는 `:kit`에 이미 있고 공유 fixture로 잠겨 있다). ⑤의 안전 문장은 문안·술어·전경 전용 규칙이 iOS·웹 설계 리뷰를 이미 거쳤고, 여기서는 그 규칙을 안드로이드 통지 창구에 옮긴다. push 전 통합 리뷰와 접근성 감사 한 번으로 갈음한다.
- 게이트: 위원장 판정(2026-12-05) 「정식판·웹에 바로」. 실험판 게이트 없이 정식판 구성에 들어간다. 앱 배포 구성은 바꾸지 않는다.
- 문구: 새 문자열은 없다. 변환기로 이미 들어온 iOS와 같은 키만 쓴다(`transitGuide.remaining*`·`briefingPast`·`briefingCurrent`·`callStation*`, `route.transit.quickBoard*`, `guide.finalApproachSignalCrossing`).

## ① 탈 칸 문장

iOS와 같은 세 자리에 대기 문맥 뒤로 `quickBoardText`를 잇는다: 첫 시작 통지(지금 탄 열차에서 시작하면 대기 문맥과 함께 뺀다), 환승 도보 뒤 재개 통지(`startLeg > 0`), 경로 변경 시작 통지, 대기 국면 상태 문장. 대기 목록 안의 옛 빠른 하차 줄(`transit-quick-exit`, iOS `quickExitLine`)은 뺀다.

**iOS와 다른 자리**: `quickBoardText`는 `:kit` 카탈로그를 화면 언어(`lang`)로 읽는다. 안드로이드 대중교통 모델은 지금까지 데이터 언어만 받았으므로 생성자에 화면 언어 공급자 `appLang`을 더한다(기본값 없음, 세션은 `AppLocale.current`, 테스트는 `"ko"`). iOS는 전역 `AppLanguage.current`를 읽는다.

## ② 승하차역 전화 걸기

- 상태 문장: 기존 「{역} 상세 보기」 작업 메뉴 뒤에 역마다 「{역}에 전화 걸기」(대표번호면 「{역} 대표번호로 전화 걸기」)를 둔다. 순서는 「A 상세 → A 전화 → B 상세 → B 전화」다. 안드로이드 작업 메뉴는 선언 순서 그대로 노출되므로 iOS의 역순 선언은 옮기지 않는다(길찾기 브리핑 `briefingRotorOrder` 선례). 액션 수는 문장에 나온 역 수로만 정하고 번호 상태와 무관하다(번호 없음·찾는 중·실패는 누르면 통지로 말한다, E45 판정 ⑤). 문장에 역이 나오는 동안 그 역 번호를 `keepFresh`로 신선하게 유지한다. 저장소 관찰은 상태 문장 행 컴포저블 안에서만 한다.
- 하차 준비 줄: 지하철 구간이면 줄에 작업 메뉴 「전화 걸기」 하나를 단다(경유역 행과 같은 라벨·같은 창구, 줄이 역 하나라 이름을 넣지 않는다). **iOS와 다른 자리**: iOS는 오른쪽 밀기 버튼이다. 안드로이드는 밀기 동작이 없고 같은 시트의 경유역 행이 작업 메뉴로 전화를 건다(E44·E72 선례). 줄을 누르는 동작(상세 열기)은 더하지 않는다(iOS `onOpen: nil`과 같다).
- 결과 통지는 경유역 행과 같은 창구(`announceExternalResult`, 안내 TTS 한 채널)다.

## ③ 남은 정거장·환승·시간 줄

- 모델 `remainingText(now)`가 `:kit` `transitRemaining` + `transitRemainingLine`을 렌더한다(입력은 iOS와 같다: 경로, 구간, 국면, 실시간 잔여, 현재역, 마지막 도착 문장, 신호, 재선택 승차역, 지금 시각).
- 시트: 상태 문장 바로 다음 줄(정적 한 줄, 통지하지 않는다). 도착 시각이 흐르도록 이 줄만 30초마다 다시 센다. 줄이 있는지는 시각과 무관하므로 빈 줄이 생기지 않는다.
- 진행 상황 조망: 머리 문장 다음 첫 행.

## ④ 진행 상황의 전 과정 브리핑

- `:kit` `TransitGuideRoute`에 `briefing: TransitRoute?`(원래 경로)를 더하고 `buildTransitGuideRoute`가 싣는다. 경로를 다시 만드는 자리(`withoutPrewalk`는 `copy`라 저절로, `withoutWalkBefore`, 앱 모델의 구간 교체)가 옮겨 싣는다. Kit `TransitBriefingStatus.swift`를 `TransitBriefingStatus.kt`로 이식하고 등록부 행을 `ported`로 바꾼다.
- 조망 행(`transitOverviewRows`): 남은 줄, 원래 경로의 구간 줄(길찾기 결과와 같은 `transitLegLine`의 낭독판)과 하차 줄, 지난·지금 구간 앞에 「지난 구간」·「지금 구간」. 지금 탑승 구간의 침묵·탈출구·정차역 행은 그 구간의 하차 줄 바로 뒤, 지금 탑승 구간이 없으면 끝. 브리핑이 있으면 종전 도보·구간 요약 행은 내지 않는다.

## ⑤ 최종 접근 신호 횡단보도와 하차 뒤 도보 인계

- **인계**: 안드로이드에도 같은 인계가 있다(`GuideSession.acceptWalkHandoff`, 마지막 구간의 「남은 도보 안내 시작」). 계단 회피가 꺼져 있으면 `variant = shortest`, 켜져 있으면 종전(`null`)이다. 일반 도보·승차 전 도보·환승 도보는 그대로다. 잘못 내림 복구의 「걸어가기」도 목적지까지 걷는 같은 함수를 지나 같은 판정을 받는다(iOS도 같다).
- **조회**: 도보 모델이 경로를 커밋하는 자리(`resetFinalApproach`)에서 iOS `prefetchApproachCrossing`과 같은 규칙으로 한 번 부른다. 자동차·`tooClose`·기하 없음은 부르지 않는다. 경로 끝·목적지 키(소수 5자리)가 같으면 결과(진행 중 포함)를 잇고 `failed`만 다시 부른다. 끝점은 `/api/walk/nearby?coords=1`, 상한 3초(`approachCrossingTimeoutSeconds`). 조회 잡은 세션 종료가 취소한다.
- **`:kit` 모델**: `AudioSignalSite`·`WalkFeature`에 Kit과 같은 선택 좌표 `lat`·`lng`를 더하고, `WalkInfraService.approachCrossingInfra`(Kit `FinalApproach.swift`의 같은 확장)와 `WalkInfrastructure` → `ApproachCrossingInfra` 변환을 둔다.
- **통지**: 진입 서술 시점에 판정이 `signal`이고 앱이 전경(`env.isForeground()`)이면 「진입 서술 + 횡단 문장」을 `deferrable` 한 통지로 낸다(안드로이드 E53 술어에서 전경은 분류와 무관하게 직접 TTS, 백그라운드의 `deferrable`은 버림). 버려지면 진입 서술만 상환 장부에 되살리고 화면 줄(`statusText`·`lastGuidance`·`liveTopText`)도 진입 서술로 되돌린다. 백그라운드 진입이면 종전 서술만 `actionable`로 낸다. 횡단 문장은 상환하지 않는다. 진단 로그 `approachCrossing verdict=…`.
