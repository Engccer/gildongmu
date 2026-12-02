import type { BusArrival, BusLine, BusLineStop, BusRouteStop, BusStop, JourneyStopHit } from "../types";
import { parseServiceTime } from "../service-hours";
import { env } from "../env";
import { haversineMeters } from "../geo";

/**
 * 서울 TOPIS 시내버스 provider(ws.bus.go.kr). TAGO 미수록인 서울 전용.
 * data.go.kr 서울 버스도착정보조회(15000314)·정류소정보조회(15000303)·노선정보조회(15000193)를
 * 기존 DATA_GO_KR_API_KEY로 호출(2026-06-24 키 전파 완료). TAGO와 동일 반환 타입으로 정규화한다.
 *
 * envelope는 서울 TOPIS 형식(msgHeader.headerCd + msgBody.itemList)이라 TAGO와 다른 파서를 쓴다.
 * - headerCd "0"=정상, "4"=결과없음(정상 빈결과), "7"=인증실패, 그 외=장애.
 * - 도착 낭독 정본은 arrmsg1(완성 문장) — traTime1은 운행종료에도 비0이라 슬롯 환산 금지.
 */
type RawItem = Record<string, unknown>;

/** 서울 routeType 숫자코드 → 한글 노선유형(TAGO routetp와 동일 표기). 미매핑은 ""(가짜 분류 금지). */
export const SEOUL_ROUTE_TYPE: Readonly<Record<string, string>> = {
  "1": "공항버스",
  "2": "마을버스",
  "3": "간선버스",
  "4": "지선버스",
  "5": "순환버스",
  "6": "광역버스",
};

/** 서울 envelope에서 itemList 배열을 안전 추출. */
export function parseSeoulItems(raw: unknown): RawItem[] {
  const list = (raw as { msgBody?: { itemList?: unknown } })?.msgBody?.itemList;
  if (!list) return [];
  if (Array.isArray(list)) return list as RawItem[];
  if (typeof list === "object") return [list as RawItem];
  return [];
}

function str(v: unknown): string {
  return v == null ? "" : String(v);
}
function numF(v: unknown): number {
  if (v == null || (typeof v === "string" && v.trim() === "")) return NaN;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}
