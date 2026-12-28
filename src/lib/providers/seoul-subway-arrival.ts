import { env } from "../env";
import {
  parseStationQuery,
  stripStationDecorations,
  stripStationSuffixKeepParens,
} from "../station-match";
import { findStationsByName } from "../subway-stations";
import { isOutsideSeoulSources } from "../station-region";
import { enrichArrivalEn } from "../subway-arrival-en";
import type { SubwayArrival, SubwayStationArrivals } from "../types";

/**
 * 서울 지하철 실시간 도착 provider (서울 열린데이터광장 OA-12764, swopenapi).
 *
 * 실 API 특성 (2026-06-17 실호출 확인):
 * - http://swopenapi.seoul.go.kr/api/subway/{KEY}/json/realtimeStationArrival/{s}/{e}/{역명}
 *   (http만 제공 — https 미지원).
 * - 키는 SEOUL_SUBWAY_REALTIME_KEY(서울 "실시간 데이터 인증키", 일반키와 별도
 *   계열). 일반키(SEOUL_OPEN_DATA_KEY)로는 ERROR-338. 일 1,000회/키.
 * - **응답 envelope가 정상/에러에서 다름**:
 *   정상      { errorMessage:{ code:"INFO-000", total }, realtimeArrivalList:[...] }
 *   데이터없음 { status:500, code:"INFO-200", message:"해당하는 데이터가 없습니다." }
 *   → 정상은 errorMessage.code(중첩), 에러는 최상위 code(평면). 둘 다에서 읽는다.
 * - INFO-000 파싱 / INFO-200 → null(미커버 역, graceful) / 그 외 코드 → throw.
 *
 * graceful degrade: 키 없음 → null. 실시간이라 캐시하지 않는다(no-store).
 * 서울 도시철도(1~9호선 + 연계)만 커버 — 비서울역·코레일역은 INFO-200 → null.
 * en 로케일의 영문 역명은 swopenapi가 인식 못 해 INFO-200 → 조용히 숨김(한계).
 */

const BASE = "http://swopenapi.seoul.go.kr/api/subway";

/** 한 번에 받을 도착 건수 상한 — 한 역의 상/하행을 합쳐도 충분. */
const ROWS = 20;

/** subwayId(호선 코드) → 노선명. 서울 열린데이터광장 표준 코드. 미매핑은 undefined. */
const SUBWAY_LINES: Record<string, string> = {
  "1001": "1호선",
  "1002": "2호선",
  "1003": "3호선",
  "1004": "4호선",
  "1005": "5호선",
  "1006": "6호선",
  "1007": "7호선",
  "1008": "8호선",
  "1009": "9호선",
  "1032": "GTX-A",
  "1061": "중앙선",
  "1063": "경의중앙선",
  "1065": "공항철도",
  "1067": "경춘선",
  "1075": "수인분당선",
  "1077": "신분당선",
  "1081": "경강선",
  "1092": "우이신설선",
  "1093": "서해선",
  "1094": "신림선",
};

/** subwayId → 노선 표시명(B2 추적의 노선 필터 축 — 매핑표 공개 조회). */
export function subwayLineNameForId(subwayId: string): string | undefined {
  return SUBWAY_LINES[subwayId];
}

type RawArrival = Record<string, unknown>;

function str(v: unknown): string {
  return v == null ? "" : String(v).trim();
}

// 표시명 — 괄호·노선 토큰·"역"/"station" 접미까지 제거("강동역 5호선"→"강동").
// ⚠ 조회 키로는 쓰지 않는다(아래 resolveArrivalQueryName가 정본) — 부역명을 벗긴
// 조회는 역에 따라 INFO-200으로 위장 실패한다(천호 실측, B2 §6.3).
export const cleanName = stripStationDecorations;

