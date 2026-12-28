# App Store 릴리스 노트 (What's New)

버전별 What's New의 **정본**. ASC에 입력하는 문구 그대로 둔다.

- 제출 절차·ASC 입력값(설명·키워드·영양 라벨·심사 노트)·함정은 [`1.0-submission-draft.md`](1.0-submission-draft.md)가 정본이다.
- 앱·웹·CLI를 아우르는 날짜별 개발 이력은 [`CHANGELOG.md`](../../CHANGELOG.md).

**작성 규칙**:
- **iOS 사용자에게 보이는 변경만** 담는다. 웹 전용 변경은 push 즉시 배포되므로 "이 업데이트의 새 기능"이 아니다. 리팩토링·테스트·문서도 제외.
- 서버 변경도 원칙적으로 제외하되, **서버 판정과 앱 UI가 짝인 기능**은 그 앱 버전에서 처음 보이므로 포함한다(1.2의 운행 밖 표기가 그 사례).
- 새 버전 초안은 **프로모션 텍스트를 승계하지 않는다**. 설명·키워드·URL은 승계되므로 프로모션 텍스트만 따로 확인한다(비운 채 제출하면 스토어에서 그 줄이 사라진다).

---

## 3.4 (빌드 44)

기준은 3.3 아카이브 커밋 `9b2dccfe`(빌드 43)이며 이후 `ios/` 커밋 65건을 판정했다. 모든 구간 보기와 자동 넘김(E97)이 정식판으로 졸업했다(위원장 판정 2026-12-29). 봉인 플래그는 `experimentalChatModelEnabled` 하나뿐이고 아래 변경과 무관하다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 도착하면 다음 구간으로 저절로 넘어가고, 모든 구간을 앞뒤로 보고, 고른 구간부터 시작한다(E97, A93) | `4190a7a5`·`f91ec4b7` | ko·en 새로운 기능 세 줄 |
| 「여기서 다시 길찾기」를 복합 경로와 갈아탈 차 대기 화면까지 넓혔다(E78) | `4190a7a5` | ko·en 새로운 기능 한 줄(복합 경로는 ko 전용이라 en에서는 대기 화면만) |
| 채팅에서 출발지를 말해 받은 경로를 「길찾기에서 열기」로 연다(E93) | `b7a7130d`·`1e73b1f1`·`abcea0d8` | ko·en 새로운 기능 한 줄 |
| 둘러보기의 주점(A91, 2026-12-29 「술집」에서 표현 변경) | `3f98cf89`·`77cde349` | ko·en 새로운 기능 한 줄 |
| 탑승할 열차 후보에서 반대 방향을 뺀다 | `f4037cf0` | ko·en 개선 한 줄 |
| 승차 중 남은 정거장을 지금 역부터 센다(A95) | `469c1703` | ko·en 개선 한 줄 |
| 안내 「주변 확인」에서 장소 상세가 열린다(A97) | `254adbe9` | ko·en 개선 한 줄 |
| 채팅에서 연 장소 상세의 길찾기가 채팅 뒤에 가려지지 않는다(A89) | `3f98cf89`·`96154f75` | ko·en 개선 한 줄 |
| 비한국어 안내의 목적지 로마자 이름, 무장애 관광지·아이 놀 곳의 영문 주소(E94) | `1c22bff6`·`78155ede`·`d3157cda`·`9af8c10f`·`ef41a4b9` | en 개선 한 줄 |

제외 근거: 도보 중 목적지를 바꿀 때 대중교통 연결을 끊는 수정은 드문 경우라 뺐다. 서버에서만 바뀐 것(9호선 도착, 영어 도착 문장, A92)은 3.3 사용자에게도 이미 닿았다. 실험판 진단 기록, 리팩터, 테스트·문서 커밋은 정식판 체감 변화가 없다.

새 서버 의존: 2026-12-29 프로덕션에서 ko·en으로 실호출해 확인했다. `/api/address/english`는 두 주소의 영문을, `/api/nearby/overview?places=1&bars=1`은 `bar` 목록을, `/api/chat`은 능력 `route-open`을 신고했을 때 `route-open` 카드를 돌려줬다.

심사 노트 판정: **승계한다(`--review-notes` 미사용).** ASC 3.3 실값(2,935자)에 이번 판에서 거짓이 되는 문장이 없고, 새 권한·새 데이터 유형·새 제3자가 없다.

한국어 노트는 사실 목록만 받은 agy가 `tone-polish` 기준(`product_copy`)으로 새로 쓰고, 3.3 코드와 대조한 뒤 위원장이 두 번 고쳐 확정했다(2026-12-29).

### ko

```
새로운 기능
- 기존 대중교통 안내의 ‘진행 상황’ 버튼을 없애고 더 직관적인 구간 미리보기 UI를 도입했습니다. 이제 도보, 대중교통, 자동차 중 두 가지 이상이 포함된 경로의 실시간 안내 화면에서 ‘이전 구간 보기’와 ‘다음 구간 보기’를 눌러 전체 경로를 한 구간씩 살펴볼 수 있습니다. 다른 구간을 확인하는 동안에도 현재 안내는 계속됩니다.
- 다른 구간을 살펴보다가 ‘이 구간 안내 시작’을 누르면 실시간 안내를 그 구간으로 전환할 수 있습니다.
- 대중교통이 포함된 경로의 실시간 안내에서 내릴 역이나 정류장에 도착하면 다음 구간 안내가 자동으로 시작됩니다.
- 대중교통 안내 중 ‘여기서 다시 길찾기’ 버튼이 환승을 기다리는 화면에도 나타납니다. 이제 환승을 기다리다가 잘못 내린 것을 알았을 때도 현재 위치에서 경로를 다시 찾을 수 있습니다. 자동차와 대중교통이 함께 포함된 경로 안내에서도 이 버튼을 쓸 수 있습니다.
- 기존에는 채팅 답변의 ‘길찾기에서 열기’ 버튼은 현재 위치에서 출발하는 경로에만 나왔습니다. 이제 출발지와 도착지를 함께 넣어 경로를 물어도 나옵니다. 이 버튼을 눌러 길찾기 화면에서 그 경로를 바로 확인할 수 있습니다.
- 내 주변 탭의 ‘둘러보기’에서 주점에 대한 행을 별도로 추가했습니다.

개선
- 대중교통 안내 중 일부 사례에서 탑승할 열차 목록에 반대 방향 열차가 표시되던 문제를 고쳤습니다.
- 지하철이나 버스로 이동할 때 남은 정거장 수를 구간 전체가 아니라 현재 역이나 정류장부터 세도록 고쳤습니다.
- 실시간 안내 화면의 ‘주변 확인’에서 장소를 눌러도 장소 상세 정보가 열리지 않던 문제를 고쳤습니다.
- 채팅에서 장소 상세 정보를 열고 ‘길찾기’를 눌렀을 때 길찾기 화면이 채팅 뒤에 가려지던 문제를 고쳤습니다.
```

### en

```
New
- We replaced the “Progress” button in transit guidance with a more intuitive way to preview segments. During live guidance on routes that combine walking and public transit, you can now use “View previous segment” and “View next segment” to step through the full route one segment at a time. Your current guidance keeps running while you look at other segments.
- While viewing another segment, tap “Start guidance for this segment” to switch live guidance to that segment.
- During live guidance on routes with public transit, guidance for the next segment now starts automatically when you arrive at the station or stop where you get off.
- During transit guidance, the “Find a route from here” button now also appears while you are waiting to transfer. If you realize then that you got off at the wrong station or stop, you can still find a new route from your current location.
- Until now, the “Open in Directions” button in Chat replies appeared only for routes from your current location. It now also appears when you ask for a route with both a starting point and a destination. Tap it to open that route on the Directions screen.
- In the Nearby tab, “Look around” now has a separate line for bars.

Improvements
- Fixed an issue during transit guidance where, in some cases, trains heading in the opposite direction appeared in the list of trains to board.
- The number of stops left while you ride a subway or bus is now counted from your current station or stop, not for the whole segment.
- Fixed an issue on the live guidance screen where tapping a place in “Check surroundings” did not open place details.
- Fixed an issue where opening place details from Chat and tapping “Directions” left the Directions screen hidden behind Chat.
- Live guidance now speaks Romanized destination names in more situations.
- Addresses in the lists of barrier-free attractions and places for kids are now shown in English.
```

## 3.3 (빌드 43)

기준은 3.2 아카이브 커밋 `558a49b8`(빌드 42)이며 이후 커밋 34건(`ios/` 5건)을 판정했다. 역 조회 좌표 전송(A87·A88)과 기기 음성 합성기 갇힘 복구(A86)가 담긴다. 봉인 플래그는 `experimentalChatModelEnabled` 하나뿐이고 아래 변경과 무관하다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 역 상세 ‘역 정보’·‘첫차·막차’ 조회에 역 좌표를 보내 같은 이름의 다른 도시 노선을 뺀다(A87·A88) | `a26dc618`·`2909d33f` | ko·en 개선 한 줄 |
| 채팅 ‘듣기’ 기기 음성이 갇히면 새 합성기로 한 번 다시 말한다(A86) | `b8a2d564`·`2936d5ee` | ko·en 개선 한 줄 |

제외 근거: 지금 탄 열차의 도착 조회 좌표 전송(`2909d33f`)은 같은 고침이지만 지방 동명역에서만 드러나 한 항목 한 동작 규칙으로 뺐다. 지방 역의 서울 도착·시설 혼입, 지방·9호선 역의 역 정보 누락, 도시 붙은 노선 표기, E18 주출입구 후보 정리는 서버 변경이라 3.2 사용자에게도 이미 닿았다. 길 안내 중 기기 음성 무음은 같은 원인인지 가리지 못해 적지 않았다. 실험판 진단 기록(`TtsDiag`), 제출 스크립트(`27d301bc`), 테스트·문서 커밋은 정식판 체감 변화가 없다.

새 서버 의존: `GET /api/station/meta`·`/api/station/timetable`·`/api/station/subway-arrival`·`/api/station/metro-facilities`의 선택 `lat`·`lng`를 2026-12-15 프로덕션에서 ko·en으로 실호출해 확인했다(시청역 서울 좌표: 역 정보·첫차·막차가 1호선·2호선만, 좌표 없으면 대전·부산 1호선 포함. 부산 좌표: 서울 도착·시설 `null`).

심사 노트 판정: **승계한다(`--review-notes` 미사용).** ASC 3.2 실값(2,935자)에 `in this version`류 문장이 없고, 새 권한·새 데이터 유형·새 제3자·거짓이 된 문장이 없다.

한국어 노트는 `tone-polish` 기준(`product_copy`) 적용과 자동 검사(6/6 통과), 통독을 거쳐 위원장이 확정했다(2026-12-15).

### ko

```
개선
- 역 상세 화면의 ‘역 정보’와 ‘첫차·막차’에 이름이 같은 다른 도시 역의 노선이 섞여 나오던 문제를 고쳤습니다.
- 다른 앱을 쓰다가 몇 분 뒤 돌아오면 채팅의 ‘듣기’를 눌러도 소리가 나지 않던 문제를 고쳤습니다.
```

### en

```
Improvements
- Fixed an issue where Station info and First & last trains on a station's page could include lines from a station with the same name in another city.
- Fixed an issue where Listen in chat could stay silent when you came back to the app after using other apps for a few minutes.
```

## 3.2 (빌드 42)

기준은 3.1 아카이브 커밋 `61352ce9`(빌드 41)이며 이후 `ios/` 커밋 19건을 판정했다. 대중교통 안내 보강(E95 ①~⑤), 나들이(베타) 말로 묻기 동작·웹 검색과 아파트 단지 이정표 정식판 졸업(E82, 2026-12-10 위원장 판정), 받아쓰기 중 검색 결과 통지·초점 지연(A78·A79)이 담긴다. 봉인 플래그는 `experimentalChatModelEnabled` 하나뿐이고 아래 변경과 무관하다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 나들이(베타) 아파트 단지 안내·큰 단지 이정표(E82 졸업) | `7b083c7e`·`5037e3c4`·`a4bd6741`·`3c954cee`·`a965a4ff` | ko·en 새로운 기능 |
| 나들이(베타) ‘말로 묻기’ 답변 장소 밀기/말로 하는 동작(전화·주소 복사·장소 상세)과 웹 검색(E82 졸업) | `aec1e92a`·`89cb5b1a`·`10cde8fc`·`a965a4ff` | ko·en 새로운 기능 두 줄 |
| 대중교통 안내 시작·대기 중 빠른 환승·빠른 하차 탈 칸과 문 번호(E95 ①) | `daa1e586`·`2ac6a391` | ko·en 새로운 기능 |
| 대중교통 안내 남은 정거장·시간·도착 예상 시각과 진행 상황 전체 경로 지난/지금 구간 표시(E95 ③④) | `daa1e586`·`2ac6a391`·`02c82323`·`ecac8541` | ko·en 새로운 기능 |
| 대중교통 안내 화면 역 항목 상세 보기·전화 걸기(E95 ②) | `2ac6a391` | ko·en 새로운 기능 |
| 도보·대중교통 안내 최종 접근 구간 목적지 앞 신호 횡단보도 안내(E95 ⑤) | `07ad9ed1`·`d09236e8`·`9377efa8`·`6a7fb3a8` | ko·en 새로운 기능 |
| 받아쓰기 중 검색 결과 알림·초점 이동 지연(A78)과 새 소식 창 열림 시 ‘음성 검색’ 바로가기 자동 받아쓰기 방지(A79) | `bbbed2e2`·`e09562a8`·`b022a2e3` | ko·en 개선 두 줄 |

제외 근거: E18 건물 주출입구 승격과 A85 지하철 출구 번호 개선은 서버 변경이라 3.1 사용자에게도 이미 닿아 있어 원칙대로 제외했다(위원장 확인 2026-12-10). 리뷰 반영·테스트·문서 커밋은 같은 기능의 보정이라 별도 항목으로 두지 않았다.

새 서버 의존: `GET /api/places/around?groups=all&apartments=1`(ko·en 공용, `apartmentsStatus: "ok"`, `apartments` 40건·`nameRoman` 포함)과 `POST /api/vergilius/ask`(`capabilities: ["place-actions", "web-search"]`, ko·en 모두 `done.places`·`done.action`·`done.webSearch` 반환)를 2026-12-10 프로덕션에서 실호출해 확인했다.

심사 노트 판정: **승계한다(`--review-notes` 미사용).** ASC 3.1 실값(2,935자)에 `in this version` 문장이 없음을 확인했고, 새 권한·새 데이터 유형·새 제3자(OpenAI·Google Gemini·Perplexity 모두 기존 기재)·거짓이 된 문장이 없다.

한국어 노트는 `tone-polish` 기준(`product_copy`) 적용과 자동 검사(6/6 통과), 통독을 거쳐 위원장이 확정했다(2026-12-10).

### ko

```
새로운 기능
- 나들이(베타)에서 주변 아파트 단지를 알려 주고, 큰 단지는 이정표로 안내합니다.
- 나들이(베타)의 ‘말로 묻기’ 답변에 나온 장소는 줄을 밀거나 말로 시켜 전화 걸기, 주소 복사, 장소 상세 보기를 바로 할 수 있습니다.
- ‘말로 묻기’에서 주변 정보만으로 답하기 어려운 최신 정보는 웹에서 찾아 답합니다.
- 대중교통 안내를 시작할 때와 대기 중에 지하철 빠른 환승이나 빠른 하차에 알맞은 탑승 칸과 문 번호를 알려 줍니다.
- 대중교통 안내 중에 남은 정거장 수, 남은 시간, 도착 예상 시각을 보여 주고, 진행 상황 화면에서 지난 구간과 지금 구간을 구분해 전체 경로를 확인할 수 있습니다.
- 대중교통 안내 화면의 역 항목에서 역 상세 보기와 전화 걸기를 바로 실행할 수 있습니다.
- 도보와 대중교통 안내에서 목적지 앞에 신호등이 있는 횡단보도가 있으면 마지막 접근 구간에서 함께 알려 줍니다.

개선
- 받아쓰기 중에 검색 결과가 도착해도 녹음이 끝날 때까지 결과 알림과 초점 이동을 미뤄 음성 입력이 끊기지 않게 했습니다.
- 새 소식 창이 열려 있을 때 ‘음성 검색’ 바로가기로 자동 받아쓰기가 겹쳐 시작되지 않도록 고쳤습니다.
```

### en

```
New
- Stroll (beta) now announces nearby apartment complexes and uses large complexes as landmarks.
- For places mentioned in “Ask by voice” answers during a stroll, you can swipe the row or ask by voice to call, copy the address, or open place details.
- “Ask by voice” now searches the web for up-to-date information that nearby data alone cannot answer.
- When starting or waiting during transit guidance, the app announces the recommended subway car and door for quick transfers or exits.
- During transit guidance, you can see remaining stops, time, and estimated arrival time, and review the full route with past and current legs marked in the progress overview.
- From station entries in transit guidance, you can open station details or call the station directly.
- In walking and transit guidance, if there is a signalized crosswalk right before your destination, it is announced during the final approach.

Improvements
- When search results arrive during dictation, result announcements and focus changes now wait until recording finishes so voice input is not interrupted.
- Fixed an issue where the “Voice Search” shortcut could start dictation while the What’s New sheet was open.
```

## 3.1 (빌드 41)

기준은 3.0 아카이브 커밋 `7523eb0b`(빌드 40)이며 이후 `ios/` 커밋 41건(아카이브 커밋 제외)을 판정했다. 영어 지원 진단(E94)의 앱 쪽 변경과 iOS 중수준 UX 감사의 수정이 담긴다. 봉인 플래그는 `experimentalChatModelEnabled` 하나뿐이고 아래 변경과 무관하다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 도보 안내 중 경유지 모든 언어(`waypointAvailable`), 지우면 길찾기 화면에서도 지움 | `41d68a83`·`10085cd9`·`31140915` | ko·en 새로운 기능(위원장이 2026-12-03 직접 넣어 보고 3.1에 두기로 함) |
| 영어 화면의 닫힌 집합 영문(역 시설 이름·층·위치·방향, 버스 종류, 문화행사 분류·자치구, 경유지 이름 로마자) | `4db00ecc`·`1f20d0fe`·`7d1b5803`·`5a9920b9`·`99416d1f`·`d611e767`·`0fadc338`·`0262f780` | ko·en 한 줄 |
| 역 정보 화면 ‘새로고침’과 조회 실패 구역 표시(UX 감사 3.3·4.2) | `f84f9949`·`85aa0863` | ko·en 한 줄 |
| 그 밖의 외국어 표기(자동차 구간 줄, 진료 마감 시각, 용어표, 버스 도착 문장, 위쪽 막대 나들이 버튼, 장소 줄 영문 주소, 네 언어 「전역출발」 등) | `b708c51f`·`77c1768f`·`0ded0f7e`·`2deee6b4`·`0cbfe9d5`·`aebdcf00`·`65d58971` 등 | ko·en 「기타」 한 줄 |

제외 근거: 첫 실행 공지 V3(`261e0fa5` 등)의 줄은 위원장이 지웠다. 하늘 상태 「구름많음」 수정도 위원장이 뺐다. 걷는 시간 15분 이하 도보 맨 앞(`1293f298`)과 검색 실패 ‘다시 시도’(`5e341841`)는 위원장이 고르지 않았다. 안내 종료 문장, 조회 중단 시 진행 표시, 주소 복사 결과 표시, 내 주변 권한 안내 버튼 터치, 위치 권한 문구의 「길 안내」(`5b34edfa`)는 동작 정리·고장 수정이다. 서울시 표기사전 출처 문장(`1c085e8b`)은 서버 스위치가 꺼져 화면에 나오지 않는다. 지하철 도착 줄 영어·지명 검색·경유지 자동차 영어 경로는 서버 변경이라 3.0에 이미 닿았다.

새 서버 의존: `/api/station/metro-facilities?lang=en`의 `locationEn`·`detailEn`, `/api/bus/nearby?lang=en`의 `arrivalMessageEn`, `/api/places?lang=en`의 `englishAddress`를 2026-12-03 프로덕션에서 실호출해 확인했다. 한국어 요청에는 새 필드가 없다(ko 노트와 무관).

심사 노트 판정: **갱신한다(`--review-notes`, 문장 하나 삭제).** AI chat 절의 3.0 재동의 문장(「Because the default recipient changed in this version, …」)이 승계되면 거짓이라 그 문장만 뗐다(§9 「3.1 갱신분」). 새 권한·데이터 유형·제3자가 없다. 위치 권한 목적 문장은 「거리 추적」을 「길 안내」로 바꾼 것이고 데이터 유형은 같다. App Store 설명은 [`3.1-store-description.md`](3.1-store-description.md) 확정본을 반영했다. 2026-12-03 23:12 KST 제출, `WAITING_FOR_REVIEW`.

한국어 노트는 `tone-polish` 기준으로 다듬은 시안을 위원장이 TextEdit에서 고쳐 확정했다(2026-12-02, 2026-12-03).

### ko

```
새로운 기능
- 앱 언어가 한국어가 아니어도 도보 안내 중에 경유지를 추가, 변경, 삭제할 수 있습니다.

개선
- 앱 언어가 영어일 때 한국어로 남아 있던 역 시설, 버스 종류, 문화행사의 분류와 자치구, 경유지 이름을 영어로 보여 줍니다.
- 역 정보 화면에서 ‘새로고침’ 버튼을 누르면 실시간 도착과 시설 상태를 다시 받아 옵니다.
- 기타 외국어 표기를 다듬고 수정했습니다.
```

### en

