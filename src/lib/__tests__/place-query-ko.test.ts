import { describe, it, expect } from "vitest";
import { isRomanizedQueryShape, koreanAliasOf, koreanFormOfRomanized, namesThePlace, placeKindOf, promoteNamedPlaces } from "../place-query-ko";

const p = (id: string, name: string, category: string) => ({ id, name, category });

describe("koreanFormOfRomanized", () => {
  it("카카오 이름의 어절 앞부분 가운데 로마자가 검색어와 같은 것을 찾는다", () => {
    expect(koreanFormOfRomanized("Myeongdong", ["남산케이블카", "명동거리", "명동교자 본점"])).toBe("명동");
    expect(koreanFormOfRomanized("Samcheong-dong", ["삼청동거리", "삼청공원"])).toBe("삼청동");
    expect(koreanFormOfRomanized("Itaewon", ["경리단길", "이태원거리"])).toBe("이태원");
  });
  it("영어 낱말·짧은 말·숫자가 든 말은 풀지 않는다", () => {
    expect(koreanFormOfRomanized("Seoul Tower", ["YTN서울타워"])).toBeNull();
    expect(koreanFormOfRomanized("63 Building", ["63빌딩"])).toBeNull();
    expect(isRomanizedQueryShape("Jeo")).toBe(false);
  });
});

describe("namesThePlace", () => {
  it("지명 그대로·지명 + 장소 종류 낱말·그 이름의 역만, 분류가 지명·명소·역·시장일 때", () => {
    expect(namesThePlace(p("1", "명동거리", "여행 > 관광,명소 > 테마거리"), "명동")).toBe(true);
    expect(namesThePlace(p("2", "신촌역 2호선", "교통,수송 > 지하철,전철 > 수도권2호선"), "신촌")).toBe(true);
    expect(namesThePlace(p("3", "북촌", "부동산 > 지명"), "북촌")).toBe(true);
    expect(namesThePlace(p("4", "망원시장", "가정,생활 > 시장 > 전통시장"), "망원")).toBe(true);
  });
  it("같은 이름의 가게·잡지사는 지명이 아니다", () => {
    expect(namesThePlace(p("5", "북촌", "서비스,산업 > 출판"), "북촌")).toBe(false);
    expect(namesThePlace(p("6", "명동교자 본점", "음식점 > 한식"), "명동")).toBe(false);
    expect(namesThePlace(p("7", "명동성당앞", "여행 > 관광,명소"), "명동")).toBe(false);
  });
  it("역 뒤에는 노선 이름만 받는다(폐역·주차장·광장은 역이 아니다)", () => {
    expect(placeKindOf(p("8", "경주역", "교통,수송 > 기차,철도 > 기차역"), "경주")).toBe("station");
    expect(placeKindOf(p("9", "범어사역 부산1호선", "교통,수송 > 지하철,전철 > 부산1호선"), "범어사")).toBe("station");
    expect(placeKindOf(p("10", "불국사역 (폐역)", "교통,수송 > 기차,철도 > 기차역 > 폐역"), "불국사")).toBeNull();
    expect(placeKindOf(p("11", "노량진역 공영주차장", "교통,수송 > 교통시설 > 주차장"), "노량진")).toBeNull();
    expect(placeKindOf(p("12", "대전역 동광장", "교통,수송 > 교통시설"), "대전")).toBeNull();
  });
  it("별칭 값과 이름이 정확히 같으면 빌딩도 받되, 음식점·오피스텔은 받지 않는다", () => {
    const tower = p("14", "롯데월드타워", "부동산 > 빌딩");
    expect(placeKindOf(tower, "롯데월드타워", true)).toBe("exact");
    expect(placeKindOf(tower, "롯데월드타워")).toBeNull();
    expect(placeKindOf(p("16", "청와대", "음식점 > 한식 > 육류,고기"), "청와대", true)).toBeNull();
    expect(placeKindOf(p("17", "롯데월드타워앤드롯데월드몰오피스텔", "부동산 > 주거시설 > 오피스텔"), "롯데월드타워", true)).toBeNull();
  });
  it("정규식 기호가 든 값도 글자 그대로 비교한다", () => {
    expect(placeKindOf(p("13", "63빌딩(", "여행 > 관광,명소"), "63빌딩(")).toBe("exact");
  });
});

