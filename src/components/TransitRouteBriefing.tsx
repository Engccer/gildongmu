"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { TransitRoute, TransitRouteResult } from "@/lib/types";
import { useLiveNotice } from "@/hooks/useLiveNotice";
import { awaitGeolocation } from "@/lib/geolocation";
import { isInKorea } from "@/lib/coverage";
import { isOutOfCoverageBody } from "@/lib/out-of-coverage";
import { hasHangul, joinText } from "@/lib/format";
import { alternativeName } from "@/lib/transit-alternative-name";
import { alightLineText, boardExitOnBoardLine } from "@/lib/transit-exit-lines";
import { transitBoardLegNames } from "@/lib/transit-leg-english";
import { transitWalkLegMessage } from "@/lib/transit-walk-leg";
import { dataLocale, prefersEnglish } from "@/lib/data-locale";
import { TransitBilingualName } from "./TransitBilingualName";

type Status =
  | { kind: "idle" }
  | { kind: "locating" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "empty" } // 경로 없음(graceful)
  | { kind: "outOfCoverage" }
  | { kind: "done"; result: TransitRouteResult };

/**
 * 대중교통 경로 텍스트 브리핑 — 자동차 브리핑(CarRouteBriefing)과 동형.
 * 채팅 렌더 카드(MessageBubble `transit-route`) 전용 온디맨드 위젯 — 장소 상세
 * 진입점은 "여기까지 길찾기"(DirectionsView)와 중복이라 제거(2026-07-30).
 * 출발지는 현재 위치 기본. 추천경로 1개를 낭독 정본으로 표시하고 대안은
 * 펼치기. 실주행은 딥링크 위임(설계 §1).
 */
