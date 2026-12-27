/**
 * 한 답의 경로 카드 렌더(`route-start`·`route-open`)를 카드 하나씩으로 묶는다(E83 spec `2026-11-14-e83-chat-route-start-design.md`
 * R1·§6, E93) — React 비의존 순수 함수. iOS Kit의 묶기 함수와 같은 규칙이다(공유 fixture `chat-route-open-render.json`):
 * - 출발지와 도착지의 좌표(lat·lng)가 **정확히 같은** 렌더가 한 묶음이다(같은 답 안의 도구들은 같은 장소 검색 첫 결과를 쓴다).
 *   `route-start`의 출발지는 지금 위치라, 말한 출발지의 답(`route-open`)과는 도착지가 같아도 늘 다른 묶음이다.
 * - 묶음 순서는 처음 나온 순서, 같은 수단이 둘이면 첫 것만 쓴다.
 * - 이름·로마자는 묶음의 첫 렌더 것이다.
 * - [길찾기에서 열기]가 싣는 경유지는 버튼 순서(도보, 자동차)로 처음 만나는 `via`이고, 말한 출발지의 묶음은 온 순서로 처음 만나는 것이다.
 */
import type { RenderPayload, RouteOpenRenderPayload, RouteStartRenderPayload } from "./types";

type RouteStartVia = RouteStartRenderPayload["via"];

export interface RouteStartGroup {
  /** 말한 출발지(E93). null이면 지금 위치다. 값이 있는 묶음에는 수단이 없어 카드가 [길찾기에서 열기] 하나로 선다. */
  origin: { lat: number; lng: number; label: string; labelRoman: string | null } | null;
  dest: { lat: number; lng: number };
  destLabel: string;
  destRoman: string | null;
  walk: RouteStartRenderPayload | null;
  car: RouteStartRenderPayload | null;
  transit: RouteStartRenderPayload | null;
  /** 말한 출발지의 묶음이 든 경유지. 지금 위치의 묶음은 늘 null이다(수단 렌더가 든다). */
  openVia: RouteStartVia;
  /** 이 묶음의 첫 렌더가 답의 렌더 목록에서 차지한 자리 — 카드를 그 자리에 그린다. */
  firstIndex: number;
}

const samePoint = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => a.lat === b.lat && a.lng === b.lng;

function originOf(render: RouteStartRenderPayload | RouteOpenRenderPayload): RouteStartGroup["origin"] {
  return render.type === "route-open"
    ? { ...render.origin, label: render.originLabel, labelRoman: render.originRoman }
    : null;
}

export function groupRouteStartRenders(renders: readonly RenderPayload[]): RouteStartGroup[] {
  const groups: RouteStartGroup[] = [];
  renders.forEach((render, index) => {
    if (render.type !== "route-start" && render.type !== "route-open") return;
    const origin = originOf(render);
    let group = groups.find(
      (g) => samePoint(g.dest, render.dest) && (g.origin && origin ? samePoint(g.origin, origin) : g.origin === origin),
    );
    if (!group) {
      group = {
        origin,
        dest: render.dest,
        destLabel: render.destLabel,
        destRoman: render.destRoman,
        walk: null,
        car: null,
        transit: null,
        openVia: null,
        firstIndex: index,
      };
      groups.push(group);
    }
    if (render.type === "route-open") group.openVia ??= render.via;
    else if (group[render.mode] === null) group[render.mode] = render;
  });
  return groups;
}

/** [길찾기에서 열기]가 실어 넘기는 경유지 — 도보, 자동차 순으로 처음 만나는 것(대중교통은 경유지가 없다). */
export function routeStartOpenVia(group: RouteStartGroup): RouteStartVia {
  return group.openVia ?? group.walk?.via ?? group.car?.via ?? null;
}

/** 카드마다 도착지 이름 줄을 두는가(R12) — 한 답의 카드들이 서로 다른 도착지로 갈 때만. 출발지만 다르면 두지 않는다. */
export function routeCardsShowDestination(groups: readonly RouteStartGroup[]): boolean {
  return groups.some((g) => !samePoint(g.dest, groups[0].dest));
}
