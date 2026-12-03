import { describe, it, expect, vi, beforeEach } from "vitest";
import { searchPlacesMergedEn } from "../providers/places";
import { searchPlacesKakaoLocal } from "../providers/kakao-local";
import { searchPlacesTourApi } from "../providers/tour-api";
import type { Place, PlaceSearchResult } from "../types";

vi.mock("../providers/kakao-local");
vi.mock("../providers/tour-api");

const kakaoMock = vi.mocked(searchPlacesKakaoLocal);
const tourMock = vi.mocked(searchPlacesTourApi);

function result(provider: PlaceSearchResult["provider"], places: Place[]): PlaceSearchResult {
  return { provider, places, query: "q" };
}
function place(id: string, lat: number, lng: number): Place {
  return { id, name: id, category: "", address: "", roadAddress: "", lat, lng };
}

describe("searchPlacesMergedEn (en 병합 + 부분 실패)", () => {
  beforeEach(() => {
    kakaoMock.mockReset();
    tourMock.mockReset();
  });

  it("둘 다 성공하면 병합하고 provider를 merged로 표시한다", async () => {
    kakaoMock.mockResolvedValue(result("kakao-local", [place("kakao-1", 37.5, 127.0)]));
    tourMock.mockResolvedValue(result("tour-api", [place("tour-1", 37.6, 127.1)]));

    const res = await searchPlacesMergedEn({ query: "q", lang: "en" });

    expect(res.provider).toBe("merged");
    expect(res.places.map((p) => p.id)).toEqual(["kakao-1", "tour-1"]);
  });

  it("TourAPI가 실패해도 카카오 실데이터는 보존한다 (조용한 빈 결과 금지)", async () => {
    kakaoMock.mockResolvedValue(result("kakao-local", [place("kakao-1", 37.5, 127.0)]));
    tourMock.mockRejectedValue(new Error("TourAPI 401"));

    const res = await searchPlacesMergedEn({ query: "q", lang: "en" });

    expect(res.places.map((p) => p.id)).toEqual(["kakao-1"]);
  });

  it("둘 다 실패하면 빈 결과 대신 에러를 던진다", async () => {
    kakaoMock.mockRejectedValue(new Error("카카오 다운"));
    tourMock.mockRejectedValue(new Error("TourAPI 다운"));

    await expect(searchPlacesMergedEn({ query: "q", lang: "en" })).rejects.toThrow();
  });
});

describe("searchPlacesMergedEn 순서(E94 2026-12-03 — 영어 질의의 맨 위)", () => {
  beforeEach(() => {
    kakaoMock.mockReset();
    tourMock.mockReset();
  });
  function named(id: string, name: string, category = "", lat = 37.5, lng = 127.0): Place {
    return { id, name, category, address: "", roadAddress: "", lat, lng };
  }
  const run = (query: string, kakao: Place[], tour: Place[]) => {
    kakaoMock.mockResolvedValue(result("kakao-local", kakao));
    tourMock.mockResolvedValue(result("tour-api", tour));
    return searchPlacesMergedEn({ query, lang: "en" }).then((r) => r.places.map((p) => p.name));
  };

  it("제목에 질의를 품은 TourAPI 가게가 카카오 1위를 밀어내지 않는다(「Seoul City Hall」 → 서울특별시청)", async () => {
    const names = await run(
      "Seoul City Hall",
      [named("kakao-1", "서울특별시청"), named("kakao-2", "시청역 1호선", "", 37.6, 127.1)],
      [named("tour-1", "DAISO Seoul City Hall Plaza Branch[Tax Refund Shop](다이소 서울시청광장점)", "Shopping", 37.7, 127.2)],
    );
    expect(names[0]).toBe("서울특별시청");
  });

  it("카카오가 못 찾은 유명한 곳은 영어 제목이 질의와 맞으면 맨 위로 올린다(「Gyeongbokgung」)", async () => {
    const names = await run(
      "Gyeongbokgung",
      [named("kakao-1", "경복궁 관훈점")],
      [
        named("tour-1", "Andersson Bell Gyeongbokgung Flagship Store [Tax Refund Shop](앤더슨벨 경복궁 플래그쉽 스토어)", "Shopping", 37.6, 127.1),
        named("tour-2", "Gyeongbokgung Palace (경복궁)", "Tourist Attraction", 37.7, 127.2),
      ],
    );
    expect(names[0]).toBe("Gyeongbokgung Palace (경복궁)");
    expect(names[1]).toBe("경복궁 관훈점");
  });

  it("카카오가 이미 그곳을 찾았으면 카카오 순서 그대로다(「COEX」의 코엑스 아쿠아리움)", async () => {
    const names = await run(
      "COEX",
      [named("kakao-1", "코엑스"), named("kakao-2", "코엑스 아쿠아리움", "", 37.6, 127.1)],
      [named("tour-1", "COEX Aquarium (코엑스 아쿠아리움)", "Cultural Facility", 37.7, 127.2)],
    );
    expect(names[0]).toBe("코엑스");
  });

  it("겹괄호 한글 제목도 카카오 이름과 맞춘다(「Jogyesa Temple (조계사(서울))」)", async () => {
    const names = await run(
      "Jogyesa",
      [named("kakao-1", "조계사")],
      [named("tour-1", "Jogyesa Temple (조계사(서울))", "Tourist Attraction", 37.7, 127.2)],
    );
    expect(names[0]).toBe("조계사");
  });

  it("질의 뒤에 두 낱말 이상 붙은 제목·행사는 올리지 않는다", async () => {
    const names = await run(
      "N Seoul Tower",
      [named("kakao-1", "YTN서울타워")],
      [
        named("tour-1", "N Seoul Tower Global Night Walk (N서울타워 글로벌 나이트워크)", "Festival & Event", 37.6, 127.1),
        named("tour-2", "Changdeokgung Injeongmun Gate (창덕궁 인정문)", "Tourist Attraction", 37.7, 127.2),
      ],
    );
    expect(names[0]).toBe("YTN서울타워");
  });
});

