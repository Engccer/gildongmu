// E88 묶음 ⓐ — 길찾기 세 도구의 말한 출발지(`origin`)와 대중교통 수단 한정(`mode`).
// spec `docs/superpowers/specs/2026-11-14-e88-chat-tool-gaps-design.md` A1·A2.
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ExecutionContext } from "../types";

const GILDONG = { lat: 37.5378, lng: 127.1417 };
const SEOUL_STATION = { lat: 37.5547, lng: 126.9707, name: "서울역", roadAddress: "서울 용산구 한강대로 405" };
const GYEONGBOK = { lat: 37.5796, lng: 126.977, name: "경복궁", nameRoman: "Gyeongbokgung" };
const CHEONHO = { lat: 37.5384, lng: 127.1237, name: "천호역" };
const FUKUOKA = { lat: 33.5902, lng: 130.4017, name: "후쿠오카" };
// 기기 위치(GILDONG)에서 약 50m — 사용자가 「여기」를 이름으로 말한 경우(A84).
const GANA_APT = { lat: 37.5382, lng: 127.1419, name: "가나아파트", roadAddress: "서울 강동구 가나로 1" };

vi.mock("@/lib/providers/places", () => ({ searchPlaces: vi.fn() }));
vi.mock("@/lib/walk-route", () => ({ getWalkRoute: vi.fn() }));
vi.mock("@/lib/car-route", () => ({ getCarRoute: vi.fn() }));
vi.mock("@/lib/providers/odsay", () => ({ getTransitRoute: vi.fn() }));
vi.mock("@/lib/env", async (orig) => ({
  ...(await orig<typeof import("@/lib/env")>()),
  hasWalkRouteKey: () => true,
  hasNcpMapsKeys: () => true,
}));
vi.mock("@/lib/providers/ncp-directions", () => ({
  getCarRouteBriefingEn: vi.fn(async () => ({ distanceMeters: 1, durationSeconds: 1, guides: [] })),
}));

import { executeFunction } from "../router";
import { searchPlaces } from "@/lib/providers/places";
import { getWalkRoute } from "@/lib/walk-route";
import { getCarRoute } from "@/lib/car-route";
import { getTransitRoute } from "@/lib/providers/odsay";
import { getCarRouteBriefingEn } from "@/lib/providers/ncp-directions";

const mockSearch = vi.mocked(searchPlaces);
const mockWalk = vi.mocked(getWalkRoute);
const mockCar = vi.mocked(getCarRoute);
const mockTransit = vi.mocked(getTransitRoute);

const legacyCtx: ExecutionContext = { locale: "ko", dataLocale: "ko", userLocation: GILDONG };
const startCtx: ExecutionContext = { ...legacyCtx, routeStart: { manualOrigin: false } };
/** 말한 출발지의 카드(`route-open`, E93)까지 그리는 클라이언트. */
const openCtx: ExecutionContext = { ...startCtx, routeOpen: true };
const noLocationCtx: ExecutionContext = { locale: "ko", dataLocale: "ko" };
const anchorCtx: ExecutionContext = { ...legacyCtx, placeAnchor: { ...CHEONHO } };

const WALK = { distanceMeters: 3000, durationSeconds: 2400, steps: [{ description: "직진" }, { description: "도착" }] };
const CAR = { distanceMeters: 9000, durationSeconds: 900, guides: [], provider: "tmap" };
const TRANSIT = { recommended: { routeKey: "r0", legs: [] }, alternatives: [], totalCandidates: 1 };
const SUBWAY_ONLY = { recommended: { routeKey: "s0", legs: [] }, alternatives: [], totalCandidates: 2 };

const ROUTE_TOOLS = ["get_walk_route", "get_car_route", "get_transit_route"] as const;
const ORIGIN_LABEL = "서울역 (서울 용산구 한강대로 405)";
const NO_START_BUTTON =
  "말한 출발지에서 출발하는 경로라 답 아래에 안내 시작 버튼이 없습니다. 실시간 안내는 지금 위치에서만 시작할 수 있습니다.";
const OPEN_BUTTON_ONLY =
  "말한 출발지에서 출발하는 경로라 답 아래에 안내 시작 버튼이 없고, 이 경로를 길찾기 화면에서 여는 버튼만 있습니다. 실시간 안내는 지금 위치에서만 시작할 수 있습니다.";

