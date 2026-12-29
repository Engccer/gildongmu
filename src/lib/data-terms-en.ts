/**
 * 닫힌 집합 자료의 영문 번역표(E94, 진단 `docs/ux-audits/2026-12-02-lang-english.md` 3.2).
 *
 * 서버가 한국어로만 주는 값 가운데 **값의 종류가 정해진 것**만 표로 옮긴다: 서울교통공사 시설 이름의 종류 낱말,
 * 화장실 종류, 버스 종류(서울 TOPIS 코드표·TAGO `routetp`), 서울 문화행사 분류(`CODENAME`)·자치구(`GUNAME`).
 * 찾아오는 길·위치 설명·시간 문구 같은 자유 문장은 번역 수단이 없어 한국어로 둔다(E28 폴백).
 *
 * 계약(`kakao-category.ts`와 같다): 표에 없거나 빈 값이면 `null`이고 소비자는 한국어 원문을 그대로 보인다
 * (조용히 버리지 않는다, 「정보 없음」으로 바꾸지 않는다). 표는 실측 스냅샷이라 새 값은
 * `scripts/verify-data-terms-en.mjs`(실호출)가 알리고, 실측 값 목록 fixture는 `data-terms-en.test.ts`가 잠근다.
 *
 * 소비: 웹은 이 표를 직접 부르고(`prefersEnglish`), iOS·안드로이드는 라우트가 `lang=en`일 때 더하는
 * `*En` 필드를 받는다(Kit에 표를 옮기지 않는다, E27 `lineEn` 선례). 한국어 응답은 바뀌지 않는다.
 */

/** 공백 차이를 같은 값으로 본다(실측 변종: `일반(남,여) / 교통약자(남,여)`의 슬래시 앞뒤 공백). */
function key(v: string): string {
  return v.normalize("NFC").replace(/\s+/g, "");
}

function lookup(table: Record<string, string>, v: string | null | undefined): string | null {
  if (!v) return null;
  const k = key(v);
  return k ? (table[k] ?? null) : null;
}

function keyed(entries: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(entries).map(([ko, en]) => [key(ko), en]));
}

// ─── 서울교통공사 교통약자 시설 이름(wksn `fcltNm`) ───

/**
 * 시설 이름의 종류 낱말. `fcltNm`은 「분류 표지) + 종류 낱말 + 구분자 + 자유 꼬리」다
 * (`승강기)엘리베이터-종로5가 8,9번 출입구 외부#1`). 영문 이름은 종류 낱말 하나이고 표지와 꼬리(역·출구 설명)는
 * 버린다(위원장 판정 2026-12-02: 꼬리는 같은 줄의 위치 필드와 대부분 겹치고, 남는 「외부·내부」·호기 번호보다
 * 한국어가 섞이지 않는 줄이 낫다). 단 위치 필드가 없는 줄(휠체어리프트·무빙워크는 `dtlPstn`이 없다)은 꼬리가 유일한
 * 위치라 남긴다(같은 날 재판정: 「Wheelchair lift, 신당(6) 내부1」 — 빼면 한 역의 여러 대가 같은 줄이 된다). 실측 변종(2026-12-02 전량 3,578행): 표지 없음·`승강)`, 구분자 `-`·`_`·공백,
 * 오타 `에스컬레터`.
 * ⚠ 같은 화면의 묶음 이름(`messages/en.json` `subway.kind.*`)과 같은 낱말을 쓴다 — 한 화면에서 한 시설이 두 이름으로
 * 읽히지 않게(`data-terms-en.test.ts`가 잠근다).
 */
export const METRO_FACILITY_TERMS_EN: Readonly<Record<string, string>> = {
  엘리베이터: "Elevator",
  에스컬레이터: "Escalator",
  에스컬레터: "Escalator",
  휠체어리프트: "Wheelchair lift",
  무빙워크: "Moving walkway",
  대합실화장실: "Concourse restroom",
  승강장화장실: "Platform restroom",
  "전동휠체어 충전설비": "Powered wheelchair charger",
  안전발판: "Platform gap filler",
  수어영상전화기: "Sign-language video phone",
};

