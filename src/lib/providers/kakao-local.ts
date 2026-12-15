import { roundCoord } from "../coord-round";
import { env } from "../env";
import { categoryEnField } from "../kakao-category";
import type { Place, PlaceSearchParams, PlaceSearchResult } from "../types";
import { exitNumberInDoc } from "../journey/egress";

/**
 * 카카오 로컬(Local) 키워드 검색 provider.
 *
 * 네이버 지역 검색 대비 장점 (docs/RESEARCH 참고):
 * - 페이지당 최대 15건 (네이버는 5건)
 * - 좌표가 WGS84 그대로 (변환 불필요)
 * - place_url(카카오맵 상세 페이지) 제공
 *
 * 인증: Authorization: KakaoAK {REST_API_KEY} — 서버 전용.
 * 전제: 카카오 디벨로퍼스 앱에서 카카오맵(OPEN_MAP_AND_LOCAL) 서비스 활성화.
 * 비활성 시 401 NotAuthorizedError("disabled OPEN_MAP_AND_LOCAL service") 반환.
 */

const ENDPOINT = "https://dapi.kakao.com/v2/local/search/keyword.json";

export interface KakaoLocalDocument {
  id: string;
  place_name: string;
  category_name: string;
  category_group_code: string;
  phone: string;
  address_name: string;
  road_address_name: string;
  /** 경도 (WGS84 십진 도 문자열) */
  x: string;
  /** 위도 (WGS84 십진 도 문자열) */
  y: string;
  place_url: string;
  distance: string;
}

export interface KakaoLocalResponse {
  documents: KakaoLocalDocument[];
  meta: {
    total_count: number;
    pageable_count: number;
    is_end: boolean;
  };
}

export function normalizeDocument(doc: KakaoLocalDocument): Place {
  return {
    id: `kakao-${doc.id}`,
    name: doc.place_name,
    category: doc.category_name,
    // 영문 분류(A28) — 전부 등재일 때만 키가 실린다. 판정 축은 위 원문 `category`.
    ...categoryEnField(doc.category_name),
    address: doc.address_name,
    roadAddress: doc.road_address_name,
    lat: Number(doc.y),
    lng: Number(doc.x),
    phone: doc.phone || undefined,
    link: doc.place_url || undefined,
  };
}

/**
 * 검색 URL 빌더(순수) — query·size에 더해, 좌표가 둘 다 있으면 x(경도)·y(위도)를
 * 붙인다. sort는 거리순 요청(`sort: "distance"`, 채팅) 말고는 지정하지 않는다(기본 정확도순) — 좌표가 있으면 카카오가 근접성을
 * 관련도에 블렌딩한다(실호출 확정 2026-07-20: "맥도날드"는 근처 지점 상위,
 * "경복궁"은 15km 밖에서도 본체·부속 명소 최상단). radius도 미지정(0건 위험 회피).
 */
export function buildKakaoSearchUrl(params: PlaceSearchParams): URL {
  const url = new URL(ENDPOINT);
  url.searchParams.set("query", params.query);
  const byDistance = params.sort === "distance" && params.lat != null && params.lng != null;
  url.searchParams.set("size", String(Math.min(params.limit ?? (byDistance ? 15 : 10), 15)));
  if (params.lat != null && params.lng != null) {
    url.searchParams.set("x", String(params.lng));
    url.searchParams.set("y", String(params.lat));
    if (byDistance) url.searchParams.set("sort", "distance");
  }
  return url;
}

