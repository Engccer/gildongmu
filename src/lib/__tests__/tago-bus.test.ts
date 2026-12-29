// 2026-06-14 실 TAGO 호출로 envelope·필드명·저상버스 판정 검증 완료(성남시청후문앞 등 실응답). fixture 구조가 실응답과 일치.
import { describe, it, expect, afterEach, vi } from "vitest";

vi.mock("../env", () => ({
  env: { DATA_GO_KR_API_KEY: "test-key" },
}));

import fixture from "./fixtures/tago-bus.json";
import { haversineMeters } from "../geo";
import {
  parseBusStops,
  parseBusArrivals,
  parseBusRouteStops,
  fetchTagoArrivals,
  fetchTagoNearby,
  fetchBusRouteStops,
  parseTagoRouteList,
  parseTagoLineStops,
  parseTagoRouteInterval,
} from "../providers/tago-bus";
import { readItems } from "../providers/datagokr-envelope";

// 공용 파서가 이 서비스의 **실응답**을 읽는지 — 모양 일반 계약은
// providers/__tests__/datagokr-envelope.test.ts가 따로 못 박는다.
describe("readItems — TAGO 실응답", () => {
  it("envelope에서 item 배열을 뽑는다", () => {
    expect(readItems(fixture.nearbyStops).length).toBe(2);
  });
  it("실제 빈 결과 응답은 빈 배열", () => {
    expect(readItems(fixture.empty)).toEqual([]);
  });
});

describe("haversineMeters", () => {
  it("같은 점은 0", () => {
    expect(haversineMeters(35.1795, 129.0756, 35.1795, 129.0756)).toBe(0);
  });
  it("부산역↔부산역환승센터 ≈ 170m(±30m)", () => {
    const d = haversineMeters(35.1795, 129.0756, 35.181, 129.076);
    expect(d).toBeGreaterThan(140);
    expect(d).toBeLessThan(200);
  });
});

describe("parseBusStops", () => {
  it("정류소를 거리 오름차순으로 정렬한다", () => {
    // 출발점을 첫 정류소 좌표로 → 그 정류소가 distance 0으로 맨 앞
    const stops = parseBusStops(fixture.nearbyStops, 35.1795, 129.0756);
    expect(stops.length).toBe(2);
    expect(stops[0].name).toBe("부산역");
    expect(stops[0].distanceMeters).toBe(0);
    expect(stops[0].nodeId).toBe("DGB7011001400");
    expect(stops[0].cityCode).toBe("23");
    expect(stops[0].stopNo).toBe("7011");
    expect(stops[1].distanceMeters).toBeGreaterThan(stops[0].distanceMeters);
    expect(stops[0].arrivals).toEqual([]);
    expect(stops[0].source).toBe("tago");
  });
  it("좌표 결측 항목은 제외", () => {
    const raw = { response: { body: { items: { item: [{ nodeid: "X", nodenm: "결측", citycode: 1 }] } } } };
    expect(parseBusStops(raw, 35, 129)).toEqual([]);
  });
});

describe("parseBusArrivals", () => {
  it("도착 임박 순으로 정렬하고 저상버스를 판정한다", () => {
    const arr = parseBusArrivals(fixture.arrivals);
    expect(arr.length).toBe(2);
    // arrtime 180(81번)이 720(1003번)보다 먼저
    expect(arr[0].source).toBe("tago");
    expect(arr[0].routeNo).toBe("81");
    expect(arr[0].arrivalSeconds).toBe(180);
    expect(arr[0].prevStationCount).toBe(2);
    expect(arr[0].lowFloor).toBe(true);
    expect(arr[0].routeId).toBe("DGB3001");
    expect(arr[1].routeNo).toBe("1003");
    expect(arr[1].lowFloor).toBe(false);
  });
  it("빈 결과는 빈 배열", () => {
    expect(parseBusArrivals(fixture.empty)).toEqual([]);
  });
  it("새 서버 응답(값이 모두 문자열)을 읽고, 같은 노선의 뒤차는 가까운 두 대까지만 싣는다", () => {
    const row = (routeid: string, routeno: string, arrtime: string) => ({
      nodeid: "DJB8001793", nodenm: "송강전통시장", routeid, routeno, routetp: "일반버스", arrtime, arrprevstationcnt: "7", vehicletp: "저상버스",
    });
    const raw = {
      response: {
        header: { resultCode: "00" },
        body: { items: { item: [row("A", "802", "2100"), row("A", "802", "912"), row("B", "5", "1000"), row("A", "802", "1500")] }, totalCount: 4 },
      },
    };
    expect(parseBusArrivals(raw).map((a) => [a.routeNo, a.arrivalSeconds, a.prevStationCount, a.lowFloor])).toEqual([
      ["802", 912, 7, true],
      ["5", 1000, 7, true],
      ["802", 1500, 7, true],
    ]);
  });
  it("새 서버의 빈 결과(items.item이 빈 배열)도 빈 배열", () => {
    expect(parseBusArrivals({ response: { header: { resultCode: "00" }, body: { items: { item: [] }, totalCount: 0 } } })).toEqual([]);
  });
});

