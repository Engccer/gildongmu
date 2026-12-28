/**
 * provider 결과 → RenderPayload + LLM용 data. React/Next 비의존.
 */

import type { Place, JusoAddress, PlaceSort } from "@/lib/types";
import type { RenderPayload } from "./types";
import { haversineMeters } from "@/lib/geo";

/** review일 때만 sort를 싣는다 — 그 외 페이로드는 종전과 동일(키 없음). */
export function placesToRender(places: Place[], sort?: PlaceSort): RenderPayload {
  return sort === "review" ? { type: "places", places, sort: "review" } : { type: "places", places };
}

/**
 * LLM용: 상위 N건·핵심 필드만(토큰 절약). 전화번호는 있는 곳에만 싣는다(E88 — 없는 곳은 키가 없다).
 * `from`(지금 위치)이 있으면 곳마다 그 위치에서의 직선거리 `distanceMeters`를 싣는다 — 없으면 모델이 주소만 받아
 * 「가까운 약국」에 거리를 답하지 못한다. 장소 채팅(앵커)에서는 넘기지 않는다(그 장소에서의 거리를 사용자에게서의 거리로
 * 말하게 된다).
 * `from`이 말한 지명을 푼 좌표(`resolvedPlace` 있음)면 거리 이름이 `distanceFromPlaceMeters`로 바뀌고 고른 장소를 함께 싣는다(A92).
 * `distanceMeters`는 언제나 지금 위치에서의 거리다(베르길리우스 지침·`placesNearestFirst`도 그렇게 읽는다).
 */
export function placesToData(
  places: Place[],
  from?: { lat: number; lng: number; resolvedPlace?: string },
): Record<string, unknown> {
  const distanceKey = from?.resolvedPlace ? "distanceFromPlaceMeters" : "distanceMeters";
  return {
    ...(from?.resolvedPlace ? { resolvedPlace: from.resolvedPlace } : {}),
    count: places.length,
    places: places.slice(0, 8).map((p) => ({
      name: p.name,
      category: p.category,
      address: p.roadAddress || p.address,
      ...(p.phone ? { phone: p.phone } : {}),
      ...(from ? { [distanceKey]: Math.round(haversineMeters(from.lat, from.lng, p.lat, p.lng)) } : {}),
    })),
  };
}

export function addressesToRender(results: JusoAddress[]): RenderPayload {
  return { type: "addresses", results };
}

export function addressesToData(results: JusoAddress[]): Record<string, unknown> {
  return {
    count: results.length,
    addresses: results.slice(0, 5).map((r) => ({
      roadAddr: r.roadAddr,
      zipNo: r.zipNo,
    })),
  };
}
