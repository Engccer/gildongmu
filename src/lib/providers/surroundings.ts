import { env, hasNaviApartments } from "../env";
import { bearingDegrees, bearingToCompass8 } from "../geo/bearing";
import { haversineMeters } from "../geo";
import type { SurroundingCategory, SurroundingPlace } from "../types";
import { romanNameOf } from "../romanize";
import { stationPlaceNameEn } from "../station-name-en";
import { categoryEnField } from "../kakao-category";
import { findNaviApartmentsNear, type NaviApartment } from "./navi-apartments";

/**
 * 내 주변 둘러보기(기능 A) provider — 카카오 로컬 **카테고리 검색** 좌표 근접.
 *
 * 신규 API·게이트 없음(기존 KAKAO_REST_API_KEY). kids-places가 키워드+화이트리스트로
 * 거짓양성을 걸렀다면, 이쪽은 `category_group_code`로 검색 자체가 카테고리 정제돼
 * 노이즈가 적다. 신규 핵심은 두 좌표 간 **북 기준 8방위 방향**(bearing.ts) 산출 —
 * BlindSquare식 "어느 쪽에 뭐가 있나" 상시 인지.
 * 설계 `docs/superpowers/specs/2026-06-20-surroundings-awareness-design.md`.
 */

const ENDPOINT = "https://dapi.kakao.com/v2/local/search/category.json";
const RADIUS_METERS = 500; // 도보 즉시권 "둘러보기"
/** 서버 반환 상한 — 표시 절단(초기 10, "더 보기" +10)은 웹·iOS 클라이언트 몫(V1 소아 진료 동형). */
const SERVER_CAP = 50;

/** 카카오 category_group_code → 우리 카테고리. 여기 없는 코드는 거부(null). */
const CATEGORY_GROUPS: Record<string, SurroundingCategory> = {
  CS2: "convenience",
  SW8: "subway",
  FD6: "restaurant",
  CE7: "cafe",
  BK9: "bank",
  PM9: "pharmacy",
  HP8: "hospital",
  MT1: "mart",
  PO3: "public",
  AT4: "attraction",
  PS3: "kindergarten",
  SC4: "school",
  AC5: "academy",
  PK6: "parking",
  OL7: "gasStation",
  CT1: "culture",
  AG2: "realEstate",
  AD5: "lodging",
};

/** 현행 둘러보기 세트. 바꾸면 "내 주변 → 둘러보기"가 함께 바뀐다. */
export const DEFAULT_CATEGORY_GROUPS = [
  "CS2", "SW8", "FD6", "CE7", "BK9", "PM9", "HP8", "MT1", "PO3", "AT4",
];

/**
 * 카카오 category_group_code 전 18종. M1(부근 재구성)과 나들이(`groups=all`, E58 ②)가 쓴다.
 * 둘러보기가 10종만 받는 것은 "갈 곳 고르기"라는 목적 때문이고, M1은
 * "여기가 맞나"라 학교·유치원·주차장·문화시설이 오히려 핵심 단서다.
 */
export const ALL_CATEGORY_GROUPS = Object.keys(CATEGORY_GROUPS);

/**
 * 나들이(E58 ②, `/api/places/around?groups=all`)의 서버 상한. 18종 × 거리순 15건을 가까운 순으로 자른다.
 * 둘러보기 기본 상한(SERVER_CAP 50)과 따로 두는 이유는 나들이가 "걷는 길가"를 촘촘히 받아야 해서다 —
 * 상점 밀집 거리에서 50곳은 조회점 70~150m 안에서 끝난다(재생 측정, spec 2026-09-26 §11).
 * ⚠ iOS 미러: GildongmuKit `outingSurroundingsLimit`(100) — 값 변경 시 동조.
 */
export const OUTING_CAP = 100;

export interface KakaoCatDoc {
  id: string;
  place_name: string;
  category_name: string;
  category_group_code: string;
  phone?: string;
  x: string;
  y: string;
  place_url?: string;
  distance?: string;
  road_address_name?: string;
}

function numOrNaN(v: unknown): number {
  if (v == null) return NaN;
  const n = Number(String(v).trim());
  return Number.isFinite(n) ? n : NaN;
}

