# A93 구간 보기와 도착 알림창 구현 계획

> **작업자에게:** 필수 하위 스킬은 `superpowers:subagent-driven-development` 또는 `superpowers:executing-plans`다. 단계는 체크박스(`- [ ]`)로 추적한다.

**목표:** 하차역 도착이 관측되지 않아도 다음 구간을 넘겨 보고 거기서 안내를 시작할 수 있게 하고, 도착하면 넘어갈지 묻는 창을 세운다.

**구조:** 판정은 웹·Kit·`:kit` 세 벌 미러의 순수 계층(리듀서 입력 둘, 위치 판정 하나, 보기 계산 하나)이 하고 공유 fixture가 동조를 강제한다. 보는 구간은 화면 상태, 「답했다」는 모델 상태다. 웹을 기준본으로 먼저 확정하고 Kit·`:kit`, 이어 두 앱 화면으로 옮긴다.

**기술:** TypeScript·React 19·Vitest 4 / Swift·SwiftUI·Swift Testing / Kotlin·Compose·JUnit

**설계:** `docs/superpowers/specs/2026-12-25-a93-leg-view-and-arrival-prompt-design.md` (문구 포함 2026-12-25 위원장 승인). 아래 D1~D8은 그 문서의 절이다.

**위임 판단:** 과제 1~3은 뒤 과제의 이름과 문장을 정하므로 주 세션이 한다. 과제 4·5는 기준본이 확정된 미러 이식이라 sonnet·medium 서브에이전트, 과제 6(iOS)은 창과 착지 설계가 끼어 주 세션, 과제 7(안드로이드 화면)은 iOS를 옮기는 일이라 opus·high에 맡긴다.

## 전 과제 공통 제약

- 작업 위치는 worktree `~/gildongmu-wt/a93`(브랜치 `a93-leg-view`)다. `main` push는 웹 자동 배포이므로 과제 3의 검증과 접근성 감사가 끝나기 전에는 합치지 않는다. worktree에는 `.claude/rules`가 자동으로 실리지 않으니 `guidance.md`·`screens.md`·`i18n.md`와, 해당하면 `ios-build.md`·`android.md`를 직접 읽는다.
- 문구는 설계 §4 표와 글자까지 같다. 새 문구는 6로케일(ko·en·es·fr·it·ja)에 함께 넣고 영어는 `segment` 용어를 쓴다.
- 새 안전 인자에 기본값을 두지 않는다. 한 줄은 한 접근성 객체다. 사용자용 문구에 em dash를 쓰지 않는다.
- 리듀서 파일에 위치 모듈 이름이 들어가면 안 된다(`transit-riding-position-guard.test.ts`).
- `canAdvance`의 유효 국면은 바꾸지 않는다. 위치 조회 조건·횟수 상한도 그대로다.
- 커밋은 `git commit -- <의도 경로>`로 묶는다. 새 파일은 바로 앞에서 그 경로만 `git add`한다.

## 놓치기 쉬운 입력 (각 줄의 테스트를 적힌 과제가 가진다)

1. 넘겨 본 화면에서 안내 중인 구간이 저절로 바뀐다 → 안내 중인 구간으로 돌아온다(과제 3).
2. 「나중에」 뒤 추정이 확정으로 바뀌거나 시트를 접었다 편다 → 다시 묻지 않는다(과제 3·6).
3. 도착 소리가 울리는 사이 사용자가 다음 구간을 시작한다 → 늦은 창이 새 구간 위에 서지 않는다(과제 3·6).
4. 래치가 하차역인데 다음 응답의 역 이름이 목록에 두 번 나온다 → 「목록 밖」이 아니라 모호이므로 도착으로 보지 않는다(과제 2).
5. 승차 구간이 하나뿐이고 말미 도보도 다음 단계도 없다 → 보기 버튼이 없고 도착 창은 「안내를 종료할까요?」다(과제 1·3).

## 파일 구성

