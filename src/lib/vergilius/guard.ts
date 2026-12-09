/**
 * 모델이 낸 것을 앱에 보내기 전의 두 관문(E82 spec V21·V22). React/Next 비의존, 순수 함수.
 */
import type { RenderPayload, RouteStartRenderPayload } from "@/lib/chat/types";
import { haversineMeters } from "@/lib/geo";
import type { Place } from "@/lib/types";
import {
  VERGILIUS_PLACE_ACTIONS,
  type VergiliusAnswerPlace,
  type VergiliusAskRequest,
  type VergiliusPlaceAction,
} from "./types";

/** 제안이 지목할 수 있는 가게 id: 요청의 `places[].id` ∪ `log[].placeId`(V22). */
export function proposableIds(req: Pick<VergiliusAskRequest, "places" | "log">): Set<string> {
  const ids = new Set<string>();
  for (const p of req.places) ids.add(p.id);
  for (const entry of req.log) if (entry.placeId) ids.add(entry.placeId);
  return ids;
}

/**
 * `propose_guide`의 인자를 검증한다. 요청에 있던 id면 그 id를, 아니면 null을 돌려준다(없는 id의 제안은 버린다 —
 * 모델이 좌표와 이름을 만들지 않게 하는 관문이다). 앞뒤 공백만 떼고 그 밖의 정규화는 하지 않는다.
 */
export function validateProposal(args: Record<string, unknown>, allowed: ReadonlySet<string>): string | null {
  const raw = args.placeId;
  if (typeof raw !== "string") return null;
  const id = raw.trim();
  return allowed.has(id) ? id : null;
}

/** 앱에 보내는 렌더는 `route-start`뿐이다(V21). 그 밖의 채팅 카드(장소 목록·버스 도착…)는 버린다. */
export function routeStartRendersOnly(renders: readonly RenderPayload[]): RouteStartRenderPayload[] {
  return renders.filter((r): r is RouteStartRenderPayload => r.type === "route-start");
}

/**
 * 도구 결과에서 좌표 키(`lat`·`lng`)를 뗀다(spec §4: 모델에게 주는 글에 좌표를 넣지 않는다). 채팅 실행부의 결과는 주변 정류소·
 * 장소의 좌표를 싣는데, 그 좌표들은 사용자 위치를 수십 m 안으로 좁힌다. 답에 쓰이는 값도 아니다(거리는 `distanceMeters`로 온다).
 * 앱에 가는 렌더(`route-start`)는 이 함수를 지나지 않는다.
 */
export function withoutCoordinates<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutCoordinates) as T;
  if (value === null || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (key === "lat" || key === "lng") continue;
    out[key] = withoutCoordinates(v);
  }
  return out as T;
}

/**
 * 장소 검색 결과(`places[]`)를 지금 위치에서 가까운 순으로 놓는다. 카카오 순서는 정확도와 거리를 섞은 것이라, 「가까운 순으로
 * 세 곳까지」(지침)를 모델의 정렬에 맡기면 가까운 곳을 건너뛴다(Haiku 실호출). `distanceMeters`가 없는 결과는 그대로 둔다.
 */
export function placesNearestFirst<T>(data: T): T {
  if (data === null || typeof data !== "object") return data;
  const places = (data as { places?: unknown }).places;
  if (!Array.isArray(places)) return data;
  const dist = (p: unknown) => (p as { distanceMeters?: unknown } | null)?.distanceMeters;
  if (!places.every((p) => typeof dist(p) === "number")) return data;
  const sorted = [...places].sort((a, b) => (dist(a) as number) - (dist(b) as number));
  return { ...data, places: sorted };
}

// MARK: 답 줄 동작(spec 2026-12-09 A1·A2·A4)

