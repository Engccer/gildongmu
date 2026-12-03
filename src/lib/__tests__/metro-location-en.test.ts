import { describe, expect, it } from "vitest";
import { escalatorDirectionEn, metroLocationEn, type StationNameEnLookup } from "../metro-location-en";

// 역 이름 조회는 호출부가 넘긴다(서버는 seed). 여기서는 고정 표로 대신한다.
const NAMES: Record<string, string> = { 시청: "City Hall", 남영: "Namyeong", 동대문: "Dongdaemun", 서울역: "Seoul Station" };
const lookup: StationNameEnLookup = (name) => NAMES[name] ?? null;

describe("metroLocationEn — 꼴이 정해진 위치만 통째로 옮긴다 (E94 e94h, 원천 2026-12-03 실측 값)", () => {
  it("출입구 번호", () => {
    expect(metroLocationEn("3번 출입구", lookup)).toBe("Exit 3");
    expect(metroLocationEn("1-1번 출입구", lookup)).toBe("Exit 1-1");
    expect(metroLocationEn("3,4번 출입구", lookup)).toBe("Exits 3 and 4");
    expect(metroLocationEn("8,9번 출입구 사이", lookup)).toBe("between Exits 8 and 9");
  });

  it("승강장 문 위치 하나와 둘(쉼표 뒤 공백 유무)", () => {
    expect(metroLocationEn("시청 방면5-1", lookup)).toBe("at door 5-1 toward City Hall");
    expect(metroLocationEn("시청 방면5-1,남영 방면6-4", lookup)).toBe(
      "at door 5-1 toward City Hall and door 6-4 toward Namyeong",
    );
    expect(metroLocationEn("시청 방면5-1, 남영 방면6-4", lookup)).toBe(
      "at door 5-1 toward City Hall and door 6-4 toward Namyeong",
    );
  });

  it("「동대문(1)」의 괄호 번호는 노선 힌트로 넘긴다", () => {
    const seen: (string | undefined)[] = [];
    const spy: StationNameEnLookup = (name, hint) => (seen.push(hint), lookup(name));
    expect(metroLocationEn("동대문(1) 방면7-3", spy)).toBe("at door 7-3 toward Dongdaemun");
    expect(seen).toEqual(["1호선"]);
  });

  it("고객안전실(띄어 쓴 변종 포함)·대합실", () => {
    expect(metroLocationEn("고객안전실", lookup)).toBe("Customer safety office");
    expect(metroLocationEn("고객 안전실", lookup)).toBe("Customer safety office");
    expect(metroLocationEn("대합실", lookup)).toBe("Concourse");
  });

  it("환승통로(판정 ⓑ): 노선·노선과 방향 역·문 위치", () => {
    expect(metroLocationEn("환승통로(2호선 방면)", lookup)).toBe("Transfer passage to Line 2");
    expect(metroLocationEn("환승통로(3,9호선 방면)", lookup)).toBe("Transfer passage to Lines 3 and 9");
    expect(metroLocationEn("환승통로(2호선 시청방면)", lookup)).toBe("Transfer passage to Line 2 toward City Hall");
    expect(metroLocationEn("환승통로(시청 방면1-1)", lookup)).toBe("Transfer passage at door 1-1 toward City Hall");
    expect(metroLocationEn("환승통로(시청 방면8-4 남영 방면1-1)", lookup)).toBe(
      "Transfer passage at door 8-4 toward City Hall and door 1-1 toward Namyeong",
    );
    expect(metroLocationEn("환승통로(경부선 방면)", lookup)).toBeNull();
    expect(metroLocationEn("환승통로(상/하선 방면1-1)", lookup)).toBeNull();
  });

  it("대합실과 출입구(판정 ⓑ): 쉼표가 아니라 near·between으로 잇는다", () => {
    expect(metroLocationEn("대합실(3번 출입구)", lookup)).toBe("Concourse near Exit 3");
    expect(metroLocationEn("대합실(9,10번 출입구)", lookup)).toBe("Concourse near Exits 9 and 10");
    expect(metroLocationEn("대합실(1,2번 출입구 사이)", lookup)).toBe("Concourse between Exits 1 and 2");
    expect(metroLocationEn("대합실(B3)", lookup)).toBeNull();
    expect(metroLocationEn("대합실(1~4번 출입구 방면)", lookup)).toBeNull();
  });

  it("아이센터(판정 ⓑ)", () => {
    expect(metroLocationEn("아이센터", lookup)).toBe("Information center");
    expect(metroLocationEn("아이센터 측(지하1층)", lookup)).toBeNull();
  });

  it("역 이름을 하나라도 못 옮기면 값 전체가 한국어로 남는다(반만 옮기지 않는다)", () => {
    expect(metroLocationEn("구로디지털 방면3-1", lookup)).toBeNull();
    expect(metroLocationEn("시청 방면5-1,구로디지털 방면3-1", lookup)).toBeNull();
  });

  it("꼴 밖(자유 문장·범위 밖 낱말)은 null", () => {
    for (const v of [
      "1,2번 출입구 사이(중간계단)",
      "1,4번호 출입구 사이",
      "지하1층 2번 출입구 부근",
      "14번 출입구 옆, 11번 출입구 물품보관함 건너편",
      "고객안전실 측(지하2층)",
      "신내, 신내 방면3-3",
      "",
    ]) {
      expect(metroLocationEn(v, lookup), v).toBeNull();
    }
    expect(metroLocationEn(undefined, lookup)).toBeNull();
  });
});

describe("escalatorDirectionEn", () => {
  it("상행·하행만 옮기고 그 밖은 null", () => {
    expect(escalatorDirectionEn("상행")).toBe("Going up");
    expect(escalatorDirectionEn("하행")).toBe("Going down");
    expect(escalatorDirectionEn("")).toBeNull();
    expect(escalatorDirectionEn("기타")).toBeNull();
  });
});