| 파일 | 책임 |
|---|---|
| `src/lib/transit-guide.ts` · `TransitGuide.swift` · `TransitGuide.kt` | 입력 `startLeg`·`alightPresumed`, 추정 도착의 확정 |
| `src/lib/transit-riding-position.ts` · `TransitRidingPosition.swift` · `.kt` | `transitAlightPresumed`, 결과에 `trainStatus` |
| `src/lib/transit-leg-view.ts` · `TransitLegView.swift` · `.kt` (신설) | 보는 구간 계산, 창이 설 조건 |
| `src/lib/__tests__/fixtures/transit-leg-view-cases.json` (신설) | 위의 공유 fixture |
| `src/components/TransitArrivalDialog.tsx` (신설) | 웹 도착 창 |
| `useTransitGuide.ts` · `TransitGuideModel.swift` · `TransitGuideModel.kt` | 「답했다」, 통지 분담, 구간 시작 경로 |
| `TransitGuidePanel.tsx` · `TransitTrackingSheet.swift` · `TransitGuideSheet.kt`+`TransitSheetRows.kt` | 버튼, 넘겨 본 화면, 창 |

---

### 과제 1: 리듀서 입력과 보는 구간 계산 (웹)

**파일:** 수정 `src/lib/transit-guide.ts`, `fixtures/transit-guide-scenarios.json` / 생성 `src/lib/transit-leg-view.ts`, `fixtures/transit-leg-view-cases.json`, `src/lib/__tests__/transit-leg-view.test.ts`

**내놓는 것:**

```ts
// transit-guide.ts: TransitInput에 추가
| { kind: "startLeg"; index: number }
| { kind: "alightPresumed"; phaseGen: number }
export function withoutWalkBefore(route: TransitGuideRoute, legIndex: number): TransitGuideRoute; // 범위 밖이면 원본

// transit-leg-view.ts
export type TransitViewed = { kind: "leg"; index: number } | { kind: "afterRide" };
export function transitLegViewStep(input: {
  viewed: TransitViewed | null; current: number; legCount: number; hasAfterRide: boolean;
}): { previous: TransitViewed | null; next: TransitViewed | null };
export function transitArrivalPromptDue(input: {
  phase: TransitPhase; answered: boolean; recoveryPending: boolean;
}): boolean;
```

`transitLegViewStep`은 이웃이 안내 중인 구간이면 `{kind:"leg", index: current}`를 그대로 준다. 화면이 그 값을 받으면 `null`로 저장한다(D1 「되짚어 옴」).

- [ ] **1. 실패하는 fixture를 넣는다.** `transit-guide-scenarios.json`에 시나리오를 더한다(기존 `routes`·`locks` 재사용, 두 구간 이상 경로):
  - `startLeg` 앞으로: `waiting`·`boarding`·`riding`·`arrived` 각각에서 `index 1` → `phase waiting`, `legIndex 1`, 세대 +1, 사건 `legAdvanced{legIndex:1, final:false}`
  - `startLeg` 뒤로: 1번 구간 `riding`에서 `index 0` → `waiting`, `legIndex 0`
  - `index == legs.length` → `done`, `legAdvanced{final:true}`
  - 무시: 지금 구간, `-1`, `legs.length + 1`, `done`에서 → 상태 불변·사건 null
  - `alightPresumed`: 식별 잠금 지하철 `riding`의 `notYetVisible`·`neverSeen` → `arrived`, `arrivedCertain false`, 사건 `arrived{certain:false}`
  - `alightPresumed` 무시: `tracking`·`signalLost`·낡은 `phaseGen`·근사 잠금·비관측 잠금·버스·`waiting`
  - 추정 도착 뒤 재관측 코드 `"1"`과 `"2"` → `arrived`, `arrivedCertain true`, 사건 null / 코드 `"3"`과 `"99"` → 지금처럼 `riding` + `backOnTrack` / 서울버스 추정 도착의 재관측은 지금 그대로
