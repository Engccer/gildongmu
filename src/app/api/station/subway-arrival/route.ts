import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchSubwayArrivals, withArrivalsEn } from "@/lib/providers/seoul-subway-arrival";
import { langParam } from "@/lib/lang-param";
import { latParam, lngParam } from "@/lib/coord-param";

/**
 * 서울 지하철 실시간 도착정보 프록시 (서울 열린데이터광장 OA-12764).
 *
 * SEOUL_SUBWAY_REALTIME_KEY는 서버 전용. 미커버 역(서울 도시철도 외)·키 없음은
 * provider가 null → { arrivals: null } 200으로 graceful degrade.
 * upstream 장애·인증/쿼터 오류만 502(seoul-metro-facilities 라우트와 동일 정책).
 *
 * 실시간이라 라우트도 캐시하지 않는다(provider fetch no-store, 요청 쿼리를 읽어 요청 시 실행 — `use cache`를 두지 않는다).
 */

// `lang=en`은 도착 영문 필드(`*En`)를 additive로 싣는다(E27). 미지정·ko는 종전과 byte-identical.
const schema = z.object({
  station: z.string().trim().min(1).max(50),
  lang: langParam(),
  // A88: 역의 좌표(선택). 오면 수도권 밖 역은 서울 원천을 부르지 않고 미커버(null)다. 없어도 이름의 노선 힌트로 가린다.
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
  try {
    const { lat, lng } = parsed.data;
    const near = lat !== undefined && lng !== undefined ? { lat, lng } : undefined;
    const fetched = await fetchSubwayArrivals(parsed.data.station, near);
    const arrivals = parsed.data.lang === "en" ? withArrivalsEn(fetched) : fetched;
    return NextResponse.json({ arrivals }); // null이면 미커버 역
  } catch (e) {
    console.error("[api/station/subway-arrival] 조회 실패:", e);
    return NextResponse.json({ error: "지하철 도착 정보 조회 실패" }, { status: 502 });
  }
}
