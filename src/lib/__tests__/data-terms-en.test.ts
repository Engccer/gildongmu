import { describe, expect, it } from "vitest";
import observed from "./fixtures/data-terms-observed.json";
import {
  busRouteTypeEn,
  cultureCategoryEn,
  metroFacilityNameEn,
  metroFloorsEn,
  restroomTypeEn,
  seoulDistrictEn,
} from "../data-terms-en";
import { SEOUL_ROUTE_TYPE } from "../providers/seoul-bus";
import { hasHangul } from "../format";
import enMessages from "../../../messages/en.json";

/**
 * E94 닫힌 집합 번역표. fixture는 실측 값 목록이고(`_source`), 새 값은 실호출 `scripts/verify-data-terms-en.mjs`가
 * 알린다. 여기서는 실측 값 전부가 표에 있고 영문에 한글이 섞이지 않았는지를 잠근다.
 */
describe("data-terms-en: 실측 값 전부가 표에 있다", () => {
  const cases: [string, string[], (v: string) => string | null][] = [
    ["화장실 종류", observed.restroomTypes, restroomTypeEn],
    ["버스 종류(TAGO)", observed.busRouteTypes, busRouteTypeEn],
    ["버스 종류(서울 코드표)", Object.values(SEOUL_ROUTE_TYPE), busRouteTypeEn],
    ["문화행사 분류", observed.cultureCategories, cultureCategoryEn],
    ["자치구", observed.seoulDistricts, seoulDistrictEn],
    ["시설 층", observed.metroFloors, metroFloorsEn],
  ];
  for (const [label, values, fn] of cases) {
    it(label, () => {
      expect(values.length).toBeGreaterThan(0);
      for (const v of values) {
        const en = fn(v);
        expect(en, v).toBeTruthy();
        expect(hasHangul(en!), `${v} → ${en}`).toBe(false);
      }
    });
  }

  it("시설 이름: 종류 낱말만 영문으로 옮기고 꼬리는 버린다", () => {
    for (const name of observed.metroFacilityNames) {
      const en = metroFacilityNameEn(name, false);
      expect(en, name).toBeTruthy();
      expect(hasHangul(en!), `${name} → ${en}`).toBe(false);
    }
  });
});

describe("metroFacilityNameEn", () => {
  it.each([
    ["승강기)엘리베이터-종로5가 8,9번 출입구 외부#1", "Elevator"],
    ["승강)엘리베이터-하남시청역 엘리베이터 4호기", "Elevator"],
    ["엘리베이터-신설동(2) 외부 E/L 외부2", "Elevator"],
    ["승강기)엘리베이터_까치산(5)역 2번출구", "Elevator"],
    ["승강기)엘리베이터 양재 1번 출입구 외부#3", "Elevator"],
    ["승강기)에스컬레터-사당(2) E/S 1200형 13호기", "Escalator"],
    ["승강기)에스컬레이터-청량리 6번출구 하행1", "Escalator"],
    ["건축)대합실화장실-서울역(1)", "Concourse restroom"],
    ["건축)승강장화장실-용두 외선", "Platform restroom"],
    ["안전발판", "Platform gap filler"],
    ["전동휠체어 충전설비", "Powered wheelchair charger"],
    ["전동휠체어충전설비", "Powered wheelchair charger"],
  ])("%s", (ko, en) => {
    expect(metroFacilityNameEn(ko, false)).toBe(en);
  });

  it.each([
    ["승강기)휠체어리프트-신당(6) 내부1", "Wheelchair lift, 신당(6) 내부1"],
    ["승강기)무빙워크-종로3가(3) 1호선연결통로 1", "Moving walkway, 종로3가(3) 1호선연결통로 1"],
    ["승강기)엘리베이터 양재 1번 출입구 외부#3", "Elevator, 양재 1번 출입구 외부#3"],
    ["전동휠체어 충전설비_서울역", "Powered wheelchair charger, 서울역"],
    ["휠체어리프트", "Wheelchair lift"],
  ])("위치 필드가 없는 줄은 꼬리를 남긴다: %s", (ko, en) => {
    expect(metroFacilityNameEn(ko, true)).toBe(en);
  });

  it("표에 없는 종류·빈 값은 null(소비자가 한국어 원문을 보인다)", () => {
    expect(metroFacilityNameEn("승강기)경사로-서울역", true)).toBeNull();
    expect(metroFacilityNameEn("", true)).toBeNull();
    expect(metroFacilityNameEn(undefined, true)).toBeNull();
  });
});

describe("나머지 표", () => {
  it("공백 변종은 같은 값으로 본다", () => {
    expect(restroomTypeEn("일반(남,여)/교통약자(남,여)")).toBe(restroomTypeEn("일반(남,여) / 교통약자(남,여)"));
  });
  it("빈 값·표 미스는 null(「정보 없음」으로 바꾸지 않는다)", () => {
    for (const fn of [restroomTypeEn, busRouteTypeEn, cultureCategoryEn, seoulDistrictEn]) {
      expect(fn("")).toBeNull();
      expect(fn("없는값")).toBeNull();
    }
  });
});

describe("시설 낱말은 같은 화면의 묶음 이름과 같다", () => {
  // 접힌 묶음 이름과 그 안의 시설 줄이 같은 종류를 다른 낱말로 부르면 한 시설이 두 이름으로 읽힌다.
  it.each([
    ["엘리베이터", "elevator"],
    ["에스컬레이터", "escalator"],
    ["휠체어리프트", "wheelchairLift"],
    ["무빙워크", "movingWalk"],
    ["전동휠체어 충전설비", "wheelchairCharger"],
    ["안전발판", "safetyPlatform"],
    ["수어영상전화기", "signLangPhone"],
  ])("%s ↔ subway.kind.%s", (ko, kind) => {
    expect(metroFacilityNameEn(ko, false)).toBe((enMessages.subway.kind as Record<string, string>)[kind]);
  });
});

describe("metroFloorsEn(E94 시설 층)", () => {
  it("범위와 층 코드를 풀어 쓴다", () => {
    expect(metroFloorsEn("지하B1~지상1")).toBe("Basement 1 to Floor 1");
    // BM은 뜻을 확인하지 못해 코드 그대로(위원장 판정 2026-12-02)
    expect(metroFloorsEn("지하BM1~지하B2")).toBe("BM1 to Basement 2");
    expect(metroFloorsEn("1~M1")).toBe("Floor 1 to Mezzanine 1");
    expect(metroFloorsEn("지상F3")).toBe("Floor 3");
    expect(metroFloorsEn("B2")).toBe("Basement 2");
    expect(metroFloorsEn("2")).toBe("Floor 2");
  });

  it("한 조각이라도 모르는 꼴이면 null(반쯤 옮긴 표기를 만들지 않는다), 빈 값도 null", () => {
    expect(metroFloorsEn("지하B1~옥상")).toBeNull();
    expect(metroFloorsEn("지하")).toBeNull();
    expect(metroFloorsEn("")).toBeNull();
    expect(metroFloorsEn(undefined)).toBeNull();
  });
});
