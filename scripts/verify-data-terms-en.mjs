#!/usr/bin/env node
// 실호출 게이트 — E94 닫힌 집합 번역표(`src/lib/data-terms-en.ts`)의 새 값 검출(시설 층 표기 포함).
//
// 표는 실측 스냅샷이다. 원천이 새 값을 내기 시작하면 그 값은 영어 화면에서 한국어 원문으로 남는다(조용한 결함).
// 사슬은 두 단이다: 이 스크립트가 「원천의 지금 값 ⊂ fixture(`src/lib/__tests__/fixtures/data-terms-observed.json`)」를,
// 단위 테스트 `data-terms-en.test.ts`가 「fixture ⊂ 표」를 본다. FAIL이 나면 새 값을 fixture와 표에 함께 더한다.
//
// 원천 전량을 받는다: 서울교통공사 wksn 9종(약 10회), 서울 culturalEventInfo(약 20회, 서울 열린데이터 일 1,000회를
// 따릉이·혼잡도와 나눈다), TAGO 노선 목록(도시 수만큼 약 140회). 셋 다 무료 공공 API다. `--only metro,culture,bus`로 좁힌다.
//
// 사용법: node scripts/verify-data-terms-en.mjs [--only metro,culture,bus]
//   종료 코드: 새 값 없음 0, 새 값·호출 실패 1.
import { readFileSync } from "node:fs";

try {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
} catch { /* CI 등에서는 환경변수 직접 주입 */ }

const args = process.argv.slice(2);
const onlyArg = args.includes("--only") ? args[args.indexOf("--only") + 1] : "metro,culture,bus";
const ONLY = new Set(onlyArg.split(","));
const observed = JSON.parse(readFileSync("src/lib/__tests__/fixtures/data-terms-observed.json", "utf8"));
const DATA_KEY = process.env.DATA_GO_KR_API_KEY ?? "";
const SEOUL_KEY = process.env.SEOUL_OPEN_DATA_KEY ?? "";

let failed = false;
const norm = (v) => String(v ?? "").normalize("NFC").replace(/\s+/g, "");

/** 지금 값 가운데 fixture에 없는 것을 빈도순으로 낸다. 빈 값은 표 밖이 설계라 세지 않는다. */
function report(label, values, known) {
  const knownSet = new Set(known.map(norm));
  const fresh = new Map();
  for (const v of values) {
    if (!norm(v) || knownSet.has(norm(v))) continue;
    fresh.set(v, (fresh.get(v) ?? 0) + 1);
  }
  if (fresh.size === 0) {
    console.log(`PASS — ${label}: ${values.length}건, 새 값 없음`);
    return;
  }
  failed = true;
  console.log(`FAIL — ${label}: 새 값 ${fresh.size}종`);
  for (const [v, n] of [...fresh].sort((a, b) => b[1] - a[1])) console.log(`    ${n}\t${v}`);
}

async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch { /* 재시도 */ }
    await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
  }
  throw new Error(`호출 실패 ${new URL(url).pathname}`);
}

/** data.go.kr 표준 봉투. resultCode 비"00"(TAGO 세션 한도 99 등)은 0건이 아니라 실패다. */
function dataGoKrItems(d) {
  // TAGO 새 서버는 오류를 `response` 없이 header만으로 준다.
  const header = d?.response?.header ?? d?.header;
  if (header && header.resultCode !== "00") throw new Error(`resultCode ${header.resultCode} ${header.resultMsg ?? ""}`);
  const body = d?.response?.body ?? {};
  let items = body.items?.item ?? body.items ?? [];
  if (!Array.isArray(items)) items = items && typeof items === "object" ? [items] : [];
  return { items, total: Number(body.totalCount ?? 0) };
}

async function dataGoKrAll(base, params) {
  const rows = [];
  for (let page = 1; ; page++) {
    const u = new URL(base);
    for (const [k, v] of Object.entries({ serviceKey: DATA_KEY, numOfRows: 1000, pageNo: page, ...params })) u.searchParams.set(k, String(v));
    const { items, total } = dataGoKrItems(await getJson(u));
    rows.push(...items);
    if (items.length === 0 || rows.length >= total) return rows;
  }
}