- [ ] **2.** `npx vitest run src/lib/__tests__/transit-guide.test.ts` → 새 시나리오만 실패한다.
- [ ] **3. 구현한다.** `handleAdvance`의 리셋 본체를 `enterLeg(state, route, index)`로 뽑아 `advance`와 `startLeg`가 함께 쓴다. `alightPresumed` 뒤에도 폴 주기는 60초여야 하므로 `trackingAnnounced`를 건드리지 않는다. 확정 전환은 `commitMatched`의 추정 도착 갈래에서 `lock.mode === "subway"`일 때만 하고, 동결 스냅숏 갈래(이 함수의 첫 분기)보다 뒤에 둔다.
- [ ] **4.** 같은 명령 → 전부 통과. `transit-guide-tone.test.ts`도 통과(확정 전환은 사건이 없으니 소리도 없다).
- [ ] **5. `transit-leg-view-cases.json`과 실행기를 쓴다.** 경우: 첫 구간의 `previous` null / 마지막 구간의 `next`는 `hasAfterRide`에 따라 `afterRide` 또는 null / `afterRide`의 `previous`는 마지막 구간, `next` null / 구간 하나·`hasAfterRide false`면 둘 다 null / 0번을 보며 안내가 1번이면 `next`는 `leg 1` / 창 조건은 `arrived ∧ !answered ∧ !recoveryPending`일 때만 참.
- [ ] **6.** 구현하고 `npx vitest run src/lib/__tests__/transit-leg-view.test.ts` 통과.
- [ ] **7.** `git commit -m "feat(A93): 구간 시작·추정 도착 입력과 보는 구간 계산"`

### 과제 2: 위치로 추정 도착 (웹)

**파일:** 수정 `src/lib/transit-riding-position.ts`, `fixtures/transit-riding-position-cases.json`, `src/lib/__tests__/transit-riding-position-guard.test.ts`, `src/hooks/useTransitGuide.ts`(`refreshPosition`), `scripts/verify-transit-position.mjs`

**내놓는 것:**

```ts
// TransitPositionOutcome의 found에 추가. 기본값 없음, 결측은 null
{ kind: "found"; station: string; dataAgeSeconds: number | null; trainStatus: string | null }
export function transitAlightPresumed(
  prev: TransitRidingPosition | null, state: PositionState, leg: TransitGuideLeg,
  requested: TransitPositionBinding, outcome: TransitPositionOutcome, now: number,
): boolean;
```

`prev`는 이번 결과를 반영하기 **전** 값이다. 하차역은 `leg.viaStops`의 마지막 칸이다.

- [ ] **1. 실패하는 fixture**(`fn: "alightPresumed"`): 하차역 × 상태 `"1"`·`"2"` 참, `"0"`·`"3"`·null 거짓 / 나이 300 참, 301·null 거짓 / 하차역 이름이 목록에 두 번이면 거짓 / 하차역 앞 역 + `"1"` 거짓 / 래치가 하차역(보존 창 안) + 목록에 0건인 역 → 참 / 같은 조건에서 목록에 2건인 역 → 거짓 / 래치가 하차역 앞 + 목록 밖 역 → 거짓 / 래치가 180초를 넘김 → 거짓 / 요청 결박 불일치 → 거짓 / `notFound`·`failed` → 거짓.
- [ ] **2.** `npx vitest run src/lib/__tests__/transit-riding-position.test.ts` → 새 경우만 실패.
- [ ] **3.** 구현한다. 기존 fixture의 `found`에는 `trainStatus: null`을 채운다. `positionOutcomeFromBody`가 응답의 `trainStatus`를 싣는다(라우트는 이미 낸다).
- [ ] **4.** 훅의 `refreshPosition`에서 `ridingPositionStep` **앞**에 판정하고, 참이면 `positionRef`를 갱신한 뒤 `dispatch({ kind: "alightPresumed", phaseGen: requested.phaseGen })`를 한 번 보낸다. 훅의 `dispatch`에서 `alightPresumed`를 `poll`과 같은 쪽으로 가른다(`userTransitionSeq`를 올리지 않는다).
- [ ] **5. 가드를 더한다:** `useTransitGuide.ts`에서 `kind: "alightPresumed"`를 보내는 자리가 정확히 1곳이고 `refreshPosition` 본문 안이다. iOS·안드로이드 줄은 과제 6·7이 더한다.
- [ ] **6.** `node scripts/verify-transit-position.mjs`에 노선별 상태값 분포와, 짧은 간격으로 두 번 받아 1·2가 보이는지의 출력을 더하고 실호출한다. 열차가 있는데 상태값이 전부 결측이면 실패로 끝낸다.
- [ ] **7.** 관련 테스트 통과 → `git commit -m "feat(A93): 위치 조회로 하차역 추정 도착"`

