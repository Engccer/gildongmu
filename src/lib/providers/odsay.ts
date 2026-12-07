import { roundCoord } from "../coord-round";
import { judgeServiceStatus, kstNowMinutes, type ServiceStatus } from "../service-hours";
import { fetchServiceHoursMap, type ServiceHours } from "./bus-service-hours";
import { isNoRouteError, readOdsayError } from "./odsay-envelope";
import { findQuickExit } from "../quick-exit";
import { normalizeStationName } from "../station-match";
import { subwayLineNameEn } from "../subway-line-names";
import { toDisplayEnglish } from "../transit-name-en";
import { hasHangul } from "../format";
import {
  annotateHighlights,
  filterRoutesByMode,
  isOutside,
  SEARCH_PATH_TYPE,
  selectTransitRoutes,
  VEHICLE_OF_AXIS,
} from "./odsay-select";
import { fetchSubwayServiceHoursMap, subwayHoursKey } from "./subway-service-hours";
import { fetchOdsayJson } from "./odsay-fetch";
import { fetchExpressStopsMap } from "./odsay-express-stops";
import { attachExpressStops, expressLinesIn, type ExpressStopSet } from "../express-stops";
import {
  applyExitChoice,
  exitChoiceDeps,
  exitTargetKey,
  type ExitDecision,
  type ExitChoiceStats,
  type ExitTargetDraft,
  type ExitTargetTable,
} from "../transit-exit-choice";
import type {
  Coord,
  TransitLane,
  TransitLeg,
  TransitLegStop,
  TransitModeAxis,
  TransitRoute,
  TransitRouteResult,
  TransitVehicle,
} from "../types";

/**
 * ODsay 대중교통 길찾기 provider.
 *
 * api.odsay.com/v1/api/searchPubTransPathT 의 path/subPath 응답을
 * 길동무 자체 TransitRoute shape로 정규화해 ODsay 종속을 격리한다.
 * 정규화는 순수 함수(normalizeOdsayRoute)라 fixture로 결정적 테스트한다.
 *
 * ⚠ 필드명/단위/에러코드는 pre-merge 실호출로 확정(설계 §2). 단위는 문서 기준
 *   totalTime/sectionTime=분, payment=원, totalWalk=미터.
 */

/**
 * `lang=1`(영문) 응답은 이름 필드마다 `*Kor` 한글 병기가 붙는다(실호출 2026-08-31, 636개 이름 결측 0).
 * ⚠ 이 코드는 한글을 `*Kor`에서만 얻고, 그것이 하나라도 없으면 영문 응답을 통째로 버린다
 *   (`assertKorComplete` → ko 재조회). 영문이 한국어 자리에 들어가는 경로는 없다(E27 §3.1).
 */
interface OdsayLane {
  name?: string; // 지하철 노선명(lang=1이면 영문 — 급행 표지가 사라진다: "Line 9")
  nameKor?: string; // lang=1 한글 병기("수도권 9호선(급행)")
  busNo?: string; // 버스 번호(lang=1이면 영문 표기 "Seocho03")
  busNoKor?: string; // lang=1 한글 병기("서초03")
  busLocalBlID?: string; // 지역 사업자 노선 ID(서울은 TOPIS busRouteId와 동일 값)
  busCityCode?: number; // ODsay 도시 코드(서울=1000)
}
// 경유 정류장(passStopList) 한 항목 — 실호출 확정(2026-08-04 프로브):
// 버스는 localStationID(서울=TOPIS stId 동일값)·arsID 보유, 지하철은 stationID·이름·좌표만.
interface OdsayPassStop {
  stationID?: number | string;
  stationName?: string;
  stationNameKor?: string; // lang=1 한글 병기
  stationCityCode?: number | string;
  localStationID?: string;
  arsID?: string;
  x?: string | number; // 경도
  y?: string | number; // 위도
}
interface OdsaySubPath {
  trafficType: number; // 1=지하철, 2=버스, 3=도보
  distance?: number;
  sectionTime?: number;
  stationCount?: number;
  intervalTime?: number; // 평균 배차간격(분) — 실호출 확정(2026-07-21 길동→강남, 지하철 5·8·2호선 10/5/5)
  startName?: string;
  endName?: string;
  startNameKor?: string; // lang=1 한글 병기
  endNameKor?: string; // lang=1 한글 병기
  wayCode?: number; // 지하철 방향 1=상행·2=하행 — 실호출 양방향 확정(2026-08-01)
  /**
   * 빠른환승 문("5-2"). ⚠ **환승 leg에만** 값이 있고 하차 leg는 문자열 `"null"`이다
   * (실호출 2026-08-25 사당→구로디지털단지 `"null"`, 노원→서울역 `"10-4"`). 카카오지하철 표기와 일치.
   */
  door?: string;
  /**
   * 승차·하차 출구 번호(E25, 실호출 2026-09-02): 값은 문자열(`"2"`), 출구가 없는 쪽(환승 leg)은 **키 자체가 없다**.
   * ODsay가 출발지·목적지 좌표로 고른 출구라 첫 승차 leg의 start·마지막 하차 leg의 end에만 온다.
   */
  startExitNo?: string;
  endExitNo?: string;
  startExitX?: string | number;
  startExitY?: string | number;
  endExitX?: string | number;
  endExitY?: string | number;
  startX?: string | number;
  startY?: string | number;
  endX?: string | number;
  endY?: string | number;
  lane?: OdsayLane[];
  passStopList?: { stations?: OdsayPassStop[] };
}
interface OdsayPath {
  pathType: number;
  info: {
    totalTime: number;
    payment: number;
    totalWalk?: number;
    firstStartStation?: string;
    lastEndStation?: string;
    firstStartStationKor?: string; // lang=1 한글 병기
    lastEndStationKor?: string; // lang=1 한글 병기
  };
  subPath: OdsaySubPath[];
}

/** 응답 언어 — `en`이면 `*Kor`가 한국어 정본이고 원래 필드가 영문이다. */
type OdsayLang = "ko" | "en";

