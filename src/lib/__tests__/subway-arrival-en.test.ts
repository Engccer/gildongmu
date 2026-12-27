import { describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/subway-arrival-en-cases.json";
import { arrivalMessageEn, destinationNameEn, enrichArrivalEn, stationNameEn, type ArrivalEnContext } from "../subway-arrival-en";
import { findStationsByName, matchStationsByName } from "../subway-stations";
import type { SubwayArrival, SubwayStation } from "../types";
import en from "../../../messages/en.json";

const STATIONS: SubwayStation[] = fixture.stations.map((s, i) => ({
  stationId: `T${i}`,
  name: s.name,
  nameEn: s.nameEn,
  lineName: s.lineName,
  lat: 37.5,
  lng: 127,
  operator: "test",
  roadAddress: "",
  isTransfer: false,
}));

const ctx: ArrivalEnContext = {
  findStations: (query, lineHint) => matchStationsByName(STATIONS, query, lineHint),
};

const EN_KEYS = ["lineEn", "directionEn", "trainLineNmEn", "messageEn", "currentLocationEn"] as const;

describe("enrichArrivalEn — arvlCd×문장 행렬·seed 영문(E27 §3.4)", () => {
  for (const c of fixture.cases) {
    it(c.name, () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const arrival: SubwayArrival = {
        direction: c.arrival.direction,
        trainLineNm: c.arrival.trainLineNm,
        destination: c.arrival.destination,
        message: c.arrival.message,
        arrivalSeconds: 0,
        express: c.arrival.express ?? false,
        ...(c.arrival.line ? { line: c.arrival.line } : {}),
        ...(c.arrival.arrivalCode ? { arrivalCode: c.arrival.arrivalCode } : {}),
        ...(c.arrival.currentLocation ? { currentLocation: c.arrival.currentLocation } : {}),
      };
      const out = enrichArrivalEn(arrival, ctx);
      const expected = c.expect as Partial<Record<(typeof EN_KEYS)[number], string>>;
      for (const key of EN_KEYS) {
        const want = expected[key];
        if (want === undefined) continue;
        if (want === "absent") expect(out[key], key).toBeUndefined();
        else expect(out[key], key).toBe(want);
      }
      // 한국어 원문은 어느 경우에도 불변(원칙 1).
      expect(out.message).toBe(arrival.message);
      expect(out.trainLineNm).toBe(arrival.trainLineNm);
      expect(out.direction).toBe(arrival.direction);
      warn.mockRestore();
    });
  }

  it("`barvlDt`(arrivalSeconds)는 문장 생성에 쓰이지 않는다", () => {
    const out = enrichArrivalEn(
      { direction: "상행", trainLineNm: "x", destination: "x", message: "전역 출발", arrivalSeconds: 999, express: false, arrivalCode: "3" },
      ctx,
    );
    expect(out.messageEn).toBe("Departed previous station");
  });

  it("행렬 밖 모양은 프로세스당 1회 계측된다(역명 없이 모양만)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const bad = { direction: "상행", trainLineNm: "x", destination: "x", message: "잠실역에 곧 도착합니다", arrivalSeconds: 0, express: false, arrivalCode: "1" };
    enrichArrivalEn(bad, ctx);
    enrichArrivalEn(bad, ctx);
    const calls = warn.mock.calls.filter((c) => String(c[0]).includes("행렬 밖"));
    expect(calls.length).toBe(1);
    expect(String(calls[0][0])).not.toContain("잠실");
    warn.mockRestore();
  });
});

describe("도착 줄의 상행·하행 낱말은 시간표 줄과 같다(E94 문구 확정 18번)", () => {
  // 한 역 화면에서 「Line 6 Down」(도착)과 「Line 6 Downbound」(시간표)로 갈렸던 회귀(2026-12-02 실기기 점검)
  const base: SubwayArrival = { direction: "", trainLineNm: "", destination: "", message: "", arrivalSeconds: 0, express: false };
  it.each([
    ["상행", en.timetable.direction.up],
    ["하행", en.timetable.direction.down],
  ])("%s → %s", (direction, word) => {
    expect(enrichArrivalEn({ ...base, direction }, { findStations: () => [] }).directionEn).toBe(word);
  });
});

describe("두 정거장 전 출발의 문구는 앱 줄(`departedStopsBack`)과 같다(E94)", () => {
  it("messages/en.json의 count 2 문장에서 마침표만 뺀 것", () => {
    const other = /other \{([^}]*)\}/.exec(en.subwayArrival.departedStopsBack)?.[1];
    const { messageEn } = arrivalMessageEn(ctx, "99", "전전역 출발", "5호선");
    expect(`${messageEn}.`).toBe(other?.replace("#", "2"));
  });
});

