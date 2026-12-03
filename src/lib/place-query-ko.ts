/**
 * 로마자 검색어의 한글 형태(E94 e94h-place, 2026-12-03 위원장 판정 B). 영어 화면에서 「Myeongdong」처럼 한국 지명을 로마자로 치면 카카오는
 * 그 지역 안의 볼거리를 주고(남산케이블카) 지명 자체(명동거리)를 첫째로 주지 않는다. 한글 「명동」으로 물으면 첫째다.
 *
 * 한글 형태는 카카오가 영어 질의에 돌려준 장소 이름에서만 찾는다: 이름의 어절 앞부분 가운데 로마자(`romanize`)가
 * 검색어와 글자 단위로 같은 것(대소문자·공백·붙임표 무시). 사전·번역·LLM은 쓰지 않는다. 영어 낱말(「Seoul Tower」)은
 * 그런 앞부분이 없어서 null이다.
 */
import { romanize } from "./romanize";

const latinKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** 검색어가 로마자 지명 꼴인가: 라틴 글자·공백·붙임표만, 키 4자 이상. */
export function isRomanizedQueryShape(query: string): boolean {
  return /^[A-Za-z][A-Za-z \-']*$/.test(query.trim()) && latinKey(query).length >= 4;
}

/**
 * 카카오 장소 이름들에서 검색어의 한글 형태를 찾는다. 여러 개면 가장 많은 이름에 나오는 것, 같으면 먼저 나온 것.
 * 없으면 null.
 */
export function koreanFormOfRomanized(query: string, names: string[]): string | null {
  if (!isRomanizedQueryShape(query)) return null;
  const key = latinKey(query);
  const count = new Map<string, number>();
  for (const name of names) {
    const seen = new Set<string>();
    for (const token of name.normalize("NFC").split(/\s+/)) {
      const hangul = token.match(/^[가-힣]+/)?.[0];
      if (!hangul) continue;
      for (let n = 1; n <= hangul.length; n++) {
        const prefix = hangul.slice(0, n);
        if (latinKey(romanize(prefix)) === key) seen.add(prefix);
      }
    }
    for (const k of seen) count.set(k, (count.get(k) ?? 0) + 1);
  }
  let best: string | null = null;
  for (const [k, c] of count) if (best === null || c > count.get(best)!) best = k;
  return best;
}

/** 지명 뒤에 붙어도 그 지명 자체를 가리키는 장소 종류 낱말(닫힌 집합). 「명동거리」, 「북촌한옥마을」, 「망원시장」. */
const PLACE_KIND_SUFFIXES = ["거리", "관광특구", "한옥마을", "마을", "문화의거리", "카페거리", "공원", "한강공원", "국립공원", "해수욕장", "해변", "시장", "산"];

/** 지명·명소·역·시장 분류(카카오 `category_name` 앞부분). 같은 이름의 가게·잡지사·주택은 지명이 아니다. */
const PLACE_CATEGORY = /^(여행|교통,수송|부동산 > 지명|가정,생활 > 시장)/;

/** 역만 찾았을 때 영어 결과 첫째가 본체일 수 있는 분류(사찰·문화시설·명소). 「CGV 압구정」 같은 가게는 아니다. */
const LANDMARK_CATEGORY = /^(문화,예술 > 종교|문화,예술 > 문화시설|여행)/;

/**
 * 별칭 표 값과 이름이 정확히 같을 때만 더 받는 분류: 사람이 고른 이름이라 같은 이름이면 그곳이다(「롯데월드타워」는 빌딩).
 * 음식점·가게는 받지 않는다(카카오에 이름이 「청와대」인 고깃집이 있다).
 */
const ALIAS_EXACT_CATEGORY = /^부동산 > 빌딩/;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * 이름이 그 지명 그대로면 "exact"(「북촌」, 「독립문」), 그 이름의 역이면 "station"(「명동역 4호선」, 「경주역」), 지명 + 장소 종류
 * 낱말이면 "kind"(「명동거리」, 「잠실한강공원」), 아니면 null. 올리는 순서도 이 순서다. `fromAlias`(별칭 표 값)이면 이름이 정확히
 * 같은 빌딩도 "exact"다. 분류도 지명·명소·역·시장이어야
 * 한다. 역 뒤에는 노선 이름(「…선」) 한 낱말만 받는다: 「불국사역 (폐역)」, 「노량진역 공영주차장」, 「대전역 동광장」은 역이 아니다.
 */
export function placeKindOf(
  p: { name: string; category?: string },
  ko: string,
  fromAlias = false,
): "exact" | "station" | "kind" | null {
  const name = p.name.normalize("NFC").replace(/\s+/g, " ").trim();
  const compact = name.replace(/\s+/g, "");
  if (fromAlias && compact === ko && ALIAS_EXACT_CATEGORY.test(p.category ?? "")) return "exact";
  if (!PLACE_CATEGORY.test(p.category ?? "")) return null;
  if (compact === ko) return "exact";
  if (new RegExp(`^${escapeRegExp(ko)}역( [0-9A-Za-z가-힣]+선)?$`).test(name)) return "station";
  if (PLACE_KIND_SUFFIXES.some((s) => compact === ko + s)) return "kind";
  return null;
}

/** 이름이 그 지명 자체이거나 그 이름의 역인가(`placeKindOf`가 null이 아님). */
export function namesThePlace(p: { name: string; category?: string }, ko: string): boolean {
  return placeKindOf(p, ko) !== null;
}

/**
 * 손으로 적은 영어 별칭 → 한글 이름(E94 e94h-place, 2026-12-03 위원장 판정 B). 로마자가 아니라 영어 낱말이라
 * `koreanFormOfRomanized`로는 풀리지 않는 유명한 별칭만 둔다.
 *
 * - 누가 무엇으로: e94h-place 세션이 「외국인 안내서에 흔한 영어 이름」을 기준으로 사람이 적은 표다. AI 번역이나 외부 자료의
 *   복제가 아니라서 원출처가 없다(`NOTICE.md` 대상 아님).
 * - 표에 적은 별칭만 고친다. 장소 이름이 바뀌면(개칭·개방) 그 줄이 낡는다.
 * - 고치는 법: 키는 소문자 영문·숫자만(공백·붙임표 뺌), 값은 카카오 장소 이름 그대로. 값으로 카카오에 다시 물어 이름이
 *   값 자체(또는 값 + 장소 종류 낱말, 그 이름의 역)이고 분류가 지명·명소·역·시장인 항목이 있어야 효과가 있다
 *   (별칭 값과 이름이 정확히 같으면 빌딩 분류도 받는다: 롯데월드타워). 「청와대」는 카카오에 그곳 자체가 없어(사랑채·입구·주차장·같은
 *   이름 고깃집뿐) 넣지 않았다. 「COEX Aquarium」, 「Dongdaemun Market」은 표 없이도 첫 결과가 맞아(코엑스 아쿠아리움, 동대문종합시장)
 *   넣지 않았다. 줄을 더하면 `place-query-ko.test.ts`에 그 질의를 더한다. 값에 괄호 같은 기호가 들어가도 되지만 그대로 비교한다.
 */
const EN_ALIASES: Record<string, string> = {
  seoultower: "N서울타워",
  namsantower: "N서울타워",
  ntower: "N서울타워",
  lotteworld: "롯데월드 어드벤처",
  hanriver: "한강",
  olympicpark: "올림픽공원",
  gyeongbokpalace: "경복궁",
  changdeokpalace: "창덕궁",
  deoksupalace: "덕수궁",
  changgyeongpalace: "창경궁",
  seoulforest: "서울숲",
  lottetower: "롯데월드타워",
};

/** 별칭 표에 있는 검색어의 한글 이름. 없으면 null. */
export function koreanAliasOf(query: string): string | null {
  const key = query.toLowerCase().replace(/[^a-z0-9]/g, "");
  return Object.hasOwn(EN_ALIASES, key) ? EN_ALIASES[key] : null;
}

/**
 * 영어 결과(`primary`)와 한글 재질의 결과(`again`, 겹치는 id 뺌)에서 `placeKindOf`가 고른 항목을 그 순서(지명 그대로, 역, 지명 +
 * 종류 낱말)로 맨 위에 올린다. 영어 결과의 나머지는 순서 그대로 뒤에 두고(떨구지 않는다), 재질의 결과는 올린 항목만 보탠다. 올릴 것이 없으면 null.
 *
 * 역만 찾았고 영어 결과 첫째가 사찰·문화시설·명소이면서 그 이름을 한 어절로 품으면(「Bongeunsa」 → 「대한불교조계종 봉은사」,
 * 분류가 종교라 지명으로 안 잡힌다) 그곳이 본체이니 바꾸지 않는다. `namedPlace`는 지명 항목(역 아님)을 올렸는가다: 역만 올렸으면 호출부가
 * TourAPI 제목 승격을 그대로 돌려, 「Dongnimmun」의 「Dongnimmun Gate (독립문)」이 독립문역 위에 선다.
 */
export function promoteNamedPlaces<T extends { id: string; name: string; category?: string }>(
  primary: T[],
  again: T[],
  ko: string,
  fromAlias = false,
): { places: T[]; namedPlace: boolean } | null {
  const key = ko.replace(/\s+/g, "");
  const ids = new Set(primary.map((p) => p.id));
  const pool = [...primary, ...again.filter((p) => !ids.has(p.id))];
  const of = (kind: string) => pool.filter((p) => placeKindOf(p, key, fromAlias) === kind);
  const [exact, stations, kinds] = [of("exact"), of("station"), of("kind")];
  const hit = [...exact, ...stations, ...kinds];
  if (hit.length === 0) return null;
  const namedPlace = exact.length + kinds.length > 0;
  const first = primary[0];
  if (!namedPlace && first && LANDMARK_CATEGORY.test(first.category ?? "") && first.name.normalize("NFC").split(/\s+/).includes(key)) return null;
  const taken = new Set(hit);
  return { places: [...hit, ...primary.filter((p) => !taken.has(p))], namedPlace };
}