/** 한국어 자리 값의 자격: 비어 있지 않고, 한글이 있거나 영문 원본과 같은 라틴 표기(`GTX-A`·`KBS`)여야 한다. */
function isKorName(kor: unknown, en: unknown): boolean {
  if (typeof kor !== "string" || !kor.trim()) return false;
  return (typeof kor === "string" && hasHangul(kor)) || kor.trim() === String(en ?? "").trim();
}

/** 지하철 노선 한글 자리: 한글이 있거나 노선 표에 있는 라틴 표기(`GTX-A`)여야 한다. */
function isKorLine(kor: unknown): boolean {
  if (typeof kor !== "string" || !kor.trim()) return false;
  return (typeof kor === "string" && hasHangul(kor)) || subwayLineNameEn(kor) !== null;
}

/**
 * `lang=1` 응답의 `*Kor` 완전성 검증(E27 §3.1, 설계 리뷰 #1·#8·#12). 조인 키가 되는 자리 전부
 * (경로 요약 양 끝·탑승 구간 양 끝·노선/번호·경유 정류장)에 **한글이 든** `*Kor`가 있어야 한다.
 * 어긋난 첫 자리를 돌려주고(로그용), 없으면 null.
 */
export function assertKorComplete(data: OdsayResponse): string | null {
  const paths = data.result?.path;
  if (!Array.isArray(paths)) return null; // 봉투 판정은 normalizeOdsayRoutes의 몫
  for (const [pi, p] of paths.entries()) {
    if (p.info.firstStartStation && !isKorName(p.info.firstStartStationKor, p.info.firstStartStation)) return `path[${pi}].info.firstStartStationKor`;
    if (p.info.lastEndStation && !isKorName(p.info.lastEndStationKor, p.info.lastEndStation)) return `path[${pi}].info.lastEndStationKor`;
    for (const [si, sp] of p.subPath.entries()) {
      if (sp.trafficType === 3) continue;
      const at = `path[${pi}].subPath[${si}]`;
      if (!isKorName(sp.startNameKor, sp.startName)) return `${at}.startNameKor`;
      if (!isKorName(sp.endNameKor, sp.endName)) return `${at}.endNameKor`;
      const lane = sp.lane?.[0];
      // ⚠ 한글 술어만 쓰면 `GTX-A`처럼 한글 없는 정당 노선명이 결측으로 판정돼 영문을 통째로 버린다(리뷰 검출).
      if (sp.trafficType === 1 && !isKorLine(lane?.nameKor)) return `${at}.lane[0].nameKor`;
      // 버스 번호는 숫자만인 것이 정상("341")이라 한글 검사 대신 존재만 본다.
      if (sp.trafficType === 2 && !(typeof lane?.busNoKor === "string" && lane.busNoKor.trim())) {
        return `${at}.lane[0].busNoKor`;
      }
      const stations = sp.passStopList?.stations;
      if (Array.isArray(stations)) {
        for (const [ki, st] of stations.entries()) {
          if (st.stationName && !isKorName(st.stationNameKor, st.stationName)) return `${at}.passStopList.stations[${ki}].stationNameKor`;
        }
      }
    }
  }
  return null;
}
export interface OdsayResponse {
  result?: { path?: OdsayPath[] };
  /** ⚠ 객체와 배열 두 모양으로 온다. 직접 읽지 말고 readOdsayError를 쓴다 */
  error?: unknown;
}

/** 좌표 파싱 — 빈 문자열은 NaN(⚠ Number("")===0 함정, coord-param 계열). */
function coordNum(v: unknown): number {
  if (v == null || (typeof v === "string" && v.trim() === "")) return NaN;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

/** passStopList → TransitLegStop[] (좌표·이름 유효 항목만, 양 끝 포함 순서 보존). */
function toLegStops(sp: OdsaySubPath, lang: OdsayLang): TransitLegStop[] {
  const stations = sp.passStopList?.stations;
  if (!Array.isArray(stations)) return [];
  return stations.flatMap((st): TransitLegStop[] => {
    // en 응답의 한국어 정본은 `*Kor`다(완전성은 assertKorComplete가 앞서 보장했다).
    const name = String((lang === "en" ? st.stationNameKor : st.stationName) ?? "").trim();
    const nameEn = lang === "en" ? toDisplayEnglish(st.stationName) : undefined;
    const lat = coordNum(st.y);
    const lng = coordNum(st.x);
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    const stationId = st.stationID == null ? "" : String(st.stationID);
    const cityCode = st.stationCityCode == null ? "" : String(st.stationCityCode);
    return [
      {
        name,
        ...(nameEn ? { nameEn } : {}),
        ...(stationId ? { stationId } : {}),
        ...(st.localStationID ? { localId: String(st.localStationID) } : {}),
        ...(st.arsID ? { arsId: String(st.arsID) } : {}),
        ...(cityCode ? { cityCode } : {}),
        lat,
        lng,
      },
    ];
  });
}

/** 유한한 0 이상 수만 통과. 그 외는 undefined(3-state: 0으로 채우지 않는다) */
function walkDistance(v: unknown): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return undefined;
  return v;
}

/**
 * 하차역 직전 정차역 — 빠른하차 방향 판정의 유일한 단서.
 *
 * ⚠ `includeStops`와 무관하게 원본 `passStopList`에서 읽는다(그 플래그는 방출만 통제한다).
 * ⚠ 목록 마지막이 하차역인지 **확인하고** 쓴다: 순서가 뒤집혔거나 부분 목록이면
 *   "끝에서 두 번째"가 직전역이 아니고, 그때 나오는 값은 반대편 승강장 안내가 된다.
 */
function previousStopName(sp: OdsaySubPath, lang: OdsayLang): string | null {
  const stations = sp.passStopList?.stations;
  if (!Array.isArray(stations) || stations.length < 2) return null;
  const pick = (st: OdsayPassStop | undefined) =>
    String((lang === "en" ? st?.stationNameKor : st?.stationName) ?? "").trim();
  const last = pick(stations[stations.length - 1]);
  const end = String((lang === "en" ? sp.endNameKor : sp.endName) ?? "").trim();
  if (!last || !end || normalizeStationName(last) !== normalizeStationName(end)) return null;
  const previous = pick(stations[stations.length - 2]);
  return previous || null;
}

