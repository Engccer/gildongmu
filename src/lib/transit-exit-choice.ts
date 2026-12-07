import { exitQueryStationName } from "./journey/display";
import { exitsForLine, parseExitDoc, prefilterExits, type ParsedExit } from "./journey/egress";
import { getKakaoWalkBriefing } from "./providers/kakao-walk";
import { searchSubwayExitsKakao, type KakaoLocalDocument } from "./providers/kakao-local";
import { normalizeStationName } from "./station-match";
import type { Coord, TransitRoute, WalkRouteBriefing } from "./types";

/**
 * 지하철 승차·하차 출구 번호를 실제 도보 경로로 다시 고른다(A85, spec `2026-12-08-a85-subway-exit-choice-design.md`).
 * ODsay는 끝점에 직선으로 가까운 출구를 줘 큰길 건너편이 나온다. 순서: ① 카카오 역 출발 도보 경로의 문장이 말하는
 * 출구 → ② 출구별 도보 거리 비교 → ODsay 값. 확신이 없으면 ODsay 값을 그대로 둔다(틀린 번호는 길 건너편으로 보낸다).
 * 외부 호출은 주입받고, 어떤 실패에도 throw하지 않으며 출구를 지우지 않는다.
 */

export type ExitSide = "board" | "alight";

/** 출구 하나를 판정하는 데 필요한 값. 좌표는 응답에 싣지 않는다(서버 안에서만 쓴다). */
export interface ExitTarget {
  side: ExitSide;
  /** 그 구간의 역 이름(한국어 — 카카오 문장과 견준다). */
  stationName: string;
  /** 내린·타는 노선(출구 이름 속 노선으로 거른다). */
  lineName?: string;
  /** ODsay 역 좌표(승차 `startX/Y`, 하차 `endX/Y`). */
  station: Coord;
  /** 하차는 그 뒤 도보가 닿는 곳, 승차는 그 앞 도보가 떠나는 곳. */
  endpoint: Coord;
  odsayExit: string;
}

/** 정규화 단계가 넘기는 판정 대상. 첫 구간·마지막 구간의 끝점(요청 출발지·도착지)은 `getTransitRoute`가 채운다. */
export type ExitTargetDraft = Omit<ExitTarget, "endpoint"> & { endpoint: Coord | "origin" | "dest" };

/** 열쇠는 `exitTargetKey(routeKey, legIndex)` — 0m 도보를 지운 뒤의 `legs` 자리다. */
export type ExitTargetTable = Map<string, ExitTargetDraft[]>;

export const exitTargetKey = (routeKey: string, legIndex: number) => `${routeKey}#${legIndex}`;

export interface ExitChoiceDeps {
  /** 카카오 도보 최단(좌표 반올림 없음). 경로 없음은 null, 실패는 throw. */
  walk: (origin: Coord, dest: Coord) => Promise<WalkRouteBriefing | null>;
  /** 그 역의 카카오 출구 원시 문서. 실패는 throw. */
  exits: (stationQuery: string, coord: Coord) => Promise<KakaoLocalDocument[]>;
}

// provider 참조는 호출 때 읽는다 — 모듈 로드 때 읽으면 provider를 부분 목한 테스트가 무관하게 실패한다(journeyDeps 선례).
export const exitChoiceDeps: ExitChoiceDeps = {
  // Tmap 폴백이 있는 `getWalkRoute`를 타지 않는다(Tmap 쿼터). 캐시는 provider의 300초 그대로.
  walk: (origin, dest) => getKakaoWalkBriefing({ origin, dest, routeMode: "SHORTEST", preciseCoords: true }),
  exits: (stationQuery, coord) => searchSubwayExitsKakao(stationQuery, coord),
};

export type ExitSource = "kakao" | "distance" | "odsay";

export interface ExitChoice {
  exit: string;
  source: ExitSource;
  /** ODsay 값으로 남은 이유(로그·실호출 게이트용). */
  reason?: "walkFailed" | "noRoute" | "exitsFailed" | "noExits" | "odsayUnmeasured" | "candidateFailed" | "timeout";
}

