import { describe, it, expect, vi, afterEach } from "vitest";

// env는 import 시점에 동결되므로 키를 모킹해 주입한다(tago-subway.test.ts와 같은 방식).
vi.mock("../../env", () => ({ env: { DATA_GO_KR_API_KEY: "test-key" } }));

import {
  tagoStationRegion,
  seedLineRegion,
  regionNearStation,
  regionalLineName,
  cityLineHintMatches,
  displayLineName,
  fetchStationTimetable,
  type MetroRegion,
} from "../tago-subway";
import { normalizeStationName } from "../../station-match";
import { subwayLineNameEn } from "../../subway-line-names";
import seed from "../../data/subway-stations.json";
import census from "./fixtures/tago-subway-stations-2026-12-15.json";

/**
 * A87: 같은 이름의 역이 여러 도시에 있을 때 첫차·막차에 그 도시 열차가 섞인다.
 * fixture는 TAGO 역 검색의 빈 키워드 전량(1,108역, 2026-12-15 실호출)이다.
 */
const STATIONS = (census.stations as [string, string, string][]).map(([id, name, route]) => ({ id, name, route }));

describe("tagoStationRegion — 전국 전수(A87)", () => {
  it("fixture는 1,108역이고 역 ID 접두는 아는 것뿐이다(새 운영 기관이 생기면 여기서 멈춘다)", () => {
    expect(STATIONS.length).toBe(1108);
    const KNOWN = new Set([
      "ARA", "BGB", "BS", "DG", "DJ", "DXD", "EVE", "GJ", "GMG", "GU", "GXAX", "IAM", "IC", "ICI",
      "KR", "KRK", "KRWSS", "NU", "S", "SLL", "SRAX", "SWWSS", "UIUIS", "ULU",
    ]);
    const prefixes = new Set(STATIONS.map((s) => /^MTR([A-Z]+)/.exec(s.id)?.[1] ?? "?"));
    expect([...prefixes].filter((p) => !KNOWN.has(p))).toEqual([]);
  });

  it("코레일 광역(KRK)은 노선 원문으로 가른다: 동해선은 부산, 대경선은 대구, 나머지는 수도권", () => {
    expect(tagoStationRegion("MTRKRK6K121", "동해")).toBe("busan");
    expect(tagoStationRegion("MTRKRK7K101", "대경선")).toBe("daegu");
    expect(tagoStationRegion("MTRKRK4K110", "경의중앙")).toBe("capital");
    expect(tagoStationRegion("MTRBS10122", "1호선")).toBe("busan");
    expect(tagoStationRegion("MTRBGB10104", "부산김해경전철")).toBe("busan");
    expect(tagoStationRegion("MTRDG10128", "1호선")).toBe("daegu");
    expect(tagoStationRegion("MTRDJ10011", "1호선")).toBe("daejeon");
    expect(tagoStationRegion("MTRGJ1115", "1호선")).toBe("gwangju");
    expect(tagoStationRegion("MTRS11151", "1호선")).toBe("capital");
    expect(tagoStationRegion("MTRKR1135", "1호선")).toBe("capital");
  });

  // 이름별로 모아 지역이 둘 이상인 이름을 센다.
  const groups = new Map<string, { id: string; name: string; route: string; region: MetroRegion }[]>();
  for (const s of STATIONS) {
    const key = normalizeStationName(s.name);
    groups.set(key, [...(groups.get(key) ?? []), { ...s, region: tagoStationRegion(s.id, s.route) }]);
  }
  const crossRegion = [...groups].filter(([, v]) => new Set(v.map((s) => s.region)).size > 1).map(([k]) => k).sort();

  it("지역을 넘어 이름이 겹치는 역은 25곳이다", () => {
    expect(crossRegion).toEqual([
      "고촌", "공항", "교대", "구암", "금곡", "남산", "대곡", "동백", "동천", "송정", "시청", "신천", "신흥",
      "양정", "용문", "용산", "운천", "월드컵경기장", "종합운동장", "죽전", "중동", "중앙", "중앙로", "증산", "화정",
    ]);
  });

  it("좌표 없이 전부 실어도 한 응답 안의 줄 이름은 모두 다르고, 도시를 붙인 이름은 영문 표에 있다", () => {
    for (const [name, rows] of groups) {
      const mixed = new Set(rows.map((s) => s.region)).size > 1;
      const names = rows.map((s) => regionalLineName(displayLineName(s.route), s.region, mixed));
      expect(new Set(names).size, `${name}: ${names.join(", ")}`).toBe(names.length);
      for (const n of names.filter((n) => /^(부산|대구|대전|광주) /.test(n))) {
        expect(subwayLineNameEn(n), n).not.toBeNull();
      }
    }
  });
});

