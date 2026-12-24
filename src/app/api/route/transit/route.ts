import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hasOdsayKey } from "@/lib/env";
import { isInKorea } from "@/lib/coverage";
import { coordSchema } from "@/lib/route-coord-schema";
import { langParam } from "@/lib/lang-param";
import { getTransitRoute } from "@/lib/providers/odsay";
import { OdsayDailyCapError } from "@/lib/providers/odsay-fetch";

/**
 * 대중교통 길찾기 프록시(ODsay). 좌표는 "위도,경도" 순서(도메인 표준).
 *
 * 3-state 응답(설계 §I5): 경로 없음과 조회 실패를 뭉개지 않는다.
 * - 입력 오류(형식·전지구 범위 밖) → 400
 * - 한국 밖(출발·도착 어느 한쪽이든) → 200 { outOfCoverage: true } 마커
 * - 경로 없음(graceful) → 200 { result: null }
 * - upstream 장애 → 502
 * - ODsay 하루 상한 소진 → 429(503은 iOS가 "기능 꺼짐"으로 읽는다)
 * 실데이터만 의미 있으므로 mock 폴백 없음(키 없으면 503, 단 게이트로 호출 자체가 안 옴).
 */

const querySchema = z.object({
  origin: coordSchema,
  dest: coordSchema,
  // 경유지 1개(N4): 누락=없음. 형식 오류는 400(조용한 무시 금지, walk 동형).
  via: coordSchema.nullable().transform((v) => v ?? undefined),
  // 경유 정류장 옵트인(B2 §7, walk includeGeometry 선례): "1"만 허용, 그 외 400.
  // 미지정 응답은 기존과 byte-호환(stops 키 자체 부재).
  includeStops: z.union([z.literal("1"), z.null()]),
  // 버스 노선 집합 옵트인(E76): 같은 승차·하차 정류소 쌍을 잇는 노선 전부를 `lanes`에. "1"만 허용, 그 외 400.
  // 미지정 응답은 종전과 byte-호환(lanes 키 자체 부재).
  lanes: z.union([z.literal("1"), z.null()]),
  // 응답 언어(E27): en이면 ODsay `lang=1`로 영문을 받아 `*En`에 additive로 싣는다. 한국어 필드는
  // 어느 응답에서도 그대로(조인 키). 미지정·ko는 종전과 byte-identical(CLI/MCP 무변화).
  lang: langParam(),
  // 수단 재조회(E50 판정 2): 사용자가 버튼을 눌렀을 때만. "2" 버스만·"1" 지하철만(ODsay `SearchPathType`),
  // 누락=현행(URL·캐시 키 불변), 그 밖은 400(조용한 무시 금지 — includeStops 동형).
  pathType: z
    .union([z.literal("1"), z.literal("2"), z.null()])
    .transform((v) => (v === "2" ? "busOnly" : v === "1" ? "subwayOnly" : undefined)),
});

export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse({
    origin: request.nextUrl.searchParams.get("origin") ?? "",
    dest: request.nextUrl.searchParams.get("dest") ?? "",
    via: request.nextUrl.searchParams.get("via"),
    includeStops: request.nextUrl.searchParams.get("includeStops"),
    lanes: request.nextUrl.searchParams.get("lanes"),
    lang: request.nextUrl.searchParams.get("lang"),
    pathType: request.nextUrl.searchParams.get("pathType"),
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "잘못된 요청" },
      { status: 400 },
    );
  }

  const { origin, dest, via } = parsed.data;
  if (
    !isInKorea(origin.lat, origin.lng) ||
    !isInKorea(dest.lat, dest.lng) ||
    (via && !isInKorea(via.lat, via.lng))
  ) {
    return NextResponse.json({ outOfCoverage: true });
  }

  // ODsay에 경유지가 없다(N4). `result: null`만 주면 "경로 없음"으로 낭독돼 거짓이라
  // 마커로 가른다(outOfCoverage·unavailableHere와 같은 층의 정직 상태). upstream 미호출.
  if (via) {
    return NextResponse.json({ result: null, unsupported: "waypoint" });
  }

  if (!hasOdsayKey()) {
    return NextResponse.json(
      { error: "대중교통 길찾기는 API 키 등록 후 사용할 수 있습니다." },
      { status: 503 },
    );
  }

  try {
    const result = await getTransitRoute({
      origin: parsed.data.origin,
      dest: parsed.data.dest,
      includeStops: parsed.data.includeStops === "1",
      includeLanes: parsed.data.lanes === "1",
      lang: parsed.data.lang,
      // 출구 번호를 낭독하는 소비자(웹·iOS·안드로이드 길찾기)만 `includeStops=1`을 보낸다(A85).
      exitChoice: parsed.data.includeStops === "1",
      ...(parsed.data.pathType ? { modeAxis: parsed.data.pathType } : {}),
    });
    // null = 경로 없음(graceful). 컴포넌트가 "찾지 못함"으로 표시.
    return NextResponse.json({ result });
  } catch (e) {
    console.error("[api/route/transit] 길찾기 실패:", e);
    if (e instanceof OdsayDailyCapError) {
      return NextResponse.json({ error: "오늘 대중교통 길찾기 한도를 다 썼습니다." }, { status: 429 });
    }
    // 꼬리 문장 금지: 실패에 재시도 권유는 자명(SR 통지 정리 판정선 2026-08-02).
    return NextResponse.json(
      { error: "대중교통 길찾기에 실패했습니다." },
      { status: 502 },
    );
  }
}
