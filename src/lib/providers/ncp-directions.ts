import { env } from "../env";
import { hasHangul } from "../format";
import type { CarRouteBriefing, CarRouteGuide, Coord, RouteWaypoint } from "../types";

/**
 * NCP Maps Directions(5) 자동차 길찾기 provider — **영문 턴바이턴 정본**.
 *
 * 카카오모빌리티 directions는 한국어 안내문만 주므로(ko 전용), 외국인 영문
 * UI(en 로케일)의 "자동차 경로 안내"는 이 provider로 라우팅한다. NCP는
 * `lang=en`이 완전한 영문 턴바이턴(`instructions`)을 반환한다(2026-06-17 실호출
 * 검증: 서울역→경복궁 "Turn right toward 'Cheongpa-ro'" …). 라우트 선택은
 * `/api/route/car`가 lang+키 유무로 디스패치(en+NCP키 → 여기, 그 외 → 카카오).
 *
 * - 엔드포인트: https://maps.apigw.ntruss.com/map-direction/v1/driving
 * - 인증 헤더: x-ncp-apigw-api-key-id / x-ncp-apigw-api-key (서버 전용, ncp-geocode와 동형)
 * - 좌표 파라미터는 "경도,위도"(lng,lat) 순서. 이 파일 밖은 lat/lng 도메인.
 * - option=trafast(실시간 빠른길). 목적은 폴리라인이 아니라 텍스트 브리핑이라
 *   path/section은 쓰지 않고 summary+guide만 정규화한다.
 * - 경유지는 `waypoints`("경도,위도", 최대 5개 중 우리는 1개, 실호출 2026-12-02): 경유 지점은
 *   guide `type 87`("Stop off") 한 줄로 오고 좌표는 `summary.waypoints[0].location`에 있다.
 *
 * ⚠ 단위 함정: NCP `duration`은 **밀리초**(summary·guide 모두)인데
 * 카카오·CarRouteBriefing.durationSeconds는 **초**다. 정규화에서 반드시
 * /1000 변환(아니면 28분이 468시간으로 낭독됨).
 */

const ENDPOINT = "https://maps.apigw.ntruss.com/map-direction/v1/driving";

interface NcpDrivingGuide {
  instructions: string;
  distance: number;
  duration: number;
  pointIndex: number;
  type: number;
}

interface NcpDrivingSummary {
  distance: number;
  duration: number;
  taxiFare: number;
  tollFare: number;
  /** `waypoints`를 보냈을 때만. location은 [경도, 위도](도로 위로 스냅한 경유 지점). */
  waypoints?: Array<{ location: [number, number] }>;
}

/** option=trafast 경로 하나(summary + guide). 정규화 입력 단위. */
export interface NcpDrivingRoute {
  summary: NcpDrivingSummary;
  guide: NcpDrivingGuide[];
}

interface NcpDrivingResponse {
  code: number;
  message: string;
  route?: { trafast?: NcpDrivingRoute[] };
}

/** 밀리초 → 초(반올림). 카카오/CarRouteBriefing 단위 정합. */
function msToSeconds(ms: number): number {
  return Math.round(ms / 1000);
}

// ─── 영어 구간 문장 다시 쓰기(E94, 2026-12-02) ───────────────────────────
//
// NCP `instructions`는 "9 o'clock direction from the roundabout toward 'Jong-ro 1-gil'"처럼
// 기계적이다. 응답의 구조화 값은 `type`(분기점 안내 코드)과 거리뿐이고 지점·방면 이름은 문장
// 안에만 있다. 그래서 동작은 `type`으로 우리가 쓰고, 지점(` at X`)과 방면(` toward 'Y'`)만
// 원문에서 떼어 온다. 코드표 정본: NCP Maps Directions 5 driving 문서 「분기점 안내 코드」.
// 거리는 넣지 않는다 — 소비자 `carStepLine`(웹·Kit·`:kit`)이 「In {거리}, …」로 문장 앞에
// 붙인다(guide.distance = 이전 분기점부터 이 분기점까지, E94). 첫 줄 낱말을 바꾸면 그 함수의 낱말 집합도 함께 고친다. fail-safe: 모르는 코드, 머리 구절에
// 동작 낱말 밖의 말이 있는 문장, 한글이 섞인 이름은 NCP 문장을 그대로 낸다.

