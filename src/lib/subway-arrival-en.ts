/**
 * 서울 지하철 실시간 도착의 영문 투영(E27 §3.4, 순수 — seed 조회는 `ctx`로 주입).
 *
 * `lang=en` 응답에만 실린다. 원칙: **거짓 문장보다 부재**. 코드×문장 정확 행렬(설계 리뷰 #4),
 * 수치 범위(#7), 역명 모호·모순(#5·#6)은 전부 필드 부재로 떨어지고 소비자가 한국어 원문으로
 * 폴백한다. `barvlDt`(초)는 쓰지 않는다(운행종료에도 비0 — `.claude/rules/integrations.md` 함정).
 *
 * 관측 근거(2026-08-31 강남·천호·홍대입구·서울역 실호출)는 spec §2.2 표.
 */
import { lineHintMatches, parseStationQuery } from "./station-match";
import { ARRIVAL_NAME_EN, seedStationName } from "./station-name-alias";
import { subwayLineNameEn } from "./subway-line-names";
import type { SubwayArrival, SubwayStation } from "./types";

export interface ArrivalEnContext {
  /** 역명(한국어, 괄호 부가명 허용) → seed 후보. 라우트가 `findStationsByName` 바인딩을 넘긴다. */
  findStations: (query: string, lineHint?: string) => SubwayStation[];
}

// 상행·하행은 역 시간표 줄(`messages/*.json`)과 같은 낱말이다(E94 문구 확정 18번, 2026-12-02 — 한 화면에서
// 「Line 6 Down」과 「Line 6 Downbound」로 갈렸다). 내선·외선은 시간표에 없다.
const DIRECTION_EN: Record<string, string> = {
  상행: "Upbound",
  하행: "Downbound",
  내선: "Inner Circle",
  외선: "Outer Circle",
};

/**
 * seed 영문 역명(설계 리뷰 #6). 도착 노선과 `lineHintMatches`하는 후보를 **우선**하고 — 1호선 열차의
 * 종착 `동두천`은 seed `경원선` 행이라 노선 필터를 강제할 수 없다 — 남은 후보의 영문 집합이 둘
 * 이상이면 null(추측 금지). 괄호 노선 힌트(`신촌(경의중앙선)`)는 여기서 직접 뽑아 seed 매칭에 쓴다.
 */
export function stationNameEn(
  ctx: ArrivalEnContext,
  name: string,
  lineKo: string | undefined,
): string | null {
  const raw = name.trim();
  if (ARRIVAL_NAME_EN[raw]) return ARRIVAL_NAME_EN[raw];
  const trimmed = raw === EUNGAM_LOOP && lineKo === "6호선" ? "응암" : seedStationName(raw);
  if (!trimmed) return null;
  // 괄호 노선 힌트(`신촌(경의중앙선)`)는 후행 토큰이 아니라 `parseStationQuery`가 못 본다 — 직접 뽑는다.
  const paren = /\(([^)]+)\)/.exec(trimmed)?.[1];
  const parenHint = paren && /(선|철도)$|^GTX/i.test(paren) ? paren : undefined;
  const lineHint = parenHint ?? parseStationQuery(trimmed).lineHint;
  const all = ctx.findStations(trimmed, lineHint);
  if (all.length === 0) return null;
  // 같은 노선 판정은 두 겹: 영문 표 동치(`공항철도` ↔ seed `인천국제공항선`이 둘 다 AREX — 실호출 서울역
  // 게이트 검출 2026-08-31) → 코어 접두 일치(`lineHintMatches`).
  const lineEn = lineKo ? subwayLineNameEn(lineKo) : null;
  const sameLine = lineKo
    ? all.filter(
        (s) =>
          (lineEn != null && subwayLineNameEn(s.lineName) === lineEn) || lineHintMatches(s.lineName, lineKo),
      )
    : [];
  const pool = sameLine.length > 0 ? sameLine : all;
  // 표기 차이(`Seoul Station`/`Seoul station`)는 같은 이름 — 대소문자 무시로 모은다.
  const byKey = new Map<string, string>();
  for (const s of pool) {
    const en = NAME_EN_SPELLING[s.nameEn.trim()] ?? s.nameEn.trim();
    if (en) byKey.set(en.toLowerCase(), byKey.get(en.toLowerCase()) ?? en);
  }
  if (byKey.size === 1) return [...byKey.values()][0];
  return baseNameEn([...byKey.values()]);
}

