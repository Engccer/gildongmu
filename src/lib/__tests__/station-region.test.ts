import { describe, it, expect, vi, afterEach } from "vitest";
import {
  stationRegion,
  isOutsideSeoulSources,
  seedLineHintMatches,
  findStationMetaFor,
} from "../station-region";
import { findStationMeta } from "../subway-stations";

// 키가 있어야 provider의 판정이 「키 없음 null」에 가려지지 않는다.
vi.mock("../env", () => ({ env: { SEOUL_SUBWAY_REALTIME_KEY: "test-key", DATA_GO_KR_API_KEY: "test-key" } }));

// seed 좌표 근처(장소 좌표와 같은 수준의 차이). 지역이 다른 같은 이름 역은 서로 80km 이상 떨어져 있다.
const SEOUL_CITY_HALL = { lat: 37.5657, lng: 126.9769 };
const BUSAN_CITY_HALL = { lat: 35.1797, lng: 129.0767 };
const DAEJEON_CITY_HALL = { lat: 36.3517, lng: 127.3867 };
const SEOUL_GYODAE = { lat: 37.4934, lng: 127.0142 };
const BUSAN_SONGJEONG = { lat: 35.1878, lng: 129.2021 };
const SEOUL_SONGJEONG = { lat: 37.5612, lng: 126.8124 };
const JEJU = { lat: 33.4996, lng: 126.5312 };

describe("stationRegion (A88)", () => {
  it("좌표가 그 역을 가리키면 좌표의 지역", () => {
    expect(stationRegion("시청", SEOUL_CITY_HALL)).toBe("capital");
    expect(stationRegion("시청", BUSAN_CITY_HALL)).toBe("busan");
    expect(stationRegion("송정", BUSAN_SONGJEONG)).toBe("busan");
  });

  it("좌표가 없으면 수도권 밖 노선 힌트일 때만 그 지역(카카오 장소 이름)", () => {
    expect(stationRegion("송정역 동해선", undefined)).toBe("busan");
    expect(stationRegion("시청역 부산1호선", undefined)).toBe("busan");
    expect(stationRegion("시청역 대전1호선", undefined)).toBe("daejeon");
    expect(stationRegion("교대역 대구1호선", undefined)).toBe("daegu");
    expect(stationRegion("광주송정역 광주1호선", undefined)).toBe("gwangju");
  });

  it("「1호선」 힌트나 이름만으로는 단정하지 않는다", () => {
    expect(stationRegion("시청역 1호선", undefined)).toBeNull();
    expect(stationRegion("시청", undefined)).toBeNull();
    expect(stationRegion("송정역 5호선", undefined)).toBeNull();
  });

  it("좌표가 역에서 멀면(사용자 위치 등) 힌트로 넘어간다", () => {
    expect(stationRegion("시청", JEJU)).toBeNull();
    expect(stationRegion("송정역 동해선", JEJU)).toBe("busan");
  });
});

describe("isOutsideSeoulSources (A88)", () => {
  it("수도권 밖으로 확인된 역만 참", () => {
    expect(isOutsideSeoulSources("송정역 동해선", undefined)).toBe(true);
    expect(isOutsideSeoulSources("송정", BUSAN_SONGJEONG)).toBe(true);
    expect(isOutsideSeoulSources("송정", SEOUL_SONGJEONG)).toBe(false);
    expect(isOutsideSeoulSources("송정", undefined)).toBe(false); // 가리지 못하면 종전대로 부른다
    expect(isOutsideSeoulSources("시청역 1호선", undefined)).toBe(false);
  });
});

