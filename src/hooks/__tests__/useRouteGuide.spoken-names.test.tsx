// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import ko from "../../../messages/ko.json";
import en from "../../../messages/en.json";
import ja from "../../../messages/ja.json";

vi.mock("../useBeaconSound", () => ({
  useBeaconSound: () => ({ play: vi.fn(() => 0), preload: vi.fn() }),
}));
vi.mock("@/lib/geolocation", () => ({
  awaitGeolocation: vi.fn(async () => ({
    status: "ready" as const,
    coords: { lat: 37.5, lng: 127.1 },
  })),
}));

import { useRouteGuide, type RouteGuideVia } from "../useRouteGuide";

/**
 * 안내 문장에 들어가는 목적지·경유지 이름(E94). 비-ko 화면은 라틴 표기(확정 때 받은 영문 이름이나 서버 로마자)만, 없으면 원명으로
 * 물러난다(iOS `spokenDestinationName ?? destinationLabel`·`Waypoint.spokenName`과 같은 판정). ko 화면은 라틴 표기가 와도 한 글자도
 * 바뀌지 않는다. 문장은 번역 파일의 실제 문장으로 본다.
 */
const M = 1 / 111320;
const LNG_M = 1 / (111320 * Math.cos((37.5 * Math.PI) / 180));
const at = (north: number, east = 0) => ({ lat: 37.5 + north * M, lng: 127.1 + east * LNG_M });

const MESSAGES = { ko, en, ja };
type Locale = keyof typeof MESSAGES;

const DEST_AT = at(200, 30);
const VIA_AT = at(100);
let destRoman: string | null = "Gangdong-gu Office";
let viaRoman: string | null = "Gildong Market";
let withVia = true;
let viaKnown = true;
let watchCb: ((pos: GeolocationPosition) => void) | null = null;
/** 이 세션이 통지 창구에 올린 모든 문장. */
const spoken: string[] = [];

function Harness({ kind }: { kind: "walk" | "car" }) {
  const via: RouteGuideVia | null = withVia ? { ...VIA_AT, label: "길동시장", labelRoman: viaRoman } : null;
  const g = useRouteGuide(
    { ...DEST_AT, name: "강동구청", roman: destRoman },
    kind,
    { accessible: false, variant: null },
    { via },
  );
  if (g.liveText && spoken.at(-1) !== g.liveText) spoken.push(g.liveText);
  return (
    <div>
      <button onClick={g.start}>start</button>
      <button onClick={g.announceProgress}>progress</button>
      <p data-testid="target">{g.progress ? JSON.stringify(g.progress.target) : ""}</p>
    </div>
  );
}

const live = () => spoken.at(-1) ?? "";
const target = () => screen.getByTestId("target").textContent ?? "";

function emitFix(north: number, east = 0) {
  act(() => {
    const p = at(north, east);
    watchCb?.({
      coords: {
        latitude: p.lat, longitude: p.lng, accuracy: 10, speed: 1.3,
        altitude: null, altitudeAccuracy: null, heading: null,
      },
      timestamp: Date.now(),
    } as GeolocationPosition);
  });
}
function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

async function start(locale: Locale, kind: "walk" | "car" = "walk") {
  render(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
      <Harness kind={kind} />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByText("start"));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10);
  });
}

