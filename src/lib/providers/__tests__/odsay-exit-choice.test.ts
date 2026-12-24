import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
import type { Coord, TransitRoute, WalkRouteBriefing } from "../../types";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

vi.mock("../bus-service-hours", () => ({ fetchServiceHoursMap: vi.fn(async () => new Map()) }));
vi.mock("../subway-service-hours", () => ({
  fetchSubwayServiceHoursMap: vi.fn(async () => new Map()),
  subwayHoursKey: (r: { stationName: string; lineName: string; wayCode: number }) =>
    `${r.stationName}|${r.lineName}|${r.wayCode}`,
}));
vi.mock("../odsay-express-stops", () => ({ fetchExpressStopsMap: vi.fn(async () => new Map()) }));
vi.mock("../kakao-walk", () => ({ getKakaoWalkBriefing: vi.fn() }));
vi.mock("../kakao-local", async (orig) => ({ ...(await orig()), searchSubwayExitsKakao: vi.fn(async () => []) }));

import { getKakaoWalkBriefing } from "../kakao-walk";
import { searchSubwayExitsKakao } from "../kakao-local";
import { getTransitRoute, getTransitRouteWithExitReport } from "../odsay";

const walkMock = vi.mocked(getKakaoWalkBriefing);
const exitsMock = vi.mocked(searchSubwayExitsKakao);

const ORIGIN = { lat: 37.5, lng: 126.8 };
const DEST = { lat: 37.553, lng: 126.861 };
// ODsay 좌표는 문자열로 온다(x=경도, y=위도).
const AT = { 가양: [126.854, 37.561], 염창: [126.874, 37.547], 등촌: [126.866, 37.551], 당산: [126.902, 37.533], 정류장: [126.867, 37.552] } as const;
const xy = (name: keyof typeof AT, side: "start" | "end") => ({
  [`${side}X`]: String(AT[name][0]),
  [`${side}Y`]: String(AT[name][1]),
});
const coordOf = (name: keyof typeof AT): Coord => ({ lat: AT[name][1], lng: AT[name][0] });

function subway(from: keyof typeof AT, to: keyof typeof AT, exit: { start?: string; end?: string } = {}) {
  return {
    trafficType: 1,
    distance: 3000,
    sectionTime: 8,
    stationCount: 3,
    startName: from,
    endName: to,
    lane: [{ name: "수도권 9호선" }],
    ...xy(from, "start"),
    ...xy(to, "end"),
    ...(exit.start ? { startExitNo: exit.start } : {}),
    ...(exit.end ? { endExitNo: exit.end } : {}),
  };
}
const walk = (distance: number) => ({ trafficType: 3, distance, sectionTime: distance === 0 ? 2 : 4 });

function path(subPath: unknown[], pathType = 1, totalTime = 30) {
  return { pathType, info: { totalTime, payment: 1500, totalWalk: 400 }, subPath };
}

function respond(paths: unknown[]) {
  fetchMock.mockImplementation(async () => ({ ok: true, json: async () => ({ result: { path: paths } }) }));
}

function briefing(...descriptions: string[]): WalkRouteBriefing {
  return { distanceMeters: 300, durationSeconds: 240, steps: descriptions.map((description) => ({ description })) };
}

/** 등촌역 좌표에서 나가는 조회만 「1번 출구」를 말한다. */
function kakaoSays() {
  walkMock.mockImplementation(async ({ origin }) =>
    origin.lat === coordOf("등촌").lat && origin.lng === coordOf("등촌").lng
      ? briefing("등촌역 1번 출구까지 역사 내 이동", "직진 후 100m 이동")
      : briefing("가양역 4번 출구로 진입하여 역사 내 이동"),
  );
}

const subwayLegs = (r: TransitRoute) => r.legs.filter((l) => l.mode === "subway");