/**
 * 실시간 도착 조회용 역명 해석(B2 §6.3): seed 정식 표기(부역명 포함) 우선.
 *
 * - seed 매칭(노선 힌트 병용)이 **하나의 원문 표기로 수렴**할 때만 그 표기를 쓴다.
 *   동명이역이 힌트 없이 서로 다른 표기로 갈리면 모호 — 원문 폴백(오매칭으로 다른
 *   역을 조회하는 것이 미조회보다 나쁘다).
 * - 미매칭·모호 시 노선 토큰·"역" 접미만 벗기고 **괄호는 보존**한 입력을 쓴다.
 */
export function resolveArrivalQueryName(input: string): string {
  const { lineHint } = parseStationQuery(input);
  const matches = findStationsByName(input, lineHint);
  const names = new Set(matches.map((s) => s.name));
  if (names.size === 1) return matches[0].name;
  return stripStationSuffixKeepParens(input);
}

/**
 * 응답에서 결과 코드를 읽는다 — 정상은 errorMessage.code(중첩), 에러는 최상위 code(평면).
 * swopenapi 실시간 지하철 계열(도착·열차 위치)이 같은 봉투라 위치 provider도 이것을 쓴다.
 */
export function swopenResultCode(raw: unknown): string {
  const r = raw as { errorMessage?: { code?: unknown }; code?: unknown };
  return str(r?.errorMessage?.code) || str(r?.code);
}

/** RawArrival 한 건을 SubwayArrival로 정규화. */
function toArrival(item: RawArrival): SubwayArrival {
  const seconds = Number(str(item.barvlDt));
  return {
    line: SUBWAY_LINES[str(item.subwayId)],
    direction: str(item.updnLine),
    trainLineNm: str(item.trainLineNm),
    destination: str(item.bstatnNm),
    message: str(item.arvlMsg2),
    currentLocation: str(item.arvlMsg3) || undefined,
    arrivalSeconds: Number.isFinite(seconds) ? seconds : 0,
    express: /급행/.test(str(item.btrainSttus)),
    // 열차 잠금 조인 키(B2 §4.2) — 원문 문자열 무변형, 결측은 undefined(가짜 값 금지).
    trainNo: str(item.btrainNo) || undefined,
    arrivalCode: str(item.arvlCd) || undefined,
    // 신선도 게이트 축(B2 §12.1) — 원문 보존, lag 계산은 소비 계층(transit-track).
    receivedAt: str(item.recptnDt) || undefined,
  };
}

/**
 * 실시간 도착 응답을 정규화한다.
 * - INFO-000 → SubwayStationArrivals(빈 리스트면 arrivals []).
 * - INFO-200(데이터 없음) → null(미커버 역, graceful).
 * - 그 외 코드(인증·쿼터·서버) → throw(일시 장애 ≠ 정보 없음 — 접근성 정본 원칙).
 */
export function parseSubwayArrivals(
  raw: unknown,
  stationName: string,
): SubwayStationArrivals | null {
  const code = swopenResultCode(raw);
  if (code === "INFO-200") return null; // 해당 데이터 없음 — 미커버 역
  if (code !== "INFO-000") {
    throw new Error(`서울 지하철 실시간 도착 오류: ${code || "unknown"}`);
  }
  const list = (raw as { realtimeArrivalList?: unknown }).realtimeArrivalList;
  const items = Array.isArray(list) ? (list as RawArrival[]) : [];
  return {
    stationName: cleanName(stationName),
    arrivals: items.map(toArrival),
  };
}

/**
 * `lang=en` 응답의 영문 투영(E27 §3.4) — 순수 함수 `enrichArrivalEn`에 seed 바인딩을 주입한다.
 * 한국어 필드는 불변이고 영문은 additive라 ko 소비자는 부르지 않는다.
 */
export function withArrivalsEn(result: SubwayStationArrivals | null): SubwayStationArrivals | null {
  if (!result) return null;
  return {
    ...result,
    arrivals: result.arrivals.map((a) => enrichArrivalEn(a, { findStations: findStationsByName })),
  };
}

