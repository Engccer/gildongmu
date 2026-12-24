import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import type { Coord, JourneyResult, TransitRoute, WalkRouteBriefing } from "../../types";

// 복합 경로의 출구 판정(A85 §10). 후보는 실제 `getTransitCandidates`(ODsay 응답 가짜 fetch)로 만들어 판정 표의 자리가
// 실제 정규화와 맞는지까지 본다. 카카오 도보·출구는 `JourneyDeps.exitChoice` 가짜 주입이다.
const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

vi.mock("../../providers/bus-service-hours", () => ({ fetchServiceHoursMap: vi.fn(async () => new Map()) }));
vi.mock("../../providers/subway-service-hours", () => ({
  fetchSubwayServiceHoursMap: vi.fn(async () => new Map()),
  subwayHoursKey: (r: { stationName: string; lineName: string; wayCode: number }) =>
    `${r.stationName}|${r.lineName}|${r.wayCode}`,
}));
vi.mock("../../providers/odsay-express-stops", () => ({ fetchExpressStopsMap: vi.fn(async () => new Map()) }));

import { getTransitCandidates } from "../../providers/odsay";
import { getJourney, type JourneyDeps } from "../assemble";

const FROM = { lat: 37.5, lng: 126.8 };
const TO = { lat: 37.553, lng: 126.861 };
// ODsay 좌표는 문자열로 온다(x=경도, y=위도).
const AT = {
  가양: [126.854, 37.561],
  등촌: [126.866, 37.551],
  당산: [126.902, 37.533],
  정류장: [126.867, 37.552],
  출발정류장: [126.81, 37.505],
} as const;
type Place = keyof typeof AT;
const coordOf = (name: Place): Coord => ({ lat: AT[name][1], lng: AT[name][0] });
const stop = (name: Place) => ({ stationName: name, x: String(AT[name][0]), y: String(AT[name][1]) });

function subway(from: Place, to: Place, exit: { start?: string; end?: string } = {}) {
  return {
    trafficType: 1, distance: 3000, sectionTime: 8, stationCount: 3, startName: from, endName: to,
    lane: [{ name: "수도권 9호선" }],
    startX: String(AT[from][0]), startY: String(AT[from][1]), endX: String(AT[to][0]), endY: String(AT[to][1]),
    passStopList: { stations: [stop(from), stop(to)] },
    ...(exit.start ? { startExitNo: exit.start } : {}),
    ...(exit.end ? { endExitNo: exit.end } : {}),
  };
}
function bus(from: Place, to: Place) {
  return {
    trafficType: 2, distance: 2000, sectionTime: 10, stationCount: 4, startName: from, endName: to,
    lane: [{ busNo: "6712" }],
    startX: String(AT[from][0]), startY: String(AT[from][1]), endX: String(AT[to][0]), endY: String(AT[to][1]),
    passStopList: { stations: [stop(from), stop(to)] },
  };
}
const walk = (distance: number) => ({ trafficType: 3, distance, sectionTime: 4 });
const path = (subPath: unknown[], pathType = 1) => ({ pathType, info: { totalTime: 30, payment: 1500, totalWalk: 400 }, subPath });

/** 전체 후보와 지하철만 후보(`SearchPathType=1`)를 따로 준다. */
function respond(all: unknown[], subwayOnly: unknown[] = all) {
  fetchMock.mockImplementation(async (url: string) => ({
    ok: true,
    json: async () => ({ result: { path: String(url).includes("SearchPathType=1") ? subwayOnly : all } }),
  }));
}

const briefing = (...descriptions: string[]): WalkRouteBriefing => ({
  distanceMeters: 300,
  durationSeconds: 240,
  steps: descriptions.map((description) => ({ description })),
});
const same = (a: Coord, b: Coord) => a.lat === b.lat && a.lng === b.lng;

