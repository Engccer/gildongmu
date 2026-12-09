#!/usr/bin/env node
/**
 * E18 건물 주출입구 승격 실호출 게이트(로컬 전용).
 * 설계: docs/superpowers/specs/2026-12-09-e18-building-entrance-design.md §6.
 *
 * 쓰는 법: `NAVI_ENTRANCES=1`과 Blob 읽기 자격이 있는 dev 서버를 띄운 뒤
 *   node scripts/verify-navi-entrances.mjs [기준 URL, 기본 http://localhost:3000]
 *
 * ⚠ 좌표를 출력하지 않는다(보안각서 가항). 이름·출처·승격 폭만 쓴다.
 * `noAddress`는 자료 후보가 막혀야 하는 표본이다(읽기 실패로도 통과하니 `address` 표본이 함께 통과해야 의미가 있다).
 * 목적지 좌표는 카카오 키워드 검색 1위에서 얻고, 출발지는 그 북쪽 약 1km로 둔다.
 */
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000";

/** [검색어, 기대: "address" = 자료로 승격, "noAddress" = 자료로 승격하지 않음, "any" = 200이면 통과] */
const CASES = [
  // 이름 없는 단독 건물 주소(위원장 판정 2026-12-09) — 카카오 출입구 POI 0건
  ["서울특별시교육청", "address"],
  ["강남파이낸스센터", "any"],
  ["서울특별시청", "any"],
  ["국립중앙박물관", "any"],
  // 주소의 일부(몰 안 가게·역) — 주소 공용 출입구로 옮기면 거짓 도착(리뷰 Critical 1)
  ["스타벅스 코엑스몰점", "noAddress"],
  ["강남역 2호선", "noAddress"],
  ["고속터미널역 3호선", "noAddress"],
  // 같은 주소 건물이 10채를 넘는 큰 부지(리뷰 Important 2)
  ["경복궁", "noAddress"],
  ["세브란스병원", "noAddress"],
  ["서울대학교병원", "noAddress"],
];

function kakaoKey() {
  const line = readFileSync(".env.local", "utf8").split("\n").find((l) => l.startsWith("KAKAO_REST_API_KEY="));
  return line?.split("=").slice(1).join("=").replace(/"/g, "");
}

async function firstPlace(query, key) {
  const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
  url.searchParams.set("query", query);
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` } });
  const doc = (await res.json()).documents?.[0];
  return doc ? { name: doc.place_name, lat: Number(doc.y), lng: Number(doc.x) } : null;
}

const key = kakaoKey();
let fail = 0;
for (const [query, expect] of CASES) {
  const place = await firstPlace(query, key);
  if (!place) {
    console.log(`FAIL ${query}: 검색 결과 없음`);
    fail++;
    continue;
  }
  const params = new URLSearchParams({
    name: place.name,
    lat: String(place.lat),
    lng: String(place.lng),
    fromLat: String(place.lat + 0.009),
    fromLng: String(place.lng),
  });
  const t0 = Date.now();
  const res = await fetch(`${base}/api/places/entrance?${params}`);
  const ms = Date.now() - t0;
  const e = (await res.json()).entrance;
  const got = e ? e.source : "none";
  const ok =
    expect === "any" ? res.ok : expect === "noAddress" ? res.ok && got !== "address" : got === expect;
  if (!ok) fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${place.name}: ${e ? `${e.name}, ${e.source}, ${e.meters}m` : "승격 없음"}, ${ms}ms`);
}
process.exit(fail ? 1 : 0);
