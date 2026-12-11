import { haversineMeters } from "./geo";
import type { Coord } from "./types";
import type { BuildingEntranceRow } from "./providers/navi-buildings";

/**
 * 넓은 부지 목적지의 **출입구 승격** 판정(순수 계층).
 * 설계 정본: `docs/superpowers/specs/2026-08-16-destination-entrance-promotion-design.md`.
 *
 * 왜 필요한가: 학교·아파트단지처럼 부지가 넓으면 검색이 주는 대표 좌표가 **본관**이고
 * 도보 경로는 **정문**에서 끝난다. 그 차이가 통째로 `finalApproach` 오프셋이 되어
 * 도착 반경(15m)에 영영 못 든다(등교 실보행 2026-08-10·08-11, 56m).
 *
 * 판정은 서버가 소유한다 — Kit 미러를 만들지 않는다. 클라이언트는 좌표 하나를 받는다.
 */

/** 카카오 키워드 응답 한 건 중 이 판정이 읽는 부분. */
export interface EntranceCandidate {
  name: string;
  category: string;
  lat: number;
  lng: number;
}

/**
 * 승격 결과. `meters`는 대표 좌표에서 출입구까지의 거리(= 승격 폭).
 * `source`는 카카오 출입구 POI인지 내비게이션용DB 건물 주출입구(E18)인지다(additive).
 */
export interface EntranceMatch {
  name: string;
  lat: number;
  lng: number;
  meters: number;
  source: "kakao" | "address";
}

/**
 * 자격·이득 게이트 상수(§2·§3.1). **셋 다 잠정값이고 실보행 재판정 대상이다.**
 * 도착 반경(15m)과 달리 이것들은 "승격이 이득인가"라는 다른 축이라 동결 대상이 아니다.
 */
export const ENTRANCE_MAX_PROMOTION_M = 300;
export const ENTRANCE_MIN_ORIGIN_DISTANCE_M = 200;
/** 거리 동률 판정 폭(m). 이 안이면 이름으로 결정론적으로 가른다. */
const TIE_METERS = 1;

/**
 * 같은 주소의 건물(행 전체)이 이보다 많으면 자료 후보를 내지 않는다(E18, 잠정값).
 * 궁궐·대학·큰 병원처럼 부지가 큰 곳은 카카오 정문 계열이 맡는다.
 */
export const NAVI_MAX_BUILDINGS_PER_ADDRESS = 10;

/** 자료 후보 이름의 꼬리. 자료의 열 이름(주출입구) 그대로다. */
const ADDRESS_ENTRANCE_SUFFIX = "주출입구";

/**
 * 목적지 이름이 이미 출입구인가(승격본으로 다시 조회하는 경로). 그렇다면 자료 후보를 내지 않는다 —
 * 카카오 쪽 멱등성(잔여가 비면 후보 아님)과 짝이다. 그렇지 않으면 `X 정문`의 주소가 학교라서
 * 안쪽 건물 문으로 다시 옮겨 가고, `X 주출입구 주출입구`가 생긴다.
 */
const ENDS_AS_ENTRANCE = /(?:정문|후문|측문|쪽문|[동서남북]{1,2}\d*문|\d+문|출입구\d*|입구|게이트\d*(?:-\d+)?|gate\d*)$/;

/** 카카오가 출입구 POI에 붙이는 카테고리 조각. 지하철 출구는 `지하철출구`로 다르다. */
const ENTRANCE_CATEGORY = "입출구";

/** `haversineMeters`가 스칼라 4개를 받으므로 좌표 쌍으로 감싼다(호출부 가독). */
function metersBetween(a: Coord, b: Coord): number {
  return haversineMeters(a.lat, a.lng, b.lat, b.lng);
}

/**
 * 이름 정규화 — **조건 2(접두)와 조건 3(잔여)에 같은 것을 쓴다.**
 * 둘이 갈리면 "접두는 맞는데 잔여가 안 맞는" 조합이 생긴다.
 *
 * ⚠ `제` 접두는 지우지 않는다 — 이름 본문의 `제`까지 지워 접두 비교를 흔든다
 * (`제일고등학교`). 서수 정문(`제2정문`)은 토큰 문법이 `제?`로 흡수한다.
 */
function normalizeName(name: string): string {
  return name
    .replace(/[（(][^）)]*[）)]/g, "") // 괄호와 그 안의 부가명
    .replace(/\s+/g, "")
    .toLowerCase();
}