/**
 * 출입구 POI 후보 조회(A11 목적지 승격).
 *
 * ⚠ **질의어는 `"{목적지명} 출입구"`다.** 목적지명 단독 질의는 불안정하다 — 실측에서
 * `고덕그라시움`은 게이트 6개를 주는데 실제 POI 이름인 `고덕그라시움아파트`는 0개다
 * (2026-08-16). 카카오가 출입구에 붙이는 카테고리는 `교통,수송 > 입출구`이고, 지하철
 * 출구는 `지하철출구`로 **다른 카테고리**라 오탐하지 않는다.
 *
 * ⚠ `x`/`y`에 **목적지 좌표**를 넘긴다(사용자 좌표가 아니다). 관련도 블렌딩이 타 시설
 * 혼입을 줄이고, 어느 출입구를 고를지는 서버 순수 계층(`chooseEntrance`)이 정하지
 * 응답 순위가 정하지 않는다. 좌표는 `roundCoord(…,4)`(±5.5m)로 뭉쳐 **캐시 키**가
 * 되게 한다 — 원시 좌표를 그대로 실으면 적중률이 사실상 0이라 캐시가 쿼터를 아끼지
 * 못한다(`kakao-walk` 선례).
 *
 * 1페이지(15건)만 본다. 포화된 응답에서 자격 후보가 0이면 승격하지 않는다 —
 * 2페이지 추적은 호출·지연을 배로 늘린다(명시적 판정, spec §2.1).
 */
export async function searchEntranceCandidatesKakao(
  name: string,
  dest: { lat: number; lng: number },
  signal?: AbortSignal,
): Promise<KakaoLocalDocument[]> {
  const url = new URL(ENDPOINT);
  url.searchParams.set("query", `${name} 출입구`);
  url.searchParams.set("size", "15");
  url.searchParams.set("x", roundCoord(dest.lng, 4));
  url.searchParams.set("y", roundCoord(dest.lat, 4));

  const res = await fetch(url, {
    headers: { Authorization: `KakaoAK ${env.KAKAO_REST_API_KEY}` },
    signal,
    // 출입구 POI는 정적이지만 이 엔드포인트(kakao-local)의 판정값은 300이다.
    // 같은 엔드포인트에 네 번째 캐시 수명을 새로 놓지 않는다(백로그 §9 카카오 캐시 행).
    next: { revalidate: 300 },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`카카오 출입구 검색 실패: HTTP ${res.status} ${body}`);
  }
  const data = (await res.json()) as KakaoLocalResponse;
  return data.documents;
}

export async function searchPlacesKakaoLocal(
  params: PlaceSearchParams,
  signal?: AbortSignal,
): Promise<PlaceSearchResult> {
  const url = buildKakaoSearchUrl(params);

  const res = await fetch(url, {
    headers: {
      Authorization: `KakaoAK ${env.KAKAO_REST_API_KEY}`,
    },
    signal,
    next: { revalidate: 300 },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`카카오 로컬 검색 실패: HTTP ${res.status} ${body}`);
  }

  const data = (await res.json()) as KakaoLocalResponse;
  return {
    places: data.documents.map(normalizeDocument),
    provider: "kakao-local",
    query: params.query,
  };
}

/**
 * 반경 검색 URL(E70 여정 출구·승강장 수집). `buildKakaoSearchUrl`은 radius를 일부러 받지 않는다(장소 검색은
 * 0건 위험) — 출구·승강장은 그 역 주변만 의미가 있어 반경이 곧 거르기다. 좌표 4자리는 캐시 키 안정화.
 */
export function buildKakaoRadiusSearchUrl(query: string, coord: { lat: number; lng: number }, radius: number): URL {
  const url = new URL(ENDPOINT);
  url.searchParams.set("query", query);
  url.searchParams.set("size", "15");
  url.searchParams.set("x", roundCoord(coord.lng, 4));
  url.searchParams.set("y", roundCoord(coord.lat, 4));
  url.searchParams.set("radius", String(radius));
  return url;
}

async function fetchKakaoRadius(query: string, coord: { lat: number; lng: number }, radius: number, label: string) {
  const res = await fetch(buildKakaoRadiusSearchUrl(query, coord, radius), {
    headers: { Authorization: `KakaoAK ${env.KAKAO_REST_API_KEY}` },
    // 출구·승강장은 정적이지만 카카오 응답 보관 상한(300초, 2026-10-03 위원장 판정)을 넘기지 않는다.
    next: { revalidate: 300 },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`카카오 ${label} 검색 실패: HTTP ${res.status} ${body}`);
  }
  return ((await res.json()) as KakaoLocalResponse).documents;
}

