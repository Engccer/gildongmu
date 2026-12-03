/**
 * 서울교통공사 시설 위치(`dtlPstn`·`bgngFlrDtlPstn`)와 에스컬레이터 방향(`upbdnbSe`)의 영문(E94 e94h-facility).
 *
 * 위원장 판정(2026-12-03): 꼴이 정해진 것만 옮긴다 — 출입구 번호, 승강장 문 위치, 고객안전실, 대합실,
 * 에스컬레이터 상행·하행, 그리고 그 낱말로만 된 「8,9번 출입구 사이」. 역마다 다른 자유 문장은 한국어로 둔다. **값은 통째로 옮기거나 통째로 둔다**:
 * 아래 꼴에 값 전체가 맞을 때만 옮기고, 한 조각이라도 모르면 `null`(소비자는 한국어 원문을 그대로 보인다).
 * 판정 ⓑ(같은 날 저녁)로 환승통로(「Transfer passage」 + 노선·방향 역·문 위치), 출입구가 붙은 대합실
 * (「Concourse near Exit 3」), 아이센터(「Information center」, 서울교통공사 공식 영문 표기는 확인하지 못함)를 더했다.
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
// 위원장 판정 ⓑ(2026-12-03 저녁): 환승통로·대합실과 출입구·아이센터.
const ST = String.raw`([가-힣][가-힣0-9]*)(?:\((\d)\))?`;
const TRANSFER_LINE_RE = /^환승통로\((\d)호선 ?방면\)$/;
const TRANSFER_LINES2_RE = /^환승통로\((\d), ?(\d)호선 ?방면\)$/;
const TRANSFER_LINE_ST_RE = new RegExp(String.raw`^환승통로\((\d)호선 ${ST} ?방면\)$`);
const TRANSFER_ST_RE = new RegExp(String.raw`^환승통로\(${ST} ?방면\)$`);
const TRANSFER_DOOR_RE = new RegExp(String.raw`^환승통로\(${DOOR}\)$`);
const TRANSFER_DOORS2_RE = new RegExp(String.raw`^환승통로\(${DOOR} ?,? ?${DOOR}\)$`);
const CONCOURSE_INNER_RE = /^대합실\((.+)\)$/;

/** 낱말 하나로 된 위치. 키는 공백을 뺀 값이다(실측 「고객 안전실」 2건). */
const WORD_EN: Record<string, string> = {
  고객안전실: "Customer safety office",
  아이센터: "Information center",
  대합실: "Concourse",
};

function doorEn(station: string, line: string | undefined, door: string, lookup: StationNameEnLookup): string | null {
  const en = lookup(station, line ? `${line}호선` : undefined);
  return en ? `door ${door} toward ${en}` : null;
}

function stationEn(name: string, line: string | undefined, lookup: StationNameEnLookup): string | null {
  return lookup(name, line ? `${line}호선` : undefined);
}

/** 「환승통로(…)」 → 「Transfer passage …」. 꼴 밖이거나 역 이름을 못 옮기면 `null`. */
function transferEn(s: string, lookup: StationNameEnLookup): string | null {
  let m = TRANSFER_LINE_RE.exec(s);
  if (m) return `Transfer passage to Line ${m[1]}`;
  m = TRANSFER_LINES2_RE.exec(s);
  if (m) return `Transfer passage to Lines ${m[1]} and ${m[2]}`;
  m = TRANSFER_LINE_ST_RE.exec(s);
  if (m) {
    const en = stationEn(m[2], m[3] ?? m[1], lookup);
    return en ? `Transfer passage to Line ${m[1]} toward ${en}` : null;
  }
  m = TRANSFER_ST_RE.exec(s);
  if (m) {
    const en = stationEn(m[1], m[2], lookup);
    return en ? `Transfer passage toward ${en}` : null;
  }
  m = TRANSFER_DOOR_RE.exec(s);
  if (m) {
    const d = doorEn(m[1], m[2], m[3], lookup);
    return d ? `Transfer passage at ${d}` : null;
  }
  m = TRANSFER_DOORS2_RE.exec(s);
  if (m) {
    const a = doorEn(m[1], m[2], m[3], lookup);
    const b = doorEn(m[4], m[5], m[6], lookup);
    return a && b ? `Transfer passage at ${a} and ${b}` : null;
  }
  return null;
}

/** 시설 위치 → 영문. 꼴 밖이거나 역 이름을 못 옮기면 `null`. */
export function metroLocationEn(v: string | null | undefined, lookup: StationNameEnLookup): string | null {
  if (!v) return null;
  const s = v.normalize("NFC").trim();
  if (s.startsWith("환승통로")) return transferEn(s, lookup);
  // 「대합실(2,3번 출입구)」: 괄호 안이 출입구 꼴(번호 하나·둘·사이)일 때만 「Concourse near Exits 2 and 3」,
  // 사이 꼴은 「Concourse between Exits 1 and 2」. 쉼표로 잇지 않는다 — 줄 전체가 쉼표로 이어져 두 항목처럼 들린다(판정 5).
  const c = CONCOURSE_INNER_RE.exec(s);
  if (c) {
    const inner = c[1].trim();
    const exit = EXIT_RE.test(inner) || EXITS2_RE.test(inner) || BETWEEN_EXITS_RE.test(inner) ? metroLocationEn(inner, lookup) : null;
    if (!exit) return null;
    return exit.startsWith("between ") ? `Concourse ${exit}` : `Concourse near ${exit}`;
  }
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