const EXIT_NO = /^[1-9]\d*(?:-[1-9]\d*)?$/;

// 번호 바로 앞 토큰이 역 이름이다(문장 첫머리가 아니다: 「서울역으로 진입하여 서울역 7번 출구까지 역사 내 이동」).
const ALIGHT_PHRASE = /(\S*[^\s\d])\s*(\d+(?:-\d+)?)번\s*출구까지\s*역사\s*내/;
const BOARD_PHRASE = /(\S*[^\s\d])\s*(\d+(?:-\d+)?)번\s*출구로\s*진입하여([^.\n]*)/g;

function acceptNumber(stationToken: string, number: string, stationName: string): string | null {
  if (!EXIT_NO.test(number)) return null;
  const key = normalizeStationName(stationName);
  return key !== "" && normalizeStationName(stationToken) === key ? number : null;
}

/**
 * 카카오 도보 원문에서 출구 번호를 읽는다(순수). 하차는 앞 세 스텝의 첫 「{역} N번 출구까지 역사 내」, 승차는 뒤 세
 * 스텝에서 「{역} N번 출구로 진입하여」 뒤 같은 문장에 「역사 내」가 오는 마지막 것. 「N번 출구 진출 후」는 읽지 않는다
 * (지하상가를 지나는 길의 문장이었다). 번호 앞 역 이름이 그 구간의 역과 다르거나 없으면 읽지 못한 것(null)이다.
 */
export function readKakaoExit(side: ExitSide, stationName: string, descriptions: string[]): string | null {
  if (side === "alight") {
    for (const text of descriptions.slice(0, 3)) {
      const m = text.match(ALIGHT_PHRASE);
      if (m) return acceptNumber(m[1], m[2], stationName);
    }
    return null;
  }
  let last: RegExpMatchArray | null = null;
  for (const text of descriptions.slice(-3)) {
    for (const m of text.matchAll(BOARD_PHRASE)) {
      if (/역사\s*내/.test(m[3])) last = m;
    }
  }
  return last ? acceptNumber(last[1], last[2], stationName) : null;
}

const TIMEOUT = Symbol("timeout");

/** 중단 인자가 없는 호출에 시간 상한을 경주로 건다(늦은 응답은 버린다). */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMEOUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<typeof TIMEOUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMEOUT), ms);
  });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}

function exitOrder(n: string): [number, number] {
  const [a, b] = n.split("-");
  return [Number(a), b === undefined ? 0 : Number(b)];
}

function smallerExit(a: string, b: string): boolean {
  const [a1, a2] = exitOrder(a);
  const [b1, b2] = exitOrder(b);
  return a1 < b1 || (a1 === b1 && a2 < b2);
}

/** ②의 후보: 끝점에 직선으로 가까운 번호 셋 + ODsay 출구(목록에 있을 때). 같은 번호 문서는 가까운 하나만. */
function distanceCandidates(exits: ParsedExit[], target: ExitTarget): ParsedExit[] {
  const byLabel = new Map<string, ParsedExit>();
  for (const e of prefilterExits(exits, target.endpoint, exits.length)) {
    if (!byLabel.has(e.label)) byLabel.set(e.label, e);
  }
  const nearest = [...byLabel.values()].slice(0, 3);
  const odsay = byLabel.get(target.odsayExit);
  return odsay && !nearest.includes(odsay) ? [...nearest, odsay] : nearest;
}

/**
 * 출구 하나를 판정한다. 어떤 실패에도 throw하지 않고 ODsay 값으로 돌아간다. `onExitLookup`은 출구 수집을 한 역 수를
 * 세는 자리다.
 */
