// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import ko from "../../../messages/ko.json";

vi.mock("../useBeaconSound", () => ({
  useBeaconSound: () => ({ play: vi.fn(() => 0), preload: vi.fn() }),
}));
vi.mock("@/lib/geolocation", () => ({
  awaitGeolocation: vi.fn(async () => ({
    status: "ready" as const,
    coords: { lat: 37.5, lng: 127.1 },
  })),
}));

import { useRouteGuide } from "../useRouteGuide";
import { awaitGeolocation } from "@/lib/geolocation";

/**
 * 최종 접근 배선(spec 2026-08-08 §3.3·§3.4). 기하 계산과 진입 조건은 각각
 * `final-approach.test.ts`·`route-guide.test.ts`가 잠그므로 여기서는 **훅만 소유한
 * 축**을 본다: 진입 서술이 나가는가, 주기 거리가 무엇을 기준으로 하는가, 도착이
 * 세션을 끝내는가.
 *
 * ⚠ **진입 서술의 방향은 웹에서도 나온다.** 웹이 말하지 못하는 것은 fix의 `course`에서
 * 오는 *실시간* 방향이고(§3.5 — `GeolocationCoordinates`에 정확도 필드가 없다),
 * 진입 서술의 방향은 서버가 폴리라인에서 계산해 보낸 정적 값이라 플랫폼과 무관하다.
 */
const M = 1 / 111320;
const LNG_M = 1 / (111320 * Math.cos((37.5 * Math.PI) / 180));
const along = (m: number) => 37.5 + m * M;
const lateral = (m: number) => 127.1 + m * LNG_M;

/** 남→북 200m 직선. 종점은 (200, 0)이고 목적지는 그 동쪽 30m다(오프셋 30m). */
const WALK_STEPS = [
  {
    description: "성내로를 따라 200m 이동",
    pathCoords: [
      { lat: along(0), lng: lateral(0) },
      { lat: along(200), lng: lateral(0) },
    ],
  },
];
/**
 * 목적지와 서버 기하는 테스트별로 갈아끼운다 — 오프셋 구간마다 계약이 다르기 때문이다
 * (기본은 종점 동쪽 30m, 오른쪽, 기준 도로명 있음). ⚠ **렌더 전에만 바꾼다**:
 * 렌더 중 목적지 객체가 바뀌면 훅이 목적지 변경으로 읽어 세션을 끊는다.
 */
const makeDest = (east: number) => ({
  lat: along(200),
  lng: lateral(east),
  name: "강동구청",
  roman: null,
});
let DEST = makeDest(30);
let FINAL_APPROACH: Record<string, unknown> = {
  offsetMeters: 30,
  relativeBearing: 90
};

/** 오프셋 구간을 바꾼다. `walkToEndpoint()` 이전에만 부른다. */
function setGeometry(geometry: Record<string, unknown>, destEast: number) {
  FINAL_APPROACH = geometry;
  DEST = makeDest(destEast);
}

let watchCb: ((pos: GeolocationPosition) => void) | null = null;

function emitFix(a: number, l: number, accuracy = 10) {
  act(() => {
    watchCb?.({
      coords: {
        latitude: along(a),
        longitude: lateral(l),
        accuracy,
        speed: 1.5,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
      },
      timestamp: Date.now(),
    } as GeolocationPosition);
  });
}

/** fix 사이를 9초 진행시킨다 — 재획득 공백(10초)보다 짧고 속도 가드(3m/s)보다 느리게. */
function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** A25 세션 종료 통지 스파이. */
const endSpy = vi.fn<(reason: "arrived" | "ended") => void>();

function Harness({ leadsToNextSegment = false }: { leadsToNextSegment?: boolean }) {
  const g = useRouteGuide(DEST, "walk", { accessible: false, variant: null }, {
    onSessionEnd: endSpy,
    leadsToNextSegment,
  });
  return (
    <div>
      <button onClick={g.start}>start</button>
      <button onClick={g.stop}>stop</button>
      <p data-testid="status">{g.status}</p>
      <p data-testid="live">{g.liveText}</p>
    </div>
  );
}

