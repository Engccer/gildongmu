# PATTERNS — UI·상태·채팅·도구층·빌드 구성의 상세 계약

`CLAUDE.md`가 **요지만 남기고 여기로 옮긴 상세 계약**이다(2026-09-02 문서 축소 — CLAUDE.md는 매 세션·매 리뷰어가 전량 읽으므로 규칙 한 줄만 두고, 근거·실사고·함정의 세부는 여기에 둔다). `CLAUDE.md`·`.claude/rules/*.md`의 항목이 `→ PATTERNS`로 끝나면 **그 코드를 수정하기 전에 같은 제목의 절을 읽는다**.

- 외부 통합(provider·route·envelope·좌표·영문 응답)과 **실시간 안내 세션**(도보·자동차·대중교통 안내의 판정·시트·톤·띠바)의 상세는 `docs/INTEGRATIONS.md`, 여기는 그 밖의 내부 계약(접근성 repo 디테일·위치·포커스·강등·검색·i18n·채팅·WebMCP·iOS 빌드 구성·안드로이드·CLI 릴리스·배포·운영 스크립트·공개 저장소 규율)이다. 안드로이드 앱의 함정은 안내 세션 것까지 `## 안드로이드` 한 절에 모은다.
- 여기 있는 것은 전부 실측으로 확정된 계약이고, 어기면 대개 **조용한 실패**(포커스 이탈·거짓 라벨·죽은 기능)가 된다. 설계 근거는 각 항목이 가리키는 spec이 정본이다.

---

## 접근성 repo 디테일

### 설정 화면의 헤딩은 주제 묶음 다섯에만 있고 설정 하나는 한 줄이다

**설정 화면의 헤딩은 주제 묶음 다섯에만 있고 설정 하나는 한 줄이다**(E59: iOS 메뉴 피커·토글, 설명 문장은 헤더 없는 이어지는 섹션의 footer / 안드로이드 `SettingsGroup`, 묶음이 바뀌는 자리에 포커스 받는 헤딩). 새 설정은 판정된 묶음에 넣고 가드 `settings-topic-sections.test.ts` 묶음표와 `SettingsRowsTest` 묶음표에 더한다.


### "내 주변" 결과 각 항목 이름은 `<h4>`

**"내 주변" 결과 각 항목 이름은 `<h4>`**(8종 nearby). 정적 정보 리스트라 발견 경로(버튼)가 없어 heading이 유일한 빠른 점프 수단(자동 등장 섹션과 동형). 계층: nearby 섹션 헤더 `h3` → 항목 `h4`(장소 상세는 장소명 `h2`→nearby `h3`→항목 `h4`). 정류소·역은 이름만 `h4`, 도착편 목록엔 heading 미부여(과잉). **신규 nearby 항목 이름은 `<h4>`로.** 예외: 보행 인프라 패널은 항목이 이름 없는 인프라 점이라 그룹 헤더만 `h4` 3개(음향신호기·횡단보도·점자블록), 항목 무헤딩(도착편 관례 동형).

### 한 줄 = 한 접근성 객체 (시각 목적 인라인 분절 금지)

**한 줄 = 한 접근성 객체 (시각 목적 인라인 분절 금지).** 한 항목의 한 줄(역명+노선+거리, 라벨+값)을 시각 스타일용 인라인 `<span>`(`opacity-70` 흐림, `text-xs` 작게, `font-medium` 라벨, `bg-accent` 배지, `ml-N` 간격)으로 쪼개면 **각 span이 별도 접근성 객체**가 되어 VoiceOver가 조각마다 멈춘다 — 한 항목 읽는 데 스와이프 여러 번(가운뎃점까지 별도 객체). Chrome 접근성 트리로 실측 확정. **수정 정본: `joinText(...)`(`src/lib/format.ts`)로 한 줄을 단일 텍스트로 합친다** — falsy 조각 자동 제거(선택 항목은 `cond && text`), 구분자는 쉼표(가운뎃점은 일부 SR이 단어로 낭독해 금지 — i18n 문자열도 같다: `i18n-messages.test.ts`가 6로케일을 스캔하고 **판정 축은 양옆 공백**이라 한국어 합성어의 가운뎃점(`관광·명소`)은 낱말 안이라 대상이 아니다). 의미 있는 배지(급행·환승·실내/외)는 장식이 아니라 정보이므로 **텍스트로 흡수**(제거가 아니라 합침). **인터랙티브 요소(`tel:` 전화 `<a>`·버튼·입력)는 별도 객체가 정상 — 절대 합치지 말 것.** 글로벌 CLAUDE.md "한 줄 = 한 접근성 객체" 정본.

### definition list(`<dl>/<dt>/<dd>`)는 단순 라벨-값에 금지

**definition list(`<dl>/<dt>/<dd>`)는 단순 라벨-값에 금지.** SR이 항목마다 "용어/정의" 역할과 콜론을 별도 낭독해 "표처럼" 읽힘. **평문 단일 텍스트** `<p>{`${라벨} ${값}`}</p>`로(콜론 제거). ⚠ 과거엔 `<span class="font-medium">라벨</span>`로 라벨만 볼드 처리했으나 **그 라벨 span도 별도 객체로 분절**되므로(위 "한 줄 = 한 객체") 라벨 볼드를 포기하고 라벨+값을 한 텍스트로 합친다. `<html lang={locale}>`가 있어 콘텐츠 언어 == 로케일이면 `lang` 속성 불필요, 다국어는 `prefersEnglish`로 현재 언어 하나만.

### 받아쓰기 엔진은 OS 버전이 정하고 둘 다 온디바이스다

**받아쓰기 엔진은 OS 버전이 정하고 둘 다 온디바이스다**(2026-08-19, 최소 지원 18 하향): `SpeechService`는 `SpeechEngine` 계약(`prepare → attach → run → finish/cancel`)만 알고, iOS 26+는 `AnalyzerSpeechEngine`(SpeechAnalyzer, 앱이 모델을 내려받는다), 그 아래는 `LegacySpeechEngine`(`SFSpeechRecognizer` + `requiresOnDeviceRecognition = true`). ⚠ **그 옵션 한 줄이 개인정보 3자 일치(웹 privacy "기기 안에서 처리"·PrivacyInfo·ASC 라벨)의 근거다** — 지우거나 서버 인식으로 폴백하면 세 문서가 동시에 거짓이 된다. 온디바이스 자산이 없는 언어·기기(`supportsOnDeviceRecognition == false`)는 `.onDeviceUnsupported`로 정직 실패하고, 앱이 그 자산을 내려받을 수 없어 준비 단계도 없다. 26 미만은 음성 인식 권한을 마이크와 별개로 한 번 더 묻는다(`.recognitionDenied`). 상태 전이·취소 세대·VO 차단·통지는 서비스에 남긴다 — 엔진에 옮기지 말 것. ⚠ **`SFSpeechRecognizer.requestAuthorization`·`recognitionTask` 콜백은 `@Sendable` 명시 필수** — 마이크 탭 클로저와 같은 계열로, 미표기 시 MainActor 격리를 상속해 TCC 백그라운드 큐에서 SIGTRAP(iOS 18.6 시뮬레이터 실측 크래시).

### 받아쓰기 시작 동작은 등록부가 맨 위 화면의 버튼 하나를 고른다

**받아쓰기 시작 동작(VoiceOver 두 손가락 두 번 탭)은 `HoldDictationButton`이 스스로 등록하는 등록부(`DictationTriggerRegistry`, `.dictationTriggerTarget`)가 가르고 판정은 Kit 순수 함수 `dictationTriggerResponse(inCall:micHot:candidates:)`다**(2026-11-16 E82 판정 10, 2026-11-28 3.0 정식판 졸업): 맨 위 화면의 버튼만, 받아쓰는 중인 버튼 먼저, 그다음 가장 나중에 나타난 버튼이다. 새 받아쓰기 버튼은 `HoldDictationButton`을 쓰면 자동으로 포함되니 별도 등록을 만들지 말 것. 새 경로 `externalToggle`은 버튼 탭과 같은 진입 `handleToggleTap`이고, 받아쓰기 설정이 홀드여도 외부 시작은 토글이며 그때 시작 직전에 `interruptVoiceOverSpeech()`(홀드 불변식 ①)를 부른다. 손가락 홀드 세션 중 외부 토글은 무시한다. ⚠ **SwiftUI App은 `NSPrincipalClass`를 무시한다**(앱 객체가 `SwiftUIApplication`이라 `UIApplication` 하위 클래스로 Magic Tap을 받는 길은 막혀 있다): 창·앱 객체의 `accessibilityMagicTapBlock`(iOS 17+)으로 받는다. ⚠ **손쉬운 사용 런타임이 실리기 전에는 그 블록의 getter가 없어 읽으면 죽는다** — 건 자리는 우리 쪽 `NSHashTable`로 센다. 받아쓰기가 없는 화면·통화 중(`CXCallObserver`)에는 `false`를 돌려 시스템 기본(음악 재생·정지, 전화 끊기)을 보존한다. 대상 버튼이 있는데 받지 않는 순간(준비·정리 중, 손가락 홀드 중)의 Magic Tap은 삼킨다(끝내려고 연달아 한 탭이 음악을 켜지 않게). ⚠ **다른 곳에서 녹음 중이면 삼킨다**: 나들이 받아쓰기는 모델이 쥐어 시트를 접거나 다른 시트가 덮어도 이어지므로, 화면에 버튼이 없어도 `SpeechService.isAnyActive`(`micHot`, 기본값 없는 인자)이면 조용히 삼키고(`.swallow`) 지금 화면의 쉬는 버튼도 켜지 않는다(두 번째 녹음 금지). 시스템에 넘기면 녹음 중에 음악이 켜진다. 단축어 동작 「받아쓰기 시작」(뒷면 탭 연결용)은 2026-11-17에 걷었다(두 번 탭으로 충분, 어디서든 검색으로 들어가는 길은 정식판 「음성 검색」 단축어). `isFrontmost`는 presented 사슬에서 `UISearchController`를 건너뛴다(검색 필드 편집은 화면을 덮는 시트가 아니다). 통화 감지 때문에 CallKit이 정식판에 링크된다(중국 스토어 제약은 반려되면 그때 판정, 위원장 2026-11-28). 볼륨 버튼은 App Store 심사 지침 2.5.9(표준 스위치 기능 변경은 거절)로 기각했다.

### 받아쓰기 중에 도착한 검색 결과는 통지·착지를 칸에 쥐었다가 녹음이 끝나면 낸다

**받아쓰기 중에 도착한 검색 결과는 목록만 그리고, 「검색 결과 N건」·진동·첫 결과 착지는 Kit `DictationDeliveryHold` 칸에 쥐었다가 받아쓰기가 대기로 돌아오면 한 번 낸다**(A78, 2026-12-05, 검색 탭 `SearchModel`·끝점 검색 `EndpointSearchModel`): 받아쓴 말이 있으면 그 말의 새 검색 제출이 칸을 비워 옛 결과는 영영 나가지 않는다. 판정은 결과가 도착한 그 순간에 클로저 `isDictating`으로 읽는다(그 화면의 `speech.phase != .idle` ∨ `SpeechService.isAnyActive`). ⚠ 뷰가 `onChange`로 세운 거울 값을 쓰지 말 것: 관찰은 다음 화면 갱신에야 돌아 받아쓰기를 누른 직후의 결과가 샌다. ⚠ 그 화면의 받아쓰기만 보면 안 된다: 단축어 진입은 탭 트리를 새로 만들어 버려진 옛 `SearchModel`의 검색이 새 화면의 녹음 중에 끝난다(설계 리뷰 검출). 순서 보장(「받아쓴 말 → 새 검색이 칸을 비움」이 「대기 관찰 → 칸 해제」보다 먼저)은 `SpeechService.stop()`의 `phase = .idle`과 반환 사이, `onTranscript`와 `submit` 사이에 `await`가 없어서 성립한다. 거기에 `await`를 넣으면 옛 결과가 받아쓴 말보다 먼저 나간다. 이미 걸린 첫 결과 착지는 대입마다 받아쓰기 중이면 그만둔다. ⚠ 화면을 떠나며 받아쓰기를 폐기하는 대기 복귀(`onDisappear`의 `speech.cancel()`)도 `phase == .idle`이라 칸을 풀어 버린다: 떠날 때 칸을 먼저 비운다(코드 리뷰 검출). 가드 `a78-a79-dictation-hold-guard.test.ts`. → spec `2026-12-05-dictation-search-hold-design.md`

**안드로이드(2026-12-05)**: 칸(`:kit` `DictationDeliveryHold`)은 화면이 아니라 `SearchViewModel`·`EndpointPicker`에 둔다(다른 탭에 있는 동안에도 결과는 그쪽에 온다). 술어는 앱 전체 표식 `DictationActivity.anyActive` 하나다: 세션 생성 자리의 활성 훅이 세션마다 켜고 끄고, 그 화면의 세션도 그 안에 있다. 모델 다운로드 대기(`Preparing`)는 마이크가 없어 넣지 않는다. 해제는 화면이 표식을 모으다 거짓이면 내고(처음 설 때도 돈다), 떠날 때(`onDispose`, 구성 변경 제외) 비운다. 순서 보장은 세션 종결의 `setPhase(Idle)` → 전사 전달 → `submit`의 칸 비우기가 한 메인 스레드 호출 안에서 끝나고 수집 코루틴은 다음 메시지에 재개해서 성립한다. ⚠ 「음성 검색」 바로가기(A79)의 새 소식 미확인 읽기(`isConfirmed`, IO)는 `AppSession.take` 앞에 둔다: `take`가 효과의 키(`pending`)를 바꿔 그 뒤에 멈추면 탭 리셋 전에 효과가 취소된다. 가드 `DictationHoldSourceGuardTest`. → spec `2026-12-05-and-dictation-hold-design.md`

### 화면을 띄울지 말지를 가르는 판정은 동기로 한다

**화면을 띄울지 말지를 가르는 판정은 동기로 한다**(2026-08-19, 도보 안내 종료 화면): 비동기 판정은 화면을 띄운 뒤 지워 깜빡임과 VO 착지 경합을 만든다. `BeaconModel`은 `PedometerService.startLiveUpdates`로 라이브 누적을 들고 있다가 종료 순간 `WalkHealth.isMeaningfulWalk`(50m)를 동기로 판정하고, 스와이프·VO escape는 종료 화면을 지우지 않고 시트를 **최소화**만 하며(`isMinimized`, 2026-08-22 N1), 소거는 시트 닫기 버튼의 명시 `clearArrival()`뿐이다 — sheet set 클로저 안에서 바인딩을 되돌리지 말 것. 세부는 spec `2026-08-17-walk-arrival-health-summary-design.md`.

### 채팅 산문 블록은 언제나 한 접근성 객체이고, 장소 언급이 있으면 이름 링크 + 로터다

**채팅 산문 블록은 언제나 한 접근성 객체이고, 장소 언급이 있으면 이름 링크 + 로터다**(E72 위원장 판정 4, 2026-10-17 — 종전 "1개=블록 버튼" 갈래는 일반 사용자에게 직관적이지 않아 버렸다): 언급 수와 무관하게 이름마다 인라인 링크(`InlineTargets`, 시각 탭) + 로터 커스텀 액션 "○○ 상세 보기"(VO). 링크·로터 규칙은 아래 「로터 동작은 화면에도 보인다」 절. 근거는 같은 답변의 렌더 카드뿐이라(`chatPlaceMentions`) 카드 없는 답변(장소 앵커 모드)엔 아무것도 붙지 않는다. nearby류 self-fetch 렌더 4종(소아 진료·아이 놀 곳·둘러보기·무장애)은 서버가 `places`(`src/lib/nearby-place.ts` 투영 ↔ Kit `PlaceProjection.swift`)를 함께 실어 iOS가 장소 카드로 디코딩한다 — **새 nearby 도구에 렌더를 달면 이 투영도 함께 싣는다**(안 실으면 iOS에서 그 답변만 상세 진입이 죽는다). 카드 활성화·블록 활성화 모두 상세 **시트**(닫기 버튼, "물어보기" 숨김)로 열고, 닫으면 연 원점(카드·블록)으로 포커스를 복원한다(`focusedOriginKey`). **말풍선 안 구획(카드 묶음·출처)은 헤딩으로 나눈다**(`sectionHeading`, 수 포함 "장소 N곳"·"출처", 빈 묶음엔 금지) — 산문 → 카드 → 출처 경계가 VO 선형 읽기에서 안 들렸다(위원장 실기기 2026-08-17). 웹 `SourceList`는 "출처 " 접두 텍스트가 같은 역할.

### 경로 브리핑의 역 진입점은 이름 조인이고 줄은 전부 `Text`로 남는다

**경로 브리핑의 역 진입점은 이름 조인이고 줄은 전부 `Text`로 남는다**(E45, spec `docs/superpowers/specs/2026-09-18-briefing-station-entry-design.md`). 판정은 Kit 순수 함수 `transitBriefingStations(legs, row:)`(`TransitBriefingStations.swift`) 하나이고 앱은 라벨 언어만 얹는다(`briefingStationActions`, `RouteBriefing.swift`). 안드로이드는 `:kit` `TransitBriefingStations.kt` 미러 + 역 이름 누르기와 TalkBack 작업 메뉴이고 메뉴 순서는 등장 순이다(2026-09-23, 상세는 `android/README.md`).

- ⚠ **대상 역을 `stops.first`/`stops.last`로 고르지 말 것.** 서버 `toLegStops`가 이름·좌표 무효 항목을 `flatMap`으로 떨어뜨리므로 목록의 첫·마지막이 조용히 중간역이 되고, 그때 열리는 역은 줄에서 들린 역이 아니다(provider `previousStopName`이 같은 이유로 정규화 비교를 거친 뒤에만 쓴다). **줄에서 들린 이름으로 조인하고**(`normalizeStopName` 재사용, 자체 정규화 금지) **조인 실패는 진입점 0**이다. 승차는 앞에서부터·하차는 뒤에서부터 찾는다(같은 역을 두 번 지나는 노선에서 어느 통과인지가 갈린다).
- **`.walk` 줄의 대상은 `legs[i+1]`이 아니라 다음 non-walk leg의 승차역**이다 — 서버가 도보 줄의 행선지 이름을 그 술어로 유도하므로(`odsay.ts:413-423`), 게이트가 같은 술어를 써야 도보가 연달아 나오는 응답에서 "같은 이름인데 한 줄에만 진입점"이 생기지 않는다. 그 leg에 `toName`은 실리지 않으므로 `fromName` 하나를 보는 것이 곧 "줄에 들린 이름" 게이트다(실호출 66쌍 불일치 0).
- **진입은 역 이름 링크(시각 탭, E72)와 로터 커스텀 액션(VO)이고 역 개수는 링크·액션 수만 정한다.** 링크는 상세 열기뿐이고(전화는 라벨이 상태로 갈려 로터에만), 링크 순번은 `actions` 순번이다(`stationRow`가 같은 순서로 이름을 넘긴다). 로터 선언은 **역순**이되 역별 묶음을 만든 **뒤** 전체를 뒤집어야 쌍 순서까지 함께 뒤집힌다(`actions.flatMap{open, call}.reversed()` — `actions.reversed().flatMap`으로 옮기면 "A 전화 → A 상세"가 된다).
- **소비자는 옵트인이고 기본은 꺼짐이다**(`TransitRouteRows.stationEntry`, 클로저 옵셔널). `TransitAltRoutesSheet`(대중교통 안내의 「다른 경로 보기」)는 같은 뷰를 쓰지만 `navigationDestination`이 0건이라 켜면 **아무 일도 일어나지 않는 액션**이 선다(스크린 리더 사용자에게 무반응 액션은 진단 불가한 고장). 미리 조회가 후보마다 도는 것과 "시트 안 장소 상세는 닫기 버튼 필수"(E33) 우회도 같은 기본값이 막는다. ⚠ Bool 게이트와 push 클로저를 나눠 두면 "켜졌는데 클로저가 없다"는 조합이 생기므로 **하나로 합친다**.
- **전화 액션은 저장소 상태와 무관하게 상시이고 라벨만 갈린다**(직통 `transitGuide.callStation` / 대표번호 `…Representative`). 액션을 상태로 거르면 "번호 없음"·"찾는 중"·"조회 실패"가 전부 **액션 부재**로 뭉개진다(헌장 §1 3-state). 안내 시트 경유역 로터도 같은 계약이다(E44 §5.5 개정, 라벨은 이름 없는 `ios.place.call` 계열 — 행 이름이 곧 역명이다).
- **통지·진동은 한 창구를 지난다**(`callStationPhone`, `StationPhoneStore.swift`): 번호면 걸고 **통지하지 않으며**(전화 앱 전환이 응답. 단 `tel:` URL 조립 실패나 전화 앱 거부는 조회 실패와 같은 `.failed` 통지 — `announceStationPhone`), 없음·모름·실패는 `.high` 통지 + 진동. ⚠ **모름(`nil`)은 세 상태를 겹쳐 들고**(조회 전·첫 조회 중·6분 축출) 아무도 다시 조회하지 않으면 "찾고 있습니다"가 영영 거짓이라, **통지 전에 `resolve`를 킥오프**해 문장이 사후적으로 참이 되게 한다. 판정은 Kit `briefingPhoneAnnouncement`이고 호출부는 그 키를 **리터럴 `switch`로 되받는다**(`appLocalized(변수)`는 `check-xcstrings-keys.mjs` 대조를 우회한다).
- **저장소를 읽는 자리는 하위 뷰다**(`BriefingStationRow`) — 라벨 계산이 `phoneStore.result`를 읽으므로 그 읽기가 `TransitRouteRows` 본문에 있으면 번호 도착·30초 재확인·6분 축출마다 브리핑 전체가 다시 그려진다(E44 리뷰 M5와 같은 경계). 미리 조회는 **그 줄의 역만** 넘긴다(`prefetch(stops: [action.stop], …)` — `leg.stops`를 그대로 주면 leg 하나에 12~20건이 돈다).
- **라벨의 역 이름은 그 줄이 쓴 언어**다(앱 언어가 아니다). 술어는 구간 줄·하차 줄과 같은 `transitLegUsesEnglish` 하나라 줄이 한국어로 떨어지면 라벨도 함께 떨어진다. ⚠ 역 이름에 "역" 접미가 없다(ODsay 정차역 이름 원문) — 낭독은 "천호에 전화 걸기"다.
- **iOS 빈 이름 판정은 `transitBriefingName`을 공유한다.** `.whitespacesAndNewlines`로 비어 있는지만 가르고 정상 값은 원문을 보존한다. 구간·도보·하차 문장, 영문 자격, 로터 조인 입구가 같은 술어를 지난다. `normalizeStopName`의 `.whitespaces`는 개행을 남기므로 조인 정규화만으로 부재를 판정할 수 없다.
- 저장 응답은 `node scripts/verify-briefing-station-join.mjs --from-corpus <dump.json>`으로 구성·동치 판정과 실제 Kit 조인을 함께 재검증한다. `--lang` 생략은 저장 언어이고 명시 불일치·`--out` 병용은 실패다. 이 모드는 env·provider·네트워크를 사용하지 않으며 원본과 수집 시각을 보존한다. 과거 응답 재검증을 신규 실호출 증거로 표시하지 않는다.
- **가드**: `src/lib/__tests__/briefing-station-entry-guard.test.ts`(①~⑦ 판정 + 라벨 언어). ⚠ 술어는 **구조**를 봐야 한다 — 구현 리뷰 실측에서 표면만 보던 넷(옵트인 기본값·액션 상태 분기·로터 역순·줄이 `Text`로 남는지)이 되돌림을 통과시켰다.

### 내 주변 탭 동작은 기존 판별선을 재사용한다

**내 주변 탭 동작은 기존 판별선을 재사용한다**(E65 2026-10-05·E72 2026-10-17, spec `2026-10-05-nearby-rotor-actions-design.md` §2·§3): 장소 하나인 행은 `PlaceRow` 묶음(E72부터 밀기 버튼), 장소가 여럿인 문장은 장소마다 이름 링크 + 「○○ 상세 보기」.

- **`PlaceRow` 묶음은 `SearchView.swift` `PlaceRowActions` 하나다**(E72에서 밀기 버튼으로 전환, 아래 「로터 동작은 화면에도 보인다」 절) — 「주변 상황」 행도 이것을 단다. 순서 가드(`e72-visible-actions-guard.test.ts`)가 `SearchView.swift`를 읽으므로 수정자를 다른 파일로 옮기지 않는다. 버튼형 「주변 확인」(안내 시트)은 붙이지 않는다(`rowActionsAskAbout` nil).
- **문장 속 대상은 문장을 파싱하지 않고 불릿 구조에서 뽑는다**(Kit `overviewDetailTargets`, `buildOverviewLines`와 같은 순서·같은 이름 함수). 뷰는 `zip(bullets, lines)`로 한 줄에 대상들을 역순 선언한다. 옵트인 재료가 없는 항목·버스 정류소는 대상이 아니다(죽은 액션 금지).
- **역 제목 동작(E72부터 밀기 버튼)은 E45 창구를 그대로 지난다**: 라벨 `stationCallLabel`(브리핑과 공용), 동작 `callStationPhone`, 노선 힌트 Kit `nearbyStationLineHint`, 역 Place `transitStopPlace`, 이름 언어 `subwayStationEnglishLines`(헤딩과 같은 판정). 전화 액션은 늘 있다(위원장 판정 2026-10-05).
- ⚠ **앵커 목록의 「여기까지 길찾기」는 장소 상세의 `showsDirectionsEntry`를 따른다** — `SubwayNearbyView`·`BusNearbyView`의 `directionsEntryAllowed`는 기본값 없는 인자다. 안내 시트·길찾기 탭 스택 안의 상세에서 연 목록이 프리필을 내면 그 화면이 파괴된다(E45 spec §7). 환경값으로 넘기지 않는다(스택 안 push로의 전달이 검증되지 않은 기제).
- **push한 화면(장소·역 상세, 노선 정류소)에서 돌아온 등장은 다시 조회하지 않는다**(A64 위원장 판정 2026-10-17 지하철역·버스·둘러보기, A66 같은 날 아이 놀 곳·무장애·소아 야간진료·문화행사: 내 주변 목록 일곱 화면 전부): `.task`가 복귀마다 다시 돌아 "N곳" 완료 통지가 복귀 커서 낭독과 겹친다. 판정은 Kit `NearbyLoadCore.appear()` 한 곳이고 화면은 `.task { await model.appear() }` + push한 화면의 `.onAppear { model.notePushed() }`만 한다(화면별 건너뛰기 분기 금지). 표식은 목록이 있을 때만 서고 한 번 소비된다. 상태로 막으면(`if case .loaded`) 탭 전환 복귀의 실시간 재조회까지 사라진다. 낡은 도착 시각은 새로고침이 받는다.
- 가드 `src/lib/__tests__/e65-nearby-rotor-guard.test.ts`.

상세를 띄운 채 탭이나 앱을 떠났다 돌아와 뒤로 가는 복귀도 "상세에서 돌아온 것"이라 생략한다(표식에 시간 상한 없음, 낡은 도착 시각은 새로고침, A64). 소아 진료의 진료 상태도 A64의 버스 도착 시각과 같은 판정이다(상세에서 돌아와도 갱신하지 않고, 낡은 값은 새로고침이 받는다, A66).

### 로터 동작은 화면에도 보인다 (E72)

**로터 동작은 화면에도 보인다**(E72 위원장 판정 2026-10-17, spec `2026-10-17-e72-visible-row-actions-design.md`): VoiceOver 전용 지름길로 남은 동작을 일반 터치 사용자도 쓰게 한다. 자리마다 둘 중 하나다.

- **장소 하나인 `List` 행은 밀기 버튼**(`placeRowSwipeActions`, 역·정류소 제목도 같은 배치). iOS가 같은 버튼을 VoiceOver 동작 목록에 넣으므로 그 행에 `accessibilityActions`를 겹쳐 두지 않는다(동작이 두 번 선다). ⚠ **밀기 수정자는 행의 뿌리(행이 `NavigationLink`면 그 링크)에 단다** — `swipeActions`는 `List` 행에 붙어야 서므로 링크 라벨 안쪽(`PlaceRow` 본문)에 두지 않는다. 그래서 `PlaceRow`는 동작을 달지 않고 호출부가 단다. **`List` 밖(채팅 카드 `ScrollView`)은 같은 묶음을 로터로**(`placeRowActions`). 판별선은 화면 종류가 아니라 "그 행이 `List` 행인가"다.
- **배치**: 오른쪽 밀기 = 전화 걸기 → 여기까지 길찾기(적극적 행동), 왼쪽 밀기 = 주소 복사 → 물어보기(역 제목은 상세 보기, 버스 정류소 제목은 오른쪽에 여기까지 길찾기 하나). ⚠ **iOS는 밀기 버튼을 오른쪽 밀기(leading) 묶음부터 VoiceOver 동작 목록에 올리고 묶음 안은 선언 순이다**(실기기 관측) — 들리는 순서를 바꾸는 손잡이는 선언 순서가 아니라 버튼을 어느 묶음에 두는가다. 관측 빌드는 왼쪽 밀기 수정자를 안쪽, 오른쪽을 바깥에 걸어 "바깥 수정자가 먼저"라는 해석과 갈리지 않으므로 **거는 순서도 그대로(왼쪽 → 오른쪽) 둔다**. 그래서 들리는 순서는 전화 → 여기까지 길찾기 → 주소 복사 → 물어보기(역은 전화 → 여기까지 길찾기 → 상세 보기)이고, 같은 묶음을 로터로 그리는 채팅 카드는 이 순서의 역순으로 선언한다. 끝까지 밀면 첫 버튼이 실행되므로 **끝까지 밀기는 첫 버튼이 되돌릴 수 있을 때만 켠다**: 오른쪽은 늘 끔(전화는 앱의 `tel:` 열기에 iOS 확인창이 뜨는지 버전마다 달라 왔고, 여기까지 길찾기 프리필은 앞선 조회를 지우고 자동 조회를 낸다), 왼쪽은 켬(주소 복사, 도로명이 없을 때의 물어보기는 채팅 시트를 열 뿐 보내지 않는다, 상세 보기는 화면 이동).
- **목록 행에는 카카오맵·네이버 지도 딥링크가 없다**(판정 2). 딥링크는 장소 상세의 보조 출구다.
- **한 줄 안에 여는 대상이 있으면 그 이름에만 링크**(`InlineTargets.linked` + `inlineTargetTaps`, 자체 스킴 `gildongmu-inline-target`, URL엔 순번만): 둘러보기 「한눈에 보기」 문장·경로 브리핑 지하철 줄·채팅 산문 블록·대중교통 안내 시트 상태 문장(역 정체성 결박은 「안내 시트에서 장소 상세는 중첩 시트 하나」 절). 줄은 `Text` 하나(한 접근성 객체)이고 낭독 라벨은 그대로이며, VO 진입은 **같은 대상 목록**에서 다는 로터다(링크 순번 = 대상 순번). 대상이 하나든 둘 이상이든 같다 — 줄 전체를 버튼으로 만들지 않는다. 줄 글자에 "버튼"을 넣지 않는다. 링크는 **긴 이름부터** 걸고 이미 걸린 범위와 겹치면 건너뛴다(「강남구청」 안의 「강남」). ⚠ `Text` 안 링크가 VO 객체를 쪼개는지는 실기기 판정이다 — 쪼개지면 `.accessibilityElement(children: .combine)`이 처방이고 실측 전엔 넣지 않는다.
- **안드로이드는 같은 일을 `a11y/InlineTargets.kt`의 `InlineTargetText`로 한다**(B21, 2026-12-28). 이름 범위는 `:kit` `InlineTargetSpans.kt`가 정하고, 글자에는 색과 밑줄 스팬만 입힌 뒤 손가락이 닿은 자리를 글자 상자와 견줘 이름을 가린다.
  - ⚠ Compose의 `LinkAnnotation`은 링크마다 누를 수 있는 자식 노드를 만들어(foundation 1.12.1 `TextLinkScope.LinksComposables`) 줄을 조각낸다. 부모에서 시맨틱을 지워도 키보드 포커스 대상은 남는다.
  - ⚠ Compose는 밑줄 스팬도 접근성 글자에 싣는다. 그래서 시맨틱에는 꾸미기 전 글자를 준다.
  - ⚠ 터치 탐색이 켜져 있으면 이름 누르기를 받지 않는다. 누르기 동작이 없는 줄을 두 번 탭하면 시스템이 줄 위 한 점에 터치를 흉내 내어(AOSP `TouchExplorer.onDoubleTap`) 그 점의 이름이 열린다. 화면 읽기의 길은 작업 메뉴다. 한소네의 엔터와 스페이스-엔터도 이런 줄에서는 줄 한가운데에 실제 터치를 넣는다(2026-12-28 한소네 7).
- 가드 `src/lib/__tests__/e72-visible-actions-guard.test.ts`(밀기 배치·딥링크 부재·호출 수 = 수정자 수·링크와 로터의 같은 대상).

### 도보·자동차 안내 시트의 정보 띠는 줄을 키울 뿐 더하지 않는다 (E81)

**제목·「지금 여기는 어디?」 아래부터 「안내 종료」 위까지의 공간을 남은 거리 1 : 지금 할 행동 2 : 다음 예고 1로 나눈다**(위원장 판정 2026-11-10, `BeaconTrackingSheet`의 `InfoBand`·`bandWeight`, 수식어 `GuideInfoBand`). 없는 줄의 몫은 지금 할 행동이 받아 화면 가운데는 언제나 지금 할 행동이다(간략 안내의 상태 문장 포함). 자동차 「현재 도로」·주석 줄은 띠가 아니다: 큰 띠 셋의 자리가 도보와 자동차에서 같아야 한다.

- **띠 전체가 한 접근성 객체다**: 높이만 키우면 객체의 틀은 글자 둘레에 머물러 빈 곳을 짚어도 읽히지 않는다. `contentShape` + `.accessibilityElement(children: .combine)`으로 자식 `Text` 하나를 합치고(라벨은 `distanceText`의 낭독 라벨이 그대로 올라온다), 착지 바인딩은 그 바깥에 붙인다. 그래서 띠는 착지 헬퍼 `focusTarget` 안에서 붙고(착지 가드가 잠근 호출 문자열을 바꾸지 않는다), 착지 대상이 아닌 다음 예고만 직접 붙인다.
- ⚠ **띠 높이는 재는 값 둘이 가라앉은 뒤 한 번 계산한다**: 고정 줄 높이는 재지 않고 `목록 내용 높이 - 띠의 실제 높이`로 얻는데, 두 값은 한 배정에 대해 서로 다른 순간에 갱신된다. 바뀌는 즉시 계산하면 새 띠 높이와 옛 내용 높이가 짝지어져 배정이 끝없이 자라고 메인 스레드가 멈춘다(실기기 실측: 경로가 잡히는 순간 화면이 얼었다). `scheduleRebalance`가 120ms 뒤 최신 요청 하나만 계산한다.
- **높이 합산은 지금 렌더되는 띠만**(`bandExists`): `onDisappear`로 지우면 목록이 화면 밖 행을 내릴 때도 지워지고, 윗줄과 상태 문장이 같은 칸을 번갈아 쓸 때 새 값이 옛 줄의 소멸에 지워진다.
- **「안내 종료」 두 배 높이는 도보·자동차 시트뿐**(`GuideStopButton(tall:)`, 기본값 없음). 추가 버튼(승차 전 도보 선언·여정 단계)은 종전 높이로 그 위에 서 맨 아래 자리가 흔들리지 않는다.
- 큰 글자에서 띠의 자연 높이가 배정보다 크면 그만큼 넘쳐 목록이 스크롤된다(글자를 줄이거나 자르지 않는다).

