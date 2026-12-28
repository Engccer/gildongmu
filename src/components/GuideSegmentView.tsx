"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ComponentProps, type RefObject } from "react";
import { useLocale, useTranslations } from "next-intl";
import { endpointName } from "@/lib/bilingual-name";
import { prefersEnglish } from "@/lib/data-locale";
import { joinText } from "@/lib/format";
import { guideSegmentStep, type GuideSegment } from "@/lib/guide-segments";
import { tripSegments, tripWalkTarget, type GuideTrip } from "@/lib/guide-trip";
import { transitDisplayLeg, type TransitLabel } from "@/lib/transit-display";
import { alightLineText } from "@/lib/transit-exit-lines";
import type { TransitGuideLeg } from "@/lib/transit-guide";
import { exitBoundLine, overviewLegLine, viaStopLine, type TransitTextLine } from "@/lib/transit-guide-text";
import { namedArgs } from "@/lib/transit-text-args";
import { DistanceBeacon } from "./DistanceBeacon";

/**
 * 구간 보기(E97 D3)의 공용 표시 — 대중교통 패널과 복합 경로의 도보·자동차 안내가 같은 줄, 같은 버튼을 쓴다. 이미 받은 경로만 보이고
 * 조회·통지는 하지 않는다. 보는 자리는 화면 상태라 안내 세션은 이 값을 모른다.
 */

type SegmentLine = { text: string; lang?: "ko" };

const HANGUL = /[가-힣]/;
const secondaryButton = "min-h-11 rounded-md border border-gray-400 px-3 text-sm";
const primaryButton = "min-h-11 rounded-md border border-blue-700 px-3 text-sm text-blue-700 dark:text-blue-300";

