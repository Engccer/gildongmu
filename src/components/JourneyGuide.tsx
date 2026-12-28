"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { Coord, EgressOption, JourneyVariant } from "@/lib/types";
import { SegmentedBeacon, SegmentViewButtons, useSegmentText, useSegmentView, ViewedSegment } from "./GuideSegmentView";
import { GuidePanel } from "./GuidePanel";
import { TransitGuidePanel, type TransitPanelJourney } from "./TransitGuidePanel";
import { useGuideTrip } from "@/hooks/useGuideTrip";
import { guideGuidedSegment, guideSegmentIndex } from "@/lib/guide-segments";
import { segmentJourneyStage, tripSegments, type GuideTrip } from "@/lib/guide-trip";
import { buildTransitGuideRoute } from "@/lib/transit-guide";
import {
  claimGuideSession,
  hasActiveGuideSession,
  isGuideSessionOwner,
  releaseGuideSession,
} from "@/lib/guide-session-store";
import { getGeolocationSnapshot } from "@/lib/geolocation";
import { haversineMeters } from "@/lib/geo";
import { displayStationName } from "@/lib/journey/display";
import { alightsAtBusStop, boardsAtBusStop } from "@/lib/journey/journey-lines";
import {
  JOURNEY_ACCESS_WALK_MIN_M,
  JOURNEY_BRIDGE_DELAY_MS,
  JOURNEY_HANDOFF_DELAY_MS,
  JOURNEY_STALE_TRANSITION_MS,
  journeyStart,
  journeyStep,
  journeyToken,
  type JourneyEvent,
  type JourneyShape,
  type JourneyStage,
  type JourneyState,
  type JourneyToken,
} from "@/lib/journey/journey-step";

/** 안내 시작 때 굳히는 여정 계획(결과 화면에서 고른 변형·출구의 스냅숏). */
export interface JourneyGuidePlan {
  variant: JourneyVariant;
  /** 고른 출구·승강장(하차 쪽을 지정하지 않았으면 null). */
  egress: EgressOption | null;
  alightDesignated: boolean;
  dest: Coord;
  destLabel: string;
  /** 위 이름의 라틴 표기(끝점 `labelRoman`). 모르면 null — 단계 안내가 비-ko 화면에서 이 이름을 말한다(E94). */
  destRoman: string | null;
}

let journeySeq = 0;

/** 결과 화면의 스냅숏으로 안내 전체의 문맥을 만든다(E97 D2). 안내 경로로 바꿀 수 없는 대중교통이면 null. */
function journeyTrip(plan: JourneyGuidePlan, shape: JourneyShape): GuideTrip | null {
  const { variant, egress } = plan;
  const route = buildTransitGuideRoute(variant.transit);
  if (!route) return null;
  const dest = { name: plan.destLabel, roman: plan.destRoman, coord: plan.dest };
  const alight = variant.alightStation;
  const minutes = (b: { durationSeconds: number } | undefined) => (b ? Math.round(b.durationSeconds / 60) : null);
  return {
    route,
    journey: {
      boardLabel: journeyBoardLabel(variant),
      taxiInMinutes: minutes(variant.taxiIn),
      egressLabel: egress?.placeName ?? "",
      taxiOutMinutes: minutes(egress?.taxiOut),
    },
    shape,
    transitEnd:
      plan.alightDesignated && alight
        ? {
            name: alightsAtBusStop(variant) ? alight.name : `${displayStationName(alight.name)}역`,
            roman: null,
            coord: alight.coord,
          }
        : dest,
    finalDest: dest,
    accessible: false,
    lastRide: null,
  };
}

function journeyBoardLabel(variant: JourneyVariant): string {
  const board = variant.boardStation;
  if (!board) return "";
  return boardsAtBusStop(variant) ? board.name : `${displayStationName(board.name)}역`;
}