describe("parseBusRouteStops", () => {
  it("순번(nodeord) 오름차순으로 정렬", () => {
    const stops = parseBusRouteStops(fixture.routeStops);
    expect(stops.map((s) => s.order)).toEqual([1, 2]);
    expect(stops[0].name).toBe("부산역");
  });
});

function mockFetchSequence(...payloads: unknown[]) {
  const fn = vi.fn();
  for (const p of payloads) {
    fn.mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(p),
    });
  }
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fetchTagoNearby", () => {
  it("근접 정류소 + 각 정류소 도착정보를 병렬로 채운다", async () => {
    // 1) A-2 nearbyStops, 2) 정류소1 A-1, 3) 정류소2 A-1
    mockFetchSequence(fixture.nearbyStops, fixture.arrivals, fixture.empty);
    const stops = await fetchTagoNearby(35.1795, 129.0756);
    expect(stops.length).toBe(2);
    expect(stops[0].arrivalStatus).toBe("ok"); // 조회 성공
    expect(stops[0].arrivals.length).toBe(2); // fixture.arrivals
    expect(stops[1].arrivalStatus).toBe("ok"); // 조회 성공이나 도착 0건(= 정상 "버스 없음")
    expect(stops[1].arrivals).toEqual([]); // fixture.empty
  });

  it("도착조회 실패는 unavailable로 구분(빈 배열로 뭉개지 않음, 개정 노트 §1)", async () => {
    const fn = vi.fn();
    fn.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(fixture.nearbyStops) });
    fn.mockResolvedValueOnce({ ok: false, status: 500, text: async () => "err" }); // 정류소1 도착조회 실패
    fn.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(fixture.arrivals) }); // 정류소2 성공
    vi.stubGlobal("fetch", fn);
    const stops = await fetchTagoNearby(35.1795, 129.0756);
    // 실패 → unavailable (≠ ok+빈배열). 정류소 자체(A-2)는 보존.
    expect(stops[0].arrivalStatus).toBe("unavailable");
    expect(stops[0].arrivals).toEqual([]);
    expect(stops[1].arrivalStatus).toBe("ok");
    expect(stops[1].arrivals.length).toBe(2);
  });

  it("totalCount가 받은 수보다 크면 페이징해 후보 전체를 수집(개정 노트 §3)", async () => {
    // page1에 2건(totalCount 3) → page2에 1건. "10건만 받아 슬라이스"였다면 S3을
    // 영영 못 보고 정렬한다. 페이징으로 3건을 다 모은 뒤 거리 정렬해야 한다.
    const page1 = { response: { header: { resultCode: "00" }, body: { totalCount: 3, items: { item: [
      { citycode: 23, gpslati: 35.1795, gpslong: 129.0756, nodeid: "S1", nodenm: "정류소1" },
      { citycode: 23, gpslati: 35.1796, gpslong: 129.0757, nodeid: "S2", nodenm: "정류소2" },
    ] } } } };
    const page2 = { response: { header: { resultCode: "00" }, body: { totalCount: 3, items: { item: [
      { citycode: 23, gpslati: 35.1797, gpslong: 129.0758, nodeid: "S3", nodenm: "정류소3" },
    ] } } } };
    const fn = vi.fn();
    fn.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(page1) });
    fn.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(page2) });
    // 정류소 3개의 도착조회(모두 빈결과)
    for (let i = 0; i < 3; i++) {
      fn.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(fixture.empty) });
    }
    vi.stubGlobal("fetch", fn);
    const stops = await fetchTagoNearby(35.1795, 129.0756);
    expect(stops.length).toBe(3); // page1 2건으로 끝내지 않고 page2까지 수집
    expect(stops.map((s) => s.nodeId)).toEqual(["S1", "S2", "S3"]); // 거리 오름차순
  });

  it("서비스 에러 envelope는 throw(정보 없음과 구분)", async () => {
    mockFetchSequence(fixture.serviceError);
    await expect(fetchTagoNearby(35.1795, 129.0756)).rejects.toThrow();
  });
});

