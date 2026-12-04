import { describe, it, expect } from "vitest";
import { buildGuideRoute } from "../route-geometry";
import {
  advanceProgressAnchor,
  briefArrivalWindowStep,
  BRIEF_ARRIVAL_WINDOW_MAX_ACC_M,
  computeFinalApproach,
  presumedArrivalStep,
  relativeDirection,
  PRESUMED_ARRIVAL_CAR,
  PRESUMED_ARRIVAL_WALK,
  type PresumedArrivalInput,
  type PresumedArrivalThresholds,
} from "../final-approach";
import fixtures from "./fixtures/final-approach-scenarios.json";
import presumedFixture from "./fixtures/presumed-arrival-scenarios.json";
import windowFixture from "./fixtures/brief-arrival-window-cases.json";
import offRouteArrivalCases from "./fixtures/off-route-arrival-cases.json";
import {
  FINAL_APPROACH_ARRIVE_MAX_ACC_M,
  OFF_ROUTE_ARRIVAL_HOLD_S,
  offRouteArrivalQualifies,
  walkFinalApproachArrived,
} from "../final-approach";
import arrivalCases from "./fixtures/final-approach-arrival-cases.json";
import approachCrossingCases from "./fixtures/approach-crossing-cases.json";
import {
  APPROACH_CROSSING_CORRIDOR_M,
  APPROACH_CROSSING_TIMEOUT_S,
  approachCrossingQueryPoint,
  approachCrossingVerdict,
  type ApproachCrossingInfra,
} from "../final-approach";
import { UNCERTAIN_ACCURACY_M } from "../route-guide";
import { CAR_ARRIVAL_MAX_ACC_M } from "../car-arrival";

/** 남→북 직선 100m 경로. lat 1도 ≈ 111320m. */
const northRoute = () =>
  buildGuideRoute([
    {
      description: "직진",
      pathCoords: [
        { lat: 37.5, lng: 127.1 },
        { lat: 37.5 + 100 / 111320, lng: 127.1 },
      ],
    },
  ])!;

const eastOf = (lat: number, lng: number, meters: number) => ({
  lat,
  lng: lng + meters / (111320 * Math.cos((lat * Math.PI) / 180)),
});

describe("computeFinalApproach", () => {
  it("북쪽으로 걸어와 동쪽 30m에 있는 목적지는 오른쪽", () => {
    const route = northRoute();
    const end = route.polyline.points[route.polyline.points.length - 1];
    const out = computeFinalApproach(route, eastOf(end.lat, end.lng, 30));
    expect(out).not.toBeNull();
    expect(out!.offsetMeters).toBeCloseTo(30, 0);
    expect(out!.relativeBearing).toBeCloseTo(90, 0);
    expect(relativeDirection(out!.relativeBearing!)).toBe("right");
  });

  it("오프셋이 하한 미만이면 방향을 주장하지 않는다", () => {
    const route = northRoute();
    const end = route.polyline.points[route.polyline.points.length - 1];
    const out = computeFinalApproach(route, eastOf(end.lat, end.lng, 4));
    expect(out!.relativeBearing).toBeUndefined();
    expect(out!.bearingUnavailable).toBe("tooClose");
  });

  it("왕복 경로에서 각도를 산술 평균하지 않는다(+179/-179가 0°로 뒤집히지 않는다)", () => {
    // 북 7.5m 뒤 남 7.5m로 되돌아오는 경로(총 15m = 창 전체): 벡터 합이 0에 수렴한다.
    // 각도를 산술 평균하면 (0+180)/2 = 90°가 되어 "동쪽"이라는 거짓 방위가 선다.
    const route = buildGuideRoute([
      {
        description: "왕복",
        pathCoords: [
          { lat: 37.5, lng: 127.1 },
          { lat: 37.5 + 7.5 / 111320, lng: 127.1 },
          { lat: 37.5, lng: 127.1 },
        ],
      },
    ])!;
    const out = computeFinalApproach(route, eastOf(37.5, 127.1, 30));
    expect(out!.relativeBearing).toBeUndefined();
    expect(out!.bearingUnavailable).toBe("degenerateGeometry");
  });

  it("창(15m)보다 짧은 경로는 전체를 쓴다", () => {
    const route = buildGuideRoute([
      {
        description: "짧은 직진",
        pathCoords: [
          { lat: 37.5, lng: 127.1 },
          { lat: 37.5 + 6 / 111320, lng: 127.1 },
        ],
      },
    ])!;
    const end = route.polyline.points[1];
    const out = computeFinalApproach(route, eastOf(end.lat, end.lng, 30));
    expect(out!.relativeBearing).toBeCloseTo(90, 0);
  });

  it("창에 걸친 세그먼트는 겹치는 길이만 가중한다 — 모퉁이를 돈 직후", () => {
    // 100m 북진 후 동쪽 10m(모퉁이를 돌았다). 목적지는 그대로 동쪽 30m 앞.
    // 걸친 세그먼트를 통째로 넣으면 100m가 가중치를 지배해 방위가 북쪽으로 남고,
    // 이미 목적지를 향해 선 사용자에게 "오른쪽"을 말한다.
    const corner = { lat: 37.5 + 100 / 111320, lng: 127.1 };
    const end = eastOf(corner.lat, corner.lng, 10);
    const route = buildGuideRoute([
      {
        description: "북진 후 우회전",
        pathCoords: [{ lat: 37.5, lng: 127.1 }, corner, end],
      },
    ])!;
    const out = computeFinalApproach(route, eastOf(end.lat, end.lng, 30));
    expect(relativeDirection(out!.relativeBearing!)).toBe("ahead");
  });
});