function nonNegInt(v: unknown): number {
  const n = numF(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

/** 근접 정류소 응답 → 거리 오름차순 BusStop[](도착정보는 빈 배열로 시작).
 *  cityCode는 서울 도착/경유 조회에 불필요하지만 타입 호환 위해 "seoul" 센티넬. */
export function parseSeoulStops(
  raw: unknown,
  originLat: number,
  originLng: number,
): BusStop[] {
  return parseSeoulItems(raw)
    .map((it): BusStop => {
      const lat = numF(it.gpsY); // 위도
      const lng = numF(it.gpsX); // 경도
      const arsId = str(it.arsId) || str(it.stationId);
      return {
        nodeId: arsId,
        cityCode: "seoul",
        name: str(it.stationNm),
        stopNo: str(it.arsId) !== "" ? str(it.arsId) : undefined,
        lat,
        lng,
        distanceMeters: Math.round(haversineMeters(originLat, originLng, lat, lng)),
        source: "seoul",
        arrivalStatus: "ok",
        arrivals: [],
      };
    })
    .filter((s) => s.nodeId && Number.isFinite(s.lat) && Number.isFinite(s.lng))
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

/** 한 도착 항목의 슬롯(1번째/2번째 도착 버스)을 BusArrival로 투영. 메시지·노선번호
 *  없으면 null. 저상: busType{slot} "1"=저상. routeType 숫자코드→한글(미매핑 ""). */
function slotToArrival(it: RawItem, slot: "1" | "2"): BusArrival | null {
  const message = str(it[`arrmsg${slot}`]);
  const routeNo = str(it.rtNm);
  if (!message || !routeNo) return null;
  return {
    routeId: str(it.busRouteId),
    routeNo,
    routeType: SEOUL_ROUTE_TYPE[str(it.routeType)] ?? "",
    arrivalSeconds: 0, // 서울은 arrivalMessage가 정본 — 슬롯 미사용
    prevStationCount: 0,
    lowFloor: str(it[`busType${slot}`]) === "1",
    arrivalMessage: message,
    source: "seoul",
  };
}

/** 도착정보 응답 → BusArrival[]. 서울 getStationByUid는 한 항목에 같은 노선의
 *  1번째·2번째 도착 버스를 슬롯 페어(arrmsg1·arrmsg2)로 담으므로 둘 다 투영한다
 *  (TAGO는 1버스=1항목이라 단일). arrmsg1을 완성 문장 정본으로 쓰고 API가 준 순서를
 *  보존한다(traTime1 재정렬은 운행종료·곧도착을 뒤섞으므로 금지). 슬롯2는 메시지가
 *  슬롯1과 다를 때만 추가(운행종료/운행종료 같은 중복 제거 — vehId는 운행종료에도
 *  배차가 남아 신뢰 불가라 메시지로 판정). */
export function parseSeoulArrivals(raw: unknown): BusArrival[] {
  const out: BusArrival[] = [];
  for (const it of parseSeoulItems(raw)) {
    const first = slotToArrival(it, "1");
    if (!first) continue;
    out.push(first);
    const second = slotToArrival(it, "2");
    if (second && second.arrivalMessage !== first.arrivalMessage) out.push(second);
  }
  return out;
}

/**
 * 추적 슬롯(B2) — 도착 슬롯의 vehId를 보존하고 잔여 정거장을 추출한다.
 * parseSeoulArrivals와 달리 차량 잠금·하차 카운트다운용이라 vehId가 1급 시민.
 */
export interface SeoulTrackSlot {
  /** 차량 ID 원문(잠금 복합 키 축). 없으면 null — 잠금 불가 슬롯. */
  vehicleId: string | null;
  /** 완성 문장(arrmsg — 낭독 정본). */
  message: string;
  /** 잔여 정거장(§6.2 추출): staOrd−sectOrd 구조 필드 우선, 부재 시 arrmsg 패턴. */
  remainingStops: number | null;
  lowFloor: boolean;
  /** 노선 ID 원문(busRouteId). 노선 집합 대기 폴(E76)이 항목의 노선을 밝히는 축 — 없으면 "". */
  routeId: string;
}

/**
 * arrmsg 잔여 꼬리 패턴. **잔여를 읽는 쪽과 모양을 읽는 쪽이 공유한다**(`remainingFromArrmsg` ↔
 * `parseBusArrmsg`) — 한쪽만 무는 변형이 생기면 잔여 수는 추출 실패로 null이 되고 모양 판정도
 * 미지로 떨어져 정보가 이중으로 사라진다. `/g` 없음(꼬리는 하나이고, 공유 객체에 `/g`를 붙이면
 * `lastIndex`가 호출 간에 이월된다).
 */
export const ARRMSG_REMAINING_TAIL = /\[(\d+)번째 전\]/;

/** arrmsg에서 잔여 정거장 추출 — "[4번째 전]" 패턴, "곧 도착"은 0(하차 구간 진입). */
export function remainingFromArrmsg(message: string): number | null {
  if (/^곧\s*도착/.test(message)) return 0;
  const m = message.match(ARRMSG_REMAINING_TAIL);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/** 한 항목의 슬롯 n(1·2)을 추적 슬롯으로 투영. 메시지 없으면 null. */
function slotToTrack(it: RawItem, slot: "1" | "2", staOrd: number): SeoulTrackSlot | null {
  const message = str(it[`arrmsg${slot}`]);
  if (!message) return null;
  const vehId = str(it[`vehId${slot}`]);
  const vehicleId = vehId !== "" && vehId !== "0" ? vehId : null;
  const sectOrd = numF(it[`sectOrd${slot}`]);
  // 구조 필드(staOrd − sectOrd)는 **vehId가 있는 슬롯만** 신뢰한다: 운행종료에도
  // 낡은 배차의 sectOrd가 남아 "운행종료 + 잔여 27" 같은 쓰레기 잔여를 만든다
  // (심야 실호출 2026-08-04 — traTime1 불신 교훈과 같은 계열). 음수·비유한이면
  // 패턴 폴백(§6.2 — 추출 실패는 사다리만 비활성).
  const structural =
    vehicleId !== null && Number.isFinite(staOrd) && Number.isFinite(sectOrd) && staOrd - sectOrd >= 0
      ? staOrd - sectOrd
      : null;
  return {
    vehicleId,
    message,
    remainingStops: structural ?? remainingFromArrmsg(message),
    lowFloor: str(it[`busType${slot}`]) === "1",
    routeId: str(it.busRouteId),
  };
}

/**
 * 도착 응답(getStationByUid·getArrInfoByRoute 공통 형태) → 추적 슬롯.
 * routeId를 주면 그 노선(busRouteId) 항목만, 집합을 주면 그 노선들 항목만(E76). 슬롯2는 메시지가
 * 슬롯1과 다를 때만(parseSeoulArrivals의 중복 제거 관례 동형).
 */
export function parseSeoulTrackSlots(
  raw: unknown,
  routeId?: string | ReadonlySet<string>,
): SeoulTrackSlot[] {
  const out: SeoulTrackSlot[] = [];
  for (const it of parseSeoulItems(raw)) {
    const id = str(it.busRouteId);
    if (typeof routeId === "string" ? routeId && id !== routeId : routeId && !routeId.has(id)) continue;
    const staOrd = numF(it.staOrd);
    const first = slotToTrack(it, "1", staOrd);
    if (!first) continue;
    out.push(first);
    const second = slotToTrack(it, "2", staOrd);
    if (second && second.message !== first.message) out.push(second);
  }
  return out;
}

/** 노선 경유정류소 응답 → 순번 오름차순 BusRouteStop[]. */
export function parseSeoulRouteStops(raw: unknown): BusRouteStop[] {
  return parseSeoulItems(raw)
    .map((it): BusRouteStop => ({
      nodeId: str(it.station) || str(it.arsId),
      name: str(it.stationNm),
      order: nonNegInt(it.seq),
      lat: numF(it.gpsY),
      lng: numF(it.gpsX),
    }))
    .filter((s) => s.nodeId)
    .sort((a, b) => a.order - b.order);
}

const BASE = "http://ws.bus.go.kr/api/rest";

/** 서울 TOPIS 한 오퍼레이션 호출 + 표준 envelope 반환.
 *  graceful: HTTP 실패·비정상 응답·인증/장애 headerCd는 throw(라우트 502),
 *  정상(headerCd "0")·결과없음(headerCd "4")은 통과. */
async function fetchSeoul(
  path: string,
  params: Record<string, string | number>,
  init?: RequestInit & { next?: { revalidate: number } },
): Promise<unknown> {
  const key = env.DATA_GO_KR_API_KEY!;
  const url = new URL(`${BASE}/${path}`);
  url.searchParams.set("serviceKey", key);
  url.searchParams.set("resultType", "json");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  const res = await fetch(url, init ?? { cache: "no-store" });
  if (!res.ok) throw new Error(`Seoul ${path} HTTP ${res.status}`);
  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Seoul ${path} 비정상 응답: ${text.slice(0, 200)}`);
  }
  const hdr = (data as { msgHeader?: { headerCd?: unknown; headerMsg?: unknown } })?.msgHeader;
  const code = hdr?.headerCd == null ? null : String(hdr.headerCd);
  // "0"=정상, "4"=결과없음(정상 빈결과로 통과). 그 외(7 인증실패 등)는 장애로 throw.
  // code==null(msgHeader 부재)은 실측상 ws.bus.go.kr 모든 응답에 헤더가 있어 일어나지
  // 않고(인증실패도 headerCd 7로 명시), 일어나면 itemList도 없어 빈 결과로 graceful 처리.
  if (code != null && code !== "0" && code !== "4") {
    const msg = String(hdr?.headerMsg ?? code);
    throw new Error(`Seoul ${path} headerCd ${code}: ${msg}`);
  }
  return data;
}

/** 좌표 → 근접 정류소 상위 5 + 각 정류소 도착(병렬). */
export async function fetchSeoulNearby(lat: number, lng: number): Promise<BusStop[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  const raw = await fetchSeoul("stationinfo/getStationByPos", {
    tmX: lng,
    tmY: lat,
    radius: 500,
  });
  const stops = parseSeoulStops(raw, lat, lng).slice(0, 5);
  const settled = await Promise.allSettled(
    stops.map((s) => fetchSeoul("stationinfo/getStationByUid", { arsId: s.nodeId })),
  );
  return stops.map((s, i) => {
    const r = settled[i];
    if (r.status === "rejected") {
      // 도착조회 실패 ≠ 버스 없음 — unavailable로 구분(TAGO 동형).
      console.error(`[seoul] 도착조회 실패 ${s.name}:`, r.reason);
      return { ...s, arrivalStatus: "unavailable" as const, arrivals: [] };
    }
    return { ...s, arrivalStatus: "ok" as const, arrivals: parseSeoulArrivals(r.value) };
  });
}

/** 노선 경유정류소(거의 불변 → 하루 캐시. fresh는 해석 실패 시 1회 우회, B2 §5.2). */
export async function fetchSeoulRouteStops(
  routeId: string,
  opts?: { fresh?: boolean },
): Promise<BusRouteStop[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  const raw = await fetchSeoul(
    "busRouteInfo/getStaionByRoute",
    { busRouteId: routeId },
    opts?.fresh ? { cache: "no-store" } : { next: { revalidate: 86_400 } },
  );
  return parseSeoulRouteStops(raw);
}

/** 승차 대기(B2 waiting): 정류소 전 노선 도착에서 그 노선 슬롯만(vehId 보존). */
export async function fetchSeoulWaitSlots(
  arsId: string,
  routeId: string | ReadonlySet<string>,
): Promise<{ slots: SeoulTrackSlot[]; rawCount: number }> {
  if (!env.DATA_GO_KR_API_KEY) return { slots: [], rawCount: 0 };
  const raw = await fetchSeoul("stationinfo/getStationByUid", { arsId });
  // rawCount = 노선 필터 전 도착 항목 수(§13.3 "필터 전멸" 판정 축) — 그 정류소에
  // 도착이 있는데 이 노선이 아닌 상태를 진짜 0건과 구분한다.
  return { slots: parseSeoulTrackSlots(raw, routeId), rawCount: parseSeoulItems(raw).length };
}

/**
 * 정류소에 서는 노선 목록(E76 후속 ⓔ — 재기준 집합의 후보). `getStationByUid` 항목의 `busRouteId`·`rtNm`을 응답 순서대로,
 * 같은 ID는 한 번만. ID나 번호가 빈 항목은 뺀다(대기 폴이 찾을 수 없다).
 */
export function parseSeoulStopRoutes(raw: unknown): { routeId: string; routeNo: string }[] {
  const seen = new Set<string>();
  const out: { routeId: string; routeNo: string }[] = [];
  for (const it of parseSeoulItems(raw)) {
    const routeId = str(it.busRouteId).trim();
    const routeNo = str(it.rtNm).trim();
    if (!routeId || !routeNo || seen.has(routeId)) continue;
    seen.add(routeId);
    out.push({ routeId, routeNo });
  }
  return out;
}

/** 정류소의 노선 목록(재기준 집합, E76 후속 ⓔ). 대기 폴과 같은 오퍼레이션이고 실시간이라 캐시하지 않는다. */
export async function fetchSeoulStopRoutes(arsId: string): Promise<{ routeId: string; routeNo: string }[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  return parseSeoulStopRoutes(await fetchSeoul("stationinfo/getStationByUid", { arsId }));
}

/**
 * 하차 카운트다운(B2 riding): 하차 정류소×노선 기준 도착(getArrInfoByRoute, 신규 op).
 * ord는 그 노선 경유 시퀀스에서의 하차 정류소 순번(순환·왕복 중복 대응은 서비스 몫).
 */
export async function fetchSeoulRideSlots(
  stId: string,
  routeId: string,
  ord: number,
): Promise<SeoulTrackSlot[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  const raw = await fetchSeoul("arrive/getArrInfoByRoute", {
    stId,
    busRouteId: routeId,
    ord,
  });
  return parseSeoulTrackSlots(raw);
}

/**
 * 정류장 이름 검색(E70-e spec §4.6): TOPIS `getStationByName`은 부분 일치이고 한 응답에 전부 준다(페이지 없음).
 * 좌표는 `tmX`=경도·`tmY`=위도(실측 2026-10-27). 좌표 없는 항목은 버린다. 이름 단위 하루 캐시.
 */
export function parseSeoulStopsByName(raw: unknown): JourneyStopHit[] {
  return parseSeoulItems(raw)
    .map((it): JourneyStopHit => {
      const ars = str(it.arsId);
      return {
        name: str(it.stNm),
        lat: numF(it.tmY),
        lng: numF(it.tmX),
        ...(ars !== "" && ars !== "0" ? { stopNo: ars } : {}),
        source: "seoul",
      };
    })
    .filter((s) => s.name !== "" && Number.isFinite(s.lat) && Number.isFinite(s.lng));
}

export async function searchSeoulStopsByName(q: string): Promise<JourneyStopHit[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  const raw = await fetchSeoul("stationinfo/getStationByName", { stSrch: q }, { next: { revalidate: 86_400 } });
  return parseSeoulStopsByName(raw);
}

/**
 * 노선 번호 검색 응답(`getBusRouteList`) → 노선 목록(E87). 부분 일치로 오므로 번호 대조는 호출부(`bus-route.ts`)가 한다.
 * 첫차·막차는 14자리 일시, 배차 간격 `term`은 분이다(실측 2026-11-14, 272번). 저상 첫차·막차(`firstLowTm`)는 2015년 값이 와서 읽지 않는다.
 * ⚠ 서울 밖 노선(「1003남양주」)은 첫차·막차가 둘 다 `000000`으로 온다(실측) — 자정 운행이 아니라 값이 없는 것이라 null로 둔다.
 */
export function parseSeoulRouteList(raw: unknown): BusLine[] {
  return parseSeoulItems(raw)
    .map((it): BusLine => {
      const term = numF(it.term);
      const first = parseServiceTime(str(it.firstBusTm));
      const last = parseServiceTime(str(it.lastBusTm));
      const noHours = first === 0 && last === 0;
      return {
        source: "seoul",
        routeId: str(it.busRouteId).trim(),
        routeNo: str(it.busRouteNm).trim(),
        routeType: SEOUL_ROUTE_TYPE[str(it.routeType)] ?? "",
        startStop: str(it.stStationNm).trim(),
        endStop: str(it.edStationNm).trim(),
        firstMinutes: noHours ? null : first,
        lastMinutes: noHours ? null : last,
        intervalMinutes: Number.isFinite(term) && term > 0 ? Math.round(term) : null,
      };
    })
    .filter((l) => l.routeId !== "" && l.routeNo !== "");
}

/** 노선 번호 검색(E87). 노선 목록은 거의 불변이라 하루 캐시. */
export async function searchSeoulRoutesByNo(q: string): Promise<BusLine[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  const raw = await fetchSeoul("busRouteInfo/getBusRouteList", { strSrch: q }, { next: { revalidate: 86_400 } });
  return parseSeoulRouteList(raw);
}

/** 경유 정류소 응답 → 방면(`direction`)·회차(`transYn`)를 살린 줄(E87). 좌표가 없는 정류소도 순번을 지키려고 남긴다. */
export function parseSeoulLineStops(raw: unknown): BusLineStop[] {
  return parseSeoulItems(raw)
    .map((it): BusLineStop => ({
      name: str(it.stationNm).trim(),
      order: nonNegInt(it.seq),
      lat: numF(it.gpsY),
      lng: numF(it.gpsX),
      towards: str(it.direction).trim(),
      turnaround: str(it.transYn) === "Y",
    }))
    .filter((s) => s.name !== "")
    .sort((a, b) => a.order - b.order);
}

/** 노선 경유 정류소(E87). `fetchSeoulRouteStops`와 같은 요청이라 같은 하루 캐시를 탄다. */
export async function fetchSeoulLineStops(routeId: string): Promise<BusLineStop[]> {
  if (!env.DATA_GO_KR_API_KEY) return [];
  const raw = await fetchSeoul("busRouteInfo/getStaionByRoute", { busRouteId: routeId }, { next: { revalidate: 86_400 } });
  return parseSeoulLineStops(raw);
}
