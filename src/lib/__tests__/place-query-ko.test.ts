import { describe, it, expect } from "vitest";
import { isRomanizedQueryShape, koreanAliasOf, koreanFormOfRomanized, namesThePlace, promoteNamedPlaces } from "../place-query-ko";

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
});

describe("koreanAliasOf (손으로 적은 별칭 표)", () => {
  it("대소문자·공백·붙임표를 무시하고 찾는다", () => {
    expect(koreanAliasOf("Seoul Tower")).toBe("N서울타워");
    expect(koreanAliasOf("namsan-tower")).toBe("N서울타워");
    expect(koreanAliasOf("Lotte World")).toBe("롯데월드 어드벤처");
    expect(koreanAliasOf("Han River")).toBe("한강");
    expect(koreanAliasOf("Myeongdong")).toBeNull();
  });
});

describe("promoteNamedPlaces", () => {
  const car = p("a", "남산케이블카", "여행 > 관광,명소");
  const street = p("b", "명동거리", "여행 > 관광,명소 > 테마거리");
  const shop = p("c", "명동교자 본점", "음식점 > 한식");
  it("지명 항목을 맨 위로 올리고 나머지 순서를 지키며 영어 결과 건수로 자른다", () => {
    expect(promoteNamedPlaces([car, shop], [street, shop], "명동")?.map((x) => x.id)).toEqual(["b", "a"]);
  });
  it("올릴 항목이 없으면 null", () => {
    expect(promoteNamedPlaces([car, shop], [shop], "명동")).toBeNull();
  });
  it("공백이 든 한글 이름(별칭 값)도 붙여서 비교한다", () => {
    const lw = p("d", "롯데월드 어드벤처", "여행 > 테마파크");
    expect(promoteNamedPlaces([shop], [lw], "롯데월드 어드벤처")?.[0].id).toBe("d");
  });
});