const live = () => screen.getByTestId("live").textContent ?? "";
const status = () => screen.getByTestId("status").textContent ?? "";

/** 경로 종점 직전까지 걸어간다(진입선 max(10, accuracy) = 10 바로 밖에서 멈춘다). */
async function walkToEndpoint() {
  render(
    <NextIntlClientProvider locale="ko" messages={ko}>
      <Harness />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByText("start"));
  // ⚠ `waitFor`는 가짜 타이머와 서로를 막는다(대기 자체가 타이머 구동이다).
  //   경로 조회는 프로미스 사슬이므로 타이머를 비동기로 0만큼 진행시켜 플러시한다.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10);
  });
  expect(live()).not.toBe("");
  for (const d of [0, 22, 44, 66, 88, 110, 132, 154, 176]) {
    emitFix(d, 0);
    tick(9000);
  }
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "performance"],
  });
  watchCb = null;
  DEST = makeDest(30);
  FINAL_APPROACH = { offsetMeters: 30, relativeBearing: 90 };
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition: vi.fn((ok: (pos: GeolocationPosition) => void) => {
        watchCb = ok;
        return 1;
      }),
      clearWatch: vi.fn(),
      getCurrentPosition: vi.fn(),
    },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        result: {
          distanceMeters: 200,
          durationSeconds: 160,
          steps: WALK_STEPS,
          finalApproach: FINAL_APPROACH,
        },
      }),
    })),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("최종 접근 배선", () => {
  it("종점 도달 시 배치 서술을 낸다 — 목적지·방향·거리", async () => {
    await walkToEndpoint();
    emitFix(198, 0);

    expect(live()).toContain("강동구청");
    expect(live()).toContain("오른쪽");
    expect(live()).toContain("30");
  });

  /**
   * ⚠ 위 조각 단언(`toContain`)은 **문형 회귀를 못 잡는다** — 슬롯형
   * "성내로 끝입니다. 강동구청, 오른쪽 약 30m"도 같은 조각을 전부 포함한다.
   * 실제로 산문화 전후 두 문형이 그 테스트를 똑같이 통과했다. 문장 전문을 못 박는다
   * (spec `2026-08-09-final-approach-prose-design.md`).
   */
  it("배치 서술이 완성 문장이다 — 목적지가 문장 끝에 온다", async () => {
    await walkToEndpoint();
    emitFix(198, 0);

    expect(live()).toBe("경로가 끝납니다. 오른쪽으로 약 30m 가면 강동구청입니다.");
  });

  it("방향을 모르면 목적지까지 거리만 말한다", async () => {
    // ⚠ `tooClose`가 아니라 `degenerateGeometry`다 — 전자는 오프셋 10m 미만일 때의
    //   사유라 30m와 같이 두면 기하가 모순이다.
    setGeometry({ offsetMeters: 30, bearingUnavailable: "degenerateGeometry" }, 30);
    await walkToEndpoint();
    emitFix(198, 0);

    expect(live()).toBe("경로가 끝납니다. 강동구청까지 약 30m입니다.");
  });

  it("주기 통지 거리는 오프셋이 아니라 현재 위치 기준이다", async () => {
    await walkToEndpoint();
    emitFix(198, 0); // 진입 서술
    tick(16000);
    emitFix(200, 10); // 목적지까지 20m — 오프셋 30m와 다른 값이어야 한다

    expect(live()).toContain("20");
    expect(live()).not.toContain("30");
    // 실시간 방향은 웹에서 나오지 않는다(courseAccuracy 부재 — 플랫폼 사실).
    expect(live()).not.toContain("오른쪽");
  });

  it("오프셋 10~15m에서도 진입 서술이 먼저 나가고 수치를 생략하지 않는다", async () => {
    // 목적지를 종점 동쪽 12m로 옮긴 세션. 진입 fix가 이미 도착 반경(15m) 안이다.
    setGeometry({ offsetMeters: 12, relativeBearing: 90 }, 12);
    await walkToEndpoint();
    emitFix(198, 0);

    // 도착이 먼저 나가면 배치 서술이 통째로 소실된다(독립 리뷰 검출).
    expect(live()).not.toBe(ko.guide.arrived);
    expect(live()).toContain("오른쪽");
    expect(live()).toContain("12"); // "목적지 근처"로 축약되지 않는다
    expect(status()).toBe("tracking");
  });

  it("도착 반경 안에 들어오면 1회 통지하고 세션이 끝난다", async () => {
    endSpy.mockClear();
    await walkToEndpoint();
    emitFix(198, 0);
    tick(16000);
    emitFix(200, 20); // 목적지까지 10m

    expect(live()).toBe(ko.guide.arrived);
    expect(status()).not.toBe("tracking");
    // A25: 종료 통지는 "arrived" 1회(같은 이벤트 안에서 도착 문장 커밋 뒤 호출 — 렌더 전이라
    // 콜백 시점의 state로는 순서를 관찰할 수 없고, 도착 문장이 남아 있는 것이 그 증거다).
    expect(endSpy).toHaveBeenCalledTimes(1);
    expect(endSpy).toHaveBeenCalledWith("arrived");
  });

  it("사용자 중지는 종료 통지 \"ended\" 1회(A25)", async () => {
    endSpy.mockClear();
    await walkToEndpoint();
    act(() => {
      screen.getByText("stop").click();
    });
    expect(endSpy).toHaveBeenCalledTimes(1);
    expect(endSpy).toHaveBeenCalledWith("ended");
  });

  it("신뢰 불가 fix에서는 거리·방향을 말하지 않는다(도착도 선언하지 않는다)", async () => {
    await walkToEndpoint();
    emitFix(198, 0); // 진입 서술
    const intro = live();
    tick(16000);
    // 정확도 200m로 튄 fix가 도착 반경 안에 떨어져도 발화하지 않는다.
    emitFix(200, 25, 200);

    expect(live()).toBe(intro);
    expect(status()).toBe("tracking");
  });

  it("진입 서술은 1회뿐이다 — 다음 주기는 짧은 통지로 바뀐다", async () => {
    await walkToEndpoint();
    emitFix(198, 0);
    const intro = live();
    tick(16000);
    emitFix(199, 0);

    expect(live()).not.toBe(intro);
    expect(live()).not.toContain("가면");
  });
});