/** doc → SurroundingPlace. group code 미매핑 시 null(거짓양성 차단). */
export function normalizeSurroundingDoc(
  doc: KakaoCatDoc,
  userLat: number,
  userLng: number,
): SurroundingPlace | null {
  const category = CATEGORY_GROUPS[doc.category_group_code];
  if (!category) return null;
  const lat = Number(doc.y);
  const lng = Number(doc.x);
  const kakaoDist = numOrNaN(doc.distance);
  // distanceMeters는 항상 정수(m)로 통일 — 카카오 raw(문자열 정수)·haversine 폴백
  // 양쪽 모두 round해 필드 계약을 명확히 한다(표시는 formatDistance가 다시 round).
  const distanceMeters = Number.isNaN(kakaoDist)
    ? Math.round(haversineMeters(userLat, userLng, lat, lng))
    : Math.round(kakaoDist);
  const bearing = bearingToCompass8(bearingDegrees(userLat, userLng, lat, lng));
  const id = `kakao-${doc.id}`;
  const categoryRaw = doc.category_name ?? "";
  return {
    id,
    name: doc.place_name,
    nameRoman:
      stationPlaceNameEn({ id, name: doc.place_name, category: categoryRaw, lat, lng }) ??
      romanNameOf(doc.place_name),
    category,
    categoryRaw,
    ...categoryEnField(doc.category_name ?? ""),
    distanceMeters,
    bearing,
    lat,
    lng,
    phone: doc.phone || undefined,
    link: doc.place_url || undefined,
    roadAddress: doc.road_address_name || null,
  };
}

/** 여러 카테고리 응답 → dedupe(id)·거리순·cap. */
export function rankSurroundings(
  docLists: KakaoCatDoc[][],
  userLat: number,
  userLng: number,
  cap: number,
): SurroundingPlace[] {
  const byId = new Map<string, SurroundingPlace>();
  for (const list of docLists) {
    for (const doc of list) {
      const p = normalizeSurroundingDoc(doc, userLat, userLng);
      if (!p) continue;
      if (!byId.has(p.id)) byId.set(p.id, p);
    }
  }
  return [...byId.values()]
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, cap);
}

async function fetchKakaoCategory(
  code: string,
  lat: number,
  lng: number,
  radiusMeters: number,
): Promise<KakaoCatDoc[]> {
  const url = new URL(ENDPOINT);
  url.searchParams.set("category_group_code", code);
  url.searchParams.set("x", String(lng));
  url.searchParams.set("y", String(lat));
  url.searchParams.set("radius", String(radiusMeters));
  url.searchParams.set("sort", "distance");
  url.searchParams.set("size", "15");
  const res = await fetch(url, {
    headers: { Authorization: `KakaoAK ${env.KAKAO_REST_API_KEY}` },
    // 주변 시설은 분 단위로 생멸하지 않음 → 동일 좌표 재방문 시 카카오 호출 절감
    // (kids-places 300초 좌표-키 캐시 동형, 버스/지하철 no-store와 구분).
    next: { revalidate: 300 },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`주변 검색 실패(${code}): HTTP ${res.status} ${body}`);
  }
  const data = (await res.json()) as { documents?: KakaoCatDoc[] };
  return Array.isArray(data?.documents) ? data.documents : [];
}

/**
 * 좌표 → 내 주변 시설(카테고리 병렬 병합, 기본 10종). 키 없으면 [].
 * 부분 실패 불변식(kids-places 동형): 일부 실패 보존, 전부 실패만 throw→502.
 * `opts`는 M1 부근 재구성·나들이(`groups=all`, E58 ②)용 확장 — 미지정 호출부(둘러보기)는 동작 불변.
 */
export async function findSurroundingsNear(
  lat: number,
  lng: number,
  opts?: { groups?: string[]; radiusMeters?: number; cap?: number },
): Promise<SurroundingPlace[]> {
  if (!env.KAKAO_REST_API_KEY) return [];
  const codes = opts?.groups ?? DEFAULT_CATEGORY_GROUPS;
  const radius = opts?.radiusMeters ?? RADIUS_METERS;
  const cap = opts?.cap ?? SERVER_CAP;
  const settled = await Promise.allSettled(
    codes.map((c) => fetchKakaoCategory(c, lat, lng, radius)),
  );
  const lists: KakaoCatDoc[][] = [];
  let anyFulfilled = false;
  for (const s of settled) {
    if (s.status === "fulfilled") {
      anyFulfilled = true;
      lists.push(s.value);
    }
  }
  if (!anyFulfilled) {
    const firstRej = settled.find(
      (s): s is PromiseRejectedResult => s.status === "rejected",
    );
    throw new Error(`주변 조회 실패: ${firstRej?.reason ?? "모든 카테고리 실패"}`);
  }
  return rankSurroundings(lists, lat, lng, cap);
}

/** 카카오 검색 한 쪽의 최대 건수. 이만큼 오면 더 있을 수 있다. */
const KAKAO_PAGE_SIZE = 15;

