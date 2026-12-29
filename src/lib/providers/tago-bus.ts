import type { BusArrival, BusLine, BusLineStop, BusRouteStop, BusStop, JourneyStopHit } from "../types";
import { parseServiceTime } from "../service-hours";
import { env } from "../env";
import { haversineMeters } from "../geo";
import {
  fetchDataGoKrJson,
  readItems,
  readResultCode,
  readResultMsg,
  readTotalCount,
} from "./datagokr-envelope";

/**
 * 국토교통부 TAGO(국가대중교통정보센터) 시내버스 provider.
 *
 * 3종 data.go.kr API(인증: DATA_GO_KR_API_KEY 공유):
 * - A-2 BusSttnInfo/GetCrdntPrxmtSttnList — 좌표 근접 정류소
 * - A-1 ArvlInfo/GetSttnAcctoArvlPrearngeInfoList — 정류소별 도착예정
 * - A-3 BusRouteInfo/GetRouteAcctoThrghSttnList — 노선 경유정류소
 *
 * 2026-12-30에 새 주소로 옮겼다(옛 `*InfoInqireService`는 2027-03 말 중지 예정). 기능 이름은 첫 글자가
 * 대문자이고, 소문자로 부르면 HTTP 400이다. 응답 차이는 INTEGRATIONS §시내버스 「TAGO 새 서버」.
 *
 * envelope 모양은 공용 `datagokr-envelope`가 읽는다. 이 파일에 남은 것은 TAGO
 * 고유 정책(허용 resultCode·NODATA 통과)뿐이다. 거리 정렬은 Haversine로 직접
 * 계산한다(A-2가 거리순을 보장하지 않으므로 — 산술은 코드의 책임).
 */

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

