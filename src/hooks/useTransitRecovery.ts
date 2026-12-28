"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { withBudget } from "@/lib/abort-budget";
import { prefersEnglish } from "@/lib/data-locale";
import { awaitGeolocation } from "@/lib/geolocation";
import type { GuideTripPlace } from "@/lib/guide-trip";
import type { TransitGuideLeg } from "@/lib/transit-guide";
import { transitRecoveryOrigin, transitRecoveryRoute } from "@/lib/transit-recovery";
import { fetchTransitRoute } from "@/lib/transit-route-client";
import type { Coord, TransitRoute } from "@/lib/types";

/** 조회에 직렬로 끼는 요청이라 상한을 둔다. 넘으면 실패로 말하고 다시 시도할 수 있다. */
const RECOVERY_FETCH_TIMEOUT_MS = 15_000;

/** 조회 실패, 위치 없음, 경로 0건, 안내할 수 있는 경로 0은 서로 다른 결과다. */
export type TransitRecoveryFailure = "noLocation" | "fetchFailed" | "noRoute" | "noGuidable";

export type TransitRecoveryStep =
  /** 어디까지 다시 찾을지 묻는다(하차 역을 지정한 복합 경로만). */
  | { kind: "goal"; ends: GuideTripPlace[] }
  /** 지금 있는 역을 묻는다(지하철). */
  | { kind: "station"; end: GuideTripPlace }
  /** 목록에 없는 역을 검색한다. */
  | { kind: "search"; end: GuideTripPlace }
  | { kind: "loading"; end: GuideTripPlace; station: Coord | null }
  | { kind: "failed"; end: GuideTripPlace; station: Coord | null; reason: TransitRecoveryFailure };

/**
 * 「여기서 다시 길찾기」의 조작(E78·E97 D7). 지하철은 지금 있는 역을 묻고, 버스는 새로 측위한다. 앱은 출발점을 추정하지 않는다.
 * 묻고 찾는 동안에는 `setHeld(true)`로 안내의 조회와 통지를 멈춘다 — 이미 틀렸다고 말한 안내가 질문에 섞이지 않게.
 */
export function useTransitRecovery(options: {
  locale: string;
  setHeld: (held: boolean) => void;
  /** 받은 경로로 갈아 끼운다. */
  onRoute: (route: TransitRoute, end: GuideTripPlace) => void;
}) {
  const [step, setStep] = useState<TransitRecoveryStep | null>(null);
  /** 늦게 온 응답을 버리는 표. 거두거나 다른 조작을 하면 끊는다. */
  const abortRef = useRef<AbortController | null>(null);
  /** 묻기 시작할 때 굳힌 구간 — 역 목록과 출발점 방식이 읽는다. */
  const [leg, setLeg] = useState<TransitGuideLeg | null>(null);
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  useEffect(() => () => abortRef.current?.abort(), []);

  /** 다른 조작이 이겼다 — 질문·조회·결과를 모두 거둔다. 안내의 멈춤은 그 조작이 푼다. */
  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStep(null);
  }, []);

  const search = useCallback(async (end: GuideTripPlace, station: Coord | null) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    optionsRef.current.setHeld(true);
    setStep({ kind: "loading", end, station });
    const fail = (reason: TransitRecoveryFailure) => {
      optionsRef.current.setHeld(false);
      setStep({ kind: "failed", end, station, reason });
    };
    let origin = station;
    if (!origin) {
      const geo = await awaitGeolocation({ force: true });
      if (controller.signal.aborted) return;
      if (geo.status !== "ready") return fail("noLocation");
      origin = { lat: geo.coords.lat, lng: geo.coords.lng };
    }
    if (!end.coord) return fail("noRoute");
    try {
      const outcome = await fetchTransitRoute(
        origin,
        end.coord,
        prefersEnglish(optionsRef.current.locale) ? "en" : "ko",
        withBudget(controller.signal, RECOVERY_FETCH_TIMEOUT_MS),
      );
      if (controller.signal.aborted) return;
      if (outcome.kind === "error") return fail("fetchFailed");
      if (outcome.kind !== "done") return fail("noRoute");
      const route = transitRecoveryRoute(outcome.result);
      if (!route) return fail("noGuidable");
      setStep(null);
      optionsRef.current.onRoute(route, end);
    } catch {
      if (!controller.signal.aborted) fail("fetchFailed");
    }
  }, []);

  const askOrigin = useCallback(
    (end: GuideTripPlace, from: TransitGuideLeg) => {
      if (transitRecoveryOrigin(from) === "deviceFix") return void search(end, null);
      // 정차역을 모르는 구간은 목록이 비므로 검색부터.
      setStep({ kind: from.viaStops.length > 0 ? "station" : "search", end });
    },
    [search],
  );

  /** `ends`가 둘이면 어디까지인지부터 묻는다. */
  const begin = useCallback(
    (from: TransitGuideLeg, ends: GuideTripPlace[]) => {
      abortRef.current?.abort();
      optionsRef.current.setHeld(true);
      setLeg(from);
      if (ends.length > 1) setStep({ kind: "goal", ends });
      else askOrigin(ends[0], from);
    },
    [askOrigin],
  );

  const cancel = useCallback(() => {
    reset();
    optionsRef.current.setHeld(false);
  }, [reset]);

  return {
    step,
    leg,
    /** 묻거나 찾는 중 — 자동 넘김이 멈추고 다른 버튼을 감춘다. 결과가 나온 뒤는 아니다. */
    pending: step !== null && step.kind !== "failed",
    begin,
    pickGoal: (end: GuideTripPlace) => leg && askOrigin(end, leg),
    findStation: (end: GuideTripPlace) => setStep({ kind: "search", end }),
    search,
    cancel,
    reset,
  };
}
