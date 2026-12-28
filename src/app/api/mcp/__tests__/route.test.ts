import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { ENDPOINT_CATALOG } from "../../../../../packages/mcp/src/endpoint-catalog-shared";

const walkGet = vi.hoisted(() => vi.fn());
vi.mock("@/app/api/route/walk/route", () => ({ GET: walkGet }));

import { POST } from "../route";
import { REST_HANDLERS } from "../rest-handlers";

const mcpSpecs = ENDPOINT_CATALOG.filter((e) => e.mcp);

/** Claude 같은 2025년판 클라이언트의 요청 하나(세션 없음). 응답은 SSE 한 덩어리다. */
async function rpc(method: string, params: unknown = {}, headers: Record<string, string> = {}) {
  const res = await POST(
    new NextRequest("https://gildongmu.test/api/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const text = await res.text();
  const data = text.split("\n").find((l) => l.startsWith("data: "));
  return { status: res.status, body: JSON.parse(data ? data.slice(6) : text) };
}

const callWalk = (args: Record<string, string> = {}, headers?: Record<string, string>) =>
  rpc(
    "tools/call",
    { name: "route_walk", arguments: { origin: "37.5,127.0", dest: "37.51,127.01", ...args } },
    headers,
  );

beforeEach(() => {
  walkGet.mockReset();
  walkGet.mockImplementation(async () => NextResponse.json({ result: { summary: "ok" } }));
});

describe("원격 MCP /api/mcp", () => {
  it("로컬 MCP와 같은 27개 도구를 같은 이름·설명·입력으로 싣는다", async () => {
    const { status, body } = await rpc("tools/list");
    expect(status).toBe(200);
    const tools = body.result.tools as {
      name: string;
      description: string;
      annotations: unknown;
      inputSchema: { properties: Record<string, { type: string; description: string }>; required?: string[] };
    }[];
    expect(tools).toHaveLength(27);
    for (const spec of mcpSpecs) {
      const tool = tools.find((t) => t.name === spec.name.replaceAll("-", "_"));
      expect(tool, spec.name).toBeDefined();
      expect(tool!.description).toBe(spec.description);
      expect(tool!.annotations).toEqual({ readOnlyHint: true });
      expect(
        Object.entries(tool!.inputSchema.properties).map(([key, p]) => [key, p.type, p.description]),
      ).toEqual(spec.params.map((p) => [p.key, p.type, p.description]));
      expect(tool!.inputSchema.required ?? []).toEqual(spec.params.filter((p) => p.required).map((p) => p.key));
    }
  });

  it("카탈로그의 MCP 도구마다 REST 처리 함수가 있고 남는 함수가 없다", () => {
    expect(Object.keys(REST_HANDLERS).sort()).toEqual(mcpSpecs.map((e) => e.path).sort());
  });

  it("인자와 카탈로그 기본값을 쿼리로 넘기고 본문을 그대로 돌려준다", async () => {
    // 도구 입력에 없는 쿼리(lines)는 REST에 닿지 않는다.
    const { body } = await callWalk({ lines: "2" });
    const req = walkGet.mock.calls[0]![0] as NextRequest;
    expect(req.nextUrl.pathname).toBe("/api/route/walk");
    expect(Object.fromEntries(req.nextUrl.searchParams)).toEqual({
      origin: "37.5,127.0",
      dest: "37.51,127.01",
      variant: "shortest",
      wording: "2",
    });
    expect(body.result.content).toEqual([{ type: "text", text: '{"result":{"summary":"ok"}}' }]);
    expect(body.result.isError).toBeUndefined();
  });

  it("IP 제한이 호출한 쪽 IP로 세어지게 IP 헤더만 넘긴다", async () => {
    await callWalk({}, { "x-forwarded-for": "203.0.113.7", "x-real-ip": "203.0.113.7", cookie: "a=b", authorization: "Bearer x" });
    const { headers } = walkGet.mock.calls[0]![0] as NextRequest;
    expect(Object.fromEntries(headers)).toEqual({ "x-forwarded-for": "203.0.113.7", "x-real-ip": "203.0.113.7" });
  });

  it("REST 오류는 상태 코드와 함께 도구 오류로 싣는다", async () => {
    walkGet.mockImplementation(async () => NextResponse.json({ error: "요청이 너무 많습니다." }, { status: 429 }));
    const { body } = await callWalk();
    expect(body.result.isError).toBe(true);
    expect(body.result.content[0].text).toBe('오류 (HTTP 429): {"error":"요청이 너무 많습니다."}');
  });

  it("한국 밖 좌표는 오류가 아니라 안내 문장이다", async () => {
    const { body } = await rpc("tools/call", { name: "where_am_i", arguments: { lat: 35.68, lng: 139.76 } });
    expect(body.result.isError).toBeUndefined();
    expect(body.result.content[0].text).toContain("서비스 지역(대한민국) 밖 좌표입니다");
  });

  // Next는 라우트 함수가 끝날 때까지 쌓인 캐시 쓰기만 기다린다. 스트림을 먼저 돌려주면 ODsay 결과가 캐시에 남지 않아 다시 과금된다.
  it("도구 실행이 끝난 뒤에 응답을 돌려준다", async () => {
    let finished = false;
    walkGet.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 30));
      finished = true;
      return NextResponse.json({ result: null });
    });
    await POST(
      new NextRequest("https://gildongmu.test/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "route_walk", arguments: { origin: "37.5,127.0", dest: "37.51,127.01" } },
        }),
      }),
    );
    expect(finished).toBe(true);
  });

  // 묶음 안의 취소 통지는 앞 요청의 응답을 없애 스트림이 닫히지 않는다. 한 요청으로 도구 100개를 부르는 길이기도 하다.
  it("여러 요청을 배열로 묶은 본문은 도구를 부르지 않고 거절한다", async () => {
    const res = await POST(
      new NextRequest("https://gildongmu.test/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify([
          {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "route_walk", arguments: { origin: "37.5,127.0", dest: "37.51,127.01" } },
          },
          { jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } },
        ]),
      }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe(-32600);
    expect(walkGet).not.toHaveBeenCalled();
  });
});