/**
 * 역명으로 실시간 도착정보를 가져온다.
 * - 키 없음 / 빈 역명 → null(graceful).
 * - INFO-200 → null(미커버 역, 서울 도시철도 외).
 * - HTTP·네트워크·기타 코드 → throw → 라우트 502.
 * - 수도권 밖 역(`near` 좌표나 이름의 노선 힌트로 확인, A88) → null(미커버). 부르면 같은 이름의 서울 역 도착이 온다
 *   (부산 송정에 서울 5호선 송정). `near`는 역의 좌표이고 기본값이 없다 — 모르면 `undefined`를 명시한다.
 */
export async function fetchSubwayArrivals(
  stationName: string,
  near: { lat: number; lng: number } | undefined,
): Promise<SubwayStationArrivals | null> {
  const key = env.SEOUL_SUBWAY_REALTIME_KEY;
  if (!key) return null;
  if (isOutsideSeoulSources(stationName, near)) return null;
  const display = cleanName(stationName);
  if (!display) return null;

  const fetchByName = async (query: string): Promise<SubwayStationArrivals | null> => {
    const url = `${BASE}/${key}/json/realtimeStationArrival/0/${ROWS}/${encodeURIComponent(query)}`;
    // 실시간이라 캐시하지 않는다(초 단위 변동).
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`서울 지하철 실시간 도착 조회 실패: HTTP ${res.status}`);
    }
    // 표시명은 조회 표기와 무관하게 벗긴 이름(조회 키·표시명 분리, B2 §6.3).
    return parseSubwayArrivals(await res.json(), display);
  };

  // 정식 표기(부역명 포함) 우선 조회 + INFO-200이면 벗긴 표기로 1회 재조회.
  // 역마다 등록 표기가 다르다(천호는 정식만, 왕십리는 벗긴 이름도 동작 — 실측
  // 2026-08-03·04). 양방향 폴백이라 어느 쪽 표기 역도 잃지 않는다(fail-open).
  const official = resolveArrivalQueryName(stationName);
  const alias = ARRIVAL_QUERY_ALIASES[official];
  const byOwnName = async (): Promise<SubwayStationArrivals | null> => {
    const primary = await fetchByName(official);
    // 별칭이 벗긴 표기와 같으면 아래에서 이미 묻는다 — 여기서 또 물으면 같은 열차가 두 번 실린다.
    if (primary !== null || official === display || alias === display) return primary;
    return fetchByName(display);
  };
  if (!alias) return byOwnName();
  // 두 이름 모두 묻는다. 한쪽이 throw면 전체 throw(조회 실패를 0건으로 뭉개지 않는다), 둘 다 INFO-200이면 null.
  const [own, aliased] = await Promise.all([byOwnName(), fetchByName(alias)]);
  if (own === null && aliased === null) return null;
  return { stationName: display, arrivals: [...(own?.arrivals ?? []), ...(aliased?.arrivals ?? [])] };
}

/**
 * seed 이름만으로는 일부 노선이나 전체 도착이 빠지는 역 → 함께 물을 upstream 이름(E94 위원장 판정 2026-12-03).
 * 6호선 응암은 실시간 API 역 이름이 `응암순환(상선)`이라 `응암` 조회는 INFO-200이다(2026-12-03 실측, 상·하행 모두
 * `응암순환(상선)` 행으로 온다). 키는 `resolveArrivalQueryName` 결과(seed 정식 표기)다.
 */
const ARRIVAL_QUERY_ALIASES: Record<string, string> = {
  응암: "응암순환(상선)",
  // 5호선은 부역명을 붙이고 9호선은 붙이지 않는다. 한 이름만 물으면 다른 노선이 응답해 빈 응답 폴백도 돌지 않는다.
  "올림픽공원(한국체대)": "올림픽공원",
  // 노선 없이 물으면 부산 증산과 갈려 부역명 없는 이름으로 묻는데, 서울시는 부역명이 붙은 이름만 안다(INFO-200, 2026-12-28).
  증산: "증산(명지대앞)",
  // 대전 월드컵경기장과 갈리는 같은 경우다.
  월드컵경기장: "월드컵경기장(성산)",
};
