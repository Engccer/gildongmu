// @vitest-environment jsdom
import { vi } from "vitest";

/** 로케일을 테스트마다 바꾼다(E94 영어 줄). 기본은 ko. */
const localeRef = vi.hoisted(() => ({ current: "ko" }));
vi.mock("next-intl", () => ({
  useTranslations: (ns: string) => {
    const f = (key: string, params?: Record<string, unknown>) =>
      params ? `${ns}.${key}${JSON.stringify(params)}` : `${ns}.${key}`;
    return Object.assign(f, { rich: (key: string) => `${ns}.${key}` });
  },
  useLocale: () => localeRef.current,
}));
vi.mock("@/lib/geolocation", () => ({ awaitGeolocation: vi.fn() }));

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { awaitGeolocation } from "@/lib/geolocation";
import { BusArrivals } from "../BusArrivals";
import { describeNearbyContract, KOREA_COORDS } from "./nearby-contract";

/** 서울 TOPIS 정류소 1곳 + 도착 1건(arrmsg1 완성 문장이 낭독 정본). */
const stop = {
  nodeId: "121000012",
  cityCode: "",
  name: "길동사거리",
  lat: 37.5385,
  lng: 127.1424,
  distanceMeters: 120,
  source: "seoul",
  arrivalStatus: "ok",
  arrivals: [
    {
      routeId: "100100118",
      routeNo: "340",
      routeType: "간선버스",
      arrivalSeconds: 234,
      prevStationCount: 2,
      lowFloor: true,
      arrivalMessage: "3분54초후[2번째 전]",
      source: "seoul",
    },
  ],
};

describeNearbyContract({
  name: "BusArrivals",
  ns: "bus",
  renderComponent: () => <BusArrivals mode="current" />,
  triggerName: "bus.currentButton",
  expectedUrl: (lat, lng) => `/api/bus/nearby?lat=${lat}&lng=${lng}`,
  successBody: { stops: [stop] },
  successProbe: "길동사거리",
  emptyBody: { stops: [] },
  hasCoverage: true,
  // done 통지는 헤딩 포커스가 담당하고 live는 비운다 — 아래 고유 it이 못 박는다.
  liveReadyOnDone: false,
});

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

const geoMock = vi.mocked(awaitGeolocation);

/** 컴포넌트가 읽는 표면(`ok`·`json()`)만 갖춘 최소 Response. */
function jsonResponse(body: unknown, ok = true): Response {
  return {
    ok,
    status: ok ? 200 : 500,
    json: async () => body,
  } as unknown as Response;
}

describe("BusArrivals 도메인 계약", () => {
  let fetchMock: ReturnType<typeof vi.fn<FetchFn>>;

  beforeEach(() => {
    geoMock.mockReset();
    fetchMock = vi.fn<FetchFn>();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("done 통지는 헤딩 포커스가 맡고 live는 빈 문자열로 비운다", async () => {
    geoMock.mockResolvedValue({ status: "ready", coords: KOREA_COORDS });
    fetchMock.mockResolvedValue(jsonResponse({ stops: [stop] }));
    render(<BusArrivals mode="current" />);

    fireEvent.click(screen.getByRole("button", { name: "bus.currentButton" }));

    const heading = await screen.findByRole("heading", { level: 3 });
    expect(heading.textContent).toContain("bus.ready");
    await waitFor(() => expect(document.activeElement).toBe(heading));
    // 정확히 빈 문자열이어야 자식(BusRouteStops) 통지가 이 단일 채널을 쓸 수 있다.
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("장소 모드는 위치 권한 없이 props 좌표로 조회한다", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ stops: [stop] }));
    render(<BusArrivals mode="place" lat={37.5385} lng={127.1424} />);

    fireEvent.click(screen.getByRole("button", { name: "bus.placeButton" }));

    await screen.findByRole("heading", { level: 3 });
    expect(geoMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/bus/nearby?lat=37.5385&lng=127.1424",
    );
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ cache: "no-store" });
  });

  it("도착조회 실패 정류소는 '버스 없음'과 다른 문구로 낭독한다", async () => {
    geoMock.mockResolvedValue({ status: "ready", coords: KOREA_COORDS });
    fetchMock.mockResolvedValue(
      jsonResponse({
        stops: [{ ...stop, arrivalStatus: "unavailable", arrivals: [] }],
      }),
    );
    const { container } = render(<BusArrivals mode="current" />);

    fireEvent.click(screen.getByRole("button", { name: "bus.currentButton" }));

    await screen.findByRole("heading", { level: 3 });
    expect(container.textContent).toContain("bus.arrivalUnavailable");
    expect(container.textContent).not.toContain("bus.noArrivals");
  });

  it("비-ko는 버스 종류를 표로 옮기고, 한글이 남지 않은 줄만 lang=ko를 떼다(E94)", async () => {
    localeRef.current = "en";
    try {
      const tago = {
        ...stop.arrivals[0],
        routeNo: "102",
        routeType: "좌석버스",
        lowFloor: false,
        arrivalMessage: undefined,
        source: "tago",
      };
      const unknown = { ...tago, routeNo: "9", routeType: "새버스" };
      const lastBus = { ...stop.arrivals[0], routeNo: "401", arrivalMessage: "[막차] 5분후[2번째 전]" };
      fetchMock.mockResolvedValue(jsonResponse({ stops: [{ ...stop, arrivals: [stop.arrivals[0], tago, unknown, lastBus] }] }));
      const { container } = render(<BusArrivals mode="place" lat={37.5385} lng={127.1424} />);
      fireEvent.click(screen.getByRole("button", { name: "bus.placeButton" }));
      await screen.findByRole("heading", { level: 3 });
      const spans = Array.from(container.querySelectorAll("li li > span"));
      // 서울 도착 문장(arrmsg1)은 대중교통 안내와 같은 영문 투영으로 옮긴다(E94 넷째 웨이브 2) → 한글이 없다.
      expect(spans[0].textContent).toContain('"type":"Trunk bus"');
      expect(spans[0].textContent).toContain('"message":"In 3 min 54 sec, 2 stops away"');
      expect(spans[0].hasAttribute("lang")).toBe(false);
      // 투영 모양 밖은 한국어 원문 그대로(거짓 문장보다 부재) → 그 줄은 ko.
      expect(spans[3].textContent).toContain('"message":"[막차] 5분후[2번째 전]"');
      expect(spans[3].getAttribute("lang")).toBe("ko");
      // TAGO 슬롯형 줄은 종류까지 옮겨져 한글이 없다 → 페이지 언어를 따른다.
      expect(spans[1].textContent).toContain('"type":"Seated bus"');
      expect(spans[1].hasAttribute("lang")).toBe(false);
      // 표에 없는 종류는 한국어 원문 그대로(조용히 버리지 않는다).
      expect(spans[2].textContent).toContain('"type":"새버스"');
      expect(spans[2].getAttribute("lang")).toBe("ko");
    } finally {
      localeRef.current = "ko";
    }
  });
});
