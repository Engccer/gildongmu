import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/env", () => ({
  hasKakaoKey: vi.fn(() => true),
  hasNaviEntrances: vi.fn(() => false),
}));
vi.mock("@/lib/providers/kakao-address", () => ({
  coordToRoadKey: vi.fn(),
}));
vi.mock("@/lib/providers/navi-buildings", () => ({
  findBuildingEntrances: vi.fn(),
}));
vi.mock("@/lib/providers/kakao-local", () => ({
  searchEntranceCandidatesKakao: vi.fn(),
}));

import { GET } from "../route";
import { hasKakaoKey, hasNaviEntrances } from "@/lib/env";
import { coordToRoadKey } from "@/lib/providers/kakao-address";
import { findBuildingEntrances } from "@/lib/providers/navi-buildings";
import { searchEntranceCandidatesKakao } from "@/lib/providers/kakao-local";

const mockHasKey = vi.mocked(hasKakaoKey);
const mockSearch = vi.mocked(searchEntranceCandidatesKakao);
const mockNavi = vi.mocked(hasNaviEntrances);
const mockRoadKey = vi.mocked(coordToRoadKey);
const mockFind = vi.mocked(findBuildingEntrances);

/** 신명중학교(대표 좌표)와 그 정문 — 실호출 값과 같은 규모(56m). */
const DEST = { lat: 37.5414908976502, lng: 127.149537456547 };
const GATE = {
  place_name: "신명중학교 정문",
  category_name: "교통,수송 > 입출구",
  y: "37.5416844488666",
  x: "127.148953976455",
};

function makeRequest(query: string) {
  return new NextRequest(`http://x/api/places/entrance${query}`);
}