```
New
- You can now add, change, or remove a waypoint during walking guidance in any app language.

Improvements
- Station facilities, bus types, the category and district of cultural events, and waypoint names, which used to appear in Korean, are now shown in English.
- On a station's page, tap Refresh to reload real-time arrivals and facility status.
- Other English wording has been refined and corrected.
```

## 3.0 (빌드 40)

기준은 2.8 아카이브 커밋 `459370b2`(빌드 39)이며 이후 `ios/` 커밋 75건(아카이브 커밋 포함)을 판정했다. 메이저 판이다. 채팅 답변 기본 모델이 GPT-6.1 Terra로 바뀌고(설정에서 Gemini 3.6 Flash로 되돌림), 나들이가 베타로 정식판에 들어온다(E92).

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 채팅 답변 모델 Terra 기본·설정 선택지 둘(E92 A) | `fce721d7`·`498e5c4f`·`078d3755` | ko·en. 동의 재요청(`aiChatConsentV2`)은 앱이 그 자리에서 묻으므로 항목으로 적지 않는다(위원장 수정) |
| 채팅 답 아래 수단별 안내 시작(E83 졸업) | `6c12b0d0`(`experimentalChatGuideEnabled` 삭제)·`9a0914fe`·`8fd7b514` | ko·en. 서버 `route-start`는 전 로케일, 자동차 시작은 ko만(`canStartCarGuide`)이라 en은 도보·대중교통 |
| 나들이(베타)·말로 묻기(E51·E82 졸업) | `6c12b0d0`(`experimentalOutingEnabled` 삭제)와 E82 묶음 | ko·en. 로케일 가드 없음 |
| 가로 화면·두 칸 배치(E91) | `0cbc6b81` | ko·en. 세로 고정 해제(`UISupportedInterfaceOrientations` 세 방향) |
| 안내 시트 목적지 전화 걸기(E90) | `18124bdf`·`d96e5cde` | ko·en |
| 두 손가락 두 번 탭 받아쓰기(E82 판정 10 졸업) | `3274b5f3` | ko·en. CallKit 정식판 링크(위원장 판정 2026-11-28: 중국 포함 전체 국가 제출) |
| 탭 순서 설정(E66 졸업) | `3274b5f3` | ko·en |
| 상단 줄 새로고침 자리(E82 판정 8 졸업) | `6c12b0d0`(`experimentalTopBarRefreshEnabled` 삭제) | ko·en |
| 지정한 위치 4시간 수명·출발지 「현재 위치로 되돌리기」 | `7eed341f`·`776d9d41` | ko·en |
| 승차역을 떠난 열차를 고를 때 한 대 앞 열차 추적(A74) | `f0ed17d1`·`71543542` | ko·en |

제외 근거: 흔들면 장소 검색 창(E87 `ShakeToSearch`)·실험판 채팅 답변 모델 선택지 여섯·「나들이(베타) 답변 모델」 줄은 `#if EXPERIMENTAL`·`#if DEBUG || EXPERIMENTAL` 뒤다. 여정 통지 문장(`directions.journeyReady`, E92 D)은 체감이 작아 적지 않는다. 채팅 도구 `get_bus_route`·`get_entrance_sides`와 도구 설명 정리(E92 C)는 서버 변경이다. 리뷰 반영 커밋은 같은 기능의 보정이다.

새 서버 의존: `/api/chat/models`·`/api/vergilius/providers`(ko·en 모두 `openai` 포함), `/api/chat`의 `chatModel:"openai"` + `capabilities:["route-start"]`(ko·en 모두 `route-start` 렌더), `/api/vergilius/ask`(ko, `openai`)를 2026-11-28 프로덕션에서 실호출해 확인했다.

심사 노트 판정: **갱신한다(`--review-notes`).** AI chat 절이 「동의 화면이 Google Gemini와 Perplexity를 밝힌다」여서 거짓이 된다(기본 수신처 OpenAI). 그 절에 OpenAI·기본값·설정 전환·재동의·나들이 「말로 묻기」를 적고, 백그라운드 절에 나들이(베타) 한 문장을 더했다. 정본은 `1.0-submission-draft.md` §9(ASC 2.8 실값과 같음을 대조한 뒤 고쳤다). 수집 데이터 유형은 바뀌지 않아 개인정보 라벨은 그대로다.

한국어 노트는 `tone-polish` 기준으로 다듬은 시안을 위원장이 TextEdit에서 두 번 고쳐 확정했다(2026-11-28). 모델은 회사 이름 수준으로 부르고 권유 문장은 존대, 한 항목 한 동작이다.

### ko

```
길동무 3.0입니다. 채팅이 더 간결하고 정확하게 답하도록 업그레이드되었고, 목적지를 설정하지 않고 걸으며 주변 정보를 탐색할 수 있는 ‘나들이’ 기능이 베타로 들어갔습니다.

새로운 기능
- 채팅 답변 기본 모델이 오픈AI 모델로 바뀌었습니다. 필요한 정보를 정확히 찾아 핵심만 간결하게 답합니다. 예전처럼 자세히 풀어 설명하는 답을 원하시면 설정에서 ‘채팅 답변 모델’을 기존 구글 모델로 선택해 주세요.
- 채팅에서 대화하다가 이동 경로가 확정되면 답변 아래에 안내 시작 버튼이 나타납니다. 누르면 도보, 자동차, 대중교통 안내시트가 바로 열립니다.
- 나들이(베타) 기능이 들어갔습니다. 목적지 없이 걸을 때 주변 가게, 건물, 교차로, 횡단보도를 알려 줍니다. 화면 왼쪽 위의 ‘나들이(베타) 시작’을 누르세요.
- 나들이 중에는 ‘말로 묻기’ 버튼을 누른 채 궁금한 것을 말하면 지금 주변 상황을 바탕으로 답합니다.
- 화면을 가로로 돌려 쓸 수 있습니다. 가로 화면에서는 검색, 길찾기, 채팅이 두 칸으로 나뉩니다.
- 실시간 안내시트에서 목적지 전화번호가 있는 장소의 경우 안내 화면 제목 줄에서 바로 전화를 걸 수 있습니다.
- 받아쓰기가 있는 화면에서 VoiceOver 두 손가락으로 두 번 탭하여 받아쓰기를 시작하고 끝낼 수 있습니다.
- 설정의 ‘탭 순서’에서 화면 하단에 표시되는 탭의 순서를 바꿀 수 있습니다.

개선
- ‘새로고침’ 버튼이 ‘길동무’ 메뉴 밖으로 나와 화면 오른쪽 위에 있습니다.
- 직접 지정한 위치는 4시간이 지나면 자동으로 해제됩니다. 길찾기 출발지에서 ‘현재 위치로 되돌리기’를 누르시면 바로 해제할 수도 있습니다.
- 지하철 안내에서 승차역을 이미 떠난 열차를 고르면 다른 열차를 따라가던 문제를 수정했습니다.
```

### en

```
Gildongmu 3.0. Chat has been upgraded to answer more concisely and accurately, and Stroll, which lets you explore what is around you as you walk without setting a destination, is now available in beta.

New
- Chat now uses an OpenAI model by default. It finds the information you need accurately and answers briefly with just the key points. If you prefer the previous, more detailed answers, choose the previous Google model in Settings under “Chat answer model”.
- When a route is settled during a chat, a button to start guidance appears below the answer. Press it to open the walking or transit guidance sheet right away.
- Stroll (beta) is here. As you walk without a destination, it tells you about nearby shops, buildings, intersections, and crosswalks. Press “Start stroll (beta)” at the top left of the screen.
- During a stroll, hold the “Ask by voice” button and say what you want to know. The answer is based on what is around you right now.
- You can now use the app in landscape. In landscape, Search, Directions, and Chat are split into two columns.
- In the live guidance sheet, if the destination has a phone number, you can call it right from the title row of the guidance screen.
- On screens with dictation, a VoiceOver two-finger double-tap starts and stops dictation.
- You can change the order of the tabs at the bottom of the screen in Settings under “Tab order”.

Improvements
- The “Refresh” button has moved out of the Gildongmu menu to the top right of the screen.
- A location you set yourself is now cleared automatically after 4 hours. You can also clear it right away by pressing “Back to current location” in the Directions starting point.
- Fixed an issue in subway guidance where choosing a train that had already left your boarding station made the app follow a different train.
```

## 2.8 (빌드 39)

기준은 2.7 아카이브 커밋 `49007a6a`(빌드 38)이며 이후 `ios/` 커밋 11건을 판정했다. 실험판에만 있던 여정(자동차 환승·정류장 갈아타기·지금 탄 열차)과 채팅 여정 카드가 정식판으로 졸업하고, 지하철 하차 출구 안내가 추가된다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 여정: 대중교통과 자동차 환승, 정류장 갈아타기(E70·E70-e·E77 입구) | `8727d05e`(`experimentalJourneyEnabled` 삭제) | ko만. 정식판 사용자에게는 이 버전이 처음이라 "새로운 기능". 여정 입구·조회는 ko 데이터 로케일 조건 |
| 여정 「지금 탄 열차」 출발(E71) | `8727d05e` | ko만. 같은 플래그 뒤에 있었다 |
| 채팅 여정 카드 [안내 시작]·[길찾기에서 열기](E70-b·b2) | `47793388`·`74fa25c2`·`013c9ab4`·`590dfc8a`·`8727d05e` | ko만. 서버 `chatCapabilities`가 ko만 통과시킨다 |
| 승차 중 하차 준비 줄(E84) | `6e7d5b05` | ko·en. `TransitTrackingSheet`(Release), 지하철 riding·boarding 국면, 로케일 가드 없음 |
| 말미 도보의 출구 문장·출구 대기·「출구로 나왔어요」(E84) | `6e7d5b05`·`43030cb6`·`ed37188a` | ko·en. `BeaconModel`·`BeaconTrackingSheet`(Release), 문자열 6로케일 |

제외 근거: `9b8c858e`는 서버·웹 변경이고 iOS 쪽은 Kit 디코딩뿐이다. `18213801`·`f1a6afc0`은 주석·문서다. 리뷰 반영 커밋은 같은 기능의 보정이라 별도 항목이 아니다.

새 서버 의존: 여정 조회 `/api/route/journey`를 2026-11-14 프로덕션에서 실호출해 `variants`·`legs` 응답을 확인했다(ko). 채팅 `capabilities:["journey"]`는 웹 채팅이 같은 프로덕션 경로를 이미 쓰고 있다. 하차 출구 안내는 새 라우트·새 응답 필드를 읽지 않는다.

심사 노트 판정: **승계한다(`--review-notes` 미사용).** 새 권한·새 데이터 유형·새 제3자 없음(자동차 경로 Tmap과 채팅 Gemini는 이미 신고된 통합이다).

한국어 노트는 `tone-polish` 기준(명확성과 중복)으로 다듬었고 위원장이 2026-11-14 대화창에서 확정했다.

### ko

```
새로운 기능
- 대중교통과 자동차를 함께 이용하는 경로를 찾을 수 있습니다. 길찾기에서 ‘경유지/자동차 환승 추가’를 눌러 갈아탈 역이나 정류장을 고르면, 전체 소요 시간과 예상 택시 요금을 알려 주고 타는 순서대로 안내합니다.
- 지하철을 탄 뒤에도 길찾기를 시작할 수 있습니다. 출발지 검색에서 ‘지하철역 검색’을 누르고 지금 있는 역과 열차 방면을 고르면, 타고 있는 열차를 기준으로 경로를 찾습니다.
- 채팅에서 대중교통과 자동차를 함께 이용하는 경로를 물으면 답변 아래에 경로 카드가 나타납니다. ‘안내 시작’을 누르면 바로 안내가 시작되고, ‘길찾기에서 열기’를 누르면 길찾기 화면에서 경로를 자세히 볼 수 있습니다.

개선
- 지하철을 타고 있는 동안 안내 화면에서 내릴 역, 빠른 하차 문, 나갈 출구 번호를 미리 확인할 수 있습니다.
- 지하철에서 내리면 몇 번 출구로 나가야 하는지 먼저 알려 줍니다. 목적지까지의 도보 안내는 역 밖으로 나온 뒤에 시작됩니다. 바로 시작되지 않으면 ‘출구로 나왔어요’ 버튼을 눌러 주세요.
```

### en

```
Improvements
- While riding the subway, the guidance screen now shows your stop, the best door for a quick exit, and the exit number in advance.
- When you get off the subway, the app first tells you which exit to take. Walking guidance to your destination starts once you are outside the station. If it does not start right away, press “I've left the station”.
```

## 2.7 (빌드 38)

기준은 2.6 아카이브 커밋 `b64ff2c3`(빌드 37)이며 이후 `ios/` 커밋 2건을 판정했다. 도보·자동차 안내 시트의 정보 줄이 화면의 빈 공간을 나눠 갖는다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 안내 시트 정보 띠: 남은 거리 1 : 지금 할 행동 2 : 다음 예고 1, 「안내 종료」 두 배 높이(E81) | `13b687c6`과 리뷰 반영 후속 1건 | ko·en. `BeaconTrackingSheet`(Release, 실험 게이트 밖). 도보 안내는 전 언어, 자동차 안내는 ko 전용이라 en 노트는 도보만 적는다 |

제외 근거: 리뷰 반영 후속 커밋은 같은 기능의 보정이라 별도 항목이 아니다. 대중교통·여정 시트의 종료 버튼은 종전 높이(`tall: false`)라 변화가 없다.

새 서버 의존 없음(앱이 새로 읽는 라우트·응답 필드 0), xcstrings 변경 없음.

심사 노트 판정: **승계한다(`--review-notes` 미사용).** 새 권한·새 데이터 유형·새 제3자 없음. 화면 배치만 바뀌었다.

한국어 노트는 `tone-polish` 짧은 안내문 기준으로 다듬었고 위원장이 2026-11-10 대화창에서 확정했다.

### ko

```
개선
- 도보·자동차 안내 화면에서 남은 거리, 지금 할 행동, 다음 안내를 화면에 크게 나눠 보여 줍니다. VoiceOver를 쓸 때는 화면 위쪽에서 남은 거리, 가운데에서 지금 할 행동, 아래쪽에서 다음 안내를 바로 찾을 수 있습니다.
- ‘안내 종료’ 버튼을 두 배로 키워 화면 맨 아래에서 쉽게 누를 수 있습니다.
```

### en

```
Improvements
- The walking guidance screen now shows the remaining distance, what to do now, and what comes next in large sections that fill the screen. With VoiceOver, you can find the remaining distance in the upper part of the screen, what to do now in the middle, and what comes next in the lower part.
- The “Stop guidance” button is now twice as tall, so it is easy to press at the bottom of the screen.
```

## 2.6 (빌드 37)

기준은 2.5 아카이브 커밋 `b37ec07b`(빌드 36)이며 이후 `ios/` 커밋 27건을 판정했다. 정식판에 잘못 내렸을 때의 경로 재탐색, 화면 잠금 중 대중교통 진행음, 자동차 경로의 정체 안내가 추가된다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 잘못 내렸을 때 「여기서 다시 길찾기」(E78) | `3988af49`·`a838a12b`·`4eb15c70`·`e2426cf5`·`d0d60ddf`·`b124e69f` | ko·en. 대중교통 안내 시트(Release), 게이트는 Kit `transitRecoveryOffered`(승차 중·도착 뒤·추적 불가 구간, 여정 단계 제외)뿐이고 로케일 가드 없음. 비한국어 거절 문장 `ios.transitGuide.recoveryNotSubway` 6로케일 |
| 화면 잠금 중 승차 중 진행음·단계음·도착음, 대기 중 다가옴 소리(E79) | `838e1502`·`99f89ca1`·`405bee28` | ko·en. Kit `transitToneAllowedInBackground`, 언어 무관 |
| 자동차 경로 결과의 막히는 구간 한 줄, 주행 중 새 정체 한 문장(E80 1단계) | `7286cb31`·`a7235a5c`·`c70cdf93` | ko만. 결과 줄은 `CarRouteRows`(Release), 새 정체 문장은 `BeaconModel.announceNewCarJam`이 정식 자동차 안내 전부에서 낸다(운전자 모드 전용 아님). 자동차 안내 자체가 `carGuideStartable`(ko 데이터 로케일 + Tmap)로 ko 전용이고, en 결과 화면은 영어 경로(NCP)라 `congestion: null` → 줄 없음(아래 실호출) |
| 서울버스 승차 중 「탑승 변경」이 정류장을 묻고 그 정류장 기준으로 다시 기다림(E76 후속 ⓔ) | `04969d1e`·`bb845a81` | ko·en. 새 서버 경로 `phase=lanes` 프로덕션 확인 |
| 지방버스 대기 목록에 같은 하차 정류장 노선 전부(E76 후속 ⓓ) | `04969d1e` | ko·en. `routeNos` 프로덕션 확인. 노선 교체는 서울버스만이라(`trackMode == .seoulBus` 가드) 노트는 "함께 보여 준다"까지만 쓴다 |
| 지하철 하차 지시 「다음 역 {하차역}에서 내리세요.」(A71) | `17a3d38f` | ko·en. 키 `transitGuide.subwayNextStop` 문구만 바뀜(6로케일, Swift 참조 `TransitGuideTextRenderer`), 첫 관측 잔여 ≤1도 백그라운드 음성 분류 |
| 경유역 목록의 「현재 위치」 표식을 줄 맨 앞으로 | `73eafd13` | ko·en. Kit `transitViaStopLine`, 안내 조망 정차역 행 포함 |

제외 근거:

- **E77 입구 검색 + 확인 질문**(`71b6fdc1`·`9242f0fa`·`444ce579`·`ccca8040`·`5310f81b`): 입구 버튼은 `journeyInputEnabled`(`AppConfig.experimentalJourneyEnabled` ∧ ko) 안에서만 `.transfer`를 연다. Release는 종전 `directions.addVia` → `.via`. 공유 표면 `DirectionsEndpointSearchView`의 `.via` 경로(정류장 검색 `searchesStops` 거짓, 장소 실패 판정)는 동작 불변이고, `swap()`의 역 칸 맞바꿈은 Release에서 늘 nil이라 무동작. 실험판 봉인.
- **E70-f 웹 자동차 환승 여정**(`48f91ad2`): iOS는 xcstrings·arg-order 재생성(추가만)뿐, Swift 변경 없음.
- **E76 후속 ⓕ 번호 없는 승차 문장**(`04969d1e`·`2e789419`): 근사 잠금에서 노선이 확정되지 않았을 때 번호 대신 「버스」로 말하는 교정. 기능이 늘지 않는 정직성 교정이라 적지 않는다. `transitGuide.approxNote` 문구 변경(「근사 추적: 같은 노선의 접근 차량 기준.」 → 「가장 가까운 버스 기준 추정입니다.」)도 같은 묶음.
- **경유역 펼침 개수**(`85613468`): 「경유역 N개」가 하나 많던 것을 이동 역 수로 교정. 체감 기능 변화 없음.
- **E80 재조회 주기 10분·6회 → 6분·10회**: 새 정체 문장의 전제일 뿐 사용자가 따로 알아차리는 변화가 아님(예상 시간 오래됨 표기 문턱도 함께 이동).
- `e349e91c`(주석)·`f994ba05`(리팩터, 동작 동일), 테스트·문서·생성물은 별도 항목으로 적지 않는다.

xcstrings 값 변경 전수(앱 + Kit, `b37ec07b`..HEAD): 추가 112·7, 삭제 0, 값 변경 2(`transitGuide.subwayNextStop`, `transitGuide.approxNote`). 둘 다 위에 판정함.

프로덕션 실호출(2026-11-07 13:00 KST, `https://gildongmu.dodoplanet.space`, ODsay 호출 0회):

- E80 `/api/route/car?origin=37.5547,126.9707&dest=37.5133,127.1001&traffic=1`(서울역 → 잠실역)
  - ko: 200, `provider: "tmap"`, `congestion.jams` 3건(세종대로 1,271m·올림픽대로 1,162m·올림픽대로 2,899m, `road`·`startMeters`·`lengthMeters`·`start`·`end` 모두 있음, Kit `CarJam` 디코딩 형태와 일치). `includeGeometry=1`(안내 조회 형태)도 `tmap`·3건.
  - **en: 200이지만 `congestion: null`, `provider` 필드 없음(NCP 경로). 영어 화면에는 정체 정보가 오지 않는다 → E80은 en 노트에서 뺀다.** (en은 자동차 안내 시작도 불가라 새 정체 문장도 없음)
- E76 ⓔ `/api/transit/track?mode=seoulBus&phase=lanes&arsId=13045&boardId=112000430&alightId=100000384&routeId=100100047`(실호출 게이트 표본: 271번, 충정로역 → 광화문역)
  - ko·en 모두 200 `status: ok`, `routes` 6개(6002·160·260·270·273·721), `checked: 22`, `unverified: 0`. 게이트가 요구하는 160·260 포함, 지금 노선 271 미포함. en은 항목마다 `lineNameEn` 실림.
- E76 ⓓ `/api/transit/track?mode=tagoBus&phase=track&cityCode=25&nodeId=DJB8003054&routeNos=…`(대전역/역전시장, `phase=resolve`로 해석)
  - ko·en 모두 200 `status: ok`, 항목에 `route`("102") 실림, en은 `messageEn` 포함. 표본 시각에 집합 안 노선의 도착은 1건(`rawCount: 4`)이라 "여러 노선이 한 목록"은 이 호출로는 1건만 관측. 필드 계약은 확인.
- E78은 새 서버 의존이 없다(재조회는 기존 `fetchTransitCandidates` → `/api/route/transit`, 역 검색은 기존 `/api/places`). ODsay 과금 회피로 호출하지 않음.