/** fixture 좌표 규약(파일 상단 comment 참조). Kit FinalApproachTests와 동일 하니스. */
const M_PER_DEG_LAT = 111320;
const mPerDegLng = 111320 * Math.cos((37.5 * Math.PI) / 180);
const toCoord = ([along, lateral]: number[]) => ({
  lat: 37.5 + along / M_PER_DEG_LAT,
  lng: 127.1 + lateral / mPerDegLng,
});

interface FixtureScenario {
  name: string;
  segments: number[][];
  dest: number[];
  expect: {
    offsetMeters?: number;
    relativeBearing?: number;
    bearingUnavailable?: string;
    direction?: string;
  };
}

describe("공유 fixture (웹↔Kit 동조)", () => {
  for (const s of fixtures.scenarios as FixtureScenario[]) {
    it(s.name, () => {
      const route = buildGuideRoute([
        { description: "고정", pathCoords: s.segments.map(toCoord) },
      ])!;
      const out = computeFinalApproach(route, toCoord(s.dest));
      expect(out).not.toBeNull();
      if (s.expect.offsetMeters !== undefined) {
        expect(out!.offsetMeters).toBeCloseTo(s.expect.offsetMeters, 0);
      }
      if (s.expect.relativeBearing !== undefined) {
        expect(out!.relativeBearing).toBeCloseTo(s.expect.relativeBearing, 0);
      }
      if (s.expect.bearingUnavailable !== undefined) {
        expect(out!.bearingUnavailable).toBe(s.expect.bearingUnavailable);
        expect(out!.relativeBearing).toBeUndefined();
      }
      if (s.expect.direction !== undefined) {
        expect(relativeDirection(out!.relativeBearing!)).toBe(s.expect.direction);
      }
    });
  }
});

describe("relativeDirection 경계 소유권", () => {
  it.each([
    [0, "ahead"],
    [45, "ahead"],
    [45.1, "right"],
    [-45, "ahead"],
    [-45.1, "left"],
    [135, "right"],
    [135.1, "behind"],
    [-135, "left"],
    [-135.1, "behind"],
    [180, "behind"],
    [-180, "behind"],
  ] as const)("%s도 → %s", (theta, expected) => {
    expect(relativeDirection(theta)).toBe(expected);
  });
});

// ── 도착 추정(잊힌 세션 정리, spec 2026-08-13) ──────────────────────────────
// 좌표는 위 공유 fixture 하니스의 toCoord(미터 오프셋 → 위경도)를 재사용한다.

const PROFILES: Record<string, PresumedArrivalThresholds> = {
  walk: PRESUMED_ARRIVAL_WALK,
  car: PRESUMED_ARRIVAL_CAR,
};

describe("presumedArrivalStep (공유 fixture)", () => {
  for (const s of presumedFixture.stepScenarios) {
    it(s.name, () => {
      const thresholds = PROFILES[s.profile];
      expect(thresholds, `미지 프로파일 ${s.profile}`).toBeDefined();
      expect(presumedArrivalStep(s.input as PresumedArrivalInput, thresholds)).toBe(s.expect);
    });
  }

  it("프로파일: car는 두절이 더 짧고 나머지는 같다(spec 2026-08-31 §3.2)", () => {
    expect(PRESUMED_ARRIVAL_CAR.noFixSeconds).toBeLessThan(PRESUMED_ARRIVAL_WALK.noFixSeconds);
    expect(PRESUMED_ARRIVAL_CAR.stationarySeconds).toBe(PRESUMED_ARRIVAL_WALK.stationarySeconds);
    expect(PRESUMED_ARRIVAL_CAR.maxDistanceMeters).toBe(PRESUMED_ARRIVAL_WALK.maxDistanceMeters);
  });

  it("무효 입력(음수·NaN·무한)은 null", () => {
    const base: PresumedArrivalInput = {
      inFinalApproach: true,
      secondsSinceUsableFix: 200,
      secondsSinceProgress: 0,
      lastKnownDistanceToDestMeters: 20,
    };
    expect(presumedArrivalStep({ ...base, secondsSinceUsableFix: -1 }, PRESUMED_ARRIVAL_WALK)).toBeNull();
    expect(presumedArrivalStep({ ...base, secondsSinceUsableFix: NaN }, PRESUMED_ARRIVAL_WALK)).toBeNull();
    expect(presumedArrivalStep({ ...base, secondsSinceProgress: Infinity }, PRESUMED_ARRIVAL_WALK)).toBeNull();
    expect(
      presumedArrivalStep({ ...base, lastKnownDistanceToDestMeters: NaN }, PRESUMED_ARRIVAL_WALK),
    ).toBeNull();
    expect(
      presumedArrivalStep({ ...base, lastKnownDistanceToDestMeters: -5 }, PRESUMED_ARRIVAL_WALK),
    ).toBeNull();
  });
});

