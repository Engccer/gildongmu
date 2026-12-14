import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ExecutionContext } from "../types";

vi.mock("@/lib/providers/seoul-metro-facilities", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/providers/seoul-metro-facilities")>()),
  fetchSeoulMetroFacilities: vi.fn(),
}));
vi.mock("@/lib/providers/korail-facilities", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/providers/korail-facilities")>()),
  fetchStationFacilities: vi.fn(async () => null),
}));

import { executeFunction } from "../router";
import { fetchSeoulMetroFacilities } from "@/lib/providers/seoul-metro-facilities";

const ctx: ExecutionContext = { locale: "ko", dataLocale: "ko" };
const BUSAN = { lat: 35.1797, lng: 129.0767, name: "시청역 부산1호선" };

/** A88 — 역 정보·서울교통공사 시설 도구도 보고 있는 장소가 그 역일 때만 앵커 좌표로 지역을 가린다. */
describe("채팅 역 도구의 지역 좌표 (A88)", () => {
  beforeEach(() => vi.mocked(fetchSeoulMetroFacilities).mockReset().mockResolvedValue(null));

  it("get_station_meta: 앵커가 그 역이면 그 지역 노선만, 카드에도 같은 좌표", async () => {
    const r = await executeFunction("get_station_meta", { stationName: "시청" }, { ...ctx, placeAnchor: BUSAN });
    expect((r.data as { meta: { lines: string[] } }).meta.lines).toEqual(["부산 도시철도 1호선"]);
    expect(r.render).toEqual({ type: "station-meta", stationName: "시청", near: { lat: 35.1797, lng: 129.0767 } });
  });

  it("get_station_meta: 다른 역이거나 사용자 위치뿐이면 좌표 없음(카드 재료도 종전 모양)", async () => {
    const r = await executeFunction("get_station_meta", { stationName: "시청" }, { ...ctx, userLocation: BUSAN });
    expect((r.data as { meta: { lines: string[] } }).meta.lines).toHaveLength(4);
    expect(r.render).toEqual({ type: "station-meta", stationName: "시청" });
  });

  it("get_station_facilities: 앵커 좌표를 서울교통공사 시설 조회에 넘긴다", async () => {
    await executeFunction("get_station_facilities", { stationName: "시청" }, { ...ctx, placeAnchor: BUSAN });
    expect(vi.mocked(fetchSeoulMetroFacilities)).toHaveBeenLastCalledWith("시청", { lat: 35.1797, lng: 129.0767 });
    await executeFunction("get_station_facilities", { stationName: "서면" }, { ...ctx, placeAnchor: BUSAN });
    expect(vi.mocked(fetchSeoulMetroFacilities)).toHaveBeenLastCalledWith("서면", undefined);
  });

  it("질의가 다른 노선을 붙이면 앵커 좌표를 쓰지 않는다(좌표가 노선을 이기지 않게)", async () => {
    const r = await executeFunction("get_station_meta", { stationName: "시청역 2호선" }, { ...ctx, placeAnchor: BUSAN });
    expect((r.data as { meta: { lines: string[] } }).meta.lines).toEqual(["2호선"]);
    const seoul = { lat: 37.5637, lng: 126.9756, name: "시청역 2호선" };
    await executeFunction("get_station_facilities", { stationName: "시청역 부산1호선" }, { ...ctx, placeAnchor: seoul });
    expect(vi.mocked(fetchSeoulMetroFacilities)).toHaveBeenLastCalledWith("시청역 부산1호선", undefined);
    await executeFunction("get_station_facilities", { stationName: "시청역 2호선" }, { ...ctx, placeAnchor: seoul });
    expect(vi.mocked(fetchSeoulMetroFacilities)).toHaveBeenLastCalledWith("시청역 2호선", { lat: 37.5637, lng: 126.9756 });
  });
});
