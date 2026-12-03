import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { searchPlaces } from "../providers/places";
import { searchPlacesKakaoLocal } from "../providers/kakao-local";
import { hasKakaoKey } from "../env";
import { loadSeoulPlaceNames, placeNameKey, seoulPlaceNameEn } from "../place-name-en";
import { parsePlacesQuery } from "@/app/api/places/query-schema";
import type { Place, PlaceSearchResult } from "../types";

/**
 * 서울시 외국어 표기사전 영어 이름(E94 질문 2, 2026-12-03 판정). 약관(서울 열린데이터광장 이용약관 제10조③)이 화면에
 * 출처 문장을 요구하므로 ① 서버 스위치 `SEOUL_PLACE_NAMES_EN=1` ② 요청 표시 `seoulNames`(출처 문장을 그리는 클라이언트)
 * ③ en 요청, 셋이 모두일 때만 싣는다. 하나라도 빠지면 응답은 종전과 바이트 단위로 같아야 한다(3.0·CLI·채팅 보호).
 */
vi.mock("../providers/kakao-local");
vi.mock("../env", () => ({
  hasKakaoKey: vi.fn(() => true),
  hasNaverLocalKeys: vi.fn(() => false),
  hasTourApiKey: vi.fn(() => false),
  hasJusoKey: vi.fn(() => false),
  hasNcpMapsKeys: vi.fn(() => false),
  env: {},
}));

const kakaoMock = vi.mocked(searchPlacesKakaoLocal);

function at(id: string, name: string, extra: Partial<Place> = {}): Place {
  return { id, name, category: "공공,사회기관 > 행정기관", address: "서울 중구 태평로1가 31", roadAddress: "", lat: 37.5663, lng: 126.9779, ...extra };
}
function result(places: Place[]): PlaceSearchResult {
  return { provider: "kakao-local", places, query: "q" };
}
const cityHall = at("kakao-1", "서울특별시청");

describe("서울시 표기사전 이름의 세 조건", () => {
  beforeEach(() => {
    kakaoMock.mockReset();
    vi.mocked(hasKakaoKey).mockReturnValue(true);
  });
  afterEach(() => vi.unstubAllEnvs());

  const run = (params: { lang: "ko" | "en"; seoulNames?: boolean }) => {
    kakaoMock.mockResolvedValue(result([cityHall]));
    return searchPlaces({ query: "Seoul City Hall", ...params }).then((r) => r.places[0]);
  };

  it("스위치 켬 + 표시 + en이면 사전 이름과 출처 표시를 싣는다", async () => {
    vi.stubEnv("SEOUL_PLACE_NAMES_EN", "1");
    const p = await run({ lang: "en", seoulNames: true });
    expect(p.nameRoman).toBe("Seoul City Hall");
    expect(p.nameRomanSource).toBe("seoul-dictionary");
  });

  it("스위치가 꺼져 있으면 표시가 있어도 종전 응답과 같다(지금 배포 상태)", async () => {
    const off = await run({ lang: "en", seoulNames: true });
    const plain = await run({ lang: "en" });
    expect(off).toEqual(plain);
    expect(off.nameRoman).toBe("Seoulteukbyeolsicheong");
    expect(off.nameRomanSource).toBeUndefined();
  });

  it("스위치를 켜도 표시 없는 요청(3.0 앱·CLI·채팅)에는 싣지 않는다", async () => {
    vi.stubEnv("SEOUL_PLACE_NAMES_EN", "1");
    const p = await run({ lang: "en" });
    expect(p.nameRoman).toBe("Seoulteukbyeolsicheong");
    expect(p.nameRomanSource).toBeUndefined();
  });

  it("스위치 「1」 밖의 값은 꺼짐이다", async () => {
    vi.stubEnv("SEOUL_PLACE_NAMES_EN", "true");
    expect((await run({ lang: "en", seoulNames: true })).nameRomanSource).toBeUndefined();
  });

  it("한국어 요청에는 싣지 않는다", async () => {
    vi.stubEnv("SEOUL_PLACE_NAMES_EN", "1");
    const p = await run({ lang: "ko", seoulNames: true });
    expect(p.nameRoman).toBe("Seoulteukbyeolsicheong");
    expect(p.nameRomanSource).toBeUndefined();
  });

  it("역 영문명과 이미 실린 이름(TourAPI 짝)이 먼저다", async () => {
    vi.stubEnv("SEOUL_PLACE_NAMES_EN", "1");
    kakaoMock.mockResolvedValue(
      result([
        at("kakao-2", "인사동 문화의거리", { nameRoman: "Insadong Cultural Street", category: "여행 > 관광,명소" }),
        at("kakao-3", "여의도역 5호선", { category: "교통,수송 > 지하철,전철 > 수도권5호선", lat: 37.5216, lng: 126.9242, address: "서울 영등포구 여의도동" }),
      ]),
    );
    const places = (await searchPlaces({ query: "q", lang: "en", seoulNames: true })).places;
    expect(places.map((p) => [p.nameRoman, p.nameRomanSource])).toEqual([
      ["Insadong Cultural Street", undefined],
      ["Yeouido Station, Line 5", undefined],
    ]);
  });
});

