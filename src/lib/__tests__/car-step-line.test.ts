import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { carStepItems, carStepLine } from "../route-step-items";
import type { CarRouteBriefing } from "../types";

/**
 * 자동차 구간 줄(E94). Kit `carStepLine`·`:kit` `carStepLine`과 같은 fixture를 읽는다. 영어(NCP) 거리는 「이전 안내 지점부터
 * 이 지점까지」라 문장 앞에 두고, 한국어 줄은 종전 그대로다(2026-12-02 서울시청→경복궁 실호출로 세 provider의 뜻을 확인).
 */
const cases = JSON.parse(
  readFileSync(join(__dirname, "../../../ios/GildongmuKit/Tests/GildongmuKitTests/Fixtures/car-step-line.json"), "utf8"),
) as { note: string; text: string; distanceMeters: number; english: boolean; withDistance?: string; expected: string }[];

describe("carStepLine = 공유 fixture", () => {
  for (const c of cases) {
    it(c.note, () => expect(carStepLine(c.text, c.distanceMeters, c.english, c.withDistance)).toBe(c.expected));
  }
});

describe("carStepItems는 응답의 안내문 언어로 가른다", () => {
  const briefing = (guidanceLang: "ko" | "en" | undefined): CarRouteBriefing => ({
    distanceMeters: 733,
    durationSeconds: 300,
    taxiFare: 5000,
    tollFare: 0,
    guides: [
      { name: "", guidance: "Turn right at Gwanghwamun", distanceMeters: 716, durationSeconds: 60 },
      { name: "광화문", guidance: "독립문 방면으로 좌회전", distanceMeters: 0, durationSeconds: 0 },
    ],
    ...(guidanceLang ? { guidanceLang } : {}),
  });

  it("en이면 거리가 앞으로 간다", () => {
    expect(carStepItems(briefing("en"))).toEqual(["In 716m, turn right at Gwanghwamun", "광화문, 독립문 방면으로 좌회전"]);
  });

  it("거리를 넣은 문장이 오면 지점명만 앞에 두고 거리를 다시 붙이지 않는다", () => {
    const b = briefing("ko");
    b.guides = [{ name: "시청", guidance: "광화문 방면으로 좌회전", guidanceWithDistance: "광화문 방면으로 좌회전 후 1.248km 이동", distanceMeters: 1248, durationSeconds: 60 }];
    expect(carStepItems(b)).toEqual(["시청, 광화문 방면으로 좌회전 후 1.248km 이동"]);
  });

  it("ko와 언어 표지 없는 옛 응답은 종전 그대로다", () => {
    for (const lang of ["ko", undefined] as const) {
      expect(carStepItems(briefing(lang))).toEqual(["Turn right at Gwanghwamun, 716m", "광화문, 독립문 방면으로 좌회전"]);
    }
  });
});
