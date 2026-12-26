# E97 모든 구간 보기와 자동 넘김 구현 계획

> **작업자에게:** 필수 하위 스킬은 `superpowers:subagent-driven-development` 또는 `superpowers:executing-plans`다. 단계는 체크박스(`- [x]`)로 추적한다.

**목표:** 자동차·도보·승차가 섞인 안내 전체를 구간 목록 하나로 넘겨 보고, 어느 구간에서든 안내를 다시 시작하며, 도착하면 묻지 않고 다음 구간으로 넘어간다.

**구조:** 목록·이웃·넘김 판정·보유 해제 판정은 웹 기준본과 Kit·`:kit` 미러의 순수 함수이고 공유 fixture가 동조를 강제한다. 앱에서는 세션 소유자 `GuideSession`이 문맥(`GuideTrip`)을 들고 「그 구간부터 시작」(`startSegment`)과 자동 넘김을 구동하며, 세 시트는 보는 순번만 화면 상태로 든다. 지금의 자동 연결(도보 연결·복합 경로 전이표)은 그대로 둔다.

**기술:** TypeScript·React 19·Vitest 4 / Swift·SwiftUI·Swift Testing / Kotlin·Compose·JUnit

**설계:** `docs/superpowers/specs/2026-12-26-e97-segment-view-and-auto-advance-design.md`. 아래 D1~D9는 그 문서의 절이다.

**위임 판단:** 과제 1은 뒤 과제의 이름을 정하고, 과제 3~6(iOS)은 같은 세 파일을 잇달아 고치며 세션 수명 설계가 끼어 주 세션이 한다. 과제 2는 기준본이 정해진 미러 이식이라 sonnet·medium, 과제 7(안드로이드)과 과제 8(웹)은 iOS가 확정된 뒤 서로 다른 파일을 옮기는 일이라 opus·high에 나란히 맡긴다. 접근성 감사와 코드 리뷰는 fable·high다.

## 전 과제 공통 제약

- 정식 구성의 동작은 바뀌지 않는다. 새 동작은 `AppConfig.experimentalGuideSegmentsEnabled`(iOS `#if EXPERIMENTAL`, 안드로이드 `BuildConfig.EXPERIMENTAL`) 안에만 있다. 게이트가 가르는 자리는 D9의 넷이다.
- 웹 화면과 훅은 브랜치 `e97-web`(worktree `~/gildongmu-wt/e97-web`)에만 둔다. `main`에는 부르는 화면이 없는 순수 계층만 넣는다.
- 새 인자에는 기본값을 두지 않는다. 한 줄은 한 접근성 객체다. 사용자용 문구에 em dash를 쓰지 않는다. 새 문구는 6로케일(ko·en·es·fr·it·ja)에 함께 넣는다.
- 순수 리듀서(`transitGuideStep`·`journeyStep`)와 그 fixture는 고치지 않는다.
- 값: 도착 문장 대기 상한 8000ms, 세션 사이 600ms, 인계 보유 상한 20000ms, 예약 없음 판정 유예 1500ms, 웹 도착 문장 대기 2500ms.
- 커밋은 `git commit -- <의도 경로>`로 묶는다. 새 파일은 바로 앞에서 그 경로만 `git add`한다.

## 놓치기 쉬운 입력 (각 줄의 테스트를 적힌 과제가 가진다)

1. 도착 문장을 기다리는 사이 사용자가 직접 다음 구간을 시작한다 → 한 구간만 넘어간다(과제 1 판정, 과제 4 배선).
2. 환승 도보를 걸어 두 번째 승차까지 간 뒤 첫 승차를 다시 시작한다 → 다시 도착했을 때 환승 도보가 또 이어진다(과제 1 `guideRideRoute`).
3. 화면을 끄고 백그라운드 음성도 꺼 둔 채 도착한다 → 8초를 기다리지 않고 넘어간다(과제 1).
4. 위치 권한 없이 대중교통만 쓰는 사람이 말미 도보로 넘어간다 → 보유는 서지 않고, 도보 시작 실패 문장이 들리고 멈춘다(과제 3).
5. 승차 구간 하나뿐인 경로 → 보기 버튼이 없고, 도착해도 안내가 저절로 끝나지 않는다(과제 1·4).

## 파일 구성

