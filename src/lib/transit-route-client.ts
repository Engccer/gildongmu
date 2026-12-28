import { isOutOfCoverageBody } from "./out-of-coverage";
import type { Coord, TransitRouteResult } from "./types";

/** 조회 실패, 경로 없음, 제공 지역 밖을 서로 다른 값으로 돌려준다(뭉개지 않는다). */
export type TransitRouteOutcome =
  | { kind: "error" }
  | { kind: "outOfCoverage" }
  | { kind: "empty" }
  | { kind: "done"; result: TransitRouteResult };

/**
 * 대중교통 경로 조회 — 길찾기 화면과 「여기서 다시 길찾기」가 함께 쓴다. 경유 정류장 옵트인(`includeStops`, B2 §7)은 실시간 안내의
 * 유일한 데이터원이라 늘 싣는다.
 */
export async function fetchTransitRoute(
  origin: Coord,
  dest: Coord,
  lang: "ko" | "en",
  signal: AbortSignal,
): Promise<TransitRouteOutcome> {
  const qs = `origin=${origin.lat},${origin.lng}&dest=${dest.lat},${dest.lng}`;
  const res = await fetch(`/api/route/transit?${qs}&includeStops=1&lanes=1&lang=${lang}`, { signal });
  if (!res.ok) return { kind: "error" };
  const body = (await res.json()) as { result: TransitRouteResult | null };
  if (isOutOfCoverageBody(body)) return { kind: "outOfCoverage" };
  return body.result ? { kind: "done", result: body.result } : { kind: "empty" };
}