/**
 * seed 안에서 같은 역의 영문이 붙임표 하나로 갈리는 자리를 한 표기로 모은다(E94 위원장 판정 2026-12-03, 창동만).
 * 일반 규칙으로 넓히지 않는다: 넓히면 그 규칙이 바꾸는 역 전부를 판정에 올린다. 표기는 4호선 seed 행의 것이다.
 */
const NAME_EN_SPELLING: Record<string, string> = {
  "Chang-dong": "Changdong",
};

/**
 * 괄호 속 부역명만 다른 같은 역은 기본 이름이다(E94 위원장 판정 2026-12-03 — `Ichon`·`Ichon (National Museum
 * of Korea)` → `Ichon`). 후보마다 괄호(줄바꿈 포함)를 떼어 하나로 모일 때만, 그 이름이 **괄호 없이 seed에 있는**
 * 경우에만 쓴다(지어내지 않는다). 한국어 쪽도 같은 기본 이름이다 — 후보는 괄호를 뗀 한국어 이름으로 모였다.
 * 다른 도시의 같은 이름 역(대구 `용산(서부법원․검찰청입구)`)도 후보에 남는다: 기본 이름이 같으면 같은 낱말이고,
 * 다르면 여기서 null이다(실측 2026-12-03 전체 역 2,888줄에서 다른 도시 행이 결과를 가른 경우 0).
 */
function baseNameEn(names: string[]): string | null {
  const strip = (n: string) => n.replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  const bases = new Set(names.map((n) => strip(n).toLowerCase()));
  if (bases.size !== 1) return null;
  return names.find((n) => !n.includes("(") && n === strip(n)) ?? null;
}

// 꼬리: `(급행)`은 편성 줄의 급행 표지(`express`)가 따로 말하므로 영문에서 뺀다. `(ITX)`는 그런 표지가
// 없어(`btrainSttus` = `ITX`) 고유 이름 그대로 영문에도 싣는다(E94 판정 2026-12-03, 경춘선 실측).
const TRAIN_LINE_RE = /^(.+?)행 - (.+?)방면(?: \((급행|ITX)\))?$/;
// 6호선 응암 순환(서울교통공사 표기 확인 못 함 — 판정 2026-12-03): 행선 자리는 `Eungam Loop`, 그 밖의 자리는
// 역 `응암`이다. 문자열 전체 일치로만 받는다.
const EUNGAM_LOOP = "응암순환(상선)";
// 2호선 지선 열차의 종착은 역이 아니라 지선 이름이다(E94 위원장 판정 2026-12-28). 방면 없이 「…지선행」만 올 수도 있다.
const BRANCH_DEST_EN: Record<string, string> = {
  성수지선: "Seongsu Branch",
  신도림지선: "Sindorim Branch",
};
const BRANCH_ONLY_RE = /^(.+?)행$/;
const STATION_EVENT_RE = /^(.+?) (진입|도착|출발)$/;
const MINUTES_RE = /^(\d+)분(?: (\d+)초)? 후(?: \((.+)\))?$/;
const STOPS_AWAY_RE = /^\[(\d+)\]번째 전역(?: \((.+)\))?$/;
// 실호출에서 본 두 모양만 받는다: `{X} 전역출발` · `{X} 전역출발 ({Y})`(공백 한 칸). 그 밖의 변형은 부재.
// X가 `전`뿐이면 `전전역출발`(두 역 앞)이라 받지 않는다.
const PREV_DEPARTED_WITH_STATION_RE = /^(.+?) 전역출발(?: \(.+\))?$/;

function isPrevDepartedWithStation(msg: string): boolean {
  const m = PREV_DEPARTED_WITH_STATION_RE.exec(msg);
  return m != null && !/^전+$/.test(m[1].trim());
}

const warnedShapes = new Set<string>();
function warnShape(code: string, shape: string) {
  const key = `${code}|${shape}`;
  if (warnedShapes.has(key)) return;
  warnedShapes.add(key);
  // 역명은 빼고 모양만 남긴다(설계 리뷰 #17 — 실시간 문구 drift를 조용한 강등 대신 로그로).
  console.warn(`[subway-arrival-en] 행렬 밖 도착 문장: code=${code} shape=${shape}`);
}