/**
 * ODsay `door` → 문. `"null"` 문자열·빈 값·미지 표기는 전부 부재(긍정 매칭만 통과, A20).
 * ⚠ `"0-0"`도 부재다(실호출 2026-09-02: 개화→김포공항 완행 leg, 다음 leg가 같은 승강장 급행) — 0번 칸은
 *   없으므로 통과시키면 "0-0 문"이 낭독된다. 칸·문 모두 1 이상만 문이다.
 */
function transferDoor(raw: unknown): string | null {
  return typeof raw === "string" && /^[1-9]\d*-[1-9]\d*$/.test(raw) ? raw : null;
}

/**
 * ODsay `startExitNo`/`endExitNo` → 출구 번호. 긍정 정규식만 통과(E25): `"null"`·빈 값·미지 표기·**0 계열**
 * (`"0"`·`"00"`·`"2-0"`, 앞자리 0)은 부재 — 0번 출구는 없다(문 번호 `"0-0"`과 같은 기준).
 */
function exitNumber(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  return /^[1-9]\d*(?:-[1-9]\d*)?$/.test(v) ? v : null;
}

/** 출구 좌표가 역 좌표에서 이 거리 안이면 참(출구는 역 부지 안이다). 좌표가 없으면 검사하지 않는다. */
const EXIT_SANITY_METERS = 1000;

function exitCoordSane(exitX: unknown, exitY: unknown, stX: unknown, stY: unknown): boolean {
  const ex = coordNum(exitX);
  const ey = coordNum(exitY);
  const sx = coordNum(stX);
  const sy = coordNum(stY);
  if (![ex, ey, sx, sy].every(Number.isFinite)) return true; // 좌표 부재는 출구 오류의 증거가 아니다
  // 위도 1도 ≈ 111km, 경도 1도 ≈ 111km × cos(lat) — 1km 문턱엔 평면 근사로 충분하다.
  const dy = (ey - sy) * 111_000;
  const dx = (ex - sx) * 111_000 * Math.cos((sy * Math.PI) / 180);
  return Math.hypot(dx, dy) <= EXIT_SANITY_METERS;
}

/**
 * 탑승 leg의 승차 종류(출구 투영용, `alightKindAt`의 대칭). 앞 subPath가 지하철에서 0m 도보로만 이어지면
 * 역내 환승(`inStation`)이고, 첫 탑승·버스 뒤·0m 아닌 도보 뒤는 역 밖 진입(`entry`)이다.
 */
function boardKindAt(subPath: OdsaySubPath[], index: number): "entry" | "inStation" {
  for (let j = index - 1; j >= 0; j--) {
    const prev = subPath[j];
    if (prev.trafficType === 3) {
      if ((prev.distance ?? 0) === 0) continue;
      return "entry";
    }
    return prev.trafficType === 1 ? "inStation" : "entry";
  }
  return "entry";
}

/**
 * 지하철 leg의 승차·하차 출구(E25). **필드 존재가 아니라 경로 문맥으로** 허용한다 — 역 밖 진입 승차에만
 * `board`, 역 밖으로 나가는 하차(`final`)에만 `alight`. ODsay가 환승 leg에 값을 채우기 시작해도 환승역에서
 * 역 밖 출구를 안내하지 않는다(설계 리뷰 #12). 둘 다 없으면 null(키 자체 부재).
 */
function exitOf(
  sp: OdsaySubPath,
  boardKind: "entry" | "inStation",
  alightKind: AlightKind,
): { board?: string; alight?: string } | null {
  const board =
    boardKind === "entry" && exitCoordSane(sp.startExitX, sp.startExitY, sp.startX, sp.startY)
      ? exitNumber(sp.startExitNo)
      : null;
  const alight =
    alightKind === "final" && exitCoordSane(sp.endExitX, sp.endExitY, sp.endX, sp.endY)
      ? exitNumber(sp.endExitNo)
      : null;
  if (!board && !alight) return null;
  return { ...(board ? { board } : {}), ...(alight ? { alight } : {}) };
}

/**
 * 탑승 leg의 하차 종류(A20). 빠른하차 값의 **소스가 종류마다 다르다**.
 * - `transfer`: ODsay가 빠른환승 문을 줬다 → 그 문 하나가 정본.
 * - `inStationTransfer`: 문은 없는데 다음 탑승이 지하철이고 그 사이 도보가 전부 역내(0m)다
 *   → seed 계단은 출구용일 수 있어 **아무것도 싣지 않는다**(거짓보다 침묵).
 * - `final`: 그 외(마지막 탑승·버스로 환승·역 밖 도보) → seed 엘리베이터·계단.
 */
type AlightKind = "transfer" | "inStationTransfer" | "final";

function alightKindAt(subPath: OdsaySubPath[], index: number): AlightKind {
  if (transferDoor(subPath[index]?.door)) return "transfer";
  for (let j = index + 1; j < subPath.length; j++) {
    const next = subPath[j];
    if (next.trafficType === 3) {
      if ((next.distance ?? 0) === 0) continue;
      return "final";
    }
    return next.trafficType === 1 ? "inStationTransfer" : "final";
  }
  return "final";
}

function quickExitFor(sp: OdsaySubPath, kind: AlightKind, lang: OdsayLang) {
  if (kind === "transfer") {
    const door = transferDoor(sp.door)!;
    return { transfer: { kind: "door" as const, doors: [door] } };
  }
  if (kind === "inStationTransfer") return null;
  const lane = sp.lane?.[0];
  // 조인 키는 한국어(en 응답은 `*Kor`) — seed·매핑표가 전부 한국어다(E27 §3.0 원칙 1).
  const lineName = lang === "en" ? lane?.nameKor : lane?.name;
  const endName = lang === "en" ? sp.endNameKor : sp.endName;
  return lineName && endName
    ? findQuickExit({
        stationName: endName,
        lineName,
        previousStopName: previousStopName(sp, lang),
      })
    : null;
}

/** 예약 노선 표기(「M4108(예약)」) — 정류소에서 그냥 탈 수 없어 노선 집합 후보가 아니다(E76). 재기준 집합(`trackSeoulLanes`)도 이 판정을 쓴다. */
export const RESERVATION_LANE = /\(예약\)/;