const EXIT_RADIUS_M = 800;
const EXIT_BATCH = 8;
const EXIT_MAX_NUMBER = 25;
const EXIT_MISS_STOP = 3;

/**
 * 그 번호의 출구 문서가 응답에 있는가 — 해석기(`parseExitDoc`)와 **같은 문법 하나**로 가른다(둘이 다르면 수집기는
 * "발견"으로 계속 묻는데 해석기는 전부 버려 결과가 「출구 없음」이 된다). `11번`은 1번이 아니고 `3-1번`은 3번이다.
 * 다른 것은 꼬리 하나다: 닫힌 출구(「4번출구(임시폐쇄)」)는 해석기가 버리지만 번호는 있는 것으로 센다(A85).
 */
function hasExitNumber(docs: KakaoLocalDocument[], stationDisplay: string, n: number): boolean {
  return docs.some((d) => exitNumberInDoc(d, stationDisplay)?.split("-")[0] === String(n));
}

/**
 * 지하철 출구 원시 문서 수집(E70 spec §4.4). 카카오는 출구를 번호별 질의로만 준다 — `"{역}역 출구"` 한 번은
 * 실측 10곳 모두 0건이었다(`RESEARCH-2026-10-17-e70-taxi-exit-probe.md`). `n=1..8`을 병렬로 먼저 보내고
 * 묶음 끝에서 3번 연속 미발견이 아니면 다음 묶음, `n ≤ 25`. 선정(노선·번호 해석)은 순수 계층(`journey/egress.ts`).
 * `stationDisplay`는 「역」 없는 표시 이름(`서울` — `서울역역` 질의 금지). HTTP 실패는 throw(조회 실패 ≠ 출구 없음).
 */
export async function searchSubwayExitsKakao(
  stationDisplay: string,
  coord: { lat: number; lng: number },
): Promise<KakaoLocalDocument[]> {
  const seen = new Map<string, KakaoLocalDocument>();
  let misses = 0;
  for (let start = 1; start <= EXIT_MAX_NUMBER; start += EXIT_BATCH) {
    const numbers = Array.from({ length: Math.min(EXIT_BATCH, EXIT_MAX_NUMBER - start + 1) }, (_, i) => start + i);
    const results = await Promise.all(
      numbers.map((n) => fetchKakaoRadius(`${stationDisplay}역 ${n}번출구`, coord, EXIT_RADIUS_M, "출구")),
    );
    results.forEach((docs, i) => {
      for (const d of docs) if (!seen.has(d.id)) seen.set(d.id, d);
      misses = hasExitNumber(docs, stationDisplay, numbers[i]) ? 0 : misses + 1;
    });
    if (misses >= EXIT_MISS_STOP) break;
  }
  return [...seen.values()];
}

/**
 * 택시 승강장 원시 문서(E70 spec §4.4, 판정 11). 분류가 `교통시설`·`택시`로 섞여 있어 거르기(이름에 「택시」,
 * 하차역 300m 안 최근접)는 순수 계층이 한다. 실측 10곳 중 2곳만 있다 — 0건이 정상이다.
 */
export async function searchTaxiStandsKakao(
  stationDisplay: string,
  coord: { lat: number; lng: number },
): Promise<KakaoLocalDocument[]> {
  const lists = await Promise.all(
    [`${stationDisplay}역 택시승강장`, "택시승강장"].map((q) => fetchKakaoRadius(q, coord, 500, "택시 승강장")),
  );
  const seen = new Map<string, KakaoLocalDocument>();
  for (const d of lists.flat()) if (!seen.has(d.id)) seen.set(d.id, d);
  return [...seen.values()];
}