### 과제 3: 웹 화면

**파일:** 수정 `messages/*.json`, `src/hooks/useTransitGuide.ts`, `src/components/TransitGuidePanel.tsx`, `src/lib/transit-guide-text.ts`(통지가 부르는 버튼 이름), `src/components/JourneyGuide.tsx`(`nextStepLine` 전달) / 생성 `src/components/TransitArrivalDialog.tsx` / 테스트 `TransitGuidePanel.test.tsx`, `TransitGuidePanel.en.test.tsx`, 신설 `TransitGuidePanel.leg-view.test.tsx`

**문구 키**(`transitGuide.*`):

| 키 | ko |
|---|---|
| `viewNextLeg` / `viewPrevLeg` | 다음 구간 보기 / 이전 구간 보기 |
| `startNextLeg` / `startThisLeg` | 다음 구간 안내 시작 / 이 구간 안내 시작 |
| `arrivalTitle` / `arrivalTitleGuess` | {station}에 도착했습니다. / {station}에 도착한 것 같습니다. |
| `arrivalAskNext` / `arrivalAskStop` | 다음 구간으로 넘어갈까요? / 안내를 종료할까요? |
| `arrivalLater` | 나중에 |
| `arrived`·`arrivedGuess`(값 변경) | 내리신 뒤 다음 구간 안내 시작 버튼을 눌러 주세요. / 내리셨으면 다음 구간 안내 시작 버튼을 눌러 주세요. |
| `overviewLeg`(값 변경) | {line}, {board}에서 {alight}까지 |

`walkHandoffStart`는 그대로 쓴다. `advance`·`advanceUntrackable`과 웹의 진행 상황 전용 키는 과제 8에서 세 플랫폼 소비자를 센 뒤 지운다. `overviewLeg`에서 `{n}`이 빠져 iOS 위치 인자가 밀리므로 두 앱의 호출부와 `arg-order.json`은 과제 6·7에서 함께 고친다.

**훅이 내놓는 것:** `startLeg(index: number): boolean`(반환은 `advanceIntoWalkHandoff`와 같다), `arrivalPrompt: { certain: boolean } | null`, `answerArrivalPrompt(): void`. `announceProgress`는 없앤다.
**패널이 받는 것:** `nextStepLine?: string`(복합 경로 마지막 승차의 출구 선택 줄. 있으면 `afterRide`가 있고 시작 버튼은 「다음 구간 안내 시작」이다).

