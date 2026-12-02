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