심사 노트 판정: **승계한다(`--review-notes` 미사용).** 새 권한·새 데이터 유형·새 제3자 없음(E80 정체는 기존 Tmap·카카오 호출에 옵트인, E76은 기존 TOPIS·TAGO, E78의 새 측위는 기존 사용 중 위치). §9 백그라운드 절("Direction, distance, and off-route events are conveyed as audio cues and spoken announcements … background audio allows the cues to play", "during transit guidance it also keeps checking bus and train arrivals while the screen is off")은 E79로 거짓이 되지 않고 오히려 더 넓게 참이 된다. E80 새 정체 문장의 백그라운드 발화도 "spoken announcements" 범위다. "driving guidance is Korean only"도 그대로 참.

E76 후속 문안은 2026-11-07 위원장 확정본 그대로다. 한국어 노트는 `tone-polish` 짧은 안내문 기준(`internal_notice` 검사 7/7 통과)으로 다듬었고 위원장이 대화창에서 확정했다. 라벨 인용 부호는 2.4 선례(ko ‘ ’, en “ ”)를 따른다.

### ko

```
새로운 기능
- 대중교통 안내 중 잘못 내렸으면 ‘여기서 다시 길찾기’를 누르세요. 지금 있는 곳에서 목적지까지 경로를 다시 찾아 바로 안내합니다. 지하철에서는 지금 있는 역을 고르고, 목록에 없으면 ‘목록에 없는 역 찾기’로 검색합니다. 갈 수 있는 대중교통 경로가 없으면 ‘목적지까지 걸어가기’로 도보 안내를 시작합니다.
- 대중교통 안내 중 화면을 잠가도 효과음이 납니다. 탑승 중에는 정거장이 가까워지는 소리, 남은 정거장 소리, 도착 소리가 나고, 고른 차량을 기다리는 동안에는 차량이 다가오는 소리가 납니다.
- 자동차 경로 결과에서 막히는 구간의 위치와 길이를 알려 줍니다. 막히는 구간이 없을 때도 알려 줍니다.
- 자동차 안내 중 앞으로 지날 길에 정체가 새로 생기면 거리와 길이를 한 번 알려 줍니다.

개선
- 지하철 탑승 중 내릴 역 한 정거장 전에 ‘다음 역 ○○에서 내리세요.’라고 안내합니다.
- 서울버스 탑승 중 ‘탑승 변경’을 누르면 지금 있는 정류장을 묻고, 그 정류장에서 하차 정류장으로 가는 버스의 도착 정보를 다시 보여 줍니다.
- 서울 밖 지역 버스 안내의 대기 목록에 같은 하차 정류장으로 가는 노선의 도착 정보를 모두 보여 줍니다.
- 경유역 목록에서 지금 있는 역은 ‘현재 위치’를 역 이름보다 먼저 읽어 줍니다.
```

### en

```
New
- If you get off at the wrong stop during transit guidance, tap “Find a route from here” to find a new route to your destination from where you are. On the subway, choose the station you're at, or tap “Find a station not listed” to search for it. If no transit route is available, “Walk to destination” starts walking guidance.
- During transit guidance, sounds now play even with the screen locked: stops getting closer, stops-remaining cues, and arrival while you ride, plus the approaching sound while you wait for the vehicle you chose.

Improvements
- On the subway, one stop before yours you now hear “Get off at the next stop” with the station name.
- When riding a Seoul bus, “Change boarding” now asks which bus stop you're at, then shows arrivals there for routes to your stop and guides you from that stop.
- In bus guidance outside Seoul, the waiting list now shows arrivals for every route that goes to your stop.
- In the list of stops along your ride, the current position now comes first on its line.
```

## 2.5 (빌드 36)

기준은 2.4 아카이브 커밋 `08dc9950`(빌드 35)이며 이후 `ios/` 커밋 1건을 판정했다.

| 기능 | 커밋 | 노트 |
|---|---|---|
| 같은 승차·하차 정류소를 잇는 버스 노선 표시와 서울버스 도착 목록의 노선 선택(E76) | `08531513` | ko·en. Release 브리핑·대기 목록에서 사용 |

서버 변경 자체와 테스트·생성물은 별도 항목에서 제외한다. 프로덕션의 한국어·영어 경로 응답에서 `lanes`와 영문 노선 번호를 확인했다. 한국어 노트는 `tone-polish`의 짧은 안내문 기준으로 검토하고 문구를 유지했다. 심사 노트는 승계한다(`--review-notes` 미사용). 새 권한·데이터 유형·제3자는 없다.

### ko

```
- 같은 정류소에서 같은 하차 정류소로 가는 버스 노선을 경로 안내에 함께 표시합니다.
- 서울버스 안내에서 여러 노선의 도착 정보를 한 목록으로 확인하고, 탈 버스를 고를 수 있습니다. 버스를 고르면 해당 노선으로 승차와 하차를 안내합니다.
```

### en

```
- Route directions now show bus routes that share the same boarding and alighting stops.
- In Seoul bus guidance, view arrivals for these routes in one list and choose your bus. Boarding and alighting guidance then follows the route you selected.
```

## 2.4 (빌드 35)

기준은 2.3 아카이브 커밋 `4649c02e`(빌드 34)이며 이후 `ios/` 커밋 17건을 판정했다. 정식판에 안내 제목 행의 밀기 동작과 경로 새로고침, 현재 위치 주변을 함께 보는 화면이 추가된다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 안내 제목 행 밀기 동작 정식판 승격(E74), 경로 새로고침과 「지금 여기는 어디?」(E75) | `c94ef916`·`e4f17c6e` | ko·en. 자동차 안내와 경유지 동작은 ko만 |
| 받아쓰기·설정·안내 등의 한국어 문구 정돈 | `d6832e78` | ko만. Swift에서 사용하는 정식판 문구 |

제외 근거:

- E70-e 버스 정류장 지정과 E71 지금 탄 열차 출발은 `AppConfig.experimentalJourneyEnabled`와 한국어 게이트 뒤에 있다. 새 여정 API 매개변수·모델도 이 진입점에서만 사용한다.
- `fde47dd2`의 Kit 거리 표기 변경은 주석뿐이다. 문서·테스트·실험판 후속 보정은 별도 항목으로 적지 않는다.

심사 노트는 승계한다(`--review-notes` 미사용). 기존 위치 조회를 안내 중에도 제공하는 변경이며 새 권한·데이터 유형·제3자는 없다. 「지금 여기는 어디?」는 기존 `/api/surroundings/scene` 응답을 재사용하며 언어별 요청 매개변수는 없다.

### ko

```
새로운 기능
- 도보·자동차·대중교통 안내 화면에서 제목 줄을 밀면 목적지를 바꾸거나 장소 상세를 볼 수 있습니다. 도보·자동차 안내에서는 경유지를 추가하거나 바꾸고 지울 수도 있습니다. VoiceOver에서는 제목 줄에서 위아래로 쓸어 동작을 선택하세요.
- 도보·자동차 안내 화면의 제목 옆에 ‘경로 새로고침’ 버튼을 추가했습니다. 안내 중 지금 위치에서 목적지까지 경로를 다시 찾을 수 있습니다.
- 도보·자동차 안내의 ‘진행 상황’과 ‘주변 확인’을 ‘지금 여기는 어디?’로 합쳤습니다. 얼마나 왔는지 확인하고, 지금 있는 곳의 주소와 주변 장소도 함께 살펴볼 수 있습니다.

개선
- 받아쓰기 사용법과 설정 설명, 안내 문구를 더 자연스럽고 이해하기 쉬운 한국어로 다듬었습니다.
```

### en

```
New
- Swipe the title row during walking or transit guidance to change your destination or view its details. With VoiceOver, swipe up or down on the title row to choose an action.
- A Refresh Route button next to the title in walking guidance lets you find a route to your destination from where you are now.
- Walking guidance now brings progress and nearby information together under “Where am I now?”. Check your progress, then explore the address and places around your current location in the same view.
```

## 2.3 (빌드 34)

기준은 2.2 아카이브 커밋 `bfa494eb`(빌드 33, 2026-10-17 제출, 2026-10-18 `READY_FOR_SALE` 확인)이며 그 이후 `ios/` 커밋 17건(13차 소화)을 판정했다. Release 바이너리에 도달하면서 iOS 사용자가 알아차리는 것만 담는다. 2.3인 이유: 대중교통 환승 도보 안내·버스 하차 정류장 기기 위치 도착 알림이 새로 들어오고, 경로 이탈 재조회·먼 시작점 안내·이탈 중 도착 창·서울버스 하차 안내 문장이 바뀐다. 서버 도보 안내 기하 응답(`includeGeometry=1`, ko)의 카카오 첫 점 30m 밖 Tmap 재시도와 `originGapM`도 이 버전의 앱 시작점 고지와 짝으로 동작한다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| **대중교통 환승 도보 안내**(E73) — 환승 시 직선 30m 이상·도보 1분 이상 구간에서 「다음 구간」을 누르면 다음 승차 지점까지 도보 안내 후 그 구간 승차 대기부터 대중교통 안내 재개 | `4a04c0ac`·`0fc008a0`·`2cc7c052`·`1016f879`·`e4802e57`(E73 분) | ko·en |
| **버스 하차 정류장 기기 위치 도착 알림 + 다음 정류장 이름 안내**(A69) — 승차 중 기기 위치로 하차 정류장 50m 안에 들면 「{stop} 도착. 내리세요.」 한 마디, 서울버스 하차 정류장 "곧 도착" 문장을 「다음 정류장 {stop}에서 내리세요.」로 교체 | `06ad463b`·`e5cadca7`·`4fcb0331`·`a666656c` | ko·en. 기기 위치 도착 알림은 새로운 기능, "곧 도착" 문장 교체는 오류 수정 |
| **경로 이탈 `far` 재조회·먼 시작점 거부 및 고지·이탈 중 도착 창**(A70) — 다른 길로 다가가도 원래 경로에서 도보 100m·자동차 400m 이상 60초면 자동 재조회, 자동 재조회 첫 점이 도보 30m·자동차 150m 밖이면 채택 거부와 실패 통지, 시작·직접 재조회·경로 전환 시 시작점이 멀면 8방위·거리 고지, 도보 이탈 중 목적지 간략 창 안 5초면 최종 접근 진입(정확도 50m 상한 포함) | `7e26a842`·`25946e44`·`99a14852`·`08f3af2b`·`53575d6a` | ko·en(자동차 갈래와 서버 도보 출발점 재시도는 ko만) |

제외 근거:

- **안내 시트 제목 행 밀기 동작 + 「현재 경로와 다른 길로 가기」**(E74 `80d685ec`·`6c2bebee`·`03d002b6`·`1016f879`·`e4802e57`의 E74 분): `experimentalGuideTitleActionsEnabled` 뒤라 정식판 도달 0.
- **길찾기 입력 경유지·자동차 환승 메뉴와 여정 자동차 문장**(E70-d `f2cd0d08`·`89da25b2`): `DirectionsTabView.journeyInputEnabled`(`experimentalJourneyEnabled`) 뒤. Release에서는 기존 `경유지 추가` 버튼이 그대로 노출됨을 소스로 확인.
- **동작 변경 0**: 문서·감사 커밋(`90276226`·`5569db43`·`afe768c4`·`1ed86824`).

심사 노트는 **승계한다**(`--review-notes` 미사용): 새 권한·새 데이터 유형·새 제3자가 없고, §9의 버스 승차 중 기기 위치 설명(`while riding a bus it uses the device position to show which stop the bus is passing`)과도 일치하며 어느 문장도 이번 변경으로 거짓이 되지 않는다. 개인정보 3자 일치에 닿는 변경도 없다.

### ko

```
새로운 기능
- 대중교통 안내에서 갈아타려고 걸어야 할 때 다음 구간을 누르면, 다음 타는 곳까지 도보 안내를 해 드리고 도착하면 대중교통 안내를 이어 갑니다.
- 버스를 타고 가는 동안 위치 권한이 켜져 있으면, 내릴 정류장에 들어서는 순간 도착했다고 한 번 더 알려 드립니다.

개선
- 길을 벗어난 뒤 다른 길로 가더라도 원래 경로에서 멀리 떨어진 상태가 1분 동안 이어지면 지금 위치에서 새 경로를 찾습니다.
- 자동으로 찾은 새 경로의 시작점이 지금 계신 곳에서 너무 멀면 그대로 바꾸지 않고 알려 드립니다. 안내를 시작하거나 경로를 직접 다시 찾았을 때 시작점이 멀면 어느 쪽으로 얼마나 떨어져 있는지 먼저 알려 드립니다.
- 도보 안내 중 경로를 벗어난 상태여도 목적지 가까이에 이르면 목적지 근처라고 알리고 도착 안내로 이어 갑니다.

오류 수정
- 서울버스에서 내릴 정류장이 가까워졌을 때 직전 정류장에 서 있는데도 이번 정류장에서 내리라고 들리던 문제를 고쳐, 다음 정류장 이름과 함께 안내합니다.
```

### en

```
New
- During transit guidance, when you need to walk to a transfer stop, tapping Next Leg now guides you on foot to the next boarding stop and resumes transit guidance when you arrive.
- While riding a bus with location access enabled, the app now announces once more as you reach your stop to get off.

Improvements
- If you take a different street after leaving the route and stay far from the original route for a minute, the app now finds a new route from your current location.
- If a new route found automatically starts too far from where you are, the app does not switch to it and lets you know. When you start guidance or re-query a route yourself and its starting point is far away, the app first tells you the direction and distance to the start.
- During walking guidance, if you get close to your destination even while off route, the app now announces that you are near your destination and continues with arrival guidance.

Fixes
- Fixed an issue on Seoul buses where the approaching-stop announcement could sound like you should get off while the bus was still at the previous stop. It now names the next stop clearly.
```

## 2.2 (빌드 33)

기준은 2.1 아카이브 커밋 `49c47afb`(빌드 32, 2026-10-04 제출, 2026-10-05 `READY_FOR_SALE` 확인)이며 그 이후 `ios/` 커밋 42건(10차·11차·12차 소화)을 판정했다. Release 바이너리에 도달하면서 iOS 사용자가 알아차리는 것만 담는다. 2.2인 이유: 목록 밀기 버튼·이름 링크·고정 항목 순서 바꾸기·자동차 경유지 예고가 새로 들어온다. 이 버전부터 앱이 서버 옵트인 `/api/nearby/overview?places=1`·`/api/station/subway-arrival/nearby?coords=1`을 읽는다(2026-10-17 프로덕션 실호출로 ko·en 두 값 확인).

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| **목록 밀기 버튼**(E72) — 장소 목록 행의 오른쪽 전화·길찾기, 왼쪽 주소 복사·물어보기, VoiceOver 동작 순서, 목록 행 딥링크 제거. 역·정류소 제목 동작(E65가 로터로 넣고 E72가 밀기로) | `1ce4cb42`·`8b9c3958`·`dd041d10`·`410c4710` · `a37bced8`·`434d4378`·`8f723092`·`791879c2` | ko·en. 역·정류소 제목 줄과 딥링크 문장은 위원장 문안 확정에서 뺐다(요약+예시) |
| **이름 링크**(E72·E65) — 한눈에 보기·브리핑 지하철 줄·대중교통 안내 상태 문장·채팅 산문의 장소·역 이름, 경유역 전화 밀기 | `1ce4cb42`·`a260359b`·`8b9c3958` | ko·en |
| **고정 항목 순서 바꾸기**(E67) | `b4e3aefa`·`6757624c` | ko·en |
| **자동차 경유지 접근 예고**(N4) | `19c86b06`·`4deb2bbe`·`0c6cdade` | **ko만**(자동차 안내 ko 게이트, Release 시작 버튼이 `waypoint`를 넘긴다) |
| 길찾기 섹션 순서 빠른 쪽 위(E64) | `eb096906` | ko·en |
| 상세 복귀 재조회 생략(A64·A66) | `05d089a9`·`b886d5fa` | ko·en |
| 이탈 재조회 버튼 노출 조건과 자동 실패 문장(E69) | `8a6cc8af`·`d4b1306c` | ko·en |
| 승차 전 도보 시작 실패 통지(A67) | `7eb4ac9b`·`67674769`·`46e8dcc1` | ko·en. 오류 수정 |
| [정확한 위치 허용]이 대중교통까지 잇고 탄 뒤 거둠(A68) | `f7a97675`·`5e0478d6`·`4343d5bb`·`41128a3c` | ko·en. 오류 수정 |
| 언어 변경 시 프리필 재조회(A61) | `66e6c92b` | ko·en. 오류 수정 |

제외 근거:

- **여정**(E70 `b7129d30`·`47d22016`·`6d8a44a9`·`af86c5d2`·`b09c8a6f`·`b49652c9`·`fe9c5fa2`·`ba240f29`·`28b34445`·`b523dcda`의 여정 분): `experimentalJourneyEnabled` 뒤. 공유 표면 `DirectionsTabView`의 여정 진입·결과·최근 경로 여정 문장이 전부 그 플래그로 가드됨을 소스로 확인. **탭 순서**(E66 `3ff1ef84`): `experimentalTabOrderEnabled` 뒤.
- **출처 이름 표기**(A60 `0da39c7d`, E58 ⑦ `ebab1ae0`): 표기 보강이라 기능이 늘지 않는다(2.1의 `7c824663` 선례).
- **건너는 길 이름 졸업의 앱 정리**(`b2fcb281`): 문장은 서버 판본 2라 2.1에 이미 닿았고 앱은 플래그 삭제뿐이다.
- **동작 변경 0**: 문서·테스트 커밋(`f249f96f` 등).

심사 노트는 **승계한다**(`--review-notes` 미사용): 새 권한·새 데이터 유형·새 제3자가 없고(전화 걸기는 기존 E45 창구), §9 어느 문장도 이번 변경으로 거짓이 되지 않는다. 개인정보 3자 일치에 닿는 변경도 없다.

### ko

```
새로운 기능
- 각종 목록에서 스와이프 동작을 정리했습니다. 예를 들어, 검색 결과와 내 주변의 장소 목록에서 행을 밀면 버튼이 나옵니다. 오른쪽으로 밀면 전화 걸기와 여기까지 길찾기, 왼쪽으로 밀면 주소 복사와 물어보기입니다. VoiceOver에서는 위아래 쓸기를 통해 동작을 선택할 수 있습니다.
- 둘러보기의 한눈에 보기, 경로 설명의 지하철 구간, 대중교통 안내 화면의 상태 문장, AI 채팅 답변에 나온 장소와 역 이름을 누르면 상세 화면이 열립니다. VoiceOver에서는 그 줄에서 위아래 쓸기로 선택할 수 있습니다.
- 고정해 둔 최근 검색어와 경로, 장소의 순서를 바꿀 수 있습니다. VoiceOver에서는 위아래 쓸기로 맨 위로, 위로, 아래로를 고를 수 있습니다.
- 자동차 안내가 경유지 도착 1분쯤 전에 남은 거리를 한 번 알려 드립니다.

개선
- 길찾기 결과에서 도보와 대중교통 중 더 빠른 경로가 맨 위에 나옵니다.
- 내 주변 목록에서 장소 상세를 보고 돌아오면 다시 불러오지 않고 보던 위치에서 이어 볼 수 있습니다.
- 길을 벗어났을 때 경로 다시 조회 버튼이 꼭 필요할 때만 나오도록 정리했습니다. 새 경로를 자동으로 찾지 못하면 그 사실도 알려 드립니다.

오류 수정
- 대중교통 안내에서 승차역까지 걷는 구간을 안내하지 못할 때 안내 음성이 중간에 끊기던 문제를 고쳤습니다.
- 정확한 위치가 꺼져 승차역까지 걷는 구간 안내가 멈췄을 때 정확한 위치 허용을 누르면, 걷기 안내를 다시 시작하고 대중교통 안내까지 이어 갑니다.
- 언어를 바꾸면 여기까지 길찾기로 찾은 경로를 한 번 더 조회하던 문제를 고쳤습니다.
```

### en

```
New
- Swipe actions in lists have been reorganized. For example, swipe a row in search results or a Nearby place list to see buttons: swipe right for Call and Directions to here, and swipe left for Copy address and Ask about. With VoiceOver, swipe up or down to choose an action.
- Tap a place or station name in At a glance in Look around, in subway segments of route descriptions, in the status line on the transit guidance screen, or in AI chat answers to open its details. With VoiceOver, swipe up or down on that line to choose it.
- You can reorder pinned recent searches, routes, and places. With VoiceOver, swipe up or down to choose Move to top, Move up, or Move down.

Improvements
- In Directions results, the faster route, walking or transit, now appears at the top.
- When you return from place details to a Nearby list, the list is not reloaded and you can continue where you left off.
- When you stray from the route, the Re-query route button now appears only when it is really needed. If no new route can be found automatically, the app tells you.

Fixes
- Fixed an issue where spoken guidance was cut off when walking guidance to the transit boarding stop could not start.
- If walking guidance to the boarding stop stopped because precise location was off, tapping Allow Precise Location now restarts the walk and continues into transit guidance.
- Fixed an issue where changing the language queried a route found with Directions to here again.
```

## 2.1 (빌드 32)