export async function chooseExit(
  target: ExitTarget,
  deps: ExitChoiceDeps,
  opts: { walkTimeoutMs: number; onExitLookup?: () => void },
): Promise<ExitChoice> {
  const keep = (reason: NonNullable<ExitChoice["reason"]>): ExitChoice => ({ exit: target.odsayExit, source: "odsay", reason });
  const walkFor = (place: Coord) =>
    target.side === "alight" ? deps.walk(place, target.endpoint) : deps.walk(target.endpoint, place);
  const walk = async (place: Coord): Promise<WalkRouteBriefing | null | "failed" | typeof TIMEOUT> => {
    try {
      return await withTimeout(walkFor(place), opts.walkTimeoutMs);
    } catch {
      return "failed";
    }
  };
  const texts = (route: WalkRouteBriefing) => route.steps.map((s) => s.description);

  // ① 역 좌표에서 끝점까지(승차는 반대로) 한 번.
  const first = await walk(target.station);
  if (first === TIMEOUT) return keep("timeout");
  if (first === "failed") return keep("walkFailed");
  if (first === null) return keep("noRoute");
  const said = readKakaoExit(target.side, target.stationName, texts(first));
  if (said) return { exit: said, source: "kakao" };

  // ② 경로는 받았는데 출구를 읽지 못했을 때만.
  const query = exitQueryStationName(target.stationName);
  let docs: KakaoLocalDocument[];
  try {
    opts.onExitLookup?.();
    docs = await deps.exits(query, target.station);
  } catch {
    return keep("exitsFailed");
  }
  // 닫힌 출구(「4번출구(임시폐쇄)」)는 `parseExitDoc`이 거른다.
  const exits = exitsForLine(docs.flatMap((d) => parseExitDoc(d, query) ?? []), target.lineName);
  if (exits.length === 0) return keep("noExits");
  const candidates = distanceCandidates(exits, target);
  // ODsay 출구를 재지 못하면(가지 번호 등 목록에 없음) 견줄 수 없으니 바꾸지 않는다.
  if (!candidates.some((c) => c.label === target.odsayExit)) return keep("odsayUnmeasured");
  const routes = await Promise.all(candidates.map((c) => walk(c.coord)));
  // 일부만 잰 거리로 고르지 않는다.
  if (routes.some((r) => r === TIMEOUT)) return keep("timeout");
  const measured = routes.filter((r): r is WalkRouteBriefing => r !== null && r !== "failed" && r !== TIMEOUT);
  if (measured.length !== candidates.length) return keep("candidateFailed");

  // 후보 좌표가 역 안으로 붙어 다른 출구로 나가는 길을 내면 그 거리는 말한 출구의 것이다.
  const distance = new Map<string, number>();
  measured.forEach((route, i) => {
    const label = readKakaoExit(target.side, target.stationName, texts(route)) ?? candidates[i].label;
    const prev = distance.get(label);
    if (prev === undefined || route.distanceMeters < prev) distance.set(label, route.distanceMeters);
  });
  let best: { label: string; meters: number } | null = null;
  for (const [label, meters] of distance) {
    if (
      best === null ||
      meters < best.meters ||
      (meters === best.meters &&
        best.label !== target.odsayExit &&
        (label === target.odsayExit || smallerExit(label, best.label)))
    ) {
      best = { label, meters };
    }
  }
  return { exit: best!.label, source: "distance" };
}

export interface ExitChoiceStats {
  judged: number;
  kakao: number;
  distance: number;
  odsay: number;
  walkCalls: number;
  exitLookups: number;
  ms: number;
}

export interface ExitDecision {
  routeKey: string;
  legIndex: number;
  side: ExitSide;
  odsayExit: string;
  choice: ExitChoice;
}

/**
 * 응답에 실리는 경로들의 출구를 다시 고른다. 같은 (승차·하차, 역, 끝점, 노선, ODsay 출구)는 한 번만 판정하고, 판정들은
 * 병렬로 돌며 `stageTimeoutMs` 안에 끝나지 못한 것은 ODsay 값이다. 응답 모양은 그대로고 `exit` 값만 바뀐다.
 * `include`가 있으면 거기서 참인 출구만 판정한다(복합 경로가 뗄 출구에 카카오 호출을 쓰지 않게, §10.2).
 */