describe("seoulPlaceNameEn 장치", () => {
  const names = { [placeNameKey("덕수궁")]: "Deoksugung Palace", [placeNameKey("숭례문")]: "Sungnyemun Gate" };

  it("서울 주소가 아니면 싣지 않는다(지방의 같은 이름 가게)", () => {
    expect(seoulPlaceNameEn(at("kakao-1", "숭례문", { address: "강원 강릉시 교동", category: "쇼핑 > 의류" }), names)).toBeUndefined();
    expect(seoulPlaceNameEn(at("kakao-2", "숭례문", { address: "서울 중구 남대문로4가 29" }), names)).toBe("Sungnyemun Gate");
  });

  it("도로명 주소가 있으면 그것으로 판정한다", () => {
    expect(seoulPlaceNameEn(at("kakao-3", "덕수궁", { address: "", roadAddress: "서울 중구 세종대로 99" }), names)).toBe("Deoksugung Palace");
  });

  it("식당·카페와 TourAPI 장소에는 싣지 않는다", () => {
    expect(seoulPlaceNameEn(at("kakao-4", "덕수궁", { category: "음식점 > 한식" }), names)).toBeUndefined();
    expect(seoulPlaceNameEn(at("tour-5", "덕수궁"), names)).toBeUndefined();
  });

  it("이름 키가 정확히 같을 때만(이름이 더 긴 곳은 아니다)", () => {
    expect(seoulPlaceNameEn(at("kakao-6", "덕수궁 매표소"), names)).toBeUndefined();
  });
});

describe("서울시 표기사전 시드", () => {
  it("키는 정규화된 꼴이고 값에 한글이 없다", async () => {
    const names = await loadSeoulPlaceNames();
    const keys = Object.keys(names);
    expect(keys.length).toBeGreaterThan(10_000);
    expect(keys.filter((k) => placeNameKey(k) !== k)).toEqual([]);
    // 영어 이름 칸에 라틴 밖 문자(한글·한자·가나·가운뎃점·전각)와 사설 영역·폭 없는 문자가 없다(낭독이 깨진다).
    const nonLatin = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u30FB\uE000-\uF8FF\u200B-\u200D\u2060\uFEFF\uFF01-\uFF5E]/u;
    expect(Object.values(names).filter((v) => !v || nonLatin.test(v) || v !== v.trim())).toEqual([]);
    expect(names[placeNameKey("서울특별시청")]).toBe("Seoul City Hall");
    expect(names[placeNameKey("코엑스")]).toBe("COEX");
  });
});

describe("seoulPlaceNameEn 자기 키만", () => {
  it("「constructor」·「__proto__」 같은 이름이 객체 프로토타입을 타지 않는다", () => {
    const names = { [placeNameKey("덕수궁")]: "Deoksugung Palace" };
    expect(seoulPlaceNameEn(at("kakao-7", "Constructor"), names)).toBeUndefined();
    expect(seoulPlaceNameEn(at("kakao-8", "__proto__"), names)).toBeUndefined();
  });
});

describe("/api/places seoulNames 인자", () => {
  const parse = (v?: string) => {
    const sp = new URLSearchParams({ query: "q" });
    if (v !== undefined) sp.set("seoulNames", v);
    return parsePlacesQuery(sp);
  };

  it("없으면 false, 「1」이면 true", () => {
    expect(parse()).toMatchObject({ ok: true, data: { seoulNames: false } });
    expect(parse("1")).toMatchObject({ ok: true, data: { seoulNames: true } });
  });

  it("「1」 밖의 값은 400(조용한 무시 금지)", () => {
    expect(parse("true").ok).toBe(false);
    expect(parse("0").ok).toBe(false);
  });
});
