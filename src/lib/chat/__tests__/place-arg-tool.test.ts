// K3 ②⑥ — 앵커 고정 8도구의 `place` 인자 + get_subway_arrivals의 `stationName` 인자.
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ExecutionContext } from "../types";

const GILDONG = { lat: 37.5378, lng: 127.1417 };
const ANCHOR = { lat: 37.4988, lng: 127.0276, name: "강남역" };
const YEOUIDO = { lat: 37.5219, lng: 126.9245 };
const OSAKA = { lat: 34.6937, lng: 135.5023 };

vi.mock("@/lib/providers/places", () => ({ searchPlaces: vi.fn() }));
vi.mock("@/lib/providers/subway-nearby", () => ({
  fetchNearbySubwayArrivals: vi.fn(async () => []),
  findNearestStationInfo: vi.fn(() => null),
}));
vi.mock("@/lib/providers/seoul-subway-arrival", () => ({
  fetchSubwayArrivals: vi.fn(),
  withArrivalsEn: vi.fn((r: unknown) => r),
}));
vi.mock("@/lib/clinics", () => ({
  findNightClinicsNow: vi.fn(async () => ({ clinics: [], total: 0, basis: "weekday" })),
}));
vi.mock("@/lib/providers/tour-barrier-free", () => ({
  searchBarrierFreeNearby: vi.fn(async () => []),
  getBarrierFreeDetail: vi.fn(),
}));
vi.mock("@/lib/providers/kids-places", () => ({ findKidsPlacesNear: vi.fn(async () => []) }));
vi.mock("@/lib/culture-events", () => ({
  findEventsNear: vi.fn(async () => ({ events: [], total: 0 })),
  isEventServiceArea: vi.fn(() => true),
}));
vi.mock("@/lib/congestion", () => ({ findCongestionNear: vi.fn(async () => ({ area: null })) }));
vi.mock("@/lib/providers/surroundings", () => ({ findSurroundingsNear: vi.fn(async () => []) }));
vi.mock("@/lib/walk-infra", () => ({
  getWalkInfrastructure: vi.fn(async () => ({ audioSignals: { status: "ok" }, osm: { status: "ok" } })),
}));

import { executeFunction } from "../router";
import { searchPlaces } from "@/lib/providers/places";
import { fetchNearbySubwayArrivals } from "@/lib/providers/subway-nearby";
import { fetchSubwayArrivals, withArrivalsEn } from "@/lib/providers/seoul-subway-arrival";
import { findNightClinicsNow } from "@/lib/clinics";
import { searchBarrierFreeNearby } from "@/lib/providers/tour-barrier-free";
import { findKidsPlacesNear } from "@/lib/providers/kids-places";
import { findEventsNear } from "@/lib/culture-events";
import { findCongestionNear } from "@/lib/congestion";
import { findSurroundingsNear } from "@/lib/providers/surroundings";
import { getWalkInfrastructure } from "@/lib/walk-infra";
import { placesNearestFirst } from "@/lib/vergilius/guard";

const mockSearch = vi.mocked(searchPlaces);

function ctx(over: Partial<ExecutionContext> = {}): ExecutionContext {
  return { locale: "ko", dataLocale: "ko", ...over };
}

/** 도구 이름 → 좌표를 받는 provider mock(호출 인자 첫 둘이 lat·lng). */
const TOOLS: [string, ReturnType<typeof vi.fn>][] = [
  ["get_subway_arrivals", vi.mocked(fetchNearbySubwayArrivals)],
  ["get_night_clinics", vi.mocked(findNightClinicsNow)],
  ["get_nearby_barrier_free", vi.mocked(searchBarrierFreeNearby)],
  ["get_kids_places", vi.mocked(findKidsPlacesNear)],
  ["get_nearby_events", vi.mocked(findEventsNear)],
  ["get_congestion", vi.mocked(findCongestionNear)],
  ["get_surroundings", vi.mocked(findSurroundingsNear)],
  ["get_walk_infrastructure", vi.mocked(getWalkInfrastructure)],
];