- [ ] **1. 실패하는 테스트를 쓴다**(`TransitGuidePanel.leg-view.test.tsx`, 기존 스위트의 fetch 대역을 쓴다):
  - 「승차 중 다음 구간 보기는 안내를 바꾸지 않는다」: 누른 뒤에도 폴 URL이 첫 구간 그대로이고, 구간 줄이 `document.activeElement`이며, 창구에 새 통지가 없다
  - 「넘겨 본 구간에서 안내 시작」: 「이 구간 안내 시작」 → 대기 국면의 질문 라벨에 포커스, 폴 대상이 둘째 구간
  - 「이전 구간으로 돌아가면 도보 이동 문장이 없다」: 통지에 `이동 후`가 없다
  - 「넘겨 보는 중 안내 구간이 바뀌면 돌아온다」(놓치기 쉬운 입력 1)
  - 「추적 불가·근사 잠금에서도 앞으로 버튼은 다음 구간 보기」
  - 「도착 창」: 확정·추정 제목, 첫 버튼에 포커스, 창이 선 동안 도착 문장이 창구에 없음, 「나중에」·Esc 뒤 상태 문장에 포커스
  - 「나중에 뒤 추정이 확정으로 바뀌어도 다시 서지 않는다」(입력 2), 「재관측으로 승차 중이 되면 창이 닫히고, 다시 도착하면 다시 선다」
  - 「도착 소리 동안 다음 구간으로 넘어가면 창이 서지 않는다」(입력 3)
  - 「말미 도보도 다음 단계도 없으면 안내를 종료할까요」(입력 5)
- [ ] **2.** 실행해 실패를 확인한다.
- [ ] **3. 훅을 고친다.** `completeOrAdvance(input)`가 입력을 받는다. `startLeg`가 뒤로 갈 때는 `routeRef`를 `withoutWalkBefore(route, index)`로 바꾼 뒤 보낸다. `dispatch`의 고른 기준 역·선택 차량 소거는 `advance`와 `startLeg` 둘 다 탄다. 「답했다」는 훅 상태이고 `arrived`에 새로 들어설 때만 거짓이 된다. 창은 도착 소리 뒤에 서며, 기다린 뒤 `transitArrivalPromptDue`를 다시 본다(사용자 선언은 기다리지 않는다). 화면이 보이는 동안 도착 통지는 창이 대신하고, 숨겨져 있으면 지금처럼 통지한다.
- [ ] **4. 패널을 고친다.** 버튼 자리는 「탑승 변경」 다음, 다시 길찾기 앞이다(D3). 넘겨 본 화면의 순서는 D2 그대로다. 구간 줄은 `tabIndex={-1}`인 한 문단이다. 진행 상황 버튼을 지운다.
- [ ] **5. `TransitArrivalDialog`를 만든다.** `JourneyTransferDialog`와 같은 뼈대: 네이티브 `<dialog>`, 이름은 전체 문장(`aria-labelledby`), 열리면 첫 버튼에 포커스, 답할 때 `close()`를 먼저 부른다.
- [ ] **6.** `npm run test:run && npm run lint && npm run build` → 전부 통과. 진행 상황을 단언하던 기존 테스트는 없어진 동작만 지운다(`git diff --numstat`로 삭제 줄을 확인).
- [ ] **7.** `npm run test:a11y` 통과.
- [ ] **8.** `git commit -m "feat(A93): 웹 구간 보기와 도착 알림창"`

### 과제 4: Kit 이식 (sonnet·medium)

**파일:** 수정 `TransitGuide.swift`, `TransitRidingPosition.swift` / 생성 `TransitLegView.swift`, `TransitLegViewTests.swift` / 수정 `TransitGuideTests.swift`, `TransitRidingPositionTests.swift`, `android/kit/mirrors/guide.json`(새 Kit 파일을 `pending`으로)

**내놓는 것:** `TransitGuideInput.startLeg(index: Int)`, `.alightPresumed(phaseGen: Int)`, `transitAlightPresumed(prev:state:leg:requested:outcome:now:) -> Bool`, `enum TransitViewed: Hashable { case leg(Int), afterRide }`, `transitLegViewStep(viewed:current:legCount:hasAfterRide:) -> (previous: TransitViewed?, next: TransitViewed?)`, `transitArrivalPromptDue(phase:answered:recoveryPending:) -> Bool`. `withoutWalkBefore`는 이미 있다.