/**
 * 좌표 → 가까운 술집. 카카오에는 술집 묶음 코드가 없고 음식점(FD6)에 섞여 있어, 식당이 빽빽한 곳에서는 가까운 식당
 * 15곳이 술집을 전부 밀어낸다(역삼역 실측: 식당 15곳이 72m 안, 첫 술집은 117m). 그래서 이름 질의 「술집」으로 따로 묻는다.
 * 실패는 throw다(호출자가 0건과 가른다).
 */
export async function findBarsNear(
  lat: number,
  lng: number,
  radiusMeters: number,
): Promise<{ places: SurroundingPlace[]; capped: boolean }> {
  const url = new URL("https://dapi.kakao.com/v2/local/search/keyword.json");
  url.searchParams.set("query", "술집");
  url.searchParams.set("category_group_code", "FD6");
  url.searchParams.set("x", String(lng));
  url.searchParams.set("y", String(lat));
  url.searchParams.set("radius", String(radiusMeters));
  url.searchParams.set("sort", "distance");
  url.searchParams.set("size", String(KAKAO_PAGE_SIZE));
  const res = await fetch(url, {
    headers: { Authorization: `KakaoAK ${env.KAKAO_REST_API_KEY}` },
    next: { revalidate: 300 },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`주변 술집 검색 실패: HTTP ${res.status} ${body}`);
  }
  const data = (await res.json()) as { documents?: KakaoCatDoc[] };
  const docs = Array.isArray(data?.documents) ? data.documents : [];
  const bars = docs.filter((d) => d.category_name.split(">").some((c) => c.trim() === "술집"));
  return {
    places: rankSurroundings([bars], lat, lng, KAKAO_PAGE_SIZE),
    capped: docs.length >= KAKAO_PAGE_SIZE,
  };
}

// ── 나들이 아파트 단지(E82, spec `docs/superpowers/specs/2026-12-09-e82-apartment-landmark-design.md` §2) ──

/**
 * 단지 한 항목: 둘러보기 장소 필드 + 점들 + 큰 단지 여부. `/api/places/around?groups=all&apartments=1`에만 싣는다
 * (CLI·MCP·채팅·둘러보기에는 싣지 않는다 — 도로명주소 자료의 보안각서 경계, spec §2).
 * ⚠ iOS 미러: GildongmuKit `OutingApartmentEntry`.
 */
export interface OutingApartmentPlace extends Omit<SurroundingPlace, "category"> {
  category: "apartment";
  /** [위도, 경도] 1개 이상. 거리·좌우 계산 전용(화면·로그에 내지 않는다). */
  points: [number, number][];
  /** 큰 단지 여부. null은 모름(이정표가 아니다). */
  large: boolean | null;
}

/** 나들이 응답에 싣는 단지 상한(가까운 순). 장소 상한 100(`OUTING_CAP`)과 따로다. */
export const OUTING_APARTMENT_CAP = 40;

/** 단지 원천 하나. 실패는 throw(라우트가 `apartmentsStatus: "error"`로 싣는다). */
export type ApartmentFinder = (lat: number, lng: number) => Promise<OutingApartmentPlace[]>;

/**
 * 켜진 단지 원천. 없으면 null — 라우트는 `apartments=1`이어도 필드를 싣지 않는다(앱은 아파트를 모르는 것으로 친다).
 * 원천은 도로명주소 건물 자료 조각이다(위원장 판정 2026-12-09, 스위치 `NAVI_APARTMENTS`).
 */
export function outingApartmentFinder(): ApartmentFinder | null {
  if (!hasNaviApartments()) return null;
  return async (lat, lng) => (await findNaviApartmentsNear(lat, lng)).map((a) => toOutingApartment(a, lat, lng));
}

/** 단지 분류 경로. 카카오 장소와 같은 꼴이라 영문 분류(`categoryEn`)도 같은 표에서 온다. */
const APARTMENT_CATEGORY_RAW = "부동산 > 주거시설 > 아파트";

/** 조각의 단지 → 응답 항목. 거리·방위는 가장 가까운 점, 대표 좌표도 그 점이다. */
export function toOutingApartment(a: NaviApartment, lat: number, lng: number): OutingApartmentPlace {
  const [nLat, nLng] = a.nearest;
  return {
    id: `apt-${a.id}`,
    name: a.name,
    nameRoman: romanNameOf(a.name),
    category: "apartment",
    categoryRaw: APARTMENT_CATEGORY_RAW,
    ...categoryEnField(APARTMENT_CATEGORY_RAW),
    distanceMeters: Math.round(a.distanceMeters),
    bearing: bearingToCompass8(bearingDegrees(lat, lng, nLat, nLng)),
    lat: nLat,
    lng: nLng,
    roadAddress: null,
    points: a.points,
    large: a.large,
  };
}
