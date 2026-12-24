import { unstable_cache } from "next/cache";
import { env } from "../env";
import { ODSAY_DAILY_CAP, reserveOdsayCall } from "../rate-limit";

/**
 * ODsay HTTP 호출 한 곳(길찾기 `odsay.ts`·급행 정차역 `odsay-express-stops.ts` 공용).
 *
 * ⚠ apiKey는 이미 URL 인코딩된 값일 수 있어 재인코딩하면 깨진다 → URLSearchParams로 인코딩하지 말고
 *   raw로 쿼리에 붙인다.
 * ⚠ URI(도메인) 전용 키라 Referer가 인증이다 — 콘솔에 등록된 도메인과 일치해야 한다. Vercel 서버리스는
 *   egress IP가 가변이라 Server(IP) 방식이 프로덕션에서 인증 실패한다(dev/prod 동일 경로).
 * ⚠ 무효 키·쿼터 소진(429)도 HTTP 200 + `error` 봉투로 온다 — 상태 코드로 인증 실패를 가를 수 없다.
 *   봉투 판독은 호출자가 `readOdsayError`로 한다.
 */
export const ODSAY_REFERER = "https://gildongmu.dodoplanet.space/";

/** 하루 상한을 다 써서 ODsay를 부르지 않았다. "경로 없음"이 아니라 조회 실패다. */
export class OdsayDailyCapError extends Error {
  constructor() {
    super(`ODsay 하루 상한 ${ODSAY_DAILY_CAP}건 소진`);
    this.name = "OdsayDailyCapError";
  }
}

/** 과금되는 실호출 한 건. 상한 판정은 여기(캐시 안쪽)뿐이라 캐시 적중은 칸을 쓰지 않고, 상한 뒤에도 그대로 나간다. */
async function callOdsay<T>(endpoint: string, query: string, timeoutMs?: number): Promise<T> {
  if (!reserveOdsayCall(Date.now())) throw new OdsayDailyCapError();
  const res = await fetch(`https://api.odsay.com/v1/api/${endpoint}?${query}&apiKey=${env.ODSAY_API_KEY ?? ""}`, {
    headers: { Referer: ODSAY_REFERER },
    cache: "no-store",
    ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`ODsay ${endpoint} 실패: HTTP ${res.status} ${body}`);
  }
  return (await res.json()) as T;
}

/**
 * ⚠ 캐시는 fetch의 `next.revalidate`가 아니라 `unstable_cache`다 — fetch 캐시는 적중 여부를 밖에서 알 수 없어
 *   실호출만 셀 수 없다. 예외(상한 소진·HTTP 실패)는 캐시되지 않는다.
 */
export async function fetchOdsayJson<T>(
  endpoint: string,
  params: URLSearchParams,
  opts: { revalidate: number } | { revalidate: false; timeoutMs?: number },
): Promise<T> {
  const query = params.toString();
  if (opts.revalidate === false) return callOdsay<T>(endpoint, query, opts.timeoutMs);
  return unstable_cache(() => callOdsay<T>(endpoint, query), ["odsay", endpoint, query], {
    revalidate: opts.revalidate,
  })();
}
