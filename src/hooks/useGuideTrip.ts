"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { GuideTrip } from "@/lib/guide-trip";

/** 안내 전체의 문맥을 드는 자리(E97 D2). `get`은 타이머·콜백이 렌더를 기다리지 않고 읽는 최신 값이다. */
export interface GuideTripStore {
  trip: GuideTrip | null;
  get: () => GuideTrip | null;
  set: (next: GuideTrip) => void;
  update: (change: (trip: GuideTrip) => GuideTrip) => void;
}

export function useGuideTrip(initial: () => GuideTrip | null): GuideTripStore {
  const [trip, setTrip] = useState(initial);
  const ref = useRef(trip);
  const get = useCallback(() => ref.current, []);
  const set = useCallback((next: GuideTrip) => {
    ref.current = next;
    setTrip(next);
  }, []);
  const update = useCallback(
    (change: (trip: GuideTrip) => GuideTrip) => {
      if (ref.current) set(change(ref.current));
    },
    [set],
  );
  return useMemo(() => ({ trip, get, set, update }), [trip, get, set, update]);
}