### 안내 시트 제목은 밀기 버튼과 경로 새로고침을 든 첫 행이다 (E74·E75)

**안내 시트 제목은 섹션 헤더가 아니라 섹션 첫 `List` 행(`GuideTitleActionsRow`)이다**(spec `2026-10-19-e74-guide-title-actions-design.md`, 정식판 졸업 `2026-10-27-e75-guide-sheet-refresh-design.md`): `swipeActions`는 행에만 붙기 때문이다. 제목 `Text`에 헤딩 trait, 같은 행 오른쪽에 작은 아이콘 버튼(도보·자동차는 경로 새로고침 `GuideRefreshButton`, 그다음 접기). 읽기 순서는 제목 → 경로 새로고침 → 접기다(동작 버튼이 제목 왼쪽이면 헤딩 점프가 버튼을 건너뛰고 목적지보다 버튼이 먼저 들린다).

- **배치는 E72 원칙 그대로**: 오른쪽 밀기(leading) 묶음이 먼저 들리므로 경유지(추가·바꾸기·삭제)를 오른쪽에, 목적지 바꾸기·장소 상세 보기를 왼쪽에 둔다. 거는 순서는 왼쪽(안쪽) → 오른쪽(바깥). 끝까지 밀기는 두 묶음 다 끈다(되돌릴 수 없다).
- **「전화 걸기」(E90)는 오른쪽 밀기 묶음의 첫 선언이라 VoiceOver 동작 목록의 첫 항목이다.** 번호는 `StartRequest`·`GuideDestination`을 타고 세션으로 들어가지 않는다. 목적지를 고르는 자리가 그때 든 번호를 Kit `PlacePhoneBook`(UserDefaults, 열쇠는 이름 + 좌표 4자리, 200곳)에 적고(`noteDestinationPhone`·`GuideDestination.notePhone()`), 시트가 제목의 이름·좌표로 찾아 제목 행 동작과 `guideDestinationPlace(phone:)`에 같은 값을 준다. 그래서 목적지를 바꾸면 새 목적지 번호가 잡히고, 제목이 승차 정류장·환승역으로 바뀐 세션(승차 전 도보)은 열쇠가 맞지 않아 번호가 없다. 빈 번호는 적지도 지우지도 않는다(투영 `Place`의 빈 번호는 「모른다」일 수 있다). 채팅 카드는 서버 렌더의 `destPhone`을 적는다. 길찾기 탭이 목적지를 정문으로 승격하면(A11) 고른 장소의 번호를 정문의 이름·좌표로도 적고, 역은 적지 않는다(운영사 대표번호이고 안내 시트의 목적지 상세는 역 상세로 열리지 않는다).
- **서지 않는 동작은 버튼이 없다**(대중교통의 경유지·새로고침, 간략 안내·최종 접근의 새로고침, 여정의 목적지 바꾸기). 누를 수 없는 이유가 있는 자리에 죽은 버튼을 두지 않는다.
- **경로 새로고침은 `canRequestDifferentRoute`(상세 안내 중·최종 접근 전)에서 늘 선다** — 목록 안 「경로 다시 조회」(E69)가 서던 국면을 덮어 그 버튼은 없다(같은 일을 하는 버튼 둘 금지). 최종 접근·간략 강등으로 사라질 때 커서가 그 위였으면 소실 복구(`presentInfoRows`의 `.refresh`)가 첫 정보 행으로 옮긴다. 조회 중에도 라벨은 그대로이고, 누른 순간의 접수 문장(`.high`)이 상태 신호다.
- **경로를 바꾸는 제목 행 동작은 전부 새 경로의 첫 정보 행에 앉는다**(목적지·경유지 바꾸기는 검색 시트가 닫힌 뒤, 경유지 삭제·새로고침은 조회·통지가 끝난 뒤). 실패는 무이동.
- **사용자 선언 조회는 자동 조회의 길을 타되 사용자 조회 규칙을 따른다**(`BeaconModel.requestDifferentRoute` → `fetchProposal(declared: true)`): 신선도는 공유하지만 **자동 재조회 예산(세션 5회)은 보지도 세지도 않는다**(예산이 바닥난 뒤의 유일한 수동 출구). 이탈 조건·첫 점 거부·회차당 한 번 실패 문장은 따르지 않는다(첫 점은 받고 고지하며 그때는 방향 머리말을 뺀다, 누른 순간 접수 통지, 실패는 `.high`로 매번 — 누른 동작이 무반응이 되지 않게). 다른 조회가 도는 동안에도 버튼은 남고 누르면 접수 문장만 다시 말한다. 경로 복귀(`backOnRoute`)는 선언 조회를 버리지 않는다.
- **「지금 여기는 어디?」는 조망 창 하나다**(`GuideOverviewSheet`의 `showsHereSurroundings`, 도보·자동차 시트만): 진행(구간 목록·대안 경로) 뒤에 「주변 상황」 헤딩과 **지금 위치** 주변이 잇는다. 좌표는 `currentCoordinate(force: true)`이고 수동 위치를 거치지 않는다(실시간 안내는 실좌표). 주변 모델은 창(셸)이 소유하고 창이 열릴 때 한 번 조회한다. 행 `.task`에 걸면 행이 화면에 들어올 때마다 다시 측위·조회해 「더 보기」가 접히고 상세에서 돌아온 등장도 재조회된다(A64와 같은 축). 대중교통 시트의 역 앵커 주변, 도착 화면의 목적지 앵커 주변은 그대로다(대중교통 「진행 상황」은 A93에서 없앴다).
- **안드로이드의 도보·자동차 시트도 같은 계약이다**(B16, 2026-12-28: `requestDifferentRoute`·`canRequestDifferentRoute`·`HereSurroundingsRows`). 다른 점은 둘이다. 제목 행 동작은 밀기 버튼이 아니라 제목 메뉴이고, 「지금 여기는 어디?」의 좌표는 안내 중인 위치 흐름이 아니라 `LocationStore`가 새로 잰다. 주변 조회는 세션이 들고(`GuideSession.hereLookup`) 창을 열 때 한 번 조회한다. 장소 상세를 열면 시트 컴포지션이 사라지기 때문이다.
- 가드 `guidance-gate-drift.test.ts` §9(졸업 플래그·종전 메뉴·옛 키 0건, 행 생성 두 자리, `requestDifferentRoute` 호출 한 자리), `reroute-button-visibility-guard.test.ts` ①(예산 비참조), `guide-sheet-landing-guard.test.ts`(소실 복구 집합).

### 순서 바꾸기 로터 액션은 Kit `Reorder` 한 판정(`availableMoves`·`moved`)과 앱 `reorderActions`·`announceReorderPosition`·`keepFocusAfterMove` 한 벌을 쓴다

**순서 바꾸기 로터 액션은 한 판정과 한 벌의 앱 배선을 쓴다**(E67 고정한 최근 항목·E66 탭 순서, 2026-10-05, spec `2026-10-05-reorder-rotor-actions-design.md` §1·§2).

- 이동은 「맨 위로」(index ≥ 2)·「위로」·「아래로」, 할 수 있는 이동만 낸다(`Reorder.availableMoves`). `.accessibilityActions` 빌더는 선언 역순으로 노출되므로 아래로 → 위로 → 맨 위로 순으로 선언한다. `swipeActions`에 넣지 않는다.
- **이동 기준은 화면에 보이는 고정 순서다**: 고정 토글은 화면 자리를 유지하므로 한 방문 안에서 화면과 저장의 고정 순서가 어긋날 수 있다. 핸들러는 화면 배열의 고정 부분열로 옮긴 순서를 `reorderPinned*`에 넘기고 **돌려받은 저장 배열을 화면 배열로 채택**한다.
- 저장 불변식: 고정 블록은 사용자 지정 순(새 고정은 블록 끝), 저장 형식·키는 그대로다. 고정 블록을 시간·이름으로 다시 정렬하는 쓰기를 더하지 않는다(웹 `recent-searches.ts`·`:kit`도 정렬 없음).
- 통지 「{position}번째로 옮겼습니다」는 `.high`다(커서가 같은 행에 남아 라벨이 다시 읽히지 않으므로 이 통지가 이동의 유일한 증거). 채택으로 행이 화면 밖으로 뛰면 600ms 뒤 가시화 → 300ms → 대입을 1회 한다(`keepFocusAfterMove`).

### 자동 등장 보조 섹션은 region 랜드마크 유지

**자동 등장 보조 섹션은 region 랜드마크 유지**(`<section aria-labelledby>`+`useId`+`<h3 id>`). 버튼 없이 조용히 fetch되어 나타나는 섹션(`AirQuality`·`StationMeta` 류)은 region이 **유일한 발견 수단**이라 "불필요한 region" 아님. ⚠ 죽은 코드 청소 시 이 `aria-labelledby`·`useId` 제거 금지. **버튼으로 펼치는 패널은 버튼이 발견 경로라 `<div>` 유지**. 판단 규칙: "사용자가 직접 펼쳤나(버튼·div) vs 조용히 나타났나(자동·region)".

### 실브라우저 접근성 게이트(`npm run test:a11y`)

`tests/a11y/`가 프로덕션 빌드를 Chromium으로 띄워 axe(WCAG 2.0~2.2 A·AA 태그, `best-practice`는 헌장 §2와 충돌해 뺀다)로 감사한다(D27, webfortd 이식, spec `docs/superpowers/specs/2026-09-26-a11y-browser-gate-port-design.md`). critical은 0이어야 하고, serious는 화면 키별 `{ruleId: count}` baseline(`tests/a11y/axe-serious-baseline.json`)보다 늘거나 새 규칙이 나오면 실패, 줄면 권고 로그만 낸다. 대상은 정적 5(`/ko`·`/en`·`/ko/about`·`/ko/privacy`·`/ko/offline`)와 상태 4(검색 결과·장소 상세·내 주변 허브·길찾기 결과)다.

- **baseline 갱신은 파일 직접 수정**이다(자동 갱신 스크립트 없음). 감소 로그를 보고 숫자를 내리고, 새 위반은 고치는 것이 기본이다. critical은 baseline으로 넘기지 않는다: 고칠 수 없으면 그 테스트를 `test.fixme`로 표시하고 이유를 적는다.
- **fixture 물리기**: 상태 화면은 `isolateNetwork(page, fixtures)`(`tests/a11y/network.ts`)가 외부 출처를 끊고 `/api/**`를 pathname으로 fixture에 대응시키며, 없는 경로는 502로 답한다(라우트의 실제 실패 계약이라 실패 문장 화면도 감사 대상). 새 상태 화면을 넣을 때 필요한 응답만 `tests/a11y/fixtures.ts`에 더하고, 감사 전에 그 화면에 도달했는지 단언한다(단언이 없으면 복원이 깨져도 홈을 감사하고 초록이 된다). 실호출은 0이다. ⚠ fixture가 없는 자동 등장 섹션(장소 상세·허브의 "내 주변" 목록 등)은 실패 문장 상태로만 감사된다. 성공 상태의 목록·`<h4>` 구조는 이 게이트 밖이다.
- **결정론의 세 받침**: 게이트가 보는 키 환경변수 17개는 `playwright.config.ts`가 더미 값으로 전부 켠다(`.env.local` 유무와 무관, 그 밖의 변수는 고정하지 않는다), 서버는 게이트 전용 포트 3100이고 떠 있는 서버를 재사용하지 않는다(`reuseExistingServer: false`, 병렬 worktree의 3100을 재사용하면 남의 빌드를 감사한다), 서비스 워커는 차단(`serviceWorkers: "block"`, 워커가 가로챈 요청은 `page.route`에 안 보인다). 셋 중 하나를 빼면 baseline이 머신마다 달라진다.
- ⚠ **`?dir=` 복원은 폼만 채운다**. 길찾기 결과를 보려면 "경로 조회"를 눌러야 한다(프리필과 다른 진입, §프리필 진입과 `?dir=` 복원).
- ⚠ **실기기 판정을 대체하지 않는다.** axe는 표준 위반(대비·계산된 접근명·중복 id 등)만 보고, 헌장 §2 과잉 ARIA·"한 줄 = 한 접근성 객체" 분절·포커스 착지·낭독 순서는 못 본다. 그 축은 jsdom 계약 테스트·`a11y-auditor`·실기기 VoiceOver 몫이다.

---

### 한소네의 홀드 키는 실제 터치 다운·업이고 엔터는 접근성 누르기다

안드로이드 받아쓰기 「길게 누르기」(B22)를 넣기 전에 한소네 7에서 키마다 앱에 무엇이 오는지 `dumpsys input`으로 쟀다(2026-12-05). 백스페이스-스페이스-2는 커서 자리에 터치 다운을 넣고 다시 누르면 업을 넣는다. 누르는 시간은 사용자가 정하므로 손가락 홀드와 같은 길을 탄다. 백스페이스-스페이스-엔터는 탭 뒤 약 1초 누름이라 시간이 고정이고, 스페이스-엔터는 터치 탭이다. 엔터는 접근성 누르기라 터치 이벤트가 없다.

그래서 홀드 버튼은 `pointerInput`으로 누름을 받고, 접근성 누르기(TalkBack 두 번 탭, 한소네 엔터)는 짧은 누르기(사용법 안내)로 간다. 누름은 처음 단계(`PointerEventPass.Initial`)에서 받아 소비한다. 그러지 않으면 `OutlinedButton` 안의 누르기가 길게 누른 뒤 놓음을 탭으로 한 번 더 받아 안내가 녹음 끝에 겹친다. 그래도 버튼의 누르기가 오면 손가락 누름이 끝나고 600ms 안의 것은 거른다. 밀기는 한소네 키로 낼 수 없다.

대본은 녹음 여부를 낭독이 아니라 시스템 녹음 기록(`dumpsys audio`의 `rec start`·`rec update`·`rec stop`)으로 판정한다. 같은 녹음 id를 다시 쓰면 시작이 `rec update`로만 남는다.

## 내 주변·위치·포커스

### iOS 주소 요청은 측위 전부터 같은 세대를 소유한다

`DirectionsAddressState.Request`를 측위 await 전에 발급하고 역지오코딩 완료까지 그대로 전달한다. `DirectionsModel`의 취소·필드 변경은 부모 Task와 세대를 함께 무효화한다. 주소 한글·영문은 요청 언어가 아직 유효할 때 한 번에 커밋하고, 이전 요청의 `finish`는 최신 로딩 상태를 지우지 않는다. `hasLoaded`는 성공적으로 수용한 커밋에서만 설정한다. 함수 내부에서만 세대를 발급하면 취소 뒤 늦은 측위가 새 주소 요청을 만드는 경로가 남는다. 테스트는 `DirectionsAddressStateTests`와 `ios-endpoint-state-guard.test.ts`다.

위치 표시줄은 표시용 `observedAuthorization`·`observedAccuracy`를 읽고, 측위·안내 판정은 기존 실시간 snapshot을 읽는다. 수동 위치 우선순위와 직전 좌표가 남은 실패 정책은 별개 계약이다. `NearbyOverlayCopy.locationFailure`와 서버 `defaultFailure`는 구분하며 경유 정류소 수는 `.routeStops`로 통지한다.

### iOS "내 주변" 화면도 공유 상태 머신으로 만든다

**iOS "내 주변" 화면도 공유 상태 머신으로 만든다**(2026-07-31 골격 추출, 위 웹 규칙의 iOS 판): Kit `NearbyLoadCore<Payload>`(좌표 소스 `.current`/`.none`·`coverage` `.korea`/`.none`·`fetch`·`willCommit`·`onEvent` 주입)+`RevealWindow`(더 보기 창)+앱 `nearbyAnnouncer`(이벤트→VO 통지)·`NearbyOverlayDescriptor`(`.list`/`.plain`/`.absentCapable` 팩토리, init 봉인)·`NearbyStateOverlayView`. **`load()` 상태 머신 복붙 금지** — 모델은 core 껍데기(phase 포워딩+load 위임)이고 도메인 고유물(fetch·통지 문구·부가 상태)만 남긴다. 전이표 정본은 스펙 `docs/superpowers/specs/2026-07-31-ios-nearby-skeleton-design.md` §5, 계약은 `NearbyLoadCoreTests`가 못 박는다(신규 도메인도 이 스위트에 케이스 추가). ⚠ 취소는 코어가 2겹(오류형+`Task.isCancelled` 커밋 게이트)으로 흡수해 상태·통지를 억제한다 — 껍데기에서 재구현 금지. descriptor는 `.nearbyStateOverlay { }` 안에서 매 렌더 생성(캐싱하면 언어 전환 고착).

### 위치 스토어(`src/lib/geolocation.ts` 싱글턴)에는 TTL이 없다 — "지금 어디 있는가"가 답의 일부인 조회는 전부 `{force:true}`다

⚠ **이 스토어에는 TTL이 없다 — "지금 어디 있는가"가 답의 일부인 조회는 전부 `{force:true}`다**(2026-08-08 실보행 발견). 한 번 `ready`가 되면 force 없이는 세션 내내 **같은 좌표**가 나오므로, 사용자가 이동한 뒤의 조회는 조용히 옛 자리를 출발지로 삼는다. 오류도 빈 결과도 아니라 그럴듯한 응답이 와서 실패가 보이지 않는다(이탈해서 누른 재조회가 출발점에서 같은 경로를 다시 받아 온 실사고). 판별선은 "이 조회의 답이 사용자 위치에 의존하는가"이지 "새로고침 버튼인가"가 아니다 — 안내 시작·이탈 재조회·ETA 갱신이 전부 여기 해당한다. 그래서 `useRouteGuide`의 `fetchGuideRoute(force)`는 **기본값 없는 필수 인자**다([[no-default-for-safety-parameters]]). 반대로 순위 가중용 근접 블렌딩처럼 정밀도 요구가 낮은 조회는 캐시가 옳다.

### 그 사이에 세 번째 축이 있다: 나이 상한

**그 사이에 세 번째 축이 있다: 나이 상한**(`LocateOptions.maxAgeSeconds`, 2026-08-16 A7). 길찾기 조회는 수단을 바꿔 가며 여러 번 도는 화면이라 매번 force면 매번 최대 15초를 기다리고, 캐시면 앱을 켜고 처음 잰 좌표가 세션 내내 출발지가 된다. **3분보다 낡았을 때만** 정밀 재취득한다(`DIRECTIONS_ORIGIN_MAX_AGE_SECONDS`). 나이를 재려면 좌표에 취득 시각이 있어야 해서 `Coord.at`(epoch **초**)이 그때 생겼다 — ⚠ **없으면 "나이 불명"이고 신선하지 않은 것으로 본다**(나이 없는 캐시를 신선으로 치면 수명 무한이던 종전 동작으로 되돌아간다). iOS는 이 축이 스토어 자체에 있다(`LocationFixPolicy.freshTTL` 60초 + `canReuseCachedFix`) — 두 값이 다른 것은 드리프트가 아니라 계층 차이다.

### 화면이 요청하지 않은 측위는 표시 상태를 흔들지 않는다

⚠ **화면이 요청하지 않은 측위는 표시 상태를 흔들지 않는다**(`silent`, 2026-08-16 D19). 수동 위치 이동 판정은 포그라운드 복귀마다 `force:true`로 도는데, 그때 공유 스토어가 `locating`으로 후퇴하면 그 좌표를 쓰는 섹션이 통째로 **언마운트·재마운트**된다(포커스 이탈 + 재fetch). `silent`는 `ready`를 유지한 채 좌표만 갈고 실패해도 직전 좌표를 남긴다. ⚠ **그래서 silent 실패 뒤에는 옛 좌표를 받을 수 있다** — 그것이 안전한 이유는 `Coord.at`이 있고 판정 자격이 나이 상한(10초)을 보기 때문이다(옛 fix는 `undecidable`로 떨어진다). 두 기능이 서로를 떠받치므로 한쪽만 되돌리지 말 것.

### 측위 실패 뒤 직전 좌표는 "옛 위치"다

**측위가 취득 실패로 끝났는데 직전 좌표가 있으면 "옛 위치"다**(stale-origin, 위원장 판정 2026-09-23, spec `docs/superpowers/specs/2026-09-23-stale-origin-disclosure-design.md`). 위치 주장은 신선·옛 위치·없음 셋이고, 옛 위치는 "마지막으로 확인한 위치, 주소, N분 전"(표시줄·길찾기 칸 같은 문장 함수, 웹 `LocationBar`·`DirectionsView` / iOS `staleLocationText` / 안드로이드 `StaleWords`)으로 말하며 길찾기는 그 좌표로 계속하고 완료 통지 뒷문장으로 밝힌다. 권한 거부·대략적 위치는 옛 위치가 아니다(사용자가 고칠 설정이 있다).

- **판정 단위는 "좌표를 쓴 뒤 취득 실패가 있었는가" 표식 하나이고, 내리는 자리는 스토어에 좌표를 쓰는 곳 하나다**(iOS `didUpdateLocations`의 `stored = fix`, 안드로이드 `stored` 세터. 표식 이름은 iOS·안드로이드 `failedSinceLastStore`, 웹은 `denied`+`last` → `staleFixOf`, 경과 계산은 Kit `staleFixAge` 미러). ⚠ **"실패 시각 > 측정 시각" 비교는 쓰지 않는다** — 측정 시각은 수신보다 최대 10초 앞서므로 2초 표시용 측위 실패 직후 다른 화면의 측위가 성공해도 옛 위치가 남는다(설계 리뷰 H1). 웹은 성공이 상태를 `ready`로 통째로 바꿔 같은 뜻이다(`denied`의 가산 필드 `last`, 판정은 순수 모듈 `stale-origin.ts`의 `staleFixOf` — 여러 테스트가 `@/lib/geolocation`을 통째로 목킹해 거기 두면 런타임에 죽는다).
- **표시줄과 길찾기 칸은 옛 위치 전이를 측위 없이 따라간다**(다른 화면의 성공·실패): 웹 칸은 스토어 파생(`useGeolocation`+`staleFixOf`, 주소는 좌표 키 캐시 `useCurrentAddress`), iOS는 `.onChange(of: staleFix?.fixedAt)` → `syncFromStore`·`syncCurrentFromStore`, 안드로이드는 `staleChanges` 구독. ⚠ 옛 위치를 **뷰 태스크 키**로 두지 말 것 — 태스크 안의 측위 실패가 키를 바꿔 자기를 취소한다(iOS 구현 리뷰 H-1). 전이 때 다시 재면 실패와 성공이 번갈아 서로를 부르는 측위 반복이 된다. 표식이 바뀌면 주소를 먼저 비운다(다른 좌표의 주소가 옛 위치 문장에 실리지 않게).
- "N분 전"은 렌더 시점의 지금으로 계산하고 옛 위치인 동안 1분 이내로 다시 그린다(웹 `useClockWhile`, iOS `TimelineView(.everyMinute)`, Compose 틱). 완료 통지 문장은 조회 시점 경과로 굳힌다(live region 문장이 1분마다 바뀌면 그때마다 다시 낭독된다).
- 웹 WebMCP `resolved.from/to`는 현재 위치 끝점이면 출력 시점 파생 라벨이다 — 조회를 시작한 렌더의 클로저에는 옛 위치 판정·주소가 아직 없다.
- iOS 배선은 소스 가드 `stale-origin-guard.test.ts`가 잠근다(옛 위치 분기가 좌표 분기보다 앞, `stored` 쓰기 한 자리가 해제). ⚠ 한계: 웹·안드로이드 안내 스트림은 공유 스토어에 쓰지 않아 안내로 회복해도 복귀 표시줄은 출발 전 좌표를 옛 위치로 말한다(BACKLOG E43 후속).

### "내 주변" 섹션들(현재 10개)은 홈이 아니라 허브 뷰(`NearbyHub`, `?panel=nearby` URL+History 연동)에 있다

**"내 주변" 섹션들(현재 10개)은 홈이 아니라 허브 뷰(`NearbyHub`, `?panel=nearby` URL+History 연동)에 있다**(2026-07-30 옴니박스 IA 재편 — 홈은 "길찾기"·"내 주변" 칩 2개로 축소). 허브 안 각 패널은 닫기·Esc·아코디언으로 접는다(`nearby-panel-store.ts` 싱글턴 + `useNearbyPanel`). `claim()`/`close(restoreFocus)`. **포커스 비대칭**: 직접 닫기·Esc는 `restoreFocus=true`(trigger 복귀), 다른 패널이 점유 가져가 자동 닫힐 땐 `false`. ⚠ 채팅 오버레이가 열린 동안은 `engaged:false`로 패널 Esc 비활성(스택된 전역 Esc 경합 — [[stacked-global-esc-listener-conflict]]. 현재 허브 안 채팅 경로 없음 — 재도입 시 적용).

### 둘러보기는 세 요청(조망·장면·목록)을 한 fetch로 묶어 한 번에 커밋한다

**둘러보기는 세 요청(조망·장면·목록)을 한 fetch로 묶어 한 번에 커밋한다**(iOS `AroundNearbyModel` ↔ 웹 `AroundNearby.tsx`의 `fetchAround`, 2026-08-22 M4·B9): 완료 시점이 다른 로드를 따로 커밋하면 늦게 온 쪽이 포커스를 끌어간다(착지는 위치 문장 1회가 계약). 조각별 실패는 payload 안에 남겨 그 자리에 실패 문장으로 — `NearbyLoadCore`는 "payload가 있다/없다"만 본다. "한눈에 보기" 반경은 `OVERVIEW_RADIUS_M` **한 상수**(1km, 실호출 근거 spec §5)이고 불릿마다 다른 "가까운"을 쓰면 조망만 듣는 SR 사용자에게 브리핑이 거짓이 된다. 자동 펼침 장면(`SurroundingsSceneAutoSection`)은 트리거·닫기·착지가 없고 헤딩이 유일한 발견 경로다 — 버튼형(`SurroundingsSceneSection`, 안내 시트)은 종전 계약 그대로. 웹은 `useNearbyFetch`가 `ok`·`json()`만 읽는 점을 이용해 세 응답을 **합성 Response 하나**로 돌려준다(셋 다 실패해야 `error`, 전 키 부재만 `empty`, 조각 실패는 payload 안 플래그로 그 자리 문장). 불릿 문장은 `src/lib/overview-lines.ts` ↔ Kit `buildOverviewLines` ↔ CLI `formatNearbyOverview` ↔ 안드로이드 `:kit` `LocationNarrative.kt` 4벌 미러(템플릿은 `whereAmI.overview.*` 한 곳, 조사만 코드). 종전 "현재 위치 확인"(`WhereAmI`·`buildLocationNarrative`·`whereAmI.narrative.*`)은 웹·Kit 모두 삭제됐고 `/api/where-am-i`는 CLI·채팅 계약이라 남아 있다 — 웹 둘러보기에 되살리지 말 것. iOS의 "이 위치에 관해 물어보기" 버튼도 웹엔 없다(홈 범용 채팅·상세 앵커 채팅이 그 자리 — 의도된 비대칭). 장면·목록의 장소 행은 `requestOpenPlace`로 상세를 연다(자동 펼침 장면은 `showPlace={false}` — 패널 헤딩이 이미 같은 위치 문장이다).

### iOS 목록 포커스 이동은 "가시화 → 지연 → 경합 해제 → 대입 → 검증 → 1회 재시도"가 정본

**iOS 목록 포커스 이동은 "가시화 → 지연 → 경합 해제 → 대입 → 검증 → 1회 재시도"가 정본**(정본 구현 `SearchView.landFirstRowFocus`·`DirectionsEndpointSearchView.landFirstCandidateFocus`, 선례 `ChatConversationView`). **동기 대입 한 줄은 실패한다** — `List`의 오프스크린 행은 AX 트리에서 컬링되고, 대상이 트리에 없으면 SwiftUI가 대입을 조용히 되돌린다(대상이 화면 밖이면 무이동, 걸치면 엉뚱한 행 착지라 증상이 갈려 원인이 안 보인다). ⚠ **함정 셋**: ①`.accessibilityFocused($binding, equals:)`에 **`Bool` 바인딩을 여러 행에 붙이지 말 것**(나머지 행 전부가 포커스를 주장한다 — **항목 정체성 옵셔널 바인딩**이 정본) ②**`scrollTo` 인자는 포커스 키와 다르다**(포커스는 복합 키, `ForEach` 정체성은 원시 id라 복합 키를 넘기면 가시화가 조용히 실패한다) ③**시뮬레이터로는 검출 불가**(AX 트리는 어느 행이 포커스를 주장하는지 보여 주지 않는다) — 실패 시 가설 패치를 반복하지 말고 `ChatFocusDiag` 로그로 실착지를 확정한다. **"내 주변"·"이 장소 주변"은 공유 계층 `nearbyFocusOnLoad`/`NearbyFocusLander`를 쓴다**(복붙 금지). 그 계층의 계약 셋: **첫 로드에만 착지**(새로고침은 사용자가 그 버튼에 커서를 둔 채 일으키는 행동이다), **`anchor` 미지정**(`.top`을 주면 sticky 섹션 헤더가 네비게이션 바 뒤로 잘린다), **결과 통지 완료를 기다리지 않는다**(`awaitAnnouncementFinish` 부활 금지).

**정본이 둘이다(2026-09-11 A35) — 대중교통 안내 시트(`TransitTrackingSheet.landControlFocus`)만 위 시퀀스의 3단 위에 있고, 그 밖(검색·길찾기 검색·내 주변)은 종전 2단 그대로다.** 위 정본대로 고친 A19(2026-08-22)가 실승차 두 세션에서 1/6~5/6이었기 때문이고(spec `docs/superpowers/specs/2026-09-11-transit-station-to-place-and-landing-design.md` §1.1), 로그가 갈라낸 기제는 셋이다: ①오프스크린 컬링(가설 — `actual=nil`은 "대입이 되돌아감"과 "VO 커서가 바인딩 없는 요소에 있음"을 구분하지 못한다) ②VoiceOver 자체 재배치(헤더로 되돌아간 실패 4/4가 전경 복귀·시트 등장 14초 안 — screen-changed가 우리 대입 뒤에 오면 덮는다) ③트리거 결손(대상 뷰의 `.task`가 착지를 불러 대상이 실현되지 않으면 시도 자체가 없다 — 로그 성공률은 실현된 시도만의 것). 3단 시퀀스: **실현 관측**(`landingTarget` 헬퍼가 `.accessibilityFocused`·`.id`·onAppear/onDisappear를 한 번에 달고, 관측값은 `@State` Set이 아니라 **비관찰 참조 카운트 상자** — Set이면 스와이프마다 시트가 재렌더되고 뷰 교체 시 onAppear/onDisappear 순서 역전으로 빠진다) → **실현될 때까지 반복 가시화**(아직 없는 id에 `scrollTo`는 조용히 무효, 전 대상 — 종전 "상단 버튼은 첫 화면 안" 전제가 거짓) → 대입 → **100ms 단위 늦은 검증**(600·900·1200ms 체증, 확정 즉시 종료·대상 소멸 즉시 `vanished`) × 3 → 실패 시 **전 대상 공용 폴백 통지** `.high`(그 자리에서 낭독됐을 라벨, `vo` 커서가 이미 대상이면 침묵). **착지 트리거는 상태 변화**(`reboardPickerActive`·`aboardStep` onChange)이고 대상 뷰의 `.task`가 아니다. **배경·모달 위에선 시도하지 않는다**(E36 배경 폴로 국면 전이가 배경에서도 나므로 그대로 두면 전부 실패로 기록돼 판정 축을 오염시키고, 장소 상세·검색 시트 위에선 커서가 모달 안이라 폴백만 낭독을 끊는다 — `deferredLanding`이 전경 복귀·`onDismiss`·시트 닫힘에 한 번, 진행 중 착지도 배경 전환이 끊고 이월, 최소화는 List `onDisappear`가 Task를 끊는다). `controlExists`는 `phaseControls`의 바깥 분기(untrackable·지방버스)까지 본다 — 아니면 그 화면에 없는 문장을 폴백으로 낭독한다. 계측 `controlFocus target= landed= actual= attempts= elapsedMs= rendered= reason=<ok|notRendered|stolen|vanished|background|modal|cancelled> vo="…"`가 다음 로그 회수의 판정 축이다(`vo`와 그 침묵 가드는 DEBUG·EXPERIMENTAL 안 — 졸업 시 게이트 이동). 다른 화면으로의 **승격 조건은 실승차 성공률**(BACKLOG §2 A35 행)이다 — 그 전엔 두 정본을 합치지 않는다.

### 그 시트의 착지 대상은 기본이 상태 문장 행이다 (E38, 2026-09-12)

⚠ **착지 대상은 A35 재설계와 다른 축이다**(E38 위원장 판정 2026-09-12): 대중교통 안내 시트 착지의 **기본 대상은 상태 문장 행**(`SheetControl.status`)이다 — 시트 진입도, 국면 전이도, 역 선택 취소 복귀도, 목적지 전환 확정·취소도. 하차 도착도 다음 행동 버튼이 아니라 "하차 지점 도착. …" 문장이다(A93부터 그 앞에 도착 창이 서고, 창이 떠 있는 동안은 착지하지 않다가 「나중에」 뒤에 앉는다). 동기는 착지 성공률이 아니라 **읽기 순서 비용**이었다(피드백 4, 2026-09-11 실승차): 액션마다 커서가 컨트롤로 튀는데 확인하고 싶은 정보는 그 위에 있어 매번 되짚어 올라가야 했다.