/** 카드를 내던 도구 5종 — place·앵커 조회에선 카드가 빠져야 한다(기기 위치 self-fetch). */
const CARDED = ["get_subway_arrivals", "get_night_clinics", "get_nearby_barrier_free", "get_kids_places", "get_surroundings"];

describe("앵커 고정 8도구의 place 인자 (K3 ⑥)", () => {
  beforeEach(() => {
    mockSearch.mockReset();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockSearch.mockResolvedValue({ places: [{ name: "여의도역", roadAddress: "서울 영등포구 여의나루로 지하 40", ...YEOUIDO }] } as any);
    for (const [, m] of TOOLS) m.mockClear();
  });

  for (const [name, mock] of TOOLS) {
    it(`${name}: place > 앵커 > 현재 위치 순서로 좌표를 고른다`, async () => {
      await executeFunction(name, { place: "여의도" }, ctx({ userLocation: GILDONG, placeAnchor: ANCHOR }));
      expect(mockSearch).toHaveBeenCalledWith(expect.objectContaining({ query: "여의도" }));
      expect(mock.mock.calls[0][0]).toBe(YEOUIDO.lat);
      expect(mock.mock.calls[0][1]).toBe(YEOUIDO.lng);

      mock.mockClear();
      await executeFunction(name, {}, ctx({ userLocation: GILDONG, placeAnchor: ANCHOR }));
      expect(mock.mock.calls[0][0]).toBe(ANCHOR.lat);

      mock.mockClear();
      await executeFunction(name, {}, ctx({ userLocation: GILDONG }));
      expect(mock.mock.calls[0][0]).toBe(GILDONG.lat);
    });

    it(`${name}: 지명을 못 찾으면 현재 위치로 대체하지 않는다`, async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      mockSearch.mockResolvedValue({ places: [] } as any);
      const r = await executeFunction(name, { place: "없는지명" }, ctx({ userLocation: GILDONG }));
      expect(mock).not.toHaveBeenCalled();
      expect((r.data as { error?: string }).error).toContain("없는지명");
    });

    it(`${name}: 해외 지명은 커버리지 안내 — provider 미호출`, async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      mockSearch.mockResolvedValue({ places: [{ name: "오사카", ...OSAKA }] } as any);
      const r = await executeFunction(name, { place: "오사카" }, ctx({ userLocation: GILDONG }));
      expect(mock).not.toHaveBeenCalled();
      expect((r.data as { outOfCoverage?: boolean }).outOfCoverage).toBe(true);
    });
  }

  it("지명 조회는 해석된 장소를 resolvedPlace로 되돌린다(키워드 1위가 지명과 어긋날 수 있다)", async () => {
    const r = await executeFunction("get_congestion", { place: "여의도" }, ctx({ userLocation: GILDONG }));
    expect((r.data as { resolvedPlace?: string }).resolvedPlace).toBe("여의도역 (서울 영등포구 여의나루로 지하 40)");
    const cur = await executeFunction("get_congestion", {}, ctx({ userLocation: GILDONG }));
    expect((cur.data as { resolvedPlace?: string }).resolvedPlace).toBeUndefined();
  });

  for (const name of CARDED) {
    it(`${name}: place 조회는 카드를 내지 않고 현재 위치 조회는 낸다`, async () => {
      const byPlace = await executeFunction(name, { place: "여의도" }, ctx({ userLocation: GILDONG }));
      expect(byPlace.render).toBeUndefined();
      const byCurrent = await executeFunction(name, {}, ctx({ userLocation: GILDONG }));
      expect(byCurrent.render).toBeDefined();
    });
  }
});