| 파일 | 책임 |
|---|---|
| `src/lib/guide-segments.ts` · `GuideSegments.swift` · `GuideSegments.kt` | 구간 목록, 이웃, 안내 중인 구간 유도, 구간을 고를 때의 경로 |
| `src/lib/guide-advance.ts` · `GuideAdvance.swift` · `GuideAdvance.kt` (신설) | 자동 넘김 판정, 인계 보유 해제 판정, 다시 길찾기를 세우는 판정 |
| `fixtures/guide-segments-cases.json`, `fixtures/guide-advance-cases.json` (신설) | 위의 공유 fixture |
| `ios/Gildongmu/Directions/GuideTrip.swift` (신설) | 문맥 값과 구간 줄 문구 |
| `ios/Gildongmu/Directions/GuideSegmentViews.swift` (신설) | 세 시트가 같이 쓰는 보기 버튼·넘겨 본 화면·정차역 목록 |
| `GuideSessionCoordinator.swift` | `trip`, `startSegment`, 자동 넘김, 보유 수명 |
| `LocationService.swift` | 인계 보유 표식 |
| `TransitGuideModel.swift` | 도착·승차 알림, 넘김 분류 인자, 다시 길찾기 확대 |
| 세 시트와 `GildongmuApp.swift` | 버튼 교체, 착지, 접힘 유지 |

---

### 과제 1: 순수 계층 (웹 기준본, `main`)

**파일:** 수정 `src/lib/guide-segments.ts`, `src/lib/__tests__/guide-segments.test.ts`, `fixtures/guide-segments-cases.json` / 생성 `src/lib/guide-advance.ts`, `src/lib/__tests__/guide-advance.test.ts`, `fixtures/guide-advance-cases.json`

**내놓는 것:**

```ts
// guide-segments.ts
export function guideRouteWithLeg(route: TransitGuideRoute, index: number, leg: TransitGuideLeg): TransitGuideRoute;
export function guideRideRoute(input: { route: TransitGuideRoute; segments: GuideSegment[]; leg: number; current: number | null }): TransitGuideRoute;
export function guideGuidedSegment(input: { journeyStage: JourneyStage | null; walkingToLeg: number | null; rideLeg: number | null; walkingToDest: boolean }): GuideSegment | null;

// guide-advance.ts
export type GuideAdvanceVerdict = "go" | "wait" | "hold" | "drop";
export function guideAdvanceVerdict(input: {
  ticketRouteGen: number; ticketLeg: number; routeGen: number; legIndex: number | null; arrived: boolean;
  recovering: boolean; covered: boolean;
  speechQueued: boolean; announcementsFinished: boolean; deviceSpeaking: boolean; waitedMs: number;
}): GuideAdvanceVerdict;
export type GuideHoldRelease = "walk" | "ride" | "waiting" | "idle" | "timeout";
export function guideHoldRelease(input: { walkStreaming: boolean; rideStreaming: boolean; waitingSpoken: boolean; idle: boolean; elapsedMs: number }): GuideHoldRelease | null;
export function guideRecoveryOffered(input: { phase: TransitPhase; untrackable: boolean; hasRidden: boolean }): boolean;
export function guideRecoveryUsesLastRide(input: { phase: TransitPhase; untrackable: boolean }): boolean;
```

- [x] **1단계: fixture에 경우를 더하고 실패를 확인한다.** 넘김: 표가 다름(세대·구간·국면 각각) → `drop`, 다시 길찾기 중 → `drop`, 창에 덮임 → `hold`(8초가 지나도), 세 신호가 하나씩만 남음 → 각각 `wait`, 모두 끝남·0ms → `go`, 세 신호가 남았지만 8000ms → `go`. 보유: 다섯 사유와 `null`, `idle`은 1500ms부터. 다시 길찾기: 대기·승차 확인은 `hasRidden`일 때만, 승차 중·도착·추적 불가는 언제나, `done`은 거짓. 경로: 뒤로 고르면 그 구간 도보 분만 지워지고 다른 구간의 분은 남는다. 앞으로 고르되 따로 센 도보면 지우고, 따로 세지 않은 도보면 남긴다. `guideRouteWithLeg`는 새 구간에 옛 도보 분을 싣는다.
  실행: `npx vitest run src/lib/__tests__/guide-segments.test.ts src/lib/__tests__/guide-advance.test.ts` → 실패(함수 없음)
