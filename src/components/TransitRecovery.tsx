"use client";

import { useLayoutEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { TransitRecoveryFailure, useTransitRecovery } from "@/hooks/useTransitRecovery";
import { endpointName } from "@/lib/bilingual-name";
import { hasHangul } from "@/lib/format";
import type { GuideTripPlace } from "@/lib/guide-trip";
import { JourneyStationField } from "./JourneyStationField";
import { StationPicker } from "./StationPicker";

const secondaryButton = "min-h-11 rounded-md border border-gray-400 px-3 text-sm";
const primaryButton = "min-h-11 rounded-md border border-blue-700 px-3 text-sm text-blue-700 dark:text-blue-300";

const FAILURE_KEY = {
  noLocation: "recoveryNoLocation",
  fetchFailed: "recoveryFailed",
  noRoute: "recoveryNoRoute",
  noGuidable: "recoveryNoGuidable",
} as const satisfies Record<TransitRecoveryFailure, string>;

/**
 * 「여기서 다시 길찾기」의 질문과 결과(E97 D7). 단계마다 앞 단계의 버튼이 사라지므로 새 단계의 첫 줄(질문 헤딩·상태 문장·검색 칸)에
 * 착지한다. 착지가 그 문장을 읽으므로 통지 창구에 따로 내지 않는다.
 */
export function TransitRecovery({
  recovery,
  isEn,
  walkOffered,
  onWalk,
  onCancel,
  announce,
}: {
  recovery: ReturnType<typeof useTransitRecovery>;
  isEn: boolean;
  /** 걸어갈 끝이 곧 이 안내의 목적지인가 — 하차 역까지 찾던 복합 경로에서는 아니다. */
  walkOffered: (end: GuideTripPlace) => boolean;
  onWalk: () => void;
  onCancel: () => void;
  announce: (text: string, lang?: "ko", stays?: boolean) => void;
}) {
  const t = useTranslations("transitGuide");
  const locale = useLocale();
  const { step } = recovery;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  useLayoutEffect(() => {
    if (!step) return;
    (headingRef.current ?? inputRef.current ?? lineRef.current)?.focus();
  }, [step]);
  if (!step) return null;

  switch (step.kind) {
    case "goal":
      return (
        <div className="mt-2">
          <h4 ref={headingRef} tabIndex={-1} className="text-sm font-medium">
            {t("recoveryAskGoal")}
          </h4>
          <div className="mt-1 flex flex-wrap gap-2">
            {step.ends.map((end) => {
              // 비-ko 화면은 라틴 표기로 묻는다(E94). 모르면 원명이고 한국어로 읽힌다.
              const name = endpointName(locale, end.name, end.roman).primary;
              return (
                <button
                  key={end.name}
                  type="button"
                  onClick={() => recovery.pickGoal(end)}
                  className={secondaryButton}
                  lang={isEn && hasHangul(name) ? "ko" : undefined}
                >
                  {t("recoveryGoal", { name })}
                </button>
              );
            })}
          </div>
          <button type="button" onClick={onCancel} className={`mt-2 ${secondaryButton}`}>
            {t("recoveryCancel")}
          </button>
        </div>
      );
    case "station":
      return recovery.leg ? (
        <StationPicker
          prompt={t("reboardStationPrompt")}
          promptRef={headingRef}
          leg={recovery.leg}
          isEn={isEn}
          onPick={(index) => {
            const stop = recovery.leg?.viaStops[index];
            if (stop) void recovery.search(step.end, { lat: stop.lat, lng: stop.lng });
          }}
          onCancel={onCancel}
          cancelLabel={t("reboardCancel")}
        >
          <button
            type="button"
            onClick={() => recovery.findStation(step.end)}
            className={`mt-2 mr-2 ${secondaryButton}`}
          >
            {t("recoveryFindStation")}
          </button>
        </StationPicker>
      ) : null;
    case "search":
      return (
        <>
          <JourneyStationField
            label={t("recoveryStationField")}
            value={null}
            onResolve={(pick) => void recovery.search(step.end, { lat: pick.lat, lng: pick.lng })}
            onEdit={() => {}}
            stopRefs={{ origin: null, dest: null }}
            canSearchStops={false}
            registerInput={(el) => {
              inputRef.current = el;
            }}
            focusAfterResolve={() => {}}
            announce={announce}
          />
          <button type="button" onClick={onCancel} className={`mt-2 ${secondaryButton}`}>
            {t("reboardCancel")}
          </button>
        </>
      );
    case "loading":
      return (
        <p key="loading" ref={lineRef} tabIndex={-1} className="mt-2 text-sm">
          {t("recoveryLoading")}
        </p>
      );
    case "failed": {
      const retry = step.reason === "noLocation" || step.reason === "fetchFailed";
      return (
        <div key="failed" className="mt-2">
          <p ref={lineRef} tabIndex={-1} className="text-sm">
            {t(FAILURE_KEY[step.reason])}
          </p>
          {retry ? (
            <button
              type="button"
              onClick={() => void recovery.search(step.end, step.station)}
              className={`mt-2 ${primaryButton}`}
            >
              {t("recoveryRetry")}
            </button>
          ) : (
            walkOffered(step.end) && (
              <button type="button" onClick={onWalk} className={`mt-2 ${primaryButton}`}>
                {t("recoveryWalk")}
              </button>
            )
          )}
        </div>
      );
    }
  }
}
