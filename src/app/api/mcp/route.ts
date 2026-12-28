import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ENDPOINT_CATALOG } from "../../../../packages/mcp/src/endpoint-catalog-shared";
import {
  TOOL_ANNOTATIONS,
  toolInputShape,
  toolName,
  toolResult,
  toolUrl,
} from "../../../../packages/mcp/src/tool-contract";
import mcpPackage from "../../../../packages/mcp/package.json";
import { REST_HANDLERS } from "./rest-handlers";

/**
 * 원격 MCP 서버(Streamable HTTP, 세션 없음, 로그인 없음). 클로드 커스텀 커넥터와 ChatGPT가 이 주소를 쓴다.
 * 도구는 npm `gildongmu-mcp`와 같은 카탈로그·같은 계약(`packages/mcp/src`)에서 만든다.
 *
 * ⚠ REST를 HTTP로 다시 부르지 않고 라우트의 `GET`을 직접 부른다. 다시 부르면 모든 호출이 서버 자신의 IP로 잡혀
 *   60초 10회 제한을 나눠 쓴다. 라우트가 세는 IP는 이 요청의 IP 헤더다.
 */
const IP_HEADERS = ["x-forwarded-for", "x-real-ip"];

function ipHeaders(source: Headers): Headers {
  const headers = new Headers();
  for (const name of IP_HEADERS) {
    const value = source.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

// 구독 스트림은 열린 채 끝나지 않으므로 받지 않는다. 아래 POST가 본문을 끝까지 기다린다.
const handler = createMcpHandler(
  ({ requestInfo }) => {
    const server = new McpServer({ name: "gildongmu", version: mcpPackage.version });
    for (const spec of ENDPOINT_CATALOG.filter((e) => e.mcp)) {
      server.registerTool(
        toolName(spec),
        { description: spec.description, inputSchema: z.object(toolInputShape(spec)), annotations: TOOL_ANNOTATIONS },
        async (args: Record<string, unknown>) =>
          toolResult(
            await REST_HANDLERS[spec.path]!(
              new NextRequest(toolUrl(spec, args, requestInfo!.url), { headers: ipHeaders(requestInfo!.headers) }),
            ),
          ),
      );
    }
    return server;
  },
  { maxSubscriptions: 0 },
);

/**
 * ⚠ SDK는 2025년판 클라이언트에 스트림을 먼저 돌려주고 도구를 그 뒤에 돌린다. Next는 이 함수가 끝날 때까지 쌓인
 *   캐시 쓰기만 기다리므로, 본문을 다 받은 뒤 응답한다(ODsay 결과가 캐시에 남지 않으면 같은 조회에 다시 과금된다).
 */
export async function POST(request: NextRequest): Promise<Response> {
  // 묶음(JSON 배열)은 규격 2025-06-18에서 빠졌다. 받으면 묶음 안의 취소 통지로 본문이 끝나지 않는 응답이 생긴다.
  const parsedBody: unknown = await request.clone().json().catch(() => undefined);
  if (Array.isArray(parsedBody)) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batch requests are not supported" } },
      { status: 400 },
    );
  }
  const response = await handler.fetch(request, { parsedBody });
  const body = await response.text();
  return new Response(body || null, { status: response.status, headers: response.headers });
}