/**
 * 출입구 토큰 하나를 문자열 앞에서 소비한다.
 *
 * ⚠ 공백을 지운 뒤라 토큰이 붙어 있다(`1단지정문`). 그래서 분리 대신 **앞에서부터
 * 반복 소비**하고, 전부 소비되면 잔여가 출입구 토큰들뿐이라는 뜻이다.
 *
 * ⚠ `\d+동`은 자격 토큰이 아니다 — 단지 전체가 목적지인데 특정 동 입구로 옮기는 것은
 * 승격이 아니라 다른 목적지다.
 */
const ENTRANCE_TOKEN =
  /^(?:\d+단지|제?\d*정문|제?\d*후문|측문|쪽문|제?[동서남북]{1,2}\d*문|제?\d+문|\d*번?출입구\d*|입구|\d*번?게이트\d*(?:-\d+)?|gate\d*)/;

/**
 * POI 이름에서 목적지 이름을 뗀 **잔여**. 출입구로 볼 수 없으면 null.
 *
 * - 접두가 아니면 null(타 시설 혼입 차단 — `"서울아산병원 출입구"` 응답에 섞여 오는
 *   `파크리오아파트 정문`·`한강공원풍납나들목 진출입로2`가 여기서 떨어진다).
 * - 잔여가 비면 null. **이 규칙이 승격을 멱등으로 만든다** — 승격된 `신명중학교 정문`을
 *   다시 조회해도 자기 자신은 후보가 아니다(안내 세션이 자기 경로를 다시 조회한다).
 * - 잔여에 출입구 토큰이 아닌 조각이 남으면 null(부속시설 오염 차단 —
 *   `올림픽공원 SK올림픽핸드볼경기장 게이트1-3`·`서울아산병원 동관 후문`).
 */
export function entranceRemainder(placeName: string, poiName: string): string | null {
  const base = normalizeName(placeName);
  const poi = normalizeName(poiName);
  if (!base || !poi.startsWith(base)) return null;

  const remainder = poi.slice(base.length);
  if (!remainder) return null;

  let rest = remainder;
  while (rest) {
    const token = ENTRANCE_TOKEN.exec(rest);
    if (!token) return null;
    rest = rest.slice(token[0].length);
  }
  return remainder;
}

/** 좌표 무관 자격(카테고리 + 이름). */
export function isEntranceCandidate(placeName: string, poi: EntranceCandidate): boolean {
  if (!poi.category.includes(ENTRANCE_CATEGORY)) return false;
  return entranceRemainder(placeName, poi.name) !== null;
}

/** 대표 출입구성 — 동률을 가르는 유일한 사회적 신호. */
function isMainGate(placeName: string, poiName: string): boolean {
  return (entranceRemainder(placeName, poiName) ?? "").includes("정문");
}

export interface ChooseEntranceInput {
  placeName: string;
  dest: Coord;
  /** 그 조회의 출발지(수동 위치 포함). 모르면 생략 — 이득 게이트 일부가 꺼진다. */
  from?: Coord | null;
  candidates: EntranceCandidate[];
  /** 목적지 주소의 건물 행(E18). 스위치가 꺼졌거나 자료를 못 읽었으면 생략. */
  addressRows?: BuildingEntranceRow[];
}

/**
 * 같은 주소의 건물 행 → 승격 후보(E18). 이름 자격이 아니라 주소로 맞춘 것이라
 * `isEntranceCandidate`를 거치지 않는다.
 *
 * ⚠ 자료의 출입구 점은 건물이 아니라 **주소** 단위다(같은 주소 행은 같은 점). 그래서 목적지가
 * 주소 전체일 때만 쓴다: 목적지 이름이 자료의 건물 이름과 같거나, 이름 없는 단독 건물 주소일 때
 * (위원장 판정 2026-12-09). 아파트 동·몰 안 가게·역처럼 주소의 일부인 목적지는 공용 출입구로
 * 옮기지 않는다 — 옮기면 그 동에서 100m 넘게 떨어진 점에서 「도착」이 선언된다(리뷰 Critical 1).
 */
export function addressCandidates(
  placeName: string,
  rows: BuildingEntranceRow[],
): { name: string; lat: number; lng: number }[] {
  if (ENDS_AS_ENTRANCE.test(normalizeName(placeName))) return [];
  if (rows.length > NAVI_MAX_BUILDINGS_PER_ADDRESS) return [];
  const place = normalizeName(placeName);
  const match =
    rows.find((r) => r.name && normalizeName(r.name) === place) ??
    (rows.length === 1 && !rows[0].name.trim() ? rows[0] : undefined);
  if (!match) return [];
  return [{ name: `${placeName} ${ADDRESS_ENTRANCE_SUFFIX}`, lat: match.lat, lng: match.lng }];
}