describe("seedLineHintMatches (A88)", () => {
  it("seed 표기의 「도시철도」류 낱말을 떼고도 카카오 힌트와 맞춘다", () => {
    expect(seedLineHintMatches("부산 도시철도 1호선", "부산1호선")).toBe(true);
    expect(seedLineHintMatches("대구 도시철도 2호선", "대구2호선")).toBe(true);
    expect(seedLineHintMatches("광주도시철도 1호선", "광주1호선")).toBe(true);
    expect(seedLineHintMatches("부산 경량도시철도 4호선", "부산4호선")).toBe(true);
    expect(seedLineHintMatches("서울 도시철도 9호선", "9호선")).toBe(true);
    expect(seedLineHintMatches("수도권  도시철도 9호선", "9호선")).toBe(true);
    expect(seedLineHintMatches("인천지하철 1호선", "인천1호선")).toBe(true);
    expect(seedLineHintMatches("1호선", "1호선")).toBe(true);
  });

  it("도시 접두는 남긴다 — 「1호선」이 다른 도시 1호선에 붙지 않는다", () => {
    expect(seedLineHintMatches("부산 도시철도 1호선", "1호선")).toBe(false);
    expect(seedLineHintMatches("대전 도시철도 1호선", "1호선")).toBe(false);
    expect(seedLineHintMatches("인천지하철 1호선", "1호선")).toBe(false);
    expect(seedLineHintMatches("1호선", "부산1호선")).toBe(false);
  });
});

describe("findStationMetaFor (A88)", () => {
  it("좌표가 오면 그 지역 노선만, 머리 필드도 그 역 것", () => {
    expect(findStationMetaFor("시청", SEOUL_CITY_HALL)?.lines).toEqual(["1호선", "2호선"]);
    expect(findStationMetaFor("시청", BUSAN_CITY_HALL)?.lines).toEqual(["부산 도시철도 1호선"]);
    expect(findStationMetaFor("시청", DAEJEON_CITY_HALL)?.lines).toEqual(["대전 도시철도 1호선"]);
    const gyodae = findStationMetaFor("교대", SEOUL_GYODAE);
    expect(gyodae?.lines).toEqual(["2호선", "3호선"]);
    expect(gyodae?.operator).not.toMatch(/부산/);
    expect(gyodae?.nameEn).not.toMatch(/Busan/);
  });

  it("카카오 이름의 도시 힌트로 역 정보가 뜬다(종전 null)", () => {
    expect(findStationMeta("시청역 부산1호선")).toBeNull(); // 고치기 전 경로의 증상
    expect(findStationMetaFor("시청역 부산1호선", undefined)?.lines).toEqual(["부산 도시철도 1호선"]);
    expect(findStationMetaFor("서면역 부산1호선", undefined)?.lines).toContain("부산 도시철도 1호선");
    expect(findStationMetaFor("신논현역 9호선", undefined)).not.toBeNull();
  });

  it("좌표도 수도권 밖 힌트도 없으면 종전과 같다", () => {
    for (const q of ["시청", "교대", "시청역 1호선", "강동역 5호선", "양평역 5호선", "서울역"]) {
      expect(findStationMetaFor(q, undefined)).toEqual(findStationMeta(q));
    }
    expect(findStationMetaFor("시청", JEJU)).toEqual(findStationMeta("시청"));
  });

  it("같은 지역 안 동명이역(양평)은 지역으로 가르지 않는다", () => {
    expect(findStationMetaFor("양평", { lat: 37.5262, lng: 126.8859 })).toEqual(findStationMeta("양평"));
  });
});

describe("서울 원천 provider는 수도권 밖 역을 부르지 않는다 (A88)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("도착: 부산 송정·부산 시청은 null, fetch 0회", async () => {
    const { fetchSubwayArrivals } = await import("../providers/seoul-subway-arrival");
    const spy = vi.spyOn(globalThis, "fetch");
    expect(await fetchSubwayArrivals("송정역 동해선", undefined)).toBeNull();
    expect(await fetchSubwayArrivals("시청", BUSAN_CITY_HALL)).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it("서울교통공사 시설: 부산 송정은 null(음성유도기 seed·엘리베이터도 싣지 않는다), fetch 0회", async () => {
    const { fetchSeoulMetroFacilities } = await import("../providers/seoul-metro-facilities");
    const spy = vi.spyOn(globalThis, "fetch");
    expect(await fetchSeoulMetroFacilities("송정역 동해선", undefined)).toBeNull();
    expect(await fetchSeoulMetroFacilities("시청", DAEJEON_CITY_HALL)).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });
});
