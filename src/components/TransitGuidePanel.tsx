"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
} from "react";
import { useLocale, useTranslations } from "next-intl";
import { useGuideTrip, type GuideTripStore } from "@/hooks/useGuideTrip";
import { useTransitGuide } from "@/hooks/useTransitGuide";
import { useTransitRecovery } from "@/hooks/useTransitRecovery";
import { joinText } from "@/lib/format";
import { guideAdvanceVerdict, guideRecoveryOffered, guideRecoveryUsesLastRide } from "@/lib/guide-advance";
import { guideGuidedSegment, guideSegmentIndex, type GuideSegment } from "@/lib/guide-segments";
import { claimGuideSession, releaseGuideSession } from "@/lib/guide-session-store";
import {
  segmentJourneyStage,
  tripAlightDesignated,
  tripLeavingJourney,
  tripRideRoute,
  tripSegments,
  tripWalkTarget,
  tripWithLeg,
  tripWithRoute,
  type GuideTripPlace,
} from "@/lib/guide-trip";
import { JOURNEY_BRIDGE_DELAY_MS, JOURNEY_HANDOFF_DELAY_MS } from "@/lib/journey/journey-step";
import { laneLabel, transitDisplayItem, transitDisplayLeg, type TransitLabel } from "@/lib/transit-display";
import { buildTransitGuideRoute, laneForItem, needsExpressPrompt, type TransitPrewalkTarget } from "@/lib/transit-guide";
import {
  candidateDescLine,
  expressSkipsAlightLine,
  prewalkArrivedLine,
  prewalkStartLine,
  terminatesEarlyLine,
  vehicleDescLine,
} from "@/lib/transit-guide-text";
import type { TransitRoute } from "@/lib/types";
import {
  SegmentedBeacon,
  SegmentViewButtons,
  useSegmentText,
  useSegmentView,
  ViaStops,
  ViewedSegment,
} from "./GuideSegmentView";
import { StationPicker } from "./StationPicker";
import { TransitRecovery } from "./TransitRecovery";

/** 복합 경로가 이 패널에 맡기는 것(E97) — 문맥은 복합 경로의 것이고, 대중교통 밖의 구간은 복합 경로가 시작한다. */
export interface TransitPanelJourney {
  trip: GuideTripStore;
  /** 이 구간부터 시작한다(`from` = 떠나온 구간의 순번). null이면 대중교통의 처음부터. */
  startAt: { segment: GuideSegment; from: number | null } | null;
  startOutside: (index: number) => void;
  /** 마지막 탈것을 내렸고 다음은 이 패널 밖의 구간이다. */
  onRideCompleted: () => void;
}

/** 승차 세션이 아닌 단계. 셋 다 null이면 승차 세션이 돌거나 안내가 없다. `key`는 그 단계 하나를 가리켜 늦은 콜백을 거른다. */
type PanelStage =
  /** 승차 구간 `leg` 앞의 도보 안내(승차 전·환승). */
  | { kind: "walk"; key: number; leg: number; target: TransitPrewalkTarget }
  /** 마지막 하차 뒤 목적지까지. `halted`면 멈춘 채 남아 다시 시작을 기다린다. */
  | { kind: "finalWalk"; key: number; exitLead: string | null; halted: boolean }
  /** 고른 구간을 여는 세션 사이의 틈. */
  | { kind: "pending"; key: number; segment: GuideSegment; from: number | null; delayMs: number; walkHalted: boolean };

/**
 * 대중교통 실시간 안내 패널(B2 §3.2·§5) — DistanceBeacon과 같은 disclosure
 * 패턴: 평소엔 시작 버튼 하나, 누르면 세션 시작 + 컨트롤 인라인 펼침.
 *
 * 안내 하나는 구간(도보·승차)의 줄이다(E97). 승차는 `useTransitGuide` 세션이, 도보는 `DistanceBeacon`이 맡고 이 패널이 문맥
 * (`GuideTrip`)을 들고 둘을 잇는다. 도착하면 문장을 들을 시간을 두고 다음 구간으로 넘어간다(D4). 다음 구간이 없으면 머문다.
 *
 * 접근성 계약:
 * - 통지는 화면의 단일 polite 창구 하나(`announce` prop — 훅의 liveMessage를 올린다).
 *   최신이 이전을 대체하므로 supersede가 구조적으로 성립(§6.1). ⚠ 이 패널은 자기
 *   live region을 두지 않는다(A40) — 폴 타이머가 돌리는 채널과 사용자 조작이 돌리는
 *   채널이 따로 있으면 겹치는 순간 한쪽이 잘린다.
 * - 상시 표시(구간·잔여·최신 문장·신호 상태·마지막 갱신)는 live region 밖
 *   (묶음 A 계약 재사용) — 무통지 구간에도 "무엇을 기다리는지"를 답한다(§6.1).
 * - 대기 목록 항목 정체성은 차량·열차 식별자(폴링 갱신이 포커스를 흔들지
 *   않게, §5.1). 항목 라벨은 행위구("…에 탑승").
 * - 이웃 구간은 안내를 그대로 둔 채 넘겨 볼 수 있다(E97 D3). 보는 구간은 이 패널의 화면 상태다.
 */