/**
 * 같은 정류소 쌍을 잇는 버스 노선 집합(E76, spec `2026-10-31-e76-bus-lane-set-design.md` §2).
 * 첫 항목은 `lane[0]`(= leg 자신)이고, 번호가 없거나 예약 노선이거나 앞과 같은 노선은 뺀다.
 * 둘 미만이면 null(키 부재 — 하나뿐인 집합은 `lineName`이 이미 말한다). 운행 시간 판정은 뒤 단계 몫.
 */
export function busLanesOf(sp: OdsaySubPath, lang: OdsayLang): TransitLane[] | null {
  if (sp.trafficType !== 2 || !Array.isArray(sp.lane)) return null;
  const en = lang === "en";
  const first = sp.lane[0];
  if (!String((en ? first?.busNoKor : first?.busNo) ?? "").trim()) return null;
  const seen = new Set<string>();
  const out: TransitLane[] = [];
  sp.lane.forEach((lane, i) => {
    const lineName = String((en ? lane.busNoKor : lane.busNo) ?? "").trim();
    if (!lineName) return;
    // lane[0]은 leg 자신이라 예약 표기여도 남긴다(그것을 빼면 첫 항목 = leg 계약이 깨진다).
    if (i > 0 && RESERVATION_LANE.test(lineName)) return;
    const id = lane.busLocalBlID ? String(lane.busLocalBlID) : "";
    const key = id || `name:${lineName}`;
    if (seen.has(key)) return;
    seen.add(key);
    const lineNameEn = en ? toDisplayEnglish(lane.busNo) : undefined;
    out.push({
      lineName,
      ...(lineNameEn ? { lineNameEn } : {}),
      ...(id && lane.busCityCode != null ? { serviceRouteId: id, serviceCityCode: lane.busCityCode } : {}),
    });
  });
  return out.length >= 2 ? out : null;
}

function toLeg(
  sp: OdsaySubPath,
  includeStops: boolean,
  boardKind: "entry" | "inStation",
  alightKind: AlightKind,
  lang: OdsayLang,
  includeLanes: boolean,
): TransitLeg {
  const minutes = sp.sectionTime ?? 0;
  if (sp.trafficType === 3) {
    const distanceMeters = walkDistance(sp.distance);
    // toName은 toTransitRoute가 뒤 첫 탑승 구간에서 유도해 채운다
    return { mode: "walk", minutes, ...(distanceMeters != null ? { distanceMeters } : {}) };
  }
  const mode = sp.trafficType === 1 ? "subway" : "bus";
  const lane = sp.lane?.[0];
  const stops = includeStops ? toLegStops(sp, lang) : [];
  const quickExit = mode === "subway" ? quickExitFor(sp, alightKind, lang) : null;
  // 출구 번호는 `stops`와 같은 옵트인 경계(includeStops)에만 — 낭독 소비자(웹·iOS)가 같고 CLI/MCP 미지정
  // 응답은 byte-identical을 유지한다(spec §2).
  const exit = mode === "subway" && includeStops ? exitOf(sp, boardKind, alightKind) : null;
  // 노선 집합(E76)은 `lanes=1` 옵트인에만 — 미지정 응답은 byte-identical(CLI·MCP·채팅 무변화).
  const lanes = mode === "bus" && includeLanes ? busLanesOf(sp, lang) : null;
  const en = lang === "en";
  // 한국어 정본: ko 응답은 원래 필드, en 응답은 `*Kor`(원래 필드가 영문이다).
  const lineName = mode === "subway" ? (en ? lane?.nameKor : lane?.name) : en ? lane?.busNoKor : lane?.busNo;
  const fromName = en ? sp.startNameKor : sp.startName;
  const toName = en ? sp.endNameKor : sp.endName;
  // 영문(additive, en에만): 지하철은 표(급행 보존, 미지면 부재 — ODsay 영문 폴백 없음), 버스는 영문 번호 그대로.
  const lineNameEn = !en
    ? undefined
    : mode === "subway"
      ? (subwayLineNameEn(lane?.nameKor) ?? undefined)
      : toDisplayEnglish(lane?.busNo);
  const fromNameEn = en ? toDisplayEnglish(sp.startName) : undefined;
  const toNameEn = en ? toDisplayEnglish(sp.endName) : undefined;
  return {
    mode,
    lineName,
    ...(lineNameEn ? { lineNameEn } : {}),
    fromName,
    ...(fromNameEn ? { fromNameEn } : {}),
    toName,
    ...(toNameEn ? { toNameEn } : {}),
    stationCount: sp.stationCount,
    // 0은 "정보 없음"으로 취급해 생략(3-state: 배차 0분은 존재하지 않는 값)
    intervalMinutes: sp.intervalTime || undefined,
    minutes,
    // 운행시간 조인 키. 서울은 TOPIS ID 직결, 지방은 TAGO 번호 검색 후 대조라
    // 도시 코드가 함께 필요하다(bus-service-hours가 분기).
    ...(mode === "bus" && lane?.busLocalBlID && lane?.busCityCode != null
      ? { serviceRouteId: lane.busLocalBlID, serviceCityCode: lane.busCityCode }
      : {}),
    // 지하철은 공유 식별자가 없어 (역명, 노선명, 방향)으로 시간표를 맞춘다.
    ...(mode === "subway" && sp.wayCode != null ? { serviceWayCode: sp.wayCode } : {}),
    // 옵트인 시에만 키 자체가 생긴다(미지정 응답 byte-호환, B2 §7).
    ...(stops.length > 0 ? { stops } : {}),
    // 판정 불가·미커버·시설 없음은 전부 키 부재(3-state, E5 §7).
    ...(quickExit ? { quickExit } : {}),
    ...(exit ? { exit } : {}),
    ...(lanes ? { lanes } : {}),
  };
}

/**
 * 실린 출구의 판정 대상(A85). 승차·하차 종류와 앞뒤 좌표는 0m 도보를 지우기 전 원본 `subPath`에서 읽는다.
 * 끝점이 요청 출발지·도착지인 자리는 표식만 둔다(`getTransitRoute`가 채운다). 좌표가 없으면 판정하지 않는다.
 */
