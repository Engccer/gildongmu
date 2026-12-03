// 실호출 게이트(수동 실행, E94 영어 자동차 구간 문장):
//   set -a; . ./.env.local; set +a; REALCALL=1 npx vitest run src/__realcall__/ncp-car-en-guidance.test.ts
// NCP 키가 있어야 한다. 기본은 skip — 게이트 테스트 레인에 섞이지 않는다.
// 코퍼스(fixtures/ncp-car-en-corpus.json) 밖의 새 경로에서 다시 쓰기가 원문 통과 없이 서는지 본다.
import { describe, expect, it } from "vitest";
import { getCarRouteBriefingEn } from "@/lib/providers/ncp-directions";

const ROUTES = [
  // 공공장소만(공개 저장소)
  { name: "덕수궁→창덕궁", origin: { lat: 37.5658, lng: 126.9751 }, dest: { lat: 37.5794, lng: 126.991 } },
  { name: "국립중앙박물관→코엑스", origin: { lat: 37.5239, lng: 126.9803 }, dest: { lat: 37.5115, lng: 127.0595 } },
  { name: "대구역→동대구역", origin: { lat: 35.8757, lng: 128.5963 }, dest: { lat: 35.8794, lng: 128.6286 } },
];

describe.skipIf(!process.env.REALCALL)("NCP 영어 구간 문장 실호출", () => {
  it.each(ROUTES)("$name", async ({ origin, dest }) => {
    const briefing = await getCarRouteBriefingEn({ origin, dest });
    expect(briefing.guides.length).toBeGreaterThan(0);
    for (const g of briefing.guides) {
      console.log(g.guidance);
      expect(g.guidance).not.toMatch(/ toward '|KRW|·/);
    }
    expect(briefing.guides.at(-1)?.guidance).toBe("Arrive at your destination");
  });

  // 경유지(N4, E94 2026-12-02): 경유 지점 줄이 영어이고 waypoint가 그 자리를 가리킨다
  it("서울시청→숭례문 경유→경복궁", async () => {
    const briefing = await getCarRouteBriefingEn({
      origin: { lat: 37.5663, lng: 126.9779 },
      dest: { lat: 37.5796, lng: 126.977 },
      via: { lat: 37.56, lng: 126.9753 },
    });
    for (const g of briefing.guides) console.log(g.guidance);
    expect(briefing.waypoint).toBeDefined();
    expect(briefing.guides[briefing.waypoint!.stepIndex].guidance).toBe("Arrive at your waypoint");
    expect(Math.abs(briefing.waypoint!.coord.lat - 37.56)).toBeLessThan(0.002);
    for (const g of briefing.guides) expect(g.guidance).not.toMatch(/[가-힣]| toward '/);
  });
});
