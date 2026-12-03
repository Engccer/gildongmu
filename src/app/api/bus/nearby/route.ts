import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { latParam, lngParam } from "@/lib/coord-param";
import { hasDataGoKrKey } from "@/lib/env";
import { isInKorea } from "@/lib/coverage";
import { fetchNearbyBusStops, isUncoveredBusRegion, withBusArrivalsEn } from "@/lib/bus";
import { langParam } from "@/lib/lang-param";

/**
 * GET /api/bus/nearby?lat=..&lng=..[&lang=en]
 * `lang=en`(E94)은 도착마다 버스 종류 영문 `routeTypeEn`과 도착 문장 영문 `arrivalMessageEn`을 additive로 싣는다.
 * 미지정·ko는 종전과 같고 미지 값은 400.
 * 좌표 근접 정류소 + 각 정류소 도착예정. 실시간이라 캐시하지 않는다.
 *
 * 좌표는 전지구 범위로 형식만 가드하고, 한국 밖은 커버리지 마커로 응답한다
 * (isInKorea — 무의미한 좌표가 provider까지 통과하지 않도록).
 */
const querySchema = z.object({
  lat: latParam(),
  lng: lngParam(),
  lang: langParam(),
});

export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse({
    lat: request.nextUrl.searchParams.get("lat") ?? "",
    lng: request.nextUrl.searchParams.get("lng") ?? "",
    lang: request.nextUrl.searchParams.get("lang"),
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "잘못된 요청" },
      { status: 400 },
    );
  }
  if (!isInKorea(parsed.data.lat, parsed.data.lng)) {
    return NextResponse.json({ outOfCoverage: true });
  }
  if (!hasDataGoKrKey()) {
    return NextResponse.json({ stops: [] });
  }
  try {
    const found = await fetchNearbyBusStops(parsed.data.lat, parsed.data.lng);
    const stops = parsed.data.lang === "en" ? withBusArrivalsEn(found) : found;
    if (stops.length > 0) return NextResponse.json({ stops });
    const uncovered = await isUncoveredBusRegion(parsed.data.lat, parsed.data.lng);
    return uncovered
      ? NextResponse.json({ stops, unavailableHere: "noBusData" })
      : NextResponse.json({ stops });
  } catch (e) {
    console.error("[api/bus/nearby]", e);
    return NextResponse.json({ error: "버스 정보 조회 실패" }, { status: 502 });
  }
}