/**
 * 여정 이어 안내(E70-f spec `2026-11-02-e70-web-journey-design.md` §7). 택시(자동차 승객) → 접근 도보 → 대중교통 → 출구 도보 →
 * 택시를 **한 컴포넌트 안에서** 이어 붙인다 — 웹엔 앱 수명 코디네이터가 없어 여정 상태·준비 타이머·단계 패널을 이 컴포넌트가
 * 소유한다. 전이는 Kit `journeyStep`의 미러(`journey-step.ts`)가 정하고, 모든 사건은 자기가 관측한 token을 들고 와 낡은 사건은
 * 버려진다.
 *
 * 점유(§7.1): 단계 세션이 도는 동안은 그 세션이 `guide-session-store`를 claim한다. 사이 상태(준비·실패)에는 세션이 없으므로
 * 이 컴포넌트가 자기 중지 함수를 claim해 둔다 — 다른 안내 시작·목적지 편집(`stopActiveGuideSession`)이 여정을 끝낸다. 단계를
 * 시작하기 직전엔 그 claim을 **동기로** 놓는다(자식 패널의 claim이 이 여정을 끝내지 않게 — 자식 effect가 부모보다 먼저 돈다).
 *
 * 통지는 화면 단일 창구(`announce`, A40) 하나다. 단계 사이에 새 문장을 더하지 않는다 — 다음 세션의 시작 통지가 전환을 말한다.
 *
 * 도착 판정이 다음 단계로 넘기고, 판정이 닿지 않으면 사용자가 구간을 골라 시작한다(E97 D3). 「자동차에서 내렸어요」 같은 선언 버튼은
 * 없다. 어느 단계에서든 앞뒤 구간을 볼 수 있고, 하차 역을 지정하지 않았으면 말미 도보까지 대중교통 패널이 이어 안내한다.
 */
