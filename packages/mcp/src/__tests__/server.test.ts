import { describe, it, expect } from "vitest";
import { ENDPOINT_CATALOG } from "../endpoint-catalog-shared.js";
import { toolResult, toolUrl } from "../tool-contract.js";

describe("MCP 도구 카탈로그 필터·이름 규칙", () => {
  const mcpTools = ENDPOINT_CATALOG.filter((e) => e.mcp);

  it("mcp:true 항목이 27개(web-search 1건만 제외)", () => {
    expect(ENDPOINT_CATALOG.length).toBe(28);
    expect(mcpTools.length).toBe(27);
    expect(ENDPOINT_CATALOG.filter((e) => !e.mcp).map((e) => e.name)).toEqual(["web-search"]);
  });

  it("모든 도구명이 하이픈 없는 스네이크케이스로 변환된다", () => {
    for (const spec of mcpTools) {
      const toolName = spec.name.replaceAll("-", "_");
      expect(toolName).not.toContain("-");
      expect(toolName).toMatch(/^[a-z][a-z0-9_]*$/);
    }
  });

  it("변환된 도구명에 중복이 없다", () => {
    const names = mcpTools.map((spec) => spec.name.replaceAll("-", "_"));
    expect(new Set(names).size).toBe(names.length);
  });

  /**
   * 도구 입력 스키마는 카탈로그 params에서 자동 생성되므로, 여기 없는 도구는 에이전트가
   * 영어를 요청할 방법 자체가 없다. 이 단언은 **그 목록의 고정**만 본다 — 서버 라우트가
   * lang을 새로 받는데 카탈로그가 안 따라가는 드리프트는 카탈로그 자기 자신을 봐서는
   * 알 수 없으므로 `packages/cli`의 `catalog-lang-drift.test.ts`(라우트 소스 스캔)가 맡는다.
   */
  it("lang 입력을 노출하는 도구 목록이 고정돼 있다", () => {
    const withLang = ENDPOINT_CATALOG.filter((e) => e.params.some((p) => p.key === "lang"))
      .map((e) => e.name)
      .sort();
    expect(withLang).toEqual([
      "nearby-bus",
      "nearby-events",
      "nearby-overview",
      "nearby-subway",
      "places-search",
      "route-car",
      "route-transit",
      "route-walk",
      "station-meta",
      "station-metro-facilities",
      "station-timetable",
      "subway-arrival",
    ]);
  });

  it("lang은 어디서도 필수가 아니다(누락=ko는 서버 계약, 에이전트에 강요하지 않는다)", () => {
    for (const spec of ENDPOINT_CATALOG) {
      const lang = spec.params.find((p) => p.key === "lang");
      if (lang) expect(lang.required).toBe(false);
    }
  });
});

describe("route_walk 소비자 쪽 기본값(E42 — 앱 화면 첫 줄)", () => {
  const walk = ENDPOINT_CATALOG.find((e) => e.name === "route-walk")!;

  it("ko는 최단, 계단 회피 요청·en·명시 variant는 건드리지 않는다", () => {
    expect(walk.implicitQuery?.({ origin: "a", dest: "b" })).toEqual({ variant: "shortest", wording: "2" });
    expect(walk.implicitQuery?.({ accessible: "false" })).toEqual({ variant: "shortest", wording: "2" });
    expect(walk.implicitQuery?.({ accessible: "true" })).toEqual({ wording: "2" });
    expect(walk.implicitQuery?.({ lang: "en" })).toEqual({ wording: "2" });
    expect(walk.implicitQuery?.({ variant: "shortest", lang: "en" })).toEqual({ wording: "2" });
  });

  it("다른 도구엔 기본값이 없다(서버 기본 그대로)", () => {
    expect(ENDPOINT_CATALOG.filter((e) => e.implicitQuery).map((e) => e.name)).toEqual(["route-walk", "nearby-overview"]);
  });

  it("호출자 인자 뒤에 기본값을 합쳐 URL을 만들고 빈 인자는 싣지 않는다", () => {
    const url = toolUrl(walk, { origin: "37.5,127.0", dest: "37.6,127.1", via: undefined }, "https://example.test");
    expect(url.pathname).toBe("/api/route/walk");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      origin: "37.5,127.0",
      dest: "37.6,127.1",
      variant: "shortest",
      wording: "2",
    });
  });
});

describe("REST 응답을 도구 결과로 옮기기", () => {
  const text = async (body: unknown, status = 200) => toolResult(Response.json(body, { status }));

  it("본문은 그대로, 지역 마커 둘은 안내 문장, 오류는 상태 코드와 함께 싣는다", async () => {
    expect(await text({ air: null })).toEqual({ content: [{ type: "text", text: '{"air":null}' }] });
    expect((await text({ outOfCoverage: true })).content[0]!.text).toContain("서비스 지역(대한민국) 밖 좌표입니다");
    expect((await text({ unavailableHere: "seoulOnly" })).content[0]!.text).toBe("서울 지역에서만 제공됩니다.");
    expect((await text({ unavailableHere: "noBusData" })).content[0]!.text).toBe("이 지역은 정류소 정보가 제공되지 않습니다.");
    expect((await text({ unavailableHere: "새사유" })).content[0]!.text).toBe('{"unavailableHere":"새사유"}');
    expect(await text({ error: "x" }, 502)).toEqual({
      content: [{ type: "text", text: '오류 (HTTP 502): {"error":"x"}' }],
      isError: true,
    });
  });
});