/** 긴 낱말부터 대조한다(`에스컬레이터`가 `에스컬레터`보다 먼저). 공백 무시 비교라 키도 공백을 뺀다. */
const METRO_TERM_KEYS = Object.keys(METRO_FACILITY_TERMS_EN)
  .map((ko) => ({ k: key(ko), en: METRO_FACILITY_TERMS_EN[ko] }))
  .sort((a, b) => b.k.length - a.k.length);

/**
 * `fcltNm` → 영문 종류 낱말(`"Elevator"`). `keepTail`(기본값 없음: 줄에 위치 필드가 없을 때 참)이면 꼬리를 원문 그대로
 * 뒤에 붙인다(`"Wheelchair lift, 신당(6) 내부1"`). 종류 낱말을 모르면 `null`.
 * ⚠ 서울교통공사 9종 그룹의 이름에만 쓴다 — 음성유도기 이름은 위치 원문이라 「엘리베이터 앞」처럼 표 낱말로
 * 시작할 수 있다(호출부가 그룹 종류로 가른다).
 */
export function metroFacilityNameEn(name: string | null | undefined, keepTail: boolean): string | null {
  if (!name) return null;
  // 분류 표지 「승강기)」·「건축)」은 앞 몇 글자 안의 닫는 괄호다(역명 괄호 「동묘앞(1)」은 종류 낱말 뒤라 닿지 않는다).
  const body = name.normalize("NFC").trim().replace(/^[^()]{1,4}\)/, "");
  const term = METRO_TERM_KEYS.find(({ k }) => key(body).startsWith(k));
  if (!term) return null;
  if (!keepTail) return term.en;
  // 공백을 무시한 대조라 원문에서 낱말 글자 수만큼(공백 제외) 건너뛰고, 구분자(`-`·`_`·공백)를 뗀 나머지가 꼬리다.
  let i = 0;
  for (let n = 0; n < term.k.length; i++) if (!/\s/.test(body[i])) n++;
  const tail = body.slice(i).replace(/^[\s\-_]+/, "").trim();
  return tail ? `${term.en}, ${tail}` : term.en;
}

/** 화장실 종류(`rstrmInfo`). 실측 3값. */
const RESTROOM_TYPE_EN = keyed({
  "일반(남,여) / 교통약자(남,여)": "Men's and women's, accessible men's and women's",
  "일반(남,여) / 교통약자(남,여,공용)": "Men's and women's, accessible men's, women's and unisex",
  "일반(남,여)": "Men's and women's",
});

export function restroomTypeEn(v: string | null | undefined): string | null {
  return lookup(RESTROOM_TYPE_EN, v);
}

// ─── 버스 종류 ───

/**
 * 서울 TOPIS 코드표(`seoul-bus.ts` `SEOUL_ROUTE_TYPE`)의 한글 값과 TAGO `routetp` 실측값(전국 전 노선, 빈 값은 원문
 * 그대로 빈 값). TAGO 새 서버(2026-12-30)는 간선·지선·급행·순환을 대부분 「일반버스」로 준다.
 */
const BUS_ROUTE_TYPE_EN = keyed({
  간선버스: "Trunk bus",
  지선버스: "Branch bus",
  광역버스: "Inter-regional bus",
  순환버스: "Circular bus",
  마을버스: "Maeul (village) bus",
  공항버스: "Airport bus",
  일반버스: "Standard bus",
  좌석버스: "Seated bus",
  직행좌석버스: "Direct seated bus",
  급행버스: "Express bus",
  광역급행버스: "Metropolitan express bus",
  시외버스: "Intercity bus",
  "일반형 시외버스": "Standard intercity bus",
  "직행형 시외버스": "Direct intercity bus",
  "농어촌(일반)버스": "Rural bus",
  "농어촌(좌석)버스": "Rural seated bus",
  외곽버스: "Suburban bus",
  심야버스: "Late-night bus",
  첨단버스: "Cheomdan bus",
  마중버스: "Majung bus",
});

export function busRouteTypeEn(v: string | null | undefined): string | null {
  return lookup(BUS_ROUTE_TYPE_EN, v);
}

