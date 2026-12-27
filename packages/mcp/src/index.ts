/**
 * gildongmu-mcp — Claude Code/Cursor/Codex 등이 spawn하는 stdio MCP 서버.
 *
 * ENDPOINT_CATALOG(cli와 byte-mirror, catalog-drift.test.ts가 강제)에서 mcp:true인
 * 항목만 도구로 자동 노출한다. 도구 handler는 프로덕션 REST(GILDONGMU_API_URL)를
 * 그대로 호출·중계 — 자체 비즈니스 로직 없음(단일 정본은 REST 라우트).
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ENDPOINT_CATALOG } from "./endpoint-catalog-shared.js";
import { TOOL_ANNOTATIONS, toolInputShape, toolName, toolResult, toolUrl } from "./tool-contract.js";

const API_URL = process.env.GILDONGMU_API_URL ?? "https://gildongmu.dodoplanet.space";

// ⚠ package.json version과 동조 필수(version-drift.test.ts가 강제). 릴리스 때 함께 올린다.
const server = new McpServer({ name: "gildongmu", version: "0.13.0" });

for (const spec of ENDPOINT_CATALOG.filter((e) => e.mcp)) {
  server.registerTool(
    toolName(spec),
    { description: spec.description, inputSchema: toolInputShape(spec), annotations: TOOL_ANNOTATIONS },
    async (args: Record<string, unknown>) => toolResult(await fetch(toolUrl(spec, args, API_URL))),
  );
}

const transport = new StdioServerTransport();
await server.connect(transport);