/** 카카오 도보 가짜: 역 좌표에서 나가는 조회는 하차 문장, 역 좌표로 들어가는 조회는 승차 문장을 말한다. */
const SAYS: Partial<Record<Place, { alight?: string; board?: string }>> = {
  등촌: { alight: "등촌역 1번 출구까지 역사 내 이동", board: "등촌역 6번 출구로 진입하여 역사 내 이동" },
  가양: { board: "가양역 4번 출구로 진입하여 역사 내 이동" },
  당산: { alight: "당산역 9번 출구까지 역사 내 이동" },
};
function kakaoWalk() {
  return vi.fn(async (origin: Coord, dest: Coord) => {
    for (const [name, says] of Object.entries(SAYS) as Array<[Place, { alight?: string; board?: string }]>) {
      if (says.alight && same(origin, coordOf(name))) return briefing(says.alight, "직진 후 100m 이동");
      if (says.board && same(dest, coordOf(name))) return briefing("직진 후 100m 이동", says.board);
    }
    return briefing("직진 후 100m 이동");
  });
}

function deps(walkFn: JourneyDeps["exitChoice"]["walk"] = kakaoWalk()) {
  return {
    candidates: vi.fn((p: Parameters<typeof getTransitCandidates>[0]) => getTransitCandidates(p)),
    car: vi.fn(async () => ({ distanceMeters: 2000, durationSeconds: 600, taxiFare: 6000, tollFare: 0, guides: [], provider: "tmap" as const })),
    exits: vi.fn(async () => []),
    stands: vi.fn(async () => []),
    exitChoice: { walk: vi.fn(walkFn), exits: vi.fn(async () => []) },
  } satisfies JourneyDeps;
}
const okReserve = () => "ok" as const;
const station = (name: Place) => ({ name: `${name}역`, coord: coordOf(name) });
const exitsOf = (r: TransitRoute) => r.legs.filter((l) => l.mode === "subway").map((l) => l.exit);

async function journey(req: Parameters<typeof getJourney>[0], d: ReturnType<typeof deps>): Promise<JourneyResult> {
  const out = await getJourney(req, d, okReserve);
  if (out.kind !== "ok") throw new Error(out.kind);
  return out.result;
}

/** 도보 조회 가운데 그 역 좌표가 출발(하차 판정)이거나 도착(승차 판정)인 것. */
const walksAt = (d: ReturnType<typeof deps>, name: Place, side: "board" | "alight") =>
  d.exitChoice.walk.mock.calls.filter(([o, dst]) => same(side === "alight" ? o : dst, coordOf(name)));

beforeEach(() => {
  fetchMock.mockReset();
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
});