- [ ] **1.** 테스트 실행기가 새 입력 두 가지, `fn: "alightPresumed"`, 새 fixture를 읽게 한다. 모르는 `fn`·입력은 건너뛰지 않고 실패해야 한다.
- [ ] **2.** Kit 테스트를 돌려 실패를 확인하고, 웹 구현을 미러해 통과시킨다.
- [ ] **3.** `npx vitest run src/lib/__tests__/mirror-registry.test.ts src/lib/__tests__/transit-riding-position-guard.test.ts` 통과.
- [ ] **4.** `git commit -m "feat(A93): Kit 미러"`

### 과제 5: `:kit` 이식 (sonnet·medium, 과제 4 뒤)

**파일:** 과제 4의 짝인 `TransitGuide.kt`, `TransitRidingPosition.kt`, `TransitLegView.kt`(신설)와 각 테스트, `android/kit/mirrors/guide.json`(`ported`로)

**내놓는 것:** `TransitGuideInput.StartLeg(index)`, `TransitGuideInput.AlightPresumed(phaseGen)`, `sealed interface TransitViewed { Leg(index), AfterRide }`, `data class TransitLegViewStep(previous, next)`, 나머지 함수 이름은 Kit과 같다.

- [ ] **1.** 테스트를 옮기고 실패를 확인한다. gradle은 `android/README.md` 217행의 머신 전역 락 안에서만 돌린다.
- [ ] **2.** 구현하고 `:kit:test` 통과, `mirror-registry.test.ts` 통과.
- [ ] **3.** `git commit -m "feat(A93): :kit 미러"`

### 과제 6: iOS 화면

**파일:** 수정 `TransitGuideModel.swift`, `TransitTrackingSheet.swift`, `GuideOverviewSheet.swift`, `TransitGuideTextRenderer.swift`, `JourneyResultRows.swift`(출구 선택 줄을 자유 함수로), `ios/i18n/arg-order.json`, `Localizable.xcstrings`(생성) / 가드 `transit-landing-guard`, `guide-sheet-landing-guard`, `transfer-walk-guard`, `transit-riding-position-guard`, `e70-journey-wording-guard`

**모델이 내놓는 것:** `startLeg(_ index: Int) -> Bool`, `arrivalPromptPresented: Bool`, `answerArrivalPrompt()`, `setModalPresented(_ presented: Bool)`(기본값 없음), `journeyNextStepLine: String?`

- [ ] **1. 소스 가드부터 고쳐 실패시킨다:** `alightPresumed`를 보내는 자리는 `refreshPosition` 하나 / `dispatch`의 사용자 조작 판정이 `.poll`과 `.alightPresumed`를 함께 제외 / 새 착지 대상 `legLine` / 환승 도보 미리 돌리기가 받은 입력을 쓴다 / 「다음 구간 안내 시작」 버튼과 창의 시작 버튼이 같은 함수.
- [ ] **2. 모델.** `completeOrAdvance(input:announceDone:)`로 넓힌다. 뒤로 가는 `startLeg`는 `withoutWalkBefore`를 적용하고 환승 도보 판정을 건너뛴다(D4). `.advance`의 소거 목록에 `.startLeg`를 더한다. 도착 통지는 「전경 ∧ 시트 펼침 ∧ 모달 없음 ∧ VoiceOver 켜짐 ∧ 채널이 VoiceOver」일 때만 뺀다. 창은 도착 문장과 같은 지연 뒤에 서고, 그때 조건이 깨져 있으면 통지로 낸다(D6). 전경 복귀에 창이 서면 `returnStatusText`를 뺀다.
- [ ] **3. 시트.** `viewed`는 `@State`. `.alert`는 안내 시트에 붙이고 역 전화 결과 알림창과 동시에 서지 않게 한다. 모달 여부는 목적지 검색·복구 검색·장소 상세·다른 경로·역 전화 알림창을 합쳐 모델에 알리고, `onDisappear`에서 거짓으로 돌린다. 닫힌 뒤 착지는 상태 문장이다.
- [ ] **4. 진행 상황 폐지(D8).** 버튼과 `TransitOverviewAdapter`를 지우고 `TransitAltRoutesSheet`를 목록 마지막의 「다른 경로 보기」에서 바로 연다. 셸 `GuideOverviewSheet`는 남긴다.
- [ ] **5.** 문자열을 생성하고(`messages-to-xcstrings.mjs`, `overviewLeg` 인자 순서 갱신 포함) `check-xcstrings-keys.mjs` 통과. 앱은 Xcode MCP `BuildProject`로 빌드한다. `npm run test:run` 통과.
- [ ] **6. 시뮬레이터에서 본다:** 창이 열릴 때 제목과 본문의 접근성 순서, 「나중에」 뒤 커서, 장소 상세가 떠 있을 때 도착의 이월. VoiceOver가 본문을 스스로 읽는지 판정할 수 없으면 전체 문장을 제목에 둔다(D5의 대비책).
- [ ] **7.** `git commit -m "feat(A93): iOS 구간 보기와 도착 알림창"`