/** 회전 교차로·로터리 코드의 시계 방향(21~34, 91~104). 직진·유턴은 별도 문장. */
const ROUNDABOUT_CLOCK: Record<number, number> = {
  23: 7, 24: 8, 25: 9, 26: 10, 27: 11, 28: 12, 29: 1, 30: 2, 31: 3, 32: 4, 33: 5, 34: 6,
};

/** 코드 → 동작 문장(지점이 붙으면 "{동작} at {지점}"). 회전 교차로·시계 방향은 아래에서 따로. */
const ACTIONS: Record<number, string> = {
  1: "Go straight",
  2: "Turn left",
  3: "Turn right",
  4: "Keep left",
  5: "Keep right",
  6: "Make a U-turn",
  8: "Make an unprotected left turn",
  41: "Take the road on the left",
  42: "Take the road on the right",
  47: "Enter the rest area",
  48: "Board the ferry",
  49: "Leave the ferry",
  50: "Enter the expressway",
  51: "Exit the expressway",
  52: "Enter the urban expressway",
  53: "Exit the urban expressway",
  54: "Take the branch road",
  55: "Take the overpass",
  56: "Enter the underpass",
  57: "Enter the expressway on the left",
  58: "Exit the expressway on the left",
  59: "Enter the urban expressway on the left",
  60: "Exit the urban expressway on the left",
  62: "Take the overpass on the left",
  63: "Take the side road next to the overpass on the left",
  64: "Take the underpass on the left",
  65: "Take the side road next to the underpass on the left",
  66: "Enter the expressway on the right",
  67: "Exit the expressway on the right",
  68: "Enter the urban expressway on the right",
  69: "Exit the urban expressway on the right",
  71: "Take the overpass on the right",
  72: "Take the side road next to the overpass on the right",
  73: "Take the underpass on the right",
  74: "Take the side road next to the underpass on the right",
  75: "Enter the car-only road",
  76: "Enter the car-only road on the left",
  77: "Enter the car-only road on the right",
  78: "Exit the car-only road",
  79: "Exit the car-only road on the left",
  80: "Exit the car-only road on the right",
  81: "Merge left onto the main road",
  82: "Merge right onto the main road",
  87: "Arrive at your waypoint",
  88: "Arrive at your destination",
};

/** 교차로의 시계 방향(11~16): 문장 머리에 지점이 오는 꼴. */
const SIDE_CLOCK: Record<number, string> = {
  11: "take the road at 8 o'clock on your left",
  12: "take the road at 9 o'clock on your left",
  13: "take the road at 11 o'clock on your left",
  14: "take the road at 1 o'clock on your right",
  15: "take the road at 3 o'clock on your right",
  16: "take the road at 4 o'clock on your right",
};

/**
 * NCP 머리 구절(지점·방면을 뗀 앞부분)에 나올 수 있는 동작 낱말. 이 밖의 낱말이 있으면 원문에
 * 우리가 모르는 정보가 있다는 뜻이라 다시 쓰지 않는다(조용히 버리지 않는다).
 */
const HEAD_WORDS = new Set(
  (
    "turn left right side u-turn enter exit keep onto overpass underpass use the lane lanes " +
    "city-expressway expressway entrance on junction of o'clock direction from roundabout rotary " +
    "at straight go destination waypoint ahead road main merge into to a branch rest area ferry yield"
  ).split(" "),
);

