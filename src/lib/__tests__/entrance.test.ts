import { describe, expect, it } from "vitest";
import {
  addressCandidates,
  chooseEntrance,
  NAVI_MAX_BUILDINGS_PER_ADDRESS,
  entranceRemainder,
  isEntranceCandidate,
  type EntranceCandidate,
} from "../entrance";
import fixtures from "./fixtures/entrance/kakao-entrance-2026-08-16.json";

/**
 * A11 출입구 승격의 판정 계층. fixture는 **카카오 실호출 응답 그대로**이고
 * (2026-08-16, `"{목적지명} 출입구"` 질의), 입력 목적지 이름은 **검색이 실제로 주는
 * POI 이름**이다 — 손으로 고른 질의어를 입력으로 삼으면 파이프라인을 검증하지 못한다.
 */
type Fixture = {
  name: string;
  dest: { lat: number; lng: number };
  isEnd: boolean;
  documents: { place_name: string; category_name: string; x: string; y: string }[];
};

const cases = fixtures as unknown as Record<string, Fixture>;

function candidatesOf(key: string): EntranceCandidate[] {
  return cases[key].documents.map((d) => ({
    name: d.place_name,
    category: d.category_name,
    lat: Number(d.y),
    lng: Number(d.x),
  }));
}

/** 그 목적지에서 자격을 통과하는 후보 이름들. */
function eligibleNames(key: string): string[] {
  const c = cases[key];
  return candidatesOf(key)
    .filter((poi) => isEntranceCandidate(c.name, poi))
    .map((poi) => poi.name);
}

describe("entranceRemainder — 이름 잔여 판정", () => {
  it("접두가 맞고 잔여가 출입구 토큰이면 잔여를 준다", () => {
    expect(entranceRemainder("신명중학교", "신명중학교 정문")).toBe("정문");
    expect(entranceRemainder("고덕그라시움아파트", "고덕그라시움아파트 5번게이트")).toBe("5번게이트");
    expect(entranceRemainder("고덕그라시움아파트", "고덕그라시움아파트 Gate 5")).toBe("gate5");
    expect(entranceRemainder("올림픽공원", "올림픽공원 북2문")).toBe("북2문");
    expect(entranceRemainder("서울아산병원", "서울아산병원 출입구3")).toBe("출입구3");
  });

  it("잔여가 비면 출입구가 아니다 — 승격이 멱등이 되는 규칙", () => {
    // 승격된 목적지를 다시 조회해도 자기 자신은 후보가 아니다.
    expect(entranceRemainder("신명중학교 정문", "신명중학교 정문")).toBeNull();
  });

  it("잔여에 시설명이 남으면 부속시설 출입구다 — 탈락", () => {
    expect(
      entranceRemainder("올림픽공원", "올림픽공원 SK올림픽핸드볼경기장 게이트1-3"),
    ).toBeNull();
    expect(entranceRemainder("서울아산병원", "서울아산병원 동관 후문")).toBeNull();
  });

  it("접두가 아니면 타 시설이다 — 탈락", () => {
    expect(entranceRemainder("서울아산병원", "파크리오아파트 정문")).toBeNull();
    expect(entranceRemainder("올림픽공원", "서울올림픽공원 북1문")).toBeNull();
  });

  it("괄호 부가명·공백을 정규화하고 서수 정문을 받는다", () => {
    expect(entranceRemainder("한빛초등학교", "한빛초등학교(본관) 제2정문")).toBe("제2정문");
    expect(entranceRemainder("행복아파트", "행복아파트 1단지 정문")).toBe("1단지정문");
    // 서수는 `정문`뿐 아니라 `문`에도 붙는다(`제1문`) — 한쪽만 받으면 그 이름의
    // 출입구가 조용히 후보에서 빠진다(독립 리뷰 지적).
    expect(entranceRemainder("한빛초등학교", "한빛초등학교 제1문")).toBe("제1문");
  });

  it("동 단위 입구는 자격 토큰이 아니다 — 단지 전체가 목적지면 다른 목적지다", () => {
    expect(entranceRemainder("행복아파트", "행복아파트 101동 출입구")).toBeNull();
  });
});