export async function applyExitChoice(
  routes: TransitRoute[],
  table: ExitTargetTable,
  ends: { origin: Coord; dest: Coord },
  deps: ExitChoiceDeps,
  opts: {
    walkTimeoutMs: number;
    stageTimeoutMs: number;
    include?: (route: TransitRoute, legIndex: number, side: ExitSide) => boolean;
  },
): Promise<{ routes: TransitRoute[]; decisions: ExitDecision[]; stats: ExitChoiceStats }> {
  const startedAt = Date.now();
  let walkCalls = 0;
  let exitLookups = 0;
  const counted: ExitChoiceDeps = {
    walk: (o, d) => {
      walkCalls++;
      return deps.walk(o, d);
    },
    exits: deps.exits,
  };

  const coordKey = (c: Coord) => `${c.lat},${c.lng}`;
  const unique = new Map<string, ExitTarget>();
  const placements: Array<{ routeKey: string; legIndex: number; target: ExitTarget; key: string }> = [];
  for (const route of routes) {
    route.legs.forEach((leg, legIndex) => {
      for (const draft of table.get(exitTargetKey(route.routeKey, legIndex)) ?? []) {
        // 자리가 어긋났으면 판정하지 않는다(다른 구간의 값을 덮어쓰지 않게).
        if (leg.mode !== "subway" || leg.exit?.[draft.side] !== draft.odsayExit) continue;
        if (opts.include && !opts.include(route, legIndex, draft.side)) continue;
        const endpoint = draft.endpoint === "origin" ? ends.origin : draft.endpoint === "dest" ? ends.dest : draft.endpoint;
        const target: ExitTarget = { ...draft, endpoint };
        const key = [draft.side, coordKey(draft.station), coordKey(endpoint), draft.lineName ?? "", draft.odsayExit].join("|");
        if (!unique.has(key)) unique.set(key, target);
        placements.push({ routeKey: route.routeKey, legIndex, target, key });
      }
    });
  }

  let stageTimer: ReturnType<typeof setTimeout> | undefined;
  const stageLimit = new Promise<typeof TIMEOUT>((resolve) => {
    stageTimer = setTimeout(() => resolve(TIMEOUT), opts.stageTimeoutMs);
  });
  const entries = [...unique.entries()];
  const outcomes = await Promise.all(
    entries.map(async ([, target]): Promise<ExitChoice> => {
      const r = await Promise.race([
        chooseExit(target, counted, { walkTimeoutMs: opts.walkTimeoutMs, onExitLookup: () => exitLookups++ }).catch(
          (): ExitChoice => ({ exit: target.odsayExit, source: "odsay", reason: "walkFailed" }),
        ),
        stageLimit,
      ]);
      return r === TIMEOUT ? { exit: target.odsayExit, source: "odsay", reason: "timeout" } : r;
    }),
  );
  clearTimeout(stageTimer);
  const byKey = new Map(entries.map(([key], i) => [key, outcomes[i]]));

  const decisions: ExitDecision[] = placements.map((p) => ({
    routeKey: p.routeKey,
    legIndex: p.legIndex,
    side: p.target.side,
    odsayExit: p.target.odsayExit,
    choice: byKey.get(p.key)!,
  }));
  const next = routes.map((route) => {
    const mine = decisions.filter((d) => d.routeKey === route.routeKey && d.choice.exit !== d.odsayExit);
    if (mine.length === 0) return route;
    return {
      ...route,
      legs: route.legs.map((leg, legIndex) => {
        const here = mine.filter((d) => d.legIndex === legIndex);
        if (here.length === 0 || !leg.exit) return leg;
        const exit = { ...leg.exit };
        for (const d of here) exit[d.side] = d.choice.exit;
        return { ...leg, exit };
      }),
    };
  });
  const count = (s: ExitSource) => outcomes.filter((o) => o.source === s).length;
  return {
    routes: next,
    decisions,
    stats: {
      judged: outcomes.length,
      kakao: count("kakao"),
      distance: count("distance"),
      odsay: count("odsay"),
      walkCalls,
      exitLookups,
      ms: Date.now() - startedAt,
    },
  };
}
