import { describe, it, expect } from "vitest";
import { normalizeRoute } from "../providers/kakao-navi";

describe("normalizeRoute (카카오모빌리티 자동차 경로)", () => {
  // 2026-06-13 실호출 응답(서울역→경복궁)을 축약한 픽스처
  const ROUTE = {
    result_code: 0,
    result_msg: "길찾기 성공",
    summary: {
      distance: 3613,
      duration: 563,
      fare: { taxi: 8500, toll: 0 },
    },
    sections: [
      {
        guides: [
          {
            name: "출발지",
            guidance: "출발지",
            distance: 0,
            duration: 0,
            type: 100,
          },
          {
            name: "염천교",
            guidance: "서대문역 방면으로 좌회전",
            distance: 192,
            duration: 76,
            type: 1,
          },
          {
            name: "목적지",
            guidance: "목적지",
            distance: 217,
            duration: 20,
            type: 101,
          },
        ],
      },
    ],
  };

  it("summary와 guides를 CarRouteBriefing으로 정규화한다", () => {
    const briefing = normalizeRoute(ROUTE);
    expect(briefing.distanceMeters).toBe(3613);
    expect(briefing.durationSeconds).toBe(563);
    expect(briefing.taxiFare).toBe(8500);
    expect(briefing.tollFare).toBe(0);
    expect(briefing.guides).toHaveLength(3);
    expect(briefing.guides[1]).toEqual({
      name: "염천교",
      guidance: "서대문역 방면으로 좌회전",
      distanceMeters: 217,
      durationSeconds: 20,
    });
  });

  // E94 — 카카오의 거리는 「이전 안내 지점부터 이 지점까지」라 그대로 문장 뒤에 붙이면 돌고 난 뒤의 거리로 읽힌다.
  // Tmap 문장(「…좌회전 후 …를 따라 217m 이동」)과 같은 뜻(그 지점 뒤로 갈 거리)으로 맞춘다.
  it("구간의 거리·시간은 그 지점 뒤로 갈 값이고, 도착 줄은 0이다", () => {
    const { guides } = normalizeRoute(ROUTE);
    expect(guides.map((g) => [g.guidance, g.distanceMeters, g.durationSeconds])).toEqual([
      ["출발지", 192, 76],
      ["서대문역 방면으로 좌회전", 217, 20],
      ["목적지", 0, 0],
    ]);
  });

  it("경유지에서 갈린 section도 이어서 세고, 접은 중복 경유지의 거리를 잃지 않는다", () => {
    const at = (type: number, guidance: string, distance: number, duration: number) => ({
      name: "", guidance, distance, duration, type, x: 127, y: 37.5,
    });
    const { guides, waypoint } = normalizeRoute(
      {
        ...ROUTE,
        sections: [
          { guides: [at(100, "출발지", 0, 0), at(1, "좌회전", 300, 30), at(1000, "경유지", 51, 31)] },
          { guides: [at(1000, "경유지", 7, 1), at(2, "우회전", 233, 70), at(101, "목적지", 99, 32)] },
        ],
      },
      { expectWaypoint: true },
    );
    expect(waypoint?.stepIndex).toBe(2);
    expect(guides.map((g) => [g.guidance, g.distanceMeters, g.durationSeconds])).toEqual([
      ["출발지", 300, 30],
      ["좌회전", 51, 31],
      ["경유지", 240, 71],
      ["우회전", 99, 32],
      ["목적지", 0, 0],
    ]);
  });

  it("여러 section의 guides를 순서대로 평탄화한다", () => {
    const briefing = normalizeRoute({
      ...ROUTE,
      sections: [
        { guides: [ROUTE.sections[0].guides[0]] },
        { guides: [ROUTE.sections[0].guides[2]] },
      ],
    });
    expect(briefing.guides.map((g) => g.name)).toEqual(["출발지", "목적지"]);
  });

  it("guides가 없는 section은 빈 배열로 처리한다", () => {
    const briefing = normalizeRoute({ ...ROUTE, sections: [{}] });
    expect(briefing.guides).toEqual([]);
  });
});

// `formatDistance`·`durationToMinutes` 계약은 `format.test.ts`가 정본이다(경계표 +
// 웹-iOS-CLI 드리프트 가드). 여기 있던 사본은 표기 규칙이 바뀔 때 혼자 낡아 red가
// 되기만 했으므로 제거했다(2026-08-02).