/** 이름 찾기·동작 지목의 후보 하나. 좌표는 요청의 주변 가게와 장소 검색 결과에만 있다(가리킬 수 있는 곳은 id·이름뿐). */
export interface VergiliusPlaceCandidate {
  id: string;
  name: string;
  nameRoman?: string;
  lat?: number;
  lng?: number;
  phone?: string;
  address?: string;
  category?: string;
}

/** 같은 이름의 두 후보를 같은 곳으로 볼 거리(m). 좌표를 모르면 다른 곳으로 본다(틀린 곳을 붙이지 않는 쪽). */
export const SAME_PLACE_METERS = 30;

/**
 * 말로 하는 동작이 가리킬 수 있는 곳(ⓖ): 요청의 주변 가게 ∪ `pointable`(앱이 보낸 「지나온 곳」의 가게와 앞선 답의 장소).
 * `log[].placeId`는 이름이 없어 넣지 않는다 — 같은 가게는 앱이 `pointable`에 이름과 함께 싣는다.
 */
export function pointableCandidates(req: Pick<VergiliusAskRequest, "places" | "log" | "pointable">): VergiliusPlaceCandidate[] {
  const out: VergiliusPlaceCandidate[] = [];
  const seen = new Set<string>();
  const add = (c: VergiliusPlaceCandidate) => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    out.push(c);
  };
  for (const p of req.places) add({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, category: p.category || undefined });
  for (const p of req.pointable ?? []) add({ id: p.id, name: p.name });
  return out;
}

/** 장소 검색 렌더(`places`)의 장소 → 후보. 주소는 도로명, 없으면 지번. */
export function searchPlaceCandidates(renders: readonly RenderPayload[]): VergiliusPlaceCandidate[] {
  const out: VergiliusPlaceCandidate[] = [];
  for (const r of renders) {
    if (r.type !== "places") continue;
    for (const p of r.places as Place[]) {
      out.push({
        id: p.id,
        name: p.name,
        nameRoman: p.nameRoman,
        lat: p.lat,
        lng: p.lng,
        phone: p.phone || undefined,
        address: p.roadAddress || p.address || undefined,
        category: p.category || undefined,
      });
    }
  }
  return out;
}

function samePlace(a: VergiliusPlaceCandidate, b: VergiliusPlaceCandidate): boolean {
  if (a.id === b.id) return true;
  if (a.lat === undefined || a.lng === undefined || b.lat === undefined || b.lng === undefined) return false;
  return haversineMeters(a.lat, a.lng, b.lat, b.lng) <= SAME_PLACE_METERS;
}

/**
 * 이름 → 그 이름의 후보들. 같은 곳(id가 같거나 30m 안)은 앞의 것 하나로 접는다. 앞쪽 후보가 이긴다(요청의 주변 가게가
 * 검색 결과보다 앞에 오게 넘긴다 — 앱이 쥔 장소다).
 */
function byName(candidates: readonly VergiliusPlaceCandidate[]): Map<string, VergiliusPlaceCandidate[]> {
  const map = new Map<string, VergiliusPlaceCandidate[]>();
  for (const c of candidates) {
    const name = c.name.trim();
    if (name === "") continue;
    const list = map.get(name) ?? [];
    if (!list.some((x) => samePlace(x, c))) list.push(c);
    map.set(name, list);
  }
  return map;
}

/**
 * 답 글에 들린 장소를 나온 순으로 찾는다(A1). 긴 이름이 먼저 자리를 차지하고(「GS25 종각점」이 「GS25」를 이긴다),
 * 같은 id는 한 번이며, 한 이름이 서로 다른 곳 둘 이상에 걸리면 그 이름은 넣지 않는다.
 * 요청에서 온 장소의 좌표가 없으면(가리킬 수 있는 곳) 좌표 없이 싣는다 — 앱이 id로 자기 장소와 합친다.
 */
