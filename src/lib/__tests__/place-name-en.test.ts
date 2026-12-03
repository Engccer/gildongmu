import { describe, it, expect } from "vitest";
import {
  findTourPair,
  pairTourEnglishNames,
  TOUR_PAIR_RADIUS_M,
  tourEnglishTitle,
  tourKoreanTail,
} from "../place-name-en";
import type { Place } from "../types";

// 좌표는 공개 명소 근처의 대략값이다(2026-12-03 실측 원천 응답에서 거리 관계만 옮겼다).
function kakao(id: string, name: string, lat: number, lng: number, extra: Partial<Place> = {}): Place {
  return { id: `kakao-${id}`, name, category: "여행 > 관광,명소", address: "서울 종로구", roadAddress: "", lat, lng, ...extra };
}
function tour(id: string, title: string, lat: number, lng: number, category = "Tourist Attraction"): Place {
  return { id: `tour-${id}`, name: title, category, address: "", roadAddress: "", lat, lng };
}

describe("TourAPI 제목 나누기", () => {
  it("끝 한글 괄호와 영어 부분을 나눈다", () => {
    expect(tourKoreanTail("Bukchon Hanok Village (북촌한옥마을)")).toBe("북촌한옥마을");
    expect(tourEnglishTitle("Bukchon Hanok Village (북촌한옥마을)")).toBe("Bukchon Hanok Village");
  });

  it("겹괄호는 바깥 이름만, 영어 쪽에서는 통째로 뗀다", () => {
    const t = "Dongdaemun Design Plaza (동대문디자인플라자 (DDP))";
    expect(tourKoreanTail(t)).toBe("동대문디자인플라자");
    expect(tourEnglishTitle(t)).toBe("Dongdaemun Design Plaza");
    expect(tourKoreanTail("Jogyesa Temple (조계사(서울))")).toBe("조계사");
  });

  it("`[…]` 꼬리표는 양쪽에서 뗀다", () => {
    const t = "Gyeongju Bulguksa Temple [UNESCO World Heritage] (경주 불국사 [유네스코 세계유산])";
    expect(tourKoreanTail(t)).toBe("경주 불국사");
    expect(tourEnglishTitle(t)).toBe("Gyeongju Bulguksa Temple");
    expect(tourEnglishTitle("DAISO Seoul City Hall Plaza Branch[Tax Refund Shop](다이소 서울시청광장점)")).toBe(
      "DAISO Seoul City Hall Plaza Branch",
    );
  });

  it("한글 괄호가 없거나 영어 쪽에 한글이 남으면 null", () => {
    expect(tourKoreanTail("N Seoul Tower")).toBeNull();
    expect(tourEnglishTitle("남산 (남산)")).toBeNull();
  });
});