기준은 2.0 아카이브 커밋 `5d57aad0`(빌드 30, 2026-10-01 제출, 2026-10-02 `READY_FOR_SALE` 확인)이며 그 이후 `ios/` 커밋 37건(8차·9차 소화)을 판정했다. Release 바이너리에 도달하면서 iOS 사용자가 알아차리는 것만 담는다. 빌드 31은 2026-10-04 업로드·초안 연결까지 했다가 위원장 문안 확정(첫 총평 문장 삭제)과 A59(설정 "백그라운드 음성 안내" 설명에서 정식판에 없는 나들이 구절 제거, 노트 대상 아님)를 싣기 위해 제출 없이 빌드 32로 교체했다. 2.1인 이유: 도보 횡단·이탈 안내와 자동차 짧은 안내의 동작이 여럿 바뀐다. 이 버전부터 앱이 서버 도보 판본 2(`wording=2`)와 자동차 기하 응답의 `at`·`toward`를 읽는다(2026-10-04 프로덕션 실호출로 두 값 확인: 카카오 도보 1건·Tmap 자동차 1건).

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| **횡단보도 안내 재설계**(E62) — 건널 방향을 시계 방향으로, 횡단 중·정지 중 침묵, 횡단 중 남은 거리 행, 임박 문장의 방향 | `0f712102`·`52c9fd32`·`d7e119e9`·`fbdf9f17`·`b4560254`·`203917da`·`1ebcb462` | 침묵·남은 거리 행은 ko·en, **시계 방향 횡단 문장은 ko만**(en은 Tmap 단독 경로라 판본 2를 타지 않는다, 2026-10-04 프로덕션 en 실호출 1건으로 `crossingClock` 부재 확인). 건너는 길 이름(`crossingRoad=1`)은 `experimentalCrossingRoadEnabled` 뒤라 제외 |
| **이탈 방향 안내**(E63) — 벗어난 쪽과 돌아갈 시계 방향, 계속 멀어지거나 나란히 걸을 때만 자동 재조회, 새 경로 첫 안내의 방향 | `068ff943`·`db9daefa`·`a12417d9`·`07b1723f`·`0d5b849a`(A57·A58은 같은 기능의 보정) | ko·en. 자동차 갈래는 ko만(자동차 안내 ko 게이트) |
| **자동차 짧은 안내에 지점과 방면**(E61) | `36ab25be`·`c2af4f79` | **ko만**. 운전자 모드는 실험판 |
| **도보 예고 머리말·예고 뒤 침묵**(4b07e759, E62 문안) · **시작 문장은 첫 안내 먼저**(E61·E62) | `4b07e759`·`2e070794`·`36ab25be`·`d7e119e9` | 머리말·침묵은 ko·en, 시작 문장은 ko·en(자동차는 ko) |
| 자동차 GPS 끊김 자동 종료 15분(E51 후속 ④) | `7086c1d7` | ko만 |
| 설정 화면 주제 묶음 다섯(E59) | `12075edd` | ko·en |
| 검색 결과 로터 "여기까지 길찾기" 순서(E60) | `1f5b86d8` | ko·en |
| 승차 전 도보를 직접 끝낼 때 두 문장·권한 철회 사유(A54) | `032ae94d`·`c6e76815`·`4b7a01af`·`70a21cf1`·`5767cb97` | ko·en. 오류 수정 |
| en 안내 통지의 목적지가 한글로 나오던 것(A53 iOS·A55) | `32886653`·`d813c724`·`6f3883d1` | **en 등 비-ko만**. 오류 수정 |

제외 근거:

- **나들이**(E58 ①②③④⑤⑥ `254d014d`·`5e496cbf`·`da67b111`·`bef8f4d4`·`63699281`·`113b1941`의 `OutingOverviewAdapter`): `experimentalOutingEnabled` 뒤라 정식판 도달 0. **건너는 길 이름**: `experimentalCrossingRoadEnabled` 뒤(산출물 게이트로 확인).
- **출처 라벨 "서울특별시 공공데이터"**(`7c824663`): 설정 정보 출처·채팅 출처 문구의 표기 보강이라 기능이 늘지 않는다.
- **동작 변경 0**: `1e09013c`(호출 0 삭제)·`887ab6da`(Kit 테스트)·`d2366540`(문서)·`2e070794`의 주석 분.

심사 노트는 **갱신한다**(`--review-notes`): 2.0이 붙인 `(new in 2.0: …)` 꼬리를 뗀다(승계되는 순간 거짓). 새 권한·새 데이터 유형·새 제3자는 없다. ASC 실값(2.0)을 읽어 §9와 같음을 확인했다(2026-10-04).

### ko

```
새로운 기능
- 도보 안내가 횡단보도를 건널 방향을 시계 방향으로 알려 드립니다. "9시 방향으로 도세요. 그 후 횡단보도를 건너세요"처럼 말하고, 횡단보도를 건너는 동안과 신호를 기다리며 멈춰 있는 동안에는 조용히 기다립니다. 건너는 중에는 안내 화면에 횡단보도 끝까지 남은 거리를 보여 드립니다.
- 길을 벗어나면 곧바로 새 경로로 바꾸지 않고, 어느 쪽으로 벗어났는지와 몇 시 방향으로 돌아가면 되는지 먼저 알려 드립니다. 계속 멀어지거나 나란한 길을 한동안 걸으면 그때 새 경로로 안내하고, 새 경로의 첫 안내에서 어느 쪽으로 돌아야 하는지도 말씀드립니다.
- 자동차 안내가 "잠시 후 회현 사거리에서 남산3호터널 방면으로 우회전하세요"처럼 어디서, 어느 방면으로 도는지 알려 드립니다.

개선
- 도보 안내의 예고가 "앞으로 약 30m 가다가"처럼 남은 거리로 시작하고, 예고한 뒤에는 그 지점에 닿을 때까지 같은 말을 되풀이하지 않습니다.
- 도보와 자동차 안내를 시작할 때 첫 안내를 먼저 말하고, 안내 개수와 전체 거리는 그 뒤에 말합니다.
- 자동차 안내는 긴 터널이나 지하도로에서 위치 신호가 끊겨도 15분까지 기다린 뒤에 끝납니다.
- 설정 화면을 일반, 음성, 길 안내, AI 채팅, 앱 정보 다섯 묶음으로 정리했습니다. 설정 하나가 한 줄로 읽힙니다.
- 검색 결과에서 VoiceOver 로터를 돌리면 여기까지 길찾기가 주소 복사 바로 다음에 나옵니다.

오류 수정
- 대중교통 승차역까지 걷는 안내를 직접 끝내면 "거리 추적을 종료했습니다. 대중교통 안내는 시작하지 않았습니다."처럼 두 문장으로 알려 드리고, 위치 권한이 꺼져서 끝났을 때는 그 이유를 말씀드립니다.
```

### en

```
New
- Walking guidance now stays quiet while you cross a crosswalk and while you stand waiting for the signal. While you cross, the guidance screen shows the distance left to the end of the crosswalk.
- When you stray from the route, the app no longer switches to a new route right away. It first tells you which side you went off and which clock direction leads back. If you keep going farther or walk along a parallel street for a while, it switches to a new route and tells you which way to turn first.

Improvements
- Walking announcements now start with the distance left, such as "In about 30m," and are not repeated until you reach that point.
- When walking guidance starts, the first instruction is spoken first, followed by the number of instructions and the total distance.
- Settings is organized into five groups: General, Voice, Guidance, AI Chat, and About. Each setting reads as a single line.
- In search results, the VoiceOver rotor now lists Directions to here right after Copy address.

Fixes
- Ending the walk to a transit boarding stop yourself is now announced in two clear sentences, and if guidance ended because location permission was turned off, the app tells you why.
- Destination names in guidance announcements now use the English spelling instead of Korean.
```

## 2.0 (빌드 30)

기준은 1.19 아카이브 커밋 `5104808d`(빌드 28, 2026-09-29 제출, 2026-10-01 `READY_FOR_SALE` 확인)이며 그 이후 `ios/` 커밋 30건 + 이번 졸업 커밋을 판정했다. 빌드 29는 2026-10-01 19:15 제출 뒤 공지 문안이 최종본이 아니어서 19:40 심사 취소(미출시) — 최종 문안을 넣은 빌드 30으로 같은 버전을 재제출한다. Release 바이너리에 도달하면서 iOS 사용자에게 보이는 것만 담는다. 2.0인 이유: 실험판에만 있던 대중교통·자동차 실시간 안내가 정식판에 처음 실린다(spec `docs/superpowers/specs/2026-10-01-release-2.0-graduation-design.md`).

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| **대중교통 실시간 안내**(G3 졸업) — 대중교통 경로마다 안내 시작 버튼, 탈 차량 선택·탑승 대기·승차 중 남은 정거장·하차 안내·승차 전 도보와 하차 뒤 도보 인계, 진행 상황 조망, 화면이 꺼져도 도착 정보 확인 | 졸업 커밋(`experimentalGuidanceEnabled` 삭제) + 1.19 이후 대중교통 계층 `130ef6b0`·`3148b06b`·`57f61e49`·`bc572295`·`6fefd940` | ko·en 6로케일(en 게이트는 2026-09-01 해제). 정식판 사용자에게는 이 버전이 처음이다 |
| **자동차 실시간 안내**(G3 졸업) — 자동차 경로에 안내 시작 버튼, 교차로 앞 예고·임박 명령, 현재 도로 이름 줄(E56), 이탈 재조회, 도착 뒤 도보 인계. 동승자 모드(화면 낭독)만 — 운전자 모드(스피커) 피커는 `#if DEBUG \|\| EXPERIMENTAL`에 남아 정식판은 동승자 고정(위원장 판정 2026-10-01) | 졸업 커밋 + `3293fba3`·`d53a9f6f` | **ko만**(`carGuideStartable`의 `dataLocale == "ko"` 게이트). en 노트 제외 |
| **백그라운드 음성 안내 설정**(E53 졸업) — 화면이 꺼지거나 다른 앱을 쓰는 동안 회전·이탈·도착 안내를 기기 음성으로, 기본 켬 | 졸업 커밋 + `3c882995`·`21f4d9e8`·`5e492319`·`b0d7101e`·`ce692fd7`·`48b848dd` | ko·en 6로케일. 도달면 `SettingsView` 행 + `GuideSpeechOutput` |
| **2.0 공지** — 앱을 열면 한 번 뜨는 공지(홍보 톤, 끊김 없는 전 구간 안내가 핵심 문장 — 위원장 2026-10-01), 확인을 누르면 다시 뜨지 않음 | 졸업 커밋(`ReleaseNoticeSheet`) | ko·en 6로케일. 노트에는 적지 않는다(앱을 열면 보인다) |
| **안내 화면 첫 초점**(E57) — 안내 화면이 열리거나 잠금 해제로 돌아오면 VoiceOver 초점이 남은 거리 행에 앉는다 | `610439bf`·`6b5886b3`·`10327cad`·`b0d7101e` | ko·en. 도달면 `BeaconTrackingSheet`(도보)는 정식판 |
| **정지 소리 폐지**(E55) — 멈춰 섰을 때 나던 짧은 소리를 없앴다 | `e0701df0`·`83592523` | ko·en. 도달면 도보 안내 재생기 |
| **도보 경로 줄 세 가지**(E52) — 최단·큰길·계단 회피, 같은 길이면 접고, 조회가 실패한 줄은 끝에 한 문장 | `3c34b5a1`·`23267e8d`·`ca5fc5d4` | **ko만**(카카오 세 모드). en은 추천·최단 그대로 |
| **브리핑 단계 번호 삭제** — 도보 브리핑·안내 화면 진행 목록의 `1.`·`2.` 번호를 뗐다 | `2c98cd0a`·`2edae689` | ko·en |
| 설정에서 언어를 바꾸면 열린 설정의 선택지도 새 언어로(A51) | `1ac59f90`·`41bd5223` | ko·en. 오류 수정 |
| en 대중교통 브리핑 마지막 도보 줄의 목적지가 한국어로 나오던 문제(A52) | `86d4563c` | **en 등 비-ko만**. 오류 수정 |

제외 근거:

- **나들이 모드**(E54 `0cc587c2`·`5ef71b31`, E55의 나들이 10m 비프 분): `AppConfig.experimentalOutingEnabled` 뒤라 정식판 도달 0.
- **체감 없는 보정**: 체중 권유 응답 표식 소거 경로(E31 iOS `b7adec20`·`d53a9f6f`의 그 분), 거리 표기 경계값 표(`124d3cb5`), 주석·문서(`4b3b665c`·`0bb54871`), Kit 테스트(`fbf0c576`).
- **햅틱 확장 스위치·탭 순서·좌우 안내음 피커·자동차 운전자 모드 피커**: `#if DEBUG || EXPERIMENTAL`·`experimentalTabOrderEnabled` 뒤 그대로(운전자 모드는 위원장 판정 2026-10-01 — 실주행 판정 뒤 졸업).

심사 노트는 이번 버전에서 **갱신한다**(`--review-notes`): 백그라운드 위치·오디오 절이 도보만 말하고 있어 자동차·대중교통(화면이 꺼진 동안 도착 정보 확인, 버스 승차 중 기기 위치로 지나는 정류장 표시)으로 넓힌다. 새 권한·새 데이터 유형·새 제3자는 없다(위치·오디오 백그라운드 모드는 1.7부터, 대중교통·자동차 데이터 제공자는 브리핑에서 이미 쓴다). 넘기기 전 ASC 실값을 읽어 §9와 대조한다.

### ko

```
길동무 2.0입니다. 실험판에서 다듬어 온 대중교통 안내와 자동차 안내가 정식으로 들어왔습니다.

새로운 기능
- 대중교통 실시간 안내. 길찾기 대중교통 결과의 경로마다 안내 시작 버튼이 있습니다. 탈 버스나 열차를 고르면 도착할 때까지 남은 정거장 수를 알려 드리고, 내릴 곳이 가까워지면 미리 말씀드립니다. 승차역까지 걷는 구간과 내린 뒤 목적지까지 걷는 구간도 이어서 안내합니다. 화면이 꺼져 있어도 도착 정보를 계속 확인합니다.
- 자동차 실시간 안내. 자동차 경로에 안내 시작 버튼이 있습니다. 교차로 앞에서 미리 알려 드리고, 지금 달리는 도로 이름을 안내 화면 첫 줄에 보여 드립니다. 한국어에서만 됩니다.
- 백그라운드 음성 안내 설정. 켜 두면 화면이 꺼지거나 다른 앱을 쓰는 동안에도 회전, 이탈, 도착 같은 안내를 기기 음성으로 말합니다. 처음에는 켜져 있습니다.
- 도보 경로가 최단, 큰길, 계단 회피 세 가지까지 나옵니다. 같은 길이면 하나로 접고, 찾지 못한 경로는 목록 끝에 한 문장으로 알려 드립니다.

개선
- 안내 화면이 열리거나 잠금을 풀고 돌아오면 VoiceOver 초점이 남은 거리 행에 바로 앉습니다.
- 멈춰 섰을 때 나던 짧은 소리를 없앴습니다.
- 도보 경로 설명과 안내 화면 진행 목록에서 단계 번호를 뗐습니다.

오류 수정
- 설정에서 언어를 바꾸면 열려 있던 설정 화면의 선택지도 바로 새 언어로 바뀝니다.
```

### en

```
Gildongmu 2.0. Transit guidance, refined in the experimental build, is now in the App Store version.

New
- Real-time transit guidance. Every transit route in Directions has a button to start guidance. Pick the bus or train you will take, and the app tells you how many stops remain and lets you know ahead of time when your stop is near. The walk to the boarding stop and the walk from where you get off to your destination are guided too. Arrival information keeps updating while the screen is off.
- Background voice guidance setting. When it is on, turns, off-route alerts, and arrivals are spoken with the device voice even while the screen is off or another app is in front. It is on by default.

Improvements
- When a guidance screen opens or you return after unlocking, the VoiceOver cursor lands on the remaining distance row.
- The short sound that played when you stopped moving is gone.
- Step numbers were removed from walking route descriptions and the progress list on the guidance screen.

Fixes
- Changing the language in Settings now updates the choices on the open Settings screen right away.
- In English, the last walking line of a transit briefing no longer shows the destination name in Korean.
```

## 1.19 (빌드 28)

기준은 1.18 아카이브 커밋 `48a9714b`(빌드 26)이며 그 이후 `ios/` 커밋 50건을 판정했다(빌드 27은 2026-09-24 심사 취소로 미출시 — 그 노트를 승계하고 이후 27건을 더했다). Release 바이너리에 도달하면서 iOS 사용자에게 보이는 것만 담는다. 새로 읽는 서버 응답 세 가지는 2026-09-29 재배포 뒤 프로덕션 실호출로 확인했다: 도보 `lines=1`은 `shortest`·`accessible` 두 줄, 대중교통 `alternatives[].highlight`는 축 이름(`subwayOnly`·`fastest`), 역 메타 `lang=en`은 `operatorEn`(`Seoul Metro`).

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| **도보 경로 두 줄**(E42) — ko는 최단 경로와 계단 회피 경로(없으면 큰길 경로), 계단 회피 토글 삭제, 줄마다 안내 시작 버튼, 안내 중 다른 줄로 전환 | `5a982358`·`3a2ae81d` | **ko만.** en은 추천·최단 두 줄 그대로이고 시작 버튼 이름만 바뀌었다. 도달면 `DirectionsTabView`·`BeaconModel`(도보 안내)은 정식판 |
| **대중교통 대안 경로에 이유 이름 + 버스만·지하철만 경로 찾기 버튼**(E50) — 대안은 축 이름(가장 빠른·환승이 가장 적은·도보 거리가 가장 짧은·버스만·지하철만)이 붙는 것만, 전체 후보에 없는 수단은 재조회 버튼 | `e7f0ccde`·`0f8109e4` | ko·en 6로케일. 도달면 `DirectionsTabView` 대중교통 결과 목록은 정식판(실시간 안내 봉인과 무관). `requeryAxes`는 조건부 필드라 실호출에선 미노출(후보에 지하철만 경로가 있어 정상) |
| **경유지 진행 표시**(N4) — 경유지 50m 앞 예고, 도착 문장에 목적지 계속 안내, 안내 시트 남은 거리 행은 다음 목표 기준, 경유지 경로 실패 시 경유지 없이 안내한다는 확정 문장 | `7c1a959d`·`d473ad03`·`1423da9d`·`c850af23`·`2e1b10dd`(`BeaconModel` 분) | ko·en 6로케일. 도달면 `BeaconModel`·`BeaconTrackingSheet`(도보 안내)는 정식판 |
| **잊힌 도보 안내 안전망 단축**(A23 상수) — 위치 신호 두절 10분→5분, 무이동 20분→5분(도착 추정 창에서는 2분 유예) | `dc0df05b`·`b1ab28ae`·`c67a63bc`(`SessionIdle` 분) | ko·en. 도달면 도보 안내 세션은 정식판 |
| **측위 실패 시 옛 위치임과 시각을 밝힌다**(stale-origin) — 위치 표시줄·길찾기 현재 위치 칸이 "마지막으로 확인한 위치, 주소, N분 전", 길찾기는 그 위치로 계속하고 완료 통지에서 밝힌다 | `abfcd412`·`ed93e3bf`·`f6567788`·`44268b62` | ko·en 6로케일. 도달면 `LocationBarView`·`DirectionsTabView`·`CurrentAddressStore`는 정식판 |
| **교통약자 도우미처럼 세부 줄이 없는 시설 묶음은 평문 한 줄** — 펼치면 빈 행만 나오던 문제 | `5a3036dd` | ko·en. 도달면 `StationSections`(역 상세)는 정식판 |
| **역 상세 운영기관 영문 표기**(E44 ⑨ 후속) — en 계열에서 `서울교통공사` → `Seoul Metro` | `1d95484c` | **en 등 비-ko만.** ko는 바이트 불변. 역명 영문화는 서버 변경이라 제외 |

제외 근거:

- **나들이 모드**(E51 `ecfcf0c9`·`cdf2f199`·`f7805a1e`·`c67a63bc`·`7a93e6c8`·`874a583e`·`c850af23`의 나들이 분, `14706568`의 Kit `coords` 옵트인, `guide-stroll.mp3`·`BeaconTone.stroll`·`GuideOverviewRow.heading`·`.dismiss`·`TtsPlayer.isSpeaking`): 진입점 둘(제목 메뉴·`OutingSheet`)이 `AppConfig.experimentalOutingEnabled` 뒤라 정식판 도달 0. 공유 표면의 새 케이스는 소비자가 `OutingOverviewAdapter`뿐.
- **대중교통 실시간 안내 계층**(E35 `3e1a2811`·`8dd7ecee`·`859e2686`, E48 `66ef63c3`·`44354048`·`836a533c`, A46 `05de185d`·`441a96d3`·`44445155`, A47 iOS `f9fd33cb`·`2e1b10dd`·`f142a836`의 `TransitTrackingSheet`·`TransitGuideModel` 분): 대중교통 세션 시작이 `AppConfig.experimentalGuidanceEnabled` 뒤라 정식판 도달 0. 공유 표면 `GuideOverviewSheet`는 `TransitOverviewAdapter`만, `LocationService`는 keep-alive 프로파일(대중교통 세션 전용)만 바뀌었다.
- **체감 없는 보정**: en 대표번호 표기 "main line" → "main number"(`6145c79e`), 채팅 추천 질문 조회 상한 20초(`5f770b72`), 채팅 산문의 CRLF 줄 경계(`04b426e2`·`18e1f973` Kit 분)와 평문 변환 줄 경계 미러(`7ee102d8`·`37b9c55c` Kit 분 — 소비자는 웹 B12).
- **동작 변경 0**: Swift 미참조 xcstrings 동조(`4c4872d1`), 참조 0 키 삭제(`c3e77201`), Kit 주석(`1a64b99c`·`4abe1207`), 기기 배포 스크립트(`21d19013`), Kit 확인 테스트(`57cfd6b7`), 제출 스크립트 `--cancel-review`(`7c3c701a`), 안드로이드 미러 등록부.

심사 노트는 이번 버전에서 **승계한다**(`--review-notes` 없음). 새 권한·새 데이터 유형이 없고(옛 위치는 이미 기기에 있던 좌표, 재조회는 같은 ODsay 경로), §9 문장 중 거짓이 된 것도 없다.