export function findAnswerPlaces(text: string, candidates: readonly VergiliusPlaceCandidate[]): VergiliusAnswerPlace[] {
  const names = [...byName(candidates).entries()].sort((a, b) => b[0].length - a[0].length);
  const taken: boolean[] = new Array(text.length).fill(false);
  const hits: { at: number; place: VergiliusPlaceCandidate }[] = [];
  for (const [name, list] of names) {
    let from = 0;
    for (;;) {
      const at = text.indexOf(name, from);
      if (at < 0) break;
      from = at + name.length;
      if (taken.slice(at, at + name.length).some(Boolean)) continue;
      for (let i = at; i < at + name.length; i++) taken[i] = true;
      if (list.length === 1) hits.push({ at, place: list[0] });
    }
  }
  hits.sort((a, b) => a.at - b.at);
  const out: VergiliusAnswerPlace[] = [];
  const seen = new Set<string>();
  for (const { place } of hits) {
    if (seen.has(place.id)) continue;
    seen.add(place.id);
    out.push(toAnswerPlace(place));
  }
  return out;
}

function toAnswerPlace(c: VergiliusPlaceCandidate): VergiliusAnswerPlace {
  return {
    id: c.id,
    name: c.name,
    ...(c.nameRoman ? { nameRoman: c.nameRoman } : {}),
    ...(c.lat !== undefined && c.lng !== undefined ? { lat: c.lat, lng: c.lng } : {}),
    ...(c.phone ? { phone: c.phone } : {}),
    ...(c.address ? { address: c.address } : {}),
    ...(c.category ? { category: c.category } : {}),
  };
}

/**
 * `act_on_place` 호출들을 판정한다(A2). 통과는 가리킬 수 있는 id 하나와 아는 동작이고, 그 이름이 다른 곳에도 걸리면
 * 거절한다(ⓖ: 실행하지 않고 되묻는다). 한 회차에 서로 다른 지목이 둘 이상이면 전부 거절한다.
 */
export function judgeActions(
  calls: readonly { args: Record<string, unknown> }[],
  candidates: readonly VergiliusPlaceCandidate[],
): { placeId: string; action: VergiliusPlaceAction } | { error: string } {
  const keys = new Set(calls.map((c) => `${String(c.args.placeId ?? "").trim()}|${String(c.args.action ?? "")}`));
  if (keys.size > 1) return { error: "한 번에 한 곳에 한 동작만 할 수 있습니다. 하지 말고 무엇을 할지 되물으세요." };
  const args = calls[0].args;
  const action = args.action;
  if (typeof action !== "string" || !(VERGILIUS_PLACE_ACTIONS as readonly string[]).includes(action)) {
    return { error: "동작은 call, copy_address, details 중 하나입니다." };
  }
  const placeId = typeof args.placeId === "string" ? args.placeId.trim() : "";
  const target = candidates.find((c) => c.id === placeId);
  if (!target) return { error: "목록에 없는 id입니다. 하지 말고 그 장소를 찾지 못했다고 말하세요." };
  const sameName = byName(candidates).get(target.name.trim()) ?? [];
  if (sameName.length > 1) return { error: "그 이름이 여러 곳에 걸립니다. 하지 말고 어느 곳인지 되물으세요." };
  return { placeId, action: action as VergiliusPlaceAction };
}

/** `search_web` 결과에서 주소(`url`)를 뗀다(A16: 출처를 말하지 않는다). 결과가 1건 이상이면 `found`가 참이다(A18). */
export function webResultForModel(data: unknown): { data: unknown; found: boolean } {
  if (data === null || typeof data !== "object") return { data, found: false };
  const d = data as { ok?: unknown; results?: unknown };
  if (!Array.isArray(d.results)) return { data, found: false };
  const results = d.results.map((r) => {
    if (r === null || typeof r !== "object") return r;
    return Object.fromEntries(Object.entries(r as Record<string, unknown>).filter(([k]) => k !== "url"));
  });
  return { data: { ...d, results }, found: d.ok === true && results.length > 0 };
}