예외는 **자기 질문을 여는 화면**이다 — 그 자리는 착지 낭독이 곧 질문이라 상태 문장으로 옮기면 무엇을 고르는지 모른 채 목록 위에 선다: 역 선택 헤딩(`reboardPrompt`)·어디까지 다시 찾을지 묻는 헤딩(`recoveryGoal`, E97 실험 구성)·급행 확인 헤딩과 그 답 문장(`expressPrompt`·`expressBlocked`)·차량 선택 라벨(`waitingLabel`). aboard 시작(E71)으로 열린 첫 시트 한 번도 차량 선택 라벨이다(`consumeAboardStartLanding` 일회성 표식, 띠바 복귀는 상태 문장). ⚠ **국면 전이 중 →waiting 하나가 그 예외에 걸린다**(위원장 판정 2026-09-12 2차): 도착하는 화면이 차량 선택 목록이고 "이미 탑승" 흐름이 같은 목록에 **다른 문으로** 들어가면서 라벨에 착지하므로, 두 문의 착지를 맞춘다. 그래서 전이 판정은 Bool이 아니라 "기본 `status` + 예외 하나"를 돌려주고(`phaseTransitionLanding` ↔ 웹 `landsOnLabel`/`lands` 두 술어), 목록이 서지 않는 갈래(지방버스·추적 불가·역 선택 단계)엔 라벨이 없어 기본값으로 떨어진다(`controlExists(.waitingLabel) ? .waitingLabel : .status` ↔ 웹 `waitingLabelRef.current ?? statusRef.current`). 그 밖의 남은 대상은 목적지 전환 상태 행(`destChangeStatus`)과 잘못 내림 복구 상태 행(`recoveryStatus`, E78), 넘겨 본 화면의 구간 줄(`legLine`, A93: 보기 버튼은 누를 때마다 뜻이 바뀌어 커서를 둘 수 없다)이다. 종전 대상 `advance`·`changeBoarding`·`boardAlready`·`title`은 enum·웹 ref에서 함께 사라졌고, 띠바 복귀의 `minimize`도 E57(위원장 판정 Q1 2026-09-30)로 사라져 띠바 복귀가 상태 문장이 됐다(iOS만. 웹엔 띠바가 없다). 소스 가드 `transit-landing-guard.test.ts`가 그 집합을 잠근다.

⚠ **`waitingLabel`은 역할이 둘이고 축이 다르다**(a11y 감사 M3): ⓐ pickVehicle·→waiting의 **질문 라벨**과 ⓑ 폴링으로 후보 행이 사라졌을 때의 **목록 안 제자리 복구**(spec `2026-08-04-transit-guidance-design.md` §13.4). ⓑ는 강탈 없는 복구라 성격이 다르다 — ⓐ를 다른 대상으로 옮기는 사람이 ⓑ까지 옮기면 폴 한 번에 커서가 목록 밖으로 튕긴다(헌장 §5 "목록 밖 포커스는 강탈 금지"). 소스 가드가 ⓑ의 대상을 따로 잠근다.

⚠ **"다음 행동 버튼은 한 번 스와이프 아래"는 사실이 아니다**(a11y 감사 H2): 시트 행 순서가 상태 문장 → **경유역 목록** → 국면 컨트롤이라, 목록이 접혀 있어도 두 번이고 펼쳐 두었으면 정차역 수 + 2번이다. 판정을 수락하게 만든 전제라 문서·주석을 사실대로 고쳤고, 그 비용이 하차 도착에서 수용 가능한지는 실승차가 답한다(BACKLOG §2 A35 실승차).

⚠ **착지 대상이 한 자리로 몰리면 테스트 검출력이 조용히 0이 된다** — "착지했다"와 "애초에 거기 있었다"가 구별되지 않아 전이 착지를 통째로 지워도 초록이다(변이 주입 실측). 웹 테스트는 **누르기 전에 그 컨트롤로 커서를 옮겨**(`clickFocused`) 실기기 경로를 재현한다. 그것으로도 부족한 자리가 있다: →waiting 전이는 **목록 포커스 소실 복귀가 같은 자리로 되돌리는** 중복 경로라 결과 단언이 어느 경로 덕인지 구별하지 못한다(후보 행을 고르면 제거된 행의 blur가 오지 않아 `listHadFocusRef`가 참으로 남는다) — 그런 자리는 결과가 아니라 **구조를 소스 가드로** 잠근다(웹 컴포넌트도 소스로 읽는다).

### 도보·자동차 안내 시트의 첫 착지는 첫 정보 행이다 (E57, 2026-09-30)

**도보·자동차 시트(`BeaconTrackingSheet`)가 열리거나 이어질 때의 착지는 첫 정보 행**이다(위원장 요청 2026-09-30: "최상단 헤딩이 아닌 남은 거리 행"). 순서는 남은 거리 → 윗줄(이탈·최종 접근 문형) → 상태 문장(간략)이고(`firstInfoRow`, 없으면 착지하지 않는다. 제목으로 올리지 말 것), 열림(시작과 모든 인계)·재조회 성공·경로 전환 채택·경유지 삭제·목적지/경유지 변경·소실 복구가 전부 `requestInfoLanding` 한 입구를 지난다. **띠바 복귀도 새로 열림과 같다**(위원장 판정 Q1 2026-09-30, 종전 접기 버튼 착지와 `returnedFromBand` 표지 삭제, 대중교통은 상태 문장·나들이는 상태 행으로 함께 바뀌었다). 도보는 새로 열림과 띠바 복귀가 경로 유무로 저절로 갈린다(조회 중이면 기다리고 경로가 있으면 곧장). 종료 화면(도착 문장)·체중 입력 뒤(요약 문장)는 종전 그대로다. 제목 착지(`landTitleFocus`)를 되살리지 말 것. 소스 가드 `guide-sheet-landing-guard.test.ts`.

⚠ **시트가 뜬 순간 남은 거리 행은 아직 없다.** `start()`가 `status = .tracking`(시트 표시)을 세운 뒤 첫 수용 fix가 경로 조회를 트리거하고, 조회가 끝나야 `mode = .detail`·`remainingText`가 선다. 그래서 착지는 `model.awaitingRoute`가 false가 될 때까지 미룬다(상한 20초).

⚠ **착지는 안내 모델이 낸 통지가 모두 끝난 뒤다.** 뒤따르는 포커스 이동이 `.high` 통지를 끊지 않는다는 실측은 없다. 첫 안내를 담은 시작 요약·재조회 요약·이탈 경고·잠금 해제 때 갚는 문장이 착지 낭독에 잘리면 다시 오지 않는다. 판정은 **모델이 연다**(`BeaconModel.announcementsSettled` = 모델의 지연 슬롯 `DeferredAnnouncer.hasPending`이 비었고 ∧ 세 모델 공용 게시 장부 Kit `GuideAnnouncementLedger`에 끝나지 않은 통지가 없다). 장부는 안내 VoiceOver 게시의 한 창구 `GuideSpeechOutput.postVoiceOver`가 적고, `announcementDidFinishNotification`의 문장(`String`·`NSAttributedString` 둘 다)이 같으면 지운다(끝까지든 끊겼든). ⚠ 시트가 통지 끝 신호를 직접 들으면 앱의 아무 통지 끝이나 조건을 채우고(앞 주기 통지 끝이 미룬 요약보다 먼저 착지시킴), 시트가 전이별로 "통지를 냈는가"를 짐작하면(시각 인자) 갚을 통지가 없는 복귀에서 오지 않을 신호를 상한까지 기다린다. 두 결함이 같은 계층에서 연달아 나와 판정을 모델로 옮겼다(spec §3.3.1, 1판은 문자열 대조, 2판은 전이 시각 뒤 끝난 통지 하나). ⚠ **복귀 착지는 시트의 scenePhase가 아니라 모델 신호**(`foregroundReturnSeq`, `.active` 분기 머리의 `defer`)에서 시작한다: 루트가 모델에 복귀를 전하는 순서와 시트의 scenePhase 순서는 정해져 있지 않다. 복귀 상환은 인계 유무와 무관하게 `.high`다(앱 활성화 순간 기본 우선순위는 잠식된다). 상한 12초(대기 시작부터). 장부 항목은 15초 만료로 **대기 상한보다 길어야** 한다(같으면 대기 전 게시한 통지가 먼저 만료되어 짝 실패가 `settled`로 거짓 통과한다, 가드가 두 상수를 잠근다). 이월된 도착·걸음 요약 착지도 같은 대기 계층(`requestInfoLanding(note:target:)`)으로 상환 뒤다(따로 두면 대기 중 사용자 이동 판정이 빠져 옮긴 커서를 끌고 온다), VoiceOver 꺼짐·운전자 채널(기기 음성이라 장부에 없다)은 기다리지 않는다. 계측 `speechWait=settled|cap open=N|none`, 실험판 `announceFinish type= matched= text=`(끝 신호 형·짝 실측. E57은 2.0에 실렸고 확인은 출시 뒤 §2 E57 ② 관찰이다. 안내 중 이 줄이 한 번도 없으면 끝 신호가 오지 않는 것).

⚠ **기다린 뒤 끌어내리면 사용자가 옮긴 커서를 빼앗는다.** 대기 중 VoiceOver 초점 이동 신호(`elementFocusedNotification`)가 오면 착지하지 않는다(대기 뒤 첫 이동 한 번은 시스템 배치로 보고 제외. 시각 창만으로 가르지 말 것, 배경 중 제외). 바인딩으로 판정하면 바인딩 없는 버튼 사이 이동을 못 본다. 사용자가 누르지 않은 **자동 채택**은 착지하지 않는다(커서가 사라지는 정보 행·새로고침 버튼 위였을 때의 소실 복구만, `presentInfoRows` 전이). 사용자가 누른 「경로 새로고침」 채택은 새 경로의 첫 정보 행이다(`differentRouteAdoptedSeq`, E75).

⚠ **커서를 정보 행에 앉히면 그 행이 사라지는 전이를 함께 설계해야 한다.** 제목은 늘 있어 이 문제가 없었지만 남은 거리 행은 이탈 확정·최종 접근 진입·간략 강등에서 사라진다. 판정은 바인딩의 nil 전이가 아니라 **정보 행 집합(`presentInfoRows`)이 바뀌는 순간 커서가 사라진 행에 있었는가**다(대중교통 A47 iOS가 국면 전이 시점에 바인딩을 읽는 것과 같은 축). 복구 착지도 같은 커밋의 통지가 끝난 뒤다.

⚠ **자식 시트 안에서 일어난 전이는 그 시트가 닫힌 뒤 착지한다**(조망 프리뷰 채택·검색에서 고름·장소 상세를 읽는 동안의 도착. `landAfterDismiss` + `onDismiss`, 대중교통 `deferredLanding` 동형). 콜백은 시트가 떠 있을 때 불리고, 모달 뒤의 행에 대입하면 조용히 되돌아간다.

⚠ **배경 경계는 대입 시점의 실제 앱 상태로 가른다**(`UIApplication.applicationState`, 모델 `isForeground`와 같은 식). Task가 잡은 `@Environment` scenePhase는 대기 뒤 낡는다. 배경으로 내려가면 진행 중 착지·대기를 끊고 이월하고, 복귀 착지는 갚는 발화 뒤다.

⚠ **커서가 앉는 행은 매 fix 바뀌면 안 된다**: 남은 거리 행은 띠바와 같은 10m 갱신 값(`bandDistanceMeters`)을, 경유지 잔여는 같은 규칙의 `shownWaypointMeters`를 쓰고 같은 문장은 다시 대입하지 않는다(띠바 설계 리뷰 M7과 같은 기제, 격자 반올림은 경계에서 오간다). 착지 바인딩은 옵셔널 enum 하나(`focusedRow: SheetFocus?`)를 헬퍼 한 자리(`focusTarget`, 가시화 키 `.id` 동반)에서 단다. 실행기는 2단 정본 + `scrollTo`다(3단은 대중교통 시트만, 승격 조건은 A35 실승차 성공률). 정보 행의 착지 실패는 폴백 통지를 내지 않는다: 폴백 문장이 곧 그 행의 값이라 같은 순간의 통지와 겹친다. 판정은 실험판 로그 `sheetFocus sheet=beacon … landed= waitedMs= reason=`(나들이는 `sheet=outing target= landed= attempts= vo=`, 대기·사유 필드 없음).

### 안내 시트에서 장소 상세는 중첩 시트 하나(`detailPlace`)로 열고, 산문 속 역 언급은 이름 링크 + 로터 액션이다

**안내 시트에서 장소 상세는 중첩 시트 하나(`detailPlace`)로 열고, 산문 속 역 언급은 이름 링크 + 로터 액션이다**(E33, 2026-09-11 · 링크는 E72 2026-10-17, spec `docs/superpowers/specs/2026-09-11-transit-station-to-place-and-landing-design.md` §1.2·§4.2). ⚠ **"시트 위 시트 금지"라는 전제는 N1 M3의 오독이다** — M3가 기각한 것은 장소 상세가 이미 시트로 떠 있는 경로(채팅·내 주변)에서 **루트 안내 시트**를 자동으로 올리는 것이고, 안내 시트 **위에** 장소 상세를 중첩 시트로 올리는 것은 2026-08-12 §2가 채택한 현행 정본이다(제목 행 밀기 버튼 "장소 상세 보기", 「다른 경로 보기」 시트도 같은 계층). 그래서 `TransitTrackingSheet`는 `showPlaceDetail: Bool` 대신 `.sheet(item: $detailPlace)` 하나를 두고 목적지(`guideDestinationPlace`)·지하철 경유역(`transitStopPlace` — `name`은 한국어 조인 키, `nameRoman`에 영문, `category` "지하철역"으로 `isStation` 통과)이 같은 시트를 지난다. NavigationStack push를 고르지 않은 근거는 선례 일치·시스템 포커스 복원(⚠ 이 repo에서 미검증 — BACKLOG §2 E33 ②가 블로킹 판정)·레이아웃 무변경. **지하철 leg의 경유역 행은 행 전체가 버튼**(단일 `Text` 라벨 그대로 — 헌장 §4)이고 전화는 오른쪽 밀기 버튼(E72, 끝까지 밀기 꺼짐, VoiceOver가 꺼져 있으면 결과 문장 알림창), **상태 문장은 뷰 불변 + 역 이름 링크 + 역 언급 수만큼 `.accessibilityActions`** — 줄 전체를 버튼으로 만들지 않는다(폴마다 언급 수가 오가 Button↔Text가 갈리면 포커스가 얹힌 줄이 15초마다 파괴·재생성된다, 헌장 §5). ⚠ 링크는 **역 정체성(`viaStops` 순번)에 결박**한다 — 링크 글자와 여는 역이 같은 렌더의 값이라 문장이 폴마다 바뀌어도 누른 이름의 역이 열린다. 노선 이름은 피할 낱말로 넘긴다(`avoiding`, 「신림선」 안의 「신림」). 액션 라벨은 descriptor 키 `openStation`(다른 descriptor와 같은 언어 규칙 — ⚠ "영문 없으면 라벨 전체 ko"는 iOS에서 성립하지 않는다: 렌더러가 줄 언어를 `koFallback` 계측에만 쓰고 포맷은 앱 카탈로그라 en 세션 + 영문 없는 역은 "View details for 천호(풍납토성)"가 되며, 판정 정본은 BACKLOG §2 E28-①), 언급 대응은 ko·en 라벨 둘 다(`transitStationMentions` — 상태 문장은 조각별로 줄 언어가 갈린다). 역 상세 열기는 사용자 조작이라 `touchUserAction()`. **웹은 미연결**: 웹 대중교통 세션은 `TransitGuidePanel` 컴포넌트 수명이라 `requestOpenPlace`가 길찾기 뷰를 언마운트하는 순간 `stopSession()`이 통지 없이 안내를 끝낸다(선행 조건은 앱 수준 세션 또는 오버레이 표현 — BACKLOG E33 잔여). 버스 정류장·역 선택 행(이미 답 버튼)·주변 확인 헤더(헤딩이 발견 경로)·빠른하차 줄(경유역 행이 같은 곳)은 범위 밖(spec §2).

### 화면 배치를 바꾸면 그 자리를 지나가는 포커스 점프를 함께 점검한다

**화면 배치를 바꾸면 그 자리를 지나가는 포커스 점프를 함께 점검한다**(2026-08-02): 길찾기 조회 완료 시 첫 성공 수단 heading으로 보내던 계약은 그 자체로 옳았는데, 거리 추적 섹션이 조회 버튼과 수단 섹션 **사이**에 생기자 그 점프가 새 섹션을 통째로 건너뛰게 됐다. 지금은 조회 완료 시 첫 **성공** 수단 heading으로 1회 이동한다(성공 0건이면 무이동, `ee087c8` 2026-08-12) — 종전에 이 점프를 뗐던 이유였던 "거리 추적 섹션이 사이에 낀 배치"는 안내 버튼이 수단 섹션 안으로 들어가며 해소됐다.

### 안내 시트를 최소화하면 콘텐츠 뷰가 파괴되어 뷰 상태가 사라진다

**안내 시트를 최소화하면 콘텐츠 뷰가 파괴되어 `@State`가 초기값으로 돌아간다**(2026-09-11 E31 리뷰 검출). 루트가 안내 시트를 `.sheet(item:)` **하나**로 띄우고(N1) 그 item이 `GuideSessionCoordinator.presentedScreen` = `isMinimized ? nil : screen`이라, 최소화는 표시만 접는 것이 아니라 **뷰를 없앤다**. 종료 화면에서 스와이프·VoiceOver escape가 소거가 아니라 최소화이므로(N1) 이 경로는 일상 조작이다.

- **무해한 것과 아닌 것이 갈린다.** `showRouteList`·`reroutePressed`처럼 소실돼도 포커스 이동 한 번을 놓치는 표식은 종전대로 `@State`로 둔다. **영속 상태를 바꾸는 판정에 쓰이는 표식은 `@State`로 두면 안 된다** — E31의 "[체중 입력하기]를 눌렀다"가 그 자리였고, 눌러 놓고 접었다 편 화면이 무시 1회로 계상됐다(예산이 2회라 절반이 조용히 탄다).
- **복구 경로가 없다.** `arrivalDest`는 그 사이 바뀌지 않으므로 도착 전이 `onChange`가 다시 돌지 않는다. 같은 이유로 **도착 전이 리셋은 신뢰할 수 있는 소비 지점이 아니다**(최소화 중 도착하면 뷰가 없어 아예 돌지 않는다) — 소비는 사용자가 누르는 버튼의 핸들러에서 한다.
- **판별 질문**: *"이 표식이 사라지면 화면만 어긋나는가, 저장되는 값이 틀리는가?"* 후자면 `@AppStorage`(또는 모델의 에피소드 상태)다.
- E31 응답 표식 `walkWeightPromptEngaged`의 두 소거 자리(`BeaconModel.clearArrival()`·`OutingModel.clearEnd()`)는 모두 자기 종료 화면이 있을 때만 지운다(대중교통·나들이 시작이 종료 화면 유무와 무관하게 상대 소거 함수를 불러, 무조건 지우면 같은 키의 다른 종료 화면 표식을 교차 소거한다).
- **뷰 계층은 테스트 레인이 없으므로 배선을 소스 가드로 잠근다**(`src/lib/__tests__/weight-prompt-wiring.test.ts`, `beacon-tuning-wiring` 관례). E31에서 잠근 축 다섯: 표식이 `@AppStorage`인가 · 카운터 대입 지점이 1곳인가 · **[닫기]에서 카운터 갱신이 `clearArrival()`보다 앞인가**(뒤집으면 `arrivalHealth`가 nil이라 카운터가 영영 안 올라 기능이 조용히 죽는다) · 표식을 소비하는가 · 두 벌 키가 화면에 남아 있는가.

---

### 경로 브리핑의 출구 번호는 한 경로에 정확히 한 줄에만 실린다

E25(위원장 요청 2026-09-07, 구현 2026-09-13). 판정 정본은 웹 `src/lib/transit-exit-lines.ts` ↔ Kit `TransitExitLines.swift` 미러.

**승차 출구를 실을 줄은 서버 문맥이 아니라 렌더되는 구간 배열의 직전 항목이 정한다** — 직전이 도보면 그 줄(`boardExitAfterWalk`), 아니면 탑승 줄 끝(`boardExitOnBoardLine`). 서버가 `exit.board`를 싣는 조건은 "역 밖 진입 승차"인데(`odsay.ts`의 `boardKindAt`), 그 판정은 **0m 도보를 건너뛰고** 그 앞을 본다. 반면 화면 목록은 0m 도보 leg를 지운다(`odsay.ts`의 `.filter(({ sp }) => !(sp.trafficType === 3 && (sp.distance ?? 0) === 0))`). 그래서 버스에서 0m 도보로 지하철에 갈아타는 경로는 **서버는 "역 밖 진입"이라 출구를 싣는데 화면엔 붙일 도보 줄이 없다**. 두 술어를 배타로 두면 그 어긋남과 무관하게 겹침도 누락도 불가능해지고, 불변식 테스트가 그것을 잠근다(변이 주입으로 검출 확인: 직전-도보 가드를 지우면 두 줄에 겹친다).

하차 출구는 하차 줄 끝이다(**문 위치 먼저, 출구가 결론** — 위원장 판정 2026-09-13). 빠른하차가 없던 역은 종전에 하차 줄 자체가 없었으므로 `route.transit.alightAt`("{station} 하차")로 줄을 새로 세운다. 둘 다 없으면 줄을 만들지 않는다(3-state).

⚠ **출구 문구는 안내 세션과 같은 키(`transitGuide.exitBound`)를 재사용한다** — 같은 정보를 두 화면이 다른 낱말로 말하면 사용자가 둘을 같은 것으로 알아보지 못한다. 그 대가로 **Kit 판만 `exitBound`를 클로저로 받는다**: `transitGuide`는 `KIT_NAMESPACES`(category·region·route·whereAmI) 밖이라 Kit 카탈로그에 그 키가 없고, `kit-extra`에 복제하면 두 벌이 되어 갈린다. 문자열 해석만 앱 층(`appLocalized`)에 맡기고 **형식 게이트(`transitValidExitNo`)와 분기는 Kit에 남긴다**(호출부가 게이트를 잊을 수 없다). 0 계열 차단은 **서버 `exitNumber`의 몫**이고 소비자 게이트는 안내 세션과 같은 술어다 — 브리핑만 더 조이면 같은 값이 한 화면에선 사라지고 다른 화면에선 들린다.

소비자는 셋이고 **함께 고쳐야 화면과 도구가 같은 문장을 낸다**: 웹 브리핑 `TransitRouteBriefing` · WebMCP 도구 출력 `DirectionsView.buildToolPlan`(별도 평문 조립기라 같은 규칙을 두 번 쓴다) · iOS 길찾기 행 `RouteBriefing`. 도보 줄의 키·인자 순서는 Kit `TransitWalkLegText.resolve`가 계속 소유한다(ko 순서가 iOS 위치 인자 ABI라 `ios/i18n/arg-order.json`이 잠근다).

**하차 줄의 역명은 구간 줄과 같은 영어 자격을 따른다**(2026-09-13 결함 수정): 웹은 `transitLegUsesEnglish`·`transitBoardLegNames`(`src/lib/transit-leg-english.ts`, 노선·승차·하차 영문이 **다** 있을 때만 영어, A53 전엔 화면 안 인라인 `legEn`), iOS는 Kit `transitLegUsesEnglish(_:lang:)` + `transitAlightStationName(_:lang:)`으로 구간 줄(`transitLegLine`)과 하차 줄(`TransitRouteRows`)이 **한 술어**를 본다. 역명만 영문으로 바꾸면 위 줄은 "여의도", 아래 줄은 "Yeouido"가 되어 사용자가 같은 역으로 알아보지 못한다. 종전엔 그 판정이 앱 함수 안 인라인 `guard`라 하차 줄이 `toName`을 직접 읽었고 en 세션에서 "Get off at 여의도"로 떨어졌다. 배선은 `transit-exit-lines.test.ts` 소스 가드가 잠근다(`toName` 직접 읽기·인라인 판정 재도입 금지). WebMCP 계획 투영의 탑승 줄도 A53부터 같은 `transitBoardLegNames`를 지난다(하차 줄은 투영에 없다).

### 신규 "내 주변" 도메인은 공유 계층으로 만든다

**신규 "내 주변" 도메인은 공유 계층으로 만든다**(2026-07-30 중복 추출): 상태 머신 `useNearbyFetch`(요청 ID latest-wins — 닫힌 패널의 늦은 응답 폐기 포함)+렌더 골격 `NearbyPanelShell`+통지 `nearbyLiveMessage`+단계 공개 `useRevealMore`. 골격 복붙 금지 — 계약은 `src/components/__tests__/nearby-contract.tsx` 스위트로 못 박는다(신규 도메인도 이 스위트 적용). 도메인 고유물(항목 렌더·parse·fetch URL)만 컴포넌트에 남긴다.

### 웹 여정 안내는 결과 섹션의 `JourneyGuide`가 소유하고, 사이 상태 동안만 세션 저장소를 점유한다

**웹 여정 안내는 결과 섹션의 `JourneyGuide`가 소유하고, 사이 상태 동안만 세션 저장소를 점유한다**(E70-f 2026-11-02, spec `2026-11-02-e70-web-journey-design.md` §7): 웹엔 iOS `GuideSession` 같은 앱 수명 코디네이터가 없어 여정 상태·준비 타이머·단계 패널을 한 컴포넌트가 든다. 단계 세션이 도는 동안은 그 패널(`DistanceBeacon`·`TransitGuidePanel`)이 `guide-session-store`를 claim하고, 단계 사이(준비·실패)엔 `JourneyGuide`가 자기 중지 함수를 claim해 다른 안내 시작·목적지 편집이 여정을 끝내게 한다. ⚠ 순서가 계약이다(첫 구현의 무한 재귀 실결함, 통합 테스트 `JourneyGuide.integration.test.tsx`): ① 전이 함수는 `stateRef`를 **먼저** 커밋한다 — 웹 `useRouteGuide.stop()`은 저장소를 놓기 전에 `onSessionEnd("ended")`를 불러 같은 token의 재진입 사건이 온다. ② 사이 상태의 claim은 **부모 effect**에서 한다(앞 단계 패널의 언마운트 release가 먼저 돈다) — 그때 남이 저장소를 쥐고 있으면(`isGuideSessionOwner`로 자기 점유와 가른다) 여정을 끝낸다. ③ 단계를 시작하는 전이는 claim을 전이 함수 안에서 동기로 놓는다(자식 패널의 자동 시작 claim이 부모 effect보다 먼저 돈다). 목 패널 스위트로는 이 순서를 재현하지 못한다 — 실물 `DistanceBeacon` 통합 테스트가 정본이다. ⚠ 여정이 대중교통 단계에서 끝나면 그 패널을 **같은 key·같은 감싸는 요소로** 남긴다(트리 위치가 바뀌면 다시 마운트돼 말미 도보 인계 상태를 잃는다 — 테스트가 잡은 실사고). 웹 신호 `onSessionEnd`는 사유가 둘뿐이라 사용자 중지는 `onUserStop`, 권한 실패는 `onFailure`로 따로 받는다(§7.3 표). 옵트인 prop(`DistanceBeacon`의 `arrivalText`·`onUserStop`·`onFailure`, `TransitGuidePanel`의 `autoStart`·`onRideCompleted`·`onStopped`)은 미지정이면 종전 동작이다.

## 강등·통지·표시 규칙

### 여정 입구는 장소 검색 한 번과 확인 질문 하나이고, 짐작은 웹·Kit 한 판정이다

E77(2026-11-07, spec `docs/superpowers/specs/2026-11-07-e77-unified-waypoint-input-design.md`). 「경유지/자동차 환승 추가」는 메뉴 없이 장소 검색을 열고, 역·정류장을 고르면 「…환승하실 예정인가요?」 질문 하나를 띄운다(문장 정본은 `messages/ko.json` `journey.ask*`·`answer*`). 버튼 1은 언제나 짐작이고 버튼 3은 「경유만 합니다」다. 두 번째 역·정류장은 묻지 않는다(남은 역할이 하나뿐).

- **짐작은 출발·도착 중 직선거리가 가까운 쪽**이고 웹 `journeyTransferGuess`(`src/lib/journey/transfer-guess.ts`) ↔ Kit `journeyTransferGuess`(`Journey.swift`)가 공유 fixture `src/lib/__tests__/fixtures/journey-transfer-guess.json`으로 잠긴다. 좌표가 없거나 같으면 「자동차로 이동하다가」 쪽. 짐작 규칙을 한쪽에서만 바꾸지 말 것.
- **입구·역 칸 검색은 3-state를 지킨다**: 역이 오는 것은 장소 트랙이라 주소 트랙의 성공이 장소 실패를 가리면 안 된다. 장소·주소 둘 다 실패면 정류장 0건이어도 「검색에 실패」, 장소만 실패면 건수 뒤에 실패를 덧붙이고 줄로도 보인다(웹 입구 칸·iOS 역 칸·지금 탄 열차·입구 검색 공통, 정류장 후보 fetch는 `src/lib/journey/stop-candidates.ts`).
- **웹 질문은 네이티브 `<dialog>` 하나**(이름 = 질문 문장, 열리면 버튼 1, 닫으면 입구 버튼으로 커서, 검색칸과 후보는 남는다). 열린 동안 `markModal("journeyTransfer")`로 도구를 막고(→ §사용자 조작이 언제나 도구를 이긴다), 입구가 사라지면 묻던 질문도 버린다.
- **iOS 질문은 시트가 닫힌 뒤에 선다**: 검색 시트의 선택은 `pendingTransfer`에 담기만 하고, `onChange(of: searchTarget)`가 닫힘을 보고 dismiss 애니메이션 뒤(450ms) `confirmationDialog`를 연다. 그 사이 다른 칸의 시트가 열렸으면 대기를 버린다(남으면 이후 시트 닫힘의 커서 착지를 가로챈다). 닫기는 취소 역할 버튼으로 받는다.

### iOS 통지 우선순위의 판별선은 "포커스가 움직이고, 그 통지가 착지 라벨로 대체될 수 없을 때 `.high`"다

**iOS 통지 우선순위의 판별선은 "포커스가 움직이고, 그 통지가 착지 라벨로 대체될 수 없을 때 `.high`"다**(헌장 §6 정본, 이 repo의 실사고 자리는 `BeaconModel.performReroute`). 버튼 활성화 응답이 대표 사례다: 핸들러가 **자기를 누른 버튼을 사라지게 하면** 포커스가 다른 컨트롤로 옮겨가고 VoiceOver가 그 라벨을 낭독하는데, 기본 우선순위 통지는 거기에 잠식돼 무발화된다. 같은 선에 걸리는 다른 자리: 목록이 통째로 오버레이로 교체되는 전락 통지(`NearbyLoadState`의 권한·정밀도·커버리지 3종 — 직전 데이터를 유지하는 `announceRefreshFailed`는 포커스가 안 움직여 기본값), 보내기 버튼으로 선점 이동한 직후의 받아쓰기 전사 통지(`ChatConversationView`). 반대로 착지 라벨이 곧 답인 자리(`landFirstCandidateFocus` — "안내가 잘리더라도 즉시 첫 후보로")는 올리지 않는다. **둘째 판별선(2026-09-03 추가): 포커스가 움직이지 않아도 화면 변화가 없는 활성화 응답은 `.high`다** — 주소 복사 "주소 복사됨"(`copyAddressToPasteboard`)이 기본 우선순위로 실기기에서 무발화됐다(위원장 실사용 2026-09-02). 버튼·커스텀 액션 활성화 핸들러 안의 기본 우선순위 통지는 VoiceOver 활성화 처리에 잠식될 수 있고(헌장 §5, 2026-07-29 확정), 화면이 바뀌지 않는 동작은 그 통지가 성공의 유일한 증거라 놓치면 "버튼이 동작하지 않는다"가 된다. 첫 판별선만 읽고 이 `.high`를 과잉으로 되돌리지 말 것. ⚠ **한 함수 안에서 실패만 `.high`이고 성공이 기본값이면 그 비대칭 자체가 결함 신호다** — 실패는 상태가 남아 사용자가 재시도로 확인하지만, 성공은 그 통지가 유일한 증거라 놓치면 "버튼이 동작하지 않는다"가 된다(재조회 실사고의 정확한 기제).

### polite 창구는 화면이 소유한다 — 자식 패널은 자기 live region을 두지 않는다

**웹 길찾기 뷰가 polite 창구를 소유하고, 안내 컴포넌트는 자기 live region을 두지 않는다**(A40, 2026-09-13). 종전엔 `DirectionsView`가 하나, `TransitGuidePanel`이 **경로마다** 하나, `DistanceBeacon`이 **수단마다** 하나를 따로 들고 있어 대안까지 펼치면 한 화면에 polite region이 4개 이상 동시에 마운트됐다(헌장 §1 "단일 polite live region" 위반). 채널이 여럿이면 한쪽은 폴 타이머가, 다른 쪽은 사용자 조작이 돌리므로 겹치는 순간 발화가 경합하거나 한쪽이 삼켜진다 — 같은 경합의 실측 기록이 `PlaceSearch`의 `useHeldValue` 주석("모달 자신의 live region과 동시에 발화하면 한쪽이 잘리거나 순서가 뒤집힌다")이다.

- **창구는 `DirectionsView.announce(text, lang?)` 하나**이고 region도 하나다. 게시자는 셋(폼 보조 통지·조회 국면 파생 문구·실시간 안내 세션). 우선순위는 종전과 같다 — 최근 게시 1건이 `phaseMessage`를 덮고, **빈 게시가 그것을 푼다**. 패널·비콘은 `announce`를 **기본값 없는 필수 prop**으로 받는다(생략이 컴파일을 통과하면 통지가 조용히 사라진다).
- ⚠ **게시자는 빈 값을 올리지 않는다.** 훅들(`useTransitGuide`·`useRouteGuide`)은 같은 문장을 다시 말하려고 `"" → 같은 문장`으로 되돌리는데(DOM이 안 바뀌면 aria-live가 침묵하므로), 그 빈 값을 그대로 올리면 창구가 비어 **다른 게시자의 문장**이 지워진다. 대안 경로마다 패널이 하나씩 마운트되므로 세션 없는 패널의 빈 값도 같은 경로로 샌다. 재발화는 창구의 `seq` 키(텍스트 노드 교체 = additions 통지)가 맡는다.
- ⚠ **한 사건에 문장이 둘인 자리는 합친다.** 안내 시작은 세션 시작 문장(패널·비콘)과 수동 위치 고지(`announceGuideStart`)가 **같은 클릭 핸들러의 같은 커밋**에서 나온다. 창구가 하나면 나중 게시가 앞 게시를 덮으므로, 고지는 따로 게시하지 않고 대기 꼬리(`pendingSuffixRef`)에 넣어 다음 게시에 공백으로 이어 붙인다(§12.3 완성 문장 공백 연결). 종전 `DistanceBeacon.onStart` 주석은 이 자리를 "경합시키지 않는 분리"로 적어 두었으나, 채널을 나누는 것은 직렬화가 아니라 경합의 원인이다.
- **상시 표시 상태 문장은 그대로 각 패널 안에 남는다**(`guide.statusText`·`guide.currentText`) — live region 밖이라 이 계약의 대상이 아니고, 창구가 위로 올라가도 시각 사용자가 문맥을 잃지 않는다.
- ⚠ **창구가 위로 올라가 통지가 렌더 한 홉 뒤에 커밋된다**(자식 effect → 부모 setState → 재렌더). jsdom 동기 단언은 그 홉을 못 기다려 **실행 순서에 따라 깨진다** — 패시브 effect가 만든 상태엔 `waitFor`([[jsdom-sync-focus-assertion-flake]] 동형).
- 계약은 `src/components/__tests__/DirectionsLiveRegion.test.tsx`(실물 컴포넌트: 개수 1·세션 문장 경유·조작 응답 경유·빈 게시 가드·창구 제거 시 잔여 0)가 잠그고, 패널·비콘을 단독 렌더하는 스위트는 `__tests__/live-region-host.tsx` 숙주로 감싼다. **재발화 판정은 문자열이 아니라 DOM 변경 횟수**다(같은 문장 재대입은 텍스트가 같아 문자열 비교로는 침묵을 통과시킨다, [[live-region-same-string-is-silent]]). 변이 주입 5종으로 검출력을 실측했다 — 그중 "빈 값을 그대로 게시한다"는 처음에 전 스위트 초록으로 통과해 축을 새로 붙였다.