function exitTargetsOf(subPath: OdsaySubPath[], index: number, leg: TransitLeg): ExitTargetDraft[] {
  const sp = subPath[index];
  const exit = leg.exit;
  if (!exit) return [];
  const coordOf = (x: unknown, y: unknown): Coord | null => {
    const lat = coordNum(y);
    const lng = coordNum(x);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  };
  const vehicleAt = (step: 1 | -1) => {
    for (let j = index + step; j >= 0 && j < subPath.length; j += step) {
      if (subPath[j].trafficType !== 3) return subPath[j];
    }
    return null;
  };
  const out: ExitTargetDraft[] = [];
  if (exit.board && leg.fromName) {
    const station = coordOf(sp.startX, sp.startY);
    const prev = vehicleAt(-1);
    const endpoint = prev ? coordOf(prev.endX, prev.endY) : "origin";
    if (station && endpoint) {
      out.push({ side: "board", stationName: leg.fromName, ...(leg.lineName ? { lineName: leg.lineName } : {}), station, endpoint, odsayExit: exit.board });
    }
  }
  if (exit.alight && leg.toName) {
    const station = coordOf(sp.endX, sp.endY);
    const next = vehicleAt(1);
    const endpoint = next ? coordOf(next.startX, next.startY) : "dest";
    if (station && endpoint) {
      out.push({ side: "alight", stationName: leg.toName, ...(leg.lineName ? { lineName: leg.lineName } : {}), station, endpoint, odsayExit: exit.alight });
    }
  }
  return out;
}

function toTransitRoute(
  path: OdsayPath,
  includeStops: boolean,
  routeKey: string,
  lang: OdsayLang,
  includeLanes: boolean,
  exitTargets?: ExitTargetTable,
): TransitRoute {
  // 거리 0 도보는 역내 환승 통로다(실호출 검증: {trafficType:3, distance:0,
  // sectionTime:1~3}). 환승은 노선 전환·transfers로 이미 표현되므로 leg
  // 리스트에서는 제외해 낭독을 간결히 한다. 단 walkMinutes(총 도보 시간)는
  // 환승 통로 시간도 실제 걷는 시간이라 필터 전 전체 도보 합으로 정직하게 센다.
  // ⚠ 하차 종류는 필터 **전** 원본 인덱스로 판정한다 — 역내 환승 통로(0m 도보)가 판정의 단서다.
  const kept = path.subPath
    .map((sp, i) => ({ sp, i, board: boardKindAt(path.subPath, i), kind: alightKindAt(path.subPath, i) }))
    .filter(({ sp }) => !(sp.trafficType === 3 && (sp.distance ?? 0) === 0));
  const legs = kept.map(({ sp, board, kind }) => toLeg(sp, includeStops, board, kind, lang, includeLanes));
  // 출구 판정 표의 자리는 지운 **뒤** 배열의 번호다(환승 통로가 낀 경로에서 원본 번호와 다르다, A85 §3.2).
  if (exitTargets) {
    kept.forEach(({ i }, legIndex) => {
      const targets = exitTargetsOf(path.subPath, i, legs[legIndex]);
      if (targets.length > 0) exitTargets.set(exitTargetKey(routeKey, legIndex), targets);
    });
  }

  // 도보 구간의 행선지 유도: 그 뒤 첫 탑승 구간의 fromName.
  // ⚠ 환승 통로 필터 **뒤**의 배열에서 돈다. 필터 전에 돌면 0m 통로가 사이에 끼어
  //   첫 도보가 환승역을 가리킨다. 뒤에 탑승 구간이 없으면(마지막 도보) 설정하지
  //   않고, 그 자리는 소비자가 목적지 의미로 채운다(spec §4.3).
  for (let i = 0; i < legs.length; i++) {
    if (legs[i].mode !== "walk") continue;
    const next = legs.slice(i + 1).find((l) => l.mode !== "walk");
    if (next?.fromName) {
      legs[i] = {
        ...legs[i],
        toName: next.fromName,
        ...(next.fromNameEn ? { toNameEn: next.fromNameEn } : {}),
      };
    }
  }

  const departNameEn = lang === "en" ? toDisplayEnglish(path.info.firstStartStation) : undefined;
  const arriveNameEn = lang === "en" ? toDisplayEnglish(path.info.lastEndStation) : undefined;
  const boardCount = legs.filter((l) => l.mode !== "walk").length;
  const walkMinutes = path.subPath
    .filter((sp) => sp.trafficType === 3)
    .reduce((sum, sp) => sum + (sp.sectionTime ?? 0), 0);
  const walkMeters = path.info.totalWalk;
  const vehicle = vehicleOf(path);
  return {
    summary: {
      totalMinutes: path.info.totalTime,
      fare: path.info.payment,
      transfers: Math.max(0, boardCount - 1),
      walkMinutes,
      ...(typeof walkMeters === "number" && Number.isFinite(walkMeters) && walkMeters >= 0 ? { walkMeters } : {}),
      departName: lang === "en" ? path.info.firstStartStationKor : path.info.firstStartStation,
      arriveName: lang === "en" ? path.info.lastEndStationKor : path.info.lastEndStation,
      ...(departNameEn ? { departNameEn } : {}),
      ...(arriveNameEn ? { arriveNameEn } : {}),
    },
    legs,
    routeKey,
    ...(vehicle ? { vehicle } : {}),
  };
}

/**
 * 한 수단만 타는 경로의 그 수단(E50 수단 축). ODsay `pathType`(1 지하철·2 버스·3 혼합)이 정본이고
 * 비도보 구간 구성과 **둘 다** 맞을 때만 인정한다 — 한쪽만 맞는 경로에 "버스만"을 붙이면 거짓 이름이다
 * (실호출 게이트 `verify-odsay-alternatives.mjs` (b)가 둘의 일치를 잰다).
 */
function vehicleOf(path: OdsayPath): TransitVehicle | undefined {
  const kinds = new Set(path.subPath.filter((sp) => sp.trafficType !== 3).map((sp) => sp.trafficType));
  if (kinds.size !== 1) return undefined;
  if (path.pathType === 2 && kinds.has(2)) return "bus";
  if (path.pathType === 1 && kinds.has(1)) return "subway";
  return undefined;
}