describe("TAGO 새 서버 (2026-12-30 이전)", () => {
  const newEmpty = { response: { header: { resultCode: "00" }, body: { items: { item: [] }, totalCount: 0 } } };
  const urls = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.map((c) => new URL(String(c[0])).pathname);
  const NEW = "/1613000/ArvlInfo/GetSttnAcctoArvlPrearngeInfoList";
  const OLD = "/1613000/ArvlInfoInqireService/getSttnAcctoArvlPrearngeInfoList";

  it("새 주소와 첫 글자가 대문자인 기능 이름으로 부른다", async () => {
    const fn = mockFetchSequence(fixture.arrivals);
    await fetchTagoArrivals("25", "DJB8001793");
    expect(urls(fn)).toEqual([NEW]);
  });

  it("`response` 없이 header만 온 오류는 0건이 아니라 실패다", async () => {
    mockFetchSequence({ header: { resultCode: "99", resultMsg: "UNKNOWN_ERROR." } });
    await expect(fetchTagoArrivals("39", "JEB405000170")).rejects.toThrow(/UNKNOWN_ERROR/);
  });

  it("도착 정보가 있는 도시의 0건은 그대로 0건이고 옛 서버를 부르지 않는다", async () => {
    const fn = mockFetchSequence(newEmpty);
    expect(await fetchTagoArrivals("21", "BSB1")).toEqual([]);
    expect(urls(fn)).toEqual([NEW]);
  });

  it("도착 정보가 아직 없는 도시(울산)의 0건은 옛 서버에 다시 묻는다", async () => {
    const fn = mockFetchSequence(newEmpty, fixture.arrivals);
    expect(await fetchTagoArrivals("26", "USB1")).toHaveLength(2);
    expect(urls(fn)).toEqual([NEW, OLD]);
  });

  it("그 도시에서 옛 서버도 실패하면 「버스 없음」이 아니라 조회 실패다", async () => {
    mockFetchSequence(newEmpty, { response: { header: { resultCode: 99, resultMsg: "가용한 세션이 존재하지 않습니다. (30/30)" }, body: "" } });
    await expect(fetchTagoArrivals("36010", "MPB1")).rejects.toThrow(/세션/);
  });
});

describe("fetchBusRouteStops", () => {
  it("경유정류소를 순번 순으로 반환", async () => {
    mockFetchSequence(fixture.routeStops);
    const stops = await fetchBusRouteStops("23", "DGB3000");
    expect(stops.map((s) => s.order)).toEqual([1, 2]);
  });
});