`nearbyLiveMessage`는 **문장 조립기**라 이 자리의 선례가 아니고(그쪽은 패널이 곧 화면이라 `NearbyPanelShell`이 region을 갖는 것이 맞다), 여기서 필요한 것은 **여러 게시자의 중재**다(A40).

### 보이는 통지 줄의 수명

웹의 보이는 통지 줄은 지난 일을 10초 뒤에 비우고 지금 상태는 남긴다(A94, 2026-12-28). 헌장 §5는 성공과 실패를 가르지 않고 비우지만, 길동무는 실패를 그 줄에서만 알리는 화면이 많아 위원장이 그런 문장을 남기기로 했다(고르지 않은 안: 헌장대로 모두 비운다). 판정 질문은 「이 문장을 지우면 화면 다른 곳에서 같은 상태를 알 수 있는가」다.

- 규칙은 `src/lib/live-notice.ts`, 훅은 `src/hooks/useLiveNotice.ts` 한 곳이고 화면은 문장과 `stays`만 정한다. 창(dialog) 안의 줄은 창과 함께 사라지므로 걸지 않는다(`ManualLocationPicker`).
- 게시가 비워지면 그때 덮여 있던 상태 문장은 live region 밖의 평문(`standing`)으로 그린다. region에 되돌리면 비우는 순간 다시 낭독된다. 비워진 **뒤에** 바뀐 상태 문장은 새 통지라 region으로 나간다.
- 같은 문장을 다시 통지하는 자리는 `seq`를 올리고 그 값을 `<span key>`에 건다. 없으면 두 번째가 침묵하고 시간도 다시 세지 않는다. ⚠ 게시자가 둘인 줄에서 한쪽 순번만 오르면 다른 쪽의 지난 문장이 되살아난다: 새로 게시하는 쪽이 앞 문장을 거둔다(`PlaceSearch` `setRecentNotice`).
- 모달 동안 값을 붙드는 화면은 `useHeldValue` 다음에 `useLiveNotice`를 건다. 순서를 바꾸면 창을 닫을 때 비워진 문장이 되살아난다.
- 나중에 마운트되는 자식(「내 주변」 허브)에는 이미 비운 값을 넘긴다. 자식이 따로 세면 늦게 열 때 지난 통지가 다시 나온다. 대가: 허브에서 위치 지정 창을 10초 넘게 연 동안 온 자동 해제는 닫을 때 읽히지 않는다(해제된 상태는 표시줄 라벨이 말한다).
- `stays`로 남긴 문장에는 끝나는 때가 있어야 한다. 길찾기는 조건을 고치는 자리에서 `endStandingLines`를 부르되, 측위 실패와 지역 밖은 다시 잰 위치가 왔을 때만 끝낸다. 「신호 약함」은 다음 안내 문장이 끝낸다.

### 안내 시트 상태 문장은 한 조립기가 만들고, 통지는 그 문장에 없는 것만 말한다

**안내 시트 상태 문장은 한 조립기가 만들고, 통지는 그 문장에 없는 것만 말한다**(E39·E41, spec `docs/superpowers/specs/2026-09-12-transit-status-prose-design.md`, 위원장 문안 확정 2026-09-12). 종전 문장은 조각을 공백으로 이어 붙인 목록이라 같은 사실을 두 번 말했다 — 실승차 실측 `갈월동에서 421 탑승 기다리는 중. 차량 접근 중. 갈월동에 4분후[1번째 전]. 마지막 갱신 21:03.`에서 "차량 접근 중"과 "4분후"가 같은 사실이고, "갈월동"이 한 문장 안에 두 번 나온다.

- **조각 생략의 축은 "그 값이 언제나 참인가"다.** 대기 국면의 `stateNotYetVisible`("차량 접근 대기")은 그 국면 내내 고정이다 — `initTransitGuide`가 `notYetVisible`로 놓고 waiting 분기는 `lastUpdatedAt`만 기록하며, `commitMatched`는 잠금이 있어야 돈다. 후보가 몇 대 떠 있든 같은 문장이라 정보가 0이고, 0건 사유는 목록 자리(`noCandidates*`)가 3-state로 이미 말한다. **같은 자리의 `조회 실패.`는 정보라 그대로 낸다** — 신호 문구를 통째로 빼는 것이 아니라 항상 참인 그 한 값만 뺀다.
- **`tracking`은 도착 조각이 대신 말한다.** 도착 조각이 있으면 신호 문구를 내지 않고, 비면 `noArrivalInfo`("도착 정보 없음")를 낸다 — "차량이 없다"(0건)가 아니라 "언제 오는지 못 받았다"(unknown)라 3-state의 셋째 자리다.
- **도착 국면은 접근 정보를 전부 버린다**: 잔여·도착 문장·갱신 시각은 내린 뒤에 행동을 바꾸지 않는다. 종전에는 `남은 정거장 0개. 한국폴리텍대까지 곧 도착.`이 도착 뒤에도 남았다.
- **잔여와 도착 서술은 한 줄 두 조각이다**(`arrivalStatusLine` ↔ Kit `transitArrivalStatusLine`). 렌더가 조각을 쉼표로 이어(`joinText` ↔ `TransitGuideTextRenderer.render`) `남은 정거장 1개, 다음 역 서대문에서 내리세요.` 한 문장이 된다. 결합용 키(`remainingCountJoin`·`stopsAway`)는 **마침표가 없고**, 단독으로 설 때는 마침표 있는 키(`remainingCount`·`stopsAwayOnly`)로 갈린다. ⚠ 승차 대기의 잔여 0은 조각을 만들지 않는다 — "0정거장 전"은 한국어가 아니고 그 상태는 도착 조각("곧 도착")이 이미 말한다.
- **서울버스 완성 문장은 `parseBusArrmsg` 구조로 우리 문장을 고른다**(→ `docs/INTEGRATIONS.md` §시내버스). 초가 있으면 정확값, 없으면 "약"이고 국면으로 가르지 않는다. **범위 검증(분 정수 ≥ 0, 초 0~59)은 en 투영과 같은 판정이다** — 갈리면 한 원문에서 ko는 "약 90초 후 도착"을 지어내고 en은 부재로 떨어진다. `운행종료`는 잠금 국면에 도달하지 않아 문장을 만들지 않으며, 미지·범위 밖은 원문을 병치해 **실패 방향이 종전과 같다**(⚠ 그때 ko 원문의 잔여 꼬리는 뗀다 — 잔여 조각이 같은 수를 이미 말한다).
- ⚠ **지하철 승차 중 판정은 `arrivalStatusLine` 한 자리로 이관됐다**(종전 `frameLine`·`messageFrame` 폐지). 판정을 옮길 때 **복제하면 원래 함수의 프로덕션 호출자가 0이 되고 fixture가 죽은 쪽만 초록으로 증명한다** — E39 구현이 정확히 그 상태로 리뷰에 걸렸다(리뷰 2인 독립 검출).
- **수단 낱말은 i18n 키로 붙인다**(A33 "수단별 키" 패턴): 버스는 `{line}`이 노선 번호뿐이라 `421번 버스`가 되어야 하므로 `waitContext`·`boardingContext`·`context`·`arrivedAtBoardStop`·`arrivingAtBoardStop`·`overviewLeg`가 `*Bus`로 갈린다. 넘겨 본 승차 구간은 지하철도 수단을 명시한다. ⚠ **라벨(`TransitDisplayLeg.line`)에 합성하지 않는다** — 투영도 텍스트 계층도 i18n 카탈로그를 모르고, 합성하면 그 값을 조인 키로 쓰는 자리(`transitStopPlace`·띠바)까지 오염된다.
- **통지와 상시 표시가 한 조립기를 공유한다**: 이벤트 통지도 `arrivalText`(iOS) / `arrivalPiece`(웹)를 지나 같은 문장을 쓴다. 갈라 두면 같은 관측이 두 문장으로 갈린다(드리프트 차단 — 목적은 spec `2026-08-04-transit-guidance-design.md` §12.3에서 왔고, 그 절의 **조립 규칙 자체는 E39가 뒤집었다**).
- **E41 — 통지는 "방금 무슨 일이 일어났고 다음에 무엇을 하는가"만 말한다**(위원장 판정 2026-09-12, 두 안 중 통지 축소). E38로 모든 전이가 상태 문장에 착지하면서 통지와 착지 낭독이 같은 노선·역을 두 번 말하게 됐다. `arrived`는 선두 "하차 지점에 도착했습니다"를 버리고 지시만, `boarded`는 정거장 수를 버린다(`boardedCount` 폐지). ⚠ **상태 문장에 없는 것은 남긴다** — `arrived`의 다음 구간 조각(`nextLeg`)은 도착 국면 상태 문장이 *현재* 구간을 말하므로 중복이 아니다. 미추적 고지(`untrackable`)도 같다.
- ⚠ **축소의 전제는 "그 전이가 상태 문장에 착지한다"이고, 두 전이는 그렇지 않다**(a11y 감사 2026-09-12 — 착지 표 `TransitTrackingSheet.phaseTransitionLanding`이 정본이다. **통지를 줄이기 전에 그 표를 읽는다**): ①`legAdvanced`는 차량 선택 목록 라벨(`waitingLabel`)에 착지하므로 **다음 구간 문맥을 통지가 말한다**(축소 철회). 추적 불가 구간을 수동으로 넘길 때는 앞선 도착 통지조차 없어 문맥을 빼면 완전 공백이다. ②`boarding → riding` 자동 승격은 **착지 대상이 아니다**(N3 ① — 커서가 이미 그 줄에 있고 줄이 사라지지 않아 VoiceOver가 다시 읽지 않는다) — 하차역 조각 `boardedAlight`을 자동 승격(`observed`·`departed`)에만 잇고, 사용자가 버튼으로 선언한 승차(`declared`)는 착지가 그 줄을 읽어 주므로 붙이지 않는다.
- **추정 도착의 유보는 통지가 나르는 유일한 축이다**: 상태 문장 `stateArrived`는 확정형이 정본이라(A37 ②) "도착했다"와 "도착한 것 같다"를 가르지 못한다. `arrived`/`arrivedGuess` 쌍의 어미를 6로케일에서 **각자 다르게** 유지한다 — 통지를 줄일 때 ja가 바이트 동일이 된 적이 있다.
- **A41 인계 기각**: `boarded(cause: "departed")`에 관측 서술("{노선} 출발")을 넣는 안은 채택하지 않았다 — 통지가 "무슨 일이 일어났나"만 말하는데 사용자에게 일어난 일은 탑승이지 버스의 출발이 아니다.

### 안내 시작 통지는 목적지를 말한다

**안내 시작 통지는 목적지를 말한다**(E40, 위원장 판정 2026-09-12 — 도보·자동차·대중교통 공통). E38로 시트 진입 착지가 제목 행에서 상태 문장으로 옮겨지면서 목적지가 어디서도 낭독되지 않게 됐다 — 상태 문장은 **구간 기준**(노선·승하차역)만 말하고, 제목은 헤더라 커서 위쪽이라 스와이프를 거슬러 올라가야 만난다.

- 키는 `transitGuide.startedAt`·`guide.detailStart`·`guide.carStart`·`guide.detailUnavailable` 넷이고 목적지가 **첫 인자**다. 기존 키의 플레이스홀더 순서 변경이라 `ios/i18n/arg-order.json`이 exit 1로 막는다 — 호출부 인자와 함께 고친 뒤 `--update-arg-order`.
- **목적지 없는 시작 문장도 남긴다**(`transitGuide.started`): 세션 중 경로 교체(`changeRoute`)는 `guide.destChanged`·`transitGuide.routeSwitched`(둘 다 iOS 전용 `ios.` 네임스페이스 — `ios/i18n/ios-extra/*.json`, 공용 `messages/*.json`에는 없다)가 이미 앞에 서므로 목적지를 두 번 말하지 않는다. 웹 패널은 목적지 좌표 없이도 뜨므로 라벨이 없을 때 이 키로 떨어진다. 환승 도보 뒤 재개(E73, `startLeg > 0`)는 그 구간 대기 문맥만 말한다(목적지는 처음 시작에서 이미 말했다).
- `guide.detailNoLocation`은 대상 밖이다 — 위치를 못 잡은 상태라 목적지를 말해도 행동이 바뀌지 않는다.

### boarding 국면의 선언 버튼은 관측이 끝났거나, 고른 열차가 이미 역에 와 있어 확인을 기다리거나, 그 열차가 떠난 것으로 관측됐을 때만 선다

**boarding 국면의 선언 버튼은 관측이 끝났을 때만 선다**(A74 뒤 조건은 셋, 아래 술어)(N3 ① 위원장 판정 2026-09-10, spec `docs/superpowers/specs/2026-09-11-boarding-manual-advance-design.md`). 종전엔 차량을 고르는 순간 [탑승했습니다]가 섰고, 위원장이 두 세션(09-05·09-09)에 걸쳐 같은 혼선을 보고했다 — *"버튼 이름이 비슷한 게 두 개가 계속 나와서"*(대기 국면 [이미 탑승했습니다]와 번갈아 섰다). **설계 전제와 어긋난 것이 아니라 전제의 귀결을 안 따른 것이다**: `boarding`은 "골랐고 승차 정류소 도착을 기다린다"는 국면이고 그 시점엔 차가 아직 오지 않았으므로 탈출구를 세울 이유가 없다.

- **조건은 순수 술어 하나**: Kit `transitBoardingDeclareOffered` ↔ 웹 `boardingDeclareOffered(state)` = `boardingObservationLost(signal) ∨ boardConfirmPending ∨ boardDepartedSeen`(뒤의 둘은 A74: 고른 열차가 이미 역에 와 있어 확인을 기다리는 중, 그 열차가 떠난 것으로 관측됨). `boardingObservationLost` = `signalLost ∨ upstreamFailed`. `signalLost`는 연속 미등장과 `vehiclePassed`(잔여 ≤1 소실)가 모이는 자리이고 `upstreamFailed`는 조회 실패(심야·미제공 포함)다. `neverSeen`은 riding 전용 축이라 이 국면에 없다.
- **래치는 앱 층에 둔다**(`TransitGuideModel.boardingManualAvailable` ↔ 훅의 같은 이름): 신호는 회복한다(`upstreamFailed` → `notYetVisible`, `signalLost` → `tracking`). 래치가 없으면 **폴 한 번에 포커스를 쥔 버튼이 사라진다**(헌장 §5). 관측이 돌아와도 수동 수단이 남는 것은 해롭지 않다 — 실제로 탔다면 여전히 맞는 버튼이다. 리듀서 상태로 올리지 않는 근거는 화면 표시 수명뿐이고 공유 fixture 전량의 상태 모양을 바꾸기 때문이다(`aboardStep`·`reboardPickerActive`와 같은 자리).
- **조용히 서는 버튼의 발견 경로는 그 순간의 통지다**(헌장 §3): `boardingSignalLost`·`boardingUpstreamFailed`·`vehiclePassed` 셋은 상황만 말하고 버튼 이름을 인용하지 않는다(A46, 2026-09-23 위원장 판정) — 버튼 이름 자체([선택한 열차에 탔어요]·[선택한 버스에 탔어요])가 행동을 말한다.
- **착지는 상태 문장(`SheetControl.status`)이다**: 차량 선택 전이에서 사라지는 것은 누른 후보 행인데 그 국면엔 "다음 행동"이 없다. [다른 차량 선택]에 착지시키면 커서가 "다시 고르라"는 권유 위에 앉아 혼선을 재생산한다. (2026-09-12 E38로 이 자리가 **전 전이의 규칙**이 됐다 — 위 A35 절.)
- ⚠ **관측 승격 직후에 즉폴을 넣지 말 것**(구현 리뷰 H1로 철회한 자리): 선언 경로(`confirmBoarded`)는 종전부터 즉폴이라 비대칭이 눈에 띄지만, 승격 통지 `boarded(observed)`는 톤(1.33초) 뒤 발화 계약으로 **약 1.48초 지연 슬롯**에 들어가고 즉폴 왕복(300~900ms)이 그 창 안에 돌아와 `trackingStarted`가 **이 흐름에서 가장 중요한 문장을 latest-wins로 버린다**(웜이면 소실, 콜드면 생존 — 비결정). 60초 공백은 A33 문장이 이미 설명하고, 지하철 도착 목록은 근접 열차만 주므로 이득도 하차역 1~2정거장일 때뿐이다. 되살리려면 통지 상환(`onDropped`)이나 슬롯 비움 대기가 선행이다.
- ⚠ **즉폴은 명시 호출이 아니라 effect 재실행으로도 생긴다**(웹, 2026-09-23): 폴 예약 effect가 `[pollTick, pollOnce]`였을 때 `pollOnce` 정체성이 `boardOverride`·로케일을 따라 바뀌어, 탑승 변경으로 역을 고른 세션의 관측 승격(riding 진입이 재선택을 지운다)이 하차역 폴을 주기 없이 불렀다. 반응 축은 tick 하나이고 최신 `pollOnce`는 `useEffectEvent`로 부른다 — 의존성을 하나씩 안정화하는 길은 새 의존성마다 다시 깨진다. 이 결함은 렌더마다 새 `t`를 주던 테스트 목의 폴 폭주에 가려 있었다(그 폭주에 기대 통과하던 A46 테스트도 있었다). 폴 루프를 마운트하는 테스트의 next-intl 목은 `src/components/__tests__/stable-intl-mock.ts`만 쓰고(소스 가드), 가짜 시계는 한 폴씩 넘긴다(다음 타이머는 앞 폴이 끝난 뒤 `finally`에서 걸려 일괄 전진은 한 폴만 푼다, `advanceOnePoll`).
- ⚠ **관측 boarding → riding 승격은 착지 대상이 아니다**(사용자 선언은 A47로 착지한다, 다음 항목): 종전엔 그 순간 [탑승했습니다]가 사라져 선점 이동이 헌장 §5였지만, 이제 커서가 얹힌 상태 문장은 사라지지 않고 승격은 폴이 일으킨다 — 착지시키면 듣던 문장을 끊는 포커스 강탈이다. `waiting → riding`(사용자가 고른 열차로 직행)은 종전대로 착지한다. E38로 대상이 통일된 뒤엔 이 제외의 근거가 더 단순해졌다 — **커서는 이미 그 줄에 있다**.
- **웹은 착지를 전이의 출처로 가른다**(A47 웹, 2026-09-26 위원장 판정 "실기기 확인 없이 고친다"): 위 제외 근거("커서는 이미 그 줄에 있다")는 관측 승격에만 참이다. boarding의 [선택한 열차에 탔어요]는 **같은 국면 쌍(boarding→riding)의 사용자 선언**이고 누른 버튼이 사라져 커서가 body로 떨어졌다. 그래서 국면 쌍으로 추정하지 않고 dispatch 입력으로 가른다: `poll`이 아닌 입력이 상태를 바꾸면 `userTransitionSeq`가 오르고, 패널 착지 effect는 그 순번이 오른 커밋에서 착지한다. 관측 전이는 도착(E38)과 **포커스 소실 복구**(커서를 쥔 버튼이 사라져 body로 떨어졌을 때만, 남은 컨트롤 위의 커서는 그대로, a11y 감사 M1)만 착지한다. 허용 집합 네 갈래(시작·사용자 전이·관측 도착·소실 복구)는 `transit-landing-guard.test.ts`가 잠그고, 행동 테스트는 커서를 다른 컨트롤에 먼저 옮긴다(상태 문장 위에서는 착지·비착지가 구별되지 않는다). **iOS도 같은 계약이다**(A47 iOS, 2026-09-26): `TransitGuideModel.dispatch`가 폴이 아닌 입력이 국면·국면 세대를 바꿀 때 `userTransitionSeq`를 올리고, 시트는 국면과 그 순번을 한 `onChange` 키(`PhaseTransitionKey`)로 본다 — 국면이 같은 사용자 전이(대기 → 「이 구간 안내 시작」 → 그 구간 대기)도 착지한다. 관측 전이는 도착과 **포커스 소실 복구**만 착지한다: 국면 전용 버튼([선택한 열차에 탔어요]·[다른 차량 선택]·도착의 「다음 구간 안내 시작」)에 버튼마다 다른 값의 읽기 전용 정체성 바인딩(`focusedPhaseButton`, 같은 값을 두 버튼에 달면 한쪽이 새로 설 때 커서가 옮겨질 여지가 있다)을 달고 그 값이 가리키는 국면을 계산해, 관측 전이가 커서를 쥔 그 국면의 버튼을 없앨 때만 상태 문장으로 옮긴다(로그 `note=lost=phaseButton`, 후보 행 `focusedCandidate` 소실 복귀와 같은 기제. SwiftUI List는 사라진 요소 대신 시트 맨 위로 커서를 보내기도 한다). 경로 전환(`changeRoute`)은 dispatch 밖이라 국면이 바뀔 때 거기서 순번을 올린다 — 빠지면 승차 중 목적지 전환이 관측 전이로 읽혀 핸들러의 착지까지 취소된다. 잘못 내림 복구 채택(E78)은 국면이 같아도(추적 불가 구간의 waiting → waiting) 채택 자리에서 순번을 올린다 — 버튼이 사라지는데 착지를 세울 핸들러가 없기 때문이다.
- **웹 즉폴은 한 창구(`requestImmediatePoll`)만 지난다**(A49, 2026-09-26): `pollOnce`는 in-flight 가드에서 조용히 돌아가므로, 국면을 바꾼 뒤의 즉폴이 진행 중 조회와 겹치면 표식(`repollRef`)이 없는 한 새 국면 첫 조회가 한 주기 밀린다(그 조회의 응답은 `phaseGen` 불일치로 버려진다). 창구가 표식을 세우고 그 조회의 `finally`가 대신 낸다(iOS `restartPollLoop`의 Task 취소와 같은 효과). 직접 호출은 창구·`finally`·타이머 틱 세 자리뿐이다(소스 가드).
- **탈출구는 ②가 대신한다**: 버튼이 없는 동안 실제로 타 버렸으면 [다른 차량 선택] → 대기 국면 [이미 탔어요](A34 — 역을 묻고 그 역에 있는 열차를 고른다) → 식별 잠금으로 riding 직행. 실제 탄 열차를 다시 지목하므로 **더 정확한 잠금**이 된다.

버튼 이름은 사용자가 하는 말인 버튼만 `~어요`이고 앱이 말하는 문장은 `~습니다` 그대로다(A46).

### 텍스트 입력의 확정 시점은 키보드 종류가 정한다

**텍스트 입력의 확정 시점은 키보드 종류가 정한다**(A39, spec `docs/superpowers/specs/2026-09-11-settings-weight-commit-design.md`). 설정의 체중 필드가 `onChange(of: weightText)`로 **타자 한 글자마다** 커밋하면서 범위 밖 값을 `?? 0`으로 접었고, 필드에는 방금 친 값이 남아 **스크린 리더 사용자는 저장된 줄 알았다**(헌장 §1 3-state 위반, weight-notice a11y 감사 2026-09-11 관찰).

- ⚠ **생명주기 훅은 행이 아니라 화면 수명에 건다.** `List`·`Form`은 행을 지연 실현·해제하므로 `.onAppear`/`.onDisappear`를 입력 행에 달면 **VoiceOver 스와이프로 목록을 훑는 것만으로** 커밋이 돈다 — 타자 도중 거절 통지 + 필드 되돌림이 나고 이어친 글자가 엉뚱한 값에 붙는다(`5` → 스크롤 → 되돌림 → `0` → `650`). SR 사용자는 스와이프가 기본 탐색이라 시각 사용자보다 훨씬 자주 이 경계를 넘는다.
- ⚠ **`.keyboardType(.decimalPad)`엔 Return 키가 없어 `onSubmit`이 오지 않는다.** "확정은 Return에서"라는 일반 관례를 그대로 적으면 그 코드는 **영영 돌지 않는다**. 편집 종료의 실제 경로는 셋이다: 키보드 포커스 이탈(`@FocusState` → false), 닫기 버튼 핸들러(`dismiss()` **앞** — `onDisappear`에서만 하면 거절 통지가 화면 전환에 묻힌다), 스와이프·VO escape의 폴백 `onDisappear`.
- 세 자리가 같은 함수를 부르므로 **커밋 함수는 멱등이어야 한다**. 거절 뒤 필드를 유효 표기로 되돌려 두면 두 번째 호출이 정상 저장으로 끝나 통지가 중복되지 않는다.
- **타자 중간값을 판정하지 않는 것이 요점이다**: `5` → `50` → `500`은 전부 범위 밖이라 글자마다 판정하면 정상 입력이 거절된다.
- **거절은 3-state로 갈린다**: 저장하지 않고 직전 값을 유지(0으로 덮지 않는다 — 유효값이 있던 사용자가 오타 한 번으로 그것을 잃는다) + 필드 되돌림 + `.high` 통지 1회(화면 변화가 없어 통지가 유일한 증거). 직전 값 유무로 문장을 가른다.
- **허용 범위는 상수에서 인자로 넘긴다**(`WalkHealth.weightRange` → `{min}`·`{max}`). 문장에 숫자를 박으면 상수가 바뀔 때 문장만 낡는다.
- 커밋을 부른 것이 사용자의 포커스 이탈 자체이므로 **재포커스는 하지 않는다** — 헌장 §5의 "유지"는 *우리가 뺏지 않는다*이지 *되돌려 놓는다*가 아니다.

### 직선거리는 고를 수 있는 모드가 아니라 이름 없는 내부 강등이다

**직선거리는 고를 수 있는 모드가 아니라 이름 없는 내부 강등이다**(E16 축2, 2026-08-23). 웹에 직선거리 단독 진입점·모드 전환 버튼을 **다시 만들지 말 것** — 사용자가 모드를 고르는 순간 지운 개념이 되돌아온다. **시작 가능한 수단이 0개면 안내 버튼도 0개**이고(iOS도 같다 — 2.0에서 간략 단독 시작 버튼을 지웠다), 직선거리는 최종 접근·도착 인계·조회 실패에서만 이름 없이 선다. ⚠ **기능을 지울 땐 소비자 기준으로 자른다**: 같은 i18n 키·같은 리듀서 이벤트를 웹과 iOS가 나눠 쓰므로, 웹에서 안 쓴다고 지우면 iOS 경로가 통째로 깨진다(`beacon.straightLineNote`·`guide.detailUnavailable`·`guide.detailNoLocation`·Kit `speedSuggest` 이벤트가 그 자리다). ⚠ **같은 이름이 i18n 키와 콜백 양쪽에 있을 수 있다** — 문자열 검색으로 지울 것을 가르면 죽은 기계가 남거나 살아 있어야 할 코드를 건드린다. **개념으로 훑고 낱말로 훑지 말 것**(축1의 "8건"이 실제로 12건이었던 것과 같은 함정).

### 모드 이름을 지운 대가는 강등 사유가 유일한 단서가 되는 것이다

**모드 이름을 지운 대가는 강등 사유가 유일한 단서가 되는 것이다**(E16 축2). `fetchGuideRoute`는 `{ ok: true, … } | { ok: false, failure }` 태그로 `noLocation`·`retryable`·`unavailable`·`outOfCoverage`를 가른다(`null` 하나로 접지 않는다 — 종전에 그 "그 외"에 재시도로 풀리는 것과 아닌 것이 섞여 있었다). ⚠ **모든 비-200을 재시도 가능으로 접지 말 것** — 400·404는 다시 시작해도 같은 실패라, 재시도 가능으로 위장하면 사용자가 효과 없는 재시작을 반복하고 배포 결함이 강등 뒤에 숨는다. ⚠ **통지와 상시 표시는 다른 문자열이다**: 통지는 *사유*, 상시 표시는 *동작 서술*(`degradedNote`, 종전 `straightLineNote`의 자리) — 같은 문장을 live region과 DOM에 함께 두면 회전자에서 이중 낭독된다. 예외는 `noLocation` 하나로, 직선거리조차 불가해 "방향과 거리로 안내 중"이 거짓이라 사유가 곧 표시다. ⚠ **자동 강등(도착 인계·경로 상실)에도 표시를 세운다** — 시작 실패에만 달면 그 세션은 표시가 빈다. ⚠ **강등 문구에 모드 이름을 쓰지 않는다**([[degraded-guidance-gets-no-mode-name]]).

### 현위치 수동 지정: 유효 위치를 소비하는 화면과 표시줄을 함께 옮긴다

**현위치 수동 지정: 유효 위치를 소비하는 화면과 표시줄을 함께 옮긴다**(2026-08-09). 사용자가 GPS 대신 자기 위치를 지정하면 그 좌표가 "내 주변"·검색 거리·**채팅 앵커**·길찾기 출발지를 정한다(우선순위 **장소 앵커 > 수동 위치 > GPS**, 실시간 안내만 실좌표). ⚠ **상태 표시줄은 "이 화면의 조회 기준"이라는 약속이다** — 화면에 표시줄을 두면 그 화면의 **모든 데이터 경로**가 같은 기준을 쓰는지 전수 확인해야 한다. 시각 사용자는 결과를 보고 어긋남을 알아채지만 SR 사용자에겐 그 문구가 유일한 정보원이다(실사고: 채팅 탭에 표시줄을 달았는데 `ChatModel`·`useChat`은 GPS를 계속 썼다. 같은 마일스톤이 장소 채팅 시트에서 표시줄을 끈 근거가 정확히 이 오해 방지였는데 탭에서는 그 오해가 실재했다). ⚠ **라벨은 `origin` 유무가 아니라 마지막 판정 결과까지 본다**(`isManualLocationVerified`, 웹↔Kit 미러) — `origin`은 있는데 지금 판정 불가(권한 철회·실내 측위 실패)면 검증 가능형 라벨이 나와 **더 나쁜 상태가 더 안심시키는 역전**이 된다. 판정 결과는 **영속하지 않는다**(며칠 전 판정이 새 세션 라벨을 정하면 안 된다). ⚠ **i18n 금지 표현 게이트는 네임스페이스 내부만 보면 못 잡는다** — `manualLocation` 안만 검사하던 게이트가 `whereAmI.ready`="현재 위치"를 통과시켰다. 금지 표현 축은 **전 네임스페이스 스캔**이어야 한다. ⚠ **비-ko 병기용 라틴 표기(`labelRoman`)는 지정 시점에 저장한다**(2026-09-01, 장소=서버 `Place.nameRoman`·주소=juso `engAddr`) — 표시 때 다시 조회하면 왕복마다 값이 달라지고, 라벨은 "사용자가 그때 고른 이름"이라 그 시제가 맞다. 표시줄은 `useManualLocationBilingual`(검증 가능/불가 판정은 `useManualLabelFormatter` 한 곳을 그대로 지난다)을 쓰고, iOS 미러는 `DirectionsEndpoint.place(labelRoman:)`(지정 화면이 싣는다) → `ManualLocation.labelRoman` → `manualLocationLabel(store, accessible:)` 한 함수(표시줄·길찾기 출발지 필드 공용, 2026-09-02)이며, 판정선이 갈리지 않는지는 `manual-location-copy.test.ts`가 훅 **계열** 정규식으로 스캔한다 — 훅 이름 하나만 검사하면 훅이 갈라지는 날 표시줄이 조용히 스캔 밖으로 빠진다.

**지정은 두 길로 풀린다: 이동 감지와 4시간 수명**(2026-11-24, `isManualLocationExpired` 웹↔Kit↔`:kit` 미러). 이동 판정만으로는 같은 자리에서 다시 켠 지정(`keep`)과 판정할 수 없는 지정(`undecidable`)이 며칠이고 남는다. ⚠ **수명 판정은 측위·origin·권한 가드보다 앞에 둔다.** 뒤에 두면 바로 그 두 자리에 닿지 않는다. 이동 감지 해제는 알리고(`autoCleared`) **수명 만료 해제는 알리지 않는다**(위원장 판정 2026-11-24: 4시간, 앱을 열 때 따로 고지하지 않는다). 만료 통지를 되살리지 말 것. **사용자가 직접 푸는 자리는 둘이다**: 지정 시트의 「현재 위치로 되돌리기」와, 지정이 켜져 있을 때 같은 이름으로 바뀌는 길찾기 출발지의 「현재 위치 사용」 버튼. 길찾기 화면에는 표시줄이 없어 뒤의 것이 없으면 출발지를 GPS로 돌릴 길이 그 화면에 없다.

### 값을 특정 경로에서 배제할 때 1선은 구조, 2선은 소스 가드, 브랜드 타입은 3선이다

**값을 특정 경로에서 배제할 때 1선은 구조, 2선은 소스 가드, 브랜드 타입은 3선이다**(2026-08-09 실측으로 순서 정정). 실시간 안내가 수동 좌표를 못 보게 만든 실제 방어선은 **진입점이 좌표를 아예 주입받지 않는 구조**였다(`useRouteGuide`에 출발 좌표 인자 없음(네 번째 인자의 `via`는 경유지다), `BeaconModel.toggle()`도 origin 없음). ⚠ **브랜드 타입은 함수 바꿔치기를 못 잡는다** — `awaitRealFix`를 `awaitEffectiveLocation`으로 바꿔도 반환형에 `lat`/`lng`가 있어 `fix.lat`이 그대로 컴파일된다. 그 회귀를 잡는 것은 소스 가드다("타입이 정본, 스캔은 보조"는 틀렸다).

### 런타임 판정이 있는 자리에 상시 고지 문장을 얹지 않는다

