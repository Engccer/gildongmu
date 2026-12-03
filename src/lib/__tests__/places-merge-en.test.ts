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

describe("searchPlacesMergedEn 한글 재질의(E94 e94h-place 판정 B)", () => {
  beforeEach(() => {
    kakaoMock.mockReset();
    tourMock.mockReset();
    tourMock.mockResolvedValue(result("tour-api", []));
  });
  function named(id: string, name: string, category: string, lat = 37.56, lng = 126.98): Place {
    return { id, name, category, address: "", roadAddress: "", lat, lng };
  }
  const cableCar = named("k1", "남산케이블카", "여행 > 관광,명소 > 케이블카", 37.557, 126.983);
  const street = named("k2", "명동거리", "여행 > 관광,명소 > 테마거리", 37.563, 126.985);
  const shop = named("k3", "명동교자 본점", "음식점 > 한식 > 국수", 37.562, 126.986);

  it("로마자 지명은 카카오 이름에서 찾은 한글로 다시 묻고 그 지명 항목을 맨 위로 올린다(「Myeongdong」 → 명동거리)", async () => {
    kakaoMock.mockImplementation(async (p) =>
      p.query === "명동" ? result("kakao-local", [street, shop]) : result("kakao-local", [cableCar, shop]),
    );
    const res = await searchPlacesMergedEn({ query: "Myeongdong", lang: "en" });
    expect(res.places.map((p) => p.name)).toEqual(["명동거리", "남산케이블카", "명동교자 본점"]);
    expect(kakaoMock).toHaveBeenCalledTimes(2);
    expect(kakaoMock.mock.calls[1][0].query).toBe("명동");
  });

  it("재질의는 같은 위치로, 1.5초 상한 신호를 달아 보낸다", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    kakaoMock.mockImplementation(async (p) =>
      p.query === "명동" ? result("kakao-local", [street]) : result("kakao-local", [cableCar, shop]),
    );
    await searchPlacesMergedEn({ query: "Myeongdong", lang: "en", lat: 37.5663, lng: 126.9779, limit: 15 });
    expect(timeout).toHaveBeenCalledWith(1_500);
    const [again, signal] = kakaoMock.mock.calls[1];
    expect(again).toMatchObject({ lat: 37.5663, lng: 126.9779, limit: 15 });
    expect(signal).toBe(timeout.mock.results[0].value);
    timeout.mockRestore();
  });

  it("지명 항목을 올렸으면 TourAPI 제목 승격을 하지 않는다(「Bukchon」 → 북촌한옥마을, 박물관 아님)", async () => {
    const village = named("k5", "북촌한옥마을", "여행 > 관광,명소 > 한옥마을", 37.582, 126.983);
    const cafe = named("k6", "북촌카페", "음식점 > 카페", 37.58, 126.98);
    kakaoMock.mockImplementation(async (p) =>
      p.query === "북촌" ? result("kakao-local", [village]) : result("kakao-local", [cafe, village]),
    );
    tourMock.mockResolvedValue(result("tour-api", [named("tour-1", "Bukchon Museum (북촌생활사박물관)", "Culture", 37.585, 126.986)]));
    const res = await searchPlacesMergedEn({ query: "Bukchon", lang: "en" });
    expect(res.places[0].name).toBe("북촌한옥마을");
  });

  it("별칭 표의 영어 이름은 표의 한글로 다시 묻는다(「Seoul Tower」 → N서울타워)", async () => {
    const tower = named("k9", "N서울타워", "여행 > 관광,명소 > 전망대", 37.551, 126.988);
    const mart = named("k8", "롯데마트 월드타워점", "가정,생활 > 마트", 37.51, 127.1);
    kakaoMock.mockImplementation(async (p) =>
      p.query === "N서울타워" ? result("kakao-local", [tower]) : result("kakao-local", [mart]),
    );
    const res = await searchPlacesMergedEn({ query: "Seoul Tower", lang: "en" });
    expect(res.places[0].name).toBe("N서울타워");
  });

  it("별칭의 한글 이름과 같은 빌딩을 올린다(「Lotte Tower」 → 롯데월드타워)", async () => {
    const tower = named("k10", "롯데월드타워", "부동산 > 빌딩", 37.5126, 127.1026);
    const hotel = named("k11", "더그랜드롯데 서울 이그제큐티브타워", "여행 > 숙박 > 호텔", 37.51, 127.1);
    kakaoMock.mockImplementation(async (p) =>
      p.query === "롯데월드타워" ? result("kakao-local", [tower]) : result("kakao-local", [hotel]),
    );
    const res = await searchPlacesMergedEn({ query: "Lotte Tower", lang: "en" });
    expect(res.places[0].name).toBe("롯데월드타워");
  });

  it("한글 재질의가 실패하면 영어 결과를 그대로 낸다(502도 빈 결과도 아님)", async () => {
    kakaoMock.mockImplementation(async (p) => {
      if (p.query === "명동") throw new Error("카카오 시간 초과");
      return result("kakao-local", [cableCar, street, shop]);
    });
    const res = await searchPlacesMergedEn({ query: "Myeongdong", lang: "en" });
    expect(res.places.map((p) => p.name)).toEqual(["남산케이블카", "명동거리", "명동교자 본점"]);
  });

  it("지명 항목이 없으면 영어 결과 순서를 바꾸지 않는다(가게는 올리지 않음)", async () => {
    kakaoMock.mockImplementation(async (p) =>
      p.query === "명동" ? result("kakao-local", [shop]) : result("kakao-local", [cableCar, shop]),
    );
    const res = await searchPlacesMergedEn({ query: "Myeongdong", lang: "en" });
    expect(res.places.map((p) => p.name)).toEqual(["남산케이블카", "명동교자 본점"]);
  });

  it("한글 형태를 찾지 못하는 질의는 카카오를 한 번만 부른다", async () => {
    kakaoMock.mockResolvedValue(result("kakao-local", [shop]));
    await searchPlacesMergedEn({ query: "coffee", lang: "en" });
    expect(kakaoMock).toHaveBeenCalledTimes(1);
  });
});
