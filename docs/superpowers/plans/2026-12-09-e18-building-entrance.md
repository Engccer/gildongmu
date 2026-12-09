# E18 건물 주출입구 승격 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 카카오 출입구 POI가 없거나 부족한 목적지에서 내비게이션용DB 건물 주출입구로 목적지를 승격한다.

**Architecture:** 맥에서 7z 자료를 시군구 조각 JSON으로 전처리해 Vercel Blob 비공개(`icn1`)에 올린다. `/api/places/entrance`가 목적지 좌표 → 카카오 도로명 키 → 시군구 조각 → 같은 주소의 건물 행을 찾아 카카오 후보와 한 목록으로 `chooseEntrance`에 넣는다. 서버 스위치 `NAVI_ENTRANCES=1`이 없으면 지금과 같다.

**Tech Stack:** Next.js 16 route handler, `@vercel/blob`(2.9.x, `get(..., { access: 'private', useCache: false })`), Vitest 4, Python 3 + `pyproj`(로컬 전처리만).

**Spec:** `docs/superpowers/specs/2026-12-09-e18-building-entrance-design.md`

## Global Constraints

- 자료와 파생물(조각 JSON 포함)은 저장소·빌드·테스트 fixture에 넣지 않는다. fixture는 지어낸 좌표만 쓴다.
- 응답 문자열·로그·스크립트 출력에 자료 좌표를 쓰지 않는다(거리·개수·시군구 코드만).
- `NAVI_MAX_BUILDINGS_PER_ADDRESS = 10`, 지상층수 0 행 제외(남는 행 없으면 0 행 사용), 승격 폭 상한 300m·이득 게이트 200m는 기존 상수 재사용.
- 자료 후보 이름 `${placeName} 주출입구`, 응답 `source: "kakao" | "address"` additive.
- 조각 읽기 실패는 카카오 후보만으로 판정(502는 카카오 실패에만).
- Blob 저장소 생성·업로드·스위치 켜기는 실행 직전 위원장 승인(하드 스톱).
- 커밋은 의도 파일만 `git commit -- <경로>`, 이메일 `engccer@gmail.com`.

## Review Focus

1. 카카오 도로명이 자료 도로명과 표기가 다를 때(공백·`번길`) → 자료 후보 0, 기존 동작 그대로(Task 4 테스트).
2. 지하 건물 주소(`underground_yn: "Y"`) → 지하 행만 맞춘다(Task 2·3 테스트).
3. 조각 파일이 없는 시군구(세종 등 조각 누락, 404) → `null`, 오류 아님(Task 3 테스트).
4. 같은 주소 행이 11개 이상 → 자료 후보 0, 카카오 정문만으로 판정(Task 4 테스트).
5. 승격된 목적지로 다시 조회(안내 재조회): 출발지가 문 앞 200m 안이면 이득 게이트가 막아 멱등(Task 4 테스트).

---

### Task 1: 전처리 스크립트

**Files:**
- Create: `scripts/build-navi-buildings.py`

**Interfaces:**
- Produces: 출력 폴더 `<out>/v1/<sigungu5>.json` — 객체 `{ "<road>|<under>|<bon>|<bu>": [[name, floors, lat, lng], ...] }`. `road`=도로명(1-based 6열), `under`=`0|1`(7열), `bon`·`bu`=8·9열 문자열, `name`=20열 상세건물명이 있으면 `"{12열} {20열}"` 아니면 12열(빈 문자열 허용), `floors`=16열 int, `lat`·`lng`=26·27열을 EPSG:5179→4326 변환해 소수 6자리. 키 시군구=1열 앞 5자리. 출입구 좌표가 빈 행은 버린다. `<out>/v1/manifest.json` = `{ "source": "202607", "shards": <개수>, "rows": <행 수> }`.

- [ ] **Step 1:** `argparse`로 `--archive`(7z 경로)·`--out`(폴더) 필수. `--out`이 저장소 안이면 종료 코드 2로 거부(`git rev-parse --show-toplevel` 비교). `7z x -so <archive> match_build_*.txt`를 파일별로 스트림 → `cp949` 디코딩 → 위 형식으로 모은다. `pyproj`는 `Transformer.from_crs(5179, 4326, always_xy=True)`.
- [ ] **Step 2:** 실행 확인(맥 로컬, 저장소 밖 venv): `python scripts/build-navi-buildings.py --archive ~/gildongmu-private/datasets/juso-navi-db/202607_내비게이션용DB_전체분.7z --out ~/gildongmu-private/datasets/juso-navi-db/build`
  Expected: manifest의 shards가 약 250, 서울교육청 조각 `11110.json`의 `송월길|0|48|0` 배열 길이 7(지상층수 3인 행 3개). 거부 확인: `--out ./tmp` → 종료 코드 2.