const SHAPE_KEYWORDS = new Set(["진입", "도착", "출발", "전역", "후", "분", "초", "번째"]);
/** 문장 모양(계측용) — 숫자는 N, 행렬 낱말 밖의 한글은 S(역명이 로그에 남지 않게). */
function shapeOf(message: string): string {
  return message
    .replace(/\d+/g, "N")
    .replace(/[가-힣]+|[A-Za-z][A-Za-z'’.-]*/g, (w) => (SHAPE_KEYWORDS.has(w) ? w : "S"));
}

/**
 * 8호선은 열차가 아직 오지 않은 역의 행에 언제나 코드 1을 싣는다(「[5]번째 전역」·「전역 출발」에도 1). 문장이 맞고 코드가 틀리다:
 * 같은 열차의 당역 행과 문장이 43쌍 모두 같았고, 열차 위치 자료의 역이 같은 행은 상태도 모두 같았다(E94 실측 2026-12-28).
 * 그래서 문장이 뜻하는 코드로 읽는다(`reconcileArvlCd`와 같은 축, A73). 관측한 모양(8호선·코드 1)만 받는다 — 당역 문장의
 * 어긋남(「수진 진입」에 1)은 어느 쪽이 맞는지 몰라 종전대로 부재다.
 */
function effectiveCode(code: string, msg: string, lineKo: string | undefined): string {
  if (lineKo !== "8호선" || code !== "1") return code;
  if (STOPS_AWAY_RE.test(msg)) return "99";
  return PREV_EVENT_CODE[msg] ?? code;
}

const PREV_EVENT_CODE: Record<string, string> = { "전역 출발": "3", "전역 진입": "4", "전역 도착": "5" };

interface MessageEn {
  messageEn?: string;
  /** 99 문장의 괄호 현재역(한국어) — `currentLocationEn` 후보 */
  parenStation?: string;
}

/**
 * `arvlCd`×`arvlMsg2` 정확 행렬. 코드가 아니라 **문장이 정본**이고 어긋남은 미지 변형이라 부재.
 * 괄호 현재역은 문장에 넣지 않는다(설계 리뷰 #5 — `currentLocationEn` 단일 채널).
 */
export function arrivalMessageEn(
  ctx: ArrivalEnContext,
  code: string | undefined,
  message: string,
  lineKo: string | undefined,
): MessageEn {
  const msg = message.trim();
  if (!code || !msg) return {};
  switch (effectiveCode(code, msg, lineKo)) {
    case "0":
    case "1":
    case "2": {
      const m = STATION_EVENT_RE.exec(msg);
      const verb = code === "0" ? "진입" : code === "1" ? "도착" : "출발";
      // "전역 도착"이 코드 1로 오면 역명 자리가 "전역"이라 seed 미매칭으로 흡수돼 계측이 비었다 — 불일치로 잡는다.
      if (!m || m[2] !== verb || m[1] === "전역") {
        warnShape(code, shapeOf(msg));
        return {};
      }
      const station = stationNameEn(ctx, m[1], lineKo);
      if (!station) return {};
      const en = code === "0" ? `Approaching ${station}` : code === "1" ? `Arrived at ${station}` : `Departed ${station}`;
      return { messageEn: en };
    }
    case "3":
      // `{X} 전역출발`(괄호 꼬리 변형 포함)도 같은 사실이라 같은 문구다. X는 조회 역 자신이고 괄호·`arvlMsg3`는
      // 열차 위치일 수도 아닐 수도 있어(실호출 2026-12-03: 같은 값 다수, 바로 앞 역 몇 건) **역명은 싣지 않는다**
      // — 문장에 역이 없으니 X와 `arvlMsg3`가 어긋나도 이 문장은 참이다(현재역은 `currentLocationEn` 단일 채널).
      if (msg !== "전역 출발" && !isPrevDepartedWithStation(msg)) return warnAndEmpty(code, msg);
      return { messageEn: "Departed previous station" };
    case "4":
      if (msg !== "전역 진입") return warnAndEmpty(code, msg);
      return { messageEn: "Approaching previous station" };
    case "5":
      if (msg !== "전역 도착") return warnAndEmpty(code, msg);
      return { messageEn: "Arrived at previous station" };
    case "99": {
      // 앱 줄(`departedStopsBack` 두 정거장)과 같은 문구. 관측 23행 모두 코드 99다(E94).
      if (msg === "전전역 출발") return { messageEn: "Departed the station 2 stops back" };
      const t = MINUTES_RE.exec(msg);
      if (t) {
        const minutes = Number(t[1]);
        const seconds = t[2] == null ? null : Number(t[2]);
        if (minutes < 1 || (seconds != null && (seconds < 0 || seconds > 59))) return {};
        const en = seconds == null || seconds === 0 ? `In ${minutes} min` : `In ${minutes} min ${seconds} sec`;
        return { messageEn: en, ...(t[3] ? { parenStation: t[3] } : {}) };
      }
      const k = STOPS_AWAY_RE.exec(msg);
      if (k) {
        const stops = Number(k[1]);
        if (stops < 1) return {};
        const en = stops === 1 ? "1 station away" : `${stops} stations away`;
        return { messageEn: en, ...(k[2] ? { parenStation: k[2] } : {}) };
      }
      return warnAndEmpty(code, msg);
    }
    default:
      return warnAndEmpty(code, msg);
  }
}

function warnAndEmpty(code: string, msg: string): MessageEn {
  warnShape(code, shapeOf(msg));
  return {};
}

/**
 * 종착(행선) 자리의 영문 — 행선 줄(`trainLineNmEn`)과 대중교통 안내(`transit-track` `destinationNameEn`)가 함께 쓴다.
 * 6호선 응암 순환(`Eungam Loop`, 판정 2026-12-03)과 2호선 지선(`BRANCH_DEST_EN`)만 역이 아니고, 그 밖은 역명 그대로다.
 */
export function destinationNameEn(ctx: ArrivalEnContext, name: string, lineKo: string | undefined): string | null {
  if (name.trim() === EUNGAM_LOOP && lineKo === "6호선") return "Eungam Loop";
  if (lineKo === "2호선" && BRANCH_DEST_EN[name.trim()]) return BRANCH_DEST_EN[name.trim()];
  return stationNameEn(ctx, name, lineKo);
}

/** `{종착}행 - {방면}방면` → `To {Dest} via {Via}`. 둘 다 영문이 있을 때만. 방면 없는 지선 행선지는 `To {Branch}`. */
export function trainLineNmEn(
  ctx: ArrivalEnContext,
  trainLineNm: string,
  lineKo: string | undefined,
): string | undefined {
  const m = TRAIN_LINE_RE.exec(trainLineNm.trim());
  if (!m) {
    const only = BRANCH_ONLY_RE.exec(trainLineNm.trim())?.[1];
    return only && lineKo === "2호선" && BRANCH_DEST_EN[only] ? `To ${BRANCH_DEST_EN[only]}` : undefined;
  }
  const dest = destinationNameEn(ctx, m[1], lineKo);
  const via = stationNameEn(ctx, m[2], lineKo);
  if (!dest || !via) return undefined;
  return `To ${dest} via ${via}${m[3] === "ITX" ? " (ITX)" : ""}`;
}

/**
 * 도착 한 건에 영문 필드를 더한다(각 필드 독립 — 줄 단위 원자성은 소비자 `pickLine`이 든다).
 * `currentLocationEn`은 arvlMsg3 우선, 없으면 99 문장의 괄호 역명. 둘 다 있고 정규화 역명이
 * 다르면 부재(모순은 침묵).
 */
export function enrichArrivalEn(arrival: SubwayArrival, ctx: ArrivalEnContext): SubwayArrival {
  const lineKo = arrival.line;
  const lineEn = subwayLineNameEn(lineKo) ?? undefined;
  const directionEn = DIRECTION_EN[arrival.direction.trim()];
  const trainEn = trainLineNmEn(ctx, arrival.trainLineNm, lineKo);
  const { messageEn, parenStation } = arrivalMessageEn(ctx, arrival.arrivalCode, arrival.message, lineKo);

  let currentLocationEn: string | undefined;
  const fromMsg3 = arrival.currentLocation?.trim();
  if (fromMsg3 && parenStation && normalizeKey(fromMsg3) !== normalizeKey(parenStation)) {
    currentLocationEn = undefined; // 모순
  } else {
    const source = fromMsg3 || parenStation;
    currentLocationEn = source ? (stationNameEn(ctx, source, lineKo) ?? undefined) : undefined;
  }

  return {
    ...arrival,
    ...(lineEn ? { lineEn } : {}),
    ...(directionEn ? { directionEn } : {}),
    ...(trainEn ? { trainLineNmEn: trainEn } : {}),
    ...(messageEn ? { messageEn } : {}),
    ...(currentLocationEn ? { currentLocationEn } : {}),
  };
}

function normalizeKey(name: string): string {
  return parseStationQuery(name).nameKey;
}