export function TransitGuidePanel({
  route,
  triggerLabel,
  dest,
  walkAccessible,
  announce,
  onActiveChange,
  autoStart = false,
  journey,
  onStopped,
}: {
  route: TransitRoute;
  triggerLabel: string;
  /** 목적지 좌표·라벨 — 말미 도보와 다시 길찾기의 대상. 없으면 둘 다 없다. 복합 경로는 문맥의 목적지를 쓴다. */
  dest?: { lat: number; lng: number; name: string };
  /**
   * 계단 회피 — 도보 구간 안내에 그대로 싣는다. 사용자가 길찾기 화면에서
   * 켠 설정이므로 대중교통을 거쳐 도착한 도보 구간에도 적용되는 것이 기대에 맞고,
   * iOS 인계 경로(`DirectionsTabView.startWalkHandoff`)와 계약이 갈리면 안 된다.
   */
  walkAccessible: boolean;
  /**
   * 이 화면의 **단일 polite 창구**(A40). 기본값 없음 — 생략이 컴파일을 통과하면
   * 통지가 조용히 사라진다(안전 인자에 기본값 금지). 아래 도보 비콘에도 그대로 내린다.
   */
  announce: (text: string, lang?: "ko") => void;
  /** 세션 활성 전이 통지. 대안 disclosure 안에 마운트된 패널이 접힘으로
      unmount되면 세션이 조용히 죽으므로, 부모가 이 신호로 강제 펼침을 유지한다. */
  onActiveChange?: (active: boolean) => void;
  /**
   * 마운트 뒤 1회 안내를 시작한다(E70-f 여정의 대중교통 단계 — 사용자는 이미 [안내 시작]을 눌렀다). 시작은 커밋 뒤 effect
   * (창구가 빈 채로 먼저 DOM에 있어야 첫 통지가 발화된다).
   */
  autoStart?: boolean;
  /** 복합 경로의 대중교통 단계일 때만. */
  journey?: TransitPanelJourney;
  /**
   * 안내(도보 구간 포함)가 이 패널 안에서 끝났을 때 1회 — 사용자 종료·다른 세션의 claim·말미 도보 도착. 복합 경로의 다음 단계로
   * 넘어가면 부르지 않는다. 언마운트는 자원 회수라 부르지 않는다.
   */
  onStopped?: () => void;
}) {
  const { t, isEn, render, langOf, alightPrepOf, segmentSummary } = useSegmentText();
  const tBeacon = useTranslations("beacon");
  const tGuide = useTranslations("guide");
  const tDirections = useTranslations("directions");
  const locale = useLocale();

  const ownTrip = useGuideTrip(() => null);
  const store = journey?.trip ?? ownTrip;
  const trip = store.trip;
  const guide = useTransitGuide(route, {
    onLegReplaced: (index, leg) => store.update((held) => tripWithLeg(held, index, leg)),
    onRide: (leg) => store.update((held) => ({ ...held, lastRide: leg })),
  });

  // 안내 문장을 화면의 단일 창구로 올린다(A40). ⚠ **빈 값은 게시하지 않는다** — 훅은
  // 같은 문장을 다시 말하려고 `"" → 같은 문장`으로 되돌리는데, 그 빈 값을 그대로
  // 올리면 창구에 떠 있던 다른 게시자의 문장을 지운다(대안 경로마다 이 패널이 하나씩
  // 마운트되므로 세션 없는 패널의 빈 값도 같은 방식으로 새어 나간다). 재발화는 창구의
  // seq 키가 맡는다. 닫힌 뒤의 중지·완료 통지도 이 경로로 나가므로 open 조건 밖이다.
  useEffect(() => {
    if (!guide.liveMessage) return;
    announce(guide.liveMessage, guide.liveLang);
  }, [guide.liveMessage, guide.liveLang, announce]);

  /**
   * 선택 차량 설명을 **ko·en 쌍**으로 얼린다 — 렌더 문자열을 저장하면 세션 도중 언어를 바꿨을 때
   * 그 조각만 옛 언어로 남는다(안정 조각인 행선·방향만, 완성 문장은 폴마다 바뀐다).
   */
  const descLabelOf = (item: ReturnType<typeof transitDisplayItem>): TransitLabel | null => {
    const en = vehicleDescLine(true, item);
    const ko = render(vehicleDescLine(false, item));
    // ⚠ **비면 null이다.** 서울버스는 행선·방향이 둘 다 없어 설명이 빈 문자열인데, 빈 라벨
    // 객체는 truthy라 상시 표시에 "선택한 차량: ." 같은 빈 슬롯이 뜬다(종전엔 `""`가 falsy라
    // 줄이 통째로 생략됐다). null이면 `vehicleSelectedLine`의 노선명 폴백도 주석대로 산다.
    if (!ko) return null;
    return { ko, ...(en.lang === "en" ? { en: render(en) } : {}) };
  };

  const triggerRef = useRef<HTMLButtonElement>(null);
  /** 역 재선택 프롬프트 착지(A16 L3) — 화면 자체가 질문이라 헤딩이 착지점이다(E38 예외). */
  const reboardPromptRef = useRef<HTMLHeadingElement>(null);
  /**
   * 급행 확인 프롬프트(spec 2026-09-02 §6) — 버튼으로 펼친 것이라 heading이 발견 경로(헌장 §3).
   * 연 시점의 국면 세대에 결박해 파생한다(iOS `onChange(of: phase)` 동형): 후보 선택·탑승 변경·구간
   * 전진·세션 종료가 세대를 올리면 누르지 않은 프롬프트가 다음 대기 국면에 되살아나지 않는다(spec 리뷰).
   */
  const [expressPromptGen, setExpressPromptGen] = useState<number | null>(null);
  const expressPromptRef = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (expressPromptGen !== null) expressPromptRef.current?.focus();
  }, [expressPromptGen]);
  // 급행 거절(§6): 답 버튼이 사라지는 전이라 거절 문장 행에 선점(헌장 §5) — 착지 낭독이 곧 답이라 별도 통지 없음.
  const expressNoteRef = useRef<HTMLParagraphElement>(null);
  const prevExpressNoteRef = useRef(false);
  const hasExpressNote = guide.expressBlockedNote !== null;
  useLayoutEffect(() => {
    if (hasExpressNote && !prevExpressNoteRef.current) expressNoteRef.current?.focus();
    prevExpressNoteRef.current = hasExpressNote;
  }, [hasExpressNote]);
  const waitingLabelRef = useRef<HTMLParagraphElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const listHadFocusRef = useRef(false);

  const state = guide.state;
  // 펼침은 별도 상태가 아니라 세션 존재에서 파생한다(트리거=시작이므로 동치).
  // 세션이 밖에서 죽으면(단일성 강탈) 자동으로 트리거로 복귀한다.
  const open = state !== null;
  const legIndex = state?.legIndex ?? null;
  const leg = state && guide.guideRoute ? guide.guideRoute.legs[state.legIndex] : null;

  const [stage, setStage] = useState<PanelStage | null>(null);
  const stageRef = useRef<PanelStage | null>(null);
  const stageKeyRef = useRef(0);
  const changeStage = useCallback((next: PanelStage | null) => {
    stageRef.current = next;
    setStage(next);
  }, []);
  const active = open || stage !== null;
  /** 끝나면 종료를 알릴 안내가 돌고 있는가. */
  const wasActiveRef = useRef(false);
  /** 이번 안내에서 승차 세션이 한 번이라도 섰는가 — 「안내를 시작합니다」를 한 번만 말하고, 첫 도보의 종료 문장을 가른다. */
  const begunRef = useRef(false);

  /** 도보를 여는 문장(「승차역 …까지 도보 N분」)을 듣는 동안 도보 안내의 첫 문장을 붙들어 둔다. 창구가 하나라 곧바로 내면 덮인다. */
  const walkHoldRef = useRef({ until: 0, timer: 0 });
  const holdWalkLine = useCallback(() => {
    walkHoldRef.current.until = Date.now() + JOURNEY_BRIDGE_DELAY_MS;
  }, []);
  const announceWalk = useCallback(
    (text: string, lang?: "ko") => {
      const hold = walkHoldRef.current;
      window.clearTimeout(hold.timer);
      const wait = hold.until - Date.now();
      if (wait <= 0) announce(text, lang);
      else hold.timer = window.setTimeout(() => announce(text, lang), wait);
    },
    [announce],
  );
  // 그 도보를 떠나면 붙들어 둔 문장도 지난 일이다.
  useEffect(() => {
    const hold = walkHoldRef.current;
    return () => window.clearTimeout(hold.timer);
  }, [stage]);

  const segments = trip ? tripSegments(trip) : [];
  const guided =
    stage?.kind === "pending"
      ? stage.segment
      : guideGuidedSegment({
          journeyStage: null,
          walkingToLeg: stage?.kind === "walk" ? stage.leg : null,
          rideLeg: legIndex,
          walkingToDest: stage?.kind === "finalWalk",
        });
  /** 안내 중인 구간의 순번. 목록에 없는 도보(다시 길찾기 뒤 걸어가기)면 null이고 보기 버튼이 없다. */
  const guidedIndex = guided ? guideSegmentIndex(segments, guided) : null;

  /** 구간 하나를 연다. 승차 세션이 돌고 있으면 정지음 없이 갈아 끼운다. */
  const enter = (
    segment: GuideSegment,
    input: {
      /** 떠나온 구간의 순번 — 되돌아가는 승차는 도보 분을 다시 말하지 않는다. */
      from: number | null;
      /** 첫 문장 앞에 붙일 문장. 같은 창구에 따로 내면 하나가 덮인다. */
      lead: string | null;
      /** 그 앞 도보를 앱이 걷기로 안내하지 못했다 — 대기 문맥이 도보 분을 말한다. */
      keepWalk: boolean;
      exitLead: string | null;
      /** 「이 구간 안내 시작」으로 고른 구간인가. */
      picked: boolean;
      /** 탭이 가려져 멎은 도보에서 넘어왔는가. */
      walkHalted: boolean;
    },
  ): void => {
    const held = store.get();
    if (!held) return;
    const key = ++stageKeyRef.current;
    if (segment.kind === "ride") {
      changeStage(null);
      guide.begin({
        route: input.keepWalk ? held.route : tripRideRoute(held, segment.leg, input.from),
        legIndex: segment.leg,
        lead: input.lead,
        started: !begunRef.current,
        destinationLabel: held.transitEnd?.name ?? null,
        picked: input.picked,
        walkHalted: input.walkHalted,
      });
      begunRef.current = true;
      return;
    }
    if (segment.kind === "walkBefore") {
      const target = tripWalkTarget(held, segment.leg);
      if (!target) return enter({ kind: "ride", leg: segment.leg }, input);
      guide.stop();
      changeStage({ kind: "walk", key, leg: segment.leg, target });
      holdWalkLine();
      const line = prewalkStartLine(isEn, walkLabel(target), target.minutes);
      guide.setLiveMessage([input.lead, render(line)].filter(Boolean).join(" "), langOf(line));
      return;
    }
    if (segment.kind === "finalWalk") {
      guide.stop();
      changeStage({ kind: "finalWalk", key, exitLead: input.exitLead, halted: false });
    }
  };
  /** 대중교통의 처음부터: 승차 전 도보가 있으면 그 도보, 없으면 첫 승차의 대기. */
  const enterFirst = (lead: string | null) => {
    const held = store.get();
    if (!held) return;
    const walks = guideSegmentIndex(tripSegments(held), { kind: "walkBefore", leg: 0 });
    const first: GuideSegment =
      walks !== null && tripSegments(held)[walks].kind === "walkBefore"
        ? { kind: "walkBefore", leg: 0 }
        : { kind: "ride", leg: 0 };
    enter(first, { from: null, lead, keepWalk: false, exitLead: null, picked: false, walkHalted: false });
  };

  const recovery = useTransitRecovery({
    locale,
    setHeld: guide.setHeld,
    onRoute: (found: TransitRoute, end: GuideTripPlace) => {
      const next = buildTransitGuideRoute(found);
      const held = store.get();
      if (!next || !held) return;
      const leaving = tripAlightDesignated(held) && end === held.finalDest;
      store.set(tripWithRoute(leaving ? tripLeavingJourney(held) : held, next, end));
      enterFirst(t("routeSwitched"));
    },
  });
  const { reset: resetRecovery } = recovery;

  const start = () => {
    resetRecovery();
    if (!journey) {
      const guideRoute = buildTransitGuideRoute(route);
      if (!guideRoute) return;
      const end = dest ? { name: dest.name, coord: { lat: dest.lat, lng: dest.lng } } : null;
      store.set({
        route: guideRoute,
        journey: null,
        shape: null,
        transitEnd: end,
        finalDest: end,
        accessible: walkAccessible,
        lastRide: null,
      });
    }
    const at = journey?.startAt ?? null;
    // 여행 가운데 구간을 고른 시작은 「안내를 시작합니다」를 말하지 않는다.
    begunRef.current = at !== null;
    if (at) {
      enter(at.segment, {
        from: at.from,
        lead: null,
        keepWalk: false,
        exitLead: null,
        picked: true,
        walkHalted: false,
      });
    } else enterFirst(null);
  };

  /** 다른 구간으로 옮긴다 — 「이 구간 안내 시작」(`byUser`)과 도착 뒤 자동 넘김이 함께 쓴다. */
  const go = (index: number, byUser: boolean) => {
    const held = store.get();
    const segment = held ? tripSegments(held)[index] : undefined;
    if (!held || !segment || index === guidedIndex) return;
    resetRecovery();
    if (segmentJourneyStage(segment) !== "transit") {
      // 복합 경로의 다음 단계로 넘기는 것이라 안내가 끝난 것이 아니다.
      wasActiveRef.current = false;
      guide.stop();
      changeStage(null);
      if (byUser) journey?.startOutside(index);
      else journey?.onRideCompleted();
      return;
    }
    if (!state) {
      // 도보 안내를 접고 여는 세션이다. 앞 세션이 정리된 뒤에 연다.
      changeStage({
        kind: "pending",
        key: ++stageKeyRef.current,
        segment,
        from: guidedIndex,
        delayMs: JOURNEY_HANDOFF_DELAY_MS,
        walkHalted: false,
      });
      return;
    }
    if (segment.kind === "ride") {
      guide.startLeg(segment.leg, { byUser, route: tripRideRoute(held, segment.leg, guidedIndex) });
      return;
    }
    // 하차 출구(E84)는 마지막 승차에서 곧바로 이어 걸을 때만 앞세운다.
    const last = held.route.legs.at(-1);
    const fromLastRide = segment.kind === "finalWalk" && state.legIndex === held.route.legs.length - 1;
    enter(segment, {
      from: guidedIndex,
      lead: null,
      keepWalk: false,
      exitLead: fromLastRide && last ? (transitDisplayLeg(last, null).exitAlight ?? null) : null,
      picked: byUser,
      walkHalted: false,
    });
  };

  const stopGuide = () => {
    resetRecovery();
    changeStage(null);
    guide.stop();
    guide.setLiveMessage(tBeacon("stopped"));
  };

  /** 도보 안내의 중지 버튼을 누른 직후인가 — 다른 안내가 시작되어 끊긴 것이면 그 안내의 첫 문장을 덮지 않게 말하지 않는다. */
  const userStopRef = useRef(false);
  const onUserStop = () => {
    userStopRef.current = true;
  };
  const isCurrent = (key: number) => stageRef.current?.key === key;
  const onWalkEnd = (walk: Extract<PanelStage, { kind: "walk" }>, reason: "arrived" | "ended") => {
    const byUser = userStopRef.current;
    userStopRef.current = false;
    if (!isCurrent(walk.key)) return;
    const ride: GuideSegment = { kind: "ride", leg: walk.leg };
    if (reason === "arrived") {
      const lead = render(prewalkArrivedLine(isEn, walkLabel(walk.target)));
      enter(ride, { from: null, lead, keepWalk: false, exitLead: null, picked: false, walkHalted: false });
      return;
    }
    if (!byUser && document.visibilityState === "hidden") {
      // 화면이 꺼지면 걷기 안내는 멎지만 승차 안내는 돌아왔을 때 이어진다. 아직 앞 세션의 정리 안이라 커밋 뒤에 연다.
      changeStage({ kind: "pending", key: ++stageKeyRef.current, segment: ride, from: null, delayMs: 0, walkHalted: true });
      return;
    }
    changeStage(null);
    if (!byUser) return;
    guide.setLiveMessage(
      begunRef.current ? t("transferWalkCancelledWith", { reason: tBeacon("stopped") }) : t("prewalkCancelled"),
    );
  };
  // 도보 안내가 사라지는 전이라 비콘이 낸 사유 문장도 함께 사라진다 — 사유를 여기서 합쳐 말한다.
  const onWalkFailure = (walk: Extract<PanelStage, { kind: "walk" }>, when: "start" | "running") => {
    if (!isCurrent(walk.key)) return;
    const reason = tBeacon("denied");
    enter(
      { kind: "ride", leg: walk.leg },
      {
        from: null,
        lead: when === "start" ? `${reason}. ${t("prewalkUnavailable")}` : t("transferWalkLostWith", { reason }),
        keepWalk: when === "start",
        exitLead: null,
        picked: false,
        walkHalted: false,
      },
    );
  };
  const onFinalWalkEnd = (key: number, reason: "arrived" | "ended") => {
    const byUser = userStopRef.current;
    userStopRef.current = false;
    if (!isCurrent(key)) return;
    if (reason === "ended" && !byUser && document.visibilityState === "hidden") return haltFinalWalk(key, true);
    changeStage(null);
    // 비콘이 사라지는 커밋이라 비콘의 통지 effect는 돌지 않는다 — 창구에 직접 낸다.
    if (reason === "arrived") announce(tGuide("arrived"));
    else if (byUser) guide.setLiveMessage(tBeacon("stopped"));
  };
  const haltFinalWalk = (key: number, halted: boolean) => {
    const now = stageRef.current;
    if (now?.kind === "finalWalk" && now.key === key && now.halted !== halted) changeStage({ ...now, halted });
  };

  // 세션 활성 전이를 부모에 통지(식별자는 ref로 고정 — 부모 인라인 콜백이
  // 렌더마다 새 함수여도 effect가 재발화하지 않는다). unmount 시 false 정리.
  // ⚠ 대입은 렌더가 아니라 effect에서 한다(react-hooks/refs). 선언 순서대로 실행되므로
  //    아래 [open] effect는 항상 갱신된 값을 본다.
  const onActiveChangeRef = useRef(onActiveChange);
  useEffect(() => {
    onActiveChangeRef.current = onActiveChange;
  });
  useEffect(() => {
    onActiveChangeRef.current?.(active);
  }, [active]);
  useEffect(() => () => onActiveChangeRef.current?.(false), []);

  // 끝난 안내의 종료 신호(E70-f) — active가 true → false로 내려갈 때 1회. 커서를 쥔 요소도 함께 사라졌으면 시작 버튼으로.
  const onStoppedRef = useRef(onStopped);
  useEffect(() => {
    onStoppedRef.current = onStopped;
  });
  useLayoutEffect(() => {
    if (active || !wasActiveRef.current) return;
    if (document.activeElement === document.body || document.activeElement === null) triggerRef.current?.focus();
  }, [active]);
  useEffect(() => {
    if (active) {
      wasActiveRef.current = true;
      return;
    }
    if (!wasActiveRef.current) return;
    wasActiveRef.current = false;
    onStoppedRef.current?.();
  }, [active]);

  // 자동 시작(E70-f) — 커밋 뒤 1회. 트리거와 같은 갈래.
  const autoStartedRef = useRef(false);
  const onAutoStart = useEffectEvent(() => start());
  useEffect(() => {
    if (!autoStart || autoStartedRef.current || !guide.startable) return;
    autoStartedRef.current = true;
    // react-hooks/set-state-in-effect 회피: 한 틱 미룬다(DirectionsView 최근 목록 로드와 같은 관례).
    queueMicrotask(() => onAutoStart());
    // 마운트 1회 계약 — prop은 마운트 시점에만 의미가 있다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 세션 사이의 틈: 그동안 저장소를 쥐어 다른 안내가 시작되면 예약도 함께 끝난다.
  const endPending = useCallback(() => changeStage(null), [changeStage]);
  const openPending = useEffectEvent((pending: Extract<PanelStage, { kind: "pending" }>) =>
    enter(pending.segment, {
      from: pending.from,
      lead: null,
      // 멎은 도보는 다 걷지 못했으므로 도보 분도 남긴다.
      keepWalk: pending.walkHalted,
      exitLead: null,
      picked: !pending.walkHalted,
      walkHalted: pending.walkHalted,
    }),
  );
  useEffect(() => {
    if (stage?.kind !== "pending") return;
    claimGuideSession(endPending);
    const timer = window.setTimeout(() => {
      releaseGuideSession(endPending);
      openPending(stage);
    }, stage.delayMs);
    return () => {
      window.clearTimeout(timer);
      releaseGuideSession(endPending);
    };
  }, [stage, endPending]);

  // 도착하면 다음 구간으로(E97 D4). 도착 문장을 들을 시간을 두고, 넘기기 직전에 자리를 다시 확인한다. 브라우저는 스크린 리더
  // 발화의 끝을 알려 주지 않아 정한 시간을 기다린다. 가려진 탭에서는 넘기지 않고, 돌아오면 그때부터 다시 센다.
  const arrivedNow = state?.phase === "arrived";
  const recovering = recovery.pending;
  /** 다시 길찾기가 실패나 경로 없음으로 끝나 결과 줄이 서 있다. */
  const recoveryFailed = recovery.step?.kind === "failed";
  /** 이번 도착 화면에서 다시 길찾기를 눌렀는가 — 승차 중에 선 결과 줄은 그 뒤의 도착을 붙들지 않는다. */
  const soughtHereRef = useRef(false);
  const hasNext = guidedIndex !== null && guidedIndex + 1 < segments.length;
  const goNext = useEffectEvent(() => {
    if (guidedIndex !== null) go(guidedIndex + 1, false);
  });
  const { snapshot } = guide;
  useEffect(() => {
    if (!arrivedNow) soughtHereRef.current = false;
    else if (recovering) soughtHereRef.current = true;
    if (!arrivedNow || !hasNext || recovering) return;
    // 거두면 여기서 다시 걸리고, 결과 줄이 섰으면 걸지 않는다 — 넘어가면 그 줄이 지워진다.
    if (soughtHereRef.current && recoveryFailed) return;
    const ticket = snapshot();
    let timer = 0;
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const now = snapshot();
        const verdict = guideAdvanceVerdict({
          ticketRouteGen: ticket.gen,
          ticketLeg: ticket.legIndex ?? -1,
          routeGen: now.gen,
          legIndex: now.legIndex,
          arrived: now.arrived,
          recovering: false,
          covered: document.visibilityState === "hidden",
          speechQueued: false,
          announcementsFinished: true,
          deviceSpeaking: false,
          waitedMs: JOURNEY_BRIDGE_DELAY_MS,
        });
        if (verdict === "go") goNext();
      }, JOURNEY_BRIDGE_DELAY_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState !== "hidden") arm();
    };
    arm();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // 추정 도착이 확정으로 바뀌면 새 문장이 나가므로 다시 센다.
  }, [arrivedNow, state?.arrivedCertain, legIndex, hasNext, recovering, recoveryFailed, snapshot]);

  const { viewed, view, lineRef: viewLineRef } = useSegmentView(
    guidedIndex,
    `${guidedIndex}|${arrivedNow}|${recovering}`,
    () => statusRef.current?.focus(),
  );
  const alightPrep = leg ? alightPrepOf(leg) : null;

  const untrackable = state?.signal === "untrackable";
  const recoveryOffered =
    state !== null &&
    trip?.transitEnd?.coord != null &&
    guideRecoveryOffered({ phase: state.phase, untrackable, hasRidden: trip.lastRide !== null });
  const beginRecovery = () => {
    if (!state || !leg || !trip?.transitEnd) return;
    // 아직 타지 않은 대기라면 지금 있는 곳은 마지막으로 탄 구간의 역이다.
    const from = guideRecoveryUsesLastRide({ phase: state.phase, untrackable }) ? (trip.lastRide ?? leg) : leg;
    const ends =
      tripAlightDesignated(trip) && trip.finalDest?.coord ? [trip.transitEnd, trip.finalDest] : [trip.transitEnd];
    recovery.begin(from, ends);
  };
  const walkToDest = () => {
    const held = store.get();
    if (!held) return;
    if (tripAlightDesignated(held)) store.set(tripLeavingJourney(held));
    resetRecovery();
    enter(
      { kind: "finalWalk" },
      { from: null, lead: null, keepWalk: false, exitLead: null, picked: false, walkHalted: false },
    );
  };
  // 다른 조작이나 구간 이동이 있으면 다시 길찾기의 결과 문장도 지난 일이다.
  useEffect(() => {
    resetRecovery();
  }, [guide.userTransitionSeq, legIndex, resetRecovery]);
  // 질문을 거두면 감춰 둔 화면이 돌아온다 — 상태 문장에 앉는다.
  const prevRecoveringRef = useRef(false);
  useLayoutEffect(() => {
    if (prevRecoveringRef.current && !recovering && recovery.step === null) statusRef.current?.focus();
    prevRecoveringRef.current = recovering;
  }, [recovering, recovery.step]);

  // 고른 구간을 여는 중: 누른 버튼이 사라지므로 상태 문장에 앉는다. 탭이 가려져 생긴 틈에서는 잃은 커서만 되찾는 셈이다.
  const pendingRef = useRef<HTMLParagraphElement>(null);
  const pendingKey = stage?.kind === "pending" ? stage.key : null;
  useLayoutEffect(() => {
    if (pendingKey !== null) pendingRef.current?.focus();
  }, [pendingKey]);

  /**
   * 국면 전이 착지(E38 위원장 판정 2026-09-12, iOS `phaseTransitionLanding` 미러) — **기본 대상은
   * 상태 문장 행**이고 예외는 차량 선택 목록으로 가는 →waiting 전이 하나다. 종전엔 전이마다 다음 행동
   * 버튼을 골랐지만(arrived→[다음 구간], →riding→[탑승 변경]), 액션마다 커서가 컨트롤로 튀어 확인하고
   * 싶은 정보 행까지 다시 내려가야 했다.
   *
   * **착지 여부는 전이의 출처가 가른다**(A47 위원장 판정 2026-09-26): 사용자 입력이 일으킨 전이
   * (`userTransitionSeq`가 오른 커밋 — 누른 버튼이 사라진다)는 전부 착지하고, 폴 응답이 일으킨 관측
   * 전이는 도착과 포커스 소실 복구만 착지한다. ⚠ 관측 boarding→riding 승격은 착지하지 않는다(N3 ① 구현 리뷰 M1):
   * 커서는 이미 상태 문장에 앉아 있어 착지시키면 듣던 문장을 끊는 포커스 강탈이 된다(승격 사실은 통지가
   * 말한다, arrived→riding 자동 복귀도 같은 이유). 같은 쌍의 사용자 선언([선택한 열차에 탔어요])은
   * 누른 버튼이 사라지므로 착지한다 — 그래서 국면 쌍이 아니라 출처로 판정한다.
   */
  const prevPhaseRef = useRef<string | null>(null);
  const prevUserTransitionRef = useRef(guide.userTransitionSeq);
  useLayoutEffect(() => {
    const phase = state?.phase ?? null;
    const previous = prevPhaseRef.current;
    const byUser = guide.userTransitionSeq !== prevUserTransitionRef.current;
    prevUserTransitionRef.current = guide.userTransitionSeq;
    prevPhaseRef.current = phase;
    if (phase === null) {
      return;
    }
    // 탑승 변경·다른 차량 선택·다음 구간(→waiting): 누른 버튼이 섹션째 사라지고 도착하는 곳은 차량 선택
    // 목록이다 — **그 화면의 질문 라벨**에 앉는다(위원장 판정 2026-09-12: "이미 탑승" 흐름이 같은 목록에
    // 다른 문으로 들어가면서 라벨에 착지하므로 두 문을 맞춘다). 목록이 서지 않는 갈래(지방버스·추적 불가)엔
    // 라벨이 없어 상태 문장으로.
    const landsOnLabel = byUser && phase === "waiting";
    const focusLost = document.activeElement === document.body || document.activeElement === null;
    const lands =
      // 사용자 입력 유래 전이(A47): 차량 선택·선언·직행·탑승 변경 취소·하차역 선언 — 누른 버튼이 사라진다.
      byUser ||
      // 관측 도착 — 버튼이 아니라 도착을 말하는 문장이 착지점이다(E38 판정 문언).
      (phase === "arrived" && previous !== "arrived") ||
      // 커서를 쥔 요소가 사라졌다: 시작 버튼·도보 안내에서 넘어온 세션 시작(B4), boarding의 [선택한 열차에 탔어요]·
      // [다른 차량 선택] 위에서 온 관측 승격, 도착 뒤 자동 넘김(E97 D4) — 강탈이 아니라 **잃은 포커스의 복구**다(헌장 §5, a11y 감사 M1).
      // 레이아웃 effect는 DOM 커밋 뒤라 제거된 버튼의 포커스는 이미 body에 있다. 남은 컨트롤 위의 커서는 그대로.
      // ⚠ 국면이 바뀔 때만 본다 — 국면 안에서 버튼이 사라지는 전이가 생기면 이 절로는 복구되지 않는다.
      (phase !== previous && focusLost);
    if (landsOnLabel) {
      (waitingLabelRef.current ?? statusRef.current)?.focus();
    } else if (lands) {
      statusRef.current?.focus();
    }
  }, [state?.phase, guide.userTransitionSeq]);

  // 역 재선택 진입(A16 L3): 누른 버튼이 사라지는 전이라 방치하면 커서가 body로
  // 떨어진다(헌장 §5). 프롬프트 heading으로 선점 — 목록 첫 항목이 아니라 heading인
  // 이유는 "무엇을 고르는지"가 먼저 와야 하기 때문이다.
  const prevReboardRef = useRef(false);
  useLayoutEffect(() => {
    if (guide.reboardPickerActive && !prevReboardRef.current) {
      reboardPromptRef.current?.focus();
    }
    prevReboardRef.current = guide.reboardPickerActive;
  }, [guide.reboardPickerActive]);
  // "이미 탑승" 흐름(A34 ②): pickStation 진입은 같은 헤딩으로, pickVehicle 진입은 목록 라벨(라벨이 곧 질문)로
  // 선점. 프롬프트가 펼쳐진 채 역을 바꾸면 답이 그 역에 대한 답이 아니다 — 단계가 바뀌면 급행 확인을 접는다.
  const prevAboardRef = useRef<typeof guide.aboardStep>(null);
  useLayoutEffect(() => {
    if (guide.aboardStep !== prevAboardRef.current) {
      setExpressPromptGen(null);
      if (guide.aboardStep === "pickStation") reboardPromptRef.current?.focus();
      if (guide.aboardStep === "pickVehicle") waitingLabelRef.current?.focus();
      if (guide.aboardStep === null && prevAboardRef.current === "pickStation") {
        // 역 선택 취소 복귀(E38) — 하차역 선언·잠금이 만드는 국면 전이 착지도 같은 상태 문장이라
        // 종전의 "취소만 여기로 온다" 판별(`isConnected` 가드)은 더 이상 필요 없다.
        statusRef.current?.focus();
      }
    }
    prevAboardRef.current = guide.aboardStep;
  }, [guide.aboardStep]);

  // 목록 포커스 소실 복귀(§13.4, 헌장 §5): 폴링 갱신으로 포커스가 얹힌 항목이
  // 사라지면(브라우저는 제거된 요소의 blur를 내지 않아 body로 조용히 이탈)
  // 목록 라벨로 선점 복귀한다. 목록 밖 포커스는 건드리지 않는다(강탈 금지).
  const optionKeys = guide.waitingOptions.map((o) => o.key).join("|");
  useLayoutEffect(() => {
    if (!listHadFocusRef.current) return;
    if (document.activeElement === document.body || document.activeElement === null) {
      listHadFocusRef.current = false;
      waitingLabelRef.current?.focus();
    }
  }, [optionKeys]);

  if (!guide.startable) return null;

  const opening =
    trip && stage?.kind === "pending" && stage.segment.kind === "ride" ? segmentSummary(trip, stage.segment) : null;
  const stopButton = (
    <button type="button" onClick={stopGuide} className="mt-2 min-h-11 rounded-md border border-gray-400 px-3 text-sm">
      {tBeacon("stop")}
    </button>
  );

  return (
    <div className="mt-1">
      {/* 복합 경로의 단계는 스스로 시작하고, 끝나면 복합 경로가 자기 시작 버튼을 세운다. */}
      {!active && !journey && (
        <button
          type="button"
          ref={triggerRef}
          onClick={start}
          className="min-h-11 rounded-md border border-blue-700 px-3 text-sm text-blue-700 dark:text-blue-300"
        >
          {triggerLabel}
        </button>
      )}

      {stage?.kind === "pending" && (
        <div className="rounded-md border border-gray-300 p-3">
          {/* 승차 구간은 경로를 조회하지 않으므로 고른 구간을 그대로 보인다. */}
          <p ref={pendingRef} tabIndex={-1} className="text-sm" lang={opening?.lang}>
            {opening?.text ?? tDirections("loading")}
          </p>
          {stopButton}
        </div>
      )}

      {stage?.kind === "walk" && (
        <SegmentedBeacon
          key={stage.key}
          trip={trip}
          current={guidedIndex}
          onStartSegment={(index) => go(index, true)}
          // ⚠ 도보 안내의 목적지 라벨도 통지와 **같은 표시 이름**을 쓴다 — 한국어로 두면 한 세션 안에서 같은 역이 두 이름으로
          // 불려, 화면을 못 보는 사용자에게 둘이 같은 곳이라는 근거가 없다(a11y 감사 검출). 표시 전용이라 조인이 걸리지 않는다.
          dest={{
            lat: stage.target.lat,
            lng: stage.target.lng,
            name: isEn ? (stage.target.nameEn ?? stage.target.name) : stage.target.name,
          }}
          kind="walk"
          accessible={trip?.accessible ?? walkAccessible}
          variant={null}
          announce={announceWalk}
          autoStart
          focusTriggerOnMount="ifLost"
          onUserStop={onUserStop}
          onSessionEnd={(reason) => onWalkEnd(stage, reason)}
          onFailure={(when) => onWalkFailure(stage, when)}
        />
      )}

      {/* 말미 도보(E34·E97): 마운트 즉시 시작한다. 위치 권한이 없거나 탭이 가려져 멎으면 멈춘 채 남아 다시 시작할 수 있다. */}
      {stage?.kind === "finalWalk" && trip?.finalDest?.coord && (
        <>
          <SegmentedBeacon
            key={stage.key}
            trip={trip}
            current={guidedIndex}
            onStartSegment={(index) => go(index, true)}
            dest={{ ...trip.finalDest.coord, name: trip.finalDest.name }}
            kind="walk"
            accessible={trip.accessible}
            // 내린 뒤 도보는 최단 경로다(E95 ⑤ 위원장 판정 2026-12-05). 계단 회피가 켜져 있으면 그 축이 먼저다.
            variant={trip.accessible ? null : "shortest"}
            announce={announce}
            autoStart
            focusTriggerOnMount="ifLost"
            exitLead={stage.exitLead}
            triggerLabel={t("walkHandoffStart")}
            onUserStop={onUserStop}
            onSessionEnd={(reason) => onFinalWalkEnd(stage.key, reason)}
            onFailure={() => haltFinalWalk(stage.key, true)}
            onActiveChange={(tracking) => {
              if (tracking) haltFinalWalk(stage.key, false);
            }}
          />
          {stage.halted && stopButton}
        </>
      )}

      {open && trip && guidedIndex !== null && viewed !== null && (
        // 넘겨 본 화면 — 이미 받은 경로 정보만 보인다(추가 조회 0건, 실시간 줄 없음).
        <div className="rounded-md border border-gray-300 p-3">
          <ViewedSegment
            trip={trip}
            index={viewed}
            current={guidedIndex}
            lineRef={viewLineRef}
            onStart={(index) => go(index, true)}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <SegmentViewButtons viewed={viewed} current={guidedIndex} count={segments.length} onView={view} />
          </div>
          {stopButton}
        </div>
      )}

      {open && state && leg && viewed === null && (
        <div className="rounded-md border border-gray-300 p-3">
          {/* 상시 표시(live region 밖, 묶음 A 계약) — 통지와 같은 조립기를
              공유한다(§12.3: 완성 문장 공백 연결, 쉼표 조립(joinText) 폐기 —
              문장 키와 쉼표 조립이 섞이며 "기준., " 이중 구두점이 났었다). */}
          <p ref={statusRef} tabIndex={-1} className="text-sm" lang={guide.statusLang}>
            {guide.statusText}
          </p>
          {/* 다시 길찾기를 묻고 찾는 동안에는 이미 틀렸다고 한 안내의 정보와 버튼을 감춘다(E97 D7). */}
          {!recovering && (
            <>
          {/* 남은 정거장·환승·시간(E95 ③) — 상태 문장 바로 다음 한 줄. 조회형 정보라 통지하지 않는다. */}
          {guide.remainingText && <p className="text-sm">{guide.remainingText}</p>}

          <ViaStops key={legIndex} leg={leg} currentIndex={guide.viaStopHere} />

          {state.signal === "untrackable" && <p className="mt-1 text-sm">{t("untrackable")}</p>}

          {state.phase === "waiting" && state.signal !== "untrackable" && (
            <div className="mt-1">
              {leg.trackMode === "tagoBus" ? (
                <button
                  type="button"
                  onClick={guide.boardApprox}
                  className="min-h-11 rounded-md border border-blue-700 px-3 text-sm text-blue-700 dark:text-blue-300"
                >
                  {t("boardApprox")}
                </button>
              ) : guide.aboardStep === "pickStation" ? (
                // "이미 탑승" 흐름 1단(A34 ②): 지나는 역을 묻는다 — 역 선택 화면 재사용, 질문만 전용 키.
                <StationPicker
                  prompt={t("aboardStationPrompt")}
                  promptRef={reboardPromptRef}
                  leg={leg}
                  isEn={isEn}
                  onPick={guide.pickAboardStation}
                  onCancel={guide.cancelAboard}
                  cancelLabel={t("reboardCancel")}
                />
              ) : (
                <>
                  {/* 포커스 소실 복귀 착지점(§13.4) — tabIndex -1로 프로그래매틱 전용.
                      pickVehicle 단계(A34 ②)는 라벨이 곧 질문("타고 계신 차량을 선택하세요"). */}
                  <p ref={waitingLabelRef} tabIndex={-1} className="text-sm font-medium">
                    {guide.aboardStep === "pickVehicle" ? t("waitingLabelAboard") : t("waitingLabel")}
                  </p>
                  {guide.directionUncertain && guide.waitingOptions.length > 0 && (
                    <p className="text-sm">{t("directionCheck")}</p>
                  )}
                  {/* 빠른하차 줄은 E95 ①에서 뺐다 — 상태 문장이 대기 문맥 뒤에 「빠른 환승 8-4 문.」을 싣고, 커서가 상태
                      문장에서 몇 번 밀면 같은 문 번호를 다시 듣는다. 하차역 이름은 하차 준비 줄이 계속 준다. */}
                  {guide.waitingOptions.length === 0 && (
                    // 0건 사유 3-state(§13.3): 진짜 0건 / 필터 전멸 / 조회 실패.
                    <p className="text-sm">
                      {guide.aboardFilteredOut
                        ? t("noCandidatesAboard")
                        : guide.waitingReason === "filtered"
                          ? t("noCandidatesFiltered")
                          : guide.waitingReason === "unavailable"
                            ? t("noCandidatesUnavailable")
                            : t("noCandidates")}
                    </p>
                  )}
                  <ul
                    className="mt-1"
                    onFocusCapture={() => {
                      listHadFocusRef.current = true;
                    }}
                    onBlurCapture={(e: FocusEvent<HTMLUListElement>) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        listHadFocusRef.current = false;
                      }
                    }}
                  >
                    {guide.waitingOptions.map((option) => {
                      const item = option.candidate.item;
                      const displayLeg = transitDisplayLeg(leg, null);
                      const displayItem = transitDisplayItem(item);
                      // 차단 행은 급행 조각을 빼고 사유 줄만 결정 문장으로 둔다(a11y 감사 2026-09-02).
                      // 노선 집합(E76): 같은 하차 정류소에 서는 노선 전부의 도착이라 줄 맨 앞에 노선 번호를 싣는다.
                      const lane = laneForItem(leg, item);
                      const descLine = candidateDescLine(isEn, displayLeg, displayItem, {
                        express: option.candidate.unreachable ? null : option.candidate.express,
                        departedMinutes: option.departedMinutes,
                        route: lane ? laneLabel(lane) : null,
                      });
                      const desc = render(descLine);
                      if (option.candidate.unreachable) {
                        // 결정적 미도달(§5.1·A16 L1) — 활성화 차단의 단일 술어, 사유별 문장.
                        const note =
                          option.candidate.unreachable === "terminatesEarly"
                            ? terminatesEarlyLine(isEn, displayLeg, displayItem)
                            : expressSkipsAlightLine(isEn, displayLeg);
                        // 두 줄이 한 항목이라 언어가 갈리면 그 항목은 통째로 ko로 태그한다.
                        const lang = langOf(descLine) ?? langOf(note);
                        return (
                          <li key={option.key} className="mt-1 text-sm opacity-80" lang={lang}>
                            {joinText(desc, render(note))}
                          </li>
                        );
                      }
                      return (
                        <li key={option.key} className="mt-1" lang={langOf(descLine)}>
                          <button
                            type="button"
                            // aria-disabled는 활성화를 실제로 막지 못한다 — 핸들러
                            // 가드 병행(repo 관례). vehId 없는 잠금은 어떤 항목과도
                            // 매칭되지 않는 조용한 고장이 된다(독립 리뷰 BLOCKER).
                            onClick={() => {
                              if (!item.vehicleId) return;
                              // 설명은 안정 조각(행선·방향)만 — 완성 문장은 폴마다 바뀐다.
                              // 설명이 비면 null — 훅이 노선명 폴백으로 문장을 만든다.
                              if (guide.aboardStep === "pickVehicle") {
                                guide.boardAboardCandidate(option.candidate, descLabelOf(displayItem));
                              } else {
                                guide.boardCandidate(option.candidate, descLabelOf(displayItem));
                              }
                            }}
                            aria-disabled={!item.vehicleId}
                            className="min-h-11 w-full rounded-md border border-gray-400 px-3 text-left text-sm aria-disabled:opacity-50"
                          >
                            {/* 라벨은 "선택"이다(N3) — 탑승 여부는 앱이 승차 정류소 도착으로 판정한다. */}
                            {leg.mode === "subway"
                              ? t("selectTrain", { desc })
                              : t("selectBus", { desc })}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {/* 대기 국면 탈출구(§13.2) + 탑승 변경 취소(§13.1). */}
                  <div className="mt-1 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={guide.refreshWaiting}
                      className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
                    >
                      {t("refresh")}
                    </button>
                    {guide.aboardStep === "pickVehicle" ? (
                      <>
                        {/* 목록이 빌 때만 근사(비관측) 잠금으로(A34 판정) — 급행 집합 노선이면 급행 확인이 먼저. */}
                        {guide.waitingOptions.length === 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              needsExpressPrompt(leg)
                                ? setExpressPromptGen(state.phaseGen)
                                : guide.boardAlready()
                            }
                            className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
                          >
                            {t("continueWithoutTrain")}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={guide.pickAnotherAboardStation}
                          className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
                        >
                          {t("pickAnotherStation")}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        // 지하철은 역부터 묻고(A34 ②), 그 밖(서울버스)은 종전대로 — 급행 집합이 있는
                        // 노선만 급행 확인을 묻는다(§6), 없으면 즉시(비관측) 잠금.
                        onClick={() =>
                          leg.trackMode === "subway" && leg.viaStops.length > 0
                            ? guide.beginAboard()
                            : needsExpressPrompt(leg)
                              ? setExpressPromptGen(state.phaseGen)
                              : guide.boardAlready()
                        }
                        className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
                      >
                        {t("boardAlready")}
                      </button>
                    )}
                    {state.previousLock && guide.aboardStep === null && (
                      <button
                        type="button"
                        onClick={guide.cancelChangeBoarding}
                        className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
                      >
                        {t("cancelChangeBoarding")}
                      </button>
                    )}
                  </div>
                  {expressPromptGen === state.phaseGen && needsExpressPrompt(leg) && (
                    <div className="mt-2">
                      <h4 ref={expressPromptRef} tabIndex={-1} className="text-sm font-medium">
                        {t("expressPrompt")}
                      </h4>
                      <div className="mt-1 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setExpressPromptGen(null);
                            guide.boardAlready(true);
                          }}
                          className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
                        >
                          {t("expressYes")}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setExpressPromptGen(null);
                            guide.boardAlready(false);
                          }}
                          className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
                        >
                          {t("expressNo")}
                        </button>
                      </div>
                    </div>
                  )}
                  {guide.expressBlockedNote && (
                    // 잠금 거절의 상시 문장(통지는 훅 live region이 이미 냈다) — 사유가 화면에 남는다.
                    <p
                      ref={expressNoteRef}
                      tabIndex={-1}
                      className="mt-1 text-sm"
                      lang={guide.expressBlockedNote.lang}
                    >
                      {guide.expressBlockedNote.text}
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/*
            boarding(N3): 차량을 골랐고 승차 정류소 도착을 기다린다. 도착 관측이 riding 승격을
            **자동으로** 하므로 선언 버튼은 서지 않는다(위원장 판정 2026-09-10, spec
            `2026-09-11-boarding-manual-advance-design.md`) — 관측이 끝난 뒤에만 수동 진행 수단.
            그 사이 실제로 타 버렸으면 [다른 차량 선택] → 대기 국면 [이미 탔어요]가 탈출구다.
          */}
          {state.phase === "boarding" && (
            <div className="mt-1 flex flex-wrap gap-2">
              {guide.boardingManualAvailable && (
                <button
                  type="button"
                  onClick={guide.confirmBoarded}
                  className="min-h-11 rounded-md border border-blue-700 px-3 text-sm text-blue-700 dark:text-blue-300"
                >
                  {leg.mode === "subway" ? t("boardSelected") : t("boardSelectedBus")}
                </button>
              )}
              <button
                type="button"
                onClick={guide.changeBoarding}
                className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
              >
                {t("reselectVehicle")}
              </button>
            </div>
          )}

          <div className="mt-1 flex flex-wrap gap-2">
            {state.phase === "riding" && leg.trackMode !== "tagoBus" && !guide.reboardPickerActive && (
              <button
                type="button"
                onClick={guide.beginReboard}
                className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
              >
                {t("changeBoarding")}
              </button>
            )}
            {guidedIndex !== null && (
              <SegmentViewButtons viewed={null} current={guidedIndex} count={segments.length} onView={view} />
            )}
            {recoveryOffered && (
              <button
                type="button"
                onClick={beginRecovery}
                className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
              >
                {t("recoveryStart")}
              </button>
            )}
          </div>

          {/*
            하차 준비 줄(E84): 타려는 순간과 타고 가는 동안, 내릴 문과 나갈 출구를 한 줄로(국면 버튼 다음). 정적 정보라
            통지하지 않는다. 대기 국면은 열차 목록 앞 빠른 하차 줄이, 도착 국면은 도착 통지가 맡는다.
          */}
          {(state.phase === "boarding" || state.phase === "riding") && alightPrep && (
            <p className="mt-2 text-sm" lang={alightPrep.lang}>
              {alightPrep.text}
            </p>
          )}

          {/*
            역 재선택(A16 L3) — 갈아탄 뒤 지금 있는 역을 묻는다. 위치가 아니라
            목록인 근거(위원장 판정): 지하철 안에서는 GPS가 잡히지 않는다.
            ⚠ 조용히 나타나는 섹션이 아니라 버튼으로 펼친 것이라 region이 아니라
            heading이 발견 경로다(헌장 §3 판단 규칙).
          */}
          {state.phase === "riding" && guide.reboardPickerActive && (
            // 승차 중 탑승 변경(A16 L3): 하차역이면 도착 선언(A37 ②), 그 밖은 그 역 기준 재선택.
            <StationPicker
              // 서울버스(E76 후속 ⓔ)는 정류장을 묻는다 — 고른 정류장 기준으로 다시 기다린다.
              prompt={t(leg.trackMode === "seoulBus" ? "reboardStopPrompt" : "reboardStationPrompt")}
              promptRef={reboardPromptRef}
              leg={leg}
              isEn={isEn}
              onPick={(index) =>
                index === leg.viaStops.length - 1 ? guide.declareArrived() : guide.changeBoardingAt(index)
              }
              onCancel={() => {
                guide.cancelReboard();
                // 취소도 착지는 상태 문장이다(E38). 픽커 언마운트로 커서가 body로 떨어진 뒤에
                // 대입해야 하므로 리렌더 다음 프레임에서 잡는다.
                requestAnimationFrame(() => statusRef.current?.focus());
              }}
              cancelLabel={t(leg.trackMode === "seoulBus" ? "reboardStopCancel" : "reboardCancel")}
            />
          )}

            </>
          )}

          <TransitRecovery
            recovery={recovery}
            isEn={isEn}
            // 하차 역까지 찾던 복합 경로에서는 걸어갈 끝이 목적지가 아니다.
            walkOffered={(end) => trip !== null && end === trip.finalDest}
            onWalk={walkToDest}
            onCancel={recovery.cancel}
            announce={announce}
          />

          {stopButton}
        </div>
      )}
    </div>
  );
}

/** 도보 대상의 이름을 통지·버튼이 쓰는 표시 라벨로. */
function walkLabel(target: TransitPrewalkTarget): TransitLabel {
  return { ko: target.name, ...(target.nameEn ? { en: target.nameEn } : {}) };
}