/**
 * 승격 대상 출입구 하나를 고른다. 없으면 null(= 승격하지 않는다, 오류 아님).
 *
 * 선택 축은 **출발지 최근접**이다 — 접근 방향을 담는 신호는 GPS 실위치 하나뿐이라는
 * 것이 이미 확정된 판정이다(백로그 §9 "경로 종점" 폐기 근거: 목적지 8곳 × 접근 4방위
 * 32경로의 종점 산포가 전부 0m였다).
 *
 * ⚠ **출입구를 찾았다는 사실만으로 승격하지 않는다**(§3.1 이득 게이트). 단지 안에서
 * 출발해 같은 단지의 시설로 갈 때 정문 승격은 부지 밖으로 나갔다 되돌아오는 경로를
 * 만들고, 부지가 아주 큰 목적지에서 게이트 도착을 "목적지 도착"이라 선언하면 도착
 * 문장이 거짓이 된다.
 */
export function chooseEntrance(input: ChooseEntranceInput): EntranceMatch | null {
  const { placeName, dest, from, candidates, addressRows = [] } = input;

  // 이미 부지 부근에서 출발하면 승격은 개선이 아니라 회귀다.
  const originToDest = from ? metersBetween(from, dest) : null;
  if (originToDest !== null && originToDest <= ENTRANCE_MIN_ORIGIN_DISTANCE_M) return null;

  // 순위: 0 = 카카오 정문, 1 = 자료 주출입구(E18), 2 = 그 밖의 카카오 출입구.
  // 동률 tie-break이자 출발지를 모를 때의 1순위다 — 접근 방향을 모르면 기하로 고를 근거가
  // 없고, 남는 신호는 "정문"이라는 사회적 의미와 "주출입구"라는 자료의 지정뿐이다.
  const pool = [
    ...candidates
      .filter((poi) => isEntranceCandidate(placeName, poi))
      .map((poi) => ({
        name: poi.name,
        lat: poi.lat,
        lng: poi.lng,
        source: "kakao" as const,
        rank: isMainGate(placeName, poi.name) ? 0 : 2,
      })),
    ...addressCandidates(placeName, addressRows).map((c) => ({ ...c, source: "address" as const, rank: 1 })),
  ];

  const inRange = pool
    .map((c) => ({
      c,
      meters: metersBetween(dest, c),
      fromMeters: from ? metersBetween(from, c) : null,
    }))
    // 유일한 기하 경계는 **승격 폭 상한**이다. 후보 반경을 따로 두면(초안은 1km)
    // 상한이 그것보다 좁아 영영 발화하지 않는 죽은 필터가 된다 — 이름이 같은 타
    // 도시 시설은 이 상한이 이미 훨씬 앞에서 거른다.
    .filter((x) => x.meters <= ENTRANCE_MAX_PROMOTION_M);
  // 사람이 표시한 정문이 있으면 주소 공용 점(자료)은 후보에서 뺀다(2026-12-12 실측, 위원장 판정).
  // 둘이 겹치는 단지에선 달라지는 것이 없고, 어긋난 단지(50~70m)에선 정문이 맞다.
  // 카카오 정문 제보가 자료를 바로잡는 통로가 된다. 후문·측문은 자료를 빼지 않는다.
  const hasKakaoMainGate = inRange.some((x) => x.c.source === "kakao" && x.c.rank === 0);
  const eligible = hasKakaoMainGate ? inRange.filter((x) => x.c.source !== "address") : inRange;
  // ⚠ "출입구가 출발지에서 더 가까울 때만"이라는 게이트는 두지 않는다(설계 리뷰 B4의
  // 셋 중 하나만 기각). 부지 반대편에 문이 하나뿐이면 도보 경로는 **어차피 그 문에서
  // 끝나므로**, 그때 승격을 막는 것은 A11 증상을 그대로 남기는 것과 같다. "이미 부지
  // 부근에서 출발"하는 경우는 위 `ENTRANCE_MIN_ORIGIN_DISTANCE_M` 게이트가 이미 막는다.

  if (eligible.length === 0) return null;

  const best = eligible.slice().sort((a, b) => {
    if (a.fromMeters === null || b.fromMeters === null) {
      if (a.c.rank !== b.c.rank) return a.c.rank - b.c.rank;
      return a.meters - b.meters;
    }
    const primary = a.fromMeters - b.fromMeters;
    if (Math.abs(primary) > TIE_METERS) return primary;
    // 동률: 순위 → 이름 사전순. 카카오 응답 순서에 결과를 맡기지 않는다.
    if (a.c.rank !== b.c.rank) return a.c.rank - b.c.rank;
    return a.c.name.localeCompare(b.c.name, "ko");
  })[0];

  return {
    name: best.c.name,
    lat: best.c.lat,
    lng: best.c.lng,
    meters: Math.round(best.meters),
    source: best.c.source,
  };
}