describe("seedLineRegion·regionNearStation", () => {
  it("seed 노선명 전부가 지역으로 갈리고, 수도권 밖 노선은 도시 이름이나 동해선·대경선이다", () => {
    const lines = new Set((seed as { lineName: string }[]).map((s) => s.lineName));
    const outside = [...lines].filter((l) => seedLineRegion(l) !== "capital").sort();
    expect(outside).toEqual([
      "광주도시철도 1호선", "대경선", "대구 도시철도 1호선", "대구 도시철도 2호선", "대구 도시철도 3호선",
      "대전 도시철도 1호선", "동해선", "부산 경량도시철도 4호선", "부산 도시철도 1호선", "부산 도시철도 2호선",
      "부산 도시철도 3호선", "부산김해경전철",
    ]);
  });

  it("시청: 서울·부산·대전 좌표는 각자 그 지역, 5km 밖 좌표는 null", () => {
    expect(regionNearStation("시청역 1호선", 37.5657, 126.9769)).toBe("capital");
    expect(regionNearStation("시청", 35.1797, 129.0767)).toBe("busan");
    expect(regionNearStation("시청", 36.3517, 127.3867)).toBe("daejeon");
    expect(regionNearStation("시청", 33.4996, 126.5312)).toBeNull(); // 제주
    expect(regionNearStation("없는역", 37.5657, 126.9769)).toBeNull();
  });
});

describe("cityLineHintMatches", () => {
  it("도시 붙은 힌트는 지역과 노선을 함께 보고, 힌트 그대로의 일치는 그대로 통과한다", () => {
    expect(cityLineHintMatches("1호선", "busan", "부산1호선")).toBe(true);
    expect(cityLineHintMatches("1호선", "capital", "부산1호선")).toBe(false);
    expect(cityLineHintMatches("2호선", "busan", "부산1호선")).toBe(false);
    expect(cityLineHintMatches("2호선", "daegu", "대구2호선")).toBe(true);
    expect(cityLineHintMatches("부산김해경전철", "busan", "부산김해경전철")).toBe(true);
    expect(cityLineHintMatches("1호선", "capital", "1호선")).toBe(true);
    expect(cityLineHintMatches("인천1호선", "capital", "인천1호선")).toBe(true);
  });
});

describe("regionalLineName", () => {
  it("지역이 섞인 응답의 수도권 밖 N호선만 도시를 붙인다", () => {
    expect(regionalLineName("1호선", "busan", true)).toBe("부산 1호선");
    expect(regionalLineName("1호선", "busan", false)).toBe("1호선");
    expect(regionalLineName("1호선", "capital", true)).toBe("1호선");
    expect(regionalLineName("부산김해경전철", "busan", true)).toBe("부산김해경전철");
    expect(regionalLineName("동해선", "busan", true)).toBe("동해선");
  });
});

// --- fetchStationTimetable: 시청(서울 1·2호선, 부산 1호선, 대전 1호선) ---------------

function ok(json: unknown): Response {
  return { ok: true, status: 200, json: async () => json, text: async () => JSON.stringify(json) } as unknown as Response;
}
function envelope(items: unknown[]): unknown {
  return {
    response: {
      header: { resultCode: "00" },
      body: { totalCount: items.length, items: items.length === 0 ? "" : { item: items.length === 1 ? items[0] : items } },
    },
  };
}
const NO_HOLIDAY = ok({ response: { header: { resultCode: "00" }, body: { items: "" } } });

