import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VergiliusLoopOptions } from "@/lib/vergilius/loop";
import { VergiliusModelError, type VergiliusStreamEvent } from "@/lib/vergilius/types";
import { askFixture } from "@/lib/vergilius/__tests__/fixtures";

const gates = vi.hoisted(() => ({ openai: true, gemini: true, anthropic: true, perplexity: true, ip: true, daily: true }));
const spies = vi.hoisted(() => ({
  createOpenAiSession: vi.fn((..._args: unknown[]) => ({ round: vi.fn(), pushToolResults: vi.fn() })),
  createGoogleSession: vi.fn((..._args: unknown[]) => ({ round: vi.fn(), pushToolResults: vi.fn() })),
  createClaudeSession: vi.fn((..._args: unknown[]) => ({ round: vi.fn(), pushToolResults: vi.fn() })),
  createAnthropicClient: vi.fn((..._args: unknown[]) => ({ messages: {} })),
  runVergiliusLoop: vi.fn(),
  reserveDaily: vi.fn(),
}));

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    env: { ...actual.env, GILDONGMU_OPENAI_API_KEY: "sk-test", ANTHROPIC_API_KEY: "sk-ant-test" },
    hasOpenAiKey: () => gates.openai,
    hasGeminiKey: () => gates.gemini,
    hasAnthropicKey: () => gates.anthropic,
    hasPerplexityKey: () => gates.perplexity,
  };
});
vi.mock("@/lib/gemini/client", () => ({ getGeminiClient: () => (gates.gemini ? { models: {} } : null), GEMINI_MODEL: "m" }));
vi.mock("@/lib/rate-limit", () => ({
  checkVergiliusRateLimit: () => gates.ip,
  reserveVergiliusDaily: (now: number) => {
    spies.reserveDaily(now);
    return gates.daily;
  },
  clientIpFromHeaders: () => "1.2.3.4",
}));
// connection()은 요청 범위 밖(테스트)에서 던진다. 동적 렌더 표시일 뿐이라 빈 함수로 둔다.
vi.mock("next/server", () => ({ connection: async () => {} }));
// 실행부는 이 파일의 판정 대상이 아니다(무거운 provider 그래프를 끌어오지 않는다).
vi.mock("@/lib/chat/router", () => ({ executeFunction: vi.fn() }));
vi.mock("@/lib/vergilius/openai", () => ({ createOpenAiSession: spies.createOpenAiSession }));
vi.mock("@/lib/vergilius/google", () => ({ createGoogleSession: spies.createGoogleSession }));
vi.mock("@/lib/vergilius/claude", () => ({
  createClaudeSession: spies.createClaudeSession,
  createAnthropicClient: spies.createAnthropicClient,
}));
vi.mock("@/lib/vergilius/loop", () => ({ runVergiliusLoop: spies.runVergiliusLoop }));

import { POST } from "../ask/route";
import { GET } from "../providers/route";
import {
  VERGILIUS_REQUEST_TIMEOUT_MS,
  vergiliusRequestSignal,
} from "@/lib/vergilius/providers";

function ask(body: unknown, signal?: AbortSignal): Promise<Response> {
  return POST(
    new Request("http://x/api/vergilius/ask", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      signal,
    }),
  );
}

async function readNdjson(res: Response): Promise<VergiliusStreamEvent[]> {
  const text = await res.text();
  return text.trim().split("\n").map((l) => JSON.parse(l) as VergiliusStreamEvent);
}

beforeEach(() => {
  Object.assign(gates, { openai: true, gemini: true, anthropic: true, perplexity: true, ip: true, daily: true });
  vi.clearAllMocks();
  spies.runVergiliusLoop.mockImplementation(async (opts: VergiliusLoopOptions) => {
    opts.emit({ type: "text", delta: "왼쪽 12미터에 가나카페가 있습니다.", final: true });
    return { text: "왼쪽 12미터에 가나카페가 있습니다.", renders: [], proposal: null, action: null, searchPlaces: [], webSearch: false };
  });
});

