// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const locale = vi.hoisted(() => ({ current: "en" }));
vi.mock("next-intl", () => ({
  useTranslations: (ns: string) => {
    const f = (key: string) => `${ns}.${key}`;
    return Object.assign(f, { rich: (key: string) => `${ns}.${key}` });
  },
  useLocale: () => locale.current,
}));
vi.mock("@/lib/geolocation", () => ({ awaitGeolocation: vi.fn() }));

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { awaitGeolocation } from "@/lib/geolocation";
import { BarrierFreeNearby } from "../BarrierFreeNearby";
import { KidsPlacesNearby } from "../KidsPlacesNearby";
import { KOREA_COORDS } from "./nearby-contract";

const json = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => body }) as unknown as Response;

const domains = [
  {
    name: "무장애 관광지",
    ns: "barrierFreeNearby",
    Component: BarrierFreeNearby,
    body: (addresses: string[]) => ({
      places: addresses.map((address, i) => ({
        contentId: `c${i}`, name: `장소${i}`, category: "", address, lat: 37.5, lng: 127, distanceMeters: 10 + i,
      })),
    }),
  },
  {
    name: "아이 놀 곳",
    ns: "kidsNearby",
    Component: KidsPlacesNearby,
    body: (addresses: string[]) => ({
      kids: addresses.map((address, i) => ({
        id: `k${i}`, name: `장소${i}`, category: "", kind: "park", indoorOutdoor: "outdoor", address, lat: 37.5, lng: 127, distanceMeters: 10 + i,
      })),
    }),
  },
];

const roads = (from: number, to: number, prefix = "세종대로") =>
  Array.from({ length: to - from }, (_, i) => `${prefix} ${from + i}`);
const en = (address: string) => `${address.replace(/[^0-9]/g, "")}, Sejong-daero`;

