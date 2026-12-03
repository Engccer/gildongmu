/**
 * 카카오 장소의 영어 이름(E94 e94g-names, 2026-12-03 위원장 판정). 카카오 응답에는 영어 필드가 없어, en 검색에 함께 오는
 * TourAPI 영문 제목에서 같은 곳의 영어 이름을 가져온다. 제목 끝 한글 괄호가 카카오 이름과 같고(앞에 그 장소의 시·도나
 * 시·군 이름이 붙어도 된다) 거리가 `TOUR_PAIR_RADIUS_M` 안일 때만 같은 곳으로 본다.
 *
 * 결과는 `nameRoman` 자리에 싣는다(역 영문명 `stationPlaceNameEn`과 같은 자리). 클라이언트 `bilingualName`이 라틴 후보로
 * 받아 「English (한글)」로 보이므로 서버만 바꿔도 배포된 앱에 닿는다. LLM 번역은 쓰지 않는다(공개된 영어 이름만).
 *
 * 두 번째 원천은 서울시 외국어 표기사전(서울 열린데이터광장 OA-2475) 시드다(E94 질문 2, 2026-12-03 판정). 약관이 화면에
 * 출처 문장을 요구하므로, 출처 문장을 그리는 클라이언트가 요청에 `seoulNames=1`을 실을 때만, 그리고 서버 스위치
 * `SEOUL_PLACE_NAMES_EN=1`일 때만 쓴다. 쓴 장소에는 `nameRomanSource: "seoul-dictionary"`를 달아 클라이언트가 출처 줄을 그린다.
 */
import { haversineMeters } from "./geo";
import { stationPlaceNameEn } from "./station-name-en";
import type { Place } from "./types";

/** 이름 비교 키: 소문자, 공백과 `-·.,()` 제거(「인사동 문화의 거리」와 「인사동 문화의거리」를 같게 본다). */
export function placeNameKey(name: string): string {
  return name.normalize("NFC").toLowerCase().replace(/[\s\-·.,()]/g, "");
}

/** 카카오 분류가 「음식점 > …」(카페 포함)인가. 같은 이름 식당이 흔해서 TourAPI 식당하고만 짝짓는다. */
function isFoodPlace(p: Pick<Place, "category">): boolean {
  return /^음식점/.test(p.category ?? "");
}

/** 서버 스위치. 3.1(출처 문장을 그리는 앱) 출시 뒤 위원장 확인을 거쳐 켠다. 꺼져 있으면 사전 시드를 읽지도 않는다. */
export function seoulPlaceNamesEnabled(): boolean {
  return process.env.SEOUL_PLACE_NAMES_EN === "1";
}

let seoulNames: Promise<Record<string, string>> | undefined;
/** 서울시 외국어 표기사전 시드(이름 키 → 영어, `scripts/build-seoul-place-names-en.mjs`가 만든다). 처음 쓸 때 한 번 읽는다. */
export function loadSeoulPlaceNames(): Promise<Record<string, string>> {
  seoulNames ??= import("./data/seoul-place-names-en.json").then((m) => m.default as Record<string, string>);
  return seoulNames;
}

/**
 * 서울시 외국어 표기사전의 영어 이름. 서울 주소이고 식당·카페가 아닌 카카오·네이버 장소만, 한글 이름 키가 사전과 같을 때만
 * (같은 이름의 지방 식당·옷가게에 궁 이름이 붙는 것을 막는다). 키 정규화는 시드 생성 스크립트와 같아야 한다.
 */
export function seoulPlaceNameEn(
  p: Pick<Place, "id" | "name" | "category" | "address" | "roadAddress">,
  names: Record<string, string>,
): string | undefined {
  if (p.id.startsWith("tour-") || isFoodPlace(p)) return undefined;
  if (!/^서울/.test(p.roadAddress || p.address || "")) return undefined;
  const key = placeNameKey(p.name);
  // 「constructor」·「__proto__」 같은 이름이 객체 프로토타입을 타지 않게 자기 키만 본다.
  return Object.hasOwn(names, key) ? names[key] : undefined;
}

/** TourAPI 짝 반경. 실측(2026-12-03)에서 같은 곳의 최대 거리는 청계천 2,331m, 다른 곳은 120km 이상이었다. */
export const TOUR_PAIR_RADIUS_M = 3000;

