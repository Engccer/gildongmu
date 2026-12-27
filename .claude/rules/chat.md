---
paths:
  - "src/lib/chat/**"
  - "src/lib/gemini/**"
  - "src/lib/vergilius/**"
  - "src/components/chat/**"
  - "src/hooks/useChat*.ts"
  - "src/hooks/useFollowUpSuggestions.ts"
  - "src/hooks/useVoiceRecorder.ts"
  - "src/app/api/chat/**"
  - "src/__ab__/**"
  - "ios/Gildongmu/Chat/**"
  - "ios/Gildongmu/Speech*.swift"
  - "ios/Gildongmu/HoldDictationButton.swift"
  - "ios/Gildongmu/SearchView.swift"
  - "src/lib/markdown-plain-text.ts"
  - "ios/GildongmuKit/Sources/GildongmuKit/MarkdownPlainText.swift"
  - "android/kit/src/main/kotlin/**/MarkdownPlainText.kt"
  - "src/lib/nearby-place.ts"
  - "ios/GildongmuKit/Sources/GildongmuKit/PlaceProjection.swift"
  - "android/kit/src/main/kotlin/**/PlaceProjection.kt"
  - "ios/GildongmuKit/Sources/GildongmuKit/ChatMarkdown.swift"
  - "android/kit/src/main/kotlin/**/ChatMarkdown.kt"
  - "android/kit/src/main/kotlin/**/ChatService.kt"
  - "android/app/src/main/kotlin/**/chat/**"
  - "android/app/src/main/kotlin/**/speech/**"
  - "src/lib/place-open-request.ts"
  - "src/components/PlaceSearch.tsx"
  - "src/components/DirectionsView.tsx"
  - "src/components/ManualLocationPicker.tsx"
  - "ios/Gildongmu/Directions/DirectionsEndpointSearchView.swift"
  - "ios/GildongmuKit/Sources/GildongmuKit/VoiceQuery.swift"
  - "src/lib/format.ts"
---

# 채팅·받아쓰기 규칙

Claude Code는 위 `paths`에 맞는 파일을 읽을 때 이 파일을 자동으로 싣는다. 설계 단계(파일을 열기 전)이거나 다른 에이전트라면 이 영역 작업 전에 직접 읽는다. 항목 끝의 `→ INTEGRATIONS`·`→ PATTERNS`는 `docs/INTEGRATIONS.md`·`docs/PATTERNS.md`의 같은 제목 절이다. 어디서나 통하는 원칙은 루트 `CLAUDE.md`에 있다.

