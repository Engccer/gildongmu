"use client";

import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { transitRemaining, transitRidingStops } from "@/lib/transit-remaining";
import { quickBoardText } from "@/lib/transit-exit-lines";
import { validExitNo } from "@/lib/transit-guide";
import {
  buildTransitGuideRoute,
  classifyBoardingCandidates,
  initTransitGuide,
  aboardCandidates,
  boardingDeclareOffered,
  boardablePool,
  isUnobservedTransitLock,
  laneForItem,
  lanesWithRoutes,
  legFromStop,
  legWithLane,
  reboardStopPickable,
  rideLineUnconfirmed,
  pollIntervalMs,
  subwayIdForOdsayLine,
  transitGuideStep,
  unreachableReason,
  declaredExpressVerdict,
  waitingEmptyReason,
  type WaitingEmptyReason,
  type BoardingCandidate,
  type TrackItem,
  type TrackPoll,
  type TransitGuideEvent,
  type TransitGuideLeg,
  type TransitGuideRoute,
  type TransitGuideState,
  type TransitLaneRoute,
  type TransitLock,
  transitPrewalkTarget,
  withoutPrewalk,
  withoutWalkBefore,
} from "@/lib/transit-guide";
import { transitArrivalPromptDue } from "@/lib/transit-leg-view";
import { claimGuideSession, releaseGuideSession } from "@/lib/guide-session-store";
import { dataLocale, prefersEnglish } from "@/lib/data-locale";
import { joinText } from "@/lib/format";
import { transitWalkDestinationName } from "@/lib/transit-walk-leg";
import {
  messageLabel,
  transitDisplayLeg,
  type TransitDisplayLeg,
  type TransitLabel,
} from "@/lib/transit-display";
import {
  arrivalStatusLine,
  arrivedAtBoardStopLine,
  arrivingAtBoardStopLine,
  alightStopReachedLine,
  arrivingAtAlightStopLine,
  boardedAlightLine,
  boardedLine,
  boardingContextLine,
  contextLine,
  currentStationLine,
  arrivalTitleLine,
  exitBoundLine,
  expressSkipsAlightLine,
  expressStatusLine,
  prewalkArrivedLine,
  selectedVehicleLine,
  vehiclePassedLine,
  boardConfirmNeededLine,
  boardConfirmLapsedLine,
  vehicleSelectedLine,
  waitContextLine,
  remainingLine,
  type TransitTextLine,
  type TransitStatusPhase,
} from "@/lib/transit-guide-text";
import { namedArgs } from "@/lib/transit-text-args";
import {
  neverSeenPendingStep,
  neverSeenWarningDeferred,
  positionBindingOf,
  positionLookupDue,
  positionOutcomeFromBody,
  positionOutcomeFromHttpStatus,
  positionStatusIndex,
  POSITION_CLIENT_TIMEOUT_MS,
  ridingPositionStep,
  transitAlightPresumed,
  type TransitPositionBinding,
  type TransitPositionOutcome,
  type TransitRidingPosition,
} from "@/lib/transit-riding-position";
import {
  busAlightNoticeStep,
  busStopApplies,
  busStopMarkOf,
  busStopStep,
  BUS_STOP_HOLD_MS,
  sameBusStopMark,
  viaStopHereIndexWithBusStop,
  type TransitBusAlightNotice,
  type TransitBusStopMark,
  type TransitBusStopTracker,
} from "@/lib/transit-bus-stop";
import { useGeolocation } from "./useGeolocation";
import type { TransitRoute } from "@/lib/types";

/**
 * 대중교통 실시간 안내 오케스트레이터(B2 §4·§7) — 판정은 전부 상태 머신
 * (`transit-guide.ts`)이 하고, 여기는 폴링 I/O·세션 수명·통지 문구 조립만 한다.
 *
 * - **단일 비행**: 폴 완료 후에만 다음 폴을 예약한다(setTimeout 체인). 응답
 *   커밋은 머신의 phaseGen·seq 검증이 이중 방어.
 * - 통지는 단일 polite live region 문자열(웹은 톤·interrupting 미적용 — §6.1의
 *   채널 승격은 실승차 창구인 iOS 몫, 웹 주 사용처는 컴퓨터라 polite로 충분).
 *   최신 문자열이 이전 것을 대체하므로 supersede가 구조적으로 성립한다.
 * - 탭 숨김: 폴링 정지(전경 전용), 복귀 시 즉시 1폴 + 상태 통지(§3.2).
 * - 세션 단일성: guide-session-store 공유(도보·자동차와 상호 배제).
 */

/** 대기 목록 항목(소실 유지 포함, §5.1). */
export interface WaitingOption {
  candidate: BoardingCandidate;
  /** 마지막 관측 후 경과(분) — 현재 폴에 없는 항목만(3분 유지). */
  departedMinutes: number | null;
  key: string;
}

interface RetainedItem {
  item: TrackItem;
  lastSeenAt: number;
}

/** 폴 시점에 계산해 두는 대기 목록 스냅숏(렌더 순수성 — 렌더 중 ref·시계 접근 금지). */
interface WaitingSnapshot {
  live: TrackItem[];
  departed: Array<{ item: TrackItem; minutes: number }>;
  /** 마지막 대기 폴의 0건 사유(§13.3) — 항목이 있으면 null. */
  reason: WaitingEmptyReason | null;
}

const EMPTY_WAITING: WaitingSnapshot = { live: [], departed: [], reason: null };

/** 마지막 leg면 목적지까지의 말미 도보 분(E34 단일 버튼·도착 문장 조건), 아니면 null. iOS `finalLegWalkMinutes` 미러. */
export function finalLegWalkMinutesOf(
  state: TransitGuideState | null,
  route: TransitGuideRoute | null,
): number | null {
  if (!state || !route || state.legIndex !== route.legs.length - 1) return null;
  return route.walkAfterMinutes ?? null;
}

const RETAIN_MS = 180_000;

/** 같은 문장 재발화를 위한 빈 값 경유 지연(useRouteGuide 동일값). */
const REANNOUNCE_DELAY_MS = 120;

/** 세션 경계 신호에 조회 예산을 더한 신호(먼저 오는 쪽). `AbortSignal.any`는 Safari 17.4+라 직접 엮는다. */
function withBudget(signal: AbortSignal, ms: number): AbortSignal {
  const combined = new AbortController();
  if (signal.aborted) {
    combined.abort();
    return combined.signal;
  }
  const abort = () => combined.abort();
  const timer = setTimeout(abort, ms);
  signal.addEventListener("abort", abort, { once: true });
  combined.signal.addEventListener("abort", () => {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  });
  return combined.signal;
}

/**
 * 폴링 대상 URL. **`lang`은 기본값 없는 필수 인자다**(E27 잔여 ①) — 생략이 컴파일을 통과하면
 * 실시간 줄만 조용히 한국어로 떨어지고, 서버는 400도 내지 않는다(파라미터 부재 = ko가 정상 계약).
 * 파라미터 **이름 오타도 조용히 무시**되므로 테스트가 URL 문자열 전체를 단언한다.
 */
export function trackTargetUrl(
  leg: TransitGuideLeg,
  phase: "waiting" | "boarding" | "riding" | "arrived",
  resolvedTago: { nodeId: string; cityCode: string } | null,
  boardOverrideIndex: number | null,
  lang: "ko" | "en",
): string | null {
  const mode = leg.trackMode;
  if (!mode) return null;
  // boarding(N3)은 차량을 고른 뒤 그 차량의 승차 정류소 도착을 기다리는 국면이라
  // 조회 대상이 waiting과 같다(riding부터 하차 정류소).
  const atBoardStop = phase === "waiting" || phase === "boarding";
  if (mode === "seoulBus") {
    if (atBoardStop) {
      if (!leg.boardStop?.arsId || !leg.routeId) return null;
      // 대기 국면은 같은 하차 정류소에 서는 노선 전부의 도착을 받는다(E76). boarding은 고른 차량의 노선
      // 하나다 — 그 국면의 leg는 이미 고른 노선으로 바뀌어 있다(`legWithLane`).
      if (phase === "waiting" && leg.lanes && leg.lanes.length >= 2) {
        const ids = leg.lanes.map((lane) => encodeURIComponent(lane.key)).join(",");
        return `/api/transit/track?mode=seoulBus&phase=wait&arsId=${encodeURIComponent(leg.boardStop.arsId)}&routeIds=${ids}&lang=${lang}`;
      }
      return `/api/transit/track?mode=seoulBus&phase=wait&arsId=${encodeURIComponent(leg.boardStop.arsId)}&routeId=${encodeURIComponent(leg.routeId)}&lang=${lang}`;
    }
    if (!leg.boardStop?.localId || !leg.alightStop?.localId || !leg.routeId) return null;
    return `/api/transit/track?mode=seoulBus&phase=ride&routeId=${encodeURIComponent(leg.routeId)}&boardId=${encodeURIComponent(leg.boardStop.localId)}&alightId=${encodeURIComponent(leg.alightStop.localId)}&lang=${lang}`;
  }
  if (mode === "tagoBus") {
    if (!resolvedTago) return null;
    const base = `/api/transit/track?mode=tagoBus&phase=track&cityCode=${encodeURIComponent(resolvedTago.cityCode)}&nodeId=${encodeURIComponent(resolvedTago.nodeId)}`;
    // 대기 국면만 노선 집합(E76 후속 ⓓ). 승차 중은 추천 노선 하나다 — 집합 최솟값은 폴마다 다른 노선 버스로 튀어
    // 리듀서가 그것을 카운트다운·임박으로 읽는다(설계 리뷰 H3).
    if (phase === "waiting" && leg.lanes && leg.lanes.length >= 2) {
      const nos = leg.lanes.map((lane) => encodeURIComponent(lane.key)).join(",");
      return `${base}&routeNos=${nos}&lang=${lang}`;
    }
    return `${base}&routeNo=${encodeURIComponent(leg.lineName)}&lang=${lang}`;
  }
  // waiting 국면의 기준 역은 사용자가 고른 현재 역이 이긴다(A16 L3).
  // riding(alightName)은 건드리지 않는다 — 그쪽은 L1 영역이다.
  const overrideStop =
    boardOverrideIndex != null ? (leg.viaStops[boardOverrideIndex] ?? null) : null;
  const station = atBoardStop ? (overrideStop?.name ?? leg.boardName) : leg.alightName;
  if (!station) return null;
  return `/api/transit/track?mode=subway&phase=track&station=${encodeURIComponent(station)}&line=${encodeURIComponent(leg.lineName)}&lang=${lang}${atBoardStop ? "&departCheck=1" : ""}`;
}