describe("advanceProgressAnchor (공유 fixture)", () => {
  for (const s of presumedFixture.anchorScenarios) {
    it(s.name, () => {
      let anchor: { lat: number; lng: number } | null = null;
      const progressedAt: number[] = [];
      s.steps.forEach((step, i) => {
        const out = advanceProgressAnchor(anchor, toCoord(step), s.epsilonMeters);
        anchor = out.anchor;
        if (out.progressed) progressedAt.push(i);
      });
      expect(progressedAt).toEqual(s.expectProgressedAt);
    });
  }
});

describe("briefArrivalWindowStep (공유 fixture, spec 2026-09-02 §2.2)", () => {
  for (const c of windowFixture.cases) {
    it(c.name, () => {
      expect(briefArrivalWindowStep(c.input)).toEqual(c.expect);
    });
  }

  it("정확도 상한은 자동차 도착 정확도 상한과 같은 뜻의 같은 값이다(도착을 선언할 만큼 믿을 수 있는 정확도)", () => {
    expect(BRIEF_ARRIVAL_WINDOW_MAX_ACC_M).toBe(CAR_ARRIVAL_MAX_ACC_M);
  });

  it("NaN 정확도는 자격 없음(유지 중이면 이탈)", () => {
    expect(briefArrivalWindowStep({ active: true, nearby: true, accuracy: NaN })).toEqual({
      active: false,
      entered: false,
      exited: true,
    });
  });
});

// A70 spec §4.1 — 이탈 중 도착 창 입구 자격. 판정표는 Kit·`:kit`과 공유한다.
describe("offRouteArrivalQualifies 공유 판정표(off-route-arrival-cases.json)", () => {
  for (const c of offRouteArrivalCases.cases) {
    it(c.name, () => {
      expect(offRouteArrivalQualifies(c.distance, c.accuracy)).toBe(c.qualifies);
    });
  }
  it("정확도 상한은 간략 창 상한과 같은 값이다", () => {
    expect(BRIEF_ARRIVAL_WINDOW_MAX_ACC_M).toBe(30);
    expect(OFF_ROUTE_ARRIVAL_HOLD_S).toBe(5);
  });
});

// A70 안전 검토 M1 — 도보 최종 접근 도착의 정확도 상한. 판정표는 Kit·`:kit`과 공유한다.
describe("walkFinalApproachArrived 공유 판정표(final-approach-arrival-cases.json)", () => {
  for (const c of arrivalCases.cases) {
    it(c.name, () => {
      expect(walkFinalApproachArrived(c.distance, c.accuracy)).toBe(c.arrived);
    });
  }
  it("상한은 웹 uncertain 게이트와 같은 값이다", () => {
    expect(FINAL_APPROACH_ARRIVE_MAX_ACC_M).toBe(UNCERTAIN_ACCURACY_M);
  });
});

// E95 ⑤ — 최종 접근 신호 횡단보도 판정표. Kit·`:kit`과 공유한다.
describe("approachCrossingVerdict 공유 판정표(approach-crossing-cases.json)", () => {
  it("상수가 판정표와 같다", () => {
    expect(APPROACH_CROSSING_CORRIDOR_M).toBe(approachCrossingCases.corridorMeters);
    expect(APPROACH_CROSSING_TIMEOUT_S).toBe(approachCrossingCases.timeoutSeconds);
  });
  for (const c of approachCrossingCases.cases) {
    it(c.name, () => {
      expect(approachCrossingVerdict(c.walk as ApproachCrossingInfra, c.end, c.dest)).toBe(c.verdict);
    });
  }
  it("조회점은 경로 끝과 목적지의 중점이다", () => {
    const q = approachCrossingQueryPoint({ lat: 37.5, lng: 127 }, { lat: 37.502, lng: 127.004 });
    expect(q.lat).toBeCloseTo(37.501, 9);
    expect(q.lng).toBeCloseTo(127.002, 9);
  });
});
