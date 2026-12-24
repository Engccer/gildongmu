import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 실제 `unstable_cache`처럼 성공만 키별로 기억하는 대역 — 적중이 상한 칸을 쓰지 않는지 보려면 통과 대역으로는 부족하다.
const store = new Map<string, unknown>();
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, keys: string[]) => async () => {
    const key = JSON.stringify(keys);
    if (!store.has(key)) store.set(key, await fn());
    return store.get(key);
  },
}));

const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify({ result: 1 })));
const q = (n: number) => new URLSearchParams({ SX: String(n) });

describe("fetchOdsayJson 하루 상한", () => {
  let mod: typeof import("../odsay-fetch");
  let cap: number;

  beforeEach(async () => {
    vi.resetModules();
    store.clear();
    fetchMock.mockClear();
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers({ now: new Date("2026-12-25T10:00:00+09:00") });
    mod = await import("../odsay-fetch");
    cap = (await import("../../rate-limit")).ODSAY_DAILY_CAP;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const cached = (n: number) => mod.fetchOdsayJson("searchPubTransPathT", q(n), { revalidate: 3600 });

  it("상한까지만 부르고, 그 뒤에는 호출 없이 OdsayDailyCapError", async () => {
    for (let i = 0; i < cap; i++) await cached(i);
    await expect(cached(cap)).rejects.toBeInstanceOf(mod.OdsayDailyCapError);
    expect(fetchMock).toHaveBeenCalledTimes(cap);
  });

  it("캐시 적중은 칸을 쓰지 않고, 상한 뒤에도 받는다", async () => {
    for (let i = 0; i < cap + 5; i++) await cached(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (let i = 1; i < cap; i++) await cached(i);
    await expect(cached(cap)).rejects.toBeInstanceOf(mod.OdsayDailyCapError);
    await expect(cached(0)).resolves.toEqual({ result: 1 });
  });

  it("캐시 없는 호출(급행 정차역)도 같은 상한을 쓴다", async () => {
    for (let i = 0; i < cap; i++) await cached(i);
    await expect(
      mod.fetchOdsayJson("searchPubTransPathT", q(0), { revalidate: false, timeoutMs: 1000 }),
    ).rejects.toBeInstanceOf(mod.OdsayDailyCapError);
    expect(fetchMock).toHaveBeenCalledTimes(cap);
  });

  it("한국 자정이 지나면 다시 부른다", async () => {
    for (let i = 0; i < cap; i++) await cached(i);
    vi.setSystemTime(new Date("2026-12-25T23:59:59+09:00"));
    await expect(cached(cap)).rejects.toBeInstanceOf(mod.OdsayDailyCapError);
    vi.setSystemTime(new Date("2026-12-26T00:00:00+09:00"));
    await expect(cached(cap)).resolves.toEqual({ result: 1 });
  });
});