### ko

```
새로운 기능
- 길찾기 도보 결과가 최단 경로와 계단 회피 경로 두 가지로 나옵니다. 계단을 피하는 길이 없으면 큰길 경로를 대신 보여 드립니다. 계단 회피 스위치는 없어졌고, 각 경로 안에 그 경로로 안내를 시작하는 버튼이 있습니다. 안내 중에도 다른 쪽 경로로 바꿀 수 있습니다.
- 길찾기 대중교통 결과의 대안 경로에 번호 대신 이유가 붙습니다. 가장 빠른 경로, 환승이 가장 적은 경로, 도보 거리가 가장 짧은 경로, 버스만 타는 경로, 지하철만 타는 경로처럼 이름으로 구분합니다. 버스만 또는 지하철만 타는 경로가 결과에 없으면 그 경로를 따로 찾는 버튼이 나옵니다.
- 경유지를 넣은 도보 안내가 경유지 50m 앞에서 경유지까지 남은 거리를 알려 드리고, 경유지에 도착하면 목적지로 계속 안내한다고 말합니다. 안내 화면의 남은 거리도 경유지까지, 그 뒤에는 목적지까지로 나옵니다. 경유지를 거치는 경로를 찾지 못하면 경유지 없이 목적지로 안내한다고 알려 드립니다.

개선
- 지금 위치를 잡지 못했을 때 예전 위치를 현재 위치처럼 말하지 않습니다. 위치 표시줄과 길찾기 출발지가 "마지막으로 확인한 위치"와 몇 분 전인지를 알려 드리고, 길찾기는 그 위치로 계속 찾으면서 그 사실을 함께 알려 드립니다.
- 도보 안내를 끝내는 것을 잊었을 때 위치 신호가 5분 동안 끊기거나 5분 동안 이동이 없으면 안내를 스스로 끝냅니다. 이전에는 10분과 20분이었습니다.

오류 수정
- 역 상세의 교통약자 시설에서 교통약자 도우미처럼 세부 항목이 없는 시설을 펼치면 빈 줄만 나오던 문제를 고쳤습니다. 이제 한 줄로 바로 읽힙니다.
```

### en

```
New
- Alternative transit routes are now named by why they are offered, such as Fastest route, Fewest transfers, Least walking, Bus only, or Subway only, instead of being numbered. If no bus-only or subway-only route is in the results, a button lets you search for one.
- Walking guidance with a waypoint now tells you the remaining distance 50 m before the waypoint, and when you reach it, says that guidance continues to your destination. The distance left on the guidance screen counts to the waypoint first, then to the destination. If no route through the waypoint can be found, the app tells you it is guiding you without it.

Improved
- When your current location can't be found, the app no longer presents an old location as current. The location bar and the directions starting point say "Last known location" and how long ago it was, and directions keep searching from there while telling you so.
- If you forget to end walking guidance, it now ends on its own after 5 minutes without a location signal or 5 minutes without movement. Previously this was 10 and 20 minutes.
- Station operators, such as Seoul Metro, now appear in English in station details.

Fixed
- In station accessibility facilities, groups with no individual entries, such as Accessibility helper, used to open to empty rows. They now read as a single line.
```

---

## 1.18 (빌드 26)

기준은 1.17 아카이브 커밋 `50d6fd63`(빌드 25)이며 그 이후 `ios/` 커밋 27건을 판정했다. Release 바이너리에 도달하면서 iOS 사용자에게 보이는 것만 담는다. 동결 중(웹은 2026-09-04 `origin/main`) 사이클이라 새 서버 의존을 따로 확인했다: 새로 읽는 값은 이미 배포된 `/api/places`·지하철 도착 `direction`·로컬 저장 `labelRoman`뿐이다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| **역 장소 상세 개편**(E44) — 역 정보(전화 맨 위, 운영사 대표번호는 "대표번호"로 표기) → 실시간 도착·첫차막차 → 교통약자 시설(종류별 접기, 접힌 줄에 운행 중지 수) → 무장애 → 길찾기 → 이 장소 주변(지하철 도착 제외) | `facf8f6b`·`e041647a`·`ebc6b909`·`991fd861`·`669d9de6`·`d14253c0` | ko·en 6로케일. 도달면 `PlaceDetailView`(`stationLayoutKind`)·`StationSections`는 정식판(검색 탭 역 상세 포함) |
| **길찾기 대중교통 브리핑의 역 로터**(E45) — 지하철 구간 줄에 나온 역마다 "{역} 상세 보기"·"{역}에 전화 걸기". 번호 없음·찾는 중·조회 실패를 통지로 가른다 | `df7d115e`·`da69ab47`·`acf79a4f`·`496a2c35`·`41f2291f`·`ae1f210e`·`9d8c868f`(빈 이름 보정 `60dbc572`) | ko·en 6로케일. 진입점은 `DirectionsTabView` 브리핑 한 곳이고 봉인 밖. 전화번호 조회는 `StationPhoneStore`(E44 `d608951d`~`efe7af3e`)를 공유 |
| **도보 안내 목적지 상세에 닫기 버튼** — 공용 `PlaceDetailSheet` | `a91556d6` | ko·en. 도보 안내(`BeaconTrackingSheet`)는 정식판. 채팅은 종전부터 닫기가 있었고 대중교통 경유역은 봉인 안 |
| **위치 표시줄·내 주변이 위치 문제의 사유를 가른다**(E43) — 권한 거부는 "위치 권한이 필요합니다", 정확한 위치 꺼짐은 "정확한 위치가 꺼져 있습니다", 내 주변의 측위 실패는 서버 실패와 다른 문장 | `1db62f50` | ko·en. 도달면 `LocationBarView`·`NearbyOverlay`는 정식판 |
| **한국어 지하철 도착 줄에 상행·하행**(B11) | `36ad7c9d` | **ko만.** en은 종전부터 방향을 냈다 |
| **최근 장소·경로가 저장 당시의 영문 표기를 유지**(E28) | `4f8827e2` | **en 등 비-ko만.** ko 표시는 바이트 불변 |

제외 근거:

- **대중교통 안내 시트의 경유역 로터·상세 전화**(E44 `e3d3e87d`, E45 `9d8c868f`의 `TransitTrackingSheet` 분): 대중교통 세션 시작이 `AppConfig.experimentalGuidanceEnabled` 뒤라 정식판 도달 0. 같은 저장소를 쓰는 브리핑 로터만 싣는다.
- **체감 없는 보정**: 길찾기 현재 주소 요청 경합(`4f8827e2`의 `DirectionsAddressState`), 빈·공백 역명 방어(`60dbc572`), 유효한 지도 URL에만 서는 외부 지도 버튼과 경유 정류소 전용 완료 문장(`1db62f50` 일부). 드러나는 경로가 드물거나 문장 차이가 작다.
- **동작 변경 0**: 실호출 게이트·fixture·소스 가드(`eaf4a03b`·`d515b6c5`·`dadd3e74`), 안드로이드 미러 등록부.

심사 노트는 이번 버전에서 **승계한다**(`--review-notes` 없음). 새 권한이 없고(전화 걸기는 `tel:` URL이라 권한 불요), 역 전화번호 조회는 기존 장소 검색(`/api/places` → 카카오)에 역명·좌표를 보내는 것이라 개인정보 3자 일치 무변화다. §9 문장 중 거짓이 된 것도 없다.

### ko

```
새로운 기능
- 길찾기 대중교통 결과에서 지하철 구간에 나온 역마다 VoiceOver 로터로 역 상세를 열거나 그 역에 전화를 걸 수 있습니다. 운영사 대표번호로 연결될 때는 대표번호라고 알려 드립니다.

개선
- 역 상세 화면의 순서를 바꿨습니다. 역 정보와 전화번호가 맨 위에 오고, 이어서 실시간 도착, 첫차와 막차, 교통약자 시설이 나옵니다. 교통약자 시설은 종류별로 접혀 있고 접힌 줄에서 운행 중지 수를 먼저 알려 드립니다.
- 내 주변과 장소 상세의 지하철 도착 안내에 상행, 하행 방향을 함께 알려 드립니다.
- 위치 권한이 없거나 정확한 위치가 꺼져 있으면 위치 표시줄이 그 이유를 말합니다. 내 주변에서도 위치를 잡지 못한 경우와 정보를 불러오지 못한 경우를 다른 문장으로 알려 드립니다.

오류 수정
- 도보 안내 중 목적지 상세 화면에 닫기 버튼이 없어 빠져나오기 어렵던 문제를 고쳤습니다.
```

### en

```
New
- In transit directions, every station named on a subway step now has VoiceOver rotor actions to open its details or call the station. When the number is the operator's main line, it is labeled as such.

Improved
- Station details are reordered: station info and phone come first, followed by live arrivals, first and last trains, and accessibility facilities. Facilities are grouped by type and collapsed, and each collapsed row tells you how many are out of service.
- When location permission is off or Precise Location is disabled, the location bar now says so. Nearby also tells apart a location failure from a failure to load results.
- Recent places and routes keep the English name they were saved with.

Fixed
- Place details opened during walking guidance now have a Close button, so you can get back to the guidance.
```

---

## 1.17 (빌드 25)

기준은 1.16 아카이브 커밋 `02e95ac7`(빌드 24)이며 그 이후 `ios/` 커밋 20건을 판정했다. Release 바이너리에 도달하면서 iOS 사용자에게 보이는 것만 담는다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 길찾기 결과 브리핑에 **지하철 출구 번호**(E25) — 승차 출구는 직전 도보 줄, 없으면 탑승 줄 끝. 하차 출구는 하차 줄 끝(문 위치 먼저). 빠른하차가 없던 역은 하차역 이름으로 줄이 새로 선다 | `3833a9ec`(en 역명 보정 `2d397205`) | ko·en 6로케일. 도달면 `RouteBriefing`은 정식판(안내 세션 봉인 밖). 문구는 안내 세션과 같은 키 `transitGuide.exitBound` |
| 내 주변·장소 상세의 **지하철 도착 한 줄을 우리 문장으로**(E37) — `[4]번째 전역 (하남검단산)`을 `4정거장 전 하남검단산.`으로, `3분 후(2번째 전)`을 `2정거장 전, 3분 후 도착.`으로. 못 알아본 문장만 원문 폴백 | `17de76c9`·`d3cbedaf`·`cd57c365`·`76de90b0` | ko·en 6로케일(신규 13키). 도달면 `SubwayNearbyView`는 정식판 |
| **영문 도착 줄이 현재역을 통째로 잃던 결함**(A38) — 결측 판정을 ko 값이 아니라 영문 값 자신으로 | `17de76c9` | **en·ja·es·fr·it만.** ko는 종전과 동일(1.16의 A32가 ko 축을 이미 닫았다) |
| 내 주변 둘러보기 **"한눈에 보기" 어순** — `가람식당으로 남쪽 40m`를 `남쪽 40m 지점에 있는 가람식당`으로. 첫 곳에도 방위를 싣는다 | `d5760edf` | ko·en. 부수로 en 단복수가 정확해졌다(`The nearest is` / `are`). 도달면 Kit `LocationNarrative`는 정식판 |
| **도보 안내 시작 통지가 목적지를 말한다**(E40의 도보 분) — `도보 안내 시작.`에서 `{목적지}까지 도보 안내 시작.`으로. 경로를 못 받아 직선거리로 떨어지는 문장도 같다 | `6fb7cccc` | ko·en 6로케일. `GuideText.start`·`guide.detailUnavailable`은 도보 안내라 1.7 졸업분(봉인 밖). 같은 커밋의 대중교통 문장은 제외 |

제외 근거:

- **대중교통 실시간 안내 전량**(E38 `55d391c5`·`48db6d1f` · A41 `51d5c9c7`·`9fe53d47`·`5da9e2f8`·`651ae8f9`·`ca3ee65a` · E39·E41 `6fb7cccc`의 transit 분·`534435e1`): 대중교통 세션 시작이 `AppConfig.experimentalGuidanceEnabled` 뒤에 봉인돼 있다(`DirectionsTabView` 1152·1166·1178·1190). 커밋 8건이고 `TransitGuideModel`·`TransitTrackingSheet`·Kit `TransitGuide`/`TransitGuideText`만 건드린다. 정식판 사용자에게는 그 기능 자체가 존재하지 않는다.
- **E40은 한 커밋 안에서 갈렸다**: `6fb7cccc`의 `GuideText.start`·`carStart`·`detailUnavailable`은 `BeaconModel`(도보 = Release)이 부르고, 같은 커밋의 `TransitGuideText`·`TransitGuideModel` 상태 문장은 봉인 안이다. 판정 단위는 커밋이 아니라 도달면이라 도보 분만 싣는다(`carStart`는 자동차라 제외).
- **결과 진동 3종 전량**(E30 확장 `e2b8857f`·`714a44b9`·`ebfa6fba`·`5101c13a`): 창구 `ResultHaptic.fire`가 `UserDefaults`의 `TrendHaptics.storageKey`를 읽는데, 그 스위치를 세우는 `SettingsView` 블록이 `#if DEBUG || EXPERIMENTAL` 안이다. Release에는 토글이 없어 값이 기본 `false`로 고정되고 모든 호출이 무동작이다. 30개 파일·173줄이 Release 바이너리에 컴파일돼 들어가지만 사용자가 겪는 변화는 0이다. es·fr·it 설정 푸터 문구 손질도 같은 이유로 제외.
- **동작 변경 0**: 리뷰 반영 커밋의 테스트·소스 가드·fixture 분, `cd57c365`의 주석 강도 조정(문자열 무변화 확인).

심사 노트는 이번 버전에서 **승계한다**(`--review-notes` 없음). 새 권한·새 데이터 유형이 없고(출구 번호·도착 문장은 기존 ODsay·서울 열린데이터 응답의 재렌더라 개인정보 3자 일치 무변화), §9 문장 중 이번 변경으로 거짓이 된 것도 없다.

### ko

```
새로운 기능
- 길찾기 결과에서 지하철 출구 번호를 알려 드립니다. 탈 때 어느 출구로 들어가는지는 그 앞 도보 안내에, 내릴 때 어느 출구로 나가는지는 하차 안내 끝에 붙습니다.

개선
- 내 주변과 장소 상세의 지하철 도착 안내를 듣기 쉬운 문장으로 다시 썼습니다. "네 번째 전역 하남검단산" 대신 "4정거장 전 하남검단산", "3분 후 두 번째 전" 대신 "2정거장 전, 3분 후 도착"처럼 읽습니다.
- 내 주변 둘러보기의 한눈에 보기가 거리와 방향을 이름보다 먼저 말합니다. "남쪽 40m 지점에 있는 가람식당이고"처럼 어디쯤인지 먼저 듣고 이름을 듣습니다.
- 도보 안내를 시작할 때 어디로 가는 안내인지 함께 말합니다. 경로를 받지 못해 직선거리로 안내할 때도 목적지를 말합니다.
```

### en

```
New
- Directions results now include subway exit numbers. The exit you enter through is announced with the walking step before it, and the exit you leave by comes at the end of the get-off step.

Improved
- Subway arrival lines in Nearby and place details are now written as sentences instead of the transit authority's shorthand, so they read naturally end to end.
- English arrival lines no longer drop the train's current station. It used to disappear whenever the Korean field was empty, which left only English, Japanese, Spanish, French and Italian users without it.
- The "at a glance" summary in Nearby now leads with distance and direction before the name, so you hear where a place is and then what it is called.
- Walking guidance names your destination when it starts, including when it falls back to straight-line guidance because no route was available.
```

---

## 1.16 (빌드 24)

기준은 1.15 아카이브 커밋 `c090869a`(빌드 23)이며 그 이후 `ios/` 커밋 21건을 판정했다. Release 바이너리에 도달하면서 iOS 사용자에게 보이는 것만 담는다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 장소 상세에 **"여기부터 길찾기"**(E32) — `DirectionsPrefill{role, endpoint}`로 출발지 프리필 경로 신설. 출발지만 채운 진입은 조회하지 않고 도착지 입력으로 착지, 최근 장소도 출발지 스코프에 기록 | `080f1b57` | ko·en 전 로케일(`directions.fromHere` 6로케일). 도달면 `PlaceDetailView`·`DirectionsTabView`·`GildongmuApp` 전부 정식판 |
| 도보 종료 화면의 **체중 입력 권유에 무시 상한 2회**(E31) + 체중을 입력한 사용자에게 칼로리 기준 체중 병기(`ios.beacon.healthSummaryWithWeight` 신설) | `37dca461`·`ac494b89` | ko·en. `BeaconTrackingSheet`·Kit `WalkHealth`는 도보 안내라 1.7 졸업분(봉인 밖). 표식은 `@AppStorage` 영속 |
| **설정 체중 입력의 범위 밖 값 처리**(A39) — 저장하지 않고 직전 값 유지 + 이유·유지값 낭독(`ios.settings.weightRejected`·`weightRejectedNone`), 허용 범위·비저장 고지를 푸터에 상시(`ios.settings.weightFooter`) | `e427eb68`(후속 보정 `9bf513df`) | ko·en. `SettingsView`는 정식판. `.decimalPad`엔 Return이 없어 확정 시점이 포커스 이탈·닫기·`onDisappear` 셋이다 |
| 내 주변 **지하철 도착 한 줄의 현재역 중복 제거**(A32) — 완성 문장이 이미 현재역 값을 담으면 `현재 {역}` 꼬리를 빼고, 못 알아보면 붙이는 쪽으로 실패 | `2dc4c6ca`·`ec31620d` | **ko만.** 영문 문장은 현재역을 담지 않아 en은 꼬리가 그대로다(en 판정을 ko 값으로 하면 en 사용자만 현재역을 잃는다). 도달면 `SubwayNearbyView` |
| 검색 탭에서 **받아쓰기(마이크) 행이 현재 위치 표시줄보다 앞**으로 — 검색창 바로 다음(위원장 판정 2026-09-04) | `596456d2` | ko·en. 시스템 검색창 옆에 버튼 자리가 없고 내비 바는 VO가 제목보다 먼저 읽어 기각된 자리라, 목록 첫 행으로 붙였다. 목록 소멸 시 착지점·단축어 선점 계약은 순서와 무관 |

제외 근거:

- **대중교통 실시간 안내 전량**(A33 `d20eb6bd` · A37 ②·A34 ②①·E34 `dc2257f1` · M1~M3 리뷰 `fc129cd1` · A36 ① `b93776be` · E36 `4450cfcc`·`719d3490`·`35e76e94` · A35·E33 `c23671de`·`c778c52f` · N3 ①② `6dc0bc0b`·`b60ee084` · 리뷰 `9bf513df`의 transit 분): 대중교통 세션 시작이 `AppConfig.experimentalGuidanceEnabled` 뒤에 봉인돼 있다(`DirectionsTabView` 1148·1162·1174·1186). 커밋 13건, diff 2,000줄 이상이지만 정식판 사용자에게는 그 기능 자체가 존재하지 않는다.
- **공유 표면에서 새지 않음을 개별 확인**: `GuideOverviewSheet`(도보·대중교통 공유)의 변경은 riding 국면 신호 문장뿐, Kit `ChatPlaceMentions`(정식판 채팅 공유)의 변경은 `mentionOrder` 추출 리팩터로 동작 보존, Kit `PlaceProjection`의 `transitStopPlace`는 지하철 leg에서만 불린다. `RouteBriefing.swift`는 이 구간에서 한 줄도 바뀌지 않았다.
- **오디오 세션 소유권 3종**(`ca0cd2a2`·`719d3490`의 재생기 분): `BeaconTonePlayer`가 도보에도 쓰이므로 Release에 닿기는 하나, 재현된 축(두 재생기의 미뤄진 원복 경합·prewalk 인계)이 전부 대중교통 세션 조합이고 도보 단독 경로의 변경은 미재현 방어(인터럽션 `.began` 상태 기록)와 체감 없는 `categoryChange` 메아리 필터다. 사용자가 알아차릴 변화가 없어 적지 않는다.
- **동작 변경 0**: `9e9137cc`(WebMCP 프로브 페이지 삭제로 따라온 xcstrings 20키 — Swift 미참조), 리뷰 반영 커밋의 테스트·소스 가드·계측 라벨 분.

심사 노트는 이번 버전에서 **승계한다**(`--review-notes` 없음). 새 권한·새 데이터 유형이 없고(체중은 종전대로 기기 안에만 있어 개인정보 3자 일치 무변화), §9 문장 중 이번 변경으로 거짓이 된 것도 없다.

### ko

```
새로운 기능
- 장소 상세에 "여기부터 길찾기"가 생겼습니다. 지금 보고 있는 장소를 출발지로 넣고, 곧바로 도착지 입력으로 커서를 옮겨 드립니다.

개선
- 도보 안내를 마치면 나오는 걸음·칼로리 요약에서, 체중 입력 권유를 두 번 지나치면 더는 띄우지 않습니다. 체중을 입력해 두셨다면 칼로리가 몇 kg 기준으로 계산된 값인지 함께 알려 드립니다.
- 설정에서 체중을 20~300kg 밖의 값으로 바꾸면 그 값을 저장하지 않고 이전 값을 그대로 둡니다. 왜 그랬는지와 어떤 값이 남았는지 말씀드리고, 입력란 아래에는 허용 범위와 서버에 저장되지 않는다는 안내가 늘 있습니다.
- 내 주변 지하철 도착 안내에서 같은 역 이름이 한 줄에 두 번 낭독되던 자리를 정리했습니다.
- 검색 탭에서 받아쓰기 행이 현재 위치 표시줄보다 앞에 옵니다. 검색창 바로 다음이라 한 번에 닿습니다.
```

### en