/**
 * ODsay 응답 → 전체 TransitRoute 배열. 경로 없음이면 null.
 *
 * ⚠ 3-state: "경로 없음"(null)과 "조회 실패"(throw)를 가른다. 종전
 *   `data.result?.path ?? []`는 result 자체가 없는 응답을 "경로 없음"으로 바꿔
 *   장애를 사용자에게 "대중교통 경로가 없습니다"로 전달했다.
 *
 * ⚠ 선정(5개)은 여기서 하지 않는다. 강등이 전체 후보에 먼저 적용돼야
 *   선정 밖의 유일한 운행 중 경로를 놓치지 않는다(spec §3.3).
 */
export function normalizeOdsayRoutes(
  data: OdsayResponse,
  opts?: { includeStops?: boolean; includeLanes?: boolean; lang?: OdsayLang; keyPrefix?: string },
): TransitRoute[] | null {
  return normalizeWithExitTargets(data, opts);
}

/** `normalizeOdsayRoutes`에 출구 판정 표(A85)를 함께 채운다. 표는 응답에 싣지 않는다. */
function normalizeWithExitTargets(
  data: OdsayResponse,
  opts?: { includeStops?: boolean; includeLanes?: boolean; lang?: OdsayLang; keyPrefix?: string },
  exitTargets?: ExitTargetTable,
): TransitRoute[] | null {
  const err = readOdsayError(data.error);
  if (err) {
    // 출·도착 700m 이내 등 "경로 없음"류는 장애가 아니라 graceful(null).
    // 그 외 오류(인증·파라미터·서버)는 throw해 라우트가 502로 정직하게 알린다.
    if (isNoRouteError(err.code)) return null;
    throw new Error(`ODsay 길찾기 오류: ${err.code} ${err.message}`);
  }
  const paths = data.result?.path;
  if (!Array.isArray(paths)) {
    throw new Error("ODsay 응답 스키마 위반: result.path가 배열이 아닙니다");
  }
  if (paths.length === 0) return null;
  return paths.map((p, i) =>
    toTransitRoute(
      p,
      opts?.includeStops === true,
      `${opts?.keyPrefix ?? "p"}${i}`,
      opts?.lang ?? "ko",
      opts?.includeLanes === true,
      exitTargets,
    ),
  );
}