**런타임 판정이 있는 자리에 상시 고지 문장을 얹지 않는다**(2026-08-15). 안내 시트가 "화면이 꺼지면 안내가 멈춥니다"를 **조건 없이** 띄우고 있었는데, 백그라운드 모드가 정식판에 들어가는 순간 그 문장이 거짓이 됐다. 문제는 문구 하나가 아니라 **계층이 겹친 것**이다 — 앱은 백그라운드 가청 여부를 이미 런타임에 판정하고(`BeaconTonePlayer.isBackgroundAudible`) 거짓일 때만 `soundDegraded` 행을 띄운다. 정확한 층이 이미 있고 조건까지 맞는데, 그 위에 "언제나 참인 척하는" 문장이 얹혀 있었다. **플랫폼 능력이 바뀌면 조건부 문장은 따라 움직이고 상시 문장만 거짓으로 남는다.** ⚠ 그리고 그 거짓은 **잠금 화면에서 걸을 때만** 드러나므로 리뷰·테스트·전경 시험이 전부 통과시킨다 — 가드가 그 삭제를 지킨다(`guidance-gate-drift.test.ts`). ⚠ 웹은 브라우저 탭이 실제로 백그라운드에서 멈추므로 같은 문장이 참이다 — **같은 문자열이라도 플랫폼마다 참·거짓이 갈리니 삭제 범위를 소비자 기준으로 자른다.**

### 스크린리더 통지에 뻔한 꼬리 문장을 넣지 않는다

**스크린리더 통지에 뻔한 꼬리 문장을 넣지 않는다**(2026-08-02 전수 정리, 35건 잔여). 판정선은 **"뒷문장이 새 정보를 주는가"**다. 제거: "잠시 후 다시 시도해 주세요"(실패했으면 재시도는 자명)·"목록에서 선택해 주세요"·"다른 검색어로 시도해 보세요"·"실제 경로는 길찾기 앱을 이용하세요"(잉여인 데다 **타 앱 사용 권유로 읽힌다**). 유지: 원인·조건·한계를 알리는 문장("위치 권한을 확인해 주세요"·"다른 앱이 사용 중인지"·출처 주석의 커버리지 한계·"기존 정보를 유지합니다" 3-state 신호). ⚠ **잉여가 항상 뒤에 오는 건 아니다**(`offline.body`는 heading이 이미 상태를 말해 첫 문장이 잉여였다). 패턴 정규식으로 훑지 말고 **여러 문장인 문자열 전부**를 놓고 판정할 것(정규식 스캔이 "이용하세요"를 놓친 실사고).

### "내 주변" 장소 목록 5종(소아 진료·둘러보기·아이 놀 곳·무장애·문화행사)은 "더 보기" 단계 공개

**"내 주변" 장소 목록 5종(소아 진료·둘러보기·아이 놀 곳·무장애·문화행사)은 "더 보기" 단계 공개**: 클라 10건 초기 표시 + 회당 +10, 라벨은 수치 없는 `actions.showMore`. 소아 진료만 `limit` 없이 provider `SERVER_CAP=50` 상시이고, 나머지 4종 라우트는 **기본 응답 상한 유지 + 옵트인 `limit`(1~50, 범위 밖 400) + 절단 전 `total`**(둘러보기만 예외 하나: 나들이 전용 `groups=all`과 함께일 때 `limit` 1~100, 18종·상한 100 — E58 ②, 미지정 응답은 그대로) — limit 미지정 소비자(CLI/MCP)의 출력 팽창을 막고 "더 보기"를 구현한 웹·iOS만 `limit=50`을 명시 요청한다(웹 `NEARBY_LIMIT_MAX` ↔ Kit `fetchLimit` 미러). 포커스 계약: 누르면 첫 새 항목으로 이동하고 **별도 live region·통지 금지**(웹은 `useLayoutEffect` 페인트 전 재포커스, iOS는 `scrollTo` 선행 가시화+`AccessibilityFocusState`). **정본은 `NightClinicsNearby.tsx`·`ClinicNearbyView.swift`.** 교통 목록·보행 인프라·랜드마크는 절단 너머가 행동을 바꾸지 않아 의도적 비적용.

### 결과 진동은 `ResultHaptic.fire(.success|.attention|.failure)` 한 창구다

**결과 진동은 `ResultHaptic.fire(.success|.attention|.failure)` 한 창구다**(E30 확장, iOS 표준 3종만·스위치 `TrendHaptics.storageKey` 뒤). 통지를 게시하는 자리에 1회성 결과·전이에만 붙이고 반복 상태 통지에는 넣지 않는다. 3-state를 촉각에도 지킨다(있음·없음·실패가 다른 진동). **문장이 나가는 조건 = 진동이 나가는 조건**: 억제 가드가 문장을 버리는 모델(`BeaconModel`)은 `resultHaptic` 창구가 `outputSuppressed`면 건너뛴다. 제너레이터 직접 생성은 기존 발원지 4곳뿐이고 `result-haptic-guard.test.ts`가 잠근다.

---

## 검색·딥링크·i18n

### 검색창 3섹션 결정론 병렬

**검색창 3섹션 결정론 병렬**: 장소(`/api/places`)+주소(`/api/address/search`)는 **매 검색 병렬**, 웹 검색은 **둘 다 0건일 때만 폴백**. 섹션 순서는 건수 내림차순(`orderResultSections`), 통지는 단일 polite 합산(`combinedLiveMessage`), 포커스는 전부 settled 후 1회. 비용 방어는 IP 레이트리밋(60초 30회)+쿼리 1h 캐시(실패는 throw로 캐시 회피). ⚠ **부활 금지 3종**: Gemini 자연어 라우터(deterministic 위에 LLM을 얹어 멀쩡한 쿼리를 악화 — [[gildongmu-search-router-removed-llm-antipattern]]), 명소 별도 섹션(정확도순 전환으로 랜드마크가 자연 부상해 중복이 됐다), 장소 결과의 버킷 섹션 그룹핑(고정 서열이 정확도 1위를 최하단 '기타'에 매몰시킨 실측 6사례). 결과는 항상 **정확도순 플랫 리스트**이고 버킷(`category.ts` ↔ Kit `SearchFilters.swift`)은 **칩 필터 축으로만** 쓴다 — **분류는 순위를 결정하지 않으며 'other'는 실패가 아니라 솔직한 잔여 라벨**이다. ⚠ 버킷 정규식은 부분 문자열 오탐 이력('문화'→사진관, '미술'→공예공방)이 있으니 수정 시 실측 카테고리로 검증. 카카오·네이버 중복은 `mergePlaces`가 흡수.

### 시트 안에서 길찾기로 넘어가면 그 시트가 스스로 닫힌다

**iOS 장소 상세 시트(`PlaceDetailSheet`)와 장소 채팅 시트(`ChatView`)는 `closesOnDirectionsEntry(dismiss)`를 단다**(A89, 2026-12-15 실사용): 길찾기 버튼은 `DirectionsPrefillStore.pending`만 세우고 앱 루트가 탭을 바꾸는데, 시트는 탭보다 위에 떠 있어 루트의 탭 전환으로 닫히지 않는다. 경로는 조회되지만 화면은 시트 그대로였다. 시트는 `pending`이 아니라 진입 횟수 `entrySeq`를 본다(`pending`은 루트가 같은 갱신에서 nil로 되돌린다). 길찾기 버튼이 있는 화면을 새 시트로 띄우면 같은 수정자를 단다. 안내 시트는 닫지 않고 루트가 접는다(`consumeDirectionsPrefill`, 안내는 이어지고 커서는 띠바로 가지 않는다). 길찾기로 닫힌 경우 채팅은 연 카드로 커서를 되돌리지 않는다(길찾기 화면의 착지와 다툰다). 가드 `place-detail-sheet-guard.test.ts`.

### 프리필 진입과 `?dir=` 복원은 필드 값이 같아도 다른 진입이라 표식으로 가른다

iOS `RecentEndpoint.labelRoman`은 지정 당시 보유한 표기를 기존 저장 키 아래 선택 필드로 저장한다. 과거 항목은 `decodeIfPresent`로 nil이며 원명으로 폴백한다. 기록·고정 토글·최근 경로의 출발/도착/경유·선택·프리필 전 경로에서 보존하되 좌표 기반 id·중복 판정은 바꾸지 않는다. 표시 시 추가 조회나 로마자 재생성은 하지 않는다.

**프리필 진입과 `?dir=` 복원은 필드 값이 같아도 다른 진입이라 표식으로 가른다**(B10·E32, 2026-09-11): 장소 상세의 "여기까지/여기부터 길찾기"는 **채움 + 조회가 한 동작**이지만(iOS 2026-09-03 선행, 표식은 `DirectionsPrefill{role,endpoint}`), 웹 `DirectionsView`의 `initialFrom`·`initialTo`는 그 진입과 `?dir=` 딥링크 복원이 **함께 쓰는 prop**이라 값만으로는 둘을 가를 수 없다 — 값에 조회를 걸면 새로고침·URL 직진입·앞으로가기마다 측위 팝업이 뜬다(측위는 조회 경로에서만 일어난다). 그래서 `PlaceSearch.openDirections(prefill)`만 상태에 `prefill: true`를 싣고 `DirectionsView`는 그 표식에서만 마운트 1회 조회한다. 판정(`prefillActionRef`)은 **첫 렌더 값으로 굳혀** 1회 소비한다 — 이후 사용자가 필드를 고쳐도 다시 판정하지 않는다(iOS `pendingPrefillQuery`·`pendingPrefillFocus`와 같은 규율).

조회 조건은 **양끝이 다 확정**이다. 출발지만 채운 진입("여기부터 길찾기")에서 조회하면 방금 누른 버튼에 "도착지를 입력하세요" 오류로 답하게 되므로, 조회 대신 다음 행동인 **도착지 입력에 착지**한다(iOS는 `landFocusAfterResolve(from:)` 정본 시퀀스 재사용 — 지연·검증·1회 재시도, 시뮬레이터로 검출 불가). 조회는 화면 정본 트랜잭션 `runQuery`를 그대로 지나 세대(`genRef`)를 발급하므로 WebMCP 세대 결박 대기자 계약과 충돌하지 않는다. 프리필 끝점은 **그 필드의 스코프**로 최근 장소에 기록한다(출발지 프리필을 도착지 목록에 넣으면 다음에 그 장소를 출발지로 다시 고를 때 검색부터 해야 한다). ⚠ iOS `DirectionsModel.init`에서 `from`·`to`를 **읽으면** 컴파일되지 않는다(`@Observable`이 저장 프로퍼티를 접근자로 감싼다) — 지역 상수로 받아 판정한다.

### 딥링크는 장소 상세의 보조 출구다

iOS 지도 버튼·검색 로터 액션은 URL 빌더가 성공할 때만 만들고, 생성한 URL을 실행 클로저가 사용한다. 한 URL의 부재로 다른 유효 액션까지 감추지 않는다.

**딥링크는 장소 상세의 보조 출구다**: `nmap://`(`deeplink.ts`)·`kakaomap://`(`deeplink-kakao.ts`)는 장소 상세에만 있고 길찾기 화면에는 두지 않는다(E17 폐기 2026-08-23). 종전 "실주행은 딥링크 위임, 자체는 텍스트 브리핑만" 방침은 2026-08-23 K2로 폐기됐다 — 도보·자동차·대중교통 셋 다 자체 실시간 안내를 가지며(iOS 자동차·대중교통은 2.0부터 정식판), "출발 전 미리 듣기" 텍스트 브리핑은 그 앞 단계다. **브리핑 진입점은 길찾기 뷰(웹 `DirectionsView`·iOS `DirectionsTab` 3수단 비교)와 채팅 렌더 카드로 일원화**(2026-07-30) — 장소 상세의 단일 수단 브리핑 진입점은 중복이라 제거했고 재도입 금지. 대중교통 대안은 요약 라벨 disclosure(웹 `aria-expanded`·iOS `DisclosureGroup`)로 펼침, 펼침 본문은 `includeSummary=false`로 구간만(라벨이 요약 전문이라 인접 중복 금지, 실기기 VO 합격 2026-07-30). 웹·iOS·안드로이드 도보는 줄 목록(`lines=2` 판본 — ko 최단 · 큰길 · 계단 회피 중 서로 다른 길만(E52), en 추천·최단. 판본은 `docs/INTEGRATIONS.md` §줄 목록)의 같은 disclosure이고 펼침 상태는 줄 종류마다 따로 든다, 안내 시작 버튼은 줄 안에 있다(라벨이 곧 그 줄 이름). 줄 경로엔 `stepFreeNotice`·스텝 0 문장이 없다. 산문 소비자(채팅·CLI)의 계단 회피 응답은 여전히 서버 `withStepFree`가 **스텝 0을 삽입하고 경유지 인덱스를 +1 밀어 두므로**, 본문에서 그 스텝을 뗄 때(`WalkRouteResult omitNoticeStep`) 인덱스를 한 칸 되돌려야 "경유지 도착" 구획이 제자리다. `lines=2`는 `walkRouteUrl` 인자가 아니라 `DirectionsView`가 덧붙인다(실시간 안내의 `includeGeometry=1`과 조합하면 400). 경로 렌더 카드는 웹 전용, iOS 채팅은 산문이 정본(렌더 3종: places·addresses·webResults, 그 외 타입은 `.unsupported`로 강등).

### 수량 문구는 ICU plural이고 iOS는 카탈로그의 ICU 블록을 Kit 해석기가 푼다

**수량 문구는 ICU plural이고 iOS는 카탈로그의 ICU 블록을 Kit 해석기가 푼다**(A29, 2026-08-31, spec `2026-08-31-plural-forms-design.md`): 수 뒤에 굴절하는 명사가 오는 en·es·fr·it 문장은 `{count, plural, one {# place} other {# places}}`로 쓰고(ko·ja는 `{count}` 그대로, 판정 단위는 키가 아니라 **로케일별 문장** — en "Top {count}"는 굴절이 없고 es "{count} lugares"는 있다), 회피 표기 `(s)`·`/i`·`is/are`는 쓰지 않는다(SR이 "device s"로 읽는다). `messages-to-xcstrings.mjs`는 그 블록을 `{N, plural, one {…} other {…}}`(이름 → ko 등장 순서 인덱스, `#` → `%N$@`)로 **문자열 그대로** 카탈로그에 싣고, Kit `formatLocalized`(`pluralCategory` + `resolvePluralBlocks` + 정수 인자 문자열화 + `String(format:)`)가 `appLocalized`·`kitLocalized` 양쪽에서 푼다. ⚠ **xcstrings 네이티브 `variations.plural`을 쓰지 말 것** — lproj로 컴파일되면 `.stringsdict`(`%#@value@`)가 되어 앱의 명시 언어 lproj 조회가 one/other 값에 닿지 못한다(실험 2026-08-31). ⚠ **수량 인자는 `Int`로 넘긴다**(`String(n)`은 해석기가 정수로 읽어 분기는 맞지만 타입이 뜻을 말하지 않는다), **plural 키를 인자 없이 조회하거나 `String(format: appLocalized(…))` 2단계로 채우지 말 것**(ICU 원문 낭독·분기 없는 치환 — `xcstrings-plural.test.ts`가 소스를 스캔하고 DEBUG는 assert). fr은 0도 `one`("0 lieu")이고 백만 단위 CLDR `many`는 문자열이 정의하지 않아 웹·iOS 모두 other다(공유 fixture `plural-category-cases.json`). 변환 스크립트는 지원 밖 ICU(select·few/many·중첩·아포스트로피 인용)를 만나면 **exit 1**이다 — 스킵된 키는 카탈로그에서 빠져 키 문자열이 낭독되는데 린터는 Swift가 참조하는 키만 잡는다. en plural 키를 더하면 `i18n-plurals.test.ts`의 count=1 골든 표에 승인 문장을 함께 적는다(구조 차이 검사는 "1 places!"를 못 잡는다).
- **한국어만 고친 문구는 출시 전에 `node scripts/i18n-stale.mjs <직전 아카이브 커밋>`으로 뽑아 뜻을 대조한다**(E94). 조사만 고친 경우가 많아 막지 않는다: 목록이 있어도 종료 코드는 0이고, 기준 커밋을 읽지 못할 때만 1이다.

### ko 문장의 플레이스홀더 순서는 iOS 위치 인자 ABI이고 `ios/i18n/arg-order.json`이 그것을 잠근다

**ko 문장의 플레이스홀더 순서는 iOS 위치 인자 ABI이고 `ios/i18n/arg-order.json`이 그것을 잠근다**(2026-09-02, §8 게이트): `messages-to-xcstrings.mjs`가 로케일별 `%N$@` 인덱스를 **ko 등장 순서**로 고정하므로 호출부(`appLocalized`·`kitLocalized`)는 로케일과 무관하게 ko 순서 하나만 지킨다 — ko 번역을 자연스럽게 재배열하기만 해도 호출부 인자가 뒤바뀌는데 빌드·린터·테스트가 전부 통과한다(메모리 `gildongmu-ios-i18n-architecture` 함정 6). 그래서 스크립트가 키별 순서를 manifest로 생성·대조하고 **기존 키의 순서가 바뀌면 exit 1**이다(`xcstrings-arg-order.test.ts`도 저장본 동조를 본다). ko 어순을 바꿔야 하면 그 키의 호출부 인자 순서를 같이 고친 뒤 `node ios/scripts/messages-to-xcstrings.mjs all --update-arg-order`로 manifest를 갱신한다 — 플래그 없이 통과시키는 길은 없다. 안드로이드는 별도 manifest `android/i18n/arg-order.json`이 같은 규칙으로 잠기므로 `node android/scripts/messages-to-android-strings.mjs --update-arg-order`로 함께 갱신한다(`android/README.md` §6). 신규 키·사라진 키는 자동 반영(계약의 생성·소멸이지 변경이 아니다 — 그래서 **키 개명은 게이트 밖이다**: 개명하며 ko 어순을 바꾸면 "제거 1·등록 1"로 통과하니 개명 때는 호출부 인자 순서를 눈으로 본다). 인자 없는 키는 manifest에 없다(0 → 1인자는 호출부가 어차피 바뀐다). ⚠ 인자를 문장 **중간**에 더하는 것도 순서 변경이다(뒤 인자 인덱스가 밀린다). 게이트는 카탈로그를 쓰기 **전에** 돌아 실패하면 두 카탈로그 다 그대로이고, manifest가 없을 때의 부트스트랩도 플래그로만 한다(지우고 재생성하면 재기준선이 되므로). manifest는 앱·Kit 두 타깃 공용 한 벌이라 같은 키가 extra 오버라이드로 타깃마다 순서가 다르면 생성이 throw한다.

### 영어 문구는 용어표를 따른다

**영어 문구는 용어표를 따른다**(E94, 2026-12-02, 진단 `docs/ux-audits/2026-12-02-lang-english.md` 3.11): 한국어만 다듬는 사이 영어에 같은 것을 가리키는 표기가 여럿 쌓였다(KRW와 won, segment와 leg 등). 새 영어 문장은 아래 표기를 쓰고, 표에 없는 낱말은 한국어 문장의 뜻을 따르되 개발자 말(candidate, coordinates, query, fetch)을 쓰지 않는다. 섞이면 낭독에서 바로 티가 나는 것은 `english-terms.test.ts`가 잠근다.

| 대상 | 표기 | 쓰지 않는 표기 |
|---|---|---|
| 통화 | `15,000 won` | `KRW`(철자로 읽힌다), `₩` |
| 카카오 지도 앱 | `KakaoMap`(네이버는 `Naver Map`) | `Kakao Map` |
| 위치를 찾는 중 | `Getting your location…`, 다시 찾을 때 `Getting your location again…` | `Checking your location…`, `Locating you…` |
| 실패 문장의 머리 | `Couldn't …` | `Could not …`, `Failed to …` |
| 경로의 한 구간 | `segment` | `leg` |
| 나들이 | 기능 이름은 언제나 `Stroll`, 베타는 `(beta)` | `stroll (beta)`, `(Beta)` |
| 대중교통 | `Transit` | `Public transit` |
| 자동차 | 수단 이름은 `Car`(동사 `driving`은 그대로) | `Driving directions` 같은 수단 이름 |
| 아이 놀 곳 | `Places for kids` | `Kids play places`, `Kids places` |
| 음향신호기 | `audible pedestrian signal`(서버 도보 안내 문장과 같다) | `audio traffic signal` |
| 제목 대소문자 | 문장형(첫 낱말만), 고유 명칭과 iOS 설정 이름은 그대로 | `Air Quality` 같은 낱말별 대문자 |
| 교차로 | 미국식 `intersection`, `T-intersection`, `fork`, `crosswalk` | `crossroads`, `T-junction`, `junction` |
| 기관 이름 | 약어를 풀어 쓴다: `Ministry of Land, Infrastructure and Transport`, `Ministry of the Interior and Safety`, `Korea Meteorological Administration`, `Korea National Railway`(2020년 개칭) | `MOLIT`, `MOIS`, `KMA`, `Korea Rail Network Authority` |
| 대기질 등급 | 에어코리아 영문 `Good`, `Moderate`, `Unhealthy`, `Very unhealthy` | `Bad`, `Very bad` |

### iOS 위쪽 막대 버튼 이름에는 폭 상한이 있다

**iOS 위쪽 막대 버튼 이름에는 폭 상한이 있다**(E94 넷째 웨이브, 2026-12-02 실기기 미러링·2026-12-03 시뮬레이터 측정): 네 탭 공통 막대(`TitleMenu.swift`)의 가운데 「길동무」 메뉴는 설정으로 가는 유일한 길인데, 양옆 버튼 이름이 길어 자리가 모자라면 iOS가 가운데 항목을 그리지 않고 접근성 트리에서도 뺀다. 오류도 경고도 없고 한국어 화면에서는 보이지 않는다. 시뮬레이터 17e(390pt)에서는 가운데 양옆 여유의 합이 약 18pt 아래로 내려가면 사라졌고, 실기기(13 Pro, 같은 폭, iOS 27.2.1, 실험판)는 영어 옛 이름(여유 합 약 29pt)에서도 사라졌다. 구성 차이는 아니다: 같은 옛 코드를 시뮬레이터에 실험판과 Debug로 띄우면 둘 다 여유 합 29.0에서 메뉴가 남는다(2026-12-03). 실기기에서 메뉴가 남는 선은 재지 못했다.

- **막는 방식**: 이름을 다섯 언어에서 줄인 데 더해, 왼쪽 버튼 글자를 화면에서만 한 줄로 자른다(위원장 판정 2026-12-03). 최대 폭은 언어별 상수가 아니라 `화면 오른쪽 끝 − 좌우 막대 여백 − 가운데 글자 − 오른쪽 틀 − 남길 여유 − 왼쪽 틀 여백`으로 계산한다. 남길 여유는 모든 글자 크기에서 44pt다(실기기 실패값 29보다 넉넉하게, 그래서 영어도 xxl 이상에서는 잘린다). **한국어는 이 계산을 지나지 않는다**: 앱 언어가 한국어면 왼쪽은 자르지도 재지도 않는 종전 버튼이다. 계산으로 지키던 때는 375pt 폭이나 어긋난 측정값에서 한국어가 잘렸다(리뷰 2026-12-03). 접근성 이름은 Text 전체 문자열이라 VoiceOver는 잘린 글자가 아니라 전체 이름을 읽는다(`accessibilityLabel`로 덮지 않는다).
- **글자 폭**: 숨긴 측정용 Text로 잰다(가운데가 이미 빠져도 잴 수 있어야 한다). 가운데 메뉴 라벨은 기본 본문 글꼴이고(`.headline`은 4pt 크다), 측정용 Text는 `.dynamicTypeSize(...xxLarge)`로 막대와 같은 상한을 건다(없으면 접근성 크기에서 한국어를 자른다). 버튼 틀은 글자보다 24pt(좌우 12) 넓다.
- ⚠ **막대 여백은 기기마다 다르다**(17e 20, 18 Pro Max 24): 왼쪽 글자 위치에서 얻되, 버튼 라벨에 `onGeometryChange`를 붙이면 iOS가 틀 안쪽 여백을 12에서 6으로 바꿔 한국어 모양이 달라진다. `.background`의 GeometryReader로 재고 오른쪽 버튼은 건드리지 않는다.
- ⚠ **자른 뒤의 위치를 받으면 화면이 멈춘다**: 자르면 iOS가 틀 여백을 바꿔 왼쪽 글자 위치가 26·32·38을 오가고, 그 값을 받으면 다시 계산하는 고리가 돌아 앱이 하얀 화면으로 멈췄다(CPU 100%). 위치는 자르지 않은 레이아웃에서 잰 값만 받는다. 그 값을 만든 레이아웃의 조건(잘랐는가, 막대 폭)을 콜백 클로저가 함께 캡처해 넘기므로 도착 순서나 시간에 기대지 않는다. 한 번만 받고 굳히거나 0.3초 뒤 받는 방식은 회전·글자 크기 변경 뒤 다시 재지 못하고 굳었다(자르기가 꺼져 메뉴가 빠지거나 중간값으로 더 잘림). 막대 폭이 바뀌면 측정 회차를 올리고 측정 뷰를 `.id(회차)`로 새로 만들어, 위치가 그대로라 알림이 오지 않는 경우에도 새 폭에서 다시 받는다. ⚠ 회전이나 상세 화면 복귀 중에는 자리 잡기 전의 위치(애니메이션 값)가 먼저 와서 지나치게 잘린 채 굳었다(시뮬레이터 실측): 자른 뒤 들어온 위치가 받은 값보다 7pt 넘게 왼쪽이면(자른 상태의 여백 변화는 6) 다시 재고, 막대 폭 하나에 8번까지만 한다. 7pt 안쪽으로 틀린 값은 남아 몇 번에 한 번 8~14pt 더 잘린다(메뉴는 남는다).
- **측정법**: 양옆 이름이나 이 계산을 바꾸면 **여섯 언어 × 글자 크기 여섯**(`xcrun simctl ui <기기> content_size <값>` 뒤 앱 재실행)을 390pt 기기와 더 넓은 기기 하나에서 잰다. 프레임은 xcodebuildmcp 번들 axe `describe-ui`(`snapshot-ui`는 프레임이 없다), 언어는 UserDefaults `appLanguage`, 첫 실행 공지는 `releaseNoticeV3`. 볼 것은 가운데 메뉴가 트리에 있는가, 눌러 설정이 뜨는가, 왼쪽 접근성 이름이 전체인가, 한국어 프레임이 그대로인가, 앱 CPU가 가라앉는가. 조합마다 앱을 새로 띄우는 측정은 다시 재는 길을 지나지 않으니 앱을 켠 채 하는 조작(회전 왕복, 글자 크기 변경, 상세 화면 복귀, 설정 시트에서 언어 변경, 탭 전환)도 본다. Xcode 27에는 Simulator 앱과 simctl 회전 수단이 없어, 측정 빌드에만 넣는 임시 훅(Darwin 알림을 받아 `requestGeometryUpdate`)으로 돌렸다.
- **iOS 18~25는 재지 않았다**: 배포 타깃은 iOS 18.0이다. 버튼 틀(좌우 12)은 iOS 26 이상 막대에서 잰 값이고, 틀이 없는 18~25 막대에서는 계산이 자리를 덜 준다(더 자르는 쪽, 메뉴는 남는 쪽). iOS 18 시뮬레이터 런타임이 없어 시험하지 않았다.
- **접근성 글자 크기의 가운데 메뉴**: 접근성 크기 두 단계에서는 가운데 메뉴를 손가락으로 눌러도(좌표 누름, 라벨 누름, 길게 누름) 시뮬레이터에서 설정이 뜨지 않고, 길게 누르면 시스템 「큰 글자 보기」 표시가 뜬다. 같은 크기에서 왼쪽 버튼은 눌린다. 이번 변경 전 한국어(출시된 3.0)부터 같다. VoiceOver 활성화는 시뮬레이터에서 시험하지 못했다.

### iOS 피커는 언어가 바뀌어도 현재 값·선택지를 다시 그리지 않는다

**iOS 피커는 언어가 바뀌어도 현재 값·선택지를 다시 그리지 않는다**(A51, 2026-09-30; 메뉴 피커도 같다 — E59 2026-10-02 실측): 설정 시트는 앱 루트 `.id` 재생성 밖이라 열린 채 언어가 바뀌고, 본문은 `@AppStorage(AppLanguage.selectionKey)` 관찰로 다시 계산돼 제목·피커 라벨은 새 언어가 되지만 `.pickerStyle(.inline)`의 선택지 행은 태그 정체성이 같아 옛 문자열로 남는다(미러링 관찰: Español → 한국어 전환 뒤 "Claro"·"1,5x"). 언어 피커 밖의 피커마다(E59 뒤로 설정의 피커는 전부 메뉴 스타일이고 인라인은 가드가 금지한다) `.id("<피커>-\(AppLanguage.current)")`로 언어를 정체성에 넣는다. 이름은 형제 행끼리 겹치지 않게 붙이고, 커서가 있는 언어 메뉴 피커에는 걸지 않는다(재생성이 커서를 옮긴다). 가드 `settings-language-relabel.test.ts`. ⚠ 동작 판정은 실기기(§2 A51) — 가드는 배선만 본다.

**메뉴 피커도 같다**(E59, 2026-10-02 시뮬레이터 실측): 인라인 피커를 메뉴 피커로 바꾼 뒤에도 `.id`가 없으면 행의 현재 값이 옛 언어로 남는다(Español → 한국어 전환 뒤 "테마, Claro"). 남는 것은 `ForEach`로 만든 선택지이고, 선택지 `Text`를 직접 나열한 피커(자동차 청취자)는 `.id` 없이도 바뀌었다. 표기를 가리지 않고 언어 피커 밖의 모든 피커에 건다(가드가 메뉴 스타일 줄 기준으로 센다). 실측 방법: 탭 입력이 닿지 않으면 시트를 자동으로 열고 몇 초 뒤 `AppLanguage.select`를 부르는 임시 패치(커밋 금지)로 열린 시트의 언어를 바꾸고 `snapshot-ui`로 행 라벨을 읽는다.

### 데이터 언어 분리

**데이터 언어 분리**(`src/lib/data-locale.ts`): 외부 API는 ko/en만 제공 → 비한국어(en/es/fr/it/ja)는 영문 데이터 공유. **외부 fetch·영문 분기에 `useLocale()` 원시값 직접 금지, `dataLocale`/`prefersEnglish` 경유**(예외: STT Deepgram은 es/fr/it/ja 직접 인식). i18n 키 일관성은 `i18n-messages.test.ts`가 머지 게이트. 언어 선택 UI는 disclosure 메뉴(국기 이모지 금지, 각 언어 자국어 텍스트+`lang` 속성). ⚠ **iOS에서 문장 안 수치는 기기 로케일이 아니라 앱 선택 언어로 포맷한다**(`NumberFormatter.locale = Locale(identifier: AppLanguage.current)`, 매 호출 생성 — 2026-08-17 걸음 수 천 단위 구분자 실사고): `appLocalized` 문장은 앱 언어를 따르는데 숫자만 기기 로케일이면 한 문장 안에서 언어가 갈린다. ⚠ 웹 "내 주변" 0건 문장(`messages/*.json`)과 iOS `ios-extra`의 `ios.nearby.*Empty`는 자동 동기 대상이 아니다. 한쪽을 고치면 다른 쪽도 함께 고친다(2026-09-02 한정어 탈락 실사고).

---

## 채팅

### 에이전트 루프

**에이전트 루프**(`agent-loop.ts` `runAgentLoop`, maxIterations=6): functionCall→`Promise.allSettled` 병렬→관찰 반복, renders·sources 누적. `/api/chat`은 **NDJSON 스트리밍**(`maxDuration=120`), follow-up 칩은 `/api/chat/suggestions`. 도구 throw가 루프 안 죽임, 빈 text는 1회 폴백, 카드는 done에서 1회 마운트(중복 낭독 차단).

NDJSON 줄 경계(A44): `src/app/api/chat/route.ts`의 `JSON.stringify`는 U+2028·U+2029·U+0085를 이스케이프하지 않는다. Swift `bytes.lines`(와 그 Kotlin 미러 `splitStreamLines`)는 그 문자를 줄 경계로 읽어 이벤트 한 줄을 그 자리에서 쪼개고, 깨진 조각은 디코딩 실패 → **답변 전체 유실**. 그래서 `/api/chat`이 직렬화 뒤 세 문자를 `\uXXXX`로 바꾼다(라우트 테스트). 클라이언트 변경 없음.

### 장소 앵커 불변식

**장소 앵커 불변식**: `placeContext` 있으면 주변 도구는 `anchorOf(ctx)`=장소좌표 기준, 단 **길찾기 출발지는 실제 `userLocation`**(장소로 안 덮음). 장소 앵커 시 기기위치 nearby 카드는 render 생략(산문이 정본). `placeContext` 없으면 동작 byte-identical.

### 장소 특징 날조 금지

**⚠ 장소 특징 날조 금지**: 도구가 준 필드만 — Gemini가 카페 분위기·평판을 사전지식으로 날조하면 시각장애 사용자가 검증 불가([[agentic-llm-fabricates-unstated-fields]], systemInstruction에 명시). 도구는 provider 직접 import 호출(`ToolResult{data,render?,source?}`), self-fetch 카드+출처(`SourceList`) 노출, `data`는 LLM에만(PII 누수 차단).

### 마크다운 답변

**마크다운 답변**(`react-markdown`+`remark-gfm`): 헤딩은 강조 단락으로 다운그레이드(아웃라인 오염 방지). ⚠ **loose list `remarkTightLists`로 tight 강제** — `<li><p>` 중첩이 iOS VoiceOver 이중 낭독([[markdown-loose-list-voiceover-double-read]]). 완료 통지는 효과음(`playReceive`)+포커스 이동(진행만 live region).

### 개인정보 3자 일치 불변식

**개인정보 3자 일치 불변식**: 수집·전송 항목을 바꾸면(새 데이터 유형·새 제3자) 웹 `/{locale}/privacy` 카피 + iOS `PrivacyInfo.xcprivacy` + ASC 영양 라벨(`docs/appstore/1.0-submission-draft.md` §7)을 **동시 갱신** — 불일치는 심사 거절·앱 제거 사유. iOS 받아쓰기는 온디바이스라 오디오는 세 곳 모두 미신고가 정본.


### 장소·주소 카드 탭=상세 진입

**장소·주소 카드 탭=상세 진입**(`place-open-request` 브릿지, 상세 열림 중엔 같은 히스토리 엔트리 교체): `requestOpenPlace`를 `PlaceSearch`가 구독해 상세를 연다. 다른 카드로 갈아탈 땐 새 `pushState` 대신 `openSeq` 증가로 상세 뷰를 재마운트(뒤로가기 1회로 채팅까지 복귀). 주소 카드는 탭 시 `/api/geocode`로 좌표를 확보한 뒤 여는데, 왕복 중 오버레이가 닫히면(`aliveRef`) 도착 응답을 폐기한다(헌장 §6 ⑨ 이탈 게이트 동형).