/** 낭독을 해치는 NCP 약어·붙은 낱말·오타(실응답에서 본 것만). 이름 안에서만 바꾼다. */
const NAME_FIXES: Array<[RegExp, string]> = [
  [/Int'l/g, "International"],
  [/Nat'l/g, "National"],
  [/\bCmplx\./g, "Complex"],
  [/\bCtr\./g, "Center"],
  [/\bInst\./g, "Institute"],
  [/\bAgric\./g, "Agricultural"],
  [/\bBldg\./g, "Building"],
  [/\bJct\./g, "Intersection"],
  [/\bJC\b/g, "Junction"],
  [/\bIC\b/g, "Interchange"],
  [/\bTG\b/g, "Tollgate"],
  [/\bExp\b/g, "Expressway"],
  [/Olyimpic/g, "Olympic"],
  [/([a-z])Bridge\b/g, "$1 Bridge"],
  // 「Seokchon Hosu [ Buk ]」(석촌호수(북)): 네이버 이름의 대괄호 구분 표기는 괄호로(E94, 실응답 전수에서 이 꼴 하나)
  [/\s*\[\s*([^\]]*?)\s*\]/g, " ($1)"],
  // 가운뎃점은 일부 스크린 리더가 낱말로 읽는다(접근성 헌장 §4)
  [/\s*·\s*/g, ", "],
];

function cleanName(name: string): string {
  return NAME_FIXES.reduce((acc, [re, to]) => acc.replace(re, to), name).trim();
}

/** 괄호 밖 쉼표로 나눈 방면 목록을 "A, B and C"로 잇는다(뒤에 붙는 거리 쉼표와 갈리게). */
function joinDirections(raw: string): string {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of raw) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  parts.push(cur);
  const names = parts.map(cleanName).filter(Boolean);
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** 톨게이트(121~123): "Seoul TG (toll fee 1,900 KRW)" → 요금이 있으면 요금 문장. */
function rewriteToll(type: number, text: string): string | null {
  const m = text.match(/^(.+?)\s*(?:\(toll fee ([\d,]+) KRW\))?$/);
  if (!m) return null;
  const name = cleanName(m[1]);
  const kind = type === 122 ? " (Hi-Pass only)" : "";
  const fee = m[2];
  if (fee === undefined) return `Go through ${name}${kind}`;
  if (fee === "0") return `Go through ${name}${kind}, no toll`;
  return `Pay a toll of ${fee} won at ${name}${kind}`;
}

/**
 * NCP 영어 안내문을 우리 문장으로. 다시 쓸 수 없으면 원문 그대로(fail-safe).
 * 한국어 경로(Tmap·카카오)는 이 함수를 지나지 않는다.
 */
export function rewriteNcpInstruction(type: number, text: string): string {
  if (hasHangul(text)) return text;
  if (type >= 121 && type <= 123) return rewriteToll(type, text) ?? text;
  // 경유지·도착지는 지점·방면을 싣지 않는다(경유지 원문 "Stop off"는 머리 낱말 검사를 지나지 못한다)
  if (type === 87 || type === 88) return ACTIONS[type];

  let rest = text.trim();
  let toward: string | undefined;
  const t = rest.match(/^(.*?) toward '(.+)'$/);
  if (t) {
    rest = t[1];
    toward = joinDirections(t[2]);
  }
  let place: string | undefined;
  let inFront = false;
  const at = rest.lastIndexOf(" at ");
  if (at >= 0) {
    place = rest.slice(at + 4);
    rest = rest.slice(0, at);
    // "Uiwon Hall Ap" — "Ap"는 「앞」의 로마자
    if (/ Ap$/.test(place)) {
      place = place.slice(0, -3);
      inFront = true;
    }
    place = cleanName(place);
  }
  const headOk = rest
    .toLowerCase()
    .split(/\s+/)
    .every((w) => w === "" || HEAD_WORDS.has(w) || /^\d+$/.test(w));
  // 남은 따옴표는 떼지 못한 이름이다("o'clock"의 아포스트로피는 제외)
  if (!headOk || rest.replace(/o'clock/gi, "").includes("'")) return text;
  const towardTail = toward ? ` toward ${toward}` : "";

  const isRoundabout = (type >= 21 && type <= 34) || (type >= 91 && type <= 104);
  if (isRoundabout) {
    const code = type >= 91 ? type - 70 : type;
    const where = place ? `At ${place}` : "At the roundabout";
    if (code === 21) return `${where}, go straight${towardTail}`;
    if (code === 22) return `${where}, make a U-turn${towardTail}`;
    const clock = ROUNDABOUT_CLOCK[code];
    return `${where}, take the exit at ${clock} o'clock${towardTail}`;
  }
  const sideClock = SIDE_CLOCK[type];
  if (sideClock) {
    return place
      ? `At ${place}, ${sideClock}${towardTail}`
      : `${sideClock[0].toUpperCase()}${sideClock.slice(1)}${towardTail}`;
  }
  const action = ACTIONS[type];
  if (!action) return text;
  const placeTail = place ? `${inFront ? " in front of" : " at"} ${place}` : "";
  return `${action}${placeTail}${towardTail}`;
}

/** 경유지 guide type(NCP 「분기점 안내 코드」 87 = 경유지, 실호출 2026-12-02). */
const WAYPOINT_GUIDE_TYPE = 87;

export function normalizeNcpRoute(
  route: NcpDrivingRoute,
  opts?: {
    /** waypoints를 보냈다 — 경유지 guide나 좌표가 없으면 파라미터 무시로 보고 throw(N4, 카카오 내비 동형). */
    expectWaypoint?: boolean;
  },
): CarRouteBriefing {
  let waypoint: RouteWaypoint | undefined;
  if (opts?.expectWaypoint) {
    const stepIndex = route.guide.findIndex((g) => g.type === WAYPOINT_GUIDE_TYPE);
    const location = route.summary.waypoints?.[0]?.location;
    if (stepIndex < 0 || !location) {
      throw new Error("NCP 길찾기 실패: 경유지 요청인데 경유지 guide·좌표 없음(파라미터 무시 의심)");
    }
    waypoint = { stepIndex, coord: { lat: location[1], lng: location[0] } };
  }
  const guides: CarRouteGuide[] = route.guide.map((g) => ({
    // NCP guide엔 카카오의 name(랜드마크)+guidance(문장) 2필드가 없고
    // instructions 단일 완성 문장만 있다 → 우리 문장으로 다시 써서 guidance로, name은 빈 문자열.
    name: "",
    guidance: rewriteNcpInstruction(g.type, g.instructions),
    distanceMeters: g.distance,
    durationSeconds: msToSeconds(g.duration),
  }));
  return {
    distanceMeters: route.summary.distance,
    durationSeconds: msToSeconds(route.summary.duration),
    taxiFare: route.summary.taxiFare,
    tollFare: route.summary.tollFare,
    guides,
    ...(waypoint !== undefined ? { waypoint } : {}),
  };
}

/**
 * 영문 자동차 경로 텍스트 브리핑 조회(NCP Directions, lang=en).
 * code가 0이 아니거나(경로 없음 등) 응답에 경로가 없으면 message를 담아 throw.
 */
export async function getCarRouteBriefingEn(params: {
  origin: Coord;
  dest: Coord;
  /** 경유지 1개(N4). 응답에 `waypoint{stepIndex,coord}`가 실린다. */
  via?: Coord;
}): Promise<CarRouteBriefing> {
  const url = new URL(ENDPOINT);
  url.searchParams.set("start", `${params.origin.lng},${params.origin.lat}`);
  url.searchParams.set("goal", `${params.dest.lng},${params.dest.lat}`);
  if (params.via) url.searchParams.set("waypoints", `${params.via.lng},${params.via.lat}`);
  url.searchParams.set("option", "trafast");
  url.searchParams.set("lang", "en");

  const res = await fetch(url, {
    headers: {
      "x-ncp-apigw-api-key-id": env.NCP_MAPS_CLIENT_ID ?? "",
      "x-ncp-apigw-api-key": env.NCP_MAPS_CLIENT_SECRET ?? "",
    },
    // 실시간 교통이 반영되는 응답이라 캐시하지 않는다(카카오 동형)
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`NCP 길찾기 실패: HTTP ${res.status} ${body}`);
  }

  const data = (await res.json()) as NcpDrivingResponse;
  if (data.code !== 0) {
    // 카카오 provider와 동일하게 "경로 탐색 실패" 토큰을 포함해
    // 라우트가 입력성 오류(경로 없음)로 분류할 수 있게 한다.
    throw new Error(`NCP 경로 탐색 실패 (${data.code}): ${data.message}`);
  }
  const route = data.route?.trafast?.[0];
  if (!route) {
    throw new Error("NCP 경로 탐색 실패: 응답에 경로 없음");
  }
  return normalizeNcpRoute(route, { expectWaypoint: params.via !== undefined });
}