describe("findTourPair", () => {
  const bukchon = kakao("1", "북촌한옥마을", 37.5826, 126.9837);

  it("한글 이름이 같고 반경 안이면 짝이다(공백·하이픈 차이는 무시)", () => {
    const t = tour("1", "Bukchon Hanok Village (북촌한옥마을)", 37.5850, 126.9860);
    expect(findTourPair(bukchon, [t])?.id).toBe("tour-1");
    const insa = kakao("2", "인사동 문화의거리", 37.5740, 126.9850);
    expect(findTourPair(insa, [tour("2", "Insadong Cultural Street (인사동 문화의 거리)", 37.5745, 126.9855)])?.id).toBe(
      "tour-2",
    );
  });

  it("같은 이름이라도 반경 밖이면 짝이 아니다(서울 덕수궁과 지방의 같은 이름 가게)", () => {
    const far = kakao("3", "덕수궁", 33.4996, 126.5312, { address: "제주특별자치도 제주시" });
    expect(findTourPair(far, [tour("3", "Deoksugung Palace (덕수궁)", 37.5658, 126.9751)])).toBeUndefined();
    // 반경 경계: 3km 바로 안은 짝, 바로 밖은 아니다(위도 1도 ≈ 111,195m).
    const d = TOUR_PAIR_RADIUS_M / 111_195;
    const base = tour("4", "Cheonggyecheon Stream (청계천)", 37.5, 127.0);
    expect(findTourPair(kakao("4", "청계천", 37.5 + d * 0.99, 127.0), [base])?.id).toBe("tour-4");
    expect(findTourPair(kakao("5", "청계천", 37.5 + d * 1.01, 127.0), [base])).toBeUndefined();
    // 실측에 묶인 절대 거리: 같은 곳의 최대 거리(청계천 2,331m)는 짝이고, 4km 떨어진 같은 이름은 아니다.
    expect(findTourPair(kakao("5a", "청계천", 37.5 + 2331 / 111_195, 127.0), [base])?.id).toBe("tour-4");
    expect(findTourPair(kakao("5b", "청계천", 37.5 + 4000 / 111_195, 127.0), [base])).toBeUndefined();
  });

  it("식당·카페는 TourAPI 식당하고만 짝짓는다", () => {
    const food = kakao("6", "덕수궁", 37.5660, 126.9750, { category: "음식점 > 한식" });
    expect(findTourPair(food, [tour("6", "Deoksugung Palace (덕수궁)", 37.5658, 126.9751)])).toBeUndefined();
    expect(findTourPair(food, [tour("7", "Deoksugung (덕수궁)", 37.5658, 126.9751, "Restaurant")])?.id).toBe("tour-7");
  });

  it("한글 괄호 앞에 그 장소의 시·도나 시·군 이름이 붙어도 짝이다", () => {
    const jagalchi = kakao("8", "자갈치시장", 35.0966, 129.0306, { address: "부산 중구 남포동4가" });
    expect(findTourPair(jagalchi, [tour("8", "Jagalchi Market (부산 자갈치시장)", 35.0968, 129.0305)])?.id).toBe("tour-8");
    const bulguksa = kakao("9", "불국사", 35.7900, 129.3320, { address: "경북 경주시 진현동" });
    expect(
      findTourPair(bulguksa, [
        tour("9", "Gyeongju Bulguksa Temple [UNESCO World Heritage] (경주 불국사 [유네스코 세계유산])", 35.7895, 129.3318),
      ])?.id,
    ).toBe("tour-9");
    // 다른 지역 이름이 붙으면 짝이 아니다.
    const seoulMarket = kakao("10", "자갈치시장", 35.0966, 129.0306, { address: "서울 중구" });
    expect(findTourPair(seoulMarket, [tour("10", "Jagalchi Market (부산 자갈치시장)", 35.0968, 129.0305)])).toBeUndefined();
  });

  it("이름이 더 긴 곳(경복궁 관훈점)은 경복궁과 짝이 아니다", () => {
    expect(
      findTourPair(kakao("11", "경복궁 관훈점", 37.5790, 126.9770), [tour("11", "Gyeongbokgung Palace (경복궁)", 37.5796, 126.9770)]),
    ).toBeUndefined();
  });

  it("반경 안에 후보가 둘이면 가까운 쪽이다", () => {
    const p = kakao("12", "청계천", 37.5690, 126.9780);
    const near = tour("12", "Cheonggyecheon Stream (청계천)", 37.5692, 126.9782);
    const far = tour("13", "Cheonggyecheon Stream (청계천)", 37.5710, 127.0000);
    expect(findTourPair(p, [far, near])?.id).toBe("tour-12");
  });
});

describe("pairTourEnglishNames", () => {
  it("짝을 찾으면 카카오 장소에 영어 이름을 싣고 TourAPI 중복은 뺀다", () => {
    const k = kakao("1", "북촌한옥마을", 37.5826, 126.9837);
    const t = tour("1", "Bukchon Hanok Village (북촌한옥마을)", 37.5850, 126.9860);
    const other = kakao("2", "북촌 손만두", 37.5800, 126.9840, { category: "음식점 > 한식" });
    const out = pairTourEnglishNames([k, other, t], [t]);
    expect(out.map((p) => p.id)).toEqual(["kakao-1", "kakao-2"]);
    expect(out[0].nameRoman).toBe("Bukchon Hanok Village");
    expect(out[1].nameRoman).toBeUndefined();
  });

  it("TourAPI 항목이 앞자리에 있었으면 이름 붙은 카카오 장소가 그 자리를 잇는다(순서 불변)", () => {
    const t = tour("1", "Gyeongbokgung Palace (경복궁)", 37.5796, 126.9770);
    const before = kakao("2", "광화문", 37.5760, 126.9769);
    const k = kakao("1", "경복궁", 37.5788, 126.9770);
    const out = pairTourEnglishNames([t, before, k], [t]);
    expect(out.map((p) => [p.id, p.nameRoman])).toEqual([
      ["kakao-1", "Gyeongbokgung Palace"],
      ["kakao-2", undefined],
    ]);
  });

  it("병합에서 이미 빠진 TourAPI 항목도 이름 원천이다(목록은 그대로)", () => {
    const k = kakao("1", "벡스코", 35.1690, 129.1361, { address: "부산 해운대구 우동" });
    const gone = tour("1", "BEXCO (벡스코)", 35.1691, 129.1363);
    const out = pairTourEnglishNames([k], [gone]);
    expect(out).toHaveLength(1);
    expect(out[0].nameRoman).toBe("BEXCO");
  });

  it("TourAPI 항목 하나는 카카오 장소 하나에만 쓴다", () => {
    const t = tour("1", "Cheonggyecheon Stream (청계천)", 37.5692, 126.9782);
    const a = kakao("1", "청계천", 37.5690, 126.9780);
    const b = kakao("2", "청계천", 37.5700, 126.9900);
    const out = pairTourEnglishNames([a, b], [t]);
    expect(out.map((p) => p.nameRoman)).toEqual(["Cheonggyecheon Stream", undefined]);
  });

  it("이미 이름이 있는 장소와 TourAPI·네이버 장소는 건드리지 않는다", () => {
    const t = tour("1", "Seoul Station (서울역)", 37.5547, 126.9707);
    const station = kakao("1", "서울역", 37.5546, 126.9706, { nameRoman: "Seoul Station, Line 1" });
    const naver = { ...kakao("2", "서울역", 37.5546, 126.9706), id: "naver-2" };
    const out = pairTourEnglishNames([station, naver, t], [t]);
    expect(out.map((p) => [p.id, p.nameRoman])).toEqual([
      ["kakao-1", "Seoul Station, Line 1"],
      ["naver-2", undefined],
      ["tour-1", undefined],
    ]);
  });
});