describe("isEntranceCandidate — 카테고리 축", () => {
  it("지하철 출구는 입출구 카테고리가 아니라 오탐하지 않는다", () => {
    expect(
      isEntranceCandidate("천호역", {
        name: "천호역 5호선 5번출구",
        category: "교통,수송 > 지하철,전철 > 지하철출구",
        lat: 37.538,
        lng: 127.123,
      }),
    ).toBe(false);
  });

  it("이름이 맞아도 카테고리가 다르면 후보가 아니다", () => {
    expect(
      isEntranceCandidate("서울아산병원", {
        name: "서울아산병원 후문주차장",
        category: "교통,수송 > 교통시설 > 주차장",
        lat: 37.526,
        lng: 127.107,
      }),
    ).toBe(false);
  });
});

describe("실호출 fixture — 자격 통과 집합", () => {
  it("신명중학교: 정문 하나", () => {
    expect(eligibleNames("sinmyeong-middle")).toEqual(["신명중학교 정문"]);
  });

  it("고덕그라시움아파트: 정문·후문·게이트 전부", () => {
    expect(eligibleNames("godeok-grasium").sort()).toEqual(
      [
        "고덕그라시움아파트 1번게이트",
        "고덕그라시움아파트 2게이트",
        "고덕그라시움아파트 3번게이트",
        "고덕그라시움아파트 4번게이트",
        "고덕그라시움아파트 5번게이트",
        "고덕그라시움아파트 Gate 5",
        "고덕그라시움아파트 정문",
        "고덕그라시움아파트 후문",
      ].sort(),
    );
  });

  it("올림픽공원: 부속시설 게이트를 걸러 공원 자체의 문만 남긴다", () => {
    // 응답 최상단 3건이 SK올림픽핸드볼경기장 게이트다 — 카테고리만 보면 그것이 뽑힌다.
    expect(eligibleNames("olympic-park").sort()).toEqual(
      ["올림픽공원 남2문", "올림픽공원 남4문", "올림픽공원 동2문", "올림픽공원 북2문", "올림픽공원 서1문"].sort(),
    );
  });

  it("서울아산병원: 타 시설 혼입과 동관 후문을 걸러 낸다", () => {
    expect(eligibleNames("asan-hospital").sort()).toEqual(
      [
        "서울아산병원 남문",
        "서울아산병원 서문",
        "서울아산병원 정문",
        "서울아산병원 출입구1",
        "서울아산병원 출입구3",
        "서울아산병원 출입구5",
      ].sort(),
    );
  });

  it("천호역: 자기 출입구가 없으면 자격 통과 0건", () => {
    expect(eligibleNames("cheonho-station")).toEqual([]);
  });

  it("강동성심병원: 다른 시설 출입구가 15건을 채워도 자기 것만 남는다", () => {
    expect(eligibleNames("gangdong-sacred-heart")).toEqual(["강동성심병원 정문"]);
  });
});