### 과제 7: 안드로이드 화면 (opus·high, 과제 6 뒤)

**파일:** 수정 `TransitGuideModel.kt`, `TransitGuideSheet.kt`, `TransitSheetRows.kt`, `TransitSheetLanding.kt`, `TransitSheetPhase.kt`, `GuideStrings.kt` / 삭제 `TransitOverviewPage.kt`, `TransitOverviewRows.kt`와 그 테스트(정차역 행처럼 다른 화면이 쓰는 함수는 먼저 옮긴다) / 테스트 `TransitGuideModelTest.kt`, `TransitGuideUserActionsTest.kt`, `TransitSheetLandingTest.kt`

- [ ] **1. 실패하는 테스트:** 과제 6의 모델 계약(앞·뒤 시작, 사용자 조작 제외, 「답했다」 수명, 통지 분담)을 JVM 테스트로 쓴다.
- [ ] **2.** 구현한다. 창은 `TransferQuestionDialog` 관용구이고 전체 문장을 `paneTitle`로 준다. 보는 구간은 `TransitSheetReturnMemo`에 함께 싣는다.
- [ ] **3.** 문자열을 생성하고, 락 안에서 `android/README.md` 220행의 게이트를 돌린다. `npm run test:run` 통과.
- [ ] **4. 한소네 7에서 확인한다**(연결돼 있고 터미널 모드가 아닐 때): 창이 열릴 때 전체 문장이 한 번 나오는지, 「나중에」 뒤 커서. 두 번 읽히면 `PORTS.md`의 `ConfirmWindow` 처방을 옮긴다.
- [ ] **5.** `git commit -m "feat(A93): 안드로이드 구간 보기와 도착 알림창"`

### 과제 8: 정리, 리뷰, 문서

- [ ] **1.** `advance`·`advanceUntrackable`·`overview*`·`transitBriefingLegStatuses`의 소비자를 세 플랫폼에서 세어 0인 것만 지운다. 안드로이드가 쓰는 키는 `android-extra`로 옮긴다. 생성물을 다시 만들고 `npm run test:run` 통과.
- [ ] **2.** 리뷰 둘을 함께 맡긴다: `a11y-auditor`(웹·iOS 화면)와 전체 diff 코드 리뷰, 둘 다 fable·high. 맞는 결함만 그 자리에서 고친다.
- [ ] **3.** 설계 §7의 문서를 분배한다. `docs/FIELD-TEST.md`에는 「추정 도착 창이 뜬 때가 실제로 내리는 때와 맞는가」 한 행을 더한다.
- [ ] **4.** `main`에 fast-forward로 합치고 push한 뒤 배포된 웹에서 버튼 이름을 확인한다. iPhone이 연결돼 있으면 정식판·실험판 두 구성을 설치한다.