- [x] **2단계: 구현하고 통과를 확인한다.** `guideAdvanceVerdict`의 순서는 표 대조 → 다시 길찾기 → 덮임 → 상한 → 세 신호다.
- [x] **3단계: 변이 주입.** 표 대조에서 구간 번호를 뺀 것, `deviceSpeaking`을 뺀 것이 각각 실패하는지 보고 되돌린다.
- [x] **4단계: 전체 테스트·tsc·lint 뒤 커밋·push.**

### 과제 2: Kit·`:kit` 미러 (sonnet·medium)

**파일:** 생성 Kit `GuideSegments.swift`·`GuideAdvance.swift`와 테스트, `:kit` `GuideSegments.kt`·`GuideAdvance.kt`와 테스트 / 수정 Kit `Journey.swift`와 `:kit` `Journey.kt`(+테스트), `android/kit/mirrors/guide.json`

**받는 것:** 과제 1의 함수와 fixture 둘. **내놓는 것:** 같은 이름의 함수. `GuideSegment`는 `enum { taxiIn, accessWalk, walkBefore(Int), ride(Int), finalWalk, egressWalk, taxiOut }`(코틀린은 `sealed interface`). `JourneyState.start(id:shape:at:)`는 `phase: .transitioning(to: stage), seq: 1`을 준다.

- [x] fixture를 돌리는 테스트를 먼저 넣고 실패 확인 → 구현 → `swift test`와 `./gradlew :kit:test` 통과
- [x] `guide.json`에 새 Kit 파일 둘을 `ported`로 등록하고 `npx vitest run src/lib/__tests__/mirror-registry.test.ts` 통과
- [x] 커밋(push는 주 세션)

### 과제 3: iOS 인계 보유 (`LocationService`)

**내놓는 것:** `func beginHandoffHold() -> Bool`(권한이 없으면 거짓, 켜진 스트림이 없으면 저전력 스트림을 연다), `func endHandoffHold()`, `private(set) var isHandoffHeld: Bool`

- [x] **1단계: 소스 가드 `src/lib/__tests__/handoff-hold-guard.test.ts`.** 단언: `stopKeepAliveUpdates`·`stopBeaconUpdates`·`endOneShotIfIdle` 세 함수 본문이 모두 `isHandoffHeld`를 읽는다. `isKeepAliveOnly`가 `isHandoffHeld`를 읽는다. `beginHandoffHold`를 부르는 자리는 `GuideSessionCoordinator.swift` 하나다.
- [x] **2단계: 구현.** 끄는 쪽은 보유가 서 있으면 `applyProfile(.keepAlive)`로 내려오고 매니저를 멈추지 않는다. `endHandoffHold`는 다른 소유자가 없을 때만 `stopKeepAliveUpdates`와 같은 정리를 한다.
- [x] **3단계: 두 구성 빌드와 가드 통과, 커밋.**

### 과제 4: iOS 문맥·구간 시작·자동 넘김

**파일:** 생성 `GuideTrip.swift` / 수정 `GuideSessionCoordinator.swift`, `TransitGuideModel.swift`, `AppConfig.swift`, `GildongmuApp.swift`, 가드 `guidance-gate-drift.test.ts`, 생성 `src/lib/__tests__/guide-segments-ios-guard.test.ts`

**내놓는 것:**

```swift
struct GuideTrip {
  struct Place { let label: String; let roman: String?; let dest: BeaconDest }
  var route: TransitGuideRoute; let plan: JourneyPlan?; let startsAboard: Bool; let accessible: Bool
  var transitEnd: Place; var finalDest: Place; var lastRide: TransitGuideLeg?
  var segments: [GuideSegment] { get }
}
// GuideSession
private(set) var trip: GuideTrip?
var guidedSegment: GuideSegment?          // 저장하지 않고 유도한다
func startSegment(_ index: Int)
var isHandingOff: Bool                    // 넘김·구간 시작이 진행 중
func transitArrived(); func transitLeftArrival(); func transitRode(_ leg: TransitGuideLeg)
func tripLegReplaced(_ leg: TransitGuideLeg, at index: Int)
func tripRouteReplaced(_ route: TransitGuideRoute, transitEnd: GuideTrip.Place)
// TransitGuideModel
func startLeg(_ index: Int, byUser: Bool, route fresh: TransitGuideRoute?) -> Bool   // fresh가 있으면 세션 경로를 먼저 바꾼다
var speechQueued: Bool; var deviceSpeaking: Bool
```