beforeEach(() => {
  fetchMock.mockReset();
  walkMock.mockReset();
  exitsMock.mockClear();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("getTransitRoute 출구 판정(A85)", () => {
  it("0m 환승 통로가 낀 경로에서 마지막 지하철 구간의 하차 출구가 바뀐다(자리는 지운 뒤 번호)", async () => {
    // 도보, 지하철, 0m 도보, 지하철, 도보 → legs: 도보, 지하철, 지하철, 도보
    respond([path([walk(300), subway("가양", "염창", { start: "3" }), walk(0), subway("염창", "등촌", { end: "8" }), walk(250)])]);
    kakaoSays();
    const result = (await getTransitRoute({ origin: ORIGIN, dest: DEST, includeStops: true, exitChoice: true }))!;
    expect(result.recommended.legs.map((l) => l.mode)).toEqual(["walk", "subway", "subway", "walk"]);
    expect(result.recommended.legs[2].exit).toEqual({ alight: "1" });
    // 승차 출구는 카카오가 「가양역 4번」을 말한다(끝점에서 역으로 조회).
    expect(result.recommended.legs[1].exit).toEqual({ board: "4" });
    expect(walkMock).toHaveBeenCalledWith(expect.objectContaining({ origin: coordOf("등촌"), dest: DEST, routeMode: "SHORTEST", preciseCoords: true }));
    expect(walkMock).toHaveBeenCalledWith(expect.objectContaining({ origin: ORIGIN, dest: coordOf("가양") }));
  });

  it("환승 구간과 ODsay 값이 없는 자리는 판정하지 않는다", async () => {
    // 첫 지하철은 환승 구간이라 ODsay가 하차 값을 채워도 싣지 않고, 마지막 하차는 ODsay 값이 없다.
    respond([path([walk(300), subway("가양", "염창", { end: "5" }), walk(0), subway("염창", "등촌"), walk(250)])]);
    kakaoSays();
    const { result, exitReport } = await getTransitRouteWithExitReport({ origin: ORIGIN, dest: DEST, includeStops: true, exitChoice: true });
    expect(walkMock).not.toHaveBeenCalled();
    expect(exitReport).toBeNull();
    expect(subwayLegs(result!.recommended).map((l) => l.exit)).toEqual([undefined, undefined]);
  });

  it("지하철 → 버스 환승의 하차 출구는 끝점이 버스 정류장이다", async () => {
    const bus = {
      trafficType: 2, distance: 2000, sectionTime: 10, stationCount: 4, startName: "등촌역", endName: "목적지앞",
      lane: [{ busNo: "6712" }], ...xy("정류장", "start"), endX: "126.861", endY: "37.553",
    };
    respond([path([walk(300), subway("가양", "등촌", { end: "8" }), walk(80), bus, walk(50)], 3)]);
    kakaoSays();
    const result = (await getTransitRoute({ origin: ORIGIN, dest: DEST, includeStops: true, exitChoice: true }))!;
    expect(walkMock).toHaveBeenCalledWith(expect.objectContaining({ origin: coordOf("등촌"), dest: coordOf("정류장") }));
    expect(subwayLegs(result.recommended)[0].exit).toEqual({ alight: "1" });
  });

  it("같은 역·끝점의 두 경로는 조회 한 번이다", async () => {
    respond([
      path([walk(300), subway("가양", "등촌", { end: "8" }), walk(250)]),
      // 더 빨라야 선정에 남는다(축 하나라도 나아야 대안이다).
      path([walk(500), subway("염창", "등촌", { end: "8" }), walk(250)], 1, 25),
    ]);
    kakaoSays();
    const result = (await getTransitRoute({ origin: ORIGIN, dest: DEST, includeStops: true, exitChoice: true }))!;
    expect([result.recommended, ...result.alternatives].map((r) => subwayLegs(r)[0].exit)).toEqual([{ alight: "1" }, { alight: "1" }]);
    expect(walkMock).toHaveBeenCalledTimes(1);
  });

  it("수단 재조회(지하철만) 응답의 출구도 바뀐다", async () => {
    respond([path([walk(300), subway("가양", "등촌", { end: "8" }), walk(250)])]);
    kakaoSays();
    const result = (await getTransitRoute({ origin: ORIGIN, dest: DEST, includeStops: true, modeAxis: "subwayOnly", exitChoice: true }))!;
    expect(result.recommended.routeKey).toBe("s0");
    expect(subwayLegs(result.recommended)[0].exit).toEqual({ alight: "1" });
  });

  it("exitChoice가 꺼진 요청은 includeStops가 켜져 있어도 카카오 호출 0이고 ODsay 값 그대로다", async () => {
    respond([path([walk(300), subway("가양", "등촌", { start: "3", end: "8" }), walk(250)])]);
    kakaoSays();
    const { result, exitReport } = await getTransitRouteWithExitReport({ origin: ORIGIN, dest: DEST, includeStops: true, exitChoice: false });
    expect(walkMock).not.toHaveBeenCalled();
    expect(exitsMock).not.toHaveBeenCalled();
    expect(exitReport).toBeNull();
    expect(subwayLegs(result!.recommended)[0].exit).toEqual({ board: "3", alight: "8" });
  });

  it("켠 응답은 exit 값 말고는 꺼진 응답과 같다", async () => {
    respond([
      path([walk(300), subway("가양", "등촌", { start: "3", end: "8" }), walk(250)]),
      path([walk(300), subway("가양", "염창", { start: "3" }), walk(0), subway("염창", "등촌", { end: "8" }), walk(250)]),
    ]);
    kakaoSays();
    const off = (await getTransitRoute({ origin: ORIGIN, dest: DEST, includeStops: true, exitChoice: false }))!;
    const on = (await getTransitRoute({ origin: ORIGIN, dest: DEST, includeStops: true, exitChoice: true }))!;
    const withoutExit = (r: typeof on) =>
      JSON.parse(JSON.stringify(r, (k, v) => (k === "exit" ? undefined : v)));
    expect(withoutExit(on)).toEqual(withoutExit(off));
    expect(JSON.stringify(on)).not.toBe(JSON.stringify(off));
    // 키 순서도 같다(값만 바뀐다).
    expect(JSON.stringify(withoutExit(on))).toBe(JSON.stringify(withoutExit(off)));
  });

  it("카카오가 전부 실패해도 경로 조회는 살고 ODsay 값이 남는다", async () => {
    respond([path([walk(300), subway("가양", "등촌", { start: "3", end: "8" }), walk(250)])]);
    walkMock.mockRejectedValue(new Error("HTTP 500"));
    const { result, exitReport } = await getTransitRouteWithExitReport({ origin: ORIGIN, dest: DEST, includeStops: true, exitChoice: true });
    expect(subwayLegs(result!.recommended)[0].exit).toEqual({ board: "3", alight: "8" });
    expect(exitReport!.stats).toMatchObject({ judged: 2, odsay: 2 });
  });
});