beforeEach(() => {
  mockSearch.mockReset();
  mockSearch.mockImplementation(async ({ query }) => ({
    places:
      query === "서울역" ? [SEOUL_STATION]
      : query === "경복궁" ? [GYEONGBOK]
      : query === "천호역" ? [CHEONHO]
      : query === "후쿠오카" ? [FUKUOKA]
      : query === "길동 가나아파트" ? [GANA_APT]
      : [],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any);
  mockWalk.mockReset();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mockWalk.mockResolvedValue(WALK as any);
  mockCar.mockReset();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mockCar.mockResolvedValue(CAR as any);
  mockTransit.mockReset();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mockTransit.mockImplementation(async (params) => (params.modeAxis === "subwayOnly" ? SUBWAY_ONLY : params.modeAxis ? null : TRANSIT) as any);
});

/** 그 도구가 provider에 넘긴 출발지. */
function originPassed(tool: (typeof ROUTE_TOOLS)[number]) {
  const mock = tool === "get_walk_route" ? mockWalk : tool === "get_car_route" ? mockCar : mockTransit;
  return mock.mock.calls[0][0].origin;
}

describe("말한 출발지(A1)", () => {
  it.each(ROUTE_TOOLS)("%s: 말한 출발지의 좌표로 조회하고 실제로 고른 장소를 data.origin에 싣는다", async (tool) => {
    const r = await executeFunction(tool, { destination: "경복궁", origin: "서울역" }, legacyCtx);
    expect(originPassed(tool)).toEqual({ lat: SEOUL_STATION.lat, lng: SEOUL_STATION.lng });
    expect(r.data.origin).toBe(ORIGIN_LABEL);
    expect(r.data.destination).toBe("경복궁");
  });

  it.each(ROUTE_TOOLS)("%s: 렌더를 내지 않는다 — 신고한 요청의 route-start도, 신고하지 않은 요청의 종전 카드도", async (tool) => {
    const started = await executeFunction(tool, { destination: "경복궁", origin: "서울역" }, startCtx);
    expect(started.render).toBeUndefined();
    const legacy = await executeFunction(tool, { destination: "경복궁", origin: "서울역" }, legacyCtx);
    expect(legacy.render).toBeUndefined();
  });

  it.each(ROUTE_TOOLS)("%s: 신고한 요청이면 버튼이 없다는 사실을 data에 싣는다(A84), 신고하지 않은 요청엔 없다", async (tool) => {
    const started = await executeFunction(tool, { destination: "경복궁", origin: "서울역" }, startCtx);
    expect(started.data.guideStart).toBe(NO_START_BUTTON);
    const legacy = await executeFunction(tool, { destination: "경복궁", origin: "서울역" }, legacyCtx);
    expect(legacy.data.guideStart).toBeUndefined();
  });

  it.each(ROUTE_TOOLS)("%s: 말한 출발지가 지금 위치에서 100m 안이면 안내 시작 카드를 낸다(A84)", async (tool) => {
    const r = await executeFunction(tool, { destination: "경복궁", origin: "길동 가나아파트" }, startCtx);
    expect(originPassed(tool)).toEqual({ lat: GANA_APT.lat, lng: GANA_APT.lng });
    expect(r.data.origin).toBe("가나아파트 (서울 강동구 가나로 1)");
    expect(r.data.guideStart).toBeUndefined();
    expect(r.render).toMatchObject({ type: "route-start" });
  });

  it.each(ROUTE_TOOLS)("%s: 가까운 말한 출발지도 신고하지 않은 요청엔 종전처럼 렌더가 없다", async (tool) => {
    const r = await executeFunction(tool, { destination: "경복궁", origin: "길동 가나아파트" }, legacyCtx);
    expect(r.render).toBeUndefined();
  });

  it("대중교통: 말한 출발지의 답에는 카드용 조회(유료)를 하지 않는다", async () => {
    await executeFunction("get_transit_route", { destination: "경복궁", origin: "서울역" }, startCtx);
    expect(mockTransit).toHaveBeenCalledTimes(1);
    expect(mockTransit.mock.calls[0][0].includeStops).toBeUndefined();
  });

  it.each(ROUTE_TOOLS)("%s: 출발지를 못 풀면 placeNotFound이고 현재 위치로 조회하지 않는다", async (tool) => {
    const r = await executeFunction(tool, { destination: "경복궁", origin: "없는곳" }, startCtx);
    expect(r.data).toEqual({ error: "'없는곳' 위치를 찾지 못했습니다." });
    expect(r.render).toBeUndefined();
    expect(mockWalk).not.toHaveBeenCalled();
    expect(mockCar).not.toHaveBeenCalled();
    expect(mockTransit).not.toHaveBeenCalled();
  });

  it.each(ROUTE_TOOLS)("%s: 위치 권한이 없어도 말한 출발지로 조회한다", async (tool) => {
    const r = await executeFunction(tool, { destination: "경복궁", origin: "서울역" }, noLocationCtx);
    expect(r.data.error).toBeUndefined();
    expect(originPassed(tool)).toEqual({ lat: SEOUL_STATION.lat, lng: SEOUL_STATION.lng });
  });

  it.each(ROUTE_TOOLS)("%s: 장소 채팅에서도 말한 출발지가 실제 위치보다 우선이고, 앵커는 출발지가 되지 않는다", async (tool) => {
    await executeFunction(tool, { destination: "경복궁", origin: "서울역" }, anchorCtx);
    expect(originPassed(tool)).toEqual({ lat: SEOUL_STATION.lat, lng: SEOUL_STATION.lng });
    mockWalk.mockClear();
    mockCar.mockClear();
    mockTransit.mockClear();
    await executeFunction(tool, { destination: "경복궁" }, anchorCtx);
    expect(originPassed(tool)).toEqual(GILDONG);
  });

  it.each(ROUTE_TOOLS)("%s: 출발지가 한국 밖이면 커버리지 안내만 돌려주고 조회하지 않는다", async (tool) => {
    const r = await executeFunction(tool, { destination: "경복궁", origin: "후쿠오카" }, legacyCtx);
    expect(r.data.outOfCoverage).toBe(true);
    // 리뷰 S2: 고른 장소를 싣고, 「현재 위치」가 한국 밖이라는 종전 문장을 쓰지 않는다(사용자는 서울에 있다).
    expect(r.data.origin).toBe("후쿠오카");
    expect(String(r.data.notice)).toContain("말한 출발지");
    expect(String(r.data.notice)).not.toContain("현재 위치");
    expect(mockWalk).not.toHaveBeenCalled();
    expect(mockCar).not.toHaveBeenCalled();
    expect(mockTransit).not.toHaveBeenCalled();
  });

  it.each(ROUTE_TOOLS)("%s: 빈 문자열·문자열 아닌 origin은 없는 것으로 본다(현재 위치 출발, origin 키 없음)", async (tool) => {
    for (const origin of ["", "  ", 3, null]) {
      mockWalk.mockClear();
      mockCar.mockClear();
      mockTransit.mockClear();
      const r = await executeFunction(tool, { destination: "경복궁", origin }, legacyCtx);
      expect(originPassed(tool)).toEqual(GILDONG);
      expect("origin" in r.data).toBe(false);
    }
  });

  it("도보: 경유지·계단 회피와 함께 쓸 수 있다", async () => {
    const r = await executeFunction(
      "get_walk_route",
      { destination: "경복궁", origin: "서울역", via: "천호역", accessible: true },
      startCtx,
    );
    const passed = mockWalk.mock.calls[0][0];
    expect(passed.origin).toEqual({ lat: SEOUL_STATION.lat, lng: SEOUL_STATION.lng });
    expect(passed.via).toEqual({ name: "천호역", lat: CHEONHO.lat, lng: CHEONHO.lng });
    expect(passed.accessible).toBe(true);
    expect(r.render).toBeUndefined();
  });

  it("자동차: 경유지와 함께 쓸 수 있다(리뷰 S5)", async () => {
    await executeFunction("get_car_route", { destination: "경복궁", origin: "서울역", via: "천호역" }, legacyCtx);
    expect(mockCar.mock.calls[0][0]).toEqual({
      origin: { lat: SEOUL_STATION.lat, lng: SEOUL_STATION.lng },
      dest: { lat: GYEONGBOK.lat, lng: GYEONGBOK.lng },
      via: { name: "천호역", lat: CHEONHO.lat, lng: CHEONHO.lng },
    });
  });

  it("자동차 en: 말한 출발지가 영어 경로 조회에도 넘어간다(리뷰 S5)", async () => {
    const enCtx: ExecutionContext = { ...legacyCtx, locale: "en", dataLocale: "en" };
    const r = await executeFunction("get_car_route", { destination: "경복궁", origin: "서울역" }, enCtx);
    expect(vi.mocked(getCarRouteBriefingEn).mock.lastCall?.[0]).toEqual({
      origin: { lat: SEOUL_STATION.lat, lng: SEOUL_STATION.lng },
      dest: { lat: GYEONGBOK.lat, lng: GYEONGBOK.lng },
    });
    expect(r.data.origin).toBe(ORIGIN_LABEL);
    expect(mockCar).not.toHaveBeenCalled();
  });

  it("경유지 미지원(대중교통)은 출발지 해석보다 먼저 판정한다 — 출발지를 검색하지 않는다(리뷰 S4, 자동차 en은 E94부터 경유지 지원)", async () => {
    const transit = await executeFunction("get_transit_route", { destination: "경복궁", origin: "없는곳", via: "천호역" }, legacyCtx);
    expect(transit.data.unsupported).toBe("waypoint");
    expect(mockSearch.mock.calls.map(([q]) => q.query)).not.toContain("없는곳");
    expect(mockTransit).not.toHaveBeenCalled();
  });

  it("도보: 경로 없음에도 출발지를 싣는다", async () => {
    mockWalk.mockResolvedValue(null);
    const r = await executeFunction("get_walk_route", { destination: "경복궁", origin: "서울역" }, legacyCtx);
    expect(r.data).toEqual({ destination: "경복궁", origin: ORIGIN_LABEL, briefing: null });
  });
});

describe("출발지를 말하지 않으면 응답이 종전과 같다(A1)", () => {
  it("도보: data의 키와 순서가 그대로다", async () => {
    const r = await executeFunction("get_walk_route", { destination: "경복궁" }, legacyCtx);
    expect(JSON.stringify(r.data)).toBe(
      JSON.stringify({ destination: "경복궁", distanceMeters: 3000, durationSeconds: 2400, steps: WALK.steps }),
    );
    expect(r.render).toBeUndefined();
  });

  it("자동차: data와 종전 카드가 그대로다", async () => {
    const r = await executeFunction("get_car_route", { destination: "경복궁" }, legacyCtx);
    expect(JSON.stringify(r.data)).toBe(JSON.stringify({ destination: "경복궁", briefing: CAR }));
    expect(r.render).toEqual({ type: "car-route", dest: { lat: GYEONGBOK.lat, lng: GYEONGBOK.lng, name: "경복궁" } });
    expect(mockCar.mock.calls[0][0]).toEqual({ origin: GILDONG, dest: { lat: GYEONGBOK.lat, lng: GYEONGBOK.lng }, via: undefined });
  });

  it("대중교통: data·종전 카드·provider 인자가 그대로다(수단 축 키가 없다)", async () => {
    const r = await executeFunction("get_transit_route", { destination: "경복궁" }, legacyCtx);
    expect(JSON.stringify(r.data)).toBe(JSON.stringify({ destination: "경복궁", route: TRANSIT }));
    expect(r.render).toEqual({ type: "transit-route", dest: { lat: GYEONGBOK.lat, lng: GYEONGBOK.lng, name: "경복궁" } });
    expect(mockTransit.mock.calls[0][0]).toEqual({ origin: GILDONG, dest: { lat: GYEONGBOK.lat, lng: GYEONGBOK.lng }, exitChoice: false });
  });

  it("대중교통: 경로 없음은 route:null뿐이다(수단 한정 표식이 붙지 않는다)", async () => {
    mockTransit.mockResolvedValue(null);
    const r = await executeFunction("get_transit_route", { destination: "경복궁" }, legacyCtx);
    expect(r.data).toEqual({ destination: "경복궁", route: null });
  });
});

describe("대중교통 수단 한정(A2)", () => {
  it("지하철만: provider에 수단 축을 넘기고 한정한 수단을 data.mode에 싣는다", async () => {
    const r = await executeFunction("get_transit_route", { destination: "경복궁", mode: "subway" }, legacyCtx);
    expect(mockTransit.mock.calls[0][0]).toEqual({
      origin: GILDONG,
      dest: { lat: GYEONGBOK.lat, lng: GYEONGBOK.lng },
      modeAxis: "subwayOnly",
      exitChoice: false,
    });
    expect(r.data).toEqual({ destination: "경복궁", mode: "subway", route: SUBWAY_ONLY });
  });

  it("버스만 가는 경로가 없으면 noRouteWithMode로 가른다(route:null만 주지 않는다)", async () => {
    const r = await executeFunction("get_transit_route", { destination: "경복궁", mode: "bus" }, legacyCtx);
    expect(mockTransit.mock.calls[0][0].modeAxis).toBe("busOnly");
    expect(r.data.route).toBeNull();
    expect(r.data.mode).toBe("bus");
    expect(r.data.noRouteWithMode).toBe(true);
    // 리뷰 S1: 다른 경로가 있다고 단정하지 않는다(provider null은 「너무 가까움」도 겹쳐 든다).
    expect(String(r.data.notice)).toContain("경로가 있을 수 있습니다");
  });

  it("조회 실패는 던진다(0건과 다른 상태)", async () => {
    mockTransit.mockRejectedValue(new Error("ODsay 500"));
    await expect(executeFunction("get_transit_route", { destination: "경복궁", mode: "bus" }, legacyCtx)).rejects.toThrow("ODsay 500");
  });

  it("모르는 값은 한정 없이 조회한다", async () => {
    const r = await executeFunction("get_transit_route", { destination: "경복궁", mode: "taxi" }, legacyCtx);
    expect(mockTransit.mock.calls[0][0].modeAxis).toBeUndefined();
    expect(r.data).toEqual({ destination: "경복궁", route: TRANSIT });
  });

  it("신고하지 않은 요청: 종전 카드는 수단을 모르는 채 다시 조회하므로 내지 않는다", async () => {
    const r = await executeFunction("get_transit_route", { destination: "경복궁", mode: "subway" }, legacyCtx);
    expect(r.render).toBeUndefined();
  });

  it("신고한 요청: 카드도 같은 수단 축으로 받은 결과를 싣는다", async () => {
    const r = await executeFunction("get_transit_route", { destination: "경복궁", mode: "subway" }, startCtx);
    expect(mockTransit).toHaveBeenCalledTimes(2);
    expect(mockTransit.mock.calls[1][0]).toMatchObject({ modeAxis: "subwayOnly", includeStops: true, includeLanes: true });
    expect(r.render).toMatchObject({ type: "route-start", mode: "transit", transit: { result: SUBWAY_ONLY } });
  });

  it("신고한 요청: 그 수단의 경로가 없으면 카드도 카드용 조회도 없다", async () => {
    const r = await executeFunction("get_transit_route", { destination: "경복궁", mode: "bus" }, startCtx);
    expect(mockTransit).toHaveBeenCalledTimes(1);
    expect(r.render).toBeUndefined();
  });

  it("출발지와 함께: 말한 출발지에서 그 수단만으로 조회한다", async () => {
    const r = await executeFunction("get_transit_route", { destination: "경복궁", origin: "서울역", mode: "subway" }, startCtx);
    expect(mockTransit.mock.calls[0][0]).toEqual({
      origin: { lat: SEOUL_STATION.lat, lng: SEOUL_STATION.lng },
      dest: { lat: GYEONGBOK.lat, lng: GYEONGBOK.lng },
      modeAxis: "subwayOnly",
      exitChoice: false,
    });
    expect(r.data).toEqual({ destination: "경복궁", origin: ORIGIN_LABEL, guideStart: NO_START_BUTTON, mode: "subway", route: SUBWAY_ONLY });
    expect(r.render).toBeUndefined();
  });
});

describe("말한 출발지의 [길찾기에서 열기] 카드(E93, `route-open` 신고)", () => {
  const OPEN = {
    type: "route-open",
    origin: { lat: SEOUL_STATION.lat, lng: SEOUL_STATION.lng },
    originLabel: "서울역",
    originRoman: null,
    dest: { lat: GYEONGBOK.lat, lng: GYEONGBOK.lng },
    destLabel: "경복궁",
    destRoman: "Gyeongbokgung",
    destPhone: null,
    via: null,
  };

  it.each(ROUTE_TOOLS)("%s: 출발지와 도착지를 실은 카드를 내고, 모델에게 버튼이 하나뿐임을 알린다", async (tool) => {
    const r = await executeFunction(tool, { destination: "경복궁", origin: "서울역" }, openCtx);
    expect(r.render).toEqual(OPEN);
    expect(r.data.guideStart).toBe(OPEN_BUTTON_ONLY);
  });

  it.each(["get_walk_route", "get_car_route"] as const)("%s: 경유지를 싣는다", async (tool) => {
    const r = await executeFunction(tool, { destination: "경복궁", origin: "서울역", via: "천호역" }, openCtx);
    expect(r.render).toEqual({ ...OPEN, via: { lat: CHEONHO.lat, lng: CHEONHO.lng, label: "천호역", labelRoman: null } });
  });

  it("출발지의 서버 로마자를 싣는다(영어 화면의 출발지 이름)", async () => {
    const r = await executeFunction("get_walk_route", { destination: "천호역", origin: "경복궁" }, openCtx);
    expect(r.render).toMatchObject({ originLabel: "경복궁", originRoman: "Gyeongbokgung", destRoman: null });
  });

  it.each(ROUTE_TOOLS)("%s: 위치 권한이 없어도 카드를 낸다", async (tool) => {
    const r = await executeFunction(tool, { destination: "경복궁", origin: "서울역" }, { ...openCtx, userLocation: undefined });
    expect(r.render).toEqual(OPEN);
  });

  it.each(ROUTE_TOOLS)("%s: 지금 위치에서 100m 안이면 종전처럼 안내 시작 카드다", async (tool) => {
    const r = await executeFunction(tool, { destination: "경복궁", origin: "길동 가나아파트" }, openCtx);
    expect(r.render).toMatchObject({ type: "route-start" });
    expect(r.data.guideStart).toBeUndefined();
  });

  it.each(ROUTE_TOOLS)("%s: 출발지를 말하지 않은 답은 이 신고와 무관하게 같다", async (tool) => {
    vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    const before = await executeFunction(tool, { destination: "경복궁" }, startCtx);
    const after = await executeFunction(tool, { destination: "경복궁" }, openCtx);
    vi.restoreAllMocks();
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
  });

  it("대중교통: 카드용 조회(유료)를 하지 않는다", async () => {
    await executeFunction("get_transit_route", { destination: "경복궁", origin: "서울역" }, openCtx);
    expect(mockTransit).toHaveBeenCalledTimes(1);
  });

  it("경로를 못 찾으면 카드가 없고, 버튼이 있다고 말하지 않는다", async () => {
    mockWalk.mockResolvedValue(null);
    const walk = await executeFunction("get_walk_route", { destination: "경복궁", origin: "서울역" }, openCtx);
    expect(walk.render).toBeUndefined();
    expect(walk.data.guideStart).toBeUndefined();
    const bus = await executeFunction("get_transit_route", { destination: "경복궁", origin: "서울역", mode: "bus" }, openCtx);
    expect(bus.render).toBeUndefined();
    expect(bus.data.guideStart).toBe(NO_START_BUTTON);
    const failed = await executeFunction("get_walk_route", { destination: "경복궁", origin: "없는곳" }, openCtx);
    expect(failed.render).toBeUndefined();
  });
});

describe("이미 나간 앱의 응답은 바이트까지 그대로다(E93)", () => {
  // 3697df62(E93 전)의 결과를 글자 그대로 적은 것이다. `route-start`만 신고하는 앱(2.x~3.3)은 말한 출발지의 카드를 모른다.
  const STARTED: Record<(typeof ROUTE_TOOLS)[number], string> = {
    get_walk_route: `{"destination":"경복궁","origin":"${ORIGIN_LABEL}","distanceMeters":3000,"durationSeconds":2400,"steps":[{"description":"직진"},{"description":"도착"}],"guideStart":"${NO_START_BUTTON}"}`,
    get_car_route: `{"destination":"경복궁","origin":"${ORIGIN_LABEL}","briefing":{"distanceMeters":9000,"durationSeconds":900,"guides":[],"provider":"tmap"},"guideStart":"${NO_START_BUTTON}"}`,
    get_transit_route: `{"destination":"경복궁","origin":"${ORIGIN_LABEL}","guideStart":"${NO_START_BUTTON}","route":{"recommended":{"routeKey":"r0","legs":[]},"alternatives":[],"totalCandidates":1}}`,
  };

  it.each(ROUTE_TOOLS)("%s: route-start만 신고한 요청과 신고하지 않은 요청", async (tool) => {
    const started = await executeFunction(tool, { destination: "경복궁", origin: "서울역" }, startCtx);
    expect(JSON.stringify(started.data)).toBe(STARTED[tool]);
    expect(started.render).toBeUndefined();
    const legacy = await executeFunction(tool, { destination: "경복궁", origin: "서울역" }, legacyCtx);
    expect(JSON.stringify(legacy.data)).toBe(STARTED[tool].replace(`,"guideStart":"${NO_START_BUTTON}"`, ""));
    expect(legacy.render).toBeUndefined();
  });
});