describe("복합 경로 출구 판정(A85 §10)", () => {
  const SIMPLE = [path([walk(300), subway("가양", "등촌", { start: "3", end: "8" }), walk(250)])];

  it("승차만 지정하면 하차 출구가 바뀌고 승차 출구는 판정하지 않는다(떼기 전 자리에 건다)", async () => {
    respond(SIMPLE);
    const d = deps();
    const result = await journey({ from: FROM, to: TO, board: station("가양") }, d);
    const [v] = result.variants;
    // 앞 도보가 떼여 자리가 하나 당겨졌어도 하차 출구가 바뀐다.
    expect(v.transit.legs.map((l) => l.mode)).toEqual(["subway", "walk"]);
    expect(exitsOf(v.transit)).toEqual([{ alight: "1" }]);
    expect(walksAt(d, "가양", "board")).toHaveLength(0);
    expect(d.exitChoice.walk).toHaveBeenCalledTimes(1);
    expect(d.exitChoice.walk).toHaveBeenCalledWith(coordOf("등촌"), TO);
  });

  it("하차만 지정하면 승차 출구가 바뀌고 하차 출구는 판정하지 않는다", async () => {
    respond(SIMPLE);
    const d = deps();
    const result = await journey({ from: FROM, to: TO, alight: station("등촌") }, d);
    expect(exitsOf(result.variants[0].transit)).toEqual([{ board: "4" }]);
    expect(walksAt(d, "등촌", "alight")).toHaveLength(0);
    expect(d.exitChoice.walk).toHaveBeenCalledTimes(1);
    expect(d.exitChoice.walk).toHaveBeenCalledWith(FROM, coordOf("가양"));
  });

  it("둘 다 지정하면 끝 출구는 둘 다 떼이고 카카오 도보를 부르지 않는다", async () => {
    respond(SIMPLE);
    const d = deps();
    const result = await journey({ from: FROM, to: TO, board: station("가양"), alight: station("등촌") }, d);
    expect(exitsOf(result.variants[0].transit)).toEqual([undefined]);
    expect(d.exitChoice.walk).not.toHaveBeenCalled();
  });

  it("가운데 출구는 어느 쪽을 지정해도 판정한다(지하철 → 버스 하차, 버스 → 지하철 승차)", async () => {
    respond([path([walk(300), subway("가양", "등촌", { start: "3", end: "8" }), walk(80), bus("정류장", "출발정류장"), walk(50)], 3)]);
    const d1 = deps();
    const toBus = await journey({ from: FROM, to: TO, board: station("가양") }, d1);
    expect(exitsOf(toBus.variants[0].transit)).toEqual([{ alight: "1" }]);
    // 끝점은 다음 탈것의 승차 정류장이다.
    expect(d1.exitChoice.walk).toHaveBeenCalledWith(coordOf("등촌"), coordOf("정류장"));

    respond([path([walk(100), bus("출발정류장", "정류장"), walk(80), subway("등촌", "당산", { start: "2", end: "5" }), walk(200)], 3)]);
    const d2 = deps();
    const fromBus = await journey({ from: FROM, to: TO, alight: station("당산") }, d2);
    expect(exitsOf(fromBus.variants[0].transit)).toEqual([{ board: "6" }]);
    expect(d2.exitChoice.walk).toHaveBeenCalledWith(coordOf("정류장"), coordOf("등촌"));
    expect(walksAt(d2, "당산", "alight")).toHaveLength(0);
  });

  it("지하철만 후보에서 고른 경로의 출구도 바뀐다(풀마다 판정 표를 합친다)", async () => {
    // 전체 후보는 버스뿐이라 가양 승차 경로는 지하철만 후보(s0)에서 찾는다.
    respond([path([walk(100), bus("출발정류장", "정류장"), walk(50)], 2)], SIMPLE);
    const d = deps();
    const result = await journey({ from: FROM, to: TO, board: station("가양") }, d);
    const designated = result.variants.find((v) => v.kind === "designated")!;
    expect(designated.transit.routeKey).toBe("s0");
    expect(exitsOf(designated.transit)).toEqual([{ alight: "1" }]);
  });

  it("출구 판정이 실패하면 조회는 살고 ODsay 값이 남는다", async () => {
    respond(SIMPLE);
    const d = deps(async () => {
      throw new Error("HTTP 500");
    });
    const result = await journey({ from: FROM, to: TO, board: station("가양") }, d);
    expect(exitsOf(result.variants[0].transit)).toEqual([{ alight: "8" }]);
  });

  it("출구 판정이 오지 않으면 상한 뒤 ODsay 값으로 조회가 끝난다", async () => {
    vi.useFakeTimers();
    respond(SIMPLE);
    const d = deps(() => new Promise<never>(() => {}));
    const pending = journey({ from: FROM, to: TO, board: station("가양") }, d);
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await pending;
    expect(exitsOf(result.variants[0].transit)).toEqual([{ alight: "8" }]);
  });

  it("출구 판정이 바꾼 응답은 exit 값 말고는 ODsay 값 응답과 같다", async () => {
    respond([path([walk(300), subway("가양", "등촌", { start: "3", end: "8" }), walk(250)])]);
    const on = await journey({ from: FROM, to: TO, board: station("가양") }, deps());
    const off = await journey({ from: FROM, to: TO, board: station("가양") }, deps(async () => null));
    const withoutExit = (r: JourneyResult) => JSON.stringify(r, (k, v) => (k === "exit" ? undefined : v));
    expect(withoutExit(on)).toBe(withoutExit(off));
    expect(JSON.stringify(on)).not.toBe(JSON.stringify(off));
  });
});