- [x] **1단계: 가드를 먼저 쓴다.** 새 코드가 불리는 자리마다 게이트가 앞선다. `dispatch`에서 `transitArrived()`가 `updateKeepAlive()`보다 앞이다. 자동 넘김의 `startLeg`는 `byUser: false`다. 자동 넘김 뒤 `acceptWalkHandoff()`를 세션 소유자가 부른다. `resetArrivalPrompt()` 뒤 게이트가 켜져 있으면 `arrivalPromptDue`가 거짓이다. `guidance-gate-drift`의 시작 호출 수를 새 자리만큼 올리고 이유를 적는다.
- [x] **2단계: 문맥.** 세우는 자리는 `beginTransit`(복합 경로가 아니면)과 `startJourney`다. 바깥 시작(`startBeacon`·`startOuting`·문맥 없는 `restartBeacon`)이 비운다. 사용자가 끝낸 뒤에는 화면이 없어 쓰이지 않으므로 다음 시작이 비운다(「정확한 위치 허용」 재시작이 같은 문맥을 이어 쓴다).
- [x] **3단계: `startSegment`.** 갈래는 D3 표다. 대중교통 세션 안의 승차는 `startLeg(k, byUser: true, route: guideRideRoute(...))`, 환승·승차 전 도보는 `transitTransferWalk`, 바로 다음의 말미 도보는 `startLeg` + `acceptWalkHandoff`(출구 인계가 산다), 그 밖은 세션을 조용히 끝내고 계획이 있으면 `JourneyState.start(id:shape:at:)` + `prepareJourneyStage(delayed: true)`, 없으면 `prewalkTask` 한 칸에서 600ms 뒤 시작한다. 복합 경로의 대중교통 단계는 고른 자리(`tripEntry`)를 `startJourneyStage(.transit)`이 소비한다.
- [x] **4단계: 자동 넘김.** `transitArrived()`가 표(`routeGen`, 구간 번호)를 들고 보유를 세운 뒤 100ms마다 `guideAdvanceVerdict`를 묻는다. `hold` 동안은 기다린 시간을 세지 않는다. 덮임은 전경에서 (받아쓰기 중) 또는 (펼친 시트 위에 모달)이다. 다음 구간이 없으면 보유도 예약도 세우지 않는다.
- [x] **5단계: 보유 수명.** 넘김을 시작한 때부터 200ms마다 `guideHoldRelease`를 묻고 풀린 사유를 `guideDiagLog("handoffHold end reason=")`로 남긴다. 넘어간 사유는 `autoAdvance go waited= limit=`이다. 루트의 「화면이 없어지면 접힘을 푼다」는 `isHandingOff`면 건너뛰고, 보유가 풀릴 때 화면이 없으면 그때 푼다.
- [x] **6단계: 도착 문장.** 게이트 안에서는 `afterArrivalPieces`를 확정 도착의 출구만으로 줄인다. 묻는 말과 예고가 없다.
- [x] **7단계: 두 구성 빌드, Kit 테스트, 가드 통과, 변이 넷(게이트 삭제, 보유를 `updateKeepAlive` 뒤로, 다시 길찾기 조건 삭제, 표 대조 삭제)이 잡히는지 본 뒤 커밋.**

### 과제 5: iOS 화면

**파일:** 생성 `GuideSegmentViews.swift` / 수정 세 시트, `GildongmuApp.swift`, `messages/*.json`, 카탈로그 재생성, 가드 `transit-landing-guard`·`guide-sheet-landing-guard`·`guide-sheet-bands-guard`

**새 문구:** `transitGuide.segmentWalk` 「{name}까지 도보」, `transitGuide.segmentCar` 「{name}까지 자동차로 {minutes}분」, `transitGuide.recoveryAskGoal` 「어디까지 다시 찾을까요?」, `transitGuide.recoveryGoal` 「{name}까지」

