import { get } from "@vercel/blob";
import { haversineMeters } from "../geo";

/**
 * 나들이 아파트 단지 조각(E82 아파트, 원천 판정 2026-12-09: 도로명주소 건물 자료).
 * 설계: `docs/superpowers/specs/2026-12-09-e82-apartment-landmark-design.md` §5.
 *
 * 자료는 보안각서(가항 좌표 표시 금지·나항 국외 반출 금지) 때문에 저장소·빌드에 넣지 않고 맥에서 Vercel Blob 비공개 저장소
 * (`icn1`)에 올린다(`scripts/build-navi-apartments.py` → `scripts/upload-navi-buildings.mjs --prefix navi-apartments/v1`).
 * 서울 함수가 색인 하나와 시군구 조각을 원본에서 직접 읽고(`useCache: false`) 인스턴스 메모리에만 둔다.
 * ⚠ 좌표를 로그에 남기지 않는다.
 */

/** 조각 한 줄: [이름, 큰 단지 1/0, [[위도, 경도], ...]]. 이름은 빌드가 정리했다(동 꼬리 없음, 「아파트」 붙음). */
export type ApartmentRow = [string, 0 | 1, [number, number][]];
/** 색인: 시군구 → [최소 위도, 최소 경도, 최대 위도, 최대 경도](그 조각 단지 점들의 경계 상자). */
export type ApartmentIndex = Record<string, [number, number, number, number]>;

export interface NaviApartment {
  /** 조각 안에서 안정한 id(같은 자료 판본에서 같다). */
  id: string;
  name: string;
  large: boolean;
  points: [number, number][];
  /** 조회 좌표에서 가장 가까운 점까지(m). */
  distanceMeters: number;
  nearest: [number, number];
}

export const NAVI_APARTMENT_RADIUS_M = 500;
/** 인스턴스가 들고 있는 조각 수 상한. 아파트 조각은 커야 200KB 남짓이다. */
export const NAVI_APARTMENT_CACHE_MAX = 16;
const PREFIX = "navi-apartments/v1";

type Loader = (path: string) => Promise<unknown | null>;

/** 읽기 실패는 null, 없음(404)은 빈 값이 아니라 실패다 — 색인에 있는 조각이 없으면 자료가 어긋난 것이다. */
async function loadFromBlob(path: string): Promise<unknown | null> {
  try {
    const result = await get(`${PREFIX}/${path}`, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200) return null;
    return JSON.parse(await new Response(result.stream).text());
  } catch {
    console.error("[navi-apartments] 조각 읽기 실패", path);
    return null;
  }
}

/** 반경 `m`이 경계 상자에 걸치는가(위도 1도 = 111,320m 근사, 경도는 그 위도의 cos). */
function boxReaches(box: [number, number, number, number], lat: number, lng: number, m: number): boolean {
  const dLat = m / 111_320;
  const dLng = m / (111_320 * Math.cos((lat * Math.PI) / 180));
  return lat >= box[0] - dLat && lat <= box[2] + dLat && lng >= box[1] - dLng && lng <= box[3] + dLng;
}

/**
 * 단지 저장소를 만든다. 반환 함수는 반경 안 단지(가까운 점 기준)를 주고, 색인·조각 하나라도 읽지 못하면 throw한다 —
 * 일부 조각으로 「아파트 없음」을 단정하지 않는다(3-state). 실패는 기억하지 않는다(다음 조회가 다시 읽는다).
 */
export function createNaviApartmentStore(load: Loader) {
  let index: ApartmentIndex | null = null;
  const cache = new Map<string, ApartmentRow[]>(); // 삽입 순서 = 최근 사용 순서
  const inflight = new Map<string, Promise<unknown | null>>();

  function once(path: string): Promise<unknown | null> {
    let pending = inflight.get(path);
    if (!pending) {
      pending = load(path).finally(() => inflight.delete(path));
      inflight.set(path, pending);
    }
    return pending;
  }

  async function shard(code: string): Promise<ApartmentRow[]> {
    const hit = cache.get(code);
    if (hit) {
      cache.delete(code);
      cache.set(code, hit);
      return hit;
    }
    const loaded = (await once(`${code}.json`)) as ApartmentRow[] | null;
    if (!loaded) throw new Error(`아파트 조각 읽기 실패: ${code}`);
    if (cache.size >= NAVI_APARTMENT_CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(code, loaded);
    return loaded;
  }

  return async function findNear(lat: number, lng: number): Promise<NaviApartment[]> {
    if (!index) {
      const loaded = (await once("index.json")) as ApartmentIndex | null;
      if (!loaded) throw new Error("아파트 색인 읽기 실패");
      index = loaded;
    }
    const codes = Object.keys(index).filter((c) => boxReaches(index![c], lat, lng, NAVI_APARTMENT_RADIUS_M));
    const tables = await Promise.all(codes.map(shard));
    const out: NaviApartment[] = [];
    tables.forEach((rows, t) => {
      rows.forEach(([name, large, points], i) => {
        let best = Infinity;
        let nearest = points[0];
        for (const p of points) {
          const d = haversineMeters(lat, lng, p[0], p[1]);
          if (d < best) {
            best = d;
            nearest = p;
          }
        }
        if (best > NAVI_APARTMENT_RADIUS_M) return;
        out.push({ id: `${codes[t]}-${i}`, name, large: large === 1, points, distanceMeters: best, nearest });
      });
    });
    return out;
  };
}

export const findNaviApartmentsNear = createNaviApartmentStore(loadFromBlob);
