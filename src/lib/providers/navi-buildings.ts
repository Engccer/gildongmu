import { get } from "@vercel/blob";
import type { RoadKey } from "./kakao-address";

/**
 * 내비게이션용DB 건물 주출입구 조각(E18). 설계: `docs/superpowers/specs/2026-12-09-e18-building-entrance-design.md` §4.
 *
 * 자료는 보안각서(가항 좌표 표시 금지·나항 국외 반출 금지) 때문에 저장소·빌드에 넣지 않고
 * 맥에서 Vercel Blob 비공개 저장소(`icn1`)에 직접 올린다(`scripts/upload-navi-buildings.mjs`).
 * 서울 함수가 실행 중에 시군구 조각을 원본에서 직접 읽고(`useCache: false`, CDN 캐시를 거치지 않는다)
 * 인스턴스 메모리에만 둔다. ⚠ 좌표를 로그에 남기지 않는다.
 */

/** 조각 한 행: [이름, 지상층수, 위도, 경도]. 키는 `도로명|지하0/1|본번|부번`. */
export type ShardMap = Record<string, [string, number, number, number][]>;

export interface BuildingEntranceRow {
  name: string;
  floors: number;
  lat: number;
  lng: number;
}

/** 인스턴스가 들고 있는 조각 수 상한. 큰 조각이 6MB 남짓이다. */
export const NAVI_SHARD_CACHE_MAX = 8;

/** 조각 읽기. 실패는 null, 조각 없음(404)은 빈 객체. */
type ShardLoader = (sigungu: string) => Promise<ShardMap | null>;

async function loadShardFromBlob(sigungu: string): Promise<ShardMap | null> {
  try {
    const result = await get(`navi-buildings/v1/${sigungu}.json`, {
      access: "private",
      useCache: false,
    });
    if (!result) return {};
    if (result.statusCode !== 200) return null;
    return JSON.parse(await new Response(result.stream).text()) as ShardMap;
  } catch {
    console.error("[navi-buildings] 조각 읽기 실패", sigungu);
    return null;
  }
}

function shardKey(key: RoadKey): string {
  return [key.road, key.underground ? "1" : "0", key.bon, key.bu].join("|");
}

/**
 * 조각 저장소를 만든다. 반환 함수는 그 주소의 건물 행을 준다:
 * `null`=조각 읽기 실패(호출부는 카카오 후보만으로 판정), `[]`=그 주소에 행 없음.
 */
export function createNaviBuildingStore(load: ShardLoader) {
  const cache = new Map<string, ShardMap>(); // 삽입 순서 = 최근 사용 순서
  return async function find(key: RoadKey): Promise<BuildingEntranceRow[] | null> {
    let shard = cache.get(key.sigungu);
    if (shard) {
      cache.delete(key.sigungu);
    } else {
      const loaded = await load(key.sigungu);
      if (!loaded) return null; // 실패는 기억하지 않는다
      shard = loaded;
      if (cache.size >= NAVI_SHARD_CACHE_MAX) cache.delete(cache.keys().next().value!);
    }
    cache.set(key.sigungu, shard);
    return (shard[shardKey(key)] ?? []).map(([name, floors, lat, lng]) => ({ name, floors, lat, lng }));
  };
}

export const findBuildingEntrances = createNaviBuildingStore(loadShardFromBlob);
