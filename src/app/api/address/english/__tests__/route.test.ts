import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/rate-limit", async (orig) => ({
  ...(await orig<typeof import("@/lib/rate-limit")>()),
  checkEnglishAddressRateLimit: vi.fn(() => true),
}));
vi.mock("@/lib/env", async (orig) => ({
  ...(await orig<typeof import("@/lib/env")>()),
  hasJusoKey: vi.fn(() => true),
  hasNcpMapsKeys: vi.fn(() => false),
}));

import { GET } from "../route";
import { hasJusoKey } from "@/lib/env";
import { checkEnglishAddressRateLimit } from "@/lib/rate-limit";

/** 변환 함수는 실물이고 바깥 fetch만 가짜다(한 줄의 실패가 나머지를 막지 않는지까지 본다). */
const upstream = vi.fn<(url: URL) => Promise<Response>>();

const juso = (engAddr: string | null) =>
  new Response(
    JSON.stringify({ results: { common: { errorCode: "0" }, juso: engAddr === null ? [] : [{ engAddr }] } }),
  );

const get = (addresses: string[]) => {
  const url = new URL("http://x/api/address/english");
  for (const a of addresses) url.searchParams.append("address", a);
  return GET(new NextRequest(url));
};

describe("GET /api/address/english", () => {
  beforeEach(() => {
    upstream.mockReset();
    upstream.mockImplementation(async (url) => juso(`EN ${url.searchParams.get("keyword")}`));
    vi.stubGlobal("fetch", upstream);
    vi.mocked(checkEnglishAddressRateLimit).mockReturnValue(true);
    vi.mocked(hasJusoKey).mockReturnValue(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("보낸 순서대로 영문 주소를 돌려주고, 주소마다 한 번씩만 부른다", async () => {
    const res = await get(["가로 1", "나로 2", "다로 3"]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ englishAddresses: ["EN 가로 1", "EN 나로 2", "EN 다로 3"] });
    expect(upstream).toHaveBeenCalledTimes(3);
  });

  it("없음·HTTP 실패·네트워크 예외인 줄만 null이고 나머지는 온다", async () => {
    upstream.mockImplementation(async (url) => {
      const keyword = url.searchParams.get("keyword");
      if (keyword === "없음") return juso(null);
      if (keyword === "실패") return new Response("", { status: 500 });
      if (keyword === "예외") throw new Error("ECONNRESET");
      return juso("EN");
    });
    const res = await get(["가로 1", "없음", "실패", "예외", "나로 2"]);
    expect(await res.json()).toEqual({ englishAddresses: ["EN", null, null, null, "EN"] });
  });

  it("주소가 없거나 열 개를 넘거나 비었거나 너무 길면 400이고 바깥을 부르지 않는다", async () => {
    for (const bad of [[], Array.from({ length: 11 }, (_, i) => `가로 ${i}`), ["가로 1", " "], ["가".repeat(101)]]) {
      expect((await get(bad)).status).toBe(400);
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it("호출 제한에 걸리면 429이고 바깥을 부르지 않는다", async () => {
    vi.mocked(checkEnglishAddressRateLimit).mockReturnValue(false);
    expect((await get(["가로 1"])).status).toBe(429);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("변환 키가 하나도 없으면 모두 null이다", async () => {
    vi.mocked(hasJusoKey).mockReturnValue(false);
    expect(await (await get(["가로 1", "나로 2"])).json()).toEqual({ englishAddresses: [null, null] });
    expect(upstream).not.toHaveBeenCalled();
  });
});
