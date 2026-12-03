#!/usr/bin/env node
// 서울시 외국어 표기사전(서울 열린데이터광장 OA-2475, 서비스 ForeignLanguageDictionary)에서
// 장소 이름의 영문 표기 시드 `src/lib/data/seoul-place-names-en.json`을 만든다(E94 e94g-names).
//
// 사용: SEOUL_OPEN_DATA_KEY=… node scripts/build-seoul-place-names-en.mjs
//       node scripts/build-seoul-place-names-en.mjs --from <전량 행 배열 JSON>  (이미 받은 덤프로 재생성)
//
// 규칙(결정론):
// - 장소가 아닌 분류(행정구역·길·도로·음식명·식재료·메뉴·브랜드·사람 이름·정책명 등)는 뺀다.
// - 한글 이름 키는 `place-name-en.ts`의 `placeNameKey`와 같은 정규화(소문자, 공백·`-·.,()` 제거)다.
// - 한 이름에 영문이 여럿이면 분류 등급(장소 분류 > 기타 > 버스정류장·지하철역)이 높은 쪽, 그 안에서
//   가장 많이 쓰인 표기, 같으면 일련번호(IDX)가 앞선 표기를 고른다.
// - 영문 칸은 `cleanEnglish`로 정리하고(사설 영역·폭 없는 문자, 전각 `＆`, 한자 병기 괄호), 비었거나 라틴 밖 문자가 남은 행은 뺀다.
import fs from "node:fs";
import path from "node:path";

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "src/lib/data/seoul-place-names-en.json");

const EXCLUDED = new Set([
  "광역시/도", "시/군/구", "읍/면/동/리", "길", "로", "대로", "도로",
  "음식명(한식)", "음식명(기타)", "음식명(양식)", "음식명(중식)", "음식명(일식)", "식재료", "메뉴상용어", "음식점",
  "특정브랜드", "성명(영어)", "서울시 정책명", "위원회",
]);
const TIER = { 기타: 1, 버스정류장: 2, "지하철/광역전철역": 2 };

export function placeNameKey(name) {
  return name.normalize("NFC").toLowerCase().replace(/[\s\-·.,()]/g, "");
}

async function fetchAll(key) {
  const get = async (a, b) => {
    const r = await fetch(`http://openapi.seoul.go.kr:8088/${key}/json/ForeignLanguageDictionary/${a}/${b}`);
    const j = await r.json();
    const code = j.ForeignLanguageDictionary?.RESULT?.CODE;
    if (code !== "INFO-000") throw new Error(`ForeignLanguageDictionary ${a}-${b}: ${code ?? JSON.stringify(j).slice(0, 200)}`);
    return j.ForeignLanguageDictionary;
  };
  const total = (await get(1, 1)).list_total_count;
  const rows = [];
  for (let a = 1; a <= total; a += 1000) rows.push(...(await get(a, Math.min(a + 999, total))).row);
  if (rows.length !== total) throw new Error(`행 수 불일치 ${rows.length}/${total}`);
  return rows;
}

const fromIdx = process.argv.indexOf("--from");
const rows = fromIdx > 0
  ? JSON.parse(fs.readFileSync(process.argv[fromIdx + 1], "utf8"))
  : await fetchAll(process.env.SEOUL_OPEN_DATA_KEY ?? (() => { throw new Error("SEOUL_OPEN_DATA_KEY가 없습니다"); })());

// 영문 칸 정리: 사설 영역 문자·폭 없는 문자를 지우고, 전각 `＆`는 `&`로, 가운뎃점 `・`는 쉼표로(낭독 구분자 규칙),
// 한자 병기 괄호(「(木洞棒球场)」)는 뗀다.
// 그래도 라틴 밖 문자(한글·한자·가나)가 남으면 그 행은 쓰지 않는다(시드 테스트가 같은 술어로 지킨다).
export function cleanEnglish(raw) {
  return String(raw ?? "")
    .replace(/[\uE000-\uF8FF\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/＆/g, "&")
    .replace(/\s*・\s*/g, ", ")
    .replace(/\s*\([^()]*\p{Script=Han}[^()]*\)/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}
const NON_LATIN = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\uE000-\uF8FF\u200B-\u200D\u2060\uFEFF\uFF01-\uFF5E\u30FB]/u;

const byKey = new Map();
for (const r of rows) {
  const ko = String(r.KOREAN ?? "").trim();
  const en = cleanEnglish(r.ENGLISH);
  if (!ko || !en || EXCLUDED.has(r.CATEGORY_NM) || NON_LATIN.test(en)) continue;
  const k = placeNameKey(ko);
  if (!k) continue;
  if (!byKey.has(k)) byKey.set(k, []);
  byKey.get(k).push({ tier: TIER[r.CATEGORY_NM] ?? 0, idx: Number(r.IDX), en });
}

const out = {};
for (const k of [...byKey.keys()].sort()) {
  const v = byKey.get(k);
  const best = Math.min(...v.map((x) => x.tier));
  const cand = v.filter((x) => x.tier === best);
  const count = new Map();
  for (const x of cand) count.set(x.en, (count.get(x.en) ?? 0) + 1);
  const top = Math.max(...count.values());
  const pick = cand.filter((x) => count.get(x.en) === top).sort((a, b) => a.idx - b.idx)[0];
  out[k] = pick.en;
}
fs.writeFileSync(OUT, JSON.stringify(out) + "\n");
console.log(`rows ${rows.length} → names ${Object.keys(out).length} → ${path.relative(process.cwd(), OUT)}`);
