# INTEGRATIONS — 통합 상세 계약

`CLAUDE.md`·`.claude/rules/*.md`(통합 카탈로그는 `.claude/rules/integrations.md`)에서 **요지만으로는 지킬 수 없는 계약**을 옮겨 둔 곳이다. 그 항목·카탈로그 행이 여기를 가리키면 **그 코드를 수정하기 전에 해당 절을 읽는다**.

- 여기 있는 것은 전부 실측으로 확정된 계약이고, 어기면 대개 **조용한 실패**(거짓 안내·3-state 붕괴·낭독 오류)가 된다.
- 설계 근거·검증 서사는 각 절이 가리키는 `docs/superpowers/specs`가 정본이다. 여기엔 "지킬 것"만 둔다.
- 횡단 함정(좌표 파라미터·envelope 파서·거리 표기·영문 응답)과 실시간 안내 세션도 **요지는 `CLAUDE.md`, 상세는 여기**다(2026-09-02 문서 축소 — `CLAUDE.md` 항목이 `→ INTEGRATIONS`로 끝나면 같은 제목의 절이 여기 있다). 통합과 무관한 내부 계약(UI·포커스·i18n·채팅·WebMCP·iOS 빌드)은 `docs/PATTERNS.md`.

---

## 도보 경로 (`walk-route.ts` · `/api/route/walk`)

### 도보 경로

⚠ **경로는 목적지까지 가지 않는다** — provider는 가장 가까운 보행로 지점에서 끝내고 그 종점→목적지 오프셋이 실측 16~89m다. 그 구간이 곧 "마지막 몇 미터"이고 `finalApproach` 필드가 담는다(라우트 핸들러가 **요청 원좌표로** 계산 — provider 캐시는 `roundCoord(…,4)`로 목적지를 뭉친다). **낭독 문장은 서버 `rewriteWalkGuidance`(`src/lib/walk-guidance.ts`)가 만든다 — 소비자 재조합 금지**(2026-08-07 위원장 판정으로 종전 "provider 원문 정본"을 뒤집음). 라우트·채팅은 `getWalkRoute`만 호출(provider 직접 금지). 게이트 `hasWalkRouteKeyFor(lang)`(ko=kakao∥tmap, en=tmap 단독 — E16 축3. 채팅 declaration·router는 ko 산문 정본이라 `hasWalkRouteKey()`; ko 경로에 `hasTmapKey` 단독 금지). ⚠ **`accessible` 요청은 좌표를 반올림하지 않는다**(2026-08-23): `roundCoord(…,4)`는 캐시 키만이 아니라 upstream에 보내는 좌표 자체를 바꾸고, 4자리 셀(약 11m) 안에 지하철 출입구 두 개가 들어가 계단 유무가 갈린다 — 캐시 히트율을 이유로 되돌리지 말 것(카카오 도보는 일 1,000건 무료 구간 안이라 그 비용이 사실상 0이다 — ⚠ **무과금이 보장되는 것은 아니다**: 쿼터를 dodo-planet과 앱 단위로 공유하고, 초과분은 카카오 앱의 유료 API 사용 설정을 켰을 때만 건당 10원이며 지금처럼 미신청이면 오류로 떨어져 폴백한다(아래 §캐시·쿼터)). 줄 이름은 "계단 없는 경로"가 아니라 **"계단 회피 경로"**다(위원장 판정 2026-08-23 — 종전 토글 라벨, E42부터 줄 이름): 안내문의 "계단" 문자열 검사는 계단의 *존재*만 증명하고 *부재*는 증명하지 못하므로("육교를 건너"로만 쓰면 안 걸린다) 전자는 지킬 수 없는 약속이다. 그래서 그 검사는 **강등 전용**이고, 정상 적용(`applied`)에는 한계 문장을 싣지 않는다(dodo는 싣는다 — 의도된 비대칭). 계단 회피 `accessible=true` → `stepFree` union. ⚠ **비-ko는 Tmap 단독이고 문장은 서버가 en으로 만든다**(E16 축3, spec `2026-08-23-non-ko-walk-guidance-design.md` — 종전 "V1 ko 전용"을 대체. 소비자는 웹·iOS·CLI/MCP 전부다 — 2026-09-01 E26으로 `gil route walk --lang en`·MCP `route_walk`의 `lang`이 닫혔다): `turnType → {action, phrase}` **표 하나**(`pedestrian-action.ts`)가 임박 큐 행동과 영어 문구를 함께 낸다 — 두 표로 나누면 "문장은 좌회전인데 톤은 우회전"이 각 표의 커버리지 테스트를 둘 다 통과한 채 성립한다. **문장의 거리·도로명은 Point 뒤 첫 LineString**이지 합이 아니다(합으로 읽으면 435스텝 중 48건이 어긋난다. `pathCoords`는 종전대로 전부 귀속 — 기하는 실경로를 따라야 한다). 응답의 한국어 원문은 en 문장의 **출처가 아니라 증인**이다 — 표지·거리 대조 가드(`pedestrian-guard.ts`, 표지 우선순위는 회전 → 시설 → 건널목)가 미관측 코드와 귀속 가정 파손을 즉시 실패로 바꾼다(코퍼스 435스텝 오탐 0, en 전용 옵트인이라 ko 폴백은 종전 동작). 미지 `turnType`은 **throw**다: 행동절을 빼면 *회전을 말하지 않은 직진 지시*가 되어 조용히 틀린다. 로마자 도로명은 juso `engAddr`(지역 제약 없음 — 로마자는 한글의 함수라 동명 도로도 같은 표기. 조회 실패는 throw라 "도로명 없음"으로 캐시되지 않는다). ⚠ **도보 스텝의 `action`은 이제 서버가 전량 투영**하고(`attachStepActions`: Tmap=turnType 표, 카카오=주석까지 끝난 최종 문장) 리듀서는 서버 `action`만 본다(웹 `stepActionFor`; Kit `step.action` 직접) — 클라이언트 문자열 폴백을 두면 구조화의 "의도된 행동 없음"(육교·계단·엘리베이터)과 미투영을 구별하지 못한다. `includeGeometry` 응답에만 실어 브리핑 응답은 byte-identical. ⚠ **`lang`은 `getWalkRoute`·`walkRouteUrl`·Kit `RouteService.walk` 셋 다 기본값 없는 필수 인자**다(Kit은 `DataLocale` enum — 앱 정본 `AppLanguage.dataLocaleValue`, 문자열 `dataLocale`은 그 투영. 2026-09-02). ⚠ **비-ko에 계단 회피를 노출하지 않는다**(웹·iOS 둘 다 — E42 뒤로는 en 줄 목록에 계단 회피 줄이 없다) — Tmap에 검증된 회피 축이 없어 항상 `unavailable`이다. ⚠ 재작성 정규식·음향신호기 병합 게이트·파이프라인 순서(재작성 → 주석)·계단 회피 통지 계약은 어기면 조용한 실패다. **경로 축**: `variant=shortest`는 **ko 카카오 `SHORTEST`(카카오 throw 시 Tmap `10` 폴백)·en Tmap `10`**(E42 — 종전 "Tmap 단독, 카카오에 동등 축 없음"은 틀렸다. 키 부재는 throw — null 위장 금지), `alternatives=1`은 **옛 조회 화면 호환 봉투**로 추천+최단 병렬 **기본 실패 502·최단 실패만 `shortest:null` 흡수**, `variant+alternatives`·`alternatives+includeGeometry`는 400(스키마 정본 `route-schema.ts`). 새 조회 화면은 아래 §줄 목록(E42·E52). ⚠ Tmap 기하 모드는 **기하 없는 후행 도착 마커를 떨군다** — 남기면 `buildGuideRoute` 유령 스텝 가드가 경로 전체를 거부해 상세 안내가 조용히 간략 강등된다(실호출 게이트 검출 2026-08-12).

기본 카카오(`dapi.kakao.com/v2/routing/walk`, 기존 `KAKAO_REST_API_KEY`) + Tmap 폴백. 비-ko는 Tmap 단독 en이고(`lang`은 기본값 없는 필수 인자) 모르는 `turnType`은 throw한다(`tmap-pedestrian.ts`). `accessible` 요청은 좌표를 반올림하지 않는다(라우트 핸들러 주석). 위원장 판정 2026-07-29로 카카오가 기본이 됐다(의미 단위 스텝·역사 내 이동·계단/지하보도 명시로 브리핑 우월). spec `2026-07-29-kakao-walk-primary-design.md`·`2026-08-08-walk-guidance-stepfree-design.md`.

### 줄 목록 (E42·E52, `lines=1`·`lines=2`)

spec `2026-09-23-walk-two-lines-kakao-design.md`. 카카오 `route_mode` 허용값은 `BROAD_FIRST`·`SHORTEST`·`ACCESSIBLE` 셋이고 **미전송이 곧 `BROAD_FIRST`**다(조사 `RESEARCH-2026-09-13-walk-route-provider-options.md`) — 그래서 `BROAD_FIRST`는 파라미터를 보내지 않는다(기존 URL·캐시 키 그대로).

- **줄 이름(`kind`)은 서버가 판정하고 클라이언트는 투영만 한다**(`getWalkRouteLines` → 순수 함수 `composeKoWalkLines`): ko `[shortest, broad?, accessible?]`(E52, 2026-09-30 위원장 판정), en `[recommended, shortest]`(불변). 큰길은 최단과 다른 길일 때만, 계단 회피는 `ACCESSIBLE` 응답 ∧ 원문에 "계단" 없음(`mentionsStairs`) ∧ **실린 줄 전부와 다른 길**일 때만 싣는다 — 같은 길에 붙은 "계단 회피 경로"는 계단 없는 최단 옆에서 "최단에 계단이 있다"로 들린다(조사 `RESEARCH-2026-09-30-walk-line-composition.md`: 종전 규칙의 계단 회피 줄 41건 중 29건이 큰길과 같은 길).
- ⚠ **같은 길 판정은 기하 동일성이다**(`sameWalkGeometry`): 정규화 뒤 전 스텝 `pathCoords`를 이은 좌표열이 원소 수·값까지 같아야 같다. 거리 숫자로 대신하지 않고(같은 거리의 다른 길), 좌표 없는 스텝이 하나라도 있으면 다른 길로 본다(증명 못 하면 싣는다 — 틀리게 접으면 대안이 사라진다). 비교는 재작성·주석 **전** 원응답에서 한다(주석 단계가 좌표를 지운다) — 그래서 세 조회는 원응답을 돌려주는 `fetchPrimaryOrFallback`·`getKakaoWalkBriefing`으로 부르고 고른 줄만 `annotateBriefing`한다. 큰길 조회가 실패하면 계단 회피는 최단과만 비교한다(모르는 기하를 같다고 추정하지 않는다). 게이트는 `scripts/verify-walk-lines.mjs --from-corpus`(조사 원응답 재생, 호출 0 — 45구간 1줄 10 · 2줄 27 · 3줄 8).
- ⚠ **`lines` 값은 줄 수가 아니라 판본 번호다**: `lines=1` = 최대 두 줄(배포된 iOS 1.19가 보낸다 — 첫 줄 뒤 모든 줄이 펼침 상태 하나 `walkSecondExpanded`를 공유해 세 줄을 받으면 둘째·셋째가 함께 열린다), `lines=2` = 최대 세 줄(새 웹·iOS·안드로이드, 줄 종류별 펼침 상태). 판본 1은 세 줄 구간에서 큰길을 빼 `[shortest, accessible]`(그 구간에서 1.19가 종전에 받던 모양)로 자른다. 그 밖의 값은 400. 봉투의 뜻이 다시 바뀌면 새 값을 쓴다.
- 안내 중 전환·대안 프리뷰의 대상은 **다른 줄 중 계단 회피 우선**(Kit `WalkLineKind.switchAlternate` ↔ 안드로이드 `:kit`, 호출부가 고른다) — "첫 다른 줄"이면 세 줄 화면에서 계단 회피로는 영영 전환할 수 없다. 줄 경로엔 `stepFree`·`stepFreeNotice`·스텝 0 유사 문장이 없다(위원장이 지운 부재 사유 문장이 본문으로 되살아나는 경로를 구조로 막는다).
- ⚠ **한 응답 안에서 provider를 섞지 않는다**: 첫 줄이 Tmap 폴백이면 카카오 줄(큰길·계단 회피)을 싣지 않고(카카오 키가 있는데 최단이 Tmap으로 넘어간 경우 두 줄은 요청 성공 여부와 무관하게 `failedLines`로 싣는다. 키가 없어 Tmap이 첫 줄인 것은 실패가 아니다), `alternatives=1`도 추천이 카카오인데 최단만 Tmap이면 `shortest`를 비운다. 두 provider의 거리를 나란히 놓으면 "최단이 더 긴" 역전(조사 §4, 서대문 연희 +39%)이 돌아온다.
- ⚠ **줄 목록은 세 모드를 같은 원좌표로 부른다**(`preciseCoords`, 카카오 provider의 기본값 없는 인자). 반올림은 upstream 좌표 자체를 바꿔(셀 약 11m) 같은 길이 "최단 852m / 계단 회피 848m"로 나올 수 있다. 단일 조회(안내·옛 화면)는 종전대로 `ACCESSIBLE`만 원좌표.
- 3-state: 첫 줄 throw는 502, 카카오 줄(큰길·계단 회피) throw는 그 줄만 흡수(각 10초 예산 — 병렬, provider 8초 abort에 정규화 지연까지 얹은 상한이라 클라이언트 15초 안에서 첫 줄을 잃지 않는다), 싣는 줄이 0개인데 실패가 섞였으면 502(`[]`는 "경로 없음"만). ⚠ E52부터 줄의 부재가 정상 결과의 다수라 흡수한 실패는 판본 2 응답의 additive `failedLines`로 싣고 화면은 줄 목록 끝의 한 문장으로 말한다(위원장 판정 2026-09-30 (나), spec §0-2) — "같은 길이라 뺐다"와 "불러오지 못했다"를 뭉개지 않는다. 실패는 요청 실패(주석 예외 포함)와 위 provider 혼합 금지로 버린 카카오 줄뿐(같은 길·경로 없음·계단 문구는 실패가 아니다), 판본 1(1.19)은 봉투 그대로.
- ⚠ **빠진 줄의 자리는 "같은 길"만이 아니다**: 계단 회피 줄이 없는 화면에는 카카오가 계단 없는 길을 찾지 못한 구간(조사 재생 1줄 10곳 중 2)과 조회 실패도 섞인다 — 한 줄 화면을 "계단 없는 길"의 증거로 쓰지 말 것(spec §1-1).
- ⚠ **접힌 줄은 그 세션 모드도 접힌다**: 계단 회피가 큰길·최단과 같은 길이라 빠진 구간에서 "큰길 경로"·"최단 경로"로 시작한 세션의 재조회는 `BROAD_FIRST`·`SHORTEST`라, 걷는 중 두 길이 갈리면 계단이 든 길을 말없이 받을 수 있다(E42에서는 `accessible=true` 세션이었다). 판정 ②③의 직접 결과로 알고 받는 대가이고 실보행 관찰 항목이다(spec §1-1).
- **기하 응답(`includeGeometry=1`)에만 `kind`를 싣는다** — 받은 경로의 성질이다(계단 회피 요청이 큰길로 내려가면 `broad`, Tmap 기본 경로는 `recommended`, 계단 문구가 남은 계단 회피 응답은 부재). iOS 안내 중 전환·프리뷰 이름이 이것을 쓴다(요청한 줄 이름은 폴백). 브리핑 응답은 byte-identical.
- 안내 요청은 줄 종류의 투영이다(새 파라미터 없음): 최단 → `variant=shortest`, 계단 회피 → `accessible=true`, 큰길·추천 → 파라미터 없음. 계단 회피 세션의 재조회가 큰길로 내려가면 기존 `stepFreeNotice` 1회 통지가 그대로 말한다(조회 화면 줄에서 지운 문장과는 층이 다르다).
- 호출량: 조회 1회당 카카오 도보 **3건(최단·큰길·계단 회피 병렬, 조건 없이, E52)** — E42 판본은 2건 + 계단 회피 부재·계단 잔존 때 큰길 1건(조사 표본 평균 2.1건)이었다. `lines=1`도 같은 3건이다(줄 수 상한은 조회 뒤에 자른다). 조회 화면 Tmap 0건. 쿼터 풀은 dodo-planet과 같은 카카오 앱(REST 키) `walk.json` 일 1,000건이지만 dodo는 카카오 도보를 부르지 않는다 — 2026-09-23 콘솔 기준치 하루 12~15건이라 3건/조회로 늘어도 여유가 크다. 카카오는 유료 전환 미신청이라 초과는 과금이 아니라 오류이고, 그때 첫 줄은 Tmap 폴백·카카오 줄은 흡수라 화면이 최단 한 줄로 줄어든다(`usage-report.mjs` "걱정 불필요").

### 봉투·폴백
- envelope는 top-level `route` **단수** + `status`. 경로 불가는 `TOO_FAR_AWAY`·`ROUTE_RESULT_NOT_FOUND`만 null이고 **미관측 status·스키마 위반은 throw**(fail-closed).
- **폴백은 카카오 throw 시에만 Tmap**이다. null은 폴백 없이 null이 정본. 폴백 시 좌표 포함 `console.warn`(Vercel 로그로 폴백률 관측).
- **기하 응답(`includeGeometry=1`)은 출발점 재시도를 지난다**(A70 2026-10-19, spec `2026-10-19-reroute-start-gap-design.md` §1, 위원장 판정 Q1, 서버 층이라 웹 배포로 정식판에도 닿는다): 카카오 첫 점이 요청 출발점에서 `ORIGIN_GAP_RETRY_M`(30m, 앱 도보 채택 문턱과 같다) 밖이면 Tmap으로 한 번 더 받아 첫 점이 가까운 쪽을 쓰고(동률 카카오, 재시도 실패·null·`ORIGIN_RETRY_TIMEOUT_MS` 4초 초과 abort는 카카오 유지 — 성공한 카카오 응답 뒤에 직렬로 붙기 때문), 그 뒤에도 30m 밖이면 additive `originGapM`(정수 m)을 싣는다(최종 응답 한 자리 `withOriginGap`). 계단 회피는 재시도하지 않는다(Tmap엔 동등 모드가 없어 안전 옵션이 조용히 떨어진다), en·Tmap 폴백 응답은 다른 provider가 없거나 이미 답했다 — 셋 다 거리만. 브리핑 응답·줄 목록은 바이트 동일. 재시도 로그는 거리만(`kakao=…m tmap=…m`, 좌표 금지). 실호출 게이트 `scripts/verify-walk-origin-gap.mjs`(비공개 사례는 `ORIGIN_GAP_CASES`): 재시도 8회(비공개 7·공개 1) 전부 Tmap이 더 가까웠다(237m → 6m). 자동차 경로엔 두지 않는다(출발점이 가장 가까운 차도라 멀어지는 것이 정상).
- 게이트는 `hasWalkRouteKeyFor(lang)`(ko=kakao∥tmap, en=tmap 단독 — E16 축3 2026-08-23). 라우트·page가 이것을, 채팅 declaration + router 이중 방어는 ko 산문 정본이라 `hasWalkRouteKey()`를 쓴다 — **ko 경로에 `hasTmapKey` 단독 게이트 금지**(카카오 키만 있는 배포에서 도보가 죽는다).
- 거리·시간은 provider에서 `Math.round`(iOS 엄격 Int 디코딩 방어).
- **언어가 provider 선택을 정한다**(E16 축3, 2026-08-23): `lang="ko"`는 카카오 기본 + Tmap 폴백, `lang="en"`은 **Tmap 단독·폴백 없음**. en에서 카카오로 내려가면 "가용성 폴백"이 아니라 한국어 문장이 나오기 때문이다. en 파이프라인은 `rewriteWalkBriefing`(ko 재작성)을 타지 않고 `buildEnBriefing`(구조화 필드 → 영어 문장)을 탄다. 계단 회피는 카카오 전용 축이라 en은 항상 `unavailable`이고, 그래서 비-ko 줄 목록은 `[recommended, shortest]`라 계단 회피 줄이 없다.
- **en 조각(`parts`)은 방향을 품은 행동절에만 싣는다**(A58 잔여 2026-10-05, ko 판본 2와 같은 게이트 `wording=2` ∧ `includeGeometry=1`): 회전(12~19, 거리가 있을 때)은 `body` = "Walk 90m along …", 방향 박은 횡단(212~217)은 `body` = "Cross the crosswalk, then walk …"이고 `turn`은 행동절 그대로다(소비자는 `turn`을 읽지 않는다). 211·시설·직진·도착은 조각이 없다. 스토어 2.1(`49c47afb`)은 `body`를 되읽기·진행 상황·횡단 윗줄·재조회 머리말 뒤에만 쓰고 `stepTextSaysDirection(action:hasBody:)`이 조각이 있으면 머리말을 단다 — 머리말(사용자 진행 방위 기준) + 방향 뺀 `body`라 방향을 한 번만 말한다. 실호출 게이트 `scripts/verify-en-walk-parts.mjs`(8경로).
- **Tmap 본문은 `readTmapJson`(Response) → `parseTmapJson`(문자열, 날 제어 문자를 공백으로) 한 벌을 지난다**(A62, `src/lib/providers/tmap-json.ts`, 보행자·자동차 공용): Tmap이 POI 이름 둘을 날 NUL로 이어 문자열 안에 넣어 `res.json()`이 통째로 실패하고 en 도보가 502가 됐다.
- **Tmap 응답 귀속 규칙**: 한 Point 뒤에 LineString이 둘 이상 붙을 수 있고, 문장이 말하는 거리·도로명은 **첫 구간**의 것이다(30경로 435스텝 실측 — 합으로 읽으면 48건이 어긋난다). `pathCoords`는 종전대로 전부 귀속한다. 이 가정은 `pedestrian-guard.ts`의 거리 대조가 런타임에 증명한다(en 전용 옵트인, `guard` 플래그).

### 낭독 문장 재작성 (`rewriteWalkGuidance`)
**서버가 만든 문장이 정본이고 소비자는 재조합하지 않는다.** 2026-08-07 위원장 판정으로 종전 "provider 원문이 정본" 계약을 뒤집었다(판정 기준은 가독성·일관성. 원문이 거리를 39% 침묵했고, 괄호 도로명은 SR 구두점 설정에서 사라지며, "왼쪽길로"가 명사처럼 읽혔다).

- 결과 틀: **`{어디서} {어느 쪽으로 돌아} {어디까지} {길}을 따라 {거리} 이동`**. 교량도 같은 틀("교량을 따라 260m 이동" — "이동, 교량 진입"은 올라선 뒤 걷는 순서가 뒤집혀 들린다).
- 횡단보도·지하보도만 `{거리} 이동, {시설} {N}개 이용`. **개수는 2 이상일 때만** — "1개"는 개수 정보가 아닌 데다 아래 병합 게이트를 잘못 열어 단일 횡단보도의 신호기 주석을 지운다.
- ⚠ **미매칭 문장은 원문 그대로 통과**(fail-safe: 새 문형이 와도 그 문장만 종전 낭독).
- ⚠ 단 **마지막 "…이동" 폴백은 미매칭 문장 전부를 대상으로 삼으므로 "이미 거리를 말하는가" 가드가 필수**다(`HAS_DISTANCE` — 표준 m·km보다 넓게 한글 단위까지 본다). 없으면 "100미터 이동"이 "100미터 100m 이동"이 된다. 폴백을 "역사 내 이동"으로 **좁히지 말 것** — 어미가 다른 실제 문장들("엘레베이터를 이용하여 강동역으로 이동")이 같은 폴백으로 거리를 얻는다.
- ⚠ **도로명 조사는 받침으로 계산**한다(실측 58종 중 받침 있음 9·없음 49라 어느 쪽으로 고정해도 다른 쪽이 전부 틀린다). 한글이 아니면 삽입을 포기하고 괄호째 보존.
- ⚠ **재작성 정규식은 `이동(…)$` 앵커가 핵심**이다. 괄호를 훑는 방식이면 "삼성역 2호선 7번출구(임시폐쇄)"가 "임시폐쇄를 따라"로 나간다(실측 유일 예외이자, 괄호 2개 문장에서 마지막 것만 도로명인 근거).
- ⚠ **이름 있는 캡처 그룹 금지**(tsconfig target ES2017).
- **단계 번호는 원본 인덱스 기준**(웹 `<ol>`·CLI `"1. "`). 앱(iOS·안드로이드)의 길찾기 브리핑과 안내 시트 진행 상황 목록은 자동차·대중교통 행처럼 번호를 붙이지 않는다.

### 음향신호기 주석
라우트·채팅은 `getWalkRoute`만 호출한다(provider 직접 금지). description "횡단보도" 포함 + **병합 스텝 아님** + 후보점(카카오 `pathCoords` 폴리라인 전체 or Tmap `coord` 1점) 중 40m 내 seed 존재 시 ", 음향신호기 있음"을 흡수한다(분포 32.5m 이하 vs 91m 이상 완전 분리 실측, 병합 스텝은 특정 불가라 침묵 — positive-only).

- ⚠ 병합 판정은 **원문형 "N개의"와 재작성본 "횡단보도 N개" 둘 다** 막아야 한다. 재작성이 "2개의"를 "2개"로 바꾸므로 원문형만 보면 이 게이트가 조용히 열려 신호기 없는 횡단보도에 "있음"이 붙는다.
- ⚠ **파이프라인 순서가 계약이다: 재작성 → 주석.** 뒤집으면 주석이 먼저 붙어 재작성 정규식의 `$` 앵커가 깨진다. 그 순서는 `getWalkRoute`를 통과하는 테스트로만 검출된다 — 두 단계를 테스트가 직접 조합하면 순서를 테스트가 정해 버려 변이가 안 잡혔다.
- step `coord`·`pathCoords`는 응답 전 제거한다.

### 판본 2 문장과 횡단 방향 (`wording=2`, E62)

spec `2026-10-03-crosswalk-guidance-design.md` §1·§3, 문안 정본 `2026-10-03-guidance-wording-confirmed.md`.

- **판본은 옵트인이다.** 미지정 응답은 byte-identical(판본 1) — 스토어 iOS 2.0·1.19가 받는 계약이다. 2.0·1.19는 40m 이상 스텝의 주기 통지에서 횡단 문장을 15초마다 되읽어(`GuideText.periodicWalk` 횡단 분기), 새 문장이 가면 차도 위에서 "9시 방향으로 도세요"를 듣는다(§1 근거). 판본 2를 보내는 쪽: 웹 `walkRouteUrl`(조회 줄 목록·안내·WebMCP) · iOS Kit `RouteService`(`walk`·`walkLines`) · 채팅 도구 · CLI/MCP 카탈로그 `implicitQuery` · 안드로이드 `:kit` `RouteService`. `alternatives=1`(옛 조회 화면)은 판본 1 고정이고 `wording=2`와 조합하면 400.
- ⚠ **판본 1 경로를 고치지 말 것.** 판본 2는 `rewriteWalkBriefingV2`(경로 단위 — 방향은 직전 스텝의 기하가 필요하다)이고 판본 1 `rewriteWalkBriefing`과 갈라져 있다. 스토어 빌드가 사라지면 판본 1을 지운다.
- **방향 원재료는 경로 좌표다**(카카오는 회전 코드를 주지 않는다). 기준 방향 = 직전 스텝 끝부터 거슬러 처음 만나는 10m 이상 선분(`walk-crossing.ts` `referenceBearing`) — ⚠ 끝 10m 보간으로 바꾸지 말 것: 카카오는 직전 스텝 끝에 연석 쪽 3~9m 꼬리를 자주 달아(코퍼스 19/81) 15%의 분류가 바뀐다. 상대 방위 ±30° 안은 `crossingClock` 12("진행 방향 그대로"), 6은 "뒤로". 지하보도는 방향을 싣지 않는다.
- **병합 횡단("N개의 횡단보도")은 확실할 때만 나눈다** — 8m 이상 선분만 보고(섬 위 짧은 선분은 무시) 30° 미만으로 이어지는 것을 한 횡단으로 이은 덩어리가 정확히 N개일 때(`splitMergedCrossing`, 코퍼스 15곳 중 8곳). 나누면 조각마다 `pathCoords`(경계 꼭짓점 공유)·거리 비례 배분(합 보존)·`crossing`·`action`이 서고 `waypoint.stepIndex`를 민다. 조각에는 신호기·차로 수 주석을 붙이지 않는다(내부 표식 `noCrossingNote` — 같은 교차로 신호기 하나가 40m 안 모든 조각에 붙는다). 못 나누면 "…횡단보도 2개를 연속으로 건너세요. 전체 길이 N m"(위원장 판정).
- **조각 필드 `parts{turn, body}`·`crossingClock`은 `includeGeometry=1` ∧ 판본 2에만.** 두 주석 단계(`annotateAudioSignals`·`annotateCrosswalkInfo`)가 꼬리를 `description`과 `body`에 함께 붙인다(`withTail`). 판본 2가 문형을 알아본 스텝은 `actionResolved`(내부 표식)로 분류기를 건너뛴다 — 지명 속 "횡단보도"가 crosswalk로 분류되던 함정이 판본 2에서 사라진다. 폴백 문장(교량·거리만 끼워 넣기·미매칭 원문)은 종전처럼 분류기를 탄다.
- **건너는 길 이름은 판본 2의 일부다**(2026-10-05 정식판 졸업, 옵트인 없음): 판본 2를 받는 소비자 전부(iOS·웹·안드로이드·채팅·CLI/MCP)가 같은 문장을 받는다. 2.1 실험판이 보내는 옛 옵트인 `crossingRoad=1`은 서버가 읽지 않는다. 가드 `e62-crossing-road-gate.test.ts`가 플래그 식별자 0건·클라이언트 송신 0건·서버 무독을 센다. 직각 안팎(60~120°)·12m 이상·직전 스텝이 이동 문장일 때 그 원문 괄호 도로명. 분해 첫 조각은 가장 긴 조각일 때만. 12m 하한은 코퍼스에서 짧은 횡단에 큰길 이름이 붙은 17건(모퉁이를 돌아 옆길을 건너는 경우)을 거른다. ⚠ **카카오 괄호 도로명은 그 이동 스텝 첫 구간의 도로다**(A65 실측: 서울시청 앞 45m 횡단보도가 세종대로20길로 들어섰다 세종대로 보도로 꺾은 쪽에선 "세종대로20길", 반대쪽에선 "세종대로"). 그래서 직전 스텝이 안에서 꺾였으면 이름을 싣지 않는다(`walk-crossing.ts` `roadLabelHoldsToEnd`: 기준 선분 앞의 10m 이상 선분이 모두 기준 방위 ±45° 안일 때만, 기준 선분이 없으면 싣지 않는다). 직선 스텝 안에서 도로명이 바뀌는 경우는 기하로 못 거른다(코퍼스 0건). 추론 품질은 출시 뒤 관찰(BACKLOG §2 E62 ⑥).
- **Tmap 폴백 스텝엔 기하 판정을 하지 않는다**(`geometry: provider === "kakao"`) — 그 기하는 다음 결정 지점까지의 LineString이다.
- **시계 함수는 한 벌이다**: `clock-direction.ts` ↔ Kit `ClockDirection.swift` ↔ `:kit` `ClockDirection.kt`(공유 fixture). E63 이탈 문장도 같은 함수를 부른다(다시 만들지 않는다).

### 횡단보도 차로 수·도로 폭 주석 (`annotateCrosswalkInfo`, E8)
전국횡단보도표준데이터(15028201) 정적 seed(`src/lib/data/crosswalks.json`, `scripts/build-crosswalk-seed.mjs`, 이용허락 제한 없음)로 **단일 횡단보도 스텝**에 `, {N}차로, 도로 폭 {M}m`를 덧붙인다. **있는 곳만 말하고 없는 곳은 침묵**(위원장 2026-08-16 — 수식이라 3-state 대상이 아니다). spec `2026-08-23-crosswalk-lanes-length-design.md`.

- **판정은 `matchCrosswalk`(`providers/crosswalks.ts`) 3중 게이트 전부 통과일 때만**: ①스텝 폴리라인 양 끝 중점에서 30m 안 ②seed 연장과 구간 길이 차 ≤ max(5m, 0.4·구간) ③남은 후보의 차로 수 동일·연장 차 ≤ 2m(최근접 채택). 근거: 이 데이터는 **교차로의 횡단보도 여럿이 한 점에 겹쳐 등록**돼 있어(좌표 4,833곳 중복, 3,425곳 값 불일치) 최근접 1건은 어느 횡단보도인지 모르고, 틀린 차로 수는 침묵보다 나쁘다. 길이 축이 겹친 후보를 가른다(실측 22건: 주석 8·침묵 14, 오탐 0). 상수를 풀면 교차로 옆 횡단보도의 값이 붙는다.
- ⚠ **Tmap 경로는 provider 게이트로 침묵**(`annotateCrosswalkInfo(…, provider)`, 기본값 없음): 비기하는 `coord` 1점이라 구간 길이가 없고, 기하 요청은 Point 스텝에 다음 결정 지점까지 LineString이 붙어 2점이 되지만 그 길이는 횡단 길이가 아니라 길이 축이 우연히 열린다. 병합 스텝(`MERGED_CROSSWALK`)도 침묵.
- ⚠ **"도로 폭"이라는 이름은 벌거벗은 수치 금지 판정의 적용이다** — 재작성 문장이 이미 "횡단보도 길이 21m"(보도 간 스텝 거리)를 달고 있어 맨몸 "15m"를 덧붙이면 한 문장에 길이가 둘로 들린다. 연장은 차도 폭이라 다른 값이다.
- **파이프라인: 재작성 → 음향신호기(`keepGeometry=true`) → 차로 수(기하 제거·통일 담당) → 행동·횡단 투영(`attachStepActions` — `action`+`crossing`, E16 축3·A26. 둘 다 `includeGeometry` 응답에만 실린다).** 음향신호기 단계에 기하 제거를 되돌리면 차로 수 단계가 전량 침묵한다. 순서를 뒤집으면 재작성 `$` 앵커가 깨진다(변이 주입으로 검출 확인).
- 커버리지는 63개 시군구·서울은 동작구뿐이라 서울 대부분에서 구조적으로 침묵한다. 실호출 게이트 `scripts/verify-crosswalk-annotation.mjs`(동작구 "붙는다" + 길동 "침묵").
- seed 갱신은 반기 데이터라 연 1~2회 수동. 빌드 가드는 전부 throw(총건수·한국 상자·파싱률·시도 수·연장 1~60m).

⚠ **이것은 3-state 불변식의 예외가 아니라 적용 대상이 아닌 축이다.** 3-state가 지키는 것은 "0대"와 "정보 없음"과 "조회 실패"가 **사용자의 행동을 가르는** 자리(도착·진료·시설 유무)다. 차로 수는 이미 안내되는 횡단보도에 **덧붙는 수식**이라, 없을 때 취할 다른 행동이 없다. 신규 코드에 이 판정을 복제하기 전에 그 도메인이 어느 쪽인지 먼저 가른다. **점자블록 seed 목적은 기각**: 주 생활권에 **0건**이다(강남역·서울시청·길동·강동구청 반경 1km). 서울에서 Overpass를 보강할 여지가 애초에 없다(E8).

### 계단 회피 모드
`accessible=true`(그 외 값 400) → `route_mode=ACCESSIBLE`. 응답 `stepFree`는 `"applied"|"no_stepfree_route"|"unavailable"`(요청 시 필수·미요청 시 부재 = 스키마 byte-호환). applied는 계단 guidance 존재 시 선언 금지(fail-closed), 무계단 부재 시 기본 모드 재호출.

- 미적용이면 서버가 안전 문장을 결정론 전달하는데 **채널이 소비자 종류로 갈린다**: 산문 소비자(브리핑·채팅·CLI)에겐 `steps[0]` 삽입, `includeGeometry=1` 구조화 소비자에겐 **유사 스텝 없이 `stepFreeNotice` 필드로만**.
- ⚠ 기하 응답에 기하 없는 스텝을 넣으면 `buildGuideRoute`(웹 `route-geometry.ts` · Kit `RouteGeometry.swift`)가 **경로 전체를 거부**해, 계단 회피가 가장 필요한 순간에 상세 안내가 조용히 간략으로 강등된다. UI 별도 문구·live region 금지.
- **실시간 안내 조회에도 계단 회피가 실린다**: 값은 봉인하지 않고 **조회 시점에 읽는다**(값은 조회 시점에 요청한 줄 종류에서 온다 — E42로 토글이 없어졌다). 통지는 **열화 상태로의 전이**에서 1회이며 시작·재조회 발화와 **한 문자열로 결합**한다(두 번 내보내면 배칭이 앞을 삼키거나 뒤가 앞을 끊는다).
- ⚠ **통지의 신호는 상태 분류가 아니라 `stepFreeNotice`의 존재다.** 알려진 셋으로 분류되는지로 가르면 서버가 넷째 상태를 추가하는 순간 문장이 와 있는데도 iOS만 침묵한다(웹은 낭독 = 플랫폼 불일치). 중복 통지는 **원시 문자열**로 막고, 열화인데 문장이 비어 오면 기준을 갱신하지 않는다.
- ⚠ **iOS는 발화 성공 시점에만 소비한다**: 백그라운드 게이트에 걸린 통지는 `pendingStepFreeNotice`로 남겨 전경 복귀 때 갚는다. 세션에 1회뿐인 안전 경고라 다음 fix가 대신 말해 주지 않고, `missedAnnouncement` 복귀 재생은 그 사이 도착한 fix가 `statusText`를 덮어써 통째로 유실된다.
- ⚠ **안전 관련 인자에 기본값을 두지 말 것**(`RouteService.walk`·`walkRouteUrl`·`DistanceBeacon` prop·`BeaconModel.toggle` 전부 required). 백로그 A4가 정확히 그 기제에서 나왔고, 기본값을 없애자 컴파일러·타입 검사가 누락 7곳을 즉시 잡았다.

### 캐시·쿼터
IP 레이트리밋 60초 10회 + fetch 단위 `revalidate 300`(카카오, GET이라 Authorization 헤더 무관 캐시 유효·200만 캐시라 장애 미고착. Tmap은 `revalidate 3600`을 적지만 POST라 실효). ⚠ **카카오 응답 보관은 300초가 상한이다**(2026-10-03 위원장 판정, BACKLOG §9 "카카오 응답 캐시 약관 질의": 주소 `kakao-address`·도보 `kakao-walk`를 장소 검색과 같은 300초로. 데브톡 운영자 답변 "실시간 호출이 아닌 형태로는 이용할 수 없습니다"가 종전 판정 뒤에 나왔으나 공식 공지가 아니라 캐시 제거까지는 가지 않았다). 가드 `kakao-cache-ttl.test.ts`가 카카오 엔드포인트를 부르는 provider의 `revalidate` 리터럴 전수를 본다. ⚠ **실시간 안내(기하 포함) 요청은 `noStore`로 캐시를 우회한다**(`kakao-walk.ts`) — 세션 전용 실시간 데이터를 revalidate에 태우면 "세션 한정 메모리 보유, 저장 아님" 약관 판단과 모순(spec 2026-08-03 §7.2). 되돌리지 말 것. ⚠ **카카오 앱 유료 전환 미신청 유지** — 초과=오류=폴백이라 비용 상한이 구조적으로 0원이다(신청은 하드 스톱).

길찾기 뷰(`DirectionsView`)는 `?dir=` 동기화에서 현재 위치를 `cur` 토큰으로만 쓰고 좌표를 직렬화하지 않는다(2026-08-22 N4부터 `via` 토큰이 함께 실린다 — `serializeDir(from, to, via)`). **경유지(`via`)는 응답 `waypoint{stepIndex,coord}` 하나로만 드러나고 스텝 문장은 불변이며, provider가 경유지 표지를 못 찾으면 throw한다**(카카오 도보는 파라미터 이름이 틀려도 200 정상 응답이라 URL 단언 `route-waypoint.test.ts`가 유일한 가드). 계약 전문은 이 문서 아래 §경유지(`via`)는 응답 `waypoint{stepIndex,coord}` 하나로만… 절과 spec `2026-08-22-waypoint-server-web-cli-design.md`.

---

## 대중교통 (`odsay` + `odsay-select` + `bus-service-hours` / `/api/route/transit`)

### 승차 후보의 활성화 차단 술어는 `unreachable` 하나이고 급행 판정은 ID가 정본이다

**승차 후보의 활성화 차단 술어는 `unreachable` 하나이고 급행 판정은 ID가 정본이다**(A16 L1, 2026-09-02, spec `2026-09-02-transit-trend-tone-and-express-gate-design.md` §4): `classifyBoardingCandidates` ↔ `classifyTransitBoardingCandidates`의 `unreachable`(종착 앞 / 급행 통과)이 null이 아니면 버튼을 만들지 않고, 선택 진입점(iOS `board(item:)`·웹 `boardCandidate`)도 `unreachableReason`으로 다시 거른다 — 버튼 유무에만 기대면 다른 호출 경로가 통과 급행을 잠근다. 급행 판정 `expressVerdict`는 `expressStopIds` ∧ `alightStop.stationId`가 있으면 ID로 끝내고(정규화 없음), 이름 폴백은 자격 둘(하차역이 `viaStops`와 조인·집합이 `viaStops`와 이름 공유)을 지나야 `skips`다 — ⚠ **차단은 근거가 조인된 이름·ID에서만 나온다**(별칭 하나가 곧 거짓 "서지 않습니다"가 되므로 자격 미달·집합 부재·빈 집합은 전부 `unknown` = 종전 `expressCheck`). ⚠ 근사 잠금([이미 탔어요])은 하차역 도착 목록에 통과 급행이 나타날 수 없어 후보 판정이 없는 대신, 급행 집합이 있는 노선에서 `needsExpressPrompt`로 "급행인가요?"를 한 번 묻고 `declaredExpressVerdict`(같은 `expressVerdict` 재사용)가 `skips`면 잠그지 않는다(2026-09-02 위원장 판정, spec §6). 급행 선언 잠금은 하차역 목록의 급행 항목**만** 잡는다 — 완행 폴백을 두면 더 가까운 완행 잔여로 카운트다운이 나가고 급행이 잡힐 때 "기준 차량 교체"가 거짓으로 난다. 출구 번호(E25)는 **확정 도착 통지와 하차역 행에만** 붙이고 추정 도착엔 붙이지 않는다(서버가 역 밖 하차에만 싣고 소비자 `validExitNo`는 이중 방어).

### 버스 노선 집합은 첫 항목이 leg 자신이고, 고르면 leg가 그 노선으로 바뀐다

**버스 노선 집합은 첫 항목이 leg 자신이고, 고르면 leg가 그 노선으로 바뀐다**(E76, 2026-10-31, spec `2026-10-31-e76-bus-lane-set-design.md`): ODsay `subPath.lane[]`은 같은 정류소 쌍을 잇는 노선 묶음이다(종전엔 `lane[0]`만 읽었다). `TransitLeg.lanes`는 옵트인 `lanes=1`에만, 버스 leg에만, 둘 이상일 때만 실리고 **첫 항목 = leg 자신**(`lineName`·`serviceRouteId`)이 계약이다 — 예약 노선(「(예약)」)·운행 시간 밖으로 판정된 노선은 빼되 첫 항목과 판정 불가 노선은 남긴다(3-state). 대기 폴은 `routeId`(종전)와 `routeIds`(집합) 중 정확히 하나이고, 집합 폴만 항목에 `route`(TOPIS `busRouteId`)를 싣고 잔여순으로 정렬한다(`traTime` 정렬 금지). 웹·iOS 안내는 waiting 국면만 집합으로 폴하고, 후보를 고르면 `legWithLane`(Kit `transitLegWithLane`)으로 **세션 경로의 leg 자체를** 그 노선으로 바꾼 뒤 잠근다 — 상태 문장·통지·`phase=ride` URL이 전부 그 leg를 읽으므로 노선별 분기를 따로 두지 말 것. ⚠ 바꾸기는 `board` **전**이다(잠금 직후 즉폴이 옛 노선으로 나간다). ⚠ 탑승 변경 취소는 직전 잠금의 `routeId`로 leg를 되돌린다. 리듀서는 노선을 모른다(매칭은 `vehicleId`). 지방버스(TAGO) 집합은 키가 노선 번호이고 대기 폴(`routeNos`)에만 쓴다(E76 후속 ⓓ) — 줄은 버튼이 아니라 노선 교체가 없다.

### 버스 정류장 재기준은 leg 교체이고, 근사 잠금의 노선 번호는 유도 술어가 가린다

**서울버스 승차 중 [탑승 변경]의 정류장 선택은 표시 인덱스가 아니라 leg 교체다**(E76 후속, 2026-11-07, spec `2026-11-07-e76-followup-design.md`): 지하철 L3는 `boardOverride` 인덱스를 덧씌우지만, 서울버스 하차 폴(`phase=ride`)은 승차 정류장 `localId`로 하차 순번을 풀므로 새 정류장에서 다른 노선을 고르면 원래 승차 정류장 기준으로는 그 노선을 풀 수 없다. 그래서 `legFromStop`(Kit `transitLegFromStop`)이 승차·경유·정거장 수를 그 정류장부터로 바꾸고 집합을 지운 뒤 `lanesPending`을 세운다. 집합은 서버 `phase=lanes`(`trackSeoulLanes`)가 다시 센다 — 정류소 노선(`getStationByUid`) → 노선별 경유(`getStaionByRoute`) → 그 정류장이 **정확히 한 번** 나오고 뒤에 하차 정류장이 오는 노선만(순환·회차는 회차를 못 가르므로 뺀다), 응답은 지금 노선을 빼고 클라이언트가 `[지금 노선] + routes`로 조립한다(`lanesWithRoutes`). ⚠ 경유 조회는 인스턴스 메모리 하루 캐시 **뒤에** 하루 예산(`SEOUL_LANES_DAILY_MISS_BUDGET`)과 동시 요청 합침을 둔다 — 앞에 두면 캐시된 노선까지 막는다. 예산 소진·경유 실패는 그 노선을 빼고 `unverified`로 센다(모르면 다른 곳으로 가는 버스를 고르게 한다). ⚠ 재기준은 3분 보관 후보를 비운다(옛 정류장 차량을 지금 노선으로 잠그게 된다), 응답 반영은 세션·재기준 세대·waiting·같은 leg일 때만, 취소는 [탑승 변경] 직전 leg 스냅숏을 되돌린 뒤 노선을 맞춘다.

**근사 잠금의 승차 중 문장은 노선을 모르면 번호 대신 「버스」다**(E76 후속 ⓕ·ⓓ): 판정은 `rideLineUnconfirmed(leg, lock)`(Kit `transitRideLineUnconfirmed`) — 근사 잠금 ∧ 버스 ∧ (집합 둘 이상 ∨ `lanesPending`). leg에 표식을 저장하지 않고 상태에서 유도한다(탑승 변경·취소마다 지우고 세울 자리가 생긴다). `contextLine(isEn, leg, lineUnconfirmed)`의 세 번째 인자는 기본값 없는 필수다. ⚠ 지방버스 승차 중 폴은 집합이 아니라 추천 노선 하나다 — 집합 최솟값은 폴마다 다른 노선 버스로 튀어 리듀서가 카운트다운·임박 톤으로 읽는다(근사 기준 교체를 잔여 증가로만 안다).

### 승차 국면 지하철 상태줄은 `arvlMsg2` 원문을 "{stop}까지" 틀에 넣지 않는다

**승차 국면 지하철 상태줄은 `arvlMsg2` 원문을 "{stop}까지" 틀에 넣지 않는다**(A27, 2026-08-31 실승차 피드백 "충정로까지 전역 도착"): 지하철 `arvlMsg2`는 조회역(=하차역) 기준 **열차 위치 서술**이라 버스 완성 문장용 틀(종전 `messageFrame`, E39로 폐지)에 넣으면 뜻이 뒤집힌다. `subwayRidingMessage(arrivalCode)`(웹 `transit-guide.ts` ↔ Kit, 공유 fixture)가 3·4·5 → "다음 역 {stop}에서 내리세요."(A71) · 0 진입 · 1 도착 · 2 출발 · 99 생략(잔여 수가 말한다) · 미지 → 원문 그대로를 고르고, 상태 `lastArrivalCode`·이벤트 `arrivalCode`가 그 축이다(조립기 `arrivalStatusLine` ↔ Kit `transitArrivalStatusLine`의 코드 인자에 기본값 없음). ⚠ 대기 국면 후보(`approachFrame`/`approachFrameLine`)·내 주변 역 도착 목록은 완성 문장 정본 그대로 — riding 상태줄만이다. **버스 상태 문장은 E39로 갈라져 나갔다**: 서버가 `arrmsg1`을 변형하지 않고 클라이언트가 `parseBusArrmsg` 구조로 조립한다(§시내버스).

### 대중교통

**파이프라인 순서가 계약이다: 정규화(전체) → 강등(전체) → 선정(축 5개) → 축 라벨.** 순서를 바꾸면 운행 중인 유일한 경로가 목록 밖에 묻히거나 사라진 기준의 라벨이 붙는다. ⚠ **error 봉투가 2형**(객체·배열)이고 무효 키도 HTTP 200이라 `odsay-envelope.ts`를 거친다. ⚠ **ODsay는 출발 시각을 반영하지 않아** 운행시간을 조인해 강등한다. **강등 정렬 키는 `outside` 유무 하나다 — `unknown`은 정렬에 참여하지 않는다**(A21, 2026-08-25): 당시(A21) 선정 5개 절단과 결합해 강등이 곧 제외였고, TAGO가 노선째 0행인 4호선 경로가 하루 종일 사라졌다. 술어는 `odsay-select.ts`의 `isOutside` 하나(강등·축 제외 공유). ⚠ iOS `routeKey` 필수 디코딩 — **웹 배포가 앱보다 먼저**. ⚠ **급행 구간은 노선명이 다르다**(`"수도권 9호선(급행)"`) — `subwayLineCore`가 `(급행)` **한 토큰만** 벗겨 매핑표에 닿고, 안 벗기거나 넓게 벗기는 두 실패가 **같은 문장으로** 도달한다(§노선명 표기와 실시간 매핑). **실시간 안내 상태 머신(`transit-guide.ts` ↔ Kit `TransitGuide.swift`)의 "탑승"은 차량 선택이고 riding 승격은 앱이 한다**(2026-08-22 N3): `waiting → boarding → riding`에서 `boarding`은 승차 정류소를 계속 조회하며 선택 차량의 도착 관측 또는 사용자 선언으로만 riding이 된다 — 미등장을 탑승으로 추론하지 않고, 소비자의 승차 정류소 갈래 조건은 `waiting || boarding`이다.

수단 재조회(`pathType`)는 사용자가 누른 버튼으로만 나간다(E50). 이유 없는 대안은 0이다.

spec `2026-08-07-directions-view-restructure-design.md`·`2026-08-01-odsay-service-hours-design.md`.

### 파이프라인 순서가 계약이다
**정규화(전체) → 강등(전체) → 선정(축 5개) → 축 라벨.**

- 선정을 강등보다 앞에 두면 **선정 밖의 유일한 운행 중 경로를 영영 못 본다**(종전 `slice(0,3)`이 길동→서울역 무환승 370번을 7번째에 묻었다).
- 라벨을 선정보다 앞에 두면 강등이 1순위를 바꿨을 때 승격된 경로가 **사라진 기준으로 계산된 라벨**을 달고 올라온다. ⚠ 이 변이는 시간표 스텁이 빈 `Map`이면 강등이 no-op이라 검출되지 않는다 — 합성 테스트에 **강등이 실제로 순위를 뒤집는 케이스**가 있어야 한다.
- 축은 5개(최단·최소환승·도보 최소·버스만·지하철만, E50 2026-09-24)이고 **축 이름이 붙는 경로만 싣는다**(번호 채움 폐기 — 목록 길이는 1~6). `outside` 경로는 **모든 축 후보에서 제외**한다(접힌 disclosure 접근명에 운행 상태가 없어 권유 라벨이 못 타는 차에 붙는다). 동률은 축마다 2차 키, 끝까지 같으면 순위 순서 — 선정 결과가 순위 순서여야 라벨 단계가 같은 경로를 고른다. 절단 전 후보 수는 `totalCandidates`로 응답에만(UI 미표기). spec `2026-09-24-transit-alternatives-reasoned-design.md`.
- ⚠ **수단 축의 판정원은 `pathType` ∧ 구간 구성**(`vehicle`, 실호출 108경로 불일치 0). **재조회 제안 `requeryAxes`는 표시 집합이 아니라 강등 뒤 전체 후보로 판정한다** — 운행 종료라 축에서 빠진 버스만 경로가 후보에 있는데 표시 집합으로 판정하면, 버튼이 서고 누르면 서버가 이미 쥔 그 경로를 호출당 과금으로 다시 받는다. 재조회 응답은 그 수단의 1순위 하나이고 `routeKey` 접두가 다르다(`b0`·`s0` — 클라이언트가 본 목록에 합친다).
- ⚠ **옛 앱 호환은 `displayIndex`가 진다**: 스토어 Kit은 모르는 축을 무시하고 "대안 경로 N"으로 떨어지므로, 서버는 옛 앱이 아는 축(`fastest`·`fewestTransfers`)이 없는 대안에만 번호를 싣는다. 축 값은 더하기만 한다.
- 세션 추적·포커스 복귀는 배열 인덱스가 아니라 `routeKey`. ⚠ **iOS `routeKey`는 필수 디코딩이라 웹 배포가 앱보다 먼저 나가야 한다.**

### ODsay는 승차역을 지정받지 못한다

**ODsay는 승차역을 지정받지 못한다 — 역 좌표로 불러도 이웃 역 승차 경로를 1순위로 줄 수 있다**(2026-10-17 실호출 8건, `docs/research/RESEARCH-2026-10-17-e70-maasrp-probe.md`, 재현 `scripts/probe-odsay-maas.mjs`): 승차역을 지정하는 파라미터가 없고, `maasRP`도 택시·자동차 수단과 승차역 지정이 없어 쓰지 않는다. 역 좌표 → 역 좌표 조회에서 지정 역 경로는 후보에 있으나 1순위가 아닐 수 있다(아현 → 광화문 1순위는 애오개 승차). 그래서 지정 역 경로는 선정 **전** 전체 후보(`getTransitCandidates`) 위에서 이름 키 + 고른 역 좌표 500m + (있으면) 노선으로 찾고, 없으면 지하철만 재조회 1회다(E70, spec `2026-10-17-e70-mode-change-journey-design.md` §3.2·§4.3, 아래 §여정 조립과 출구 수집).

### 여정 조립과 출구 수집 (`/api/route/journey`, E70)

`src/lib/journey/assemble.ts` `getJourney`가 조회 셋(택시 앞 · 잘린 대중교통 · 택시 뒤)을 한 트랜잭션으로 묶는다. ko 전용, 부르는 곳은 iOS와 웹 길찾기, 채팅 도구 `plan_journey`다(봉인이 없어 레이트 리밋과 쿼터가 유일한 방어).

- **순서가 계약이다**: 후보 전체 → 지정 역(없으면 지하철만 재조회) → 추천(`selectTransitRoutes(ranked)[0]`) → 자르기 → 카카오 출구 → Tmap 비용 계산·예약 → Tmap 팬아웃 → 조립. 예약을 팬아웃 뒤로 옮기면 거절된 요청이 Tmap을 이미 썼다.
- **같은 역 = 이름 키 ∧ 정류 좌표 500m ∧ (양쪽에 노선이 있으면 같은 노선)**, 좌표 조건은 늘 건다. 정류 좌표는 `stops[0]`/`stops[끝]`이라 `includeStops`가 필수다. 500m의 근거는 `journey-station-pairs.json`(같은 이름·다른 노선 정류 45쌍, 복합체 최대 427m 잠실 < 500 ≤ 동명 이역 신촌 705m)을 테스트가 잠근다 — 새 표본이 그 부등식을 깨면 spec §4.3으로 돌아간다.
- **정류장 지정(E70-e, 옵트인 `stops=1`·`boardKind`/`alightKind=stop`, 미지정 응답 불변)**: 정류장 입력은 버스 leg에만 맞고(`isSameBusStop` = `busStopKey` 같음 ∧ 500m, 또는 이름 무관 50m `JOURNEY_SAME_STOP_M` — TOPIS는 같은 모퉁이의 「시청.덕수궁」·「시청앞.덕수궁」을 둘 다 주는데 ODsay는 한쪽만 쓴다, 37m 실측), 역 입력은 `stops=1`일 때 그 역 이름 정류장의 버스 leg에도 약하게 맞는다(`busStopNamesStation`). 강 맞음이 풀을 넘어 약 맞음을 이긴다: 전체 후보 강 → 지하철만(지정 쪽이 전부 역일 때) 강 → 받은 풀 약 → 버스만(`SearchPathType=2`) 약. 정류장에서 내리는 변형은 출구·승강장 조회 없이 egress `none`.
- **지금 탄 열차에서 출발(E71, 옵트인 `boardKind=aboard`·`boardDir`, 미지정 응답 불변)**: 「이미 그 역에서 그 방향 열차 안에 있다」는 입력이라 출발점은 역 좌표, 택시 앞 구간·추천 변형이 없다(맞는 경로가 없으면 대체 경로를 내지 않는다 — 다른 경로는 탈 수 없다). 맞음 = 첫 탈것이 지하철 ∧ 같은 역(위 규칙, 노선 `boardLine` 필수) ∧ `directionMatchesWayCode(boardDir, serviceWayCode) === true`(상행·외선 = 1, 하행·내선 = 2, 모르면 불일치). 못 맞으면 `variants: []` + `designatedMissing {side:"board"}`, 같은 역·노선의 반대 방향만 맞으면 `oppositeDirection: true`. 역 B를 함께 지정해 그쪽만 안 맞으면 지정 경로 + `side:"alight"`. `boardDir`는 aboard일 때만·그때는 필수(400). ⚠ aboard는 Tmap을 0회 쓰는 요청이 있어 Tmap 예약이 IP를 세지 못한다 — 라우트가 `chargeJourneyIp`로 요청마다 IP 버킷 한 칸을 먼저 쓴다(빼면 유료 ODsay가 IP 상한 없이 열린다). 앱은 방면 목록을 서울 실시간 도착의 `updnLine`으로 만들고(Kit `journeyAboardDirections`, 노선 비교는 `journeySameLine` — 카카오 힌트 `수도권1호선` ↔ 도착 `1호선`), 안내 시작 뒤 열차 후보를 같은 `updnLine`만으로 잠근다(분류는 방향 일치가 0이면 판정할 수 없는 방향 표기를 남기므로, 그 열차가 섞이지 않게). 실호출 게이트 `scripts/verify-journey-aboard.mjs`(표본마다 기대 방향 둘을 고정, 그 방향 열차가 도착 목록에 없거나 상한 거절이 있으면 FAIL).
- **정류장 이름 검색 `/api/route/journey/stops`**: 카카오 장소 검색은 시내버스 정류장을 찾지 못해(실측) TOPIS `getStationByName`(서울)과 TAGO `GetSttnNoList`(그 밖)를 이름으로 부른다. TAGO는 도시코드가 필요해 출발·도착 좌표에서 유도한다(`tagoCityCodeOf` 행정구역 표 + 서울 아닌 좌표는 근접 TAGO 정류소의 `cityCode` — 담양 좌표에 광주 버스 24가 온다). ⚠ 역지오코딩 null은 「미제공」이 아니라 `failed`다(`coordToRegionNames`는 HTTP 오류에도 null). TAGO 이름 검색은 부분 일치·좌표 없는 순서라 `totalCount`까지 최대 5페이지(2페이지부터 병렬) 모은 뒤 정렬, 상한이면 `truncated`. 성공한 이름 검색이 0이고 실패가 있으면 502. ⚠ TAGO는 동시 세션 한도를 HTTP 200 + resultCode 99(「가용한 세션이 존재하지 않습니다」)로 준다. 실호출 게이트 `scripts/verify-journey-bus-stops.mjs`(누적 상한 장부 `_live-calls.json`).
- **지하철만 재조회 후보는 routeKey 접두가 `s`**라 같은 경로도 키가 다르다. "지정 역 경로 = 추천"은 탈것 구성(수단·노선·승차·하차)으로 가른다.
- **자르기는 원래 합계에서 뗀 도보 분만 뺀다** — 거리 0 환승 통로는 legs에 없고 합계에만 있어, legs로 다시 더하면 사라진다(`trim.ts`).
- **출구는 번호별 질의만 된다**(`"{역}역 N번출구"`, n=1..8 병렬 묶음·3연속 미발견 중단·n≤25·반경 800m). ⚠ **질의 이름과 표시 이름은 다른 함수다**: 질의는 괄호 부기까지 뗀 `exitQueryStationName`(`총신대입구(이수)` → `총신대입구`), 문장의 `{station}`은 괄호를 남기는 `displayStationName`. 표시 이름으로 질의하면 0건이 조회 실패가 아니라 「출구 없음」(`kind: none`)으로 위장한다. 발견 판정(`hasExitNumber` → `exitNumberInDoc`)은 닫힌 출구도 번호로 세고, 해석기 `parseExitDoc`는 닫힌 출구를 버린다(같은 문법으로 맞추면 닫힌 출구가 이어진 역에서 수집이 일찍 멈춘다, A85). 해석기는 이름이 「번출구」로 끝나는 문서만 받는다(「4번출구(임시폐쇄)」 같은 닫힌 출구는 택시 타는 출구 후보가 아니다).
- **출구 이름 속 노선은 지역 접두가 없다**(`노량진역 1호선 9번출구`). `sameLine`은 한쪽만 비수도권 접두(`부산 2호선`)이고 다른 쪽이 맨 번호면 표 비교를 건너뛰고 코어로 본다 — 노선명 표는 맨 번호를 수도권으로 읽어 그 역 출구를 전부 걸러 낸다. 선정 단위는 (하차역, 하차 노선) 그룹이고 원시 수집만 하차역 단위로 공유한다.
- **3-state**: 출구 0건(조회 성공)은 300m 안에 택시 승강장이 있으면 승강장 하나(`kind: "stand"`), 없으면 하차 정류 좌표의 `kind: none`, 카카오 출구 조회 실패는 `lookupFailed: true` + 하차 정류 좌표 하나다 — 이때 승강장을 싣지 않는다(문장 「출구 정보를 불러오지 못했습니다. 내린 역에서 택시로 N분」의 N이 승강장 출발 값이 된다). 승강장 조회 실패는 승강장 없음(로그만, 선택 정보).
- **Tmap 예산은 호출 수다**: 비용 = 유일 택시 앞 목적지 + 유일 택시 뒤 출발 좌표, 상한 8, 넘으면 출구만 줄인다(기본 변형 그룹 ceil, 그룹당 최대 5). `reserveJourneyTmap` = 인스턴스 KST 일 200(먼저 무기록 판정) → IP 60초 16(`reserveCalls`, 모자라면 무기록 거절)이고, 일 상한이 이미 소진됐으면 라우트가 ODsay·카카오 전에 503 `budgetExhausted`이고, 이 IP 버킷이 이미 찼으면 같은 자리에서 429다(`journeyIpExhausted`, 무기록 판정. 남은 칸이 비용보다 모자란 경우는 예약이 가른다). 자동차 라우트 버킷(10)과 합치지 않는다(조회 직후 안내 시작의 상세 조회가 스스로 429). Tmap 실패 후보의 카카오모빌리티 폴백은 Tmap 예산 밖이다. ⚠ in-memory라 인스턴스별이고, 웹 공개 때도 외부 저장소로 승격하지 않기로 판정했다(E70-f ③ 2026-11-02). 웹 일 상한 503이 관측되면 다시 연다(BACKLOG E70 편승).
- **대중교통 구간의 출구 번호도 다시 고른다**(A85 §10): 고른 경로(`picked`)에서 택시가 대신하지 않는 쪽 끝의 출구와 경로 가운데의 출구(지하철에서 버스로 갈아타는 하차 등)에 대중교통 조회와 같은 판정(`applyExitChoice`)을 건다. 판정 표의 자리가 떼기 전 `legs` 번호라 **떼기 전 경로에 걸고**, 자르기가 뗄 출구는 판정하지 않는다(`isTrimmedExit`). 판정 표는 풀마다 `routeKey` 접두가 달라(`p`·`s`·`b`) 합친다. 판정은 출구 수집·Tmap 단계와 나란히 돌고 조립 전에 합치며, 실패·지연(도보 2초·단계 4초)은 ODsay 값이다. Tmap 예약은 바뀌지 않는다. 실호출 게이트 `scripts/verify-journey-exit-choice.mjs`.
- **카카오 출구·승강장 응답도 300초 상한**(`kakao-cache-ttl.test.ts`가 같은 provider 파일이라 덮는다). Tmap 택시와 여정 응답은 캐시하지 않는다(`no-store`, 라우트에 `use cache` 없음).
- **예선 실호출 게이트** `scripts/verify-journey-exits.mjs`(`--out` 저장·`--from-corpus` 무호출 재생): 역 11곳, 노선 거른 출구가 5개를 넘는 그룹만 전 출구 Tmap 대 예선 5개를 비교한다. 측정하지 못한 그룹·Tmap 폴백 응답은 통과로 세지 않는다. 운영 감축 폭 k=3·2 놓침은 참고로 보고한다(2026-10-17: 5·3 놓침 0, 2 놓침 1 — BACKLOG E70 편승).

### 봉투
⚠ **error 봉투가 2형이다**(`odsay-envelope.ts`가 흡수): 경로 없음(-98)은 객체 `{code,msg}`, 인증 실패(500)는 **배열** `[{code,message}]`이고 **무효 키도 HTTP 200**이다. `data.error.code`를 직접 읽으면 배열에서 `undefined`가 되어 코드 판정이 무력화된다. `result.path`가 배열이 아니면 **throw**(0건과 조회 실패를 뭉개지 않는다). 환승도보 `{distance:0}` leg는 제외.

**URI(도메인) 식별**: 서버 fetch가 `ODSAY_REFERER`(`https://gildongmu.dodoplanet.space/`, 2026-09-23 Flex 앱 전환)를 Referer로 싣는다(IP 무관 — Vercel 가변 IP 해소). ⚠ ODsay 키는 발급 시점 플랫폼에 묶여 Server 키에 URI를 추가해도 referer 식별이 안 되므로 URI 전용 앱 키여야 한다.

### 노선명 표기와 실시간 매핑 (`subwayLineCore` → `subwayIdForOdsayLine`)

ODsay 지하철 `lane[].name`은 **급행 운행 구간에서 별도 표기**를 쓴다: 완행 `"수도권 9호선"`, 급행 `"수도권 9호선(급행)"`(실호출 2026-08-23). 그 이름은 두 곳으로 간다 — 화면 표시와, 서울 실시간 API의 `subwayId`를 찾는 매핑표(`ODSAY_SUBWAY_LINES`)다. `subwayLineCore`가 후자를 위해 `"수도권"` 접두와 구분자를 벗기는데, **여기에 `(급행)` 한 토큰 제거가 함께 있다.**

양쪽으로 틀릴 수 있고 **두 실패가 사용자에게 같은 문장으로 도달한다**:

- **안 벗기면**: 매핑 미스 → `subwayIdForOdsayLine`이 `null` → `classifyTrackMode`가 `null` → **급행 경로만 실시간 안내가 통째로 열리지 않는다**(2026-08-23까지의 실제 동작이자 A16 L1의 지배적 경로였다). 화면은 "추적할 수 없습니다"라고만 말해 정직한 미커버와 구분되지 않는다.
- **넓게 벗기면**(`\(.*\)`): 공항철도 `"(직통)"`처럼 **실시간 도착 피드에 축이 아예 없는 등급**까지 매핑된다. 그러면 정직한 "미커버"가 **영원한 "미등장"**으로 바뀌는데, 그 침묵이 정확히 A16이 고치려는 증상이다.

그래서 벗기는 것은 **실호출로 확인한 토큰 하나**여야 하고 앵커(`$`)로 **끝에 붙은 것만** 집는다. 웹 정본 ↔ Kit `TransitGuide.swift` 미러이고 양쪽 테스트가 ①`(급행)` 매핑 ②`(직통)` 비매핑 ③앵커 계약(`"수도권 (급행)9호선"` → null)을 못 박는다. **표시명은 급행 표기를 그대로 둔다** — 정규화는 매핑 축에만 건다.

⚠ 이 계약이 조용히 무력화되는 유일한 경로는 **ODsay가 표기를 바꾸는 것**이라 실호출 게이트 `scripts/verify-odsay-express-lane.mjs`가 상설 관측한다(그 게이트는 **업스트림 표기만** 본다 — "우리 정규화가 그 표기에 닿는가"는 웹·Kit 단위 테스트가 같은 문자열을 함수에 넣어 지킨다).

⚠ **같은 도메인에 `(급행)` 정책이 다른 정규화가 둘 있고, 그 비대칭은 의도다.** `quick-exit.ts`의 `normalizeLine`은 접두만 벗기고 `(급행)`을 **남긴다** — 그래서 `STATIONS["역|9호선(급행)"]` 키가 미스나고, 그것이 **빠른하차가 급행에 아무 안내도 내지 않는 유일한 기제**다(칸·문 스냅숏은 완행 정차 순서 기준이라 급행에 붙이면 거짓이 된다, §지하철 빠른하차). 두 정규화를 "중복"이라 보고 통합하면 **급행 승객에게 완행 기준 칸·문 안내가 조용히 붙는다.** 어느 쪽도 상대를 대체하지 않는다.

⚠ **급행 leg의 `passStopList`는 이미 급행 정차역만 담는다**(급행 13역 vs 완행 29역, `stationID`도 완행 일련번호를 건너뛴다). 경유역 목록·조망은 그대로 쓰면 되고, 별도 급행 정차역 데이터가 필요한 것은 **계획 leg와 다른 등급을 잠갔을 때**뿐이다(`docs/BACKLOG.md` A16 L1).

### 급행 정차역 집합 `expressStops` · 출구 번호 `exit` (A16 L1 데이터층 · E25, 2026-09-02)

spec `2026-09-02-express-stops-data-design.md`. 둘 다 `includeStops=1` 응답의 지하철 leg에만 additive다(CLI/MCP 미지정 응답 byte-identical).

- **`expressStops`는 소비자가 결정적 차단의 근거로 쓰므로 원칙이 "거짓 집합보다 부재"다.** 노선 표 `EXPRESS_LINES`(`src/lib/express-stops.ts`, 현재 9호선 하나)의 노선만 대상이고, 표에 오르려면 ①ODsay가 `(급행)` lane으로 모델 ②정차 패턴이 노선당 하나·양방향 동일 ③전 구간을 한 급행 subPath로 주는 OD — 셋 다 실호출로 증명해 spec §0에 적는다. 1호선은 ODsay가 급행 lane 자체를 주지 않는다(용산→동인천 완행뿐).
- **집합은 ODsay 전 구간 정·역방향 2콜을 수락 판정 7조건에 태운 것만**이다(`extractExpressStops`): 전 구간 커버 급행 leg 존재·양 끝 일치·길이≥3·`stationID` 존재/유일/강단조·정규화 후 이름 유일·같은 방향 후보 간 일치·**역방향이 정확한 역순**·같은 구간 완행 leg가 있으면 그 진부분집합. 하나라도 어긋나면 부재. ⚠ ODsay 데이터가 양방향 일관되게 틀린 경우는 단일 소스 안에서 못 잡는다 — 그 축은 실호출 게이트 `scripts/verify-odsay-express-stops.mjs`의 **16역 골든 전수 대조**가 맡고(머지 전 + A22 주간 재관측), 골든을 런타임 코드에 두지 않는 것은 위원장 판정(런타임 캐시, seed 커밋 금지)이다. 골든이 어긋나면 다이어 개정인지 ODsay 오류인지 사람이 가른다.
- **캐시 함수는 검증된 비어 있지 않은 집합만 반환하고 그 외는 throw**(`odsay-express-stops.ts`, 7일 `unstable_cache`, 키에 계약 버전 `v1`). `unstable_cache`는 예외를 굳히지 않으므로 부재가 7일 굳는 경로가 없다. 재시도 억제는 **캐시 바깥**: 노선별 단일 실행(in-flight 공유) + 실패 종류별 쿨다운(판정 부재·봉투 오류 6h / 429 1h / HTTP·타임아웃 10m). 각 probe 8초 타임아웃. ⚠ 쿨다운을 캐시 안으로 옮기거나 부재를 정상 반환으로 바꾸면 리뷰 #5 결함이 되살아난다. 노선을 끄는 스위치는 표에서 항목을 빼는 것이다.
- **`expressStopIds`는 `expressStops`와 항상 함께, 같은 길이·순서**(ODsay `stationID` 원문 = `stops[].stationId` 표기)다. 소비자는 ID가 있으면 정규화 없이 ID로 판정한다(하차역 별칭이 거짓 차단이 되지 않게). 서버는 둘 중 하나라도 비거나 길이가 다르면 둘 다 싣지 않는다.
- **`expressLineKey`는 끝에 붙은 `(급행)` 한 토큰만 벗긴다**(`subwayLineCore`와 같은 앵커 원칙, `수도권` 접두는 남긴다 — 표 키가 완행 원문). 완행 leg에도 붙는 이유는 소비자 시나리오가 "완행 leg × 급행 잠금 후보"이기 때문이다.
- **`exit`는 필드 존재가 아니라 경로 문맥으로 허용한다**: `board`는 역 밖 진입 승차(첫 탑승·버스 뒤·0m 아닌 도보 뒤, `boardKindAt`)에만, `alight`는 역 밖 하차(`alightKindAt === "final"`)에만. ODsay가 환승 leg에 값을 채우기 시작해도 환승역에서 역 밖 출구를 안내하지 않는다. 값은 `^[1-9]\d*(?:-[1-9]\d*)?$`만(0 계열·`"null"` 부재), 출구 좌표가 역에서 1km 밖이면 부재(좌표 없으면 검사 안 함).
- **`exit`의 번호는 이 문맥 계약을 통과한 ODsay 값을 서버가 다시 고른 것이다**(A85, `transit-exit-choice.ts`): ODsay는 끝점에 직선으로 가까운 출구를 줘 큰길 건너편이 나온다. ① 카카오 도보 최단(역 → 끝점, 승차는 반대)의 원문이 「{역} N번 출구까지 역사 내」(하차, 앞 세 스텝)·「{역} N번 출구로 진입하여 … 역사 내」(승차, 뒤 세 스텝)로 말한 번호(번호 바로 앞 역 이름이 그 구간 역일 때만) → ② 말하지 않으면 끝점에 직선으로 가까운 출구 셋 + ODsay 출구의 카카오 도보 거리 비교(후보 경로가 다른 출구를 말하면 그 번호의 거리) → 그 밖(조회 실패·경로 없음·출구 0·ODsay 출구가 출구 목록에 없음·후보 일부 실패·도보 2초·단계 4초 초과)은 ODsay 값. 출구 목록은 이름이 「번출구」로 끝나는 문서만이다(「(임시폐쇄)」 제외, `parseExitDoc`). 끝점은 하차면 다음 탈것 승차 좌표(없으면 요청 도착지), 승차면 앞 탈것 하차 좌표(없으면 요청 출발지)다. 판정 표의 자리는 0m 도보를 지운 **뒤** `legs` 번호다. 켜는 것은 `getTransitRoute`의 기본값 없는 `exitChoice`이고 켜는 자리는 `/api/route/transit`(`includeStops=1`)과 채팅 안내 시작 카드 둘이다. 복합 경로는 `getTransitCandidates`가 함께 돌려주는 판정 표로 고른 경로에 건다(아래 §여정 조립과 출구 수집). ODsay 출구를 주지 않은 자리에 출구를 만들지 않는다. 근거·한계는 spec `2026-12-08-a85-subway-exit-choice-design.md`, 실호출 게이트 `scripts/verify-transit-exit-choice.mjs`.
- **빠른환승 문 `"0-0"`은 부재다**(실호출 2026-09-02, 개화→김포공항 완행 leg의 같은 승강장 급행 환승). `transferDoor`는 칸·문 모두 1 이상만 문으로 본다 — 종전 `^\d+-\d+$`는 "0-0 문"을 낭독시켰다.

### 영문 응답 (`lang=en` → ODsay `lang=1`, E27 2026-08-31)

`getTransitRoute({ lang: "en" })`만 URL에 `lang=1`을 붙인다(ko는 파라미터 없음 — 종전 URL·캐시 키 그대로). `lang=1` 응답은 이름 필드마다 `*Kor` 한글 병기가 붙고(실호출 636개 결측 0) 원래 필드가 영문이다.

- **한글은 `*Kor`에서만 얻고 그것이 하나라도 빠지면 영문 응답을 통째로 버린다**(`assertKorComplete` → ko 재조회, `console.warn` 결측 경로). 영문이 한국어 필드(`lineName`·`fromName`·`toName`·`stops[].name`·`departName`·`arriveName`)에 들어가는 경로는 없다 — 그 필드가 운행시간·빠른하차·실시간 매핑·역명 조인의 키다. 버스 번호 `busNoKor`는 숫자만인 것이 정상이라 존재만 본다.
- 영문은 additive `*En`: 지하철 `lineNameEn`은 **표**(`subway-line-names.ts`)가 `nameKor`로 만든다 — ODsay 영문 `name`은 쓰지 않는다(급행 표지 소실 `Line 9`, `Suin·Bundang Line` 가운뎃점, `Busan 1 Line` 비공식). 표 미스는 부재. 정류소·역명은 `normalizeTransitNameEn`(`ㆍ`·`. `→쉼표, `Stn.`→`Station`, 약어·이니셜·숫자 뒤 보존) + 한글 포함 값은 부재.
- 도보 leg의 `toNameEn`은 뒤 탑승 `fromNameEn`에서 유도(한국어 `toName`과 같은 자리).
- 실호출 게이트 `scripts/verify-odsay-lang.mjs`: 경로 3종(급행 필수 표본 포함) × en·ko, 한국어 필드 전수 일치(언어 무관 서명으로 짝), 정규화 잔존물 0, ko 응답 `*En` 0, 실시간 도착 영문 생성률.

### 출발 시각 미반영 보정
⚠ **ODsay는 출발 시각을 반영하지 않는다**(심야에 첫차 04:00 노선 추천, 실측 6개 대안 전량). `getTransitRoute`가 노선 운행시간을 조인해 leg에 `serviceStatus`(running·unknown·outside)와 첫차·막차를 싣고 **안정 정렬로 강등**한다(`prioritizeOpen` 동형, 같은 상태 안에서 ODsay 추천순 보존). **정렬 키는 `outside` 유무 하나**(A21, 2026-08-25) — `unknown`은 정렬에 참여하지 않는다. 종전 3단 서열(running·unknown·outside 순, 삭제된 SERVICE_RANK 상수)은 선정 5개 절단과 결합해 "강등 = 제외"가 됐다(TAGO 4호선 0행). 술어는 `odsay-select.ts` `isOutside`를 강등·축 제외가 공유한다.

- 조인 키는 ODsay `lane[0].busLocalBlID`. **분기는 도시 코드가 아니라 TOPIS 보유 여부**다(TOPIS가 수도권 광역 노선도 가진다 — 하남 30-3 실측), 미보유만 TAGO 번호 검색 후 `endsWith` 대조(지역별 접두사 상이: 부산 `BSB`+숫자, 대구는 접두사 포함 동일 값).
- 판정은 순수 함수 `src/lib/service-hours.ts`(시각 주입이라 심야 재현 불요). **조회 실패는 throw 금지**(unknown으로 두고 경로 응답 유지). 낭독은 `outside`만 표기(정상·정보없음 침묵).
- ⚠ 첫차·막차는 **차고지 출발 기준**이라 막차 직후 중간 정류장 승차 가능 구간이 outside로 나올 수 있다(강등일 뿐 제외 아님).
- 지하철은 (역명·노선·`wayCode`)로 TAGO 시간표를 조인한다(`subway-service-hours.ts`, spec `2026-08-01-subway-service-hours-design.md`). 조인 실패·0행은 `unknown`이고 정렬·표기 어디서도 결함으로 읽히지 않는다.

### 도보 leg
`distanceMeters` + `toName`(뒤 첫 탑승 구간의 `fromName`, **환승 통로 필터 뒤** 배열에서 유도 — 필터 전이면 첫 도보가 환승역을 가리킨다)을 싣는다. 마지막 도보는 `toName` 부재가 정상이다(소비자가 "목적지까지"로 채운다).

### 승차 후보 판정

방향 필터·종착 검사는 `classifyBoardingCandidates`(웹) ↔ `classifyTransitBoardingCandidates`(Kit)에 있고(2026-09-02부터 차단 술어는 `unreachable` 하나 — 종착 앞 / 급행 통과 — 이고 급행 축은 `expressVerdict`가 `expressStopIds` ID 우선으로 판정한다. 계약 전문은 이 문서 위쪽 §승차 후보의 활성화 차단 술어는 `unreachable` 하나이고… 절), 두 판정이 쓰는 필드(`direction`·`destinationName`)는 **서울 지하철 실시간 도착 API**가 주고, **버스 upstream은 `direction`을 주지 않는다**(`transit-track.ts`가 빈 문자열로 채운다). 그래서 `directionUncertain`은 "방향 축이 있는데(후보 중 `direction`이 비어 있지 않은 것이 하나라도 있음) 매칭이 전멸했다"일 때만 참이다(A17, 2026-08-17) — 전원 빈 문자열이면 축 부재라 uncertain이 아니다. 어기면 모든 버스 세션에 "방면을 확인해 주세요"가 상시 붙는데 버스 목록엔 확인할 방면 정보가 없다. ⚠ **반대 방향이 확실한 열차(`directionMatchesWayCode`가 false)는 매칭이 0건이어도 되살리지 않는다**(2026-12-25): 전체 유지는 판정할 수 없는 표기(null)에만 건다. 떠난 열차가 빠져 맞는 방향이 비면 반대 방향만 탑승 후보로 떴다(실승차 2026-12-23). **2호선은 그 두 필드가 모두 다르게 동작하므로 이 계층을 수정하기 전에 아래 §서울 지하철 실시간의 "순환선(2호선)" 절을 읽는다.**

### 안내 상태 머신에 신호를 추가할 때 (A16에서 배운 것)

`transit-guide.ts`(웹 정본) ↔ `TransitGuide.swift`(Kit 미러)에 새 `TransitSignal`을 더하거나 국면 UI를 붙일 때 아래가 조용히 어긋난다.

- ⚠ **그 상태를 덮는 기존 대입을 먼저 찾는다.** 미등장 블록의 `signal = "notYetVisible"` 대입은 보호 목록(`upstreamFailed`·`signalLost`)에 없는 신호를 **매 폴마다 되돌린다**. 새 신호를 목록에 넣지 않으면 1회성 가드가 무력해져 반복 발화한다(실측). 신호를 추가하는 작업의 절반은 **덮는 자리를 찾는 일**이다.
- ⚠ **조회 대상 역은 상태 머신이 모른다.** 머신은 폴 *결과*만 받고 어느 역을 조회할지는 소비자(`trackTargetUrl` · `fetchPoll`)가 정한다. 그래서 "무엇을 조회할까"에 속하는 기능(A16 L3 역 재선택)은 **Kit·공유 fixture를 건드리지 않고** 앱·훅 계층에서 끝난다. 반대로 판정에 속하는 것은 반드시 양쪽 미러 + fixture를 지난다.
- ⚠ **국면이 조회 대상을 정한다**(`waiting`·`boarding` → 승차 정류소, 그 뒤 → 하차 정류소). 그래서 국면을 되돌리는 액션(`changeBoarding`)은 조회 대상도 함께 되돌린다 — 이것이 A16 L3 결함의 기제였다. 국면 전이를 추가할 때 "이 전이가 조회 대상을 어디로 옮기는가"를 함께 답할 것. **`boarding`(N3, 2026-08-22)은 차량을 고른 뒤에도 승차 정류소를 계속 조회하는 국면**이라, 소비자의 "승차 정류소 갈래" 조건은 `waiting || boarding`이어야 한다(iOS `fetchPoll`·`tagoCacheKey`·`resolveTagoIfNeeded`, 웹 `trackTargetUrl`·tago 캐시 키 — 한 곳만 `waiting`으로 남으면 boarding이 하차 정류소를 조회해 도착 관측이 영영 안 온다). riding 승격은 **도착 관측(`remainingStops 0`·지하철 arvlCd 0/1, 동결 제외) 또는 사용자 선언(`confirmBoarded`·`restoreBoarding`)** 두 길뿐 — 미등장은 `vehiclePassed`·`signalLost`까지만이고 탑승으로 추론하지 않는다(설계 리뷰 C2). "탑승 변경 취소"는 `board(previousLock)`이 아니라 `restoreBoarding`이다 — 전자는 식별자 잠금을 boarding으로 보내 이미 탄 사용자를 승차 정류소 폴링으로 되돌린다.
- **소거는 dispatch 한 곳에서, 단 축은 상태마다 다르다.** 사용자가 고른 기준 역(`boardOverride`)처럼 수명이 짧은 값은 호출부마다 지우지 말고 디스패치에서 판정한다 — `board` 디스패치만 네 곳이라 하나만 빠져도 다음 대기 국면이 조용히 틀린 역을 조회한다. ⚠ **그런데 그 자리에 두 축이 나란히 산다**: `boardOverride`는 **riding 진입과 `advance`**로(N3 개정 — 종전 `board` 시점 소거는 boarding이 재선택 역을 조회해야 해서 옮겼다. 국면 기반이라 폴이 일으키는 승격도 잡는다), 픽커 플래그(`reboardPickerActive`)는 **국면**으로(`phase != riding` = "그 UI가 성립하지 않게 될 때") 지운다. 픽커를 입력 종류로 지우면 **폴이 일으키는 arrived 전이를 놓쳐**, 화면에서만 사라지고 플래그가 남아 다음 구간 탑승에서 되살아난다(iOS는 VO 포커스까지 강탈).
- ⚠ **riding 상태줄의 지하철 문장은 `arrivalCode`가 고른다**(A27): 리듀서는 `lastArrivalCode`(state)와 `arrivalCode`(`trackingStarted`·`countdown`·`messageChanged`·`backOnTrack`)를 싣고, 공유 조립기 `arrivalStatusLine`(`src/lib/transit-guide-text.ts` ↔ Kit `transitArrivalStatusLine`, `TransitGuideText.swift`)이 `subwayRidingMessage`로 종류를 고른다(99는 빈 문장 → 잔여 수 문장으로 폴백). ⚠ **판정은 descriptor에 있고 플랫폼은 키 조회만 한다**(E27 잔여 ① 재배선) — 소비자 쪽에 판정을 다시 쓰면 프로덕션 호출자가 0이 되어 공유 fixture만 초록으로 남는다. 이벤트에 `message`만 싣고 코드를 빠뜨리면 지하철 분기가 미지 폴백(원문 그대로)으로 떨어진다.
- ⚠ **국면 전용 UI를 새로 붙이면 그 플래그의 수명을 함께 정한다.** A16에서 override는 중앙화하고 주석까지 근거를 적어 놓고 **같은 수명을 갖는 짝을 그 switch에 넣지 않았다**(독립 리뷰가 잡았다). 규율을 세운 사람이 그 규율의 두 번째 대상을 못 보는 것이 이 계열의 전형이라, "이 상태는 언제 성립하지 않게 되는가"를 선언 시점에 한 줄로 적어 둔다.

---

## 지하철 빠른하차 (`subway-quick-exit` seed → `quick-exit.ts`)

### 지하철 빠른하차

서울교통공사 1~8호선 하차역·방향별 계단·엘리베이터 최근접 칸·문. ⚠ **거리는 열차 선형 위치**(`(칸−1)×4+문`)로 재고 **엘베×계단 쌍**을 최적화한다. 방향은 직전역 배제 **+ 방면 1개 확정**일 때만 채택(분기역·급행·표기 불일치는 null). `includeStops`와 무관하게 항상 계산한다. ⚠ **환승 leg는 seed가 아니라 ODsay `subPath.door`가 정본이다**(A20, 2026-08-25 — seed 원본은 계단이 환승 통로인지 출구인지 구분하지 않아 쌍 최적화가 사당에서 환승 통로 `5-2` 대신 엘베 옆 계단 `1-1`을 골랐다): `quickExit.transfer` 단독, seed 엘베·계단은 **최종 하차 leg에만**. 역내 환승(0m 도보 뒤 지하철)인데 `door`가 없으면 침묵. `door`는 하차 leg에서 문자열 `"null"`로 오므로 긍정 정규식(`^[1-9]\d*-[1-9]\d*$` — 칸·문 모두 1 이상, 같은 승강장 완행→급행의 `"0-0"`은 부재)만 통과시킨다 — 부정 판정(`!== "null"`)은 다음 변종에 뚫린다.

서울교통공사 1~8호선 하차역·방향별로 계단·엘리베이터에 가장 가까운 칸·문(15143840). seed 빌드 `scripts/build-subway-quick-exit.mjs`(가드 11종), spec `2026-08-08-subway-quick-exit-design.md`. 별도 라우트 없이 `TransitLeg.quickExit`로 실린다.

- ⚠ **거리는 열차 선형 위치**(`(칸−1)×4+문`)로 잰다. (칸 차이, 문 차이) 사전순은 물리 거리가 아니다 — `1-4`와 `2-1`은 옆 문인데 같은 칸 양끝보다 멀다고 판정된다.
- **엘베×계단 쌍을 최적화한다**(각자 최저면 칸 차이 0~1이 55%인데 쌍이면 91%). 두 시설을 병기하는 이유가 *도착해서* 고르게 하려는 것이라 둘이 멀면 병기가 무의미하다.
- **방향은 직전역으로 배제**하고 정확히 하나 남을 때만, 그 방향의 방면이 **하나로 확정**될 때만 채택한다. ⚠ 배제로 살아남은 것과 확인된 것은 다르다 — 방면 없는 방향(응암 6호선 상행)은 배제될 수 없어 조용히 선택된다. 분기역(강동 5호선 하행)·급행·표기 불일치는 전부 null.
- ⚠ ODsay는 `"수도권 5호선"`, 이 데이터는 `"5호선"`이고 **급행은 `"수도권 9호선(급행)"` 형태로 노선명에 실린다**. 접두만 벗기고 노선 화이트리스트는 두지 않는다(커버 정본은 seed 키 하나).
- 직전역은 `passStopList` 끝에서 두 번째이고 **마지막이 하차역인지 확인하고** 쓴다(부분·역순 목록이면 반대편 승강장 안내가 된다).
- `includeStops`와 무관하게 **항상 계산한다**(그 플래그는 방출만 통제 — 옵트인으로 두면 CLI·MCP·iOS가 조용히 침묵한다).
- 문장은 소비자가 만든다(provider가 문장을 주지 않는다): 웹 `quick-exit-text.ts` ↔ Kit `QuickExitText.swift` ↔ CLI `transitQuickExitLine` ↔ 안드로이드 `:kit` `QuickExitText.kt` 4벌 미러, 웹↔CLI 동조는 `packages/cli/src/__tests__/format-drift.test.ts`가 웹 정본 실행 대조로 강제. **3분기 × 2형태로 키를 나눈다**(변수만 비우면 로케일별 절 순서가 깨지고, `"3-2,3-3 사이"`를 문 번호 자리에 넣으면 문장이 깨진다).
- 노출은 경로 브리핑 + 안내 세션 **대기 국면**(포커스 착지점 뒤·열차 목록 앞), 통지는 만들지 않는다.
- **환승 leg는 seed가 아니라 ODsay `subPath.door`가 정본이다**(A20, spec `2026-08-25-subway-transfer-door-design.md`): `quickExit.transfer` 단독("사당 하차, 빠른 환승 5-2 문"), seed 엘베·계단은 최종 하차 leg에만. 하차 종류 판정(`alightKindAt`)은 환승 통로 필터 **전** 원본 subPath 인덱스에서 — 0m 도보가 역내 환승의 단서다. 역내 환승인데 `door`가 없으면 필드 부재(거짓보다 침묵). `door`의 부재 표기는 문자열 `"null"`이라 긍정 정규식 매칭만 통과시킨다. 소비자 4벌은 `transfer`를 먼저 보고 있으면 그 문장만 낸다(배타).

---

## 시내버스 (`tago-bus` + `seoul-bus` → `src/lib/bus.ts`)

### 시내버스

지방=TAGO·서울=TOPIS, `mergeBusStops` allSettled, envelope 다름(위 참조). ⚠ **TAGO 근접 조회는 ~700m 고정 반경이라 0건 대부분이 미커버가 아니라 정상적인 반경 밖**이다. 미커버 판정 정본은 `isUncoveredBusRegion`(라우트·채팅 공용, provider 직접 호출 금지)이고 **이 마커만 upstream 뒤에 온다**. ⚠ **도착 완성 문장(`arrmsg1`)은 서버가 변형하지 않는다**(E39, 2026-09-12 — 종전 승차 국면 재작성 폐지): 상태 문장은 클라이언트가 `parseBusArrmsg` 구조에서 조립하고, **대기 후보 목록은 원문이 잔여 정보의 유일한 채널**이라 그대로 둔다(웹 `TransitGuidePanel`·iOS `TransitTrackingSheet` 모두 `item.message`만 조립). 같은 원문이 국면에 따라 뜻이 달라(대기 중 "2분55초후"는 *버스가 오기까지*, 승차 중에는 *내릴 곳까지*) 국면 인자에 **기본값이 없다**. 꼬리 정규식 `ARRMSG_REMAINING_TAIL`은 잔여를 읽는 쪽(`remainingFromArrmsg`)과 모양을 읽는 쪽(`parseBusArrmsg`)이 공유한다.

지방=TAGO·서울=TOPIS, `mergeBusStops`가 `allSettled`로 병합한다(envelope는 서로 다르다 — `CLAUDE.md` 횡단 함정 참조). spec `2026-08-02-bus-uncovered-region-design.md`.

**노선 번호 조회(`src/lib/bus-route.ts`, 채팅 `get_bus_route`, E87)**: TOPIS `getBusRouteList`는 서울 밖 노선을 이름 꼬리(「1003남양주」)로 주고 그 첫차·막차는 `000000`이다(「00:00」이 아니라 정보 없음). TAGO `GetRouteNoList`는 부분 일치라 「1003(심야)」가 함께 오고 시각이 숫자와 문자열로 섞여 온다. TAGO 경유 정류소의 방면은 `updowncd` 값이 아니라 순번상 첫 묶음인지로 가른다. TOPIS `buspos`는 활용신청이 없어 빈 응답이다. spec `2026-11-14-e87-chat-bus-route-tool-design.md`.

**TAGO 새 서버(2026-12-30 이전, 공지 NOTICE_0000000005243)**: 주소가 `1613000/BusSttnInfo`·`ArvlInfo`·`BusRouteInfo`로 바뀌었고, 옛 `*InfoInqireService`는 공지 90일 뒤(2027-03-29 무렵) 중지된다. 키는 그대로 쓴다. 공지에 없는 차이는 다음과 같다(옛 서버와 값 대조 실측).
- 기능 이름의 첫 글자가 대문자다(`GetSttnNoList`). 소문자는 HTTP 400(코드 12)이다.
- ⚠ 오류가 HTTP 200에 `response` 없이 `{"header":{"resultCode":"99"}}`로 온다(없는 도시코드 등). 결과 코드가 없는 응답을 통과시키면 오류가 0건이 된다. 초당 호출이 몰리면 HTTP 429(코드 23)이고, 동시 12건은 문제없었다.
- 값이 모두 문자열이고, 1건도 배열이며, 빈 결과는 `items: {"item": []}`다. `nodeord`는 띄엄띄엄하므로 정렬에만 쓴다(정류장 수로 세지 않는다).
- ⚠ **울산 26, 목포 36010, 여수 36020은 도착 정보가 아직 없어 늘 0건이다**. 이 세 곳의 0건만 옛 서버에 다시 묻고, 그것도 실패하면 조회 실패다(`tago-bus.ts` `ARRIVAL_GAP_CITIES`). 사천시 38060은 도시 자체가 없어 「미제공 지역」으로 말하고, 예천군은 정류소가 900곳에서 4곳으로 줄었다.
- ⚠ 배차 간격이 한 칸씩 밀려 온다: `intervaltime`(평일)이 빠지고 평일 값이 `intervalsattime`에, 토요일 값이 `intervalsuntime`에 있다. `parseTagoRouteInterval`은 `intervaltime`이 없을 때만 토요일 칸을 평일로 읽는다.
- 도착은 노선마다 뒤차를 5대까지 준다(옛 서버는 2대까지). 파서가 2대로 자른다.
- `routetp`가 간선·지선·급행·순환을 대부분 「일반버스」로 준다. 제주는 39에서 39010(제주시)·39020(서귀포시)으로 나뉘었지만 두 시를 다니는 노선과 서귀포 정류소는 39010에 있다(`JEJU_CODE`).

- ⚠ **TAGO `GetCrdntPrxmtSttnList`는 ~700m 고정 반경**이다(반경 파라미터 없음. 해남 서림승강장 기준 600m 2건 → 800m 0건 실측). 그래서 **0건은 대개 "이 지역 미커버"가 아니라 정상적인 반경 밖**이고, 둘을 뭉개면 전국 시골이 미제공으로 낙인찍힌다.
- 미커버 판정 정본은 `isUncoveredBusRegion`(`src/lib/bus.ts`, 라우트·채팅 공용 — **provider 직접 호출 금지**). seed는 `GetCtyCodeList` 145개(`scripts/build-tago-cities.mjs` → `tago-cities.json`).
- ⚠ **이 마커만 upstream 뒤에 온다**(다른 도메인은 파싱→마커→키 게이트→upstream). 좌표만으로 사전 판정하면 담양·화순처럼 인접 광역시 버스가 넘어오는 지역에 거짓 미제공이 나간다. **0건일 때만** 발동시키면 그 지역은 분기에 들어오지 않아 반례가 스스로 사라진다.
- 매칭 키는 **시도+시군**(강원/경남 고성군 동명 실사고, 시도는 citycode 앞 2자리)이고 **모르는 시도는 fail-open**이다. 행정구역 개편이 표를 낡게 만든다 — 광주광역시는 전라남도와 통합돼 카카오·juso가 `전남광주통합특별시`로 주는데 TAGO는 여전히 `광주광역시`다.
- ⚠ seed 빌드는 **`totalCount:0`을 그대로 믿지 않는다**. upstream이 장애를 HTTP 200 + 0으로 내서 천안·함평·산청이 한 빌드에서 가짜 0으로 잡혔다(재확인 + golden 가드).

### 도착 완성 문장(`arrmsg1`)은 서버가 변형하지 않는다 (E39, 2026-09-12 — 종전 `rewriteBusArrivalMessage` 폐지)

- **provider·라우트는 원문을 그대로 싣는다.** 2026-08-16~2026-09-12에는 승차 국면만 꼬리 `[N번째 전]`을 떼고 어미를 "남음"으로 바꿔 실었는데, 그 재작성은 **안내 시트 상태 문장 하나만을 위한 것**이었다. E39로 그 문장을 클라이언트가 `parseBusArrmsg` 구조에서 조립하게 되면서 재작성본은 파싱을 막는 장애물이 됐고(`…후$` 불일치 → 미지 폴백), 같은 원문을 두 계층이 각자 해석하는 상태가 됐다. 재작성 함수와 그 전용 테스트는 삭제했다.
- **같은 원문이 국면에 따라 뜻이 다르다**: 대기 중 "2분55초후"는 *버스가 오기까지*, 승차 중에는 *내릴 곳까지*. 그 차이는 이제 영문 투영(`busArrivalMessageEn`의 `In …` ↔ `… left`)과 ko 상태 문장(`arrivalStatusLine`의 `stopsAway` ↔ `remainingCountJoin`)이 각자 국면 인자로 가른다. 그래서 `slotToItem`·`busArrivalMessageEn`·`arrivalStatusLine` 셋 다 국면 인자에 **기본값이 없다**([[no-default-for-safety-parameters]]).
- **대기 후보 목록은 원문이 잔여 정보의 유일한 채널**이다(웹 `TransitGuidePanel`·iOS `TransitTrackingSheet` 모두 `item.message`만 조립) — 목록에서 꼬리를 떼면 어느 버스를 탈지 고를 정보가 사라진다. 상태 문장만 우리 문장으로 갈아탔고 목록은 그대로다.
- 꼬리 정규식 `ARRMSG_REMAINING_TAIL`은 잔여를 읽는 쪽(`remainingFromArrmsg`)과 모양을 읽는 쪽(`parseBusArrmsg`)이 공유한다 — 한쪽만 무는 변형이 생기면 잔여 수와 모양 판정이 동시에 사라진다.
- ⚠ **모양은 실호출이 정본이다**(A41 코퍼스 2,430행, 21개 노선): `N분후` 2,037 · `곧 도착` 255 · **`회차대기` 120** · `N분N초후` 18 · `출발대기` 0 · `운행종료` 0. `회차대기`는 vehId가 붙는 실재 상태(잠글 수 있는 차량, 표본은 잔여 89정거장)라 종류를 따로 둔다. `운행종료`는 차량 상태가 아니라 정류소·노선 상태라 vehId가 없고, `slotToTrack`이 `vehicleId: null`로 접어 **잠금 국면에 도달하지 않는다** — 그래서 우리 문장을 만들지 않는다.

---

### 서울버스 "곧 도착"(잔여 0)은 정차가 아니고 직전 정류소 정차 중에도 켜진다 (A41·A69)

실호출(spec `2026-09-12-seoul-bus-stop-arrival-signal-design.md` §0, 갈월동 `03012` 차량 22대·2,430행): `arrmsg1 "곧 도착"`(= `staOrd − sectOrd == 0`)은 그 차량이 **직전 정류소를 떠난 뒤뿐 아니라 직전 정류소 정차 중에도** 켜지고(A69) 간선에서 90~211초 유지된다. 같은 항목의 `isArrive1`은 전 행 0, `stationNm1`은 `sectOrd1`의 정류소명(잔여 0이면 언제나 우리 정류소), `repTm1`은 2018·2021년 고정값 — **정차를 가르는 필드가 이 API에 없다.** 차량은 `traTime1`이 ~5초까지 내려간 뒤 0~50초 안에 목록에서 사라진다(= 서고 떠났다). `getStationByUid`(승차)와 `getArrInfoByRoute`(하차)는 같은 차량에 같은 구조 값을 준다.

리듀서 계약(웹 `transit-guide.ts` ↔ Kit `TransitGuide.swift`, 공유 fixture "A41" 시나리오 14건(ⓐ~ⓝ)·개정 2건 + 톤 ⑭): ①boarding 서울버스 잔여 0 = `arrivingAtBoardStop` 1회(래치 `ladderAnnounced = 0`, 첫 관측이 0이어도 이 이벤트) ②그 뒤 `MISS_ARRIVE_COUNT` 연속 미등장 = `boarded(cause: departed)` 승격(놓쳤으면 [탑승 변경]으로 복귀) ③잔여 1에서 0을 거치지 않은 소실은 종전 `vehiclePassed` ④riding 서울버스 잔여 0 = `arrivingAtAlightStop` 1회, **확정 도착 없음** — 소실은 종전 도착 추정(가역, 재관측 `backOnTrack`), 확정은 `declareArrived`뿐 ⑤**0을 본 뒤의 추정 도착**(`seoulBus ∧ ladderAnnounced == 0`)은 소실이 이어져도 `signalLost`를 내지 않고 폴 60초(`seoulBusArrivedAfterSoon` ↔ `transitSeoulBusArrivedAfterSoon` — 그 소실이 곧 신호였으므로 지속은 예상된 후속. 지하철 추정은 종전대로 경고) ⑥riding 첫 조회는 15초(`!trackingAnnounced ∧ ridingPolls == 0`, 승격이 출발 뒤로 밀린 만큼 짧은 구간의 하차 신호를 놓치지 않게 — 즉폴은 승격 문장의 지연 슬롯을 깨므로 금지 그대로) ⑦`boardingUnmatched` 순서는 `signalLost` 조기 반환 → `departed` → `vehiclePassed` → `signalLost`이고 순서가 곧 3-state다(조기 반환보다 앞이면 장애 구간에 걸친 소실이 승격된다). ⚠ 버스 항목에 `dataStamp`를 싣지 않는 것이 ②의 전제다(동일 스냅숏 폴이 `missCount`를 올려 2폴 계약이 1폴로 약해진다). 지하철(진입 0·도착 1 승격, 도착 1 확정)은 불변. ⚠ `traTime1`은 카운트다운 표시엔 정확하지만 750A가 97초에서 곧장 사라진 표본이 있어 정차 판정 축으로는 못 쓴다. 정차 확정이 필요해지면 후보는 버스위치 API(`getBusPosByRtid`, `stopFlag`, 활용신청 위원장 몫)뿐이다.

**하차 문장과 GPS 도착 한 마디(A69, 2026-10-19, spec `2026-10-19-bus-alight-next-stop-design.md`)**: 「곧 도착」은 직전 정류소를 **떠난 뒤**만이 아니라 직전 정류소에 **정차한 순간**에 이미 켜진다(2026-10-18 실승차 — 「이번 정류장에서 내리세요」를 직전 정류장 정차 중에 듣고 내렸다). 그래서 `arrivingAtAlightStop`의 문장은 「다음 정류장 {하차 정류장}에서 내리세요.」(descriptor 웹 `arrivingAtAlightStopLine` ↔ Kit·`:kit` `transitArrivingAtAlightStopLine`, 이름이 비면 `Unnamed` 키)다. 정차를 가르는 필드는 여전히 API에 없고, 그 빈자리는 기기 위치가 메운다: 웹·iOS 오케스트레이터가 E48 추적기 결과를 웹 `busAlightNoticeStep`(`transit-bus-stop.ts`) ↔ Kit `transitBusAlightNoticeStep`(`TransitBusStop.swift`, 공유 fixture `alightNotice`)에 넣어 하차 정류장 50m 안 적격 fix(정확도 ≤ 35m)가 10초 안에 연속 두 번이면 「{하차 정류장} 도착. 내리세요.」를 승차당(구간·국면 세대) 한 번 낸다(도착 피드가 살아 있는 동안 잔여 2 이상이면 부적격, 피드가 끊기면 잔여와 무관하게 적격 — 회차 노선이 하차 정류장 곁을 먼저 지나는 곳). ⚠ 표시용 래치를 그대로 하차 명령으로 쓰지 않는다 — 래치의 "연속 두 관측"은 부적격 fix·긴 공백을 넘어 이어지는 표시용 완화다. ⚠ 관측 이력(`reached`)과 전달 장부(`announced`)를 가른다: iOS 지연 창구가 문장을 버리면 장부만 되돌려 다음 적격 fix가 다시 말하고, 관측 이력이 선 구간의 늦은 `arrivingAtAlightStop`은 톤·문장 모두 거른다(리듀서 래치는 그대로). 리듀서는 여전히 기기 위치를 모르고 이 한 자리가 E48 "표시 전용"의 의도된 예외다(소스 가드 `transit-bus-stop-guard.test.ts`). 안드로이드는 `TransitGuideModel`이 `:kit` `transitBusAlightNoticeStep`으로 같은 판정을 쓴다(2026-11-21 M5).

## 서울 지하철 실시간 (`seoul-subway-arrival`)

### 서울 지하철 실시간

`arvlMsg2` 정본, 역명 기반(seed `findStationsNear`로 근접역), 부분실패 보존. ⚠ **`INFO-200`은 "운행 시간 밖"과 "실시간 미제공 역"이 공유하는 코드다** — 미커버로만 읽고 역을 숨기면 심야에 근접역이 전부 사라져 "주변에 지하철역이 없습니다"로 낭독된다. **역은 어떤 상태에서도 목록에서 빼지 않고 4-state**(`ok`/`unavailable`/`closed`+`firstTime`/`unknown`)로 가른다.

`arvlMsg2`가 낭독 정본, 역명 기반 조회(seed `findStationsNear`로 근접역), 부분 실패는 보존한다.

⚠ **`INFO-200`은 "운행 시간 밖"과 "실시간 미제공 역"이 공유하는 코드다.** 미커버로만 읽고 역을 숨기면 심야에 근접역이 전부 사라져 화면이 "주변에 지하철역이 없습니다"로 낭독한다 — 근접역은 정적 seed라 시각과 무관하게 참인데 그 참을 부재로 뒤집는 거짓말이다(위원장 지적 2026-08-02).

⚠ **6호선 응암의 실시간 역 이름은 `응암순환(상선)`이다**(상·하행 모두, 2026-12-03 실측): seed `응암` 조회는 INFO-200이라 `fetchSubwayArrivals`가 별칭 표(`ARRIVAL_QUERY_ALIASES`)로 두 이름을 함께 묻는다. 한쪽이 throw면 전체 throw(조회 실패를 0건으로 뭉개지 않는다), 둘 다 INFO-200이면 null이다. 웹 라우트(CLI·MCP)·내 주변·채팅·대중교통 안내가 모두 이 함수를 지난다(E94 판정 2026-12-03).

⚠ **한 역이라도 노선마다 실시간 이름이 다를 수 있다: 올림픽공원은 5호선 `올림픽공원(한국체대)`, 9호선 `올림픽공원`이다**(실승차 2026-12-23: 괄호 이름으로 물으면 5호선 4건만 와서 9호선 하차 도착이 확정되지 않았다). 0건이 아니라 **다른 노선만 온 응답**이라 INFO-200 재조회로는 잡히지 않는다. 이런 역은 `ARRIVAL_QUERY_ALIASES`에 올려 두 이름을 늘 함께 묻는다. 증산(부산)과 월드컵경기장(대전)은 다른 도시 역과 이름이 갈려 노선 없이 물으면 부역명 없는 이름으로 묻는데, 서울시는 「증산(명지대앞)」·「월드컵경기장(성산)」만 알아(INFO-200) 같은 표로 함께 묻는다(E94). 좌표가 그 도시면 종전대로 부르지 않는다.

**역은 어떤 상태에서도 목록에서 빼지 않고 4-state로 가른다**: `ok` / `unavailable`(조회 실패) / `closed`(그 역 시간표로 운행 밖 확정, `firstTime` 동반) / `unknown`(판정 불가 — 미제공 역이거나 시간표 결측).

- 판정은 `judgeStationService`(순수)가 `fetchStationTimetable`+`judgeServiceStatus`로 하고 **실시간이 빈 역에만** 조인한다(평시 0콜, 시간표는 revalidate 86400).
- **`closed` 단정은 시간표 `lines[].coverage`가 `ok`·`noTrains`인 노선만 참여하는 allowlist다**(A19, 2026-08-23): `unknown`(업스트림 0행)·`unavailable`·미지 값이 하나라도 섞이면 판정 불가(`closed:false`). 대가 — 0행 노선이 있는 역(홍대입구·강남·서울역)은 심야 "운행 종료, 첫차 X"가 나가지 않는다. 거짓 확정보다 침묵이 덜 해로워 택한 교환이지 회귀가 아니다.
- ⚠ **시각 근사(01~05시)로 가르지 말 것** — 같은 04:47에 천호 `closed`·강동 `ok`(첫차 대기 열차)가 공존한 실측이 있다.

### 지하철 도착 목록의 줄은 완성 문장을 읽어 쓴 우리 문장이고, 못 알아본 문장만 원문이다 (E37, 도착 줄 문장형)

내 주변 지하철·장소 상세의 도착 한 줄은 **서울시 완성 문장(`arvlMsg2`)을 읽어 같은 뜻을 우리 문장으로 다시 쓴다**(2026-09-13, spec `docs/superpowers/specs/2026-09-13-subway-arrival-prose-design.md`). `[4]번째 전역 (하남검단산)`·`3분 후(2번째 전)` 같은 표기가 낭독으로 난반하다는 위원장 신고에서 왔다. 못 알아본 문장은 그 줄만 원문 + A32 꼬리라 **실패 방향이 현행**이다.

- **판정과 렌더가 갈려 있다.** `subwayArrivalProse(message, currentLocation) → Plan | null`이 뜻을 읽고, `arrivalProseSegments(plan, station)`가 **키를 고른다**. 공유 fixture `subway-arrival-prose-cases.json`이 두 층을 함께 잠근다(`expect`=계획, `keys`=조각·꼬리 키) — 계획이 같아도 두 플랫폼이 다른 문장을 고르면 화면이 갈리기 때문이다.
- ⚠ **`barvlDt`·`arvlCd`는 판정에도 값에도 쓰지 않는다**(불변식 I1). 코퍼스 858행에서 시간형이 아닌 **65행**이 비0 `barvlDt`를 가진다(최대 2026-09-12 00:29:50 `전역 출발`의 1200초). 접수 시점 20건 표본의 "시간형이 아닌 행은 전부 0"은 우연이었다(spec `2026-09-13-subway-arrival-prose-design.md` §1). `arvlCd`를 게이트로 쓰면 8호선 심야 `[N]번째 전역` 24행이 코드 1로 와서 가장 난반한 문법이 원문으로 남는다.
- ⚠ **역명은 그 역이 열차 위치임이 실측된 문법에만 싣는다**(불변식 I2). `{X} 전역출발`의 X는 **조회 역 자신**이고(12/12 — 문장에 그 이름이 박혀 오는 구조적 사실이라 단단하다), `전전역 출발`은 **관측이 얇아 `arvlMsg3`의 뜻을 모른다**(2행 중 쓸 수 있는 1행이 한 역 앞을 가리켜 문장의 "두 역 앞"과 어긋났고, 나머지 1행은 조회보다 20분 묵은 레코드다). 두 문법은 역명을 싣지 않고 출발 사실만 말한다 — **근거가 얇다는 것이 싣지 않는 쪽을 지지한다**(증거 없이 실으면 unknown이 "있음"이 된다).
- ⚠ **당역 문법(`{S} 진입/도착/출발`)은 `arvlMsg3`와 값이 같을 때만 인정한다.** 그 모양은 역명이 아닌 말도 통과시킨다(`곧 도착`의 "곧"). 코퍼스 228행이 전부 일치라 실측 손실 0.
- ⚠ **`[N]번째 전역`의 괄호는 필수다.** 괄호 없는 변형에서 `arvlMsg3`를 역으로 삼으면 그 역이 열차 위치라는 보장이 없다(설계 리뷰 MAJOR-2). 코퍼스 254행은 전부 괄호를 단다.
- **보조 읽기 `subwayArrivalLooseProse`(E94 2026-12-03 위원장 판정)는 es·fr·it·ja 화면만 쓴다**: 엄격 읽기가 원문 경로로 보내는 `{X} 전역출발`(현재역과 어긋남)·`{X} 전역출발 ({Y})`를 `departedStopsBack` count 1 + `nowAt` 꼬리(`arvlMsg3`)로 읽는다. 원문 경로는 서버 영어 문장을 그대로 써서 네 언어 화면에 영어가 섞였다. 한국어·영어 화면은 부르지 않아 한 글자도 바뀌지 않는다(호출부가 화면 언어로 가른다, 웹 `arrivalItems` ↔ iOS·안드로이드 `subwayArrivalLine(looseProse:)`). 공유 fixture `subway-arrival-loose-cases.json`.
- **영문 화면에서 역명이 필요한데 `currentLocationEn`이 없으면 문장형을 버리고 원문 경로로 떨어진다.** 문장 틀이 UI 번역기 하나뿐이라 "그 줄만 한국어 문장형"을 만들 수단이 없고, 영어 문장에 한국어 역명을 끼우면 E27 줄 원자성 위반이다. iOS는 편성·메시지가 한 객체라 같은 판정이 편성 조각(`lineEn`·`directionEn`·`trainLineNmEn`)에도 걸린다.
- **iOS는 Kit이 키를 돌려주고 앱이 리터럴 `switch`로 조회한다**(`TransitWalkLegText` 선례). ⚠ 미매핑 폴백은 **키를 그대로 노출**한다 — 빈 문자열을 돌려주면 `assertionFailure`가 컴파일아웃되는 **릴리스에서만** 그 줄이 통째로 사라져 3-state가 무너진다(설계 리뷰 MAJOR-1).
- **채팅 산문도 같은 문장이다**: `get_subway_arrivals`는 카드와 같은 두 줄(`chatArrivalLines` → `arrivalItems`)만 LLM에 싣는다(A42, 2026-09-23). en 데이터 로케일에서 영문 역명이 없으면 원문 줄이 가는 것은 `docs/BACKLOG.md` §2 관찰 A42.

채팅 산문의 재축약은 그대로 둔다(A42, 위원장 판정 2026-09-23): prod 실호출에서 모델이 우리 문장(`12정거장 전 주안.`)을 산문에서 `12전역 (주안)`처럼 자기식으로 줄인다. 원문 표기(`[N]번째 전역`)는 0이고 뜻은 맞아 그대로 둔다 — 글자 일치를 위한 지시문 수정·`eval:ab`는 열지 않는다.

### 도착 한 줄의 현재역 꼬리는 값 포함으로 가르고 축은 그 줄의 언어다 (A32, E37 뒤로는 원문 경로 한정)

⚠ **이 판정은 이제 `subwayArrivalProse`가 `null`을 낸 줄에서만 돈다.** 우리가 알아보는 문법은 위 §도착 줄 문장형이 문장을 새로 쓰므로 꼬리 자체가 없다. 아래는 그 폴백 경로의 계약이다.

도착 한 건은 한 접근성 객체다. 그 줄은 완성 문장(`arvlMsg2`) 뒤에 현재역 꼬리(`현재 {역}`, `arvlMsg3`)를 잇는데 **문장 자신이 현재역을 담는 문법이 있어** 같은 역 이름이 두 번 낭독됐다(위원장 2026-09-09: `… 6분 후 (강일), 현재 강일`).

**판정은 값 포함 하나다** — 같은 응답의 `arvlMsg3` 값이 `arvlMsg2` 문자열 안에 있으면 꼬리를 빼고, 없으면 붙인다. 순수 함수는 웹 `src/lib/place-lines/station-arrivals.ts` ↔ Kit `SubwayArrivalLine.swift` ↔ 안드로이드 `:kit` `SubwayArrivalLine.kt` 세 벌이고 공유 fixture `src/lib/__tests__/fixtures/subway-arrival-tail-cases.json`(26행)이 셋을 잠근다.

- ⚠ **글자 패턴으로 판정하지 말 것.** "괄호가 있으면 현재역이 들어 있다"는 규칙은 **역 이름 자체에 괄호가 있는 순간 어긋난다**(`천호(풍납토성)`). 문구가 바뀌어도 안 깨지는 축은 값뿐이다.
- **실패 방향이 현행이다.** 못 알아보면 꼬리를 남긴다 — 미지 문법이 들어와도 정보가 사라지지 않는다(`barvlDt` 오발화 계열과 위험의 성격이 다르다).
- **판정 축은 언어마다 그 줄의 값이다.** ko는 `message`/`currentLocation`, en은 `messageEn`/`currentLocationEn`. ⚠ **한국어 축으로 en을 판정하면 회귀다** — 영문 문장은 괄호 현재역을 담지 않으므로(아래 §영문 투영: 괄호 현재역은 `currentLocationEn` 단일 채널) `4분 후 (삼각지)`의 영문 `In 4 min`에서 꼬리를 떼면 **en 사용자만 현재역을 통째로 잃는다**. 중복이 실제로 생기는 en 문법은 문장에 역명이 들어가는 `Arrived at {역}` 계열뿐이고 그것은 영문끼리의 포함 판정이 그대로 잡는다.
- **영문 요구 자리(`pickLine` enParts)는 `currentLocationEn` 자신으로 판정하고, 그것이 없을 때만 ko 유무로 결측과 자리 표시(`""`)를 가른다(A38).** `currentLocationEn` 결측을 자리 표시(`""`)로 접으면 "ko에는 현재역이 있는데 영문 줄에서만 조용히 사라지는" 손실이 생긴다.
- ⚠ **판정에는 그 줄에 실제로 렌더될 값을 먹인다** — `enParts`에 넘기는 값과 판정에 주는 값이 같아야 한다. 원본 `currentLocationEn`을 그대로 판정에 주면 "붙일 자격은 있는데 붙일 값이 없는" 어긋남이 생겨 `pure`(줄에 UI 템플릿이 섞였는가)가 실제 줄과 갈리고, **순수 영어 줄이 `lang="en"`을 잃어 es·fr·it·ja 음성이 영어를 읽는다**(A32 리뷰 3층 공통 검출).
- **반대 방향 손실은 A38(2026-09-13)이 닫았다**: 현재역이 99 괄호로만 오는 도착(`5분 후 (종각)`)에서 영문 줄이 현재역을 통째로 잃던 결함 — 영문 자리의 결측을 ko 값이 아니라 영문 값 자신으로 가른다.
- **웹 `includes`(코드 유닛)와 Swift `contains`(정준 동치)는 NFC/NFD가 섞인 입력에서 답이 갈린다.** 업스트림이 표기를 섞어 보내기 시작하면 웹·Kit이 조용히 어긋나고 JSON fixture로는 그 축을 잠글 수 없다 — 관측되면 정규화를 세 벌(웹·Kit·안드로이드)에 함께 넣는다(지금은 도달 사례 0).

**실측 대조**(2026-09-10 서울역·강남역·강일역 20건 + 2026-09-11 04:46~ 수집기 17건, 규칙이 어긋난 행 0):

| `arvlMsg2` 문법 | 예 | `arvlMsg3` 포함 | 꼬리 |
|---|---|---|---|
| `{역} 진입`·`{역} 도착`·`{역} 출발` | `서울 도착`·`강남 진입` | 있음 | 뗀다 |
| `전역 도착`·`전역 진입`·`전역 출발`·`전전역 출발` | `전역 도착` + `남영` | 없음 | 붙인다 |
| `[N]번째 전역 (현재역)` | `[4]번째 전역 (하남검단산)` | 있음 | 뗀다 |
| `N분( M초) 후 (현재역)` | `4분 후 (삼각지)` | 있음 | 뗀다 |
| `N분( M초) 후` (2호선은 병기하지 않는다) | `4분 30초 후` + `방배` | 없음 | 붙인다 |

⚠ **같은 노선 안에서도 병기 여부가 갈린다**(1호선 병기 · 2호선 미병기). 그래서 노선·코드로 가르는 규칙은 세우지 않는다 — 행마다 값으로 본다.

▶ 문장 자체를 우리 문장으로 바꾸는 것은 위 §도착 줄 문장형(E37)이 같은 자리(`station-arrivals.ts` ↔ `subwayArrivalLine`)를 이어받아 끝냈다.

### 영문 투영 (`lang=en`, `withArrivalsEn` → `subway-arrival-en.ts`, E27)

라우트가 `lang=en`일 때만 각 도착에 `lineEn`·`directionEn`·`trainLineNmEn`·`messageEn`·`currentLocationEn`을 additive로 더한다(한국어 필드 불변). **거짓 문장보다 부재**가 원칙이다:

- `messageEn`은 `arvlCd`×`arvlMsg2` **정확 행렬**(0↔`{S} 진입`, 1↔`{S} 도착`, 2↔`{S} 출발`, 3·4·5↔`전역 출발/진입/도착`(3은 `{X} 전역출발`·`{X} 전역출발 ({Y})`도 받는다 — 문장에 역이 없어 X와 `arvlMsg3`가 어긋나도 참이다, E94 2026-12-03 실호출), 99↔`N분( M초) 후`·`[K]번째 전역`)에서만 나온다. 코드와 문장 모양이 어긋나면 부재 + 모양만 계측(`console.warn`, 역명 제외). 분 ≥ 1·초 0~59·잔여역 ≥ 1 밖도 부재. `barvlDt`는 쓰지 않는다. 앱이 직접 조립하는 한 정거장 줄(`departedStopsBack` count 1)의 영어도 같은 문구 「Departed previous station.」이다(E94 2026-12-03 위원장 판정, 두 정거장 이상은 종전 문장).
- 괄호 현재역(`5분 후 (종각)`)은 문장에 넣지 않고 `currentLocationEn`의 원천이다(arvlMsg3 우선, 둘이 다르면 부재).
- 역명 → seed 영문: 도착 노선과 **같은 노선 후보 우선**(영문 표 동치 → 코어 접두), 남은 후보의 영문이 대소문자 무시로 둘 이상이면 괄호(줄바꿈 포함)를 뗀 기본 이름이 하나로 모이고 그 이름이 **괄호 없이 seed에 있을 때만** 그 이름이다. 붙임표 하나로 갈린 `창동`(`Changdong`·`Chang-dong`)은 `NAME_EN_SPELLING` 표로 `Changdong` 하나로 모은다(E94 판정 2026-12-03, 이 역만이고 일반 규칙으로 넓히지 않는다)(E94 2026-12-03 위원장 판정 「괄호 속 부역명만 다른 같은 역은 기본 이름」: `Ichon`·`Ichon (National Museum of Korea)` → `Ichon`, 대구 `Yongsan\n(Seobu…)`가 섞인 용산 → `Yongsan`), 아니면 부재. 같은 노선 후보가 하나면 부역명까지 그대로다(1호선 `Cheongnyangni (University of Seoul)`). 다른 도시 행은 거르지 않는다 — seed에서 다른 도시 행이 기본 이름을 가르는 이름은 `교대` 하나이고 그 역은 괄호 없는 영문이 없어 효과 0(전체 역 2,888줄 실측: 영문 빠진 줄 409 → 185, 기존 영문 값 변화 0). ⚠ 서울역은 seed에 `Seoul Station`(1·4호선)·`Seoul`(인천국제공항선)·`Seoul station`(경의중앙선) 3표기라 노선 문맥 없이는 부재다 — 공항철도 열차의 `서울 출발`이 이 함정에서 검출됐다(게이트 1차 33/35).
- `trainLineNm` `{종착}행 - {방면}방면( (급행)| (ITX))` → `To {Dest} via {Via}`(급행 꼬리는 `express` 필드가 따로라 버리고, `(ITX)`는 그런 표지가 없어 `… (ITX)`로 싣는다 — 경춘선 `btrainSttus` = `ITX`). 6호선 `응암순환(상선)`은 행선 자리에서 `Eungam Loop`, 방면·현재역·문장 자리에서 역 `Eungam`이다. 종착 자리 규칙은 `destinationNameEn` 하나라 대중교통 안내(`transit-track` `destinationNameEn`)도 `Bound for Eungam Loop`다(E94 판정 2026-12-03, 서울교통공사 공식 영문은 확인하지 못함). 방면의 괄호 노선 힌트(`신촌(경의중앙선)`)는 seed 매칭 힌트로 쓴다.
- `directionEn`은 상행 `Upbound`·하행 `Downbound`·내선 `Inner Circle`·외선 `Outer Circle`이다. 상행·하행은 역 시간표 줄(`messages/*.json` `timetable.direction`)과 같은 낱말이라야 한다(E94 문구 확정 18번, 2026-12-02: 한 화면에서 `Line 6 Down`과 `Line 6 Downbound`로 갈렸다, 가드 `subway-arrival-en.test.ts`).
- ⚠ **8호선은 열차가 아직 오지 않은 역의 줄에도 코드 1(도착)을 싣는다**(「[5]번째 전역」·「전역 출발」에 1): `arrivalMessageEn`은 8호선이고 코드가 1일 때만 문장이 뜻하는 코드로 읽는다(`reconcileArvlCd`와 같은 축, E94). 자기 역 문장의 어긋남(「수진 진입」에 1)은 어느 쪽이 맞는지 몰라 부재다.
- **원천의 역 이름이 seed와 다르면 `station-name-alias.ts` `seedStationName`이 잇는다**(E94, 도착과 시설 위치 공용): 옛 이름(뚝섬유원지·지제·당고개)과 줄인 이름(동역사·구로디지털)이다. 근거는 역 코드, 공식 개명, 이웃 역 셋 중 하나다. 신길온천은 seed 「능길」로 잇지 않고 도착 자료의 이름만 `ARRIVAL_NAME_EN`이 「Singiloncheon」으로 옮긴다(위원장 판정 2026-12-28). 2호선 지선 열차의 종착 `성수지선`·`신도림지선`은 `destinationNameEn`이 「Seongsu Branch」·「Sindorim Branch」로 옮기고, 지선 판정 코드는 한국어 원문을 본다. seed의 영문 자체가 틀리면 `build-subway-stations.py` `NAME_EN_FIXES`와 자료 값을 함께 고친다(테스트가 대조한다).

### 순환선(2호선)은 방향·종착 두 필드가 모두 다르게 동작한다

승차 후보 판정(`classifyBoardingCandidates` ↔ `classifyTransitBoardingCandidates`)이 쓰는 두 필드가 2호선에서만 갈라진다. 실호출 확정 2026-08-16.

- **방향 표기가 `내선`/`외선`이다**(상행·하행 아님). 대응은 **내선 = wayCode 2, 외선 = wayCode 1**. 근거는 순환선 반대편 4개 역의 ODsay leg 8건 + 한 바퀴 13개 역 도착 표본 52건의 직전 역(`currentLocation`)이 같은 순환 순서를 어긋남 없이 따른 것이다. ⚠ **한 역 표본으로 확정하지 말 것** — 그 역에서 마침 그랬을 경우와 구분되지 않는다.
- ⚠ **종착역은 상수다.** 13개 역 52표본이 **전부 "성수"**였다(양방향 모두). 열차별 종착이 아니므로 **종착 검사에 태우면 안 된다** — 경유 목록에서 성수가 하차역보다 앞선 구간(을지로입구→잠실은 성수 9 < 잠실 14)에서 **모든 열차가 활성화 차단**된다. 성수보다 앞에 있는 열차가 성수 **다음** 역의 도착 목록에 오르는 것이 그 열차가 성수에서 끝나지 않음을 증명한다.
- **근본 이유는 전제다**: 종착 검사는 "경유 목록의 순서가 곧 열차의 잔여 경로"라는 **선형 노선의 전제**에 기대는데 닫힌 고리엔 그 전제가 없다(진행 방향 어느 역이든 앞에 있다). 그래서 판별자는 역 이름도 노선 번호도 아닌 **방향 표기 자체**(`isLine2Direction`)다.
- ⚠ **지선(성수·신정)도 내선/외선을 쓴다** — "내선이면 순환선"이 아니다(8개 역 실측). 그래서 그 판별자는 지선까지 함께 걸러내는데, 두 가지가 확인돼 안전하다: ①**방향 대응이 본선과 같다**(ODsay 지선 leg 4건이 도착 표기와 일치 — 이쪽이 안전 축이다. 뒤집혀 있으면 반대 방향 열차만 남는다) ②**종착 검사가 지선에서 잡아낼 것이 없다**(종착 값이 `"성수지선"`·`"신도림지선"`이라는 **역명 아닌 라벨**이거나 `"신설동"`·`"까치산"`이라는 **그 지선의 종점**이라, 어느 쪽도 하차역보다 앞설 수 없다). 지선은 선형이므로 언젠가 중간 회차 열차가 생기면 이 면제가 위험해진다 — 그때는 판별자를 노선 축으로 좁혀야 한다.

---

## 지하철 열차 위치 (`seoul-subway-position` → `/api/transit/position`, E35)

### 승차 중 현재역(실시간 열차 위치)은 상태 머신 밖 표시 상태다

정본 spec `docs/superpowers/specs/2026-09-23-riding-current-station-design.md`. `realtimePosition`을 승차 상태 머신에 접붙인 설계는 2026-08-23에 BLOCKER 11건으로 기각됐다(판정서 `2026-08-23-express-stop-data-verdict-design.md` §3) — 기각 사유는 전부 "판정을 위치로 대체"에서 나왔다. 그래서 위치는 **표식만** 채운다.

- **리듀서는 위치를 모른다.** 위치 상태(`TransitRidingPosition`)는 오케스트레이터(웹 `useTransitGuide`·iOS `TransitGuideModel`)가 들고, 소스 가드 `transit-riding-position-guard.test.ts`가 리듀서·기존 조망·앵커 파일의 참조를 막는다. 도착·승격·하차·`neverSeen` 판정은 도착 API가 한다.
- **예외 하나: 위치로 추정 도착**(A93 D7, 2026-12-25). 도착 조회에 내 열차가 없는 동안 열차가 하차역에 온 것으로 보이면 오케스트레이터가 `alightPresumed`를 보내고, 리듀서는 **추정** 도착으로만 받는다(「도착한 것 같습니다」로 알리고 저절로 넘어간다. 넘어가기 전에 도착 조회가 그 열차를 다시 보면 승차 중으로 되돌린다). 조건은 순수 함수 `transitAlightPresumed`(웹 ↔ Kit ↔ `:kit`, 공유 fixture)가 정본이고, 새 위치를 싣기 **전의** 래치로 판정한 뒤 싣고 보낸다. 리듀서가 위치 모듈을 읽지 않는 것은 그대로다: 받는 것은 국면 세대 하나뿐이라 늦은 응답은 `phaseGen`이 거른다.
- **켜는 구간**: riding ∧ 지하철 ∧ 식별 잠금 ∧ `signal ∈ {notYetVisible, neverSeen}`(도착 피드 미관측). 별도 타이머 없이 **도착 폴 한 번에 최대 1회**, dispatch 뒤 상태로 판정한다 — 주기·백그라운드 폴·유휴 정지·즉폴 금지를 상속한다. 결박(riding 진입 × 열차)당 max(30, 2×구간 소요)회, 실패는 세지 않는다.
- **결박 = `legIndex`·`phaseGen`·`vehicleId`.** 리듀서가 riding 진입마다 `phaseGen`을 올리므로 리셋 지점을 나열하지 않아도 옛 관측이 무효가 된다. ⚠ 응답은 **요청 시점 결박**을 함께 넘겨 거른다 — 없으면 탑승 변경 뒤 옛 열차의 늦은 응답이 새 결박에 "새로 시작"으로 흡수된다(설계 리뷰 M1).
- **표식 수명**: 단조 래치(뒤 역은 2회 연속일 때만 재시작), 보존 창 180초(만료 시 래치 소거), 동결 레코드(나이 300초 초과) 무시, 조인은 `uniqueViaStopIndex`(유일 매칭). 경유역 표식은 도착 유래(`arvlMsg3`)와 위치 중 **큰 값** — 위치 피드가 전역 출발(`trainSttus` 3)에서 한 역 먼저 바뀌어 작은 값을 고르면 인계 순간 뒤로 튄다. 인계 뒤(`tracking`)엔 도착 쪽이 따라잡을 때까지 래치를 둔다.
- **상태 문장**: 위치가 잡혀 있으면 신호 문장(A33 "하차역에 가까워지면…"·`neverSeen` 상태 문장) 자리를 "현재 위치 {역}."이 차지한다. 상시 표시·복귀 낭독·웹 탭 복귀가 같은 선택기를 지난다. 화면은 조회 시계(`positionClock`), 렌더 밖 통지(복귀)는 지금 시각으로 창을 판정한다.
- **`neverSeen` 경고 보류**: 그 순간 현재역이 보이면 경고(문장·약한 톤)를 결박째 보류하고 폴마다 처분한다 — 결박이 바뀌거나 신호가 `neverSeen`이 아니게 되면 버리고, 신호가 그대로인데 현재역을 잃으면 그때 이벤트 창구로 낸다. 배선은 소스 가드가 잠근다(10폴 × 60초라 실제 시계 테스트 불가).
- ⚠ **주변 확인 앵커는 위치를 따르지 않는다**(접근성 감사 M1) — 승차 내내 약 2분마다 앵커가 바뀌면 `SurroundingsSceneSection`이 읽던 장면을 버린다. 앵커는 종전 `transitSurroundingsAnchor(state:leg:)` 그대로다.
- ⚠ **위치 조회는 도착 폴 직렬 구간 안이라 시간 상한이 필수다**(서버 upstream 5초, 웹 `AbortSignal.timeout` 8초, iOS `APIClient.get(timeout: 8)`). iOS는 위치 조회를 `pollOnce` 밖(폴 루프)에서 불러 `pollEnd elapsed` 계측에 섞지 않는다.

### 지하철 열차 위치 API (`realtimePosition`, 2026-09-23 실측)

- 도착 API와 같은 호스트·키·http 전용·**같은 봉투 계열**(정상 중첩 `errorMessage.code`, 에러 평면 `code`) — 결과 코드 판독 `swopenResultCode`를 공유하고, 서울 열린데이터·data.go.kr 공용 파서에는 넣지 않는다.
- `trainNo` = 도착 `btrainNo`(5·2·1호선·공항철도 완전 일치, 선행 0 `0110`·영문 접두 `A…` 포함). 한 편성이 위치 목록에 없는 결측은 있다(공항철도 4편성 중 1). `statnNm`은 부역명 포함.
- `trainSttus` 0 진입 · 1 도착 · 2 출발 · 3 전역 출발. `updnLine`은 **파싱하지 않는다**(규격 문언과 실측 방향 불일치 기록 — 소스 가드).
- INFO-200 = 0행(운행 밖과 노선 미제공이 같은 코드). 매핑표 20노선 중 `중앙선`만 미제공 — 클라이언트는 노선 0행 3회 연속이면 그 결박에서 그만 묻는다.
- ⚠ **조회 창 끝 번호가 곧 행 수다**(`0/5` → 5행). 비혼잡 1호선이 69행이라 `0/200`. `total > 받은 행 수`면 서버 로그(`조회 창 초과`).
- 노선 단위 **인메모리** 캐시 20초 + 비행 공유, 실패 비캐시. ⚠ Next 데이터 캐시는 stale-while-revalidate라 한동안 조회가 없던 노선의 첫 요청이 낡은 목록을 받는다 — 실시간 표식에선 그것이 곧 거짓 위치다.
- 실호출 게이트 `scripts/verify-transit-position.mjs`(dev 서버 필요, 낮 시간대, `--all-lines`는 20노선 제공 여부). 표기 일치 판정은 "완전 일치 조인 ≥ 1"이고 결측은 관측으로 따로 적는다 — 표기 불일치는 노선 단위로 체계적이라 노선 전체가 0이 된다. 역명 대조는 seed **전체** 역명으로(코레일 구간은 `경부선`, 공항철도는 `인천국제공항선`으로 적혀 있다).

## 카카오 지하철역 POI — 역 전화번호 (E44, `StationPhone.swift`)

iOS 역 상세 전화 줄·경유역 로터 "전화 걸기"가 기대는 카카오 키워드 검색의 모양이다. 설계 정본은 spec `docs/superpowers/specs/2026-09-17-station-detail-reorg-design.md` §5.

- 경로(ODsay)·역 메타·시설 응답엔 전화번호가 없다. `/api/places?query={역명}역`(장소 트랙만·3초·`lang=ko`)의 **노선별 역 POI**가 번호를 주고, 이름은 `"{역명}역 {노선}"`·분류 끝 조각이 노선(`수도권5호선` 등)이다. 이름은 **마지막 공백**에서 갈라 역 키·노선 키를 만든다(첫 `역` 앞으로 자르면 `동대문역사문화공원`이 `동대문`과 섞인다).
- 같은 검색에 역 아닌 POI가 섞인다: 출구 POI는 분류 끝이 `지하철출구`, 네이버 병합 역 POI는 분류가 `…>지하철,전철`로 뭉개지고 번호가 없다. 둘 다 역 레이아웃·후보가 아니다(`stationLayoutKind`).
- 번호는 세 부류다: 역무실 직통(서울교통공사 `02-6110-xxxx` 등) · 운영사 대표번호(숫자만 8자리이고 `15`·`16`·`18` 시작 — 코레일 1544-7788·공항철도 1599-7788·부산교통공사 1544-5005, 표시만 "대표번호"로 가른다) · 없음(서해선·신림선·GTX-A POI). 판별은 번호 모양만 보고 운영사 이름 표를 두지 않는다.
- ⚠ **환승역 역 POI가 다른 노선 역무실 번호를 가질 수 있다**(가락시장 `3호선` POI에 8호선 번호). 그 노선 번호는 별도 `"… {노선} 역무실"` POI에만 있을 수 있고 그 분류가 `기차역관리운영`·`지하철,전철`로 갈린다 — 역무실 POI는 분류로 거르지 않고, 같은 역·같은 노선·1km·번호 있음이면 역 POI보다 먼저 쓴다(판정 ⑦).
- ⚠ **다른 노선 번호로 떨어지지 않는다.** 후보는 역 키·노선 키 일치 ∧ 역 좌표 1,000m 이내(동명이역 양평 53km 차단)이고, 후보가 모두 번호가 없거나 노선 키를 못 만들면 "없음"이다(사용자는 다른 노선 번호임을 알 수 없다).
- 노선 키는 웹 `LINE_EN`(`src/lib/subway-line-names.ts`)의 Kit 미러 영문 값이다(`수도권 수인.분당선` = `수인분당선`, `1호선` ≠ `인천1호선`). 항목 동일과 ODsay 관측 노선명 전부의 키 보유는 `station-phone-line-table-drift.test.ts`가 잠근다.
- 약관(spec §7): 조회는 URL 캐시가 없는 전용 세션이라 응답이 디스크에 남지 않고, 결과는 앱 메모리에 최대 6분만 둔다(`StationPhoneStore`).
- 실호출 게이트는 `StationPhoneLiveGateTests`(스위치 `STATION_PHONE_GATE=<기대표 JSON>`, 기본 꺼짐)다. 실제 `StationPhoneService`를 프로덕션에 불러 독립 기대표와 대조하고 빈 기대표는 실패다. 입력·기대표는 사용자 이동 경로라 저장소 밖에 둔다(spec §8). 선택 규칙을 바꾸면 다시 돈다.

### 역 상세 레이아웃은 `stationLayoutKind`(Kit `StationPhone.swift` ↔ 웹 `station-phone.ts`)가 켠다

역 모양 레이아웃(역 정보·도착·시간표·시설 순서)은 `stationLayoutKind`로만 켠다. 넓은 `isStation`으로 켜면 출구 POI(분류 끝 `지하철출구`)·"철도" 업체·이름만 "역"인 장소까지 역 모양이 되므로, `isStation`은 역 섹션 로드와 비역 분기의 역 섹션 표시에만 쓴다. 가드 `src/lib/__tests__/station-detail-guard.test.ts`, 노선 표 미러는 `station-phone-line-table-drift.test.ts`(웹·Kit·안드로이드 `:kit` 세 벌). 역 판정 표는 공유 fixture `station-layout-cases.json`을 웹·Kit·`:kit`이 함께 읽고, 웹 배치는 `PlaceDetailStationLayout.test.tsx`가 잠근다.

---

## 실시간 혼잡도 (`seoul-congestion` + `congestion-area.ts` → `congestion.ts`)

### 실시간 혼잡도

서울 `citydata_ppltn`, seed 116영역. ⚠ **중심-반경 원 금지** — 판정은 최근접 구성 지점 ≤300m, 중첩 시 중심 최근접 1개. 봉투가 3형째라 공용 파서 스코프 밖. 캐시는 좌표가 아니라 **영역 코드** 단위 5분이고 `area:null`은 오류가 아니다(서울의 91%).

서울 `citydata_ppltn`. spec `2026-08-01-realtime-congestion-design.md`.

- 영역 경계가 미공개라 종전엔 착수 불가로 판정했는데, 전체 `citydata`의 `SUB_STTS`·`BUS_STN_STTS`가 **구성 지하철역·버스정류장 좌표(WGS84)**를 준다. seed는 `scripts/build-congestion-areas.mjs`(116영역·1,969지점, 가드 4종).
- ⚠ **중심-반경 원 금지.** 영역 크기가 0~1,872m로 제각각(중앙 475m)이라 잠실 원이 주택가를 삼킨다. 판정은 **최근접 구성 지점 ≤300m**, 중첩 시 중심 최근접 1개(잠실역 1번 출구는 3영역 동률 7m → 중심 78m인 "잠실역"). 임계값 근거: 매칭 대상 ≤120m vs 비대상 ≥676m 완전 분리, 서울 격자 8.9%.
- **봉투 3형**: 정상은 `RESULT` 없는 `SeoulRtd.citydata_ppltn` 배열, 오류는 점 포함 **평면 키** `"RESULT.CODE"` → 공용 파서 스코프 밖.
- 캐시는 좌표가 아니라 **영역 코드** 단위 5분. `area:null`은 오류가 아니고(서울의 91%) 이때 upstream을 호출하지 않는다.
- 등급어는 provider가 원문 통과, 번역은 표시 계층(`congestion-level.ts`). API가 한국어만 주므로 **완성 문장은 ko 로케일에서만** 노출한다. 인구수는 라우트에서 제거(해석 불가 수치).

---

## 자동차 경로 (`tmap-car` 기본 + `kakao-navi` 폴백 → `car-route.ts`)

### 자동차 경로

**ko 기본 Tmap**(2026-07-30 위원장 판정 — Tmap `description`은 도로명 포함 완성 문장, 카카오 `guidance`는 도로명 없는 조각). **낭독 문장은 `getCarRoute` 진입점의 `rewriteCarGuidance`가 다듬는다**(2026-08-10, 도보 동형 — "오른쪽 방향 후"류 「후」 결합 파손을 동사구로. ⚠ turnType 117/118은 회전이 아니라 갈래 선택이라 "우회전"으로 바꾸면 의미가 틀린다). guide별 수치 0은 **미제공 의미론**이라 소비자는 >0일 때만 병기한다. 게이트 `hasCarRouteKey`(=tmap∥kakao).

ko 기본 Tmap(2026-07-30 위원장 판정). 도보와 반대 구도로, Tmap `description`이 도로명 포함 완성 문장인 반면 카카오 `guidance`는 도로명 없는 조각이다. en은 `ncp-directions`이되 **ko 폴백 사유 둘**(NCP 키 부재·**기하 요청**)이 있고 전부 응답 `guidanceLang: "ko"`로 드러난다(A26 2026-08-31) — 기하 요청을 NCP로 보내면 `provider`·기하가 없어 실시간 안내가 조용히 간략 강등된다. 경유지는 NCP `waypoints`로 간다(E94 2026-12-02 실호출, 그전엔 미검증이라 ko로 보냈다): 경유 지점은 guide `type 87` 한 줄(원문 「Stop off」, 문장 「Arrive at your waypoint」 위원장 확정)이고 좌표는 `summary.waypoints[0].location`이다. 둘 중 하나라도 없으면 throw한다(카카오 내비 `type 1000`과 같은 계약, NCP 경유지 상한은 5개). 도로에서 먼 경유지(경복궁 근정전·남산·북한산 백운대·관악산 정상·한강 한가운데 7곳, 2026-12-02 실호출)도 code 0과 87 줄이 와서 「경유지가 도로 주변이 아님」(code 4)으로 영어 요청만 502가 되는 경우는 재현되지 않았다. 그래서 ko 재시도 폴백을 두지 않는다. 단 `summary.waypoints` 좌표는 입력 그대로다(Tmap·카카오처럼 도로로 스냅하지 않는다). 채팅 `get_car_route`도 같은 분기로 en 경유지를 NCP에 보낸다(종전 `unsupported:"waypoint"`). ⚠ 87·88은 지점·방면을 싣지 않으므로 `rewriteNcpInstruction`이 머리 낱말 검사보다 **먼저** 코드로 가른다 — 원문 「Stop off」는 동작 낱말 집합 밖이라 검사 뒤에 두면 원문 그대로 나온다.

- **en(NCP) 구간 문장은 `rewriteNcpInstruction`(`ncp-directions.ts`)이 우리 문장으로 다시 쓴다**(E94 2026-12-02): NCP 응답의 구조화 값은 `guide[].type`(공식 「분기점 안내 코드」 1~123)과 거리뿐이고 지점·방면 이름은 `instructions` 안에만 있어, 동작은 코드로 쓰고 ` at X`·` toward 'Y'`만 원문에서 뗀다(4/5 「왼쪽/오른쪽 방향」은 Tmap 117/118처럼 갈래라 `Keep left/right`, 회전 교차로는 시계 방향 그대로). 이름의 약어·붙은 낱말·가운뎃점(`Int'l`·`Jct.`·`IC`·`TG`·`HannamdaeBridge`·`·`)은 실응답에서 본 닫힌 표로만 푼다. ⚠ **거리는 문장에 넣지 않는다**: `guide.distance`는 이전 분기점부터 이 분기점까지라 소비자 `carStepLine`(웹 `route-step-items.ts` ↔ Kit·`:kit` `Format` ↔ CLI `carStepLineEn`, 공유 fixture `car-step-line.json`)이 `guidanceLang: "en"` 줄만 「In 716m, turn right…」로 문장 앞에 둔다(위원장 판정 2026-12-02. 뒤에 붙이면 「돈 뒤의 거리」로 읽힌다). 첫 글자는 재작성 문장의 첫 낱말 집합(`Go`·`Turn`·`At` 등)일 때만 내리므로, 이 함수가 줄 첫 낱말을 새로 만들면 그 집합 네 벌(웹·Kit·`:kit`·CLI)도 고친다. 한국어 줄은 문장 뒤에 붙인다. 카카오 폴백의 거리와 시간도 원천은 「이 지점까지」라, `kakao-navi.ts` `normalizeRoute`가 한 칸 앞 줄로 옮겨 그 지점 뒤로 갈 값으로 싣는다(목적지 줄은 0). fail-safe: 모르는 코드, 머리 구절에 동작 낱말 밖의 말, 한글이 섞인 문장은 원문 통과(실호출 게이트가 코퍼스 밖 「Left turn yield」를 이렇게 잡았다). 코퍼스 `src/lib/__tests__/fixtures/ncp-car-en-corpus.json`(10경로 135문장), 실호출 게이트 `src/__realcall__/ncp-car-en-guidance.test.ts`.
- **낭독 문장은 서버 `rewriteCarGuidance`(`src/lib/car-guidance.ts`)가 다듬는다**(2026-08-10 위원장 판정, 도보 `rewriteWalkGuidance` 동형). Tmap 문형은 `{지점}에서 {방면}으로 {행동} 후 {도로}를 따라 {거리} 이동` 하나뿐이고(전국 12경로 212문장 전수), `{행동}` 자리의 상태·위치 명사(오른쪽 방향·터널·고가도로옆 등 53% = 112/212)가 「후」와 결합이 깨져 동사구로 푼다("오른쪽 길로 들어선 뒤"·"터널을 지나"). 적용 지점은 `getCarRoute` 진입점 한 곳(웹·iOS·CLI·채팅·실시간 안내 동조), 미매칭·회전 계열·카카오 폴백 문장은 행동 어절이 원문 통과(fail-safe). 거리 꼬리 "{도로}를 따라 {N}m 이동"은 문형과 무관하게 `formatDistance`로 바꾼다(2026-10-05 A60 위원장 판정: 1km 미만 m 그대로, 1km 이상은 원값 km "2.197km" — 반올림하지 않는다, 앱의 다른 거리와 같은 규칙). 꼬리를 다시 파싱하는 소비자는 없다(스토어 iOS 2.1·2.0·1.19는 문장을 그대로 읽고, 짧은 안내는 `at`·`toward`, 행동은 `action`). en(NCP)은 이 재작성을 타지 않는다. 코퍼스 fixture는 `src/lib/__tests__/fixtures/tmap-car-corpus.json`.
  - ⚠ **"오른쪽/왼쪽 방향"(turnType 117/118)을 회전 어휘로 바꾸지 말 것**: 코퍼스 실측으로 48%/69%가 같은 도로로 이어진다(올림픽대로→올림픽대로) — 교차로 회전이 아니라 자동차전용도로의 갈래 선택 지시라, "우회전"으로 바꾸면 문장은 자연스러워지고 의미가 틀린다.
  - 자동차에도 임박 층이 있지만(2026-08-23 K2) **문장을 보지 않는다** — 행동은 Tmap `turnType`을 서버가 `action`(`carActionFromTurnType`, 공식 코드표)으로 투영한 별도 필드이고 리듀서는 그것만 읽는다(웹 `stepActionFor`; Kit `step.action` 직접). 그래서 재작성이 깨뜨릴 하위 판정은 여전히 없다. ⚠ `action`이 없으면 침묵이다 — 문장 분류로 폴백하지 말 것("오른쪽 방향"이 회전으로 분류된다). 182·183은 "도착안내 왼쪽/오른쪽"(목적지 위치)이지 비보호 회전이 아니다.
  - **짧은 안내(임박·주기)의 지점·방면은 서버 `at`·`toward`(additive)가 정본이다**(2026-10-03 E61, spec `2026-10-03-car-short-guidance-design.md`): `carLandmark`(`car-guidance.ts`)가 재작성 **전** Tmap 원문을 `rewriteCarGuidance`와 같은 문형으로 가르고, 진입점 `getCarRoute`가 기하 옵트인일 때만 싣는다(`rewriteCarBriefing(b, { landmarks })` 기본값 없음 — 미지정 응답 byte 불변). 이름 없는 지점(`교차로`·`분기점`·`고가차도`)과 지점과 같은 방면은 서버가 뺀다. 클라이언트는 경로 스텝의 `carLandmark`(웹 `StepSpan` ↔ Kit `GuideStepSpan` ↔ `:kit`)에서 읽고 문장을 고르며(`carImminentLine` ↔ `GuideText.carImminentText(_:landmark:)`, 주기는 지점만), 비-ko 화면은 `carSpokenLandmark`가 한글 이름을 뺀다(공유 fixture `car-landmark-cases.json`). ⚠ 문장(`guidance`)에서 지점을 다시 파싱하지 말 것 — 재작성 어휘가 바뀌면 같이 흔들린다. ⚠ 운전자 모드는 종전 단문(`guide.carDriverNotice`·`carCommand`)이고 지점을 싣지 않는다. 실호출 게이트 2026-10-03: 3경로 행동 지점 30곳 중 지점 21·방면 18.
- **도로 이름은 스텝이 아니라 링크 단위다: "현재 도로"는 `roadSpans` + `roadNameAt(진행거리)`만 지난다**(E56 2026-09-30, spec `2026-09-30-car-current-road-line-design.md`). 원천은 기하 옵트인 응답의 `roadLinks`(Tmap `LineString.properties.name`, `"일반도로"`는 서버가 `null`로 낮춘다). Tmap 스텝의 `name`은 우리가 `""`로 채우는 자리라 쓸 데가 없다. ⚠ **한 안내 구간 안에서 도로가 바뀐다**: 6구간 93스텝 실측에서 15%가 이름이 다른 링크를 둘 이상 담았고(예 "…우회전 후 통일로를 따라 338m 이동"의 링크 = 통일로 338m + 퇴계로 931m, 안내 지점 없음), 안내문의 "{도로}를 따라 {거리}"는 **첫 링크**의 이름·거리다. 그래서 스텝별 도로 이름 필드는 첫 링크·최장 링크 어느 규칙이든 틀린 구간을 만든다: 만들지 말 것. 안내문을 잘라 도로를 뽑지도 말 것("수원광명 고속도로를 따라"에서 "고속도로"만 남는다). 링크 누적 길이와 폴리라인 진행거리는 조금 어긋난다(스텝 경계 최대 51m / 67km, 도심 21m 이하). 실호출 게이트 `scripts/verify-car-road-names.mjs`(`--collect` Tmap 6건 · `--from-corpus` 재생, 원응답은 `~/gildongmu-private/field-logs/car-road-names-2026-09-30/`): 채움률 거리 기준 0.982. 카카오 폴백은 기하가 없어 세 줄 화면 자체가 서지 않는다. en 세션의 기하 요청은 NCP가 아니라 Tmap ko로 가므로(A26) 원천이 같고 도로 이름은 한국어다.
- **정체 구간은 옵트인 `traffic=1`의 `congestion`이고 provider 코드표는 방향이 반대다**(E80 2026-11-07, spec `2026-11-07-e80-car-traffic-design.md`). Tmap은 요청 본문 `trafficInfo:"Y"`에 `LineString.geometry.traffic`(`[시작 index, 끝 index, 혼잡도, 속도]`, 0 정보없음·1 원활·2 서행·3 지체·4 정체 — **클수록 막힘**)으로, 카카오는 `road_details=true`에 `roads[].traffic_state`(0 없음·1 정체·2 지체·3 서행·4 원활·6 사고 — **작을수록 막힘**, 6은 정체로 친다)로 준다. 같은 호출에 덧붙어 호출 수는 늘지 않고, Tmap 옵션 유무 대조에서 안내 문장·좌표 수가 같았다. 코드표는 provider 파일(`tmapCongestionPieces`·`kakaoCongestionPieces`) 안에서만 읽고, `car-traffic.ts` `summarizeCongestion`이 정체 조각을 200m 간격으로 이어 붙여 500m 이상만 `{road, startMeters, lengthMeters, start, end}`로 싣는다. 응답 3-state: `congestion: {jams: []}` = 정체 없음, `null` = 정보 없음(교통 정보 있는 길이가 경로 총거리의 80% 미만·해석 실패·NCP en — 분모는 조각 합이 아니라 총거리, Tmap은 정보 없는 LineString에 조각을 만들지 않는다), 경로 조회 실패는 종전 502. iOS는 정체만 관용 디코딩한다(형식이 어긋나면 경로는 살리고 nil). 미지정 응답엔 키가 없다(byte 불변).
  - ⚠ **CLI·MCP·채팅은 `traffic=1`을 싣지 않는다**: Tmap 회원약관 제15조⑧·카카오 운영정책 13호가 제3자 재제공을 막는다. 응답에도 provider 원값(구간 index·속도)은 싣지 않고 우리가 요약한 구간만 싣는다. 낭독 금지 조항은 두 회사 모두 없다(약관 원문 확인 2026-11-07).
  - **주행 중 새 정체는 응답의 진행거리가 아니라 좌표로 가른다**: 재조회 응답은 지금 위치에서 다시 찾은 경로라 안내 중인 경로와 다를 수 있어서, 정체 시작·끝을 지금 경로에 투영해(수직 40m 안, 투영 길이가 정체 길이와 `max(150m, 25%)` 안 — 양 끝만 걸린 우회로 정체 배제) 시작이 지금 진행거리보다 앞이고 아는 정체(시작·재경로 조회에서 본 것과 알린 것)와 겹치지 않을 때만 새 정체다. 가장 가까운 하나만 알리고 그 하나만 아는 정체에 더한다.
  - ⚠ **호출부 규칙 넷**(웹 `announceNewJam` ↔ iOS `announceNewCarJam`, 가드 `e80-traffic-wiring-guard.test.ts`): 정보는 Tmap만 센다(카카오 폴백 재조회는 코드표·경로가 달라 오보) · 기준선이 없으면(아는 정체 null) 첫 정보는 말없이 기준선 · 응답 뒤 이탈이면 침묵 · 보류 중이거나 말하는 중인 통지가 있으면 밀어내지 않고 건너뛴다(latest-wins 한 칸이 임박 명령을 밀어낸다, iOS는 `speechBusy`로 운전자 채널·기기 음성 대기 칸까지). 말하지 못하면(`onDropped`, 웹도 같은 모양) 알린 하나를 되돌린다. 판정은 웹 `newJamsAhead` ↔ Kit `newCarJamsAhead` 공유 fixture `car-jams-ahead-cases.json`. 재조회는 6분·여정 10회(웹 `CAR_ETA_*` ↔ iOS `carEta*`).
- guide별 `distanceMeters`/`durationSeconds`는 0이 **미제공 의미론**이다. 소비자(웹·iOS·CLI)는 >0일 때만 수치를 병기한다(0m 중복 낭독 차단).
- 폴백은 Tmap throw 시에만 카카오모빌리티(관측된 "경로 없음"류 graceful 코드가 없어 현재는 전량 throw).
  - 동작으로 끝나는 guide type(`THEN_MOVE_TYPES`)은 거리를 넣은 문장 「좌회전 후 1.248km 이동」을 `guidanceWithDistance`에 더 싣고 `carStepLine` 네 벌(웹·Kit·`:kit`·CLI)이 있으면 그 문장을 읽는다(E94). ⚠ `guidance`에 거리를 넣지 않는다: 이미 나간 앱이 뒤에 거리를 붙여 두 번 읽는다.
- 게이트 `hasCarRouteKey`(=tmap∥kakao, 라우트·채팅 declaration 공용). 캐시 `no-store`(실시간 교통, 両 provider 동일) + IP 레이트리밋 60초 10회(Tmap 일 1,000건 쿼터를 도보 폴백과 공유하므로 walk 동형 비용 방어).
- NCP `duration`은 **밀리초**다(`CLAUDE.md` 단위 함정 참조).

---

## 실시간 길 안내 (톤·정지 판정·오디오 세션)

### 안내 경로 origin은 "신선한가"가 아니라 "정확한가"로 고른다

**안내 경로 origin은 "신선한가"가 아니라 "정확한가"로 고른다**(2026-08-17 A18). 세션이 시작되는 순간은 차량 하차·실내 탈출 직후라 대개 그 세션에서 GPS가 가장 나쁜 순간이고, 그래서 **첫 fix와 가장 나쁜 fix가 구조적으로 같은 fix**다. 그 좌표가 origin이 되면 경로가 통째로 다른 곳에서 출발하고(실보행 115m → 건너야 할 횡단보도가 경로에 없었다), 오류·빈 결과가 아니라 멀쩡한 200 응답이라 낭독만 듣는 사용자에겐 반증 채널이 없다. `BeaconModel`의 시작 조회 대기 분기는 Kit `routeOriginStep`(수용 ≤30m·≤10초면 즉시, 미달은 100m 이내 최선값 보관, 15초 상한에 최선값, 없으면 간략 폴백)만 지난다. ⚠ **`isUsableFix`를 조이지 말 것** — 비콘 앵커·최종 접근은 느슨한 정확도가 의도다(500m 전 정밀 좌표보다 40m 오차의 지금 좌표). ⚠ **재측위(`currentCoordinate()`) 의존을 되살리지 말 것** — 의존을 끊은 것과 판정을 버린 것은 다른 일이며, 정책은 스트림 위에서 구현한다. origin fix는 `routeOrigin` 로그 1줄로 반드시 남긴다(계측 전 early-return이 원인 값을 지운 것이 이번 판정의 병목이었다).

### 소리와 음성은 같은 청각 채널이다 — 톤 뒤 발화 계약

**소리와 음성은 같은 청각 채널이다 — 톤 뒤 발화 계약**(2026-08-14): 안내 효과음(잔여 0.6초 이상)이 재생 중이면 SR 통지는 그 소리가 끝난 뒤 게시된다. 판정은 `speechDeferStep`(Kit `GuideSpeechGate.swift` ↔ 웹 `guide-speech-gate.ts` 미러 — **톤 이름 목록 금지**, 축은 남은 재생 시간), 지연은 발화 창구 한 곳의 단일 슬롯 latest-wins(iOS `DeferredAnnouncer`·웹 재발화 타이머 공유 — **타이머·슬롯을 늘리면 서로의 문장을 덮는다**). ⚠ 새 통지 경로는 반드시 기존 창구(`announce`)를 지나야 지연이 걸린다 — iOS에서 `AccessibilityNotification` 직접 게시·웹 live region 직접 대입 금지. 사용자 활성화의 직접 응답만 `announceNow`(즉시·슬롯 무효화). 상세는 spec `2026-08-14-guide-speech-after-tone-design.md`.

### 대중교통 승차 추세 톤은 이벤트 소유가 신뢰 불가보다 앞이고, 앵커는 "마지막으로 전달된 잔여"다

**대중교통 승차 추세 톤은 이벤트 소유가 신뢰 불가보다 앞이고, 앵커는 "마지막으로 전달된 잔여"다**(E15 ②, 2026-09-02, spec `2026-09-02-transit-trend-tone-and-express-gate-design.md`): Kit `transitToneStep`(↔ 웹 `transit-guide-tone.ts`, 공유 fixture는 **리듀서 입력 단위**)은 도보 `toneLayerStep`과 배타 계층·앵커 비교만 공유한다 — 축은 정수 정거장 수(데드밴드 1), 정지 축 없음, 신규 소리 0. ⚠ 도보 순서(신뢰 불가 우선)로 되돌리지 말 것: 대중교통의 신호 전이는 항상 이벤트(weak 톤)와 함께 와 한 폴에 경고음 둘이 나고 새 재생이 앞 소리를 선점한다. ⚠ 이벤트가 있는 폴은 앵커를 그 잔여로 옮긴다 — 안 옮기면 사다리 발화 직후 같은 값에 closer가 난다. `neverSeen`·`notYetVisible`은 unreliable이 아니다(급행 오선택으로 실제 타고 있는 사용자에게 여정 내내 경고). 확정 도착만 억제, 추정 도착은 경고 유지. `TransitGuideModel`의 톤은 `playTone`(억제 가드 한 곳), 통지는 `DeferredAnnouncer`(톤 뒤 발화 — 도보와 같은 계약, 직접 응답만 `announceNow`)를 지난다.

### 소리를 낸 직후 세션을 끝내면 그 소리가 잘린다 — 순서가 아니라 대기가 답이다

**소리를 낸 직후 세션을 끝내면 그 소리가 잘린다 — 순서가 아니라 대기가 답이다**(2026-08-09 실사용 발견). `playTone` 뒤에 `endSession()`을 두는 순서 규칙은 톤의 *시작*만 `.playback` 아래에 두고, 한 줄 뒤의 카테고리 변경은 재생 **도중**에 떨어진다. 백그라운드에서 `.ambient`는 정의상 무음인 데다 오디오 백그라운드 모드의 근거도 함께 사라져, 2.2초짜리 도착 종이 거의 들리지 않은 채 끊긴다(종료음 `.stop` 1.3초도 같은 경로였다). 지금은 `BeaconTonePlayer.endSession()`이 재생 잔여 시간만큼 원복을 미룬다. ⚠ **`beginSession()`은 미뤄 둔 원복을 반드시 취소하고**(안 하면 새 세션 한복판에 `.ambient`가 떨어져 그 세션이 통째로 잠금 무음), **`shutdown()`은 취소한 뒤 즉시 원복을 마친다**(안 하면 화면을 떠난 뒤에도 공유 세션이 `.playback`에 남아 무음 스위치를 무시). ⚠ **전경에서는 증상이 없다** — 손에 들고 하는 시험은 이 계열을 통과시킨다.

### 결정 지점 안내는 두 층이고 거리가 다르다

**결정 지점 안내는 두 층이고 거리가 다르다**(2026-08-09): 30m `announceSteps`(전문)가 *무엇을* 할지, `imminent`(짧은 명령형 + 행동별 톤 + 햅틱, 유도식 10 + `PROJECTION_LAG_M` = 현재 20m — 초기 10m는 투영 지연에 잡아먹혀 회전을 지난 뒤 발화한 위험 실사고로 상향했고, lag 자체는 실보행 재판정 2026-08-12로 15→10)가 *지금이다*를 알린다. **walk 직진 구간의 주기 통지는 단문이다**(같은 재판정 — "{target}까지 {distance} 직진하세요", `walkPeriodicLine` ↔ `GuideText.periodicWalk`): 여러 행동을 한 문장에 싣는 조망은 30m 전문 1회의 몫이고 반복 채널에 실으면 과잉이다(car는 `carPeriodic` "{거리} 직진하다가 {명령}" 단문, E61부터 지점 있으면 "{거리} 직진하다가 {지점}에서 {명령}"). 문구 선택 분류기 `walkStepAction`(웹 `walk-action.ts`, 재작성 문장에 부분 문자열 판정)은 **서버 `attachStepActions`에서 돌고** 리듀서는 그 결과(`step.action`)만 읽는다(E16 축3) — Kit에는 분류기가 없다(2026-09-02 삭제, `GuideActionSource`·`stepActionFor`·`buildDisplayUnits(source:)`도 함께). 클라이언트에 문장 폴백을 되살리지 말 것. ⚠ **회전 표지를 건널목보다 먼저 본다** — "횡단보도"는 지명의 일부로 등장하므로("천호역 횡단보도에서 왼쪽으로 돌아…") 순서를 뒤집으면 좌회전 지점에서 "횡단보도를 건너세요"가 나간다. "좌측"·"우측"은 회전이 아니라 어느 쪽 횡단보도인지라 **마커가 아니다**. ⚠ **래치는 스텝 단위다** — 유닛 끝으로 뛰면 묶음의 첫 스텝만 분류돼 묶음 **안**의 회전이 통째로 침묵한다(실측 2건). ⚠ **`imminentUpTo < announcedUpTo`가 발화 조건이고 그래서 전문 낭독보다 앞이다.** ⚠ **이미 지난 경계엔 발화 금지**(하한 없으면 uncertain 뒤 창이 경계를 넘겨 착지한 fix에서 모퉁이를 돈 뒤에 명령이 나간다). ⚠ **행동 없는 경계는 발화만 건너뛰고 래치는 전진.** ⚠ **전문 시점 톤은 임박 층이 없는 프로파일(`imminentAheadM === null`)에만 남는 폴백이다** — walk·car 둘 다 임박 층이 있어(2026-08-23 K2부터 car도) 전문 시점엔 톤을 떼지 않는다. 임계 축만 다르다(walk 거리 20m, car는 아래 시간 축). ⚠ **햅틱은 백그라운드 미지원**이라 어떤 신호도 진동에만 싣지 않는다. ⚠ **마지막 결정 지점을 최종 접근이 선점하는 한계는 의도적 수용이다** — 미루게 하면 이탈 판정이 마지막 50m까지 연장돼 A6 헛경고율이 2배가 된다(실측). 설계는 spec `2026-08-09-walk-imminent-cue-design.md`. **walk 전문은 30m이고 거리를 말하며, 그 뒤 경계까지 주기 통지가 없다**(위원장 실보행 판정 2026-10-03 — 40m 전문 사이에 "…까지 직진하세요"가 끼어 회전 안내가 튀었다): 원시 d 30m는 실위치 약 20m(`PROJECTION_LAG_M`)이고, 전문은 `guide.announceAhead`("앞으로 약 {distance} 가다가 {step}", E62. 묶음이면 "다음 안내." 서두 뒤 첫 문장 앞, 늦은 전문(`late`)엔 없음)로 결정 지점까지의 **실위치** 거리를 단다(1m 미만이면 원문만). 낭독하는 숫자는 walk 주기 통지까지 `spokenRemainingMeters`(표시 좌표계와 같은 램프인 lag 차감)를 지나 하단 2행 숫자와 한 기준이고, 임계 비교는 원시 d 그대로다. ⚠ 거리 머리말은 그 순간에만 참이라 `lastGuidance`·억제 복구에는 원문을 둔다(되읽기가 지난 거리를 말한다). 전문 뒤 침묵은 리듀서 튜닝 `quietAfterAnnounce`(walk true·car false — car 주기 통지는 "{거리} 직진하다가 {명령}"이라 다음 행동을 담는다)이고, 마지막 유닛이 20m보다 짧은 무기하 세션은 최종 접근 진입이 마지막 전문 뒤로 밀려 임박 큐가 산다(종전 40m에선 선점, 공유 fixture가 잠근다). **임박 큐는 한 결정 지점에 세 번이고 문장은 첫 번만이다**(2026-08-26 위원장 피드백, spec `2026-08-26-imminent-triple-cue-and-session-idle-design.md`): 단계는 `[imminentAheadMeters, ...imminentRepeatM]`(walk 20·15·10m — 5m·0m 요청도 같은 `+lag` 유도식이라 0m 단계가 지난 경계 폐기 하한과 충돌하지 않는다), 상태 `imminentStage`, 이벤트 `stage`. fix당 이벤트 1개라 건너뛴 단계는 소급하지 않고, 반복 단계는 `lastAnnouncedAt`을 갱신하지 않는다(재통독 리듬이 밀린다). car는 `imminentRepeatM: []`. ⚠ 소비자가 `stage > 0`에 문장을 내면 4초 안에 셋이 겹친다. **임박 큐의 소리는 행동별 5종이다**(2026-08-22 N2): `imminentTone(action)`(웹 `walk-action.ts` ↔ Kit `WalkAction.swift`)이 횡단보도·왼쪽·오른쪽·뒤로 돌기(`WalkAction.back`)·그 외(`ahead`)를 가르고, 6a 방출부는 이 함수만 지난다(`"ahead"` 상수로 되돌리면 route-guide fixture 4건이 실패한다). 소리 파일은 손으로 만들지 않는다 — `scripts/build-guide-tones.py`가 정본이고 햅틱 타이밍도 그 상수에서 나온다. ⚠ `BeaconTone.left/.right`는 케이스가 행동이고 파일은 `LeftRightToneScheme`이 고른다(실기기 선택 대기, `docs/BACKLOG.md` N2).

### 횡단 중·정지 중 침묵과 늦은 전문 (E62)

spec `2026-10-03-crosswalk-guidance-design.md` §4(리듀서 세 벌 + 공유 fixture `route-guide-scenarios.json`의 `E62 …` 시나리오).

- **실위치 술어 하나**: `realD = d + PROJECTION_LAG_M`. 들어섰다 = `startD ≤ realD`. **횡단을 나갔다 = `endD ≤ realD` ∧ `min(startD + CROSSING_START_JITTER_M(6), 경로 길이 − 2) ≤ d`**(`crossingExitThreshold`·`crossingExited`) — ⚠ 뒤 조건을 지우지 말 것: +lag는 걷는 중의 투영 지연이라 연석에서 기다리는 동안엔 없고, 그 대기 중 원시 d는 흔들림으로 시작점을 4.9m까지 넘어 멈춘다(2026-10-03 로그). 없으면 15m 이하 횡단을 건너기 전에 다음 전문·행동 톤이 연석에서 나갔다. 대가는 16m 미만 횡단이 (16 − 길이) m 늦게 나가는 것. 경로 끝 상한(끝 2m 안쪽, 끝 바로 앞에 멈춰도 풀리게)이 없으면 목적지 직전 짧은 횡단 뒤 마지막 전문이 영영 막힌다. 늦은 전문의 행동 톤 하한은 경계지만, 바로 앞 스텝이 그 전문을 붙잡은 횡단이면 `max(경계, 그 나감 문턱 + LATE_TONE_SLACK_M 2)`(6m 미만 횡단 뒤 회전 톤 보존, 측위 공백 뒤 경계 너머 착지는 여전히 무음). 여유 6m는 대기 관측 두 번(최대 4.9m)에서 정했다 — 정확도가 나쁜 연석에서 넘을 수 있어 실보행 판정 축이다. 속도 비례 보정은 기각(10초 창 속도가 멈춘 뒤에도 걷던 속도를 끌고 온다).
- **횡단 스텝은 묶음을 끝낸다**(`unitAt`) — 횡단 뒤 스텝은 같은 유닛이 아니다(그 임박 문장이 횡단 도중 차도 위에서 나간다). 횡단 앞 짧은 스텝과는 묶인다(떼면 행동 없는 짧은 스텝 뒤 횡단 전문이 1초 차로 겹친다).
- **R1 횡단 중**(원시 `cur` 또는 실위치 스텝이 횡단) · **R2 정지 중**(`GuideFix.stopped` — `motionStep` 결과가 `stopped`일 때만, `speedUnknown`은 정지가 아니다. 기본값 없음) · **전문을 미루는 중**에는 주기 통지·되읽기를 내지 않는다. 정지 중엔 `lastAnnouncedAt`도 건드리지 않는다.
- **R3** 되읽기에도 `quietAfterAnnounce`, 되읽기 `indices`는 실위치 스텝부터 — 소비자는 첫 index(들어선 스텝)를 `parts.body`로 읽는다(돈 회전을 다시 지시하지 않는다). 진행 상황 "현재 안내"·억제 복구도 같다.
- **R4** 행동 없는 다음 구간(유닛이 그 스텝 하나 ∨ 그 스텝 ≥ 30m)은 30m 전 전문 없이 들어선 뒤 1회, 그 접근 구간엔 주기 통지 없음. **R5** 전문이 나간 유닛에 아직 나가지 않은 횡단이 있으면 다음 전문은 그 뒤. **R6** 그렇게 들어선 뒤 나간 전문은 `announceSteps.late`(소비자는 머리말을 붙이지 않는다 — 산술로 가르면 램프인 구간에서 샌다)이고, 첫 스텝에 행동이 있고 원시 d가 그 경계를 아직 넘지 않았으면 행동 톤을 함께 내고 그 경계의 임박 래치를 소비한다(분해된 둘째 횡단의 신호음). 튜닝 `deferAnnounce`·`silentWhenStopped`(walk true·car false).
- 임박 횡단 문장은 서버 `crossingClock`으로 "잠시 후 진행 방향 그대로 / 9시 방향으로 돌아 / 뒤로 돌아 횡단보도를 건너세요"(문장 정본 `guide.imminent.crosswalk*`, 시계 낱말 `guide.clockDirection`). 횡단 중 남은 거리 행은 `guideLiveRows.crossingRemaining`(10m 단위·하한 10, 음성 없음) — "횡단보도 끝까지 약 30m".

### 이탈은 돌아가기 국면의 시작이다 (E63)

spec `2026-10-03-offroute-return-design.md`(리듀서 세 벌 + 공유 fixture `route-guide-scenarios.json`의 `E63 …` 시나리오, 재생 기록 §11).

- **확정은 재조회가 아니다**: `offRoute{notice, reason, guidance, side, returnRelDeg, firstSpoken}`은 벗어난 쪽(수직거리 부호, `projectSigned` 오른쪽 +)과 돌아갈 시계 방향(진행 방위 기준, 목표점 = 확정 지점 창 최근접 + 10m)을 싣고, 새 경로는 리듀서 `rerouteNeeded{away|parallel|far}`에서만 조회한다(최솟값 + `rerouteAwayM` 또는 기준점에서 직선 `rerouteParallelM`, K fix ∧ 2초, 또는 수직 `rerouteFarM` 이상이 `rerouteFarS` 이어짐 — A70). ⚠ 오케스트레이터의 `case .offRoute`에 조회를 되돌리지 말 것 — 운전자 채널만 확정 즉시 조회다(iOS 소스 가드 `beacon-offroute-guard.test.ts`).
- **확정은 세 축의 OR이다**: 수직거리 축 · 방위 축 · 결합 확정(구속 창 수직거리 ≥ 20m ∧ 방위 창 안 불일치 5표 ∧ 일치 0 ∧ 투영 점프 아님, 사유 `joint`, walk만 `jointConfirmPerpM` 20·`jointConfirmMismatches` 5, car는 `null`). 상수는 잠정(A6).
- **돌아가기 국면의 투영은 확정 지점 창**(`dConf − 60 … + 200`, 끝에 붙으면 경로 전체)이고 구속 창이 아니다. 복귀만은 전역 후보 15m·8초(도보 `returnPerpM`), 유지 시각 초기화는 접근 제외 **전** 불일치 표다(진입 투영 기준 또는 15m 유일 후보 기준 — 블록 양쪽 경로에선 30m 진입 투영이 모호해 앞의 표만으로는 헛복귀한다).
- **"경로 다시 조회" 버튼은 자동 판정이 손을 든 회차에만 선다**(E69 2026-10-17, spec `2026-10-17-reroute-button-visibility-design.md`, 웹만. iOS는 E75, 안드로이드는 B16으로 버튼이 제목 행 「경로 새로고침」에 합쳐지고 래치는 문장 회차에만 쓴다): `offRoute` ∧ 회차 래치이고, 래치는 이 회차의 자동 조회가 경로 없음·신선도 미달·실패로 끝났거나 예산 소진(Kit·`:kit` `RerouteProposalGate.mayFetch` ↔ 웹 `mayFetchReroute`)으로 요청을 무시했거나 벗어난 채 30초 서 있을 때(`stillStep` ↔ 웹 `rerouteStillStep`, 돌아가기 국면 fix만 센다) 서고 회차 시작(확정)에서만 내린다(회차 안에서 사라지면 커서를 둔 사람이 맥락을 잃는다). 앞의 셋과 예산은 「새 경로를 자동으로 찾지 못했습니다.」를 한 번 말하고(말했음 표식은 버튼 래치와 따로이고, iOS·안드로이드는 전달된 시점에 서고 버려지면 다시 말한다, 웹은 버림 신호가 없어 게시 시점), 정지는 침묵한다. 실패 래치는 폐기된 조회(토큰이 오른 뒤)엔 서지 않는다. iOS 배선 가드 `reroute-button-visibility-guard.test.ts`.
- **보류(`hold`, 시계 11~1)는 리듀서가 톤을 내지 않고 소비자가 말하지 않는다**: 그 회차의 `backOnRoute{spoken: false}`엔 복귀 문장도 없다. 소비자는 리듀서 `spoken` ∧ 실제 게시 기록 둘 다 볼 때만 "경로로 복귀했습니다"를 말한다(iOS `.high` — 복귀가 이탈 행(웹은 재조회 버튼도)을 지워 커서가 움직인다. 운전자 채널은 게시 기록만) — iOS 게시 기록은 게시 번호 집합(버려진 번호만 뺀다. 단일 Bool이면 백그라운드에서 버려진 재통지가 들은 확정 문장의 기록을 지운다).
- **상태 행은 벗어난 쪽만**(위원장 판정 2026-10-04): 시계 방향·"뒤로 도세요"는 그 순간의 진행 방위 기준이라 음성으로만. 상태 행은 시트 착지·전경 복귀 재생이 나중에 다시 읽는다.
- **이탈 유래 재획득은 재획득에 머물지 않는다**: 도보는 곧바로, 자동차는 옛 경로 곁 후보가 없으면(모호하면 종전 재획득) 돌아가기 국면으로 되돌린다(재획득 국면엔 재통지도 `rerouteNeeded`도 없어 확정 즉시 조회가 없어진 뒤로는 새 경로가 영영 오지 않는다). 시간 누적 필드(`CLEARED_RETURN_TIMERS`: `returnCandidateSince`·`offRouteAwayRun`·`offRouteFarSince`·`offRouteNearSince`, 그리고 `perpHistory`)는 공백 진입에서 비우고 기준점(`offRouteAnchor`)은 위치라 잇는다.
- **새 경로 첫 문장의 방향 머리말**(`rerouteHeadClock`, 진행 방위 기준 새 경로 첫 15m): 12시 "진행 방향 그대로", 6시 "뒤로 도세요. 그 후", 그 밖 "N시 방향으로 도세요. 그 후". 머리말이 있으면 첫 스텝은 `parts.body`(경로 기준 방향 조각을 두 번 말하지 않는다). 기준은 교체 **전** 세션의 진행 방위라 머리말 계산이 경로 교체보다 먼저다. 자동차, 웹 「경로 다시 조회」 버튼, 출발점 고지(「경로 시작점이 …」)가 붙는 채택은 머리말 없음. iOS·안드로이드 「경로 새로고침」(E75·B16)은 자동 조회와 같다.
- **자동 조회 진행 중 판정은 세대 비교다**(iOS `proposalInFlightToken`·웹 `autoRerouteInFlightGenRef`): 복귀·수동 재조회·종료가 세대를 올리면 늦게 끝나는 옛 조회가 다음 회차를 막지 않는다. 채택은 국면이 보존된 uncertain·reacquiring에서도 한다.
- 안드로이드 앱(`WalkGuideModel`)도 같은 계약이다(2026-10-04 android-3: 확정은 재조회가 아니고 새 경로는 `RerouteNeeded`가 연다).
- **재조회 자격은 셋이다 — `away`·`parallel`·`far`**(A70 2026-10-19, spec `2026-10-19-reroute-start-gap-design.md` §3): `far` = 기준 투영 수직이 `rerouteFarM`(도보 100·자동차 400) 이상인 fix가 `rerouteFarS`(60초) 이어짐이고 **다가가는 걸음도 끊지 않는다** — 다른 유효한 길로 수렴하는 사람은 `away`(멀어짐)·`parallel`(다가가면 기준점 재설정)을 끊어 영영 "돌아가는 중"이었다(실보행 9분 무재조회). 연속 시작 `offRouteFarSince`는 `offRouteAwayRun`과 따로 세고(같은 fix면 `away`·`parallel`이 이긴다), 확정 순간부터 세며, 공백(uncertain·재획득)에서 비우고, 어느 사유든 `rerouteNeeded`를 낸 fix에서 재무장한다.
- **자동 재조회의 채택은 신선도 둘이다 — 요청 지점 ↔ 현재(`isFresh`)와 새 경로 첫 점 ↔ 현재(`routeStartsNearby`)**(A70 §2): 둘 다 같은 `rerouteMaxDriftM`(도보 30·자동차 150). 첫 점이 밖이면 `none`과 같은 결말(E69 ⓐ 통지·버튼, 계측 원인 `farStart`). 신선한 요청도 provider가 출발점을 멀리 붙이면(실보행 237m) 먼 경로를 낳는다. ⚠ **사용자가 연 조회(시작·버튼 재조회·줄 전환·프리뷰 채택)는 거부하지 않고 고지한다**(위원장 판정 Q3 2026-10-19 — 거부하면 버튼이 막다른 길): 첫 문장 「경로 시작점이 {8방위}쪽으로 {거리} 떨어져 있습니다.」(`guide.routeStartsAway`, 방향은 북 기준 8방위 `routeStartCompass` — 시작 순간엔 진행 방위가 대개 없고 상태 행에 남아도 참이어야 한다, A57).
- **이탈 중 도착 창의 두 번째 입구**(A70 §4): 돌아가기 국면 맨 앞에서, 목적지 직선거리가 간략 창 기준(`offRouteArrivalQualifies` = 정확도 `(0, 30]` ∧ 거리 ≤ `max(20, 정확도)`) 안인 채 `OFF_ROUTE_ARRIVAL_HOLD_S` 5초가 이어지면 최종 접근 국면에 들고 `nearDestination`을 낸다(도보만 `offRouteArrivalEntry`). ⚠ 미통과 경유지가 있으면 열지 않고(종점 입구와 같은 조건), 단발 fix로 열지 않는다(단방향 래치라 30m짜리 fix 하나가 이탈 상태를 지운다 — 설계 리뷰 high 둘). 목적지는 `GuideRoute.destination`(선택 필드)이 들고 세 오케스트레이터가 싣는지는 소스 가드 `a70-destination-wiring.test.ts`가 센다. 소비자는 종점 기하 서술 없이(이탈 중엔 거짓), 간략 인계 없이 최종 접근에 들고, 진입 fix에서는 도착을 판정하지 않고 「목적지 근처입니다.」 한 번 — 도착은 다음 fix부터 종전 15m, 단 정확도 50m 이하 fix만(`walkFinalApproachArrived` 웹 ↔ Kit ↔ `:kit`, `FINAL_APPROACH_ARRIVE_MAX_ACC_M`). 진입 문장은 iOS·안드로이드 `.high`(재조회 버튼이 사라져 커서가 움직인다). `finalApproachEnter`와 종류를 가른 것은 플래그를 빠뜨린 소비자가 종점 서술을 내지 않게(망라 `switch`).
- **머리말은 조각 없는 회전 첫 스텝엔 붙이지 않는다**(A58, 세 벌 `stepTextSaysDirection` + 공유 판정표 `step-text-says-direction-cases.json`): 그 스텝이 자기 회전을 말하면 방향이 두 번이 된다. 횡단은 머리말을 지킨다(횡단을 참으로 두지 말 것). 채택 문장도 상태 행엔 머리말을 뺀 꼴이다(A57).

재조회 버튼 노출(E69)의 **기각한 대안**: 버튼 삭제(멈춰 선 사람과 조회 실패가 침묵이 된다 — 정상 대기와 고장이 구분되지 않는다) · 지금처럼 상시 노출(돌아가기 중 "다시 조회"가 보이는 것은 돌아가라는 안내와 어긋난 권유다. iOS는 E75(2026-10-27)에서 제목 행 「경로 새로고침」을 상시로 두기로 판정했고 안드로이드는 B16(2026-12-28)으로 따라갔다. 웹은 이 기각이 유효).

### 자동차 임박 큐는 문장이 아니라 서버 `turnType` 투영(`action`)으로 행동을 고르고, 없으면 침묵이다

**자동차 임박 큐는 문장이 아니라 서버 `turnType` 투영(`action`)으로 행동을 고르고, 없으면 침묵이다**(2026-08-23 K2, spec `2026-08-23-car-guidance-completion-design.md`): 자동차 문장의 "오른쪽 방향"(117)은 회전이 아니라 갈래라 도보 분류기(`walkStepAction`)로 되돌아가면 거짓 회전 명령이 된다 — 웹은 수단과 무관하게 `stepActionFor`에서 `step.action`만 읽고, Kit은 `step.action`을 직접 읽는다 — 문장 분류로 폴백하지 말 것. 코드 표 정본은 Tmap 공식 표(`car-action.ts` ↔ `CarAction.swift`, fixture `car-action-cases.json`): 16~19는 "N시 방향 좌/우회전"(회전), 130 토끼굴, 131~142 시계 방위, **182·183은 "도착안내 방향"이라 null**. 임계는 `max(바닥 15m, v×6초)`(운전자 9초)이고 **속도 표본이 2개 미만이면 60m** — 바닥만 남기면 터널 복귀 직후가 침묵한다. ⚠ **공백 뒤 따라잡기는 `silentCatchUp` 세 항이 한 묶음이다**(점프 fix 무발화·표본 제외 / uncertain 복귀 공백 >10초 재획득 / 지난 유닛 래치 전진): 2026-08-22 실주행에서 터널 5분 뒤 구속 창이 fix마다 150m씩 기어가며 **지난 교차로 3개의 "우회전"을 1초 간격으로** 읽었고, 그 기어가는 fix의 표본(150m/s)이 창을 부풀려 재획득도 안 걸렸다 — 한 항만 되돌리면 나머지가 무력화된다. 도보는 종전 동작(동결). 운전자 모드(`CarListener.driver`)는 리듀서가 아니라 `BeaconModel`이 이벤트를 거르고 `TtsPlayer.speakGuidance`(세션 카테고리 비소유)로 발화하며, `driverChannel`·`arrivalSessionKind`는 **`stop()` 앞에서 기록/유지**한다(stop()이 `sessionKind`를 walk로 되돌려 도착 문장이 VO 채널로 새고 인계 버튼이 안 보인다). 자동차 도착은 `carArrivalStep`(40m·도플러 정지·정확도≤30)뿐이고 15m 무조건 분기가 없다(옆 차로 통과 종료). 상세는 `docs/INTEGRATIONS.md` §자동차 임박·따라잡기.

판정은 전부 순수 함수이고 웹 ↔ Kit 미러다(공유 fixture가 동조를 강제한다). spec `2026-08-08-background-tone-coverage-design.md`.

### 톤 계층 (`toneLayerStep`)
Kit `GuideToneLayer.swift` ↔ `src/lib/guide-tone-layer.ts` ↔ 안드로이드 `:kit` `GuideToneLayer.kt`, fixture `tone-layer-scenarios.json`이 톤 열 일치를 강제한다.

**신뢰 불가 → 우선 톤 → 이벤트 소유 → 추세 축** 순으로 **배타** 판정한다. 상위가 톤을 내면 `trendStep`을 호출하지 않으므로 앵커·타이머가 불변이고, 그래서 "억제된 후보의 latch가 커밋되어 다음 fix에서 사라지는" 문제가 성립하지 않는다(중재기·2단계 커밋 계약이 불필요한 이유).

- **간략·상세가 같은 함수를 쓰고 차이는 입력 조립에만 둔다.** 모드별 계층 로직을 새로 만들면 부채가 형태만 바꿔 돌아온다.
- 소리 13종이고(2026-08-22 N2가 횡단보도·왼쪽·오른쪽·뒤로 돌기 4종을 더했다 — 임박 큐 5종은 `imminentTone(action)`이 가른다) **안내 세션에는 정지 소리가 없다**(E55, 2026-09-30 위원장 판정: 도보·자동차 모두). `tick`은 나들이 10m 비프 하나만 뜻한다(2026-08-08 전엔 정체·생존 신호 두 뜻, 그 뒤 E55 전까지 정지). 한 소리에 뜻은 하나라 안내 세션이 `tick`을 다시 내면 나들이 비프와 뜻이 겹친다.
- **정지 fix는 톤을 내지 않는다**(E55): tick을 내던 두 자리만 침묵으로 바꿨다. 4.5 자리는 추세 판정도 하지 않고(추세 판정까지 돌리면 서 있는 동안의 GPS 흔들림을 데드밴드 감쇠가 결국 추세 톤으로 만든다), 회복 자리는 예약을 소비해 앵커만 잡고 침묵한다(승계 톤 없음). ⚠ 예약을 다시 걷는 첫 fix까지 미루면 서 있는 동안 속도 불명 fix가 그것을 소비해 서 있는 사람에게 정지 전 추세를 들려준다(설계 리뷰 기각안). 정지 반환은 1단계 회복 처리(`wasUnreliable` 해제) 뒤여야 정지 중 재진입이 즉시 1회다. 대가: 정지 오판(0.4·0.6m/s 히스테리시스 사이로 천천히 다시 걷기)의 결과가 거짓 tick이 아니라 침묵이다(spec §5.2, 실보행 확인 대기).
- ⚠ 최소 재확인 간격 도입은 **폐기한 하트비트의 재등장**이라 기각됐다. `maxNormalSilenceSeconds` 21초가 **움직이는 중의** 계약값이고, 정지 중 침묵은 정상이라 상한이 없다(E55). 정지 중 fix 두절은 워치독이 1단계로 깬다(아래 §fix 부재 워치독).
- **데드밴드는 축마다 다르고, 기각된 축소는 간략 쪽 이야기다.** 간략은 직선거리라 GPS 지터가 그대로 실려 `max(15, accuracy)`를 유지한다(축소하면 지터가 톤이 된다 — 이 기각은 유효하다). 상세는 구속 창 투영 + `max(state.d, proj.d)` 단조 전진을 거치고 `phase` 게이트·`projectionJumped`가 이탈·튐 fix를 앞서 버리므로 **뒤로 튀는 일이 구조적으로 없고**(실보행 5세션 6,047 스텝 역행 0건), 데드밴드에 남은 역할은 지터 방어가 아니라 빈도 노브다. 그래서 상세만 가른다(`detailDeadBand` ↔ `DETAIL_DEAD_BAND_M`, 감쇠 하한 5m): 15m(closer 간격 중위 17.5초, 위원장 체감과 충돌) → 10m(11.5초, 2026-08-11 로그 리플레이) → **6m(위원장 실보행 판정 2026-08-12 — 10m 간격도 성기게 느껴져 "6m 간격" 직접 지정)**. 자동차는 주행 속도(5.4km/h 이상)에서 `closerIntervalSeconds` 10초가 병목이라 영향이 없고, 그 아래 정체·신호 대기에서만 도보와 같은 기제로 잦아진다 — 정체 중 진행 신호가 잦은 것은 해롭지 않아 수단을 가르지 않는다. ⚠ 리플레이 수치는 **근사**다(스크립트 docstring의 재현 범위 참조) — 데드밴드 간 비교에는 쓰되 절대 초 수를 계약값으로 승격하지 말 것. ⚠ 감쇠 하한(5m)보다 커야 감쇠가 산다(deadband-drift 테스트가 강제).
- 복귀 시 앵커 재기준화는 `needsRebase`가 **추세 축에 도달하는 첫 fix**에서 소비한다(복귀 fix에 상위 톤이 나면 그 fix는 추세 축에 닿지 못해 기회를 잃는다).
- 축 전환(handoff·모드 전환)은 `rebaseBeaconState`로 **앵커와 `lastSpokenDistance`를 함께** 재설정한다. 앵커만 바꾸면 옛 축 값이 남아 전환 직후 거짓 closer 음성이 나간다.

### 자동차 임박·따라잡기 (`GuideTuning.car`·`carDriver`, 2026-08-23 K2)
spec `2026-08-23-car-guidance-completion-design.md` §3. 임박 임계는 `max(imminentAheadM, v×imminentAheadS)`(walk 20m·0초, car 15m·6초=5+fix 지연 1, 운전자 9초). 속도 표본이 2개 미만이면 `imminentUnknownSpeedM`(car 60) — 바닥만 남기면 터널 복귀 직후 30m 앞 교차로가 침묵한다. 표본 정확도 상한은 프로파일 값(walk 20·car 50). car는 전문 선행을 요구하지 않는다(`imminentNeedsAnnounce: false` — 명령이 자기 완결, 먼저 나가면 전문 래치도 올린다).

`silentCatchUp`(car)은 2026-08-22 실주행의 "터널 뒤 지난 교차로 3개 전문 연속 발화"를 막는 세 가지다: ①점프 fix(`jumped`)는 표본 제외 + 6a 이후 무발화(창이 기어가는 중이라 d가 실위치가 아니다 — 표본에 넣으면 창이 부풀어 재획득이 안 걸린다) ②uncertain 복귀 fix의 공백 >10초는 복귀 대신 재획득 ③유닛 끝이 d 앞이면 전문 없이 래치 3종 전진(`!isOff`), 묶음 안 끝난 스텝은 전문에서 제외. 도보는 전부 종전 동작(실보행 판정이 종전 전제). iOS는 car 재획득 뒤 "지금 구간" 전문을 함께 읽는다(`restateAt`이 현재 유닛을 낭독 완료로 두기 때문).

**자동차 경유지 접근 예고**(N4 자동차 2026-10-17, spec `2026-10-17-car-waypoint-approach-design.md`): 임계는 임박 큐와 같은 세 필드 구조 `max(waypointApproachM, v×waypointApproachS)`, 표본 2개 미만이면 `waypointApproachUnknownSpeedM`(car 150m·60초·600m, walk 50·0·50 = 종전 고정). 자동차만 **정숙 시간** `waypointApproachQuietS`(10초)를 둔다: 같은 fix 우선순위로는 다음 fix 예고가 앞 문장을 끊는다(`DeferredAnnouncer.announce` latest-wins, 운전자 `TtsPlayer.speakGuidance`의 `halt()`) — `lastAnnouncedAt`에서 10초가 지나야 낸다. 그 시각은 리듀서 이벤트와 세대 시작만 갱신하므로, ⚠ **리듀서 밖에서 나가는 실행 안내(억제 해제 복구 `pendingRecovery`·전경 복귀 갚기 `owed`)는 자동차 세션에서 `guideState.lastAnnouncedAt`을 직접 적는다**(오케스트레이터가 리듀서 상태를 고치는 자리는 이 둘뿐이다. 리듀서 밖 실행 안내를 새로 더하면 여기와 가드 `car-waypoint-approach-guard.test.ts` 목록에 더한다). 세대 시작 무발화 소비(W0)의 기준은 미지 임계가 아니라 **바닥**이다 — 600m로 소비하면 500m 앞 서행 출발에서 예고가 250초 동안 사라진다. 이벤트 소비(`directions.viaRemaining`, `.actionable`)는 수단 무관이라 iOS 소비 코드는 그대로다. 웹 `carGuideStartable`은 경유지 조회에서 닫혀 있어 웹 화면 동작은 바뀌지 않는다.

K2-a(2026-08-31, spec `2026-08-31-car-session-end-design.md`)가 같은 `GuideTuning`에 세션 종료 갈림 셋을 더했다: `entersFinalApproachWithoutGeometry`(car true — 기하 없이 종점 150m에서 최종 접근 진입, 종전엔 간략 인계로 빠져 `carArrivalStep`이 도달 불가) · `presumedArrival`(`PresumedArrivalThresholds`, car 두절 120·무이동 300·캡 150) · `sessionIdleStationaryAxis`(car false — 무이동은 정체와 구분 불가). 계약 전문은 이 문서 아래 §잊힌 도보 세션은 국면 무관 안전망이 끝낸다 절.

### 정지 판정 (`motionStep`)
도플러 3-state: `stopped`/`moving`/`speedUnknown`. 도플러가 경로·목적지 양쪽에 독립이라 두 모드가 공유할 수 있는 유일한 축이다(직선거리 미분은 "목적지 접근 속도"라 옆으로 지나쳐 걸으면 정지로 보인다).

- 임계 0.4·0.6·2.0초는 **위원장 판정**(비장애 보행 90% 기준)이라 재계산 금지.
- `speedUnknown`은 정지로 다루지 않는다: 추세 축을 지나고 데드밴드를 넘으면 추세 톤이 난다. 정지로 뭉개면 이동 중 침묵이 무한정 는다.
- ⚠ 웹 `GeolocationCoordinates.speed`는 무효일 때 **`null`**이고 `speedAccuracy`가 없다. `speed < 0` 분기를 그대로 옮기면 `null`이 0이 되어 거짓 정지가 된다(E55 뒤로는 걷는 중 추세 축이 멈추는 침묵).
- ⚠ 기존 `speedGuardActive` 표본 기계는 다른 목적(속도 빠름 오판 가드)이라 건드리지 않는다.

### fix 부재 워치독
웹·iOS 각 8초, 주기 2초. 타이머가 `unreliable: true`로 톤 계층 1단계를 직접 부르므로 **정지 여부와 무관하다**(E55 뒤로 정지 중 침묵을 깨는 fix 두절 쪽 경로다. 정확도 불량은 fix가 싣고 온 1단계 입력이 깬다. 공유 fixture가 잠근다). 톤을 fix 처리 경로에만 걸면 권한 철회·서비스 중단에서 판정 자체가 실행되지 않아 **마지막 정상 톤 이후 영구 침묵**이 되고, 백그라운드 음성이 없는 구성(토글 꺼짐)에서는 톤이 유일한 채널이라 그 침묵이 곧 무고장 판정이 된다. 음성 통지(15초·원인 구분)는 별도 축으로 유지한다 — **톤은 추가 채널이지 대체가 아니다.**

### 오디오 세션 (`guideAudioStep`)
안내 세션 중 카테고리는 `.playback`(정식·실험 모두 — 1.7 도보 졸업으로 구성 게이트 없음). 판정은 Kit 순수 함수가 하고 **`didPromote`일 때만 원복한다** — 세션은 프로세스 전역 자원이고 소비자가 셋(안내 톤·TTS·받아쓰기)이라 무조건 원복하면 다른 소비자를 깬다.

- suppression 해제·인터럽션 종료·route 변경이 **한 재조정 경로**로 모여 "받아쓰기 중 시작한 세션이 영구히 `.ambient`로 남는" 구멍을 닫는다.
- 백그라운드에서는 **톤은 남기고, 음성은 채널 술어가 가른다**(아래 §백그라운드 음성 안내). 토글이 꺼져 있으면 종전 그대로 음성을 전부 막고(게시 시점 전경 판정. `.inactive`는 화면을 보고 있는 중이라 전경), 켜져 있으면 행동 문장만 기기 음성으로 낸다. ⚠ 예외 하나: **추정 도착 자동 종료의 도착 종은 전경에서만**(`BeaconModel` `if isForeground { playTone(.nearby) }`, 위원장 판정 2026-08-19) — 실시간 신호가 아니라 잠근 채 잊은 기기에서 한참 뒤 울리는 사후 정리라서다. 확정 도착 톤은 백그라운드에서도 울린다. 상태 텍스트는 계속 갱신하고 복귀 발화는 누적이 아니라 현재 상태 하나다. 나들이도 같은 토글을 따른다(끄면 화면이 꺼진 동안 비프만).
- `UIBackgroundModes: location`·`audio`는 **두 plist 모두**(`Support/Info.plist`·`Support/Info-Experimental.plist`)에 둔다 — 1.7 도보 졸업 때 승격했다. 실험 전용 키는 `NSBluetoothAlwaysUsageDescription` 하나뿐이다(`check-release-artifact.mjs`가 누출을 막는다).

### 백그라운드 음성 안내는 채널 술어 하나가 가르고 기기 음성 대기 칸은 세 모델이 공유한다

spec `2026-09-30-background-speech-design.md`(적대적 설계 리뷰 1회, 머리 "리뷰 결과" 절). 설정 "백그라운드 음성 안내"(`BackgroundSpeech`, 기본 켬, 2026-10-01 2.0부터 정식판에도 있고 봉인 플래그는 없다)가 도보·자동차·대중교통·나들이를 함께 다스린다. `speakGuidance` 직접 호출은 칸 배선과 자동차 운전자 채널뿐이다(가드 `background-speech-guard.test.ts`).

- **채널은 Kit `guideSpeechChannel` 하나가 정한다**(앱 배선은 `GuideSpeechOutput`): 전경 ∧ VoiceOver → VoiceOver 통지, 전경 ∧ VoiceOver 꺼짐 → 나들이만 기기 음성(나머지는 VoiceOver 게시), 백그라운드 → 토글 ∧ **가청**(재생기 `isBackgroundAudible`) ∧ 행동 문장이면 기기 음성, 그 밖은 버림. ⚠ 가청을 빼면 승격 실패 세션에서 들리지 않는 문장을 "전달"로 쳐서 1회성 경고 latch와 복귀 상환이 거기서 소비된다(설계 리뷰 B1). 자동차 운전자 채널은 술어 **앞**이다(토글 무관).
- **분류는 호출부가 밝힌다**(`actionable`·`urgent`·`deferrable`): 세 모델의 `announce`/`say`와 `DeferredAnnouncer.announce`의 `speechClass`는 기본값 없는 필수 인자이고, 경로·비콘·대중교통 이벤트는 Kit `guideEventSpeechClass`·`beaconNoticeSpeechClass`·`transitEventSpeechClass`가 정본이다. 임박 명령은 `urgent`(기기 음성에서 선점), 이탈은 회차 시작만 행동 문장(재통지는 주기), 사다리는 잔여 ≤1만, `trackingStarted`는 백그라운드 톤이 자리를 맡아 미루되 첫 관측이 잔여 ≤1이면 행동 문장(A71 — 뒤이은 사다리 잔여 1 통지가 없어 하차 지시의 유일한 자리다).
- **기기 음성은 Kit `DeviceSpeechQueue` 한 칸을 지난다**(나들이 `speakDevice`에서 올림. 모델에 자체 칸을 다시 만들지 말 것): 안내 발화만 기다리고(채팅 듣기는 끊는다, `TtsPlayer.isSpeakingGuidance`), `.high`·`urgent`는 선점, 나들이 보호 문장(시작·횡단보도)만 새 문장을 막고, 꺼낼 때 톤 뒤 대기·억제(직접 응답 면제)·6초 유효·채널 재선택. 버림은 이유를 싣는다: `superseded`(더 새 문장이 이었다)는 복귀 표식을 세우지 않고 `undelivered`만 세운다(세우면 들은 최신 문장을 복귀 때 되풀이한다, 리뷰 M1). 장부(`onDropped`)는 어느 쪽이든 되살린다.
- **복귀는 인계다**(`handOver`): VoiceOver로 채널이 바뀐 문장을 목록으로 돌려주고 모델이 복귀 상환과 **`.high` 한 통지**로 낸다(통지 둘을 잇달아 내면 뒤의 것이 앞의 것을 자른다). ⚠ 끊고 넘기는 것은 **이 칸이 낸 발화일 때만**이다(발화 토큰 `speakGuidance` 반환 ↔ `isSpeakingGuidance(token:)`): 칸 셋이 합성기 하나를 나눠 써서, "누군가 말하는 중"으로 가르면 prewalk → 대중교통처럼 모델이 바뀐 직후 복귀에서 새 세션 문장을 끊고 낡은 도착 문장을 되살린다(구현 리뷰 M-1). 대중교통은 추적 가드 앞에서 받는다(백그라운드에서 끝난 세션의 완료 문장). 기기 음성으로 넘긴 문장은 `missedAnnouncement`를 내린다(마지막 상태를 들었다). ⚠ 인계는 "전달"로 쳐서 칸이 장부를 풀므로, 합본 통지가 억제(복귀 순간 받아쓰기 시트)로 버려지면 인계받은 1회성 경고가 장부 없이 사라진다. 그래서 `handOver()`가 돌려주는 `DeviceSpeechHandover.undelivered()`를 도보·나들이 합본의 `onDropped`에서 부른다(대중교통은 `droppedWhileSuppressed`가 해제 때 합본째 다시 내므로 부르지 않는다, 부르면 두 번 말한다).
- **칸 밖의 정지는 칸에 알린다**: 받아쓰기 시작·채팅 화면 이탈·채팅 듣기 시작의 `TtsPlayer.stop()`, 오디오 인터럽션 시작(`interruptionNotification` `.began`), 다른 칸의 `speakGuidance`는 끊긴 안내 발화 토큰을 관찰자(`observeGuidanceInterruption`)에게 이유와 함께 알리고 그 토큰의 칸이 버림을 통지한다: 받아쓰기·채팅·인터럽션은 `undelivered`, 더 새 안내 발화는 `superseded`(끝난 세션의 종료 문장을 다음 세션이 끊을 때 `undelivered`면 맥락 밖 복귀 상환이 선다). 앱이 중단됐다 돌아올 때 늦게 오는 `.began`(`wasSuspended`)은 무시한다. 알리지 않는 정지는 인계의 `stopGuidance` 하나다. 칸 자신의 선점은 `speakGuidance` 전에 `lastSpoken`을 비우고 `superseded`를 내므로 이중 통지가 없다. ⚠ **술어가 둘이다**: 칸을 막는가(`isSpeakingGuidance` = 합성기에 남음 ∧ 일시정지 아님)와 그 문장이 아직 합성기에 있는가(`isSpeakingGuidance(token:)`·알릴 토큰 = 일시정지 포함). 하나로 합치면 일시정지로 굳은 발화가 칸을 막거나(앞쪽에 일시정지 포함), 일시정지된 1회성 경고가 버림 통지 없이 사라진다(뒤쪽에서 제외). 시간 상한으로 막지 말 것: 열화 문장이 붙은 요약 같은 정상 긴 발화를 끊는다.
- **승차 전 도보(prewalk) 종료 문장은 도보 창구로 한 통지, 두 문장**이다: 사용자 정지(`stopByUser`)와 권한·정밀 위치·위치 서비스 상실(`stopAndFail`) 둘 다 사유 뒤에 "대중교통 안내는 시작하지 않았습니다."를 문장 틀 키 `ios.beacon.prewalkCancelledWith`(`{reason}. …`, ja `{reason}。…`)로 잇는다(A54 위원장 판정: 완결 문장 둘은 쉼표가 아니라 마침표). 사유 키(`stoppedJoin`·`beacon.denied`·`beacon.reduced`)는 상태 줄 겸용이라 마침표가 없다. 코디네이터는 `.userStopped`·`.ended`에 문장을 내지 않는다: 대중교통 창구로 따로 내면 그 재생기는 세션을 시작한 적이 없어 도보 정지음을 기다리지 않고 겹치며, 화면이 꺼진 동안 버려지고, 대중교통 복귀 상환은 추적 가드 뒤라 어디서도 갚지 않는다. 사용자 정지는 시트가 닫혀 커서가 옮겨 가므로 `.high`. 환승 도보(E73)는 같은 자리에서 꼬리만 갈린다: [안내 종료]는 「대중교통 안내도 종료했습니다」(`ios.beacon.transferWalkCancelledWith`), 위치 상실은 「도보 안내를 멈추고 승차 대기로 넘어갑니다」(`ios.beacon.transferWalkLostWith`, 대중교통은 그 구간 대기로 재개) — 표식 `prewalkIsTransfer`를 `stop()` 앞에서 캡처한 `prewalkStopTail` → `prewalkStopText` 한 자리.
- **원복은 발화 종료에 결박한다**: `endSession(holdSeconds:speechBusy:)`가 톤 잔여 + 다리(`deviceSpeechEndBridgeSeconds` 1초, 톤 뒤 발화 간격을 넘긴다) 뒤에도 안내 발화 중 ∨ 대기 칸이 찬 동안 원복하지 않는다(상한 20초). 글자 수 어림은 앞 문장이 길면 모자랐다(리뷰 M4).
- 계측: 도보·대중교통 `bgSpeech channel= class= text=`(백그라운드 판정만), 나들이 `outingSpeak channel= fg= class= text=`(종전 `channel=voiceover`·`device` 값 유지).
- **전경 기기 음성 스위치(E82 판정 7, 나들이 전용, 키 `outingForegroundSpeechEnabled`, Kit `OutingForegroundSpeech`)**: `guideSpeechChannel`의 기본값 없는 인자 `deviceOverVoiceOver`가 바꾸는 칸은 하나, 전경 ∧ VoiceOver ∧ 묻고 답하는 구간 밖 ∧ 재생기 가청일 때 VoiceOver 대신 기기 음성이다(도보·자동차·대중교통은 리터럴 `false`). 스위치를 따르는 것은 `OutingSpeechOrigin.automatic`뿐이고(`transition`·`response`·`status`는 따르지 않는다) `OutingModel.say`·`sayProtected`의 `origin:`은 기본값 없는 필수 인자다. ⚠ 가청 조건을 빼면 승격 실패로 `.ambient`에 남은 세션에서 무음 스위치가 소리를 죽였는데 합성기는 끝까지 말했다고 알려 와 들리지 않은 횡단보도 경고의 latch가 소비된다. 지연 슬롯을 지나는 문장별 속성은 `post` 클로저 형을 바꾸지 않고 `claimDeviceOverVoiceOver()`로 나른다. VoiceOver 오디오 더킹은 사용자 설정이라 두 음성은 겹칠 수 있다. 계측 `outingSpeak`에 `dov=`.
- **안드로이드(2026-10-02 android-2)**: 같은 술어·분류·대기 칸을 `:kit`이 미러하고 도보 한 모델이 쓴다. 안내 문장이 TTS 한 채널이라 `voiceOver` = 전경 직접 TTS, 잠금·다른 앱 = 같은 백그라운드, 가청 = 미디어 볼륨 0 아님, 대기 칸 `voiceOverRunning` 늘 참. 매핑 정본은 `android/README.md` §3 "안내 음성 채널".

수용한 틈(A54, 재리뷰 MINOR): 승차 전 도보를 직접 끝낼 때 정지음이 끝나기 전에 화면을 잠그고 백그라운드 음성 토글이 꺼져 있으면 문장이 버려지고 `statusText`가 비어 복귀 때 갚을 문장도 없다. 정지 직후 잠금은 드물어 그대로 둔다.
- **전경 전용 문장은 `.deferrable`로 합치고 상환하지 않는다**(E95 ⑤ 최종 접근 신호 횡단보도, spec `2026-12-05-e95-approach-crossing-design.md` §2.4): 전경 채널은 분류와 무관하게 VoiceOver라 `.deferrable`이면 화면이 켜져 있을 때만 들린다. 다만 전경 복귀 상환 묶음은 `.actionable` + 톤 지연 뒤 게시라, 그 묶음에 넣으면 복귀 직후 다시 잠근 3초 창에서 기기 음성으로 샌다. 게다가 「주변에 있다」처럼 그 순간의 위치에서만 참인 문장은 늦게 갚으면 거짓이 된다(그사이 건넌 횡단보도). 그래서 백그라운드 진입이면 처음부터 싣지 않고, 합본이 버려지면 `onDropped`가 **앞 문장(진입 서술)만** 장부에 되살린다.

### 오디오 재생기는 셋(도보·대중교통·나들이)이고 미뤄진 원복은 최신 소유자에게 이전된다

spec `2026-09-11-transit-background-poll-design.md` §4.2.1·§4.3(PORTS 세 구멍 판정표). `BeaconModel`·`TransitGuideModel`·`OutingModel`이 각자 `BeaconTonePlayer`를 갖고 세션은 하나다. `endSession()`은 재생 잔여만큼 원복을 미루고 `cancelPendingRevert()`는 같은 인스턴스만 취소하므로, prewalk 도착 종(2.2초) 뒤 600ms에 대중교통이 `.playback`을 잡으면 1.7초 뒤 도보 재생기의 `.ambient`가 그 위에 떨어져 대중교통 세션이 통째로 잠금 무음이 된다(E34 인계는 대칭). 대중교통이 승격을 시작한 2026-09-11 전엔 증상이 없었고, 그 전에도 `.categoryChange` 메아리가 우연히 치유하고 있었다.

- **전역 최신 소유자** `BeaconTonePlayer.latestOwner`(정적): `beginSession()`이 등록하고, 원복을 실행하는 순간(즉시·미뤄진·`shutdown`) 자기가 최신이 아니면 `.sessionEnded` 대신 `.ownershipTransferred`(자격 반납만, 세션 불변). 그 뒤 그 인스턴스의 옵서버는 세션 밖 취급이다. 다른 인스턴스가 세션을 쥔 동안 세션 밖 단발 재생은 `.ensureActive`(= `.ambient` 적용)를 지나지 않고 그 위에서 낸다.
- **활성화 축 `isActive`**(PORTS ①의 gildongmu 경로): 인터럽션은 활성만 뺏고 카테고리를 남긴다. `.began` → `isActive = false`, `.apply/.rebuild` → true. `play()`는 `appliedCategory == nil || !isActive`면 재확보한다(`.ended`가 유실돼도 다음 톤이 되살린다). `isBackgroundAudible = 카테고리 playback ∧ isActive`. 재조정에 "이미 그 카테고리면 건너뜀" 단락 분기를 넣지 말 것(테스트가 막는다).
- **원복 자격 불변식** `didPromote == (마지막으로 낸 적용 동작의 카테고리 == .playback)`은 리듀서 층에서 성립하고 이벤트 9종 길이 ≤5 전수 열(59,049)이 단언한다(PORTS ② 미재현). 앱 층 반례는 `apply` 실패 폴백뿐이고 종료 시 `.ambient` 재적용 1회로 무해.
- **`.categoryChange` 메아리 식별**(PORTS ③): `routeChangeNotification`을 reason 없이 받으면 자기 `setCategory`마다 `reconcile(rebuild:)`가 다시 돌아 플레이어를 재생성한다(통지가 시작 톤 뒤에 오면 절단 — 전달 순서는 실기기 판정). 판별은 시간 창이 아니라 **통지 시점 세션의 category·options가 우리가 적용한 값(`.mixWithOthers`)과 같은가**: 같으면 메아리(무시), 다르면 남(채팅 TTS `activatePlaybackSession`의 `.duckOthers`)이 갈아치운 것이라 `.categoryTakenOver` → 재생성 없이 재적용. 전면 필터는 그 회복 신호까지 없앤다. 매퍼 `guideAudioRouteChangeEvent(reason:matchesApplied:)`(Kit, AVFoundation 비의존), `mediaServicesWereReset`은 매퍼를 지나지 않고 `.routeChanged`. 재생성 분기는 `toneEndsAt`을 지운다(유령 종료 시각으로 발화가 미뤄지지 않게).

### riding 미관측 상한은 시계가 아니라 조회 횟수다 (A36 ①)

spec 같은 문서 §4.1. 종전 `now - ridingSince >= 10분`은 09-05 실사고에서 주머니에 넣어 둔 9분(폴 0회)을 "차량 확인 안 됨"의 근거로 셌다. 지금은 `ridingPolls`(Kit `TransitGuideState` ↔ 웹) — 이번 riding 진입 이후 하차역 목록 조회가 **결과(ok·empty)를 돌려준 횟수**, 상한 `transitNeverSeenPolls`/`NEVER_SEEN_POLLS` = 10(미등장 riding 주기 60초 × 10 = 종전 10분 등가, 잠정 — BACKLOG §2 A36). 세지 않는 것: `failed`·`unsupported`(관측이 아니다), 세대·순번 불일치 폴, waiting·boarding·arrived 폴(증가에 `phase == riding` 가드 — 필드 이름을 거짓으로 만들지 않기 위해서이고 `enterRiding` 리셋 때문에 실해는 없어 fixture 검출력 0), 비관측 잠금(폴 0 + 조기 반환). `recovered` 폴은 세되 판정하지 않는다(현행). 리셋은 `enterRiding`(관측·선언·**탑승 변경 취소 복귀** — `restoreBoarding`은 `enterRiding`을 지난다)과 riding을 벗어나는 전이 전부. 공유 하네스 `expect.ridingPolls` 키가 두 실행기에서 직접 단언한다. 백그라운드 폴이 살아 있으면 전경·배경 무관하게 약 10분에 차고, 권한이 없어 keep-alive가 못 열리면 전경에서 조회한 횟수만 찬다 — 어느 쪽이든 "조회 10번 만에 못 봤다"는 뜻은 같고, 벽시계 백스톱은 위원장 판정과 충돌해 두지 않았다(설계 리뷰 M1 기각).

### 대중교통 안내는 백그라운드에서도 폴하고, 프로세스를 살리는 것은 오디오가 아니라 boarding·riding 동안의 keep-alive 위치 스트림이다 (E36)

spec 같은 문서 §4.2. 위원장 판정(2026-09-10)의 전제 "도보와 같은 방식"은 코드 실측으로 절반만 참이었다: `TransitGuideModel`은 `tones.beginSession()`을 한 번도 부르지 않아 톤이 전부 `.ambient`(백그라운드 무음)였고, `audio` 백그라운드 모드는 **소리를 실제로 내는 동안만** 앱을 살린다(2026-08-08 spec §3.3 "앱을 깨어 있게 유지하는 것은 `location` 모드"). 폴 태스크를 안 끊어도 iOS가 재우는 순간 타이머가 멎는다.

- **승격**: 세션 시작 첫 톤 전 `tones.beginSession()`, `stop()`의 종료음(`.stop`) 뒤 `tones.endSession()`. 무음 스위치 무시는 도보와 같은 트레이드오프. 가청 판정(`isBackgroundAudible`)은 매 톤, 문장(`ios.beacon.soundBackgroundUnavailable`)은 세션당 1회 latch.
- **백그라운드 톤 허용 집합 = 승차 중 진행음과 도착음, 고른 차량의 다가옴 소리**(E79 위원장 판정 2026-11-07 두 번, E36 「첫 관측 하나」 뒤집기, spec `2026-11-07-e79-transit-background-tones-design.md`): riding 첫 관측(`trackingStarted`)·사다리(`countdown` 3·2·1)·서울버스 하차 정류소 임박(`arrivingAtAlightStop`)·도착(`arrived`·`legAdvanced(final:)`·A69 기기 위치 하차 도착)·추세 closer·farther. 신호 잃음 60초 반복음(`unreliable`)·경고음(`warning`)은 내지 않고(지하 구간에서 잦아 다른 앱·통화를 방해한다), boarding은 접근 사다리(`approaching`)·「곧 도착」(`arrivingAtBoardStop`)·관측 승차(`boarded(observed)` 지하철·`boarded(departed)` 서울버스 — 버스는 정차 신호가 없어 승차 전이가 출발 관측뿐)까지 낸다(keep-alive로 깨어 있는 국면). 선언 탑승·중간 구간 시작음은 전경만이다. 판정은 Kit `transitToneAllowedInBackground(_:)` 하나이고 이벤트 톤은 톤 종류가 아니라 **이벤트 전체**를 넘긴다(톤 종류로 가르면 boarding 사다리가 riding 사다리와 섞인다). 음성 토글과 무관하다(소리는 항상). 게이트는 `playTone(_:allowedInBackground:)` 한 곳(억제 가드와 같은 창구), 호출부가 뜻을 밝힌다(기본값 없음). 층 상태는 백그라운드에서도 전진한다. 톤 뒤 발화는 전경과 같다: 지연 창구가 `toneEndsAt`을 기다린 뒤 채널 술어로 가고, 기기 음성 대기 칸도 꺼낼 때 다시 톤 뒤를 지킨다. 소스 가드 `transit-background-guards.test.ts`가 리터럴 `true` 0곳, `playTone` 인자 허용 목록(`false`·지역 상수 `allowedInBackground`·Kit 판정), 재생기 직접 호출 1곳을 잠근다.
- **음성**: `post`가 채널 술어(§백그라운드 음성 안내)를 지난다. 버린 문장은 `missedAnnouncement`만 남긴다(토글 꺼짐이면 백그라운드 전부, 켬이면 미룸 문장만). 복귀(`.background` 경유 `.active`)는 버린 통지가 있을 때만 **현재 상태 한 문장**(신호가 `neverSeen`이면 `transitGuide.neverSeen` 행동 문장 — 상태 문장엔 탈출구 지시가 없다) + 복귀 즉폴. 종전 "안내를 재개합니다" 접두는 폴이 멈춘 적이 없으므로 이 자리에서 뗐고, 유휴 정지 재개에서만 쓴다. ⚠ 복귀 즉폴은 예산 항목이 아니라 3-state 방어선이다 — 재워진 동안 끊긴 요청이 `.failed`로 오는데 즉폴이 옛 태스크를 취소하고 취소 가드가 그 결과를 버린다.
- **프로세스 생존 = keep-alive 위치 스트림**(위원장 판정 ⓐ 2026-09-11; ⓑ 살리지 않음·ⓒ 무음 오디오 루프(심사 거절 사유)·ⓓ 서버 푸시 기각). `LocationService.startKeepAliveUpdates()`: `kCLLocationAccuracyKilometer`·`distanceFilter 500`·`.otherNavigation`·**`pausesLocationUpdatesAutomatically = false`**(기본값 true면 정차·터널에서 시스템이 정지로 판단해 갱신을 멈추고 백그라운드 근거도 사라진다)·`allowsBackgroundLocationUpdates`(선언 가드). 권한(When In Use)이 없으면 열지 않고 로그 `keepAlive denied` — 팝업을 새로 띄우지 않는다. `TransitGuideModel.updateKeepAlive()`가 **(boarding ∨ riding) ∧ 폴 주기 > 0 ∧ 비유휴**에만 켠다(waiting·비관측 잠금·확정 도착은 끈다). boarding은 A46(위원장 판정 2026-09-23)으로 들어왔다 — 고른 차량을 기다리다 화면을 끄면 앱이 잠들어(`pollStart sinceLast=399.9s`) 도착 관측(`boarded(observed)`)을 놓치고, 복귀 뒤 수동 선언만 남았다. 고른 차량의 다가옴과 관측 승차 시작음(`boarded(observed|departed)`), 승격 뒤 riding의 첫 관측·사다리·도착은 배경에서도 울린다(E79). keep-alive **단독** 구간의 fix는 공유 스토어에 쓰지 않는다(좌표 소비는 아래 E48 싱크 한 경로)(`isKeepAliveOnly`, 구조로 보장. 저장 게이트 100m는 가정이지 보장이 아니다 — 도심 Wi-Fi에서 그보다 좋은 fix가 온다, 구현 리뷰 M3·C7). 세 스트림(비콘·keep-alive·단발)의 매니저 설정은 `applyProfile(_:)` 한 함수이고, 끄는 쪽(`stopBeaconUpdates`·`endOneShotIfIdle`·`stopKeepAliveUpdates`)은 셋을 다 본다 — 종전엔 단발 취득이 `Best`를 대입하고 되돌리지 않았고 비콘만 보고 매니저를 멈췄다(설계 리뷰 M2). 상태바 위치 표시는 끌 수 없다(도보와 동일).
- **유휴 폴 정지**(설계 리뷰 B3): `transitSessionPollCap` 240은 상한이 아니라 감속 문턱이고 대중교통엔 A23 안전망이 없어, `pausedInBackground`를 지우면 잊힌 세션이 밤새 폴한다(8시간 ≈ 480회 = 공유 예산 절반 + 위치 스트림). `transitIdlePollLimitMs(legMinutes:)` = max(30분, 2×구간 소요)(Kit `TransitIdle.swift`, 잠정). 축은 **마지막 사용자 조작 이후 경과**(`lastUserActionAt` — 세션 시작·`dispatch`의 비폴 입력·새로고침·역 선택·구간 보기와 시작·다른 경로 보기·전경 복귀). 폴 루프가 다음 폴 직전에 판정해 `idlePaused`면 폴·keep-alive를 멈추고 **세션은 유지**(A23과 다르다 — 지연 열차에 타고 있는 사용자를 끊지 않는다). 어떤 조작·전경 복귀든 `touchUserAction()`이 풀며 "안내를 재개합니다. {상태}" + 즉폴. 리듀서에는 시계 축을 넣지 않는다.
- **keep-alive 좌표 소비(E48 2026-09-23, spec `2026-09-23-bus-current-stop-design.md` §4)**: fix는 `keepAliveFixSink`로 대중교통 안내 세션에만 간다 — keep-alive 단독 fix의 공유 스토어 미기록(`!isKeepAliveOnly`)은 그대로이고, 정밀 위치가 꺼진 세션의 fix는 싱크에도 넘기지 않는다. 버스 riding(`transitBusStopApplies`) 동안만 `setKeepAliveBusRiding(true)` → `applyProfile(.keepAlive)`가 `NearestTenMeters`·거리 필터 없음·`.automotiveNavigation`을 고른다(Wi-Fi 원천·정체 중 fix 끊김 회피). ⚠ 버스 승차의 정상 흐름은 boarding(A46)에서 이미 켜진 keep-alive를 riding에서 **올리는** 분기라 시작 분기만 배선하면 실승차에서 저정밀로 남는다(소스 가드 `transit-bus-stop-guard.test.ts`). `stopKeepAliveUpdates`가 플래그·싱크를 함께 내린다. 계측 `keepAlive profile=`·`busFix verdict= idx= latched= acc= age=`.
- 백그라운드 전용 주기는 두지 않는다(첫 관측 지연 2배 — E36의 목적 반감). 30분 riding 세션 ≈ 30~120회로 전경에서 화면을 켜 둔 오늘의 세션과 같고, 세션당 상한은 유휴 한계 ÷ 주기. 웹 미러 없음(탭이 살아 있어야 도는 별개 축, `visibilitychange` 정지 유지).

## 이탈 판정 방위 축 (`course-derivation.ts`·`guide-course-axis.ts` ↔ `CourseDerivation.swift`·`GuideCourseAxis.swift`)

### 이탈 판정은 축이 둘이고 확정은 OR, 복귀는 활성 축 전체 해제다

**이탈 판정은 축이 둘이고 확정은 OR, 복귀는 활성 축 전체 해제다**(2026-08-09, 관측 재설계 2026-08-10). 수직거리 축에 **방위 축**(`guide-course-axis.ts` ↔ `GuideCourseAxis.swift`)을 더했다 — 경로가 자기 자신과 가까워지는 기하에서 수직거리가 단조롭지 않아 갈림 뒤 82초를 안 가는 길로 안내한 결함이 원인이다. **방위 관측은 기기 course가 아니라 위치 이력 유도다**(`course-derivation.ts` ↔ `CourseDerivation.swift` — 기기 course는 보행 속도에서 방위를 제공하지 않는다, 실사용 로그 courseAcc 중위 83°). ⚠ **유도기 버퍼·전진 게이트는 그 한 곳뿐이다** — 리듀서나 플랫폼에서 재구현 금지(`guideStep`은 방위 인자를 받지 않고, 그 시그니처가 1선 방어다). ⚠ **사슬 U는 통과권이 아니라 불확실성이다** — 어긋남이 그 구간 안에 들어가면 `unknown`이고, 2-state 다수결로 되돌리면 지속 편향 잡음이 오류를 반복 관측으로 승격시킨다. ⚠ **관측이 없으면 표도 없다**(정지 중 창은 시간으로 낡아 unknown 복귀 — 근거가 사라지면 판정도 사라진다). ⚠ **`unknown`은 해제가 아니다**(근거 없이 복귀를 선언하지 않는다). ⚠ **표결·확정은 최종 접근 진입(spec §6b, 신설 당시 §6a)보다 앞이다** — 뒤로 옮기면 종점 부근에서 단방향 래치가 걸려 확인된 이탈이 영구 소실된다(6b에서 다시 보는 조건은 죽은 코드다, 순서가 곧 불변식). ⚠ **`GuideTuning.courseAxisEnabled`로 walk만 켠다** — 상수를 전부 보행 궤적으로 쟀고 "모퉁이 헛경고를 ±10m 접선 표본이 막는다"는 논거가 차량 속도에서 성립하지 않는다(웹은 유도라 입력 갭이 없고 축이 켜진다 — 단 웹 실보행은 미검증, spec §7 3단계). ⚠ **상수는 전부 잠정값이고 A6은 아직 열려 있다**(`docs/BACKLOG.md`) — 실보행 로그가 정본이다(리플레이 게이트 `course-derivation-replay.test.ts`). ⚠ **이 축은 자기 게이트가 없어 도보 졸업과 함께 정식판으로 나갔다**(1.7, 2026-08-15 — 의도된 결정이다: 축을 끄면 갈림길에서 80초 넘게 안 가는 길을 안내받는 원증상이 남고 그쪽이 헛경고보다 위험하다). 그러므로 **판정이 끝나서 나간 것이 아니라 판정 전에 나갔다** — 상수를 만질 때 "정식판에 있으니 확정된 값"으로 읽지 말 것. 검증 보행은 **실험판에서** 해야 한다(`GuideDiag`가 `#if DEBUG || EXPERIMENTAL`이라 정식판엔 계측 로그가 없다).

수직거리 축이 못 보는 이탈(자기근접으로 수직거리가 무너지는 갈림, 역주행)을 진행 방위로 잡는다. 두 축은 독립 병렬이고 **확정은 OR, 복귀는 평가 가능한 활성 축 전체 해제**다. 설계 정본은 `docs/superpowers/specs/2026-08-09-off-route-course-axis-design.md`(재설계 2026-08-10 개정).

### 관측 유도기 (`deriveCourse`)

방위 관측은 기기 `course`가 아니라 **fix 이력의 chord**에서 만든다(재설계 2026-08-10). 기기 course는 GPS 도플러 기반이라 보행 속도에서 방위를 제공하지 않는다(실사용 로그: 도보 281 fix에서 courseAcc 중위 83°, 축 통과 0건). 유도 방위의 조건은 속도가 아니라 누적 변위다.

- **기저선**: chord ≥ 10m·age ≤ 30s인 가장 가까운 과거 fix. 없으면 관측 없음.
- **사슬 자기일관성 U**: `atan((중간 fix들의 chord 수직 편차 최대 + 1.5m) / chord)`, 하한 8°. ⚠ **U가 기기 `courseAccuracy`의 대체물이자 회전 보호다** — 모퉁이에서 사슬이 굽어 U가 커지고 표가 자동으로 `unknown`이 된다. 위치 잡음도 같은 경로로 스스로 `unknown`이 된다.
- **전진 게이트 2m**: 직전 방출 지점에서 2m 이상 전진해야 새 표를 낸다. ⚠ 없으면 정지 중 같은 chord가 반복 관측된다 — "같은 오차의 반복 집계"가 정지 상태에서 재발한다.
- ⚠ **보고 acc 게이트(12m)는 폐기했다.** 실사용 로그에서 보고 acc는 14.2m 동결(249/281 — iOS 필터 캐시)이라 판정 근거로 무의미했고, 유지하면 축이 다시 사실상 꺼진다. 위치 오차는 절대값이 아니라 상관이 문제였다(인접 fix 상대 잡음 중위 0.42m — 변위에서 공통 성분이 소거).
- **유도는 공유 순수 계층 한 곳에서만 한다.** 리듀서 상태(`GuideState.courseDerivation`)가 fix 이력 버퍼를 소유하고 `guideStep`은 방위 인자를 받지 않는다 — 플랫폼이 관측을 만들 수 없는 구조가 1선 방어다(플랫폼별 유도 drift 차단). ⚠ 버퍼·전진 게이트를 리듀서나 플랫폼에서 재구현하지 말 것.
- **버퍼는 경로 교체와 무관하다**(궤적은 경로의 함수가 아니다). `restateAt`(재획득·복귀)이 자동 승계하고, **재조회·brief↔detail 전환은 소비자가 `guideStateAt`/`initialGuideState`의 `courseDerivation` 승계 인자로 잇는다**(웹 `useRouteGuide` 1곳·iOS `BeaconModel` 2곳 — 빠뜨리면 갈림 직후 재조회에서 축이 ~10m 냉시동, 2026-08-10 리뷰 검출). age 30s로 자체 소멸하며, 새 세션(안내 시작)에서만 초기화한다. 창 무효화(§2.8)가 비우는 것은 표결 창이지 버퍼가 아니다.

### 표결 (`courseVote`)

유도 관측이 있을 때만 3-state 표를 만든다. 기준은 **"경로의 어느 부분과도 나란하지 않은가"** — 진행거리 `d`의 앞뒤 10m를 5m 간격으로 훑어 **각도차의 최솟값**을 쓴다.

⚠ **단일 지점 접선과 비교하면 모퉁이에서 헛경고가 쏟아진다.** 사람은 2~3초에 급히 꺾는데 접선은 15m 폭으로 완만하다. 도는 중에도 꺾기 전이나 꺾은 뒤 방향과는 나란하므로, 최솟값을 쓰면 그 구간이 자연히 `match`가 된다.

⚠ **U는 통과권이 아니라 오차범위다.** 각도차 50°에 U 40°면 실제 차이는 10°일 수 있다.

- `best - U > 임계` → `mismatch`
- `best + U < 임계` → `match`
- 그 사이 → `unknown`

임계는 **45°(잠정)**. 종전 60°는 기기 course의 두꺼운 꼬리(p90 51°)에 맞춘 값이었고, 유도 방위(p90 30.8°)에서는 45°가 오표 0.4% 그대로 45° 갈림까지 검출한다. 확정은 검증 보행(§7 3단계).

무효 입력(`[0,360)` 밖·NaN·음수 U·유효 접선 0개)은 전부 `unknown`이고, 어떤 경우에도 `match`로 접지 않는다.

### 창과 판정 (`recordVote` · `courseAxisVerdict`)

시간 창(20초)에 표를 쌓고 분포로 판정한다. 확정 0.7 / 해제 0.3 히스테리시스이고 그 사이는 `unknown`이다.

⚠ **관측이 없으면 표를 내지 않는다(창에 안 쌓임).** 정지·저속·fix 공백은 유도기 한 계층이 흡수하고, 창은 매 fix 시간 기준으로 낡는다 — 정지가 길어지면 표가 말라 verdict가 `unknown`으로 돌아간다(도플러 3-state와 동형: 근거가 사라지면 판정도 사라진다. 움직이지 않는 사람은 잘못된 길을 걷고 있는 것이 아니다).

⚠ **`unknown`은 `on`이 아니다.** 판정 근거가 없는데 정합으로 접으면 실제 방향을 모르는 상태에서 "돌아왔습니다"를 발화한다(3-state 불변식).

⚠ **같은 시각의 중복 fix는 하나로 합친다**(표결 창·유도기 버퍼 양쪽 — 배치 도착 방어).

최소 증거량은 셋이 함께 걸린다: 판정 가능한 표 **개수** 하한(8), 창에서 판정 가능해야 하는 **비율**(0.8), 그 표들이 덮어야 할 **시간 span**(16s). ⚠ 비율 게이트가 없으면 얇은 근거 위에서 확신하고, 개수로만 표현하면 cadence에 묶인다(전용 fixture "성긴 표" 케이스가 개수 하한을 독립적으로 잠근다 — span 게이트에 가려 미검출이던 변이를 2026-08-10 보강). ⚠ 전진 게이트(2m)가 표 밀도를 이동 거리에 묶으므로 **지속 이동 ~1m/s 미만에서는 창이 최소 증거량에 못 미쳐 확정이 성립하지 않는다** — 이는 결함이 아니라 정의역이다(정지 상태의 "갈림"은 물리적으로 이탈이 아니다).

### 리듀서 배선 (`guideStep`)

- **축별 latch** `offRouteAxes: { distance, course }`. 단일 "원인" 문자열로 접지 않는다.
- **이탈 중 표결 기준은 `entryProjection`이 고른 지점**이다. 후보가 모호하면 관측이 있어도 `unknown` 표(복귀 확정 불가), 관측이 없으면 표 없음.
- **국면 전이는 창을 비우고 latch·유도기 버퍼는 보존한다**(`uncertain`·`reacquiring`·`finalApproach`). ⚠ **`offRoute`에서는 창을 비우지 않는다** — 비우면 복귀 판정 표본이 영영 최소치에 못 미친다.
- **`reacquiring` 성공도 같은 복귀 계약을 거친다**(fix 공백 10초 우회 차단).
- **표결·확정은 최종 접근 진입(6b)보다 앞이다.** 뒤로 옮기면 종점 부근에서 확인된 이탈이 영구 소실된다 — 순서가 곧 불변식.
- **`guideStep`은 방위 인자를 받지 않는다**(위 유도기 절). 종전 `INACTIVE_COURSE`·"웹은 데이터 부재로 축이 꺼진다" 계약은 재설계로 소멸 — **웹에서도 축이 켜진다**(유도는 lat/lng/t만 필요). ⚠ 단 웹 활성은 코드 대칭이지 품질 검증이 아니다(§3.0은 iOS 로그) — 웹 실보행 검증은 spec §7 3단계 관측 항목.

### 검증

- **실사용 로그 리플레이 게이트**: `src/lib/__tests__/course-derivation-replay.test.ts` — 도보 281 fix를 유도기에 재생해 §3.0 수치(가용률·오표·U 분포·합성 이탈 확정 시각)를 회귀 기준으로 잠근다. 입력은 익명화 fixture `src/lib/__tests__/fixtures/guide-diag-2026-08-09-walk.json`(원본은 repo 밖 `~/gildongmu-private/field-logs/`).
- 산술 동조: 공유 fixture `course-axis-scenarios.json`의 `derivation`·`votes`·`verdicts`·`reducer` 4층(웹 ↔ Kit).

### 범위와 잠정성

⚠ **보행 전용이다.** `GuideTuning.courseAxisEnabled`가 walk에서만 켜져 있고 게이트는 `guideStep` 진입점 한 곳뿐이다. 차량 속도에서는 ±10m 표본 대역을 1.3초에 통과해 헛경고 논거가 성립하지 않고, 차량 헛경고율은 측정된 적이 없다.

⚠ **상수는 전부 잠정값이다.** 확정은 검증 보행(spec §7 3단계 — 탐색 로그와 분리된 새 보행)이 하고, A6은 그 판정이 날 때까지 열려 있다. ⚠ **이 축은 자기 게이트가 없어 도보 졸업과 함께 정식판으로 나갔다**(1.7, 2026-08-15). 얹혀 있던 `AppConfig.realtimeGuidanceEnabled`는 그때 삭제됐다. 출하는 의도된 결정이었으나(축을 끄면 갈림길 원증상이 남고 그쪽이 헛경고보다 위험하다) **판정이 끝나서 나간 것이 아니다** — 상수를 "정식판에 있으니 확정된 값"으로 읽지 말 것. 검증 보행은 **실험판에서** 해야 한다(`GuideDiag`가 `#if DEBUG || EXPERIMENTAL`이라 정식판엔 계측 로그가 없다).

⚠ **진짜 평행 도로는 이 축으로도 못 잡는다.** 30m 안에서 실제로 나란한 두 도로는 방위도 같아 수학적으로 구분 불가다. 유도 방위로 바뀌어도 같다.

---

## 횡단 함정 상세

`CLAUDE.md`·`.claude/rules/*.md`가 요지만 남기고 여기로 옮긴 상세 계약이다(2026-09-02 문서 축소). 각 절 제목은 그 파일들의 해당 항목 제목과 같다.

### envelope 비표준 주의(공용 파서 스코프 밖 — `response` 래퍼가 없다)

**envelope 비표준 주의(공용 파서 스코프 밖 — `response` 래퍼가 없다)**: 서울버스(TOPIS)는 `msgHeader.headerCd`(0정상·4빈결과·그외 throw)+`msgBody.itemList`(ServiceResult 래퍼 없음) / 서울지하철 실시간은 정상/에러에서 code 위치가 다름(`errorMessage?.code || code`) / 서울 열린데이터는 `<서비스명>.row[]`(서비스명이 키). **봉투가 다르면 파서도 다르다** — 이 셋을 공용 모듈에 넣지 말 것.

### 도착 낭독 정본은 완성 문장 필드

**도착 낭독 정본은 완성 문장 필드**(⚠ **지하철 도착 목록은 E37로 예외** — 그 화면은 완성 문장을 읽어 우리 문장으로 다시 쓰고 원문은 폴백이다): 서울버스 `arrmsg1`·지하철 `arvlMsg2`("곧 도착"·"전역 출발"). ⚠ `traTime1`/`barvlDt`를 슬롯형으로 환산하면 운행종료에도 비0이라 오발화. 한 도착 항목이 1·2번째 버스를 슬롯 페어(`arrmsg1`·`arrmsg2`)로 주므로 둘 다 투영(슬롯2는 메시지가 다를 때만).

### 좌표 쿼리 파라미터는 `src/lib/coord-param.ts`를 쓴다

**좌표 쿼리 파라미터는 `src/lib/coord-param.ts`를 쓴다**(`latParam`/`lngParam`, 범위가 다르면 `coordParam(min,max,label)`, 2026-08-01 백포트): `searchParams.get("lat") ?? ""`를 `z.coerce.number()`에 직접 태우면 `Number("")===0`이라 **파라미터 누락이 (0,0)이 되고 그 좌표는 한국 밖이라 400이어야 할 요청이 `200 {"outOfCoverage":true}`로 위장**한다. 200에 그럴듯한 안내 문장이라 CLI 소비자는 자기가 해외에 있다고 읽는다. 커버리지 판정이 폴리곤인 라우트(`walk/nearby`)에선 같은 함정이 `unsupported: outsideKorea` **200으로 위장**하고, 커버리지 마커가 없는 좌표 라우트에선 **널 아일랜드 실조회**가 된다. 좌표가 선택인 라우트는 `latParam().optional().catch(undefined)`(400이 아니라 "좌표 없음"이 정답). 가드는 `src/app/api/__tests__/coord-param-usage.test.ts`. ⚠ **클라이언트에도 같은 함정이 따로 있다**: CLI `resolve-location.ts`가 `Number("")`를 유한값으로 통과시키면 (0,0)이 서버엔 정상 좌표로 도착해 서버 가드로 못 막는다.

### 서비스 커버리지 마커(2026-07-29 심사 반려 대응)

**서비스 커버리지 마커(2026-07-29 심사 반려 대응)**: 좌표 의존 라우트는 zod 전지구 범위 검증 후 `isInKorea`(`src/lib/coverage.ts` 정본, iOS Kit `Coverage.swift` 미러) 판정. ⚠ **판정은 국경 폴리곤이고 그 안의 프리필터 사각형은 링에서 유도한다**(2026-08-23 E19): 사각형만으로는 후쿠오카·기타큐슈·대마도·시모노세키가 "한국 안"으로 통과하고 개성·해주는 파주와 위경도가 겹쳐 어떤 사각형 뺄셈으로도 갈리지 않는다. 링(`src/lib/data/korea-boundary.json`, OSM `admin_level=2` 영해 경계 2,580점)은 **한 벌**이고 Kit 리소스는 바이트 동일 사본이다(`korea-boundary-drift.test.ts`가 강제, 판정 표는 공유 fixture `korea-boundary-cases.json` 한 벌을 웹·Kit·빌드 스크립트가 함께 읽는다). ⚠ **클라이언트도 같은 술어를 쓴다**(번들 gzip +15KB 수용) — 느슨한 클라 전용 술어를 남기면 서버 왕복이 없는 소비자(`deeplink.ts`)에서 그것이 최종 판정이 된다. ⚠ **프리필터 사각형은 상수가 아니라 링에서 유도한다** — 상수 `KOREA_COVERAGE_BBOX`(≤132.0)는 독도 영해 링(132.12)을 다 감싸지 못해 폴리곤 안인 좌표를 잘라냈다(리뷰 검출). 유도하면 상위집합 전제가 구조적으로 참이다. ⚠ 사각형에 없던 새 실패 방향(국내인데 폴리곤 밖 = 거짓 "제공 지역 밖")은 **seed 노드 79,575점 전수를 `isInKorea`로 재판정**하는 계약 테스트가 덮는다 — 이 단언이 잡는 것은 링 **데이터 열화**이지 알고리즘 결함이 아니다(빌드 스크립트 `insideRings`는 같은 코드의 사본이라 공유 결함은 못 잡는다). 링 하나가 통째로 사라지는 축은 반대로 golden이 잡는다. ⚠ 이 술어의 뜻은 **"한국 안인가"**이지 upstream이 답하는 범위가 아니다 — 그 축은 아래 `unavailableHere`와 0건이 따로 든다. 한국 밖이면 **키 게이트보다 앞서** 200 `{"outOfCoverage":true}` 반환(오류 아님 — 3-state에 더한 4번째 정직 상태, upstream 미호출로 쿼터 보호). 신규 좌표 라우트는 파싱→마커→키 게이트→upstream 순서를 따르고, 소비자는 기존 감지 계층 재사용: 웹 `isOutOfCoverageBody`+선분기, iOS `APIError.outOfCoverage`+선분기, CLI/MCP `isOutOfCoverage`, 채팅 `coverageGate`(**앵커 좌표 기준** — 장소 앵커가 한국이면 해외 사용자도 정상, 길찾기만 userLocation). 안내 문구는 "위치 기반 기능만 제한" 톤(`common.outOfCoverage`·`ios.common.outOfCoverage`), 이름 기반 기능(검색·역 정보·목적지 길찾기·장소 앵커 채팅)은 전 세계 유효.

### 국내 지역별 미제공은 커버리지와 다른 층이다

**국내 지역별 미제공은 커버리지와 다른 층이다**(2026-08-02): 한국 **안**이지만 그 도메인 데이터가 그 지역에 없으면 200 `{"unavailableHere":"seoulOnly"}`(마커 자리·순서는 위와 동일, upstream 미호출). 소비자: 웹 `unavailableHereReason`→`useNearbyFetch`의 `unavailableHere` 상태→`tCommon("unavailableHere")`, iOS `APIError.unavailableHere`→`NearbyLoadPhase.unavailableHere`, CLI/MCP `unavailableHereReason`, 채팅 `SEOUL_ONLY`. **판정선은 임의로 고르지 말고 그 도메인의 조회 반경을 그대로 쓴다** — `metersOutsideSeoul`(coverage.ts)에 따릉이는 1km(`MAX_DISTANCE_METERS`), 문화행사는 3km(`RADIUS_METERS`)를 넘긴다. 반경 밖엔 대상이 존재할 수 없으므로 판정이 정의상 틀리지 않고, 상수를 복제하지 않아 drift도 없다. ⚠ **행정경계로 자르지 말 것**: 반경이 서울 경계를 넘어 하남 미사·과천에서 실제로 서울 행사가 잡힌다(실측 각 1건). ⚠ **연속량인 도메인에 이 판정을 쓰지 말 것**: 최근접 지하철역 거리는 전국에 간격 없이 분포해(울산 3.5·세종 10.0·창원 17.3·원주 26.6km, 6~26km에 국토 격자 15.7%) 어떤 임계값도 자의적이다 — 지하철은 판정 대신 0건일 때 **최근접 역을 그대로 실어**(`nearest`) 거리로 사용자가 판단하게 한다(1.5km면 걸어가고 90km면 도시철도가 없는 지역이다).

### 역 seed는 타 역 좌표 혼입을 의심한다

**역 seed는 타 역 좌표 혼입을 의심한다**(실사고 2건): 표준데이터 XLSX가 ①경의중앙선 양원역(서울 중랑구) 레코드에 **동명이역인 영동선 양원역(경북 봉화)의 좌표**(198km 밖, 2026-08-02), ②4호선 이촌역 레코드에 **한 정거장 옆 신용산역의 좌표**(907m 밖, 2026-08-10 — 신용산역 앞에서 실거리 1km의 이촌역이 8m 최근접 1순위로 잡힌 CLI 실사용 리포트)를 담고 있었다. 두 건 모두 주소 컬럼은 올바른데 좌표만 다른 역 것이라, 증상이 "그 역이 안 나온다"·"엉뚱한 역이 가깝다고 나온다"뿐이라 최근접 노출 전까지 드러나지 않는다. `scripts/build-subway-stations.py`가 `COORD_FIXES`로 보정하고 가드 3축(셋째는 아래 판본 간 좌표 이동)이 새 혼입에 **빌드를 중단**한다: **노선 내 연속성**(같은 노선 최근접 역까지 30km 초과 — 원거리 혼입용. 주소 컬럼 판정은 형식 차이로 커버리지가 뚫려 기각: 대구 94역은 시도 접두가 없어 매칭 0%, 경기 268건은 광역시가 아니라 대상 밖) + **환승 쌍 거리**(동명이고 한쪽 이상 환승인 레코드 쌍이 600m~30km — 인접역 혼입은 잘못된 좌표조차 같은 노선 위라 연속성 축이 정의상 못 잡는 사각. "両환승"이 아닌 이유는 원본 플래그가 비대칭인 실환승 쌍 17건. 정당 환승 복합 최대 435m, 両비환승 동명 신촌 701m·타 도시 동명 교대 315km는 대상 밖). 임계값 근거는 전 seed 실측+변이 주입(両축 오탐 0), 주소 형식과 무관하게 1,098건 전부 검사.

**판본 간 좌표 퇴행은 셋째 축이 잡는다**(2026-09-23): 위 두 축은 한 판본 안의 일관성만 보므로 수십 m 이동은 정의상 통과한다. 2026-06-30판은 신분당선 11역을 18~120m 옮겼는데 카카오 역 POI 대비 구판 5~57m → 신판 19~124m로 11역 전부 멀어졌고(논현은 7호선 레코드 2m 위로 끌려감) 두 가드는 통과했다. 그래서 그 판본은 들이지 않았고, 직전 seed(`OUT`) 대비 같은 `(역명, 노선)`이 15m 넘게 움직이면 목록을 내고 중단한다(같은 키 중복 행은 직전 행 중 최근접과 비교, 신설 키와 역명·노선명이 바뀐 역은 대상 밖, `COORD_FIXES` 보정 좌표는 허용으로 친다). 받아들일 이동은 `ACCEPTED_COORD_SHIFTS`에 **키가 아니라 새 좌표로** 적는다 — 키만 허용하면 이후 판본에서 또 움직여도 조용히 통과한다. `stationId`는 전국 유일 키가 아니고(현행 903개 중 145개가 노선 간 공유) 읽는 코드가 없다 — 06-30판의 대전 형식 변화(`0101`→`101`)는 정규화하지 않는다.

### data.go.kr envelope는 공용 파서를 쓴다

**data.go.kr envelope는 공용 파서를 쓴다**(`src/lib/providers/datagokr-envelope.ts`, 2026-08-01 공용화): `readItems`·`readResultCode`·`readResultMsg`·`readTotalCount`+`fetchDataGoKrJson`. **자체 추출 함수 신설 금지** — 종전 9벌이 같은 모양을 다르게 읽어 원시값 `item`을 감싼 유령 항목(전 필드 `undefined` = SR에 "이름 없는 항목")과 `items` 직접 배열의 조용한 전멸을 만들었다. 경계는 **모양은 공용, 정책은 provider**: 허용 resultCode(`"00"`/`"0"`/`"0000"`/`"03"`)·throw vs null·totalCount 가드는 서비스 계약이라 각 provider에 남기고 공용 fetch는 resultCode를 보지 않는다(합치면 `okCodes` 분기 주머니가 된다). `fetchDataGoKrJson`은 `res.json()`을 쓰지 않는 이유가 있다 — 키 만료·미신청이면 `_type=json`이어도 **HTTP 200 + XML 본문**이 와서 `Unexpected token '<'`라는 원인 없는 SyntaxError가 된다(`OpenAPI_ServiceResponse` 게이트웨이 에러도 함께 감지). ⚠ **`items.item` 단건 모양은 기관코드마다 다르다**(실측 2026-08-01 `numOfRows=1`): B551011(TourAPI)·B551457(코레일)은 1건에도 **배열 유지**, B552657(NMC 응급의료)·1613000(TAGO)은 **단일 객체**. 새 API는 호출해 봐야 알고, 틀리면 런타임 TypeError나 조용한 누락이라 두 모양을 다 받는 공용 파서가 그 질문 자체를 없앤다. ⚠ **JSON 파라미터 이름도 기관마다 다르다**: 빠른하차(B553766)는 `_type=json`을 **무시하고 XML을 준다** — `dataType=json`이어야 한다(`type`·`resultType`도 XML). 이때 `resultCode 00`에 실데이터가 실려 오므로 키 문제로 오진하기 쉽다. 새 기관코드는 첫 호출에서 파라미터 이름부터 확인할 것(실측 2026-08-08). ⚠ **`apis.data.go.kr`은 반드시 https로 부른다**: 평문 http는 **TCP 연결까지 되고 응답이 오지 않는다**(read ETIMEDOUT, 같은 요청이 https로는 0.07초). 프로덕션 대중교통 길찾기가 71초 걸려 앱 타임아웃으로 실패한 실사고가 있었고(2026-08-04), 원인은 한 provider만 https로 고치고 같은 호스트를 쓰는 셋을 빠뜨린 것이었다. hang이라 `revalidate` 캐시가 영영 안 채워져 두 번째 호출도 71초로 일관된다는 점이 진단 단서였다. 가드는 `datagokr-https-usage.test.ts`. ⚠ TOPIS(`ws.bus.go.kr`)는 http에서 정상이고 https 지원 근거가 없어 건드리지 않는다.

### 서울 열린데이터(`openapi.seoul.go.kr`) 본문은 `readSeoulOpenJson`으로 읽는다

**서울 열린데이터(`openapi.seoul.go.kr`) 본문은 `readSeoulOpenJson`으로 읽는다**(`src/lib/providers/seoul-open-json.ts`, 2026-08-01 공용화. 소비자 4종: 따릉이·문화행사·혼잡도·엘리베이터): 인증키가 무효하면 `/json/` 경로여도 **HTTP 200 + XML 본문**이 와서 `res.json()`이 `Unexpected token '<'`로 죽는다. 키를 넷이 공유하므로 **키가 죽으면 동시에 같은 방식으로 오진**되고, 원인이 키라는 사실이 SyntaxError에 가려진다(`fetchDataGoKrJson` 동형 함정). 경계는 datagokr과 같다: **모양은 공용, 봉투 정책(정상 코드 판정)은 provider**. 가드는 `src/lib/providers/__tests__/seoul-open-json-usage.test.ts`. ⚠ 실시간 지하철은 `swopenapi.seoul.go.kr`로 **호스트도 키도 다르므로 이 계약 밖**이다.

### 경유지(`via`)는 응답 `waypoint{stepIndex,coord}` 하나로만 드러나고 스텝 문장은 불변이다

**경유지(`via`)는 응답 `waypoint{stepIndex,coord}` 하나로만 드러나고 스텝 문장은 불변이다**(2026-08-22 N4, spec `2026-08-22-waypoint-server-web-cli-design.md`): provider 5종이 경유지 표지(카카오 도보 `legs` 2개·Tmap `PP1`/`B1` Point·카카오 내비 `type 1000` guide·NCP `type 87` guide)를 찾아 투영하고 **못 찾으면 throw**한다 — 카카오 도보는 파라미터 이름이 틀려도 200 정상 응답이 와서(`waypoints`·`passlist` 전부 무시) "경유 안 한 경로"가 "경유한 경로"로 낭독될 수 있고, URL 문자열 단언(`route-waypoint.test.ts`)이 그 이름의 유일한 가드다. `stepIndex`는 **산문 소비자용 스텝 0 삽입(`withStepFree`)이 있으면 +1 보정**되고 기하 응답엔 보정이 없다. 대중교통은 ODsay에 경유지가 없어 `{result:null, unsupported:"waypoint"}`(null만 주면 "경로 없음"으로 낭독돼 거짓). 구획 문장("경유지 C 도착")은 서버가 만들지 않는다 — 서버는 라벨을 모르고, 웹 `StepList`(ol 둘 + 평문 한 줄, `start`로 번호 연속)·CLI `경유지 도착` 줄·iOS 통지가 `stepIndex` 자리에 그린다. ⚠ **웹 실시간 안내 훅은 도보 경유지를 받는다**(2026-09-24 N4 진행 표시, spec `2026-09-24-waypoint-progress-design.md` §5 — `useRouteGuide` 네 번째 인자 `{ via }`·`DistanceBeacon` `via`). 세션이 더는 싣지 않는 경유지(지났거나 경유지 경로를 못 받아 뺐다)는 **좌표 정체성**으로 든다(`excludedViaRef` — 불리언이면 세션 중 다른 경유지로 바뀐 입력까지 버린다), 재조회 왕복 중 그 경유지를 지나면 착지한 응답은 **폐기**한다(커밋하면 새 세대가 지난 경유지를 되살려 도착이 두 번 난다 — iOS `rerouteToken` 동형), 응답이 경유지를 모르면(표지 부재·범위 밖 둘 다) 상세를 세우지 않고 간략 강등 통지를 `directions.viaDropped` 한 문장으로 **대체**한다(N4 문안 위원장 확정 2026-09-26: 강등 문장이 실패 대상을 목적지로 짚고 "안내합니다"가 두 번 이어지던 것. 다른 강등 사유엔 붙이지 않는다). 길찾기 화면의 도보 시작 버튼 개방은 배선 대기이고 자동차는 닫혀 있다. **진행 표시**: 리듀서가 경유지 앞 `waypointApproaching`을 1회(경로 세대당, 수준 판정 + 래치 `waypointApproached`, 임계 `waypointApproachThreshold` — walk 50m 고정, 자동차는 위 §자동차 임박·따라잡기의 1분 창) 내고, 남은 거리 행은 `guideNextTarget`(도착 전 경유지, 뒤 목적지, 지난 세션의 재조회 경로도 목적지)이며 진행 상황 조망은 총 잔여다. 도착 문장의 ko `{dest}`에는 호출부가 방향 조사를 붙인다(문자열 자원은 조사 없이 저장). **iOS 실시간 안내의 경유지는 세 층이 갈린다**(2026-08-22 N4-iOS, spec `2026-08-22-waypoint-ios-design.md`): ①**요청** — `RouteService.walk/walkAlternatives/car`의 `via`와 `BeaconModel.StartRequest.waypoint`는 **기본값 없는 필수 인자**다. 경유지가 있는 세션의 fetch(시작·재조회·제안·프리뷰·ETA) 중 하나라도 `via`를 빠뜨리면 "경유 안 한 경로"가 "경유한 경로"로 낭독되는데, 그 누락은 서버 throw가 아니라 *인자 생략*으로 일어나고 기본값이 있으면 조용히 컴파일된다. `fetchDetailData`는 경유지를 **인자로** 받고 커밋 가드가 스냅샷 일치를 본다(가변 `self.waypoint`를 읽지 않는다). ②**판정** — Kit `RouteGuide`의 `waypointReached`는 감지(W1, `!isOff && !jumped`)와 발화를 분리한다: 같은 fix의 임박 큐가 이기고 도착은 `waypointPending`으로 남아 다음 fix에서 새 임박보다 **먼저** 나간다(W2), 6b 최종 접근은 **미도착 경유지가 있으면 진입하지 않는다**(진입선 안 경유지는 6b가 먼저 래치돼 도착이 영구 소실된다). 두 래치는 `restateAt`이 승계한다. 웹 `route-guide.ts` 미러·공유 fixture 4건. ③**상태** — 도착하면 `waypoint = nil`(이후 fetch는 출발→도착), 제안·프리뷰·왕복 중 재조회 폐기, `lastStartRequest`에서도 지운다(재시작이 지난 경유지를 되살리지 않게). 조망 행의 라벨은 경로에 결박된 `routeWaypointLabel`이 따로 든다. ⚠ **간략 폴백은 경유지를 조용히 버리지 않는다** — 기하 없는 직선 안내는 경유지를 모르므로 소거 + `ios.guide.waypointDropped` `.high` 통지. 폼의 `via`는 세션 상태가 아니라 사용자 질의라 도착으로 지우지 않는다. **경유지 이름은 통지 언어로 낭독한다**(E94 2026-12-02): iOS `BeaconModel.Waypoint`·안드로이드 `GuideWaypoint`는 라틴 표기 `labelRoman`을 기본값 없이 싣고, 통지(`waypointSet`·`Kept`·`Removed`·`Dropped`·`Skipped`)·도착 문장(`viaArrivedContinue`)·남은 거리 줄·`routeWaypointLabel`·동작 이름은 `spokenName`만 읽는다(목적지 A55와 같은 판정, en인데 라틴 표기가 없으면 한글 라벨). 원시 `label`을 문장 틀에 넣으면 영어 세션이 한글 이름을 낭독한다(가드 `e94-walk-waypoint-guard.test.ts`). 안내 중 경유지 동작은 도보면 모든 언어, 자동차는 ko다(`waypointAvailable`). 채팅 경로 카드 렌더(`route-start`)의 `via`도 서버 로마자 `labelRoman`(없으면 null, 키는 늘 있다)을 실어 iOS 채팅 카드·나들이 카드가 안내 경유지와 최근 경로에 넘기고, 길찾기 결과의 「경유지 {label} 도착」 줄은 같은 판정의 이름을 쓴다(iOS `viaBriefingName`, 웹 `endpointName(...).primary`, 가드 `e94c-waypoint-roman-guard.test.ts`). 안드로이드 도보·자동차 시작 요청은 목적지 `labelRoman`을 기본값 없이 싣는다(iOS `StartRequest.labelRoman` 미러).

### 거리 표기는 `formatDistance`만 지난다

**거리 표기는 `formatDistance`만 지난다**(웹 `src/lib/format.ts` ↔ Kit `Format.swift` ↔ CLI `formatters.ts` `dist()` ↔ 안드로이드 `:kit` `Format.kt` 4벌 미러, 둘러보기 불릿 `LocationNarrative.kt`도 그것을 지난다): 1,000m 미만은 `"{m}m"`, 이상은 **소수 km 원값**(`"1.1km"`·`"6.285km"`, 후행 0 없이. 위원장 실사용 판정 2026-08-02로 종전 `"1km 200m"` 나눠쓰기를 대체. ⚠ Swift `String(Double)`은 정수에 `"1.0"`을 남기므로 1,000 배수는 정수 분기). **낭독 정정은 m만**: VO가 소수 포함 km는 정확히 kilometers로 발화하지만 숫자+`m`은 minutes로 오독한다(실기기 확정). iOS 낭독 채널(`distanceText`·통지)은 Kit `spokenDistanceUnits`로 m만 로케일 단어로 풀고(`(\d)m(?![A-Za-z])`, `\b`는 한글 직결에서 불성립), 시각 표기는 불변. ⚠ **어디서도 소수 km를 직접 조립하지 말 것**: 가드가 없던 동안 지역 사본 4곳이 갈렸고 그중 CLI·iOS 도보 요약은 1km 미만 분기를 건너뛰어 **850m를 "0.8km"로** 냈다(표기 불일치보다 나쁜 실제 결함). 4벌 동조와 사본 금지는 `src/lib/__tests__/format-drift.test.ts`(웹↔Swift 표 대조 + 웹·iOS·CLI·MCP·안드로이드 `:kit`·`:app` 소스 스캔)·`android-kit-drift.test.ts`(웹↔Kotlin 표 대조)와 `packages/cli/src/__tests__/format-drift.test.ts`(웹↔CLI 실행 대조)가 강제한다. i18n 문구는 단위 없이 `{distance}` 하나만 받는다(로케일별 공백 관례 불필요). **예외는 오차 반경**(비콘 `nearby`의 `±{meters}m`)이다. 거리가 아닌 축이라 태우지 않는다.

### 역명 매칭은 확장 정규화가 정본

**역명 매칭은 확장 정규화가 정본**(`station-match.ts`, 2026-07-22): 카카오 역 place_name은 "강동역 5호선" 형태라 괄호 부가명·후행 노선 토큰(`…선`/`…철도`/`GTX-…`)을 벗겨야 seed·wksn·korail·arrival과 매칭된다(미적용 시 역 섹션 전체 死 — 실측 회귀). 노선 토큰은 버리지 않고 `parseStationQuery`의 `lineHint`로 보존(동명이역 양평 5호선 vs 경의중앙선 분리, 숫자 코어는 완전 일치만). 신규 역 데이터 소스는 `normalizeStationName`+`lineHintMatches`를 재사용하고 자체 정규화 금지.

### 음성 전사를 검색어로 쓰기 전 `normalizeVoiceQuery` 필수

**음성 전사를 검색어로 쓰기 전 `normalizeVoiceQuery` 필수**(웹 `src/lib/format.ts` ↔ Kit `VoiceQuery.swift` 미러, 2026-07-26): STT가 붙이는 후행 마침표에 juso가 **0건으로 전멸**한다(마지막 토큰을 건물번호로 파싱하기 때문. 실측 "강동구 성내로 12" 15건 → "…12." 0건, 주소는 대부분 숫자로 끝나 주소 검색만 유독 죽는다). 카카오도 4,663→19건 열화. **엔진에서 끄는 길은 막혀 있다**: iOS 온디바이스 `SpeechTranscriber`엔 문장부호 옵션이 없고(`TranscriptionOption`은 `etiquetteReplacements` 하나뿐), Deepgram `punctuate=false`는 같은 STT 라우트를 쓰는 채팅 입력까지 망친다. **신규 음성 검색 소비 지점은 반드시 이 함수를 태운다**(통지 문자열도 정규화본으로. 들은 것과 검색된 것이 어긋나면 SR 사용자는 원인을 알 수 없다). 채팅 소비 지점은 미적용(문장부호가 정보). ⚠ 정규화는 **부호만 남은 전사를 구제하지 못한다** — 다 지우면 빈 문자열이라 "정규화는 파괴가 아니다" 규칙이 원문을 되돌린다(무발화 릴리스 전사 "." 실측 2026-08-01, 그대로 두면 채팅은 "."을 전송하고 검색은 "."으로 조회). *검색어를 다듬는* 정규화와 *소비할지 가르는* 판정은 다른 계층이라 후자는 `hasSpeechContent`(Kit, 글자·숫자 유무)가 맡고 **iOS는 `SpeechService.stop()` 한 곳에서 태워 nil로 돌린다** — 소비 지점 4곳(검색·길찾기·채팅 전송·잠금)에 가드 분산 금지. 내용 없는 전사는 빈 전사와 같은 침묵 경로(새 통지 없음).

### "내 주변" 거리순 정렬은 코드 책임

**"내 주변" 거리순 정렬은 코드 책임**(Haversine). 좌표 필터 없는 목록 API(따릉이·소아진료)는 전체 받아 서버 정렬→cap. ⚠ `totalCount`/`list_total_count`는 "그 페이지 row 수"일 수 있어 **신뢰 금지** — 종료조건은 받은 row 수. ⚠ **검색 탭은 거리순이 아니다**: 카카오 키워드는 `x`/`y`만 붙이고 `sort`·radius 미지정 — 정확도순에 근접이 블렌딩된다(실호출 확정 2026-07-20: 맥도날드=근처 지점 상위, 경복궁=15km 밖 본체·부속 최상단). 거리 **표기**는 `searchPlaces` 진입점의 `annotateDistances`(정렬 없는 주석)가 일원 담당 — 클라·provider 재정렬 금지(정확도 축 파괴, 랜드마크 매몰 회귀).

### 앱의 상세 진입 재료는 옵트인으로만 싣는다

**앱 로터의 상세 진입 재료는 옵트인 쿼리로만 싣고 미지정 응답은 byte-identical이다**(E65, 2026-10-05, spec `2026-10-05-nearby-rotor-actions-design.md` §1).

- `/api/nearby/overview?places=1`: 「한눈에 보기」 항목에 `place`(식당·카페·술집·아이 놀 곳·무장애, 채팅 카드와 같은 `nearby-place.ts` 투영)·`event`(행사 원본 `CultureEvent`)를, 역에 `lat`·`lng`를 붙인다. 버스 정류소엔 붙이지 않는다(상세 화면 없음). `places` 배열(채팅 카드 투영)은 어느 쪽에서도 wire에 없다.
- `/api/nearby/overview?bars=1`(A91): 술집 불릿(`kind: "bar"`, 카페 다음). 카카오에는 술집 묶음 코드가 없고 음식점(FD6)에 섞여 있어, 역삼역에서는 가까운 식당 15곳(72m 안)이 첫 술집(117m)을 밀어낸다. 그래서 키워드 「술집」을 FD6·거리순으로 따로 묻는다(`findBarsNear`). ⚠ **옵트인인 이유**: 발행된 CLI(0.13 이하)는 모르는 `kind`에서 예외로 끝난다. 한눈에 보기에 종류를 더할 때마다 같은 문제가 있다.
- `/api/station/subway-arrival/nearby?coords=1`: `stations[]`에 seed 역 좌표 `lat`·`lng`.
- ⚠ **기본으로 싣지 않는 이유는 소비자가 그 객체를 펼치기 때문이다**: 채팅 `get_nearby_overview`·`get_subway_arrivals`가 응답 객체를 Gemini 입력(`data`)에 그대로 펼치고(좌표·`Place`가 모델 입력과 토큰으로 샌다), CLI·npm MCP가 JSON 원문을 출력한다(도구 출력 권장 1.5K자). 새 필드를 이런 응답에 더할 때는 먼저 `src/lib/chat/router.ts`에서 그 provider를 부르는 자리를 찾는다.
- 미지 값(`places=true` 등)은 400이다(조용히 무시하지 않는다). iOS Kit은 두 옵트인을 늘 보내고, 깨진 `place`·`event`는 `try?`로 nil(그 장소의 액션만 없음)이라 문장이 함께 실패하지 않는다. 안드로이드 `:kit`도 두 옵트인을 늘 보내고(2026-11-21 B21) 깨진 `place`·`event`는 null로 받는다.

### 실시간 안내의 표시는 조인과 타입 수준에서 갈려 있다

**실시간 안내의 표시는 조인과 타입 수준에서 갈려 있다**(E27 잔여 ①, 2026-09-01, spec `2026-09-01-transit-guide-en-gate-design.md`): 안내가 쓰는 이름(노선·승차역·하차역·경유역·종착역·현재역)은 **조회 쿼리이자 표시 라벨**이라 영문으로 바꾸면 오류가 아니라 "실시간 정보가 영영 안 뜬다"(매핑표 미스)나 "현재역 표식이 영영 안 붙는다"(정규화 불일치)가 된다. 그래서 조인 필드는 en 세션에서도 한국어로 동결하고, 문장을 만드는 계층은 **조인 필드가 타입에 없는** 좁은 투영(`transit-display.ts` `TransitDisplayLeg`·`TransitDisplayItem` ↔ Kit `TransitDisplayProjection.swift`)만 받는다 — 소스 가드(`transit-display-guard.test.ts`, "조인 값이 문구 조회 호출과 같은 줄에 있는가")는 2선이고 그 타입이 1선이다. 문장 판정(키·인자 순서·줄 언어)은 공유 descriptor `transit-guide-text.ts` ↔ Kit `TransitGuideText.swift`(공유 fixture)가 하고 플랫폼은 조회만 한다 — 웹은 어댑터 표 `TRANSIT_TEXT_ARG_NAMES`(ko 문장 플레이스홀더 **순서**가 정본, iOS 인덱스 계약), iOS는 앱 리터럴 switch `TransitGuideTextRenderer`(동적 키는 xcstrings 키 린터가 못 센다. 앱 타깃에 테스트 레인이 없어 판정을 Kit에 둔 것이 이 배치의 요지이고, switch 망라성은 웹 가드가 `transitTextKeys`와 대조한다). ⚠ **이벤트가 ko와 en을 함께 나른다** — 소비자는 이벤트만 보고 문장을 만들고 폴 항목을 붙들지 않으므로, ko만 실으면 소비자가 "마지막 항목"을 기억해 짝지어야 하고 그 짝은 늦은 폴·국면 전이에서 조용히 어긋난다. ⚠ **`boardOverride`는 이름이 아니라 `viaStops` 인덱스다** — 이름으로 들면 정규화 후 동명 역이 둘일 때 첫 일치를 골라 다른 역의 영문명이 오류 없이 표시된다. ⚠ **`""`는 `TrackItem.message` 한 자리에서만 유효한 영문 조각이다**(TAGO는 ko에도 완성 문장이 없다) — 이름·방향·종착역의 `""`는 정보 소실이라 서버가 부재로 정규화하고, 안 하면 줄 원자성 판정이 "완비"로 읽어 `Boarded . Get off at .`가 된다. ⚠ **정규화는 두 방향이다** — 뒤집으면 **ko가 빈 조각은 언어 축이 아니다**(`transit-display.ts` `label()`): ko에도 없는 것을 "영문 결측"으로 세면 나머지가 전부 영문이어도 줄 전체가 한국어로 되돌아간다. 서울버스 `direction`이 구조적으로 `""`라 이 방향이 빠지면 서버가 만든 `In 6 min 47 sec`가 대기 목록에서 통째로 버려진다(2026-09-01 프로덕션 도달 BLOCKER, 리뷰어 2인 독립 검출). ⚠ **한국어 폴백 줄에는 `lang="ko"`를 준다**(웹 live region 포함) — 영어 틀에 한국어 이름이 섞인 줄이지만, 대안인 "영어 엔진이 한글을 만남"은 **그 이름이 통째로 침묵**하는 결과라 더 나쁘다. 잃으면 안 되는 것은 억양이 아니라 이름 그 자체다. iOS는 줄 단위 태깅 수단이 아직 없어 이것이 수용 위험이고 판정은 `docs/BACKLOG.md` §2 E28-①. ⚠ **게이트는 개수가 아니라 조건으로 검사한다** — 자리 수만 세면 같은 자리에 로케일 조건이 되돌아와도 통과한다. 계단 회피·자동차·도보 게이트가 **여전히 있다**는 반대 방향 단언이 "같이 지워지지 않았음"을 증명한다.

### 대중교통·역 정보의 영문은 `lang=en` 응답의 additive `*En`이고 한국어 필드는 어느 응답에서도 그대로다

**대중교통·역 정보의 영문은 `lang=en` 응답의 additive `*En`이고 한국어 필드는 어느 응답에서도 그대로다**(E27, 2026-08-31, spec `2026-08-31-transit-english-design.md`): `/api/route/transit`·`/api/station/{subway-arrival,subway-arrival/nearby,meta,timetable}`의 `lang`(`src/lib/lang-param.ts` `langParam()` — 누락=ko, 미지 값 400. 자체 `z.enum(...).catch("ko")` 금지: 미지 값이 조용히 ko로 떨어지면 en 소비자가 한국어를 받고도 모른다. ⚠ 이 계약이 걸린 라우트 목록의 정본은 `grep -rl langParam src/app/api`이고 여기 적은 다섯은 E27이 연 자리다 — `/api/transit/track`(E27 잔여 ①)·`/api/geocode/reverse`(A26 계열)·`/api/station/metro-facilities`(E27 잔여 ⓐ, 2026-09-02)가 뒤에 붙었다)이 en이면 ODsay `lang=1`·노선명 표(`src/lib/subway-line-names.ts`)·정류소명 정규화(`transit-name-en.ts`)·도착 영어 문장(`subway-arrival-en.ts`)을 서버가 만들어 `lineNameEn`·`fromNameEn`·`linesEn`·`messageEn`… 에 싣는다. ⚠ **`lineName`·`fromName`·`toName`·`stops[].name`은 en 응답에서도 한국어다** — 운행시간·빠른하차·실시간 추적·역명 매칭·TAGO `routeNo`의 조인 키라, 영문을 여기 넣는 순간 조인이 조용히 죽는다(ODsay 영문은 급행 표지도 잃는다: `수도권 9호선(급행)` → `Line 9`). `lang=1` 응답에 `*Kor`가 하나라도 빠지면 provider가 그 응답을 버리고 ko로 재조회한다(`assertKorComplete`, fail-closed) — 영문이 한국어 자리에 들어가는 경로는 없다. ⚠ **표 미지 노선·행렬 밖 도착 문장·seed 미매칭 역명은 전부 필드 부재**(음차·provider 영문 폴백 금지, 거짓 문장보다 부재) — 소비자는 한국어 원문으로 떨어진다. ⚠ **한 줄 안에서 언어를 섞지 않는다**: 줄을 만드는 자리는 웹 `pickLine`(`place-lines/pick-line.ts`) ↔ Kit `TransitDisplay.pickLine`만 지난다(영문 조각이 결측(`undefined`/`null`)이면 줄 전체 한국어 + `lang="ko"` — `""`는 ko에도 그 조각이 없다는 자리 표시라 영어 줄이 성립한다, 부재를 `""`로 채우면 결측이 자리 표시로 위장한다, 비-en 로케일의 순수 영어 줄은 `lang="en"`, UI 템플릿이 섞인 줄은 무태그). 역명 병기 `Gangnam (강남)`은 E28 `bilingualName`이 정본(괄호 한글은 시각 전용 — `aria-hidden`·iOS `accessibilityLabel` 영문만, SR 안전망으로 계산하지 않는다). Kit `RouteService.transit`·`StationService.*`·`NearbyService.subwayArrivals`의 `lang`은 **기본값 없는 필수 인자**(walk 규율). 노선명 표에 노선을 더하면 `subway-line-names-drift.test.ts`가 생산자 5축(seed·실시간 subwayId·ODsay 매핑표·관측 `nameKor`·TAGO `routeName`)을 전수 재판정한다.

### 서버가 합성하는 한국어 문장은 구조화 원재료를 함께 싣고, 클라이언트가 자기 언어로 조립한다

**서버가 합성하는 한국어 문장은 구조화 원재료를 함께 싣고, 클라이언트가 자기 언어로 조립한다**(A26, 2026-08-31): 문자열 필드(`name`·`detail`·`lineName`·`label`)는 CLI/MCP 계약이라 불변이고, 그 옆에 additive 필드(`SeoulMetroFacility.parts`·`TimetableLine.lineCore`·무장애 `key`·자동차 `guidanceLang`)를 둔다. 웹 `place-lines/*` ↔ iOS `StationSections`·`BarrierFreeInfoSection`이 그 조립을 미러하고, 부재(구버전 응답)는 문자열 그대로다. ⚠ **판정을 문장 부분 문자열에 걸지 말 것** — 표시 계층의 횡단 유닛이 ko 문장 "건너"로 판정돼 en 도보 안내에서 횡단 유닛이 한 번도 서지 않았다(지금은 서버 `WalkRouteStep.crossing` 플래그, 웹 `isCrossingStep` ↔ Kit 미러, 공유 fixture가 ko 카카오 기본 경로 불변을 잠근다 — ko+Tmap 폴백은 종전 "건너" 부재로 횡단 유닛이 없던 것이 이제 선다, 의도된 수정). 자동차 `/api/route/car`의 en→ko 폴백 사유는 둘(NCP 키 부재·**기하 요청**, 경유지는 E94부터 NCP)이고 전부 `guidanceLang: "ko"`다 — 기하 요청을 NCP로 보내면 응답에 `provider`·기하가 없어 실시간 안내가 조용히 간략 강등된다. 클라이언트가 서버 한국어 `error`를 낭독하는 자리도 같은 계열이다 — status·`code`로 자기 언어 문장을 고른다(`useVoiceRecorder`·`CarRouteBriefing` 선례). en 페이지의 한국어 데이터 블록엔 `hasHangul` 판정으로 `lang="ko"`를 달되 **이미 별도 블록·줄인 곳만**(산문 템플릿 안 삽입은 분절 없이 못 다니 건너뛴다 — E28이 같은 날 로마자 병기로 대부분 해소했고 잔여는 E27 몫, `docs/BACKLOG.md` A26). ⚠ **노선 이름만은 이 조립 규칙의 예외다 — 표(`subwayLineNameEn`)가 정본이고 `subway.lineNumber`는 표 미스 폴백 전용이다**(2026-09-01): 로케일별 접미를 직접 붙이면 같은 화면의 역 메타 줄(`linesEn`, 표)과 갈려 es에서 한 노선이 "Línea 5"와 "Line 5" 두 이름으로 읽힌다. 비-ko는 전부 영문 데이터를 공유하므로 접미 로컬라이즈에 남는 자리가 없다. iOS `StationSections.facilityName`은 서버 additive `parts.lineEn`(`/api/station/metro-facilities?lang=en`, 2026-09-02)을 우선하고 표 미스·ko만 `subway.lineNumber` 조립이다 — Kit에 표를 이식하지 말 것(표는 서버 한 벌).

### 영문 원천 없는 이름의 병기는 서버 로마자 + 클라이언트 `bilingualName`이고, 괄호는 접근성 객체의 마지막 노드다

**영문 원천 없는 이름의 병기는 서버 로마자 + 클라이언트 `bilingualName`이고, 괄호는 접근성 객체의 마지막 노드다**(E28, 2026-08-31, spec `2026-08-31-place-name-bilingual-design.md`): 로마자는 `src/lib/romanize.ts` **한 곳**(국어원 표기법·음운 변화, 형태소 경계 의존 변화는 의도적으로 미적용 — `@romanize/korean`은 94어 표 30어 오답으로 기각)이 `nameRoman`류를 additive로 싣고(`romanNameOf` — 한글 있는 이름만, NFC), 웹 `src/lib/bilingual-name.ts` ↔ Kit `BilingualName.swift`(공유 fixture)가 비-ko에서 en 원천 → 로마자 → 한글 순으로 `{primary, secondary}`를 가른다. **한글이 섞인 후보는 후보가 아니다**(접근 가능한 이름에 한글이 새는 유일한 경로). ⚠ **웹은 괄호 span(`<KoTail>`, `aria-hidden`+`lang="ko"`)을 줄 가운데 두지 말 것** — Chrome AX 실측(2026-08-31)에서 가운데 hidden span은 앞뒤 텍스트 노드를 StaticText 둘로 가른다. 이름 단독 요소는 이름 뒤, `joinText` 합성 줄은 **줄 끝**, `<button>` 안만 이름 뒤 허용(이름 계산). 줄의 `lang`은 접근 텍스트 기준(`langFor`). iOS는 단일 `Text`가 한 객체라 `Roman (한글)` 그대로 + `.accessibilityLabel(primary)`(`bilingualLine`), 내비 타이틀만 로마자 단독 + 보조 한글 줄(의도된 예외). 카카오 분류엔 로마자를 만들지 않는다(정보 0). 주소는 `romanAddressOf`(행정 단위 붙임표 — `도`는 광역 도 허용 목록, 광역시 약칭은 단위 아님)이고 역지오코딩은 `lang=en`에서 juso 공식 영문이 먼저다. 실호출 게이트 `scripts/verify-reverse-geocode-en.mjs`. **저장된 끝점 이름은 `endpointName`(`bilingual-name.ts`) 한 함수**다: 웹 최근 장소·최근 경로 버튼과 WebMCP `resolved`가 함께 지나(iOS `bilingual(label, roman:)` 동형) 화면과 도구가 같은 장소를 다른 이름으로 부르지 않는다. `lang="ko"`는 한글이 있는 이름에만.

⚠ **문장 틀 자리(`{name}`)에 이름을 넣을 때는 병기하지 않고 1순위 이름만 넣으며, 그것이 한글이면 이름 없는 문구로 떨어진다**(A52, 2026-09-30): 대중교통 브리핑의 마지막 도보 줄은 provider가 행선지를 주지 않아 소비자가 아는 목적지 라벨을 넣는데, 종전엔 영어 줄에도 원명을 그대로 넣어 "Walk 4 min to 63빌딩, 242m"가 됐다. 판정은 웹 `transitWalkDestinationName`(`src/lib/transit-walk-leg.ts`) ↔ Kit `TransitWalkLegText.destinationName` ↔ 안드로이드 :kit 한 벌이고(공유 fixture `transit-walk-destination-cases.json`), 영어 여부는 기존 영어 자격 판정이 고른 문장 모드를 그대로 받는다(새 술어 없음). 로마자는 소비자가 들고 있는 것만 쓴다: iOS·안드로이드 길찾기는 도착지 `labelRoman`, iOS 안내 세션은 `TransitGuideModel.destinationRoman`, 웹은 길찾기 끝점 `DirEndpoint.labelRoman`(A53: 끝점을 만드는 자리는 전부 `placeEndpoint(label, coord, roman)`을 지나고 로마자는 기본값 없는 필수 인자, `?dir=`은 `라벨:로마자@좌표`). 웹 화면 브리핑과 WebMCP 계획 투영은 같은 도보 줄 함수 `transitWalkLegMessage`를 같은 인자(데이터 언어·끝점 라벨·라틴 표기)로 지난다. ⚠ 영어 자격은 **줄 단위**다(웹 `transitLegUsesEnglish` ↔ Kit 같은 이름)(판정표 `src/lib/__tests__/fixtures/transit-leg-english-cases.json`은 웹·Kit·`:kit` 공유 fixture): 영문 행선지가 없는 도보 줄은 세 플랫폼 모두 "Walk 3 min to 여의도, 98m"(문장 틀은 UI 언어, 이름만 한국어)이고, 웹은 그 이름에만 `lang="ko"`를 단다(탑승 줄과 같은 방식, 위원장 판정 2026-10-02. 이름 자리는 `NAME_SLOT` 표식으로 찾으므로 6로케일 `legWalkTo*`의 `{name}`은 정확히 한 번이어야 하고 `transit-walk-leg.test.ts`가 잠근다).

- **역 POI의 `nameRoman`은 음차가 아니라 영문 역명이다**(`Yeouido Station, Line 5`, `station-name-en.ts`): 역 레이아웃 분류 ∧ 600m 안 seed 역일 때만 싣는다.

A52·A53·A55에서 정한 것: CLI 포매터의 도보 줄은 한국어 고정 문구이고 마지막 도보를 늘 "목적지까지"로 써서 대상이 아니다(A52). 줄 전체 한국어 안은 기각(외국인이 못 알아듣고 탑승 줄과 방식이 갈린다). 출입구 승격본은 로마자가 없다(A53). iOS 도보 목적지 전환 통지는 호출부(`PlaceDetailView`·`BeaconTrackingSheet`·`DirectionsTabView`·`GuideSessionCoordinator`)가 라틴 표기(`labelRoman`, 기본값 없음)를 운반하고, 라틴 표기가 없으면 이름 없는 문구(`ios.guide.destChangedNoName`)다. 소스 가드 `beacon-dest-name-guard.test.ts`(A55). 웹은 2026-12-28(E94)부터 같다: 도보와 자동차는 라틴 표기가 없으면 원명으로 물러나고(이름 없는 시작 문장이 없다), 대중교통 시작은 `transitWalkDestinationName`이라 이름 없는 문장이 된다.

### 카카오 장소의 영어 이름은 같은 곳의 TourAPI 영문 제목이고, 짝은 한글 괄호 일치와 3km다

**카카오 응답에는 영어 필드가 없어, en 검색에 함께 오는 TourAPI 영문 제목에서 같은 곳의 영어 이름을 가져온다**(E94 `e94g-names`, 2026-12-03 위원장 판정, `src/lib/place-name-en.ts` `pairTourEnglishNames`, `searchPlacesMergedEn`에서 승격 뒤에 한 번). 결과는 `nameRoman` 자리에 실려(역 영문명과 같은 자리) `annotateRoman`의 로마자보다 앞서고, 클라이언트 `bilingualName`이 「Bukchon Hanok Village (북촌한옥마을)」로 보이므로 서버만 바꿔도 배포된 앱에 닿는다. LLM 번역은 쓰지 않는다.

- **짝 판정**: TourAPI 제목 끝 한글 괄호(겹괄호 안쪽·`[…]` 꼬리표는 뗌)의 이름 키(소문자, 공백·`-·.,()` 제거)가 카카오 이름 키와 같거나, 앞에 그 장소 주소 앞 두 단위의 지역 이름이 붙은 꼴(「부산 자갈치시장」, 「경주 불국사」)이고, 거리가 `TOUR_PAIR_RADIUS_M`(3km) 안이어야 한다. 반경 안 후보가 여럿이면 가장 가까운 것, TourAPI 항목 하나는 카카오 장소 하나에만 쓴다. ⚠ **식당은 식당끼리만 짝짓는다**: 카카오 분류가 「음식점」(카페 포함)이면 TourAPI `Restaurant`하고만, 아니면 `Restaurant` 아닌 것하고만. 같은 이름 식당이 흔하다. 지역 이름은 접미를 떼고 두 글자 이상 남을 때만 받고(대구 → 대, 중구 → 중은 버림), 좌표가 없어 거리가 NaN이면 짝이 아니다. 장치가 없을 때 실측 오답은 서울 「덕수궁」에 제주·괴산의 같은 이름 식당, 「숭례문」에 강릉 옷가게(170km)였다. 같은 곳의 최대 거리는 청계천 2,331m(하천이 길어서), 다른 곳은 120km 이상이었다.
- **짝 후보는 TourAPI 응답 전체다**: 좌표 4자리가 같아 `mergePlaces`에서 이미 빠진 항목(「BEXCO (벡스코)」)도 이름 원천이다. 짝이 목록에 남아 있으면 뺀다(같은 곳 두 줄을 한 줄로). 둘 중 앞자리에 이름 붙은 카카오 장소가 서서, `promoteEnglishTitleMatches`로 맨 위에 선 TourAPI 항목의 자리를 잇는다(순서 불변).
- **건드리지 않는 것**: 이미 `nameRoman`이 있는 장소, 역 영문명(`stationPlaceNameEn`)이 붙는 역 POI(짝짓기 뒤 `annotateRoman`에서 역 이름이 이기므로 TourAPI 항목을 소비하면 그 줄만 지워진다), TourAPI·네이버 장소, ko 검색(이 함수는 en 병합에만 있다).
- **실측**(2026-12-03, 질의 58개 재생, 배포 동등 84/84): 첫 결과 영어 이름 11 → 34(유명한 곳 23개 기준 4 → 13), 붙은 이름 40개 전부 육안 판정해 엉뚱한 곳 0, 빠진 중복 55건 전부 같은 곳, 순서가 바뀐 질의 0, 한국어 결과 변화 0, 추가 호출 0. 원자료는 공개하지 않는 작업 기록에 있다.
- **영어 이름이 따라가는 곳과 아닌 곳**: 검색 결과 줄, 장소 상세 제목, 길찾기 출발·도착 후보(`labelRoman`), 채팅 목적지, CLI `--json`·MCP는 따라간다. 저장된 최근 장소(저장 당시 값), 안내 음성 대부분(한글 `destLabel`), Gemini 입력(`placesToData`), 내 주변 provider(스스로 `romanNameOf`)는 따라가지 않는다.
- **약관은 확인하지 못함**: 짝 이름의 절반 남짓이 TourAPI `cpyrhtDivCd` Type3(공공누리 제3유형, 변경금지)이고, 제목에서 영어 부분만 떼어 싣는 것이 「형식의 변경」인지는 확인하지 못했다. 카카오 운영정책 제5조의 「변경, 번역」 금지가 카카오 장소 옆에 다른 원천의 영어 이름을 싣는 것에 걸리는지도 확인하지 못했다(지금의 로마자 음차도 같은 물음이다). 위원장은 이 상태를 알고 적용을 판정했다.
- **원천 셋 어디에도 없는 곳은 로마자로 남는다**: YTN서울타워, 인천국제공항, 김포국제공항 국내선, 제주국제공항, 국립민속박물관 본관 등. 같은 날 조사한 다른 두 방법(서울시 외국어 표기사전, 첫 결과 한글 이름 TourAPI 재질의)의 판정은 `docs/BACKLOG.md` E94.

### 서울시 외국어 표기사전 이름은 출처 문장을 그리는 클라이언트가 표시를 실을 때만, 서버 스위치가 켜져 있을 때만 싣는다

**TourAPI 짝이 없는 서울 장소는 서울시 외국어 표기사전(서울 열린데이터광장 OA-2475)의 영어 이름을 받는다. 단 세 조건이 모두일 때만이다**(E94 `e94g-names` 질문 2, 2026-12-03 위원장 판정, `src/lib/place-name-en.ts` `seoulPlaceNameEn`·`seoulPlaceNamesEnabled`, `searchPlaces`의 `annotateRoman`): ① 서버 스위치 `SEOUL_PLACE_NAMES_EN=1` ② 요청 표시 `/api/places?seoulNames=1`(`1` 밖의 값은 400, 없으면 응답이 종전과 바이트 단위로 같다) ③ `lang=en`. 사전 이름을 실은 장소에만 `nameRomanSource: "seoul-dictionary"`가 붙는다.

- **왜 표시가 필요한가**: 열린데이터광장 이용약관 제10조③이 「검색결과를 노출할 경우, 해당 페이지에 "서울특별시 공공데이터"를 사용한 결과임을 명시」하라고 한다. 출처 문장을 그리는 것은 3.1 이후의 웹·iOS·안드로이드 검색 탭뿐이므로, 표시를 싣지 않는 iOS 3.0·CLI·MCP·채팅(`searchPlaces`를 직접 부름)·수동 위치 검색·여정 역 칸·길찾기 출발·도착 검색에는 사전 이름이 가지 않는다. 클라이언트 검색 함수의 표시 인자는 기본값 없는 필수 인자다(iOS `SearchService.search(seoulNames:)`, 안드로이드 같은 꼴): 생략이 컴파일을 통과하면 출처 없는 화면으로 샌다.
- **우선순위**: 역 영문명 > 이미 실린 이름(TourAPI 짝·provider 투영) > 사전 > 로마자. 붙는 곳은 서울 주소(`roadAddress` 우선)이고 식당·카페가 아니며 TourAPI 항목이 아닌 장소의 이름 키가 사전 키와 정확히 같을 때만(같은 이름의 지방 가게, 「덕수궁 매표소」처럼 더 긴 이름은 아니다).
- **출처 문장**(메시지 키 `place.seoulNamesSource`, 6언어): 장소 결과 목록 맨 끝의 한 줄(보이는, 즉 필터를 거친 결과에 사전 이름이 있을 때만)과 장소 상세 화면 맨 끝의 한 줄(그 장소 이름이 사전에서 왔을 때만). 한국어 화면은 영어 이름을 병기하지 않아 그리지 않는다. 길찾기 화면에는 두지 않는다. 문장 하나가 접근성 객체 하나이고 live region은 없다. 판정은 웹 `showsSeoulNamesSource`(`data-locale.ts`)와 Kit·`:kit`의 같은 함수.
- **자리를 정한 경위**: 위원장이 「설정의 정보 출처에 두면 안 되나」를 물었다(ODsay는 설정의 정보 출처 목록에만 있고 서울특별시 공공데이터 줄도 이미 거기 있다, 웹에는 그 화면이 없다). 약관의 「해당 페이지에」와 데이터셋 페이지의 「이용허락범위 제한 없음」이 어긋난다는 점까지 듣고 「장소 결과 끝에 한 줄」을 골랐다. 고르지 않은 안: 설정의 정보 출처에만, 서울시에 묻고 정하기, 화면 맨 아래, 결과 제목 바로 아래.
- **켜는 법**(2026-12-05에 켰다): `printf '%s' 1 | vercel env add SEOUL_PLACE_NAMES_EN production` 뒤 재배포. 끄려면 env를 지우고 재배포. 꺼져 있으면 시드를 읽지도 않는다(동적 import).
- **시드**: `src/lib/data/seoul-place-names-en.json`(이름 키 → 영어 13,741개, 716KB, 서버 전용), 재생성 `scripts/build-seoul-place-names-en.mjs`(장소가 아닌 분류 제외, 한 이름에 영문이 여럿이면 분류 등급 > 빈도 > 일련번호). 원천 영문 칸에는 한자 병기 괄호(「Mok-dong Baseball Stadium (木洞棒球场)」), 사설 영역 문자, 폭 없는 공백, 전각 `＆`, 가운뎃점 `・`가 섞여 있어 `cleanEnglish`가 정리하고, 시드 테스트가 라틴 밖 문자 0을 지킨다. 키 정규화는 `placeNameKey`와 같아야 하고 시드 테스트가 지킨다. 출처·조건은 `NOTICE.md`. 사전은 서울시가 비정기로 고치므로(마지막 2026-12-03) 다시 받을 때까지 옛 이름이 남는다. 사전 자체의 오기 1건(「Gwanjang Market Korean Pancake Alley」)과 어느 교회인지 확인 못 한 1건(「Pyoungan Church」)이 있다.
- **알려진 한계 둘(①은 스위치를 켠 뒤 실사용에서 보이면 표제어를 빼고, ②는 판정으로 그대로 둔다)**: ① 분류로 장소만 거를 수 없다. 「서울시 관련」에 서울특별시청·주민센터와 함께 직위(「과장」 → Director)가, 「기타」에 코엑스·롯데월드타워와 함께 보통 낱말(「소나무」 → Pinus densiflora)이 섞여 있어, 이름이 정확히 그 낱말인 서울의 식당 아닌 장소는 엉뚱한 영어를 받을 수 있다. 재생 192개 검색에서는 0건이었다. ② 사전 이름은 검색 결과에서 고른 장소를 따라 출처 문장이 없는 곳으로도 간다: 길찾기 출발·도착 칸과 `?dir=` 주소, 최근 장소·경로 기록(기기에 남아 스위치를 꺼도 지워지지 않는다), 영어 도보 브리핑의 목적지, 안내 중 목적지 변경, 「이 장소 주변」 화면 제목, 안드로이드 장소 채팅 제목. 길찾기 화면은 위원장이 목적지 이름이 따라간다는 것을 듣고 출처 문장을 두지 않기로 정했고, 나머지 자리도 2026-12-03 위원장 판정으로 그대로 둔다(검색 결과 화면과 장소 상세 화면의 출처 문장으로 충분하다고 본다. 고르지 않은 안: 떠나는 자리에서는 로마자를 쓴다, 사전을 쓰지 않는다). 약관의 「해당 페이지」가 이 자리들까지 가리키는지는 확인하지 못했다.
- **실측**(2026-12-03, 원천 응답 재생 192개 검색, 외부 호출 0): 스위치 꺼짐(표시 유무 무관)과 스위치 켜짐+표시 없음은 응답 전체가 `0a09d028`와 같다. 스위치 켜짐+표시는 74개 검색에서 장소 162곳의 `nameRoman`·`nameRomanSource`만 바뀌고 한국어 검색 변화 0, 바뀐 이름은 판정 때 육안 확인한 시험판과 전부 같다(엉뚱한 이름 0). 첫 결과 영어 이름은 질문 1 뒤 58개 중 34에서 42로 는다(서울특별시청 → Seoul City Hall, 코엑스 → COEX, 롯데월드타워 → Lotte World Tower).

### 카카오 분류 경로의 영문은 세그먼트 사전 + 서버 `categoryEn`이고 "전부-아니면-원문"이다

**카카오 분류 경로의 영문은 세그먼트 사전 + 서버 `categoryEn`이고 "전부-아니면-원문"이다**(A28, 2026-08-31, spec `2026-08-31-kakao-category-en-design.md`): 카카오는 en 분류를 주지 않고 로마자는 정보가 0이라, `src/lib/data/kakao-category-en.json`(ko 세그먼트 → en, 세션이 직접 쓴 번역 — 브랜드는 공식 영문 표기만, 모르면 넣지 않는다)을 `kakaoCategoryEn`이 읽어 **세그먼트 전부 등재일 때만** 영문 경로를 additive로 싣는다(`kakao-local`·`kids-places`·`surroundings`·`surroundings-scene` 투영, wire는 키 부재 — `null`을 싣지 않는다). 하나라도 미등재·빈 세그먼트·제어 문자면 부재이고 소비자는 한국어 원문 + `lang="ko"`로 떨어진다 — **부분 번역을 섞지 말 것**(어느 언어 엔진으로도 못 읽는다). 표시는 웹 `pickCategory`(`kakao-category.ts`) ↔ Kit `pickCategory`(공유 fixture) **한 자리**뿐이고, **판정 축(`isStation`·`categoryOf`·키즈 화이트리스트·채팅 컨텍스트·`router.ts`)은 원문 `category`만 읽는다** — `kakao-category-projection.test.ts`의 소스 가드가 그 파일들에 `categoryEn`·`pickCategory` 등장을 막는다. ⚠ **사전은 스냅샷이다**(`scripts/build-kakao-category-en.mjs` 실호출 스윕 4,000회, 코퍼스는 장소 데이터라 저장소에 넣지 않는다 — `--from-corpus`로 호출 0 재계산): 평탄 세그먼트 사전이 성립하는 근거는 "같은 세그먼트가 두 부모 아래 등장하지 않는다"는 실측(1,176경로 중 0건)이고 스윕이 그 수를 매번 출력한다 — 0이 아니면 그 세그먼트를 사전에서 뺀다. 커버리지 게이트 `scripts/verify-kakao-category-en.mjs`(4투영 경로·7지역, 카드 90% 합격선)는 "번역이 있다"만 재고 "맞다"는 `kakao-category.test.ts`의 실경로 기대값 표만 든다. 분류 줄에 한글 병기는 하지 않는다(분류는 번역이지 고유명사가 아니다).

### 닫힌 집합 자료의 영문은 서버 표 한 벌이고 표 미스는 한국어 원문이다

**닫힌 집합 자료의 영문은 서버 표 한 벌이고 표 미스는 한국어 원문이다**(E94, 2026-12-02, 진단 `docs/ux-audits/2026-12-02-lang-english.md` 3.2, 계획 `docs/superpowers/plans/2026-12-02-e94-english-support-parallel-plan.md` 7절): 원천이 한국어로만 주되 값의 종류가 정해진 자료(서울교통공사 시설 이름의 종류 낱말·화장실 종류·층 표기, 버스 종류, 서울 문화행사 분류·자치구)는 `src/lib/data-terms-en.ts`가 옮긴다. 웹은 표를 직접 부르고(`prefersEnglish`), iOS·안드로이드는 라우트가 `lang=en`일 때 더하는 `nameEn`·`parts.restroomTypeEn`·`floorsEn`·`routeTypeEn`·`categoryEn`·`districtEn`을 `En ?? 원문`으로 쓴다(CLI `--lang en` 텍스트 출력도 같다)(Kit·`:kit`에 표를 옮기지 않는다, `lineEn` 선례). 한국어 응답은 바뀌지 않는다. 표에 없거나 빈 값은 필드 부재이고 화면은 한국어 원문을 그대로 보인다(「정보 없음」으로 바꾸지 않는다). 층 표기(`metroFloorsEn`, 「지하B1~지상1」 → 「Basement 1 to Floor 1」)는 조각마다 꼴을 판정해 하나라도 모르면 줄 전체를 원문으로 둔다(반쯤 옮긴 표기 금지). 같은 자료가 다른 라우트에 실려 나가면 그 라우트도 같은 투영을 탄다: `/api/nearby/overview?lang=en`은 상세 재료 행사에 `withCultureEventTermsEn`을, 역 노선에 `lineEn`을 단다(한 행사가 연 경로에 따라 다른 자치구로 읽히지 않게). 찾아오는 길·위치 설명·시간 문구는 자유 문장이라 한국어로 남는다.

- **시설 이름은 종류 낱말 하나만 옮기고 꼬리는 버린다**(위원장 판정 2026-12-02): `fcltNm`은 「분류 표지) + 종류 낱말 + 자유 꼬리」(`승강기)엘리베이터-종로5가 8,9번 출입구 외부#1`)이고, 꼬리는 같은 줄의 위치 필드와 대부분 겹친다. 단 위치 필드가 없는 줄(휠체어리프트·무빙워크는 `dtlPstn`이 없어 꼬리가 유일한 위치다)은 종류만 옮기고 꼬리를 남긴다(`Wheelchair lift, 신당(6) 내부1`, 같은 날 재판정): 버리면 한 역의 여러 대가 같은 줄이 되어 멈춘 리프트를 가릴 수 없다. 판정 인자는 `metroFacilityNameEn(name, keepTail)`의 기본값 없는 둘째 인자다. 실측 변종(표지 없음·`승강)`, 구분자 `-`·`_`·공백, 오타 `에스컬레터`)은 표지를 떼고 공백을 무시한 앞머리 대조로 흡수한다. ⚠ 음성유도기·엘리베이터 위치 그룹의 `name`은 위치 원문이라 「엘리베이터 앞」처럼 표 낱말로 시작할 수 있다 — 9종 그룹에만 건다. 낱말은 같은 화면의 묶음 이름(`messages/en.json` `subway.kind.*`)과 같아야 한다(`data-terms-en.test.ts`).
- **표는 실측 스냅샷이다**: 원천 전량(시설 3,578행, 문화행사 19,774행, TAGO 전국 노선)에서 센 값이 `src/lib/__tests__/fixtures/data-terms-observed.json`이고, 단위 테스트가 「fixture ⊂ 표」를, 실호출 `scripts/verify-data-terms-en.mjs`가 「원천의 지금 값 ⊂ fixture」를 본다. 새 값이 나오면 둘에 함께 더한다.
- **시설 위치와 에스컬레이터 방향은 꼴로 옮기고, 웹도 이 두 필드만은 `lang=en` 서버 필드를 받는다**(E94 `e94h-facility`, 위원장 판정 2026-12-03): `src/lib/metro-location-en.ts`가 위치(`dtlPstn`, 에스컬레이터는 `bgngFlrDtlPstn`)의 닫힌 꼴만 값 전체로 옮긴다: 「3번 출입구」 → 「Exit 3」, 「3,4번 출입구」 → 「Exits 3 and 4」, 「8,9번 출입구 사이」 → 「between Exits 8 and 9」, 「시청 방면5-1」 → 「at door 5-1 toward City Hall」(두 방향은 「… and door 6-4 toward Namyeong」), 고객안전실 → 「Customer safety office」(서울교통공사 발표를 전한 영자 기사의 표기, 역 표지판 영문은 확인하지 못함), 대합실 → 「Concourse」, 「환승통로(2호선 방면)」 → 「Transfer passage to Line 2」(노선과 방향 역 「… to Line 2 toward City Hall」, 문 위치 「Transfer passage at door 1-1 toward Munjeong」), 「대합실(3번 출입구)」 → 「Concourse near Exit 3」(사이 꼴은 「Concourse between Exits 1 and 2」, 줄이 쉼표로 이어지므로 쉼표로 잇지 않는다), 아이센터 → 「Information center」(공식 영문 표기는 확인하지 못함). 방향은 상행·하행 → 「Going up」·「Going down」. 라우트가 `locationEn`·`detailEn`으로 싣는다. 문 위치의 역 이름은 역 seed(`findStationsByName`, 「동대문(1)」의 괄호 번호는 노선 힌트)에서 영문이 하나로 정해질 때만 쓰고, 하나라도 못 얻으면 값 전체를 한국어로 둔다(「구로디지털 방면」처럼 seed 이름과 다른 6줄). ⚠ 역 seed는 서버 전용이라 웹은 표를 직접 부르지 못한다: `SeoulMetroFacilities`는 `prefersEnglish`일 때 `&lang=en`을 붙여 서버 필드를 쓴다. 연결통로, 「환승통로(경부선 방면)」처럼 역 이름이 아닌 방면, 괄호 안이 출입구 꼴이 아닌 대합실, 괄호 꼬리가 붙은 값, 자유 문장, 음성유도기 위치는 한국어로 남는다. 원천 112줄은 층 순서와 방향이 어긋나지만 자료대로 둔다.
- ⚠ **표로 옮긴 값이 든 줄에 `lang="ko"`를 박아 두지 않는다**: 웹 버스 도착 줄이 `lang="ko"` 고정이었는데, TAGO 슬롯형 줄은 종류까지 옮겨지면 한글이 남지 않아 영어를 한국어 음성으로 읽게 된다. `langFor(줄)`로 가른다(서울 도착 문장 줄은 계속 ko).

### 보이는 줄의 영문 주소

무장애 관광지와 아이 놀 곳은 주소를 영문으로 바꾸려면 줄마다 바깥 호출이 필요하다(실측: 무장애 48~50, 아이 놀 곳 10~25). 그래서 목록 응답은 그대로 두고, 비-ko 화면이 지금 보이는 줄만 `/api/address/english`에 묻는다(E94, 위원장 판정 2026-12-28). 웹 `useEnglishAddresses`와 Kit·`:kit`의 `EnglishAddressBook`이 같은 규칙을 쓴다. 한 결과 안에서 이미 물은 주소는 실패했더라도 다시 묻지 않고, 새 목록이 서면 옛 답을 버린다. 「더 보기」는 앞 묶음의 요청을 끊지 않는다. iOS는 화면의 `.task`가 아니라 모델의 `Task`에서 부른다(상세로 넘어가며 취소되면 물은 것으로 남은 채 답을 잃는다). 안드로이드도 화면이 아니라 `NearbyScreenViewModel`에서 부른다. 상한 10개와 100자는 `english-address-limits.ts`, `EnglishAddresses.swift`, `EnglishAddresses.kt`에 있으니 함께 고친다.

⚠ **번지 없는 주소는 묻지 않는다**(`englishAddressOf`의 `hasLotNumber`, 장소 검색도 함께 지난다): juso는 마을이나 도로까지만 있는 주소에 그 안의 첫 건물을 준다(실호출 2026-12-28: 꽃지해수욕장 「충청남도 태안군 안면읍 승언리」 1,560건 → 「18-1 Bangpohang-gil…」, 단양 온달산성 「…영춘면 하리」 260건 → 「15-13 Ondalpyeonggang 3-ro…」). 괄호 안, 「350번길」이나 「종로1가」의 숫자, 층과 호는 번지로 세지 않는다.

### 카카오 키워드 검색의 거리순 절단은 응답에 안 보이고 아파트 장소는 그룹 코드가 비어 있다

(2026-11-16 E82 판정 6 조사, `docs/research/RESEARCH-2026-11-16-e82-apartment-source.md`. 나들이 아파트 원천은 2026-12-09 판정으로 도로명주소 건물 자료가 됐다(아래 절); 이 절은 카카오 키워드로 아파트를 받을 때의 함정이다.) ⚠ **카카오 키워드 검색은 대단지 지역에서 거리순으로 250~350m에서 끊기는데 응답은 그것을 말하지 않는다**(`is_end` 참, `pageable_count` < 45): 동·관리시설처럼 딸린 장소가 많은 대상은 거리순으로 받지 말고 `query=아파트`를 정확도순으로 `is_end`까지(1~3쪽) 받는다. 단지는 `category_name`이 「부동산 > 주거시설 > 아파트」로 시작하고 부속시설이 아닌 것만 남겨 이름 끝 「○○○동」을 떼어 하나로 묶는다. ⚠ **카카오 아파트 장소는 `category_group_code`가 빈 문자열이라 `normalizeSurroundingDoc`이 버린다**(`src/lib/providers/surroundings.ts:91`): 아파트를 받으려면 그룹 코드가 아닌 `category_name`으로 가르는 새 길이 필요하다. 카카오는 단지 크기를 주지 않아 큰 단지 판정은 국토부 공동주택 단지 목록(동 수·세대수)을 도로명주소로 붙일 수 있는지가 첫 확인이다. 단지 점은 단지 가운데라 가장 가까운 동보다 중앙값 39m(최대 84m) 멀어 현행 지나침(옆 40m·길가 20m)에 거의 걸리지 않는다. 약관은 현행 나들이와 같은 API·같은 300초 캐시라 새 조항이 없다. 도로명주소 건물 데이터의 보안각서 나항 탈락 사유는 2026-12-05 판정(맥에서 서울 Blob에 올려 서울 함수가 읽는다)으로 풀렸고, OSM은 큰 단지 36·작은 아파트 15/56·경계 모양 35/100이라 보조로도 모자란다.

---

## 실시간 안내 세션 상세

`CLAUDE.md`·`.claude/rules/*.md`가 요지만 남기고 여기로 옮긴 상세 계약이다(2026-09-02 문서 축소). 각 절 제목은 그 파일들의 해당 항목 제목과 같다.

### 나들이 아파트 단지는 도로명주소 건물 자료 조각이고 반경에 걸친 조각을 색인 상자로 고른다

(E82 아파트, 2026-12-09, 서버 스위치 `NAVI_APARTMENTS=1`, spec `2026-12-09-e82-apartment-landmark-design.md`.) 나들이가 `groups=all&apartments=1`로 물을 때만(iOS는 2026-12-10 졸업, 3.1 이하 앱은 옵트인이 없다) `apartments`(단지마다 이름·`points`·`large`)와 `apartmentsStatus`(`ok`|`error`)를 더한다. 옵트인 없는 응답은 바이트 그대로이고, 스위치가 꺼져 있으면 필드가 없다. 단지 원천은 1.5초 상한이고 넘으면 `error`다(`APARTMENT_TIMEOUT_MS`). `large`는 본동 3개 이상 또는 15층 이상이다. 앱 판정(점 하나라도 지나치면 한 번 말함, 좌우를 합친 관계 하나, 큰 단지만 이정표)은 Kit `OutingApartment.swift`이고, 말로 묻기 재료와 기록(`log`·`pointable`)에서 단지를 빼며 세션이 끝나면 동 좌표를 즉시 비운다. ⚠ **조각 고르기는 행정구역 조회가 아니라 색인 `index.json`의 경계 상자다**: 반경 500m가 상자에 걸치는 시군구 조각을 모두 읽어야 경계 근처 이웃 시군구 단지를 놓치지 않는다. ⚠ **색인이나 조각 하나라도 읽지 못하면 throw → `error`다**(일부 조각으로 「아파트 없음」을 단정하지 않는다, 실패는 기억하지 않는다). ⚠ **단지는 이름만으로 묶지 않는다**: 한 시군구에 같은 이름 단지가 여럿이라 빌드가 동끼리 200m 안으로 이어진 덩어리로 가른다. 이름은 빌드가 정한다: 띄어 쓰거나 붙여 쓴 동 꼬리(「상계주공아파트 602동」)는 다른 단지의 동 조각이라 싣지 않고, 괄호 속 동만 떼어 같은 이름 단지와 묶으며, 「아파트」가 없으면 붙인다(시설 낱말로 끝나면 붙이지 않는다). ⚠ **아파트 조각과 E18 조각은 파일 이름이 같다**: 업로드 스크립트의 `--prefix`는 기본값 없이 필수다. 좌표 변환은 빌드의 표준 라이브러리 TM 역변환이다(pyproj 대조 최대 7cm). 보안각서는 E18과 같다: 빌드 `scripts/build-navi-apartments.py`·업로드 `scripts/upload-navi-buildings.mjs --prefix navi-apartments/v1`은 맥 로컬 전용이고 git 작업 트리 안 경로를 거부하며, 로그·보고에는 건수와 이름만. 게이트 `scripts/verify-outing-apartments.mjs`(업로드 전 `--dir`, 뒤에는 서버).

### 잊힌 도보 세션은 국면 무관 안전망이 끝낸다

**잊힌 도보 세션은 국면 무관 안전망이 끝낸다**(2026-08-26 A23, spec `2026-08-26-imminent-triple-cue-and-session-idle-design.md` §2): 도착 추정(`presumedArrivalStep`)은 최종 접근 국면에 들어간 세션만 정리하므로 그 문을 못 지난 세션(GPS 두절·이탈 상태 종점 접근·간략 강등·150m 밖 실내 진입)은 종전에 상한이 0이었다(출근 안내가 몇 시간 켜져 있던 실사고). Kit `sessionIdleStep`(↔ 웹 `session-idle.ts`)이 usable fix 두절(도보 5분·자동차 15분)·앵커 25m 무이동 5분(2026-09-26 위원장 판정, 나들이 spec §9 — 종전 10분·20분. 자동차 두절 15분은 2026-10-03 위원장 판정: 긴 터널·지하도로는 정상 주행으로도 5분을 넘어 터널 안에서 안내가 끝났다)을 보고 `BeaconModel` 워치독이 사용자 중지 모양(`stopLeavingSummary`)으로 끝낸다. ⚠ **도착 추정이 발동할 수 있는 동안(도착 창 ∧ 마지막 확인 거리 ≤ 거리 캡 150m) 무이동 축은 120초 늦게 켠다**(2026-09-26, 순수 함수 `sessionIdleStationaryElapsed` 웹·Kit·`:kit` + 공유 fixture `graceScenarios`, `maybeEndIdleSession` iOS·안드로이드 소스 가드): 무이동 300초가 도착 추정 제자리 300초와 같아졌고 25m 앵커 시계는 10m 앵커 시계보다 늘 같거나 먼저 차므로, 그대로면 목적지 앞에 선 사용자가 추정 도착 대신 안전망 종료를 듣는다. 그렇다고 끄면 두 사각이 생긴다 — 창만 보면 목적지를 지나 150m 밖에서 머문 세션(최종 접근은 래치다)을, 캡 안이어도 실내 wifi 지터가 10m 앵커를 계속 미는 세션을 두 판정 모두 놓쳐 영영 끝나지 않는다. 두절 축은 그대로(두 수단 모두 도착 추정 두절 < 안전망 두절). ⚠ **도착 추정의 국면 게이트를 느슨하게 해서 이 공백을 메우지 말 것** — 경로 중간 자동 종료 금지가 그 spec의 1선 방어다. ⚠ 진행 앵커는 도착 추정 앵커(10m)와 **별도**(25m)다 — 실내 wifi 지터가 10m 앵커를 무이동 축 내내 전진시키면 이 축이 영영 안 열린다. 대중교통 세션엔 없다. **자동차는 두 안전망 다 켜지만 모양이 다르다**(2026-08-31 K2-a, spec `2026-08-31-car-session-end-design.md`): 갈림 셋은 `GuideTuning` 데이터다 — `entersFinalApproachWithoutGeometry`(car true: 자동차 라우트는 `finalApproach` 기하가 없어 종전엔 `beginFinalApproach`가 간략 인계로 빠졌고 그래서 `carArrivalStep`이 **실주행에서 도달 불가한 코드**였다, 2026-08-29 실사고) · `presumedArrival`(수단별 `PresumedArrivalThresholds`, car 두절 120·무이동 300·캡 150 — 상수를 걷어 전역으로 되돌리지 말 것, 도보 재판정이 자동차를 끌고 간다) · `sessionIdleStationaryAxis`(car false — 무이동은 정체·휴게소 정차와 구분 불가라 `sessionIdleStep`의 무이동 인자가 nil) · `sessionIdleNoFixSeconds`(walk 300·car 900, 2026-10-03 E51 후속 ④ — `sessionIdleStep`의 기본값 없는 인자라 전역 상수로 되돌리지 말 것. 나들이는 `GuideTuning.walk` 값을 명시해 넘긴다). ⚠ `BeaconModel`에 `sessionKind` switch로 이 갈림을 다시 쓰지 말 것 — 앱 타깃은 테스트 레인이 없어 튜닝 데이터로 내린 것이 유일한 가드다. ⚠ 추정 종료의 `arrivalSessionKind` 대입은 car일 때만이다(도보 종료 상태 동결). 간략 경로는 `brief` 줄로 fix당 1줄 계측한다(거부 fix 포함) — 이 줄이 없어 08-29 세션이 몇 시간을 산 채로 로그 0줄이었다.

### 나들이(E51)는 세 번째 안내 세션이고 판정은 Kit 순수 함수(`Outing*.swift`)다

**나들이는 도착지 없는 도보 안내이고 `BeaconModel`을 늘리지 않은 별도 모델(`OutingModel`)이다**(2026-09-26 E51, spec `2026-09-26-outing-mode-design.md` — 머리의 "리뷰 결과" 절이 적대적 설계 리뷰 반영 목록). 비콘 모델은 `StartRequest.dest`가 필수이고 fix 처리·종료 화면·띠바가 목적지에 결박돼 있어 늘리면 가드를 하나씩 풀어야 했다. 같은 자리(`GuideSession.outing`·`GuideScreenKind.outing`)에 서고 `GuideSessionCoordinator.claim`을 공유한다. 시작은 `GuideSession.startOuting` 한 곳(진입점 둘: 상단 줄 왼쪽 「나들이 시작」(2026-11-16부터 제목 메뉴 밖)·길찾기 탭 도착지 없는 조회의 거절 자리 버튼 — 자동 시작은 위원장 판정으로 기각. 2026-11-27 3.0에서 정식판으로 졸업했다, 가드 `guidance-gate-drift.test.ts`), 귀환은 `acceptOutingReturn`이 `startBeacon`으로 인계한다(인계 고지는 도보 안내 시작 문장이 맡는다. 컨텍스트 id + `launchingOutingReturn` 플래그 — 없으면 `startBeacon`의 `cancelPrewalk()`가 인계 콜백 `onSessionEnd`를 지워 실패 프리필이 조용히 사라진다, A25 `launchingPrewalk` 동형). `isActive`는 `outing.starting`을 포함한다(권한 팝업 창). ⚠ **진행 방위는 위치 이력 유도(`deriveCourse`)만** — 기기 course 게이트(`courseStep`)는 보행 속도에서 입력이 없다. 좌우는 `OutingSide`에서만 나오고(`|t| > max(정확도, d·sin U)`일 때만, 아니면 "옆에"), 좌우 문구 키는 `OutingModel`의 조립 함수(지나침 `passByLine`·묶음 `bundleSideLine`, 앞 상황 아랫줄 `nearPlaceLine`·`nearJunctionLine`)에만 있다(`outing-guard.test.ts`). ⚠ **지나침은 방위 valid인 두 fix 사이에서만** 판정한다 — 방위를 잃은 fix는 모든 장소가 "옆"이 되고, 되돌아서면 앞의 전부가 뒤로 넘어가 거짓 지나침 폭포가 된다(45도 넘는 회전 fix도 판정 없음). 첫 조회는 출발점 확정 fix에서(세션 첫 fix는 가장 나쁜 fix, A18). ⚠ **백그라운드 기기 음성은 토글 "백그라운드 음성 안내"(E53, 기본 켬)를 따르고 채널은 공유 술어가 가른다**(§백그라운드 음성 안내). 나들이만 전경 ∧ VoiceOver 꺼짐에서도 기기 음성이고, 전경 ∧ VoiceOver 켬에서도 설정 스위치(E82)가 켜져 있으면 자동 안내는 기기 음성이다. 지나침·도로명·출발점 낭독은 본 기능이라 행동 문장이다(지나침은 한 번뿐이라 "다음 fix가 다시 말해 준다"가 성립하지 않는다). 안전망 종료도 나들이만은 행동 문장이고 화면이 꺼져 있어도 종료음을 낸다(위원장 판정 2026-09-30, 잠근 채 비프를 듣고 걷는 모드라서. 도보·자동차·대중교통은 무음). 전하지 못한 종료 문장은 종료 사유 장부가 복귀 때 한 번 갚는다. ⚠ **두 대기 칸(톤 뒤 지연·기기 음성)은 모두 새 문장이 옛 문장을 버린다** — 그래서 한 fix 한 문장이고, 시작·횡단보도 문장 뒤 3초 보호 창 동안 주변 문장은 한 칸에 미뤘다가 워치독이 낸다(그 동안 지나침 판정·관계 갱신도 멈춰 전이를 잃지 않는다). 종료 문장은 원복을 안내 발화가 끝날 때까지 미뤄(`endSession(holdSeconds:speechBusy:)`) 자르지 않고, `stop()`은 멱등이다(두 번째 원복이 첫 번째가 미룬 원복보다 먼저 떨어지면 종료 문장이 잘린다). 안전망은 두 축 모두 산다(도착 창이 없다). 10m 비프는 `BeaconTone.tick`이다(E55, 2026-09-30: 안내 세션의 정지 tick을 폐지하고 그 소리를 옮겼다. 나들이 전용이던 `stroll` 케이스·파일은 삭제). 웹 재생기엔 아직 등록하지 않았다(`sounds-drift.test.ts`의 대기 목록). 시트의 「둘러보기」는 `AroundNearbyView(host: .session)`이고 `AroundHost`는 기본값 없는 인자다: `session`은 위치가 `hereCoordinate()`(수동 위치를 거치지 않음)이고 길찾기 진입·「이 위치에 관해 물어보기」가 없다(채팅을 겹쳐 열면 받아쓰기·기기 음성이 둘이 된다).

- **도로명 변경은 지번 응답을 반대 증거로 읽지 않는다**(E58 ⑤, spec §6.3): 직전 확정과 다른 도로명이 두 번 연속 오거나, 그 값을 처음 본 조회 좌표에서 직선 100m(`outingRoadConfirmMeters`) 이상 걷는 동안 지번 응답만 왔으면 확정한다. 역지오코딩 실패는 판정에서 뺀다(로그 `roadName value=fail`).
- **병원 이정표는 카카오 세부 분류 마디가 `종합병원`·`대학병원`과 정확히 같을 때만이다**(E82 판정 3, `outingLandmarkTier`의 `categoryRaw`는 필수 인자, 이름 부분 문자열로 가르지 말 것): 의원·치과·한방병원·요양병원·동물병원(「가정,생활 > 반려동물 > 동물병원」도 병원 분류로 온다)과 세부 분류가 비었거나 모르는 값은 가게 등급이다(「전부」 낭독에서는 계속 말하고 「이정표만」에서는 안 들린다). 국립병원이 병원 분류 아래로 오는지는 미확인이라 가게로 둔다.
- **앞 상황은 두 줄이고 고르기는 Kit `OutingAhead.swift` 순수 함수다**(E82 판정 4, 모델은 `aheadPick`·`nodesStatus`): 윗줄은 옆 25m·직선 150m 안에서 진행 방향 거리가 가장 짧은 이정표, 아랫줄은 앞 30m·옆 20m 안의 장소·횡단보도·교차로 최대 세 곳(상수 전부 잠정). 방향을 모르면 고르기가 nil이라 두 줄 모두 「앞」을 말하지 않고, 방향 기록이 `outingHeadingMaxAgeSeconds`보다 낡으면 감시 타이머와 못 쓰는 fix 경로가 `aheadPick`을 내린다. ⚠ **3-state: 「없음」은 장소 목록과 보행 노드 원천이 둘 다 준비일 때만이다** — 장소만 받고 노드가 준비되지 않았거나 실패면 찾은 장소만 보이거나 기존 상태 문장이다(서울 밖 `unsupported`는 준비로 친다). 아파트 원천이 `error`이면 장소 목록이 준비여도 윗줄·아랫줄 모두 「없음」을 말하지 않는다(`outingLandmarkListStatus`).
- **교차로·횡단보도 원천은 셋이고 Kit `OutingNodes.swift`가 합친다**(E58 ①③, spec §6.6): 횡단보도는 OSM crossing 노드(기존 `osm-walk-nodes`)·서울 도보 네트워크·카카오 탐침, 교차로는 OSM 교차점 seed·서울 도보 네트워크·탐침 꺾임 지점이다(두 새 seed는 `/api/walk/nearby?nodes=1`, §보행 인프라. 탐침은 `/api/walk/probe`, 세션 메모리에만). 이들을 좌표 근접 15m(`outingNodeMergeMeters`)로 합치고 좌표 유도 id(`cw:`·`jn:`)로 latch를 하나로 묶는다. 정적 점이 탐침 점에 흡수되면 기준 좌표를 정적으로 옮긴다. 횡단보도 예고의 짝 침묵(35m `outingCrosswalkSilenceMeters`)은 원천 종류가 다른 짝(탐침 ↔ 정적)에만 건다(정적끼리 35m 안은 진행선 위의 다른 횡단보도). 교차로 예고 `outingJunctionNoticeStep`의 갈래 좌우는 교차점을 기준점으로 `outingProject`하고 길 건너 갈래는 말하지 않는다. 로그에는 개수와 세션 순번만 쓰고 좌표 유도 id·상대 거리 s·t는 쓰지 않으며(탐침 좌표 복원), 세션이 끝나면 후보와 id 집합을 곧바로 비운다.

### 도착 추정의 국면 게이트는 "도착 창"이고 간략 창의 자격은 Kit 리듀서 `briefArrivalWindowStep`이다

**도착 추정의 국면 게이트는 "도착 창"이고 간략 창의 자격은 `nearby` 래치가 아니라 Kit 리듀서다**(2026-09-02 A31, spec `2026-09-02-brief-session-arrival-end-design.md`): `maybePresumeArrival`은 `inArrivalWindow`(최종 접근 국면 ∨ `briefWindowActive`)를 보고, 간략 창은 `briefArrivalWindowStep`(래치 ∧ 정확도 ≤30m = `carArrivalMaxAccuracyMeters`)이 매 usable fix에 전이를 정한다. ⚠ **래치를 직접 창 근거로 읽지 말 것** — 래치는 정확도로 스케일돼 100m fix에서 관측 200m까지 켜져 있어 목적지 미도달 세션을 "부근 도착"으로 끝낸다(설계 리뷰 BLOCKER). ⚠ **창 에피소드 상태(`arrivalWindowEnteredAt`·앵커·거리·플래그)는 `resetArrivalWindow()` 한 곳이 지운다** — 모드를 바꾸는 자리(경로 커밋·재획득·간략 인계·간략 강등·래치 초기화)마다 부르지 않으면 옛 300초가 다음 창에서 즉시 충족된다. 종료 화면은 `ContinuousClock` 종료 시각 기준 30분(`isEndScreenStale`)을 **백그라운드를 거친 `.active` 복귀에서만** 판정하고(`wasBackgrounded`는 `.active` 맨 앞에서 소비 — 추적 가드 뒤에 두면 비추적 상태에서 영영 남아 제어센터 왕복이 복귀로 읽힌다), 앱 루트는 유휴 리셋보다 먼저 세션에 전경 전환을 전달한다. `clearArrival`이 상태 문장을 남기는 조건은 `status.isFailure`(denied·unavailable)뿐이다 — `endKind`로 가르면 안전망·사용자 중지 문장이 길찾기 탭 선두에 영영 남는다.

### 띠바는 탭 콘텐츠 안에 두지, TabView 자체에 걸지 않는다

**띠바는 탭 콘텐츠 안에 두지, TabView 자체에 걸지 않는다**(2026-08-23 K1): `.safeAreaInset(edge:.bottom)`을 `TabView`에 걸면 inset이 탭 바 자리에 그려져 탭 바가 시각·VoiceOver 모두에서 사라진다(실기기 2026-08-22 — 띠바가 화면 첫 객체). iOS 26.1+는 `tabViewBottomAccessory(isEnabled:)`, 26.0은 내용 비우기, 18~25는 각 탭 콘텐츠의 `safeAreaInset`(`withGuideBand`) — 콘텐츠 safe area가 탭 바를 제외하므로 탭 바 바로 위에 놓이고 AX 순서가 콘텐츠 → 띠바 → 탭 바가 된다. ⚠ 액세서리 모디파이어를 조건부로 붙였다 떼지 말 것(TabView 정체성 변경 = 탭 상태 소멸). ⚠ 띠바 배경은 `.background(.bar, ignoresSafeAreaEdges: [])` — 기본값 `.all`은 배경을 아래 safe area(= 이제 탭 바)까지 늘려 버튼 AX 프레임이 탭 바를 덮는다(AXe 실측 133pt → 50pt). 시뮬 AX 스냅샷(라벨·순서)은 이걸 못 잡고 `axe describe-ui` 프레임만 잡는다. ⚠ 폴백은 탭마다 띠바 인스턴스가 생기므로 착지 바인딩은 항목 정체성 옵셔널 `bandFocusedTab: AppTab?`이고 펼칠 때 nil로 비운다(Bool 하나를 여러 인스턴스가 들면 탭 전환마다 커서를 끌어가고, 안 비우면 두 번째 최소화의 같은 값 대입이 no-op이다). 시트의 접기 버튼은 제목 행(`GuideTitleActionsRow`, 섹션 첫 `List` 행) 맨 오른쪽의 작은 아이콘(`GuideMinimizeButton`, `guide.minimize` "안내 시트 접기")이다(착지 대상이 아니다. 아래 E57). ⚠ toolbar에 두지 말 것 — 제목 없는 시트의 내비게이션 바가 아이콘 하나로 한 행을 비우고 서서 "제목이 빠진 화면"으로 보인다(시뮬 실측 2026-08-23). **"안내 종료"는 목록 밖 최하단 고정**(`GuideStopButton`, `safeAreaInset(edge:.bottom)`)이라 내용 행 수와 무관하게 마지막 객체이고 VO 네 손가락 아래쪽 탭이 지름길이다 — 목록 행으로 되돌리지 말 것. 그래서 시트 진입·복귀 앵커는 중지 버튼이 아니다(위원장 판정 2026-08-23). ⚠ **그 앵커가 무엇인지는 두 번 바뀌었다**: 2026-09-12 E38로 대중교통 시트 진입 착지가 제목 행에서 상태 문장 행(`SheetControl.status`)으로, 2026-09-30 E57로 도보·자동차 시트는 첫 정보 행(남은 거리)으로 옮겼고, **띠바 복귀도 새로 열림과 같은 첫 정보 행**이다(위원장 판정 Q1, 종전 접기 버튼 착지와 `returnedFromBand` 표지는 삭제). 착지 대상 계약의 정본은 `docs/PATTERNS.md` "iOS 목록 포커스 이동"·E38·E57 절이다.

### `outputSuppressed`는 공유 Bool이라 받아쓰기 억제의 종료는 `이전 값 ∧ 현재 값`이다

**`outputSuppressed`는 공유 Bool이라 받아쓰기 억제의 종료는 `이전 값 ∧ 현재 값`이다**(2026-08-23 K1 ④): `SpeechService`가 시작에 `GuideSession.setDictationActive(true, owner:)`를 걸고 모든 종료 경로에서 푼다(소유자 집합 — 화면별 인스턴스가 겹쳐도 마지막이 떠날 때만 해제). 시트(목적지 검색 등)도 같은 플래그를 쓰므로 무조건 false면 열린 시트의 억제가 깨지고, 무조건 이전 값이면 그 사이 닫힌 시트의 해제가 되살아나 안내가 영구 침묵한다. ⚠ **세대가 어긋난(취소된) 시작 경로는 억제를 풀지 않는다** — `cancel()`이 이미 풀었고 그 뒤 시작된 새 세션이 억제를 쥐고 있을 수 있다(옛 세션의 뒤늦은 해제가 녹음 중인 새 세션을 억제 없이 돌린다, 리뷰 검출).

### 안내 조망은 수단별 시트가 아니라 능력 단위로 공유한다

**안내 조망은 수단별 시트가 아니라 능력 단위로 공유한다**(2026-08-23 E15-1, spec `2026-08-23-transit-progress-overview-design.md`): 셸 `GuideOverviewSheet`는 `GuideOverviewCapability`(앱 `Directions/GuideOverviewSheet.swift`)만 알고, 도보·자동차는 어댑터(`BeaconOverviewAdapter`)가 행·행동을 투영한다. **프로토콜은 조망 전용으로 봉인** — 다음 능력(톤 등)은 자기 프로토콜을 새로 둔다(넓히면 셸이 분기 주머니 — 대중교통 주변 확인(역 앵커)은 공유 셸 없이 Kit 순수 함수 + 시트 직접 배선으로 끝났고(E15-2), 도보·자동차 지금 위치 주변(E75)은 셸 매개변수 `showsHereSurroundings`라 프로토콜은 넓히지 않았다). 판정은 Kit 순수 함수(`transitProgressOverview` ↔ 웹 `transit-progress-overview.ts`, 공유 fixture), 배선은 앱 프로토콜. **대중교통 조망 화면은 A93(2026-12-25)으로 없앴다**: 셸은 도보·자동차가 쓰고, `transitProgressOverview`는 정차역 목록의 현재역과 「다른 경로 보기」 표시 조건을 내는 순수 함수로 남는다. ⚠ **"현재 위치" 표식은 신선한 추적 관측에서만**(`signal == tracking`·지하철·정규화 역명 유일 매칭) — 소실·실패·불확실 도착 중에 `state.currentLocation`이 남아 있어도 찍지 않는다(한 화면이 "위치를 모른다"와 "현재 위치는 X"를 동시에 주장하면 안 된다). ⚠ **하위 시트의 착지는 닫힌 뒤 `onDismiss`에서**(`deferredLanding`) — 표시 바인딩을 거짓으로 두는 것은 dismiss 완료가 아니라, 모달 뒤 컨트롤에 착지하면 조용히 되돌아간다. ⚠ "다른 경로"는 시작 시 ODsay 대안 목록이 아니라 **현재 위치 기준 재조회**이고(출발점 근거 GPS → 현재역 앵커 → 실패, 승차역은 사용자 선언 버튼만), 커밋 가드는 시간(120초)이 보조·**근거 변화**(phaseGen·legIndex·앵커역)가 주다. 메뉴 목적지 전환(`pendingDestChange`)과 슬롯이 다르고 취소는 토큰 비교 — 한 슬롯을 source 플래그로 나누면 서로 덮는다.

### 「보기」는 화면만 넘기고 「이 구간 안내 시작」이 안내를 옮긴다 (A93)

2026-12-25, spec `2026-12-25-a93-leg-view-and-arrival-prompt-design.md`. 그때의 도착 알림창과 「다음 구간 안내 시작」 버튼은 E97 졸업(2026-12-29)으로 없앴다. 도착이 관측되지 않으면 다음 구간으로 갈 버튼이 없어 갇히던 실사용(2026-12-23)에서 나왔다.

- **보는 구간은 시트의 화면 상태다**(iOS `viewed`, 웹 `TransitGuidePanel`, 안드로이드 시트). 폴·톤·통지·리듀서가 모르고, 추가 조회도 없다. 안내 구간·경로가 바뀌거나 도착하거나 복구가 시작되면 안내 중인 구간으로 돌아온다. 넘겨 본 화면에는 상태 문장 행이 없어 상태 문장 착지는 구간 줄(`legLine`)이 대신 받는다.
- **되돌아간 구간은 그 앞의 도보를 지운다**(`withoutWalkBefore`): 이미 걸어온 길이라 「도보 N분 이동 후」도 환승 도보 안내(E73)도 거짓이다.
- **다른 구간을 바로 시작하면 대기 → 대기다.** 대기 국면에 매인 값(「이미 탔어요」 단계, 정류장 재기준 원본)은 국면만 보고 지우면 새 구간에 남는다. 구간 번호도 함께 본다.
- **다른 창이 떠 있으면 자동 넘김이 기다린다.** 넘어가면 읽던 창이 말없이 사라진다. 그래서 시트가 자기 위의 창을 한 술어(`modalUp`)로 세어 모델에 알리고(`sheetClearOfModals`), 역 전화 결과 알림창도 역 행이 아니라 시트가 든다. 시트 위에 창을 더하는 사람은 그 술어에 넣는다.

### 안내 전체의 문맥과 자동 넘김 (E97)

2026-12-26, spec `2026-12-26-e97-segment-view-and-auto-advance-design.md`(판정·문구의 정본). 2026-12-29 위원장 판정으로 세 플랫폼에서 졸업했다(iOS는 3.4부터).

- **문맥은 대중교통과 복합 경로에만 선다.** 세우는 자리는 `GuideSession.setTrip` 하나이고, 도보·자동차 단독 안내는 `trip == nil`이라 보기 버튼도 자동 넘김도 없다. 화면은 이 값 하나만 본다.
- **목록과 이웃은 순수 함수가, 안내 중인 구간은 유도가 맡는다.** 목록은 `guideSegments`(웹·Kit·`:kit`, 공유 fixture `guide-segments-cases.json`), 지금 구간은 저장하지 않고 어느 세션이 서 있는지에서 `guideGuidedSegment`로 얻는다.
- **구간을 시작하는 길은 `startSegment` 하나이고, 여는 재료는 앞 세션을 끝내기 전에 모두 만든다.** 끝낸 뒤 만들지 못하면 안내가 통째로 사라진다. 종료 훅도 먼저 뗀다: 남겨 두면 끊은 도보가 대중교통을 잇거나 끊은 대중교통이 복합 경로를 끝낸다.
- **복합 경로는 전이표에 사건을 더하지 않는다.** 새 식별자로 그 단계에서 다시 시작하므로(`JourneyState.start(at:)`) 옛 단계의 늦은 콜백은 식별자가 달라 버려진다.
- **말미 도보의 출구 대기(E84)는 마지막 승차에서 바로 이어질 때만 싣는다.** 다른 구간에서 고른 말미 도보는 이미 지상일 수 있어, 출구 대기를 걸면 안내가 시작되지 않는다.
- **자동 넘김은 도착 문장이 끝난 뒤이고, 부르기 직전에 구간과 경로 세대가 그대로인지 다시 묻는다**(`guideAdvanceVerdict`). 기다리는 사이 사용자가 직접 넘겼으면 버린다. 받아쓰기나 다른 창이 덮고 있거나 새 목적지의 경로 후보를 고르는 중이면 기다리고(넘어가면 후보가 사라지고 옛 목적지로 걷는다), 그 시간은 상한에 세지 않는다. 화면이 꺼져 있고 말할 문장이 없으면 기다리지 않는다.
- **뒤에 구간이 있는 도보는 경로가 목적지 바로 앞(`tooClose`)에서 끝나도 최종 접근 국면에 들어가 15m 안에서 도착한다**(위원장 판정 2026-12-26, 2026-09-02 판정의 예외). 간략 안내로 넘기면 5분 멈추거나 위치가 3분 끊겨야 도착이고, 승차역까지 걷는 실제 경로 4건 중 3건이 그 갈래였다. 경로를 아예 받지 못한 도보(역 좌표 위에서 시작)도 이탈 중 도착 창과 같은 조건이 5초 이어지면 같은 국면에 든다. 일반 도보와 마지막 도보는 종전대로 간략 안내로 넘어간다.
- **마지막 도보는 하차 지점에서 목적지까지 직선 30m 이상일 때만 한 구간이다**(환승 도보와 같은 기준, 하차 좌표를 모르면 센다). 역을 목적지로 고르면 경로 제공자가 1분, 1m짜리 도보를 붙여, 세면 도착한 사람을 직선 안내로 다시 걷게 한다. 자동 넘김의 자격은 따로 판정하지 않고 구간 목록의 다음 구간 유무를 읽는다.
- **걸어서 닿은 도착도 그 문장이 끝난 뒤 다음 구간을 연다**(iOS `awaitArrivalSpeech`, 상한 8초). 도착 문장은 도착음 뒤로 미뤄져 있어, 먼저 열면 다음 구간의 첫 문장을 끊는다. 웹은 두 문장을 합쳐 한 번에 말한다.
- ⚠ **iOS 배경에서 오디오를 한 번 `.ambient`로 낮추면 `.playback`으로 다시 올릴 수 없다**(오류 560557684, 다음 구간이 통째로 무음). 그래서 값이 그대로인 억제 변경은 세션을 건드리지 않고(`guideAudioStep`), 넘기는 중에는 앞 세션의 원복을 미룬다(`endSession(speechBusy:)`가 `isHandingOff`를 함께 읽는다). 이미 `.playback`이면 배경에서 다시 적용해도 된다.
- ⚠ **도착에서 다음 스트림이 설 때까지 위치 스트림을 놓지 않는다**(인계 보유, `beginHandoffHold`). 「앱을 사용하는 동안」 권한은 배경에서 스트림을 새로 열지 못해, 한 번 꺼지면 화면을 끈 사용자의 다음 구간이 말없이 시작되지 않는다. 그래서 `transitArrived()`는 승차 스트림을 끄는 판정보다 먼저 부른다. 푸는 때는 `guideHoldRelease`가 가르고 상한은 30초다(안쪽 대기의 합보다 길어야 한다: 도착 문장 8초와 승차 대기 문장 11초를 더하면 20초 상한에 2초 남짓 남았다, 한소네 7 실측 18.2초). 보유 중의 저전력 fix는 다음 구간의 출발점으로 쓰지 않는다. 배경에서 새로 선 세션은 배경 전환 신호를 받지 못했으므로 「배경에 다녀왔다」는 표식을 시작할 때 지금 상태로 적는다(`wasBackgrounded = !isForeground`): 꺼 두면 돌아와도 즉폴과 복귀 낭독이 돌지 않는다. 안드로이드에서 배경에 저절로 서는 도보는 알림·신체 활동 권한을 묻지 않고 지금 허용값만 읽는다(`WalkGuideModel.handingOff`): 권한 창은 최대 60초를 기다리는데 보유는 30초에 풀려 서비스가 내려간다.
- **다시 길찾기(E78)는 한 번이라도 탄 뒤의 대기 화면에도 선다**(`guideRecoveryOffered`, 근거는 문맥이 기억한 `lastRide`). 대기 중의 출발점은 마지막으로 탄 구간의 수단과 역 목록이다. 구간 번호로 가르면 보기로 건너뛴 사용자를 탄 것으로 센다. 하차 역을 지정한 복합 경로는 어디까지인지 먼저 묻고, 최종 목적지까지면 새 경로를 받은 뒤에 복합 경로를 푼다. 누르는 순간 자동 넘김 예약을 거두므로, 결과 줄 없이 끝나면 도착 화면에서 다시 건다(`resumeAfterRecovery`): 걸지 않으면 저절로 넘어가던 화면이 말없이 멈춘다.

### 안내 세션은 앱 수명이고 시트를 내리는 제스처는 최소화다

**안내 세션은 앱 수명이고 시트를 내리는 제스처는 최소화다**(2026-08-22 N1, spec `2026-08-22-guide-session-minimize-design.md`): `GuideSession.shared`가 `BeaconModel`·`TransitGuideModel`·`OutingModel`을 소유하고, 루트 `GildongmuApp`이 `.sheet(item: presentedScreen)` **하나**와 띄우고, 띠바(`GuideBandView`)는 각 탭 콘텐츠가 든다(배치 계약은 위 K1 항목). 길찾기 탭은 모델을 빌려 쓸 뿐이라 `onDisappear`에서 `teardown()`을 부르지 않는다(부르면 탭 전환이 곧 세션 종료 — 원증상). **시작은 전부 `GuideSession.startBeacon/startTransit/startOuting/startJourney`(정밀 위치 재시작은 `restartBeacon`, 환승 도보 내부 인계는 `transitTransferWalk`, 고른 구간의 시작은 `startSegment`)를 지난다**(거부 게이트 + 다른 모델 잔여 화면 소거) — 길찾기 탭의 추적 중 버튼은 `beacon.stopByUser()`이고(2.0에서 간략 단독 시작을 지워 iOS의 `beacon.toggle(` 호출은 0건) `guidance-gate-drift.test.ts`가 진입점 형태(목록은 가드의 `ENTRY_CALL`이 정본)의 호출 수를 센다. `GuideSessionCoordinator.claim`은 점유 중 **nil(거부)**이지 종전처럼 기존 세션을 멈추지 않는다. ⚠ **dismiss 콜백은 모델 상태로 뜻을 정하지 않는다** — `.sheet` set(nil)은 무조건 `isMinimized = true`이고, 도착·중지 종료 화면의 소거는 그 화면 "닫기" 버튼의 명시 `clearArrival()`뿐이다(⚠ 2026-09-11 E34로 **인계 제안 화면이 삭제**돼 `clearWalkHandoff()`를 부르는 버튼은 없다 — 지금 그 함수를 부르는 자리는 뷰가 아니라 `GuideSession`(파일은 `GuideSessionCoordinator.swift` — ⚠ `GuideSessionCoordinator`는 Kit의 **다른 타입**이다)의 시작·재시작 진입점(`beginBeacon`·`startOuting`·`startJourney`·`restartBeacon`)과 `acceptWalkHandoff`·`endForSegment`(E97 구간 넘김)이고, 아래 §"확정 도착·비관측 riding은 폴 주기 0이고…" 절이 정본이다)(`dismiss()`로 되돌리면 스와이프가 도착 직후 완료될 때 방금 생긴 도착 화면을 지우는 경합이 돌아온다). 루트 시트가 길찾기 폼에 닿는 길은 `GuideFormSyncStore.post/take`(탭이 안 보일 때 쌓인 값은 탭 `.task`가 소비). 폼 도착지 변경은 세션을 멈추지 않는다(조회 허용). 장소 상세가 대중교통 목적지 변경을 준비해도 **시트를 자동으로 올리지 않는다**(장소 상세가 이미 시트인 경로에서 루트 presentation이 조용히 거부된다) — 띠바가 "경로 선택 대기"를 보여 준다. 띠바는 live region이 아니고 거리는 10m 양자화(`bandDistanceMeters`), 낭독은 `spokenDistanceUnits`.

### 근사 잠금은 두 갈래다 — 지방버스만 관측하고, 그 밖은 비관측이다

**근사 잠금은 두 갈래다**(2026-09-11 A34 ②+①, spec `2026-09-11-transit-reboard-and-handoff-design.md` §4.2): `isApproxTransitLock`(식별자 없음) 안에서 `transitLockIsUnobserved` = 근사 ∧ `mode != tagoBus`. 지방버스는 설계상 근사가 유일한 추적이라 종전 근사 분기(방향 일치 ∧ 잔여 최소, `approxVehicleChanged`, 근사 주석)를 그대로 소비하고, 지하철·서울버스의 근사("열차 정보 없이 계속"·서울버스 [이미 탔어요])는 **비관측**이다 — `transitPollIntervalMs`가 0을 내고 `handlePoll`이 매칭·미등장 판정을 지나지 않아 `trackingStarted`·`countdown`·`approxVehicleChanged`·`signalLost`·`neverSeen`이 구조적으로 나지 않는다(표시만 가리면 톤 계층이 잔여 앵커로 소리를 낸다 — 1선은 구조). 어림값(하차역 코앞 열차를 내 열차로 잡던 잔여 최소)은 그래서 폐지됐고, 출구는 「다음 구간 보기」의 안내 시작(A93, 종전 `advance` 상시) + 탑승 변경 + 안내 종료. **상태 문장 선택기 `signalStatusText(_:phase:isTrain:unobserved:)`(웹 `signalText`)의 두 Bool은 기본값이 없다** — 상시 표시와 백그라운드 복귀 통지(A93 전에는 조망 침묵 행까지 셋)가 컴파일로 강제되지 않으면 어느 하나가 "하차역에 가까워지면 열차 위치가 표시됩니다"(A33)를 폴을 하지 않는 상태에서 거짓으로 낸다(설계 리뷰 M1). 비관측 riding 상태줄 = 문맥 + `stateRidingUnobserved(Bus)` + 급행 선언 문장 — 잔여·프레임·신선도·근사 주석은 내지 않고(신선도는 폴이 없어 정보가 아니다, 근사 주석의 판별자는 국면이 아니라 `leg.trackMode == .tagoBus`), 계측 `ridePoll`도 0건이다(의도된 상실). ⚠ `transitFindLockedItem`의 급행 우선 분기는 은퇴했다 — 유일한 소비자가 지하철 근사 잠금이었다. 급행 확인 프롬프트에 남는 가치는 통과 급행 잠금 거절(`transitDeclaredExpressVerdict == .skips`)과 `lock.express` 상시 문장이며, 프롬프트는 [열차 정보 없이 계속] 앞에만 선다(목록 경로는 후보 행의 `unreachable(expressSkipsAlight)`가 하차역 기준으로 이미 막는다). **[이미 탔어요] 흐름**(지하철만 — 역 이름 조회가 성립하는 수단): `aboardStep` pickStation(전용 질문 `aboardStationPrompt` "지금 어느 역을 지나고 계신가요?" — L3의 "지금 어느 역에 계신가요?"와 다른 질문이다, 목록이 성립하는 조건이 "내 열차가 그 역에 접근·정차·출발 중"이므로) → pickVehicle(스냅숏·3분 버퍼 소거, `transitAboardCandidates`로 arvlCd 0~5만 — 99는 사용자가 타고 있을 수 없다. 이 필터가 N3의 승차 정류소 도착 관측과 같은 급의 증거라 `boardAboard` 선언 식별 잠금이 확정 도착 권한을 갖는다; 실승차에서 조기 도착 선언이 보이면 `certain: false` 갈래로) → 후보 선택 `boardAboard(lock)`(waiting → riding declared, boarding을 지나지 않는다 — `vehicleSelected` 문장이 이미 탄 사용자에게 거짓이고 boarding 국면의 착지가 예약되기 때문(N3 ① 2026-09-11 이후 그 착지 대상은 `.confirmBoarded`가 아니라 `.status`다 — 근거의 이 절반은 대상 이름만 바뀌었고 여전히 유효하다). `selectedDescription`을 함께 세워 `boarded` 통지·riding 상태줄에 "선택한 차량"을 붙인다) / 0건이면 [열차 정보 없이 계속] → 비관측 잠금. `aboardStep`은 대기 국면 전용이라 국면이 waiting을 벗어나면 `dispatch`가 소거하고(`reboardPickerActive`와 같은 규칙), 단계 변화는 급행 프롬프트도 접는다. **하차역 선언 `declareArrived`**(A37 ②): waiting·riding에서 arrived(certain)로, `phaseGen`을 올려 선언 전에 나간 폴을 폐기, `lock` 유지(급행 문장 근거), `handleChangeBoarding`은 확정 도착에서 no-op(허용하면 previousPhase = riding으로 복귀해 막다른 길이 되살아난다). 통지는 관측 도착과 같은 지연 창구(도착 종 2.25초 뒤 — 즉시 창구는 문장 앞머리를 자른다). arrived 국면 상태 문장은 신호와 무관하게 `stateArrived` 하나.

### 확정 도착·비관측 riding은 폴 주기 0이고 즉폴도 예외가 아니다

**확정 도착·비관측 riding은 폴 주기 0이고 즉폴도 예외가 아니다**(2026-09-11, spec §4.1·§4.3): `transitPollIntervalMs`는 `arrived ∧ arrivedCertain`(관측·선언 공통 — 확정 도착 뒤의 폴은 `backOnTrack` 대상이 아니라 상태를 바꿀 수 없다)과 riding ∧ 비관측 잠금에서 0이다. ⚠ 종전 `restartPollLoop(immediate: true)`의 조기 반환은 `!immediate`에만 걸려 주기가 0이어도 폴 한 번은 나갔고(백그라운드 복귀도 같다), 그 폴이 새 세대로 커밋되어 선언 도착 화면에 "남은 정거장 3개"가 되살아났다(설계 리뷰 B1) — 게이트는 `interval <= 0`이면 `immediate`와 무관하게 반환하고, 웹은 `pollOnce` 머리에서 `pollIntervalMs(s) <= 0`을 본다. **말미 도보 인계**: 마지막 승차에서 도착하면 버튼 없이 자동 넘김(E97)이 `startSegment`로 도보를 연다. `GuideSession.acceptWalkHandoff`(transit 종료 → 600ms → `startBeacon`)는 하차 출구 인계(E84)를 싣는 이 갈래와 복구 화면의 「목적지까지 걸어가기」가 쓰고, `pendingWalkHandoff`는 같은 턴에 소비되는 한 턴 수명 신호다. 도착 통지는 `arrivalTitle`/`arrivalTitleGuess` 한 문장과 확정 도착의 출구뿐이다. 웹 `DistanceBeacon autoStart`(패널이 함께 열리고, 트리거는 시작 뒤 "중지", 시작은 커밋 뒤 effect — region이 내용과 함께 삽입되면 첫 통지가 무발화된다).

### 승차 전 도보(prewalk)는 대중교통 세션이 아니라 그 앞의 도보 세션이고, 종료 화면을 남기지 않는다

**승차 전 도보(prewalk)는 대중교통 세션이 아니라 그 앞의 도보 세션이고, 종료 화면을 남기지 않는다**(2026-08-30 A25, spec `2026-08-30-transit-prewalk-handoff-design.md`): `GuideSession.startTransit`이 `transitPrewalkTarget`(Kit ↔ 웹 미러, 공유 fixture `prewalk` 키)이 있으면 `BeaconModel`을 `markPrewalk` 상태로 먼저 돌리고, `onSessionEnd(reason)`로 `startAfterPrewalk(prewalkCompleted:)`를 잇는다(600ms, §14.2 동형). ⚠ **종료 화면 분기(확정·추정·`stopLeavingSummary`)는 `stop()` 뒤에 도는데 `stop()`이 `prewalkTarget`을 지우므로 `stop()` 앞에서 지역 변수로 캡처한다** — 빠뜨리면 `arrivalDest`가 되살아나 `screen`의 비콘 우선순위가 대중교통 시트를 영구 은폐한다. ⚠ **콜백 발화점은 `stop()` 말미(다음 MainActor 턴)와 `begin()` Task 말미(`.startFailed`) 둘뿐**이다 — 종료 경로가 7곳이라 경로마다 부르면 하나를 빠뜨린 경로가 조용히 연결을 끊는다. 사유는 `pendingEndReason` 대입(`stop()` 직전)이고 `stop()`·`begin()`이 `.ended`로 되돌린다. ⚠ prewalk 세션엔 잊힌 세션 안전망(`maybeEndIdleSession`)이 걸리지 않는다 — fix 두절 5분은 대개 지하 진입이고 그때 끝내면 「다음 구간 보기」에서 승차 구간을 시작할 화면까지 사라진다. 도보 중에 목적지를 바꾸면 연결을 끊고 보통 도보가 된다(`tripDestinationChanged`, E97). 도보 중 사용자 중지는 전체 종료, 권한 상실은 A25면 전체 종료이고 환승 도보면 그 구간 대기로 재개(사유 `locationLost`, `GuideSessionCoordinator.endPrewalk`가 도착과 같은 재진입, E73 D14), 시작 실패는 `prewalkCompleted: false`로 대기 국면(도보 문맥 유지 — 아직 걷지 않았다). 그 다리 문장(「도보 안내를 시작할 수 없어 승차 대기로 바로 넘어갑니다」)은 도보 모델 `fail()`이 원인 뒤에 붙여 한 `.high` 통지로 내고(틀 `ios.beacon.prewalkUnavailableWith`, 대중교통 창구 금지 — 같은 턴에 게시돼 원인 문장을 끊었다, A67), 대중교통 시작은 그 통지 끝(`announcementsSettled`, 상한 8초, VoiceOver 켬일 때만)을 기다린다(E70 판정 27 여정 접근 도보와 같은 장부·상한). 길찾기 탭 [정확한 위치 허용]은 `GuideSession.restartBeacon`(모델 재시작의 유일한 호출자)을 지나고, 비콘의 직전 시작이 승차 전 도보였으면 그 연결(`prewalkRestart`: 표식·종료 훅·시작 문장, `launchPrewalk` 한 곳)을 다시 건 뒤 모델이 든 인자로 걷는다(A68 — 대중교통 시작 본문을 다시 돌리면 도중에 바꾼 목적지·경유지가 처음 값으로 되돌아간다). ⚠ `prewalkRestart`는 비콘 `lastStartRequest`와 짝이라 그 실패 줄과 **함께** 거둔다(`retirePrewalkRestart` 한 곳: 컨텍스트 + `BeaconModel.clearFailure`) — 무관한 안내의 시작(승차 전 도보가 아닌 비콘·대중교통·나들이·여정)과 대중교통이 그 계획을 지나간 때(`GuideSession.transitPassedPrewalk`: `dispatch`의 탔다 전이 = riding·arrived·done 국면 ∨ 다음 leg, 그리고 `changeRoute` 커밋)에 거둔다(A68 판정 2: 탄 뒤 누르면 지나온 승차역부터, 경로·목적지를 바꾼 뒤 누르면 옛 경로로 걷는다). ⚠ 탔다를 riding 진입만으로 재면 riding을 거치지 않고 탄 길(대기에서 하차역 선언 → arrived, 추적 불가 구간에서 다음 구간의 「이 구간 안내 시작」)을 놓친다. 거두기는 되돌리지 않는다(오승격 뒤 [탑승 변경]으로 대기에 돌아가도 버튼은 다시 서지 않는다 — 판정 글자 "알아차리는 순간"). 여정(E70)은 컨텍스트를 세우지 않아 거두기 밖이다. 컨텍스트만 지우면 남은 줄의 재시작이 연결 없는 도보가 되고, 연결의 종료(`cancelPrewalk`·`endPrewalk`)에서 거두면 타기 전에 끝낸 대중교통을 버튼이 다시 잇지 못한다. 여정 안의 승차 전 도보는 세우지 않는다. 웹은 `TransitGuidePanel`의 도보 상태 + `DistanceBeacon.onSessionEnd`가 같은 정책이다. **환승 도보(E73, 2026-10-19 iOS, 2026-11-21 안드로이드, 2026-12-29 웹)도 같은 연결이다**: `TransitGuideModel.completeOrAdvance`가 리듀서를 미리 돌려 `legAdvanced(k, final: false)`이고 Kit `transitTransferWalkTarget`(그 구간 A25 조건 + 앞 구간 하차 ↔ 승차 직선 `JourneyTuning.accessWalkMinMeters` 이상, 하차 좌표 결손이면 거리 검사 생략)이 대상을 주면 전진을 커밋하지 않고 `GuideSession.transitTransferWalk`로 넘긴다(커밋하면 즉시 창구의 「도보 N분 이동 후」가 나간다). 넘기기 전에 `transitPassedPrewalk()`(전진이 `dispatch`를 지나지 않아 A68 탔다 전이가 없다). 소유자는 `stopForTransferWalk`(정지음 없음, 여정 훅 셋 보존) → `prewalkTask` 600ms → `isActive` 재확인(컨텍스트 없는 `restartBeacon`은 `cancelPrewalk`를 지나지 않는다, 여정이면 실패 시트) → `launchPrewalk`. `PrewalkContext`는 안내용 경로 전체와 `startLeg`를 들고, `endPrewalk`가 `startAfterPrewalk(guideRoute:startLeg:)`로 `initTransitGuide(route:startingAt:)` 대기 국면부터 연다(걸었으면 `withoutWalkBefore`, 시작 통지는 그 구간 대기 문맥만). ⚠ A68 탔다 술어는 `legIndex > sessionStartLeg`이고 `changeRoute`가 0으로 되돌린다 — `> 0`이면 재개 세션이 시작부터 "탔다"다. ⚠ `markPrewalk(target:transfer:)`는 기본값 없음([안내 종료] 꼬리 「대중교통 안내도 종료했습니다」 `ios.beacon.transferWalkCancelledWith` ↔ A25 「시작하지 않았습니다」, 위치 상실 꼬리 `ios.beacon.transferWalkLostWith`), 시작 문장은 환승일 때만 `.high`(`announceExternal(_:highPriority:speechClass:)`, 시트가 내려가 커서가 옮겨 간 자리). `transit.start`·`useTransitGuide.start` 시그니처는 불변이라 prewalk가 없는 경로는 새 분기를 지나지 않는다. ⚠ **prewalk 도보 세션의 `destinationLabel`은 표시 전용이라 대중교통 문구와 같은 언어의 같은 이름을 넘긴다**(iOS는 `transitPrewalkLabel`이 Kit 정규화기까지 봉해 준다) — `GuideText.periodicWalk`·`progress`·`finalApproachEnter`로만 가고 조인하는 소비자가 0이다. 한쪽만 영문화하면 en 세션 한 흐름이 `Walk to Cheonho` → `천호까지 200m` → `Arrived at Cheonho`로 들리고, 화면을 못 보는 사용자에겐 두 이름이 같은 곳이라는 근거가 없다(2026-09-01 a11y 감사 검출 — **부분 적용이 무적용보다 나쁜 자리**다).

한 번 탄 뒤 거두는 실패 줄은 승차 전 도보가 남긴 셋 전부(정확한 위치·위치 권한·약한 신호)다(A68).

### 하차 출구 인계(E84)의 「출구 대기」는 도보 시작 조회 대기 창의 연장이고, 창을 닫는 축은 시계가 아니라 fix 증거(Kit `exitHoldStep`)와 사용자 선언이다

지하철 말미 도보 인계가 출구 번호를 실어 오면(`TransitWalkHandoff.exitAlight` → `acceptWalkHandoff` → `StartRequest.exitLead`) 도보 세션은 시작 경로 조회 대기 창(`awaitingRoute`)을 「출구 대기」로 연다. 창 안에서는 `handle(fix:)`가 조기 반환하므로 리듀서·톤·주기 통지가 fix를 보지 못한다. 막을 통지 목록을 따로 관리하지 않는 것이 이 구조의 값이다. 설계 정본은 spec `2026-11-14-transit-exit-carryover-design.md`.

- **출구의 입구는 하나다.** `acceptWalkHandoff`가 `transit.stop()` 앞에서 인계 값(`pendingWalkHandoff`)만 읽는다. 경로에서 직접 읽으면 잘못 내림 복구(E78)의 「걸어가기」(인계 값 없이 같은 함수에 들어온다)가 계획한 역의 출구를 다른 역에서 말한다. 환승 도보·승차 전 도보·여정·자동차 인계는 `exitLead: nil`이다.
- **창 안 fix는 Kit `exitHoldStep` 하나만 지난다**(`ExitHold.swift`, 공유 fixture `exit-hold-cases.json`). 순서가 계약이다: 보관 불가 → 대기 / 첫 보관 가능 fix가 하차역에서 600m + 정확도 밖 → 버림(다른 역에서 내렸다) / 수용(30m·10초, `routeOriginStep`) → 조회 / 240초를 넘겼고 보관 가능 fix가 15초 이상 이어졌다(`exitHoldStorableRunStart`) → 최근 15초의 최선값으로 조회 / 그 밖 → 대기. ⚠ 연속 구간 조건을 빼지 말 것: 오래 걸어 나온 사람의 첫 보관 가능 fix(대개 가장 나쁜 fix)로 조회한다. ⚠ 상한의 후보를 창 전체 최선값으로 넓히지 말 것: 몇 분 전 승강장 좌표가 뽑힌다. ⚠ fix가 한 건도 없으면 상한은 걸리지 않는다(아직 지하다).
- **창이 열리면 종전 15초 시계(`startFixWaitWatch`)를 걸지 않는다.** 그 함수는 반대로 `closeExitHold`를 먼저 부른다: 종전 대기 시계를 거는 모든 자리(목적지 전환·경유지·재획득·「출구로 나왔어요」·다른 역 판정)가 호출 전수로 창을 닫는다. 창 상태를 직접 지우는 자리는 `closeExitHold`와 `stop()` 둘뿐이다.
- **창이 닫히는 첫 순간 저장된 시작 요청에서도 출구를 내린다**(`syncStartRequestWithSession`이 열려 있는 창의 값만 승계). 역 밖에서 안내를 받은 세션을 다시 시작했을 때 출구 문장이 다시 나오면 거짓이다. 창이 풀리기 전에 끝난 세션(권한·정밀 위치 실패)의 재시작만 창을 다시 연다.
- **잊힌 세션 안전망**: 창 동안 fix 두절 임계는 `GuideTuning.sessionIdleNoFixExitHoldSeconds`(900초)이고, 무이동 축은 관측이 끊긴 동안(마지막 fix 뒤 30초 초과) 세지 않는다. 판정 조립은 Kit `exitHoldAwareSessionIdleStep` 한 자리다(출구 인계가 없는 세션은 종전 식과 값이 같다). ⚠ 둘은 한 쌍이다: fix가 0건이면 진행 기록도 없어, 두절 임계만 늘리면 무이동 축이 300초에 세션을 끝낸다. ⚠ **시계의 하한(`ExitHoldIdleFloors`)을 지우지 말 것**: 세션 첫 fix는 진행으로 치지 않으므로(앵커만 세운다) 긴 두절 뒤 첫 fix 직후 무이동 300초가 성립하고, 창이 닫히면 두절 임계가 300초로 돌아와 창 안에서 흐른 시간이 곧바로 넘는다. 그래서 관측 공백(30초 초과) 뒤 앵커에서 벗어난 fix(세션 첫 fix이거나 25m 이상)가 무이동 시계와 진행 앵커를(`exitHoldIdleFloorsAfterFix`. ⚠ 같은 자리 fix로는 세우지 않는다: 31초 간격의 제자리 fix가 세션을 영영 붙잡는다. 호출은 `lastFixAt = now`보다 앞), `closeExitHold`가 두 시계를(`exitHoldIdleFloorsAfterClose`) 그 시각으로 다시 세운다. 「뺄셈」으로 되돌리지 말 것: fix 한 건이 두절 시간 전부를 무이동으로 계상한다. 순서 있는 시나리오 fixture `idleScenarios`가 잠근다.
- **출구 문장**: 시작 직후 단독 통지(`guide.exitLeadStart`, 소리 강등 고지가 있으면 한 통지로 합친다). fix로 창이 풀려 나가는 첫 시작류 통지는 `exitLeadPrefixNeeded`(단독 통지가 버려졌거나 게시 4초 미만)가 참이면 `withExitLead`로 접두를 다시 싣는다. 판정을 `announcementsSettled`에 걸지 말 것. 버튼·다른 역·목적지 전환으로 닫힌 창은 접두가 없다.
- **시트**: 출구 줄은 시트가 `statusRowText`(`model.exitHoldLine ?? statusText`)로 유도한다. 모델의 `statusText`에 쓰지 않는다. 행 렌더와 `rowExists(.status)`가 같은 값을 읽고, 창 동안 `requestInfoLanding`은 조회를 기다리지 않는다.
- **계측**(숫자만, 좌표 금지): `exitHold start`, `exitHoldRelease reason= elapsed= acc=`, 창 안 fix마다 `routeOriginWait acc= age= speed= speedAcc= holdT= station=`. 상수 240초·15초·600m·4초·900초·30초는 실승차 전까지 잠정이다(BACKLOG §2 E84).
- **웹은 출구 대기가 없다**(BACKLOG §4 B19): `useRouteGuide`의 `exitLead` 옵션이 그 마운트의 첫 시작류 통지 앞에 출구 문장을 한 번 싣는 것이 전부다.

### 잘못 내림 복구(E78 「여기서 다시 길찾기」)는 같은 세션의 경로 교체이고, 슬롯(`pendingRecovery`)이 있는 동안 옛 세션은 조용하다

(2026-11-07 E78, iOS 정식판, spec `2026-11-07-e78-wrong-stop-recovery-design.md` §8이 §3·§5보다 우선.) 버튼은 Kit `guideRecoveryOffered`(한 번이라도 탄 뒤의 대중교통 국면 전부와 복합 경로 안, 추적 불가 구간은 타기 전 대기에서도: 리듀서가 대기에 고정된다)가 세우고, 출발점은 `transitRecoveryOrigin`이 수단으로 가른다(버스 = `currentCoordinate(force: true)`, 지하철 = 이번 구간 역 + 「목록에 없는 역 찾기」 검색, 앱은 출발점을 추정하지 않는다). 조회는 누름당 `fetchTransitCandidates` 한 번이고 바꿀 경로는 `transitRecoveryRoute`(추천 → 대안 순으로 **모든 탑승 구간이 `trackMode != nil`인** 첫 경로)다 — 조회 0건(`noRoute`)과 안내 가능 0(`noGuidable`)은 다른 문장이고 둘 다 「목적지까지 걸어가기」(`acceptWalkHandoff`)를 둔다.

- **슬롯이 있는 동안 옛 세션은 말하지도 보지도 않는다**: `restartPollLoop`가 즉폴까지 반환하고, `ingestKeepAliveFix`는 버스 하차 위치 판정(`transitBusAlightNoticeStep`)째 건너뛴다 — 말만 막으면 장부가 `announced`로 서서 복구를 취소한 뒤에도 그 정류장 「도착. 내리세요.」가 영영 나오지 않는다. 진입 때 `quietForRecovery()`가 폴·지연 슬롯·기기 음성 칸·`missedAnnouncement`·`droppedWhileSuppressed`·`neverSeenPending`을 비우고, 복귀 낭독(`returnStatusText`)은 복구 상태만 말한다.
- **슬롯을 비우는 자리마다 폴을 다시 세운다**(`finishRecovery`·`cancelRecovery`·가드 탈락·`dispatch`의 사용자 입력). 재개는 주기 0·유휴 게이트를 그대로 지난다. 사용자 조작·경쟁 커밋(`beginReboard`·`beginAboard`·`pickAnotherAboardStation`·`refreshWaiting`·`prepareDestinationChange`·`prepareAltRoutes`·`changeRoute`·`stop`)은 `invalidateRecovery()`를 **먼저** 부른다 — 늦게 도착한 복구 응답이 사용자가 방금 고른 것을 덮지 않게.
- **커밋 가드는 토큰 ∧ 추적 중 ∧ 경로 세대(`routeGen`)다.** 국면 세대·구간 번호로는 버리지 않는다(누름 자체가 옛 세션의 위치 판단이 틀렸다는 선언). `routeGen`은 세션 시작·경로 교체 두 자리에서만 오른다.
- **새 경로가 걸어가야 하는 곳에서 시작하면 대중교통보다 도보가 먼저 세션을 갖는다**: `transitTransferWalk(legIndex: 0, lead: 「경로를 바꿨습니다.」)` — 대기 착지·시작 통지를 먼저 내지 않는다. 앞 문장은 도보 시작 문장과 **한 게시**다(latest-wins 창구에서 두 번 게시하면 앞 문장이 진다). 이 연결은 이미 돌던 세션의 연장이라 `isTransfer = true`(정지 꼬리 「대중교통 안내도 종료했습니다」, 위치 상실 뒤 그 구간 대기로 재개, 시작 문장 `.high`) — 새 경로 0번 구간이라 종전 `startLeg > 0` 계산으로는 A25로 오판한다.
- 세 플랫폼에 있다(안드로이드 2026-11-21 M5, 웹 2026-12-29 E97).

### 실시간 안내 판정 계층은 전부 순수 함수이고 웹·Kit·안드로이드 `:kit` 미러다

**실시간 안내 판정 계층은 전부 순수 함수이고 웹·Kit·안드로이드 `:kit` 미러다**(`toneLayerStep`·`motionStep`·`trendStep`, 공유 fixture가 동조 강제 — 오디오 세션 `guideAudioStep`은 Kit 전용). 톤은 **배타적 계층 순서**(신뢰 불가 → 우선 톤 → 이벤트 소유 → 추세 축)로 하나만 나고, 정지 판정은 **도플러 3-state**이며, fix 부재는 **타이머 워치독**이 잡는다(fix 경로에만 걸면 권한 철회 시 영구 침묵). 오디오 카테고리 승격은 `didPromote`일 때만 원복한다(세션이 프로세스 전역 자원이라 무조건 원복하면 다른 소비자를 깬다). **상세 계약은 [§실시간 길 안내](#실시간-길-안내-톤정지-판정오디오-세션)** — 이 코드를 수정하기 전에 읽는다.

---

## 통합 카탈로그 행 상세

`CLAUDE.md`·`.claude/rules/*.md`가 요지만 남기고 여기로 옮긴 상세 계약이다(2026-09-02 문서 축소). 각 절 제목은 그 파일들의 해당 항목 제목과 같다.

### 역지오코딩(현위치 주소)

"현재 위치" 라벨 병기용 경량 라우트. **도로명 보장 3단 체인**: 카카오 road → (null이면) NCP 최근접 도로명 → 지번(정직 최후 폴백). ⚠ 카카오 coord2address는 도로명 건물 미매핑 좌표(공터·블록 내부, GPS 빈발)에서 road_address null(실측 2026-07-22) — 지번 우선 회귀 금지

### 장소 검색

**정확도순+좌표 블렌딩**(`buildKakaoSearchUrl` — `x`/`y`만, `sort` 미지정, 2026-07-20 전환). ko는 両키 보유 시 `searchPlacesMergedKo` 병합(카카오 15 primary + 네이버 5 보강 뒤에 이어붙임, 좌표 4자리 dedupe, **재정렬 금지** — 네이버 전용 근처 가게가 하단에 오는 트레이드오프 수용). 거리 표기는 `searchPlaces` 진입점 `annotateDistances` 주석. 카카오 미등록 가게 보강(여의도 "백년찌개집 1971" 실측 2026-07-18). 키에 따라 kakao>naver 순으로 선택하고, 키가 없으면 throw → 502다. mock은 `PLACES_PROVIDER=mock` 명시 지정으로만 쓴다. **리뷰순(`sort=review`, 2026-08-17)은 네이버 단독이고 3금지가 걸린다**: 카카오 병합 금지(6번째부터 축이 아닌데 낭독은 경계가 안 들린다)·거리 재정렬 금지(`orderSupplementTail` 태우면 축 파괴 — 표기만)·키 부재 정확도순 폴백 금지(throw → 502). 별점·리뷰 수 **값은 없고 순서만** 있으며 5건 캡·좌표 무시(지역명은 질의에). 채팅 렌더엔 반드시 `sort`를 실어야 iOS 헤딩 "네이버 리뷰순 N곳"이 갈린다(낭독의 유일한 경계). **거리순(`sort: "distance"`, 2026-12-16 A90)은 채팅·베르길리우스의 `search_places` 전용이다**: 정확도순은 좌표를 줘도 가까운 곳을 빠뜨린다(역삼역 「호프집」: 148m 가게가 10건 밖, 194m가 최근접으로 보임). 카카오에 `sort=distance`를 싣고(좌표 있을 때만) 네이버 보강까지 합친 전체를 거리로 다시 세운다. 공개 `/api/places`의 enum과 카드 렌더 `sort`(리뷰순 전용)에는 넣지 않는다. 지명이 든 「근처」 질문은 지명을 `query`가 아니라 `place`로 받는다(A92): `resolveCoord`로 푼 좌표에서 거리순으로 찾고, 못 풀면 `placeNotFound`, 한국 밖이면 `namedPlaceCoverageGate`다(기기 위치로 대신하지 않는다). `query`에 지명을 넣고 거리순을 쓰면 그 지역 안에서 **기기 위치**에 가까운 순이 된다. 모델에게는 `resolvedPlace`와 `distanceFromPlaceMeters`를 싣는다: `distanceMeters`는 베르길리우스 지침과 `placesNearestFirst`가 지금 위치에서의 거리로 읽는다. 카드의 거리는 지금 위치(또는 앵커) 기준으로 다시 단다. 거리순이 아닌데 `place`가 오면 지명을 `query`에 옮긴다(버리면 기기 근처를 답한다). `place` 설명에서 「sort "distance"와 함께」를 빼면 Gemini가 `sort`를 빠뜨리거나 리뷰순에 `place`를 붙인다(`docs/evals/2026-12-28-a92-named-place-distance.md`). 리뷰순 실호출 게이트 `scripts/verify-naver-review-sort.mjs`(두 정렬 집합 상이 + SE04 거절 둘 다). en은 `searchPlacesMergedEn`(카카오 15 + TourAPI 영문 15)이다. TourAPI `searchKeyword2`의 `arrange=A`는 제목순이라 관련도가 없고 받는 항목 대부분이 면세 가게다(2026-12-03 실측 195건 중 129건). ⚠ **커버리지 공백 승격(`promoteCoverageGapMatches`)은 ko 전용이다**: "카카오 이름에 질의 글자가 없으면 카카오에 없는 곳"이라는 판정은 한글 카카오 이름이 영어 질의를 품을 수 없어 en에서 늘 참이 되고, 그래서 「Seoul City Hall」에 카카오 1위 서울특별시청 대신 제목에 그 글자를 품은 가게(다이소 시청광장점)가 맨 위에 섰다(E94). en은 `promoteEnglishTitleMatches`만 지난다: 가게·식당·숙소·행사가 아닌 TourAPI 항목 가운데 영어 제목(`[…]` 꼬리표·끝 한글 괄호를 뗀 것)이 질의와 같거나 질의 뒤에 한 낱말만 붙은 것을, 그 한글 괄호 이름(겹괄호는 안쪽을 뗀다)이 카카오 결과에 없을 때만 올린다(「Gyeongbokgung」 → 「Gyeongbokgung Palace」). **en 지명·별칭은 한글로 한 번 더 묻는다**(E94 e94h-place, 2026-12-03 위원장 판정 B, `place-query-ko.ts`): 카카오는 「Myeongdong」·「Gangnam」 같은 로마자 지명을 「그 지역 안의 볼거리」로 풀어(남산케이블카, 선릉과 정릉) 지명 자체를 첫째로 주지 않는다. 그래서 ①카카오 영어 결과 이름의 어절 앞부분 가운데 `romanize`가 검색어와 글자 단위로 같은 것(「명동거리」의 「명동」, `koreanFormOfRomanized`) 또는 ②손으로 적은 영어 별칭 표(`EN_ALIASES` 12줄, 「Seoul Tower」 → N서울타워, `koreanAliasOf`)로 한글을 얻으면, 같은 위치로 카카오에 한 번 더(직렬, `AbortSignal.timeout` 1.5초) 묻고 두 결과에서 분류가 여행·교통·지명·시장이고 이름이 한글 그대로, 그 이름의 역(노선 이름 한 낱말까지만: 「불국사역 (폐역)」, 「노량진역 공영주차장」은 아님), 한글 + 닫힌 장소 종류 낱말(거리·마을·공원·시장·해수욕장·산 등)인 항목을 이 순서로 맨 위에 올린다(`promoteNamedPlaces`, 영어 결과는 떨구지 않고 재질의 결과는 올린 것만 보탠다). 지명 항목(역 아님)을 올렸으면 `promoteEnglishTitleMatches`는 건너뛴다(「Bukchon」의 북촌생활사박물관). 역만 찾았으면 TourAPI 제목 승격은 그대로 돌고(「Dongnimmun Gate」가 독립문역 위), 영어 결과 첫째가 사찰·문화시설·명소이면서 그 이름을 한 어절로 품으면(「대한불교조계종 봉은사」) 순서를 바꾸지 않는다: 지금 맞던 첫 결과를 동명 역이 밀어내지 않게 하는 두 장치다. 재질의 실패·시간 초과는 영어 결과 그대로다(502도 빈 결과도 아님). 한글 결과를 통째로 앞에 두면 안 된다: 카카오는 한글 지역어(「잠실」, 「여의도」)도 볼거리로 풀어 여의도·을지로·홍대가 나빠졌다. 별칭 표는 사람이 「외국인 안내서에 흔한 영어 이름」으로 적은 것이라(AI 번역·외부 자료 복제 아님) `NOTICE.md` 대상이 아니고, 표에 없는 별칭은 고치지 못하며 장소 이름이 바뀌면 그 줄이 낡는다. 줄을 더할 때는 값으로 카카오에 물어 위 조건의 항목이 나오는지 확인한다(별칭 값과 이름이 정확히 같으면 빌딩 분류도 받는다: 롯데월드타워. 음식점은 받지 않는다. 「청와대」는 카카오에 그곳 자체가 없어(사랑채·입구·주차장·같은 이름 고깃집뿐) 넣지 않았고, 「COEX Aquarium」·「Dongdaemun Market」은 표 없이도 첫 결과가 맞아 넣지 않았다). ⚠ 상한 신호는 Next fetch 캐시 락 앞에는 닿지 않는다: 같은 인스턴스에서 같은 URL을 신호 없이 부른 호출이 느리면 그만큼 기다린다(드묾). 남은 오답(「Gangnam」 → 서울 선릉과 정릉, 「Namsan」 → 남산도서관(한글 형태를 못 찾음), 「Jeju」 → 올레길, 부산 좌표의 「Seongsu」 → 성수산, 부산 좌표의 「Olive Young Myeongdong」 → 근처 지점)은 판정에서 받아들였다. 측정은 원천 응답을 저장해 `searchPlaces`를 재생하는 방식이었고 재생이 배포 결과 52건과 id 순서까지 같았다(측정 보고는 저장소 밖). 채팅의 지명 해석(`resolveCoord` 등)은 같은 `searchPlaces`의 첫 결과다. ⚠ 과거 명소 전용 라우트(`/api/places/attractions`)·kakao-attractions provider는 폐지 — 카카오 관광명소 판별이 필요하면 `category_name.startsWith("여행 > 관광,명소")`(AT4 group code 아님, 부속 명소는 빈 문자열)

### 목적지 출입구 승격

넓은 부지(학교·단지)는 검색 좌표가 본관이고 도보 경로는 정문에서 끝나 그 차이가 도착 판정을 영영 막는다(실측 58.8m → 승격 후 4.5m). 질의는 **`"{목적지명} 출입구"`**(이름 단독은 불안정 — `고덕그라시움`은 게이트 6개, 실제 POI명 `고덕그라시움아파트`는 0개), 판정은 **카테고리 `교통,수송 > 입출구` + 이름 잔여 토큰** 2중(잔여에 시설명이 남으면 부속시설이라 탈락 — `올림픽공원 SK…경기장 게이트1-3`·`서울아산병원 동관 후문`). ⚠ **잔여가 비면 후보가 아니다** — 이 규칙이 승격을 멱등으로 만든다(승격본 재조회가 자기를 다시 승격하지 않는다). ⚠ 지하철 출구는 `지하철출구`로 **다른 카테고리**라 오탐하지 않는다. ⚠ **출입구를 찾았다고 무조건 승격하지 않는다**(이득 게이트: 부지 부근 출발 200m·승격 폭 300m — 단지 안에서 출발하면 나갔다 돌아오는 경로가 되고, 부지가 크면 게이트 도착을 "목적지 도착"이라 부르는 것이 거짓이 된다). ⚠ **승격본은 좌표 층의 이름이고 입력 필드·최근 경로·URL은 원명을 유지한다** — 그 비대칭이 의도다. 종전의 승격 고지 문장("출입구를 찾아 …까지 안내합니다")은 행동을 바꾸지 않아 2026-08-18 위원장 판정으로 폐기했다(결과 이름 자체가 유일한 표시, 재도입 금지). spec `2026-08-16-destination-entrance-promotion-design.md`

**건물 주출입구 후보(E18, 2026-12-09, 서버 스위치 `NAVI_ENTRANCES=1`)**: 행안부 내비게이션용DB 건물정보의 주출입구를 카카오 후보와 한 목록에 넣어 출발지 최근접으로 고른다(동률은 카카오 정문 → 자료 → 그 밖). ⚠ **승격 폭 안에 카카오 정문이 있으면 자료 후보는 뺀다**(2026-12-12 위원장 판정, 실측 `docs/research/RESEARCH-2026-12-12-e18-apartment-entrance.md`: 아파트에서 정문과 대조된 13곳 중 8곳은 8m 안에서 겹치고 2곳은 50~70m 어긋났다). 카카오 정문 제보가 자료를 바로잡는 통로이고, 후문·측문은 자료를 빼지 않는다. 서버가 목적지 좌표를 카카오 coord2address + coord2regioncode로 `도로명|지하|본번|부번`과 시군구(법정동 코드 앞 5자리)로 바꾸고(`coordToRoadKey`), Vercel Blob 비공개 저장소(`icn1`, `navi-buildings/v2/<시군구>.json`)의 조각을 원본 직접 읽기로 받아 인스턴스 메모리에 8개까지 둔다(`navi-buildings.ts`). ⚠ **출입구 점은 건물이 아니라 주소 단위다**(같은 주소 행은 같은 점) — 그래서 목적지 이름이 자료 건물 이름과 같거나 이름 없는 단독 건물 주소일 때만 쓰고, 아파트 동·몰 안 가게·역은 쓰지 않으며(쓰면 100m 넘게 떨어진 공용 점에서 도착이 난다), 같은 주소 행이 10을 넘으면 쓰지 않는다. 이름은 `{목적지} 주출입구`, 응답에 additive `source: "kakao" | "address"`. 자료 쪽은 1.5초 상한이고 어떤 실패도 카카오 후보만으로 판정한다(502는 카카오 실패에만). ⚠ **보안각서(가항 좌표 표시·나항 국외 반출)**: 자료와 조각은 저장소·빌드·fixture·로그에 넣지 않는다. 전처리 `scripts/build-navi-buildings.py`·업로드 `scripts/upload-navi-buildings.mjs`는 맥 로컬 전용이고 git 작업 트리 안 경로를 거부한다. 실호출 게이트 `scripts/verify-navi-entrances.mjs`(좌표 없이 이름·출처·거리·응답 시간). spec `2026-12-09-e18-building-entrance-design.md`

### 서울 지하철역 시설

도시철도 보완, `stnNm` 포함필터→정확매칭 제외, `totalCount>300` throw. **보강 그룹 2종**(2026-07-22): 음성유도기 정적 seed(공공데이터포털 15100171 CSV cp949, 반기 갱신, `build-voice-guides.py`, 1~8호선 역명 216개. 원본이 잘라 적은 역명 셋은 스크립트 `ALIASES`가 고치고, 역 seed와 짝이 없는 키는 `voice-guides.test.ts`가 잡는다)+엘리베이터 위치 폴백(OA-21212 `tbTraficElvtr`, **wksn 엘베 부재 시만** — 9호선·우이신설 커버, 최근접 seed 좌표 기준 방위·거리 ko 합성). 보강 실패는 `supplementFailed`로 표기(groups 전멸 시에도 보존 — 실패 은폐 금지)

### 역 첫차·막차 (전국)

⚠ depTime HHMMSS·**00시대 심야열차가 배열 앞**(첫차·막차는 03:00 경계 +24h 서비스데이 보정, 요일 타입도 KST-3h 기준)·당역종착(`endSubwayStationId==자기`) 제외·keyword는 포함검색이라 정확매칭 코드 책임·item 1건은 객체. 노선명 축약("수인분당")은 `선` 접미 규칙(매핑 테이블 금지). 공휴일 보정은 특일정보(15012690) 게이트형(미신청·실패 시 요일 폴백+기준 라벨 명시). 레이트리밋 60초 10회. ⚠ **인증 정상(`00`)+`totalCount 0`은 "없음"의 증거가 아니다**(존재하지 않는 파라미터 값에도 같은 봉투, (역·노선) 단위로 상시 — 홍대입구 2호선·강남 신분당·서울역 공항): 매칭된 노선은 0행이어도 `lines`에서 빼지 않고 `coverage`(`ok`/`noTrains`/`unknown`/`unavailable`, 결합 순서가 불변식 — unknown이 참인 0을 이긴다)로 가르며, `judgeStationService`의 심야 단정은 `ok`·`noTrains`만 참여하는 allowlist다(A19, 2026-08-23). `deriveFirstLast`는 `subway-service-hours`가 null 계약으로 쓰므로 시그니처 불변. 실호출 게이트 `scripts/verify-korea-subway-timetable.mjs`(요일 무관 불변식만 단언)

⚠ **같은 이름의 역이 여러 도시에 있고, TAGO 노선 원문에는 도시가 없다**(A87, 2026-12-15): 「시청」 검색은 서울 1·2호선, 부산 1호선(「시청(연제)」은 괄호를 떼면 같은 이름), 대전 1호선을 함께 주고 셋 다 `subwayRouteName`이 「1호선」이다. 지역을 가리는 값은 역 ID 접두뿐이다(`tagoStationRegion`: `MTRBS`·`MTRBGB` 부산, `MTRDG` 대구, `MTRDJ` 대전, `MTRGJ` 광주, 나머지 수도권. ⚠ `MTRKRK`는 코레일 광역이라 수도권 노선에 동해선(부산·울산)·대경선(대구)이 섞여 노선 원문까지 본다). 전국 1,108역(빈 키워드로 전량, 3쪽) 중 지역을 넘어 이름이 겹치는 역은 25곳이고 전수가 fixture(`src/lib/providers/__tests__/fixtures/tago-subway-stations-2026-12-15.json`)에 있다. 라우트의 선택 `lat`·`lng`(역 좌표)가 오면 같은 이름 seed 역 중 최근접이 `REGION_ANCHOR_RADIUS_M`(5km, 지역이 다른 동명이역은 최소 80km) 안일 때 그 지역(`seedLineRegion`, seed 노선명의 도시 접두)만 남긴다. 좌표가 없거나 멀거나 그 지역에 TAGO 역이 없으면 전부 싣고(지우면 확인된 노선이 「시간표 없음」으로 위장한다), 지역이 섞인 응답에서만 수도권 밖 「N호선」에 도시를 붙인다(`regionalLineName`, 「부산 1호선」, 영문 표 키가 이미 있다). 필드 모양은 그대로라 옛 앱은 이름만 달리 받고, 옛 iOS의 `ForEach(id: \.lineName)` 중복 식별자도 함께 풀린다. 채팅 도구는 보고 있는 장소가 그 역일 때만 앵커 좌표를 넘기고 사용자 위치는 쓰지 않는다(쓰면 서울에서 대전 시청을 물을 때 서울로 좁혀진다). ⚠ **카카오는 수도권 밖 역을 「서면역 부산1호선」처럼 노선에 도시를 붙여 부른다**: 그 힌트 「부산1호선」은 TAGO 원문 「1호선」과 `lineHintMatches`로 맞지 않아, 2026-12-15까지 부산·대구·대전·광주의 「N호선」 역 장소 상세에는 첫차·막차가 통째로 뜨지 않았다(`timetable: null`, 미커버로 위장). `cityLineHintMatches`가 힌트 앞의 도시를 지역 조건으로 읽는다(힌트 그대로의 일치는 그대로 통과). 게이트 표본 「서면역 부산1호선」 등 넷. ⚠ 같은 지역 안의 동명이역(양평 5호선·경의중앙선 54km, 좌천 부산 1호선·동해선 26km)은 지역 필터로 가르지 못하고 노선 힌트만 가른다. ⚠ 게이트 스크립트의 `.env.local` 로더는 따옴표를 벗기지 않아 값이 따옴표로 감싸여 있으면 403이다(키를 환경 변수로 넣어 돌린다)

⚠ **역 이름으로 부르는 다른 역 조회 셋도 같은 이름의 다른 도시 역을 섞었다**(A88, 2026-12-15): 역 정보(`/api/station/meta`, seed 이름 집계), 서울 실시간 도착(`/api/station/subway-arrival`), 서울교통공사 시설(`/api/station/metro-facilities`)이다. 프로덕션 관측: 부산 「송정역 동해선」에 서울 5호선 송정 도착, 서울 음성유도기 17건, 서울 엘리베이터를 부산 seed 좌표로 잰 「역 중심 기준 북서쪽 약 339.77km」가 나왔고, 부산·대전 시청에 서울 시청 도착과 음성유도기, 「내 주변」 도착의 부산 송정 줄에 서울 5호선이 나왔다. 지역 판정은 `src/lib/station-region.ts` 한 곳이다(A87 함수도 여기로 옮겼다). `stationRegion`은 좌표가 그 역을 가리키면 좌표의 지역, 아니면 **장소 이름의 노선 힌트가 수도권 밖일 때만** 그 지역이다. 카카오가 수도권 밖 역에 도시를 붙여 부르므로(「시청역 부산1호선」·「송정역 동해선」) 좌표를 보내지 않는 스토어 앱도 서버에서 가려진다. 「1호선」·「5호선」 힌트는 수도권이라 단정하지 않는다(채팅·CLI는 부산 1호선도 그렇게 부를 수 있다). 서울 원천만 쓰는 두 조회는 `isOutsideSeoulSources`가 참이면 원천을 부르지 않고 `null`(미커버)이다: 원천이 그 지역을 다루지 않는다는 뜻이라 「0건」이 아니고, 앱은 이미 미커버로 그 구역을 숨긴다. provider 인자 `near`는 기본값이 없다(`undefined`를 명시). 역 정보는 `findStationMetaFor`가 그 지역 seed 행만 집계하고(그 지역에 행이 없으면 빼지 않는다), 좌표도 수도권 밖 힌트도 없으면 종전과 같다. ⚠ **seed 노선 표기와 카카오 노선 힌트가 달라 역 정보가 `null`이 되었다**: seed는 「부산 도시철도 1호선」·「서울 도시철도 9호선」·「인천지하철 1호선」, 카카오는 「부산1호선」·「9호선」·「인천1호선」이라 `lineHintMatches`가 맞추지 못해 2026-12-15까지 수도권 밖 「N호선」 역과 9호선 역 장소 상세의 역 정보가 통째로 빠졌다. `seedLineHintMatches`가 수도권 접두와 「(경량)도시철도」·「광역철도」·「지하철」을 떼고도 비교한다(도시 접두는 남겨 「1호선」이 「부산 1호선」에 붙지 않는다). 채팅 도구 셋은 A87과 같은 앵커 규칙(`stationAnchorNear`)이고, 역 정보·시설 카드 재료에 같은 좌표를 선택 `near`로 싣는다. 실호출 표본은 시청(서울·부산·대전 좌표), 교대 서울 좌표, 「시청역 부산1호선」·「서면역 부산1호선」·「신논현역 9호선」·「송정역 동해선」·「교대역 대구1호선」, 용산 대구 좌표, 서울 좌표의 송정·시청(서울 도착이 그대로 오는지).

### 문화행사

서울 `culturalEventInfo`(OA-15486). ⚠ **`DATE` 파라미터 금지** — "그날 열리는 행사"가 아니라 DATE **문자열 부분일치**라 7월 시작·9월 종료 행사가 8월 조회에서 탈락한다. 진행 판정은 `STRTDATE`/`END_DATE`로 코드가. ⚠ **안전한 페이지 절단선 없음**(시작일 내림차순이라 진행 중 행사가 183~18,587행에 흩어짐, 상위 2,000행이면 91%만) → 전수 20페이지 수집을 **일자 키 `unstable_cache`**(6h)로 감싼다. 캐시 대상은 좌표 무관 "오늘 진행 중" 슬림 투영 — 거리·반경(3km)·정렬·캡은 캐시 **바깥** service가. 정상 코드는 `INFO-000`+**`INFO-200`(범위 밖 페이지=끝 신호, throw 금지)**, 봉투 정책은 한 함수에만

### 소아 야간진료

좌표 보유는 `getBabyListInfoInqire`(15001674은 좌표 없음), 진료 3-state(KST). 정본은 **달빛 지정 명부(20km)+일반 소아청소년과 보완 소스(`QD=D002`·3km) 병합**(`src/lib/clinics.ts`, 2026-07-26 — 명부 단독이던 시절의 미지정 소아과 부재 회귀와 동명이원 함정은 spec `2026-07-26-clinic-coverage-expansion-design.md`). 진입점 `findNightClinicsNow`(라우트·채팅 공용)가 **진료중 우선 정렬**(`prioritizeOpen`: open>unknown>closed, 안정 정렬로 거리순 보존) 후 서버 캡 50 — ⚠ 거리순으로만 자르면 문 연 곳이 닫힌 곳에 밀려 절단된다. 표시 절단은 클라이언트 "더 보기" 몫(아래 UI 패턴), 절단 전 수는 `total`로 노출(침묵 금지). 공휴일은 `fetchIsHoliday`(특일정보) 재사용해 dutyTime8 판정, 실패 시 요일 폴백+`basis` 라벨 명시

### 보행 인프라

음향신호기 정본은 서울 열린데이터 **OA-15543**(EPSG:5186 — 5181·2097과 다름, `scripts/build-audio-signals.mjs` golden 가드). OSM 축(횡단보도·점자블록)은 **전국 79,575 노드 정적 seed**(2026-08-16 Overpass 실시간 호출에서 전환 — 그 호출이 429·504로 실패했고 110m 격자라 걸어가면 신규 타일이 연속돼 캐시가 가장 안 듣는 사용자가 보행자였다. 조회 1.4~3.9초 → **4~8ms** 실측). ⚠ **재생성은 `scripts/build-osm-walk-nodes.mjs`, 연 1회.** 그 스크립트의 함정 셋이 전부 조용한 실패다: ①**국경 판정 정본은 `area["ISO3166-1"="KR"]`** — bbox만으로 받으면 일본 노드 17,806개가 섞인다(대마도·규슈). ②**`out body`여야 한다** — `out tags`는 좌표를 생략해 결과가 통째로 0건이 되는데 파싱은 성공한다. ③**태그 질의는 위도 밴드로 쪼갠다** — 전국을 한 번에 요구하면 504다(`[timeout:N]`은 *실행* 시간만 재고 슬롯 대기는 포함하지 않아, 504·429는 질의 비용이 아니라 대기 큐 포화다). 가드 G1~G11이 전부 `throw`이고 **국외 부재(대마도 0건)·전국 존재(17개 시도)를 함께 본다** — 존재만 검사하면 "전부 담겼다"와 "남의 것도 담겼다"를 구분하지 못한다. ⚠ **OSM seed를 국내 공공데이터 seed와 한 파일로 합치지 말 것**: 병합본은 ODbL상 Derivative Database가 되어 "OSM 원본 가리키기"로 §4.6을 못 채우고, 그 순간 공공데이터 국외 반출 제한과 정면 충돌한다(두 제약이 서로를 잠근다). 병합은 런타임에서만. attribution은 화면 각주(`walkInfra.sourceOsm`) + iOS 설정 "정보 출처"에 있다. ⚠ **제공 지역 밖은 `unsupported: outsideKorea`이지 0건이 아니고, 그 판정은 provider가 아니라 `coverage.ts`의 `isInKorea`(국경 폴리곤)가 한다**(2026-08-23 E19로 링이 seed에서 `korea-boundary.json`으로 분리됐다 — seed는 2.7MB라 클라이언트가 import할 수 없다) — 사각형으로 판정하면 후쿠오카·기타큐슈·대마도·시모노세키가 "제공 지역 안"으로 통과해 "주변에 등록된 횡단보도가 없습니다"라는 거짓말이 되고(리뷰 검출 2026-08-16, 실호출로 확인), 사각형 뺄셈으로는 못 고친다(개성·해주가 파주와 위경도가 겹친다). `admin_level=2` 경계는 해안선이 아니라 영해 경계선이라 좌표점이 2,580개뿐이고 판정 비용이 사실상 0이다. 상수 사각형(`KOREA_COVERAGE_BBOX`)은 **판정에도 프리필터에도 쓰지 않고** crosswalk seed 생성 필터의 근거로만 남아 있다. 상태는 discriminated union(ok/unsupported/error), count류는 ok 안에만. 라우트·채팅 모두 `getWalkInfrastructure()`만 호출(provider 직접 금지)

⚠ **`coords=1`은 나들이 옵트인이다**(2026-09-26 E51): 음향신호기 격자 대표점에 `lat`·`lng`를 싣고 횡단보도 상한 10→60·지점 상한 5→40으로 넓힌다(걷는 사람은 조회점에서 최대 100m 멀어져 조회점 최근접 10곳으로는 그 사람 앞 횡단보도가 잘린다). OSM feature는 원시 전개라 원래 좌표를 싣는다. 미지정은 종전 응답과 같고 `1` 밖의 값은 400. `crossingSignal`은 차량 신호등(`crossing=traffic_signals`)이지 음향신호기가 아니다 — 음향신호기 병기는 노드와 격자점의 20m 짝짓기로만.

⚠ **`nodes=1`은 나들이 교차로·횡단보도 원천 옵트인이다**(2026-10-02 E58 ①③, spec `2026-09-26-outing-mode-design.md` §6.6): `walk`에 `osmJunctions`(OSM 도로망 교차점, seed bbox 밖은 `unsupported`·`outsideSeed`)·`seoulNetwork`(서울 도보 네트워크 횡단보도·교차점, 제공 칸 밖은 `unsupported`·`outsideSeoul`)를 더한다. 미지정은 키 자체가 없다(종전 응답과 바이트 동일, `walk-infra.test.ts`). `nodes=1`은 `coords=1`과 독립 옵트인이다(나들이는 둘을 함께 보낸다). 두 seed는 옵트인일 때만 **동적 import**하고(합 8.5MB — 채팅·CLI·내 주변이 올리지 않게), 503은 실린 원천이 모두 error일 때만이다. 교차점은 `{lat, lng, branches: [{lat, lng, kind}]}`이고 갈래 점은 교차점에서 그 방위로 25m 간 점이다(좌우는 서버가 정하지 않는다 — Kit `outingProject`가 교차점 기준으로 투영). 두 seed의 갈래 부호는 같다(`kind × 36 + round(방위/10)`, kind 0 골목·1 큰길·2 보행로, 해석은 `walk-junction.ts` 한 곳).
- **OSM 교차점 seed**(`scripts/build-osm-walk-junctions.mjs`, 연 1회): 원천은 **BBBike 서울 추출본**(`Seoul.osm.gz`, osmium 산출이라 경계를 걸친 way가 완전하다)이다. ⚠ 공개 Overpass로 받지 않는다 — 2026-10-02 서울 0.05도 타일 63개를 받다가 504·429로 40분에 14개에서 멈췄다(다른 공개 인스턴스는 닿지 않았다). 추출본은 노드가 way보다 앞이라 두 번 훑는다(way → 필요한 노드 좌표). ⚠ 막다른 꼬리(20m) 추적은 차수 2 노드에서 **다른 way로 이어 간다** — OSM은 태그가 바뀌는 자리마다 way를 쪼개 건물 진입로가 두 조각이 된다. 횡단보도 선(`footway=crossing`)·보도 선(`footway=sidewalk`)·주차 통로·진입로·계단·자전거길·지상이 아닌 보행로(`indoor=yes`·`tunnel=yes|culvert`·음수 `layer`·`level`)·`foot=no`는 갈래가 아니다(지하상가 통로 교차점이 지상 보행자 앞에서 거짓 갈림길이 된다. 차도 굴다리·육교는 남긴다). 범위는 서울 bbox뿐이다(139,187점·4.4MB, 전국 상한 약 290만 점은 단일 파일로 못 싣는다 — 확장은 타일 분할). `--osm`으로 재생성하면 받은 파일 시각을 `extractFileTime`에, 네트워크로 받으면 BBBike `Last-Modified`를 `extractLastModified`에 싣는다(뜻이 달라 필드를 가른다).
- **서울 도보 네트워크 seed**(`scripts/build-seoul-walk-network.mjs`, 연 1회, 출처 표시 "서울특별시 공공데이터"): ⚠ **시트 CSV 한 파일로 받는다**(열린데이터광장 `bigfile/iot/sheet/csv/download.do` POST, 약 112MB CP949, 491,082행 = 서버 총계). OpenAPI(`TbTraficWlkNet`)는 페이지 순서가 불안정해 다섯 번 훑어도 행이 빠지고 서울 전역이 서울 열린데이터 키 일 1,000회(따릉이·문화행사·혼잡도 공유)를 넘는다. ⚠ 횡단보도는 **노드 플래그**(`CRSWK=1`)로만 읽고 **양 끝이 횡단보도 노드인 링크의 중점 하나**로 접는다(노드를 그대로 실으면 한 횡단보도를 두 번 예고한다). ⚠ **링크 행의 시설 플래그 열(고가도로~건물내)은 믿지 않는다** — 짝 링크 16,020개 중 11,430개가 `횡단보도`가 아니라 `건물내` 열에 1이다(열 순서 미검증. 그래서 지하·건물 내부 링크를 열로 거르지 못한다). 링크 WKT 방향은 시작 노드에서 출발한다는 보장이 없어 가까운 끝으로 맞춘다. 제공 범위는 노드가 있는 0.01도 칸 목록(seed `cells`) — 서울 bbox 사각형으로 판정하면 경기 지역이 "횡단보도 없음"으로 거짓 통과한다.

⚠ **카카오 도보 탐침(`/api/walk/probe?lat&lng&bearing`, 나들이 전용)은 결과를 저장하지 않는다**(2026-10-02 E58 ①③, 연구 `RESEARCH-2026-10-02-outing-walk-network.md` §4.3 — 카카오 운영자 "실시간 호출이 아닌 형태로는 이용할 수 없습니다"): 라우트는 요청 시 실행(`use cache` 없음)·`Cache-Control: no-store`(429 포함), upstream은 `noStore`, 실패 로그는 소수 셋째 자리 이상 숫자를 가린다. 기기는 세션 메모리에만 두고 세션이 끝나면 곧바로 비우며, 로그에는 개수와 세션 순번만 쓴다(좌표 유도 id에 탐침 좌표가 들어 있어 id도, fix 좌표와 합치면 좌표가 되는 상대 거리도 쓰지 않는다). 현재 좌표에서 진행 방위 180m 앞까지 **카카오만** 부른다(`getKakaoWalkBriefing` `SHORTEST`·원좌표) — ⚠ `getWalkRoute`를 타면 카카오 실패마다 Tmap 보행자로 폴백해 자동차 ko 기본 경로와 공유하는 Tmap 일 1,000건을 먹는다. 분류는 도보 안내와 같은 파이프라인(`rewriteWalkBriefing` → `attachStepActions`, ko 고정)이고 응답은 `crosswalks`(action `crosswalk` 스텝 첫 좌표)·`turns`(action `left`·`right` 스텝 첫 좌표 + 그 스텝 경로 25m 점)뿐이다. 카카오 키 없음 404 · 한국 밖 200 `outOfCoverage` · 경로 없음 200 빈 목록 · 실패 502, 요청 한도는 도보 경로 통. 호출 간격은 앱이 정한다(직선 100m마다 1건, 실패 포함, 한 건 10초 상한, 연속 3회 실패·404·한국 밖이면 그 세션 끔 — 위원장 판정 "100m마다 1건, 1시간 약 40건"). 한계: "2개의 횡단보도 이용" 스텝은 첫 횡단보도 좌표만 있다.

### 부근 상황 재구성(M1)

입구 기준 좌우는 도로명 홀짝(시행령 7조④)+juso 건물 축 복원. ⚠ **축 표본은 juso 고정 — POI로 세우면 조회마다 축이 회전**해 경계 장소가 묶음을 오간다. ⚠ 맞은편은 같은 도로+본번(両부번 없음)+홀짝 반대일 때만. ⚠ juso 키워드 region은 `coordToRegionNames` 조각으로(표시 문자열 공백 분할 금지). ⚠ `SurroundingsScene`은 임베드 전용이라 **live region을 만들지 않는다**(DistanceBeacon 단일 live 계약 테스트가 강제) — 통지는 포커스·라벨 채널, 헤딩 레벨은 호출부가 지정. 축 실패=방위 폴백(200), 조회 실패만 502

### 횡단보도 차로 수·도로 폭

주석 파이프라인·3중 게이트의 상세는 위 「도보 경로 › 횡단보도 차로 수·도로 폭 주석」 절이 정본이고, 여기는 `CLAUDE.md` 카탈로그 행의 요지다.

단일 횡단보도 스텝 문장 끝에 `, N차로, 도로 폭 Mm`. **있는 곳만 말하고 없는 곳은 침묵**(수식이라 3-state 대상 아님). ⚠ seed는 교차로 횡단보도 여럿이 한 점에 겹쳐 등록돼(3,425곳 값 불일치) 최근접 1건이 어느 횡단보도인지 모른다 — **3중 게이트(중점 30m·연장≈구간 길이·후보 합의) 전부 통과일 때만** 붙이고 Tmap(provider 게이트, 기하 요청의 LineString은 횡단 길이가 아니다)·병합 스텝은 침묵. 파이프라인 마지막 단계라 기하 제거를 맡는다(음향신호기 단계는 `keepGeometry=true`). 서울은 동작구뿐.

### 무장애 여행 정보

한국관광공사 KorWithService2(B551011). 편의시설 화이트리스트 라벨링(⚠ 필드 철자는 실호출 확정), 장소상세 매칭 좌표50m∩이름(코드 거리 가드 병행). **게이트·인증 모두 `DATA_GO_KR_API_KEY`로 일치**(split-brain 금지). ⚠ 활용신청 별도(API별 독립 승인)

### 장소 영업시간(E24, 웹·iOS 장소 상세)

Google Places(New). **어떤 실패도 `{hours:null}`**(키 없음·한국 밖·매칭 실패·부재·429·타임아웃) — 소비자는 줄을 만들지 않는다. 호출이 둘이고 캐시 정책이 정반대다: `place_id`는 **무기한 캐시 허용**(히트 365일·미스 30일 `unstable_cache`), 영업시간은 **캐시 금지**(약관 §3.2.3(b), `no-store`). ⚠ 과금 등급은 파라미터가 아니라 **필드마스크**가 정한다. ⚠ 예산 상한은 코드가 아니라 **GCP 소비자 쿼터**(`GetPlaceRequest` 33/일·`SearchTextRequest` 160/일 = 월 무료분)가 강제하고 초과는 429→침묵. ⚠ **약관 TTS 금지(§3.2.3(a)(iv))**: VoiceOver만 읽는다 — `TtsPlayer`·`speakGuidance`·채팅 산문·CLI/MCP에 절대 싣지 않고 `place-hours-tts-drift.test.ts`가 심볼 등장 파일 allowlist로 막는다(채팅 도구·내 주변 표기·정렬 반영·단정형 "지금 영업 중"은 E24 표기 규칙으로 재도입 금지 — 위험 방향 오류 9.1%). 매칭은 B1'(이름 완전 일치 + ≤50m 또는 도로명 키) / B2(브랜드 코어 + ≤50m)이고 좌표만으로는 매칭하지 않는다(대형 시설은 좌표가 85m 이격되는데 도로명 주소는 같다). "Google Maps"는 attribution 의무 표기(번역·변형 금지). 실호출 게이트 `scripts/verify-place-hours.mjs`. spec `2026-08-30-place-hours-google-design.md`

---

## API 키 상세

`CLAUDE.md`·`.claude/rules/*.md`가 요지만 남기고 여기로 옮긴 상세 계약이다. 각 절 제목은 그 파일들의 해당 항목 제목과 같다.

### `TOUR_API_KEY` = `DATA_GO_KR_API_KEY`

**동일값** — data.go.kr 계정당 단일키. 코레일·TAGO·서울지하철역시설·소아진료·공기질·날씨·무장애여행정보 공유. 신규 추가는 활용신청만. ⚠ 신규 provider 인증은 게이트와 같은 `DATA_GO_KR_API_KEY`로(`TOUR_API_KEY`로 인증하면 게이트와 split-brain — 거짓 "없음" 음성 위험)

### GOOGLE_CLOUD_TTS_API_KEY

`/api/tts`(Chirp 3 HD MP3): iOS TtsPlayer 낭독과 웹(B12)·안드로이드 채팅 [듣기]의 **폴백**. 정본은 기기 음성(iOS `AVSpeechSynthesizer`·웹 `speechSynthesis`·안드로이드 `TextToSpeech`, 2026-07-27 위원장 판정)이고 서버 경로는 현재 로케일 보이스가 기기에 없을 때만 탄다

### GOOGLE_PLACES_API_KEY

Google Places API (New) — 장소 상세 영업시간 한 줄(E24, 웹·iOS 장소 상세 — 2026-09-02 정식판 승격). `gildongmu-prod` 키 `gildongmu-places`(Places API만 허용). 무료분(Details Enterprise 1,000/월·Text Search Pro 5,000/월)을 GCP 일일 쿼터로 상한 — 초과는 429라 과금이 구조적으로 0

### NAVER_LOCAL_CLIENT_ID/SECRET

네이버 지역검색(ko 장소 병합 보강). 2026-07-18 발급(수동 — Claude in Chrome이 naver 도메인 차단). 일 25,000회, 결과 최대 5건. ⚠ 2027-06-30 NAVER API Hub(NCP 키) 이관 데드라인(PROGRESS)

### ODSAY_API_KEY

ODsay 대중교통 — **Flex(후불 종량제) 앱 `gildongmuflex` 키**(2026-09-23 전환, 건당 25원+VAT·일 10만 건, 매월 5일 카드 자동 결제). URI 전용 키라 Referer `gildongmu.dodoplanet.space`에 묶인다. ⚠ **호출 수가 곧 비용**이다 — 새 ODsay 호출은 `fetchOdsayJson` 한 곳만 지나고 실호출 게이트는 최소로. **하루 상한은 200건(KST)**이고 캐시 안쪽에서 실호출만 센다(E49, `reserveOdsayCall`). 다 쓰면 `OdsayDailyCapError`이고 `/api/route/transit`은 429로 답한다(503은 iOS가 "기능 꺼짐"으로 읽는다). 채팅·복합 경로는 조회 실패가 된다. ⚠ 인스턴스별 메모리라 여러 대면 각각 세고, 새로 뜨면 0부터다. 옛 Basic 앱 `gildongmuweb`은 쓰지 않는다(같은 서비스 복수 키는 약관 4.5.3). 키에 `+`/`/`가 들어가면 **URL 인코딩 형태로 저장**(provider가 raw로 URL에 붙임), dodo 이식 시 해당 도메인 URI 앱 등록

**실호출 게이트는 corpus 재생이 먼저다**(E47-1, 2026-09-26): `scripts/verify-odsay-*.mjs` 5종은 공용 규약 `scripts/lib/odsay-corpus.mjs`를 따른다(조사 스크립트 `probe-odsay-maas.mjs`도 저장·재생 키와 저장소 밖 강제는 같은 규약이지만, 오류 봉투도 저장하고 실호출은 `--out`과 호출 원장 `--ledger`를 함께 요구한다). 게이트를 돌리기 전에 `~/gildongmu-private/probes/<스크립트>-<YYYY-MM-DD>/`에 쓸 만한 corpus가 있는지 먼저 찾아 `--from-corpus <dir>`로 돌린다(읽기 전용, ODsay 호출 0. 없는 요청은 4종이 exit 3, `alternatives`는 종전대로 FAIL exit 1). 실호출이 필요하면 `--out <새 디렉터리>`로 돌려 응답을 전부 남긴다(저장 없는 실호출 모드는 없다). 파일 이름은 요청 URL의 엔드포인트 + 정렬한 파라미터(`apiKey` 제외, `requestKey`)이고, 실패 응답(비-2xx·JSON 아님·경로 없음 밖의 오류 봉투)은 저장하지 않는다. corpus는 저장소 안에 둘 수 없다(공개 저장소라 lib가 거절한다). provider를 태우는 게이트는 전역 `fetch`를 가로채 ODsay만 corpus를 지나고, 운행시간(TAGO)·실시간 도착 같은 ODsay 밖 호출은 오프라인에서도 실호출이다. `alternatives`만 파일 이름이 `full-<쌍>`·`pt<1|2>-<쌍>`이다(2026-09-24 corpus 호환).

### GILDONGMU_OPENAI_API_KEY

같은 OpenAI 조직의 `Gildongmu` 프로젝트 전용 키를 앱·평가·`usage-report`에 쓴다. 환경 입력은 `GILDONGMU_OPENAI_API_KEY` 하나이며, 공용 `OPENAI_API_KEY`가 셸에 있어도 읽거나 폴백하지 않는다. 전용 키가 없으면 `hasOpenAiKey`가 false라 OpenAI 선택지·세션을 닫고 사용량 리포트도 호출하지 않는다. provider는 이 키를 Responses API 인증에 명시해 전달한다.

로컬 `.env.local`·Vercel·저장소 밖 평가 스크립트에도 같은 전용 변수명을 등록한다. Next.js는 같은 이름의 `process.env`를 `.env.local`보다 먼저 읽으므로 공용 변수명을 재사용하지 않는다. 공용 `Personal-General` 키는 그대로 유지한다. 모델은 코드 상수 `OPENAI_VERGILIUS_MODELS`(선택지 `openai`=`gpt-6.1-terra`, `openai-luna`=`gpt-6-luna`, 한 키로 함께 서고 빠진다), 지출 설정은 OpenAI 콘솔에서 관리한다. `usage-report`는 모델 목록에 두 모델이 다 있어야 정상으로 본다. Vercel 환경을 바꾸면 재배포가 필요하다.

### GEMINI_API_KEY

채팅 FC 엔진(모델은 env가 아니라 코드 상수 `GEMINI_MODEL`=`gemini-3.6-flash`, `src/lib/gemini/client.ts`, 2026-07-31 교체). **길동무 전용 GCP 프로젝트 `gildongmu-prod`**(2026-07-31 신설, 결제 연결·`generativelanguage.googleapis.com`만 허용하는 API 제한 키). ⚠ **dodo와 공유하지 않는다** — 종전 공유 프로젝트는 Converters의 TTS·이미지와 dodo가 섞여 사용량·비용 귀속이 불가능했고, dodo도 같은 모델을 써서 model 라벨 분리조차 성립하지 않았다. 키 교체 시 로컬·Vercel prod·리포트 상수 3곳 동조

### TMAP_APP_KEY

SK open API 앱 `gildongmu`(2026-07-21 발급, T아이디). **보행자 폴백 + 자동차 기본**(2026-07-29 도보 카카오 기본 전환·2026-07-30 자동차 ko 기본 Tmap 전환)으로 확장, POI도 동일 키 커버. 일 1,000건 무료(경로안내 그룹)를 도보 폴백·자동차 기본이 공유, IPS "Any IP allowed" 유지(IP 제한 금지 — Vercel 가변 egress). ⚠ **2026-08-27부로 dodo-planet과 공유하지 않는다** — dodo가 전용 앱 `Dodoplanet`(pjtSeq 1000055509)으로 분리했다(dodo `d08d5b63`·`ab1e15a5`, 프로덕션 실호출 확인). 이 1,000건은 이제 길동무 단독이다