// E87: 노선 번호 검색·방면 경유 정류소·배차 간격. 필드 모양은 2026-11-14 실호출(부산 1003번) 응답에서 옮겼다.
describe("parseTagoRouteList · parseTagoLineStops · parseTagoRouteInterval (E87)", () => {
  const body = (item: unknown, totalCount = 0) => ({
    response: { header: { resultCode: "00" }, body: { items: { item }, totalCount } },
  });

  it("노선 목록: 숫자로 온 번호·시각도 읽는다(2220 → 22:20, \"0420\" → 04:20)", () => {
    const raw = body([
      { endnodenm: "부산대학병원", endvehicletime: 2220, routeid: "BSB5201003000", routeno: 1003, routetp: "일반버스", startnodenm: "기장교리", startvehicletime: "0420" },
      { endnodenm: "부산대학병원", endvehicletime: 2345, routeid: "BSB5201003F00", routeno: "1003(심야)", routetp: "일반버스", startnodenm: "기장교리", startvehicletime: 2230 },
    ]);
    expect(parseTagoRouteList(raw, "21")).toEqual([
      { source: "tago", routeId: "BSB5201003000", cityCode: "21", routeNo: "1003", routeType: "일반버스", startStop: "기장교리", endStop: "부산대학병원", firstMinutes: 260, lastMinutes: 1340, intervalMinutes: null },
      { source: "tago", routeId: "BSB5201003F00", cityCode: "21", routeNo: "1003(심야)", routeType: "일반버스", startStop: "기장교리", endStop: "부산대학병원", firstMinutes: 1350, lastMinutes: 1425, intervalMinutes: null },
    ]);
  });

  it("항목이 하나면 객체로 와도 읽는다", () => {
    expect(parseTagoRouteList(body({ routeid: "X1", routeno: 7 }), "22")).toHaveLength(1);
  });

  const ends = { startStop: "기장교리", endStop: "부산대학병원" };
  const stop = (nodeord: number, nodenm: string, updowncd: number) => ({ nodeord, nodenm, updowncd, gpslati: 35.2 + nodeord / 1000, gpslong: 129.2 });

  it("경유 정류소: 첫 묶음은 종점 방면, 다음 묶음은 기점 방면이고 첫 묶음의 끝이 회차 지점이다", () => {
    const stops = parseTagoLineStops(body([stop(3, "다", 1), stop(1, "가", 0), stop(2, "나", 0), stop(4, "라", 1)]), ends);
    expect(stops.map((s) => [s.name, s.towards, s.turnaround])).toEqual([
      ["가", "부산대학병원", false],
      ["나", "부산대학병원", true],
      ["다", "기장교리", false],
      ["라", "기장교리", false],
    ]);
  });

  it("방면은 코드 값이 아니라 순번상 첫 묶음인가로 정한다(코드가 1로 시작해도 같다)", () => {
    const stops = parseTagoLineStops(body([stop(1, "가", 1), stop(2, "나", 0)]), ends);
    expect(stops.map((s) => s.towards)).toEqual(["부산대학병원", "기장교리"]);
  });

  it("묶음이 하나뿐인 노선(편도·순환)에는 회차 지점이 없다", () => {
    const stops = parseTagoLineStops(body([stop(1, "가", 0), stop(2, "나", 0)]), ends);
    expect(stops.some((s) => s.turnaround)).toBe(false);
  });

  it("배차 간격: 양수만 값이고 0·결측은 null이다", () => {
    expect(parseTagoRouteInterval(body({ intervaltime: 10 }))).toBe(10);
    expect(parseTagoRouteInterval(body({ intervaltime: 0 }))).toBeNull();
    expect(parseTagoRouteInterval(body({ routeid: "X" }))).toBeNull();
  });

  it("배차 간격: 새 서버가 한 칸 밀어 준 평일 값을 읽고, 제 칸이 오면 그 칸을 읽는다(대전 603번)", () => {
    expect(parseTagoRouteInterval(body([{ intervalsattime: "13", intervalsuntime: "17" }]))).toBe(13);
    expect(parseTagoRouteInterval(body([{ intervaltime: "13", intervalsattime: "17", intervalsuntime: "18" }]))).toBe(13);
    // 평일 칸이 0으로 왔으면 정보 없음이다. 토요일 값으로 메우지 않는다.
    expect(parseTagoRouteInterval(body([{ intervaltime: "0", intervalsattime: "17" }]))).toBeNull();
  });

  it("새 서버의 띄엄띄엄한 순번(문자열)도 숫자 순서로 세운다", () => {
    const s = (nodeord: string, nodenm: string, updowncd: string) => ({ nodeord, nodenm, updowncd, gpslati: "36.3", gpslong: "127.4" });
    const stops = parseTagoLineStops(body([s("11", "다", "1"), s("2", "가", "0"), s("8", "나", "0")]), ends);
    expect(stops.map((x) => [x.name, x.towards, x.turnaround])).toEqual([
      ["가", "부산대학병원", false],
      ["나", "부산대학병원", true],
      ["다", "기장교리", false],
    ]);
  });
});