describe("chooseEntrance — 선택과 이득 게이트", () => {
  const sinmyeong = cases["sinmyeong-middle"];
  const grasium = cases["godeok-grasium"];

  it("부지 밖 출발: 대표 좌표를 정문으로 승격한다", () => {
    const match = chooseEntrance({
      placeName: sinmyeong.name,
      dest: sinmyeong.dest,
      from: { lat: 37.5350, lng: 127.1440 }, // 부지 밖
      candidates: candidatesOf("sinmyeong-middle"),
    });
    expect(match?.name).toBe("신명중학교 정문");
    // 백로그 A11이 기록한 오프셋(56m)과 같은 규모여야 한다.
    expect(match!.meters).toBeGreaterThan(40);
    expect(match!.meters).toBeLessThan(80);
  });

  it("출발지를 알면 출발지 최근접 출입구를 고른다", () => {
    const west = chooseEntrance({
      placeName: grasium.name,
      dest: grasium.dest,
      from: { lat: 37.5560, lng: 127.1560 }, // 단지 서쪽
      candidates: candidatesOf("godeok-grasium"),
    });
    const east = chooseEntrance({
      placeName: grasium.name,
      dest: grasium.dest,
      from: { lat: 37.5580, lng: 127.1720 }, // 단지 동쪽
      candidates: candidatesOf("godeok-grasium"),
    });
    expect(west?.name).not.toBe(east?.name);
  });

  it("출발지를 모르면 정문을 고른다", () => {
    const match = chooseEntrance({
      placeName: grasium.name,
      dest: grasium.dest,
      from: null,
      candidates: candidatesOf("godeok-grasium"),
    });
    expect(match?.name).toBe("고덕그라시움아파트 정문");
  });

  it("이미 부지 부근에서 출발하면 승격하지 않는다 — 나갔다 되돌아오는 경로가 된다", () => {
    const match = chooseEntrance({
      placeName: grasium.name,
      dest: grasium.dest,
      from: { lat: grasium.dest.lat, lng: grasium.dest.lng }, // 단지 안
      candidates: candidatesOf("godeok-grasium"),
    });
    expect(match).toBeNull();
  });

  it("승격 폭 상한을 넘는 출입구로는 옮기지 않는다 — 도착 문장이 거짓이 된다", () => {
    const far: EntranceCandidate = {
      name: "큰공원 남문",
      category: "교통,수송 > 입출구",
      lat: 37.5205 + 0.009, // 약 1km 북쪽
      lng: 127.1208,
    };
    const match = chooseEntrance({
      placeName: "큰공원",
      dest: { lat: 37.5205, lng: 127.1208 },
      from: { lat: 37.5000, lng: 127.1208 },
      candidates: [far],
    });
    expect(match).toBeNull();
  });

  it("자격 후보가 없으면 null이다(오류가 아니라 승격 없음)", () => {
    expect(
      chooseEntrance({
        placeName: cases["cheonho-station"].name,
        dest: cases["cheonho-station"].dest,
        from: { lat: 37.5300, lng: 127.1200 },
        candidates: candidatesOf("cheonho-station"),
      }),
    ).toBeNull();
  });
});

/**
 * E18 건물 주출입구(내비게이션용DB) 후보(spec `2026-12-09-e18-building-entrance-design.md` §5).
 * 좌표는 지어낸 값이다(자료 좌표를 fixture로 두지 않는다 — 보안각서 나항).
 */