describe.each(domains)("$name 영문 주소", ({ ns, Component, body }) => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
  let lists: string[][];
  let english: (addresses: string[]) => Promise<Response>;

  /** 영문 주소 조회마다 보낸 주소 목록. */
  const asked = () =>
    fetchMock.mock.calls
      .map(([url]) => new URL(url, "http://x"))
      .filter((u) => u.pathname === "/api/address/english")
      .map((u) => u.searchParams.getAll("address"));
  const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const open = async () => {
    render(<Component />);
    fireEvent.click(screen.getByRole("button", { name: `${ns}.button` }));
    await screen.findByText("장소0", { exact: false });
  };
  const showMore = () => fireEvent.click(screen.getByRole("button", { name: "actions.showMore" }));

  beforeEach(() => {
    locale.current = "en";
    vi.mocked(awaitGeolocation).mockResolvedValue({ status: "ready", coords: KOREA_COORDS });
    english = async (addresses) => json({ englishAddresses: addresses.map(en) });
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url) => {
      const u = new URL(url, "http://x");
      if (u.pathname === "/api/address/english") return english(u.searchParams.getAll("address"));
      return json(body(lists.length > 1 ? lists.shift()! : lists[0]));
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("한국어 화면은 부르지 않는다", async () => {
    locale.current = "ko";
    lists = [roads(0, 25)];
    await open();
    showMore();
    await flush();
    expect(asked()).toEqual([]);
    expect(screen.getByText("세종대로 0").getAttribute("lang")).toBe("ko");
  });

  it("처음에는 보이는 10곳, 「더 보기」마다 새로 보인 곳만 묻는다", async () => {
    lists = [roads(0, 25)];
    await open();
    await screen.findByText("0, Sejong-daero");
    expect(asked()).toEqual([roads(0, 10)]);
    showMore();
    await screen.findByText("19, Sejong-daero");
    showMore();
    await screen.findByText("24, Sejong-daero");
    expect(asked()).toEqual([roads(0, 10), roads(10, 20), roads(20, 25)]);
  });

  it("「더 보기」가 앞 묶음의 응답을 버리지 않고, 포커스는 첫 새 항목에 남는다", async () => {
    lists = [roads(0, 15)];
    const pending: (() => void)[] = [];
    english = (addresses) => new Promise((resolve) => pending.push(() => resolve(json({ englishAddresses: addresses.map(en) }))));
    await open();
    showMore();
    const heading = screen.getByRole("heading", { level: 4, name: /장소10/ });
    expect(document.activeElement).toBe(heading);
    await act(async () => pending.forEach((send) => send()));
    await screen.findByText("0, Sejong-daero");
    await screen.findByText("14, Sejong-daero");
    expect(document.activeElement).toBe(heading);
  });

  it("같은 주소와 이미 물은 주소는 다시 묻지 않고, 빈 주소와 너무 긴 주소는 보내지 않는다", async () => {
    lists = [["세종대로 1", "세종대로 1", "", "가".repeat(101), ...roads(2, 8), "세종대로 1", "세종대로 9"]];
    await open();
    showMore();
    await screen.findByText("9, Sejong-daero");
    expect(asked()).toEqual([["세종대로 1", ...roads(2, 8)], ["세종대로 9"]]);
  });

  it("영문이 온 줄만 바뀌고 lang=ko가 빠지며, 없는 줄은 한국어 그대로고 통지는 그대로다", async () => {
    lists = [roads(1, 3)];
    english = async () => json({ englishAddresses: ["1, Sejong-daero", null] });
    await open();
    const status = screen.getByRole("status").textContent;
    const line = await screen.findByText("1, Sejong-daero");
    expect(line.closest("[lang]")).toBeNull();
    expect(screen.queryByText("세종대로 1")).toBeNull();
    expect(screen.getByText("세종대로 2").getAttribute("lang")).toBe("ko");
    expect(screen.getByRole("status").textContent).toBe(status);
  });

  it("조회가 실패하면 한국어 주소로 남는다", async () => {
    lists = [roads(0, 2)];
    english = async () => json({ error: "요청이 너무 많습니다." }, false);
    await open();
    await flush();
    expect(screen.getByText("세종대로 0").getAttribute("lang")).toBe("ko");
    expect(screen.getByRole("status").textContent).toBe(`${ns}.ready`);
  });

  it("새로고침한 목록에 늦게 온 옛 응답이 섞이지 않는다", async () => {
    // 두 목록에 같은 주소를 두어, 옛 응답을 받아들이면 화면에 드러나게 한다.
    lists = [["세종대로 1"], ["세종대로 1", "을지로 2"]];
    const pending: ((body: unknown) => void)[] = [];
    english = () => new Promise((resolve) => pending.push((b) => resolve(json(b))));
    await open();
    await waitFor(() => expect(pending).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: `${ns}.refresh` }));
    await screen.findByText("을지로 2");
    await waitFor(() => expect(pending).toHaveLength(2));

    await act(async () => pending[0]({ englishAddresses: ["OLD"] }));
    expect(screen.queryByText("OLD")).toBeNull();
    await act(async () => pending[1]({ englishAddresses: ["NEW 1", "NEW 2"] }));
    expect(screen.getByText("NEW 1")).toBeTruthy();
    expect(screen.getByText("NEW 2")).toBeTruthy();
  });

  it("새 응답 뒤에 온 옛 응답도 버린다", async () => {
    lists = [["세종대로 1"], ["세종대로 1"]];
    const pending: ((body: unknown) => void)[] = [];
    english = () => new Promise((resolve) => pending.push((b) => resolve(json(b))));
    await open();
    await waitFor(() => expect(pending).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: `${ns}.refresh` }));
    await waitFor(() => expect(pending).toHaveLength(2));
    await act(async () => pending[1]({ englishAddresses: ["NEW"] }));
    await act(async () => pending[0]({ englishAddresses: ["OLD"] }));
    expect(screen.getByText("NEW")).toBeTruthy();
  });
});

it("아이 놀 곳은 도로명으로 묻고, 영문이 없으면 지금처럼 지번을 보인다", async () => {
  locale.current = "en";
  vi.mocked(awaitGeolocation).mockResolvedValue({ status: "ready", coords: KOREA_COORDS });
  const urls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(url);
    if (url.startsWith("/api/address/english")) return json({ englishAddresses: [null] });
    const kids = domains[1].body(["태평로1가 31"]) as { kids: object[] };
    return json({ kids: kids.kids.map((k) => ({ ...k, roadAddress: "세종대로 110" })) });
  });
  render(<KidsPlacesNearby />);
  fireEvent.click(screen.getByRole("button", { name: "kidsNearby.button" }));
  await waitFor(() => expect(urls).toHaveLength(2));
  expect(new URL(urls[1], "http://x").searchParams.getAll("address")).toEqual(["세종대로 110"]);
  expect(screen.getByText("태평로1가 31").getAttribute("lang")).toBe("ko");
  cleanup();
  vi.unstubAllGlobals();
});