- **iOS 채팅·받아쓰기 계약은 헌장 §6이 정본이다.** 여기엔 이 repo의 구현 위치와 헌장에 없는 판정만 남긴다.
  - 산문 블록 분할 `parseChatMarkdownBlocks`(Kit) + 블록별 `Text`(헤딩 `.isHeader`), 질문 말풍선 헤딩 trait. 포커스 계약 구현·계측은 `ios/Gildongmu/Chat/ChatConversationView.swift`·`ChatFocusDiag.swift`.
  - 받아쓰기는 **탭 토글이 기본**(2026-07-29 위원장 결정 — 비-VO 심사자가 짧게 탭하면 홀드가 무반응으로 보여 App Store 반려됐다), 홀드는 설정 선택지이고 짧은 탭에 3초 가시 안내(`ios.voice.holdHintVisible`)를 병행한다. 구현 `HoldDictationButton.swift`.
  - ⚠ **제스처 계층은 UIKit 인식기(`HoldGestureCatcher`)가 정본** — SwiftUI LongPress+Drag 조합은 List 스크롤 팬 경합·VO pass-through 드래그 유실로 실기기 불합격했다(재도입 금지).
  - ⚠ **"녹음 시작 순간 VO 낭독 차단"은 `SpeechService.start()`의 책임이다**(홀드 버튼이 아니라). 홀드 없이 시작되는 경로엔 그 차단이 없어 녹음 중 라벨이 낭독된 회귀가 있었다.
  - **화면을 겨냥하지 않는 받아쓰기 시작(VoiceOver 두 손가락 두 번 탭, E82 판정 10, 3.0 정식판)은 `HoldDictationButton`이 스스로 등록하는 등록부가 맨 위 화면의 버튼 하나를 고른다**: 새 받아쓰기 버튼은 `HoldDictationButton`을 쓰면 자동 포함이고 별도 등록을 만들지 않는다. ⚠ SwiftUI App은 `NSPrincipalClass`를 무시하니 `accessibilityMagicTapBlock`으로 받는다. → PATTERNS §받아쓰기 시작 동작은 등록부가 맨 위 화면의 버튼 하나를 고른다
  - **받아쓰기 엔진은 OS 버전이 정하고 둘 다 온디바이스다**(`SpeechEngine`: iOS 26+ `AnalyzerSpeechEngine`, 그 아래 `LegacySpeechEngine`+`requiresOnDeviceRecognition = true`, 이 한 줄이 개인정보 3자 일치의 근거). 상태 전이·취소 세대·VO 차단·통지는 `SpeechService`에 남긴다. → PATTERNS
  - 단축어 "음성 검색" 세션은 진입 시 VO 커서를 마이크 행에 선점한다(`SearchView.task`의 `micRowFocused`, `speech.start()` 전 + 완료 후 1회 재확정). 정지 수단이 그 행 탭인데 커서가 최상단이면 스와이프로 찾아가야 하기 때문이다.
  - **받아쓰기 중에 도착한 검색 결과의 통지·진동·착지는 Kit `DictationDeliveryHold` 칸에 쥐고 대기 복귀에서 낸다**(A78, 검색 탭·끝점 검색): 판정은 도착 순간에 그 화면 ∨ 앱 전체(`SpeechService.isAnyActive`)를 읽고, 새 검색 제출이 칸을 비운다. 단축어 「음성 검색」은 새 소식 창이 떠 있으면 받아쓰기 요청을 세우지 않는다(A79). 안드로이드는 칸을 ViewModel 쪽에 두고 앱 전체 표식 `DictationActivity.anyActive`를 읽는다. → PATTERNS §받아쓰기 중에 도착한 검색 결과는 통지·착지를 칸에 쥐었다가 녹음이 끝나면 낸다
  - 채팅 입력 필드의 지우기 버튼(`ios.chat.clear`)은 초안이 있을 때만 나타나고, 누르면 자신이 사라지므로 포커스를 입력 필드로 선점 이동한다.
  - **채팅 산문 블록은 언제나 한 접근성 객체이고, 장소 언급이 있으면 이름 링크 + 로터다**(E72: 언급 수와 무관, 블록 버튼 갈래 폐기). 새 nearby 도구에 렌더를 달면 `places` 투영(`nearby-place.ts` ↔ `PlaceProjection.swift`)도 싣는다. → PATTERNS