const METRO_OPS = ["getWksnElvtr", "getWksnEsctr", "getWksnWhcllift", "getWksnMvnwlk", "getWksnWhclCharge", "getWksnSafePlfm", "getWksnSlng", "getWksnRstrm"];

/** 시설 이름은 꼬리가 자유 문장이라 종류 낱말 자리(표지 뒤, 구분자 앞)만 비교한다. */
function metroTerm(name) {
  const body = norm(name).replace(/^[^()]{1,4}\)/, "");
  return body.split(/[-_]/)[0];
}

if (ONLY.has("metro")) {
  try {
    const rows = [];
    for (const op of METRO_OPS) rows.push(...(await dataGoKrAll(`https://apis.data.go.kr/B553766/wksn/${op}`, { dataType: "JSON" })));
    const knownTerms = observed.metroFacilityNames.map(metroTerm);
    // 종류 낱말 뒤에 공백 구분자가 오는 변종(「엘리베이터 양재」)은 공백을 지운 비교에서 꼬리와 붙는다 — 알려진 낱말로 시작하면 통과.
    const terms = rows.map((r) => metroTerm(r.fcltNm)).map((t) => knownTerms.find((k) => t.startsWith(k)) ?? t);
    report("서울교통공사 시설 이름 종류 낱말", terms, knownTerms);
    report("화장실 종류", rows.filter((r) => "rstrmInfo" in r).map((r) => r.rstrmInfo), observed.restroomTypes);
    // 층 표기: provider `floorRange`(엘리베이터·에스컬레이터)와 `stnFlr`(충전기·화장실)를 같은 꼴로 만든다.
    const s = (v) => (v == null ? "" : String(v).trim());
    const floors = rows.map((r) => {
      if ("stnFlr" in r) return s(r.stnFlr);
      if (!("bgngFlr" in r)) return "";
      const bg = `${s(r.bgngFlrGrndUdgdSe)}${s(r.bgngFlr)}`.trim();
      const en = `${s(r.endFlrGrndUdgdSe)}${s(r.endFlr)}`.trim();
      return bg && en ? (bg === en ? bg : `${bg}~${en}`) : bg || en;
    });
    report("시설 층", floors, observed.metroFloors);
  } catch (e) {
    failed = true;
    console.log(`FAIL — 서울교통공사: ${e.message}`);
  }
}

if (ONLY.has("culture")) {
  try {
    const rows = [];
    for (let start = 1; ; start += 1000) {
      const d = await getJson(`http://openapi.seoul.go.kr:8088/${SEOUL_KEY}/json/culturalEventInfo/${start}/${start + 999}/`);
      const info = d.culturalEventInfo;
      if (!info) throw new Error(`봉투 없음 ${JSON.stringify(d.RESULT ?? {})}`);
      rows.push(...(info.row ?? []));
      if (!info.row?.length || start + 999 >= info.list_total_count) break;
    }
    report("문화행사 분류", rows.map((r) => r.CODENAME), observed.cultureCategories);
    report("자치구", rows.map((r) => r.GUNAME), observed.seoulDistricts);
  } catch (e) {
    failed = true;
    console.log(`FAIL — 서울 문화행사: ${e.message}`);
  }
}

if (ONLY.has("bus")) {
  const cities = JSON.parse(readFileSync("src/lib/providers/data/tago-cities.json", "utf8")).cities.filter((c) => c.stops > 0);
  const types = [];
  let cityFailures = 0;
  for (const c of cities) {
    try {
      const rows = await dataGoKrAll("https://apis.data.go.kr/1613000/BusRouteInfo/GetRouteNoList", { _type: "json", cityCode: c.code });
      types.push(...rows.map((r) => r.routetp));
    } catch (e) {
      cityFailures++;
      console.log(`FAIL — TAGO ${c.code} ${c.names[0]}: ${e.message}`);
    }
  }
  if (cityFailures > 0) failed = true;
  report(`버스 종류(TAGO ${cities.length - cityFailures}/${cities.length}개 도시)`, types, observed.busRouteTypes);
}

process.exit(failed ? 1 : 0);
