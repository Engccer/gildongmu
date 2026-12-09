#!/usr/bin/env node
/**
 * E82 나들이 아파트 단지 실호출 게이트(로컬 전용, 원천: 도로명주소 건물 자료 조각).
 * 설계: docs/superpowers/specs/2026-12-09-e82-apartment-landmark-design.md §6, 표본은 조사 RESEARCH-2026-11-16 9절의 일곱 지점.
 *
 * 쓰는 법(둘 중 하나):
 *   node scripts/verify-outing-apartments.mjs --dir <build>/apartments/v1
 *     — 업로드 전: 서버와 같은 저장소 코드(`navi-apartments.ts`)를 저장소 밖 조각 폴더에 물려 판정한다.
 *   node scripts/verify-outing-apartments.mjs [기준 URL, 기본 http://localhost:3000]
 *     — 업로드·`NAVI_APARTMENTS=1` 뒤: dev 서버의 `/api/places/around?groups=all&apartments=1`을 판정한다.
 *
 * 판정(지점마다): ① (URL 모드) 옵트인 없는 응답에 아파트 필드가 없고 `apartmentsStatus`가 ok ② 단지 1곳 이상, 모두 점 1개
 * 이상, 이름에 동 꼬리가 없고 「아파트」가 들었다 ③ 기대 단지가 그 이름으로 있고 큰 단지다.
 * ⚠ 좌표를 출력하지 않는다(이름·건수만). 외부 호출: 홍천군청 좌표 카카오 1건(+ URL 모드는 서버의 장소 조회).
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const di = process.argv.indexOf("--dir");
const dir = di > 0 ? resolve(process.argv[di + 1]) : null;
const base = dir ? null : (process.argv[2] ?? "http://localhost:3000");

const stations = JSON.parse(readFileSync("src/lib/data/subway-stations.json", "utf8"));
const station = (name, line) => {
  const s = stations.find((x) => x.name === name && x.lineName === line);
  if (!s) throw new Error(`역 없음: ${name} ${line}`);
  return { lat: s.lat, lng: s.lng };
};

/** [지점 이름, 좌표, 이름 그대로 있어야 하는 큰 단지] — 이름은 도로명주소 자료 이름에 「아파트」를 붙인 꼴. */
const POINTS = [
  ["잠실새내역", station("잠실새내", "2호선"), ["리센츠아파트", "트리지움아파트"]],
  ["노원역", station("노원", "4호선"), ["상계주공6단지아파트"]],
  ["망원역", station("망원", "6호선"), []],
  ["대전 시청역", station("시청", "대전 도시철도 1호선"), []],
  ["오목교역", station("오목교(목동운동장앞)", "5호선"), []],
  ["송파역", station("송파", "8호선"), ["헬리오시티아파트"]],
];

const DONG_TAIL = /(?:(?:^|\s)(?:[A-Za-z0-9가-힣-]*\d+[A-Za-z]?동|[A-Z가-힣]동)|\d+[A-Za-z]?동[^()]*\))$/;

async function hongcheon() {
  const line = readFileSync(".env.local", "utf8").split("\n").find((l) => l.startsWith("KAKAO_REST_API_KEY="));
  const key = line?.split("=").slice(1).join("=").replace(/"/g, "");
  const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
  url.searchParams.set("query", "홍천군청");
  url.searchParams.set("size", "1");
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` } });
  const d = (await res.json()).documents[0];
  return { lat: Number(d.y), lng: Number(d.x) };
}

let findLocal = null;
if (dir) {
  const { createJiti } = await import("jiti");
  const jiti = createJiti(import.meta.url);
  const { createNaviApartmentStore } = await jiti.import("../src/lib/providers/navi-apartments.ts");
  findLocal = createNaviApartmentStore(async (path) => JSON.parse(readFileSync(join(dir, path), "utf8")));
}

async function around(p, apartments) {
  const url = new URL("/api/places/around", base);
  url.searchParams.set("lat", String(p.lat));
  url.searchParams.set("lng", String(p.lng));
  url.searchParams.set("groups", "all");
  url.searchParams.set("limit", "100");
  if (apartments) url.searchParams.set("apartments", "1");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

POINTS.push(["홍천군청", await hongcheon(), []]);
let fail = 0;
let total = 0;
let large = 0;
for (const [label, p, expected] of POINTS) {
  const problems = [];
  let apts;
  if (findLocal) {
    apts = await findLocal(p.lat, p.lng);
  } else {
    const plain = await around(p, false);
    const body = await around(p, true);
    if ("apartments" in plain || "apartmentsStatus" in plain) problems.push("옵트인 없는 응답에 아파트 필드");
    if (body.apartmentsStatus !== "ok") problems.push(`상태 ${body.apartmentsStatus}`);
    apts = body.apartments ?? [];
  }
  if (apts.length === 0) problems.push("단지 0곳");
  for (const a of apts) {
    if (!Array.isArray(a.points) || a.points.length === 0) problems.push(`점 없음 ${a.name}`);
    if (DONG_TAIL.test(a.name)) problems.push(`동 꼬리 ${a.name}`);
    if (!a.name.includes("아파트")) problems.push(`「아파트」 없음 ${a.name}`);
  }
  for (const name of expected) {
    const hit = apts.find((a) => a.name === name);
    if (!hit) problems.push(`없음 ${name}`);
    else if (hit.large !== true) problems.push(`큰 단지 아님 ${name}`);
  }
  total += apts.length;
  const big = apts.filter((a) => a.large === true);
  large += big.length;
  const multi = apts.filter((a) => a.points.length > 1).length;
  console.log(
    `${problems.length ? "FAIL" : "PASS"} ${label}: 단지 ${apts.length}, 큰 단지 ${big.length}, 점 여럿 ${multi}`
      + ` — 큰 단지 ${big.map((a) => a.name).join(", ") || "-"}${problems.length ? ` [${problems.join("; ")}]` : ""}`,
  );
  if (problems.length) fail++;
}
console.log(`모드 ${dir ? "로컬 조각" : "서버"}, 지점 ${POINTS.length}, 실패 ${fail}, 단지 합 ${total}, 큰 단지 합 ${large}`);
process.exit(fail ? 1 : 0);