```
New
- Place details now offer "Directions from here". It puts the place you are looking at in the start field and moves the cursor straight to the destination field.

Improved
- In the walk summary that appears when guidance ends, the prompt to enter your weight stops showing once you have passed it twice. If you have entered a weight, the calorie line now tells you which weight the estimate is based on.
- Entering a weight outside 20 to 300 kg in Settings no longer throws the entry away in silence. The previous value is kept, the app tells you why and what it kept, and the allowed range, along with the fact that nothing is stored on a server, now sits under the field at all times.
- In the search tab, the dictation row now comes before the current location bar, right after the search field, so it takes one swipe to reach.
```

---

## 1.15 (빌드 23)

기준은 1.14 아카이브 커밋 `d11f218`(빌드 22)이며 그 이후 `ios/` 커밋 15건을 판정했다. Release 바이너리에 도달하면서 iOS 사용자에게 보이는 것만 담는다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 주소 복사 완료 통지를 `.high`로 승격 — 활성화 직접 응답 통지가 VoiceOver 활성화 처리에 잠식되어 무발화되던 자리(위원장 실사용 2026-09-02) | `58a59243` | ko·en 전 로케일. `AddressCopy.swift`는 장소 상세·주소 검색 공용이라 두 화면 모두 적용. 화면 변화가 없는 동작이라 이 문장이 성공의 유일한 증거다 |
| "여기까지 길찾기" 진입 시 도착지 채움 + 즉시 조회가 한 동작(`DirectionsModel.runPrefillQueryIfPending`, `.task` 1회 소비) | `58a59243` | ko·en 전 로케일. 종전엔 조회 버튼까지 다시 스와이프해 눌러야 했다 |
| 0건 안내 문구에 무엇을 찾았는지 한정어 — `clinicEmpty`·`kidsEmpty`·`barrierFreeEmpty`(E19 ③, 웹 문구와 동조) | `56ec1b83` | ko 포함 6로케일. "주변에 진료 기관이 없습니다"가 "주변에 소아 야간·휴일 진료 기관이 없습니다"로 |
| **비한국어 로케일 잔여 병기·영문화** — 수동 지정 위치의 라틴 표기(`labelRoman`, 지정 시점 저장), 길찾기 출발·도착 필드와 후보 행 병기, 지하철 시설 노선명 `lineEn`, 진료 종별(의원·병원), 둘러보기 장면의 도로명 로마자 | `dc7566c3`·`716ccd60`·`838b2a5f` | **en(비-ko)만.** ko 화면은 byte-identical(커밋 메시지 단언 + ko 테스트). Release 도달면은 `LocationBarView`·`DirectionsTabView`·`DirectionsEndpointSearchView`·`StationSections`·`ClinicNearbyView`·`SurroundingsSceneSection` |

제외 근거:

- **급행 결정적 미도달 게이트·급행 확인 프롬프트·출구 번호 낭독**(A16 L1·E25 `ddba8ef0`·`4137a794`·`73d30ec8`·`2f459791`)과 **대중교통 승차 추세 톤**(E15 ② `76b525cf`·`1ec3a7c6`): 전부 `TransitGuideModel`·`TransitTrackingSheet`·Kit `TransitGuide`/`TransitGuideTone`/`TransitDisplayProjection`만 건드린다. 대중교통 세션 시작이 `AppConfig.experimentalGuidanceEnabled` 뒤에 봉인돼 있어(`DirectionsTabView` 1115·1129·1141·1153) 정식판 사용자에게는 그 기능 자체가 존재하지 않는다. `RouteBriefing.swift`는 이 구간에서 한 줄도 바뀌지 않아 브리핑으로 새는 경로도 없다.
- **급행 정차역·출구 번호 서버 투영**(`ad6497b0`·`cd652874`): Kit `RouteModels` 디코딩만 늘렸고 소비처가 위 봉인 안이다. "서버 판정과 앱 UI가 짝"인 경우가 아니다.
- **동작 변경 0**: `a3e657db`(xcstrings 게이트 순서·`DataLocale` 잉여 제거·언어 스냅샷 1회 읽기), `753d1140`(테스트 분리·단언), `56ec1b83`의 리팩터분(Kit 도보 `lang` enum화·문장 분류기 삭제 — 웹 결과 불변).

심사 노트는 이번 버전에서 **승계한다**(`--review-notes` 없음). 새 권한·새 데이터 유형이 없고(개인정보 3자 일치 무변화), §9 문장 중 이번 변경으로 거짓이 된 것도 없다.

### ko

```
개선
- 주소를 복사하면 복사되었다는 안내가 화면 낭독으로 들립니다. 화면이 바뀌지 않는 동작이라 이 안내가 복사되었다는 유일한 신호인데, 그동안 들리지 않을 때가 있었습니다.
- 장소 상세나 검색 결과에서 "여기까지 길찾기"를 고르면 도착지를 채우는 데 그치지 않고 바로 경로까지 찾아 드립니다. 조회 버튼을 다시 찾아 누르지 않아도 됩니다.
- 주변에 결과가 없다는 안내가 무엇을 찾은 결과인지 함께 알려 드립니다. 소아 야간·휴일 진료 기관, 아이 놀 곳(키즈카페·놀이터·공원), 등록된 무장애 관광지가 그 대상입니다.
```

### en

```
New
- More of the app now reads in English or the Latin alphabet: a location you set by hand, the start and destination fields and their candidates in Directions, subway facility line names, clinic types, and road names in the description of your surroundings.

Improved
- Copying an address now announces that it was copied. Nothing on screen changes when you copy, so that announcement is the only sign it worked, and it was sometimes silent.
- Choosing "Directions to here" from a place or a search result now looks up the route right away instead of only filling in the destination.
- When nothing is found nearby, the message now says what was searched for, so "No clinics nearby" reads as "No pediatric night and holiday clinics nearby", and likewise for kids play places and registered barrier-free attractions.
```

---

## 1.14 (빌드 22)

기준은 1.13 아카이브 커밋 `1213d97`(빌드 21)이며 그 이후 `ios/` 커밋 37건을 판정했다. Release 바이너리에 도달하면서 iOS 사용자에게 보이는 것만 담는다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| **장소 상세 영업시간 한 줄이 정식판 승격**(E24 — `experimentalPlaceHoursEnabled` 검사 삭제, 문구를 `messages/placeHours.*`로 이관해 웹과 공유) | `cf43189`·`a438565` | ko·en(로케일 게이트 없음). 실험판에만 있던 기능이라 정식판 사용자에겐 이 버전이 처음이다 |
| 이탈 시 자동 재조회를 확인 없이 즉시 채택 + 고지(E10ⓑ 개정 — 수락제 폐기, `guide.autoReroute` `.high`) | `bcd3627`·`59b5421` | ko·en. ⚠ `PROGRESS.md`가 이 계층을 "iOS Experimental"이라 적고 있었으나 `BeaconModel`·`BeaconTrackingSheet`에 `EXPERIMENTAL` 게이트가 0건이다(spec은 2026-08-12 작성분이고 1.7 도보 졸업이 이 계층을 정식판으로 데려갔다). 5단계에서 PROGRESS를 고친다 |
| 간략 세션 도착 창(A31 축 ①) — 상세 경로 없이 도는 세션도 `nearby` 래치 ∧ 정확도 ≤30m면 도착 추정으로 종료 | `bc59fe8`·`f4a2284`·`9b6cba2` | ko·en. 종전엔 국면 게이트를 못 지나 20분 무이동 안전망만이 출구였다(2026-09-01 등굣길 실보행) |
| 30분 지난 종료 화면 소거 + 종료 상태 문장 잔존 판별선을 실패 상태로(A31 축 ②·③) | `7f06087`·`a84819d` | ko·en |
| 조각 구분자 가운뎃점 → 쉼표(A30, 따릉이 `availability`·공기질 `station`) + `walkInfra.osmSummary` 슬래시 → 접속사(A29 후속) | `5c45623`·`aee3381` | 가운뎃점은 ko 포함 6로케일, 슬래시는 en 계열. 둘 다 SR이 기호를 낱말로 낭독하던 자리 |
| **비한국어 로케일의 한국어 잔존 제거 묶음** — 대중교통 경로·역 정보 영문(E27 브리핑·역 메타·첫차/막차·도착 문장), 장소·역 이름 로마자 병기(E28), 카카오 분류 영문(A28), 서버 합성 한국어의 앱 조립(A26 역 시설·시간표·무장애 편의시설·오류 낭독), 수량 문구 복수형(A29) | `709e74c`·`3b02ca3`·`5f42df4`·`558e3b4`·`888029d`·`9a4b7a7`·`d764755`·`fe68af8`·`4d359cf`·`5e8dc9e`·`12ed1f3` | **en(비-ko)만.** ko 출력은 불변이다. Release 도달면은 `RouteBriefing`(대중교통 브리핑)·`StationSections`(역 정보)·`SearchView`/`PlaceDetailView`/`Nearby*`(장소·분류·병기)·`BarrierFreeInfoSection` |

제외 근거:

- **승차 전 도보 핸드오프**(A25 `9d64ec5`·`5571416`·`073a18f`·`570eaeb`): 대중교통 세션 안이라 `AppConfig.experimentalGuidanceEnabled` 봉인 안.
- **자동차 세션 종료 보강**(K2-a `cc79486`·`9c1aa95`): 같은 봉인 안.
- **대중교통 실시간 안내의 en 게이트 해제**(E27 잔여 ① `1258f8d`·`2fdae2e`·`bf9cd6c`·`4dca5b8`·`0f9daf9`·`9db7b58`·`360bbe9`·`ef900ae`·`efac8a0`): 게이트가 열린 것은 로케일 축이고 세션 자체는 여전히 실험판 봉인이다. 정식판 사용자에게는 대중교통 실시간 안내가 존재하지 않는다. 같은 커밋의 **브리핑·역 정보 영문 투영은 Release 도달**이라 위 묶음에 담았다.
- **웹 전용**: `4dca5b8`(웹 훅·패널 재배선), `a438565`의 웹 `PlaceHoursLine`, A26·A28·E28의 서버·웹 분. 서버 변경은 직전 버전 사용자에게 이미 닿았다.
- 문서·테스트·생성물·리뷰 반영 커밋 중 동작 변경 0인 것 전량.

심사 노트는 이번 버전에서 **승계한다**(`--review-notes` 없음). 영업시간 조회로 Google Places가 정식 빌드에 처음 들어가지만 **새 권한·새 데이터 유형이 아니다**(보내는 것은 장소 이름·좌표·도로명 주소이고 사용자 현재 위치는 보내지 않는다 — 웹 privacy `placeHours` 문안이 정본, `PrivacyInfo.xcprivacy`·ASC 영양 라벨 무변화). §9 문장 중 이번 변경으로 거짓이 된 것도 없다.

### ko

```
새로운 기능
- 장소 상세에 오늘 영업시간이 한 줄로 나옵니다. 출처는 Google Maps이며, 확인할 수 없는 장소에서는 그 줄이 나타나지 않습니다.

개선
- 도보 안내 중 경로를 벗어나 새 경로를 찾으면 확인 절차 없이 바로 그 경로로 안내를 이어 가고, 바뀌었다는 사실과 첫 안내를 알려 드립니다.
- 상세 경로 없이 목적지 방향과 거리로만 안내하는 중에도 목적지 부근에서 걸음이 멈추면 도착으로 안내를 마칩니다. 그동안은 안내가 계속 켜져 있었습니다.
- 끝난 지 30분이 지난 안내의 종료 화면은 앱으로 돌아왔을 때 더 이상 뜨지 않습니다. 길찾기 화면 맨 위에 종료 사유 문장이 계속 남던 것도 함께 고쳤습니다.
- 따릉이 대여 정보와 공기질 측정소 줄의 구분 기호를 가운뎃점에서 쉼표로 바꿨습니다. 화면 낭독에서 기호가 낱말로 읽히지 않습니다.
```

### en

```
New
- Place details now show today's opening hours on one line, sourced from Google Maps. The line does not appear for places whose hours cannot be confirmed.
- Public transit and station information now reads in English. Subway and bus line names, station names, arrival messages, station facilities, first and last train times, accessible-facility details, and place categories are shown in English wherever an English source exists.
- Place and station names with no English source are now written in the Latin alphabet, with the Korean name in parentheses. Screen readers announce only the Latin form.

Improved
- Sentences the app used to receive already written in Korean, including spoken error messages, are now composed in your app language.
- Counted phrases now use the correct singular and plural forms.
- When walking guidance goes off route and finds a new one, it now switches to that route immediately, with no confirmation step, and tells you it changed along with the first instruction.
- Guidance that has fallen back to direction and distance only now ends as an arrival when you stop near the destination. Until now it stayed on.
- An end-of-guidance screen from a session that finished more than 30 minutes ago no longer appears when you return to the app, and its closing message no longer stays at the top of the Directions screen.
- Separators in the bike-share and air-quality lines are now commas rather than middle dots, so screen readers no longer read the symbol as a word.
```

---

## 1.13 (빌드 21)

기준은 1.12 아카이브 커밋 `a12f504`(빌드 20)이며 그 이후 `ios/` 커밋 4건을 판정했다. Release 바이너리에 도달하면서 iOS 사용자에게 보이는 것만 담는다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 도보 안내 결정 지점 임박 신호 3단계 — 20m 뒤 15m·10m에서 같은 소리·진동을 두 번 더(문장은 첫 번만) | `38ffea5` | ko·en(도보 안내는 전 언어) |
| 잊힌 도보 세션 안전망(A23) — 위치 신호 10분 두절 또는 20분 무이동이면 안내를 스스로 종료하고 이유를 알린다(`guide.endedIdle`) | `38ffea5`·`f302f24` | ko·en |
| 지하철 환승역 빠른하차 — 환승 구간은 환승 통로에 가까운 문을 안내(A20, `quickExit.transfer` 디코딩 + `route.transit.quickExitTransfer` 문장) | `ce05066` | ko·en("서버 판정과 앱 UI가 짝인 기능" — 새 필드를 이 버전부터 읽는다) |

제외 근거:

- **옴니박스 버튼 라벨 단축키 병기**(`295658d`): iOS 변경은 xcstrings 재생성뿐이고 바뀐 두 키(`search.askAi`·`search.button`)는 Swift 미참조다. 웹 전용.
- `f302f24`은 A23 안전망의 관측 보정이라 별도 항목이 아니다.
- 문서·테스트·생성물 커밋 전량.

심사 노트는 이번 버전에서 **승계한다**(`--review-notes` 없음). 새 권한·새 데이터 유형이 없고 §9 문장 중 거짓이 된 것이 없다.

### ko

```
개선
- 도보 안내에서 횡단보도나 회전 지점이 가까워지면 알림 소리와 진동을 20m, 15m, 10m 지점에서 세 번 냅니다. 안내 문장은 처음 한 번만 나옵니다.
- 도보 안내를 켠 채 잊어버려도 안내가 계속 켜져 있지 않습니다. 위치 신호가 10분 동안 끊기거나 20분 동안 이동이 없으면 안내를 종료하고 그 이유를 알려 드립니다.
- 지하철 환승역의 빠른하차 안내가 환승 통로에 가까운 칸과 문을 알려 드립니다. 계단·엘리베이터 기준 안내는 마지막에 내리는 역에서만 나옵니다.
```

### en

```
Improved
- In walking guidance, the sound and vibration for an upcoming crossing or turn now play three times, at 20 m, 15 m, and 10 m. The spoken instruction is given only the first time.
- Walking guidance no longer stays on if you forget about it. When there is no location signal for 10 minutes or no movement for 20 minutes, guidance ends and tells you why.
- Subway quick-exit guidance at transfer stations now points to the car and door closest to the transfer passage. Stair and elevator based guidance is given only at the station where you finally get off.
```

---

## 1.12 (빌드 20)

기준은 1.11 아카이브 커밋 `26ee800`(빌드 18)이며 그 이후 `ios/` 커밋 39건을 판정했다(빌드 19 초안 시점 22건 + 빌드 19가 1.11 심사 중 409로 제출되지 못한 사이 들어온 17건). 빌드 19는 제출되지 않은 채 폐기하고 빌드 20으로 다시 올린다. Release 바이너리에 도달하면서 iOS 사용자에게 보이는 것만 담는다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| **도보 상세 경로·실시간 도보 안내가 비한국어 로케일에 개방**(E16 축3 — `includeWalk`·`walkGuideStartable`·도보 안내 공지의 `dataLocale == "ko"` 가드 삭제, 서버가 Tmap 구조화 필드에서 en 문장 생성) | `53ac9d3`·`070f0d8`·`6344c80` | **en만**(ko는 무변화). 1.11 en 노트가 "driving route"로 한정했던 경유지도 도보에 적용된다 |
| 띠바를 탭 바 위로 + 안내 시트 접기 버튼 + 안내 종료 최하단 고정(K1) | `4514a03`·`b40cc06`·`055aeb2`·`43f08e5` | ko·**en**(도보 안내가 en에 열려 이 화면도 en 사용자가 처음 본다 — 1.11까지의 "ko만" 근거가 E16으로 사라졌다) |
| 받아쓰기 중 안내 음성 억제(K1 ④) | `4514a03`·`b40cc06` | ko·en(같은 근거) |
| 도보 안내 강등 사유 3-state — 위치 확인 불가·제공 지역 밖·경로 조회 실패를 가려 통지(E16 축2) | `9f273c2`·`933ba1a` | ko·en |
| 역 첫차·막차 노선별 coverage 문구 — 편성 없음·확인 불가·조회 실패 분리, 0행 노선 탈락 없음(A19) | `8fa4465` | ko·en |
| 계단 회피 토글 라벨 "계단 없는 경로" → "계단 회피 경로" + 원좌표 조회 | `302fb83`·`822f4f0` | **ko만**(비-ko는 토글 자체를 노출하지 않는다 — `DirectionsTabView.swift:793`) |
| AI 채팅 follow-up 질문 칩(K4) | `7e2a375` | ko·en |
| 한눈에 보기 식당·카페 분리 6불릿 + 불릿 문장형 | `a674ac6` | ko·en |
| AI 채팅 도구 확장 — 역 첫차·막차, 무장애 편의시설 상세, 현재 위치 정위, 한눈에 보기, 지명 기준 주변 조회, 경유지 길찾기(K3) | `8944602`·`af5489c`·`8b6a731`·`9fdc114` | ko·en("서버 판정과 앱 UI가 짝인 기능" 규칙) |

제외 근거:

- **자동차 실시간 안내 완성**(K2 `e06cc1f`·`034503d` 등): `AppConfig.experimentalGuidanceEnabled` 봉인 안. B1 실주행 판정 뒤 졸업.
- **대중교통 진행 상황 조망·다른 경로·주변 확인·급행 노선 매핑**(E15-1 `4fcb9d9`·`c4900c7`, E15-2 `d3c4695`, A16 `2dd67f9`): 대중교통 세션 자체가 봉인 안. 도보 조망 이관(`04f3cb4`)은 동작 변경 0.
- **탭 순서·기본 탭 변경**(K1): `AppConfig.experimentalTabOrderEnabled`로 실험판만. 정식판은 종전 순서·채팅 첫 탭.
- **Kit `isInKorea` 국경 폴리곤 승격**(E19 `9497511`·`d7e0ef7`·`d28ce1d`): 한국 밖 국경 인접 좌표(후쿠오카·대마도)에서 거짓 "0건"이 정직한 "제공 지역 밖"이 되는 교정이다. 그 좌표에 있는 사용자에게만 보이고 기능이 늘지 않아 노트에는 적지 않는다.
- **한눈에 보기 장소 카드 복원·계단식 캡**(K4 `7e2a375`의 서버 분): 서버 변경이라 1.11 사용자에게 이미 반영됐다. iOS 쪽은 칩뿐.
- **웹 둘러보기 이식**(B9 `e77597c`): iOS 쪽 변경은 죽은 키 삭제뿐.
- 문서·테스트·생성물·린터 커밋 전량.

⚠ **계단 회피 라벨은 ko 노트에만 적는다.** 비-ko에는 Tmap 단독이라 회피 축이 없어 토글을 노출하지 않는다.

⚠ **en 노트는 도보 안내를 "새로운 기능"으로 적는다.** en 사용자에게는 1.11까지 도보 경로 조회 자체가 없었으므로(`includeWalk = AppLanguage.current == "ko"`), 1.7~1.11 ko 노트에 나눠 실린 안내 기능(백그라운드·임박 큐·띠바·접기·경유지 도착)을 하나의 새 기능으로 묶는다. 단 en 도보 낭독의 실사용 판정은 미완이다(`docs/BACKLOG.md` E16 축3 항목) — 노트는 동작 서술에 그친다.

심사 노트는 이번 버전에서 **갱신한다**(`--review-notes`). 백그라운드 절의 "Walking guidance is available in Korean only"가 E16 축3으로 거짓이 됐다(`1.0-submission-draft.md` §9).

### ko