export function JourneyGuide({
  plan,
  announce,
  onFinished,
}: {
  plan: JourneyGuidePlan;
  announce: (text: string, lang?: "ko", stays?: boolean) => void;
  /** 여정이 끝났다(어느 갈래든). */
  onFinished: () => void;
}) {
  const t = useTranslations("journey");
  const tBeacon = useTranslations("beacon");
  const tGuide = useTranslations("guide");
  const tDirections = useTranslations("directions");
  const tTransit = useTranslations("transitGuide");
  const tRoute = useTranslations("route.transit");
  const { segmentSummary } = useSegmentText();

  const shape: JourneyShape = {
    startsWithTaxi: plan.variant.taxiIn !== undefined && plan.variant.boardStation !== undefined,
    alightDesignated: plan.alightDesignated,
    hasEgressWalk: plan.alightDesignated && plan.egress !== null && plan.egress.kind !== "none",
  };
  const store = useGuideTrip(() => journeyTrip(plan, shape));
  const trip = store.trip;
  /** 대중교통 단계를 이 구간부터 시작한다 — 사용자가 고른 시작이 아니면 null. */
  const [startAt, setStartAt] = useState<TransitPanelJourney["startAt"]>(null);
  const [state, setState] = useState<JourneyState | null>(() => journeyStart(String(++journeySeq), shape));
  const stateRef = useRef(state);
  /** 사이 상태로 들어온 사건 — 준비 지연(첫 시작·재시도 0, 도착·시작 실패 문장 뒤 2.5초, 그 밖 600ms)을 가른다. */
  const lastEventRef = useRef<JourneyEvent | "segmentStart" | null>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  // 시작 상태(준비 중)는 [안내 시작] 버튼이 사라지며 들어온다 — 첫 커밋에서도 상태 문장으로 착지한다(리뷰 m4).
  // `ifLost`는 도착 판정이 넘긴 전이다: 사용자가 누른 것이 아니므로 커서가 갈 곳을 잃었을 때만 옮긴다.
  const focusStatusRef = useRef<"always" | "ifLost" | null>("always");
  /** 단계 패널의 [안내 중지]를 누른 직후의 "ended"를 사용자 중지로 읽는다(§7.3). */
  const userStopRef = useRef(false);

  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  });

  // 사이 상태 동안 들고 있는 claim의 중지 함수 — 다른 세션 시작·목적지 편집이 부르면 여정을 끝낸다.
  const [occupyStop] = useState(() => () => {
    const s = stateRef.current;
    if (!s || s.phase.kind === "running") return;
    stateRef.current = null;
    setState(null);
    onFinishedRef.current();
  });

  /**
   * 사건 하나를 전이 표에 넣는다. ⚠ **지금 상태(`stateRef`)를 다른 무엇보다 먼저 커밋한다**(리뷰 B1): 웹 `useRouteGuide.stop()`은
   * 저장소를 놓기 전에 `onSessionEnd("ended")`를 부르므로, 상태를 늦게 커밋하면 그 재진입 사건이 같은 token으로 다시 전이한다.
   *
   * 사이 상태의 점유 claim은 여기서 하지 않고 아래 effect가 한다 — 앞 단계 패널의 언마운트 정리(그 세션의 release)가 부모 effect보다
   * 먼저 돌기 때문이다. 여기서 claim하면 아직 살아 있는 단계 세션의 stop을 불러 재진입을 만들거나, 아직 돌지 않은 그 패널의 자동
   * 시작 claim이 이 여정의 점유를 거꾸로 끊는다(통합 테스트가 잡은 경합).
   */
  const act = useCallback(
    (event: JourneyEvent, token: JourneyToken) => {
      const current = stateRef.current;
      if (!current) return;
      const r = journeyStep(current, event, token);
      if (r.kind === "ignore") return;
      if (r.kind === "end") {
        stateRef.current = null;
        releaseGuideSession(occupyStop);
        setState(null);
        onFinishedRef.current();
        return;
      }
      const next = r.state;
      stateRef.current = next;
      lastEventRef.current = event;
      setState(next);
      if (next.phase.kind === "running") {
        // 단계 세션의 claim이 이 여정을 끝내지 않게 먼저 놓는다(자식 effect가 부모보다 먼저 돈다).
        releaseGuideSession(occupyStop);
      } else {
        // 단계 패널이 사라지는 전이는 잃은 커서를 상태 문장으로 되찾는다(헌장 §5). 실패 문장은 언제나 착지가 낭독하므로 따로
        // 통지하지 않는다(보이는 문장을 창구에 복제하지 않는다, 리뷰 m5).
        focusStatusRef.current = next.phase.kind === "failed" ? "always" : "ifLost";
      }
      // 접근 도보를 시작하지 못하고 대중교통으로 넘어간다(판정 27, §7.4). 도보 패널이 같은 커밋에 사라져 그 패널의 사유 문장은
      // 창구에 오르지 못하므로 여기서 합쳐 말한다.
      if (
        current.phase.kind === "running" &&
        current.phase.stage === "access" &&
        event.kind === "stageEnded" &&
        event.reason === "startFailed"
      ) {
        announce(`${tBeacon("denied")}. ${tTransit("prewalkUnavailable")}`);
      }
    },
    // announce·번역기는 렌더마다 같은 값을 읽으면 된다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [announce, occupyStop],
  );

  function failedText(stage: JourneyStage): string {
    switch (stage) {
      case "egress":
        return t("egressStartFailed");
      case "taxiIn":
      case "taxiOut":
        return t("taxiOutFailed");
      default:
        return tRoute("error");
    }
  }

  /** 도보·자동차 단계의 수단·대상·도착 문장. */
  function stageBeacon(at: Exclude<JourneyStage, "transit">) {
    const board = plan.variant.boardStation;
    // 갈아타는 역·출구 이름은 라틴 표기를 받지 못한다(iOS도 nil) — 목적지만 싣는다.
    const boardDest = {
      lat: board?.coord.lat ?? 0,
      lng: board?.coord.lng ?? 0,
      name: journeyBoardLabel(plan.variant),
      roman: null,
    };
    switch (at) {
      case "taxiIn":
        return {
          kind: "car" as const,
          dest: boardDest,
          arrivalText: boardsAtBusStop(plan.variant)
            ? t("arrivedStop", { stop: board?.name ?? "" })
            : t("arrivedStation", { station: displayStationName(board?.name ?? "") }),
        };
      case "access":
        return {
          kind: "walk" as const,
          dest: boardDest,
          arrivalText: tTransit("prewalkArrived", { station: board?.name ?? "" }),
        };
      case "egress":
        return (
          plan.egress && {
            kind: "walk" as const,
            dest: { ...plan.egress.coord, name: plan.egress.placeName, roman: null },
            arrivalText: plan.egress.kind === "exit" ? t("arrivedExit", { exit: plan.egress.label }) : t("arrivedStand"),
          }
        );
      case "taxiOut":
        return {
          kind: "car" as const,
          dest: { ...plan.dest, name: plan.destLabel, roman: plan.destRoman },
          arrivalText: tGuide("arrived"),
        };
    }
  }

  // 언마운트는 자원 회수(점유를 놓는다).
  useEffect(() => () => releaseGuideSession(occupyStop), [occupyStop]);

  // 사이 상태의 준비: 인계 지연 → (접근 도보면) 위치 스토어 스냅숏으로 30m 판정 → prepared. 30초 상한은 staleTimeout.
  const seq = state?.seq ?? 0;
  const journeyId = state?.journeyId ?? null;
  const phaseKind = state?.phase.kind;
  // 사이 상태(준비·실패)의 점유. 시작 상태(seq 1)는 claim한다 — 앞서 돌던 다른 안내는 여기서 멈춘다. 그 뒤의 사이 상태는 앞 단계
  // 패널의 언마운트 정리가 끝난 뒤라 저장소가 비어 있어야 하고, 누가 쥐고 있으면 다른 안내 시작이 이 단계를 끊은 것이다 — 여정을
  // 끝낸다(리뷰 M3, spec §7.1 "여정과 다른 세션이 동시에 살지 않는다").
  useEffect(() => {
    const s = stateRef.current;
    if (!s || s.phase.kind === "running") return;
    if (s.seq > 1 && hasActiveGuideSession() && !isGuideSessionOwner(occupyStop)) {
      stateRef.current = null;
      setState(null);
      onFinishedRef.current();
      return;
    }
    claimGuideSession(occupyStop);
  }, [journeyId, seq, occupyStop]);
  useEffect(() => {
    const s = stateRef.current;
    if (!s || s.phase.kind !== "transitioning") return;
    const token = journeyToken(s);
    const stage = s.phase.stage;
    const last = lastEventRef.current;
    const delay =
      last === "segmentStart"
        ? JOURNEY_HANDOFF_DELAY_MS
        : last === null || last.kind === "retry"
          ? 0
          : // 방금 낸 도착·시작 실패 문장을 다음 안내의 첫 문장이 덮지 않게 들을 시간을 둔다.
            last.kind === "stageEnded" && (last.reason === "arrived" || last.reason === "startFailed")
            ? JOURNEY_BRIDGE_DELAY_MS
            : JOURNEY_HANDOFF_DELAY_MS;
    const prep = window.setTimeout(() => {
      let ready: JourneyStage = stage;
      const board = plan.variant.boardStation;
      if (stage === "access" && board) {
        // 캐시 우선(새 측위 없음) — 측위가 없으면 걷기 안내를 시작한다(빠진 안내보다 군더더기가 낫다).
        const geo = getGeolocationSnapshot();
        if (
          geo.status === "ready" &&
          haversineMeters(geo.coords.lat, geo.coords.lng, board.coord.lat, board.coord.lng) < JOURNEY_ACCESS_WALK_MIN_M
        ) {
          ready = "transit";
        }
      }
      act({ kind: "prepared", stage: ready }, token);
    }, delay);
    const stale = window.setTimeout(() => act({ kind: "staleTimeout" }, token), JOURNEY_STALE_TRANSITION_MS);
    return () => {
      window.clearTimeout(prep);
      window.clearTimeout(stale);
    };
  }, [journeyId, seq, act, plan.variant.boardStation]);

  // 대중교통 단계가 설 수 없는 경로(안내 경로 변환 실패)면 세션 없는 running에 남지 않게 시작 실패로(§6.4 불변식).
  useEffect(() => {
    const s = stateRef.current;
    if (!s || s.phase.kind !== "running" || s.phase.stage !== "transit") return;
    if (trip === null) {
      act({ kind: "stageEnded", reason: "startFailed" }, journeyToken(s));
    }
  }, [journeyId, seq, act, trip]);

  useLayoutEffect(() => {
    const landing = focusStatusRef.current;
    focusStatusRef.current = null;
    const lost = document.activeElement === document.body || document.activeElement === null;
    if (landing === "always" || (landing === "ifLost" && lost)) statusRef.current?.focus();
  }, [journeyId, seq, phaseKind]);

  const stage = state?.phase.stage ?? null;
  const segments = trip ? tripSegments(trip) : [];
  const guided = guideGuidedSegment({ journeyStage: stage, walkingToLeg: null, rideLeg: null, walkingToDest: false });
  const current = guided ? guideSegmentIndex(segments, guided) : null;
  // 고른 승차 구간을 여는 사이 — 경로를 조회하지 않으므로 고른 구간을 그대로 보인다.
  const picked = state?.phase.kind === "transitioning" && stage === "transit" ? startAt?.segment : null;
  const opening = trip && picked?.kind === "ride" ? segmentSummary(trip, picked) : null;
  const { viewed, view, lineRef } = useSegmentView(current, `${journeyId}|${seq}`, () => statusRef.current?.focus());

  if (!state) return null;

  /** 「이 구간 안내 시작」 — 그 구간의 단계에서 새로 잇는다. 새 식별자라 앞 단계의 늦은 사건은 버려진다. */
  function startSegment(index: number) {
    const held = store.get();
    const now = stateRef.current;
    const segment = held ? tripSegments(held)[index] : undefined;
    if (!held || !now || !segment) return;
    const target = segmentJourneyStage(segment);
    const next: JourneyState = {
      journeyId: String(++journeySeq),
      shape: now.shape,
      phase: { kind: "transitioning", stage: target },
      seq: 1,
    };
    stateRef.current = next;
    lastEventRef.current = "segmentStart";
    focusStatusRef.current = "always";
    setStartAt(target === "transit" ? { segment, from: current } : null);
    setState(next);
  }

  const variant = plan.variant;
  const token = journeyToken(state);
  const phase = state.phase;
  const running = phase.kind === "running" ? phase.stage : null;
  if (running === "transit") {
    return (
      <div className="mt-2">
        <TransitGuidePanel
          key={`journey-transit-${token.journeyId}-${token.seq}`}
          route={variant.transit}
          triggerLabel={tBeacon("start")}
          walkAccessible={false}
          announce={announce}
          autoStart
          journey={{
            trip: store,
            startAt,
            startOutside: startSegment,
            onRideCompleted: () => act({ kind: "rideCompleted" }, token),
          }}
          onStopped={() => act({ kind: "transitStopped" }, token)}
        />
      </div>
    );
  }
  if (running) {
    const beacon = stageBeacon(running);
    if (!beacon) return null;
    return (
      <div className="mt-2">
        <SegmentedBeacon
          key={`journey-${running}-${token.journeyId}-${token.seq}`}
          trip={trip}
          current={current}
          onStartSegment={startSegment}
          {...beacon}
          accessible={false}
          variant={null}
          announce={announce}
          autoStart
          focusTriggerOnMount="ifLost"
          onSessionEnd={(reason) => {
            const stopped = userStopRef.current;
            userStopRef.current = false;
            // 비콘이 사라지는 커밋이라 비콘의 통지 effect는 돌지 않는다 — 도착 문장을 창구에 직접 낸다.
            if (reason === "arrived") announce(beacon.arrivalText);
            act({ kind: "stageEnded", reason: reason === "arrived" ? "arrived" : stopped ? "userStopped" : "ended" }, token);
          }}
          onUserStop={() => {
            userStopRef.current = true;
          }}
          onFailure={(when) => act({ kind: "stageEnded", reason: when === "start" ? "startFailed" : "ended" }, token)}
        />
      </div>
    );
  }

  // 사이 상태(준비 중)·실패: 상태 문장 한 줄 + (실패면) 재시도·앞뒤 구간 보기 + [안내 종료].
  const failedStage = phase.kind === "failed" ? phase.stage : null;
  const buttonClass = "min-h-11 rounded-md border border-blue-700 px-3 text-sm text-blue-700 dark:text-blue-300";
  return (
    <GuidePanel
      buttons={failedStage && <SegmentViewButtons viewed={viewed} current={current} count={segments.length} onView={view} />}
      onStop={() => act({ kind: "userEnded" }, token)}
    >
      {trip && current !== null && viewed !== null ? (
        <ViewedSegment trip={trip} index={viewed} current={current} lineRef={lineRef} onStart={startSegment} />
      ) : (
        <p ref={statusRef} tabIndex={-1} className="text-sm" lang={opening?.lang}>
          {failedStage ? failedText(failedStage) : (opening?.text ?? tDirections("loading"))}
        </p>
      )}
      {failedStage && viewed === null && (
        <button type="button" onClick={() => act({ kind: "retry" }, token)} className={`mt-2 ${buttonClass}`}>
          {tGuide("rerouteButton")}
        </button>
      )}
    </GuidePanel>
  );
}
