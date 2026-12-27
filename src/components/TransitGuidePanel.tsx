"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FocusEvent } from "react";
import { useTranslations } from "next-intl";
import { useTransitGuide } from "@/hooks/useTransitGuide";
import type { RouteGuideDest } from "@/hooks/useRouteGuide";
import { laneForItem, needsExpressPrompt } from "@/lib/transit-guide";
import type { TransitGuideLeg, TransitPrewalkTarget } from "@/lib/transit-guide";
import { transitLegViewStep, type TransitViewed } from "@/lib/transit-leg-view";
import type { TransitRoute } from "@/lib/types";
import { joinText } from "@/lib/format";
import { laneLabel, transitDisplayItem, transitDisplayLeg, type TransitLabel } from "@/lib/transit-display";
import {
  candidateDescLine,
  exitBoundLine,
  expressSkipsAlightLine,
  overviewLegLine,
  prewalkArrivedButtonLine,
  prewalkStartLine,
  terminatesEarlyLine,
  vehicleDescLine,
  viaStopLine,
  type TransitTextLine,
} from "@/lib/transit-guide-text";
import { namedArgs } from "@/lib/transit-text-args";
import { prefersEnglish } from "@/lib/data-locale";
import { useLocale } from "next-intl";
import { alightLineText } from "@/lib/transit-exit-lines";
import { DistanceBeacon } from "./DistanceBeacon";
import { TransitArrivalDialog } from "./TransitArrivalDialog";

/**
 * 대중교통 실시간 안내 패널(B2 §3.2·§5) — DistanceBeacon과 같은 disclosure
 * 패턴: 평소엔 시작 버튼 하나, 누르면 세션 시작 + 컨트롤 인라인 펼침.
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
 * - 도착하면 넘어갈지 묻는 창이 선다(A93 D5, `TransitArrivalDialog`). 창이 닫히면 상태 문장에 착지한다.
 * - 이웃 구간은 안내를 그대로 둔 채 넘겨 볼 수 있다(A93 D1~D3). 보는 구간은 이 패널의 화면 상태다.
 */