export function useTransitGuide(
  route: TransitRoute | null,
  options: {
    /**
     * 마지막 leg 뒤 도보 인계가 가능한가(패널이 목적지 좌표를 아는가, E34). 도착 문장의 선택 축과 버튼
     * 라벨 축을 한 값으로 묶는다 — 갈리면 "없는 버튼을 가리키는 문장"이 된다(spec-compliance 리뷰 MINOR 2).
     */
    walkHandoffAvailable?: boolean;
    /**
     * 목적지 이름(E40) — 시작 통지 첫머리에 실린다. 시트 진입 착지가 상태 문장이라(E38) 목적지를
     * 만날 채널이 시작 통지뿐이다. 없으면 목적지 없는 문장으로 떨어진다(iOS는 세션이 항상 라벨을
     * 들지만 웹 패널은 목적지 좌표 없이도 뜬다). 비-ko 화면은 라틴 표기 `roman`만 싣고, 그것도 없으면
     * 역시 목적지 없는 문장이다(A55, iOS `spokenDestinationName` 동형).
     */
    destination?: { label: string; roman: string | null };
    /**
     * 여정(E70-f, spec 2026-11-02 §7.3)의 하차 쪽 지정 — 마지막 탈것을 내린 완료(`done`) 갈래 한 자리에서 정확히 한 번 부르고,
     * 말미 도보 인계(`doneHandoff`)를 세우지 않는다(여정의 다음 단계가 그 자리를 맡는다). 미지정 = 종전 동작.
     */
    onRideCompleted?: () => void;
    /**
     * 복합 경로 마지막 승차 뒤의 다음 단계 한 줄(A93 D2, 결과 화면의 출구 선택 줄). 도착 창과 통지가 말미 도보 분 대신 싣는다 —
     * 그 세션의 경로는 하차역에서 잘려 말미 도보를 모른다.
     */
    nextStepLine?: string;
  } = {},
) {
  const walkHandoffAvailable = options.walkHandoffAvailable ?? false;
  const nextStepLine = options.nextStepLine ?? null;
  const hasNextStep = options.onRideCompleted !== undefined;
  // 통지 조립(콜백 안, 렌더 밖)이 읽는 미러 — 렌더 중 ref 접근 금지(React 컴파일러 규칙)라 effect로 동기화.
  const walkHandoffAvailableRef = useRef(walkHandoffAvailable);
  useEffect(() => {
    walkHandoffAvailableRef.current = walkHandoffAvailable;
  }, [walkHandoffAvailable]);
  const onRideCompletedRef = useRef(options.onRideCompleted);
  useEffect(() => {
    onRideCompletedRef.current = options.onRideCompleted;
  });
  const t = useTranslations("transitGuide");
  /** 탈 칸 문장(E95 ①)의 문안은 `route.transit.quickBoard*` 한 자리다(Kit 카탈로그와 같은 이름공간). */
  const tRoute = useTranslations("route.transit");
  const locale = useLocale();
  const spokenDestinationName = transitWalkDestinationName(
    options.destination?.label,
    options.destination?.roman,
    prefersEnglish(locale),
  );

  const guideRoute = useMemo(
    () => (route ? buildTransitGuideRoute(route) : null),
    [route],
  );

  const [state, setState] = useState<TransitGuideState | null>(null);
  const [waiting, setWaiting] = useState<WaitingSnapshot>(EMPTY_WAITING);
  const [liveMessage, setLiveMessage] = useState("");
  /**
   * live region의 `lang`(E27 잔여 ①). 한국어 폴백이 섞인 통지에만 `"ko"`가 붙는다 —
   * 영어 엔진이 한글을 만나면 그 이름이 통째로 침묵하기 때문이다(spec §3.8).
   * 영어 줄에는 태그를 붙이지 않는다(UI 문장 틀이 섞여 있어 순수 데이터 줄이 아니다).
   */
  const [liveLang, setLiveLang] = useState<"ko" | undefined>(undefined);
  /**
   * 완료(done) 후 도보 핸드오프 제안(A안, §14.2) — 세션 자원은 회수하되 말미
   * 도보가 있으면 패널이 "남은 도보 안내 시작"을 노출한다. 다음 시작에서 소거.
   */
  const [doneHandoff, setDoneHandoff] = useState<{ walkMinutes: number; exitAlight: string | null } | null>(null);
  /**
   * 세션이 실제로 도는 경로(A25). 승차 전 도보를 걸어서 온 세션은 첫 leg의 도보 문맥을 지운
   * 경로로 돌므로 props 파생 `guideRoute`와 다를 수 있다 — 상시 표시·패널 leg는 이쪽을 읽는다.
   */
  const [sessionRoute, setSessionRoute] = useState<TransitGuideRoute | null>(null);
  /** 승차 전 도보 대상(A25 spec 2026-08-30 §3) — null이면 종전 시작 경로. */
  const prewalkTarget = useMemo(
    () => (guideRoute ? transitPrewalkTarget(guideRoute) : null),
    [guideRoute],
  );
  /** 역 재선택 단계 표시 여부(A16 L3, 지하철 전용). */
  const [reboardPickerActive, setReboardPickerActive] = useState(false);
  /**
   * "이미 탔어요" 흐름(A34 ②+①, spec 2026-09-11 §4.2)의 두 단계 — 지나는 역 묻기 → 그 역에 있는
   * 열차 고르기. 대기 국면 전용이라 국면이 waiting을 벗어나면 소거(dispatch, iOS `aboardStep` 미러).
   */
  const [aboardStep, setAboardStepState] = useState<"pickStation" | "pickVehicle" | null>(null);
  /** 폴 완료 콜백·단계 가드가 렌더 밖에서 읽는 미러(`boardOverrideRef` 동형). */
  const aboardStepRef = useRef<"pickStation" | "pickVehicle" | null>(null);
  const setAboardStep = useCallback((step: "pickStation" | "pickVehicle" | null) => {
    aboardStepRef.current = step;
    setAboardStepState(step);
  }, []);
  /**
   * boarding 국면에 수동 진행 수단([선택한 열차에 탔어요])을 세울 것인가(N3 ①, spec
   * `2026-09-11-boarding-manual-advance-design.md` §4.1). 판정은 순수 술어이고 여기서 **래치**한다 —
   * 신호가 회복하면 버튼이 사라져 포커스를 쥔 컨트롤이 폴 한 번에 제거된다(헌장 §5). iOS
   * `boardingManualAvailable` 미러.
   */
  const [boardingManualAvailable, setBoardingManualAvailable] = useState(false);
  /**
   * 사용자 입력이 일으킨 전이의 순번(A47) — 착지 판정의 출처 축. dispatch 입력이 `poll`이 아니고 상태가
   * 바뀌었을 때만 올린다(관측 승격은 폴 응답이라 올리지 않는다). 패널은 이 값이 바뀐 커밋에서만
   * 상태 문장 행에 착지한다 — 누른 버튼이 사라지는 전이라 방치하면 커서가 body로 떨어진다(헌장 §5).
   * ⚠ 국면 쌍(이전→다음)으로 출처를 추정하지 말 것: boarding→riding은 선언(사용자)과 관측이 같은 쌍이다.
   */
  const [userTransitionSeq, setUserTransitionSeq] = useState(0);
  /** 즉폴 요청이 in-flight 폴에 막혔다 — 그 폴이 끝나자마자 즉폴한다(`requestImmediatePoll`, iOS Task 취소 동형, A34 M1·A48·A49). */
  const repollRef = useRef(false);
  /** 이 dispatch의 입력이 `boardAboard`였다 — boarded(declared) 통지에 선택 차량 조각을 붙일지의 판별. */
  const aboardBoardRef = useRef(false);
  /** E34 단일 버튼 경로 — legAdvanced(final)의 완료 문장을 내지 않는다(도착 통지가 이미 도보 분을 말했다). */
  const handoffNowRef = useRef(false);
  /**
   * 급행 확인에서 "이 급행은 {하차역}에 서지 않습니다"로 잠금을 거절한 뒤 남는 상시 문장(§6).
   * 거절 시점의 국면 세대에 결박해 파생한다 — 국면·구간이 바뀌면(잠금·전진·세션 종료·탑승 변경 전부
   * phaseGen을 올린다) 그 문장은 낡았고, effect로 지우면 렌더 연쇄라 값 비교로 끝낸다.
   */
  const [expressBlockedState, setExpressBlockedState] = useState<
    { text: string; lang?: "ko"; gen: number } | null
  >(null);
  const expressBlockedNote =
    expressBlockedState && state && expressBlockedState.gen === state.phaseGen
      ? { text: expressBlockedState.text, lang: expressBlockedState.lang }
      : null;
  /**
   * 선택 차량 설명(boarding 상시 표시·통지, N3). 탑승 변경으로 waiting에 돌아가도
   * 남긴다 — "탑승 변경 취소"(restoreBoarding)가 같은 차량으로 복귀한다. 소거는
   * 새 선택·전진·세션 종료. ref인 이유는 통지가 dispatch 직후 동기로 읽기 때문.
   */
  /**
   * ⚠ **문자열이 아니라 ko·en 쌍이다**(E27 잔여 ①). 선택 시점의 렌더 문자열을 얼려 두면 세션
   * 도중 언어를 바꿨을 때 그 조각만 옛 언어로 남는다 — 값을 쌍으로 들고 렌더가 고른다.
   */
  const selectedDescriptionRef = useRef<TransitLabel | null>(null);
  const [selectedDescription, setSelectedDescriptionState] = useState<TransitLabel | null>(null);
  const setSelectedDescription = useCallback((desc: TransitLabel | null) => {
    selectedDescriptionRef.current = desc;
    setSelectedDescriptionState(desc);
  }, []);
  /**
   * 사용자가 고른 기준 역(A16 L3). nil이면 leg 원래 승차역.
   *
   * ⚠ 이 값이 상태 머신이 아니라 훅에 사는 이유: 머신은 **어느 역을 조회할지
   * 모른다**(폴 결과만 받는다). 조회 대상은 trackTargetUrl이 정하므로 L3는
   * 공유 계약도 fixture도 건드리지 않는다. state가 아니라 ref인 이유는 폴 루프가
   * 렌더 사이클 밖에서 읽기 때문이다.
   */
  const boardOverrideRef = useRef<number | null>(null);
  /**
   * 위 ref의 렌더용 사본(`stateRef`+`state` 관례 동형). 폴 루프는 ref를, 화면·발화
   * 문구는 이 값을 읽는다 — 둘을 함께 갱신하는 곳은 `setBoardOverride` 하나다.
   */
  const [boardOverride, setBoardOverrideState] = useState<number | null>(null);
  /**
   * ⚠ **이름이 아니라 인덱스다**(E27 잔여 ①, spec 2026-09-01 §3.6). 이름으로 들면 표시 영문을
   * `viaStops`에서 역조회해야 하는데, 정규화 후 동명 역이 둘이면 첫 일치를 골라 **다른 역의
   * 영문명이 표시된다**(오류 없이). 인덱스는 그 모호함이 구조적으로 없다.
   */
  const setBoardOverride = useCallback((index: number | null) => {
    boardOverrideRef.current = index;
    setBoardOverrideState(index);
  }, []);
  /** 탄 역의 `viaStops` 순번(A95) — `boardOverride`는 승차하면 지워지므로 상태 문장의 정거장 수가 따로 든다. null = 계획한 승차역. */
  const [boardedStop, setBoardedStop] = useState<number | null>(null);

  const liveRef = useRef("");
  const reannounceTimerRef = useRef<number | null>(null);
  // 같은 문장이면 DOM 텍스트가 안 바뀌어 aria-live가 침묵한다(진행 상황 버튼
  // 연타 재현) — 빈 값을 한 번 거쳐 재발화한다(useRouteGuide announce 동형).
  const announce = useCallback((text: string, lang?: "ko") => {
    setLiveLang(lang);
    if (reannounceTimerRef.current !== null) {
      window.clearTimeout(reannounceTimerRef.current);
      reannounceTimerRef.current = null;
    }
    if (text && text === liveRef.current) {
      liveRef.current = "";
      setLiveMessage("");
      reannounceTimerRef.current = window.setTimeout(() => {
        reannounceTimerRef.current = null;
        liveRef.current = text;
        setLiveMessage(text);
      }, REANNOUNCE_DELAY_MS);
      return;
    }
    liveRef.current = text;
    setLiveMessage(text);
  }, []);

  const stateRef = useRef<TransitGuideState | null>(null);
  /** 도착 창에 답했는가(A93 D5) — 창은 상태에서 유도하고 저장하는 것은 이 값 하나다. */
  const [arrivalAnswered, setArrivalAnswered] = useState(false);
  /** 창이 서 있는가의 미러 — 렌더 밖(탭 복귀)이 읽는다. */
  const arrivalPromptOpenRef = useRef(false);
  /**
   * 승차 중 현재역(E35) — 상태 머신 **밖**의 표시 상태. 리듀서는 이 값을 모르고 판정에 쓰지 않는다.
   * `positionClock`은 보존 창 판정의 "지금"이다 — 렌더 중 `Date.now()`를 부르지 않고 조회 시점에 굳힌다
   * (폴이 60초마다 갱신하므로 창 판정의 해상도는 폴 주기다).
   */
  const positionRef = useRef<TransitRidingPosition | null>(null);
  const [ridingPosition, setRidingPosition] = useState<TransitRidingPosition | null>(null);
  const [positionClock, setPositionClock] = useState(0);
  /**
   * 남은 정거장·시간 줄의 "지금"(E95 ③). 세션 시작에 맞추고(리뷰 #3: 결과를 받은 시각에 머물면 폴 없는 구간은 30초 동안
   * 도착 시각이 그만큼 이르다) 세션 중 30초마다 굳힌다(렌더 중 `Date.now()` 금지).
   */
  const [remainingClock, setRemainingClock] = useState(() => Date.now());
  /**
   * 버스 승차 중 현재 정류장(E48 spec 2026-09-23 bus-current-stop §5) — 세션 전용 위치 스트림의 fix로 채우는 **표시
   * 전용** 상태(리듀서 밖). 화면은 시각이 빠진 표식만 읽고 바뀔 때만 쓴다(추적 상태는 fix마다 바뀐다). 만료는
   * 마지막 관측 + 보존 창에 맞춘 타이머가 판정한다.
   */
  const busTrackerRef = useRef<TransitBusStopTracker | null>(null);
  const [busStopMark, setBusStopMark] = useState<TransitBusStopMark | null>(null);
  const busExpiryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * 하차 정류장 도착 한 마디(A69 spec 2026-10-19 §2)의 구간 기록 — 표시 상태와 같은 수명(세션 시작·종료에서 비운다).
   * `reached`는 늦은 「다음 정류장」을 거른다. 웹 live region은 버림을 알 수 없어 장부(`announced`)를 되돌리지 않는다.
   */
  const busAlightNoticeRef = useRef<TransitBusAlightNotice | null>(null);
  /** 현재역이 잡혀 있어 보류한 `neverSeen` 경고의 결박(spec §6 판정 2) — 폴마다 처분한다. */
  const neverSeenPendingRef = useRef<TransitPositionBinding | null>(null);
  const routeRef = useRef<TransitGuideRoute | null>(null);
  const seqRef = useRef(0);
  /**
   * 세션 식별자(A50) — 시작·종료마다 오른다. 조회는 시작 시점 값을 잡고 응답 뒤 다르면 **아무것도 쓰지
   * 않는다**. `seq`·`phaseGen`은 세션마다 0에서 다시 시작하므로 멈췄다 곧바로 다시 시작하면 옛 세션의
   * in-flight 응답이 새 세션의 같은 세대로 통과해 목록을 오염시키고 `lastSeq`를 앞질렀다.
   */
  const sessionRef = useRef(0);
  /** 다음 대기 폴 결과를 직접 응답으로 통지(새로고침, §13.2) — 폴 1회 소비. */
  const refreshAnnounceRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  /**
   * in-flight 폴의 요청 취소(A50 후속). 세션 경계(`stopSession`·`beginSession`)가 끊는다 — 끊지 않으면
   * 곧바로 다시 시작한 새 세션의 첫 조회가 옛 세션 조회가 끝날 때까지 `inFlightRef`에 막힌다
   * (막힌 즉폴은 `repollRef`로 옛 폴의 `finally`가 내므로, 끊는 즉시 새 세션 조회가 나간다).
   */
  const pollAbortRef = useRef<AbortController | null>(null);
  const retainedRef = useRef<Map<string, RetainedItem>>(new Map());
  // 지방버스 정류소 해석 캐시(§5.2). ⚠ 키는 (legIndex, 대상 정류소) 복합 —
  // legIndex만 쓰면 waiting에서 해석한 **승차** 정류소가 riding 캐시로 적중해
  // 하차 카운트다운이 승차 정류소 도착을 읽는다(독립 리뷰 BLOCKER).
  const tagoResolvedRef = useRef<Map<string, { nodeId: string; cityCode: string } | "unsupported">>(
    new Map(),
  );

  const commit = useCallback((next: TransitGuideState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const currentLeg = useCallback((): TransitGuideLeg | null => {
    const s = stateRef.current;
    const r = routeRef.current;
    if (!s || !r) return null;
    return r.legs[s.legIndex] ?? null;
  }, []);

  /**
   * 현재 leg를 노선 집합(E76)의 한 노선으로 바꾼다 — 세션 경로(`routeRef`·`sessionRoute`)를 고쳐 쓰므로 이후 폴 URL·
   * 상태 문장·통지가 전부 그 노선을 읽는다. 집합 밖 키·이미 그 노선이면 아무것도 하지 않는다. 바뀐 leg를 돌려준다.
   * ⚠ 잠금(`board`) **전에** 부른다 — 잠금 직후 즉폴이 바뀌기 전 노선으로 나가면 다른 노선 하차 추적을 시작한다.
   */
  const selectLane = useCallback((key: string): TransitGuideLeg | null => {
    const s = stateRef.current;
    const r = routeRef.current;
    const leg = s && r ? (r.legs[s.legIndex] ?? null) : null;
    if (!s || !r || !leg) return leg;
    // 지방버스 집합의 키는 노선 번호라 `routeId`로 쓸 수 없다 — 노선 교체는 서울버스만(E76 후속 ⓓ).
    if (leg.trackMode !== "seoulBus") return leg;
    const lane = leg.lanes?.find((l) => l.key === key);
    if (!lane || lane.key === leg.routeId) return leg;
    const next = legWithLane(leg, lane);
    const nextRoute: TransitGuideRoute = {
      ...r,
      legs: r.legs.map((l, i) => (i === s.legIndex ? next : l)),
    };
    routeRef.current = nextRoute;
    setSessionRoute(nextRoute);
    return next;
  }, []);

  /** 현재 leg를 통째로 바꾼다(서울버스 재기준, E76 후속 ⓔ) — `selectLane`과 같은 두 벌(ref·state)을 함께 쓴다. */
  const replaceCurrentLeg = useCallback((next: TransitGuideLeg) => {
    const s = stateRef.current;
    const r = routeRef.current;
    if (!s || !r) return;
    const nextRoute: TransitGuideRoute = {
      ...r,
      legs: r.legs.map((l, i) => (i === s.legIndex ? next : l)),
    };
    routeRef.current = nextRoute;
    setSessionRoute(nextRoute);
  }, []);

  /**
   * 서울버스 정류장 재기준(E76 후속 ⓔ)의 되돌림 원본과 세대. `snapshot`은 승차 중 [탑승 변경] 직전의 leg(집합 포함)이고
   * 취소가 그것을 되돌린다. 정류장 질문은 승차 중에만 나오므로 [탑승 변경] 한 번에 재기준도 한 번이고, 다음 [탑승 변경]이 새로 잡는다.
   * `gen`은 `phase=lanes` 응답의 결박 — 다른 정류장을 고르거나 세션이 바뀌면 오른다.
   */
  const reanchorRef = useRef<{ legIndex: number; snapshot: TransitGuideLeg; gen: number } | null>(null);
  const reanchorGenRef = useRef(0);

  /** 세션의 데이터 언어(E27 잔여 ①) — 화면·통지가 같은 축을 쓴다. */
  const isEn = prefersEnglish(locale);

  /**
   * descriptor → 화면 문자열. 조각을 각자 조회해 쉼표로 잇는다(빈 조각은 제거).
   * `lang`은 표시 채널만 쓴다 — 발화는 문자열뿐이라 여기서 텍스트만 돌려주고,
   * `lang`이 필요한 자리는 `renderLine`을 쓴다.
   */
  const renderText = useCallback(
    (d: TransitTextLine): string =>
      joinText(
        ...d.parts.map((p) => ("key" in p ? t(p.key, namedArgs(p.key, p.args)) : p.text)),
      ),
    [t],
  );

  /**
   * 한 조각의 렌더 결과와 **한국어 폴백 여부**.
   *
   * 유일하게 필요한 태그는 `lang="ko"`다(E27 §3.6 — UI 문장 틀이 섞인 영어 줄은 태그하지 않는다).
   * 그래서 조각마다 "이 줄이 ko로 떨어졌나"만 들고 다니고, 줄 하나라도 ko면 통지·표시 전체를
   * ko로 태그한다 — 영어 엔진이 한글을 만나면 **그 이름이 통째로 침묵**하기 때문이다(spec §3.8).
   */
  const piece = useCallback(
    (d: TransitTextLine): { text: string; ko: boolean } => ({
      text: renderText(d),
      ko: isEn && d.parts.length > 0 && d.lang === "ko",
    }),
    [isEn, renderText],
  );

  /**
   * leg → 표시 투영. 조인 필드가 타입에 없어 이 아래에서는 노선명·역명을 조회 쿼리로 쓸 수 없다
   * (spec §3.5 — 1선은 구조).
   */
  /**
   * ⚠ **재선택 인덱스는 인자로 받는다**(ref를 여기서 읽지 않는다). 이 훅은 같은 값을 ref와 state
   * 두 벌로 드는데 — 폴 루프는 렌더 사이클 밖이라 ref를, 화면 문구는 state를 읽어야 한다 —
   * 여기서 ref를 읽으면 렌더 중 ref 접근이 되어 화면이 갱신되지 않을 수 있다(React 규칙).
   */
  const displayLegOf = useCallback(
    (leg: TransitGuideLeg, overrideIndex: number | null): TransitDisplayLeg =>
      transitDisplayLeg(leg, overrideIndex),
    [],
  );

  /**
   * 대기 문맥(§4.1): 선행 도보 + 승차 지점 + 노선.
   *
   * ⚠ **재선택한 기준 역이 있으면 그 역이 승차 지점이다**(A16 L3). 이 문장은 상시 표시이자 진행
   * 상황 발화라, 조회 대상과 어긋나면 화면은 "천호역 대기"라고 말하는데 그 아래 목록은 왕십리
   * 도착 정보인 상태가 된다. 목록 항목에 역명이 없으므로 SR 사용자에게는 이 문장이 그 화면의
   * 유일한 역 정보원이다.
   *
   * @param isCurrentLeg 이 문맥이 **지금 안내 중인 구간**을 설명하는가(기본값 없음 — 다음 구간
   * 안내가 이전 구간에서 고른 역을 말하면 안 되는데 생략이 통과하면 조용히 들어온다).
   */
  const waitContextPiece = useCallback(
    (leg: TransitGuideLeg, isCurrentLeg: boolean) =>
      piece(
        waitContextLine(isEn, displayLegOf(leg, isCurrentLeg ? boardOverride : null), isCurrentLeg),
      ),
    [boardOverride, displayLegOf, isEn, piece],
  );

  /**
   * 탈 칸 문장(E95 ①) — 「빠른 환승 8-4 문.」. 시작 통지와 대기 국면 상태 문장이 대기 문맥 뒤에 싣는다(위원장 판정
   * 2026-12-04: 둘 다). 역 이름이 없어 한국어 폴백이 없다. 없으면 빈 조각(부재 문구를 만들지 않는다).
   */
  const quickBoardPiece = useCallback(
    (leg: TransitGuideLeg) => ({ text: quickBoardText(tRoute, leg.quickExit) ?? "", ko: false }),
    [tRoute],
  );

  /**
   * 노선·하차 전문 문맥(§6.1 M1 개정) — 추적 시작·진행 상황·상시 표시가 담당. `lock`은 기본값 없는 인자다(E76 후속 ⓕ):
   * 근사 잠금 ∧ 노선 여럿이면 번호 없는 문장이라, 생략이 통과하면 모르는 번호를 말한다.
   */
  const contextPiece = useCallback(
    (leg: TransitGuideLeg, lock: TransitLock | null) =>
      piece(contextLine(isEn, displayLegOf(leg, null), rideLineUnconfirmed(leg, lock))),
    [displayLegOf, isEn, piece],
  );

  /** boarding 문맥(N3) — 승차 정류소에서 선택 차량을 기다리는 중. 재선택 역이 이긴다. */
  const boardingContextPiece = useCallback(
    (leg: TransitGuideLeg) => piece(boardingContextLine(isEn, displayLegOf(leg, boardOverride))),
    [boardOverride, displayLegOf, isEn, piece],
  );

  /**
   * 이벤트가 실어 온 완성 문장 → **상태 문장과 같은 도착 서술**(E39). 통지와 상시 표시가 한
   * 조립기를 공유해야 같은 사실이 두 문장으로 갈리지 않는다(§12.3 드리프트 차단).
   * `remaining`이 null이면 잔여 조각 없이 도착 서술만 낸다.
   */
  const arrivalPiece = useCallback(
    (
      leg: TransitGuideLeg,
      event: { message: string; messageEn?: string; arrivalCode?: string | null },
      remaining: number | null,
      phase: TransitStatusPhase,
    ) =>
      piece(
        arrivalStatusLine(
          isEn,
          displayLegOf(leg, phase === "boarding" ? boardOverrideRef.current : null),
          event.message ? messageLabel(event.message, event.messageEn) : null,
          event.arrivalCode ?? null,
          remaining,
          phase,
        ),
      ),
    [displayLegOf, isEn, piece],
  );

  /** 0건 사유 문구(§13.3 3-state) — 목록 자리·새로고침 응답 공용. */
  const reasonText = useCallback(
    (reason: WaitingEmptyReason): string =>
      reason === "filtered"
        ? t("noCandidatesFiltered")
        : reason === "unavailable"
          ? t("noCandidatesUnavailable")
          : t("noCandidates"),
    [t],
  );

  /**
   * 신호 → 상시 표시 문구. ⚠ notYetVisible은 국면으로 갈린다 — "차량 접근 대기"는
   * 대기 국면 어휘라 승차 중에 뜨면 "아직 못 탔다"로 뒤집혀 읽힌다(A16).
   *
   * 승차 뒤 세 문장(미관측·소실·확인 불가)은 **수단별 키**다(A33, iOS `signalStatusText` 미러) —
   * 대중교통 추적은 GPS를 쓰지 않으므로 문장이 "열차/버스 위치"를 주어로 말해야 "앱이 내 위치를
   * 못 잡는다"로 읽히지 않는다. 3-state: 아직 안 잡힘(정상) / 잠시 끊김 / 끝내 확인 불가.
   * `isTrain`·`unobserved`에 기본값이 없는 이유: 생략이 타입을 통과하면 버스 승차에 "열차"가, 비관측
   * riding에 "곧 표시됩니다"가 조용히 붙는다(호출 지점은 웹에선 둘 — 상시 표시·복귀 통지).
   */
  const signalText = useCallback(
    (
      signal: TransitGuideState["signal"],
      phase: TransitGuideState["phase"],
      isTrain: boolean,
      unobserved: boolean,
    ): string => {
      // 비관측 잠금(A34 ①): 어느 열차인지 모르는 상태 — 신호와 무관한 한 문장(호출 지점 셋이 같은 선택기, 리뷰 M1).
      if (unobserved && phase === "riding") {
        return isTrain ? t("stateRidingUnobserved") : t("stateRidingUnobservedBus");
      }
      // 도착 국면은 관측·선언 공통 "하차 지점 도착."(A37 ②).
      if (phase === "arrived") return t("stateArrived");
      return {
        tracking: phase === "boarding" ? t("stateApproaching") : t("stateTracking"),
        notYetVisible:
          phase === "riding"
            ? isTrain
              ? t("stateRidingNotYetVisible")
              : t("stateRidingNotYetVisibleBus")
            : phase === "boarding"
              ? t("stateBoardingNotYetVisible")
              : t("stateNotYetVisible"),
        neverSeen: isTrain ? t("stateNeverSeen") : t("stateNeverSeenBus"),
        signalLost: isTrain ? t("stateSignalLost") : t("stateSignalLostBus"),
        upstreamFailed: t("stateUpstreamFailed"),
        untrackable: t("stateUntrackable"),
      }[signal];
    },
    [t],
  );

  /**
   * 상시 표시·진행 상황 공용 조립기(§12.3) — 완성 문장 파트를 공백으로 연결하는
   * 단일 헬퍼. 화면과 통지가 같은 파트 목록을 공유해 드리프트를 구조 차단한다.
   */
  const buildStatus = useCallback(
    (
      s: TransitGuideState,
      leg: TransitGuideLeg,
      position: TransitRidingPosition | null,
      now: number,
    ): { text: string; lang?: "ko" } => {
      // 비관측 잠금은 열차번호가 없어 위치 결박이 서지 않는다(null) — 별도 가드가 필요 없다.
      const located = positionStatusIndex(s, position, now);
      const boarding = s.phase === "boarding";
      const riding = s.phase === "riding";
      const arrived = s.phase === "arrived";
      // 비관측 잠금(A34 ①): 잔여·도착 문장·신선도를 내지 않는다(어림값 표시 폐지).
      const unobserved = s.lock != null && isUnobservedTransitLock(s.lock);
      // 도착 조각을 낼 수 있는 국면 — 도착 뒤의 접근 정보는 낡은 값이라 `arrived`는 제외한다(E39).
      const live = (boarding || riding) && !unobserved;
      const ui = (text: string) => ({ text, ko: false });
      const ridingStops =
        riding && !unobserved && s.remaining == null
          ? transitRidingStops(leg, viaStopHereIndexWithBusStop(s, leg, position, busStopMark, now), boardedStop)
          : null;
      const lastMessage = s.lastMessage && live
        ? messageLabel(s.lastMessage, s.lastMessageEn ?? undefined)
        : null;
      // 잔여 + 도착 서술을 한 줄 두 조각으로(E39) — 렌더가 쉼표로 이어 한 문장이 된다.
      const arrival = live
        ? piece(
            arrivalStatusLine(
              isEn,
              displayLegOf(leg, boarding ? boardOverride : null),
              lastMessage,
              s.lastArrivalCode,
              s.remaining,
              boarding ? "boarding" : "riding",
            ),
          )
        : ui("");
      const pieces: { text: string; ko: boolean }[] = [
        s.phase === "waiting"
          ? waitContextPiece(leg, true)
          : boarding
            ? boardingContextPiece(leg)
            : contextPiece(leg, s.lock),
        // 탈 칸(E95 ①): 대기 국면만 — 승차 대기·승차 중은 하차 준비 줄이 같은 문을 말한다.
        s.phase === "waiting" ? quickBoardPiece(leg) : ui(""),
        // 신호 문구(E39 위원장 판정): 대기 국면의 `notYetVisible`은 그 국면 내내 고정이라 정보가
        // 0이고(목록 자리가 0건 사유를 3-state로 말한다), 추적 중은 도착 조각이 그 사실을 이미
        // 말한다. 추적 중인데 도착 조각이 비면 그것이 정보다 — "차량이 없다"가 아니라 "언제
        // 오는지 못 받았다"(3-state의 unknown).
        // ⚠ `noArrivalInfo`는 **관측된 도달 사례가 없는 방어선**이다(리뷰 검출력 실측 2026-09-12):
        // 서울버스 `arrmsg`·지하철 `arvlMsg2`는 매칭된 관측이면 언제나 있고, 완성 문장이 없는
        // 지방버스는 근사 잠금이라 riding에서 `stationCountAbout`이 따로 선다. 그래도 두는 이유는
        // 생략 분기가 있는 한 줄이 문맥 문장에서 끝나는 경로가 열려 있고, 그때 "조회가 멈췄나"로
        // 읽히기 때문이다. 실제 도달 여부는 실승차가 답한다(BACKLOG §2 E39 행 ④).
        // 승차 중 현재역(E35 spec §6 판정 1): 도착 피드가 아직 열차를 못 본 구간에 위치가 잡혀 있으면 신호
        // 문장("하차역에 가까워지면 열차 위치가 표시됩니다." 등) 자리를 현재역 문장이 차지한다 — 그대로 두면
        // 바로 아래 경유역 목록의 "현재 위치"와 모순된다.
        located != null
          ? piece(currentStationLine(isEn, displayLegOf(leg, null).stops[located]))
          : ui(
              !(s.phase === "waiting" && s.signal === "notYetVisible")
                ? s.signal === "tracking" && live
                  ? arrival.text
                    ? ""
                    : t("noArrivalInfo")
                  : signalText(s.signal, s.phase, leg.mode === "subway", unobserved)
                : "",
            ),
        // 선택 차량 조각: boarding 종전대로 + riding(A34 ② — 목록에서 고른 열차를 확인하는 자리, 리뷰 m5).
        (boarding || riding) && selectedDescription
          ? piece(selectedVehicleLine(isEn, selectedDescription))
          : ui(""),
        arrival,
        // 잔여를 못 받은 승차 중의 어림 정거장 수 — 도착 조각과 겹치지 않는 별도 문장이다. 구간 전체가 아니라 지금 역(모르면
        // 탄 역)부터 센다(A95).
        ui(ridingStops != null ? t("stationCountAbout", { count: ridingStops }) : ""),
        // 근사 주석(`approxNote`)은 지방버스만(대기 중에도 근사 예고). 지하철·서울버스
        // 근사는 2026-09-11부터 비관측이라 접근 차량 기준이 아니다(리뷰 m2 — 국면이 아니라 잠금 술어).
        // 집합이 있으면(E76 후속 ⓓ) 탄 노선을 모르므로 `approxNoteLanes`(추천 노선 기준임을 말한다) — 승차 중 폴은 추천 노선 하나다.
        ui(
          leg.trackMode === "tagoBus"
            ? t((leg.lanes?.length ?? 0) >= 2 ? "approxNoteLanes" : "approxNote")
            : "",
        ),
        // 급행 선언 잠금(§6)은 판정을 상시 표시에 남긴다 — 답한 직후의 침묵이 "확인됨"으로 읽히지 않게.
        s.lock?.express
          ? piece(expressStatusLine(isEn, displayLegOf(leg, null), declaredExpressVerdict(leg)))
          : ui(""),
        // 신선도 문장은 정확히 1개(§12.3, 감사 H2·M1): 추적 중이면 데이터 나이,
        // 그 외(미등장·소실·실패)엔 마지막 폴 시각만 — 낡은 나이를 신선한 값처럼
        // 이월하지 않는다(3-state, useRouteGuide "낡은 fix 거짓 정밀 차단" 동형).
        // 비관측 잠금은 폴이 없어 신선도가 정보가 아니다(동결 시각은 "앱이 멈췄다"로 읽힌다, 리뷰 m4).
        // 도착 국면도 같다 — 내린 뒤의 갱신 시각은 행동을 바꾸지 않는다(E39).
        ui(
          unobserved || arrived
            ? ""
            : s.signal === "tracking" && s.dataAgeSeconds != null
            ? t("dataAge", { seconds: s.dataAgeSeconds })
            : s.lastUpdatedAt != null
              ? t("lastUpdated", {
                  time: new Date(s.lastUpdatedAt).toLocaleTimeString("ko-KR", {
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                  }),
                })
              : "",
        ),
      ];
      return {
        text: pieces
          .map((p) => p.text)
          .filter(Boolean)
          .join(" "),
        ...(pieces.some((p) => p.ko && p.text) ? { lang: "ko" as const } : {}),
      };
    },
    [
      boardOverride,
      boardedStop,
      boardingContextPiece,
      busStopMark,
      contextPiece,
      isEn,
      piece,
      quickBoardPiece,
      selectedDescription,
      signalText,
      t,
      waitContextPiece,
      displayLegOf,
    ],
  );

  /**
   * 도착 문장 뒤에 잇는 안내(A93 D5) — 확정 도착의 출구, 그다음 다음 구간 문맥·복합 경로의 다음 단계·말미 도보 중 하나.
   * 도착 창과 창 없이 나가는 통지가 함께 쓴다. `includeWalk`는 앞 문장이 도보 분을 이미 말했는지를 가른다(기본값 없음).
   */
  const afterArrivalPieces = useCallback(
    (
      leg: TransitGuideLeg,
      r: TransitGuideRoute,
      legIndex: number,
      certain: boolean,
      includeWalk: boolean,
    ): { text: string; ko: boolean }[] => {
      const out: { text: string; ko: boolean }[] = [];
      // 출구 방면(E25)은 **확정** 도착에만(설계 리뷰 #14) — 추정 도착에 확정형 출구 안내는 잘못 내리게 한다.
      const exit = certain ? displayLegOf(leg, null).exitAlight : null;
      if (exit) out.push(piece(exitBoundLine(isEn, exit, true)));
      const next = r.legs[legIndex + 1];
      if (next) {
        const inner = waitContextPiece(next, false);
        out.push({ text: t("nextLeg", { context: inner.text }), ko: inner.ko });
      } else if (nextStepLine) {
        out.push({ text: `${nextStepLine}.`, ko: false });
      } else if (includeWalk && r.walkAfterMinutes != null) {
        out.push({ text: `${tRoute("legWalkToDestNoDistance", { minutes: r.walkAfterMinutes })}.`, ko: false });
      }
      return out;
    },
    [displayLegOf, isEn, nextStepLine, piece, t, tRoute, waitContextPiece],
  );

  /** approaching 첫 관측 판별(전이 전 trackingAnnounced) — dispatch가 기록, announceEvent가 읽는다. */
  const firstObservationRef = useRef(false);

  /** 이벤트 → 통지 문구(완성 문장은 원문 병치). */
  const announceEvent = useCallback(
    (event: TransitGuideEvent): void => {
      const leg = currentLeg();
      const r = routeRef.current;
      // 조각마다 한국어 폴백 여부를 함께 들고 다닌다(마지막에 통지 전체의 lang을 정한다).
      const pieces: { text: string; ko: boolean }[] = [];
      const parts = {
        push: (text: string) => {
          if (text) pieces.push({ text, ko: false });
        },
      };
      const pushPiece = (p: { text: string; ko: boolean }) => {
        if (p.text) pieces.push(p);
      };
      switch (event.kind) {
        case "vehicleSelected":
          if (leg) {
            pushPiece(
              piece(
                vehicleSelectedLine(
                  isEn,
                  displayLegOf(leg, boardOverrideRef.current),
                  selectedDescriptionRef.current,
                ),
              ),
            );
          }
          break;
        case "approaching":
          // 첫 관측만 "추적합니다"를 앞세운다. 이벤트는 첫 관측과 사다리를 구분하지
          // 않으므로 전이 전 상태(dispatch가 남긴 플래그)를 본다.
          if (firstObservationRef.current) parts.push(t("approachingStarted"));
          if (leg) pushPiece(arrivalPiece(leg, event, event.remaining, "boarding"));
          break;
        case "vehiclePassed":
          if (leg) pushPiece(piece(vehiclePassedLine(isEn, displayLegOf(leg, boardOverrideRef.current))));
          break;
        case "boardConfirmNeeded":
          if (leg) pushPiece(piece(boardConfirmNeededLine(isEn, displayLegOf(leg, boardOverrideRef.current))));
          break;
        case "boardConfirmLapsed":
          if (leg) pushPiece(piece(boardConfirmLapsedLine(isEn, displayLegOf(leg, boardOverrideRef.current))));
          break;
        case "arrivingAtBoardStop":
          // A41: "곧 도착" = 직전 정류소 출발. 승격 없이 임박만 — 탑승 문장은 소실 뒤 boarded(departed)가 낸다.
          if (leg) pushPiece(piece(arrivingAtBoardStopLine(isEn, displayLegOf(leg, null))));
          break;
        case "arrivingAtAlightStop": {
          // A69: 「곧 도착」은 직전 정류장 정차 순간에 이미 켜진다 — "다음 정류장 {하차 정류장}"은 서 있든 떠났든 참이다.
          // 기기 위치가 이 구간의 하차 정류장 도착을 이미 관측했으면 내지 않는다(그 사람에게 "다음"은 한 정거장 더다).
          // 도착 문장은 소실 뒤 arrived(certain: false)가 낸다.
          const notice = busAlightNoticeRef.current;
          const cur = stateRef.current;
          if (notice?.reached && notice.legIndex === cur?.legIndex && notice.phaseGen === cur.phaseGen) break;
          if (leg) pushPiece(piece(arrivingAtAlightStopLine(isEn, displayLegOf(leg, null))));
          else parts.push(t("arrivingAtAlightStopUnnamed"));
          break;
        }
        case "boarded": {
          if (!leg) break;
          const d = displayLegOf(leg, null);
          // E41: 정거장 수는 착지가 앉는 상태 문장이 매 폴 말하므로 뺀다. 하차역은 **자동 승격에만**
          // 남긴다 — `boarding → riding`은 착지 대상이 아니라(N3 ①) 상태 문장이 다시 낭독되지 않아
          // 통지가 그 순간의 유일한 채널이다(a11y 감사 2026-09-12). 사용자가 선언한 승차는 상태
          // 문장에 착지하므로 "탑승했습니다" 한 문장이면 된다.
          // 관측 승격은 "도착했으니 타세요"가 그 순간의 지시라 그것을 앞세우고(departed는 차량이
          // 이미 떠났으므로 내지 않는다, A41), departed는 탑승 사실을 말한다.
          if (event.cause === "observed") pushPiece(piece(arrivedAtBoardStopLine(isEn, d)));
          else pushPiece(piece(boardedLine(isEn)));
          if (event.cause !== "declared") pushPiece(piece(boardedAlightLine(isEn, d)));
          // "이미 탑승" 식별 잠금(A34 ②)은 vehicleSelected를 내지 않으므로 어느 열차를 잠갔는지 여기서 말한다.
          if (aboardBoardRef.current && selectedDescriptionRef.current) {
            pushPiece(piece(selectedVehicleLine(isEn, selectedDescriptionRef.current)));
          }
          break;
        }
        case "trackingStarted":
          if (leg) pushPiece(contextPiece(leg, stateRef.current?.lock ?? null));
          parts.push(t("trackingStarted"));
          if (leg) pushPiece(arrivalPiece(leg, event, event.remaining, "riding"));
          break;
        case "countdown":
          // §12.3: 매 사다리마다 문맥 문장을 반복하지 않는다 — 도착 서술이 잔여와 시간을 함께 말한다.
          // 지하철 99(운행중)는 도착 조각이 비어 잔여 수만 남는다(A27).
          if (leg) pushPiece(arrivalPiece(leg, event, event.remaining, "riding"));
          // 한 정거장 전 현재 역 병치(§12.2, 피드백 #10) — 잔여 ≥ 2 문장은 원문이
          // 현재 역을 이미 담아 병치하지 않는다(중복 금지).
          if (event.remaining <= 1 && event.currentLocation) {
            pushPiece(
              piece(
                currentStationLine(
                  isEn,
                  messageLabel(event.currentLocation, event.currentLocationEn),
                ),
              ),
            );
          }
          break;
        case "messageChanged":
          // 잔여는 바뀌지 않은 전이라 도착 서술만 낸다(잔여 조각 없음).
          if (leg) {
            pushPiece(
              arrivalPiece(
                leg, event, null,
                stateRef.current?.phase === "boarding" ? "boarding" : "riding",
              ),
            );
          }
          break;
        case "arrived": {
          // A93 D6: 화면이 보이면 도착 창이 같은 내용을 말한다 — 모달이 열린 동안 바깥 live region은 읽히지 않는다.
          if (document.visibilityState !== "hidden") break;
          // 마지막 leg + 말미 도보(E34): 그 자리 버튼이 "남은 도보 안내 시작" 하나라 지시 문장이 그 이름을
          // 부르고 도보 분을 담는다("다음: 대중교통 구간이 끝났습니다…" 조각은 내지 않는다 — 내리기 전이다).
          const finalWalk = walkHandoffAvailableRef.current ? finalLegWalkMinutesOf(stateRef.current, r) : null;
          const last = stateRef.current != null && r != null && stateRef.current.legIndex >= r.legs.length - 1;
          if (finalWalk != null) {
            parts.push(t(event.certain ? "arrivedWalkNext" : "arrivedGuessWalkNext", { minutes: finalWalk }));
          } else if (last && !onRideCompletedRef.current) {
            // 시작할 다음 안내가 없으면 「다음 구간 안내 시작」 버튼도 없다 — 도착만 말한다.
            if (leg) pushPiece(piece(arrivalTitleLine(isEn, displayLegOf(leg, null).alight, event.certain)));
          } else {
            parts.push(t(event.certain ? "arrived" : "arrivedGuess"));
          }
          if (leg && r) {
            for (const p of afterArrivalPieces(leg, r, stateRef.current?.legIndex ?? 0, event.certain, finalWalk == null)) {
              pushPiece(p);
            }
          }
          break;
        }
        case "backOnTrack":
          parts.push(t("backOnTrack"));
          if (leg) pushPiece(arrivalPiece(leg, event, null, "riding"));
          break;
        case "approxVehicleChanged":
          parts.push(t("approxVehicleChanged"));
          break;
        case "signalLost":
          // boarding의 소실은 "아직 안 탔는데 차량이 안 보인다"라 riding 문구와 다르다.
          parts.push(t(stateRef.current?.phase === "boarding" ? "boardingSignalLost" : "signalLost"));
          break;
        case "neverSeen":
          parts.push(t("neverSeen"));
          break;
        case "upstreamFailed":
          // boarding에서는 이 순간 수동 진행 수단이 조용히 선다(N3 ①) — 통지가 유일한 발견 경로다.
          parts.push(t(stateRef.current?.phase === "boarding" ? "boardingUpstreamFailed" : "upstreamFailed"));
          break;
        case "signalRecovered":
          parts.push(t("signalRecovered"));
          break;
        case "capSlowed":
          parts.push(t("capSlowed"));
          break;
        case "legAdvanced": {
          if (event.final) {
            // E34 단일 버튼 경로는 완료 문장을 내지 않는다(도착 통지가 도보 분을 이미 말했고, iOS에선 인계의
            // stop()이 그 문장을 취소한다 — 우연이 아니라 설계로 침묵, 리뷰 M3).
            if (handoffNowRef.current) break;
            parts.push(
              r?.walkAfterMinutes != null
                ? t("doneWalk", { minutes: r.walkAfterMinutes })
                : t("done"),
            );
          } else {
            // ⚠ **다음 구간 문맥은 통지가 말한다**(E41 a11y 감사로 철회한 축소): 이 전이의 착지
            // 대상은 상태 문장이 아니라 차량 선택 목록 라벨(E38 예외)이라, 문맥을 빼면 새 구간의
            // 승차 정류소·노선·선행 도보가 어느 채널에도 남지 않는다. 추적 불가 구간을 수동으로
            // 넘길 때는 앞선 도착 통지조차 없어 완전 공백이 된다.
            const nextLeg = r?.legs[event.legIndex];
            if (nextLeg) {
              pushPiece(waitContextPiece(nextLeg, false));
              if (!nextLeg.trackMode) parts.push(t("untrackable"));
            }
          }
          break;
        }
        case "boardingReset":
          parts.push(t("changeBoardingDone"));
          break;
      }
      if (pieces.length > 0) {
        announce(
          pieces.map((p) => p.text).join(" "),
          pieces.some((p) => p.ko) ? "ko" : undefined,
        );
      }
    },
    [
      afterArrivalPieces,
      announce,
      arrivalPiece,
      contextPiece,
      currentLeg,
      displayLegOf,
      isEn,
      piece,
      t,
      waitContextPiece,
    ],
  );

  const dispatch = useCallback(
    (input: Parameters<typeof transitGuideStep>[1]): void => {
      const s = stateRef.current;
      const r = routeRef.current;
      if (!s || !r) return;
      const { state: next, event } = transitGuideStep(s, input, r, Date.now());
      // 사용자가 고른 기준 역(A16 L3)의 수명은 딱 한 번의 재선택이다. 재잠금·전진
      // 뒤에도 남으면 다음 대기 국면이 엉뚱한 역을 조회한다. ⚠ 소거를 호출부마다
      // 흩뿌리지 않는 이유가 그것이다(iOS dispatch 동형).
      // N3: boarding이 재선택 역을 계속 조회해야 하므로 `board`가 아니라 **riding
      // 진입**(선언·관측 어느 길이든)에서 지운다. 국면 기반이라 폴이 일으키는 승격도 잡는다.
      if (input.kind === "advance" || input.kind === "startLeg") {
        setBoardOverride(null);
        setSelectedDescription(null);
      }
      if (next.phase === "riding" && s.phase !== "riding") {
        // 탄 역은 새로 탈 때만 바뀐다 — 탑승 변경 취소와 도착에서 승차로 되돌아온 것은 타고 있던 차 그대로다(A95).
        if (s.phase !== "arrived" && input.kind !== "restoreBoarding") setBoardedStop(boardOverrideRef.current);
        setBoardOverride(null);
      }
      // 도착에 **새로** 들어설 때만 다시 묻는다(A93 D5) — 추정이 확정으로 바뀌는 것은 새 도착이 아니다.
      if (next.phase === "arrived" && s.phase !== "arrived") setArrivalAnswered(false);
      firstObservationRef.current = !s.trackingAnnounced && next.trackingAnnounced;
      // 픽커는 riding 국면 전용 UI다. 국면이 바뀌면 화면에서는 사라지지만 플래그가
      // 남아, 다음 riding 진입에서 묻지도 않은 역 선택 화면이 되살아난다(독립 리뷰
      // MAJOR). ⚠ 국면 기반인 이유: board·advance만 열거하면 폴이 일으키는 arrived
      // 전이를 놓친다. boardOverride는 waiting에서 쓰이므로 같은 축으로 못 묶는다.
      if (next.phase !== "riding") setReboardPickerActive(false);
      // 정류장 재기준 원본(E76 후속 ⓔ)의 수명은 그 대기 국면 하나다 — 잠금으로 대기를 벗어난 뒤 [다른 차량 선택]→[취소]가
      // 옛 정류장 leg를 되살리면 새 정류장에서 고른 차량을 옛 정류장 기준으로 추적한다(코드 리뷰 MAJOR, iOS dispatch 동형).
      // "이미 탑승" 흐름도 대기 국면 전용 UI다. 다른 구간을 바로 시작하면 대기 → 대기라 국면만 보면 둘 다 새 구간에 남는다(A93).
      if (next.phase !== "waiting" || next.legIndex !== s.legIndex) {
        reanchorRef.current = null;
        setAboardStep(null);
      }
      // boarding 수동 진행 수단의 래치(N3 ①): 국면에 **들어올 때** 지우고(재진입 = 새 차량 대기),
      // 그 국면 안에서 관측이 끝나면 세운다. 국면 밖에선 언제나 false.
      if (next.phase !== "boarding" || s.phase !== "boarding") setBoardingManualAvailable(false);
      if (next.phase === "boarding" && boardingDeclareOffered(next)) {
        setBoardingManualAvailable(true);
      }
      // `alightPresumed`는 폴이 부른 관측이라 사용자 전이가 아니다(A93).
      if (input.kind !== "poll" && input.kind !== "alightPresumed" && next !== s) setUserTransitionSeq((n) => n + 1);
      commit(next);
      if (event) {
        // 승차 중 현재역(E35 §6 판정 2): `neverSeen` 순간 현재역이 잡혀 있으면 "찾지 못하고 있다"는 전제가
        // 거짓이라 경고를 결박째 보류한다. 처분(발화·폐기)은 폴마다 `refreshPosition` 끝에서 한다.
        const deferred =
          event.kind === "neverSeen" ? neverSeenWarningDeferred(next, positionRef.current, Date.now()) : null;
        if (deferred) neverSeenPendingRef.current = deferred;
        else announceEvent(event);
      }
    },
    [announceEvent, commit, setAboardStep, setBoardOverride, setSelectedDescription],
  );

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  /** 지방버스 하차 정류소 해석(세션당 1회). 실패는 "unsupported" 캐시(재시도 없음). */
  const resolveTagoIfNeeded = useCallback(async (signal: AbortSignal): Promise<
    { nodeId: string; cityCode: string } | null
  > => {
    const s = stateRef.current;
    const leg = currentLeg();
    if (!s || !leg || leg.trackMode !== "tagoBus") return null;
    const atBoardStop = s.phase === "waiting" || s.phase === "boarding";
    const cacheKey = `${s.legIndex}:${atBoardStop ? "board" : "alight"}`;
    const cached = tagoResolvedRef.current.get(cacheKey);
    if (cached === "unsupported") return null;
    if (cached) return cached;
    const target = atBoardStop ? leg.boardStop : leg.alightStop;
    if (!target) return null;
    const session = sessionRef.current;
    try {
      const res = await fetch(
        `/api/transit/track?mode=tagoBus&phase=resolve&lat=${target.lat}&lng=${target.lng}`,
        { signal },
      );
      if (!res.ok) return null; // 일시 실패 — 캐시하지 않고 다음 폴에서 재시도
      const body = (await res.json()) as {
        status: string;
        stop?: { nodeId: string; cityCode: string };
      };
      // 캐시 키는 leg 번호라 다른 세션의 경로에 적중한다(A50) — 끝난 세션의 해석은 쓰지 않는다.
      if (sessionRef.current !== session) return null;
      if (body.status === "ok" && body.stop) {
        const resolved = { nodeId: body.stop.nodeId, cityCode: body.stop.cityCode };
        tagoResolvedRef.current.set(cacheKey, resolved);
        return resolved;
      }
      tagoResolvedRef.current.set(cacheKey, "unsupported");
      return null;
    } catch {
      return null;
    }
  }, [currentLeg]);

  // 폴 예약은 tick 상태 경유 — 타이머 콜백이 최신 pollOnce를 잡게 하면서
  // 렌더·훅 클로저의 ref 변형 금지(React 컴파일러 규칙)를 지킨다.
  const [pollTick, setPollTick] = useState(0);
  const scheduleNext = useCallback(() => {
    clearTimer();
    const s = stateRef.current;
    if (!s) return;
    const interval = pollIntervalMs(s);
    if (interval <= 0) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setPollTick((n) => n + 1);
    }, interval);
  }, [clearTimer]);

  /**
   * 승차 중 현재역 조회(E35 spec §5) — 도착 폴 한 번에 최대 1회, **dispatch 뒤** 상태로 켜는 조건을
   * 판정한다(그 폴로 추적이 시작됐으면 묻지 않는다). 별도 타이머가 없어 폴 주기·전경 전용·즉폴 금지를
   * 그대로 상속한다. 던지지 않는다 — 위치 실패가 도착 폴을 흔들지 않게.
   */
  const refreshPosition = useCallback(async (signal: AbortSignal): Promise<void> => {
    const s = stateRef.current;
    const leg = currentLeg();
    if (!s || !leg) return;
    const requested = positionBindingOf(s);
    const session = sessionRef.current;
    if (requested && positionLookupDue(s, leg, positionRef.current)) {
      let outcome: TransitPositionOutcome;
      try {
        // 도착 폴 안에 직렬로 끼므로 예산을 건다(구현 리뷰 M1) — 초과는 catch → failed(세지 않는다).
        const res = await fetch(
          `/api/transit/position?line=${encodeURIComponent(leg.lineName)}&train=${encodeURIComponent(requested.vehicleId)}`,
          { signal: withBudget(signal, POSITION_CLIENT_TIMEOUT_MS) },
        );
        outcome = res.ok ? positionOutcomeFromBody(await res.json()) : positionOutcomeFromHttpStatus(res.status);
      } catch {
        outcome = { kind: "failed" };
      }
      // 늦은 응답(조회 중 탑승 변경·다음 구간)은 순수 계층이 요청 결박으로 버린다(설계 리뷰 M1).
      // 세션 경계는 그 결박 밖이다(A50) — 새 세션이 같은 세대·열차로 시작할 수 있다.
      if (sessionRef.current !== session) return;
      const stateNow = stateRef.current;
      const legNow = currentLeg();
      if (!stateNow || !legNow) return;
      const now = Date.now();
      const alightPresumed = transitAlightPresumed(positionRef.current, stateNow, legNow, requested, outcome, now);
      positionRef.current = ridingPositionStep(positionRef.current, stateNow, legNow, requested, outcome, now);
      setRidingPosition(positionRef.current);
      // 하차역에 온 것으로 보이면 추정 도착(A93 D7) — 위치가 리듀서에 닿는 유일한 자리다(소스 가드).
      if (alightPresumed) dispatch({ kind: "alightPresumed", phaseGen: requested.phaseGen });
    }
    setPositionClock(Date.now());
    // 보류한 경고의 처분 — 조회하지 않은 폴(상한·추적 시작)에서도 본다.
    const pending = neverSeenPendingRef.current;
    const current = stateRef.current;
    if (pending && current) {
      const verdict = neverSeenPendingStep(pending, current, positionRef.current, Date.now());
      if (verdict !== "keep") neverSeenPendingRef.current = null;
      if (verdict === "fire") announceEvent({ kind: "neverSeen" });
    }
  }, [announceEvent, currentLeg, dispatch]);

  const pollOnce = useCallback(async (): Promise<void> => {
    const s = stateRef.current;
    const leg = currentLeg();
    if (!s || !leg || inFlightRef.current) return;
    if (document.visibilityState === "hidden") return; // 전경 전용(§3.2)
    // 주기 0 = 폴 없음이고 즉폴도 예외가 아니다(A37 ② 설계 리뷰 B1 — done·untrackable에 더해 확정 도착·
    // 비관측 잠금 riding). 종전 done·untrackable 가드를 포함한다.
    if (pollIntervalMs(s) <= 0) return;

    inFlightRef.current = true;
    const controller = new AbortController();
    pollAbortRef.current = controller;
    const phaseGen = s.phaseGen;
    // 조회 기준 역(A16 L3·A34 역 선택)도 세대 축이다 — 역 선택은 국면·phaseGen을 바꾸지 않으므로 이 값을
    // 함께 잡아야 앞 역의 늦은 응답이 새 역 목록으로 커밋되지 않는다(코드 리뷰 M1, iOS는 Task 취소가 막는다).
    const overrideAtStart = boardOverrideRef.current;
    const seq = ++seqRef.current;
    const session = sessionRef.current;
    /** 이 조회를 낸 세션이 아직 살아 있는가(A50) — 아니면 응답은 어느 상태에도 쓰지 않는다. */
    const sameSession = () => sessionRef.current === session;
    // 조기 unsupported에서도 새로고침 응답을 침묵시키지 않는다(§13.2 — 무응답이
    // 곧 "고정" 체감, 접근성 감사 HIGH). 플래그는 항상 소비(누수 시 자동 폴 발화).
    // ⚠ 응답 게시는 성공 경로와 같은 국면 가드를 통과할 때만 — in-flight 중 탑승·
    // 전환으로 국면이 바뀐 뒤의 실패 문구는 새 국면 채널 오염이다(독립 리뷰 WARNING.
    // dispatch는 머신의 phaseGen·seq 방어가 있지만 announce는 그 밖이다).
    const stillSameWaiting = () =>
      stateRef.current?.phase === "waiting" && stateRef.current.phaseGen === phaseGen;
    const finishEarlyUnsupported = () => {
      if (!sameSession()) return;
      const wasRefresh = refreshAnnounceRef.current;
      refreshAnnounceRef.current = false;
      dispatch({ kind: "poll", seq, phaseGen, poll: { kind: "unsupported" } });
      if (wasRefresh && stillSameWaiting()) announce(reasonText("unavailable"));
    };
    try {
      let refreshResponse: string | null = null;
      let resolvedTago: { nodeId: string; cityCode: string } | null = null;
      if (leg.trackMode === "tagoBus") {
        resolvedTago = await resolveTagoIfNeeded(controller.signal);
        if (!sameSession()) return;
        const cacheKey = `${s.legIndex}:${s.phase === "waiting" || s.phase === "boarding" ? "board" : "alight"}`;
        if (!resolvedTago && tagoResolvedRef.current.get(cacheKey) === "unsupported") {
          finishEarlyUnsupported();
          return;
        }
      }
      // done·untrackable은 함수 상단에서 걸렀으므로 여기의 phase는 세 국면뿐.
      const url = trackTargetUrl(
        leg,
        s.phase as "waiting" | "boarding" | "riding" | "arrived",
        resolvedTago,
        boardOverrideRef.current,
        dataLocale(locale),
      );
      if (!url) {
        finishEarlyUnsupported();
        return;
      }
      const res = await fetch(url, { signal: controller.signal });
      if (!sameSession()) return;
      let poll: TrackPoll;
      let rawCount: number | null = null;
      if (!res.ok) {
        poll = { kind: "failed" };
      } else {
        const body = (await res.json()) as {
          status: string;
          items?: TrackItem[];
          rawCount?: number;
        };
        if (!sameSession()) return;
        rawCount = typeof body.rawCount === "number" ? body.rawCount : null;
        poll =
          body.status === "ok"
            ? { kind: "ok", items: body.items ?? [] }
            : body.status === "empty"
              ? { kind: "empty" }
              : { kind: "unsupported" };
      }
      // 대기 목록(§5.1): waiting에서만 UI가 직접 소비(머신은 갱신 시각만 기록).
      // 소실 항목(3분 유지)의 경과·병합을 여기(폴 시점)서 계산해 렌더를 순수하게 둔다.
      if (
        stateRef.current?.phase === "waiting" &&
        stateRef.current.phaseGen === phaseGen &&
        boardOverrideRef.current === overrideAtStart
      ) {
        const items = poll.kind === "ok" ? poll.items : [];
        const now = Date.now();
        const retained = retainedRef.current;
        for (const item of items) {
          if (item.vehicleId) retained.set(item.vehicleId, { item, lastSeenAt: now });
        }
        for (const [key, value] of retained) {
          if (now - value.lastSeenAt > RETAIN_MS) retained.delete(key);
        }
        const liveKeys = new Set(items.map((i) => i.vehicleId ?? ""));
        const departed: WaitingSnapshot["departed"] = [];
        for (const [key, r] of retained) {
          if (!liveKeys.has(key)) {
            departed.push({
              item: r.item,
              minutes: Math.max(1, Math.round((now - r.lastSeenAt) / 60_000)),
            });
          }
        }
        setWaiting({ live: items, departed, reason: waitingEmptyReason(poll, rawCount) });
        // 새로고침 직접 응답(§13.2): 자동 폴 무낭독 규칙의 대상이 아니다 — 사용자
        // 요청의 응답이라 후보 수(0 포함)로 답한다. 조회 실패·미지원만 사유 문장
        // (실패를 "0개"로 말하지 않는다 — 3-state). 0건의 왜는 목록 자리 지속
        // 문장이 담당한다(같은 문장을 통지·화면 두 곳에 남기지 않는다, 감사 M4).
        if (refreshAnnounceRef.current) {
          refreshAnnounceRef.current = false;
          const legNow = currentLeg();
          const reason = waitingEmptyReason(poll, rawCount);
          if (legNow && legNow.trackMode !== "tagoBus") {
            // 화면 목록과 같은 풀(A34 pickVehicle은 그 역에 있는 열차만) — 발화 수와 행 수가 어긋나지 않게(리뷰 M2).
            const pool = [...items, ...departed.map((d) => d.item)];
            const { candidates } = classifyBoardingCandidates(
              // 대기 목록은 조회 역을 이미 떠난 열차를 뺀다(A74) — [이미 탔어요]의 열차 고르기는 빼지 않는다.
              aboardStepRef.current === "pickVehicle" ? aboardCandidates(pool) : boardablePool(pool),
              legNow,
            );
            refreshResponse =
              reason === "unavailable"
                ? reasonText("unavailable")
                : t("waitingCount", { count: candidates.length });
          }
        }
      }
      refreshAnnounceRef.current = false;
      dispatch({ kind: "poll", seq, phaseGen, poll });
      await refreshPosition(controller.signal);
      // 응답은 dispatch 뒤에 게시한다 — 같은 폴의 신호 이벤트 통지(signalRecovered
      // 등)와 배칭될 때 마지막 승자가 새로고침 응답이 되게(감사 M1: 역순이면
      // 응답이 페인트 없이 사라진다).
      if (refreshResponse && sameSession()) announce(refreshResponse);
    } catch {
      if (!sameSession()) return;
      // 새로고침 응답은 실패도 침묵하지 않는다(§13.2 — 무응답이 곧 "고정" 체감).
      // 단 같은 대기 국면일 때만 게시(위 stillSameWaiting 주석 — 리뷰 WARNING).
      const wasRefresh = refreshAnnounceRef.current;
      refreshAnnounceRef.current = false;
      dispatch({ kind: "poll", seq, phaseGen, poll: { kind: "failed" } });
      if (wasRefresh && stillSameWaiting()) announce(reasonText("unavailable"));
      await refreshPosition(controller.signal);
    } finally {
      inFlightRef.current = false;
      if (pollAbortRef.current === controller) pollAbortRef.current = null;
      if (repollRef.current) {
        // 즉폴 요청이 in-flight 폴에 막혔다(`requestImmediatePoll`) — 지금 낸다(다음 예약은 그 폴이 잡는다).
        repollRef.current = false;
        void pollOnce();
      } else if (sameSession()) {
        scheduleNext();
      }
    }
  }, [announce, currentLeg, dispatch, reasonText, refreshPosition, resolveTagoIfNeeded, scheduleNext, t, locale]);

  /**
   * 즉폴 요청(A49) — 국면을 바꾼 사용자 조작·세션 시작·복귀·새로고침이 지나는 **유일한** 즉폴 창구다.
   * in-flight 폴이 있으면 `pollOnce`는 가드에서 조용히 돌아가고 그 폴의 응답은 리듀서가 `phaseGen` 불일치로
   * 버린다. 표식(`repollRef`)이 없으면 그 폴의 `finally`가 `scheduleNext()`만 해서 **새 국면의 첫 조회가 한
   * 주기 밀린다** — 표식을 세워 그 폴의 완료가 대신 즉폴을 내게 한다(A48 기제, iOS `restartPollLoop` 동형).
   * ⚠ 호출부에서 `pollOnce`를 직접 부르지 않는다 — 한 자리라도 우회하면 그 전이만 한 주기 밀린다
   * (`transit-landing-guard.test.ts`가 직접 호출을 창구·`finally` 재폴·타이머 틱 세 자리로 잠근다).
   */
  const requestImmediatePoll = useCallback(() => {
    clearTimer();
    if (inFlightRef.current) repollRef.current = true;
    void pollOnce();
  }, [clearTimer, pollOnce]);

  /** 표식을 다시 판정해 바뀔 때만 쓰고, 표식이 서 있으면 마지막 관측 + 보존 창에 한 번 더 판정한다(설계 리뷰 M2). */
  const refreshBusStopMark = useCallback(
    (now: number) => {
      const judge = (at: number): void => {
        const s = stateRef.current;
        const leg = currentLeg();
        const mark = s && leg ? busStopMarkOf(s, leg, busTrackerRef.current, at) : null;
        setBusStopMark((prev) => (sameBusStopMark(prev, mark) ? prev : mark));
        if (busExpiryTimerRef.current) clearTimeout(busExpiryTimerRef.current);
        busExpiryTimerRef.current = null;
        const observedAt = busTrackerRef.current?.lastObservedAt;
        if (mark && observedAt != null) {
          busExpiryTimerRef.current = setTimeout(
            () => judge(Date.now()),
            Math.max(0, observedAt + BUS_STOP_HOLD_MS - at) + 1,
          );
        }
      };
      judge(now);
    },
    [currentLeg],
  );

  const clearBusStop = useCallback(() => {
    busTrackerRef.current = null;
    setBusStopMark(null);
    if (busExpiryTimerRef.current) clearTimeout(busExpiryTimerRef.current);
    busExpiryTimerRef.current = null;
  }, []);

  const stopSession = useCallback(() => {
    sessionRef.current += 1;
    pollAbortRef.current?.abort();
    clearTimer();
    stateRef.current = null;
    routeRef.current = null;
    reanchorRef.current = null;
    setSessionRoute(null);
    retainedRef.current.clear();
    tagoResolvedRef.current.clear();
    refreshAnnounceRef.current = false;
    positionRef.current = null;
    neverSeenPendingRef.current = null;
    setRidingPosition(null);
    clearBusStop();
    busAlightNoticeRef.current = null;
    setBoardOverride(null);
    setSelectedDescription(null);
    setReboardPickerActive(false);
    setAboardStep(null);
    setBoardingManualAvailable(false);
    // 다음 세션의 phaseGen도 0에서 시작하므로 세대 결박만으로는 옛 거절 문장이 되살아난다(코드 리뷰 #5).
    setExpressBlockedState(null);
    setState(null);
    setWaiting(EMPTY_WAITING);
    // ⚠ setBoardOverride·setSelectedDescription은 useCallback([])이라 안정 정체성이다 —
    // 아래 주석의 "참조 동일성이 세션 스토어의 소유 판정 키"라는 전제를 깨지 않는다.
  }, [clearBusStop, clearTimer, setAboardStep, setBoardOverride, setSelectedDescription]);
  // stopSession은 상태 의존이 없어 안정 정체성이다(참조 동일성이
  // 세션 스토어의 소유 판정 키 — 별도 ref 고정 불필요).

  // tick이 오르면 1폴(마운트 직후 tick 0은 세션 없음 가드로 무시된다).
  // ⚠ 반응 축은 tick 하나다 — pollOnce는 `boardOverride`·로케일을 따라 정체성이 바뀌므로 의존성에
  // 두면 그 변화만으로 폴이 나간다(재선택 역이 있는 세션의 관측 승격 직후 즉폴 → 승격 문장이
  // `trackingStarted`에 덮였다). 이벤트 함수가 최신 pollOnce를 부른다.
  const onPollTick = useEffectEvent(() => void pollOnce());
  useEffect(() => {
    if (pollTick > 0) onPollTick();
  }, [pollTick]);

  /** 게이트 뒤 세션 초기화 공통부(`start`·`startAfterPrewalk`). `prefix`는 시작 문장 앞 한 문장. */
  const beginSession = useCallback(
    (route: TransitGuideRoute, prefix: string | null) => {
      setDoneHandoff(null);
      claimGuideSession(stopSession);
      // 남은 줄 시계를 시작 시각으로(리뷰 #3).
      setRemainingClock(Date.now());
      routeRef.current = route;
      reanchorRef.current = null;
      setSessionRoute(route);
      // 순번·세대는 0에서 다시 시작하므로 옛 세션의 늦은 응답은 세션 식별자가 거른다(A50).
      sessionRef.current += 1;
      pollAbortRef.current?.abort();
      seqRef.current = 0;
      // 다음 세션의 phaseGen도 0에서 시작한다 — 옛 세션의 위치 결박이 같은 세대·열차로 되살아나지 않게.
      positionRef.current = null;
      neverSeenPendingRef.current = null;
      setRidingPosition(null);
      clearBusStop();
      busAlightNoticeRef.current = null;
      const init = initTransitGuide(route, Date.now());
      commit(init);
      const first = route.legs[0];
      const context = waitContextPiece(first, true);
      // E40: 시작 통지가 목적지를 말한다 — 시트 진입 착지는 상태 문장이라 목적지를 만날 채널이 없다.
      const parts = [
        spokenDestinationName
          ? t("startedAt", { dest: spokenDestinationName, count: route.legs.length })
          : t("started", { count: route.legs.length }),
        context.text,
        quickBoardPiece(first).text,
      ];
      if (!first.trackMode) parts.push(t("untrackable"));
      if (prefix) parts.unshift(prefix);
      // ⚠ 목적지 라벨도 `lang` 판정 축이다(E27 §3.8) — 영어 세션에 한국어 목적지명이 실리면
      // 태그가 없을 때 영어 엔진이 **그 이름만 침묵**한다(a11y 감사 2026-09-12).
      const destKo = spokenDestinationName != null && /[가-힣]/.test(spokenDestinationName);
      announce(parts.filter(Boolean).join(" "), context.ko || destKo ? "ko" : undefined);
      requestImmediatePoll();
    },
    [announce, clearBusStop, commit, spokenDestinationName, quickBoardPiece, requestImmediatePoll, stopSession, t, waitContextPiece],
  );

  const start = useCallback(() => {
    if (!guideRoute) return;
    beginSession(guideRoute, null);
  }, [beginSession, guideRoute]);

  /**
   * 승차 전 도보 뒤의 시작(A25 §6). `prewalkCompleted`가 true면 첫 leg의 도보 문맥을 지운 경로로
   * 시작하고 도착 문장을 시작 문장 앞에 붙인다(DistanceBeacon이 언마운트되며 자기 live region을
   * 잃으므로 도착 문장은 이 채널이 낸다). ⚠ 기본값 없음(안전 인자).
   */
  const startAfterPrewalk = useCallback(
    (prewalkCompleted: boolean) => {
      if (!guideRoute || !prewalkTarget) return;
      beginSession(
        prewalkCompleted ? withoutPrewalk(guideRoute) : guideRoute,
        prewalkCompleted
          ? renderText(
              prewalkArrivedLine(isEn, {
                ko: prewalkTarget.name,
                ...(prewalkTarget.nameEn ? { en: prewalkTarget.nameEn } : {}),
              }),
            )
          : null,
      );
    },
    [beginSession, guideRoute, isEn, prewalkTarget, renderText],
  );

  const stop = useCallback(() => {
    releaseGuideSession(stopSession);
    stopSession();
  }, [stopSession]);

  const board = useCallback(
    (lock: TransitLock) => {
      dispatch({ kind: "board", lock });
      // 국면이 바뀌었으니 즉시 하차 추적 1폴(다음 예약은 폴 완료가 잡는다).
      requestImmediatePoll();
    },
    [dispatch, requestImmediatePoll],
  );

  /**
   * "탑승" = 차량 선택(N3). 설명은 선택 차량의 안정 조각(행선·방향)만 — 폴마다 바뀌는
   * 완성 문장은 제외. dispatch **전에** 기록해 vehicleSelected 통지가 빈 설명을 읽지 않는다.
   */
  const boardCandidate = useCallback(
    (candidate: BoardingCandidate, description: TransitLabel | null) => {
      const state = stateRef.current;
      if (state?.phase !== "waiting" || state.signal === "untrackable") return;
      const current = currentLeg();
      if (!current?.trackMode) return;
      // 선택 진입점의 차단 재판정(A16 L1, 설계 리뷰 2차 #3) — 버튼 유무에만 기대지 않는다.
      if (unreachableReason(candidate.item, current)) return;
      // 노선 집합(E76): 고른 차량의 노선으로 leg를 바꾼 뒤 잠근다 — 승차·추적이 그 노선으로 잠긴다.
      const lane = laneForItem(current, candidate.item);
      const leg = (lane ? selectLane(lane.key) : null) ?? current;
      setSelectedDescription(description);
      board({
        mode: current.trackMode,
        routeId: leg.routeId ?? subwayIdForOdsayLine(leg.lineName) ?? "",
        direction: candidate.item.direction,
        vehicleId: candidate.item.vehicleId ?? "",
      });
    },
    [board, currentLeg, selectLane, setSelectedDescription],
  );

  /** "선택한 열차에 탔어요"(boarding → riding 사용자 선언, N3 ① — 관측이 끝난 뒤에만 낼 수 있다). */
  const confirmBoarded = useCallback(() => {
    if (stateRef.current?.phase !== "boarding") return;
    dispatch({ kind: "confirmBoarded" });
    requestImmediatePoll();
  }, [dispatch, requestImmediatePoll]);

  const boardApprox = useCallback(() => {
    const leg = currentLeg();
    if (leg?.trackMode !== "tagoBus") return;
    board({ mode: "tagoBus", routeId: leg.lineName, direction: "", vehicleId: "" });
  }, [board, currentLeg]);

  /**
   * 그 구간부터 안내한다(A93 D4) — 「다음 구간 안내 시작」·「이 구간 안내 시작」·「남은 도보 안내 시작」과 도착 창이 함께 쓰는
   * 한 길. `index`가 구간 수와 같으면 승차가 끝난 것이다. 반환 = 말미 도보 인계(`doneHandoff`)가 남았는가.
   */
  const startLeg = useCallback((index: number): boolean => {
    const before = stateRef.current;
    const route = routeRef.current;
    if (!before || !route) return false;
    if (index < before.legIndex) {
      // 되돌아간 승차 지점까지는 이미 걸었다 — 「도보 N분 이동 후」를 다시 말하지 않는다.
      const rewound = withoutWalkBefore(route, index);
      routeRef.current = rewound;
      setSessionRoute(rewound);
    }
    // 말미 도보로 바로 이어지면 완료 문장을 내지 않는다(E34).
    handoffNowRef.current = index === route.legs.length && walkHandoffAvailableRef.current && route.walkAfterMinutes != null;
    dispatch({ kind: "startLeg", index });
    handoffNowRef.current = false;
    if (stateRef.current?.phase === "done") {
      // 완료 통지는 legAdvanced 이벤트가 이미 냈다 — 세션 자원만 회수하고
      // 패널은 트리거로 복귀한다(done 상태를 화면에 유지하지 않는다).
      // 말미 도보가 있으면 핸드오프 제안을 남긴다(§14.2 — stopSession 전에 건짐).
      const walkMinutes = routeRef.current?.walkAfterMinutes ?? null;
      // 하차 출구(E84)도 경로를 놓기 전에 마지막 구간에서 읽는다(확정 도착 통지와 같은 원천).
      const finalLeg = routeRef.current?.legs.at(-1);
      const exitAlight = finalLeg ? validExitNo(transitDisplayLeg(finalLeg, null).exitAlight) : null;
      releaseGuideSession(stopSession);
      clearTimer();
      stopSession();
      // 여정의 하차 쪽 지정(E70-f): 다음 단계(출구 도보·택시)가 말미 도보 인계를 대신한다 — 둘이 동시에 서지 않는다.
      const rideCompleted = onRideCompletedRef.current;
      if (rideCompleted) {
        rideCompleted();
        return false;
      }
      if (walkMinutes != null) setDoneHandoff({ walkMinutes, exitAlight });
      return walkMinutes != null;
    }
    retainedRef.current.clear();
    setWaiting(EMPTY_WAITING);
    requestImmediatePoll();
    return false;
  }, [clearTimer, dispatch, requestImmediatePoll, stopSession]);

  /**
   * 하차역 선언(A37 ②, spec 2026-09-11 §4.1) — 역 선택(탑승 변경·"이미 탑승" 흐름 둘 다)에서 하차역을 고르면
   * 그 leg를 확정 도착으로 끝낸다. 폴 주기 0 + `pollOnce` 게이트로 폴이 나가지 않는다.
   */
  const declareArrived = useCallback(() => {
    const s = stateRef.current;
    if (!s || (s.phase !== "waiting" && s.phase !== "riding")) return;
    setReboardPickerActive(false);
    setAboardStep(null);
    dispatch({ kind: "declareArrived" });
    setWaiting(EMPTY_WAITING);
    clearTimer();
  }, [clearTimer, dispatch, setAboardStep]);

  const changeBoarding = useCallback(() => {
    dispatch({ kind: "changeBoarding" });
    // §13.1: 소실 항목 3분 버퍼(retained)는 비우지 않는다 — 잘못 잠근 채 이동한
    // 뒤 돌아온 목록에서 원래 열차가 사라지던 경로(§5.1 늦은 선택 수용의 구멍).
    // 스냅숏만 비우고 즉폴이 재구성한다(직전 국면의 낡은 목록 표시 방지).
    setWaiting(EMPTY_WAITING);
    requestImmediatePoll();
  }, [dispatch, requestImmediatePoll]);

  /**
   * 탑승 변경 진입(A16 L3). 지하철은 지금 있는 역을, 서울버스는 지금 있는 정류장을(E76 후속 ⓔ — 한 정거장 전에 내린
   * 뒤 원래 승차 정류소 도착만 듣던 420 사례) 먼저 묻는다. 판정은 `reboardStopPickable`. iOS `beginReboard` 미러.
   */
  const beginReboard = useCallback(() => {
    const leg = currentLeg();
    // 승차 중의 새 [탑승 변경]은 새 원본을 잡는다 — 지난 재기준의 원본이 남으면 다음 취소가 옛 leg를 되살린다.
    if (stateRef.current?.phase !== "waiting") reanchorRef.current = null;
    if (leg && reboardStopPickable(leg)) {
      setReboardPickerActive(true);
      return;
    }
    changeBoarding();
  }, [changeBoarding, currentLeg]);

  const cancelReboard = useCallback(() => setReboardPickerActive(false), []);

  /**
   * 재기준 정류장의 노선 집합(E76 후속 ⓔ §2.4) — 그 정류장에서 같은 하차 정류장에 서는 서울버스 노선을 서버가 센다. 결박: 세션·
   * 재기준 세대·대기 국면·그 leg 그대로일 때만 반영한다(차량을 골랐거나 다른 정류장을 골랐으면 버린다 — 그 leg는 `lanesPending`이
   * 남아 「노선 모름」으로 정직하다). 실패는 조용하다 — 단일 노선 대기가 이미 돌고 있다.
   */
  const fetchReanchorLanes = useCallback(
    async (leg: TransitGuideLeg, gen: number) => {
      const board = leg.boardStop;
      const alight = leg.alightStop;
      if (!board?.arsId || !board.localId || !alight?.localId || !leg.routeId) return;
      const session = sessionRef.current;
      const url = `/api/transit/track?mode=seoulBus&phase=lanes&arsId=${encodeURIComponent(board.arsId)}&boardId=${encodeURIComponent(board.localId)}&alightId=${encodeURIComponent(alight.localId)}&routeId=${encodeURIComponent(leg.routeId)}&lang=${dataLocale(locale)}`;
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const body = (await res.json()) as { status?: string; routes?: TransitLaneRoute[]; unverified?: number };
        if (
          sessionRef.current !== session ||
          reanchorRef.current?.gen !== gen ||
          stateRef.current?.phase !== "waiting" ||
          currentLeg() !== leg
        ) {
          return;
        }
        if (body.status !== "ok" || !Array.isArray(body.routes)) return;
        const lanes = lanesWithRoutes(leg, body.routes);
        // 확인된 다른 노선 0 ∧ 미확인 있음(예산 소진·경유 조회 실패)은 「단일 노선 확정」이 아니다 — 「노선 모름」을 남긴다(리뷰 M1 취지).
        if (!lanes && (body.unverified ?? 0) > 0) return;
        const filled: TransitGuideLeg = { ...leg };
        delete filled.lanesPending;
        if (lanes) filled.lanes = lanes;
        replaceCurrentLeg(filled);
        if (lanes) requestImmediatePoll();
      } catch {
        // 네트워크 실패 — 조용히(`lanesPending` 유지).
      }
    },
    [currentLeg, locale, replaceCurrentLeg, requestImmediatePoll],
  );

  /**
   * 서울버스 정류장 재기준(E76 후속 ⓔ §2.2): 고른 정류장 기준 leg로 바꾸고 다시 기다린다. 첫 정류장(원래 승차)은 종전대로
   * 원래 leg 대기다. ⚠ 3분 보관 후보를 비운다(설계 리뷰 H1) — 옛 정류장 차량이 새 목록에 섞이면 그 차량을 지금 노선으로 잠근다.
   */
  const reseatSeoulBus = useCallback(
    (legIndex: number, leg: TransitGuideLeg, stopIndex: number) => {
      const next = legFromStop(leg, stopIndex);
      if (!next) {
        reanchorRef.current = null;
        changeBoarding();
        return;
      }
      const gen = ++reanchorGenRef.current;
      reanchorRef.current = { legIndex, snapshot: leg, gen };
      replaceCurrentLeg(next);
      retainedRef.current.clear();
      changeBoarding();
      void fetchReanchorLanes(next, gen);
    },
    [changeBoarding, fetchReanchorLanes, replaceCurrentLeg],
  );

  /**
   * 사용자가 고른 현재 역으로 재선택한다(A16 L3). 인자는 **세션 경로 `viaStops`의 인덱스**다 —
   * 이름을 받는 판을 남기면 그것이 다시 동명 역 모호 경로가 된다(spec §3.6).
   */
  const changeBoardingAt = useCallback(
    (stopIndex: number) => {
      const s = stateRef.current;
      const leg = currentLeg();
      if (s && leg?.trackMode === "seoulBus") {
        setReboardPickerActive(false);
        reseatSeoulBus(s.legIndex, leg, stopIndex);
        return;
      }
      setBoardOverride(stopIndex);
      setReboardPickerActive(false);
      // in-flight 폴과 겹쳐도 새 역 첫 조회가 밀리지 않는다 — `changeBoarding`의 즉폴 창구가 맡는다(A48·A49).
      changeBoarding();
    },
    [changeBoarding, currentLeg, reseatSeoulBus, setBoardOverride],
  );

  /**
   * 탑승 변경 취소(§13.1) — 직전 잠금·국면으로 복귀(머신이 previousLock·previousPhase
   * 소유). ⚠ `board(previousLock)`으로 돌리면 식별자 잠금은 boarding으로 가서 이미
   * 탄 사용자가 승차 정류소 폴링으로 되돌아간다(설계 리뷰 M5) — 전용 입력이 정본.
   */
  const cancelChangeBoarding = useCallback(() => {
    if (stateRef.current?.phase !== "waiting") return;
    const previous = stateRef.current?.previousLock;
    if (!previous) return;
    // 노선 집합(E76): 변경 중에 다른 노선을 골랐다 취소하면 leg도 직전 잠금의 노선으로 돌아가야 한다
    // (서울버스 잠금의 routeId가 그 노선 키다 — 집합 밖·단일 노선이면 아무것도 하지 않는다).
    // 정류장 재기준(E76 후속 ⓔ)을 취소하면 [탑승 변경] 직전 leg(원래 정류장·집합)로 되돌린 뒤 노선을 맞춘다.
    const reanchor = reanchorRef.current;
    reanchorRef.current = null;
    if (reanchor && reanchor.legIndex === stateRef.current.legIndex) {
      replaceCurrentLeg(reanchor.snapshot);
      retainedRef.current.clear();
    }
    if (previous.mode === "seoulBus") selectLane(previous.routeId);
    dispatch({ kind: "restoreBoarding" });
    requestImmediatePoll();
  }, [dispatch, replaceCurrentLeg, requestImmediatePoll, selectLane]);

  /** "이미 탔어요"(§13.2) — 식별자 없는 근사 잠금(tagoBus 계약 동형). */

  /**
   * "이미 탔어요"(§13.2 근사 잠금). `express`는 급행 확인 프롬프트(spec 2026-09-02 §6, 급행 집합이
   * 있는 노선에서만 패널이 묻는다)의 답 — true면 하차역 정차를 판정해 통과 급행이면 잠그지 않고 차단
   * 문장을 낸다(결정적 문장 재사용), 정차하면 급행 선언 잠금(상시 문장 근거 — 하차역 목록의 급행 우선 매칭은
   * 2026-09-11 비관측 잠금으로 은퇴). 프롬프트가 없는 노선은 undefined로 종전 그대로.
   */
  const boardAlready = useCallback(
    (express?: boolean) => {
      const leg = currentLeg();
      if (!leg?.trackMode || leg.trackMode === "tagoBus") return;
      if (express && declaredExpressVerdict(leg) === "skips") {
        // 통지는 내지 않는다 — 패널이 그 문장 행에 착지하고 착지 낭독이 곧 답이다(a11y 감사: 같은 문장을
        // live region과 DOM에 함께 두면 이중 낭독, 헌장 §5 "라벨 변화로 전달").
        const note = piece(expressSkipsAlightLine(isEn, displayLegOf(leg, null)));
        const lang = note.ko ? "ko" : undefined;
        setExpressBlockedState({ text: note.text, lang, gen: stateRef.current?.phaseGen ?? -1 });
        return;
      }
      setExpressBlockedState(null);
      board({
        mode: leg.trackMode,
        routeId: leg.routeId ?? subwayIdForOdsayLine(leg.lineName) ?? "",
        direction: leg.wayCode === 1 ? "상행" : leg.wayCode === 2 ? "하행" : "",
        vehicleId: "",
        ...(express ? { express: true } : {}),
      });
    },
    [board, currentLeg, displayLegOf, isEn, piece],
  );

  /** [이미 탔어요](A34 ②) — 지하철이면 역부터 묻는다. 그 밖(서울버스)은 종전대로 곧장 근사(비관측) 잠금. */
  const beginAboard = useCallback(() => {
    const leg = currentLeg();
    if (stateRef.current?.phase !== "waiting" || !leg) return;
    if (leg.trackMode === "subway" && leg.viaStops.length > 0) {
      setAboardStep("pickStation");
      return;
    }
    boardAlready();
  }, [boardAlready, currentLeg, setAboardStep]);

  const cancelAboard = useCallback(() => {
    if (aboardStepRef.current !== "pickStation") return;
    setAboardStep(null);
  }, [setAboardStep]);

  /** 역 선택 응답(pickStation): 하차역이면 도착 선언, 그 밖은 그 역 기준 목록으로(스냅숏·3분 버퍼 소거). */
  const pickAboardStation = useCallback(
    (stopIndex: number) => {
      const leg = currentLeg();
      if (!leg || aboardStepRef.current !== "pickStation") return;
      if (stopIndex === leg.viaStops.length - 1) {
        declareArrived();
        return;
      }
      setBoardOverride(stopIndex);
      setAboardStep("pickVehicle");
      retainedRef.current.clear();
      setWaiting(EMPTY_WAITING);
      // in-flight 폴의 응답은 기준 역 축이 폐기하고, 새 역 첫 조회는 즉폴 창구가 그 폴 완료 직후로 당긴다.
      requestImmediatePoll();
    },
    [currentLeg, declareArrived, requestImmediatePoll, setAboardStep, setBoardOverride],
  );

  const pickAnotherAboardStation = useCallback(() => {
    if (aboardStepRef.current !== "pickVehicle") return;
    setAboardStep("pickStation");
  }, [setAboardStep]);

  /** pickVehicle 목록에서 고른 열차로 riding 직행(식별 잠금, 선언 — boarding을 지나지 않는다). */
  const boardAboardCandidate = useCallback(
    (candidate: BoardingCandidate, description: TransitLabel | null) => {
      const leg = currentLeg();
      if (!leg?.trackMode || !candidate.item.vehicleId || aboardStepRef.current !== "pickVehicle") return;
      if (unreachableReason(candidate.item, leg)) return;
      setSelectedDescription(description);
      aboardBoardRef.current = true;
      dispatch({
        kind: "boardAboard",
        lock: {
          mode: leg.trackMode,
          routeId: leg.routeId ?? subwayIdForOdsayLine(leg.lineName) ?? "",
          direction: candidate.item.direction,
          vehicleId: candidate.item.vehicleId,
        },
      });
      aboardBoardRef.current = false;
      requestImmediatePoll();
    },
    [currentLeg, dispatch, requestImmediatePoll, setSelectedDescription],
  );

  /** 새로고침(§13.2) — 즉폴 + 결과를 직접 응답으로 통지(자동 폴 무낭독의 예외). */
  const refreshWaiting = useCallback(() => {
    if (stateRef.current?.phase !== "waiting") return;
    refreshAnnounceRef.current = true;
    requestImmediatePoll();
  }, [requestImmediatePoll]);

  // 탭 숨김·복귀(§3.2): 숨김은 폴링 정지(예약 취소), 복귀는 즉시 1폴 + 상태 통지.
  useEffect(() => {
    const onVisibility = () => {
      if (!stateRef.current) return;
      if (document.visibilityState === "hidden") {
        clearTimer();
        return;
      }
      const current = stateRef.current;
      // 도착 창이 서 있으면 창이 지금 상태다 — 복귀 문장을 겹치지 않는다(A93 D6). 즉폴은 낸다: 숨김이 예약을 지웠으므로
      // 여기서 돌아가면 추정 도착의 재관측이 영영 오지 않는다.
      if (arrivalPromptOpenRef.current) {
        requestImmediatePoll();
        return;
      }
      const legNow = currentLeg();
      // 숨김 동안 위치가 낡았을 수 있어 보존 창은 **지금** 시각으로 판정한다(렌더 시계는 숨김 전에 멈춰 있다).
      const located = current ? positionStatusIndex(current, positionRef.current, Date.now()) : null;
      // 현재역 조각은 한국어 폴백일 수 있다 — 다른 통지 경로처럼 `lang: "ko"`를 싣는다(구현 리뷰 m2).
      const locatedPiece =
        current && legNow && located != null
          ? piece(currentStationLine(isEn, displayLegOf(legNow, null).stops[located]))
          : null;
      announce(
        [
          t("resumed"),
          locatedPiece
            ? locatedPiece.text
            : current
            ? signalText(
                current.signal,
                current.phase,
                legNow?.mode === "subway",
                current.lock != null && isUnobservedTransitLock(current.lock),
              )
            : "",
        ]
          .filter(Boolean)
          .join(" "),
        locatedPiece?.ko ? "ko" : undefined,
      );
      requestImmediatePoll();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [announce, clearTimer, currentLeg, displayLegOf, isEn, piece, requestImmediatePoll, signalText, t]);

  // 언마운트: 자원 회수(통지 없음 — 언마운트 전이의 통지는 뷰 몫, §3.3).
  useEffect(() => {
    return () => {
      releaseGuideSession(stopSession);
      stopSession();
      if (reannounceTimerRef.current !== null) {
        window.clearTimeout(reannounceTimerRef.current);
        reannounceTimerRef.current = null;
      }
    };
  }, [stopSession]);

  /** 대기 목록(소실 유지 병합, §5.1). 후보 판정은 순수 함수. */
  const waitingOptions = useMemo((): {
    options: WaitingOption[];
    directionUncertain: boolean;
    aboardFilteredOut: boolean;
  } => {
    const s = state;
    const leg = s && guideRoute ? guideRoute.legs[s.legIndex] : null;
    if (!s || !leg || s.phase !== "waiting" || !leg.trackMode || leg.trackMode === "tagoBus") {
      return { options: [], directionUncertain: false, aboardFilteredOut: false };
    }
    // 스냅숏은 폴 시점에 계산됐다(렌더 순수성) — 여기서는 순수 판정·매핑만.
    // 소실 항목은 vehId 보유만 유지되므로(retained 조건) 경과 매핑 키는 vehId다.
    const departedMinutesByKey = new Map<string, number>(
      waiting.departed.flatMap((d) =>
        d.item.vehicleId ? [[d.item.vehicleId, d.minutes] as [string, number]] : [],
      ),
    );
    // "이미 탑승" pickVehicle 단계는 그 역에 있는 열차만(A34 ② 후보 필터 — 두 정거장 밖 열차는 타고 있을 수 없다).
    const pool = [...waiting.live, ...waiting.departed.map((d) => d.item)];
    const aboardPicking = aboardStep === "pickVehicle";
    const { candidates, directionUncertain } = classifyBoardingCandidates(
      // 대기 목록은 조회 역을 이미 떠난 열차를 뺀다(A74) — [이미 탔어요]의 열차 고르기는 빼지 않는다.
      aboardPicking ? aboardCandidates(pool) : boardablePool(pool),
      leg,
    );
    // 필터 전멸(그 역에 있는 열차가 없다)은 "진짜 0건"과 다른 상태다(3-state, 코드 리뷰 M3).
    const aboardFilteredOut =
      aboardPicking && candidates.length === 0 && classifyBoardingCandidates(pool, leg).candidates.length > 0;
    const options = candidates.map((candidate, index): WaitingOption => {
      const vid = candidate.item.vehicleId;
      return {
        candidate,
        departedMinutes: vid ? (departedMinutesByKey.get(vid) ?? null) : null,
        // vehId 없는 항목의 키를 완성 문장으로 두면 문장 갱신마다 remount되어
        // 포커스가 폴마다 튕긴다(감사 L2) — 슬롯 위치 폴백(§5.1 상대 순서 유지).
        key: vid || `slot-${index}`,
      };
    });
    return { options, directionUncertain, aboardFilteredOut };
  }, [aboardStep, guideRoute, state, waiting]);

  /** 상시 표시 문자열(§12.3) — 패널이 그대로 렌더한다(별도 조립 금지). */
  const activeRoute = sessionRoute ?? guideRoute;

  /**
   * 버스 승차 중 세션 전용 위치 스트림(E48 §5, 설계 리뷰 M3) — 공유 위치 스토어를 **덮지 않는다**. 스토어 좌표를 폴마다
   * 갈아 끼우면 "현재 위치" 주소 재조회·표시줄 라벨 교체가 승차 내내 반복된다(`current-address-store`는 새로고침에서만
   * 좌표가 바뀐다는 전제다). 도보 안내(`useRouteGuide`)처럼 안내가 자기 watch를 쥐고, fix는 표시 상태에만 들어간다.
   * 켜는 조건: 버스 riding(폴이 도는 동안 — iOS keep-alive와 같은 조건이라 비관측 잠금·추적 불가 구간은 두 플랫폼 모두
   * 표식이 없다, 접근성 감사 MINOR-1) ∧ 전경 ∧ **권한이 있다고 알려진 스토어**(`ready`, 또는 시간 초과·위치 불가로 끝난
   * `denied` — 그 둘은 권한이 허용된 뒤에만 나서 팝업을 만들지 않는다). 스토어는 구독한다 — riding 뒤에 권한이 확인되어도
   * 열리고(구현 리뷰 m5), 다른 화면의 강제 재측위가 시간 초과로 끝나도 스트림을 닫지 않는다(검증 리뷰 MINOR-1).
   */
  const busRiding =
    state != null &&
    activeRoute?.legs[state.legIndex] != null &&
    busStopApplies(state, activeRoute.legs[state.legIndex]) &&
    pollIntervalMs(state) > 0;
  const geo = useGeolocation();
  const geoAllowed = geo.status === "ready" || (geo.status === "denied" && geo.reason != null && geo.reason !== "denied");
  const [foreground, setForeground] = useState(true);
  useEffect(() => {
    const onVisibility = () => setForeground(document.visibilityState !== "hidden");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);
  /** A69 GPS 도착 한 마디 — 문장 판정은 그 순간의 언어·투영으로(효과 의존성에 넣으면 스트림이 다시 열린다). */
  const announceAlightReached = useEffectEvent((leg: TransitGuideLeg) => {
    const p = piece(alightStopReachedLine(isEn, displayLegOf(leg, null)));
    announce(p.text, p.ko ? "ko" : undefined);
  });
  useEffect(() => {
    if (!busRiding || !foreground || !geoAllowed) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const s = stateRef.current;
        const leg = currentLeg();
        if (!s || !leg) return;
        const now = Date.now();
        const fix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          // 측정 시각 기준 — 값이 이상하면 나이 상한이 `stale`로 거른다(표식 부재가 정직한 폴백).
          ageSeconds: (now - pos.timestamp) / 1000,
        };
        const result = busStopStep(busTrackerRef.current, s, leg, fix, now);
        busTrackerRef.current = result.tracker;
        refreshBusStopMark(now);
        // A69: 표시 전용 계약의 의도된 예외 하나 — 통지만 내고 리듀서 입력(dispatch)으로 흘러가지 않는다.
        const notice = busAlightNoticeStep(busAlightNoticeRef.current, s, leg, result, fix, now);
        busAlightNoticeRef.current = notice.notice;
        if (notice.speak) announceAlightReached(leg);
      },
      () => {
        // 오류(일시 실패·타임아웃)는 fix가 없다는 뜻일 뿐이다 — 만료 타이머가 표식을 거둔다.
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [busRiding, foreground, geoAllowed, currentLeg, refreshBusStopMark]);
  const status = useMemo(() => {
    const leg = state && activeRoute ? activeRoute.legs[state.legIndex] : null;
    return state && leg ? buildStatus(state, leg, ridingPosition, positionClock) : { text: "" };
  }, [activeRoute, buildStatus, state, ridingPosition, positionClock]);

  // 남은 줄 시계의 주기 갱신 — 세션 밖에서는 멈춘다.
  const sessionLive = state != null;
  useEffect(() => {
    if (!sessionLive) return;
    const id = window.setInterval(() => setRemainingClock(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [sessionLive]);
  const remaining = useMemo(() => {
    const leg = state && activeRoute ? activeRoute.legs[state.legIndex] : null;
    if (!state || !activeRoute || !leg) return "";
    return renderText(
      remainingLine(
        isEn,
        transitRemaining({
          route: activeRoute,
          legIndex: state.legIndex,
          phase: state.phase,
          remaining: state.remaining,
          hereStopIndex: viaStopHereIndexWithBusStop(state, leg, ridingPosition, busStopMark, positionClock),
          lastMessage: state.lastMessage,
          signal: state.signal,
          boardStopIndex: boardOverride,
          // 조회 시점과 30초 시계 중 늦은 쪽 — 진행 상황을 누른 직후 화면 줄이 통지와 어긋나지 않게.
          nowMs: Math.max(remainingClock, positionClock),
        }),
      ),
    );
  }, [activeRoute, boardOverride, busStopMark, isEn, positionClock, remainingClock, renderText, ridingPosition, state]);

  /** 마지막 승차 뒤에 이어질 안내(A93 D1) — 복합 경로의 다음 단계, 말미 도보 인계, 없으면 null. */
  const afterRide: "nextStep" | "walk" | null = hasNextStep
    ? "nextStep"
    : walkHandoffAvailable && activeRoute?.walkAfterMinutes != null
      ? "walk"
      : null;
  const arrivalPrompt = useMemo((): { text: string; lang?: "ko" } | null => {
    const leg = state && activeRoute ? activeRoute.legs[state.legIndex] : null;
    if (!state || !activeRoute || !leg) return null;
    // 웹에는 잘못 내림 복구(E78)가 없다.
    if (!transitArrivalPromptDue({ phase: state.phase, answered: arrivalAnswered, recoveryPending: false })) return null;
    const certain = state.arrivedCertain === true;
    const hasNext = state.legIndex < activeRoute.legs.length - 1 || afterRide !== null;
    const pieces = [
      piece(arrivalTitleLine(isEn, displayLegOf(leg, null).alight, certain)),
      ...afterArrivalPieces(leg, activeRoute, state.legIndex, certain, true),
      { text: t(hasNext ? "arrivalAskNext" : "arrivalAskStop"), ko: false },
    ];
    return {
      text: pieces.map((p) => p.text).join(" "),
      ...(pieces.some((p) => p.ko) ? { lang: "ko" as const } : {}),
    };
  }, [activeRoute, afterArrivalPieces, arrivalAnswered, displayLegOf, afterRide, isEn, piece, state, t]);
  const promptOpen = arrivalPrompt !== null;
  useLayoutEffect(() => {
    arrivalPromptOpenRef.current = promptOpen;
  }, [promptOpen]);
  const answerArrivalPrompt = useCallback(() => setArrivalAnswered(true), []);

  return {
    startable: guideRoute !== null,
    /** 세션 중엔 실제로 도는 경로(승차 전 도보를 지운 것일 수 있다), 아니면 props 파생. */
    guideRoute: activeRoute,
    prewalkTarget,
    state,
    /**
     * 경유역 목록의 "현재 위치" index — 도착 유래(`arvlMsg3`)·실시간 열차 위치(E35)·버스 기기 위치(E48) 중 큰 값.
     * 조인은 한국어 원문으로 한다(표시 투영과 index 1:1).
     */
    viaStopHere:
      state && activeRoute?.legs[state.legIndex]
        ? viaStopHereIndexWithBusStop(state, activeRoute.legs[state.legIndex], ridingPosition, busStopMark, positionClock)
        : null,
    statusText: status.text,
    /** 남은 정거장·환승·시간 한 줄(E95 ③). 비면 줄이 없다. 세션 언어 그대로라 `lang` 태그가 없다. */
    remainingText: remaining,
    /** 상시 표시 줄의 `lang`(한국어 폴백일 때만 "ko"). */
    statusLang: status.lang,
    liveMessage,
    /** live region의 `lang`(한국어 폴백이 섞인 통지일 때만 "ko"). */
    liveLang,
    // 외부(패널 중지 통지 등)도 같은 가드를 태운다 — 직접 setState 노출 금지.
    setLiveMessage: announce,
    waitingOptions: waitingOptions.options,
    directionUncertain: waitingOptions.directionUncertain,
    /** pickVehicle에서 그 역에 있는 열차가 없어 목록이 빈 상태(원 목록엔 후보가 있다) — 사유 문장이 갈린다. */
    aboardFilteredOut: waitingOptions.aboardFilteredOut,
    /** 대기 목록 0건 사유(§13.3) — 항목이 있으면 null. */
    waitingReason: waiting.reason,
    /** 완료 후 도보 핸드오프 제안(§14.2) — 말미 도보가 없으면 null. */
    doneHandoff,
    start,
    startAfterPrewalk,
    stop,
    boardCandidate,
    confirmBoarded,
    boardApprox,
    boardAlready,
    expressBlockedNote,
    /** boarding 국면의 선택 차량 설명(상시 표시용). */
    selectedDescription,
    startLeg,
    afterRide,
    declareArrived,
    changeBoarding,
    beginReboard,
    cancelReboard,
    changeBoardingAt,
    reboardPickerActive,
    boardingManualAvailable,
    /** 사용자 입력 유래 전이 순번(A47) — 패널 착지 판정의 출처 축. */
    userTransitionSeq,
    /** "이미 탑승" 흐름(A34 ②) — null이면 종전 대기 목록. */
    aboardStep,
    beginAboard,
    cancelAboard,
    pickAboardStation,
    pickAnotherAboardStation,
    boardAboardCandidate,
    cancelChangeBoarding,
    refreshWaiting,
    /** 도착 창(A93 D5) — 도착 국면에서 유도한다. 답했거나 도착이 아니면 null. */
    arrivalPrompt,
    answerArrivalPrompt,
  };
}
