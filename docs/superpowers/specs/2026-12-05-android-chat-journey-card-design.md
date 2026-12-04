# 안드로이드 채팅 여정 카드(B29) 설계

2026-12-05 · 안드로이드 · 정본: iOS `ios/Gildongmu/Chat/JourneyChatCardView.swift`, spec `2026-11-12-e70b-chat-journey-design.md`(D2·D8·D10·D11·D13~D17, §10 판정 ①~⑤), spec `2026-11-20-android-m5-guidance-design.md` §7-8

> 설계 리뷰 판별: 새 판정 계층은 없다(신선도는 Kit 함수의 이식, 신고 게이트는 서버 몫). 길찾기 화면에 프리필 입구 두 개를 더하고 채팅·길찾기·안내 세션 세 패키지에 걸치므로 **별도 설계 리뷰는 붙이지 않고, 구현 뒤 diff 리뷰 1회와 접근성 감사 1회로 갈음한다**(여러 파일에 걸친 화면 변경이라 리뷰어 대상).

## 1. 목표

안드로이드 채팅 탭에서 「자동차로 ○○역까지 가서 지하철로 △△ 가는 길」을 물으면 답 아래 여정 카드가 붙고, 카드의 「안내 시작」 한 번으로 이어 안내가 시작된다. 지금은 능력을 신고하지 않아 서버가 여정 도구를 열지 않는다.

**비목표**: 장소 채팅의 카드(iOS와 같게 채팅 탭만 신고), 단일 수단 경로 카드 `route-start`(E83, 안드로이드 비목표 그대로 — 신고도 `"journey"` 하나), 카드 안의 변형·출구 고르기.

## 2. 결정