/**
 * E95 ⑤ 신호 횡단보도 한 문장(spec 2026-12-05 §2). 판정 자체는 `final-approach.test.ts`의 공유 판정표가 잠그고,
 * 여기서는 훅만 소유한 축을 본다: 경로를 받을 때 한 번 조회하는가, 「있음」만 진입 서술 뒤에 붙는가, 조회가 늦으면
 * 기다리지 않는가.
 */
describe("최종 접근 신호 횡단보도(E95 ⑤)", () => {
  const routeBody = () => ({
    result: { distanceMeters: 200, durationSeconds: 160, steps: WALK_STEPS, finalApproach: FINAL_APPROACH },
  });
  /** 경로 끝(200, 0) 바로 옆 3m의 음향신호기 — 판정 `signal`. */
  const signalWalk = () => ({
    walk: {
      audioSignals: {
        status: "ok",
        data: { deviceCount: 1, baseDate: "2026-05-28", sites: [{ distanceMeters: 3, bearing: "n", deviceCount: 1, lat: along(203), lng: lateral(0) }] },
      },
      osm: { status: "ok", data: { features: [], totalCount: 0, listedCount: 0, truncated: false, crossingTotal: 0, tactileTotal: 0 } },
    },
  });
  const noneWalk = () => ({
    walk: {
      audioSignals: { status: "ok", data: { deviceCount: 0, baseDate: "2026-05-28", sites: [] } },
      osm: { status: "ok", data: { features: [], totalCount: 0, listedCount: 0, truncated: false, crossingTotal: 0, tactileTotal: 0 } },
    },
  });
  const nearbyCalls: string[] = [];
  function stubFetch(nearby: () => Promise<unknown>) {
    nearbyCalls.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).startsWith("/api/walk/nearby")) {
          nearbyCalls.push(String(url));
          const body = await nearby();
          return { ok: true, json: async () => body };
        }
        return { ok: true, json: async () => routeBody() };
      }),
    );
  }
  const BASE = "경로가 끝납니다. 오른쪽으로 약 30m 가면 강동구청입니다.";

  it("신호 증거가 있으면 진입 서술 뒤에 한 문장을 붙이고, 조회는 경로당 한 번 coords=1이다", async () => {
    stubFetch(async () => signalWalk());
    await walkToEndpoint();
    emitFix(198, 0);
    expect(live()).toBe(`${BASE} ${ko.guide.finalApproachSignalCrossing}`);
    expect(nearbyCalls).toHaveLength(1);
    expect(nearbyCalls[0]).toContain("coords=1");
    expect(nearbyCalls[0]).not.toContain("nodes=1");
  });

  it("「없음」이면 말하지 않는다(없다고 단정하지 않는다)", async () => {
    stubFetch(async () => noneWalk());
    await walkToEndpoint();
    emitFix(198, 0);
    expect(live()).toBe(BASE);
  });

  it("조회 실패면 말하지 않는다", async () => {
    stubFetch(async () => {
      throw new Error("network");
    });
    await walkToEndpoint();
    emitFix(198, 0);
    expect(live()).toBe(BASE);
  });

  it("진입 때 조회가 아직 안 끝났으면 기다리지 않고 횡단 문장 없이 서술을 낸다", async () => {
    // 경로를 받자마자 종점인 짧은 경로(15m) — 진입 때 조회가 아직 진행 중이다.
    const short = [{ description: "직진 15m", pathCoords: [{ lat: along(185), lng: lateral(0) }, { lat: along(200), lng: lateral(0) }] }];
    vi.mocked(awaitGeolocation).mockResolvedValueOnce({ status: "ready", coords: { lat: along(185), lng: lateral(0) } } as never);
    nearbyCalls.length = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).startsWith("/api/walk/nearby")) return new Promise(() => {});
        return {
          ok: true,
          json: async () => ({ result: { distanceMeters: 15, durationSeconds: 12, steps: short, finalApproach: FINAL_APPROACH } }),
        };
      }),
    );
    render(
      <NextIntlClientProvider locale="ko" messages={ko}>
        <Harness />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByText("start"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    for (const d of [186, 188, 191, 193]) {
      emitFix(d, 0);
      tick(500);
    }
    // 진입 fix가 마지막 usable fix일 수 있다 — 결과를 기다리느라 서술을 미루지 않는다.
    expect(live()).toBe(BASE);
  });
});