### 채팅 도구는 27개이고 목록 정본은 코드다

**채팅 도구는 27개이고 목록 정본은 코드다**(`src/lib/chat/declarations.ts`, 도구 실행은 `router.ts`의 `executeFunction`이고 `agent-loop.ts`는 그 루프다). 각 도구는 키 게이트를 통과할 때만 declaration에 오른다. ⚠ **카드 없이 산문이 정본인 도구 8종**(문화행사·날씨·혼잡도·보행 인프라·도보 경로 + K3 신규 3종: 첫차·막차·무장애 상세·정위)은 렌더 카드를 만들지 않는다(도보 경로만 `routeStart`를 신고한 요청에 안내 시작 카드를 싣는다, E83). **말한 출발지의 답은 `route-start`에 칸을 더하지 않고 새 타입 `route-open`으로 갈랐다**(E93): 옛 앱은 모르는 타입을 통째로 버리므로 신고가 새어도 말한 출발지의 답에 [안내 시작]이 서지 않는다. `route-start`만 신고하는 앱의 응답은 바이트까지 그대로여야 한다(`route-origin-mode-tool.test.ts`). 묶음 열쇠는 출발지와 도착지 좌표이고(`route-start`의 출발지는 지금 위치라 둘이 섞이지 않는다), 도착지 이름 줄은 카드 수가 아니라 서로 다른 도착지 수로 정한다. 웹과 Kit이 fixture `chat-route-open-render.json`을 함께 돌린다. **한눈에 보기(`get_nearby_overview`)는 예외다**(2026-08-24 K4, 유라 님 리포트 — 산문 전용이던 K3 설계가 iOS 장소 카드·"장소 N곳" 헤딩·산문 블록 버튼을 통째로 지웠다. 셋 다 같은 답변의 렌더 카드 장소에서 파생되므로 카드가 없으면 본문 버튼도 없다): `assembleNearbyOverview`가 불릿과 별도로 장소 투영 `places`(불릿 순서 → 거리순, id dedupe)를 내고 라우터가 `{type:"places"}` 카드로 싣는다 — props-driven 카드라 지명·앵커 조회에도 낸다(self-fetch 카드 금지는 좌표가 어긋나는 카드에만 걸린다). wire(`/api/nearby/overview`)엔 싣지 않는다. 불릿당 명명 수는 고정 2가 아니라 `overviewNearestCap(count)` 계단식(<5: 2 · 5~9: 3 · ≥10: 4)이고 웹·iOS 둘러보기·채팅이 한 조립을 쓴다. **지명(`place`)·장소 앵커 조회는 기기 위치 self-fetch 카드(`subway-nearby`·`clinics-nearby`·`barrier-free-nearby`·`kids-nearby`·`surroundings-nearby`)를 내지 않는다** — 카드가 산문과 다른 좌표를 보여 주면 SR 사용자에겐 반증 채널이 없다(`placeMode` 판정, `place-arg-tool.test.ts`). 지명→좌표는 `resolveCoord` 한 곳(카카오 키워드 1위)이고 **해석된 장소를 `resolvedPlace`로 data에 되돌린다** — "후쿠오카"가 대구의 동명 가게로 풀린 실측(2026-08-23)이 있어 조용한 대체가 거짓 답이 된다. 해석 실패는 현재 위치로 폴백하지 않고 `placeNotFound`(위치 부재 문구와 다른 문구 — 같으면 사용자가 권한을 의심한다). 길찾기 `via`도 같은 원칙이고 대중교통은 ODsay 미호출 `unsupported:"waypoint"`(route:null만 주면 "경로 없음"으로 낭독돼 거짓). 공기질·날씨 declaration은 긍정 트리거("직접 질문·야외 활동 적합성일 때만")로 과잉 조회를 억제하되, **공기질 호출 시 `get_weather` 동반**을 공기질 쪽에 명시한다 — 날씨 쪽 트리거 문구만으로는 동반이 성립하지 않았다(실측). `get_walk_infrastructure`는 무키라 게이트가 없고 서비스 계층만 호출한다. 27개에는 복합 경로 `plan_journey`와 버스 노선 `get_bus_route`(E87)가 든다. `get_bus_route`는 카드 없는 산문 도구이고 계약은 spec `2026-11-14-e87-chat-bus-route-tool-design.md`가 정본이다.

### 모델 교체는 `npm run eval:ab`(스킬 공통 명령, `test:ab`와 동일 — 실호출 A/B 하네스 `src/__ab__`)로 판정한다 — 벤더 벤치마크로 올리지 말 것

**모델 교체는 `npm run eval:ab`(스킬 공통 명령, `test:ab`와 동일 — 실호출 A/B 하네스 `src/__ab__`)로 판정한다 — 벤더 벤치마크로 올리지 말 것.** 날조 축은 사람이 읽는 judge가 아니라 `src/__ab__/grounding.ts`가 자동 판정한다(도구 반환 JSON 대비 답변 엔티티 대조 + 강등 전용 어휘, `safety` 케이스는 REPS회 전부 통과 pass^k가 게이트, 머지 게이트 `grounding.test.ts`). 케이스 스키마·리포트 6항은 스킬 `llm-model-eval`이 정본. 프로덕션 systemInstruction·도구 선언·`runAgentLoop`를 그대로 태워 도구 선택·지연·토큰·산문을 비교한다(⚠ systemInstruction 정본은 `src/lib/chat/system-instruction.ts` 하나다 — 라우트·하네스 어디에도 복제하지 말 것. 사본을 두면 한쪽만 개정됐을 때 A/B의 전제가 조용히 무너진다)(구글이 내세우는 축은 코딩·장기 에이전트라 우리 부하와 다르다 — 2026-08-15 3.7-flash가 그 벤치마크 우위에도 날조 축에서 회귀해 기각됐다, `docs/BACKLOG.md` C5). ⚠ **비용 비교 시 `candidatesTokenCount`에 `thoughtsTokenCount`를 더해야 한다** — 요금은 "thinking 포함 출력"인데 두 필드는 분리돼 있어(`total = prompt + candidates + thoughts`, 실측 확인) 빼먹으면 thinking을 적게 쓰는 모델이 되레 비싸 보인다.

### iOS 채팅 AI 동의 게이트(App Review 5.1.2(i), 2026-07-21)

**iOS 채팅 AI 동의 게이트(App Review 5.1.2(i), 2026-07-21)**: 미동의 시 채팅 탭·장소 sheet가 `ChatConsentView`로 대체되고 `ChatModel.send`도 `AIChatConsent.granted` 가드로 전송을 구조 차단(이중 방어) — 채팅에 새 전송 경로를 추가하면 이 가드를 우회하지 않는지 확인. 철회는 설정 "AI 채팅" 토글. `/api/chat`엔 IP 레이트리밋(60초 10회, `checkChatRateLimit`). **follow-up 칩**(`/api/chat/suggestions`, 2026-08-24 dodo 이식)은 답변당 1회 경량 호출이라 **별도 리밋**(60초 20회)이고 실패·키 없음은 200 `{suggestions: []}`(칩 부재는 정상 상태). 구성은 2개 자연 연속 + 1개 뜻밖(앱이 답할 수 있는 범위로 제한 — 못 답하는 칩은 SR 사용자에게 헛걸음). ⚠ `gemini-3.6-flash`는 `thinkingBudget: 0`을 400으로 거부한다 — `ThinkingLevel.LOW`. 칩 탭은 칩이 사라지기 전에 보내기 버튼으로 포커스를 선점한다(웹 `sendButtonRef`, iOS는 `questionRevision`이 덮는다).

follow-up 칩 예산(A45): 서버 생성 예산 15초, 클라이언트 3벌(웹 훅·Kit·`:kit`) 20초, "클라이언트 > 서버"는 소스 가드 `budget-guard.test.ts`. thinking은 LOW 유지(관측 실패가 6초 컷·503이라 thinking이 원인이라는 근거가 없고, 품질 변화는 eval 없이 바꾸지 않는다). 라우트는 실패·타임아웃을 전부 빈 목록 200으로 접으므로 클라이언트에선 "칩 없음"으로만 보인다.

### 채팅 진입 두 갈래와 React 비의존

`src/lib/chat`·`src/lib/gemini`는 **React 비의존**(dodo 이식성). 진입은 두 갈래: **장소 상세의 "이 장소에 관해 물어보기" 오버레이**(`ChatOverlay` 모달, `canShowChat`=`hasGeminiKey()`, 장소마다 새 대화) + **홈 옴니박스의 [AI에게 질문] 범용 진입**(2026-07-30, `SearchBar`의 `onAsk` prop → `place` 없는 `ChatOverlay`, 검색 `?q=`와 분리된 경로라 URL 미기록). ⚠ 과거 메인 페이지 검색⇄채팅 모드 토글은 폐기(`ModeToggle`·`mode-state.ts` 전부 제거).

### 답변 복사·듣기는 평문 한 벌과 통지 창구 하나를 쓴다

**답변 복사·듣기는 평문 한 벌과 통지 창구 하나를 쓴다**(B12 2026-09-24, spec `2026-09-24-web-chat-copy-listen-design.md`). 웹 [복사][듣기]의 입력은 `markdownToPlainText`(`src/lib/markdown-plain-text.ts`) 하나이고, 결과는 Kit `MarkdownPlainText.strip`과 같아야 한다(공유 fixture `markdown-plain-text-cases.json`을 웹·Kit·안드로이드 `:kit`(`MarkdownPlainTextTest.kt`) 테스트가 함께 읽는다).

- ⚠ **이 파일에 JS 약칭 클래스(`\s`·`\w`·`\d`)와 `m` 플래그를 쓰지 않는다(예외: 임의 문자 `[\s\S]`는 두 엔진에서 같다).** Kit는 ICU라 `\w`가 한글을 포함하고, `\s`·트림 집합이 다르고(U+FEFF·U+0085·U+200B), 여러 줄 `^`·`$`의 줄 경계가 다르다(ICU는 VT·FF·NEL도 줄 경계이고 CRLF를 한 단위로 본다). dodo 원본 그대로는 무작위 입력 6,000건 중 602건이 Kit와 갈렸다. 규칙을 바꾸면 차분 퍼즈(spec §2)로 다시 잰다.
- "복사됨"·듣기 실패는 `ChatInterface`의 진행 통지 창구(명령형 `textContent`)로만 낸다. 대입은 같은 문장이어도 텍스트 노드를 갈아 끼워 다시 읽히고, 2초 뒤 빈칸이 아니라 그때의 진행 문장(`progressTextRef`)으로 되돌린다.
- 듣기(`useTtsPlayback`)는 `speechSynthesis`가 정본이고 `/api/tts`(과금)는 로케일 보이스가 없을 때만이다. 발화 객체는 ref로 붙잡고(GC되면 `onend`가 안 온다), `onend` 없이 멎으면 1초 감시가 라벨을 되돌리며, `cancel()`은 재생 중일 때만 부른다(직후 `speak`를 삼키는 Chrome 함정).
- 받아쓰기 누름 정지는 `VoiceRecordButton`을 고치지 않고 `ChatInput`의 `display:contents` 래퍼 `onClickCapture`로 건다(녹음 시작보다 먼저).

### iOS 기기 음성 합성기는 엔진 프로세스가 끝나면 갇히고, 무음은 시작 신호가 아니라 진행 신호로 가른다

**iOS 기기 음성 합성기는 엔진 프로세스가 끝나면 갇히고, 무음은 시작 신호가 아니라 진행 신호로 가른다**(A86 2026-12-15, 실기기 실측). `AVSpeechSynthesizer`의 한국어 음성은 앱에 딸린 별도 프로세스(MauiAUSP)가 만든다. 앱이 정지(suspend)된 동안 그 프로세스가 끝나면(실사용은 유휴 종료, 실측은 `devicectl device process signal --signal SIGKILL`) 앱이 깨어날 때 `extension connection was invalidated`를 받고, 앱 수명 동안 쓰던 합성기는 끊긴 연결을 쥔 채 남는다.

- 갇힌 합성기의 `speak`는 시작 신호(`didStart`)를 곧바로 주고, 단어 진행 신호(`willSpeakRange`)와 끝 신호를 주지 않으며 `isSpeaking`이 참으로 남는다. 시작 신호는 정상 발화에서도 엔진 기동보다 먼저 오므로 소리의 증거가 아니다.
- `stopSpeaking`으로는 풀리지 않는다. 새로 만든 합성기는 곧바로 새 엔진을 띄워 말한다. 그대로 두면 갇힌 발화로부터 300초 뒤 프레임워크가 연결을 정리하고 그 문장을 5분 늦게 말한다.
- 앱이 깨어 있는 동안(안내 세션의 위치 배경 모드) 엔진이 끝나면 기존 합성기가 스스로 새 엔진을 띄운다. 갇힘은 「정지 중 엔진 종료 → 깨어남」에서만 생긴다.
- 그래서 `TtsPlayer`는 모든 발화(`beginSpeaking`)에 무음 감시를 건다: 이 합성기가 단어 진행 신호를 낸 적이 있는데 3초(`DeviceSpeechStall.timeoutSeconds`) 안에 진행 신호(단어 진행·끝·취소)가 없으면 갇힌 합성기를 멈추고 버린 뒤 새 합성기로 같은 문장을 한 번 다시 말한다(`speakAgainOnNewSynthesizer`). 세대(발화 토큰)는 그대로라 안내 대기 칸 추적과 채팅 듣기 버튼 상태가 이어지고, 델리게이트 객체는 버리지 않고 새 합성기에 붙인다(재생 중 해제 크래시). 감시 시간 전에 끊는 발화도 진행 신호 없이 0.5초를 넘겼으면 `halt`가 합성기를 바꾸고(빨리 껐다 켜면 갇힌 합성기가 남는다), 앱 정지로 판정이 감시 시간보다 2초 넘게 늦으면 지난 문장은 다시 말하지 않고 정지한 뒤 합성기만 새로 만든다. 판정은 Kit `DeviceSpeechStall`.
- ⚠ 무음 판정을 「엔진 기동 줄 없음」이나 재생 대기열의 underflow 줄로 하지 않는다. 엔진이 이미 떠 있으면 기동 줄이 없고, underflow는 모든 발화 끝에 붙는다. 확정 기준은 「엔진이 죽은 뒤 새 엔진 기동(`Successfully spawned MauiAUSP`)이 없음」이다. 기록은 실험판 `ttsDiag`(os_log 범주 `tts`)를 `pymobiledevice3 syslog collect`로 받아 읽는다.

---

## WebMCP 도구층

### 도구 목록 정본은 코드다

**도구 목록 정본은 코드다**(`src/lib/webmcp/manifest.ts` — `describe_app`·`search_places`·`get_place_info`·`plan_directions`·`get_transit_route_detail`·`get_route_steps`·`read_current_view`). **루트 `PlaceSearch`가 마운트 1회 상시 등록**(`useWebMcpTools`, 뷰 전환에 재등록 0, 런타임 부재는 침묵). 가용하지 않은 도구도 등록하고 실행 시 `notConfigured`다. 화면별 등록·진입 전용 `open_*` 도구·`focus_item`·안내 세션 도구는 W2에서 삭제됐고 `webmcp-removal.test.ts`가 재발을 막는다 — **도구가 필요한 화면으로 스스로 옮긴다**(`ensure-view.ts`: 홈은 `toHome` 유한 언와인드, 상세는 `requestOpenPlace`, 길찾기는 `openDirections(null)` — 전부 화면이 원래 쓰는 핸들러).

### 장소 정보 축은 화면 소유 명령이다

**장소 정보 축은 화면 소유 명령이다**(`place-axes.ts` + `useAxisSource`): `PlaceDetail`이 축 엔트리 6개를 만들고 `present`를 **props에서 게시 시점에 확정**한다(자식 attach 여부가 아니다 — 게시 직후 미등록 창의 거짓 `notConfigured` 차단). 역 섹션은 `load(force, source)`를 채워 넣을 뿐이고 `source:"tool"`은 **헤딩 착지만** 건너뛴다. 정착은 명령 시점 세대에 결박되며 `gen < 기대`는 커밋 전 대기, `>`는 `superseded`, `=`일 때만 status를 본다 — ⚠ **마운트 축의 초기 `loading` 세대는 마운트 로드 세대(1)와 같아야 한다**(다르면 게시 직후 첫 `ensureLoaded`가 거짓 `superseded`, 리뷰 실측). ⚠ 정착 통지는 부모 effect가 아니라 **자식이 자기 status 커밋 뒤** 낸다(자식 setState는 부모 effect를 돌리지 않는다). ⚠ 레지스트리는 `useMemo`라 StrictMode 이중 effect에서 `arm()`으로 재무장한다(안 하면 dev에서 전부 `aborted`). `refresh`는 직전 데이터를 유지한 채 재조회하고 실패는 `refreshError`다. 사용자 클릭은 종전대로 `load(false,"user")`이고 `force`는 도구 refresh 전용이다(사용자 새로고침 실패가 "직전 데이터+ready 통지"로 위장하지 않게).

### 출력은 `finish(value, SHAPE)`만 지난다

**출력은 `finish(value, SHAPE)`만 지난다**(`output.ts`): allowlist에 좌표성 키가 없고 `assertNoCoordinates`가 값 안의 좌표(쿼리 이름·JSON 키·십진 쌍·URL 경로 쌍·2원소 배열)를 잡는다. 1,500자 상한은 **항목 단위 생략**뿐이고 문자열을 자르지 않는다. `get_place_info`는 축 순서(`arrivals.items → facilities.metro.groups → facilities.korail.lines → timetable.lines → basic.stationMeta.lines → barrierFree.facilities`)로 빼고, 단일 축 + `offset`(0도 페이징이다)이면 page 모드로 전량 회수가 가능하다. 정착 데이터의 재직렬화는 fetch가 아니라 예산(`tool-budget.ts`)을 쓰지 않는다. 예산 버킷은 upstream 단위다 — 한 축이 upstream 둘을 부르면 버킷도 둘(`stationFacilities`·`stationFacilitiesMetro`, 안 나누면 첫 호출이 항상 `partial`, W2-B1 2026-08-30). `search_places.web[].url`은 origin+path만이고 path에 좌표쌍이 있으면 키를 뺀다.

### 사람 문장은 화면과 같은 함수에서 나온다

**사람 문장은 화면과 같은 함수에서 나온다**: 역·무장애 줄은 `src/lib/place-lines/*`(컴포넌트와 도구 공용, `t`는 화면이 넘긴다 — 소스가 `data`에 줄을 실어 도구는 i18n을 모른다), 스텝은 `src/lib/route-step-items.ts`, 대중교통 라벨은 `DirectionsView.transitRouteLabel`. ⚠ **공유 헬퍼는 컴포넌트 모듈이 아니라 lib에 둔다** — 기존 컴포넌트 테스트가 `../WalkRouteBriefing`류를 통째로 목킹하므로 그 모듈의 새 named export는 목에 없어 스위트가 통째로 죽는다(2026-08-27 실측 40건). ⚠ 렌더 대조 테스트는 동어반복이다(컴포넌트가 같은 함수를 부른다) — 문장 변이는 **리터럴 기대값**만 잡는다.

### 화면은 브릿지를 뷰 레지스트리에 게시하고 도구는 실행 시점에 읽는다

**화면은 브릿지를 뷰 레지스트리에 게시하고 도구는 실행 시점에 읽는다**(`view-registry.ts`): `PlaceSearch`→`HomeBridge`(상시), `PlaceDetail`→`PlaceBridge`(identity=`place.id`), `DirectionsView`→`DirectionsBridge`. 이동 뒤 대기는 뷰 이름이 아니라 **정체성**(`placeId`·`publishedAfter` 순번)에 결박한다 — 장소 A 게시 중 B 요청이 조기 성공하지 않게. withdraw는 자기 브릿지일 때만 지운다(`key` 리마운트의 옛 cleanup 방어).

### 도구층은 한 번에 하나만 실행한다

**도구층은 한 번에 하나만 실행한다**(`tool-lock.ts`): 화면을 옮기는 도구는 `withOp`로 `op` 토큰을 받고(잠겨 있으면 `busy{running}`), 이동·축 실행·정착 대기 전부를 그 `op`에 결박한다. 전체 상한 30초, 만료·release된 `op`의 늦은 완료는 결과에 반영되지 않는다(`isLive()`). ⚠ 이미 끊긴 호스트 signal로는 잠금을 잡지 않는다(끊긴 signal엔 abort 이벤트가 다시 오지 않아 30초 봉쇄가 됐다, 리뷰 검출). `describe_app`·`read_current_view`는 잠금을 지나지 않는다.

### 검색은 트랜잭션이다

**검색은 트랜잭션이다**(`PlaceSearch`): 세대(`attempt`)와 세 분기(장소·주소·웹, `pending|done|empty|error|skipped`)를 ref로 들고 정착은 **커밋 뒤 effect**가 커밋 상태 일치를 보고 판정한다. `busy` 판정은 커밋 뒤에 갱신되는 `statusRef`가 아니라 동기 갱신되는 분기 표로(연속 호출에서 statusRef는 아직 idle이다). `toHome`은 popstate **또는** 1초 중 먼저 오는 것을 기다리고 상태로 진전을 재판정한다(3회 상한 `viewChanging`, popstate 귀속 없음, 상태 직접 대입 없음).

### 도구층이 능동적으로 옮기는 포커스는 0이고 한 호출에 착지는 최종 화면의 기존 착지 하나뿐이다

**도구층이 능동적으로 옮기는 포커스는 0이고 한 호출에 착지는 최종 화면의 기존 착지 하나뿐이다**(spec §6). 언와인드 중간 착지는 두 신호로 억제한다 — `PlaceSearch`의 복귀 착지(`suppressFocusRef`)와 **재마운트되는 자식 뷰의 마운트 착지**(`isUnwinding()` — `PlaceDetail`·`DirectionsView`의 제목 focus effect가 본다). 이동 표시(`markChanging`)와 다른 축이다: 상세·길찾기로 **가는** 이동의 마운트 착지는 최종 착지라 해야 한다.

### 도구의 길찾기 조회는 화면 정본 `runQuery(request)`를 부르고 세대 결박 대기자로 기다린다

**도구의 길찾기 조회는 화면 정본 `runQuery(request)`를 부르고 세대 결박 대기자로 기다린다**(`DirectionsView`): 종단 phase의 resolve는 **커밋 뒤 effect**(`settleAfterCommit` → `pendingOutcomeRef`)에서, `bridgeRef` 갱신 effect **뒤에** 선언되고 커밋된 `results.planId`·`phase`가 일치할 때만 푼다. 안내 세션이 살아 있으면 `sessionActive`로 거절하고 **세션을 끊지 않는다**(화면의 사용자 조회는 끊는다 — 그 차이가 의도다). 새 세대 시작이 앞 대기자를 `superseded`로 끝낸다.

여정 결과는 7개 도구 계약 밖이라 `buildToolPlan`(`DirectionsView.tsx`)이 결과 전과 같은 `null`을 낸다. 수단이 전부 `null`인 plan을 내면 에이전트가 「경로 없음」으로 읽는다(E70-f 구현 리뷰 M1).

### 사용자 조작이 언제나 도구를 이긴다

**사용자 조작이 언제나 도구를 이긴다**: 검색·정렬·축 닫기·새 조회는 새 세대를 발급하고 앞 세대 도구 대기자는 `superseded`. 모달(채팅·현재 위치 지정 — 허브의 것은 `markModal`로 표식, 길찾기 화면 안의 여정 입구 질문 `markModal("journeyTransfer")` E77)이 열려 있으면 `modalOpen`으로 거절하고 닫지 않는다. 이미 길찾기 뷰라 이동 가드를 지나지 않는 같은 화면 안 모달은 도구가 직접 `anyModalOpen()`을 보고, 끝점 해석 fetch 사이에 열릴 수 있으니 `runQuery` 직전에 한 번 더 본다(`plan-directions.ts`).

### 손잡이는 불투명 `ref`

**손잡이는 불투명 `ref`**(`place-refs.ts`: 문서 nonce·검색 세대·출처·순번 base36). 해석은 `runSearch` **정착 시 동결한 스냅샷**(`HomeBridge.snapshotFor`)에서 한 번이고 가변 화면 상태를 다시 읽지 않는다. nonce 불일치·세대 불일치는 `staleResult`(복구는 `search_places` 재호출 — 실패 출력에 `recovery`+`query`), 순번 밖은 `notFound`.

### privacy `agent` 절은 웹 전용이다

privacy `agent` 절은 웹 전용이라 iOS `PrivacyInfo`·ASC 라벨 3자 일치 대상이 아니다. 단 도구 출력에 새 데이터 유형을 실으면 그 문장(6로케일)을 함께 고친다.

---

## iOS 빌드 구성

### `Experimental`이 한꺼번에 정하는 것

**`Experimental`이 한꺼번에 정하는 것**: `EXPERIMENTAL` 컴파일 조건 · 번들 ID `space.dodoplanet.gildongmu.dev` · 표시 이름 `…실험` · 아이콘 `AppIconExperimental`. 번들 ID가 달라 **공식판과 한 기기에 공존**한다(설정·동의는 앱별로 분리). ⚠ 위치 권한 문구는 이 목록에 없다(정식 문구 한 벌).


### 한 버튼이 두 역할을 겸하면 봉인이 그 버튼을 통째로 지우거나 통째로 남기지 못한다

⚠ **한 버튼이 두 역할을 겸하면 봉인이 그 버튼을 통째로 지우거나 통째로 남기지 못한다**(2026-08-15). 안내 시작 섹션의 버튼은 추적 중엔 "중지"(항상 유효), 비추적이면 직선거리 안내 시작(봉인 대상)이라, 섹션 표시 조건만 막으면 **실패 상태 경로**로 섹션이 떠서 봉인이 뚫렸다. 조건은 역할별로 쓴다(`beacon.isTracking || 플래그`). 2026-10-01 2.0 졸업 때 그 비추적 얼굴(간략 단독 시작, `beacon.briefGuideStart`)을 지워 버튼은 추적 중 "안내 종료" 하나가 됐다 — 간략 안내는 모드가 아니라 내부 강등이라(E16 축2) 단독 진입점을 되살리지 않는다(`guidance-gate-drift.test.ts`가 식별자 0건을 센다).

### 실기기 배포

**실기기 배포**: 실험판은 `CONFIGURATION=Experimental ./ios/deploy-device.sh`, **공식 번들은 `CONFIGURATION=Release ./ios/deploy-device.sh`**(2026-08-24). 환경변수 미지정이면 `Debug`인데, ⚠ **Debug는 공식 번들 ID로 설치되면서 `#if DEBUG || EXPERIMENTAL` 진단 UI(내 주변 하단 음향신호기 BLE 진단 섹션·설정의 자동차 안내 청취자·좌우 안내음 피커)를 켜므로 위원장 기기에서 "정식판에 실험 섹션이 보인다"로 나타난다**(실사고 2026-08-24 — App Store 빌드에는 없다. Release 바이너리 대조로 확인). Debug는 시뮬레이터·로컬 dev 서버 전환용이지 기기 정식판 확인용이 아니다. `deploy-device.sh`는 **여러 repo 공통본**이라 구성 이름·기본값을 스크립트에 박지 않는다.

### 코드 게이트

**코드 게이트**: 안내 세션 진입점을 막는 실험 플래그는 지금 `experimentalGuideSegmentsEnabled`(E97, `GuideSession.startSegment`) 하나다. 졸업한 플래그: 도보(2026-08-15), 자동차·대중교통 `experimentalGuidanceEnabled`와 백그라운드 음성 `experimentalBackgroundSpeechEnabled`(2026-10-01 2.0, spec `2026-10-01-release-2.0-graduation-design.md`), 건너는 길 이름 `experimentalCrossingRoadEnabled`(2026-10-05, 서버 판본 2의 일부로 접어 옵트인 `crossingRoad=1`도 없앴다, INTEGRATIONS §판본 2 문장과 횡단 방향), 안내 시트 제목 행 `experimentalGuideTitleActionsEnabled`(2026-10-27 E75, spec `2026-10-27-e75-guide-sheet-refresh-design.md`), 여정 `experimentalJourneyEnabled`(2026-11-14), 나들이 `experimentalOutingEnabled`·상단 줄 새로고침 자리 `experimentalTopBarRefreshEnabled`·채팅 답의 수단별 안내 시작 `experimentalChatGuideEnabled`(2026-11-27 3.0)·탭 순서 `experimentalTabOrderEnabled`(2026-11-28 3.0, spec `2026-11-27-e92-release-3.0-design.md` §4. 나들이 안의 「말로 묻기」 답변 모델 줄만 `#if DEBUG || EXPERIMENTAL`에 남고 정식판은 `openai` 고정) — 선언째 지웠고 가드가 식별자 0건을 센다. 실험 기능을 새로 넣을 때도 같은 방식이다: `#if EXPERIMENTAL`로 갈리는 상수 하나, 그 상수를 보는 자리는 진입점(세션 시작 호출)이며, 졸업은 검사 삭제다.

### 봉인의 판정 축은 플래그 참조 목록이 아니라 세션을 시작시키는 호출 전수다

⚠ **봉인의 판정 축은 플래그 참조 목록이 아니라 세션을 시작시키는 호출 전수다**(2026-08-15). 둘은 같은 집합이 아니다 — 참조 중 일부는 진입점이 아니고(사전 고지 문구), 반대로 진입점인데 플래그를 안 보는 자리가 있다(실패 뒤 재시작). 그래서 가드가 `ENTRY_CALL`의 **여섯 형태**(`beacon.toggle(`·`beacon.restart(`·`session.startBeacon(`·`self.startBeacon(`·`beginBeacon(`·`GuideSession.shared.startJourney(`)의 **호출 수**를 세고(현재 16곳, 12곳 뒤의 내역은 가드 주석이 정본이다. 2026-10-19 E73이 환승 도보 내부 인계 `transitTransferWalk`의 `beginBeacon(`을 더해 12곳. 그 전: 2026-10-17 E70이 승차 전 도보의 `self.startBeacon(`을 거부 가드 없는 본문 `beginBeacon(`(호출 셋)으로 바꾸고 여정 시작 `startJourney(`를 더해 10곳, A68이 길찾기 탭의 `beacon.restart(` 하나를 `restartBeacon` 안 둘로 옮겨 11곳. 형태별 내역은 가드 주석이 정본. 그 전: 2026-10-01 2.0이 간략 단독 시작 `beacon.toggle(`을 지워 8곳에서 줄었다. 그 전 경위: 2026-08-23 K2 자동차 종료 화면의 도보 인계 `acceptCarWalkHandoff`가 7번째, 2026-08-30 A25 승차 전 도보 `GuideSession.startTransit`의 `startBeacon`이 8번째였고, 2026-09-23 E42가 도보 두 호출을 줄 목록 한 호출로 합쳐 7곳, 2026-09-26 E51 나들이 귀환 인계 `acceptOutingReturn`의 `startBeacon`으로 8곳. 나들이 세션 자체의 시작 `startOuting`은 별도 단언이 진입점 둘과 그 둘이 플래그·`#if` 조건 밖인지를 본다), 늘면 실패해 spec 표를 갱신하며 정식판 도달 여부를 판정하게 한다(`src/lib/__tests__/guidance-gate-drift.test.ts`). ⚠ `restart`가 목록에 있는 이유가 바로 위 "실패 뒤 재시작"이다 — A13이 그것을 더했을 때 `toggle`만 세던 검사가 새 진입점을 통째로 놓쳤다. 게이트 property만 검사하면 새 진입점을 영영 놓친다.

### `INFOPLIST_KEY_*` 빌드 설정만으로는 구성별 분기가 안 된다

⚠ **`INFOPLIST_KEY_*` 빌드 설정만으로는 구성별 분기가 안 된다.** `InfoPlist.xcstrings`의 로컬라이제이션이 그 값을 **이긴다**(실측). 그래서 표시 이름은 빌드 페이즈 `ios/scripts/experimental-infoplist.sh`가 컴파일된 `*.lproj/InfoPlist.strings`를 후처리한다. 그 스크립트는 **접미사가 실제로 붙었는지 다시 읽어 확인**하고 하나라도 실패하면 빌드를 멈춘다(2026-08-15 개정 — 종전 파일-존재 카운트는 추출 실패·replace 실패를 성공으로 셌다. 스크린 리더 사용자에게 표시 이름은 두 앱을 구분하는 유일한 수단이라 조용한 실패가 곧 접근성 결함이다). **구성별로 달라야 하는 Info.plist 값은 종류로 경로를 가른다**(2026-08-06 정정 — 종전 "스크립트에도 넣는다" 지침은 로컬라이즈 문자열에만 참): 로컬라이즈 문자열(표시 이름·권한 문구)은 그 스크립트, **비로컬라이즈 키(`UIBackgroundModes` 등)는 `Support/Info-Experimental.plist`**(Experimental의 `INFOPLIST_FILE` 분기, `Support/Info.plist`와 수동 동기화). 비로컬라이즈 키는 스크립트 후처리로 못 넣는다 — `ProcessInfoPlistFile`이 스크립트 **뒤에** 매 빌드 실행돼 덮어쓰고, `INFOPLIST_KEY_UIBackgroundModes` 같은 설정은 존재하지 않아 조용히 무시된다(둘 다 산출물 실측).

### 두 plist 계약의 의도된 예외: Bluetooth 권한 문구와 CoreBluetooth 심볼

⚠ **두 plist의 "공통 항목은 양쪽에" 계약에는 의도된 예외가 하나 있다**(2026-08-17): `NSBluetoothAlwaysUsageDescription`은 `Info-Experimental.plist`에만 있다(음향신호기 BLE 진단이 `#if DEBUG || EXPERIMENTAL` 안이라 정식판은 그 권한을 쓰지 않고, 쓰지 않는 권한 선언은 심사 신호이자 개인정보 3자 일치의 근거 없는 확장이다). 정식 plist로 복사하면 `check-release-artifact.mjs`가 제출을 막는다. ⚠ **문구를 빼는 것만으로는 부족하다 — Apple은 plist가 아니라 바이너리의 CoreBluetooth 심볼 참조를 보고 문구를 요구한다**(ITMS-90683, 1.8~1.10 네 빌드 연속 경고, 2026-08-20 정정). 그래서 전송 층 `AudioSignalController`는 Kit이 아니라 앱 타깃 `#if DEBUG || EXPERIMENTAL` 안에 있다(SPM 패키지는 Experimental 구성을 모른다). `check-release-artifact.mjs`가 정식 실행 파일의 `otool -L`에서 CoreBluetooth를 잡는다. **Kit에 `import CoreBluetooth`를 넣지 말 것.** 부수 효과: **Debug 구성은 정식 plist를 쓰므로 진단 섹션이 보여도 스캔이 열리지 않는다**(번들 키 런타임 가드) — BLE 실측은 반드시 Experimental로. 그리고 진단 모델의 `shutdown()`은 **화면 수준 `onDisappear`**에만 건다 — List 안 Section에 걸면 lazy 렌더라 아래로 스크롤하는 순간 스캔·연결이 죽는다(`DirectionsTabView` 동형).

