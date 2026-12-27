/**
 * 화면 `StepList`가 그리는 스텝 항목의 정본 계산(React 비의존).
 *
 * 길찾기 뷰의 도보·자동차 목록과 WebMCP `get_route_steps`·`{mode}:step:{n}` 착지가 **같은
 * 배열**을 읽는다(spec 2026-08-27 §4.3 "문장의 정본") — 두 곳이 각자 계산하면 도구가 돌려준
 * n번 문장과 커서가 착지한 n번 항목이 다른 문장이 될 수 있고, SR 사용자에겐 그 어긋남을
 * 확인할 채널이 없다.
 */
import { formatDistance, joinText } from "./format";
import type { CarRouteBriefing, WalkRouteBriefing } from "./types";

/**
 * 도보 스텝 항목. `omitNoticeStep`이면 서버 `withStepFree`가 스텝 0으로 삽입한
 * `stepFreeNotice` 문장을 떼고, 경유지 인덱스는 서버가 한 칸 민 것의 역연산으로 되돌린다
 * (안 되돌리면 "경유지 도착" 구획이 한 스텝 뒤에 붙는다).
 */
export function walkStepItems(
  briefing: WalkRouteBriefing,
  omitNoticeStep: boolean,
): { items: string[]; waypointIndex: number | undefined } {
  const dropNotice =
    omitNoticeStep &&
    briefing.stepFreeNotice !== undefined &&
    briefing.steps[0]?.description === briefing.stepFreeNotice;
  const steps = dropNotice ? briefing.steps.slice(1) : briefing.steps;
  return {
    items: steps.map((s) => s.description),
    waypointIndex:
      briefing.waypoint === undefined
        ? undefined
        : briefing.waypoint.stepIndex - (dropNotice ? 1 : 0),
  };
}

/**
 * 자동차 스텝 항목 — 한 줄 = 한 객체: 지점명·안내·거리를 joinText로 단일 텍스트에 합친다
 * (과거 em dash·괄호 분절을 제거 — 쉼표 구분이 SR 낭독 정본). 거리 0은 미제공 의미론이라
 * >0일 때만 병기한다.
 */
export function carStepItems(briefing: CarRouteBriefing): string[] {
  const english = briefing.guidanceLang === "en";
  return briefing.guides.map((guide) =>
    carStepLine(
      joinText(guide.name, guide.guidance),
      guide.distanceMeters,
      english,
      guide.guidanceWithDistance && joinText(guide.name, guide.guidanceWithDistance),
    ),
  );
}

/** 영어 구간 문장 재작성(`rewriteNcpInstruction`)이 줄을 시작하는 낱말. 이 낱말로 시작하는 줄만 「In …,」 뒤에서 첫 글자를 내린다. */
const CAR_STEP_LEAD_WORDS = new Set(["Go", "Turn", "Keep", "Make", "Take", "Enter", "Board", "Leave", "Exit", "Merge", "Arrive", "Pay", "At"]);

/**
 * 자동차 구간 줄 하나(E94, Kit `carStepLine`·`:kit` 미러, 공유 fixture `car-step-line.json`). 영어(NCP) 거리는 「이전 안내 지점부터
 * 이 지점까지」라 문장 뒤에 붙이면 「돌고 난 뒤의 거리」로 읽힌다 — 「In {거리}, {문장}」으로 앞에 둔다(위원장 판정 2026-12-02 A).
 * 첫 글자는 우리 재작성 낱말로 시작할 때만 내린다(네이버 원문 그대로인 줄의 장소 이름은 건드리지 않는다). 한국어는 문장 뒤에
 * 붙인다(카카오 폴백의 거리는 서버가 「그 지점 뒤로 갈 거리」로 옮겨 싣는다 — `normalizeRoute`). 거리 0은 미제공이라 붙이지 않는다.
 * 서버가 거리를 넣은 문장(`guidanceWithDistance`)을 실었으면 그 문장이 줄이다.
 */
export function carStepLine(text: string, distanceMeters: number, english: boolean, withDistance: string | undefined): string {
  if (withDistance) return withDistance;
  const distance = distanceMeters > 0 ? formatDistance(distanceMeters) : null;
  if (!english || !distance || !text) return joinText(text, distance);
  const lead = CAR_STEP_LEAD_WORDS.has(text.split(" ")[0]) ? text[0].toLowerCase() + text.slice(1) : text;
  return `In ${distance}, ${lead}`;
}
