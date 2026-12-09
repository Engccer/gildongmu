#!/usr/bin/env node
/**
 * E18 건물 주출입구 승격 실호출 게이트(로컬 전용).
 * 설계: docs/superpowers/specs/2026-12-09-e18-building-entrance-design.md §6.
 *
 * 쓰는 법: `NAVI_ENTRANCES=1`과 Blob 읽기 자격이 있는 dev 서버를 띄운 뒤
 *   node scripts/verify-navi-entrances.mjs [기준 URL, 기본 http://localhost:3000]
 *
 * ⚠ 좌표를 출력하지 않는다(보안각서 가항). 이름·출처·승격 폭만 쓴다.
 * 목적지 좌표는 카카오 키워드 검색 1위에서 얻고, 출발지는 그 북쪽 약 1km로 둔다.
 */
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000";

/** [검색어, 기대: "address" = 자료로 승격, "noAddress" = 자료로 승격하지 않음, "any" = 200이면 통과] */
const CASES = [
  ["서울특별시교육청", "address"],
  ["강남파이낸스센터", "any"],
  ["서울특별시청", "any"],
  ["코엑스", "any"],
  ["창덕궁", "noAddress"],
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
  const res = await fetch(`${base}/api/places/entrance?${params}`);
  const e = (await res.json()).entrance;
  const got = e ? e.source : "none";
  const ok =
    expect === "any" ? res.ok : expect === "noAddress" ? res.ok && got !== "address" : got === expect;
  if (!ok) fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${place.name}: ${e ? `${e.name}, ${e.source}, ${e.meters}m` : "승격 없음"}`);
}
process.exit(fail ? 1 : 0);