### 졸업 때 옮겨야 하는 것은 코드 게이트만이 아니다

⚠ **졸업 때 옮겨야 하는 것은 코드 게이트만이 아니다** — 실험판 plist에만 있던 **백그라운드 모드를 정식 plist로 함께 승격**하지 않으면 빌드는 성공하고 **전경에서는 완전히 정상인데 화면을 끄면 안내가 죽는다**(2026-08-15). 손에 들고 하는 시험은 이 계열을 통과시킨다. 소스 검사도 부족하다(대상이 다른 `INFOPLIST_FILE`을 참조하거나 병합에서 누락되는 경우를 못 잡는다) — **산출물의 최종 `Info.plist`를 직접 읽는 것**이 유일한 검출이라 `ios/scripts/check-release-artifact.mjs`가 제출 직전에 돈다.

### 새 게이트는 그것을 실제로 부르는 경로로 한 번 밟아 본다

⚠ **새 게이트는 그것을 실제로 부르는 경로로 한 번 밟아 본다**(2026-08-15). 위 산출물 검사가 1.7 제출을 두 번 막았는데 **둘 다 검사 자신의 결함**이었다: ①ASC `versionString`(`1.7`)과 산출물 `CFBundleShortVersionString`(`1.7.0`)을 문자열 완전 일치로 비교 ②`asc-submit`이 경로 없이 넘기는 `--expect-version 1.7`의 값을 산출물 경로로 오인. 둘 다 **손으로 인자를 주면 통과하고 `asc-submit`이 부르면 항상 실패**하는 조합이라, 도입 마일스톤의 리뷰·테스트·수동 실행이 전부 통과시켰다. 게이트는 "있다"가 아니라 "그 자리에서 돈다"가 성립해야 게이트다.

### 번들 ID가 다르면 UserDefaults도 새로 시작한다

⚠ **번들 ID가 다르면 UserDefaults도 새로 시작한다.** 그래서 실험판 첫 실행은 언어 미선택 상태이고, 기기 시스템 언어가 영어면 `dataLocale`이 `en`이 되어 **ko 전용 게이트(실측 당시 자동차 실시간 안내)가 막힌다** — 검증하려고 깐 기능이 안 보인다(2026-08-04 실측). `AppLanguage.current`가 `#if EXPERIMENTAL`에서 **미선택 폴백만 ko로 고정**해 막았다(사용자 선택은 여전히 1순위). AI 동의·받아쓰기 설정도 같은 이유로 실험판에서 다시 물어본다(정상).

### pbxproj 객체 ID는 파일 전체에서 유일해야 한다

⚠ **pbxproj 객체 ID는 파일 전체에서 유일해야 한다.** 기존 ID를 재사용하면 그 객체를 덮어써 프로젝트가 열리지 않는다(`B30001`을 재사용해 `Project object`를 가린 실사고). **`plutil -lint`는 이것을 못 잡는다**(plist 문법은 유효하다) — 편집 후 검증은 `xcodebuild -list`로.

---

## CLI/MCP 릴리스

### 마일스톤을 닫을 때 문서를 분배한다

**마일스톤을 닫을 때 문서를 분배한다**(`CLAUDE.md` §문서 체계): 서사 → `CHANGELOG.md`, 남은 판정 → `docs/BACKLOG.md`, 새 함정 → 그 영역의 `.claude/rules/` 파일(어디서나 통하면 `CLAUDE.md`), 상태 한 줄 → `PROGRESS.md`. iOS 릴리스는 `docs/appstore/release-notes.md`에 What's New를 함께 남긴다(ASC에 입력한 문구 그대로가 정본). 노트를 적으면 `node scripts/build-release-notes.mjs`로 번들 JSON(설정>업데이트 이력 소스)을 재생성한다 — 잊으면 release-notes-bundle 드리프트 테스트가 잡는다. ⚠ **그 번들은 앱 리소스라 아카이브 시점에 바이너리로 굳는다**(2026-08-17 실측): ASC의 What's New는 API 입력이라 업로드 뒤에도 고칠 수 있지만, 같은 문장이 앱 안 업데이트 이력에서는 그 버전에 영영 남는다. **아카이브 후 노트를 고쳤으면 빌드 번호를 올려 다시 올린다**(1.8이 빌드 14를 버리고 15로 갔다 — 판정을 검증하다 "대중교통 브리핑 문장을 다듬었다"가 실제로는 Kit 이관이라 문장 무변화임을 발견한 자리). 확인은 업로드본을 직접 읽는 것뿐이다: `.xcarchive/Products/Applications/Gildongmu.app/release-notes.json`.

### CHANGELOG는 `files`에 적어야 tarball에 들어간다

⚠ **CHANGELOG는 `files`에 적어야 tarball에 들어간다.** npm이 무조건 포함하는 것은 `package.json`·README·LICENSE뿐이고 CHANGELOG는 그 목록에 없다(2026-08-08 `npm pack --dry-run` 실측). npm 페이지에서 사용자가 보는 유일한 변경 이력이라 빠지면 곧 정보 부재다.

### `--provenance`는 켜 둔다

`--provenance`는 켜 둔다(2026-08-25 cli-v0.9.0 실발행으로 両패키지에 SLSA v1 증명 확인). ⚠ private repo 시절엔 404로 위장된 422로 실패했다(dodo Round 119 실측) — repo를 다시 비공개로 돌리면 이 플래그부터 뺀다. 카탈로그(`endpoint-catalog-shared.ts`) 수정 시 cli·mcp 両미러 동일 유지(drift 테스트가 byte 해시로 강제).

### 카탈로그에 항목을 더하면 `FORMATTERS`(cli `lib/formatters.ts`)에도 등록한다

**카탈로그에 항목을 더하면 `FORMATTERS`(cli `lib/formatters.ts`)에도 등록한다.** 빠뜨리면 `runEndpoint`가 조용히 `JSON.stringify` 폴백으로 떨어져 **text 모드에서만** 통짜 JSON이 나온다 — 파이프로 돌린 실호출 검증은 비-TTY라 JSON 모드가 정상이므로 이것을 못 잡는다. `formatter-coverage.test.ts`가 강제하고, 폴백이 맞는 항목은 그 파일의 예외 목록에 근거와 함께 적는다.

### 릴리스 절차: 버전 4곳 + CHANGELOG 2곳 동조 갱신

릴리스 절차: **버전 4곳 + CHANGELOG 2곳 동조 갱신**(두 `packages/*/package.json` + 두 `src/index.ts` 선언 — CLI는 citty `meta.version`, MCP는 `McpServer` version — + 두 `packages/*/CHANGELOG.md`에 그 버전 항목) → 커밋 → `git tag cli-v<버전> && git push origin main --tags`. ⚠ index.ts 버전은 하드코딩이라 package.json만 올리면 **발행본이 옛 버전을 보고한다**(0.6.0 tarball이 `--version`·MCP `serverInfo.version` 모두 0.5.0을 출력한 실사고 2026-07-31). `version-drift.test.ts`가 두 패키지에서 셋 다 강제한다(버전 일치·CHANGELOG 항목 존재·`files` 포함). ⚠ 루트 `package-lock.json`의 워크스페이스 버전(`packages/cli`·`packages/mcp`)은 가드 밖이다 — 버전을 올린 뒤 루트에서 `npm install`로 lock을 동조해 같은 커밋에 싣는다(0.10.0·0.12.0 두 번 빠져 별도 커밋으로 메웠다).

### `lang` 같은 선택 파라미터는 카탈로그가 정본이고 인자 선언·전달 판정이 같은 술어를 쓴다

**`lang` 같은 선택 파라미터는 카탈로그가 정본이고 인자 선언·전달 판정이 같은 술어를 쓴다**(`catalogSupportsLang`, 2026-09-01 E26). 카탈로그 params에 한 줄 더하는 것이 **곧 MCP 도구 입력 스키마**다(도구는 params에서 자동 생성). CLI 쪽은 함정이 둘이다: ①`runEndpoint`의 `lang`은 **기본값 없는 필수 인자**여야 한다 — 생략을 허용하면 인자를 빠뜨린 호출이 조용히 컴파일되고 사용자는 영어를 요청한 채 한국어를 받는다(오류도 빈 결과도 아니라 반증 채널이 없다) ②`sharedArgs`에 blanket으로 붙이면 서버가 그 파라미터를 모르는 명령의 `--help`까지 옵션을 광고하고 실행 시엔 조용히 버린다 — 받는 명령에만 spread한다(`langArgs`). 값은 정규화하지 않고 그대로 보낸다(오타는 라우트 400이 정직하다, `--accessible` 동형) — `/api/route/car`(`langParam()`)·`/api/chat`(지원 6로케일 enum, 400 `invalid_locale`)도 2026-09-02부터 검증하므로 `lang`을 받는 전 라우트가 미지 값을 400으로 거절한다. ③`search`·`station info`처럼 여러 조회를 `allSettled`로 묶는 명령은 **400을 즉시 종료로 가른다** — 400은 부분 실패가 아니라 요청이 틀렸다는 뜻이라 흡수하면 섹션이 통째로 사라진 exit 0이 되고, 사용자는 0건인지 거절인지 구분할 수 없다(502는 부분 성공 유지). ⚠ **텍스트 포매터의 라벨·조사는 한국어 고정이라 `--lang en`이 바꾸는 것은 서버가 쓴 문장과 `*En` 필드뿐이다** — 그 경계를 `--help`와 README에 적어 두었다(포매터 i18n은 별개 마일스톤).

### REST를 HTTP로 다시 부르지 않고 라우트의 `GET`을 직접 부르며, 본문을 다 받은 뒤 응답한다

원격 MCP(`/api/mcp`)의 계약 둘이다(E98, 2026-12-28, spec `2026-12-28-remote-mcp-design.md`).

1. **라우트의 `GET`을 직접 부른다**(`rest-handlers.ts`). HTTP로 자기 주소를 부르면 도보·자동차·시간표·보행 인프라·혼잡도의 60초 10회 제한이 모두 서버 자신의 IP로 세어진다. 원 요청에서 넘기는 헤더는 `x-forwarded-for`·`x-real-ip` 둘뿐이다.
2. **SDK 응답을 그대로 돌려주지 않고 본문을 다 받은 뒤 새 응답을 만든다.** `createMcpHandler`는 2025년판 클라이언트에 SSE 응답을 먼저 돌려주고 도구를 그 뒤에 돌린다. `unstable_cache`의 쓰기는 `workStore.pendingRevalidates`에 쌓이고 Next는 라우트 함수가 끝날 때 거기 있는 것만 기다리므로, 뒤늦은 쓰기는 버려질 수 있다. 그래서 끝나지 않는 구독 스트림은 `maxSubscriptions: 0`으로 받지 않고, 여러 요청을 묶은 JSON 배열은 400으로 거절한다(묶음 안의 `notifications/cancelled`가 앞 요청의 응답을 없애면 스트림이 닫히지 않는다).

`POST`만 내보낸다. `GET`은 Next가 405로 답하고, 이것이 MCP 규격이 정한 「스트림 없음」 응답이다.

---

## 배포

`CLAUDE.md`가 요지만 남기고 여기로 옮긴 상세 계약이다. 각 절 제목은 `CLAUDE.md`의 해당 항목 제목과 같다.

### 배포 직후 React #418(hydration) transient

⚠ **배포 직후 React #418(hydration) transient**는 스테일 SW 캐시 탓, 코드 결함 아님([[pwa-stale-sw-deploy-hydration-418]]) — dev 클린·캐시제거 먼저 확인. PWA는 수제 서비스워커(`public/sw.js`, Serwist가 Next 16 Turbopack 미지원이라 폴백), document network-first·`/api/` 비캐시.

### 없는 주소와 오류 화면은 두 겹이고, 로케일 밖 겹은 브라우저가 언어를 고른다

**없는 주소와 오류 화면은 두 겹이고, 로케일 밖 겹은 브라우저가 언어를 고른다**(E94 W9, 2026-12-02): 로케일 안의 없는 주소(`/en/없는주소`)는 `[locale]/[...rest]/page.tsx`가 `notFound()`를 던져 `[locale]/not-found.tsx`가 머리글과 `html lang`이 있는 레이아웃 안에서 그린다. 이 catch-all이 없으면 Next 기본 404가 레이아웃 밖에서 나온다. 화면 오류는 `[locale]/error.tsx`(Next 16 `retry`). 로케일 밖(proxy가 건너뛰는 `/foo.txt` 같은 경로)과 레이아웃 자체의 오류는 루트 `not-found.tsx`·`global-error.tsx`가 맡고, 이 둘은 루트 레이아웃(`app/layout.tsx`, children만 넘긴다)을 요구한다. ⚠ `cacheComponents`에서 루트 `not-found.tsx`는 빌드 때 정적으로 그려져 `cookies()`·`headers()`를 읽으면 빌드가 멈춘다(「uncached or runtime data during prerendering」). 그래서 둘 다 클라이언트 `ShellFallback`이 주소 첫 마디 → 브라우저 언어(`pickSupportedLanguage`) → en으로 고르고 그 언어 문구 파일 하나만 동적으로 불러온다. 세 화면 문구는 `shell` 키 하나로 같다. 응답 HTML만 보면 로케일 안 404도 `__next_error__` 문서라 화면 확인은 실브라우저로 한다.

### 대외 정본 도메인

**대외 정본 도메인**: https://gildongmu.dodoplanet.space (2026-07-27 확정, DNS는 Cloudflare 와일드카드 CNAME — 상세는 PROGRESS). Vercel 프로젝트 URL https://gildongmu.vercel.app 도 유효(팀 `hunyong-kims-projects`). GitHub `Engccer/gildongmu` 연결 — **push하면 자동 배포**. ⚠ ODsay Referer는 URI 키 묶임이라 `gildongmu.dodoplanet.space`다(2026-09-23 Flex 앱 `gildongmuflex` 전환 때 옛 `gildongmu.vercel.app`에서 교체 — 옛 주소는 Basic 앱 `gildongmuweb`이 점유해 새 앱에 등록할 수 없었다. 다시 바꾸려면 ODsay 콘솔에 새 도메인 URI 등록 선행).

---

## 운영 스크립트

`CLAUDE.md`가 요지만 남기고 여기로 옮긴 상세 계약이다. 각 절 제목은 `CLAUDE.md`의 해당 항목 제목과 같다.

### "API 비용·쿼터·키가 살아 있나"는 `usage-report.mjs`가 정본이다

**"API 비용·쿼터·키가 살아 있나"는 `usage-report.mjs`가 정본이다** — Vercel 대시보드나 각 벤더 콘솔을 손으로 훑지 말 것. 돈·가용성·시한·걱정불필요 4섹션을 평문으로 내고, 200에 오류를 담는 벤더 6종(ODsay·서울지하철·따릉이·juso·공공데이터포털·NCP 지오코딩)까지 judge로 가른다(설계 근거는 spec `2026-07-31-usage-cost-report-design.md`). ⚠ 이 스크립트가 답하지 **못하는** 것은 **호출량**이다(Vercel Hobby는 런타임 로그 보존 1시간·Observability 조회 12시간이 상한). 호출 건수·라우트 분포가 필요하면 Vercel Observability의 External APIs·Functions를 본다.

⚠ **Gemini 칸은 운영 모델의 생성 호출로 잰다 — 모델 목록 조회로 되돌리지 말 것.** Gemini API는 선불 크레딧이 소진돼도 모델 목록(`models`)·모델 조회·토큰 세기(`countTokens`)에 200을 내고 생성 호출(`generateContent`)에만 402 `RESOURCE_EXHAUSTED`(「Your prepayment credits are depleted」)를 낸다(소진 상태에서 네 호출을 직접 대조). 요청 검증이 결제 검사보다 앞이라 일부러 틀린 요청을 보내는 무과금 탐침(Perplexity 방식)도 400만 받는다. 2026-11-22 13시대(KST)에 크레딧이 소진돼 `/api/chat`이 전부 `chat_failed`였는데 목록 조회 프로브는 「정상」을 냈다. 402는 `defaultJudge`가 「잔액 소진」으로 가르며 쿼터 초과(429, 기다리면 풀린다)와 섞지 않는다. 같은 호출이 모델 은퇴(404)도 잡는다. 사고 시점은 Cloud Monitoring `serviceruntime.googleapis.com/api/request_count`를 `response_code`로 갈라 찾는다(Vercel Hobby 런타임 로그는 30분 남짓만 남는다). 크레딧은 프로젝트가 아니라 결제 계정 단위다: `gildongmu-prod`와 dodo-planet·converters가 쓰는 공용 프로젝트(`gen-lang-client-0040162498`)가 한 결제 계정의 잔액을 함께 쓴다(`gcloud billing projects describe`로 확인). 그래서 길동무 사용량만 보고 남은 기간을 셈하지 말 것. 2026-11-23부터 자동 충전이 켜져 있다(잔액 8,000원 미만이면 32,000원, 월 한도 64,000원). ⚠ 월 한도에 닿은 달에는 자동 충전이 멈추므로 같은 402가 다시 날 수 있다. 잔액·자동 충전 조건은 AI Studio 결제 화면(`aistudio.google.com/billing`)에서 본다.

---

## 공개 저장소 규율

`CLAUDE.md`가 요지만 남기고 여기로 옮긴 상세 계약이다. 각 절 제목은 `CLAUDE.md`의 해당 항목 제목과 같다.

### 정규식을 웹·Kit에 미러할 때 문자 클래스 안의 `[`

`[([]`는 **JS에서는 통과하고 Swift(ICU·`NSRegularExpression`)에서는 패턴을 통째로 어긋나게 한다.** ICU는 문자 클래스 안의 `[`를 **중첩 집합의 시작**으로 읽어 뒤의 `]`를 그 집합의 닫힘으로 소비한다. JS 정규식에는 중첩 집합이 없어 `[`가 그냥 문자다.

E37 도착 줄 파서에서 실측했다(2026-09-13). 소·대괄호를 함께 받으려고 `(?:\s*[([](.+)[)\]])?`로 쓴 순간 **웹 테스트는 전부 초록인데 iOS만 시간형 858행 중 191행 전량을 놓쳤다**. 공유 fixture를 Kit에서도 돌리지 않았다면 실기기에서야 드러났을 자리다.

- **처방**: `[(\[]`로 이스케이프한다. 두 구현이 같은 문자열을 쓰더라도 **엔진이 다르면 같은 패턴이 아니다**.
- **검출 수단은 공유 fixture를 미러 전부(웹·Kit·안드로이드 `:kit`)에서 돌리는 것 하나다.** 한쪽만 도는 테스트는 이 계열을 구조적으로 못 잡는다 — 미러에 정규식이 있으면 fixture 레인을 전부 세운다. 안드로이드는 JVM 테스트가 기기 ICU 동작을 대표하지 못하는 축이 더 있다(`RegexPortabilityTest`, `android/README.md` §3).
- **같은 계열의 다른 축**: `String.prototype.trim()`은 개행을 벗기지만 Swift `.trimmingCharacters(in: .whitespaces)`는 벗기지 않는다(`.whitespacesAndNewlines`가 대응). 같은 파일 안에서 두 집합이 섞이지 않게 한다.

### 실기기 계측 로그(`guide-diag*.log*`)는 커밋하지 않는다

①**실기기 계측 로그(`guide-diag*.log*`)는 커밋하지 않는다** — 초 단위 위경도는 개발자의 실제 이동 경로다. `.gitignore`가 막고, 원본은 `~/gildongmu-private/field-logs/`에, 색인만 `docs/superpowers/specs/logs/README.md`에 둔다. 게이트 테스트가 로그를 필요로 하면 필요한 축만 익명화 fixture로 뗀다(좌표가 불필요하면 t·event만). 좌표가 필요하면 **위도와 경도를 함께, 둥글지 않은 상수로** 옮기고 상수는 저장소 밖에만 둔다: 경도만 옮기면 원래 위도선이 그대로 남고, 동네가 알려진 상태에서 둥근 상수는 바로 역산된다. **자택·지인 주택은 문서·테스트·커밋 메시지 어디서도 실주소·동 호수로 적지 않는다** — "자택"·"주택 A/B"로 쓰고 대응표는 `~/gildongmu-private/places.md`에 둔다(공개 전 이력째 치환한 자리이며, 실보행 코스 설명이 이 규칙을 가장 자주 어긴다). 주소만이 아니다: **자택 근처 상호·골목·정류소 이름, 자택에서 출발하거나 자택에 닿는 경로의 첫·마지막 구간(기준물·거리), 자택 라벨이 붙은 좌표**도 위치를 좁힌다. 같은 실경로를 여러 fixture에 나눠 담으면 한 곳만 고쳐도 나머지가 사슬을 잇는다. 자택에서 돌린 실호출 결과표와 화면 예시는 주변 상호와 거리가 그대로 지문이 되므로 공개 지점으로 다시 돌리거나 일반 이름으로 쓴다.

재발 방지(A56, 2026-10-04 정리 뒤): 실보행·실주행 로그에서 예문·fixture를 뽑는 세션의 착수 프롬프트 머리에 익명화 규칙을 넣고(9차 웨이브 1.5부터 적용), 익명화 수정은 push 전에 원래 커밋에 합친다. 그때 정리한 대상 목록은 공개 문서에 싣지 않는다: `~/gildongmu-private/sanitize-2026-10-03.md`.

커밋 전 검사(`scan_traces.py . --added`)는 저장소 밖 비공개 목록 `~/gildongmu-private/sanitize.local.md`도 함께 본다. 위치는 클론마다 한 번 `git config sanitize.patternFile '~/gildongmu-private/sanitize.local.md'`로 적으며, 그 클론의 worktree에는 따로 하지 않아도 된다. 출력에 「패턴 파일: 없음」이 나오면(클라우드 등) 위치·상호 표현은 검사되지 않은 것이므로 더한 줄을 직접 읽어 확인한다. 저장소 전체 검사 건수(대부분 역·업소 전화번호)는 커밋 조건이 아니다.


---

## 안드로이드

`CLAUDE.md`·`.claude/rules/*.md`가 요지만 남기고 여기로 옮긴 상세 계약이다. 각 절 제목은 그 파일들의 해당 항목 제목과 같다.

### Kit(`ios/GildongmuKit/Sources`)에 파일을 추가·개명·삭제하면 `android/kit/mirrors/<그룹>.json`을 함께 고친다

**Kit(`ios/GildongmuKit/Sources`)에 파일을 추가·개명·삭제하면 `android/kit/mirrors/<그룹>.json`을 함께 고친다**(새 파일은 `pending`으로 등재) — 안드로이드가 세 번째 미러라 `mirror-registry.test.ts`가 등록부에 없는 Kit 파일을 빨갛게 만든다. 갱신법은 `android/README.md` §5.

### `:kit`에서 정규식 약칭 클래스(`\d`·`\s`·`\w`)와 Kotlin 기본 `trim`·`isBlank`·`isWhitespace`를 쓰지 않는다

⚠ **`:kit`에서 정규식 약칭 클래스(`\d`·`\s`·`\w`)와 Kotlin 기본 `trim`·`isBlank`·`isWhitespace`를 쓰지 않는다** — 기기 java.util.regex는 ICU 기반이라 JVM 테스트가 기기 동작을 대표하지 못하고, Foundation `CharacterSet`은 U+200B를 공백으로 본다. 명시 클래스 + `SwiftSemantics`만(`RegexPortabilityTest`·trim 가드가 잠근다). → `android/README.md` §3

### 안내 시트 안의 다단 화면은 같은 시트의 페이지 전환이고, 스택 화면은 시트를 접고 push한 뒤 그 엔트리 id가 빠지면 재개한다

**안내 시트 안의 다단 화면은 같은 시트의 페이지 전환이고, 스택 화면은 시트를 접고 push한 뒤 그 엔트리 id가 빠지면 재개한다**(M4b, `GuidePlaceNav.kt` — 타입 조회로 판정하지 말 것). 시트 안 재사용 `StatusLine`은 `LocalModalOpen`으로 감싸고, 밑 탭 화면은 `AppRoot`가 시트 표시 중 공급하므로 **화면 안에서 `LocalModalOpen`을 공급할 때는 바깥 값과 OR한다**(자기 값으로 덮으면 시트 뒤에서 앱 통지를 집는다, `GuideSheetModalGuardTest`). → `android/README.md` §3 화면 관용구

⚠ **스택 화면을 여는 동안 시트는 컴포지션에서 빠진다**(`GuideBottomBar`의 `if (showsSheet)`). iOS 안내 시트의 장소 상세는 중첩 시트라 부모 상태가 살아 있고 시스템이 누른 줄로 커서를 되돌리지만, 안드로이드는 돌아온 시트가 새 컴포지션이다. 그래서 `remember` 상태(펼친 목록 등)가 초기값으로 돌아가고, 그 상태가 세우던 줄이 없으면 복귀 착지는 요청자를 못 찾아 제목으로 떨어진다(2026-11-21 대중교통 시트 경유역 행, 리뷰 검출). 돌아와 앉을 줄을 세우는 상태는 push 시점에 세션 쪽 메모(`TransitSheetReturnMemo`, 도보 시트는 `GuideSession.sceneLookup`)에 적고, 돌아온 첫 컴포지션의 초기값으로 복원한다. 그 줄은 대개 화면 밖이라 복귀 착지는 들인 뒤 포커스를 준다(`landRevealed`).

⚠ **navigation 2.10은 목적지 변경 통지(`OnDestinationChangedListener`)를 `currentBackStack` 갱신보다 먼저 부른다**(`NavControllerImpl.dispatchOnDestinationChanged`: 리스너 순회 → `_currentBackStack.tryEmit`). 그래서 통지 안에서 `currentBackStack.value`를 읽으면 pop 직전 목록이라, 닫은 장소 상세가 아직 있다고 보고 재개가 다음 이동(탭 누르기 등)까지 밀린다(2026-11-21 한소네 7: 대중교통 경유역 상세에서 뒤로 오면 시트 대신 띠바, 도보 시트 제목 메뉴 「장소 상세 보기」도 같은 함수). 같은 호출 안에서 갱신이 끝나므로 판정을 메인 큐에 한 번 미뤄 읽는다(`GuidePlaceNav.kt`, 계측 테스트 `GuidePlaceNavReopenTest`가 고치기 전 앱에서 실패함을 실기기로 확인). `getBackStackEntry`는 백스택을 직접 읽어 이 함정이 없다(`WeightSettingsNav.kt`).

### Compose 1.12의 접근성 초점 이벤트엔 노드 이름이 없다

⚠ **Compose 1.12의 접근성 초점 이벤트엔 노드 이름이 없다** — 커서가 앉은 노드는 이벤트 시점에 노드 제공자의 `findFocus`로 얻어 리소스 id(`testTag` + 조상 `testTagsAsResourceId`)로 가린다(`guide/ui/A11yFocusObserver.kt`). 낭독 문장으로 가르면 늘 빈 문자열이다. 입력 초점 이동(한소네 키보드)은 이벤트가 오지 않는다. → `android/README.md` §3

### 화면이 「다른 창이 떠 있음」을 모델에 알릴 때는 창이 구성에서 빠지는 순간에도 닫힘을 알린다

도착 창(A93)은 다른 창이 없을 때만 서므로, 안내 시트가 제목 메뉴·대화상자의 열림을 모델에 알린다. 이 값을 `LaunchedEffect(열림)`으로만 보내면 창을 그리던 컴포저블이 통째로 빠질 때(메뉴에서 「목적지 바꾸기」를 골라 화면이 바뀌는 경우) 효과가 취소될 뿐 닫힘이 가지 않는다. 그러면 「떠 있음」으로 굳어 도착 창이 그 세션 내내 서지 않는다. `DisposableEffect`의 `onDispose`에서 닫힘을 보낸다. 코드를 읽고 미리 막은 것이고 기기에서 재현한 적은 없다(2026-12-25).

### 안드로이드 안내 음성은 TTS 한 채널이고 잠금과 다른 앱은 같은 백그라운드다

**안드로이드 안내 음성은 TTS 한 채널이고 잠금과 다른 앱은 같은 백그라운드다**(E53 이식 2026-10-02 — 종전 "화면 꺼짐이면 전부 말함" 폐지): 술어 `voiceOver` = 전경 직접 TTS, `device` = 대기 칸, 대기 칸 `voiceOverRunning`은 늘 참. 안내 시트 착지 대기는 TTS 발화 완료 콜백으로 끝을 안다(게시 장부 불요). → `android/README.md` §3 안내 음성 채널

### 버튼 착지는 `a11y/Landing.kt`의 `landingTarget`만

⚠ **버튼 착지는 `a11y/Landing.kt`의 `landingTarget`만** — Compose 1.12.1은 터치 입력 모드에서 `clickable`이 포커스를 못 받아 `requestFocus()`가 조용히 false다. 한소네(키보드 모드) 실측은 초록이라 TalkBack 폰에서만 드러난다.

### `:kit` 테스트는 모듈 밖 파일을 읽어 Gradle이 변경을 모른다

⚠ **`:kit` 테스트는 모듈 밖 파일을 읽어 Gradle이 변경을 모른다** — `outputs.upToDateWhen { false }`로 늘 돈다. `:app`은 아직이라 모듈 밖 파일만 바꾼 뒤엔 `--rerun-tasks`. → `android/README.md` §4

### 도보 안내 전경 서비스(`location`)·`WAKE_LOCK`·`ACTIVITY_RECOGNITION`은 정식 매니페스트(`src/main`)에 있다

⚠ **도보 안내 전경 서비스(`location`)·`WAKE_LOCK`·`ACTIVITY_RECOGNITION`은 정식 매니페스트(`src/main`)에 있다**(iOS 백그라운드 모드 동형). 다른 소스셋에 옮기면 그 구성에서만 화면을 끄면 안내가 죽는다 — `AppSourceGuardTest`와 `android/scripts/check-release-manifest.mjs`가 잠근다. 실험 전용 항목의 자리는 `android/README.md`.

### 사용자 정의 `Layout`이 자식에게 0보다 큰 최소 높이를 주면 `mergedRow`의 48dp 하한이 꺼진다

⚠ **사용자 정의 `Layout`이 자식에게 0보다 큰 최소 높이를 주면 `mergedRow`의 48dp 하한이 꺼진다** — `defaultMinSize`는 들어온 최소 제약이 0일 때만 값을 채운다. 정보 띠(B25 `InfoBandColumn`)는 몫을 최소 높이로 넘기는데, 고정 줄이 칸을 거의 채워 몫이 48dp보다 작아지면 띠가 종전 줄 하한보다 낮아졌다(2026-11-20 리뷰). 최소 높이를 넘기는 배치는 `maxOf(몫, 48.dp.roundToPx())`로 하한을 직접 지킨다.

### 여백은 `tapTarget()` 앞에 둔다

⚠ **`tapTarget()`(= `defaultMinSize(minHeight = 48.dp)`) 뒤에 `padding`을 걸면 누르는 객체가 40dp다** — 수식어는 바깥에서 안으로 적용되므로 48dp 최소 제약은 여백을 포함한 바깥 크기에 걸리고, 버튼 본체는 위아래 4dp를 뺀 최소 40dp를 받는다. 감싼 상자는 56dp로 커 보여도 접근성 노드(누르는 객체)는 40dp라 계측 `assertHeightIsAtLeast(48.dp)`가 39.47dp(한소네 밀도 1.875)로 실패했다(2026-11-21, 여정 시트 버튼과 도보·자동차·대중교통 「안내 시작」 셋, 같은 줄을 복사해 퍼졌다). 진단은 같은 버튼을 수식어 순서만 바꿔 다섯 벌 그려 기기에서 높이를 재서 했다(`tapTarget` 뒤 여백만 40dp, `padding → tapTarget`·`heightIn(min = 48.dp)`은 48dp). 여백은 `Modifier.fillMaxWidth().padding(vertical = 4.dp).tapTarget()`처럼 앞에 두고, `AppSourceGuardTest`가 `tapTarget()` 뒤 체인의 `padding(`을 막는다. 같은 체인 안에서 `clickable`·`toggleable`이 먼저 오면 누르는 노드가 그 자리에서 생기고 뒤 여백은 그 안쪽이라 예외다(설정 화면 줄).

### 안내 시작은 수단마다 공개 함수 하나가 거부 판정 `refuseIfActive()` 뒤 본문 `beginBeacon`을 부르고, 자동차는 같은 모델의 `sessionKind = car` 세션이다

**안내 시작은 수단마다 공개 함수 하나(`GuideSession.startWalk`·`startCar`)가 거부 판정 `refuseIfActive()` 뒤 본문 `beginBeacon`을 부른다**(M5 spec `docs/superpowers/specs/2026-11-20-android-m5-guidance-design.md` §2-2, iOS `refuseIfActive`·`beginBeacon` 동형). 요청 타입(`WalkStartRequest`·`CarStartRequest`, 봉인 인터페이스 `BeaconStartRequest`)이 수단을 들고 기본값 인자가 없다. 대중교통 세션의 내부 인계는 거부 판정 없이 `beginBeacon`으로 들어간다. 새 시작 함수를 더하면 `GuideSourceGuardTest` ①-2의 호출부 표를 넓힌다(iOS `guidance-gate-drift.test.ts`의 안드로이드 판).

자동차는 별도 모델이 아니라 `WalkGuideModel`의 `sessionKind = car` 세션이다(iOS `BeaconModel` 동형). 임계는 `tuning`(수단에서 유도, 운전자 프로파일 없음)이 데이터로 가르고, 문장·조회 대상이 갈리는 행동만 iOS `sessionKind == .car` 분기를 같은 자리·같은 조건으로 옮긴다. ⚠ 걸음 센서는 `stop()` 뒤에도 마지막 값(`steps.liveSample`)을 남긴다. 자동차 세션이 그 값을 읽으면 앞 도보 세션의 걸음이 자동차 종료 화면에 걸음 요약으로 샌다. 자동차는 표본을 null로 둔다. 수단은 `stop()`이 도보로 되돌리므로 종료 화면의 수단(`arrivalSessionKind`)은 `stop()` **앞**에서 캡처한다.

### Compose는 사용자 지정 액션을 라벨로 골라 실행한다

⚠ **Compose는 사용자 지정 액션을 라벨로 골라 실행한다** — 접근성 서비스가 액션 id로 실행을 요청해도 Compose는 그 id의 라벨과 같은 첫 액션의 람다를 부른다. 한 줄에 같은 라벨이 둘이면(한눈에 보기 문장 하나가 같은 역을 두 번 말할 때 「○○ 상세 보기」 둘) 둘째 대상에는 닿지 않는다(B21 ⑥, 2026-11-21 코드 리뷰). 대상 목록을 액션으로 바꿀 때 `distinctBy { it.label }`로 거른다.