- [ ] **Step 3:** 커밋 `git commit -m "feat(navi): E18 내비게이션용DB 건물 주출입구 전처리 스크립트" -- scripts/build-navi-buildings.py` (새 파일은 `git add -- 경로` 직후).

### Task 2: 카카오 도로명 키

**Files:**
- Modify: `src/lib/providers/kakao-address.ts`
- Test: `src/lib/providers/__tests__/kakao-road-key.test.ts`

**Interfaces:**
- Produces: `export interface RoadKey { sigungu: string; road: string; underground: boolean; bon: string; bu: string }` (`src/lib/types.ts`가 아니라 이 파일), `export async function coordToRoadKey(coord: Coord): Promise<RoadKey | null>`, 순수 `export function roadKeyFromKakao(road: KakaoRoadAddress | null, bCode: string | null): RoadKey | null`.

- [ ] **Step 1: 실패 테스트**: `roadKeyFromKakao({road_name:"송월길", main_building_no:"48", sub_building_no:"", underground_yn:"N", ...}, "1111018700")` → `{sigungu:"11110", road:"송월길", underground:false, bon:"48", bu:"0"}`; `underground_yn:"Y"` → `underground:true`; `road=null` → `null`; `bCode=null` → `null`.
- [ ] **Step 2:** `npx vitest run src/lib/providers/__tests__/kakao-road-key.test.ts` → FAIL.
- [ ] **Step 3:** `KakaoCoord2AddressDocument.road_address`에 `road_name`·`main_building_no`·`sub_building_no`·`underground_yn` 추가. `coordToRoadKey`는 coord2address와 coord2regioncode(`region_type === "B"`의 `code`)를 병렬 호출(둘 다 `revalidate: 300`), 실패는 throw하지 않고 `null`(승격 보조 경로라서).
- [ ] **Step 4:** 테스트 PASS, `npx tsc --noEmit` 0.
- [ ] **Step 5:** 커밋.

### Task 3: Blob 조각 provider

**Files:**
- Create: `src/lib/providers/navi-buildings.ts`
- Test: `src/lib/providers/__tests__/navi-buildings.test.ts`
- Modify: `package.json`(`@vercel/blob` ^2.9.0), `src/lib/env.ts`

**Interfaces:**
- Consumes: `RoadKey`(Task 2).
- Produces: `export interface BuildingEntranceRow { name: string; floors: number; lat: number; lng: number }`, `export async function findBuildingEntrances(key: RoadKey, deps?: { load?: (sigungu: string) => Promise<ShardMap | null> }): Promise<BuildingEntranceRow[] | null>` (`null`=조각 읽기 실패, `[]`=그 주소 행 없음), `export function hasNaviEntrances(): boolean`(env.ts, `process.env.NAVI_ENTRANCES === "1"`).

- [ ] **Step 1: 실패 테스트**: 주입한 `load`로 ①키가 맞으면 행 배열 ②지하 키는 `|1|` 행만 ③`load`가 `null`(읽기 실패)이면 `null`, `{}`(조각 없음, Blob 404)이면 `[]` ④같은 시군구 두 번 조회 시 `load` 1회(LRU) ⑤LRU 상한 `NAVI_SHARD_CACHE_MAX = 8` 넘으면 가장 오래된 조각을 버린다.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 기본 `load`는 `get(\`navi-buildings/v1/${sigungu}.json\`, { access: "private", useCache: false })`, `statusCode !== 200`이면 404류는 `{}`·그 밖은 `null`, 본문 `JSON.parse`. 로그는 `console.error("[navi-buildings] 조각 읽기 실패", sigungu)`만. `npm i @vercel/blob@^2.9.0` 전에 `node_modules/@vercel/blob`의 `get` 반환 타입을 확인해 `statusCode` 이름이 다르면 맞춘다.
- [ ] **Step 4:** PASS, tsc 0.
- [ ] **Step 5:** 커밋(`package.json`·`package-lock.json` 포함).

### Task 4: 승격 판정 확장

**Files:**
- Modify: `src/lib/entrance.ts`
- Test: `src/lib/__tests__/entrance.test.ts`(기존 파일에 추가, 기존 케이스는 건드리지 않는다)

**Interfaces:**
- Consumes: `BuildingEntranceRow`(Task 3).
- Produces: `ChooseEntranceInput.addressRows?: BuildingEntranceRow[]`, `EntranceMatch.source: "kakao" | "address"`, `export const NAVI_MAX_BUILDINGS_PER_ADDRESS = 10`, `export function addressCandidates(placeName: string, rows: BuildingEntranceRow[]): {name: string; lat: number; lng: number}[]`.

