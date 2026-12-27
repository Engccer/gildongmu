"use client";

import { useEffect, useState } from "react";
import { composeLiveLine, noticeLifetimeMs, type LiveNotice } from "@/lib/live-notice";

const NONE: LiveNotice = { text: "", stays: false };

const keyOf = (notice: LiveNotice) => `${notice.seq ?? 0}|${notice.stays}|${notice.text}`;

/** 이 통지가 수명을 다했는가. 문장·부류·순번 중 하나라도 바뀌면 새 통지라 처음부터 다시 센다. */
function useExpired(notice: LiveNotice): boolean {
  const lifetime = noticeLifetimeMs(notice);
  const key = keyOf(notice);
  const [expiredKey, setExpiredKey] = useState<string | null>(null);
  // 렌더 단계 리셋(useRevealMore 동형) — 남겨 두면 다른 문장을 거쳐 돌아온 같은 문장이 처음부터 빈칸이다.
  if (expiredKey !== null && expiredKey !== key) setExpiredKey(null);
  useEffect(() => {
    if (lifetime === null) return;
    const timer = setTimeout(() => setExpiredKey(key), lifetime);
    return () => clearTimeout(timer);
  }, [key, lifetime]);
  return expiredKey === key;
}

/**
 * 보이는 통지 줄 공용 훅(A94). `live`는 화면이 가진 live region에, `standing`은 있으면 그 줄 바로 뒤의 평문에 그린다
 * (`posted`를 쓰는 화면만 생긴다). region은 만들지 않는다 — 창구는 화면이 소유한다(A40).
 */
export function useLiveNotice(base: LiveNotice, posted: LiveNotice = NONE): { live: string; standing: string } {
  const baseExpired = useExpired(base);
  const postedExpired = useExpired(posted);
  // 비워진 게시는 그때 덮여 있던 문장만 덮는다. 그 뒤에 바뀐 화면 문장은 새 통지라 게시가 없는 것으로 본다 — 계속 덮으면
  // 게시자가 문장을 거둘 때까지 새 실패가 낭독되지 않는다.
  const covering = posted.text !== "" && postedExpired;
  const baseKey = keyOf(base);
  const [covered, setCovered] = useState<string | null>(null);
  const [released, setReleased] = useState(false);
  if (covering ? covered === null : covered !== null) {
    setCovered(covering ? baseKey : null);
    setReleased(false);
  } else if (covering && !released && covered !== baseKey) setReleased(true);
  return composeLiveLine(base, baseExpired, released ? NONE : posted, postedExpired);
}