describe("GET /api/vergilius/providers", () => {
  it("키 있는 회사가 목록에 선다: OpenAI Terra, OpenAI Luna, Google(E86 판정 2026-11-14로 연다), Claude Opus, Claude Sonnet, Claude Haiku 순", async () => {
    const res = await GET();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      providers: ["openai", "openai-luna", "google", "claude-opus", "claude-sonnet", "claude-haiku"],
    });
  });

  it("키 없는 회사는 목록에 없다: OpenAI 둘과 Claude 셋은 각자 한 키로 함께 빠진다", async () => {
    gates.anthropic = false;
    expect(await (await GET()).json()).toEqual({ providers: ["openai", "openai-luna", "google"] });
    gates.openai = false;
    expect(await (await GET()).json()).toEqual({ providers: ["google"] });
    gates.gemini = false;
    expect(await (await GET()).json()).toEqual({ providers: [] });
    gates.anthropic = true;
    expect(await (await GET()).json()).toEqual({ providers: ["claude-opus", "claude-sonnet", "claude-haiku"] });
  });
});

describe("POST /api/vergilius/ask", () => {
  it("NDJSON no-store 스트림: text 뒤에 done이 온다", async () => {
    const res = await ask(askFixture());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("ndjson");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await readNdjson(res)).toEqual([
      { type: "text", delta: "왼쪽 12미터에 가나카페가 있습니다.", final: true },
      { type: "done", text: "왼쪽 12미터에 가나카페가 있습니다.", renders: [], proposal: null },
    ]);
  });

  it("실행 컨텍스트: userLocation은 요청 좌표, routeStart 켬, 장소 앵커·여정 없음", async () => {
    const req = askFixture();
    await (await ask(req)).text();
    const opts = spies.runVergiliusLoop.mock.calls[0][0] as VergiliusLoopOptions;
    expect(opts.ctx).toEqual({
      userLocation: req.location,
      routeStart: { manualOrigin: false },
      locale: "ko",
      dataLocale: "ko",
    });
    expect([...opts.proposableIds].sort()).toEqual(["k101", "k102", "k103", "k200"]);
    expect(opts.allowedTools.has("propose_guide")).toBe(false);
    expect(opts.allowedTools.has("plan_journey")).toBe(false);
  });

  it("모델에게 가는 글에 요청 좌표가 없다(회사 어댑터가 받는 지침과 재료)", async () => {
    const req = askFixture();
    await (await ask(req)).text();
    const sent = spies.createOpenAiSession.mock.calls[0][0] as { instruction: string; material: string };
    const prompt = `${sent.instruction}\n${sent.material}`;
    for (const v of [req.location.lat, req.location.lng, ...req.places.flatMap((p) => [p.lat, p.lng])]) {
      expect(prompt).not.toContain(String(v));
    }
    expect(prompt).toContain("k101 | 가나카페");
  });

  it("OpenAI를 고르면 그 모델의 OpenAI 세션을 만든다(Terra·Luna, 키는 서버 env)", async () => {
    for (const provider of ["openai", "openai-luna"] as const) {
      vi.clearAllMocks();
      await (await ask(askFixture({ provider }))).text();
      expect(spies.createOpenAiSession).toHaveBeenCalledTimes(1);
      expect(spies.createOpenAiSession.mock.calls[0][0]).toMatchObject({ provider });
      expect(spies.createGoogleSession).not.toHaveBeenCalled();
      expect(spies.createClaudeSession).not.toHaveBeenCalled();
    }
  });

  it("Google을 고르면 Google 세션을 만든다", async () => {
    await (await ask(askFixture({ provider: "google" }))).text();
    expect(spies.createGoogleSession).toHaveBeenCalledTimes(1);
    expect(spies.createOpenAiSession).not.toHaveBeenCalled();
  });

  it("Claude를 고르면 그 모델의 Claude 세션을 만든다(Opus·Sonnet·Haiku, 키는 서버 env)", async () => {
    for (const provider of ["claude-opus", "claude-sonnet", "claude-haiku"] as const) {
      vi.clearAllMocks();
      await (await ask(askFixture({ provider }))).text();
      expect(spies.createClaudeSession).toHaveBeenCalledTimes(1);
      expect(spies.createClaudeSession.mock.calls[0][0]).toMatchObject({ provider });
      expect(spies.createAnthropicClient).toHaveBeenCalledWith("sk-ant-test");
      expect(spies.createOpenAiSession).not.toHaveBeenCalled();
      expect(spies.createGoogleSession).not.toHaveBeenCalled();
    }
  });

  it("키 없는 회사: Claude를 골랐는데 Anthropic 키가 없으면 502이고 세션도 하루 상한도 쓰지 않는다", async () => {
    gates.anthropic = false;
    for (const provider of ["claude-opus", "claude-sonnet", "claude-haiku"] as const) {
      const res = await ask(askFixture({ provider }));
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: "provider_unavailable" });
    }
    expect(spies.createClaudeSession).not.toHaveBeenCalled();
    expect(spies.reserveDaily).not.toHaveBeenCalled();
  });

  it("모르는 provider는 400이다(회사 이름만인 claude는 선택지가 아니다)", async () => {
    const res = await ask({ ...askFixture(), provider: "claude" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_request", fields: ["provider"] });
  });

  it("키 없는 회사: provider가 google인데 Gemini 키가 없으면 502이고 어느 세션도 만들지 않는다", async () => {
    gates.gemini = false;
    const res = await ask(askFixture({ provider: "google" }));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "provider_unavailable" });
    expect(spies.createGoogleSession).not.toHaveBeenCalled();
    expect(spies.createOpenAiSession).not.toHaveBeenCalled();
    expect(spies.reserveDaily).not.toHaveBeenCalled();
  });

  it("요청 전체 시한: 세션이 받는 신호는 요청 취소와 25초 시한을 합친 것이다", async () => {
    expect(VERGILIUS_REQUEST_TIMEOUT_MS).toBe(25_000);
    const controller = new AbortController();
    await (await ask(askFixture(), controller.signal)).text();
    const sent = spies.createOpenAiSession.mock.calls[0][0] as { signal: AbortSignal };
    expect(sent.signal.aborted).toBe(false);
    controller.abort();
    expect(sent.signal.aborted).toBe(true);
    // 시한 쪽: 요청이 살아 있어도 시간이 지나면 닫힌다.
    const timed = vergiliusRequestSignal(new AbortController().signal, 5);
    await new Promise((r) => setTimeout(r, 40));
    expect(timed.aborted).toBe(true);
    expect((timed.reason as Error).name).toBe("TimeoutError");
  });

  it("실행 금지 재료: 목록의 가게 이름이 루프에 간다(경로 도구의 도착지 대조용)", async () => {
    await (await ask(askFixture())).text();
    const opts = spies.runVergiliusLoop.mock.calls[0][0] as VergiliusLoopOptions;
    expect([...opts.listedPlaceNames].sort()).toEqual(askFixture().places.map((p) => p.name).sort());
  });

  it("검증 실패는 400이고 틀린 필드 이름만 돌려준다", async () => {
    const res = await ask({ ...askFixture(), question: "가".repeat(501) });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_request", fields: ["question"] });
    expect((await ask("{깨진")).status).toBe(400);
    expect(spies.runVergiliusLoop).not.toHaveBeenCalled();
    expect(spies.reserveDaily).not.toHaveBeenCalled();
  });

  it("IP 상한: 429, 본문을 읽기 전에 거절한다", async () => {
    gates.ip = false;
    const res = await ask(askFixture());
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    expect(spies.runVergiliusLoop).not.toHaveBeenCalled();
  });

  it("한국 밖 좌표: 200 커버리지 마커, 모델을 부르지 않고 하루 상한도 쓰지 않는다(키 게이트보다 앞)", async () => {
    gates.openai = false;
    const res = await ask(askFixture({ location: { lat: 35.6812, lng: 139.7671 } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ outOfCoverage: true });
    expect(spies.createOpenAiSession).not.toHaveBeenCalled();
    expect(spies.reserveDaily).not.toHaveBeenCalled();
  });

  it("키 게이트: 그 회사 키가 없으면 502, 하루 상한을 쓰지 않는다", async () => {
    gates.openai = false;
    for (const provider of ["openai", "openai-luna"] as const) {
      const res = await ask(askFixture({ provider }));
      expect(res.status).toBe(502);
      expect(await res.json()).toEqual({ error: "provider_unavailable" });
    }
    expect(spies.createOpenAiSession).not.toHaveBeenCalled();
    expect(spies.reserveDaily).not.toHaveBeenCalled();
  });

  it("하루 상한: 503, 모델을 부르지 않는다", async () => {
    gates.daily = false;
    const res = await ask(askFixture());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "daily_budget_exhausted" });
    expect(spies.createOpenAiSession).not.toHaveBeenCalled();
  });

  it("제안이 통과한 답은 done.text가 빈 문자열이다", async () => {
    spies.runVergiliusLoop.mockResolvedValueOnce({ text: "", renders: [], proposal: { placeId: "k101" }, action: null, searchPlaces: [], webSearch: false });
    expect(await readNdjson(await ask(askFixture()))).toEqual([
      { type: "done", text: "", renders: [], proposal: { placeId: "k101" } },
    ]);
  });

  it("3-state: 글도 제안도 없으면 done이 아니라 error(empty_answer), 루프가 던지면 error(vergilius_failed)", async () => {
    spies.runVergiliusLoop.mockResolvedValueOnce({ text: "  ", renders: [], proposal: null, action: null, searchPlaces: [], webSearch: false });
    expect(await readNdjson(await ask(askFixture()))).toEqual([{ type: "error", code: "empty_answer" }]);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    spies.runVergiliusLoop.mockRejectedValueOnce(new Error("openai responses 500"));
    expect(await readNdjson(await ask(askFixture()))).toEqual([{ type: "error", code: "vergilius_failed" }]);
    errorSpy.mockRestore();
  });

  it("오류 로그에는 종류와 상태 코드만 남는다(메시지 본문은 쓰지 않는다)", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    spies.runVergiliusLoop.mockRejectedValueOnce(new VergiliusModelError("openai responses", 429));
    await (await ask(askFixture())).text();
    spies.runVergiliusLoop.mockRejectedValueOnce(
      Object.assign(new Error("지금 내 앞에 어떤 식당이 있어? 가나카페 37.5704"), { status: 400 }),
    );
    await (await ask(askFixture())).text();
    const logged = errorSpy.mock.calls.map((c) => c.join(" "));
    expect(logged).toEqual(["[vergilius] 답변 루프 오류: openai responses 429", "[vergilius] 답변 루프 오류: Error 400"]);
    errorSpy.mockRestore();
  });

  it("요청이 거둬졌으면 오류 로그도 error 이벤트도 내지 않고 조용히 닫는다", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const controller = new AbortController();
    spies.runVergiliusLoop.mockImplementationOnce(async () => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    });
    const res = await ask(askFixture(), controller.signal);
    expect(await res.text()).toBe("");
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("A44: 줄 구분 문자는 이스케이프되어 한 줄로 나간다", async () => {
    const breaker = String.fromCharCode(0x2028);
    spies.runVergiliusLoop.mockResolvedValueOnce({ text: `가${breaker}나`, renders: [], proposal: null, action: null, searchPlaces: [], webSearch: false });
    const raw = await (await ask(askFixture())).text();
    expect(raw.includes(breaker)).toBe(false);
    expect(raw.trim().split("\n")).toHaveLength(1);
    expect((JSON.parse(raw) as { text: string }).text).toBe(`가${breaker}나`);
  });

  describe("실험판 능력(spec 2026-12-09 A7)", () => {
    it("능력 없는 요청(정식판)의 done 줄은 키가 넷 그대로이고 지침·도구도 종전 그대로다", async () => {
      const res = await ask(askFixture());
      const raw = (await res.text()).trim().split("\n");
      expect(Object.keys(JSON.parse(raw[raw.length - 1]))).toEqual(["type", "text", "renders", "proposal"]);
      const opts = spies.createOpenAiSession.mock.calls[0][0] as { tools: { name: string }[] };
      expect(opts.tools.map((t: { name: string }) => t.name)).not.toContain("act_on_place");
      expect(opts.tools.map((t: { name: string }) => t.name)).not.toContain("search_web");
      expect(spies.runVergiliusLoop.mock.calls[0][0].actionCandidates).toBeNull();
    });

    it("place-actions: done에 답에 나온 장소와 action이 붙는다(앱이 쥔 곳이 앞)", async () => {
      spies.runVergiliusLoop.mockResolvedValueOnce({
        text: "왼쪽에 가나카페, 80미터에 종각약국이 있습니다.", renders: [], proposal: null, action: null, webSearch: false,
        searchPlaces: [{ id: "kakao-1", name: "종각약국", lat: 37.57, lng: 126.98, phone: "02-000-0000", address: "도로명 1" }],
      });
      const events = await readNdjson(await ask(askFixture({ capabilities: ["place-actions"] })));
      expect(events.at(-1)).toEqual({
        type: "done", text: "왼쪽에 가나카페, 80미터에 종각약국이 있습니다.", renders: [], proposal: null,
        places: [
          { id: "k101", name: "가나카페", lat: 37.570533, lng: 126.983288, category: "카페" },
          { id: "kakao-1", name: "종각약국", lat: 37.57, lng: 126.98, phone: "02-000-0000", address: "도로명 1" },
        ],
        action: null,
      });
      expect(spies.runVergiliusLoop.mock.calls[0][0].actionCandidates.map((c: { id: string }) => c.id)).toEqual(["k101", "k102", "k103"]);
    });

    it("통과한 action은 text 없이 done에 실린다(empty_answer가 아니다)", async () => {
      spies.runVergiliusLoop.mockResolvedValueOnce({
        text: "", renders: [], proposal: null, action: { placeId: "k101", action: "call" }, searchPlaces: [], webSearch: false,
      });
      expect(await readNdjson(await ask(askFixture({ capabilities: ["place-actions", "web-search"] })))).toEqual([
        { type: "done", text: "", renders: [], proposal: null, places: [], action: { placeId: "k101", action: "call" }, webSearch: false },
      ]);
    });

    it("web-search: webSearch 꼬리 표시가 실리고, 모르는 능력 이름은 버린다(400이 아니다)", async () => {
      spies.runVergiliusLoop.mockResolvedValueOnce({
        text: "오늘 광장에서 행사가 있습니다.", renders: [], proposal: null, action: null, searchPlaces: [], webSearch: true,
      });
      const res = await ask(askFixture({ capabilities: ["web-search", "teleport"] }));
      expect(res.status).toBe(200);
      expect((await readNdjson(res)).at(-1)).toEqual({
        type: "done", text: "오늘 광장에서 행사가 있습니다.", renders: [], proposal: null, webSearch: true,
      });
      const names = (spies.createOpenAiSession.mock.calls[0][0] as { tools: { name: string }[] }).tools.map((t: { name: string }) => t.name);
      expect(names).not.toContain("act_on_place");
      expect(names).toContain("search_web");
    });

    it("web-search: Perplexity 키가 없으면 능력에서 빠져 도구·지침·webSearch가 모두 없다(게이트 패턴)", async () => {
      gates.perplexity = false;
      spies.runVergiliusLoop.mockResolvedValueOnce({
        text: "답입니다.", renders: [], proposal: null, action: null, searchPlaces: [], webSearch: false,
      });
      const res = await ask(askFixture({ capabilities: ["web-search"] }));
      expect((await readNdjson(res)).at(-1)).toEqual({ type: "done", text: "답입니다.", renders: [], proposal: null });
      const opts = spies.createOpenAiSession.mock.calls[0][0] as { tools: { name: string }[]; instruction: string };
      expect(opts.tools.map((t) => t.name)).not.toContain("search_web");
      expect(opts.instruction).not.toContain("search_web");
    });
  });
});