describe("chooseEntrance — 건물 주출입구 후보(E18)", () => {
  // 위도 0.0001도 ≈ 11.1m.
  const dest = { lat: 37.5, lng: 127.0 };
  const farFrom = { lat: 37.509, lng: 127.0 }; // 북쪽 약 1km
  // 자료는 주소마다 출입구 점이 하나다(같은 주소 행은 같은 점, 리뷰 2026-12-09 실측).
  const row = (dLat: number, name = "가상청사") => ({ name, lat: dest.lat + dLat, lng: dest.lng });
  const gate = (name: string, dLat: number) => ({
    name,
    category: "교통,수송 > 입출구",
    lat: dest.lat + dLat,
    lng: dest.lng,
  });

  it("카카오 후보가 없으면 자료 주출입구로 승격한다", () => {
    expect(
      chooseEntrance({ placeName: "가상청사", dest, from: farFrom, candidates: [], addressRows: [row(0.00036)] }),
    ).toEqual({ name: "가상청사 주출입구", lat: dest.lat + 0.00036, lng: dest.lng, meters: 40, source: "address" });
  });

  it("목적지 이름이 자료의 건물 이름과 같을 때만 후보를 낸다", () => {
    expect(addressCandidates("가상청사", [row(0.0004, "가상청사"), row(0.0004, "")])).toHaveLength(1);
    expect(addressCandidates("가상 청사", [row(0.0004, "가상청사")])).toHaveLength(1); // 공백 무시
    // 주소의 일부(동·몰 안 가게·역)는 주소 공용 출입구로 옮기지 않는다
    expect(addressCandidates("가상아파트 102동", [row(0.0004, "가상아파트")])).toEqual([]);
    expect(addressCandidates("스타벅스 가상몰점", [row(0.0004, "가상몰")])).toEqual([]);
    expect(addressCandidates("가상역 2호선", [row(0.0004, "가상역")])).toEqual([]);
  });

  it("이름 없는 단독 건물 주소는 이름이 달라도 후보를 낸다(위원장 판정 2026-12-09)", () => {
    expect(addressCandidates("서울가상교육청", [row(0.0004, "")])).toHaveLength(1);
    expect(addressCandidates("서울가상교육청", [row(0.0004, ""), row(0.0004, "")])).toEqual([]);
    expect(addressCandidates("가상약국", [row(0.0004, "가상빌딩")])).toEqual([]);
  });

  it("같은 주소 행이 상한을 넘으면 이름이 맞아도 후보를 내지 않는다", () => {
    const many = Array.from({ length: NAVI_MAX_BUILDINGS_PER_ADDRESS + 1 }, () => row(0.0001, "가상궁"));
    expect(addressCandidates("가상궁", many)).toEqual([]);
    expect(addressCandidates("가상궁", many.slice(1))).toHaveLength(1);
  });

  it("카카오 후문과 자료 주출입구 중 출발지에 가까운 쪽", () => {
    const got = chooseEntrance({
      placeName: "가상청사",
      dest,
      from: farFrom,
      candidates: [gate("가상청사 후문", -0.0005)],
      addressRows: [row(0.0004)],
    });
    expect(got).toMatchObject({ name: "가상청사 주출입구", source: "address" });
  });

  it("카카오 정문이 있으면 자료 주출입구가 출발지에 더 가까워도 정문으로 간다", () => {
    // 실측 2026-12-12: 사람이 표시한 정문과 주소 공용 점이 50m 넘게 어긋난 단지가 있다.
    const got = chooseEntrance({
      placeName: "가상청사",
      dest,
      from: farFrom,
      candidates: [gate("가상청사 정문", -0.0005)],
      addressRows: [row(0.0004)],
    });
    expect(got).toMatchObject({ name: "가상청사 정문", source: "kakao" });
  });

  it("카카오 정문이 승격 폭 밖이면 자료 주출입구를 쓴다", () => {
    const got = chooseEntrance({
      placeName: "가상청사",
      dest,
      from: farFrom,
      candidates: [gate("가상청사 정문", -0.0032)],
      addressRows: [row(0.0004)],
    });
    expect(got).toMatchObject({ source: "address" });
  });

  it("동률이면 카카오 정문, 그다음 자료, 그다음 후문", () => {
    const same = 0.0004;
    expect(
      chooseEntrance({ placeName: "가상청사", dest, from: farFrom, candidates: [gate("가상청사 정문", same)], addressRows: [row(same)] }),
    ).toMatchObject({ source: "kakao", name: "가상청사 정문" });
    expect(
      chooseEntrance({ placeName: "가상청사", dest, from: farFrom, candidates: [gate("가상청사 후문", same)], addressRows: [row(same)] }),
    ).toMatchObject({ source: "address" });
  });

  it("출발지를 모르면 카카오 정문, 그다음 자료가 목적지 최근접보다 앞선다", () => {
    expect(
      chooseEntrance({ placeName: "가상청사", dest, candidates: [gate("가상청사 후문", 0.0001)], addressRows: [row(0.0008)] }),
    ).toMatchObject({ source: "address" });
  });

  it("이득 게이트·승격 폭 상한은 자료 후보에도 걸린다", () => {
    const near = { lat: dest.lat + 0.0013, lng: dest.lng }; // 약 145m
    expect(chooseEntrance({ placeName: "가상청사", dest, from: near, candidates: [], addressRows: [row(0.0004)] })).toBeNull();
    expect(chooseEntrance({ placeName: "가상청사", dest, from: farFrom, candidates: [], addressRows: [row(-0.0032)] })).toBeNull();
  });

  it("이미 출입구인 목적지는 자료로 다시 승격하지 않는다(멱등)", () => {
    for (const placeName of ["가상청사 주출입구", "가상중학교 정문", "가상아파트 101동 출입구2"]) {
      expect(chooseEntrance({ placeName, dest, from: farFrom, candidates: [], addressRows: [row(0.0004)] })).toBeNull();
    }
  });

  it("카카오만 있을 때 결과는 종전과 같고 출처만 붙는다", () => {
    expect(
      chooseEntrance({ placeName: "가상청사", dest, from: farFrom, candidates: [gate("가상청사 정문", 0.0004)] }),
    ).toMatchObject({ name: "가상청사 정문", source: "kakao" });
  });
});