describe("역 seed로 도착 줄의 역 이름을 옮긴다(E94)", () => {
  const real: ArrivalEnContext = { findStations: findStationsByName };
  it.each([
    ["뚝섬유원지", "7호선", "Jayang (Ttukseom Hangang Park)"],
    ["지제", "1호선", "PyeongtaekJije"],
    ["세종왕릉", "경강선", "Sejongdaewangneung"],
    ["4.19 민주묘지", "우이신설선", "April 19th National Cemetery"],
    ["한대앞", "4호선", "Hanyang Univ. at Ansan"],
    ["한대앞", "수인분당선", "Hanyang Univ. at Ansan"],
    ["효창공원앞", "경의중앙선", "Hyochang Park"],
  ])("%s(%s) → %s", (name, line, want) => {
    expect(stationNameEn(real, name, line)).toBe(want);
  });
});

describe("신길온천은 도착 자료의 이름만 영어로 옮긴다(E94 위원장 판정 2026-12-28)", () => {
  const real: ArrivalEnContext = { findStations: findStationsByName };
  const base: SubwayArrival = { direction: "하행", trainLineNm: "", destination: "", message: "", arrivalSeconds: 0, express: false };
  it.each(["4호선", "수인분당선"])("%s 도착·진입·현재역·방면", (line) => {
    const at = (arrivalCode: string, message: string) =>
      enrichArrivalEn({ ...base, line, arrivalCode, message, currentLocation: "신길온천" }, real);
    expect(at("1", "신길온천 도착").messageEn).toBe("Arrived at Singiloncheon");
    expect(at("0", "신길온천 진입").messageEn).toBe("Approaching Singiloncheon");
    expect(at("1", "신길온천 도착").currentLocationEn).toBe("Singiloncheon");
    expect(enrichArrivalEn({ ...base, line, trainLineNm: "오이도행 - 신길온천방면" }, real).trainLineNmEn).toBe(
      "To Oido via Singiloncheon",
    );
    expect(destinationNameEn(real, "신길온천", line)).toBe("Singiloncheon");
  });

  it("역 자료의 능길은 그대로다", () => {
    expect(stationNameEn(real, "능길", "4호선")).toBe("Neunggil");
  });
});

describe("2호선 지선 행선지(E94 위원장 판정 2026-12-28)", () => {
  const real: ArrivalEnContext = { findStations: findStationsByName };
  const line = "2호선";
  const base: SubwayArrival = { direction: "내선", trainLineNm: "", destination: "", message: "", arrivalSeconds: 0, express: false, line };
  const lineNm = (trainLineNm: string) => enrichArrivalEn({ ...base, trainLineNm }, real).trainLineNmEn;

  it("방면이 있으면 via, 없으면 행선지만", () => {
    // 방면의 영문은 종전 역 이름 규칙 그대로라 부역명이 괄호로 붙는다.
    expect(lineNm("성수지선행 - 용두방면")).toBe("To Seongsu Branch via Yongdu (Dongdaemun-gu Office)");
    expect(lineNm("신도림지선행 - 도림천방면")).toBe("To Sindorim Branch via Dorimcheon");
    expect(lineNm("성수지선행")).toBe("To Seongsu Branch");
    expect(lineNm("신도림지선행")).toBe("To Sindorim Branch");
  });

  it("행선지만 싣는 칸도 같은 이름이고, 2호선 밖에는 쓰지 않는다", () => {
    expect(destinationNameEn(real, "성수지선", line)).toBe("Seongsu Branch");
    expect(destinationNameEn(real, "신도림지선", line)).toBe("Sindorim Branch");
    expect(destinationNameEn(real, "성수지선", "4호선")).toBeNull();
  });

  it("지선이 아닌 행선지는 방면 없이는 종전대로 부재", () => {
    expect(lineNm("성수행")).toBeUndefined();
  });
});

describe("종착 자리 영문(`destinationNameEn`) — 행선 줄과 대중교통 안내가 같은 규칙(E94 응암 순환 판정 2026-12-03)", () => {
  it("6호선 응암순환(상선) 종착은 Eungam Loop, 다른 노선·다른 역은 역명 규칙 그대로", () => {
    expect(destinationNameEn(ctx, "응암순환(상선)", "6호선")).toBe("Eungam Loop");
    expect(destinationNameEn(ctx, "응암순환(상선)", "3호선")).toBeNull();
    expect(destinationNameEn(ctx, "신내", "6호선")).toBe("Sinnae");
  });
});