describe("get_subway_arrivals stationName 인자 (K3 ②)", () => {
  const mockByName = vi.mocked(fetchSubwayArrivals);
  beforeEach(() => {
    mockByName.mockReset();
    vi.mocked(fetchNearbySubwayArrivals).mockClear();
    vi.mocked(withArrivalsEn).mockClear();
  });

  it("역명이 있으면 역명 조회 — 좌표·커버리지 무관(위치 없음·해외에서도 호출)", async () => {
    const arrivals = {
      stationName: "천호",
      arrivals: [{ line: "5호선", direction: "하행", trainLineNm: "마천행", message: "천호 도착", currentLocation: "천호", arrivalSeconds: 0 }],
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockByName.mockResolvedValue(arrivals as any);
    const r = await executeFunction("get_subway_arrivals", { stationName: "천호" }, ctx({ userLocation: OSAKA }));
    expect(mockByName).toHaveBeenCalledWith("천호", undefined);
    expect(fetchNearbySubwayArrivals).not.toHaveBeenCalled();
    // A42: 카드와 같은 두 줄만 — 원문·원재료 필드는 LLM에 가지 않는다.
    expect(r.data).toEqual({
      stationName: "천호",
      arrivals: [{ line: "5호선 하행, 마천행", message: "천호 도착." }],
    });
    expect(withArrivalsEn).not.toHaveBeenCalled();
    expect(r.render).toBeUndefined();
    expect(r.source).toEqual([{ label: "source.seoulopen" }]);
  });

  it("비-ko 세션은 영문 필드(E27)를 붙여 데이터 로케일(en) 문장으로 — 근접 조회도 en", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockByName.mockResolvedValue({ stationName: "천호", arrivals: [] } as any);
    await executeFunction("get_subway_arrivals", { stationName: "천호" }, ctx({ locale: "es", dataLocale: "en" }));
    expect(withArrivalsEn).toHaveBeenCalledTimes(1);
    await executeFunction("get_subway_arrivals", {}, ctx({ locale: "es", dataLocale: "en", userLocation: GILDONG }));
    expect(fetchNearbySubwayArrivals).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), "en");
  });

  it("근접 경로도 역마다 카드와 같은 두 줄만 — 원재료 필드는 빠지고 역 상태(3-state)는 보존", async () => {
    vi.mocked(fetchNearbySubwayArrivals).mockResolvedValueOnce([
      {
        stationName: "구로",
        lines: ["1호선"],
        distanceMeters: 120,
        arrivalStatus: "ok",
        arrivals: [
          {
            line: "1호선", direction: "상행", trainLineNm: "청량리행 - 신도림방면", destination: "청량리",
            message: "[8]번째 전역 (구로)", currentLocation: "구로", arrivalSeconds: 1200, express: false, arrivalCode: "99",
          },
        ],
      },
      { stationName: "신도림", lines: ["2호선"], distanceMeters: 800, arrivalStatus: "closed", arrivals: [], firstTime: "05:30" },
    ]);
    const r = await executeFunction("get_subway_arrivals", {}, ctx({ userLocation: GILDONG }));
    const data = r.data as { count: number; arrivals: Array<Record<string, unknown>> };
    expect(data.count).toBe(2);
    expect(data.arrivals[0]).toEqual({
      stationName: "구로", lines: ["1호선"], distanceMeters: 120, arrivalStatus: "ok",
      arrivals: [{ line: "1호선 상행, 청량리행 - 신도림방면", message: "8정거장 전 구로." }],
    });
    expect(data.arrivals[1]).toEqual({
      stationName: "신도림", lines: ["2호선"], distanceMeters: 800, arrivalStatus: "closed", arrivals: [], firstTime: "05:30",
    });
  });

  it("실시간 미제공 역은 arrivals:null을 그대로 싣는다 — 0건과 구분", async () => {
    mockByName.mockResolvedValue(null);
    const r = await executeFunction("get_subway_arrivals", { stationName: "부산역" }, ctx());
    expect(r.data).toEqual({ stationName: "부산역", arrivals: null });
  });
});

