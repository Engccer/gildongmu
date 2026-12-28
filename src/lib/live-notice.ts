/**
 * 화면에 보이는 통지 줄의 수명 규칙(접근성 헌장 §5, A94) — React 비의존.
 *
 * 통지 줄에는 두 부류가 섞인다. **지난 일**(「결과 3건」, 「안내를 종료했습니다」)은 그대로 두면 가상 커서로 읽을 때
 * 지금 상태처럼 들리므로 10초 뒤에 비운다. **지금 상태**(조회 중, 그 화면에 다른 표시가 없는 실패·「없음」·권한 안내)는
 * 지우면 화면에서 상태를 구분할 수 없으므로 그 상태가 끝날 때까지 남긴다(`stays`).
 */
export const LIVE_NOTICE_CLEAR_MS = 10_000;

export interface LiveNotice {
  text: string;
  /** 지금 상태를 말하는 문장이면 참 — 시간으로 비우지 않는다. */
  stays: boolean;
  /** 같은 문장을 다시 통지할 때 올리는 순번. 문장만으로 새 통지가 드러나면 없어도 된다. */
  seq?: number;
}

/** 이 문장을 몇 ms 뒤에 비우는가. null이면 비우지 않는다. */
export function noticeLifetimeMs(notice: LiveNotice): number | null {
  return notice.text && !notice.stays ? LIVE_NOTICE_CLEAR_MS : null;
}

/**
 * 화면 상태에서 만든 문장(`base`)과 그 위에 게시한 문장(`posted`)을 한 줄로 합친다. 게시가 있으면 그것이 덮는다.
 * 게시가 비워진 뒤 덮여 있던 상태 문장은 `standing`으로 돌려준다 — live region에 되돌려 놓으면 비우는 순간 다시
 * 낭독되므로, 화면은 이것을 통지 줄 **밖의** 평문으로 그린다.
 */
export function composeLiveLine(
  base: LiveNotice,
  baseExpired: boolean,
  posted: LiveNotice,
  postedExpired: boolean,
): { live: string; standing: string } {
  if (!posted.text) return { live: baseExpired ? "" : base.text, standing: "" };
  if (!postedExpired) return { live: posted.text, standing: "" };
  return { live: "", standing: base.stays ? base.text : "" };
}