export function TransitGuidePanel({
  route,
  triggerLabel,
  dest,
  walkAccessible,
  announce,
  onActiveChange,
  autoStart = false,
  onRideCompleted,
  onStopped,
  destination,
  nextStepLine,
  showTrigger = true,
}: {
  route: TransitRoute;
  triggerLabel: string;
  /** 목적지 좌표·라벨 — 완료 후 도보 핸드오프(§14.2)의 대상. 없으면 핸드오프 미노출. */
  dest?: RouteGuideDest;
  /**
   * 계단 회피 — 마지막 도보 구간 인계에 그대로 싣는다. 사용자가 길찾기 화면에서
   * 켠 설정이므로 대중교통을 거쳐 도착한 도보 구간에도 적용되는 것이 기대에 맞고,
   * iOS 인계 경로(`DirectionsTabView.startWalkHandoff`)와 계약이 갈리면 안 된다.
   */
  walkAccessible: boolean;
  /**
   * 이 화면의 **단일 polite 창구**(A40). 기본값 없음 — 생략이 컴파일을 통과하면
   * 통지가 조용히 사라진다(안전 인자에 기본값 금지). 아래 도보 비콘에도 그대로 내린다.
   */
  announce: (text: string, lang?: "ko", stays?: boolean) => void;
  /** 세션 활성 전이 통지. 대안 disclosure 안에 마운트된 패널이 접힘으로
      unmount되면 세션이 조용히 죽으므로, 부모가 이 신호로 강제 펼침을 유지한다. */
  onActiveChange?: (active: boolean) => void;
  /**
   * 마운트 뒤 1회 세션을 시작한다(E70-f 여정의 대중교통 단계 — 사용자는 이미 [안내 시작]을 눌렀다). 승차 전 도보 대상이 있으면
   * 트리거와 같이 그 갈래부터. 시작은 커밋 뒤 effect(창구가 빈 채로 먼저 DOM에 있어야 첫 통지가 발화된다).
   */
  autoStart?: boolean;
  /** 여정의 하차 쪽 지정 — 마지막 탈것 하차 완료에서 1회(`useTransitGuide` 동명 옵션, 말미 도보 인계 대신). */
  onRideCompleted?: () => void;
  /**
   * 세션(승차 전 도보 포함)이 완주(`onRideCompleted`) 말고 끝났을 때 1회 — 사용자 중지·다른 세션의 claim·탭 숨김·말미 도보
   * 인계로 넘어간 완료(E70-f `transitStopped`). 언마운트는 자원 회수라 부르지 않는다.
   */
  onStopped?: () => void;
  /** 시작 통지의 목적지(E40) — `dest` 없이(말미 도보 인계 없이) 목적지를 말할 때. `dest.name`이 있으면 그것이 이긴다. */
  destination?: { label: string; roman: string | null };
  /** 복합 경로 마지막 승차 뒤의 다음 단계 한 줄(결과 화면의 출구 선택 줄, A93 D2). */
  nextStepLine?: string;
  /** 세션이 없을 때의 시작 트리거를 보인다(기본 참). 끝난 여정의 남은 패널은 끈다(E70-f). */
  showTrigger?: boolean;
}) {
  const t = useTranslations("transitGuide");
  const tBeacon = useTranslations("beacon");
  // 빠른하차 문구는 경로 브리핑과 같은 카탈로그를 쓴다 — 두 화면이 같은 사실을
  // 다른 문장으로 말하면 같은 정보인지 알 수 없다.
  const tTransitRoute = useTranslations("route.transit");
  // 완주 콜백이 부른 종료는 `onStopped`가 아니다 — 같은 커밋의 active false 전이에서 거른다.
  const rideCompletedRef = useRef(false);
  const guide = useTransitGuide(route, {
    walkHandoffAvailable: dest != null,
    ...(dest?.name ? { destination: { label: dest.name, roman: dest.roman } } : destination ? { destination } : {}),
    ...(nextStepLine ? { nextStepLine } : {}),
    ...(onRideCompleted
      ? {
          onRideCompleted: () => {
            rideCompletedRef.current = true;
            onRideCompleted();
          },
        }
      : {}),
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

  const locale = useLocale();
  /** 데이터 언어 축 — 비-ko 로케일은 전부 영문 데이터를 공유한다(E27 잔여 ① §3.1). */
  const isEn = prefersEnglish(locale);

  /** descriptor → 화면 문자열(조각을 각자 조회해 쉼표로 잇는다, 빈 조각 제거). */
  const render = (d: TransitTextLine): string =>
    joinText(...d.parts.map((p) => ("key" in p ? t(p.key, namedArgs(p.key, p.args)) : p.text)));

  /**
   * 그 줄의 `lang` — 한국어 폴백일 때만 `"ko"`(영어 줄은 UI 문장 틀이 섞여 태그하지 않는다,
   * E27 §3.6). 영어 엔진이 한글을 만나면 그 이름이 통째로 침묵하므로 이 태그가 필요하다.
   */
  const langOf = (d: TransitTextLine): "ko" | undefined =>
    isEn && d.parts.length > 0 && d.lang === "ko" ? "ko" : undefined;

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
  // 세션이 밖에서 죽으면(단일성 강탈·완료) 자동으로 트리거로 복귀한다.
  const open = state !== null;
  const leg = state && guide.guideRoute ? guide.guideRoute.legs[state.legIndex] : null;
  /**
   * 승차 전 도보(A25 spec 2026-08-30 §6): 시작 버튼이 세션 대신 이 상태로 들어가 승차역까지의
   * 도보 안내(DistanceBeacon)를 마운트한다. 진입 순간의 대상을 스냅숏으로 든다(props 변경에
   * 흔들리지 않게). 도착·선언이면 세션을 잇고, 그 밖의 종료는 전체 종료(iOS와 같은 정책).
   */
  const [prewalk, setPrewalk] = useState<TransitPrewalkTarget | null>(null);
  /** 선언 버튼이 세운다 — 세션 claim이 도보 세션을 멈추며 내는 "ended"를 취소로 읽지 않게. */
  const declaredRef = useRef(false);
  const active = open || prewalk !== null;
  /** 도보 안내에 넘길 목적지 표시 이름 — 프리워크 통지·버튼과 **같은 이름**이어야 한다. */
  const prewalkWalkLabel = isEn ? (prewalk?.nameEn ?? prewalk?.name ?? "") : (prewalk?.name ?? "");
  /** 승차 전 도보 "도착" 버튼 라벨 — 줄과 lang을 함께 쓰므로 한 번만 만든다. */
  const prewalkArrivedButtonLabel = prewalkArrivedButtonLine(isEn, {
    ko: prewalk?.name ?? "",
    ...(prewalk?.nameEn ? { en: prewalk.nameEn } : {}),
  });
  const beginPrewalk = (target: TransitPrewalkTarget) => {
    declaredRef.current = false;
    setPrewalk(target);
    const line = prewalkStartLine(
      isEn,
      { ko: target.name, ...(target.nameEn ? { en: target.nameEn } : {}) },
      target.minutes,
    );
    guide.setLiveMessage(render(line), langOf(line));
  };
  const finishPrewalk = () => {
    declaredRef.current = true;
    setPrewalk(null);
    guide.startAfterPrewalk(true);
  };
  const onPrewalkSessionEnd = (reason: "arrived" | "ended") => {
    if (reason === "arrived") {
      finishPrewalk();
      return;
    }
    if (declaredRef.current) return;
    setPrewalk(null);
    guide.setLiveMessage(t("prewalkCancelled"));
  };
  // 하차 준비 줄(E84): 길찾기 결과의 하차 줄과 같은 함수·같은 문장. 역 이름은 표시 라벨, lang은 이름 폴백 여부다.
  const alightPrepOf = (l: TransitGuideLeg): { text: string; lang?: "ko" } | null => {
    const display = transitDisplayLeg(l, null);
    const label = display.alight;
    const text = alightLineText(
      tTransitRoute,
      t,
      isEn ? (label.en ?? label.ko) : label.ko,
      l.quickExit,
      display.exitAlight,
    );
    return text ? { text, ...(isEn && !label.en ? { lang: "ko" as const } : {}) } : null;
  };
  const alightPrep = leg ? alightPrepOf(leg) : null;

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

  // 여정 단계의 종료 신호(E70-f) — active가 true → false로 내려갈 때 1회. 완주는 위 콜백이 이미 알렸다.
  const onStoppedRef = useRef(onStopped);
  useEffect(() => {
    onStoppedRef.current = onStopped;
  });
  const wasActiveRef = useRef(false);
  useEffect(() => {
    if (active) {
      wasActiveRef.current = true;
      return;
    }
    if (!wasActiveRef.current) return;
    wasActiveRef.current = false;
    if (rideCompletedRef.current) {
      rideCompletedRef.current = false;
      return;
    }
    onStoppedRef.current?.();
  }, [active]);

  // 자동 시작(E70-f) — 커밋 뒤 1회. 트리거와 같은 갈래(승차 전 도보 대상이 있으면 도보부터).
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStartedRef.current || !guide.startable) return;
    autoStartedRef.current = true;
    // react-hooks/set-state-in-effect 회피: 한 틱 미룬다(DirectionsView 최근 목록 로드와 같은 관례).
    const target = guide.prewalkTarget;
    queueMicrotask(() => {
      if (target) beginPrewalk(target);
      else guide.start();
    });
    // 마운트 1회 계약 — prop은 마운트 시점에만 의미가 있다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 경유역 목록 disclosure(§14.1) — 정적 표시 1단계, 보는 구간이 바뀌면 접는다
  // (렌더 중 파생 상태 조정 — effect 내 동기 setState의 캐스케이드 회피).
  const [viaOpen, setViaOpen] = useState(false);
  const legIndex = state?.legIndex ?? null;
  /** 넘겨 본 자리(A93 D1). null이면 안내 중인 구간이다. 안내·통지·폴은 이 값을 모른다. */
  const [viewed, setViewed] = useState<TransitViewed | null>(null);
  const promptOpen = guide.arrivalPrompt !== null;
  // 안내 구간이 바뀌거나 도착 창이 서면 안내 중인 구간으로 돌아온다.
  const viewKey = `${legIndex}|${promptOpen}`;
  const [prevViewKey, setPrevViewKey] = useState(viewKey);
  if (viewKey !== prevViewKey) {
    setPrevViewKey(viewKey);
    setViaOpen(false);
    setViewed(null);
  }
  const legCount = guide.guideRoute?.legs.length ?? 0;
  const step = transitLegViewStep({
    viewed,
    current: legIndex ?? 0,
    legCount,
    hasAfterRide: guide.afterRide !== null,
  });
  /** 넘겨 보기 — 안내 중인 구간으로 되짚어 오면 null로 저장한다. */
  const view = (target: TransitViewed) => {
    setViaOpen(false);
    setViewed(target.kind === "leg" && target.index === legIndex ? null : target);
    viewMovedRef.current = true;
  };
  const viewedLeg = viewed?.kind === "leg" ? (guide.guideRoute?.legs[viewed.index] ?? null) : null;
  /** 마지막 승차 뒤로 넘어가는 버튼 이름 — 말미 도보면 도보 안내, 복합 경로면 다음 단계다. */
  const startAfterLabel = (index: number) =>
    index === legCount && guide.afterRide === "walk" ? t("walkHandoffStart") : null;
  const stopGuide = () => {
    guide.stop();
    guide.setLiveMessage(tBeacon("stopped"));
  };
  const viewLineRef = useRef<HTMLParagraphElement>(null);
  /** 보기 버튼을 누른 커밋 — 누른 버튼의 뜻이 바뀌므로 구간 줄에 착지한다(통지는 없다). */
  const viewMovedRef = useRef(false);
  useLayoutEffect(() => {
    if (!viewMovedRef.current) return;
    viewMovedRef.current = false;
    (viewed ? viewLineRef : statusRef).current?.focus();
  }, [viewed]);
  // 도착 창이 닫히면(「나중에」·Esc) 상태 문장에 착지한다. 국면이 함께 바뀐 닫힘은 아래 국면 전이 착지가 맡는다.
  const prevPromptRef = useRef(false);
  useLayoutEffect(() => {
    const closed = prevPromptRef.current && !promptOpen;
    prevPromptRef.current = promptOpen;
    if (closed && state?.phase === "arrived") statusRef.current?.focus();
  }, [promptOpen, state?.phase]);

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
      if (previous !== null && (document.activeElement === document.body || document.activeElement === null)) {
        triggerRef.current?.focus();
      }
      return;
    }
    // 도착 창이 선 동안은 착지하지 않는다 — 창이 첫 버튼에 포커스를 준다(A93 D6).
    if (promptOpen) return;
    // 탑승 변경·다른 차량 선택·다음 구간(→waiting): 누른 버튼이 섹션째 사라지고 도착하는 곳은 차량 선택
    // 목록이다 — **그 화면의 질문 라벨**에 앉는다(위원장 판정 2026-09-12: "이미 탑승" 흐름이 같은 목록에
    // 다른 문으로 들어가면서 라벨에 착지하므로 두 문을 맞춘다). 목록이 서지 않는 갈래(지방버스·추적 불가)엔
    // 라벨이 없어 상태 문장으로.
    const landsOnLabel = byUser && phase === "waiting";
    const focusLost = document.activeElement === document.body || document.activeElement === null;
    const lands =
      // 세션 시작(B4): 트리거 버튼이 unmount되며 커서가 body로 떨어지는 전이다(헌장 §5
      // "포커스를 쥔 요소를 제거하는 상태 전이"). 시작 통지는 live region이 이미 낸다.
      previous === null ||
      // 사용자 입력 유래 전이(A47): 차량 선택·선언·직행·탑승 변경 취소·하차역 선언 — 누른 버튼이 사라진다.
      byUser ||
      // 관측 도착 — 버튼이 아니라 도착을 말하는 문장이 착지점이다(E38 판정 문언).
      (phase === "arrived" && previous !== "arrived") ||
      // 관측 전이가 커서를 쥔 버튼을 없앴다(boarding의 [선택한 열차에 탔어요]·[다른 차량 선택] 위에서 승격,
      // 도착 창·추정 도착의 [다음 구간 안내 시작] 위에서 재관측) — 강탈이 아니라 **잃은 포커스의 복구**다(헌장 §5, a11y 감사 M1).
      // 레이아웃 effect는 DOM 커밋 뒤라 제거된 버튼의 포커스는 이미 body에 있다. 남은 컨트롤 위의 커서는 그대로.
      // ⚠ 국면이 바뀔 때만 본다 — 국면 안에서 버튼이 사라지는 전이가 생기면 이 절로는 복구되지 않는다.
      (phase !== previous && focusLost);
    if (landsOnLabel) {
      (waitingLabelRef.current ?? statusRef.current)?.focus();
    } else if (lands) {
      statusRef.current?.focus();
    }
  }, [state?.phase, guide.userTransitionSeq, promptOpen]);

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

  /** 「다음 구간 안내 시작」 — 도착 국면의 버튼과 도착 창이 같은 함수·같은 이름을 쓴다. */
  const startNext = () => {
    if (legIndex !== null) guide.startLeg(legIndex + 1);
  };
  const startNextLabel = startAfterLabel((legIndex ?? 0) + 1) ?? t("startNextLeg");
  /** 마지막 승차 뒤 한 줄 — 복합 경로는 결과 화면의 출구 선택 줄, 말미 도보는 분과 하차 출구. */
  const lastLeg = guide.guideRoute?.legs.at(-1);
  const lastExit = lastLeg ? transitDisplayLeg(lastLeg, null).exitAlight : null;
  const walkAfter = guide.guideRoute?.walkAfterMinutes;
  const afterRideLine =
    guide.afterRide === "nextStep"
      ? (nextStepLine ?? t("startNextLeg"))
      : joinText(
          walkAfter != null ? tTransitRoute("legWalkToDestNoDistance", { minutes: walkAfter }) : null,
          lastExit ? render(exitBoundLine(isEn, lastExit)) : null,
        );

  return (
    <div className="mt-1">
      {!active && showTrigger && (
        <button
          type="button"
          ref={triggerRef}
          onClick={() => (guide.prewalkTarget ? beginPrewalk(guide.prewalkTarget) : guide.start())}
          className="min-h-11 rounded-md border border-blue-700 px-3 text-sm text-blue-700 dark:text-blue-300"
        >
          {triggerLabel}
        </button>
      )}

      {/* 승차 전 도보(A25): 승차역까지의 도보 안내 + 도착 판정이 닿지 않을 때의 선언 버튼
          (라벨에 역명 — 무엇을 선언하는지 말한다). 세션 단일성은 guide-session-store가 그대로. */}
      {prewalk && !open && (
        <div className="mt-1">
          <DistanceBeacon
            // ⚠ 도보 안내의 목적지 라벨도 **같은 표시 이름**을 쓴다 — 한국어로 두면 한 세션
            // 안에서 같은 역이 두 이름("Walk to Cheonho" → "천호까지 …")으로 불려, 화면을 못
            // 보는 사용자에게 둘이 같은 곳이라는 근거가 없다(a11y 감사 검출). 이 라벨은
            // 안내 문장에만 쓰이는 표시 전용이라 조인이 걸리지 않는다.
            dest={{ lat: prewalk.lat, lng: prewalk.lng, name: prewalkWalkLabel, roman: null }}
            kind="walk"
            accessible={walkAccessible}
            variant={null}
            announce={announce}
            startOnOpen
            focusTriggerOnMount
            onSessionEnd={onPrewalkSessionEnd}
          />
          <button
            type="button"
            onClick={finishPrewalk}
            className="mt-2 min-h-11 rounded-md border border-blue-700 px-3 text-sm text-blue-700 dark:text-blue-300"
            // ⚠ 역명이 한국어 폴백이면 이 줄도 ko로 태그한다 — 지하 진입으로 도착 판정이 닿지
            // 않을 때의 유일한 탈출구라, 영어 엔진이 역명을 삼키면 라벨의 존재 이유가 없어진다.
            lang={langOf(prewalkArrivedButtonLabel)}
          >
            {render(prewalkArrivedButtonLabel)}
          </button>
        </div>
      )}

      {open && state && leg && viewed && (
        // 넘겨 본 화면(A93 D2) — 이미 받은 경로 정보만 보인다(추가 조회 0건, 실시간 줄 없음).
        <div className="rounded-md border border-gray-300 p-3">
          {viewedLeg && viewed.kind === "leg" ? (
            <ViewedLegLines
              lineRef={viewLineRef}
              leg={viewedLeg}
              ordinal={t("overviewOrdinal", { count: legCount, n: viewed.index + 1 })}
              status={t(viewed.index < state.legIndex ? "overviewLegDone" : "overviewLegUpcoming")}
              alightPrep={alightPrepOf(viewedLeg)}
              viaOpen={viaOpen}
              onToggleVia={() => setViaOpen((v) => !v)}
              render={render}
              langOf={langOf}
            />
          ) : (
            <p ref={viewLineRef} tabIndex={-1} className="text-sm">
              {afterRideLine}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => guide.startLeg(viewed.kind === "leg" ? viewed.index : legCount)}
              className="min-h-11 rounded-md border border-blue-700 px-3 text-sm text-blue-700 dark:text-blue-300"
            >
              {viewed.kind === "leg" ? t("startThisLeg") : (startAfterLabel(legCount) ?? t("startNextLeg"))}
            </button>
            <ViewButtons step={step} onView={view} showNext />
          </div>
          <button
            type="button"
            onClick={stopGuide}
            className="mt-2 min-h-11 rounded-md border border-gray-400 px-3 text-sm"
          >
            {tBeacon("stop")}
          </button>
        </div>
      )}

      {open && state && leg && !viewed && (
        <div className="rounded-md border border-gray-300 p-3">
          {/* 상시 표시(live region 밖, 묶음 A 계약) — 통지와 같은 조립기를
              공유한다(§12.3: 완성 문장 공백 연결, 쉼표 조립(joinText) 폐기 —
              문장 키와 쉼표 조립이 섞이며 "기준., " 이중 구두점이 났었다). */}
          <p ref={statusRef} tabIndex={-1} className="text-sm" lang={guide.statusLang}>
            {guide.statusText}
          </p>
          {/* 남은 정거장·환승·시간(E95 ③) — 상태 문장 바로 다음 한 줄. 조회형 정보라 통지하지 않는다. */}
          {guide.remainingText && <p className="text-sm">{guide.remainingText}</p>}

          <ViaStops
            leg={leg}
            currentIndex={guide.viaStopHere}
            open={viaOpen}
            onToggle={() => setViaOpen((v) => !v)}
            render={render}
            langOf={langOf}
          />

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

          {/* 구간 옮기기(A93 D3) — 도착 전에는 보기만, 도착하면 같은 자리가 안내 시작이다. 근사 잠금·추적 불가도 보기로
              시작한다: 한 번 눌러 옮기면 하차 정류장 알림이 끊긴다. */}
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
            {state.phase === "arrived" && step.next && (
              <button
                type="button"
                onClick={startNext}
                className="min-h-11 rounded-md border border-blue-700 px-3 text-sm text-blue-700 dark:text-blue-300"
              >
                {startNextLabel}
              </button>
            )}
            <ViewButtons step={step} onView={view} showNext={state.phase !== "arrived"} />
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

          <button
            type="button"
            onClick={stopGuide}
            className="mt-2 min-h-11 rounded-md border border-gray-400 px-3 text-sm"
          >
            {tBeacon("stop")}
          </button>
        </div>
      )}

      {open && guide.arrivalPrompt && (
        <TransitArrivalDialog
          text={guide.arrivalPrompt.text}
          lang={guide.arrivalPrompt.lang}
          actionLabel={step.next ? startNextLabel : tBeacon("stop")}
          onAction={step.next ? startNext : stopGuide}
          onLater={guide.answerArrivalPrompt}
        />
      )}

      {/* 완료 후 도보 핸드오프 A안(§14.2, 피드백 #6): 말미 도보가 있으면 도보
          안내로의 제안형 연결 — 자동 연결(B안)은 지하 역사 GPS 공백으로 기각.
          세션 자체가 ko 게이트 안이라 추가 게이트 없음. 트리거=시작(startOnOpen),
          마운트 포커스로 사라진 "다음 구간" 버튼의 커서를 다음 행동으로 옮긴다. */}
      {guide.doneHandoff && dest && (
        // E34: 마지막 leg의 버튼을 이미 눌렀으므로 도보 세션은 마운트 즉시 시작(autoStart). 트리거는 시작 뒤
        // "중지"가 되고 마운트 착지는 그 버튼(사라진 컨트롤 대신 다음 행동, 헌장 §5).
        <DistanceBeacon
          dest={dest}
          kind="walk"
          accessible={walkAccessible}
          // 내린 뒤 도보는 최단 경로다(E95 ⑤ 위원장 판정 2026-12-05). 계단 회피가 켜져 있으면 그 축이 먼저다.
          variant={walkAccessible ? null : "shortest"}
          announce={announce}
          autoStart
          focusTriggerOnMount
          exitLead={guide.doneHandoff.exitAlight}
          triggerLabel={t("walkHandoffStart")}
        />
      )}
    </div>
  );
}