| # | 결정 | 근거 |
|---|---|---|
| A1 | `:kit`: `ChatRenderPayload.Journey(JourneyChatPayload)` 디코딩(깨지면 `Unsupported`), `ChatRequestBody`에 `capabilities`·`userLocationManual`(null이면 키 생략), `JourneyCardFreshness.kt` 이식(10분·100m·측위 실패, 공유 fixture `chat-journey-render*.json`) | iOS Kit `ChatModels.swift`·`JourneyCardFreshness.swift` 미러. 카드 한 장이 깨져도 답 전체를 잃지 않는다 |
| A2 | 신고: 채팅 탭(`place == null`)의 요청만 `capabilities: ["journey"]`와 `userLocationManual`(유효 위치가 수동 지정인가)을 싣는다. 장소 채팅은 둘 다 생략(종전 본문과 같다) | iOS `reportsJourney = place == nil`. ko·서버 키 게이트는 서버가 본다 |
| A3 | 카드 줄 순서: 제목 → 못 찾음 줄(있으면) → 합계 → 「안내 시작」 → 「길찾기에서 열기」. 줄마다 한 접근성 객체, 제목은 헤딩이 아니다. 문장은 길찾기 결과 화면과 같은 함수(`journeyVariantHeading`·`journeyMissingLines`·`journeyTotalsLine`, `variants[0]`·첫 출구) | P1·D10·D11·D15. 구획 헤딩도 두지 않는다(턴 점프는 질문 헤딩) |
| A4 | 「안내 시작」: ①안내가 이미 있으면 측위 전에 거부 통지로 끝(`GuideSession.refuseStartIfOccupied()`, 유료 재조회·탭 전환 0) ②기기 위치를 새로 잰다(`force`, 수동 위치를 지나지 않는다) ③`fresh`이고 수동 위치 카드가 아니면 최근 경로·목적지 전화번호를 적고 `GuideSession.startJourney(plan)`(`aboard = null`) ④아니면 길찾기 탭에서 같은 여정을 **카드가 잰 기기 위치**로 다시 조회하고 조회 시작 때 「위치가 바뀌어 경로를 다시 찾습니다.」 | D13·D16·⑤. iOS와 같은 순서 |
| A5 | 측위 중 버튼은 비활성으로 만들지 않고 상태 설명 「현재 위치를 확인하는 중입니다.」를 단다(재진입은 카드의 `busy` 가드). iOS는 라벨 전환이지만 안드로이드는 라벨만 바뀐 포커스 노드를 TalkBack이 다시 읽지 않아 길찾기 조회 버튼과 같은 상태 설명 관용구를 쓴다. 측위는 카드의 컴포지션 범위(`rememberCoroutineScope`)에서 돌아, 카드가 컴포지션을 떠나면(탭 이탈·대화 폐기) 취소되고 뒤늦은 시작·탭 전환·재조회가 없다 | 헌장 §5(포커스 유지)와 iOS S1(`onDisappear` 취소). 길찾기 탭의 카드 프리필은 길찾기 화면이 그려진 뒤에 적용한다: 그 전에 쓴 통지는 `StatusLine`의 첫 통지(표시만)가 되어 사유·실패 문장과 성공 진동이 나가지 않는다. 채팅 대화는 `LazyColumn`이 아니라 `verticalScroll` 열이라 스크롤로는 카드가 컴포지션을 떠나지 않는다 — 떠나는 것은 사용자가 그 화면을 그만둔 때뿐이다 |
| A6 | 기기 측위는 카드 파일(`ChatJourneyCard.kt`)의 앱 환경 한 곳에서 `AppConfig.locationStore`를 부른다 → `AppSourceGuardTest`의 허용 목록에 근거와 함께 더한다(역할: 「안내는 실좌표에서 시작한다」, `GuideSession.kt`와 같은 사유) | 수동 위치를 지나는 `EffectiveLocation`으로는 「기기 위치」를 얻을 수 없다 |
| A7 | 길찾기 프리필에 여정 재료(`DirectionsJourneyPrefill`: 갈아탈 역 둘, 카드 결과, 수동 출발 여부, 재조회 출발 좌표·사유)를 선택 필드로 더한다. 결과가 있으면 조회 없이 결과 상태를 세우고 여정 결과 첫머리(변형 제목, 하나면 첫 줄)에 착지하며 성공 진동 한 번. 결과가 없으면 같은 여정을 조회하되 「현재 위치」를 **넘겨받은 기기 좌표**로 푼다(측위 실패를 넘겨받았으면 그 사유의 실패 국면) | iOS `JourneyPrefill`·`runQuery(realOrigin:)`. 길찾기 쪽이 다시 측위하지 않으니 위치 스토어 직접 접근이 늘지 않는다. iOS는 기기 위치 캐시를 다시 읽고 실패하면 옛 위치로 계속하는데, 여기서는 카드가 방금 잰 결과를 그대로 쓴다(카드의 측위 실패는 길찾기의 기존 실패 갈래를 그대로 탄다: 권한 거부·대략적 위치는 그 사유의 실패 국면이고, 취득 실패는 보관 좌표가 있으면 옛 위치로 조회를 계속하며 옛 위치를 고지한다. iOS와 같은 결과다) |
| A8 | 소스 가드: `startJourney(` 호출부는 `JourneyResultRows.kt`·`ChatJourneyCard.kt` 두 파일의 한 자리씩(`GuideJourneyGuardTest` 넓힘). 신고는 `ChatViewModel` 요청 본문 한 자리 | M5 §7-8 |

## 3. 문안

새 문자열 없음. 카드는 `journey.openInDirections`(길찾기에서 열기), `beacon.start`(안내 시작), `directions.locating`(측위 중 라벨), `journey.cardStaleRequery`(재조회 사유), 제목·합계·못 찾음 줄은 길찾기 결과 화면의 기존 키를 쓴다. 여섯 언어 모두 이미 있다.

## 4. 검증

- `:kit`: 디코딩(공유 fixture 두 개, 깨진 카드 강등, null 역), 요청 본문(신고 없으면 키 생략), 신선도 경계(웹·Kit 테스트와 같은 여섯 경계).
- 앱 JVM: 뷰모델의 신고 유무(탭·장소), 카드 시작 갈래(fresh → 시작, 낡음·이동·측위 실패·수동 → 재조회 프리필, 점유 → 아무것도 안 함, 재진입 무시), 길찾기 뷰모델의 두 프리필 갈래(결과 세우기·기기 좌표 재조회와 사유 통지).
- 계측(한소네 화면): 카드 줄 순서와 버튼 48dp.
- 실호출: 채팅 API에 신고를 실은 질문 1~2건으로 카드 렌더가 오는지(ODsay 건수 보고).
- 한소네 실기기: 카드 줄 이동 순서, 「안내 시작」 뒤 커서 착지, 같은 내용의 이중 낭독 여부. 실제 주행·승차는 미확인으로 남긴다.