/** 유한 실수 또는 NaN(파싱 불가 표식). */
function numF(v: unknown): number {
  if (v == null || (typeof v === "string" && v.trim() === "")) return NaN;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

/** 음수·비유한 방어 후 반올림 정수(0 이상). */
function nonNegInt(v: unknown): number {
  const n = numF(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

/** A-2 응답 → 거리 오름차순 BusStop[](도착정보는 빈 배열로 시작). */
export function parseBusStops(
  raw: unknown,
  originLat: number,
  originLng: number,
): BusStop[] {
  return readItems(raw)
    .map((it): BusStop => {
      const lat = numF(it.gpslati);
      const lng = numF(it.gpslong);
      return {
        nodeId: str(it.nodeid),
        cityCode: str(it.citycode),
        name: str(it.nodenm),
        stopNo: it.nodeno != null && str(it.nodeno) !== "" ? str(it.nodeno) : undefined,
        lat,
        lng,
        distanceMeters: Math.round(haversineMeters(originLat, originLng, lat, lng)),
        source: "tago" as const,
        arrivalStatus: "ok", // 기본값 — fetchTagoNearby가 A-1 결과로 ok/unavailable 확정
        arrivals: [],
      };
    })
    .filter((s) => s.nodeId && Number.isFinite(s.lat) && Number.isFinite(s.lng))
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

/** 노선마다 싣는 도착 차량 수. 새 서버는 뒤차를 5대까지 준다(실측 2026-12-30): 목록이 길어지지 않게 옛 서버의 최대치로 자른다. */
const MAX_ARRIVALS_PER_ROUTE = 2;

/** A-1 응답 → 도착 임박 순 BusArrival[](노선마다 가까운 {@link MAX_ARRIVALS_PER_ROUTE}대). */
export function parseBusArrivals(raw: unknown): BusArrival[] {
  const perRoute = new Map<string, number>();
  return readItems(raw)
    .map((it): BusArrival => ({
      routeId: str(it.routeid),
      routeNo: str(it.routeno),
      routeType: str(it.routetp),
      arrivalSeconds: nonNegInt(it.arrtime),
      prevStationCount: nonNegInt(it.arrprevstationcnt),
      lowFloor: str(it.vehicletp).includes("저상"),
      source: "tago" as const,
    }))
    .filter((a) => a.routeNo)
    .sort((a, b) => a.arrivalSeconds - b.arrivalSeconds)
    .filter((a) => {
      const n = (perRoute.get(a.routeId) ?? 0) + 1;
      perRoute.set(a.routeId, n);
      return n <= MAX_ARRIVALS_PER_ROUTE;
    });
}

/** A-3 응답 → 순번 오름차순 BusRouteStop[]. */
export function parseBusRouteStops(raw: unknown): BusRouteStop[] {
  return readItems(raw)
    .map((it): BusRouteStop => ({
      nodeId: str(it.nodeid),
      name: str(it.nodenm),
      order: nonNegInt(it.nodeord),
      lat: numF(it.gpslati),
      lng: numF(it.gpslong),
    }))
    .filter((s) => s.nodeId)
    .sort((a, b) => a.order - b.order);
}

// ⚠ https 필수: http는 read ETIMEDOUT hang(71초 실측 2026-08-04, 조사 §1.2와 동일
// 함정). 타임아웃은 fetchTago가 AbortSignal로 이중 방어한다.
const STN_BASE = "https://apis.data.go.kr/1613000/BusSttnInfo";
const ARV_BASE = "https://apis.data.go.kr/1613000/ArvlInfo";
const RTE_BASE = "https://apis.data.go.kr/1613000/BusRouteInfo";

/**
 * 새 서버에 도착 정보가 아직 없는 도시: 울산 26, 목포 36010, 여수 36020(실측 2026-12-30, 정류소 10곳씩 새 서버는
 * 전부 0건이고 옛 서버는 도착이 있었다). 이 도시의 0건은 「버스 없음」이 아니라 옛 서버에 다시 묻고,
 * 그것도 실패하면 조회 실패다. 새 서버가 도착을 주기 시작하면 지운다(BACKLOG §6).
 */
const ARRIVAL_GAP_CITIES = new Set(["26", "36010", "36020"]);
const LEGACY_ARV_BASE = "https://apis.data.go.kr/1613000/ArvlInfoInqireService";

/**
 * TAGO 한 오퍼레이션을 호출하고 표준 envelope JSON을 돌려준다.
 *
 * HTTP·XML·게이트웨이 방어는 공용 `fetchDataGoKrJson`이 한다. 여기 남는 것은
 * **TAGO의 resultCode 정책**뿐이다: "00"/"0" 정상, NODATA류(03)는 정상 빈결과로
 * 통과, 그 외는 throw(라우트가 502로 변환 — "조회 실패"와 "정보 없음" 구분).
 * ⚠ 코드가 없는 응답도 throw다: 새 서버는 오류를 HTTP 200 + `{"header":{"resultCode":"99"}}`로, `response` 없이
 * 준다(실측 2026-12-30, 없는 도시코드). 통과시키면 오류가 0건이 된다.
 */
async function fetchTago(
  base: string,
  op: string,
  params: Record<string, string | number>,
  init?: RequestInit & { next?: { revalidate: number } },
): Promise<unknown> {
  const key = env.DATA_GO_KR_API_KEY!;
  const url = new URL(`${base}/${op}`);
  url.searchParams.set("serviceKey", key);
  url.searchParams.set("_type", "json");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  const fetchInit = init ?? { cache: "no-store" };
  const data = await fetchDataGoKrJson(url, `TAGO ${op}`, {
    ...fetchInit,
    // hang 이중 방어(https 전환과 별개) — 폴링 소비자(B2)가 71초 행에 매달리지 않게.
    signal: AbortSignal.timeout(10_000),
  });

  const code = readResultCode(data);
  if (code !== "00" && code !== "0") {
    const msg = readResultMsg(data) ?? JSON.stringify(data).slice(0, 200);
    if (code === "03" || /NODATA|NO_?DATA/i.test(msg)) return data;
    throw new Error(`TAGO ${op} resultCode ${code}: ${msg}`);
  }
  return data;
}

/** 정류소 한 곳의 도착예정. 도착 정보가 없는 도시의 0건만 옛 서버에 다시 묻는다({@link ARRIVAL_GAP_CITIES}). */
async function fetchArrivalsAt(cityCode: string, nodeId: string): Promise<BusArrival[]> {
  const params = { cityCode, nodeId, numOfRows: 200 };
  const arrivals = parseBusArrivals(await fetchTago(ARV_BASE, "GetSttnAcctoArvlPrearngeInfoList", params));
  if (arrivals.length > 0 || !ARRIVAL_GAP_CITIES.has(cityCode)) return arrivals;
  return parseBusArrivals(await fetchTago(LEGACY_ARV_BASE, "getSttnAcctoArvlPrearngeInfoList", params));
}

/**
 * 좌표 → 근접 정류소 상위 5개 + 각 정류소 도착예정(병렬).
 * 키 없으면 빈 배열(진입점은 키 게이트로 미렌더되므로 방어적).
 */
export async function fetchTagoNearby(
  lat: number,
  lng: number,
): Promise<BusStop[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  // A-2가 근접순으로 주는 후보를 totalCount에 도달할 때까지(최대 5페이지=500건
  // 안전상한) 모은 뒤 Haversine 정렬→상위 5 cap(개정 노트 §3) — "10건만 받아 슬라이스" 금지.
  // 종료 조건에 totalCount를 쓰는 것은 A-2가 전체 건수를 준다는 실호출 확인에
  // 근거한다(공용 readTotalCount는 추출만 하고 신뢰는 보증하지 않는다).
  const PAGE = 100;
  let candidates: BusStop[] = [];
  let total = Infinity;
  for (let page = 1; candidates.length < total && page <= 5; page++) {
    const raw = await fetchTago(STN_BASE, "GetCrdntPrxmtSttnList", {
      gpsLati: lat,
      gpsLong: lng,
      numOfRows: PAGE,
      pageNo: page,
    });
    total = readTotalCount(raw);
    const pageStops = parseBusStops(raw, lat, lng); // arrivalStatus:"ok"·arrivals:[] 기본값으로
    if (pageStops.length === 0) break;
    candidates = candidates.concat(pageStops);
  }
  // 전체 후보를 모은 뒤에야 거리 정렬·상위 5 cap (부분집합 슬라이스 금지)
  const stops = candidates
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, 5);

  const settled = await Promise.allSettled(stops.map((s) => fetchArrivalsAt(s.cityCode, s.nodeId)));
  return stops.map((s, i) => {
    const r = settled[i];
    if (r.status === "rejected") {
      // 도착조회 실패 ≠ 버스 없음(개정 노트 §1) — unavailable로 구분, 빈배열로 뭉개지 않는다.
      console.error(`[tago] 도착조회 실패 ${s.name}:`, r.reason);
      return { ...s, arrivalStatus: "unavailable" as const, arrivals: [] };
    }
    return { ...s, arrivalStatus: "ok" as const, arrivals: r.value };
  });
}

/** 단일 정류소 도착예정(B2 추적 폴링) — 도착 임박 순 BusArrival[]. */
export async function fetchTagoArrivals(
  cityCode: string,
  nodeId: string,
): Promise<BusArrival[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  return fetchArrivalsAt(cityCode, nodeId);
}

/**
 * 좌표 최근접 정류소 후보(B2 §5.2 하차 정류소 해석) — A-2 첫 페이지(고정 ~700m
 * 반경, 조사 §1.2)를 거리순으로. 도착 조회는 하지 않는다(해석 전용 경량 경로).
 */
export async function fetchTagoStopsNear(lat: number, lng: number): Promise<BusStop[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  const raw = await fetchTago(STN_BASE, "GetCrdntPrxmtSttnList", {
    gpsLati: lat,
    gpsLong: lng,
    numOfRows: 100,
    pageNo: 1,
  });
  return parseBusStops(raw, lat, lng);
}

/** 노선 경유정류소(거의 불변 → 하루 캐시). */
export async function fetchBusRouteStops(
  cityCode: string,
  routeId: string,
): Promise<BusRouteStop[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  const raw = await fetchTago(
    RTE_BASE,
    "GetRouteAcctoThrghSttnList",
    { cityCode, routeId, numOfRows: 200 },
    { next: { revalidate: 86_400 } },
  );
  return parseBusRouteStops(raw);
}

/** `GetSttnNoList` 응답 → 정류장 이름 검색 건. 항목에 `citycode`가 없어 호출한 코드는 호출부가 안다. */
export function parseTagoStopsByName(raw: unknown): JourneyStopHit[] {
  return readItems(raw)
    .map((it): JourneyStopHit => ({
      name: str(it.nodenm),
      lat: numF(it.gpslati),
      lng: numF(it.gpslong),
      ...(it.nodeno != null && str(it.nodeno) !== "" ? { stopNo: str(it.nodeno) } : {}),
      source: "tago",
    }))
    .filter((s) => s.name !== "" && Number.isFinite(s.lat) && Number.isFinite(s.lng));
}

/**
 * 정류장 이름 검색(E70-e spec §4.6): `GetSttnNoList`는 부분 일치이고 요청에 좌표가 없어 첫 페이지가 가까운 순이 아니다.
 * `totalCount`에 이를 때까지 최대 5페이지(500건, `fetchTagoNearby` 선례) 모아 돌려주고, 상한에 걸려 남았으면
 * `truncated`다(정렬은 호출부가 모두 모은 뒤에). 이름(×도시) 단위 하루 캐시.
 */
export async function searchTagoStopsByName(
  cityCode: string,
  q: string,
): Promise<{ stops: JourneyStopHit[]; truncated: boolean }> {
  if (!env.DATA_GO_KR_API_KEY) return { stops: [], truncated: false };
  const PAGE = 100;
  const MAX_PAGES = 5;
  const fetchPage = (pageNo: number) =>
    fetchTago(
      STN_BASE,
      "GetSttnNoList",
      { cityCode, nodeNm: q, numOfRows: PAGE, pageNo },
      { next: { revalidate: 86_400 } },
    );
  const first = await fetchPage(1);
  const total = readTotalCount(first);
  const firstItems = readItems(first);
  if (firstItems.length === 0) return { stops: [], truncated: false };
  // 필요한 페이지는 totalCount로 정해지므로 2페이지부터 병렬이다. 중간 페이지가 실패하면 그 도시 검색 실패(throw)다:
  // 부분 페이지로 정렬하면 가까운 정류장이 빠진다.
  const pages = Math.min(MAX_PAGES, Math.ceil(total / PAGE));
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => fetchPage(i + 2)));
  const stops = [first, ...rest].flatMap(parseTagoStopsByName);
  const received = [first, ...rest].reduce<number>((n, raw) => n + readItems(raw).length, 0);
  return { stops, truncated: received < total };
}

/** TAGO 운행 시각은 값에 따라 숫자로도 온다(2200, 900): 4자리 문자열로 맞춘 뒤 읽는다(`bus-service-hours.ts`와 같은 함정). */
function tagoMinutes(v: unknown): number | null {
  if (v == null) return null;
  return parseServiceTime(typeof v === "number" ? String(v).padStart(4, "0") : String(v));
}

/**
 * 노선 번호 검색 응답(`GetRouteNoList`) → 노선 목록(E87). 부분 일치라 「1003」에 「1003(심야)」도 온다 — 번호 대조는 호출부가 한다.
 * 배차 간격은 이 응답에 없다(`fetchTagoRouteInterval`).
 */
export function parseTagoRouteList(raw: unknown, cityCode: string): BusLine[] {
  return readItems(raw)
    .map((it): BusLine => ({
      source: "tago",
      routeId: str(it.routeid).trim(),
      cityCode,
      routeNo: str(it.routeno).trim(),
      routeType: str(it.routetp).trim(),
      startStop: str(it.startnodenm).trim(),
      endStop: str(it.endnodenm).trim(),
      firstMinutes: tagoMinutes(it.startvehicletime),
      lastMinutes: tagoMinutes(it.endvehicletime),
      intervalMinutes: null,
    }))
    .filter((l) => l.routeId !== "" && l.routeNo !== "");
}

/** 노선 번호 검색(E87, 도시 단위). 하루 캐시. */
export async function searchTagoRoutesByNo(cityCode: string, routeNo: string): Promise<BusLine[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  const raw = await fetchTago(
    RTE_BASE,
    "GetRouteNoList",
    { cityCode, routeNo, numOfRows: 100, pageNo: 1 },
    { next: { revalidate: 86_400 } },
  );
  return parseTagoRouteList(raw, cityCode);
}

/**
 * 경유 정류소 응답 → 방면·회차를 붙인 줄(E87). 방면은 `updowncd`의 값이 아니라 **순번상 첫 묶음인가**로 정한다
 * (첫 정류소와 같은 값이면 종점 방면, 달라지면 기점 방면) — 코드의 0·1 뜻을 도시마다 믿지 않기 위해서다.
 * 회차 지점은 첫 묶음의 마지막 정류소이고, 묶음이 하나뿐인 노선(편도·순환)에는 없다.
 */
export function parseTagoLineStops(raw: unknown, line: { startStop: string; endStop: string }): BusLineStop[] {
  const rows = readItems(raw)
    .map((it) => ({
      name: str(it.nodenm).trim(),
      order: nonNegInt(it.nodeord),
      lat: numF(it.gpslati),
      lng: numF(it.gpslong),
      updown: str(it.updowncd),
    }))
    .filter((s) => s.name !== "")
    .sort((a, b) => a.order - b.order);
  const first = rows[0]?.updown;
  const lastOfFirst = rows.findLastIndex((r) => r.updown === first);
  const twoWay = lastOfFirst >= 0 && lastOfFirst < rows.length - 1;
  return rows.map(({ updown, ...s }, i) => ({
    ...s,
    towards: updown === first ? line.endStop : line.startStop,
    turnaround: twoWay && i === lastOfFirst,
  }));
}

/**
 * 노선 경유 정류소(E87). `truncated`는 받은 줄이 `totalCount`보다 적다는 뜻이다 — 그때 「그 정류소에 서지 않는다」고
 * 단정하면 거짓이 될 수 있어 호출부가 알린다.
 */
export async function fetchTagoLineStops(
  line: Pick<BusLine, "routeId" | "cityCode" | "startStop" | "endStop">,
): Promise<{ stops: BusLineStop[]; truncated: boolean }> {
  if (!env.DATA_GO_KR_API_KEY || !line.cityCode) return { stops: [], truncated: false };
  const raw = await fetchTago(
    RTE_BASE,
    "GetRouteAcctoThrghSttnList",
    { cityCode: line.cityCode, routeId: line.routeId, numOfRows: 500, pageNo: 1 },
    { next: { revalidate: 86_400 } },
  );
  return { stops: parseTagoLineStops(raw, line), truncated: readItems(raw).length < readTotalCount(raw) };
}

/**
 * `GetRouteInfoIem`의 평일 배차 간격(분). 0·결측·비수치는 null.
 *
 * ⚠ 새 서버는 배차 간격을 한 칸씩 밀어 준다(실측 2026-12-30, 10개 도시 40개 노선): `intervaltime`이 빠지고 평일 값이
 * `intervalsattime`에, 토요일 값이 `intervalsuntime`에 온다(대전 603번 옛 평일 13·토 17·일 18 → 새 토 13·일 17).
 * `intervaltime`이 아예 없을 때만 토요일 칸을 읽으므로, 제공처가 바로잡으면 저절로 제 칸으로 돌아간다.
 */
export function parseTagoRouteInterval(raw: unknown): number | null {
  const it = readItems(raw)[0];
  const n = numF(it && "intervaltime" in it ? it.intervaltime : it?.intervalsattime);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** 배차 간격(E87). 부가 정보라 실패해도 throw하지 않고 null이다(노선 답 전체를 죽이지 않는다). */
export async function fetchTagoRouteInterval(cityCode: string, routeId: string): Promise<number | null> {
  if (!env.DATA_GO_KR_API_KEY) return null;
  try {
    return parseTagoRouteInterval(
      await fetchTago(RTE_BASE, "GetRouteInfoIem", { cityCode, routeId }, { next: { revalidate: 86_400 } }),
    );
  } catch (e) {
    console.error("[tago] 배차 간격 조회 실패", e);
    return null;
  }
}