/** TourAPI 제목 끝의 한글 괄호(겹괄호 안쪽과 `[…]` 꼬리표는 뗀다). 없으면 null. */
export function tourKoreanTail(title: string): string | null {
  const m = title.match(/\(([^()]*[가-힣][^()]*)(?:\([^()]*\))?\)\s*$/);
  if (!m) return null;
  return m[1].replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim() || null;
}

/** TourAPI 제목의 영어 부분 — `[Tax Refund Shop]` 같은 꼬리표와 끝 한글 괄호를 뗀다. 한글이 남으면 null. */
export function tourEnglishTitle(title: string): string | null {
  const en = title
    .replace(/\s*\((?:[^()]*[가-힣][^()]*)(?:\([^()]*\))?\)\s*$/, "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return en && !/[가-힣]/.test(en) ? en : null;
}

/** 주소 앞 두 단위의 짧은 이름(「경북 경주시 …」 → 경북·경주). 한글 괄호 앞에 붙는 지역 이름과 맞춰 본다. */
function regionWords(p: Pick<Place, "address" | "roadAddress">): string[] {
  const parts = (p.address || p.roadAddress || "").split(/\s+/).slice(0, 2);
  // 접미를 떼고 한 글자만 남는 꼴(대구 → 대, 중구 → 중)은 버린다: 「대공원」이 「공원」과 짝이 되는 길이다.
  return parts.flatMap((w) => [w, w.replace(/(특별자치시|특별자치도|특별시|광역시|시|군|구|도)$/, "")]).filter((w) => w.length >= 2);
}

function tailMatches(tail: string, p: Pick<Place, "name" | "address" | "roadAddress">): boolean {
  const name = placeNameKey(p.name);
  const t = placeNameKey(tail);
  if (t === name) return true;
  return regionWords(p).some((w) => t === placeNameKey(w) + name);
}

/** 카카오 장소 하나에 맞는 TourAPI 항목(가장 가까운 것). 식당·카페는 TourAPI 식당하고만, 그 밖은 식당 아닌 것하고만 짝짓는다. */
export function findTourPair(p: Place, tour: Place[]): Place | undefined {
  let best: { t: Place; d: number } | undefined;
  for (const t of tour) {
    if (!t.id.startsWith("tour-")) continue;
    if (isFoodPlace(p) !== (t.category === "Restaurant")) continue;
    const tail = tourKoreanTail(t.name);
    if (!tail || !tailMatches(tail, p) || !tourEnglishTitle(t.name)) continue;
    const d = haversineMeters(p.lat, p.lng, t.lat, t.lng);
    if (!(d <= TOUR_PAIR_RADIUS_M)) continue; // 좌표가 없어 NaN이면 짝이 아니다
    if (!best || d < best.d) best = { t, d };
  }
  return best?.t;
}

/**
 * en 병합 결과에서 카카오 장소마다 TourAPI 짝을 찾아 그 영어 제목을 `nameRoman`에 싣는다. 짝 후보는 TourAPI 응답 전체다
 * (좌표 4자리가 같아 병합 단계에서 이미 빠진 항목 — 「BEXCO (벡스코)」 — 도 이름의 원천이다). 짝이 목록에 남아 있으면
 * 같은 곳이 두 번 나오지 않게 빼고, 둘 중 앞자리에 이름 붙은 카카오 항목이 선다 — TourAPI 항목이 승격으로 맨 위에
 * 있었으면 그 자리를 잇는다(순서 불변). 이미 `nameRoman`이 있는 장소는 건드리지 않는다.
 */
export function pairTourEnglishNames(merged: Place[], tour: Place[]): Place[] {
  const used = new Set<string>();
  const slot = new Map<number, Place>();
  const drop = new Set<number>();
  merged.forEach((p, i) => {
    // 역 POI는 `annotateRoman`의 역 영문명이 이기므로 TourAPI 항목을 소비하지 않는다(소비하면 그 줄만 지워진다).
    if (!p.id.startsWith("kakao-") || p.nameRoman || stationPlaceNameEn(p)) return;
    const t = findTourPair(p, tour.filter((x) => !used.has(x.id)));
    if (!t) return;
    used.add(t.id);
    const named = { ...p, nameRoman: tourEnglishTitle(t.name)! };
    const j = merged.findIndex((m) => m.id === t.id);
    if (j < 0) return void slot.set(i, named);
    slot.set(Math.min(i, j), named);
    drop.add(Math.max(i, j));
  });
  return merged.flatMap((p, i) => (drop.has(i) ? [] : [slot.get(i) ?? p]));
}