function formatHHMM(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * 운행시간 판정을 leg에 싣고 경로를 강등 정렬한다(순수).
 *
 * 정렬 키는 **`outside` 유무 하나**다(A21). `unknown`은 정렬에 참여하지 않는다 — 조회 실패·
 * 미커버를 결함으로 단정하면 멀쩡한 경로가 강등되고, 선정 5개 절단과 결합하면 강등이 곧
 * 제외가 된다(TAGO 4호선 0행으로 ODsay 1순위가 사라진 실사고). 안정 정렬이라 그 밖에는
 * ODsay 추천순이 보존된다.
 *
 * ⚠ 버스·지하철 leg는 조인 키가 없어도 반드시 상태를 갖는다(조회 불가는 unknown).
 *   정렬엔 안 쓰지만 `unknown` 표기 3-state는 상태가 있어야 성립한다.
 */
/**
 * 노선 집합에서 운행 시간 밖으로 **판정된** 노선을 뺀다(E76 §2.3). 첫 항목(leg 자신)은 남긴다 — 그 상태는
 * leg의 `serviceStatus`가 이미 말하고 강등 정렬이 처리한다. 판정 불가(시간표 없음·조회 실패)는 남긴다:
 * 탈 수 있는 노선을 근거 없이 지우면 고를 수 있는 것이 사라진다(3-state). 둘 미만이 되면 키 부재.
 */
function withRunningLanes(
  leg: TransitLeg,
  lanes: TransitLane[],
  busHours: Map<string, ServiceHours>,
  nowMinutes: number,
): TransitLeg {
  const kept = lanes.filter((lane, i) => {
    if (i === 0) return true;
    const h = lane.serviceRouteId ? busHours.get(lane.serviceRouteId) : undefined;
    return !h || judgeServiceStatus(nowMinutes, h.firstMinutes, h.lastMinutes) !== "outside";
  });
  if (kept.length >= 2) return { ...leg, lanes: kept };
  const rest: TransitLeg = { ...leg };
  delete rest.lanes;
  return rest;
}

export function annotateServiceStatus(
  routes: TransitRoute[],
  busHours: Map<string, ServiceHours>,
  subwayHours: Map<string, ServiceHours>,
  nowMinutes: number,
): TransitRoute[] {
  const hoursFor = (leg: TransitLeg): ServiceHours | undefined => {
    if (leg.mode === "bus") {
      return leg.serviceRouteId ? busHours.get(leg.serviceRouteId) : undefined;
    }
    if (!leg.fromName || !leg.lineName || leg.serviceWayCode == null) return undefined;
    return subwayHours.get(
      subwayHoursKey({
        stationName: leg.fromName,
        lineName: leg.lineName,
        wayCode: leg.serviceWayCode,
      }),
    );
  };

  const annotateRoute = (route: TransitRoute): TransitRoute => ({
    ...route,
    legs: route.legs.map((leg) => {
      if (leg.mode === "walk") return leg;
      const h = hoursFor(leg);
      const status: ServiceStatus = h
        ? judgeServiceStatus(nowMinutes, h.firstMinutes, h.lastMinutes)
        : "unknown";
      const annotated: TransitLeg = {
        ...leg,
        serviceStatus: status,
        ...(h?.firstMinutes != null ? { firstServiceTime: formatHHMM(h.firstMinutes) } : {}),
        ...(h?.lastMinutes != null ? { lastServiceTime: formatHHMM(h.lastMinutes) } : {}),
      };
      return leg.lanes ? withRunningLanes(annotated, leg.lanes, busHours, nowMinutes) : annotated;
    }),
  });

  const routeRank = (route: TransitRoute): number => (isOutside(route) ? 1 : 0);

  const all = routes.map(annotateRoute);
  // 안정 정렬이라 같은 rank 안에서는 ODsay 추천순이 보존된다
  return [...all].sort((a, b) => routeRank(a) - routeRank(b));
}

/**
 * ODsay 대중교통 길찾기 조회. 경로 없으면 null, ODsay 오류/HTTP 실패면 throw.
 * HTTP·Referer·apiKey 처리는 `odsay-fetch.ts` 한 곳(급행 정차역 조회와 공용).
 * ODsay 좌표 파라미터는 SX/EX=경도(lng), SY/EY=위도(lat).
 */
async function fetchOdsay(
  origin: Coord,
  dest: Coord,
  lang: OdsayLang,
  modeAxis: TransitModeAxis | undefined,
): Promise<OdsayResponse> {
  const q = new URLSearchParams({
    SX: roundCoord(origin.lng, 4),
    SY: roundCoord(origin.lat, 4),
    EX: roundCoord(dest.lng, 4),
    EY: roundCoord(dest.lat, 4),
    OPT: "0",
  });
  // en은 `lang=1`(영문 + `*Kor` 병기). ko는 파라미터 자체가 없어 종전 URL·캐시 키와 같다(E27 §3.0 원칙 3).
  if (lang === "en") q.set("lang", "1");
  // 수단 재조회(E50)는 `SearchPathType`(1 지하철·2 버스). 없으면 파라미터 자체가 없어 종전 URL·캐시 키와 같고,
  // 있으면 URL이 달라 같은 좌표쌍 안에서도 캐시 항목이 갈린다(급행 정차역 조회 선례 `odsay-express-stops.ts`).
  if (modeAxis) q.set("SearchPathType", SEARCH_PATH_TYPE[modeAxis]);
  // 경로는 준정적, 같은 좌표쌍 캐시로 1,000회/일 쿼터를 보호.
  // 좌표는 4자리 반올림으로 캐시 키 안정화(측위마다 키가 달라지는 것 방지)
  return fetchOdsayJson<OdsayResponse>("searchPubTransPathT", q, { revalidate: 3600 });
}

/**
 * 조회·en 재조회·정규화·수단 거르기·강등까지의 **전체 후보**(선정·라벨 전).
 * 분리한 이유(E70): 지정 역 경로는 선정(`selectTransitRoutes`)이 자르기 전의 전체 후보 위에서 찾아야 한다 —
 * ODsay는 승차역을 지정받지 못해 이웃 역 승차 경로를 1순위로 줄 수 있고, 지정 역 경로는 선정 밖에 있을 수 있다.
 * 경로 없음은 null, 조회 실패는 throw. 파이프라인 순서(정규화 → 강등)는 `getTransitRoute`와 같은 계약이다.
 */
export async function getTransitCandidates(params: {
  origin: Coord;
  dest: Coord;
  includeStops?: boolean;
  /** 버스 노선 집합 옵트인(E76) — `TransitLeg.lanes`. */
  includeLanes?: boolean;
  lang?: OdsayLang;
  modeAxis?: TransitModeAxis;
}): Promise<{ ranked: TransitRoute[]; exitTargets: ExitTargetTable } | null> {
  return transitCandidates(params);
}

/**
 * 후보와 출구 판정 표(A85). 표는 응답에 싣지 않는다. 복합 경로(`journey/assemble.ts`)는 `getTransitCandidates`로 표를 받아
 * 고른 경로에 판정을 건다(§10).
 */
async function transitCandidates(
  params: Parameters<typeof getTransitCandidates>[0],
): Promise<{ ranked: TransitRoute[]; exitTargets: ExitTargetTable } | null> {
  const { origin, dest, modeAxis } = params;
  let lang: OdsayLang = params.lang ?? "ko";
  let data = await fetchOdsay(origin, dest, lang, modeAxis);
  if (lang === "en") {
    const missing = assertKorComplete(data);
    if (missing) {
      console.warn(`[odsay] lang=1 응답 *Kor 결측(${missing}) — ko로 재조회, 영문 없이 응답`);
      lang = "ko";
      data = await fetchOdsay(origin, dest, "ko", modeAxis);
    }
  }
  // 0단계 정규화(전체). 봉투 3-state는 normalizeOdsayRoutes가 담당한다.
  const exitTargets: ExitTargetTable = new Map();
  const normalized = normalizeWithExitTargets(
    data,
    {
      includeStops: params.includeStops,
      includeLanes: params.includeLanes,
      lang,
      ...(modeAxis ? { keyPrefix: modeAxis === "busOnly" ? "b" : "s" } : {}),
    },
    exitTargets,
  );
  // 수단 재조회는 ODsay 필터를 믿되 우리 판정(`vehicle`)으로 한 번 더 거른다 — 섞인 경로에 수단 이름을 붙이지 않는다.
  const routes = modeAxis ? filterRoutesByMode(normalized, VEHICLE_OF_AXIS[modeAxis]) : normalized;
  if (!routes || routes.length === 0) return null;

  // 1단계 강등(전체). ⚠ 선정보다 **먼저** 돈다: 선정 밖의 유일한 운행 중 경로를
  // 못 보는 결함을 막는다. 시간표 조회는 노선·역 단위 중복 제거 + 24시간 캐시라
  // 전체 적용 비용이 방어할 값이 아니다(spec §3.3).
  // ODsay는 출발 시각을 반영하지 않아 심야에도 주간 노선을 추천한다
  // (2026-08-01 실측: 03:58에 6개 대안 전부 운행 시간 밖). 조회가 실패해도 경로는
  // 그대로 반환한다 — 부가 정보가 본 기능을 죽이면 고치려다 더 큰 회귀가 된다.
  const allLegs = routes.flatMap((r) => r.legs);
  const refs = allLegs.flatMap((l) =>
    l.serviceRouteId && l.serviceCityCode != null
      ? [{ localId: l.serviceRouteId, cityCode: l.serviceCityCode, routeNo: l.lineName ?? "" }]
      : [],
  );
  // 노선 집합(E76)의 나머지 노선도 같은 시간표 조회를 지난다(중복 제거·24시간 캐시 — 옵트인 응답에만 생긴다).
  const laneRefs = allLegs.flatMap((l) =>
    (l.lanes ?? []).slice(1).flatMap((lane) =>
      lane.serviceRouteId && lane.serviceCityCode != null
        ? [{ localId: lane.serviceRouteId, cityCode: lane.serviceCityCode, routeNo: lane.lineName }]
        : [],
    ),
  );
  const subwayRefs = allLegs.flatMap((l) =>
    l.mode === "subway" && l.fromName && l.lineName && l.serviceWayCode != null
      ? [{ stationName: l.fromName, lineName: l.lineName, wayCode: l.serviceWayCode }]
      : [],
  );
  // 급행 정차역 집합(A16 L1)은 `stops`와 같은 옵트인 경계 — 실시간 안내의 viaStops가 stops에서 나오므로
  // 급행 판정이 성립하는 소비자가 정확히 includeStops 소비자다. 실패·미지 노선은 부재(거짓 집합보다 부재).
  const [busHours, subwayHours, expressSets] = await Promise.all([
    fetchServiceHoursMap([...refs, ...laneRefs]),
    fetchSubwayServiceHoursMap(subwayRefs),
    params.includeStops ? fetchExpressStopsMap(expressLinesIn(routes)) : new Map<string, ExpressStopSet>(),
  ]);
  const ranked = annotateServiceStatus(
    attachExpressStops(routes, expressSets),
    busHours,
    subwayHours,
    kstNowMinutes(new Date()),
  );
  return { ranked, exitTargets };
}

/** 카카오 도보 조회 하나와 출구 판정 단계 전체의 시간 상한(A85 §3.4). 넘긴 출구는 ODsay 값이다. */
export const EXIT_WALK_TIMEOUT_MS = 2_000;
export const EXIT_STAGE_TIMEOUT_MS = 4_000;

type TransitRouteParams = {
  origin: Coord;
  dest: Coord;
  /** 경유 정류장 옵트인(B2 §7) — 응답 팽창 방지 위해 웹·iOS 클라이언트만 요청. */
  includeStops?: boolean;
  /**
   * 응답 언어(E27). `en`이면 ODsay `lang=1`로 영문을 받아 `*En`에 싣는다 — 한국어 필드는 그대로다.
   * ⚠ `*Kor`가 하나라도 빠진 영문 응답은 통째로 버리고 ko로 재조회한다(fail-closed): 영문이
   *   한국어 자리에 들어가면 조인 경로가 조용히 죽는다(설계 리뷰 #1). 부재·`ko`는 종전 경로.
   */
  lang?: OdsayLang;
  /**
   * 수단 재조회(E50 판정 2) — 사용자가 버튼을 눌렀을 때만 온다. 있으면 그 수단만 타는 경로 중 **1순위 하나**를
   * `recommended`로 돌려주고(대안·재조회 제안 없음), 그런 경로가 없으면 null이다. routeKey는 본 조회와 겹치지
   * 않게 접두가 다르다(`b0`·`s0` — 클라이언트가 두 응답을 한 목록에 합친다).
   */
  modeAxis?: TransitModeAxis;
  /**
   * 버스 노선 집합 옵트인(E76) — 같은 승차·하차 정류소 쌍을 잇는 노선 전부를 `TransitLeg.lanes`에 싣는다.
   * 웹·iOS 경로 브리핑과 실시간 안내 대기 목록만 요청한다. 미지정 응답은 byte-identical.
   */
  includeLanes?: boolean;
  /**
   * 지하철 출구 번호를 실제 도보 경로로 다시 고른다(A85). ⚠ 기본값 없음 — 켜는 자리는 출구를 낭독하는 둘
   * (`/api/route/transit`의 `includeStops=1`, 채팅 안내 시작 카드)뿐이고, 켜면 카카오 호출과 최대 4초가 든다.
   * 참이 아니면 끈 것으로 본다(인자를 넘기지 않는 실호출 스크립트). 꺼진 응답은 종전과 같다.
   */
  exitChoice: boolean;
};

export async function getTransitRoute(params: TransitRouteParams): Promise<TransitRouteResult | null> {
  return (await getTransitRouteWithExitReport(params)).result;
}

/** `getTransitRoute`와 같고, 출구 판정을 했으면 그 내역을 함께 돌려준다(실호출 게이트용). */
export async function getTransitRouteWithExitReport(
  params: TransitRouteParams,
): Promise<{ result: TransitRouteResult | null; exitReport: { decisions: ExitDecision[]; stats: ExitChoiceStats } | null }> {
  const candidates = await transitCandidates(params);
  if (!candidates) return { result: null, exitReport: null };
  const { ranked, exitTargets } = candidates;
  const { modeAxis } = params;

  // 수단 재조회는 그 수단의 1순위 하나만(강등 뒤 — 운행 중인 경로가 앞선다).
  // 2단계 선정 → 3단계 라벨. 순서를 바꾸면 축의 기준점이 낡는다.
  const result: TransitRouteResult = modeAxis
    ? { recommended: ranked[0], alternatives: [], totalCandidates: ranked.length }
    : annotateHighlights(selectTransitRoutes(ranked), ranked);
  if (params.exitChoice !== true || exitTargets.size === 0) return { result, exitReport: null };

  // 출구 판정은 응답에 실리는 경로에만(호출 수).
  const chosen = await applyExitChoice(
    [result.recommended, ...result.alternatives],
    exitTargets,
    { origin: params.origin, dest: params.dest },
    exitChoiceDeps,
    { walkTimeoutMs: EXIT_WALK_TIMEOUT_MS, stageTimeoutMs: EXIT_STAGE_TIMEOUT_MS },
  );
  const { stats } = chosen;
  if (stats.judged > 0) {
    // 좌표와 역 이름은 적지 않는다.
    console.info(
      `[transit-exit] 판정 ${stats.judged} · 카카오 문장 ${stats.kakao} · 도보 비교 ${stats.distance} · ODsay 유지 ${stats.odsay}` +
        ` · 카카오 도보 ${stats.walkCalls}건 · 출구 수집 ${stats.exitLookups}역 · ${stats.ms}ms`,
    );
  }
  const [recommended, ...alternatives] = chosen.routes;
  return { result: { ...result, recommended, alternatives }, exitReport: { decisions: chosen.decisions, stats } };
}
