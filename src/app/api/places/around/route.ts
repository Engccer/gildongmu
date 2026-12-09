import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { latParam, lngParam } from "@/lib/coord-param";
import { hasKakaoKey } from "@/lib/env";
import { isInKorea } from "@/lib/coverage";
import {
  ALL_CATEGORY_GROUPS,
  OUTING_APARTMENT_CAP,
  OUTING_CAP,
  findSurroundingsNear,
  outingApartmentFinder,
} from "@/lib/providers/surroundings";
import { NEARBY_LIMIT_MAX } from "@/lib/nearby-limits";

/**
 * GET /api/places/around?lat=..&lng=..[&limit=N][&groups=all]
 * 내 주변 둘러보기(기능 A) — 카카오 카테고리 좌표 근접 병합, 거리·방위 포함.
 *
 * 기본 응답 상한은 12(종전 캡) — limit 미지정 소비자(CLI/MCP·현행 iOS)의 출력이
 * 부풀지 않게 유지한다. "더 보기" 단계 공개를 하는 웹 클라이언트만 옵트인
 * `limit`(정수 1~50)으로 확장 요청한다. `total`은 절단 전 서버가 아는 후보 수
 * (provider 캡 50 이내) — 침묵 절단 금지.
 *
 * `groups=all`(E58 ②)은 나들이 전용 옵트인이다: 카카오 분류 18종 전부를 받고 `limit` 상한이 100(`OUTING_CAP`)으로
 * 열린다. 미지정 응답(내 주변 둘러보기·CLI/MCP·스토어 앱)은 종전 그대로(10종·상한 50)이고, `groups`의 값은 `all`
 * 하나뿐이다(미지 값·`groups` 없이 `limit` 50 초과는 400 — 조용히 기본으로 접지 않는다). 불변 계약은 200 응답이다(400 본문 문구는 refine 문구).
 *
 * `apartments=1`(E82)은 나들이 실험판 전용 옵트인이고 `groups=all`과만 받는다(아니면 400). 켜진 단지 원천이 있으면
 * 선택 필드 `apartments`(가까운 순 40곳)·`apartmentsStatus`(`ok`|`error`)를 더한다. 단지 원천 실패는 장소 응답을 막지 않고
 * `error`로 싣는다(「아파트 없음」과 뭉개지 않는다). 원천이 없으면 필드를 싣지 않는다.
 *
 * 키 없음 → { places: [], total: 0 }(canShowSurroundings 게이트와 이중 방어).
 * upstream 전부 실패 → 502. 빈 결과 → [] graceful.
 */

/** limit 미지정 시 기본 상한 — ea18f6b 이전의 종전 캡(소비자 출력 불변 계약). */
const DEFAULT_LIMIT = 12;

const querySchema = z
  .object({
    lat: latParam(),
    lng: lngParam(),
    limit: z.coerce.number().int().min(1).max(OUTING_CAP).optional(),
    groups: z.enum(["all"]).optional(),
    apartments: z.enum(["1"]).optional(),
  })
  .refine((q) => q.groups === "all" || q.limit === undefined || q.limit <= NEARBY_LIMIT_MAX, {
    message: `limit은 ${NEARBY_LIMIT_MAX} 이하(groups=all이면 ${OUTING_CAP})`,
  })
  .refine((q) => q.apartments === undefined || q.groups === "all", {
    message: "apartments=1은 groups=all과 함께",
  });

/** 단지 원천 상한(ms). E18 건물 자료 읽기와 같은 값이다. */
const APARTMENT_TIMEOUT_MS = 1500;

export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse({
    lat: request.nextUrl.searchParams.get("lat") ?? "",
    lng: request.nextUrl.searchParams.get("lng") ?? "",
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
    groups: request.nextUrl.searchParams.get("groups") ?? undefined,
    apartments: request.nextUrl.searchParams.get("apartments") ?? undefined,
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
  if (!hasKakaoKey()) {
    return NextResponse.json({ places: [], total: 0 });
  }
  try {
    const { lat, lng } = parsed.data;
    // 미지정 호출은 인자 둘 그대로 — 둘러보기 기본 응답(10종·상한 50)의 바이트 불변 계약.
    const finder = parsed.data.apartments === "1" ? outingApartmentFinder() : null;
    // 느린 단지 원천이 장소 응답을 붙잡지 않게 상한을 둔다(넘으면 실패와 같다 — 앱은 재조회를 하나씩만 돈다).
    let timer: ReturnType<typeof setTimeout> | undefined;
    const apartmentsTask = finder
      ? Promise.race([
          finder(lat, lng),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("시간 초과")), APARTMENT_TIMEOUT_MS);
          }),
        ]).then(
          (list) => ({ ok: true as const, list }),
          (e: unknown) => {
            console.error("[api/places/around] 단지 원천 실패", e instanceof Error ? e.message : "unknown");
            return { ok: false as const };
          },
        )
      : null;
    const all =
      parsed.data.groups === "all"
        ? await findSurroundingsNear(lat, lng, { groups: ALL_CATEGORY_GROUPS, cap: OUTING_CAP })
        : await findSurroundingsNear(lat, lng);
    const limit = parsed.data.limit ?? DEFAULT_LIMIT;
    if (!apartmentsTask) return NextResponse.json({ places: all.slice(0, limit), total: all.length });
    const apts = await apartmentsTask;
    clearTimeout(timer);
    return NextResponse.json({
      places: all.slice(0, limit),
      total: all.length,
      ...(apts.ok
        ? {
            apartments: [...apts.list]
              .sort((a, b) => a.distanceMeters - b.distanceMeters)
              .slice(0, OUTING_APARTMENT_CAP),
            apartmentsStatus: "ok",
          }
        : { apartmentsStatus: "error" }),
    });
  } catch (e) {
    console.error("[api/places/around]", e);
    return NextResponse.json({ error: "주변 정보 조회 실패" }, { status: 502 });
  }
}