describe("findTourPair 경계(리뷰 반영)", () => {
  it("좌표가 없는(NaN) TourAPI 항목은 짝이 아니고, 가까운 진짜 후보를 가리지 않는다", () => {
    const far = kakao("1", "덕수궁", 33.4996, 126.5312, { address: "제주특별자치도 제주시" });
    expect(findTourPair(far, [tour("1", "Deoksugung Palace (덕수궁)", NaN, NaN)])).toBeUndefined();
    const near = kakao("2", "덕수궁", 37.5658, 126.9751, { address: "서울 중구 정동" });
    const out = findTourPair(near, [tour("2", "Wrong Deoksugung (덕수궁)", NaN, NaN), tour("3", "Deoksugung Palace (덕수궁)", 37.5658, 126.9751)]);
    expect(out?.id).toBe("tour-3");
  });

  it("접미를 떼고 한 글자만 남는 지역 이름은 접두로 받지 않는다(대구 → 대, 중구 → 중)", () => {
    const park = kakao("4", "공원", 35.8714, 128.6014, { address: "대구 중구 동인동" });
    expect(findTourPair(park, [tour("4", "Grand Park (대공원)", 35.8716, 128.6016)])).toBeUndefined();
    const market = kakao("5", "앙시장", 37.5660, 127.0190, { address: "서울 중구 황학동" });
    expect(findTourPair(market, [tour("5", "Jungang Market (중앙시장)", 37.5662, 127.0192)])).toBeUndefined();
  });

  it("식당이 아닌 장소는 TourAPI 식당과 짝짓지 않는다(더 가까워도)", () => {
    const palace = kakao("6", "경복궁", 37.5796, 126.977, { category: "여행 > 관광,명소 > 고궁,궁" });
    const out = findTourPair(palace, [
      tour("6", "Gyeongbokgung Palace (경복궁)", 37.577, 126.977),
      tour("7", "Gyeongbokgung BBQ (경복궁)", 37.5797, 126.9771, "Restaurant"),
    ]);
    expect(out?.id).toBe("tour-6");
  });

  it("영어 제목이 없는 TourAPI 항목은 짝이 아니다(목록에서도 지워지지 않는다)", () => {
    const k = kakao("8", "경복궁", 37.5796, 126.977);
    const t = tour("8", "경복궁 (경복궁)", 37.5796, 126.977);
    expect(findTourPair(k, [t])).toBeUndefined();
    expect(pairTourEnglishNames([k, t], [t]).map((p) => p.id)).toEqual(["kakao-8", "tour-8"]);
  });

  it("역 POI는 TourAPI 항목을 소비하지 않는다(역 영문명이 이기고, 같은 이름의 다른 카카오 장소가 이름을 받는다)", () => {
    const station = kakao("9", "서울역", 37.5547, 126.9707, { category: "교통,수송 > 기차,철도 > 기차역 > KTX정차역" });
    const plaza = kakao("10", "서울역", 37.555, 126.971);
    const t = tour("9", "Seoul Station Plaza (서울역)", 37.555, 126.971);
    const out = pairTourEnglishNames([station, plaza, t], [t]);
    expect(out.map((p) => [p.id, p.nameRoman])).toEqual([
      ["kakao-9", undefined],
      ["kakao-10", "Seoul Station Plaza"],
    ]);
  });
});