- [x] **1단계: 문구 6로케일과 카탈로그.** `npx vitest run src/lib/__tests__/i18n-messages.test.ts` 통과
- [x] **2단계: 공용 뷰.** `GuideSegmentButtons`(다음 → 이전), `GuideViewedSegment`(구간 줄 → 「이 구간 안내 시작」 → 승차면 정차역 목록·빠른 환승·출구 줄). 정차역 목록은 `TransitTrackingSheet.viaStopsRows`를 뷰로 떼어 정식 구성과 함께 쓴다.
- [x] **3단계: 세 시트.** 순서는 D6이다. 도보·자동차 시트는 넘겨 보는 동안 정보 띠·진행 상황·주석·대기 버튼을 감추고, 보기 버튼은 하단 고정 자리에 선다. 없애는 버튼은 게이트 밖에서만 선다.
- [x] **4단계: 착지.** 넘겨 보면 구간 줄, 돌아오면 대중교통은 상태 문장·도보와 자동차는 첫 정보 행. 자동 넘김은 사라지는 줄이나 버튼에 커서가 있을 때만 상태 문장으로 옮긴다.
- [x] **5단계: 시뮬레이터에서 세 시트의 라벨과 순서를 확인하고 커밋.**

### 과제 6: iOS 다시 길찾기 확대 (D7)

**파일:** 수정 `TransitGuideModel.swift`, `TransitTrackingSheet.swift`, `GuideSessionCoordinator.swift`, 가드 1건

- [x] `recoveryOffered`가 게이트 안에서 `guideRecoveryOffered(phase:untrackable:hasRidden:)`를 쓴다. 역 목록과 출발점 수단은 `guideRecoveryUsesLastRide`면 `trip.lastRide`, 아니면 지금 구간이다.
- [x] `PendingRecovery.Phase`에 `pickGoal`을 더한다. 하차 역을 지정한 복합 경로만 이 국면에서 시작하고, 고른 목적지를 슬롯이 든다. 역 질문과 같은 시한 안전망을 지난다.
- [x] 커밋: 하차역까지면 `changeRoute`로 대중교통 단계만 바꾸고 훅을 지킨다. 최종 목적지까지면 복합 경로를 풀고(훅을 먼저 비워 `transitStopped`가 나가지 않게) 최종 목적지로 바꾼다. 두 갈래 모두 `tripRouteReplaced`를 부른다.
- [x] 두 구성 빌드·가드 통과, 커밋.

### 과제 7: 안드로이드 실험 변형 (opus·high)

- [x] `AppConfig.experimentalGuideSegmentsEnabled`, `GuideTrip`, `GuideSession`의 `startSegment`·자동 넘김을 iOS 확정본에서 옮긴다. `JourneyServiceHolder`를 받는 조건과 `serviceOwner()`는 「복합 경로가 살아 있거나 인계 보유 중」이고, `finishJourney`의 해제는 보유 중이면 건너뛴다.
- [x] 화면 셋과 문구. 정식 변형의 화면 테스트는 그대로 통과한다.
- [x] `./gradlew :kit:test :app:testDebugUnitTest`와 실험 변형 빌드 통과, 커밋(push는 주 세션).

### 과제 8: 웹 브랜치 `e97-web` (opus·high)

- [x] E78 순수 계층을 `src/lib/transit-recovery.ts`로 옮기고 공유 fixture로 Kit와 잠근다.
- [x] `TransitGuidePanel`(대중교통)과 `JourneyGuide`(복합 경로)가 문맥을 들고, 환승 도보(B14)·자동 넘김(2500ms)·보기 버튼·다시 길찾기(B18)를 세운다. 도착 창(`TransitArrivalDialog`)은 부르지 않는다.
- [x] 전체 테스트·빌드·`npm run test:a11y` 통과. 브랜치에 push하고 `main`에는 합치지 않는다.

### 과제 9: 검증과 마감

- [x] 코드 리뷰(fable·high)와 접근성 감사(`a11y-auditor`, fable·high)를 iOS·안드로이드·웹에 한 번씩. 받아들인 지적만 그 자리에서 고친다.
- [x] 실험판을 실기기에 설치하고(`CONFIGURATION=Experimental ./ios/deploy-device.sh`), 미러링이 붙어 있으면 화면 항목을 확인한다. 한소네가 연결돼 있고 터미널 모드가 아니면 실험 변형을 시험한다. (2026-12-26 아이폰 미러링 확인 끝, 결함 셋은 설계 §15. 한소네 7 확인 끝, 결함과 확인하지 못한 것은 §16)
- [x] 문서 분배(설계 §8). 졸업은 위원장 실사용 판정을 기다린다.