// ─── 서울 문화행사(`culturalEventInfo`) ───

/** 분류(`CODENAME`) 실측 17값(2026-12-02, 전량 19,774행). */
const CULTURE_CATEGORY_EN = keyed({
  "교육/체험": "Education and experience",
  "전시/미술": "Exhibition and art",
  클래식: "Classical music",
  콘서트: "Concert",
  기타: "Other",
  "축제-문화/예술": "Festival (culture and arts)",
  연극: "Theater",
  국악: "Korean traditional music",
  "뮤지컬/오페라": "Musical and opera",
  무용: "Dance",
  "독주/독창회": "Solo recital",
  영화: "Film",
  "축제-기타": "Festival (other)",
  "축제-전통/역사": "Festival (tradition and history)",
  "축제-자연/경관": "Festival (nature and scenery)",
  "축제-시민화합": "Festival (community)",
  "축제-관광/체육": "Festival (tourism and sports)",
});

export function cultureCategoryEn(v: string | null | undefined): string | null {
  return lookup(CULTURE_CATEGORY_EN, v);
}

/** 서울 25개 자치구(`GUNAME`). 서울시 공식 로마자. 실측 25값 + 빈 값 115행(빈 값은 원문 그대로). */
const SEOUL_DISTRICT_EN = keyed({
  종로구: "Jongno-gu",
  중구: "Jung-gu",
  용산구: "Yongsan-gu",
  성동구: "Seongdong-gu",
  광진구: "Gwangjin-gu",
  동대문구: "Dongdaemun-gu",
  중랑구: "Jungnang-gu",
  성북구: "Seongbuk-gu",
  강북구: "Gangbuk-gu",
  도봉구: "Dobong-gu",
  노원구: "Nowon-gu",
  은평구: "Eunpyeong-gu",
  서대문구: "Seodaemun-gu",
  마포구: "Mapo-gu",
  양천구: "Yangcheon-gu",
  강서구: "Gangseo-gu",
  구로구: "Guro-gu",
  금천구: "Geumcheon-gu",
  영등포구: "Yeongdeungpo-gu",
  동작구: "Dongjak-gu",
  관악구: "Gwanak-gu",
  서초구: "Seocho-gu",
  강남구: "Gangnam-gu",
  송파구: "Songpa-gu",
  강동구: "Gangdong-gu",
});

export function seoulDistrictEn(v: string | null | undefined): string | null {
  return lookup(SEOUL_DISTRICT_EN, v);
}

// ─── 서울교통공사 시설 층(`floors`) ───

/**
 * 층 표기 한 조각(`floorRange`·`stnFlr` 원문, 2026-12-02 wksn 전량 실측): 구분 낱말 `지하`·`지상`(없을 수 있다) + 층 코드
 * `B1`(지하 층)·`BM1`(지하 중층)·`M1`(중층)·`F3`·`1`(지상 층). 범위는 `~`로 잇는다(`지하B1~지상1`).
 * 낱말은 위원장 확정(2026-12-02). `BM`은 뜻을 확인하지 못해 옮기지 않고 코드 그대로 둔다(「지하」도 붙이지 않는다).
 */
function floorEn(seg: string): string | null {
  const m = seg.match(/^(지하|지상)?(BM|B|M|F)?(\d+)$/);
  if (!m) return null;
  const [, side, code, n] = m;
  if (code === "BM") return `BM${n}`;
  if (code === "M") return `Mezzanine ${n}`;
  if (code === "B" || (!code && side === "지하")) return `Basement ${n}`;
  return `Floor ${n}`;
}

/**
 * 시설 층 표기 → 영문(`"지하B1~지상1"` → `"Basement 1 to Floor 1"`). 한 조각이라도 모르는 꼴이면 `null`
 * (소비자는 한국어 원문을 그대로 보인다 — 반쯤 옮긴 표기를 만들지 않는다).
 */
export function metroFloorsEn(v: string | null | undefined): string | null {
  if (!v) return null;
  const segs = v.normalize("NFC").replace(/\s+/g, "").split("~").map(floorEn);
  return segs.every((s): s is string => s !== null) ? segs.join(" to ") : null;
}