describe("search_places의 place 인자 (A92)", () => {
  const GANGNAM = { lat: 37.4979, lng: 127.0276 };
  // 강남역에서 위도 0.001도 ≈ 111m, 0.002도 ≈ 222m.
  const NEAR = { name: "가까운약국", roadAddress: "", address: "", category: "약국", lat: 37.4989, lng: 127.0276 };
  const FAR = { name: "먼약국", roadAddress: "", address: "", category: "약국", lat: 37.4999, lng: 127.0276 };

  beforeEach(() => {
    mockSearch.mockReset();
    mockSearch.mockImplementation(async (p) => {
      if (p.query === "강남역") return { places: [{ name: "강남역 2호선", roadAddress: "서울 강남구 강남대로 396", ...GANGNAM }] } as never;
      if (p.query === "오사카") return { places: [{ name: "오사카성", address: "오사카", ...OSAKA }] } as never;
      if (p.query === "없는곳") return { places: [] } as never;
      // 실제 searchPlaces처럼 검색 기준 좌표에서의 거리를 달아 돌려준다.
      return { places: [NEAR, FAR].map((x) => ({ ...x, distanceMeters: 1 })) } as never;
    });
  });

  it("sort=distance + place: 그 지명의 좌표에서 거리순으로 찾고, 거리는 지명 기준 이름으로 싣는다", async () => {
    const r = await executeFunction("search_places", { query: "약국", sort: "distance", place: "강남역" }, ctx({ userLocation: GILDONG, placeAnchor: ANCHOR }));
    expect(mockSearch).toHaveBeenLastCalledWith({ query: "약국", lang: "ko", ...GANGNAM, sort: "distance" });
    expect(r.data).toEqual({
      resolvedPlace: "강남역 2호선 (서울 강남구 강남대로 396)",
      count: 2,
      places: [
        { name: "가까운약국", category: "약국", address: "", distanceFromPlaceMeters: 111 },
        { name: "먼약국", category: "약국", address: "", distanceFromPlaceMeters: 222 },
      ],
    });
    // 베르길리우스의 재정렬(지금 위치 기준)은 이 결과를 건드리지 않는다.
    expect(placesNearestFirst(r.data)).toBe(r.data);
  });

  it("카드의 거리는 종전처럼 지금 위치(또는 보고 있는 장소)에서 잰 값이고, 기준이 없으면 싣지 않는다", async () => {
    const cards = async (over: Partial<ExecutionContext>) =>
      ((await executeFunction("search_places", { query: "약국", sort: "distance", place: "강남역" }, ctx(over))).render as {
        places: { name: string; distanceMeters?: number }[];
      }).places;
    const here = await cards({ userLocation: GILDONG });
    expect(here.map((p) => p.name)).toEqual(["가까운약국", "먼약국"]);
    expect(here[0].distanceMeters).toBeGreaterThan(10_000);
    for (const p of await cards({})) expect(p.distanceMeters).toBeUndefined();
  });

  it("지명을 못 풀면 기기 위치로 대신하지 않고, 한국 밖이면 말한 장소의 커버리지 안내를 낸다", async () => {
    const missing = await executeFunction("search_places", { query: "약국", sort: "distance", place: "없는곳" }, ctx({ userLocation: GILDONG }));
    expect(missing).toEqual({ data: { error: "'없는곳' 위치를 찾지 못했습니다." } });
    expect(mockSearch).toHaveBeenCalledTimes(1);
    const abroad = await executeFunction("search_places", { query: "약국", sort: "distance", place: "오사카" }, ctx({ userLocation: GILDONG }));
    expect(abroad.data).toMatchObject({ outOfCoverage: true, searchedPlace: "오사카성 (오사카)" });
    expect(abroad.render).toBeUndefined();
    expect(mockSearch).toHaveBeenCalledTimes(2);
  });

  it("거리순이 아닌데 place가 오면 지명을 query에 넣어 종전 검색을 한다(지명을 버리면 기기 근처를 답한다)", async () => {
    await executeFunction("search_places", { query: "맛집", sort: "review", place: "강남역" }, ctx({ userLocation: GILDONG }));
    expect(mockSearch).toHaveBeenLastCalledWith({ query: "강남역 맛집", lang: "ko", ...GILDONG, sort: "review" });
    await executeFunction("search_places", { query: "강남역 맛집", place: "강남역" }, ctx({ userLocation: GILDONG }));
    expect(mockSearch).toHaveBeenLastCalledWith({ query: "강남역 맛집", lang: "ko", ...GILDONG, sort: undefined });
    expect(mockSearch).toHaveBeenCalledTimes(2);
  });
});
