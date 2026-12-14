import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { findStationMetaFor } from "@/lib/station-region";
import { latParam, lngParam } from "@/lib/coord-param";
import { subwayLineNamesEn } from "@/lib/subway-line-names";
import { subwayOperatorNameEn } from "@/lib/subway-operator-names";
import { langParam } from "@/lib/lang-param";

/**
 * 도시철도역 메타 조회 (A3, 전국도시철도역사정보 표준데이터 정적 seed).
 *
 * seed(src/lib/data/subway-stations.json, 1,098역)는 서버 전용 import라
 * 클라이언트 번들에서 제외하기 위해 이 라우트를 경유한다. 정적 데이터라
 * 외부 I/O가 없어 실패 경로가 없고, 미커버 역은 meta:null로 graceful degrade.
 * 연 1회 갱신(차기 2026-12)하는 seed를 요청마다 메모리에서 조회한다.
 */

// `lang=en`은 `linesEn`(노선명 영문 표, E27)과 `operatorEn`(운영기관 영문 표)을 additive로 싣는다.
// 미지정·ko는 종전과 byte-identical.
// `lat`·`lng`(A88, 선택)는 역의 좌표다. 오면 그 지역의 seed 행만 집계한다(서울 시청에 대전·부산 노선이 섞이지 않게).
// 좌표가 없어도 이름의 노선 힌트(「시청역 부산1호선」)가 수도권 밖이면 그 지역으로 좁힌다. 둘 다 없으면 종전과 같다.
const schema = z.object({
  station: z.string().trim().min(1).max(50),
  lang: langParam(),
  lat: latParam().optional().catch(undefined),
  lng: lngParam().optional().catch(undefined),
});

export async function GET(request: NextRequest) {
  const parsed = schema.safeParse({
    station: request.nextUrl.searchParams.get("station") ?? "",
    lang: request.nextUrl.searchParams.get("lang"),
    lat: request.nextUrl.searchParams.get("lat") ?? undefined,
    lng: request.nextUrl.searchParams.get("lng") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "잘못된 요청" }, { status: 400 });
  }
  const { lat, lng } = parsed.data;
  const near = lat !== undefined && lng !== undefined ? { lat, lng } : undefined;
  const found = findStationMetaFor(parsed.data.station, near); // 미커버 역이면 null
  const isEn = parsed.data.lang === "en";
  const linesEn = found && isEn ? subwayLineNamesEn(found.lines) : undefined;
  const operatorEn = found && isEn ? subwayOperatorNameEn(found.operator) : null;
  const meta = found
    ? { ...found, ...(linesEn ? { linesEn } : {}), ...(operatorEn ? { operatorEn } : {}) }
    : found;
  return NextResponse.json({ meta });
}