```
새로운 기능
- AI 채팅 답변 아래에 이어서 물어볼 만한 질문을 제안합니다. 누르면 그 질문이 바로 전송됩니다.

개선
- 안내 화면을 내렸을 때 남는 줄이 탭 바를 가리던 문제를 고쳤습니다. 이제 줄은 탭 바 바로 위에 놓이고, 목적지 제목 오른쪽의 "안내 시트 접기" 버튼으로도 안내 화면을 내릴 수 있습니다.
- 안내 화면의 "안내 종료" 버튼을 화면 맨 아래로 옮겼습니다. VoiceOver에서는 네 손가락으로 화면 아래쪽을 한 번 탭하면 바로 닿습니다.
- 안내 중에 받아쓰기를 켜면 받아쓰는 동안 안내 음성이 나오지 않습니다.
- 도보 안내가 상세 경로 없이 목적지 방향과 거리만으로 안내할 때 그 이유를 알려 드립니다. 현재 위치를 확인하지 못했는지, 제공 지역 밖인지, 경로를 불러오지 못했는지를 구분합니다.
- 도보 길찾기의 "계단 없는 경로" 옵션 이름을 "계단 회피 경로"로 바꿨습니다. 계단을 피하는 경로를 우선 찾되 계단이 전혀 없다고 보장할 수는 없기 때문입니다. 이 옵션을 켠 조회는 더 정밀한 좌표로 보내, 출입구가 가까이 붙은 지하철역에서 계단 유무가 뒤바뀌지 않게 했습니다.
- 역 정보의 첫차·막차에서 노선마다 상황을 구분해 알려 드립니다. "오늘 탑승할 수 있는 편성이 없습니다", "오늘 시간표를 확인할 수 없습니다", "시간표를 불러오지 못했습니다"가 서로 다른 문장으로 나오고, 노선이 목록에서 빠지지 않습니다.
- "내 주변" 둘러보기의 한눈에 보기에서 식당과 카페를 따로 읽고, 각 항목을 문장으로 알려 드립니다.
- AI 채팅이 더 많은 것을 답합니다. 역 첫차·막차 시각, 무장애 관광지의 편의시설 상세, 지금 있는 곳 설명과 한눈에 보기를 물어볼 수 있고, "강남역 주변 소아과"처럼 지명을 기준으로 주변을 묻거나 경유지를 넣은 길찾기를 부탁할 수 있습니다.
```

### en

```
New
- Walking directions and real-time walking guidance are now available in English; until now they were Korean only. Look up a route in the Directions tab to read the step-by-step briefing, then start guidance from the walking section. Upcoming turns and crossings are spoken and signaled with distinct sounds, the session keeps running with the screen locked, and if you added a waypoint you are told when you reach it. Lower the guidance screen to keep using other tabs: a strip above the tab bar shows the remaining distance, and its "Expand guidance sheet" button brings the screen back. Dictation pauses guidance speech while you speak.
- AI chat suggests follow-up questions under each answer. Tap one to send it.

Improved
- When walking guidance has to fall back to direction and distance only, it tells you why: your location could not be determined, you are outside the service area, or the route could not be loaded.
- Station first and last train times now distinguish each line's situation: "no boardable trains today", "today's timetable couldn't be confirmed", and "timetable couldn't be loaded" are separate messages, and no line is dropped from the list.
- In "Look around", the at-a-glance summary now lists restaurants and cafes separately and reads each item as a sentence.
- AI chat answers more: first and last train times at a station, accessibility facility details for barrier-free attractions, a description of where you are with an at-a-glance summary, nearby searches around a named place, and directions with a waypoint.
```

---

## 1.11 (빌드 18)

기준은 1.10 아카이브 커밋 `7e70ddd`(빌드 17)이며 그 이후 커밋 57건을 전수 판정했다. `ios/` 아래를 건드린 것은 24건이고, 그중 Release 바이너리에 도달하면서 iOS 사용자에게 보이는 것만 아래에 담는다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 안내 세션 앱 승격 + 탭 바 위 띠바 + 안내 중 장소 상세 목적지 변경(N1) | `06f33f8`·`b3bc84d` | ko만 |
| 경유지 1개 — 길찾기 폼 추가·삭제, 안내 세션 경유지, 최근 경로 경유 문장(N4) | `447805f`·`4770575`·`efb34a5`·`135de71`·`ff86417`·`a7052e3`·`fe8459c` | ko·en |
| 도보 안내 임박 큐 톤 5종 세분화(N2) | `c8e52e6` | ko만 |
| "내 주변" 둘러보기 통합 화면 + 한눈에 보기, "현재 위치 확인" 화면 삭제(M4) | `5c12e03`·`37e419a`·`bbdcf75`·`dad18ee`·`b259d96`·`a96a8b5` | ko·en |

제외 근거:

- **대중교통 boarding 국면 계열**(`fa3b77b`·`fa40dc4`·`37dfa11`·`caab97f` N3): `transitGuideStartable`이 `AppConfig.experimentalGuidanceEnabled` 가드 안이라(`DirectionsTabView.swift:1078`) **정식판에 진입점이 없다**. 1.8에서 같은 이유로 제외한 대중교통 승차 추적 계열과 같은 자리다. 커밋 메시지가 "탑승했습니다·다른 차량 선택" 같은 사용자 문구를 들고 있어 게이트를 코드에서 확인해야 걸러진다.
- **음향신호기 BLE 진단**(`7897cad`·`8db0abf`): `#if DEBUG || EXPERIMENTAL`.
- **ITMS-90683 해소**(`f0ca3c1`): BLE 전송 층을 앱 타깃 실험 구성으로 옮겨 정식 바이너리의 CoreBluetooth 링크를 없앤 변경이다. 업로드 경고가 사라지는 것이지 화면이 바뀌지 않는다.
- **좌우 안내음 방식 피커**(`c8e52e6`의 `SettingsView` 분): `#if DEBUG || EXPERIMENTAL`이라 정식판 설정에 없다. 정식판은 기본값 `LeftRightToneScheme.pitch`로 고정이고, **소리가 행동별로 갈리는 것 자체는 정식판에 도달**하므로 톤 5종은 포함이다.
- **서버·웹·CLI 전용**(경유지 provider·라우트·웹 폼·CLI `--via`, `/api/nearby/overview`, 웹 boarding 패널): push가 곧 배포라 1.10 사용자에게 이미 반영됐다.
- 문서·테스트·생성물 재생성 커밋 전량.

⚠ **N1·N2는 ko 노트에만 적는다.** 띠바와 목적지 변경 버튼은 안내 세션이 살아 있을 때만 존재하는데, 정식판에서 시작할 수 있는 안내는 도보뿐이고 `walkGuideStartable`이 `AppLanguage.dataLocale == "ko"` 가드 안이다. 톤 세분화도 같은 세션 안의 소리다. 1.7·1.9·1.10과 같은 근거다.

⚠ **경유지는 ko·en 둘 다에 적는다.** 폼의 "경유지 추가"는 언어 게이트가 없고(`DirectionsTabView.swift:611` 부근, 조건은 `viaLabel` 유무뿐), `lang=en + via` 요청도 ko 서비스로 돌아가 경로가 나온다(`77c641c`). 다만 **iOS 도보 조회는 `includeWalk = AppLanguage.current == "ko"`**(같은 파일 388줄)라 비한국어 사용자에게 경유지가 실제로 붙는 것은 자동차 경로다 — en 노트에 "walking"을 적으면 없는 기능이 된다.

⚠ **둘러보기 통합은 화면이 하나 사라지는 변경이라 en에도 적는다.** "현재 위치 확인"(`WhereAmIView`)을 지우고 "둘러보기"가 그 문장을 흡수했으므로, 그 화면을 쓰던 사용자는 노트가 없으면 기능이 없어진 것으로 읽는다.

심사 노트는 이번 버전에서 갱신하지 않는다. 권한·데이터 수집 항목이 늘지 않았고(경유지·둘러보기는 기존 위치·네트워크 범위), 1.10에서 ASC 실값 기준으로 동기화한 뒤 거짓이 된 문장이 없다.

### ko

```
새로운 기능
- 안내를 켠 채로 검색, 내 주변, AI 채팅 같은 다른 화면을 쓸 수 있습니다. 안내 화면을 내리면 탭 바 위에 남은 거리를 알려 주는 줄이 남고, 그 줄의 "안내로 돌아가기"를 누르면 안내 화면으로 돌아옵니다.
- 길찾기에 경유지 한 곳을 넣을 수 있습니다. 도착지 아래 "경유지 추가"로 거쳐 갈 곳을 정하면 그곳을 지나는 도보, 자동차 경로를 알려 드리고, 안내 중에는 경유지에 도착할 때 알려 드립니다. 대중교통은 아직 경유지를 지원하지 않습니다.
- 도보 안내 중에 장소 상세를 열면 그 장소로 목적지를 바꾸거나 경유지로 넣는 버튼이 있습니다.

개선
- 도보 안내에서 방향을 바꿀 지점이 가까워질 때 나는 소리를 할 일에 따라 나눴습니다. 횡단보도, 왼쪽, 오른쪽, 뒤로 돌기, 그 밖이 서로 다른 소리로 납니다.
- "내 주변"의 "현재 위치 확인"을 맨 위 "둘러보기" 한 화면으로 합쳤습니다. 지금 있는 곳, 한눈에 보기(대중교통, 식당과 카페, 아이 놀 곳, 문화 행사, 무장애 관광지), 길 좌우 상황, 주변 가게를 이어서 읽을 수 있습니다.
```

### en

```
New
- Directions can now include one waypoint. Tap "Add a waypoint" below the destination to pick a place to pass through, and the driving route is calculated through it. Transit routes do not support waypoints yet.

Improved
- "Where am I" has been folded into "Look around" at the top of the Nearby tab. One screen now reads where you are, an at-a-glance summary of transit, restaurants and cafes, places for kids, cultural events and barrier-free attractions, then what is on each side of the street and the shops nearby.
```

---

## 1.10 (빌드 17)

기준은 1.9 아카이브 커밋 `5ae67ba`(빌드 16)이며 그 이후 커밋 5건을 전수 판정했다. iOS 바이너리에 닿는 것은 3건이고 문서 2건(`a500568`·`cb9f251`)과 웹 전용 변경(`NearbyHub.tsx`·`declarations.ts`)은 제외한다.

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 최소 지원 iOS 26 → 18 하향(26 미만은 `SFSpeechRecognizer` 온디바이스 받아쓰기) | `af126dc` | ko·en |
| 도보 안내 걸음·칼로리 요약을 모든 정상 종료로 확장(중지·목적지 변경·권한 상실) | `f812d9c` | ko만 |
| 추정 도착 자동 종료의 도착 종을 전경 한정으로 | `d93c840` | ko만 |

최소 버전 하향은 **설치 가능 기기가 늘어나는 변경**이라 두 로케일 모두에 적는다(1.9까지의 "도보 안내는 ko 게이트라 ko만"과 다른 축이다). 도보 안내 2건은 ko 게이트 안이라 ko만이고, en은 관용 문구(1.7·1.9 선례).

심사 노트는 이번 버전에서 **갱신한다**(`--review-notes` 사용). 두 곳이 이번 변경으로 거짓이 된다: ①`Microphone` 절의 "iOS SpeechAnalyzer"가 iOS 18~25 기기에서는 사실이 아니다(그 구간은 `SFSpeechRecognizer` 온디바이스) ②`Motion & Fitness`의 `(new in this version)`은 1.8에서 붙은 꼬리라 1.10에서는 거짓이다(1.7 백그라운드 절이 1.8에서 같은 꼬리를 뗀 선례).

⚠ ASC 실값(2,134자)이 `1.0-submission-draft.md` §9보다 최신이었다. §9에 `Motion & Fitness` 절이 없어, 문서를 그대로 `--review-notes`로 넘겼다면 그 절이 지워질 뻔했다. 이번에 §9를 ASC 실값 기준으로 동기화했다.

### ko

```
새로운 기능
- iOS 18부터 설치할 수 있습니다. 이전에는 iOS 26 이상이 필요했습니다. iOS 26보다 낮은 기기에서는 받아쓰기가 다른 엔진으로 동작하며, 음성이 기기 밖으로 나가지 않는 것은 같습니다.

개선
- 도보 안내를 중지하거나 목적지를 바꿔서 끝냈을 때에도 걸음 수와 소모 칼로리를 알려 드립니다. 50미터 넘게 걸었을 때 나옵니다.
- 도착한 것으로 보고 안내가 저절로 끝날 때 울리던 도착 종은 이제 앱을 보고 있을 때에만 울립니다. 화면을 끈 채 둔 휴대전화가 한참 뒤에 소리를 내지 않습니다.
```

### en

```
New
- The app now installs on iOS 18 and later; it previously required iOS 26. On devices below iOS 26, dictation runs on a different engine, and audio still never leaves the device.

Improved
- Various fixes and refinements.
```

---

## 1.9 (빌드 16)

제출 2026-08-18 19:55 KST (`WAITING_FOR_REVIEW`). 아카이브 커밋 `5ae67ba`(`git worktree` 격리 빌드), 산출물 `Info.plist`로 번들 ID·1.9.0(16)·`UIBackgroundModes`·번들 `release-notes.json` 최신 1.9 확인. 프로모션 텍스트 자동 승계(ko 86자·en 142자), 심사 노트 무변경.

기준은 1.8 아카이브 커밋 `cb550de`(빌드 15)이며 그 이후 커밋 4건 중 iOS 바이너리에 닿는 것은 `a8ed924`(도보 안내 실사용 피드백 3건) 하나다. 두 항목 모두 도보 안내(ko 게이트) 안의 변경이라 ko 노트에만 적고, en은 관용 문구(1.7 선례). 위원장 지시 2026-08-18 "현재 상태를 심사 요청".

포함 판정:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 도착 화면 걸음·칼로리 문장형 + 음식 비유 + 체중 미입력자 안내·버튼 | `a8ed924` | ko만 |
| 출입구 승격 고지 문장 삭제 | `a8ed924` | ko만(문장 정리라 한 줄) |

제외: 최소 iOS 버전 하향(`docs/BACKLOG.md` E23, 미착수)·문서 커밋 3건.

### ko

```
개선
- 도보 안내로 도착했을 때 걸음 수와 소모 칼로리를 문장으로 읽어 드리고, 태운 칼로리를 한국 음식에 빗대어 알려 드립니다. 설정에서 체중을 넣지 않은 분에게는 그 자리에서 바로 체중을 입력할 수 있는 버튼이 보입니다.
- 길찾기 결과에서 목적지가 정문 등 출입구로 잡혔을 때 나오던 안내 문장을 없앴습니다.
```

### en

```
Improved
- Various fixes and refinements.
```

---

## 1.8 (빌드 15)

제출 2026-08-17 20:10 KST, 2026-08-18 `READY_FOR_SALE`. 기준은 1.7 아카이브 커밋 `2aa0f71`(빌드 13)이며 그 이후 107커밋을 전수 판정했다. 아카이브 커밋 `cb550de`(`git worktree`로 격리해 빌드). 산출물 `Info.plist`로 번들 ID `space.dodoplanet.gildongmu`(`.dev` 아님)·1.8.0(15)·`UIBackgroundModes`(location·audio)·실험 전용 BLE 키 부재를 확인했다. 프로모션 텍스트 자동 승계 네 번째 동작(ko 86자·en 142자), 심사 노트는 `Motion & Fitness` 절이 더해져 2,134자(1.7의 1,729자에서 증가).

⚠ **빌드 14를 버리고 15로 다시 올렸다.** 14 업로드 뒤 포함 판정을 검증하다 `8a80c7e`의 D8이 Kit 이관이라 낭독 문장이 바뀌지 않음을 확인해 노트에서 뺐는데, `release-notes.json`이 **앱 번들 리소스**(설정 > 업데이트 이력)라 ASC의 What's New와 달리 **바이너리에 굳는다**. 업로드된 14의 `.app` 안 JSON을 열어 옛 문장이 실린 것을 확인하고 재빌드했다. 노트 정정이 바이너리와 무관하다는 직관이 이 파일에서만 거짓이다.

⚠ **산출물 검사가 `asc-submit --submit` 경유로 처음 정상 동작했다.** 1.7에서 이 게이트가 제출을 두 번 막았고 둘 다 게이트 자신의 결함이었으므로(그 수정 이후 첫 실행), 이번 통과가 그 수정의 실증이다.

포함 판정 — Release 바이너리에 도달하면서 iOS 사용자에게 보이는 것만:

| 기능 | 커밋 | 노트 |
|---|---|---|
| 채팅 답변의 장소 → 상세 진입 | `4af8ef4`·`b5b261c`·`106f110`·`44056c9` | ko·en |
| 말풍선 구획 헤딩(카드 묶음·출처) | `106f110` | ko·en |
| 검색 리뷰순 정렬 | `b83241d`·`b3145b0`·`850bf73` | ko만 |
| 걸음·칼로리 요약 + 설정 체중 | `f1e676a`·`47c8d7e`·`7b23a05`·`86e2a19`·`445230b`·`fdbf271`·`95fb8f7` | ko만 |
| 안내 출발 좌표 정확도 판정 | `9e1da08` | ko만 |
| "내 주변" 전락 통지가 잠식되지 않게(D24) | `8a80c7e` | ko·en |

제외 근거:

- **대중교통 승차 추적 계열**(`37c51dd` A16 탑승 역 재선택·`e00ff6a` 잔여 정거장 중복·`1dde989`·`7b436cf` 2호선 방향·`2610c6b`): `transitGuideStartable`이 `AppConfig.experimentalGuidanceEnabled` 가드 안이라(`DirectionsTabView.swift:1081`) **정식판에 진입점이 없다**. 커밋 메시지만 보면 사용자 가시 개선으로 읽히는 묶음이라 게이트를 코드에서 확인해야 걸러진다.
- **음향신호기 BLE 진단**(`f7bec55`): `#if DEBUG || EXPERIMENTAL`.
- **서버·웹 전용**(`4aa4b3c` 국경 폴리곤·`6b74c0e` OSM seed·`c3586b5` finalApproach 등): push가 곧 배포라 1.7 사용자에게 이미 반영됐다.
- 안내 모드 이름 삭제(`78524fb`)·수동 위치 고지 이동(`cc4dcf3`·`5c7120d`)·도착 화면 상태 줄(`b120630`): 도보 안내 안의 문구 정리라 개별 항목으로 펴지 않는다.
- **대중교통 브리핑 도보 구간 문장(`8a80c7e` D8)**: Kit 이관(`TransitWalkLegText`)이라 낭독 문장이 바뀌지 않는다. 같은 커밋 안에서 D24만 가시다 — 묶음 커밋은 항목별로 갈라 판정해야 한다(초안에서 이 항목을 "문장을 다듬었다"로 적었다가 이관임을 확인하고 뺐다).
- **꼬리 문장·통지 우선순위 정리(`b521194` D7·D13)**: `ios.common.retryLater` 삭제로 오류 낭독이 짧아지고 최근 목록 삭제 통지의 우선순위가 규칙에 맞춰졌다. 둘 다 낭독에서 체감되지만 **사용자가 찾아 쓸 대상이 아니라** 항목으로 펴지 않는다(같은 커밋의 D21은 `useNearbyFetch` 웹 전용). 위 D24를 한 줄로 남긴 것과 갈리는 선은 "그 통지가 안 들리면 화면이 왜 바뀌었는지 알 수 없는가"다.

⚠ **걸음·칼로리 요약과 리뷰순 정렬은 ko 노트에만 적는다.** 도착 종료 화면은 도보 안내(ko 게이트) 끝에만 나오고, 리뷰순 토글은 `AppLanguage.dataLocale == "ko" && naverBackedSeen`이라(`SearchModel.swift:32`) 비한국어 사용자에게는 둘 다 존재하지 않는다. 설정의 체중 항목은 모든 언어에 보이지만 그 값이 쓰이는 화면이 ko 전용이라 en 노트에 따로 적지 않는다.

⚠ **채팅 장소 상세 진입은 언어 게이트가 없다**(`ChatModel`은 `AppLanguage.current`를 요청 로케일로 넘길 뿐 기능을 막지 않는다). 1.7의 en 노트가 관용 문구였던 것과 달리 이번엔 en 사용자에게 실제로 보이는 변경이 있다.

⚠ **동작 및 피트니스 권한이 새로 들어간 첫 버전이다.** 걸음 수는 `CMPedometer` 구간 질의로 읽고 체중은 `@AppStorage`라 **둘 다 기기를 떠나지 않는다** — 영양 라벨·`PrivacyInfo.xcprivacy`는 수집 항목이 늘지 않아 그대로이고(오디오 미신고와 같은 논리), 개인정보 처리방침에는 그 사실을 밝히는 문단(`privacy.activity`)을 6로케일에 더했다. 심사 노트에는 `Motion & Fitness` 절을 새로 넣고 1.7에서 `new in this version`이던 백그라운드 오디오 절의 그 표현을 뗐다.

### ko

```
새로운 기능
- AI 채팅 답변에 나온 장소를 눌러 장소 상세를 바로 열 수 있습니다. 소아 진료, 아이 놀 곳, 둘러보기, 무장애 정보를 물었을 때 나오는 답변에서도 됩니다.
- 검색 결과를 네이버 리뷰순으로 볼 수 있습니다.
- 도보 안내로 목적지에 도착하면 이번 구간에서 걸은 걸음 수와 소모 칼로리(추정)를 도착 화면에서 알려 드립니다. 설정에서 체중을 넣으면 칼로리 추정이 더 정확해집니다.

개선
- 채팅 답변에서 장소 묶음과 출처 앞에 제목이 붙어 스크린 리더로 건너뛰기 쉬워졌습니다.
- 도보 안내를 시작할 때 출발 지점을 더 정확한 위치로 잡습니다.
- "내 주변" 목록을 위치 권한이나 정밀도 때문에 불러오지 못할 때, 그 이유를 놓치지 않고 읽어 드립니다.
```

### en

```
New
- Tap a place mentioned in a chat answer to open its details, including answers about pediatric clinics, places for kids, what's around you, and barrier-free information.

Improved
- Chat answers now place headings before place cards and sources, so you can skip between them with a screen reader.
- When a nearby list cannot load because of location permission or accuracy, the reason is now announced without being cut off.
```

---

## 1.7 (빌드 13)

