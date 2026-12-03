/**
 * 서울교통공사 시설 위치(`dtlPstn`·`bgngFlrDtlPstn`)와 에스컬레이터 방향(`upbdnbSe`)의 영문(E94 e94h-facility).
 *
 * 위원장 판정(2026-12-03): 꼴이 정해진 것만 옮긴다 — 출입구 번호, 승강장 문 위치, 고객안전실, 대합실,
 * 에스컬레이터 상행·하행, 그리고 그 낱말로만 된 「8,9번 출입구 사이」. 역마다 다른 자유 문장은 한국어로 둔다. **값은 통째로 옮기거나 통째로 둔다**:
 * 아래 꼴에 값 전체가 맞을 때만 옮기고, 한 조각이라도 모르면 `null`(소비자는 한국어 원문을 그대로 보인다).
 * 꼴은 원천 전량(2026-12-03, 3,578행)에서 센 것이다.
 *
 * 역 이름 영문은 호출부가 넘기는 조회(`StationNameEnLookup`)로 얻는다 — 역 seed는 서버 전용이라 이 파일은
 * seed를 import하지 않는다(웹은 라우트의 `locationEn`을 받는다). 조회가 `null`이면 그 값은 한국어로 둔다.
 */

/** 역 이름(한국어) → 영문. `lineHint`는 「동대문(1)」의 괄호 번호를 `1호선`으로 넘긴다. 모르거나 둘 이상이면 `null`. */
export type StationNameEnLookup = (name: string, lineHint?: string) => string | null;

const NUM = String.raw`\d{1,2}(?:-\d{1,2})?`;
const EXIT_RE = new RegExp(String.raw`^(${NUM})번 ?출입구$`);
const EXITS2_RE = new RegExp(String.raw`^(${NUM}) ?, ?(${NUM})번 ?출입구$`);
const BETWEEN_EXITS_RE = new RegExp(String.raw`^(${NUM}) ?, ?(${NUM})번 ?출입구 ?사이$`);
// 「시청 방면5-1」: 역 이름(한글·숫자, 「동대문(1)」처럼 노선 번호 괄호가 붙을 수 있다) + 방면 + 칸-문.
const DOOR = String.raw`([가-힣][가-힣0-9]*)(?:\((\d)\))? ?방면 ?(\d{1,2}-\d)`;
const DOOR_RE = new RegExp(String.raw`^${DOOR}$`);
const DOORS2_RE = new RegExp(String.raw`^${DOOR} ?, ?${DOOR}$`);

/** 낱말 하나로 된 위치. 키는 공백을 뺀 값이다(실측 「고객 안전실」 2건). */
const WORD_EN: Record<string, string> = {
  고객안전실: "Customer safety office",
  대합실: "Concourse",
};

function doorEn(station: string, line: string | undefined, door: string, lookup: StationNameEnLookup): string | null {
  const en = lookup(station, line ? `${line}호선` : undefined);
  return en ? `door ${door} toward ${en}` : null;
}

/** 시설 위치 → 영문. 꼴 밖이거나 역 이름을 못 옮기면 `null`. */
export function metroLocationEn(v: string | null | undefined, lookup: StationNameEnLookup): string | null {
  if (!v) return null;
  const s = v.normalize("NFC").trim();
  const word = WORD_EN[s.replace(/\s+/g, "")];
  if (word) return word;
  let m = EXIT_RE.exec(s);
  if (m) return `Exit ${m[1]}`;
  m = EXITS2_RE.exec(s);
  if (m) return `Exits ${m[1]} and ${m[2]}`;
  m = BETWEEN_EXITS_RE.exec(s);
  if (m) return `between Exits ${m[1]} and ${m[2]}`;
  m = DOOR_RE.exec(s);
  if (m) {
    const d = doorEn(m[1], m[2], m[3], lookup);
    return d ? `at ${d}` : null;
  }
  m = DOORS2_RE.exec(s);
  if (m) {
    const a = doorEn(m[1], m[2], m[3], lookup);
    const b = doorEn(m[4], m[5], m[6], lookup);
    return a && b ? `at ${a} and ${b}` : null;
  }
  return null;
}

const ESCALATOR_DIRECTION_EN: Record<string, string> = {
  상행: "Going up",
  하행: "Going down",
};

/** 에스컬레이터 방향(`upbdnbSe`, 실측 「상행」「하행」·빈 값) → 영문. 그 밖은 `null`. */
export function escalatorDirectionEn(v: string | null | undefined): string | null {
  return v ? (ESCALATOR_DIRECTION_EN[v.trim()] ?? null) : null;
}