### `clearAndSetSemantics`는 같은 노드에서 자기 뒤에 붙은 시맨틱(작업 메뉴·헤딩)도 지운다

⚠ **`clearAndSetSemantics`는 같은 노드에서 자기 뒤에 붙은 시맨틱(작업 메뉴·헤딩)도 지운다** — 한 노드의 시맨틱 수식어는 사슬 안쪽(뒤)부터 바깥쪽으로 접히고, 지우는 수식어를 만나면 그때까지 모은 것을 버린다. 그래서 `clickable`처럼 앞에 붙은 것은 살고 `.mergedRow(...).semantics { customActions = … }`·`.headingText()`처럼 뒤에 붙은 것은 사라진다(`RecentRow`는 액션을 같은 블록 안에 둔다). 그래서 A77(한소네 영어 병기 줄 두 번 출력)은 `mergedRow`가 낭독 이름이 있을 때만 지우기를 사슬 맨 끝에 두고, 호출부가 작업 메뉴·헤딩을 그 앞에 붙인다(`.semantics { customActions = … }.headingText().mergedRow(…)`, 소스 가드 `MergedRowOrderGuardTest`, 2026-11-21). 머티리얼 `Button`처럼 역할·클릭 시맨틱을 사용자 수식어 안쪽에 다는 컴포넌트는 버튼 수식어에 지우기를 걸면 그 시맨틱까지 지워지므로, 낭독 이름은 자식 `Text`에 지우기로 두고 버튼이 병합하게 한다(위치 표시줄 `LocationBar.kt`). 단일 live region인 `StatusLine`은 같은 모양이지만 남겼다.

### 화면 밖 행으로 옮기는 착지는 먼저 스크롤하고 기다린 뒤 포커스를 준다

⚠ **화면 밖 행에 `requestFocus()`를 하면 요청은 `true`인데 한소네 커서가 따라가지 않는다**(2026-11-21 한소네 7 실측, B22·B27 ③). 검색 탭에 받아쓰기 줄과 위치 표시줄이 서자 한소네 화면(높이 576dp)에서 첫 결과 행이 화면 밖으로 밀렸고, 착지 요청은 성공했지만(진단 로그) 커서는 상태 줄에 남았다. 그래서 첫 결과·첫 후보 착지는 행에 `bringIntoViewRequester`를 달고 `bringIntoView()`를 기다린 뒤 포커스를 준다(`SearchScreen.kt`·`EndpointSearchContent.kt`). 이 스크롤이 결과 수 통지를 낸 상태 줄까지 화면 밖으로 밀면 통지가 통째로 빠지므로 검색 탭의 상태 줄은 스크롤 밖에 둔다(아래 절, A82). 큰 TalkBack 폰에서는 재현되지 않으니 작은 화면 기기 점검이 유일한 검출 수단이다. 복귀 착지(BACKLOG A76)는 원인이 다르다(아래 「화면 전환 중에 준 복귀 착지는 한소네 커서가 따르지 않는다」).

### 실시간 알림 영역은 착지 스크롤이 밀어낼 수 있는 자리에 두지 않는다

⚠ **한소네는 화면 밖으로 나간 실시간 알림 영역(`StatusLine`)의 변경을 읽지 않는다**(2026-11-21 한소네 7 실측, A82). 검색 탭에서 결과가 30건인 검색어는 정렬 버튼·분류 칩이 서서 첫 결과 착지 스크롤이 547px(576dp 화면)이었고, 앱은 「검색 결과 30건」을 냈지만(진단 로그) 점자 출력에는 첫 결과 줄만 나왔다. 16건 검색어는 스크롤이 208px라 상태 줄이 화면에 남아 통지가 나왔다. 커서가 첫 결과에 실제로 앉은 것을 접근성 초점 이벤트로 확인한 뒤 같은 문장을 다시 내도(한소네가 줄을 읽을 2초 뒤까지 미뤄도) 나오지 않았고, 상태 줄을 상단 바 아래 스크롤 밖에 고정하자 세 번 모두 결과 수 → 첫 결과 줄 순으로 나왔다. 그래서 검색 탭은 `AppScreenScaffold` 안을 「고정 상태 줄 + 스크롤 영역」으로 나누고, 스크롤 뒤에 같은 문장을 다시 내던 보완은 지웠다(계측 `SearchScreenA11yTest`가 상태 줄에 스크롤 조상이 없음을 잠근다). 장소 상세와 내 주변 화면(`NearbyShell`)도 같은 배치다(2026-12-28, E94. 계측 `PlaceDetailA11yTest`·`NearbyScreenA11yTest`). 설정 화면도 같다: 체중 칸의 「저장하지 않았습니다」가 한소네에서 실제로 빠졌다(같은 날, 계측 `SettingsScreenA11yTest`). 다른 화면도 착지 스크롤이 상태 줄을 넘어갈 만큼 길어지면 같은 배치를 쓴다.

⚠ **검색 탭의 결과 수 줄은 상단 바 아래 맨 위에 고정한다. iOS와 순서가 다르고(iOS는 검색창 → 검색 버튼 → 받아쓰기 → 결과 수), 되돌리지 않는다**(위원장 판정 2026-11-22, `16acf9da` 배치 유지). iOS 순서를 지키는 네 안은 한소네 7(576dp 화면)에서 모두 쓸 수 없었다. ① 넷 고정(검색창·검색 버튼·받아쓰기·결과 수 줄을 고정하고 결과만 스크롤): 고정 영역이 화면을 거의 다 차지해 결과 목록이 약 12dp 틈만 남았고, 첫 결과가 두 조각으로 읽혔으며, 첫 결과에서 「다음 줄」이 곧바로 하단 탭으로 가 둘째 결과부터 닿지 않았다. 고정 영역에 높이 상한이 없어 가로 화면·큰 글꼴 폰에서는 결과 영역이 0이 된다는 리뷰 지적도 있었다. ② 결과 수 줄만 붙는 줄(한 덩어리 스크롤에 결과 수 줄만 위끝에 붙음): 붙은 줄이 첫 결과 위쪽을 덮어 그 행이 이름 없이 잘려 읽혔고, 16건 검색어에서 통지가 빠졌다. ③ 전체 스크롤에 착지 축소(결과 수 줄이 화면에 남는 데까지만 착지 스크롤): 기기에서 시험하지 않고 계산으로 버렸다. 결과가 30건인 검색어에서 결과 수 줄 위끝부터 첫 결과 아래끝까지가 약 630px인데 스크롤 영역은 491px라, 결과 수 줄을 남기면 첫 결과가 화면 밖에 걸친다. ④ 낭독 순서만 지정(배치는 그대로 두고 `traversalIndex`로 순서만 바꿈): 거꾸로 훑을 때 결과 수 줄을 건너뛰었고 두 번째 실행에서 통지가 빠졌다. 지금 배치는 결과 수 → 첫 결과 순으로 매번 읽히고 「다음 줄」로 결과를 차례로 훑는다(결과 1~9 실측). 실험 diff와 실기기 기록은 저장소 밖에만 있다.

### 스크롤 영역을 좁히거나 낭독 순서를 바꾸는 배치는 한소네에서 줄 이동 도달성까지 잰다

⚠ **한소네 7은 스크롤 영역에 관해 네 가지로 동작한다**(2026-11-21 한소네 7 실측, 검색 탭 결과 수 줄 자리 시도 중. 위 절). 모두 계측 테스트는 초록이고 기기에서만 드러난다. ① **잘린 스크롤 영역 안의 화면 밖 행에는 줄 이동으로 닿지 않는다.** 결과 목록이 약 12dp 틈만 남자 첫 결과에서 「다음 줄」이 그 영역의 다음 행을 건너뛰고 곧바로 하단 탭으로 갔다. 스크롤해서 그 행을 보여 주지도 않았다. 넉넉한 스크롤 영역에서는 화면을 따라 스크롤하며 결과가 차례로 읽혔다. ② **화면에 보이는 편집창이 커서를 붙잡는다.** 검색창이 화면에 남아 있으면 첫 결과에 준 입력 포커스(요청은 `true`)를 커서가 따르지 않을 때가 있었다(결과 30건 검색어). 검색창이 스크롤로 밀려 나가는 배치에서는 생기지 않았다. 화면 밖 행 착지(위 「화면 밖 행으로 옮기는 착지는 먼저 스크롤하고 기다린 뒤 포커스를 준다」)와 같은 「요청은 성공, 커서는 그대로」 모양이지만 원인 자리가 다르다. ③ **`traversalIndex`로 스크롤 영역의 항목 사이에 바깥 노드를 끼워 넣지 못한다.** 고정한 결과 수 줄을 입력 묶음과 결과 사이에 두려 했지만 거꾸로 훑을 때 그 줄을 건너뛰었다(스크롤 영역이 한 덩어리로 묶이는 것으로 보인다). 그래서 고정 영역으로 스크롤 영역을 좁히거나 낭독 순서만 바꾸는 배치는 한소네에서 첫 행 착지만이 아니라 「다음 줄」·「이전 줄」로 모든 행에 닿는지까지 잰다.

④ **스크롤 영역 가장자리에 걸친 버튼은 이름 없이 「BT」로 나온다**(2026-12-05 한소네 7 실측, A81·A80). 장소 상세를 아래로 훑은 채 「화면 처음 → 다음」을 하면 고정 제목줄 바로 다음 줄이 「BT 활성화하려면 ENTER 키를 누르세요」였고, 그 순간 화면 캡처에서 포커스 테두리는 제목줄 밑으로 밀려 아래쪽 몇 픽셀만 보이는 버튼을 감쌌다. 앱의 노드에는 이름이 있다. 그래서 「이름 없는 버튼」 보고는 이름이 빈 데이터부터 의심하지 말고 그 줄이 가장자리에 걸쳤는지부터 본다: 대본에 `H7_SHOTS=<폴더>`를 주면 화면을 `screencap`으로 찍는다(`hansone-and-m5-transit-5.py`는 이름 없는 줄이 나온 순간, `hansone-and-place-scroll.py`는 「화면 처음 → 다음」 걸음마다, 화면 구조 덤프는 한소네의 접근성 서비스를 멈추므로 쓰지 않는다). 착지로 생기는 자리는 앱이 막을 수 있다(제목에 앉힐 때 본문을 맨 위로, A81). 사용자가 직접 스크롤한 뒤 「화면 처음」으로 생기는 자리는 앱이 막지 못한다.

### 대화상자 진입 착지 효과는 대화상자 내용 안에 둔다

⚠ **`AlertDialog` 바깥의 `LaunchedEffect`는 대화상자 창이 늦게 조립되면 행 요청기가 등록되기 전에 끝난다**(2026-11-21 한소네 계측, A83). `ChoiceDialog`의 착지 효과가 대화상자를 부르는 쪽에 있을 때 두 시도가 모두 빈 요청기를 만나(진단 로그 `has=false`) 아무것도 하지 않았고, 창의 초기 포커스가 첫 행에 앉아 「일곱째 행(현재 값)에 착지」가 깨졌다. 효과를 `text` 슬롯 안으로 옮기면 행과 같은 컴포지션 패스에서 등록된 뒤 돈다. 대화상자 창의 포커스(`LocalWindowInfo.isWindowFocused`, 슬롯 안에서 읽어야 그 창이다)를 기다린 뒤 앉히면 계측은 통과하지만 실기기에서는 한소네가 창 진입을 처리하며 커서를 제목으로 되돌려 선택된 줄이 읽히지 않았다 — 기다리지 않는다. 남은 차이: 현재 값이 첫 행이면 그 행은 창의 초기 포커스로 이미 앉아 있어 한소네는 「대화상자」만 읽고, 다음 줄 이동 한 번에 선택된 첫 행이 나온다.

### 계측 테스트는 한소네 화면(576dp)에서도 돈다

⚠ **큰 화면을 전제한 계측 단언은 한소네(1920x1080 가로, 밀도 300, 높이 약 576dp)에서 깨진다**(2026-11-21, A83 실패 8건 중 7건이 테스트 틀). 세 자리다. ① `boundsInRoot`는 화면에 잘려 화면 밖 노드끼리 같은 값이 되니 위아래 순서는 `positionInRoot`로 본다. ② 화면 밖 노드에 `performClick()`은 잘린 좌표를 누르니 `performScrollTo()` 뒤 누르고, 표시 단언도 스크롤한 뒤 한다. ③ 대화상자는 별도 창이라 `activity.onBackPressedDispatcher`로 뒤로를 보내면 대화상자가 아니라 액티비티가 닫힌다 — `InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KEYCODE_BACK)`로 창에 보낸다. 그리고 길찾기 화면만 띄우는 테스트는 앱에서 하단 바(`GuideBottomBar`)가 하는 `GuideSession.attach`를 `@Before`에서 직접 한다(안 하면 시작 버튼이 조립 전 세션을 읽어 던진다).

### 자기 키를 바꾸는 `LaunchedEffect`는 일을 하기 전에 취소된다

⚠ **`LaunchedEffect(flag)` 안에서 `flag`를 먼저 끄면 그 재구성이 효과를 취소한다** — `withFrameNanos`처럼 프레임을 기다리는 지점에서 취소되어 본래 일(받아쓰기 자동 시작)을 하지 못했다(2026-11-20 리뷰, 앱 바로가기 「음성 검색」). 신호는 일을 마친 뒤 콜백(`onAutoStartConsumed`)으로 끄고, 여러 화면이 같은 1회 신호를 볼 수 있으면 화면이 처음 설 때 `remember { flow.value }`로 사진을 찍어 새로 선 화면만 반응하게 한다(`SearchScreen.kt` `voiceStart`).

### 탭 전체 리셋은 시작 탭의 저장 스택부터 복원해 지운다

⚠ **Navigation 2.10의 탭 전환(`popUpTo(start){saveState=true}`)은 시작 탭의 스택을 시작 목적지 id로 저장하므로, 다른 탭을 지우는 `clearBackStack`만으로는 시작 탭의 옛 화면(설정 등)이 되살아난다**(2026-11-20 리뷰, B22 ④·B27 ②). 리셋은 시작 탭으로 복원 이동 → `popUpTo(graph.id){inclusive=true}`로 새 뿌리 → 나머지 탭 `clearBackStack` → 목적 탭 이동 순서다(`nav/AppSession.kt` `resetAllTabs`). `clearBackStack(시작 탭)`은 새 뿌리를 지우므로 쓰지 않는다. 리셋·새로고침 요청은 카운터가 아니라 1회 소비 표식이다(액티비티 재생성이 옛 요청을 다시 실행하지 않게), 유휴 시각은 `onSaveInstanceState`로 프로세스 종료를 건넌다.

### 그래프 시작 탭은 저장값에서 바로 읽지 않는다

⚠ **`NavHost`의 `startDestination`이 바뀌면 그래프를 새로 세워 백스택이 사라지고, 탭 전환·리셋의 `popUpTo(시작 탭)`은 백스택 바닥이 그 탭일 때만 성립한다(아니면 pop이 무시돼 화면이 쌓인다)**(E68 탭 순서, spec `2026-12-05-and-tab-order-design.md` §2.3). 사용자가 바꿀 수 있는 순서의 맨 앞 탭을 시작 탭으로 쓸 때는 입력 없는 `rememberSaveable { tabs[0] }`로 액티비티 저장 상태 동안 고정하고, 리셋은 그 탭을 바닥(`resetAllTabs`의 `initial`)으로 다시 세운 뒤 지금 순서의 맨 앞 탭을 목적 탭으로 연다. 탭 줄은 저장값을 따라 바로 다시 그려도 된다(가드 `AppSourceGuardTest`).

### 전역 1회 신호는 받은 액티비티만 꺼낸다

⚠ **앱이 떠 있을 때 바로가기는 옛 액티비티를 지우고 새로 여는데(`NEW_TASK|CLEAR_TASK`), 지워지는 옛 `AppRoot`도 같은 전역 `StateFlow`를 보고 있어 신호를 먼저 꺼내 간다** — 새 화면은 신호 없이 처음 탭으로 뜬다(2026-11-21 한소네 7 실측, 앱을 끈 뒤 실행하면 재현되지 않아 단위 테스트와 차가운 실행 점검이 둘 다 놓쳤다). 바로가기 액션은 `offer(action, owner = 액티비티)`로 받고 `take(owner)`는 그 액티비티의 `LocalActivity`만 꺼낸다(`nav/AppSession.kt`). 기기 점검 대본도 바로가기를 같은 플래그(`am start -f 0x10008000`)로 열고, 앱을 먼저 띄운 뒤 연다. 위치·안내 권한 요청 창구도 같은 꼴이다: 손은 붙인 주인만 떼고(`location/PermissionGate.kt` `OwnedSlot`), 안내 권한 창 대기는 그 창을 띄운 손의 주인이 뗄 때 푼다(`GuidePermissionsImpl`, 2026-11-21 재리뷰).

### 바로가기·안내 알림은 태스크의 기준 인텐트를 바꾼다

⚠ **정적 바로가기(`NEW_TASK|CLEAR_TASK`)와 안내 알림은 태스크의 기준 인텐트를 자기 인텐트로 바꾼다** — `standard` 액티비티면 그 뒤 런처 아이콘(MAIN+LAUNCHER)이 기준 인텐트와 달라 기존 화면 위에 새 `MainActivity`를 쌓았다(2026-11-21 한소네 7 재현, `dumpsys` 화면 2개). `MainActivity`는 `singleTop`이라 런처·알림 복귀가 맨 위 화면의 `onNewIntent`로 가고(액션 없음 → `offer`가 무시), 바로가기의 `CLEAR_TASK` 재생성은 그대로다. 런처 인텐트에는 우리가 플래그를 붙일 수 없어 알림 쪽 플래그로는 풀리지 않는다(M4 spec이 `launchMode` 무변경을 택한 근거는 알림 경로만 봤다). 같은 뿌리의 둘째 함정: 바로가기로 연 앱을 뒤로 가기로 나가면 액티비티가 끝나고, 최근 앱에서 다시 열면 시스템이 그 바로가기 인텐트에 `FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY`를 붙여 새로 만든다 — `offer`가 이 플래그를 보면 받지 않는다(iOS는 인텐트 `perform()`에서만 선다). 점검 대본 `android/scripts/hansone-and-wave1-fix.py`(`stack`·`history`).

### 동적 바로가기는 정적과 진입 플래그·id 수명이 다르다

⚠ **동적 바로가기에는 시스템이 `NEW_TASK|CLEAR_TASK`를 붙이지 않고, 매니페스트에서 뺀 정적 바로가기의 id는 다시 쓸 수 없다**(2026-11-21 「음성 검색」 동적 전환 리뷰). 정적 바로가기는 앱이 떠 있어도 액티비티를 지우고 새로 만들지만 동적은 `onNewIntent`로 들어오므로, 같은 진입을 원하면 인텐트에 두 플래그를 직접 붙인다(`nav/VoiceSearchShortcut.kt`). 또 사용자가 홈 화면에 고정한 정적 바로가기는 매니페스트에서 빠져도 비활성·불변 사본으로 남아, 같은 id로 `pushDynamicShortcut`을 부르면 예외가 난다 — 동적 id는 옛 정적 id와 가른다(`voiceSearchDynamic`, 가드 `AppSessionTest`).

### 이미 입력 포커스를 쥔 노드에 다시 `requestFocus()`해도 커서는 따라오지 않는다

⚠ **같은 노드에 다시 포커스를 요청하면 상태 변화가 없어 접근성 이벤트가 나가지 않는다** — 순서 바꾸기 뒤 착지(`a11y/ReorderActions.kt` `MovedRowLanding`)가 처음 옮기는 줄에서는 통과했지만, 삭제 뒤 착지로 포커스를 이미 받은 줄을 바로 「맨 위로」 옮기면 커서가 화면 중간의 다른 줄에 남았다(2026-11-21 한소네 7 재현, 재리뷰 지적). 착지 전에 `clearFocus()`로 비우되, 곧바로 다시 주면 Compose가 묶어 보내는 접근성 이벤트 안에서 상쇄돼 역시 따라오지 않아 250ms 기다린 뒤 가시화·포커스한다. 한소네 키 이동은 입력 포커스를 옮기지 않으므로, 앱이 준 포커스가 남아 있는 줄을 다시 착지시키는 자리면 어디든 같다.


⚠ **반대로 포커스를 그대로 쥔 줄을 비우고 다시 앉히면 한소네에 줄 하나가 끼어든다**(2026-12-05 한소네 7, E68 탭 순서). 한소네는 키로 움직여 비터치 모드라 `clearFocus()` 순간 포커스가 화면의 첫 객체(「뒤로」 버튼)로 가고 그 줄이 출력되며, 함께 낸 이동 통지 「N번째로 옮겼습니다」는 지워졌다. 같은 `key` 노드를 옮기는 이동은 포커스가 그 줄에 남으므로 `onFocusChanged`로 쥐고 있는지 보고, 쥐고 있으면 들이기만 하고 통지를 바로 낸다(`TabOrderScreen.kt`). 잃었을 때만 위 방식으로 앉히고 통지는 앉힌 뒤에 낸다. 같은 `MovedRowLanding`을 쓰는 최근 검색어·최근 경로·최근 장소 순서 바꾸기는 아직 한소네에서 재지 않았다.

### 화면 전환 중에 준 복귀 착지는 한소네 커서가 따르지 않는다

⚠ **pop 복귀나 탭 전환 직후(한 프레임 뒤) 준 포커스는 요청이 성공해도 한소네 커서가 따르지 않고, 전환이 끝나면 커서가 화면 앞쪽 객체에 앉는다**(2026-12-05 한소네 7). 설정에서 정보 출처·탭 순서를 다녀오면 「탭 순서」 줄이 아니라 「뒤로」 버튼에 앉았다(재정렬 뒤에는 탭 줄의 둘째 탭). 전환이 끝나기를(엔트리 `withStateAtLeast(RESUMED)`) 기다린 뒤 비우고 250ms 뒤 주자 그 줄에 앉았다(`SettingsScreen.kt`, 가드 `SettingsLandingGuardTest`). 채팅 여정 카드 「길찾기에서 열기」 뒤 착지(탭 전환 직후 `landRevealed`)도 결과 첫머리가 아니라 「출발지」 칸에 앉았고, 검색 결과 복귀(BACKLOG A76)처럼 전환 끝을 기다려야 했고, 그에 더해 화면이 들어온 첫 프레임에 착지 효과가 같은 요청으로 취소·재시작되며 취소된 쪽이 먼저 소비한 요청이 버려졌다(소비는 첫 프레임 뒤에, `JourneyCardLandingGuardTest`). 계측 테스트는 전환을 거치지 않아 초록이다.

2026-12-28에 길찾기, 내 주변 첫 화면과 목록, 장소 상세, 채팅(줄과 설정 버튼)의 pop 복귀도 같은 증상으로 확인돼 `a11y/Landing.kt`의 `rememberPopReturnWait()`로 모았다(가드 `PopReturnLandingGuardTest`). 새 복귀 착지는 이것을 쓴다. 검색과 설정 화면은 같은 순서를 제 파일에 갖고 있다. 이 대기만으로 낫지 않은 경우가 둘 있었다.

- 화면 밖이거나 가장자리에 걸친 버튼: 위 「화면 밖 행으로 옮기는 착지는 먼저 스크롤하고 기다린 뒤 포커스를 준다」대로 `bringIntoView()`를 먼저 기다린다(내 주변 첫 화면, 장소 상세).
- 내 주변 첫 화면의 위치 표시줄: `clearFocus()` 직후 시스템이 이 줄에 포커스를 되돌려 놓아 다시 요청해도 변화가 없다. 한 번 더 비우기는 3회 모두 실패했고, 설정 버튼에 준 뒤 250ms 뒤 표시줄에 주자 앉았다. TalkBack 폰에서 「설정」이 잠깐 먼저 읽히는지는 재지 않았다.

### 누른 버튼이 사라지거나 대화상자가 닫힌 뒤의 착지는 비우고 간격을 둔 뒤 준다

⚠ **누르는 순간(버튼이 사라지기 전) 남는 줄에 준 포커스는 한소네 커서를 옮기지 못한다** — 길찾기 「갈아탈 역/정류장 지우기」·「경유지 삭제」가 조회 버튼에 먼저 포커스를 주고 자기를 지웠는데, 계측(입력 포커스 단언)은 초록이었지만 한소네 커서는 화면 제목 「길찾기」로 떨어졌다(2026-11-21 B26 단계 5 실측, 여정 시트 단계 3에서도 같은 재현). 입력 포커스는 남는 줄에 있으므로 뒤이은 재요청도 무동작이다. 상태를 바꾼 뒤 `clearFocus()` → 250ms → `requestFocus()`로 앉힌다(길찾기 `FormUiState.reland`, 여정 시트 `relandStatus`). 누르기 전 요청은 TalkBack 터치 모드용으로 남겨도 되지만 그것만으로 끝내지 않는다.

⚠ **대화상자를 닫은 뒤의 착지는 창이 포커스를 되찾고 1초 뒤에 한다** — 대화상자 창이 떠 있을 때(답 버튼 클릭 직후 한 프레임) 준 포커스는 창이 돌아올 때 시스템이 커서를 화면 위쪽(창 제목 → 화면 제목)에 놓으며 덮인다. `LocalWindowInfo.isWindowFocused`를 기다린 뒤 400ms로는 제목에 남았고 1,000ms에서 새 칸에 앉았다(한소네 7, 확인 질문 `landAfterDialog`). 같은 이유로 「지하철역 검색」처럼 누른 행이 시트에서 사라지는 전이도 효과 쪽에서 비우고 간격을 둔다(누르는 순간 입력에 준 포커스가 효과의 재요청을 무동작으로 만들어 커서가 「뒤로」에 남았다).

⚠ **장소 상세에서 돌아온 안내 시트는 새 창이라 2.5초를 기다린다**(2026-12-26 한소네 7, E97). 한소네는 창이 돌아오고 1.61~1.98초 뒤(13회)에 창 이름 「하단 시트」를 낸다. 그 전에 앉히면 커서가 그 줄에 와도 창 이름이 줄 출력을 덮는다(1초 7회 중 1회, 1.5초 2회 중 0회만 읽힘, 2.0초부터 모두 읽힘). 상수는 `SHEET_REOPEN_SETTLE_MS`이고 `landSheetReturn`과 `TransitSheetLanding.onSheetReopening`이 함께 쓴다. `landSheetReturn`은 기다리는 동안 사용자가 옮긴 커서를 가리지 않는다.

⚠ **시트가 다시 설 때 하위 페이지로 곧장 띄우지 않는다**(2026-12-28 한소네 7, B16). 「지금 여기는 어디?」 창에서 연 장소 상세에서 돌아올 때, 시트가 그 창으로 곧장 서면 입력 포커스는 떠난 줄에 있는데 점자는 「하단 시트」에 머문다. 착지 앞에 400ms를 두는 것은 효과가 없었다. 안내 화면으로 먼저 세우고 `SHEET_REOPEN_SETTLE_MS`가 지난 뒤 창으로 넘어가면 떠난 줄을 읽는다(4회 중 4회). 기다리는 사이 사용자가 검색 화면을 열었으면 넘어가지 않고 복귀 표식만 비운다.

⚠ **홈에서 돌아온 안내 시트도 창 이름이 나온 뒤에 앉힌다**(2026-12-28 한소네 7, A96). 돌아올 때 말할 문장이 없으면 착지가 0.5초에 끝나고, 늦게 나온 창 이름(최대 2.17초)이 그 줄을 덮는다. 시트가 배경에서 새로 선 복귀에서 도보는 9회 중 4회, 대중교통은 5회 중 0회만 상태 줄을 읽었고, 고친 뒤에는 각각 5회 모두 읽었다. 모두 복귀 문장을 끄고 착지 요청을 넣은 시험 빌드에서 잰 값이다.

- 접힌 안내를 펼칠 때도 같다. 0.7초에 앉은 줄을 약 2초에 나온 「하단 시트」가 덮어 도보와 대중교통 모두 5회 중 0회 읽혔고, 펼친 시점부터 2.5초를 채우니 각각 5회 모두 읽혔다(도보는 음성 대기를 끈 시험 빌드). 기다림은 띠를 눌러 펼친 시트에만 건다(`GuideSession.expandedFromBand`를 그 시트가 한 번 소비한다). 안내를 처음 시작해 열리는 시트는 기다리지 않는다. 펼친 직후 사용자가 커서를 옮기면 「하단 시트」가 그 줄을 덮는 것은 남는다(7회 중 3회, 커서는 옮긴 줄에 있다).
- 기다림은 복귀 시점부터 세어 복귀 문장을 듣는 시간과 겹친다. 문장 앞에 따로 두면 문장이 있는 복귀의 착지가 13초에서 16초로 늦어진다.
- 시스템이 커서를 돌려놓는 시각은 3.8초까지 흔들리므로 시간만으로 사용자의 이동을 가르지 않는다. `ForegroundReturn`은 돌아온 뒤 1초 안의 이동을 모두 시스템 배치로 보고, 그 뒤에는 떠나기 전 줄과 제목으로 간 이동만 시스템 배치로 본다. 다른 줄로 간 커서는 되돌리지 않는다.

### 화면 읽기 스크롤은 머티리얼 시트를 끌어내린다

**`ModalBottomSheet` 안에 스크롤이 있으면 화면 읽기가 위로 거슬러 갈 때 시트가 아래로 밀린 채 멈출 수 있다**(한소네 7, 2026-12-28, B16. 고치기 전 5회 중 4회, 높이 1080 가운데 732만큼). 화면 읽기는 한 화면만큼 스크롤을 보내고, 목록 끝에서 남은 거리를 시트(material3 1.5.0)의 중첩 스크롤 연결이 손가락 끌기로 받는다. 손을 떼는 순간이 없어 제자리로 돌아오지 않고, 가려진 버튼에는 키가 닿지 않는다.

- 접근성 스크롤은 손가락 끌기와 출처(`UserInput`)가 같아, 손가락이 닿았는지로 가른다. `keepSheetOnReaderScroll()`(`ReaderScrollGuard.kt`)은 닿지 않은 동안 `UserInput`으로 온 아래쪽 남은 거리만 삼킨다. 손을 뗀 뒤의 관성은 출처가 `SideEffect`이고, 그것까지 삼키면 시트를 짧게 튕겨 접을 수 없다(60px·120px 튕김 8회 중 0회. 조건을 더한 뒤 8회 중 7회).
- 도보·자동차, 대중교통(677px), 새 소식(566px) 시트에 붙였다. 뒤의 둘은 고치기 전 5회 모두 밀렸고 고친 뒤 5회 모두 제자리였다. 복합 경로 시트는 보지 않았다. 다른 시트는 밀리는 것을 확인한 뒤에 붙인다.

⚠ **비우기 전에 제목을 화면에 들인다**(`clearSheetFocus`). 터치 모드가 아닌 한소네는 비운 포커스를 화면에 보이는 첫 대상에 곧장 되돌린다. 스크롤로 제목이 밀려나 있으면 그 대상이 앉힐 줄 자신이라, 다시 준 포커스가 무동작이 되고 아무것도 읽지 않는다(걷기 시트에서 승차 구간끼리 넘길 때 재현). 이미 입력 포커스를 쥔 줄이고 커서만 다른 곳에 있을 때도 비우고 준다(`trackFocusHold`). 한소네의 엔터는 접근성 누르기라 누른 버튼으로 입력 포커스가 옮겨 가지 않기 때문이다.


### 안내 시트가 공용 줄에 넘기는 문자열 표에는 그 줄의 키도 있어야 한다

⚠ **안드로이드 문자열 표(`guideStrings`·`resourceStrings`)는 표에 없는 키를 받으면 실행 중에 던진다** — 대중교통 시트의 경유역 펼침 줄이 길찾기 공용 `DisclosureRow`에 안내 표를 넘겼는데, 그 줄의 상태 낱말 `android.common.expanded`·`collapsed`가 안내 표에 없어 대중교통 시트가 서는 순간 앱이 죽었다(2026-11-21 한소네 실측, 단계 5부터 잠복). 가드 ⑧(`GuideSourceGuardTest`)은 `guide/`·`audio/` 소스의 문자열 상수만 훑어 다른 패키지 함수 안의 키를 보지 못했다. 안내 쪽이 다른 패키지의 컴포저블에 `strings`를 넘기는 자리를 새로 만들면 그 함수가 부르는 키를 안내 표에 더하고 가드 ⑧의 공용 줄 목록에 넣는다.

### 누른 버튼이 사라지는 전이에서는 시스템이 옮긴 커서가 사용자 이동처럼 보인다

⚠ **사용자가 누른 버튼이 전이로 사라지면 TalkBack이 커서를 이웃 노드로 옮기고, 그 이동이 접근성 초점 이벤트 두 번(47ms·82ms 간격 실측)으로 오기도 한다** — 대중교통 시트의 「이 열차 선택」을 누른 뒤 착지 대기가 이 이동을 사용자 이동으로 세 상태 문장 착지를 포기했고, 커서가 아래 헤딩에 남았다(2026-11-21 한소네 실측, 진단 로그 `reason=userMoved movedMs=47`, 고친 뒤 `movedMs=82`). 사용자 입력이 낸 전이·포커스를 잃은 전이·앞 착지를 물려받은 전이는 첫 이동 묶음(1.0초, `SYSTEM_PLACEMENT_BURST_SECONDS`)을 시스템 배치로 보고(`transitTransitionExpectsPlacement`), 그 뒤 이동만 사용자 이동으로 센다. 한도는 처음에 0.5초였는데, 넘겨 본 화면에서 「이 구간 안내 시작」을 눌러 화면이 통째로 바뀔 때 둘째 이동이 540ms에 와(2026-12-25 한소네) 1.0초로 늘렸다. 대신 그런 전이 뒤 1초 안에 사용자가 옮긴 커서도 착지가 데려간다. JVM 테스트는 이벤트 두 번을 47·82ms로 넣어 단언한다(`TransitSheetLandingTest`).

### `MutableStateFlow`는 `equals`가 같은 값을 버린다

⚠ **객체 동일성(`===`)으로 가르려는 표식을 data class 그대로 `MutableStateFlow`에 넣으면, 내용이 같은 새 객체가 와도 갱신되지 않고 옛 객체가 남는다** — 대중교통 시작 버튼 표식(`GuideSession.transitStartRoute`)이 새 조회의 같은 경로를 저장하지 못해 실패 행이 그 버튼 아래 서지 않았다(2026-11-21 단계 7 리뷰 반영 중 단위 테스트가 잡음). 매번 다른 값이어야 하는 표식은 data class가 아닌 감싸개(`TransitStartMark`)로 싣는다.