describe("GET /api/places/entrance", () => {
  beforeEach(() => {
    mockHasKey.mockReset();
    mockHasKey.mockReturnValue(true);
    mockSearch.mockReset();
    mockSearch.mockResolvedValue([GATE] as never);
    mockNavi.mockReset();
    mockNavi.mockReturnValue(false);
    mockRoadKey.mockReset();
    mockFind.mockReset();
  });

  it("출입구를 찾으면 승격 좌표와 승격 폭을 준다", async () => {
    const res = await GET(
      makeRequest(`?name=${encodeURIComponent("신명중학교")}&lat=${DEST.lat}&lng=${DEST.lng}&fromLat=37.535&fromLng=127.144`),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.entrance.name).toBe("신명중학교 정문");
    expect(body.entrance.meters).toBeGreaterThan(40);
    expect(body.entrance.meters).toBeLessThan(80);
  });

  it("자격 후보가 없으면 200 entrance:null (오류가 아니라 승격 없음)", async () => {
    mockSearch.mockResolvedValue([
      {
        place_name: "파크리오아파트 정문",
        category_name: "교통,수송 > 입출구",
        y: "37.5",
        x: "127.1",
      },
    ] as never);
    const res = await GET(
      makeRequest(`?name=${encodeURIComponent("신명중학교")}&lat=${DEST.lat}&lng=${DEST.lng}`),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).entrance).toBeNull();
  });

  it("좌표가 없으면 400 — (0,0)으로 위장하지 않는다", async () => {
    const res = await GET(makeRequest(`?name=${encodeURIComponent("신명중학교")}`));
    expect(res.status).toBe(400);
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it("이름이 없으면 400", async () => {
    expect((await GET(makeRequest(`?lat=${DEST.lat}&lng=${DEST.lng}`))).status).toBe(400);
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it("출발지 좌표는 선택이다 — 빈 값이어도 400이 아니다", async () => {
    const res = await GET(
      makeRequest(`?name=${encodeURIComponent("신명중학교")}&lat=${DEST.lat}&lng=${DEST.lng}&fromLat=&fromLng=`),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).entrance.name).toBe("신명중학교 정문");
  });

  it("한국 밖이면 커버리지 마커 — upstream을 부르지 않는다", async () => {
    const res = await GET(makeRequest("?name=Eiffel&lat=48.858&lng=2.294"));
    expect(res.status).toBe(200);
    expect((await res.json()).outOfCoverage).toBe(true);
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it("키가 없으면 404 게이트 — 커버리지 판정보다 뒤다", async () => {
    mockHasKey.mockReturnValue(false);
    const res = await GET(
      makeRequest(`?name=${encodeURIComponent("신명중학교")}&lat=${DEST.lat}&lng=${DEST.lng}`),
    );
    expect(res.status).toBe(404);
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it("upstream 실패는 502 — 0건으로 위장하지 않는다", async () => {
    mockSearch.mockRejectedValue(new Error("HTTP 500"));
    const res = await GET(
      makeRequest(`?name=${encodeURIComponent("신명중학교")}&lat=${DEST.lat}&lng=${DEST.lng}`),
    );
    expect(res.status).toBe(502);
  });
});

/** E18 건물 주출입구(spec `2026-12-09-e18-building-entrance-design.md` §4·§5). 좌표는 지어낸 값이다. */
describe("GET /api/places/entrance — 건물 주출입구(E18)", () => {
  const KEY = { sigungu: "11740", road: "가상길", underground: false, bon: "1", bu: "0" };
  // 대표 좌표 남쪽 약 40m의 건물 문 — 출발지(남쪽 약 700m)에서 정문보다 가깝다.
  const ROW = { name: "신명중학교", lat: DEST.lat - 0.00036, lng: DEST.lng };
  const query = `?name=${encodeURIComponent("신명중학교")}&lat=${DEST.lat}&lng=${DEST.lng}&fromLat=${DEST.lat - 0.0063}&fromLng=${DEST.lng}`;

  beforeEach(() => {
    mockHasKey.mockReturnValue(true);
    mockSearch.mockReset();
    mockSearch.mockResolvedValue([GATE] as never);
    mockNavi.mockReset();
    mockRoadKey.mockReset();
    mockRoadKey.mockResolvedValue(KEY);
    mockFind.mockReset();
    mockFind.mockResolvedValue([ROW]);
  });

  it("스위치가 꺼져 있으면 자료를 찾지 않는다", async () => {
    mockNavi.mockReturnValue(false);
    const body = await (await GET(makeRequest(query))).json();
    expect(mockRoadKey).not.toHaveBeenCalled();
    expect(body.entrance).toMatchObject({ name: "신명중학교 정문", source: "kakao" });
  });

  it("스위치가 켜져 있으면 자료 후보가 카카오 후문과 함께 겨룬다", async () => {
    mockNavi.mockReturnValue(true);
    mockSearch.mockResolvedValue([{ ...GATE, place_name: "신명중학교 후문" }] as never);
    const body = await (await GET(makeRequest(query))).json();
    expect(mockFind).toHaveBeenCalledWith(KEY);
    expect(body.entrance).toMatchObject({ name: "신명중학교 주출입구", source: "address" });
  });

  it("카카오 정문이 있으면 자료 후보가 출발지에 더 가까워도 정문", async () => {
    mockNavi.mockReturnValue(true);
    const body = await (await GET(makeRequest(query))).json();
    expect(mockFind).toHaveBeenCalledWith(KEY);
    expect(body.entrance).toMatchObject({ name: "신명중학교 정문", source: "kakao" });
  });

  it("자료를 못 읽거나 주소가 없으면 카카오 후보만으로 200", async () => {
    mockNavi.mockReturnValue(true);
    mockFind.mockResolvedValue(null);
    expect((await (await GET(makeRequest(query))).json()).entrance.source).toBe("kakao");
    mockRoadKey.mockResolvedValue(null);
    const res = await GET(makeRequest(query));
    expect(res.status).toBe(200);
    expect((await res.json()).entrance.source).toBe("kakao");
  });

  it("자료 쪽이 던져도 카카오 후보만으로 200", async () => {
    mockNavi.mockReturnValue(true);
    mockFind.mockRejectedValue(new Error("boom"));
    const res = await GET(makeRequest(query));
    expect(res.status).toBe(200);
    expect((await res.json()).entrance.source).toBe("kakao");
  });

  it("카카오가 실패하면 자료가 있어도 502", async () => {
    mockNavi.mockReturnValue(true);
    mockSearch.mockRejectedValue(new Error("kakao down"));
    expect((await GET(makeRequest(query))).status).toBe(502);
  });
});
