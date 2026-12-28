/**
 * MCP 도구의 이름·입력·요청 주소·결과 문장. 로컬 stdio 서버(`index.ts`)와 웹의 원격 MCP
 * (`src/app/api/mcp`)가 함께 쓴다. 두 서버의 도구가 갈라지지 않게 하는 한 벌이다.
 *
 * ⚠ 웹 번들러가 `.js` 확장자 import를 풀지 못할 수 있어 형제 모듈은 타입만 가져온다.
 */
import { z } from "zod";
import type { EndpointSpec } from "./endpoint-catalog-shared.js";

export const TOOL_ANNOTATIONS = { readOnlyHint: true };

export function toolName(spec: EndpointSpec): string {
  return spec.name.replaceAll("-", "_");
}

export function toolInputShape(spec: EndpointSpec): Record<string, z.ZodType> {
  const shape: Record<string, z.ZodType> = {};
  for (const p of spec.params) {
    const s = (p.type === "number" ? z.number() : z.string()).describe(p.description);
    shape[p.key] = p.required ? s : s.optional();
  }
  return shape;
}

/** 호출자 인자 뒤에 카탈로그 기본값(`implicitQuery`)을 합친 REST 주소. */
export function toolUrl(spec: EndpointSpec, args: Record<string, unknown>, base: string): URL {
  const url = new URL(spec.path, base);
  for (const [k, v] of Object.entries({ ...args, ...spec.implicitQuery?.(args) })) {
    if (v !== undefined) url.searchParams.set(k, String(v));
  }
  return url;
}

/**
 * 서버 커버리지 마커 감지 — 한국 밖 좌표는 HTTP 200 + `{outOfCoverage:true}` 정상
 * 응답이다(오류 아님). cli `lib/api-client.ts`의 동형 헬퍼를 미러링한다(별도 패키지라
 * 공유 모듈 없음, endpoint-catalog-shared.ts와 같은 byte-mirror 관례).
 */
function isOutOfCoverage(body: unknown): boolean {
  return typeof body === "object" && body !== null &&
    (body as { outOfCoverage?: unknown }).outOfCoverage === true;
}

const OUT_OF_COVERAGE_NOTICE =
  "서비스 지역(대한민국) 밖 좌표입니다. 장소 검색, 역 정보, 길찾기는 계속 사용할 수 있습니다.";

/**
 * 서비스 지역 미제공 마커 — 한국 **안**이지만 그 도메인 데이터가 그 지역에 없다
 * (따릉이·문화행사 = 서울 전용). 0건으로 흡수하면 LLM이 "오늘은 없나 보다"로
 * 요약해 데이터 한계가 지역의 부재로 위장된다. cli 동형 헬퍼 미러.
 */
type UnavailableHereReason = "seoulOnly" | "noBusData";

const UNAVAILABLE_HERE_NOTICES: Record<UnavailableHereReason, string> = {
  seoulOnly: "서울 지역에서만 제공됩니다.",
  noBusData: "이 지역은 정류소 정보가 제공되지 않습니다.",
};

/** 모르는 사유는 null이라 일반 경로로 흘러간다(낡은 미러가 틀린 문장을 말하지 않게). */
function unavailableHereReason(body: unknown): UnavailableHereReason | null {
  if (typeof body !== "object" || body === null) return null;
  const reason = (body as { unavailableHere?: unknown }).unavailableHere;
  return reason === "seoulOnly" || reason === "noBusData" ? reason : null;
}

export interface ToolResult {
  // MCP SDK의 결과 타입은 열린 객체다.
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

/** REST 응답을 도구 결과로 옮긴다. 본문은 그대로 싣고, 마커 둘만 안내 문장으로 바꾼다. */
export async function toolResult(res: Response): Promise<ToolResult> {
  const text = await res.text();
  if (!res.ok) return { content: [{ type: "text", text: `오류 (HTTP ${res.status}): ${text}` }], isError: true };
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { parsed = undefined; }
  if (isOutOfCoverage(parsed)) return { content: [{ type: "text", text: OUT_OF_COVERAGE_NOTICE }] };
  const unavailable = unavailableHereReason(parsed);
  if (unavailable) return { content: [{ type: "text", text: UNAVAILABLE_HERE_NOTICES[unavailable] }] };
  return { content: [{ type: "text", text }] };
}