describe("searchPlacesMergedEn 영어 이름 짝짓기(E94 e94g-names 2026-12-03 판정)", () => {
  beforeEach(() => {
    kakaoMock.mockReset();
    tourMock.mockReset();
  });
  function at(id: string, name: string, lat: number, lng: number, category = ""): Place {
    return { id, name, category, address: "서울 종로구", roadAddress: "", lat, lng };
  }

  it("같은 곳의 TourAPI 영문 제목을 카카오 장소에 싣고 두 줄을 한 줄로 줄인다(「Bukchon Hanok Village」)", async () => {
    kakaoMock.mockResolvedValue(result("kakao-local", [at("kakao-1", "북촌한옥마을", 37.5826, 126.9837)]));
    tourMock.mockResolvedValue(
      result("tour-api", [at("tour-1", "Bukchon Hanok Village (북촌한옥마을)", 37.5850, 126.9860, "Tourist Attraction")]),
    );
    const res = await searchPlacesMergedEn({ query: "Bukchon Hanok Village", lang: "en" });
    expect(res.places.map((p) => [p.id, p.nameRoman])).toEqual([["kakao-1", "Bukchon Hanok Village"]]);
  });

  it("승격으로 맨 위에 선 TourAPI 항목의 자리를 짝 카카오 장소가 잇는다(「Jongmyo」, 꼬리표 붙은 제목)", async () => {
    kakaoMock.mockResolvedValue(
      result("kakao-local", [at("kakao-1", "종묘앞 주차장", 37.5700, 126.9930), at("kakao-2", "종묘", 37.5745, 126.9941)]),
    );
    tourMock.mockResolvedValue(
      result("tour-api", [
        at("tour-1", "Jongmyo Shrine [UNESCO World Heritage] (종묘 [유네스코 세계유산])", 37.5741, 126.9935, "Tourist Attraction"),
      ]),
    );
    const before = await searchPlacesMergedEn({ query: "Jongmyo", lang: "en" });
    expect(before.places.map((p) => [p.id, p.nameRoman])).toEqual([
      ["kakao-2", "Jongmyo Shrine"],
      ["kakao-1", undefined],
    ]);
  });

  it("좌표가 같아 병합에서 이미 빠진 TourAPI 항목도 이름 원천이다(「BEXCO」)", async () => {
    kakaoMock.mockResolvedValue(result("kakao-local", [at("kakao-1", "벡스코", 35.16907, 129.13631)]));
    tourMock.mockResolvedValue(result("tour-api", [at("tour-1", "BEXCO (벡스코)", 35.16907, 129.13631, "Cultural Facility")]));
    const res = await searchPlacesMergedEn({ query: "BEXCO", lang: "en" });
    expect(res.places.map((p) => [p.id, p.nameRoman])).toEqual([["kakao-1", "BEXCO"]]);
  });
});
