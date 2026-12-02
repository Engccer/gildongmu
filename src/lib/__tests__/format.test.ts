import { describe, it, expect } from "vitest";
import {
  upperFirst,
  formatDistance,
  durationToMinutes,
  joinText,
  normalizeVoiceQuery,
  hasHangul,
} from "../format";

/**
 * 거리 표기 경계표: **웹·Kit·CLI 세 구현의 공유 정본**(스펙
 * `2026-08-02-beacon-feedback-design.md` §2.2). 드리프트 가드가 이 표를 읽어
 * Swift 테스트와 대조하므로 `[입력, 기대]` 리터럴 형태를 유지한다.
 *
 * Swift는 `Int`만 받으므로 소수 입력은 아래 별도 케이스로 뺀다.
 */
export const DISTANCE_CASES: [number, string][] = [
  [120, "120m"],
  [999, "999m"],
  [1000, "1km"],
  [1049, "1.049km"],
  [1050, "1.05km"],
  [1187, "1.187km"],
  // 50m 경계(PORTS 2026-09-07): 반올림하는 구현이면 여기서 언어별 반올림 규칙이 갈린다. 이 규칙은 원값이라 그대로 나와야 한다.
  [1150, "1.15km"],
  [1250, "1.25km"],
  [1450, "1.45km"],
  [1650, "1.65km"],
  [1950, "1.95km"],
  [1999, "1.999km"],
  [3640, "3.64km"],
  [89700, "89.7km"],
  [123456, "123.456km"],
];

describe("formatDistance", () => {
  it.each(DISTANCE_CASES)("%dm → %s", (meters, expected) => {
    expect(formatDistance(meters)).toBe(expected);
  });

  it("1km 미만은 반올림한 미터", () => {
    expect(formatDistance(120.4)).toBe("120m");
  });

  // 1,000 미만 판정을 반올림 **앞에서** 하던 선재 결함. 999.6이 "1000m"이었다.
  it("999.6은 1000m이 아니라 1km", () => {
    expect(formatDistance(999.6)).toBe("1km");
  });

  // 위원장 지시(2026-08-02): 원값 그대로, 후행 0 없이. "1.0km"류 죽은 0이
  // 나오면 낭독이 "일 점 영 킬로미터"가 된다. 정수 km는 소수점 없이.
  it("후행 0을 남기지 않는다", () => {
    expect(formatDistance(1000)).toBe("1km");
    expect(formatDistance(2000)).toBe("2km");
    expect(formatDistance(1100)).toBe("1.1km");
    expect(formatDistance(10600)).toBe("10.6km");
  });
});

describe("durationToMinutes", () => {
  it("올림, 최소 1분", () => {
    expect(durationToMinutes(0)).toBe(1);
    expect(durationToMinutes(61)).toBe(2);
  });
});

describe("joinText (스크린 리더 한 줄 합치기)", () => {
  it("조각을 쉼표+공백으로 합친다", () => {
    expect(joinText("강남", "2호선, 신분당선", "약 120m")).toBe(
      "강남, 2호선, 신분당선, 약 120m",
    );
  });
  it("falsy 조각(선택 항목)은 버린다", () => {
    expect(joinText("성수행", "2호선", false, null, undefined, "")).toBe(
      "성수행, 2호선",
    );
  });
  it("조건부 배지를 cond && text로 흡수한다", () => {
    const express = true;
    const transfer = false;
    expect(joinText("성수행", express && "급행", transfer && "환승역")).toBe(
      "성수행, 급행",
    );
  });
  it("단일·빈 입력", () => {
    expect(joinText("강남")).toBe("강남");
    expect(joinText()).toBe("");
    expect(joinText(false, null, "")).toBe("");
  });
  it("가운뎃점을 구분자로 쓰지 않는다(쉼표만)", () => {
    expect(joinText("a", "b")).not.toContain("·");
  });
});

describe("upperFirst (목록 항목 첫머리의 방위 낱말, E94 W12)", () => {
  it("영어·로망스어 소문자 첫 글자를 올린다", () => {
    expect(upperFirst("south, 12m, has tactile paving")).toBe("South, 12m, has tactile paving");
    expect(upperFirst("sud-ouest, 13 m")).toBe("Sud-ouest, 13 m");
    expect(upperFirst("éste")).toBe("Éste");
  });
  it("한국어·일본어·숫자로 시작하는 줄과 빈 문자열은 그대로다", () => {
    expect(upperFirst("남쪽, 12m")).toBe("남쪽, 12m");
    expect(upperFirst("南、12m")).toBe("南、12m");
    expect(upperFirst("12m")).toBe("12m");
    expect(upperFirst("")).toBe("");
  });
});

describe("hasHangul (en 페이지의 한국어 데이터에 lang=\"ko\"를 달 판정)", () => {
  it("한글 음절·자모가 하나라도 있으면 참", () => {
    expect(hasHangul("경복궁")).toBe(true);
    expect(hasHangul("음식점 > 카페")).toBe(true);
    expect(hasHangul("ㄱ")).toBe(true);
  });
  it("영문·숫자·기호만이면 거짓", () => {
    expect(hasHangul("Gyeongbokgung Palace")).toBe(false);
    expect(hasHangul("Line 5, 120m")).toBe(false);
    expect(hasHangul("")).toBe(false);
  });
});

describe("normalizeVoiceQuery (음성 전사 → 검색어)", () => {
  it("후행 마침표를 제거한다: juso가 0건으로 전멸하던 실측 케이스", () => {
    expect(normalizeVoiceQuery("강동구 성내로 12.")).toBe("강동구 성내로 12");
    expect(normalizeVoiceQuery("서울 강동구 양재대로 1401.")).toBe(
      "서울 강동구 양재대로 1401",
    );
  });
  it("물음표·느낌표·말줄임표와 연속 부호도 제거한다", () => {
    expect(normalizeVoiceQuery("강동구 맛집?")).toBe("강동구 맛집");
    expect(normalizeVoiceQuery("길동역!")).toBe("길동역");
    expect(normalizeVoiceQuery("천호동...")).toBe("천호동");
  });
  it("부호 뒤 공백까지 함께 제거한다", () => {
    expect(normalizeVoiceQuery("천호대로 1077.  ")).toBe("천호대로 1077");
    expect(normalizeVoiceQuery("  강동구청  ")).toBe("강동구청");
  });
  it("부호와 공백이 섞인 꼬리도 한 번에 걷는다(iOS 미러 동형성)", () => {
    expect(normalizeVoiceQuery("강동구청 . , ")).toBe("강동구청");
  });
  it("중간 문장부호는 보존한다(사용자가 실제 발화한 구분일 수 있다)", () => {
    expect(normalizeVoiceQuery("길동 442-1, 3층.")).toBe("길동 442-1, 3층");
    expect(normalizeVoiceQuery("S.M. 엔터테인먼트")).toBe("S.M. 엔터테인먼트");
  });
  it("부호를 지우면 빈 문자열이 되는 입력은 원문을 되돌린다", () => {
    expect(normalizeVoiceQuery(".")).toBe(".");
    expect(normalizeVoiceQuery("  ...  ")).toBe("...");
  });
  it("부호가 없으면 그대로 통과한다", () => {
    expect(normalizeVoiceQuery("강동구 길동 맛집")).toBe("강동구 길동 맛집");
    expect(normalizeVoiceQuery("")).toBe("");
  });
});