### 채팅 (Gemini function-calling)
- `src/lib/chat`·`src/lib/gemini`는 **React 비의존**(dodo 이식성). 진입은 장소 상세 오버레이와 홈 옴니박스 [AI에게 질문] 두 갈래(`ChatOverlay`), 검색⇄채팅 모드 토글은 폐기(되살리지 말 것). → PATTERNS
- **에이전트 루프**(`runAgentLoop`, maxIterations=6, `/api/chat` NDJSON 스트리밍): 도구는 `Promise.allSettled` 병렬이라 throw가 루프를 죽이지 않고, 카드는 done에서 1회 마운트한다(중복 낭독 차단). → PATTERNS
- **장소·주소 카드 탭=상세 진입**(`requestOpenPlace`): 카드 갈아타기는 `openSeq` 재마운트(새 `pushState` 금지). → PATTERNS
- **장소 앵커 불변식**: `placeContext`가 있으면 주변 도구는 `anchorOf(ctx)` 기준이되 **길찾기 출발지는 말한 출발지(`origin`)가 없으면 실제 `userLocation`**이다(앵커는 출발지가 되지 않는다). 없으면 동작 byte-identical. → PATTERNS
- **⚠ 장소 특징 날조 금지**: 도구가 준 필드만 말한다(systemInstruction에 명시, [[agentic-llm-fabricates-unstated-fields]]). 도구 결과 `data`는 LLM에만(PII 누수 차단), 화면엔 카드+출처. → PATTERNS
- **마크다운 답변**: 헤딩은 강조 단락으로 다운그레이드하고, loose list는 `remarkTightLists`로 tight 강제한다(`<li><p>`가 VoiceOver 이중 낭독). → PATTERNS
- **답변 복사·듣기는 평문 한 벌과 통지 창구 하나를 쓴다**(웹 B12, `markdownToPlainText`는 Kit·`:kit`와 공유 fixture — `markdown-plain-text.ts`엔 JS 약칭 클래스·`m` 플래그 금지). → PATTERNS
- **여정 도구 `plan_journey`는 클라이언트가 능력을 신고한 요청에만 열린다**(`capabilities: ["journey"]` ∧ ko ∧ 키 셋 ∧ 장소 채팅 아님, 없으면 선언·실행·지침 0). 카드를 그리는 새 클라이언트는 신고와 카드를 함께 들이고, 여정 조회는 `queryJourney` 한 곳만 지난다(`getJourney` 직접 호출 금지). 노선을 말하지 않은 역은 노선으로 좁히지 않는다. 카드 [안내 시작]의 재조회만 수동 지정 위치를 건너뛰어 기기 위치에서 출발하고(웹 `realOrigin` 호출 자리 하나, iOS `runQuery(realOrigin:)`, 가드 `e70b2-chat-card-guard.test.ts`), 웹은 카드 버튼으로 닫힌 채팅만 대화를 남긴다(E70-b2). → spec `2026-11-12-e70b-chat-journey-design.md`
- **단일 수단 경로 카드는 능력 신고 `"route-start"`로 연다**(E83: 신고한 요청에만 세 경로 도구가 `route-start` 렌더를 경로를 찾은 때에만 내고, 신고가 없으면 종전 렌더 그대로. 전 로케일, 장소 채팅 닫힘, iOS는 3.0 정식판). 한 답의 렌더는 클라이언트가 출발지와 도착지 좌표로 묶고(웹 `route-start-groups.ts` ↔ Kit `routeStartCardGroups`), 수단 버튼의 시작 가능 조건은 길찾기 화면과 한 함수(`guide-startable.ts` ↔ Kit `canStartCarGuide`·`transitGuideStartable`), 채팅 밖 시작은 iOS `GuideSession.startGuide(to:mode:)` 한 곳. 렌더 키는 Kit fixture와 묶여 있다(`chat-route-start-render-fixture.test.ts`). → spec `2026-11-14-e83-chat-route-start-design.md`
- **채팅 도구는 27개(여정 도구 포함)이고 목록 정본은 코드다**(`declarations.ts`·`router.ts`). 지명→좌표는 `resolveCoord` 한 곳(실패는 `placeNotFound`, 현재 위치 폴백 금지), 지명·앵커 조회는 기기 위치 self-fetch 카드 금지(`placeMode`). 버스 노선 `get_bus_route`는 지명 좌표를 지역 가리기에만 쓰고, 찾아본 범위(`searched`)를 찾았을 때도 싣는다(spec `2026-11-14-e87-chat-bus-route-tool-design.md`). 말한 출발지의 경로 답에는 안내 시작 카드가 없고(지금 위치에서 100m 안이면 지금 위치로 보고 카드를 낸다, 없을 때는 `guideStart`로 모델에게 알린다, A84), `route-start`와 `route-open`을 함께 신고한 요청에만 [길찾기에서 열기] 카드 `route-open`을 낸다(E93) 베르길리우스는 `origin`을 닫으며, 입구 기준 좌우 `get_entrance_sides`는 장소 이름이 필수다(현재 위치로 부르지 못한다, spec `2026-11-14-e88-chat-tool-gaps-design.md`). → PATTERNS
- **채팅 경로 카드의 첫 줄은 `routeCardLine`(Kit `routeStartCardLine`)이 정한다**(E93): 지금 위치를 포함해 출발지가 좌표로 둘 이상이면 말한 출발지의 카드에 「…에서 …까지」, 아니면 도착지가 둘 이상일 때만 도착지 이름이다. 카드 수로 판정하지 않는다. 공유 fixture `chat-route-open-render.json`.
- **채팅 답변 모델(E89, 3.0 정식판 E92)은 `/api/chat` 본문 `chatModel`의 다섯 값만 다른 회사로 간다**: 없거나 모르는 값은 종전 Gemini 경로이고(2.8 이하 앱 보호, byte-identical 테스트 `chat-model-route.test.ts`), 값을 채우는 자리는 iOS `ChatModel.swift`(값은 Kit `ChatAnswerModel.requestValue`)와 웹 `useChat.ts`·CLI `chat-client.ts`(고르는 자리 없이 `openai` 고정)이다(처음 값 Terra `openai`, Gemini는 필드 없음, 정식판 선택지 둘·실험판 여섯은 `experimentalChatModelEnabled`, 가드 `chat-model-seal.test.ts`). 다른 회사 루프는 `runChatModelLoop`(Gemini `runAgentLoop`의 거울, 하네스 러너와 같은 모양), 실패는 `chat_failed`이고 Gemini로 돌리지 않는다. 모델 상수를 바꾸면 Kit `ChatAnswerModel.displayName`도(`chat-model-names.test.ts`). → spec `2026-11-23-e89-chat-model-choice-design.md`
- **모델 교체는 `npm run eval:ab`로 판정한다 — 벤더 벤치마크로 올리지 말 것**(날조 축은 `src/__ab__/grounding.ts` 자동 판정, pass^k 게이트). systemInstruction 정본은 `system-instruction.ts` 하나. 비용은 `candidatesTokenCount`+`thoughtsTokenCount`. → PATTERNS
- **특정 모델의 오작동 때문에 지침에 덧붙인 문구는 그 줄 바로 위에 `// 모델 보정:` 주석으로 모델·날짜·관찰을 단다**(채팅 `system-instruction.ts`·베르길리우스 `instruction.ts`): 주력 모델에는 군더더기일 수 있어서다. 그 모델을 선택지에서 뺄 때 `grep -rn "모델 보정:" src`로 찾아, 남는 모델로 그 문구 없이 실호출해 같은 실패가 없을 때만 지운다(다른 모델도 같은 실수를 하는 일이 있어 주석만 보고 지우지 않는다).
- **iOS 채팅 AI 동의 게이트**(`ChatConsentView` + `ChatModel.send` 가드 이중 방어 — 새 전송 경로는 우회 여부 확인). → PATTERNS
- ⚠ **iOS 기기 음성(`TtsPlayer`)의 무음은 시작 신호로 가르지 않는다**(A86): 엔진 프로세스가 앱 정지 중 끝나면 합성기는 `didStart`만 주고 갇힌다. 새 발화 경로는 `beginSpeaking`을 지나 무음 감시(Kit `DeviceSpeechStall`)를 받고, 갇히면 새 합성기로 한 번 다시 말한다. → PATTERNS §iOS 기기 음성 합성기는 엔진 프로세스가 끝나면 갇히고, 무음은 시작 신호가 아니라 진행 신호로 가른다
- **음성 전사를 검색어로 쓰기 전 `normalizeVoiceQuery` 필수**(웹 `format.ts` ↔ Kit `VoiceQuery.swift`) — STT 후행 마침표에 juso가 0건이 된다. 소비 여부 판정은 별개 층 `hasSpeechContent`(Kit, `SpeechService.stop()` 한 곳). 채팅은 미적용. → INTEGRATIONS
- **채팅의 「가까운 ○○」는 `search_places` `sort: "distance"`이고, 「지명 근처 ○○」는 거기에 `place`를 더한다**(A90·A92): 기본은 좌표가 있어도 정확도순이라 가장 가까운 곳이 빠질 수 있다. 지명에서 잰 거리는 `distanceFromPlaceMeters`로만 싣는다(`distanceMeters`는 언제나 지금 위치 기준). 카드 렌더에는 `sort`를 싣지 않는다. → INTEGRATIONS §장소 검색
