import { describe, it, expect } from "vitest";
import { judgeTagoCityCoverage, tagoCityCodeOf } from "../tago-coverage";

/**
 * 좌표는 전부 실측으로 얻은 카카오 `coord2regioncode` 실제 출력이다(2026-08-02).
 * 표기를 지어내면 이 계층은 통과해도 런타임에서만 틀린다.
 */
describe("judgeTagoCityCoverage", () => {
  it("TAGO 목록에 없는 시군은 uncovered: 이 기능의 존재 이유", () => {
    expect(judgeTagoCityCoverage("강원특별자치도", "강릉시")).toBe("uncovered");
    expect(judgeTagoCityCoverage("강원특별자치도", "속초시")).toBe("uncovered");
    expect(judgeTagoCityCoverage("강원특별자치도", "정선군")).toBe("uncovered");
  });

  it("TAGO 목록에 있는 시군은 covered", () => {
    expect(judgeTagoCityCoverage("강원특별자치도", "춘천시")).toBe("covered");
    expect(judgeTagoCityCoverage("전라남도", "해남군")).toBe("covered");
  });

  it("동명 시군은 도까지 봐야 갈린다: 이름만 보면 강원 고성군이 오판된다", () => {
    // 경남 고성군만 TAGO에 있다(38340). 강원 고성군은 없다.
    expect(judgeTagoCityCoverage("경상남도", "고성군")).toBe("covered");
    expect(judgeTagoCityCoverage("강원특별자치도", "고성군")).toBe("uncovered");
  });

  it("옛 서버가 묶어 주던 도시도 각각 매칭된다(원주시·횡성군, 계룡시)", () => {
    expect(judgeTagoCityCoverage("강원특별자치도", "원주시")).toBe("covered");
    expect(judgeTagoCityCoverage("강원특별자치도", "횡성군")).toBe("covered");
    expect(judgeTagoCityCoverage("충청남도", "계룡시")).toBe("covered");
  });

  it("등록 정류소가 0인 도시는 코드가 있어도 uncovered(양양군, 새 서버에 아직 없는 사천시)", () => {
    expect(judgeTagoCityCoverage("강원특별자치도", "양양군")).toBe("uncovered");
    expect(judgeTagoCityCoverage("경상남도", "사천시")).toBe("uncovered");
  });

  it("특별시·광역시 자치구는 covered: 서울은 TOPIS, 나머지는 TAGO 도시 단위", () => {
    expect(judgeTagoCityCoverage("서울특별시", "강동구")).toBe("covered");
    expect(judgeTagoCityCoverage("부산광역시", "해운대구")).toBe("covered");
    expect(judgeTagoCityCoverage("대구광역시", "중구")).toBe("covered");
  });

  it("광역시 소속 '군'도 covered: 자치구 규칙만 두면 이 넷이 빠진다", () => {
    // 2depth가 `~군`이라 자치구 규칙에 안 걸린다. 시도로 먼저 가르지 않으면 unknown이
    // 되어 fail-open 덕에 우연히 맞을 뿐이다.
    expect(judgeTagoCityCoverage("인천광역시", "강화군")).toBe("covered");
    expect(judgeTagoCityCoverage("인천광역시", "옹진군")).toBe("covered");
    expect(judgeTagoCityCoverage("부산광역시", "기장군")).toBe("covered");
    expect(judgeTagoCityCoverage("울산광역시", "울주군")).toBe("covered");
    expect(judgeTagoCityCoverage("대구광역시", "군위군")).toBe("covered");
  });

  /**
   * ⚠ **검출력 없음을 명시한다**: 자치구 규칙의 공백 조건(`!gun.includes(" ")`)을 지우는
   * 변이는 이 스위트를 통과한다(실측). 일반구를 가진 시(수원·청주·창원·전주·포항 등)가
   * **전부 TAGO 커버**라 두 경로가 같은 답을 내는 등가 변이이기 때문이다. 조건을 남기는
   * 이유는 의미다: `수원시 영통구`는 광역시 자치구가 아니다. 언젠가 일반구를 가진 시가
   * 커버에서 빠지면 그때 이 축에 검출력이 생기고, 그 전까지는 없는 척하지 않는다.
   */
  it("특례시의 구는 자치구와 다르다: 공백 뒤 구를 떼고 시로 매칭한다", () => {
    expect(judgeTagoCityCoverage("경기도", "수원시 영통구")).toBe("covered");
    expect(judgeTagoCityCoverage("충청북도", "청주시 상당구")).toBe("covered");
    expect(judgeTagoCityCoverage("경상남도", "창원시 성산구")).toBe("covered");
  });

  it("세종은 2depth가 비어 있다", () => {
    expect(judgeTagoCityCoverage("세종특별자치시", "")).toBe("covered");
  });

  it("제주는 두 시 모두 covered", () => {
    expect(judgeTagoCityCoverage("제주특별자치도", "제주시")).toBe("covered");
    expect(judgeTagoCityCoverage("제주특별자치도", "서귀포시")).toBe("covered");
  });

  it("통합 시도(전남광주통합특별시)에서 전남 시군과 광주 자치구가 모두 갈린다", () => {
    // 실측: 카카오·juso 모두 광주광역시와 전라남도를 이 이름으로 준다(TAGO는 아직 옛 이름).
    expect(judgeTagoCityCoverage("전남광주통합특별시", "목포시")).toBe("covered");
    expect(judgeTagoCityCoverage("전남광주통합특별시", "동구")).toBe("covered"); // 광주 자치구
    expect(judgeTagoCityCoverage("전남광주통합특별시", "담양군")).toBe("uncovered");
  });

  it("모르는 시도는 unknown: 개편이 표를 낡게 만들어도 미제공으로 단정하지 않는다", () => {
    expect(judgeTagoCityCoverage("가상통합특별시", "어딘가시")).toBe("unknown");
    expect(judgeTagoCityCoverage("", "")).toBe("unknown");
  });
});