describe("koreanAliasOf (손으로 적은 별칭 표)", () => {
  it("대소문자·공백·붙임표를 무시하고 찾는다", () => {
    expect(koreanAliasOf("Seoul Tower")).toBe("N서울타워");
    expect(koreanAliasOf("namsan-tower")).toBe("N서울타워");
    expect(koreanAliasOf("Lotte World")).toBe("롯데월드 어드벤처");
    expect(koreanAliasOf("Han River")).toBe("한강");
    expect(koreanAliasOf("Lotte Tower")).toBe("롯데월드타워");
    expect(koreanAliasOf("Dongdaemun Market")).toBeNull();
    expect(koreanAliasOf("Blue House")).toBeNull();
    expect(koreanAliasOf("Myeongdong")).toBeNull();
    expect(koreanAliasOf("Constructor")).toBeNull();
    expect(koreanAliasOf("toString")).toBeNull();
  });
});

describe("promoteNamedPlaces", () => {
  const car = p("a", "남산케이블카", "여행 > 관광,명소");
  const street = p("b", "명동거리", "여행 > 관광,명소 > 테마거리");
  const shop = p("c", "명동교자 본점", "음식점 > 한식");
  const ids = (r: ReturnType<typeof promoteNamedPlaces>) => r?.places.map((x) => x.id);
  it("지명 항목을 맨 위로 올리고 영어 결과는 떨구지 않으며 재질의 결과는 올린 것만 보탠다", () => {
    const other = p("z", "명동돈가스", "음식점 > 돈가스");
    expect(ids(promoteNamedPlaces([car, shop], [street, other], "명동"))).toEqual(["b", "a", "c"]);
  });
  it("올릴 항목이 없으면 null", () => {
    expect(promoteNamedPlaces([car, shop], [shop], "명동")).toBeNull();
  });
  it("지명 그대로, 역, 지명 + 종류 낱말 순서로 올린다(「Jamsil」: 잠실 지명 → 잠실역 → 잠실한강공원)", () => {
    const park = p("p", "잠실한강공원", "여행 > 공원");
    const station = p("s", "잠실역 2호선", "교통,수송 > 지하철,전철 > 수도권2호선");
    const name = p("n", "잠실", "부동산 > 지명");
    const r = promoteNamedPlaces([park, station], [name], "잠실");
    expect(ids(r)).toEqual(["n", "s", "p"]);
    expect(r?.namedPlace).toBe(true);
  });
  it("역만 찾고 첫째가 그 이름을 품은 사찰이면 바꾸지 않는다(「Bongeunsa」)", () => {
    const temple = p("t", "대한불교조계종 봉은사", "문화,예술 > 종교 > 불교 > 사찰");
    const station = p("s", "봉은사역 9호선", "교통,수송 > 지하철,전철 > 수도권9호선");
    expect(promoteNamedPlaces([temple, station], [], "봉은사")).toBeNull();
  });
  it("역만 찾았으면 역을 올리되 namedPlace는 거짓이다(「CGV 압구정」은 본체가 아니다)", () => {
    const cgv = p("c", "CGV 압구정", "문화,예술 > 영화,영상 > 영화관 > CGV");
    const station = p("s", "압구정역 3호선", "교통,수송 > 지하철,전철 > 수도권3호선");
    const r = promoteNamedPlaces([cgv, station], [], "압구정");
    expect(ids(r)).toEqual(["s", "c"]);
    expect(r?.namedPlace).toBe(false);
  });
  it("별칭에서 온 질의는 이름이 같은 빌딩을 올린다(「Lotte Tower」 → 롯데월드타워)", () => {
    const hotel = p("h", "더그랜드롯데 서울 이그제큐티브타워", "여행 > 숙박 > 호텔");
    const tower = p("t", "롯데월드타워", "부동산 > 빌딩");
    expect(ids(promoteNamedPlaces([hotel], [tower], "롯데월드타워", true))).toEqual(["t", "h"]);
    expect(promoteNamedPlaces([hotel], [tower], "롯데월드타워")).toBeNull();
  });
  it("공백이 든 한글 이름(별칭 값)도 붙여서 비교한다", () => {
    const lw = p("d", "롯데월드 어드벤처", "여행 > 테마파크");
    expect(ids(promoteNamedPlaces([shop], [lw], "롯데월드 어드벤처"))?.[0]).toBe("d");
  });
});