describe("경로를 받지 못한 도보의 도착(E97, 역 바로 앞에서 시작)", () => {
  /** 조회가 실패해 간략 안내로 선 세션. 목적지는 (200, 0)이다. */
  async function startWithoutRoute(leadsToNextSegment: boolean) {
    endSpy.mockClear();
    setGeometry({}, 0);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 502, json: async () => ({ error: "실패" }) })),
    );
    render(
      <NextIntlClientProvider locale="ko" messages={ko}>
        <Harness leadsToNextSegment={leadsToNextSegment} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByText("start"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(status()).toBe("tracking");
  }
  const stand = (a: number, seconds: number, accuracy = 10) => {
    for (let i = 0; i < seconds; i += 1) {
      emitFix(a, 0, accuracy);
      tick(1000);
    }
  };

  it("뒤에 구간이 있으면 목적지 곁에 5초 머문 뒤 도착으로 끝난다", async () => {
    await startWithoutRoute(true);
    stand(200, 5);
    expect(endSpy).not.toHaveBeenCalled();
    stand(200, 2);
    expect(endSpy).toHaveBeenCalledExactlyOnceWith("arrived");
  });

  it("뒤에 구간이 없으면 종전대로 간략 안내에 머문다", async () => {
    await startWithoutRoute(false);
    stand(200, 20);
    expect(endSpy).not.toHaveBeenCalled();
    expect(status()).toBe("tracking");
  });

  it("곁을 스치거나 위치가 흐리면 시간을 처음부터 다시 센다", async () => {
    await startWithoutRoute(true);
    stand(200, 4);
    stand(150, 1);
    stand(200, 4);
    stand(200, 1, 45);
    stand(200, 4);
    expect(endSpy).not.toHaveBeenCalled();
  });
});
