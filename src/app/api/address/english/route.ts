import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ENGLISH_ADDRESS_MAX_COUNT, ENGLISH_ADDRESS_MAX_LENGTH } from "@/lib/english-address-limits";
import { englishAddressOf } from "@/lib/providers/places";
import { checkEnglishAddressRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";

/**
 * GET /api/address/english?address=..&address=.. : 한국어 주소(1~10개) → 영문 주소.
 *
 * 무장애 관광지와 아이 놀 곳의 비-ko 화면이 **지금 보이는 줄**만 묻는다. 목록 응답에 영문을 실으면 여는 순간 줄 수만큼
 * (무장애 48~50) 바깥 호출이 나가서 따로 두었다(위원장 판정 2026-12-28).
 *
 * 응답 `{ englishAddresses: (string | null)[] }`은 보낸 순서 그대로다. null은 「없음」과 「실패」를 가르지 않는다
 * (화면이 둘 다 한국어 주소로 둔다). null이 기기에 굳지 않게 no-store이고, 하루 캐시는 변환 쪽 fetch에 있다.
 */
const querySchema = z
  .array(
    z.string().trim().min(1, "주소가 비어 있습니다").max(ENGLISH_ADDRESS_MAX_LENGTH, "주소가 너무 깁니다"),
  )
  .min(1, "주소가 필요합니다")
  .max(ENGLISH_ADDRESS_MAX_COUNT, `주소는 한 번에 ${ENGLISH_ADDRESS_MAX_COUNT}개까지입니다`);

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse(request.nextUrl.searchParams.getAll("address"));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "잘못된 요청" }, { status: 400 });
  }
  if (!checkEnglishAddressRateLimit(clientIpFromHeaders(request.headers), Date.now())) {
    return NextResponse.json(
      { error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
      { status: 429, headers: NO_STORE },
    );
  }
  const englishAddresses = await Promise.all(parsed.data.map(englishAddressOf));
  return NextResponse.json({ englishAddresses }, { headers: NO_STORE });
}
