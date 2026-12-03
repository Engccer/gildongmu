// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import ko from "../../../messages/ko.json";
import en from "../../../messages/en.json";
import { __resetGeolocationForTest } from "@/lib/geolocation";
import { __resetManualLocationForTest } from "@/lib/manual-location-store";
import { PlaceSearch } from "../PlaceSearch";

afterEach(cleanup);

/**
 * 서울시 표기사전 출처 문장(E94 2026-12-03 판정): 검색 칸은 en 요청에 `seoulNames=1`을 싣고, 보이는 장소 결과에
 * 사전 이름(`nameRomanSource`)이 있을 때만 장소 결과 끝에 출처 한 줄을 그린다(한 접근성 객체, live region 없음).
 */
const base = { category: "공공,사회기관", address: "서울 중구", roadAddress: "서울 중구", lat: 37.5663, lng: 126.9779 };
const dict = { ...base, id: "kakao-1", name: "서울특별시청", nameRoman: "Seoul City Hall", nameRomanSource: "seoul-dictionary" };
const plain = { ...base, id: "kakao-2", name: "덕수궁", nameRoman: "Deoksugung Palace" };

describe("PlaceSearch — 서울시 표기사전 출처 문장", () => {
  const urls: string[] = [];
  let places: object[] = [];

  beforeEach(() => {
    localStorage.clear();
    __resetGeolocationForTest();
    __resetManualLocationForTest();
    urls.length = 0;
    window.history.replaceState(null, "", "/");
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: () => {} } });
    vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      const body = url.includes("/api/places?") ? { provider: "kakao-local", query: "q", places } : {};
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  async function search(locale: "ko" | "en", q: string) {
    render(
      <NextIntlClientProvider locale={locale} messages={locale === "ko" ? ko : en}>
        <PlaceSearch isMockMode={false} />
      </NextIntlClientProvider>,
    );
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: q } });
    fireEvent.submit(input.closest("form")!);
  }

  it("en: 요청에 seoulNames=1을 싣고, 사전 이름이 있으면 장소 결과 끝에 한 줄", async () => {
    places = [plain, dict];
    await search("en", "seoul city hall");
    const line = await screen.findByText(en.place.seoulNamesSource);
    expect(line.tagName).toBe("P");
    expect(line.closest("[aria-live]")).toBeNull();
    expect(urls.find((u) => u.includes("/api/places?"))).toContain("&seoulNames=1");
    // 결과 목록 다음 자리(목록 안이 아니다).
    const list = screen.getAllByRole("list").at(-1)!;
    expect(list.contains(line)).toBe(false);
    expect(list.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("en: 사전 이름이 없으면 그리지 않는다", async () => {
    places = [plain];
    await search("en", "deoksugung");
    await screen.findByText(/Deoksugung Palace/);
    expect(screen.queryByText(en.place.seoulNamesSource)).toBeNull();
  });

  it("ko: 요청에 표시를 싣지 않는다", async () => {
    places = [plain];
    await search("ko", "덕수궁");
    await screen.findByText(/덕수궁/);
    expect(urls.find((u) => u.includes("/api/places?"))).not.toContain("seoulNames");
    expect(screen.queryByText(ko.place.seoulNamesSource)).toBeNull();
  });
});
