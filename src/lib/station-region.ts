import type { StationMeta } from "./types";
import { haversineMeters } from "./geo";
import { lineHintMatches, parseStationQuery } from "./station-match";
import { findStationsByName, summarizeStation } from "./subway-stations";

/**
 * 같은 이름의 다른 도시 역 가르기(A87 첫차·막차, A88 역 정보·서울 도착·서울교통공사 시설).
 * 역 이름만으로는 시청(서울·부산·대전)·송정(서울 5호선·부산 동해선)을 가르지 못한다. 가르는 재료는 둘이다:
 * 역의 좌표(앱이 장소 좌표를 넘긴다)와 장소 이름의 노선 힌트(카카오는 수도권 밖 역을 「송정역 동해선」·
 * 「시청역 부산1호선」처럼 부른다). seed 바인딩이라 React·Next 비의존.
 */
export type MetroRegion = "capital" | "busan" | "daegu" | "daejeon" | "gwangju";

/** seed 노선명(「부산 도시철도 1호선」·「동해선」)의 운영 지역. seed는 수도권 밖 노선에 도시를 붙여 둔다. */
export function seedLineRegion(lineName: string): MetroRegion {
  const l = lineName.trim();
  if (/^부산/.test(l) || l === "동해선") return "busan";
  if (/^대구/.test(l) || l === "대경선") return "daegu";
  if (/^대전/.test(l)) return "daejeon";
  if (/^광주/.test(l)) return "gwangju";
  return "capital";
}

/**
 * 좌표가 그 역을 가리킨다고 볼 반경(m). 지역이 다른 같은 이름 역은 서로 최소 80km 떨어져 있어(seed 실측)
 * 장소 좌표와 seed 좌표의 차이(수백 m)를 넉넉히 덮고도 다른 도시와 섞이지 않는다. 이 밖이면 좌표가 그 역이
 * 아니라고 보고(사용자 위치 등) 지역으로 좁히지 않는다.
 */
export const REGION_ANCHOR_RADIUS_M = 5_000;

/** 같은 이름의 seed 역 중 좌표에서 가장 가까운 역의 지역. 반경 안에 없으면 null. */
export function regionNearStation(stationName: string, lat: number, lng: number): MetroRegion | null {
  let best: { d: number; lineName: string } | null = null;
  for (const s of findStationsByName(stationName)) {
    const d = haversineMeters(lat, lng, s.lat, s.lng);
    if (!best || d < best.d) best = { d, lineName: s.lineName };
  }
  return best && best.d <= REGION_ANCHOR_RADIUS_M ? seedLineRegion(best.lineName) : null;
}

/**
 * 요청이 가리키는 역의 지역(A88). 좌표가 그 역을 가리키면 좌표로, 아니면 노선 힌트가 수도권 밖 노선일 때만
 * 그 지역이다. 힌트 「1호선」·「5호선」은 수도권이라고 단정하지 않는다(채팅·CLI는 부산 1호선도 「1호선」이라
 * 부를 수 있다). 가리지 못하면 null — 호출부는 아무것도 빼지 않는다.
 */
export function stationRegion(
  stationName: string,
  near: { lat: number; lng: number } | undefined,
): MetroRegion | null {
  const byCoord = near ? regionNearStation(stationName, near.lat, near.lng) : null;
  if (byCoord) return byCoord;
  const { lineHint } = parseStationQuery(stationName);
  const byHint = lineHint ? seedLineRegion(lineHint) : "capital";
  return byHint === "capital" ? null : byHint;
}

/**
 * 서울 원천(서울 지하철 실시간 도착·서울교통공사 시설)이 다루지 않는 역인가. 지역이 수도권 밖으로 확인될 때만
 * 참이다. 참이면 원천을 부르지 않고 미커버(null)로 답한다 — 부르면 같은 이름의 서울 역 정보가 온다.
 */
export function isOutsideSeoulSources(
  stationName: string,
  near: { lat: number; lng: number } | undefined,
): boolean {
  const region = stationRegion(stationName, near);
  return region !== null && region !== "capital";
}

/**
 * seed 노선명 ↔ 장소 이름 노선 힌트. seed는 「부산 도시철도 1호선」·「서울 도시철도 9호선」·「인천지하철 1호선」,
 * 카카오 힌트는 「부산1호선」·「9호선」·「인천1호선」이라 `lineHintMatches`만으로는 맞지 않는다(역 정보가
 * null이 되어 구역이 통째로 사라졌다). 수도권 접두와 「(경량)도시철도」·「광역철도」·「지하철」을 떼고도 비교한다.
 * 도시 접두는 남긴다 — 「1호선」 힌트가 「부산 1호선」에 붙지 않아야 한다.
 */
export function seedLineHintMatches(lineName: string, lineHint: string): boolean {
  if (lineHintMatches(lineName, lineHint)) return true;
  const bare = lineName
    .replace(/^(서울|수도권)\s+/, "")
    .replace(/\s*(경량도시철도|도시철도|광역철도|지하철)\s*/, " ")
    .trim();
  return bare !== lineName && lineHintMatches(bare, lineHint);
}

/**
 * 역 정보(메타) 집계(A88). 지역이 가려지면 그 지역 seed 행만, 노선 힌트가 있으면 그 노선만 남긴다.
 * 그 지역에 행이 없으면 지역으로 빼지 않는다(지우면 「역 정보 없음」으로 위장한다). 좌표도 힌트도 없으면
 * 종전과 같다(노선 이름에 이미 도시가 붙어 있다).
 */
export function findStationMetaFor(
  stationName: string,
  near: { lat: number; lng: number } | undefined,
): StationMeta | null {
  let rows = findStationsByName(stationName);
  const region = stationRegion(stationName, near);
  if (region) {
    const inRegion = rows.filter((s) => seedLineRegion(s.lineName) === region);
    if (inRegion.length > 0) rows = inRegion;
  }
  const { lineHint } = parseStationQuery(stationName);
  if (lineHint) rows = rows.filter((s) => seedLineHintMatches(s.lineName, lineHint));
  return summarizeStation(rows);
}