제출 2026-08-15 09:08 KST · **심사 통과 확인 2026-08-16 (`READY_FOR_SALE`)**. 아카이브 커밋 `cb3402a`(`git worktree`로 격리해 빌드). 산출물 `Info.plist`로 번들 ID `space.dodoplanet.gildongmu`(`.dev` 아님)·표시 이름 무접미사·1.7.0(13)·`UIBackgroundModes`(location·audio)·ko 권한 문구 거리 안내 절을 확인했다. 프로모션 텍스트 자동 승계 세 번째 동작(ko 86자·en 142자), 심사 노트는 `--review-notes`로 백그라운드 오디오 절을 더해 1,729자.

⚠ **산출물 검사가 제출을 두 번 막았고 둘 다 검사 자신의 결함이었다**(같은 날 수정·테스트). ①ASC `versionString`(`1.7`)과 산출물 `CFBundleShortVersionString`(`1.7.0`)을 문자열 완전 일치로 비교 ②`asc-submit`이 경로 없이 넘기는 `--expect-version 1.7`의 값 `1.7`을 산출물 경로로 오인. **이 게이트가 `asc-submit` 경유로 한 번도 실행된 적이 없었다는 뜻**이라, 게이트를 새로 도입하면 그 게이트가 실제로 호출되는 경로로 한 번 밟아 봐야 한다.

**도보 실시간 안내 정식 출시.** 1.0부터 여섯 버전 동안 봉인돼 있던 실시간 안내가 도보 축에서 처음 사용자에게 도달한다. 1.6은 제출 시점(2026-08-12)에 심사 중이었으므로 이 노트는 그 다음 버전이다.

⚠ **포함 판정이 다른 릴리스와 다르다.** 평소 규칙은 "직전 릴리스 이후 커밋 중 Release 바이너리에 도달하는 것"인데, 이번엔 **게이트가 열리면서 이미 있던 코드가 한꺼번에 도달**한다. 지난 여섯 버전의 노트가 매번 "실시간 안내는 계속 봉인이라 이 버전에도 담기지 않는다"로 제외했던 것 전부 — 경로 추종·결정 지점 안내·임박 큐·최종 접근·이탈 판정·계단 회피 통지·안내 시트·백그라운드 사운드, 그리고 봉인 기간에 쌓인 개선(톤 뒤 발화·대안 경로 프리뷰·도착 추정 자동 종료·목적지 메뉴) — 이 이번 바이너리에 들어간다. **사용자에게는 그 전부가 "도보 안내"라는 기능 하나**이므로 노트에서 항목별로 펴지 않는다. 여전히 봉인인 것은 자동차 안내·대중교통 안내·간략 안내 단독 진입이다(`AppConfig.experimentalGuidanceEnabled`).

⚠ **도보 안내는 ko 노트에만 적는다.** `walkGuideStartable`이 `AppLanguage.dataLocale == "ko"` 게이트 안이라 비한국어 사용자에게는 시작 버튼 자체가 없다 — en 노트에 적으면 찾다가 못 찾는 기능이 된다(1.6의 도보 경로 대안과 같은 근거). 공지 모달도 같은 이유로 ko 전용이라 en 노트에 없다.

⚠ **en 노트가 사실상 비어 있는 것은 판정이다.** 이 빌드에서 영어 사용자에게 보이는 변화가 실제로 없다 — 도보 안내·공지 모달은 ko 게이트 안이고, 위치 권한 문구는 en을 바꾸지 않았으며, 안내 시트 변경은 그 화면에 도달할 수 없는 사용자에게 무의미하다. 파이프라인이 ko·en 한쪽만 있는 것을 거부하므로(`build-release-notes.mjs`) 관용 문구를 둔다. **없는 기능을 en 노트에 적어 채우지 말 것** — 그것이 이 자리에서 할 수 있는 유일한 실수다.

⚠ **심사 노트에 백그라운드 오디오 용도를 반드시 적는다**(`1.0-submission-draft.md` §심사 노트): 시각장애 사용자를 위한 보행 내비게이션 오디오 신호로, 방향·거리·이탈을 소리로 전달하며 화면을 보지 않고 걷는 것이 이 기능의 전제다. 백그라운드 오디오는 심사가 실제로 들여다보는 항목이다.

⚠ **제출 전 `node ios/scripts/check-release-artifact.mjs`가 통과해야 한다**(spec §7.2). `asc-submit.mjs --submit`이 제출할 버전·빌드를 넘겨 자동으로 돌린다. 손으로 돌릴 때도 `--expect-version`·`--expect-build`를 함께 준다 — 인자 없이 돌리면 "가장 최근 아카이브"를 고르는데 그것이 올린 빌드라는 보장이 없어, 낡은 산출물을 보고 통과가 나올 수 있다. 백그라운드 모드 누락은 빌드가 성공하고 전경에서도 정상이라 이 검사 말고는 드러나지 않으므로, **무엇을 검사했는지가 통과 자체만큼 중요하다.**

### ko

```
새로운 기능
- 도보 길찾기에 실시간 안내가 생겼습니다. 경로를 조회한 뒤 도보 섹션에서 "도보 안내 시작"을 누르면, 걷는 동안 남은 거리와 다음에 할 일을 소리와 음성으로 알려 드립니다. 방향을 바꿀 지점이 가까워지면 미리 알리고, 경로에서 벗어나면 알려 드립니다. 화면을 잠가도 안내가 이어집니다.
- 길찾기 탭에 처음 들어가면 이 기능을 안내하는 창이 한 번 뜹니다. 안내의 한계와 횡단보도에서 유의할 점을 함께 담았습니다.
```

### en

```
Improved
- Various fixes and refinements.
```

---

## 1.6 (빌드 12)

제출 2026-08-12 20:47 KST · **`READY_FOR_SALE` 확인 2026-08-16**. 최근 목록 고정 · 도보 경로 대안(추천·최단) · 길찾기 결과 섹션 동적 순서. 실시간 길 안내는 계속 봉인(`#if EXPERIMENTAL`)이라 이 버전에도 담기지 않는다.

프로모션 텍스트 자동 승계가 두 번째로 동작했다(ko 86자·en 142자). 제출 3호출(생성·항목 추가·제출)은 1.5에서 겪은 ASC 500 이후 재사용화한 그대로 한 번에 통과했다. 아카이브는 `git worktree`로 커밋(`532eb89`)을 격리해 빌드했고, 산출물 `Info.plist`로 번들 ID `space.dodoplanet.gildongmu`(`.dev` 아님)·표시 이름 무접미사·1.6.0(12)를 확인했다.

포함 판정: 1.5(빌드 11, 아카이브 커밋 `aa4b823`) 이후 63개 커밋 중 Release 바이너리에 **도달하면서** iOS 사용자에게 보이는 것만. 제외 근거 — 실시간 안내 계열 20여 개(목적지 메뉴 M5·안내 중 경로 전환·이탈 시 제안 E10ⓑ·투영 지연 10m·closer 6m)는 `AppConfig.realtimeGuidanceEnabled` 게이트 안이라 Release에 진입점이 없고, 서버 전용(A9 근접역 동명이역 혼입·횡단 안내 꼬리 거리 이름 부여·`/api/route/walk` variant 계약)은 웹 배포로 이미 1.5 사용자에게 반영됐으며, A8(조회 요약 수치)은 `src/components/DirectionsView.tsx` 웹 전용이다.

⚠ **도보 경로 대안은 ko 노트에만 적었다.** iOS 도보 섹션은 `AppLanguage.current == "ko"` 전용이라 조회 자체를 생략한다(`DirectionsTabView.swift:316`) — 비한국어 사용자는 그 화면을 볼 수 없으므로 en 노트에 적으면 찾다가 못 찾는 기능이 된다.

⚠ **M3 실보행 판정 전에 출시한다**(BACKLOG §H M3). Release에 도달하는 면은 "추천·최단 두 경로를 읽을 수 있다"는 정보 제공 축이고, 판정이 남은 면(최단 경로 실안내 품질·전환 발화·제안 계열)은 전부 실험 구성 안이다. 1.5의 M1과 같은 근거다.

### ko

```
새로운 기능
- 최근 목록에 고정이 생겼습니다. 검색어, 출발지, 도착지, 최근 경로 네 목록에서 항목을 쓸어 넘겨 고정하면 목록 맨 위에 남고, 20개 제한과 "모두 지우기"에서 제외됩니다.
- 도보 길찾기가 추천 경로와 최단 경로를 함께 보여 줍니다. 각 경로를 펼치면 구간별 안내를 읽을 수 있습니다. 계단 회피를 켠 상태에서 최단 경로가 계단을 피하지 못하면 요약에 함께 알려 드립니다.

개선
- 길찾기 결과에서 갈 수 있는 수단이 먼저 나오고, 경로가 없거나 조회에 실패한 수단은 뒤로 갑니다. 도보로 30분 안에 갈 수 있으면 도보가 맨 위에 옵니다.
```

### en

```
New
- Recent lists can now be pinned. Swipe an item in any of the four recent lists — searches, origins, destinations, and routes — to pin it. Pinned items stay at the top and are exempt from the 20-item limit and from Clear all.

Improved
- Directions results are ordered by what you can actually take: modes with a route come first, and modes with no route or a failed lookup move to the bottom.
```

## 1.5 (빌드 11)

제출 2026-08-11 05:15 KST · **`READY_FOR_SALE` 확인 2026-08-16**. 도착지 부근 상황 재구성(주변 확인) · 길찾기 최근 경로 · 설정 업데이트 이력. 실시간 길 안내는 계속 봉인(`#if EXPERIMENTAL`)이라 이 버전에도 담기지 않는다.

**프로모션 텍스트가 처음으로 자동 승계됐다**(ko 86자·en 142자, BACKLOG D9 종결). 1.1~1.4는 네 번 연속 사람이 손으로 복사했다. `asc-submit.mjs`는 이제 새 초안의 값이 **비어 있을 때만** 직전 버전 값을 PATCH한다(값이 있으면 손대지 않으므로 종전의 빈 값 덮어쓰기 방지 설계와 충돌하지 않는다). 재실행에서 승계 로그가 사라지는 것으로 반영을 확인했다.

⚠ **심사 제출 PATCH가 ASC 500으로 한 번 실패했다**(`reviewSubmission` 생성·항목 추가는 성공, 마지막 `submitted:true`만 실패 → 버전이 `READY_FOR_REVIEW`에서 멈춤). 그 상태에서 스크립트를 다시 돌리면 미제출 submission이 하나 더 생기므로, 세 호출이 각각 **이미 있는 것을 재사용**하도록 고친 뒤 재시도해 통과했다. 같은 500을 다시 만나면 `--apply --submit`을 그대로 다시 실행하면 된다.

아카이브는 **`git worktree`로 커밋(`aa4b823`)을 격리해** 빌드했다. 병렬 세션이 같은 작업 디렉터리에서 iOS 파일을 수정 중이었고, 아카이브는 수 분간 소스를 읽으므로 절반만 반영된 바이너리가 나올 수 있다.

포함 판정: 1.4(빌드 10, 제출 2026-08-09 16:56) 이후 iOS 정식 빌드에 **도달하는** 변경만. 이 창의 iOS 커밋 29개 중 실시간 안내 계열 20여 개는 `AppConfig.realtimeGuidanceEnabled` 게이트 안이라 Release에서 도달 불가고, 서버 전용 변경(자동차 안내문 재작성·도보 anchor 유실 수정·4호선 이촌역 seed 좌표 보정)은 웹 배포로 이미 1.4 사용자에게도 반영되어 "이 업데이트의 새 기능"이 아니다.

⚠ **주변 확인(M1)은 제출 시점에 실보행·실기기 VO 판정 전이었다**(BACKLOG §H M1 ①②). 이 기능에는 실험 게이트가 없어 Release 빌드에 이미 들어가 있으므로, 적지 않으면 숨은 기능이 된다. 정보 제공 축이고 안내·안전 축이 아니라는 점이 판정 전 출시를 받아들인 근거였고, **제출 당일 위원장 실사용 판정이 통과해 그 판단이 확인됐다**(2026-08-11, "큰 문제 없었다").

### ko

```
새로운 기능
- 내 주변에서 현재 위치를 확인한 뒤 "주변 확인"을 누르면, 그 자리 주변의 가게와 시설을 왼쪽, 오른쪽, 맞은편, 건물 너머로 나눠 알려 드립니다. 도로명주소로 방향을 세울 수 없는 자리에서는 동서남북으로 알려 드립니다.
- 길찾기에 최근 경로가 생겼습니다. 전에 조회한 출발지와 목적지 쌍을 누르면 그대로 다시 조회합니다. 쓸어 넘겨 하나씩 지우거나 모두 지울 수 있습니다.
- 설정에 업데이트 이력이 생겼습니다. 버전마다 무엇이 바뀌었는지 앱 안에서 읽을 수 있습니다.
```

### en

```
New
- In Nearby, confirm your current location and tap "Check surroundings" to hear the shops and facilities around that spot, grouped as left, right, across the street, and beyond the building. Where the street address cannot establish a facing direction, the app falls back to compass directions.
- Directions now keeps your recent routes. Tap a saved origin and destination pair to look it up again. Swipe to delete one, or clear them all.
- Settings now has release notes. Read what changed in each version inside the app.
```

## 1.4 (빌드 10)

제출 2026-08-09 16:57 KST · **`READY_FOR_SALE` 확인 2026-08-16**. 현위치 수동 지정. 실시간 길 안내는 계속 봉인(`#if EXPERIMENTAL`)이라 이 버전에도 담기지 않는다.

⚠ **프로모션 텍스트는 이번에도 승계되지 않았다**(ko·en 둘 다 빈 값). `asc-submit.mjs`가 경고는 내지만 채우지는 않아 1.3 값을 ASC API로 직접 복사했다(BACKLOG D9).

포함 판정: 1.3(빌드 9, 제출 2026-08-04) 이후 iOS 사용자에게 보이는 변경만. 이 창의 실시간 안내
커밋 20여 개는 전부 실험 구성 봉인이라 제외했고, 웹 전용(주소→좌표 공용화·웹 표시줄·웹 길찾기
라벨)은 push 즉시 배포되므로 "이 업데이트의 새 기능"이 아니다. `6f28a08`(문 번호 표기)은
2026-08-08 커밋이라 1.3에 없었고 여기 포함된다.

### ko

```
새로운 기능
- 채팅·검색·내 주변 화면 첫 줄에서 지금 위치가 어디로 잡혔는지 주소로 확인할 수 있습니다.
- 그 위치가 틀렸으면 직접 지정할 수 있습니다. 첫 줄의 위치를 누르고 장소를 검색해 고르면 그 자리를 현재 위치로 씁니다. 실내에서 잘 안 잡힐 때 쓰세요.
- 지정한 위치는 내 주변 정보, 검색 결과 거리, 채팅 답변, 길찾기 출발지에 모두 반영됩니다.
- 자리를 옮기면 지정한 위치를 자동으로 해제하고 알려 드립니다. 같은 자리에서 앱을 여닫는 동안에는 그대로 유지됩니다.
- 지정할 때 실제 위치를 확인할 수 없었다면 "위치 확인 불가"를 함께 알려 드립니다.

개선
- 영어·스페인어·프랑스어·이탈리아어에서 지하철 빠른 하차 안내의 문 번호가 자연스럽게 읽히도록 고쳤습니다.
```

### en

```
New
- See where you are right now, by address, on the first line of the Chat, Search, and Nearby screens.
- If that is wrong, set it by hand. Tap the location on the first line and pick a place, and the app uses that spot as your current location. Useful indoors.
- Your set location applies to nearby information, search result distances, chat answers, and directions origin.
- Move somewhere else and the app clears it automatically and tells you. It stays put while you open and close the app in the same spot.
- If your real location could not be confirmed when you set it, the app says so.

Improved
- Fixed the wording of door numbers in subway quick-exit guidance for English, Spanish, French, and Italian.
```

---

## 1.3 (빌드 9)

제출 2026-08-04 13:15 KST · `READY_FOR_SALE` 확인 2026-08-06. 실시간 길 안내 봉인본.

### ko

```
개선
- 심야에 지하철역이 가까이 있는데도 "주변에 지하철역이 없습니다"로 안내되던 문제를 고쳤습니다. 첫차를 기다리는 중인지, 운행이 끝났는지, 정보가 없는지를 구분해 알려 줍니다.
- 주변에 지하철역이 잡히지 않을 때 가장 가까운 역과 거리를 함께 알려 줍니다.
- 시내버스 정보가 제공되지 않는 지역과, 가까운 정류장이 없는 경우를 구분해 안내합니다.
- 장소를 열면 그 장소 주변의 지하철역도 볼 수 있습니다.
- 목록을 불러온 뒤 화면 읽기 커서가 첫 항목에 바로 닿습니다(길찾기 검색, 내 주변).
- 안내 문장에서 반복되던 군더더기를 걷어냈습니다.
- 1km가 넘는 거리를 "1.1km"처럼 한 번에 읽습니다.
- 현재 위치를 더 정확하게 잡고, 정확한 위치가 꺼져 있으면 그 자리에서 바로 켤 수 있습니다.
```

### en

```
Improved
- Fixed "no subway stations nearby" being announced late at night when a station was in fact close by. It now tells you whether the first train is still coming, service has ended, or the information is unavailable.
- When no station is found nearby, the closest one is reported with its distance.
- Areas without bus coverage are now distinguished from areas that simply have no stop close by.
- Open a place to also see the subway stations around it.
- After a list loads, the screen reader cursor lands on the first item (directions search, nearby).
- Removed repetitive filler from spoken messages.
- Distances over 1 km now read as a single value, such as "1.1 km".
- More accurate current location, and precise location can be turned on right where you are asked.
```

---

## 1.2 (빌드 8)

제출 2026-08-01 16:06 KST · 승인 2026-08-02.

### ko

```
새로운 기능
- 실시간 혼잡도: 서울 주요 지역이 지금 얼마나 붐비는지 등급과 안내 문장으로 확인할 수 있습니다. 채팅으로 물어보면 언제 한산해지는지도 알려 줍니다.
- 내 주변 문화행사: 오늘 열리는 전시, 공연, 축제를 가까운 순서로 볼 수 있습니다.
- 운행이 끝난 노선 안내: 대중교통 경로에서 첫차와 막차 시간을 벗어난 구간을 알려 줍니다.
- 장소에서 바로 주변 보기: 장소를 열면 그 장소 주변의 버스 도착, 따릉이, 날씨를 바로 확인할 수 있습니다.

개선
- 받아쓰기에서 아무 말도 하지 않았을 때 마침표만 입력되던 문제를 고쳤습니다.
- 받아쓰기를 시작할 때 "space"가 낭독되고 그 소리가 받아쓴 내용에 섞이던 문제를 고쳤습니다.
```

### en

```
New
- Live crowd levels: see how busy major areas of Seoul are right now, with a plain-language description. Ask in chat and it will also tell you when it gets quieter.
- Cultural events nearby: exhibitions, performances, and festivals running today, sorted by distance.
- Out-of-service notices: transit routes now tell you when a leg falls outside first and last departure times.
- Nearby from a place: open a place to check bus arrivals, bike stations, and weather around it.

Improved
- Fixed dictation inserting only a period when nothing was said.
- Fixed "space" being spoken at the start of dictation and leaking into the transcript.
```

---

## 1.1 (빌드 7)

제출 2026-07-31 07:06 KST. 1.0 승인 후 쌓인 110커밋(iOS 37건)을 담은 첫 업데이트. **en 스토어 로컬라이제이션이 이 제출과 함께 공개됐다.**

### ko

```
새로운 기능
- 계단 없는 경로: 도보 길찾기에서 계단을 피하는 경로를 따로 요청할 수 있습니다. 무계단 경로가 없으면 그 사실을 알려 줍니다.
- 보행 인프라: 내 주변의 음향신호기, 횡단보도, 점자블록 위치를 확인할 수 있습니다.
- 대중교통 대안 노선: 여러 경로를 요약으로 비교하고, 원하는 경로를 펼쳐 구간별 안내를 볼 수 있습니다.
- 장소에 관해 물어보기에 추천 질문을 추가했습니다.

개선
- 자동차 경로 안내가 도로명을 포함한 완성된 문장으로 바뀌었습니다.
- 채팅 답변의 출처와 진행 상황이 각 언어로 정확히 표시됩니다.
- 영어로 사용할 때 지하철역 이름이 영문으로 표시됩니다.
- 버스 경유 정류소 안내와 화면 전환 시 포커스 이동을 다듬었습니다.
- 오류 상황을 더 정확히 구분해 알려 줍니다.
- 대한민국 밖에서 사용할 때의 안정성을 개선했습니다.
```

### en

```
New
- Step-free routes: request a walking route that avoids stairs. If no step-free route exists, the app tells you.
- Walking infrastructure: find audio signals, crosswalks, and tactile paving near you.
- Transit alternatives: compare routes at a glance, then expand one for step-by-step guidance.
- Suggested questions when asking about a place.

Improved
- Driving directions now read as complete sentences that include street names.
- Chat sources and progress updates appear in your language.
- Subway station names are shown in English when using the app in English.
- Refined bus stop announcements and focus movement between screens.
- Error states are told apart more precisely.
- Better stability when using the app outside South Korea.
```

---

## 1.0 (빌드 6)

제출 2026-07-28 · 2.1(a) 반려 1회 대응 후 **승인·출시 2026-07-30**.

첫 출시라 What's New가 없다. 스토어 설명이 그 역할을 하며 정본은 [`1.0-submission-draft.md`](1.0-submission-draft.md) §2(ko)·§3(en)이다.

반려 사유와 대응은 `CHANGELOG.md` 2026-07-29 "서비스 지역 커버리지 계약 + 받아쓰기 재설계" 항목을 본다.
