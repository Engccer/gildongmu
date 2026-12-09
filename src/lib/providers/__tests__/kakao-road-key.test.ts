import { describe, expect, it } from "vitest";
import { roadKeyFromKakao } from "../kakao-address";

// E18 spec §5.1: 목적지 좌표 → 내비게이션용DB 조각 키.
const road = {
  address_name: "서울 종로구 송월길 48",
  building_name: "서울특별시교육청",
  road_name: "송월길",
  main_building_no: "48",
  sub_building_no: "",
  underground_yn: "N",
};

describe("roadKeyFromKakao", () => {
  it("법정동 코드 앞 다섯 자리가 시군구, 빈 부번은 0", () => {
    expect(roadKeyFromKakao(road, "1111018700")).toEqual({
      sigungu: "11110",
      road: "송월길",
      underground: false,
      bon: "48",
      bu: "0",
    });
  });

  it("지하 건물은 underground true", () => {
    expect(roadKeyFromKakao({ ...road, underground_yn: "Y", sub_building_no: "3" }, "1111018700")).toMatchObject({
      underground: true,
      bu: "3",
    });
  });

  it("도로명주소가 없거나 법정동 코드가 없으면 null", () => {
    expect(roadKeyFromKakao(null, "1111018700")).toBeNull();
    expect(roadKeyFromKakao(road, null)).toBeNull();
    expect(roadKeyFromKakao({ ...road, road_name: "" }, "1111018700")).toBeNull();
  });
});