/** 출발부터 경유지를 지나 최종 접근까지 걷는다. */
async function walkAll(locale: Locale) {
  await start(locale);
  const targets = [target()];
  for (const d of [0, 12, 24, 36, 48, 56, 64, 76, 88, 104]) {
    emitFix(d);
    tick(9000);
  }
  targets.push(target());
  fireEvent.click(screen.getByText("progress"));
  for (const d of [116, 128, 140, 152, 164, 176, 188]) {
    emitFix(d);
    tick(9000);
  }
  emitFix(198);
  return targets;
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "performance"],
  });
  destRoman = "Gangdong-gu Office";
  viaRoman = "Gildong Market";
  withVia = true;
  viaKnown = true;
  watchCb = null;
  spoken.length = 0;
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
    vi.fn(async (url: string) => {
      const hasVia = new URLSearchParams(String(url).split("?")[1]).get("via") !== null;
      if (String(url).startsWith("/api/route/car")) {
        const guide = (guidance: string, a: number, b: number) => ({
          name: "", guidance, distanceMeters: 0, durationSeconds: 0, pathCoords: [at(a), at(b)],
        });
        return {
          ok: true,
          status: 200,
          json: async () => ({
            distanceMeters: 200, durationSeconds: 160, taxiFare: 0, tollFare: 0, provider: "tmap",
            guides: [guide("STEP A", 0, 100), guide("STEP B", 100, 200)],
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          result: {
            distanceMeters: 200,
            durationSeconds: 160,
            // 스텝 문장은 이름과 무관한 라틴 문자로 둔다 — 남는 한글은 모두 이 훅이 넣은 이름이다.
            steps: [
              { description: "STEP A", pathCoords: [at(0), at(100)] },
              { description: "STEP B", pathCoords: [at(100), at(200)] },
            ],
            finalApproach: { offsetMeters: 30, relativeBearing: 90 },
            ...(hasVia && viaKnown ? { waypoint: { stepIndex: 1, coord: VIA_AT } } : {}),
          },
        }),
      };
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("안내 문장의 목적지·경유지 이름(E94)", () => {
  it("en: 시작부터 최종 접근까지 어느 문장에도 한글 이름이 없다", async () => {
    const [before, after] = await walkAll("en");
    expect(spoken[0]).toBe("Walking guidance to Gangdong-gu Office started. STEP A. 2 instructions, 200m total.");
    expect(before).toBe(JSON.stringify({ kind: "waypoint", label: "Gildong Market" }));
    expect(after).toBe(JSON.stringify({ kind: "destination", label: "Gangdong-gu Office" }));
    expect(spoken).toContain("44m to waypoint Gildong Market");
    expect(spoken).toContain("Waypoint Gildong Market reached. Now guiding you to destination Gangdong-gu Office");
    expect(live()).toContain("Gangdong-gu Office is about 30m");
    expect(spoken.filter((s) => /[가-힣]/.test(s))).toEqual([]);
  });

  it("ko: 라틴 표기가 와도 문장은 그대로다", async () => {
    const [before, after] = await walkAll("ko");
    expect(spoken[0]).toBe("강동구청까지 도보 안내 시작. STEP A. 안내 2개, 총 200m.");
    expect(before).toBe(JSON.stringify({ kind: "waypoint", label: "길동시장" }));
    expect(after).toBe(JSON.stringify({ kind: "destination", label: "강동구청" }));
    expect(spoken).toContain("경유지 길동시장까지 44m");
    expect(spoken).toContain("경유지 길동시장 도착. 이제 목적지 강동구청으로 안내합니다");
    expect(live()).toBe("경로가 끝납니다. 오른쪽으로 약 30m 가면 강동구청입니다.");
    expect(spoken.join("\n")).not.toMatch(/Gangdong|Gildong/);
  });

  it("ko: 라틴 표기가 있을 때와 없을 때 통지 전체가 같다", async () => {
    await walkAll("ko");
    const withRoman = [...spoken];
    cleanup();
    spoken.length = 0;
    destRoman = null;
    viaRoman = null;
    await walkAll("ko");
    expect(spoken).toEqual(withRoman);
  });

  it("en: 경유지 경로를 못 받은 문장도 두 이름을 라틴 표기로 말한다", async () => {
    viaKnown = false;
    await start("en");
    expect(live()).toBe(
      "No route through the waypoint (Gildong Market) was found. Guiding to the destination (Gangdong-gu Office) without the waypoint.",
    );
  });

  it("en: 자동차 시작 문장도 같은 이름이다", async () => {
    withVia = false;
    await start("en", "car");
    expect(live()).toBe("Car guidance to Gangdong-gu Office started. STEP A. 2 instructions, 200m total.");
  });

  it("비-ko 화면은 모두 같은 규칙이다(ja)", async () => {
    await start("ja");
    expect(live()).toContain("Gangdong-gu Office");
    expect(live()).not.toMatch(/[가-힣]/);
  });

  it("en: 라틴 표기가 없으면 원명으로 물러난다(이름 없는 시작 문장은 없다, iOS와 같다)", async () => {
    destRoman = null;
    withVia = false;
    await start("en");
    expect(live()).toBe("Walking guidance to 강동구청 started. STEP A. 2 instructions, 200m total.");
  });
});