/** 이웃 구간 보기 버튼(A93 D3) — 없는 쪽은 그리지 않는다. */
function ViewButtons({
  step,
  onView,
  showNext,
}: {
  step: ReturnType<typeof transitLegViewStep>;
  onView: (target: TransitViewed) => void;
  /** 도착 국면에는 앞으로 버튼이 「안내 시작」이라 보기를 내지 않는다. */
  showNext: boolean;
}) {
  const t = useTranslations("transitGuide");
  const { previous, next } = step;
  const className = "min-h-11 rounded-md border border-gray-400 px-3 text-sm";
  return (
    <>
      {showNext && next && (
        <button type="button" onClick={() => onView(next)} className={className}>
          {t("viewNextLeg")}
        </button>
      )}
      {previous && (
        <button type="button" onClick={() => onView(previous)} className={className}>
          {t("viewPrevLeg")}
        </button>
      )}
    </>
  );
}

/** 넘겨 본 구간의 정보(A93 D2) — 구간 줄(착지 대상), 정차역 목록, 하차 준비 줄. */
function ViewedLegLines({
  lineRef,
  leg,
  ordinal,
  status,
  alightPrep,
  viaOpen,
  onToggleVia,
  render,
  langOf,
}: {
  lineRef: React.RefObject<HTMLParagraphElement | null>;
  leg: TransitGuideLeg;
  ordinal: string;
  status: string;
  alightPrep: { text: string; lang?: "ko" } | null;
  viaOpen: boolean;
  onToggleVia: () => void;
  render: (d: TransitTextLine) => string;
  langOf: (d: TransitTextLine) => "ko" | undefined;
}) {
  const t = useTranslations("transitGuide");
  const display = transitDisplayLeg(leg, null);
  const line = overviewLegLine(prefersEnglish(useLocale()), display);
  return (
    <>
      <p ref={lineRef} tabIndex={-1} className="text-sm" lang={langOf(line)}>
        {[
          ordinal,
          `${joinText(render(line), status)}.`,
          leg.stationCount != null ? t("stationCountAbout", { count: leg.stationCount }) : "",
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
      <ViaStops leg={leg} currentIndex={null} open={viaOpen} onToggle={onToggleVia} render={render} langOf={langOf} />
      {alightPrep && (
        <p className="mt-2 text-sm" lang={alightPrep.lang}>
          {alightPrep.text}
        </p>
      )}
    </>
  );
}

/**
 * 경유역 목록 1단계(§14.1, 피드백 #3): 기보유 viaStops의 정적 표시 — 추가 upstream 0회. 항목 무헤딩(도착편 관례)·단일
 * 텍스트, 승차·하차 라벨과 현재 위치를 쉼표로 흡수한다. 단계 공개(더 보기)는 비적용 — 정적 텍스트라 절단 너머가 행동을
 * 바꾸지 않고(교통 목록 비적용 판정 동형) 펼침 자체가 명시 행동.
 */
function ViaStops({
  leg,
  currentIndex,
  open,
  onToggle,
  render,
  langOf,
}: {
  leg: TransitGuideLeg;
  /** 현재역 인덱스(E35) — 판정은 훅 한 곳(조인은 한국어 원문). 안내 중이 아닌 구간은 null. */
  currentIndex: number | null;
  open: boolean;
  onToggle: () => void;
  render: (d: TransitTextLine) => string;
  langOf: (d: TransitTextLine) => "ko" | undefined;
}) {
  const t = useTranslations("transitGuide");
  const isEn = prefersEnglish(useLocale());
  if (leg.viaStops.length === 0) return null;
  const display = transitDisplayLeg(leg, null);
  // 개수는 이동 역 수(승차역 제외 = viaStops − 1) — 목록은 승차·하차역을 다 싣지만 "경유역 N개"의 관례와 경로 브리핑의
  // ODsay `stationCount`가 이 수다(두 화면 숫자 일치).
  const count = Math.max(0, leg.viaStops.length - 1);
  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
      >
        {t(leg.mode === "subway" ? "viaStopsTrain" : "viaStopsBus", { count })}
      </button>
      {open && (
        <ul className="mt-1">
          {display.stops.map((stop, index) => {
            const isAlight = index === display.stops.length - 1;
            const line = viaStopLine(
              isEn,
              stop,
              index === 0 ? "board" : isAlight ? "alight" : "via",
              index === currentIndex,
              // 하차역 행에 출구 번호 병기(E25) — 정적 표시.
              isAlight ? (display.exitAlight ?? null) : null,
            );
            return (
              <li key={`${index}-${stop.ko}`} className="text-sm" lang={langOf(line)}>
                {render(line)}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/**
 * 역 선택 화면 — 두 흐름이 재사용한다: 승차 중 탑승 변경(A16 L3, "지금 어느 역에 계신가요?")과 "이미 탑승"
 * (A34 ②, "지금 어느 역을 지나고 계신가요?"). 질문·선택 응답만 다르고 행·취소·착지(heading)는 같다. 위치가
 * 아니라 목록인 근거(위원장 판정): 지하철 안에서는 GPS가 잡히지 않는다. ⚠ 버튼으로 펼친 것이라 region이
 * 아니라 heading이 발견 경로다(헌장 §3).
 */
function StationPicker({
  prompt,
  promptRef,
  leg,
  isEn,
  onPick,
  onCancel,
  cancelLabel,
}: {
  prompt: string;
  promptRef: React.RefObject<HTMLHeadingElement | null>;
  leg: TransitGuideLeg;
  isEn: boolean;
  onPick: (index: number) => void;
  onCancel: () => void;
  cancelLabel: string;
}) {
  return (
    <div className="mt-2">
      <h4 ref={promptRef} tabIndex={-1} className="text-sm font-medium">
        {prompt}
      </h4>
      <ul className="mt-1 flex flex-wrap gap-2">
        {transitDisplayLeg(leg, null).stops.map((stop, index) => {
          // ⚠ **라벨은 표시(en 가능)이고 값은 인덱스**다 — 조회 쿼리는 훅이 인덱스로
          // viaStops의 한국어 원문을 되찾는다(조인/표시 분리, spec §3.5·§3.6).
          const label = stop.en ?? stop.ko;
          return (
            <li key={`${index}-${stop.ko}`}>
              <button
                type="button"
                onClick={() => onPick(index)}
                className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
                // 한국어 라벨일 때만 ko 태그 — 영문 라벨에 붙이면 영어를 한국어 엔진이 읽는다.
                lang={isEn && !stop.en ? "ko" : undefined}
              >
                {label}
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={onCancel}
        className="mt-2 min-h-11 rounded-md border border-gray-400 px-3 text-sm"
      >
        {cancelLabel}
      </button>
    </div>
  );
}
