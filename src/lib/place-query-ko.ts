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

/** 이름이 그 지명 자체인가: 한글 형태 그대로, 한글 형태 + 장소 종류 낱말, 또는 그 이름의 역(「명동역 4호선」). 분류도 지명·명소·역·시장이어야 한다. */
export function namesThePlace(p: { name: string; category?: string }, ko: string): boolean {
  if (!PLACE_CATEGORY.test(p.category ?? "")) return false;
  const name = p.name.normalize("NFC").replace(/\s+/g, " ").trim();
  if (new RegExp(`^${ko}역( \\S+)?$`).test(name)) return true;
  const compact = name.replace(/\s+/g, "");
  return compact === ko || PLACE_KIND_SUFFIXES.some((s) => compact === ko + s);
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
 *   (「청와대」는 표에 있어도 그런 항목이 없어 지금은 효과가 없다). 줄을 더하면 `place-query-ko.test.ts`에 그 질의를 더한다.
 */
const EN_ALIASES: Record<string, string> = {
  seoultower: "N서울타워",
  namsantower: "N서울타워",
  ntower: "N서울타워",
  lotteworld: "롯데월드 어드벤처",
  bluehouse: "청와대",
  hanriver: "한강",
  olympicpark: "올림픽공원",
  gyeongbokpalace: "경복궁",
  changdeokpalace: "창덕궁",
  deoksupalace: "덕수궁",
  changgyeongpalace: "창경궁",
  seoulforest: "서울숲",
  lottetower: "롯데월드타워",
  coexaquarium: "코엑스아쿠아리움",
  dongdaemunmarket: "동대문시장",
};

/** 별칭 표에 있는 검색어의 한글 이름. 없으면 null. */
export function koreanAliasOf(query: string): string | null {
  return EN_ALIASES[query.toLowerCase().replace(/[^a-z0-9]/g, "")] ?? null;
}

/**
 * 영어 결과(`primary`)와 한글 재질의 결과(`again`, 겹치는 id 뺌)에서 이름이 그 지명 자체인 항목을 맨 위로 올린다.
 * 나머지는 원래 순서를 지키고, 건수는 영어 결과 건수(올린 항목이 더 많으면 그 수)로 자른다. 올릴 항목이 없으면 null.
 */
export function promoteNamedPlaces<T extends { id: string; name: string; category?: string }>(
  primary: T[],
  again: T[],
  ko: string,
): T[] | null {
  const key = ko.replace(/\s+/g, "");
  const ids = new Set(primary.map((p) => p.id));
  const pool = [...primary, ...again.filter((p) => !ids.has(p.id))];
  const hit = pool.filter((p) => namesThePlace(p, key));
  if (hit.length === 0) return null;
  return [...hit, ...pool.filter((p) => !namesThePlace(p, key))].slice(0, Math.max(primary.length, hit.length));
}