/** 구간 정보를 문장으로 바꾸는 함수들. `lang`은 영문 화면에 한국어 이름이 남을 때만 붙는다(E27 §3.6). */
export function useSegmentText() {
  const t = useTranslations("transitGuide");
  const tRoute = useTranslations("route.transit");
  const locale = useLocale();
  const isEn = prefersEnglish(locale);

  /** descriptor → 화면 문자열(조각을 각자 조회해 쉼표로 잇는다, 빈 조각 제거). */
  const render = (d: TransitTextLine): string =>
    joinText(...d.parts.map((p) => ("key" in p ? t(p.key, namedArgs(p.key, p.args)) : p.text)));
  /** 영어 엔진이 한글을 만나면 그 이름이 통째로 침묵하므로 한국어 폴백 줄에만 붙인다. */
  const langOf = (d: TransitTextLine): "ko" | undefined =>
    isEn && d.parts.length > 0 && d.lang === "ko" ? "ko" : undefined;
  const tagged = (text: string): SegmentLine => (isEn && HANGUL.test(text) ? { text, lang: "ko" } : { text });
  const nameOf = (label: TransitLabel) => (isEn ? (label.en ?? label.ko) : label.ko);

  /** 하차 준비 줄(E84): 길찾기 결과의 하차 줄과 같은 함수·같은 문장. */
  const alightPrepOf = (leg: TransitGuideLeg): SegmentLine | null => {
    const display = transitDisplayLeg(leg, null);
    const text = alightLineText(tRoute, t, nameOf(display.alight), leg.quickExit, display.exitAlight);
    return text ? { text, ...(isEn && !display.alight.en ? { lang: "ko" as const } : {}) } : null;
  };

  const summary = (trip: GuideTrip, segment: GuideSegment): string => {
    const journey = trip.journey;
    switch (segment.kind) {
      case "taxiIn":
        return t("segmentCar", { name: journey?.boardLabel ?? "", minutes: journey?.taxiInMinutes ?? 0 });
      case "accessWalk":
        return t("segmentWalk", { name: journey?.boardLabel ?? "" });
      case "walkBefore": {
        const target = tripWalkTarget(trip, segment.leg);
        return target
          ? tRoute("legWalkToNoDistance", {
              name: nameOf({ ko: target.name, ...(target.nameEn ? { en: target.nameEn } : {}) }),
              minutes: target.minutes,
            })
          : "";
      }
      case "ride": {
        const display = transitDisplayLeg(trip.route.legs[segment.leg], null);
        return render(overviewLegLine(isEn, display));
      }
      case "finalWalk": {
        const last = trip.route.legs.at(-1);
        const exit = last ? transitDisplayLeg(last, null).exitAlight : null;
        return joinText(
          trip.route.walkAfterMinutes != null &&
            tRoute("legWalkToDestNoDistance", { minutes: trip.route.walkAfterMinutes }),
          exit ? render(exitBoundLine(isEn, exit)) : null,
        );
      }
      case "egressWalk":
        return t("segmentWalk", { name: journey?.egressLabel ?? "" });
      case "taxiOut":
        return t("segmentCar", {
          name: trip.finalDest ? endpointName(locale, trip.finalDest.name, trip.finalDest.roman).primary : "",
          minutes: journey?.taxiOutMinutes ?? 0,
        });
    }
  };

  const segmentSummary = (trip: GuideTrip, segment: GuideSegment): SegmentLine => tagged(summary(trip, segment));

  /** 실제 이동 여부를 단정하지 않고 안내 중인 구간을 기준으로 보기 방향을 말한다. */
  const segmentLine = (trip: GuideTrip, index: number, current: number): SegmentLine => {
    const segments = tripSegments(trip);
    const segment = segments[index];
    const stations = segment.kind === "ride" ? trip.route.legs[segment.leg].stationCount : null;
    const ordinal = index === current ? "overviewOrdinal" : index < current ? "segmentReview" : "segmentPreview";
    const detail = summary(trip, segment);
    return tagged(
      [
        t(ordinal, { count: segments.length, n: index + 1 }),
        detail ? `${detail}.` : "",
        stations != null ? t("segmentStationCount", { count: stations }) : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
  };

  return { t, isEn, render, langOf, alightPrepOf, segmentSummary, segmentLine };
}

/**
 * 넘겨 본 자리와 그 착지. 버튼을 누르면 같은 버튼의 뜻이 바뀌므로 구간 줄에 앉고, 안내 중인 구간으로 되짚어 오면 `onReturn`이 그
 * 화면의 첫 줄에 앉힌다. `resetKey`가 바뀌면(구간이 넘어감·도착) 안내 중인 구간으로 돌아온다.
 */
export function useSegmentView(current: number | null, resetKey: string, onReturn: () => void) {
  const [viewed, setViewed] = useState<number | null>(null);
  const [prevKey, setPrevKey] = useState(resetKey);
  if (resetKey !== prevKey) {
    setPrevKey(resetKey);
    setViewed(null);
  }
  const lineRef = useRef<HTMLParagraphElement>(null);
  const movedRef = useRef(false);
  const view = useCallback(
    (index: number) => {
      const from = viewed ?? current;
      if (from === null || index === from) return;
      movedRef.current = true;
      setViewed(index === current ? null : index);

      // 안내 효과음의 재생기와 오디오 세션 설정을 건드리지 않는다.
      const direction = index < from ? "previous" : "next";
      const audio = new Audio(`/sounds/guide/segment-${direction}.mp3`);
      if (audio.canPlayType("audio/mpeg")) void audio.play().catch(() => {});
      try {
        navigator.vibrate?.(20);
      } catch {
        // 지원하는 기기에서만 보조 신호를 준다.
      }
    },
    [current, viewed],
  );
  const onReturnRef = useRef(onReturn);
  useLayoutEffect(() => {
    onReturnRef.current = onReturn;
  });
  useLayoutEffect(() => {
    if (!movedRef.current) return;
    movedRef.current = false;
    if (viewed === null) onReturnRef.current();
    else lineRef.current?.focus();
  }, [viewed]);
  return { viewed, view, lineRef };
}

/** 앞뒤 구간 보기 버튼 — 없는 쪽은 그리지 않는다. */
export function SegmentViewButtons({
  viewed,
  current,
  count,
  onView,
}: {
  viewed: number | null;
  current: number | null;
  count: number;
  onView: (index: number) => void;
}) {
  const t = useTranslations("transitGuide");
  if (current === null || count < 2) return null;
  const { previous, next } = guideSegmentStep({ viewed, current, count });
  const buttonClass = "row-start-1 min-h-11 min-w-0 rounded-md border border-gray-400 px-2 text-sm wrap-break-word";
  return (
    <div className="grid grid-cols-2 gap-2">
      {previous !== null && (
        <button type="button" onClick={() => onView(previous)} className={`col-start-1 ${buttonClass}`}>
          {t("viewPrevLeg")}
        </button>
      )}
      {next !== null && (
        <button type="button" onClick={() => onView(next)} className={`col-start-2 ${buttonClass}`}>
          {t("viewNextLeg")}
        </button>
      )}
    </div>
  );
}

/** 넘겨 본 구간의 내용: 구간 줄(착지 대상), 「이 구간 안내 시작」, 승차 구간이면 정차역 목록과 하차 준비 줄. */
export function ViewedSegment({
  trip,
  index,
  current,
  lineRef,
  onStart,
}: {
  trip: GuideTrip;
  index: number;
  current: number;
  lineRef: RefObject<HTMLParagraphElement | null>;
  onStart: (index: number) => void;
}) {
  const { t, segmentLine, alightPrepOf } = useSegmentText();
  const line = segmentLine(trip, index, current);
  const segment = tripSegments(trip)[index];
  const leg = segment.kind === "ride" ? trip.route.legs[segment.leg] : null;
  const prep = leg ? alightPrepOf(leg) : null;
  return (
    <>
      <p ref={lineRef} tabIndex={-1} className="text-sm" lang={line.lang}>
        {line.text}
      </p>
      <button type="button" onClick={() => onStart(index)} className={`mt-2 ${primaryButton}`}>
        {t("startThisLeg")}
      </button>
      {leg && <ViaStops key={index} leg={leg} currentIndex={null} />}
      {prep && (
        <p className="mt-2 text-sm" lang={prep.lang}>
          {prep.text}
        </p>
      )}
    </>
  );
}

/**
 * 경유역 목록 1단계(§14.1, 피드백 #3): 기보유 viaStops의 정적 표시 — 추가 upstream 0회. 항목 무헤딩(도착편 관례)·단일
 * 텍스트, 승차·하차 라벨과 현재 위치를 쉼표로 흡수한다. 단계 공개(더 보기)는 비적용 — 정적 텍스트라 절단 너머가 행동을
 * 바꾸지 않고(교통 목록 비적용 판정 동형) 펼침 자체가 명시 행동. 구간이 바뀌면 접히도록 부르는 쪽이 구간을 `key`로 준다.
 */
export function ViaStops({
  leg,
  currentIndex,
}: {
  leg: TransitGuideLeg;
  /** 현재역 인덱스(E35) — 판정은 훅 한 곳(조인은 한국어 원문). 안내 중이 아닌 구간은 null. */
  currentIndex: number | null;
}) {
  const { t, isEn, render, langOf } = useSegmentText();
  const [open, setOpen] = useState(false);
  if (leg.viaStops.length === 0) return null;
  const display = transitDisplayLeg(leg, null);
  // 개수는 이동 역 수(승차역 제외 = viaStops − 1) — 목록은 승차·하차역을 다 싣지만 "경유역 N개"의 관례와 경로 브리핑의
  // ODsay `stationCount`가 이 수다(두 화면 숫자 일치).
  const count = Math.max(0, leg.viaStops.length - 1);
  return (
    <div className="mt-1">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={secondaryButton}>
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

/** 앞뒤 구간을 볼 수 있는 도보·자동차 안내. 보는 동안에도 비콘은 그대로 돈다. 구간 목록에 없는 도보면 `current`가 null이고 버튼이 없다. */
export function SegmentedBeacon({
  trip,
  current,
  onStartSegment,
  ...beacon
}: {
  trip: GuideTrip | null;
  current: number | null;
  onStartSegment: (index: number) => void;
} & Omit<ComponentProps<typeof DistanceBeacon>, "viewedContent" | "footer" | "leadsToNextSegment">) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { viewed, view, lineRef } = useSegmentView(current, `${current}`, () => {
    // 첫 정보 줄, 아직 없으면(첫 위치를 기다리는 중) 「안내 종료」.
    const root = rootRef.current;
    (root?.querySelector<HTMLElement>("[data-guide-line]") ?? root?.querySelector<HTMLElement>("[data-guide-stop]"))?.focus();
  });
  const count = trip ? tripSegments(trip).length : 0;
  const viewedContent =
    trip && current !== null && viewed !== null ? (
      <ViewedSegment trip={trip} index={viewed} current={current} lineRef={lineRef} onStart={onStartSegment} />
    ) : null;
  return (
    <div ref={rootRef}>
      <DistanceBeacon
        {...beacon}
        leadsToNextSegment={current !== null && current + 1 < count}
        viewedContent={viewedContent}
        footer={<SegmentViewButtons viewed={viewed} current={current} count={count} onView={view} />}
      />
    </div>
  );
}