- [ ] **Step 1: 실패 테스트**: ①카카오 0 + 자료 1행(목적지에서 40m, 출발지 1km) → `{name:"서울특별시교육청 주출입구", source:"address"}` ②지상층수 0 행과 3 행이 섞이면 3 행만 후보 ③전부 0 행이면 0 행 사용 ④11행 → `addressCandidates`가 `[]`, 결과 `null` ⑤카카오 `X 후문`(출발지에서 300m)과 자료 행(출발지 250m) → 자료 ⑥동률(±1m) 카카오 정문 vs 자료 → 정문, 자료 vs 카카오 후문 → 자료 ⑦출발지가 목적지 150m → `null` ⑧자료 행이 목적지에서 350m → 제외 ⑨기존 카카오 전용 케이스의 결과에 `source:"kakao"`만 붙는다.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 자료 후보는 `isEntranceCandidate`를 거치지 않고(이름 자격이 아니라 주소로 맞춘 것) 같은 기하 게이트·정렬에 합류. 동률 순서: 카카오 정문 → 자료 → 이름 사전순. 출발지를 모를 때 순서: 카카오 정문 → 자료 → 목적지 최근접.
- [ ] **Step 4:** `npx vitest run src/lib/__tests__/entrance.test.ts` PASS.
- [ ] **Step 5:** 커밋.

### Task 5: 라우트 배선과 실호출 게이트

**Files:**
- Modify: `src/app/api/places/entrance/route.ts`
- Create: `scripts/verify-navi-entrances.mjs`
- Test: `src/app/api/places/entrance/__tests__/route.test.ts`(있으면 확장, 없으면 생성)

**Interfaces:**
- Consumes: `coordToRoadKey`, `findBuildingEntrances`, `hasNaviEntrances`, `chooseEntrance({...addressRows})`.

- [ ] **Step 1: 실패 테스트**(provider 모킹): 스위치 끔 → `coordToRoadKey` 미호출 ②스위치 켬 + 행 있음 → `addressRows` 전달 ③`findBuildingEntrances`→`null` → 카카오만으로 200 ④카카오 throw → 502 그대로 ⑤`coordToRoadKey`→`null` → 카카오만.
- [ ] **Step 2:** FAIL 확인.
- [ ] **Step 3:** 카카오 후보 조회와 `coordToRoadKey → findBuildingEntrances`를 `Promise.all`로 병렬, 자료 쪽은 자체 `catch`로 `null`. 클라이언트 예산이 2초라 자료 쪽에 1.5초 상한(`AbortSignal.timeout(1500)`과 경합, 넘으면 `null`).
- [ ] **Step 4:** PASS, `npm run test:run`·`npx tsc --noEmit`·`npm run lint` 0.
- [ ] **Step 5:** `verify-navi-entrances.mjs`: 로컬 dev 서버(`NAVI_ENTRANCES=1`, Blob 토큰 있음)에 서울교육청·강남파이낸스센터·서울시청·코엑스·창덕궁을 출발지 1km 밖 좌표와 함께 묻고 `name`·`source`·`meters`만 출력. 기대: 교육청 `source:"address"`, 창덕궁 자료 후보 없음. 실행은 Task 6 업로드 뒤.
- [ ] **Step 6:** 커밋.

### Task 6: 업로드·배포·문서 (하드 스톱 포함)

**Files:**
- Create: `scripts/upload-navi-buildings.mjs`
- Modify: `docs/INTEGRATIONS.md`(출입구 승격 절에 자료 후보·스위치·좌표 금지), `.claude/rules/integrations.md`(카탈로그 출입구 행 한 줄), `docs/BACKLOG.md`(E18 행을 「건물 주출입구 승격 구현」으로 갱신, §2 도보 표에 실보행 행), `CHANGELOG.md`, `PROGRESS.md` 한 줄

- [ ] **Step 1:** 업로드 스크립트: `--dir <out>/v1` 아래 JSON을 `put("navi-buildings/v1/<파일>", body, { access: "private", addRandomSuffix: false, allowOverwrite: true })`. 출력은 개수만. 저장소 안 경로 거부.
- [ ] **Step 2: 🛑 위원장 승인**: Blob 저장소 생성(지역 `icn1`, 비공개, 프로젝트 연결) + 업로드. 승인 뒤 실행하고 `vercel env ls`로 읽기 자격이 production에 붙었는지 확인.
- [ ] **Step 3:** 스위치 끈 채 commit·push(자동 배포) → `verify-navi-entrances.mjs` 로컬 실행 결과 확인.
- [ ] **Step 4: 🛑 위원장 확인**: `NAVI_ENTRANCES=1` production 등록 + 재배포(정식판 세 플랫폼에 바로 닿는다). 배포 뒤 prod에 교육청 한 건 실호출로 `source:"address"` 확인.
- [ ] **Step 5:** 문서 분배 커밋·push.