describe("tagoCityCodeOf", () => {
  it("서울은 TOPIS 센티넬, 광역시·세종은 2자리 코드", () => {
    expect(tagoCityCodeOf("서울특별시", "중구")).toBe("seoul");
    expect(tagoCityCodeOf("부산광역시", "부산진구")).toBe("21");
    expect(tagoCityCodeOf("인천광역시", "강화군")).toBe("23");
    expect(tagoCityCodeOf("세종특별자치시", "")).toBe("12");
  });

  it("제주는 두 시 모두 39010이다(두 시를 다니는 노선과 서귀포 정류소가 그 코드로 온다)", () => {
    expect(tagoCityCodeOf("제주특별자치도", "제주시")).toBe("39010");
    expect(tagoCityCodeOf("제주특별자치도", "서귀포시")).toBe("39010");
  });

  it("통합 시도의 광주 자치구는 24, 같은 시도의 군은 전남 seed 코드", () => {
    expect(tagoCityCodeOf("전남광주통합특별시", "북구")).toBe("24");
    expect(tagoCityCodeOf("전남광주통합특별시", "해남군")).toMatch(/^36\d{3}$/);
  });

  it("옛 표기 광주광역시도 24, 다른 도의 공백 없는 ~구는 24가 아니다", () => {
    expect(tagoCityCodeOf("광주광역시", "북구")).toBe("24");
    expect(tagoCityCodeOf("경기도", "북구")).toBeNull();
  });

  it("도의 시군은 seed 5자리, 특례시 일반구는 시 이름으로 찾는다", () => {
    expect(tagoCityCodeOf("경기도", "수원시")).toBe("31010");
    expect(tagoCityCodeOf("경기도", "수원시 영통구")).toBe("31010");
  });

  it("동명 시군은 도 접두로 갈린다(경남 고성군만 있다)", () => {
    expect(tagoCityCodeOf("경상남도", "고성군")).toBe("38340");
    expect(tagoCityCodeOf("강원특별자치도", "고성군")).toBeNull();
  });

  it("등록 정류소 0·표에 없는 이름·시군 없음은 null", () => {
    expect(tagoCityCodeOf("강원특별자치도", "양양군")).toBeNull();
    expect(tagoCityCodeOf("모르는도", "어딘가시")).toBeNull();
    expect(tagoCityCodeOf("경기도", "")).toBeNull();
  });
});
