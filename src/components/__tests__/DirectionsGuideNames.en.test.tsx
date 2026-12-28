// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import { placeEndpoint } from "@/lib/directions-state";
import type { Place } from "@/lib/types";
import { __resetManualLocationForTest } from "@/lib/manual-location-store";

/**
 * 영어 길찾기 화면에서 시작한 안내가 목적지·경유지를 라틴 표기로 말하는가(E94). 끝점의 라틴 표기가 조회 결과 → 패널 → 훅까지
 * 실물로 이어지는지 본다. 문장별 판정은 `useRouteGuide.spoken-names.test.tsx`에 있다.
 */
vi.mock("@/lib/geolocation", () => ({
  subscribeGeolocation: () => () => {},
  getGeolocationServerSnapshot: () => ({ status: "idle" as const }),
  awaitGeolocation: vi.fn(async () => ({
    status: "ready" as const,
    coords: { lat: 37.5352, lng: 127.1441, accuracy: 10, at: Date.now() },
  })),
  getGeolocationSnapshot: ((snapshot) => () => snapshot)({ status: "idle" as const }),
  DIRECTIONS_ORIGIN_MAX_AGE_SECONDS: 180,
}));
vi.mock("@/hooks/useBeaconSound", () => ({
  useBeaconSound: () => ({ play: vi.fn(() => 0), preload: vi.fn() }),
}));
vi.mock("../SurroundingsScene", () => ({ SurroundingsScene: () => null }));
vi.mock("../VoiceRecordButton", () => ({ VoiceRecordButton: () => null }));
vi.mock("../TransitRouteBriefing", () => ({ TransitRouteResult: () => null }));
vi.mock("../WalkRouteBriefing", () => ({ WalkRouteResult: () => null }));
vi.mock("../CarRouteBriefing", () => ({ CarRouteResult: () => null }));

import { DirectionsView } from "../DirectionsView";

const gwanghwamun: Place = {
  id: "p-via",
  name: "광화문광장",
  nameRoman: "Gwanghwamun Square",
  category: "tour",
  address: "",
  roadAddress: "",
  lat: 37.5725,
  lng: 126.9769,
};
const to = placeEndpoint("경복궁", { lat: 37.5796, lng: 126.977 }, "Gyeongbokgung Palace");

let guideHasWaypoint = true;

beforeEach(() => {
  guideHasWaypoint = true;
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { watchPosition: vi.fn(() => 1), clearWatch: vi.fn(), getCurrentPosition: vi.fn() },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
      if (url.startsWith("/api/places")) return json({ places: [gwanghwamun], provider: "kakao-local", query: "q" });
      if (url.startsWith("/api/address/search")) return json({ addresses: [] });
      if (url.startsWith("/api/route/walk")) {
        const waypoint = { stepIndex: 1, coord: { lat: gwanghwamun.lat, lng: gwanghwamun.lng } };
        if (!url.includes("includeGeometry=1")) {
          return json({
            lines: [{ kind: "shortest", route: { distanceMeters: 900, durationSeconds: 800, steps: [{ description: "a" }], waypoint } }],
          });
        }
        return json({
          result: {
            distanceMeters: 9000,
            durationSeconds: 7000,
            steps: [
              { description: "Walk 5km", pathCoords: [{ lat: 37.5352, lng: 127.1441 }, waypoint.coord] },
              { description: "Walk 4km", pathCoords: [waypoint.coord, { lat: 37.5796, lng: 126.977 }] },
            ],
            ...(guideHasWaypoint ? { waypoint } : {}),
          },
        });
      }
      return { ok: false, status: 502, json: async () => ({}) } as Response;
    }),
  );
});

afterEach(() => {
  cleanup();
  __resetManualLocationForTest();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

async function startWalkGuideWithVia() {
  const d = en.directions;
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <DirectionsView canShowWalk canShowTransit canBriefCarRoute={false} onBack={() => {}} initialTo={to} />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: d.addVia }));
  const via = await screen.findByLabelText(d.via);
  fireEvent.change(via, { target: { value: "Gwanghwamun" } });
  fireEvent.click(screen.getByRole("button", { name: d.searchVia }));
  fireEvent.click(await screen.findByRole("button", { name: /^Gwanghwamun Square/ }));
  fireEvent.click(screen.getByRole("button", { name: d.submit }));
  const start = await screen.findByRole("button", { name: en.beacon.guideStartWalkShortest });
  await act(async () => {
    fireEvent.click(start);
  });
}

describe("영어 길찾기 화면의 안내 이름(E94)", () => {
  it("시작 통지와 남은 거리 줄이 라틴 표기다", async () => {
    await startWalkGuideWithVia();
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain("Walking guidance to Gyeongbokgung Palace started."),
    );
    expect(screen.getByText(/to waypoint Gwanghwamun Square/)).toBeTruthy();
    expect(screen.getByRole("status").textContent).not.toMatch(/[가-힣]/);
  });

  it("경유지 경로가 없을 때의 문장도 라틴 표기다", async () => {
    guideHasWaypoint = false;
    await startWalkGuideWithVia();
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(
        "No route through the waypoint (Gwanghwamun Square) was found. Guiding to the destination (Gyeongbokgung Palace) without the waypoint.",
      ),
    );
  });
});