const CITY_HALL = [
  { subwayStationId: "MTRBS10122", subwayStationName: "시청(연제)", subwayRouteName: "1호선" },
  { subwayStationId: "MTRDJ10011", subwayStationName: "시청", subwayRouteName: "1호선" },
  { subwayStationId: "MTRS11151", subwayStationName: "시청", subwayRouteName: "1호선" },
  { subwayStationId: "MTRS12201", subwayStationName: "시청", subwayRouteName: "2호선" },
  { subwayStationId: "MTRS152565", subwayStationName: "하남시청(덕풍.신장)", subwayRouteName: "5호선" },
];

function stubCityHall(keyword = CITY_HALL): string[] {
  const requested: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const op = url.pathname.split("/").pop();
      if (op === "getRestDeInfo") return NO_HOLIDAY;
      if (op === "GetKwrdFndSubwaySttnList") return ok(envelope(keyword));
      if (op === "GetSubwaySttnAcctoSchdulList") {
        requested.push(url.searchParams.get("subwayStationId")!);
        return ok(envelope([{ endSubwayStationId: "X", endSubwayStationNm: "종점", depTime: "053000" }]));
      }
      throw new Error(`예상 밖 오퍼레이션: ${op}`);
    }),
  );
  return requested;
}

describe("fetchStationTimetable — 같은 이름의 다른 도시 역(A87)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("좌표가 없으면 전부 싣고 수도권 밖 줄에 도시를 붙인다(옛 앱)", async () => {
    stubCityHall();
    const r = await fetchStationTimetable("시청", undefined);
    expect(r!.lines.map((l) => l.lineName)).toEqual(["부산 1호선", "대전 1호선", "1호선", "2호선"]);
  });

  it("서울 시청 좌표면 서울 줄만 남고 다른 도시는 조회하지 않는다", async () => {
    const requested = stubCityHall();
    const r = await fetchStationTimetable("시청역 1호선", { lat: 37.5657, lng: 126.9769 });
    // 장소 이름의 노선 힌트(1호선)는 그대로 노선을 좁힌다.
    expect(r!.lines.map((l) => l.lineName)).toEqual(["1호선"]);
    expect(new Set(requested)).toEqual(new Set(["MTRS11151"]));
  });

  it("부산 시청 좌표면 부산 줄 하나이고, 섞이지 않았으니 도시를 붙이지 않는다", async () => {
    stubCityHall();
    const r = await fetchStationTimetable("시청", { lat: 35.1797, lng: 129.0767 });
    expect(r!.lines.map((l) => l.lineName)).toEqual(["1호선"]);
  });

  it("카카오 장소 이름의 도시 붙은 노선 힌트(「시청역 부산1호선」)는 그 도시의 그 노선으로 읽는다", async () => {
    const requested = stubCityHall();
    const r = await fetchStationTimetable("시청역 부산1호선", { lat: 35.1797, lng: 129.0767 });
    expect(r!.lines.map((l) => l.lineName)).toEqual(["1호선"]);
    expect(new Set(requested)).toEqual(new Set(["MTRBS10122"]));
    // 옛 앱(좌표 없음)도 힌트만으로 부산 줄 하나를 받는다.
    stubCityHall();
    const old = await fetchStationTimetable("시청역 대전1호선", undefined);
    expect(old!.lines.map((l) => l.lineName)).toEqual(["1호선"]);
  });

  it("좌표가 같은 이름의 역에서 멀면(제주) 좁히지 않고 도시를 붙인다", async () => {
    stubCityHall();
    const r = await fetchStationTimetable("시청", { lat: 33.4996, lng: 126.5312 });
    expect(r!.lines.map((l) => l.lineName)).toEqual(["부산 1호선", "대전 1호선", "1호선", "2호선"]);
  });

  it("좌표가 가리키는 지역에 TAGO 역이 없으면 지우지 않고 전부 싣는다(3-state)", async () => {
    stubCityHall(CITY_HALL.filter((s) => !s.subwayStationId.startsWith("MTRDJ")));
    const r = await fetchStationTimetable("시청", { lat: 36.3517, lng: 127.3867 }); // 대전
    expect(r!.lines.map((l) => l.lineName)).toEqual(["부산 1호선", "1호선", "2호선"]);
  });
});