export function TransitRouteBriefing({
  dest,
}: {
  dest: { lat: number; lng: number; name: string };
}) {
  const t = useTranslations("route.transit");
  const tActions = useTranslations("actions");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // ⚠ 담기는 것은 "펼쳐진 것"이 아니라 **"기본값에서 뒤집힌 것"**이다 — 추천은
  // 기본 펼침, 대안은 기본 접힘이라 한 집합으로 둘을 다루려면 이 의미여야 하고,
  // 새 조회 때 비우면 그대로 각자의 기본 상태가 된다. 키는 인덱스가 아니라
  // `routeKey`다(순서가 바뀌면 인덱스는 다른 경로를 가리킨다).
  const [toggledRoutes, setToggledRoutes] = useState<Set<string>>(new Set());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inFlight = useRef(false);
  const reqId = useRef(0);
  const focusedRef = useRef(false);

  // 펼친 경로를 다시 감춘다(idle 복귀) — 홈 "내 주변" 패널과 동일하게 결과
  // 블록에 닫기 경로를 준다. 닫은 뒤 포커스를 트리거 버튼으로 되돌린다.
  const close = useCallback(() => {
    setStatus({ kind: "idle" });
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  async function fetchRoute(originLat: number, originLng: number) {
    const myReq = ++reqId.current;
    setStatus({ kind: "loading" });
    try {
      // `lang=en`은 ODsay `lang=1` 영문을 `*En`에 additive로 받는다(E27 — 종전 "무료 티어 국문 전용"
      // 주석은 2026-08-31 실호출로 폐기). 한국어 필드는 그대로라 ko는 종전 URL과 같다.
      const res = await fetch(
        `/api/route/transit?origin=${originLat},${originLng}&dest=${dest.lat},${dest.lng}&lanes=1&lang=${dataLocale(locale)}`,
      );
      const body = await res.json();
      if (myReq !== reqId.current) return; // stale 응답 폐기
      // 커버리지 마커는 200이라 res.ok보다 먼저 검사한다(NightClinicsNearby 정본 순서).
      if (isOutOfCoverageBody(body)) {
        setStatus({ kind: "outOfCoverage" });
        return;
      }
      if (!res.ok) {
        // 서버의 한국어 `error` 문자열은 낭독하지 않는다 — status로 자기 언어 문장을 고른다
        // (`useVoiceRecorder` 선례, A26).
        setStatus({
          kind: "error",
          message: res.status === 503 ? t("notConfigured") : t("error"),
        });
        return;
      }
      if (!body.result) {
        setStatus({ kind: "empty" });
        return;
      }
      setToggledRoutes(new Set());
      setStatus({ kind: "done", result: body.result as TransitRouteResult });
    } catch {
      if (myReq === reqId.current)
        setStatus({ kind: "error", message: t("error") });
    }
  }

  // done 진입 시 결과 헤딩으로 포커스 이동 — fetch 콜백 rAF는 React 커밋과
  // 인과관계가 없어 레이스(repo 실측) — useEffect는 커밋 이후 실행 보장.
  useEffect(() => {
    if (status.kind === "done") {
      if (!focusedRef.current) {
        focusedRef.current = true;
        headingRef.current?.focus();
      }
    } else {
      focusedRef.current = false;
    }
  }, [status.kind]);

  function requestFromCurrent() {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus({ kind: "locating" });
    // 공유 스토어에서 좌표를 얻는다 — 세션 1회 권한 획득 뒤로는 캐시 좌표를
    // 팝업 없이 재사용한다(내 주변 버튼들과 동형, navigator.geolocation 직접 호출 금지).
    void awaitGeolocation().then(async (g) => {
      if (g.status !== "ready") {
        setStatus({ kind: "error", message: t("geoError") });
        inFlight.current = false;
        return;
      }
      if (!isInKorea(g.coords.lat, g.coords.lng)) {
        setStatus({ kind: "outOfCoverage" });
        inFlight.current = false;
        return;
      }
      await fetchRoute(g.coords.lat, g.coords.lng);
      inFlight.current = false;
    });
  }

  const busy = status.kind === "locating" || status.kind === "loading";
  const liveMessage =
    status.kind === "locating"
      ? t("locating")
      : status.kind === "loading"
        ? t("loading")
        : status.kind === "error"
          ? status.message
          : status.kind === "empty"
            ? t("noRoute")
            : status.kind === "outOfCoverage"
              ? tCommon("outOfCoverage")
              : status.kind === "done"
                ? t("ready")
                : "";
  // 준비 통지는 아래 패널이 같은 말을 하므로 비우고, 조회 중·없음·실패는 이 줄에만 있어 남긴다(A94).
  const line = useLiveNotice({ text: liveMessage, stays: status.kind !== "done" });

  return (
    <div className="mt-3">
      <button
        ref={triggerRef}
        type="button"
        onClick={requestFromCurrent}
        aria-disabled={busy}
        aria-busy={busy}
        className="min-h-11 rounded-md border border-blue-700 px-4 py-2 text-sm font-medium text-blue-700 aria-disabled:opacity-50 dark:text-blue-300"
      >
        {t("button")}
      </button>

      <p aria-live="polite" role="status" className="mt-2 min-h-5 text-sm">
        {line.live}
      </p>

      {status.kind === "done" && (
        <div
          className="mt-2 rounded-md border border-gray-300 p-3"
        >
          <h3
            ref={headingRef}
            tabIndex={-1}
            className="text-base font-semibold"
          >
            {t("heading", { name: dest.name })}
          </h3>
          <button
            type="button"
            onClick={close}
            className="mt-1 min-h-11 text-sm text-blue-700 underline dark:text-blue-300"
          >
            {tActions("close")}
          </button>
          {/* 추천·대안을 한 목록으로(길찾기 뷰와 동형). 라벨·컨트롤·본문 구성이
              같고 초기 펼침 상태만 다르다 — 추천만 펼친 채로 시작한다. */}
          {[
            {
              route: status.result.recommended,
              // 1순위는 축 라벨을 갖지 않는다(annotateHighlights) — 고정 이름.
              name: t("recommended"),
              defaultExpanded: true,
            },
            ...status.result.alternatives.map((alt) => {
              // 이름 산출은 길찾기 뷰와 공유한다(두 화면의 이름이 갈리면
              // 같은 경로가 다른 이름으로 불린다)
              return {
                route: alt,
                name: alternativeName(alt, (key, values) => t(key, values)),
                defaultExpanded: false,
              };
            }),
          ].map(({ route, name, defaultExpanded }) => {
            const expanded = toggledRoutes.has(route.routeKey)
              ? !defaultExpanded
              : defaultExpanded;
            return (
              <div key={route.routeKey} className="mt-2">
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() =>
                    setToggledRoutes((prev) => {
                      const next = new Set(prev);
                      if (next.has(route.routeKey)) next.delete(route.routeKey);
                      else next.add(route.routeKey);
                      return next;
                    })
                  }
                  className="min-h-11 text-left text-sm text-blue-700 underline dark:text-blue-300"
                >
                  {joinText(
                    name,
                    t("summary", {
                      minutes: route.summary.totalMinutes,
                      fare: route.summary.fare.toLocaleString(locale),
                      transfers: route.summary.transfers,
                    }),
                    route.summary.walkMinutes > 0
                      ? t("walkSummary", { minutes: route.summary.walkMinutes })
                      : null,
                  )}
                </button>
                {expanded && (
                  <TransitRouteResult
                    route={route}
                    t={t}
                    locale={locale}
                    dest={dest.name}
                    destRoman={null}
                    includeSummary={false}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** 도보 줄 문장에서 한국어 역명 자리를 찾는 표식(`LocationBar`의 `ADDRESS_SLOT` 선례). 6로케일 문장에 `{name}`이
    정확히 한 번인 것은 `transit-walk-leg.test.ts`가 잠근다. */
const NAME_SLOT = "\u0000";

/**
 * 한국어 원천 이름의 낭독 언어 — 한글이 있는 이름만 `lang="ko"`로 감싼다(A53 후속 ⓒ). "DMC"처럼 라틴 문자뿐인
 * 원천 이름을 한국어 음성으로 읽히면 글자를 한국어 발음으로 끊어 읽는다. 탑승 줄·도착 줄이 이 함수를, 도보 줄은
 * 문장 틀을 쪼개기 전에 같은 `hasHangul` 판정을 지난다.
 */
function koName(name: string): ReactNode {
  return hasHangul(name) ? <span lang="ko">{name}</span> : name;
}

/** 경로 1개의 요약 + 구간 리스트. 고유명(노선·정류장)은 한국어면 lang="ko", en 계열 로케일에서
    서버 영문(`*En`, E27)이 **노선·정류장 둘 다** 있는 구간만 영문(역명은 `Gangnam (강남)` 병기 —
    괄호 한글은 시각 전용). 한 구간 문장 안에서 언어를 섞지 않는다(줄 단위 원자성).
    `destRoman`은 목적지 라벨의 라틴 표기(끝점 `labelRoman`, A53) — 영어 줄의 마지막 도보만 쓴다. 기본값 없음:
    모르면 null을 적는다(채팅 카드는 로마자를 모른다).
    includeSummary=false는 대안 펼침 전용 — 펼침 버튼 라벨이 이미 요약이라
    본문에서 재낭독하지 않는다(인접 중복 금지). */
export function TransitRouteResult({
  route,
  t,
  locale,
  dest,
  destRoman,
  includeSummary = true,
}: {
  route: TransitRoute;
  t: ReturnType<typeof useTranslations<"route.transit">>;
  locale: string;
  dest: string;
  destRoman: string | null;
  includeSummary?: boolean;
}) {
  let boardSeen = 0;
  const isEn = prefersEnglish(locale);
  // 출구 문구는 안내 세션과 같은 키를 쓴다(E25) — 같은 정보를 두 화면이 다른 낱말로 말하지 않는다.
  const tGuide = useTranslations("transitGuide");
  return (
    <>
      {includeSummary && (
        <p className="mt-1 text-sm">
          {t("summary", {
            minutes: route.summary.totalMinutes,
            fare: route.summary.fare.toLocaleString(locale),
            transfers: route.summary.transfers,
          })}
          {route.summary.walkMinutes > 0 && (
            <> {t("walkSummary", { minutes: route.summary.walkMinutes })}</>
          )}
        </p>
      )}
      <ol className="mt-2 list-decimal pl-6 text-sm leading-relaxed">
        {route.legs.map((leg, i) => {
          if (leg.mode === "walk") {
            // 영어 자격·이름 선택·키는 WebMCP 도구 출력과 같은 함수다(줄 단위 영어 자격, A52 목적지 라틴 표기).
            // 문장 틀 `{name}`이 문자열 자리라 괄호 병기는 없다.
            const { key, values, english } = transitWalkLegMessage(route.legs, i, {
              english: isEn,
              destinationLabel: dest,
              destinationRoman: destRoman,
            });
            if (!isEn || english || !values.name || !hasHangul(values.name)) return <li key={i}>{t(key, values)}</li>;
            // 영문 행선지가 없는 줄: 문장 틀은 UI 언어, 역명은 한국어 원문(앱과 같은 문장). 아래 탑승 줄과 같이
            // 그 이름에만 lang="ko"를 달아 한국어 음성으로 읽힌다(A53 ②).
            const [before, after = ""] = t(key, { ...values, name: NAME_SLOT }).split(NAME_SLOT);
            return (
              <li key={i}>
                {before}
                <span lang="ko">{values.name}</span>
                {after}
              </li>
            );
          }
          // 고유명(노선·정류장)은 <line>/<from> 태그 핸들러로 lang="ko" 주입
          const messageKey = boardSeen++ === 0 ? "legBoard" : "legTransfer";
          // 구간 문장의 영문은 노선·승차·하차 정류장이 **다** 있을 때만(줄 단위 원자성, Kit `transitLegUsesEnglish`와
          // 같은 술어, WebMCP 투영과 같은 함수) — 하나만 영문이면 한 문장(또는 아래 빠른하차 줄) 안에 두 언어가 선다.
          const names = transitBoardLegNames(leg, isEn);
          const legEn = names.english;
          // 하차 줄은 빠른하차 뒤에 출구가 결론으로 붙는다. 빠른하차가 없던 역은 종전에 줄 자체가
          // 없었으므로 하차역 이름으로 줄이 새로 선다(E25).
          const alightLine = alightLineText(
            t,
            tGuide,
            names.to ?? "",
            leg.quickExit,
            leg.exit?.alight,
          );
          // 직전이 도보가 아닐 때만(버스에서 바로 갈아타거나 역에서 출발) 이 줄이 승차 출구를 싣는다.
          const boardExitTail = boardExitOnBoardLine(route.legs, i);
          return (
            <li key={i}>
              {t.rich(messageKey, {
                // 버스 번호는 그대로면 "370"이라 무엇인지 알 수 없다(지하철은
                // "수도권 5호선"이라 수단이 드러난다). ⚠ 이 자리는 번역문이라
                // lang="ko"를 씌우지 않는다 — en "bus 370"의 "bus"까지 한국어
                // 음성으로 낭독된다. 감싸도 되는 건 ODsay 원문뿐이다.
                line: (chunks) =>
                  leg.mode === "bus" && names.line ? (
                    t("busNo", { route: names.line })
                  ) : legEn ? (
                    names.line
                  ) : names.line ? (
                    koName(names.line)
                  ) : (
                    <span lang="ko">{chunks}</span>
                  ),
                from: (chunks) =>
                  legEn ? (
                    names.from ? <TransitBilingualName en={names.from} ko={leg.fromName} /> : chunks
                  ) : names.from ? (
                    koName(names.from)
                  ) : (
                    <span lang="ko">{chunks}</span>
                  ),
                count: leg.stationCount ?? 0,
              })}
              {/* 배차간격은 같은 li 텍스트에 쉼표로 이어붙인다(한 줄=한 객체) */}
              {leg.intervalMinutes != null && (
                <>, {t("legInterval", { minutes: leg.intervalMinutes })}</>
              )}
              {/* 승차 출구 폴백(E25) — 앞 도보 줄이 없을 때만 여기 온다. 같은 줄에 쉼표로 잇는다 */}
              {boardExitTail && <>, {t("legBoardExit", { exit: boardExitTail })}</>}
              {/* 운행 밖만 표기한다. 정상·정보없음까지 표기하면 매 항목에 노이즈가
                  붙는다(조건부 실패 표기 원칙). 같은 li에 쉼표로 이어 한 줄=한 객체 유지 */}
              {leg.serviceStatus === "outside" &&
                leg.firstServiceTime &&
                leg.lastServiceTime && (
                  <>
                    ,{" "}
                    {t("legServiceOutside", {
                      first: leg.firstServiceTime,
                      last: leg.lastServiceTime,
                    })}
                  </>
                )}
              {/* 하차 줄(빠른하차 + 하차 출구)은 별도 문장이라 같은 줄에 쉼표로 잇지 않고 다음
                  블록으로 둔다(한 줄=한 객체는 "한 줄을 쪼개지 말라"이지 "여러 문장을 합치라"가
                  아니다). 둘 다 없으면 이 자리가 통째로 비고 문구도 없다(3-state) */}
              {alightLine && <p className="mt-0.5">{alightLine}</p>}
            </li>
          );
        })}
      </ol>
      {/* 마지막 구간이 도보면 그 문장이 이미 목적지 도착을 말한다. 뒤에 하차역
          이름으로 "도착"을 덧붙이면 순서가 거꾸로다(도보는 하차역에서 목적지로 간다) */}
      {route.legs[route.legs.length - 1]?.mode !== "walk" && (
        <p className="mt-1 text-sm">
          {t.rich("arrive", {
            name: () =>
              isEn && route.summary.arriveNameEn ? (
                <TransitBilingualName en={route.summary.arriveNameEn} ko={route.summary.arriveName} />
              ) : (
                koName(route.summary.arriveName ?? dest)
              ),
          })}
        </p>
      )}
    </>
  );
}
