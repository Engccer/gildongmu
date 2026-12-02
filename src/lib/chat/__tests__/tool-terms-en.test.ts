/**
 * 영어 대화의 채팅 도구 결과에 번역표 영문 필드를 싣는다(E94). 영어 채팅 답에 버스 종류·시설 이름·행사 분류가
 * 한국어로 섞이던 것을 고친다. 투영은 라우트 `lang=en`과 같은 함수이고, 한국어 대화의 도구 결과는 그대로다.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ExecutionContext } from "../types";

vi.mock("@/lib/culture-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/culture-events")>()),
  findEventsNear: vi.fn(),
}));
vi.mock("@/lib/bus", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bus")>()),
  fetchNearbyBusStops: vi.fn(),
  isUncoveredBusRegion: vi.fn(),
}));
vi.mock("@/lib/nearby-overview", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/nearby-overview")>()),
  assembleNearbyOverview: vi.fn(),
}));
vi.mock("@/lib/providers/korail-facilities", () => ({ fetchStationFacilities: vi.fn() }));
vi.mock("@/lib/providers/seoul-metro-facilities", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/providers/seoul-metro-facilities")>()),
  fetchSeoulMetroFacilities: vi.fn(),
}));

import { executeFunction } from "../router";
import { summarizeBusLine, type BusRouteCandidate } from "@/lib/bus-route";
import { findEventsNear } from "@/lib/culture-events";
import { fetchNearbyBusStops, isUncoveredBusRegion } from "@/lib/bus";
import { fetchStationFacilities } from "@/lib/providers/korail-facilities";
import { assembleNearbyOverview } from "@/lib/nearby-overview";
import { fetchSeoulMetroFacilities } from "@/lib/providers/seoul-metro-facilities";

const CITY_HALL = { lat: 37.5663, lng: 126.9779 };

function ctx(lang: "ko" | "en"): ExecutionContext {
  return { locale: lang, dataLocale: lang, userLocation: CITY_HALL };
}

const EVENTS = [{ id: "e1", title: "전시", category: "전시/미술", district: "중구" }];
const STOPS = [{ name: "시청앞", arrivals: [{ routeNo: "402", routeType: "간선버스" }, { routeNo: "X", routeType: "" }] }];
const METRO = {
  stationName: "시청",
  groups: [
    {
      kind: "elevator",
      facilities: [{ name: "승강기)엘리베이터-시청 1번 출입구 외부#1", location: "1번 출입구" }],
    },
    {
      kind: "restroom",
      facilities: [{ name: "대합실화장실", location: "대합실", parts: { restroomType: "일반(남,여)" } }],
    },
  ],
};

const OVERVIEW = {
  bullets: [
    { kind: "transit", state: "ok", station: { name: "시청", line: "1호선" }, nearest: [] },
    { kind: "events", state: "ok", nearest: [{ name: "전시", event: EVENTS[0] }] },
  ],
};

beforeEach(() => {
  vi.mocked(findEventsNear).mockResolvedValue({ events: EVENTS, total: 1 } as never);
  vi.mocked(fetchNearbyBusStops).mockResolvedValue(STOPS as never);
  vi.mocked(isUncoveredBusRegion).mockResolvedValue(false);
  vi.mocked(fetchStationFacilities).mockResolvedValue(null as never);
  vi.mocked(fetchSeoulMetroFacilities).mockResolvedValue(METRO as never);
  vi.mocked(assembleNearbyOverview).mockResolvedValue({ overview: OVERVIEW, places: [] } as never);
});

describe("영어 대화의 도구 결과에 번역표 영문 필드를 더한다(E94)", () => {
  it("문화행사: 분류·자치구 영문을 더하고 한국어 원문은 남긴다", async () => {
    const r = await executeFunction("get_nearby_events", {}, ctx("en"));
    const [e] = (r.data as { events: Record<string, unknown>[] }).events;
    expect(e).toMatchObject({ category: "전시/미술", categoryEn: "Exhibition and art", district: "중구", districtEn: "Jung-gu" });
  });

  it("버스 도착: 버스 종류 영문을 더하고, 표에 없는 값은 영문 필드 없이 둔다", async () => {
    const r = await executeFunction("get_bus_arrivals", {}, ctx("en"));
    const [a, b] = (r.data as { stops: { arrivals: Record<string, unknown>[] }[] }).stops[0].arrivals;
    expect(a).toMatchObject({ routeType: "간선버스", routeTypeEn: "Trunk bus" });
    expect(b).not.toHaveProperty("routeTypeEn");
  });

  it("역 시설: 서울교통공사 시설 이름과 화장실 종류의 영문을 더한다", async () => {
    const r = await executeFunction("get_station_facilities", { stationName: "시청" }, ctx("en"));
    const groups = (r.data as { metro: typeof METRO }).metro.groups as unknown as { facilities: Record<string, unknown>[] }[];
    expect(groups[0].facilities[0]).toMatchObject({ nameEn: "Elevator" });
    expect(groups[1].facilities[0].parts).toMatchObject({ restroomType: "일반(남,여)", restroomTypeEn: "Men's and women's" });
  });

  it("버스 노선: 영어(roman)일 때만 버스 종류 영문을 더한다", () => {
    const c = {
      line: { source: "seoul", routeId: "1", routeNo: "272", routeType: "간선버스", startStop: "면목동", endStop: "남가좌동" },
      region: "서울",
      stops: [],
      nearYou: null,
    } as unknown as BusRouteCandidate;
    expect(summarizeBusLine(c, true)).toMatchObject({ routeType: "간선버스", routeTypeEn: "Trunk bus" });
    expect(summarizeBusLine(c, false)).not.toHaveProperty("routeTypeEn");
  });

  it("한눈에 보기: 역 노선과 행사 분류·자치구의 영문을 더한다", async () => {
    const r = await executeFunction("get_nearby_overview", {}, ctx("en"));
    const [transit, events] = (r.data as { bullets: Record<string, unknown>[] }).bullets as {
      station?: Record<string, unknown>;
      nearest: { event?: Record<string, unknown> }[];
    }[];
    expect(transit.station).toMatchObject({ line: "1호선", lineEn: "Line 1" });
    expect(events.nearest[0].event).toMatchObject({ districtEn: "Jung-gu" });
  });

  it("한국어 대화의 도구 결과는 그대로다(영문 필드 없음)", async () => {
    for (const [name, args] of [
      ["get_nearby_events", {}],
      ["get_bus_arrivals", {}],
      ["get_station_facilities", { stationName: "시청" }],
      ["get_nearby_overview", {}],
    ] as const) {
      const r = await executeFunction(name, args, ctx("ko"));
      expect(JSON.stringify(r.data)).not.toMatch(/"\w+En"/);
    }
  });
});
