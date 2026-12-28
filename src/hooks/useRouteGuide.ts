"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  BASE_DEAD_BAND_M,
  beaconStep,
  INITIAL_BEACON_STATE,
  rebaseBeaconState,
  type AnnounceKind,
  type BeaconAnnounce,
  type BeaconState,
} from "@/lib/beacon";
import {
  INITIAL_MOTION_STATE,
  MAX_CAR_SPEED_MPS,
  MAX_WALK_SPEED_MPS,
  motionStep,
  type MotionJudgeState,
  type MotionState,
} from "@/lib/guide-motion";
import {
  CAR_CLOSER_INTERVAL_S,
  INITIAL_TONE_LAYER_STATE,
  toneLayerStep,
  WALK_CLOSER_INTERVAL_S,
  type ToneLayerInput,
  type ToneLayerState,
} from "@/lib/guide-tone-layer";
import {
  buildGuideRoute,
  guideNextTarget,
  CAR_TUNING,
  guideStep,
  initialGuideState,
  spokenRemainingMeters,
  unitAt,
  turnApproachMeters,
  WALK_TUNING,
  rerouteHeadClock,
  type GuideEvent,
  type GuideFix,
  type GuideRoute,
  type GuideState,
  type GuideTuning,
  type OffRouteGuidance,
  type OffRouteSide,
} from "@/lib/route-guide";
import { carArrivalStep } from "@/lib/car-arrival";
import { clockHour } from "@/lib/clock-direction";
import type { CarLandmark } from "@/lib/route-geometry";
import { buildCarGuide, carSpokenLandmark, roadNameAt, type CarRoadSpan } from "@/lib/car-route-guide";
import {
  buildDisplayUnits,
  guideLiveRows,
  liveStepsFrom,
  stepTextSaysDirection,
  type DisplayUnit,
  type LiveRowsOutput,
  type LiveRowsState,
} from "@/lib/guide-live-rows";
import { type GuideAction, type WalkAction } from "@/lib/walk-action";
import { endpointName } from "@/lib/bilingual-name";
import { dataLocale, prefersEnglish } from "@/lib/data-locale";
import { formatDistance, joinText } from "@/lib/format";
import { haversineMeters } from "@/lib/geo";
import {
  APPROACH_CROSSING_TIMEOUT_S,
  ARRIVE_M,
  FINAL_INTERVAL_S,
  approachCrossingQueryPoint,
  approachCrossingVerdict,
  relativeDirection,
  OFF_ROUTE_ARRIVAL_HOLD_S,
  offRouteArrivalQualifies,
  walkFinalApproachArrived,
  type ApproachCrossingInfra,
  type ApproachCrossingVerdict,
  type FinalApproachGeometry,
} from "@/lib/final-approach";
import { UNCERTAIN_ACCURACY_M } from "@/lib/route-guide";
import { awaitRealFix } from "@/lib/effective-location";
import { claimGuideSession, releaseGuideSession } from "@/lib/guide-session-store";
import { isOutOfCoverageBody } from "@/lib/out-of-coverage";
import type { CarJam, CarRouteBriefing, Coord, WalkRouteBriefing } from "@/lib/types";
import { newJamsAhead, type KnownJam } from "@/lib/car-traffic-ahead";
import { carNewJamLine } from "@/lib/car-traffic-text";
import { walkRouteUrl } from "@/lib/walk-route-url";
import {
  isRerouteProposalFresh,
  mayFetchReroute,
  rerouteStillStep,
  routeStartCompass,
  routeStartGapMeters,
  routeStartsNearby,
} from "@/lib/reroute-proposal-gate";
import { directionParticle } from "@/lib/korean-particle";
import {
  SPEECH_DEFER_MAX_S,
  speechDeferStep,
} from "@/lib/guide-speech-gate";
import { useBeaconSound, type GuideSound } from "./useBeaconSound";
import { useScreenWakeLock } from "./useScreenWakeLock";

/** 추적 상태(구 useDistanceBeacon 계약 승계 — 그 훅은 이 훅으로 대체돼 제거됐다). */
export type BeaconStatus = "idle" | "tracking" | "denied" | "unsupported";

/**
 * 실시간 길 안내 오케스트레이터(스펙 2026-08-03 §9의 웹 판, iOS `BeaconModel` 대응).
 *
 * 판정은 전부 순수 리듀서가 한다 — 간략 안내는 `beaconStep`(직선거리·추세), 상세
 * 안내는 `guideStep`(경로 투영). 이 훅은 I/O·수명만 소유한다: watchPosition 생명주기,
 * 경로 fetch, 이벤트→문장 조립(i18n), 톤·Wake Lock 라우팅, 세션 폐기.
 *
 * 두 모드가 한 watch를 공유하는 것이 핵심이다. 모드마다 watch를 따로 두면 인계·전환
 * 순간에 두 추적이 겹치거나 끊긴다 — fix는 한 줄기로 받고 그 fix를 어느 리듀서에
 * 태울지만 모드가 정한다.
 *
 * 시간은 `performance.now()` 단조 시각(초)만 쓴다. 리듀서의 역순 fix 폐기·타이머
 * 정지 계약이 단조 시각 위에서만 성립하므로 벽시계(Date.now)를 섞지 않는다.
 */

/** 기존 비콘과 동일한 watch 옵션 — 정밀 우선·캐시 무시(추적은 최신 fix가 정본). */
const WATCH_OPTS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 15_000,
  maximumAge: 0,
};
/**
 * fix 부재를 신뢰 불가 톤으로 알리기 시작하는 경과(초). iOS `noFixSeconds`와 동조.
 * ⚠ **타이머 구동**이라야 한다 — 권한 철회·서비스 중단이면 fix 콜백 자체가 오지
 * 않아, 톤을 fix 처리에만 걸면 마지막 정상 톤 이후 영구 침묵이 된다.
 */
const NO_FIX_S = 8;
/**
 * 상세 모드 추세 축 데드밴드(m). iOS `BeaconModel.detailDeadBand` 미러.
 *
 * 간략 비콘의 `BASE_DEAD_BAND_M`(15)과 값을 나눈 이유는 축이 다르기 때문이다. 간략은
 * 직선거리라 GPS 지터가 그대로 실리지만, 상세의 잔여 거리는 구속 창 투영 + 단조 전진을
 * 거치고 `phase` 게이트·`jumped`가 이탈·튐 fix를 앞서 버린다(실보행 로그 5세션 6,047
 * 스텝에서 진행 거리 역행 0건). 즉 이 축에서 데드밴드는 지터 방어가 아니라 빈도 노브다.
 * 15(중위 17.5초)→10(11.5초)을 거쳐 위원장 실보행 판정(2026-08-12)으로 6 — 10m 간격도
 * 성기게 느껴져 "6m 간격" 직접 지정. 자동차는 주행 속도(5.4km/h 이상)에서
 * `closerIntervalSeconds` 10초가 병목이라 영향이 없고, 그 아래 정체·신호 대기에서만
 * 도보와 같은 기제로 잦아진다. 정체 중 진행 신호가 잦은 것은 해롭지 않아 수단을
 * 가르지 않는다. ⚠ 감쇠 하한(5)보다 커야 감쇠가 산다(드리프트 테스트가 강제).
 */
const DETAIL_DEAD_BAND_M = 6;
/**
 * 상세 모드 데드밴드 감쇠의 하한(m). 경로 투영은 정확도와 무관하게 몇 미터씩 흔들리므로,
 * 이보다 작은 잔여 거리 변화는 이동이 아니라 투영 지터로 본다(iOS `detailDeadBandFloor` 미러).
 */
const DETAIL_DEAD_BAND_FLOOR_M = 5;
/** 워치독 점검 주기(ms). 임계(8초)보다 촘촘해야 지연이 작다. */
const WATCHDOG_INTERVAL_MS = 2000;
/**
 * 같은 문장을 다시 통지할 때 live region을 비웠다 채우는 간격. 텍스트가 같으면 DOM이
 * 바뀌지 않아 스크린 리더가 침묵하므로("현재 안내 반복"이 아무 일도 안 하는 것처럼
 * 보인다) 빈 문자열을 한 번 거친다. 너무 짧으면 접근성 트리가 두 변경을 한 배치로
 * 합쳐 낭독 0회가 된다(통상 권고 100~150ms 하단 — 실기기 VO 확인 항목).
 * ⚠ ZWSP·공백 덧붙이기 우회 금지: iOS에서 문자로 낭독됨 실측.
 */
const REANNOUNCE_DELAY_MS = 120;
/**
 * 지연 발화 예약이 이보다 늦게 깨어나면 폐기한다(초). 백그라운드 탭 throttling으로
 * setTimeout이 수 초 뒤에 깨면 이미 지난 모퉁이의 "왼쪽으로 도세요"가 된다
 * (spec 2026-08-14 §6, 리뷰 MAJOR 6 — 웹에는 iOS의 전경 가드·missedAnnouncement
 * 상환이 없고 mountedRef는 참인 채라 이 대조가 유일한 방어선이다).
 */
const DEFER_LATE_DISCARD_S = 1;
/** 이 나이(초)를 넘긴 fix로는 직선거리를 단정하지 않는다(3-state — 거짓 정밀 금지). */
const PROGRESS_FIX_MAX_AGE_S = 15;

export type GuideMode = "brief" | "detail";

/**
 * 경로 조회 실패 사유(E16 축2, spec 부록 §A2). **사용자가 취할 행동이 갈리는 만큼만** 가른다.
 *
 * ⚠ 모드 이름을 지운 대가로 이 사유 문장이 유일한 단서가 됐다 — 종전에는 모든 실패가 `null`
 * 하나로 접혀 소비자가 두 문장만 냈고, 그 "그 외"에 재시도로 풀리는 것과 아닌 것이 섞여 있었다.
 *
 * ⚠ **`{ ok }` 태그를 둔다**(설계 리뷰 #8): 종전 `null` 검사 호출부가 실패 객체를 성공으로
 * 읽는 것을 타입이 막는다.
 */
export type GuideRouteFailure =
  /** 위치를 얻지 못했다 — **직선거리조차 불가**한 유일한 상태. */
  | "noLocation"
  /** 상류 일시 장애(5xx·408·429·네트워크·파싱) — 다시 시작하면 풀릴 수 있다. */
  | "retryable"
  /** 경로가 없거나 안내를 만들 수 없다(경로 부재·기하 실패·수단 조건·요청 오류) — 재시도해도 같다. */
  | "unavailable"
  /** 서비스 제공 지역 밖 — repo 전역 커버리지 계층의 문구를 그대로 쓴다. */
  | "outOfCoverage";

/**
 * HTTP 상태 → 실패 사유(설계 리뷰 #3). ⚠ **모든 비-200을 재시도 가능으로 접지 않는다** —
 * 400(요청 오류)·404(키 없음)는 다시 시작해도 같은 실패라, 재시도 가능으로 위장하면
 * 사용자가 효과 없는 재시작을 반복하고 배포 결함이 강등 뒤에 숨는다.
 */
/**
 * 최종 접근 신호 횡단보도 조회(E95 ⑤, spec 2026-12-05 §2.1). 실패·상한 초과·비정상 응답은 전부 `failed`다 —
 * 「없음」(`none`)·「모름」(`unknown`)과 가른다(3-state). 상한은 iOS와 같은 `APPROACH_CROSSING_TIMEOUT_S`.
 */
async function fetchApproachCrossing(
  end: Coord,
  dest: Coord,
  ctrl: AbortController,
): Promise<ApproachCrossingVerdict | "failed"> {
  const timer = setTimeout(() => ctrl.abort(), APPROACH_CROSSING_TIMEOUT_S * 1000);
  try {
    const q = approachCrossingQueryPoint(end, dest);
    const res = await fetch(`/api/walk/nearby?lat=${q.lat}&lng=${q.lng}&coords=1`, { signal: ctrl.signal });
    if (!res.ok) return "failed";
    const body = (await res.json()) as { walk?: Partial<ApproachCrossingInfra> };
    if (!body.walk?.audioSignals || !body.walk.osm) return "failed";
    return approachCrossingVerdict(body.walk as ApproachCrossingInfra, end, dest);
  } catch {
    return "failed";
  } finally {
    clearTimeout(timer);
  }
}

function failureOfStatus(status: number): GuideRouteFailure {
  return status >= 500 || status === 408 || status === 429 ? "retryable" : "unavailable";
}

/**
 * 안내 수단(B1 스펙 §4.1). kind 하나가 리듀서 튜닝·경로 소스·낭독 문구를 봉인
 * 구성으로 원자 결정한다 — "car인데 walk 프로파일" 같은 의미 불일치 세션이
 * 성립하지 않는다. 세션 도중 kind 변경은 지원하지 않는다(첫 렌더 값 고정).
 */
export type GuideKind = "walk" | "car";

const GUIDE_TUNINGS: Record<GuideKind, GuideTuning> = {
  walk: WALK_TUNING,
  car: CAR_TUNING,
};

/** car ETA 재조회(§4.6, E80 위원장 판정 2026-11-07 ②): 6분 주기, 시작 조회 포함 세션 캡 10회. iOS `BeaconModel` 동조. */
const CAR_ETA_INTERVAL_MS = 360_000;
const CAR_ETA_CALL_CAP = 10;
/** ETA를 "오래됨"으로 판정하는 경과(초) — 주기 + 여유(1분). */
const CAR_ETA_STALE_S = 420;

type GuideT = ReturnType<typeof useTranslations<"guide">>;
type BeaconT = ReturnType<typeof useTranslations<"beacon">>;

export interface RouteGuideDest {
  lat: number;
  lng: number;
  name: string;
  /** 라틴 표기(끝점 `labelRoman`). 모르면 null. ⚠ 기본값 없음 — 빠뜨리면 영어 안내가 한글 이름을 읽는다(E94). */
  roman: string | null;
}

/** 4분할 방향 → i18n 키. 부등호 소유권은 `relativeDirection`이 갖는다(웹↔Kit 미러). */
/**
 * 이동 방향 어휘("왼쪽으로"). 맨몸 어휘(i18n `dirLeft` 등, iOS `directionWord`)와
 * 따로 두는 이유는 한국어 `으로`/`로`가 받침으로 갈리기 때문이다 — 다만 이 넷은
 * **우리 고정 어휘**라 런타임 판정 없이 i18n에 박는다(임의 고유명사인 도로명과 다른
 * 축이다). 웹에는 맨몸 매핑 상수가 없다: 실시간 방향이 나오지 않아(courseAccuracy
 * 부재) 맨몸 어휘를 쓰는 "근처" 분기에 도달하지 않기 때문이다.
 */
const DIRECTION_TO_KEY = {
  ahead: "dirAheadTo",
  left: "dirLeftTo",
  right: "dirRightTo",
  behind: "dirBehindTo",
} as const;

/** 확신도 3단(스펙 §5.4): ≤10m 원문 / ≤20m "약 N" / >20m "N쯤". 잔여 200m 이상은 원문. */
function confidenceDistance(meters: number, accuracy: number, t: GuideT): string {
  const base = formatDistance(meters);
  if (meters >= 200 || accuracy <= 10) return base;
  if (accuracy <= 20) return t("approx", { distance: base });
  return t("rough", { distance: base });
}

/**
 * 유닛(단일 스텝 또는 통독 묶음) 전문. 단일이면 API 문장을 **그대로** 싣는다 —
 * 클라이언트 재조합 금지(스펙 §3). ⚠ 이 `description`은 provider 원문이 아니라
 * 서버 `rewriteWalkGuidance`가 만든 완성 문장이다(2026-08-07): 거리·도로명이 이미
 * 문장 안에 있으므로 여기서 거리를 덧붙이면 중복 낭독이 된다.
 */
function unitText(route: GuideRoute, indices: number[], t: GuideT): string {
  const descs = indices
    .map((i) => route.steps[i]?.description)
    .filter((d): d is string => Boolean(d));
  if (descs.length <= 1) return descs[0] ?? "";
  // 서두 "다음 안내."는 여러 문장이 이어진다는 신호로 유지, 개수는 행동을 바꾸지
  // 않는 잉여라 제거(위원장 실보행 판정 2026-08-10).
  return t("bundle", { steps: descs.join(". ") });
}

/**
 * 구간 안에서 다시 읽는 유닛 문장(E62 — 되읽기). 첫 index는 이미 들어선 스텝이라 방향 구절을 뗀 문장(`body`)이 있으면
 * 그것을 읽는다 — "왼쪽으로 도세요"를 이미 돈 뒤에 다시 지시하지 않는다(문안 확정본). 뒤 스텝들은 아직 앞이라 원문.
 * iOS `GuideText.rereadUnit` 미러.
 */
export function rereadUnitText(
  route: GuideRoute,
  indices: number[],
  liveSteps: readonly { body?: string }[],
  t: GuideT,
): string {
  const descs = indices
    .map((i, pos) => (pos === 0 ? (liveSteps[i]?.body ?? route.steps[i]?.description) : route.steps[i]?.description))
    .filter((d): d is string => Boolean(d));
  if (descs.length <= 1) return descs[0] ?? "";
  return t("bundle", { steps: descs.join(". ") });
}

/**
 * 도보 임박 명령에 횡단 방향을 싣는다(E62 문안 나 "바로 앞" — 임박 문장만 "돌아 …" 한 문장 예외). 12 = 진행 방향
 * 그대로, 6 = 뒤로, 그 밖은 시계 방향, 부재(방향 모름)는 종전 문장. iOS `GuideText.imminentText(_:crossingClock:)` 미러.
 */
export function walkImminentLine(action: string, crossingClock: number | undefined, t: GuideT): string {
  if (action !== "crosswalk" || crossingClock === undefined) return t(`imminent.${action}`);
  if (crossingClock === 12) return t("imminent.crosswalkAhead");
  if (crossingClock === 6) return t("imminent.crosswalkBack");
  return t("imminent.crosswalkClock", { direction: t("clockDirection", { hour: crossingClock }) });
}

/** 벗어난 쪽만(J3·보류 중 상태 행). 쪽을 모르면(수직 3m 미만) 종전 문장. iOS `GuideText.offRouteSide` 미러. */
export function offRouteSideText(side: OffRouteSide | null, t: GuideT): string {
  return side === "right" ? t("offRouteRight") : side === "left" ? t("offRouteLeft") : t("offRoute");
}

/**
 * 이탈 문장(E63 문안 다·마 + 위원장 판정 J2·J3): 벗어난 쪽(낱말) + 돌아갈 쪽(시계). 보류(`hold`)는 빈 문자열(무발화 — 이미
 * 경로 쪽으로 걷는 사람에게 말하지 않는다). 자동차는 "경로는 N시 방향입니다"·"경로는 뒤쪽입니다". iOS `GuideText.offRoute` 미러.
 */
export function offRouteText(
  ev: { guidance: OffRouteGuidance; side: OffRouteSide | null; returnRelDeg: number | null },
  car: boolean,
  t: GuideT,
): string {
  if (ev.guidance === "hold") return "";
  if (ev.guidance === "sideOnly") return offRouteSideText(ev.side, t);
  const behind = car ? t("carOffRouteBehind") : t("offRouteTurnBack");
  if (ev.guidance === "opposite") return t("offRouteWith", { side: t("offRouteOpposite"), action: behind });
  if (ev.side === null || ev.returnRelDeg === null) return offRouteSideText(ev.side, t);
  const clock = clockHour(ev.returnRelDeg);
  const direction = t("clockDirection", { hour: clock });
  const action = clock === 6 ? behind : car ? t("carOffRouteClock", { direction }) : t("offRouteReturnClock", { direction });
  return t("offRouteWith", { side: offRouteSideText(ev.side, t), action });
}

/**
 * 새 경로 첫 유닛에 진행 방위 기준 방향 머리말을 단다(E63 spec §3.7). 12 = "진행 방향 그대로"(위원장 판정 J1), 6 = "뒤로
 * 도세요. 그 후", 그 밖 = "N시 방향으로 도세요. 그 후". 머리말이 있으면 첫 스텝의 경로 기준 방향 조각은 뺀다(`body`, 방향을
 * 두 번 말하지 않는다). `headClock` null이면 머리말 없음. 조각 없는 첫 스텝 문장이 스스로 회전을 말하면 머리말을 붙이지
 * 않는다(A58 — 방향은 하나만). iOS `GuideText.autoReroute`·안드로이드 `GuideText.autoReroute` 미러.
 */
export function headedUnitText(
  route: GuideRoute,
  indices: number[],
  liveSteps: readonly { body?: string }[],
  headClock: number | null,
  t: GuideT,
): string {
  const lead = indices[0] === undefined ? undefined : route.steps[indices[0]];
  if (headClock === null || lead === undefined || stepTextSaysDirection(lead.action, liveSteps[lead.index]?.body !== undefined)) {
    return unitText(route, indices, t);
  }
  const descs = indices
    .map((i, pos) => (pos === 0 ? (liveSteps[i]?.body ?? route.steps[i]?.description) : route.steps[i]?.description))
    .filter((d): d is string => Boolean(d));
  const first = descs[0];
  if (first === undefined) return "";
  const headed =
    headClock === 12
      ? t("rerouteHeadStraight", { first })
      : headClock === 6
        ? t("rerouteHeadBack", { first })
        : t("rerouteHeadClock", { direction: t("clockDirection", { hour: headClock }), first });
  if (descs.length <= 1) return headed;
  return t("bundle", { steps: [headed, ...descs.slice(1)].join(". ") });
}

/**
 * 다음 안내 통지문 — 그 자리에 들어오는 값의 **타입에 맞는 틀**을 고른다
 * (위원장 실사용 피드백 2026-08-07).
 *
 * 다음 스텝이 있으면 값은 완결 서술문이고("수서역에서 …밤고개로를 따라 300m
 * 이동"), 마지막 스텝이면 목적지 이름(명사)이다. 종전에는 둘을 한 틀
 * "{step}까지 {distance}"에 넣어, 명사에는 맞고 서술문에는 어긋났다 —
 * "…300m 이동까지 약 129m"처럼 두 거리가 역할 표지 없이 인접해 어느 쪽이 남은
 * 거리인지 낭독으로 구분되지 않았고, "…까지"로 끝나는 도보 원문에는 조사가
 * 겹쳤다. 서술문에는 잔여 거리를 앞에 두고 "앞"으로 역할을 표시한다(내비게이션
 * 관용구 "300m 앞 좌회전"과 같은 어순 — 운전 중 필요한 순서는 "얼마 뒤에 →
 * 무엇을"이다). 스텝 원문은 어느 틀에서도 재조합하지 않는다.
 */
export function nextLine(
  route: GuideRoute,
  stepIndex: number,
  destName: string,
  distance: string,
  t: GuideT,
): string {
  const step = route.steps[stepIndex + 1]?.description;
  return step
    ? t("next", { distance, step })
    : t("nextDestination", { dest: destName, distance });
}

/**
 * walk 주기 통지 단문(위원장 실보행 피드백 2026-08-12, iOS `GuideText.periodicWalk`
 * 미러). 직진 구간 반복은 "{target}까지 {distance} 직진하세요"만 — 다음 스텝 전문을
 * 실은 종전 틀(`nextLine`)은 한 문장에 행동 세 개(현재 이동·회전·다음 이동)가 실려
 * 과잉이었고, 조망은 30m 선행 전문 1회가 담당한다. target은 서버 live 조각(재파싱
 * 금지, 부재는 이름 생략). 마지막 스텝은 목적지 틀 유지(값이 명사라 종전에도
 * 단문이었다). car는 `carPeriodicLine`(다음 행동 명령 단문, K2 §6.3).
 */
/**
 * car 주기 통지 단문(K2 §6.3·E61, iOS `GuideText.periodicCar` 미러): 다음 스텝에 서버 투영
 * 행동이 있으면 "{distance} 직진하다가 [{지점}에서 ]{command}"(명령 단어, 방면은 싣지 않는다),
 * 없으면(터널·톨게이트·직진 갈래) 종전 전문 틀 `nextLine`, 마지막 스텝은 목적지 틀.
 * `english`(기본값 없음): 비-ko 화면이면 한글 지점명을 뺀다(`carSpokenLandmark`).
 */
export function carPeriodicLine(
  route: GuideRoute,
  stepIndex: number,
  destName: string,
  distance: string,
  t: GuideT,
  english: boolean,
): string {
  const next = route.steps[stepIndex + 1];
  if (!next) return t("nextDestination", { dest: destName, distance });
  if (next.action) {
    const command = t(`carCommand.${next.action}`);
    const at = carSpokenLandmark(next.carLandmark, english)?.at;
    return at ? t("carPeriodicAt", { distance, at, command }) : t("carPeriodic", { distance, command });
  }
  return nextLine(route, stepIndex, destName, distance, t);
}

/**
 * car 임박 문장(K2 §6.3·E61, iOS `GuideText.carImminentText` 미러): "잠시 후 [{지점}에서 ]
 * [{방면} 방면으로 ]{행동구}". 없는 조각은 빼고 둘 다 없으면 종전 "잠시 후 우회전하세요".
 */
export function carImminentLine(
  action: GuideAction,
  landmark: CarLandmark | undefined,
  t: GuideT,
  english: boolean,
): string {
  const lm = carSpokenLandmark(landmark, english);
  if (!lm) return t(`carImminent.${action}`);
  const phrase = t(`carLiveAction.${action}`);
  if (lm.at && lm.toward) return t("carImminentAtToward", { at: lm.at, toward: lm.toward, action: phrase });
  if (lm.at) return t("carImminentAt", { at: lm.at, action: phrase });
  return t("carImminentToward", { toward: lm.toward!, action: phrase });
}

export function walkPeriodicLine(
  route: GuideRoute,
  stepIndex: number,
  destName: string,
  distance: string,
  target: string | undefined,
  t: GuideT,
): string {
  // 횡단 스텝(병합 횡단보도는 40m를 넘어 following으로 온다)에 "직진하세요"는
  // 오지시다 — 정본 문장(…건너세요 / Cross the crosswalk…)을 재낭독한다(리뷰 검출 2026-08-12).
  // ⚠ 판정은 **서버 투영 행동**만 본다(E16 축3). 종전엔 `walkStepAction` + `"건너"` 부분
  // 문자열이라 en 문장에서 둘 다 실패해 **횡단 중에 "Walk straight"가 나갔다**(리뷰 검출).
  // ⚠ 여기서는 오탐이 미탐보다 싸다 — 오탐은 provider 문장을 한 번 더 읽는 것뿐이고,
  // 미탐은 건너는 중에 직진을 지시한다. 표시 유닛 묶음(`isCrossingStep`)은 행동 + 서버 횡단 구간
  // 플래그(`crossing`, A26)로 더 좁게 판정한다 — 그쪽은 지명 "횡단보도" 이동 스텝을 횡단 유닛으로
  // 세우면 안 되기 때문이고, 여기서는 그 오탐이 싸다.
  const step = route.steps[stepIndex];
  const cur = step?.description ?? "";
  if (step?.action === "crosswalk" || step?.action === "underpass") return cur;
  if (!route.steps[stepIndex + 1]) {
    return t("nextDestination", { dest: destName, distance });
  }
  return target
    ? t("periodicStraight", { target, distance })
    : t("periodicStraightNoName", { distance });
}

/**
 * 진행 상황 서두(서수 + 잔여) — 조망의 뼈대(위원장 실보행 판정 2026-08-10).
 * 종전 응답은 뒷부분이 주기 통지와 문자 그대로 동일해 버튼 고유 정보가 0이었다.
 * 서수 위치("안내 12개 중 5번째")가 핵심 신규 정보이고, 잔여 시간은 근거가 있을
 * 때만 병기한다(3-state — 날조 금지).
 */
export function progressFrameLine(
  route: GuideRoute,
  stepIndex: number,
  total: string,
  etaMinutes: number | null,
  t: GuideT,
): string {
  const ordinal = t("progressOrdinal", {
    count: route.steps.length,
    n: stepIndex + 1,
  });
  const remaining = joinText(
    t("remainingDistance", { distance: total }),
    etaMinutes !== null && t("remainingTime", { minutes: etaMinutes }),
  );
  return `${ordinal}. ${remaining}`;
}

/**
 * 진행 상황 조망문(following) — 서두 + 현재 스텝 전문 + 다음 스텝 전문.
 * 현재 스텝 재확인은 실행 안내를 소음으로 놓쳤을 때의 복구 수단이다. 마지막
 * 스텝이면 다음 파트는 목적지 틀(nextDestination, distance = 구간 잔여).
 */
export function progressOverviewLine(
  route: GuideRoute,
  stepIndex: number,
  destName: string,
  total: string,
  segment: string,
  etaMinutes: number | null,
  t: GuideT,
  /** 현재 스텝의 방향 구절을 뗀 문장(E62 `parts.body`) — 이미 들어선 스텝이라 돈 회전을 다시 지시하지 않는다. */
  currentBody?: string,
): string {
  const frame = progressFrameLine(route, stepIndex, total, etaMinutes, t);
  const cur = currentBody ?? route.steps[stepIndex]?.description;
  const next = route.steps[stepIndex + 1]?.description;
  const parts = [
    frame,
    cur ? t("progressCurrent", { step: cur }) : null,
    next
      ? t("progressNext", { step: next })
      : t("nextDestination", { dest: destName, distance: segment }),
  ];
  return parts.filter((p): p is string => Boolean(p)).join(". ");
}

/** 간략 안내 통지문(기존 비콘 문구 계약 그대로). 발화할 것이 없으면 빈 문자열. */
function briefText(announce: BeaconAnnounce, t: BeaconT): string {
  if (announce.kind === "weak") return t("weak");
  if (!announce.speak) return "";
  // ⚠ nearby의 수치는 거리가 아니라 오차 반경이라 formatDistance를 태우지 않는다.
  if (announce.kind === "nearby") {
    return t("nearby", { meters: Math.round(announce.accuracy) });
  }
  const distance = formatDistance(announce.distance);
  if (announce.kind === "first") return t("first", { distance });
  if (announce.kind === "closer") return t("closer", { distance });
  if (announce.kind === "farther") return t("farther", { distance });
  return "";
}

/** 마지막 안내 저장 대상은 실행 안내뿐(스펙 §4.2) — 상태·오류·속도 통지는 제외. */
function isGuidanceEvent(kind: GuideEvent["kind"]): boolean {
  // ⚠ `imminent`는 제외한다. 이 값은 신호 불량 구간에서 "마지막으로 들은 안내"로
  //    되읽히는데(`progressUncertain`), 그 자리에 "잠시 후 왼쪽으로 도세요"가 남으면
  //    무엇을 향한 회전이었는지가 사라진다 — 전문이 남아 있어야 쓸모가 있다.
  return (
    kind === "announceSteps" ||
    kind === "farNotice" ||
    kind === "bundleReread" ||
    kind === "periodic"
  );
}

/**
 * 하단 2행 문자열 + 횡단 중 남은 거리 행(E62). `crossing`이 있으면 남은 거리 행이 그 문장을 보인다
 * ("횡단보도 끝까지 약 30m" — 말 없이 화면에만, 10m 단위라 그때만 바뀐다).
 */
export interface LiveRowsText {
  top: string | null;
  next: string | null;
  crossing: string | null;
}

/**
 * 남은 거리 행의 목표(N4 spec 2026-09-24 §2.5). `route`=경유지 없는 세션(종전 "남은 거리" 행),
 * 경유지 세션은 도착 전 `waypoint`, 도착 뒤 `destination`. 라벨은 경로에 결박된 경유지 이름·목적지 이름.
 */
export type GuideProgressTarget =
  | { kind: "route" }
  | { kind: "waypoint"; label: string }
  | { kind: "destination"; label: string };

/** 상세 모드 상시 표시용 경로 기준 진행 상황(위원장 실측 판정 2026-08-03 묶음 A). */
export interface GuideProgress {
  /** 목표까지의 경로 기준 잔여 거리(m) — 직선거리가 아니다. */
  remainingMeters: number;
  /** 경로 총 소요시간을 목표 잔여 비례로 축소한 추정(초). 근거 없으면 null(날조 금지). */
  etaSeconds: number | null;
  /** 이 행이 말하는 목표(N4 2026-09-24). */
  target: GuideProgressTarget;
}

/**
 * 도보 안내의 경유지(N4 spec 2026-09-24 §5.1). 조회 직전에 읽으며(봉인하지 않는다) 세션 안에서 도착을
 * 확정하면 이후 재조회는 출발→도착으로 간다(iOS `waypoint = nil` 동형). 자동차 조회에는 싣지 않는다.
 */
export interface RouteGuideVia {
  lat: number;
  lng: number;
  label: string;
  /** 라틴 표기(끝점 `labelRoman`). 모르면 null. ⚠ 기본값 없음 — 빠뜨리면 영어 안내가 한글 이름을 읽는다(E94). */
  labelRoman: string | null;
}

/**
 * 안내 문장에 넣는 이름으로 바꾼 목적지·경유지(E94, iOS `spokenDestinationName ?? destinationLabel`·`Waypoint.spokenName` 동형):
 * 비-ko 화면은 라틴 표기 하나, 없으면 원명. ko는 원명 그대로다. 훅 안의 `destRef`·`viaRef`는 이 값만 들어 문장을 만드는 자리가
 * 원명을 읽을 길이 없다.
 */
function spokenDest(locale: string, dest: RouteGuideDest): RouteGuideDest {
  return { ...dest, name: endpointName(locale, dest.name, dest.roman).primary };
}
function spokenVia(locale: string, via: RouteGuideVia | null | undefined): RouteGuideVia | null {
  return via ? { ...via, label: endpointName(locale, via.label, via.labelRoman).primary } : null;
}

/** 같은 경유지인가(좌표 정체성 — 이름은 판정에 쓰지 않는다). */
function sameVia(a: RouteGuideVia | null, b: RouteGuideVia | null): boolean {
  return a !== null && b !== null && a.lat === b.lat && a.lng === b.lng;
}

export interface RouteGuideApi {
  status: BeaconStatus;
  supported: boolean;
  mode: GuideMode;
  /** 단일 polite live region에 실을 텍스트(패널이 그대로 렌더한다). */
  liveText: string;
  offRoute: boolean;
  /**
   * "경로 다시 조회" 버튼 노출(E69, spec `2026-10-17-reroute-button-visibility-design.md`): `offRoute` ∧ 이 회차에 자동 판정이
   * 손을 들었다(자동 조회 실패·경로 없음·신선도 미달 / 예산 소진으로 요청 무시 / 벗어난 채 30초 정지). 돌아가는 중에는 없다.
   */
  showReroute: boolean;
  /**
   * 상세 모드의 경로 기준 잔여 거리·예상 시간. live region 밖 일반 텍스트로만
   * 렌더한다 — 매 fix 갱신되므로 polite 채널에 태우면 그 자체가 통지 스팸이 된다.
   */
  progress: GuideProgress | null;
  /**
   * "현재 도로, {이름}" 행 — **car 세션 전용**(E56 spec 2026-09-30). 현재 진행거리가 속한 링크의
   * 도로 이름이고, 모르면 null(행 없음). walk에선 항상 null.
   */
  currentText: string | null;
  /**
   * 하단 2행(spec 2026-08-11, walk·car 상세 — car는 K2 §7·E56): 윗줄 = 현재 행동(동적 카운트다운·
   * 상태 대체·최종 접근 문형), 아랫줄 = 다음 예고("다음 안내," 라벨 포함 완성 문자열).
   * live region 밖 정적 텍스트로만 렌더한다 — 능동 통지는 기존 음성·통지 채널이
   * 담당한다(이중 낭독 금지). 빈 값은 null(요소 제거 — 빈 텍스트 낭독 금지).
   */
  liveRows: LiveRowsText;
  /**
   * 강등 상태의 **상시 표시 문장**(E16 축2 §A2). null이면 강등 아님.
   * ⚠ 세션 도중 화면에 들어온 SR 사용자에게는 이 줄이 유일한 신호다 — 시작 통지 1회만으로는
   * 그 사용자에게 아무것도 남지 않는다.
   */
  degradeText: string | null;
  rerouting: boolean;
  start: () => void;
  stop: () => void;
  announceProgress: () => void;
  requestReroute: () => void;
}

/** 도보 안내 조회의 요청 축(E42). 자동차는 `{ accessible: false, variant: null }`을 명시한다. */
export interface WalkGuideAxis {
  accessible: boolean;
  variant: "shortest" | null;
}

export function useRouteGuide(
  dest: RouteGuideDest,
  kind: GuideKind = "walk",
  /**
   * 도보 요청 축(E42): 계단 회피 + 경로 축(`"shortest"`=최단 줄). 조회 화면의 줄 종류가
   * 이 둘로 투영된다(최단→variant, 계단 회피→accessible, 큰길·추천→둘 다 꺼짐).
   * ⚠ **봉인하지 않는다** — `useState` 초기값 고정은 *컴포넌트 마운트* 수명이라 세션 종료
   * 후 값이 바뀌어도 같은 마운트에서는 옛 값이 남는다(spec 2026-08-08 §2.2). 매 렌더 갱신되는
   * ref로 두고 조회 직전에 읽는다. ⚠ **기본값을 두지 않는다** — A4(계단 회피)·A13(최단이 추천으로)이
   * 생략 가능한 안전 인자에서 나왔다.
   */
  walkAxis: WalkGuideAxis,
  /**
   * 세션 종료 1회 통지(A25 승차 전 도보 핸드오프): 확정 도착은 "arrived", 그 밖의 종료(사용자
   * 중지·다른 세션의 claim·탭 숨김·권한 실패)는 "ended". 도착 문장을 live region에 커밋한 **뒤**
   * 불린다. 언마운트 정리는 세션 종료가 아니라 자원 회수라 부르지 않는다.
   */
  options: {
    onSessionEnd?: (reason: "arrived" | "ended") => void;
    /** 도보 경유지(N4 2026-09-24). 미지정·null = 경유지 없음(종전 동작). */
    via?: RouteGuideVia | null;
    /**
     * 확정 도착 문장 대체(E70-f 여정 단계, spec 2026-11-02 §7.4) — 다음 단계가 이어지는 도착에서 기본 「목적지에
     * 도착했습니다」는 여정이 끝난 것처럼 들린다. 미지정 = 기본 문장(종전 동작).
     */
    arrivalText?: string;
    /**
     * 출구 인계(E84): 지하철 말미 도보 인계가 실어 온 하차 출구 번호. 있으면 이 마운트의 **첫** 시작류 통지(시작 요약 또는
     * 강등 문장) 앞에 「N번 출구로 나가세요.」를 싣는다. 미지정·null = 종전 문장 그대로.
     * ⚠ 웹은 출구 대기 창이 없다(iOS 전용) — 출구 문장 뒤에 역 안 좌표 기준 안내가 이어질 수 있다(BACKLOG §4).
     */
    exitLead?: string | null;
    /**
     * 위치 권한 거부·미지원으로 세션이 서지 못하거나 끊겼을 때 1회(E70-f spec §7.3) — 이 전이는 `onSessionEnd`를 부르지
     * 않는다. `"start"` = 첫 fix 전(시작 실패), `"running"` = fix를 받은 뒤. ⚠ `status`는 시작 순간 동기로 `tracking`이
     * 되므로 표시 상태로는 가를 수 없다(리뷰 M2) — 첫 fix 수신이 축이다.
     */
    onFailure?: (when: "start" | "running") => void;
    /**
     * 이 구간 뒤에 이어 안내할 구간이 있는가(E97, 위원장 판정 2026-12-26). 참이면 경로가 목적지 바로 앞에서 끝나거나 기하가 없어도
     * 간략 안내로 넘기지 않고 도착을 판정한다(도보 15m 안, 자동차 `carArrivalStep`). 미지정 = 종전 동작.
     */
    leadsToNextSegment?: boolean;
  } = {},
): RouteGuideApi {
  const locale = useLocale();
  const onSessionEndRef = useRef(options.onSessionEnd);
  const arrivalTextRef = useRef(options.arrivalText);
  const exitLeadRef = useRef(options.exitLead ?? null);
  /** 출구 문장은 한 번만 싣는다 — 같은 마운트의 재시작은 이미 역 밖이다. */
  const exitLeadUsedRef = useRef(false);
  const onFailureRef = useRef(options.onFailure);
  const leadsToNextRef = useRef(options.leadsToNextSegment ?? false);
  /** 확정 도착 분기가 stop() 직전에 세운다 — stop()이 사유를 읽고 되돌린다. */
  const arrivedRef = useRef(false);
  const t = useTranslations("guide");
  const tBeacon = useTranslations("beacon");
  const tDirections = useTranslations("directions");
  const tWhereAmI = useTranslations("whereAmI");
  // 커버리지 문구는 repo 전역 계층이 소유한다(§A2 — 강등 사유에서 새로 쓰지 않는다).
  const tCommon = useTranslations("common");
  // kind는 세션 봉인 구성의 키 — 첫 렌더 값으로 고정한다(중도 변경 미지원.
  // ref가 아니라 state 초기값 고정: 렌더 중 ref 읽기 금지 규칙과의 정합).
  const [kindFixed] = useState(kind);
  const tuning = GUIDE_TUNINGS[kindFixed];
  const { play, preload } = useBeaconSound();
  const wakeLock = useScreenWakeLock();

  const [status, setStatus] = useState<BeaconStatus>("idle");
  const [mode, setMode] = useState<GuideMode>("brief");
  /** 강등 사유 표시(§A2). 상세가 서면 지운다. */
  const [degradeText, setDegradeText] = useState<string | null>(null);
  const degradeRef = useRef<GuideRouteFailure | "handoff" | null>(null);
  const [liveText, setLiveText] = useState("");
  const [offRoute, setOffRoute] = useState(false);
  /** E69 래치: 이 이탈 회차에 자동 판정이 손을 들었다. 회차 시작(확정)·세션 중지에서만 내린다(버튼에 커서를 둔 사람의 맥락 보존). */
  const [rerouteGaveUp, setRerouteGaveUp] = useState(false);
  const rerouteGaveUpRef = useRef(false);
  /** E69 ⓒ: 벗어난 채 정지 연속 시작 시각(`rerouteStillStep`). */
  const offRouteStillSinceRef = useRef<number | null>(null);
  /** E69: 이 회차에 실패 문장을 말했다(버튼 래치와 따로 — 정지로 선 버튼 뒤의 실패도 한 번 말한다). */
  const rerouteGaveUpSpokenRef = useRef(false);
  const [progress, setProgress] = useState<GuideProgress | null>(null);
  const [currentText, setCurrentText] = useState<string | null>(null);
  const [liveRows, setLiveRows] = useState<LiveRowsText>({
    top: null,
    next: null,
    crossing: null,
  });
  const [rerouting, setRerouting] = useState(false);

  const destRef = useRef(spokenDest(locale, dest));
  /** 도보 요청 축 최신값(조회 시점 판독 — spec 2026-08-08 §2.2). */
  const walkAxisRef = useRef(walkAxis);
  /** 경유지 최신값(조회 시점 판독 — walkAxis 동형). */
  const viaRef = useRef(spokenVia(locale, options.via));
  /**
   * 이 세션이 더는 싣지 않는 경유지(지났거나, 경유지 경로를 못 받아 뺐다). **정체성(좌표)으로** 든다 —
   * 세션 중 입력이 다른 경유지로 바뀌면 그것은 다시 싣는다(설계 리뷰 #5). `start()`가 비운다.
   */
  const excludedViaRef = useRef<RouteGuideVia | null>(null);
  /** 이 세션이 경유지를 지났는가 — 이후 재조회 경로의 행도 "목적지 {dest}까지"로 둔다(설계 리뷰 #7). */
  const viaPassedRef = useRef(false);
  /** 현재 경로에 결박된 경유지(경로가 경유지를 알 때만). 도착 뒤에도 남는다(행·도착 문장). */
  const routeViaRef = useRef<RouteGuideVia | null>(null);
  /**
   * 직전 계단 회피 판정(열화 전이 통지의 기준 — spec 2026-08-08 §2.3).
   * 원시 문자열이다: 알려진 셋 밖의 값도 중복 통지를 막는 식별자로 쓴다.
   */
  const lastStepFreeRef = useRef<string | null>(null);
  const modeRef = useRef<GuideMode>("brief");
  const trackingRef = useRef(false);
  const mountedRef = useRef(true);
  const watchIdRef = useRef<number | null>(null);
  const beaconRef = useRef<BeaconState>(INITIAL_BEACON_STATE);
  const guideRef = useRef<GuideState | null>(null);
  // 최종 접근(spec 2026-08-08 §3.0) — 활성 동안 거리·방향·도착 발화의 소유자는 이 층뿐이다.
  const inFinalApproachRef = useRef(false);
  /** 간략 안내에서 목적지 곁에 있기 시작한 시각(E97 §14). 멀어지거나 정확도가 나빠지면 비운다. */
  const briefNearSinceRef = useRef<number | null>(null);
  const finalApproachGeoRef = useRef<FinalApproachGeometry | null>(null);
  const finalIntroSpokenRef = useRef(false);
  /**
   * 최종 접근 신호 횡단보도 조회(E95 ⑤). 경로를 받을 때 미리 부르고 진입 서술이 읽는다.
   * 같은 경로 끝·목적지(`key`)면 재조회 경로에서도 결과를 잇고 다시 부르지 않는다(실패만 다시 부른다).
   */
  const approachCrossingRef = useRef<{
    key: string;
    state: ApproachCrossingVerdict | "failed" | "pending";
    ctrl: AbortController | null;
  } | null>(null);
  const lastFinalTickAtRef = useRef<number | null>(null);
  /** 톤 계층 상태(간략·상세 공용 — 모드 차이는 입력 조립에만 있다). */
  const toneStateRef = useRef<ToneLayerState>(INITIAL_TONE_LAYER_STATE);
  /** 정지 판정 상태(도플러 3-state). */
  const motionStateRef = useRef<MotionJudgeState>(INITIAL_MOTION_STATE);
  /** 세션 시작 시각(초, 단조) — 첫 fix 대기도 워치독이 덮게 하는 기준. */
  const startedAtRef = useRef<number | null>(null);
  const routeRef = useRef<GuideRoute | null>(null);
  /** 하단 2행 표시 유닛(walk·car 상세, spec 2026-08-11 §4.1·K2 §7) — 경로 커밋 시 재구축. */
  const displayUnitsRef = useRef<DisplayUnit[]>([]);
  /**
   * 표시 입력 스텝(live.target 조각 포함) — walk 주기 통지의 직진 목표 이름이 여기서
   * 나온다(위원장 실보행 피드백 2026-08-12: 직진 구간 반복 통지는 다음 스텝 전문이
   * 아니라 "{target}까지 {distance} 직진하세요" 단문). 표시 유닛과 수명이 같다.
   */
  const liveStepsRef = useRef<ReturnType<typeof liveStepsFrom>>([]);
  /** 하단 2행 리듀서 소상태. 재조회·이탈 복귀·모드 전환에서 null 리셋. */
  const liveRowsStateRef = useRef<LiveRowsState | null>(null);
  /** 표시 좌표계 램프인 기준점(원시 d) — 상태 재구성 지점마다 그 시점 d로 교체. */
  const liveBaselineDRef = useRef(0);
  /** 상세 경로의 총 소요시간(초, provider 원값) — walk 잔여 시간 비례 추정의 분모. */
  const routeDurationRef = useRef<number | null>(null);
  /** car 도로명 스팬(§4.7 — 현재 진행거리가 속한 링크만 답한다). */
  const roadSpansRef = useRef<CarRoadSpan[]>([]);
  /** car ETA(§4.6): 현 위치→목적지 재조회 totalTime + 갱신 시각(단조 초). */
  const etaRef = useRef<{ seconds: number; updatedAt: number } | null>(null);
  const etaCallCountRef = useRef(0);
  /**
   * car 아는 정체(E80 §5): 시작 조회·재경로 조회에서 본 정체와 알린 정체의 좌표. 새 정체 통지는 이것과 겹치지 않는 것만.
   * null = 기준선 없음(교통 정보를 아직 Tmap에서 받지 못했다) — 정보가 처음 들어온 재조회는 말하지 않고 기준선으로 삼는다
   * (원래 있던 정체를 「새로 생겼습니다」로 말하지 않으려고).
   */
  const knownJamsRef = useRef<KnownJam[] | null>(null);
  const etaTimerRef = useRef<number | null>(null);
  const lastFixRef = useRef<GuideFix | null>(null);
  /** 마지막 fix 수신 시각(초, 단조) — 진행 상황의 직선거리 신선도 게이트용. */
  const lastFixAtRef = useRef<number | null>(null);
  const lastGuidanceRef = useRef<string | null>(null);
  /** 간략→상세 전환 보류 시작 시각(단조 초). null이면 보류 없음. */
  /**
   * 시작 경로 조회를 기다리는 중인가(iOS `awaitingRoute` 미러). 이 창 동안 들어오는
   * fix를 간략 리듀서에 태우면 "목적지까지 216m" 뒤에 곧바로 상세 시작 요약이 붙어
   * **이중 발화**가 된다 — 두 문장이 같은 것을 다르게 말하므로 스크린 리더에서는
   * 앞 문장이 잘리거나 서로 경합한다.
   *
   * ⚠ 이 창은 시작 조회를 정밀 재취득(`force`)으로 바꾸면서 넓어졌다. 종전에는 공유
   * 스토어가 이미 `ready`면 즉시 resolve돼 창이 사실상 없었고, 그래서 웹에만 억제가
   * 없어도 드러나지 않았다(독립 리뷰 검출).
   */
  const awaitingRouteRef = useRef(false);
  /**
   * 세대 토큰. 시작·중지·모드 전환·재조회마다 증가하고, 비동기 응답은 도착 시 자기
   * 세대를 대조해 어긋나면 폐기한다(latest-wins — 스펙 §5.6 이탈 게이트).
   */
  const genRef = useRef(0);
  const rerouteInFlightRef = useRef(false);
  /**
   * 자동 재조회(E63 — 리듀서 `rerouteNeeded`가 트리거, 웹도 iOS처럼 조회·채택한다). 진행 중이면 리듀서가 또 요청해도
   * 무시한다(토큰을 올려 진행 중 조회를 버리면 느린 망에서 채택 없이 예산만 쓴다). 세대는 복귀·수동 재조회가 올려 늦은
   * 응답의 채택을 막는다. 예산은 세션 5회(`mayFetchReroute`).
   */
  /** 진행 중 자동 조회의 세대(없으면 null). 세대가 바뀌면(복귀·수동 재조회·종료) 늦게 끝나는 옛 조회가 다음 회차를 막지 않는다(iOS `proposalInFlightToken` 미러). */
  const autoRerouteInFlightGenRef = useRef<number | null>(null);
  const autoRerouteGenRef = useRef(0);
  const autoRerouteCountRef = useRef(0);
  /** 이 이탈 회차에 이탈 문장을 실제로 통지 창구에 올렸는가(E63 §3.4 — 아니면 "복귀했습니다"도 말하지 않는다). 확정에서 지운다. */
  const offRouteSpokenRef = useRef(false);
  /** 돌아가기 국면의 상태 행 문장: 벗어난 쪽만(위원장 판정 2026-10-04 — 시계 방향은 몸을 돌리면 곧 거짓이라 음성으로만). */
  const offRouteLineRef = useRef<string | null>(null);
  /** 리듀서 이벤트 소비(`stepDetail`)가 뒤에 정의된 `autoReroute`를 부르는 창구 — 매 렌더 뒤 effect가 갱신한다. */
  const autoRerouteRef = useRef<() => void>(() => {});
  const prevKindRef = useRef<AnnounceKind | null>(null);
  const liveRef = useRef("");
  /**
   * 발화 보류 단일 슬롯(재발화 우회 + 지연 발화 공유 — spec 2026-08-14 §6).
   * ⚠ 타이머 ref를 둘로 늘리지 말 것: 두 타이머가 서로의 문장을 덮는 경합이 생긴다.
   * latest-wins(§4-1)는 `announce` 진입의 clearTimeout 한 곳이 지킨다.
   */
  const reannounceTimerRef = useRef<number | null>(null);
  /** 보류 중인 통지가 버려질 때 부를 상환(iOS `announce(onDropped:)` 미러 — 1회성 문장의 latch 되돌리기). */
  const pendingDropRef = useRef<(() => void) | null>(null);
  /** 지금 재생 중인 안내 톤이 끝나는 단조 시각(초) — `speechDeferStep` 입력. */
  const toneEndsAtRef = useRef<number | null>(null);

  const supported = typeof navigator !== "undefined" && !!navigator.geolocation;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /** live region 반영(같은 문자열 재발화 우회 포함) — 지연 판정 없이 즉시 쓴다. */
  const commit = useCallback((text: string) => {
    if (!mountedRef.current) return;
    // 같은 문장이면 DOM 텍스트가 안 바뀌어 낭독이 안 된다 — 빈 값을 한 번 거친다.
    if (text && text === liveRef.current) {
      liveRef.current = "";
      setLiveText("");
      reannounceTimerRef.current = window.setTimeout(() => {
        reannounceTimerRef.current = null;
        if (!mountedRef.current) return;
        liveRef.current = text;
        setLiveText(text);
      }, REANNOUNCE_DELAY_MS);
      return;
    }
    liveRef.current = text;
    setLiveText(text);
  }, []);

  /**
   * 통지 창구(spec 2026-08-14 §6): 안내 톤이 재생 중이면(잔여 0.6초 이상) 그 소리가
   * 끝난 뒤에 live region에 쓴다 — 톤과 발화가 같은 청각 채널이라 겹치면 스크린
   * 리더 사용자는 문장 앞머리를 잃는다. 판정은 `speechDeferStep`(Kit 미러) 소유.
   */
  const announce = useCallback(
    (text: string, onDropped?: () => void) => {
      if (!mountedRef.current) return;
      // 단일 슬롯 latest-wins(§4-1): 새 통지가 보류 문장(지연·재발화 불문)을 버린다.
      // 안내는 최신이 참이다 — 늦게 말한 임박 명령은 이미 돈 모퉁이를 돌라는 명령이다.
      if (reannounceTimerRef.current !== null) {
        window.clearTimeout(reannounceTimerRef.current);
        reannounceTimerRef.current = null;
      }
      // 버려진 보류 문장의 상환은 그 시점에 부른다(iOS `onDropped` 미러). 게시된 문장은 상환하지 않는다.
      const dropped = pendingDropRef.current;
      pendingDropRef.current = null;
      dropped?.();
      // 빈 문자열은 지우기라 지연이 무의미하다(세션 경계의 announce("")).
      const wait = text
        ? speechDeferStep(performance.now() / 1000, toneEndsAtRef.current)
        : 0;
      if (wait <= 0) {
        commit(text);
        return;
      }
      pendingDropRef.current = onDropped ?? null;
      const gen = genRef.current;
      const scheduledAt = performance.now() / 1000;
      const schedule = (delay: number) => {
        const due = performance.now() / 1000 + delay;
        reannounceTimerRef.current = window.setTimeout(() => {
          reannounceTimerRef.current = null;
          if (!mountedRef.current || gen !== genRef.current) {
            pendingDropRef.current = null;
            return;
          }
          const now = performance.now() / 1000;
          // 낡은 예약 폐기(리뷰 MAJOR 6): throttled 탭에서 늦게 깬 명령은 버린다.
          if (now - due > DEFER_LATE_DISCARD_S) {
            const late = pendingDropRef.current;
            pendingDropRef.current = null;
            late?.();
            return;
          }
          // 게시 직전 재평가(§4-5): 예약 후 새 톤(발화 없는 추세음 등)이 시작됐으면
          // 더 기다리되, 예약 시각부터의 총 대기는 상한 안(무한 연기 구조 차단).
          const elapsed = now - scheduledAt;
          const more = speechDeferStep(now, toneEndsAtRef.current);
          if (more > 0 && elapsed < SPEECH_DEFER_MAX_S) {
            schedule(Math.min(more, SPEECH_DEFER_MAX_S - elapsed));
            return;
          }
          pendingDropRef.current = null;
          commit(text);
        }, delay * 1000);
      };
      schedule(wait);
    },
    [commit],
  );

  /**
   * 강등 사유 문장. **모드 이름을 쓰지 않는다** — "직선거리 안내"가 아니라
   * "목적지 방향과 거리"라는 *동작 서술*이다(E16 축2 §A2).
   */
  const degradeMessage = useCallback(
    (reason: GuideRouteFailure | "handoff"): string => {
      switch (reason) {
        case "noLocation":
          return t("degradedNoLocation");
        case "retryable":
          return t("degradedRetryable");
        case "unavailable":
          return t("degradedUnavailable");
        case "outOfCoverage":
          // 커버리지는 repo 전역 계층이 문구를 소유한다 — 여기서 새로 쓰지 않는다.
          return tCommon("outOfCoverage");
        case "handoff":
          return t("handoff");
      }
    },
    [t, tCommon],
  );

  /**
   * 강등 **상시 표시** 문장. 통지(사유)와 **다른 문자열**이어야 한다 — 같은 문장을 live
   * region과 DOM에 함께 두면 회전자에서 이중 낭독된다(종전 `straightLineNote`의 자리).
   * ⚠ 그렇다고 사유를 버리지는 않는다: 3-state를 만든 유일한 수혜자가 **세션 도중 화면에
   * 들어온 사용자**인데, 한 문장으로 뭉개면 그 사용자에게 "재시도로 풀리는가"가 도달하지
   * 않는다(리뷰 검출). 사유별로 다른 표현의 상시 문장을 둔다.
   * `noLocation`만 예외 — 직선거리조차 불가해 "방향과 거리로 안내 중"이 거짓이라 사유가 곧 표시다.
   */
  const degradeNote = useCallback(
    (reason: GuideRouteFailure | "handoff"): string => {
      switch (reason) {
        case "noLocation":
          return t("degradedNoLocation");
        case "retryable":
          return t("degradedNoteRetryable");
        case "unavailable":
          return t("degradedNoteUnavailable");
        case "outOfCoverage":
          return t("degradedNoteCoverage");
        case "handoff":
          return t("degradedNoteHandoff");
      }
    },
    [t],
  );

  /**
   * 강등 진입. 사유가 **바뀔 때만** 통지한다(설계 리뷰 #6) — 같은 사유의 반복 진입은
   * 새 정보가 아니다. `announce: false`는 호출부가 자기 문장을 따로 낼 때(재조회 실패).
   *
   * ⚠ **통지와 상시 표시는 다른 문자열이다.** 같은 문장을 live region과 DOM에 동시에 두면
   * 회전자에서 이중 낭독된다(repo 금지 패턴 — 채팅 산문 sr-only 복제 회귀). 통지는 *사유*,
   * 상시 표시는 *동작 서술*(`degradedNote`)이고, 종전 `straightLineNote`가 정확히 그 자리였다.
   * 예외는 `noLocation` 하나 — 직선거리조차 불가해 "방향과 거리로 안내 중"이 거짓이라
   * 그 상태만 사유가 곧 표시다.
   */
  const setDegrade = useCallback(
    (reason: GuideRouteFailure | "handoff", opts?: { announce?: boolean }) => {
      const changed = degradeRef.current !== reason;
      degradeRef.current = reason;
      setDegradeText(degradeNote(reason));
      if (changed && opts?.announce !== false) announce(degradeMessage(reason));
    },
    [announce, degradeMessage, degradeNote],
  );

  /** 상세 확정·세션 경계에서 강등 표시를 지운다. */
  const clearDegrade = useCallback(() => {
    degradeRef.current = null;
    setDegradeText(null);
  }, []);

  /**
   * 톤 재생 + 종료 시각 기록(발화 지연 판정 입력). 길이 0(버퍼 미준비·재생 실패)은
   * 기록하지 않는다 — 소리가 안 났는데 이전 톤 시각으로 문장이 미뤄지는 결함 차단
   * (iOS `BeaconTonePlayer.toneEndsAt`과 같은 계약).
   *
   * ⚠ **더 늦게 끝나는 쪽이 이긴다**(iOS와 정책이 다른 이유): iOS는 선점 재생이라
   * 마지막 톤이 곧 유일하게 들리는 톤이지만, 웹 Web Audio는 소스가 겹쳐 울린다 —
   * 도착 경로에서 nearby 종(2.246초) 직후 stop() 경유 stop 톤(1.332초)이 겹치는데,
   * 마지막-이김으로 두면 "도착했습니다"가 아직 울리는 종 꼬리와 다시 겹친다
   * (spec 리뷰 검출 2026-08-14 — 이 spec의 동기였던 경로 그 자체).
   */
  const playTone = useCallback(
    (sound: GuideSound, now: number) => {
      const length = play(sound);
      if (length <= 0) return;
      const endsAt = now + length;
      const current = toneEndsAtRef.current;
      toneEndsAtRef.current = current !== null && current > endsAt ? current : endsAt;
    },
    [play],
  );

  const rememberGuidance = useCallback((text: string) => {
    lastGuidanceRef.current = text;
  }, []);

  /**
   * car "현재 도로" 행(E56 spec 2026-09-30) — 현재 진행거리가 속한 링크의 도로 이름. 스텝 단위가
   * 아니다(한 안내 구간 안에서 도로가 바뀌는 스텝이 15%, spec §2.2). 원천은 서버 `roadLinks`이고
   * 문장을 읽지 않는다. 이름을 모르면 null — 행 자체가 없다(빈 줄·"정보 없음" 금지).
   * 조망의 `carRoadNow`와 같은 함수(`roadNameAt`)라 두 곳이 어긋나지 않는다. iOS `refreshCurrentRoad` 미러.
   */
  const currentRoadLine = useCallback(
    (d: number): string | null => {
      const road = roadNameAt(roadSpansRef.current, d);
      return road === null ? null : t("currentRoad", { road });
    },
    [t],
  );

  /** 행동구("왼쪽으로 도세요") — 디스크립터 렌더의 공통 조각. */
  // 행동 구는 수단별(K2 §4): walk "왼쪽으로 도세요" / car "좌회전하세요".
  const actionPhrase = useCallback(
    (a: WalkAction): string =>
      kindFixed === "car" ? t(`carLiveAction.${a}`) : t(`liveAction.${a}`),
    [kindFixed, t],
  );

  /**
   * 하단 2행 디스크립터 → 문자열(spec §4.2·§4.3·§6). fixture 러너
   * (guide-live-rows.test.ts)와 같은 매핑 규칙 — 여기가 갈리면 fixture가 못 잡으므로
   * 규칙 변경은 반드시 러너와 함께 간다.
   */
  const renderLiveRows = useCallback(
    (out: LiveRowsOutput): LiveRowsText => {
      const top = out.top;
      const topText =
        top === null
          ? null
          : top.kind === "offRoute"
            ? (offRouteLineRef.current ?? t("offRoute"))
            : top.kind === "uncertain"
              ? t("uncertain")
              : top.kind === "reacquiring"
                ? t("reacquiring")
                : top.kind === "crossing"
                  ? top.text
                  : top.kind === "turnSoon"
                    ? kindFixed === "car"
                      ? t(`carImminent.${top.action}`)
                      : t(`imminent.${top.action}`)
                    : top.kind === "turnIn"
                      ? t("liveTurnIn", { n: top.meters, action: actionPhrase(top.action) })
                      : top.target
                        ? t("liveStraight", { target: top.target, n: top.meters })
                        : t("liveStraightNoName", { n: top.meters });
      const nx = out.next;
      const step =
        nx === null
          ? null
          : nx.kind === "action"
            ? nx.anchor
              ? t("nextAction", { anchor: nx.anchor, action: actionPhrase(nx.action) })
              : actionPhrase(nx.action)
            : nx.kind === "straight"
              ? nx.target
                ? t("nextStraight", { target: nx.target, n: nx.meters })
                : t("nextStraightNoName", { n: nx.meters })
              : actionPhrase(nx.action); // crossing·turn
      // 횡단 중 남은 거리 행(E62 판정 4 — 말 없이 화면에만). 남은 거리 행이 이 문장으로 바뀐다.
      const crossing = out.crossingRemaining
        ? t(out.crossingRemaining.action === "underpass" ? "crossingRemainingUnderpass" : "crossingRemaining", {
            distance: formatDistance(out.crossingRemaining.meters),
          })
        : null;
      return { top: topText, next: step ? t("progressNext", { step }) : null, crossing };
    },
    [actionPhrase, kindFixed, t],
  );

  /** 값이 같으면 이전 객체를 돌려 재렌더를 막는다(매 fix 호출 — 객체 identity 베일아웃). */
  const setLiveRowsIfChanged = useCallback(
    (rows: LiveRowsText) => {
      setLiveRows((prev) =>
        prev.top === rows.top && prev.next === rows.next && prev.crossing === rows.crossing ? prev : rows,
      );
    },
    [],
  );

  /**
   * 하단 2행 갱신(상세 세션 — walk·car, K2 §4로 car 확장). 매 fix·커밋 지점에서 부른다 —
   * 상태 국면(uncertain·offRoute 포함)도 리듀서가 행을 소유하므로 국면 가드가 없다.
   */
  const refreshLiveRows = useCallback(
    (state: GuideState) => {
      const out = guideLiveRows(
        liveRowsStateRef.current,
        displayUnitsRef.current,
        state.d,
        liveBaselineDRef.current,
        state.phase,
        turnApproachMeters(state, tuning),
      );
      liveRowsStateRef.current = out.state;
      setLiveRowsIfChanged(renderLiveRows(out));
    },
    [renderLiveRows, setLiveRowsIfChanged, tuning],
  );

  /**
   * 열화 전이 판정(spec 2026-08-08 §2.3). 상태가 열화이고 **직전과 다를 때만**
   * 문장을 돌려준다. 직전 상태를 갱신하는 부작용이 있으므로 **조회 성공 경로에서
   * 정확히 1회** 부른다. 기하 빌드까지 성공한 뒤에 불러야 한다 — "조회 성공"의
   * 시점이 HTTP·디코딩·기하 셋으로 갈리는데 가장 늦은 것이 정본이다.
   *
   * ⚠ **신호는 상태 분류가 아니라 "서버가 문장을 실었는가"다**(a11y 리뷰 H2).
   * 서버는 열화일 때만 `stepFreeNotice`를 채우므로 문장의 존재 자체가 경고를
   * 뜻한다. 알려진 상태 셋으로 분류가 되는지로 가르면, 서버가 넷째 상태를
   * 추가하는 순간 문장이 와 있는데도 침묵한다 — 모르는 상태일수록 보수적으로
   * 말해야 한다. `status`를 원시 문자열로 받는 것도 같은 이유다(중복 판정을
   * 막는 식별자로만 쓰고 값의 의미를 해석하지 않는다).
   */
  const consumeStepFreeNotice = useCallback(
    (status: string | null, notice: string | null): string | null => {
      const prev = lastStepFreeRef.current;
      // 정상(applied)·미요청은 침묵하되 기준은 갱신한다 — 이후 열화가 오면 전이다.
      const benign = status === null || status === "applied";
      // ⚠ 열화인데 문장이 비어 오면(서버 계약 위반) 기준을 갱신하지 않는다.
      //    갱신하면 문장이 정상화된 뒤에도 전이가 사라져 영영 침묵한다(리뷰 L5).
      if (benign || notice) lastStepFreeRef.current = status;
      if (benign || !notice || status === prev) return null;
      return notice;
    },
    [],
  );

  /**
   * 경로 기준 잔여 거리·예상 시간(스냅숏). 예상 시간은 provider가 준 총 소요시간을
   * 잔여 거리 비례로 축소한 값이다 — 실측 속도로 재추정하지 않는다(보행 멈춤·GPS
   * 잡음에 출렁이는 수치는 상시 표시로 부적합, 결정론 우선).
   */
  /**
   * 목표 잔여(m)까지의 예상 시간(초). 상시 표시 행과 진행 상황 조망이 같은 산식을 쓴다(사본 금지).
   * car ETA는 재조회 값의 경과 차감 카운트다운(§4.6 — 비례 축소는 정체 국소성에 취약해 폐기)이고
   * 목적지까지라 **경유지 목표에는 없다**(날조 금지, N4 2026-09-24). walk는 총 소요의 잔여 비례.
   */
  const etaSecondsFor = useCallback(
    (route: GuideRoute, remainingMeters: number, toWaypoint: boolean): number | null => {
      // 목표를 이미 밟은 값(0m)에 "약 1분"을 붙이지 않는다(설계 리뷰 #11 — 근거 없는 수치).
      if (remainingMeters < 1) return null;
      if (kindFixed === "car") {
        const eta = toWaypoint ? null : etaRef.current;
        if (!eta) return null;
        return Math.max(0, eta.seconds - (performance.now() / 1000 - eta.updatedAt));
      }
      const dur = routeDurationRef.current;
      return dur !== null && dur > 0 && route.totalMeters > 0
        ? (dur * remainingMeters) / route.totalMeters
        : null;
    },
    [kindFixed],
  );

  const progressOf = useCallback(
    (route: GuideRoute, state: GuideState): GuideProgress => {
      // 다음 목표 기준(N4 spec 2026-09-24 §2.5): 경유지 세션은 도착 전 경유지, 뒤 목적지까지.
      // 라벨이 없으면(방어) 종전 총 잔여 행으로 물러난다.
      const next = guideNextTarget(route, state);
      const viaLabel = routeViaRef.current?.label ?? null;
      // 경유지를 지난 세션의 재조회 경로(경유지 없음)도 목적지 목표다 — 같은 행이 이유 없이 "남은 거리"로
      // 되돌아가지 않게 한다(설계 리뷰 #7). 경유지 없는 세션은 종전 그대로.
      const target: GuideProgressTarget =
        next.kind === "waypoint" && viaLabel !== null
          ? { kind: "waypoint", label: viaLabel }
          : (next.kind === "destination" && viaLabel !== null) || viaPassedRef.current
            ? { kind: "destination", label: destRef.current.name }
            : { kind: "route" };
      const remaining =
        target.kind === "waypoint" ? next.meters : Math.max(0, route.totalMeters - state.d);
      return {
        remainingMeters: remaining,
        etaSeconds: etaSecondsFor(route, remaining, target.kind === "waypoint"),
        target,
      };
    },
    [etaSecondsFor],
  );

  /** 수단별 물리 상한(정지 판정 폴백 + 투영 점프 가드). */
  const maxSpeedMps = kindFixed === "car" ? MAX_CAR_SPEED_MPS : MAX_WALK_SPEED_MPS;
  /** 수단별 closer 최소 간격 — 차량은 데드밴드를 매 fix 넘어 2초 창에 매번 걸린다. */
  const closerIntervalSeconds =
    kindFixed === "car" ? CAR_CLOSER_INTERVAL_S : WALK_CLOSER_INTERVAL_S;

  /**
   * 톤 계층 통과 + 재생. 계층 순서·간격·재기준화는 순수 함수가 소유한다 — 훅은
   * 입력 조립과 I/O만 한다(iOS `BeaconModel.routeTone`과 같은 구조).
   */
  const emitTone = useCallback(
    (input: ToneLayerInput, now: number) => {
      const out = toneLayerStep(toneStateRef.current, input, now);
      toneStateRef.current = out.state;
      if (out.tone) playTone(out.tone, now);
    },
    [playTone],
  );

  /**
   * 이 fix의 이동 상태. **모든 fix에서 호출한다** — 거리 미분 폴백이 직전 표본을
   * 쓰므로 건너뛰면 폴백 기준이 낡는다.
   *
   * ⚠ `pos.coords.speed`는 무효일 때 `null`이고 웹에는 `speedAccuracy`가 없다.
   * 그대로 넘겨 판정을 순수 함수에 맡긴다(0으로 변환하면 거짓 정지 — 걷는 중 추세 축이 멈춘다).
   */
  const judgeMotion = useCallback(
    (pos: GeolocationPosition, now: number): MotionState => {
      const out = motionStep(
        motionStateRef.current,
        {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          at: now,
        },
        pos.coords.speed,
        // 웹에는 speedAccuracy 축이 **없다**(값이 무효인 것과 다른 상태다). undefined가
        // 그 구분을 나르고, 판정 함수가 speed 유효성만으로 도플러를 채택한다.
        undefined,
        maxSpeedMps,
      );
      motionStateRef.current = out.state;
      return out.motion;
    },
    [maxSpeedMps],
  );

  /**
   * 거리 축이 바뀔 때(상세 경로 거리 ⇄ 간략 직선거리)의 재기준화. iOS
   * `BeaconModel.rebaseForAxisChange` 미러.
   *
   * 값이 **불연속으로** 줄어든다(경로 500m가 직선 120m가 되는 식). 추세 방향만
   * 승계하고 `anchorDistance`와 `lastSpokenDistance`를 **둘 다** 새 축의 현재값으로
   * 재설정한다. ⚠ `lastSpokenDistance`를 옛 축 값으로 두면 차이 380m가 즉시
   * 마일스톤을 넘겨 **전환 직후 거짓 closer 음성**이 나가고, 반대 방향 전환에서는
   * 필요한 음성이 장기 억제된다.
   */
  const rebaseForAxisChange = useCallback(() => {
    const fixAge =
      lastFixAtRef.current !== null
        ? performance.now() / 1000 - lastFixAtRef.current
        : Infinity;
    const fix = fixAge <= PROGRESS_FIX_MAX_AGE_S ? lastFixRef.current : null;
    // 새 축의 현재값을 모르면 null이 정직한 폴백이다 — 다음 fix가 first 경로를 타서
    // 절대거리를 1회 발화하고 다시 추세를 잡는다.
    const straight = fix
      ? haversineMeters(fix.lat, fix.lng, destRef.current.lat, destRef.current.lng)
      : null;
    beaconRef.current = rebaseBeaconState(beaconRef.current, straight);
    // 톤 축도 같은 규칙 — 다음 추세 fix가 재기준화 후 현재 상태를 1회 알린다.
    toneStateRef.current = { ...toneStateRef.current, needsRebase: true };
  }, []);

  /** 이벤트 → 통지문. 사용자에게 말할 것이 없는 이벤트는 빈 문자열. */
  const eventText = useCallback(
    (event: GuideEvent, route: GuideRoute, d: number): string => {
      switch (event.kind) {
        case "announceSteps": {
          const step = unitText(route, event.indices, t);
          if (kindFixed !== "walk") return step;
          // 늦은 전문(E62 R4·R5 — 실위치가 이미 첫 스텝에 들어섰다)엔 머리말이 없다(구조 판정, 램프인 산술 누출 차단).
          if (event.late) return step;
          // walk 전문은 결정 지점까지의 실위치 거리를 앞에 단다(위원장 판정 2026-10-03 — 직진 주기
          // 통지 다음에 "…에서 돌아"가 거리 없이 나오면 안내가 튄다). 1m 미만이면 거리를 빼고 원문만.
          const ahead = Math.round(
            spokenRemainingMeters(route.steps[event.indices[0]].startD - d, d, liveBaselineDRef.current),
          );
          if (ahead < 1) return step;
          // 묶음이면 머리말은 첫 문장에 붙고 "다음 안내." 서두는 그 앞이다 — 서두 뒤에 두면
          // "앞으로 약 25m 가다가 다음 안내."가 된다(E62 a11y 감사 M3). iOS `GuideText.announceAhead` 미러.
          const descs = event.indices
            .map((i) => route.steps[i]?.description)
            .filter((x): x is string => Boolean(x));
          const headed = t("announceAhead", { distance: formatDistance(ahead), step: descs[0] ?? "" });
          return descs.length > 1 ? t("bundle", { steps: [headed, ...descs.slice(1)].join(". ") }) : headed;
        }
        case "bundleReread":
          return kindFixed === "walk"
            ? rereadUnitText(route, event.indices, liveStepsRef.current, t)
            : unitText(route, event.indices, t);
        case "imminent":
          // 임박 큐(20m, §6a): 전문이 아니라 짧은 명령형이다. 전문은 30m에서 이미
          // 나갔고, 여기서 다시 읽으면 8초 안에 두 문장이 겹쳐 정작 행동 시점을 놓친다.
          // car는 수단별 문구(K2 §6.3) — "잠시 후 우회전하세요". 웹엔 운전자 모드가 없다.
          // 반복 단계(15·10m, 2026-08-26)는 소리·진동만 — 문장을 셋 다 내면 4초 안에 겹친다.
          if (event.stage > 0) return "";
          return kindFixed === "car"
            ? carImminentLine(event.action, route.steps[event.indices[0]]?.carLandmark, t, prefersEnglish(locale))
            : walkImminentLine(event.action, liveStepsRef.current[event.indices[0]]?.crossingClock, t);
        case "farNotice":
          // 원거리 예고(§4.7): 크로싱 시점의 **실측 잔여**(리듀서가 기하에서 계산해
          // 실어 줌 — 상수 낭독 금지, 독립 리뷰 반영) + 원문을 독립 문장으로 결합.
          return t("farNotice", {
            distance: formatDistance(event.remainingMeters),
            step: unitText(route, event.indices, t),
          });
        case "periodic": {
          // walk 낭독 숫자는 실위치 잔여다(위원장 판정 2026-10-03 — 하단 2행과 같은 기준).
          const meters =
            kindFixed === "walk"
              ? Math.max(
                  0,
                  Math.round(spokenRemainingMeters(event.remainingMeters, d, liveBaselineDRef.current)),
                )
              : event.remainingMeters;
          const distance = confidenceDistance(meters, event.accuracy, t);
          // 둘 다 단문 — walk는 직진 목표, car는 다음 행동 명령(K2 §6.3).
          return kindFixed === "walk"
            ? walkPeriodicLine(
                route,
                event.stepIndex,
                destRef.current.name,
                distance,
                liveStepsRef.current[event.stepIndex]?.live?.target,
                t,
              )
            : carPeriodicLine(route, event.stepIndex, destRef.current.name, distance, t, prefersEnglish(locale));
        }
        case "finalApproachEnter":
        case "nearDestination":
          // 이 이벤트의 문장은 `stepFinalApproach`가 소유한다 — 진입 서술은 fix 기준
          // 거리·방향을 쓰는데 이 함수는 fix를 받지 않는다. 빈 문자열은 무발화다.
          return "";
        case "offRoute":
          // 벗어난 쪽 + 돌아갈 쪽(E63 문안 다·마). 보류(`hold`)는 빈 문자열 — 무발화.
          return offRouteText(event, kindFixed === "car", t);
        case "backOnRoute":
          // 벗어났다는 말을 듣지 않은 사용자에게 "복귀했습니다"만 들리지 않게(E63 §3.4): 리듀서가 이 회차에 이탈 문장을 냈고
          // ∧ 이 훅이 그 문장을 실제로 통지 창구에 올렸을 때만.
          return event.spoken && offRouteSpokenRef.current ? t("backOnRoute") : "";
        case "rerouteNeeded":
          // 자동 재조회 트리거(E63) — 문장은 채택 통지가 맡는다.
          return "";
        case "uncertainEnter":
          return t("uncertain");
        case "uncertainExit":
          return t("uncertainRecovered");
        case "reacquiring":
          return t("reacquiring");
        case "reacquired":
          // 재획득 성공은 "확신 회복"과 같은 의미의 회복 통지다(전용 키 없음).
          return t("uncertainRecovered");
        case "speedSuggest":
          // ⚠ **웹은 발화하지 않는다**(E16 축2 §A1): 이 이벤트는 "직선거리 안내가 적합할 수
          // 있다"는 **모드 권유**였는데 고를 수 있는 모드가 사라졌다. 리듀서 방출과 Kit
          // 이벤트는 공유 계약이라 남기고(iOS도 이미 무시한다) 여기 매핑만 끊는다.
          // 빈 문자열은 호출부 `if (!text) return`이 걸러 낸다(무발화 — live region 미갱신).
          return "";
        case "waypointApproaching": {
          // 경유지 접근 예고(N4 spec 2026-09-24 §5.1) — 1회, 톤 없음.
          const label = routeViaRef.current?.label;
          return label
            ? tDirections("viaRemaining", { label, distance: formatDistance(event.remainingMeters) })
            : "";
        }
        case "waypointReached": {
          // 경유지 도착(N4): 도착 종은 톤 계층(priorityTone), 문장은 다음 목표까지 말한다. ko는 목적지에
          // 방향 조사를 붙이고 받침을 모르는 이름은 `로`로 물러난다(조사를 빼면 문장이 깨진다 — spec §3).
          const label = routeViaRef.current?.label;
          if (!label) return "";
          const destName = destRef.current.name;
          const dest =
            locale === "ko" ? destName + (directionParticle(destName) ?? "로") : destName;
          return tDirections("viaArrivedContinue", { label, dest });
        }
      }
    },
    [t, tDirections, kindFixed, locale],
  );

  /** 상세 모드 확정 — 전환·재획득·재조회가 공유하는 커밋 지점. */
  const commitDetail = useCallback(
    (route: GuideRoute, state: GuideState) => {
      guideRef.current = state;
      routeRef.current = route;
      modeRef.current = "detail";
      setMode("detail");
      setOffRoute(state.phase === "offRoute");
      setProgress(progressOf(route, state));
      // 하단 2행(walk·car — car는 K2 §7, E56에서 배선): 커밋은 상태 재구성 지점이다 — 램프인
      // 기준점·클램프를 새 기준으로 리셋하고 즉시 1회 계산한다(spec §3 F7·§4.2 리셋 계약).
      liveBaselineDRef.current = state.d;
      liveRowsStateRef.current = null;
      refreshLiveRows(state);
      // car만 "현재 도로" 행을 둔다(E56). walk엔 없다(spec 2026-08-11).
      setCurrentText(kindFixed === "car" ? currentRoadLine(state.d) : null);
      // 거리 축이 직선 → 경로로 바뀐다(전환·재획득·재조회 공통). 다음 추세 fix가
      // 새 축 현재값으로 앵커를 다시 잡고 현재 상태를 1회 알린다.
      toneStateRef.current = { ...toneStateRef.current, needsRebase: true };
    },
    [currentRoadLine, kindFixed, progressOf, refreshLiveRows],
  );

  /**
   * 현재 위치에서 목적지까지 상세 경로 기하를 조립한다(시작 시 재조회 — 길찾기
   * 뷰가 쥔 낡은 출발점 기하 재사용 금지, §5). 실패는 전부 null(fail-closed).
   * car는 provider 판별자·기하 검증(buildCarGuide)을 통과해야 상세 적격이다.
   *
   * ⚠ **`force`에 기본값을 두지 않는다.** 공유 위치 스토어는 TTL이 없어 한 번
   * `ready`가 되면 force 없이는 영영 갱신되지 않는다 — 그래서 생략이 곧 "세션 최초
   * 좌표로 조회"가 되고, 재조회 경로에서는 **기능의 존재 이유 자체가 무효화**된다
   * (이탈해서 누른 재조회가 출발점에서 같은 경로를 다시 받아 온다). 실기기 실사용에서
   * 발견됐고 어떤 오류도 내지 않는다. 인자를 필수로 두면 새 호출 지점이 이 판단을
   * 건너뛸 수 없다([[no-default-for-safety-parameters]]).
   */
  const fetchGuideRoute = useCallback(async (force: boolean): Promise<{
    route: GuideRoute;
    durationSeconds: number | null;
    roadSpans: CarRoadSpan[];
    /** car 정체(E80 §5 — 아는 정체의 기준선). null = 정보 없음(Tmap 아님 포함)·도보. */
    jams: CarJam[] | null;
    /**
     * 계단 회피 판정(도보 전용, 미요청·자동차면 null). ⚠ 타입은 `StepFreeStatus`가
     * 아니라 `string`이다 — 서버 응답은 런타임 검증을 거치지 않으므로 알려진 셋
     * 밖의 값이 그대로 흘러온다. 이 값은 중복 통지를 막는 식별자로만 쓴다.
     */
    stepFree: string | null;
    /** 열화 상태의 안내 문장(서버 정본). 기하 응답엔 유사 스텝이 없어 유일한 채널. */
    stepFreeNotice: string | null;
    /** 경로 종점 → 목적지 오프셋 기하(§3.1). 구버전 서버·기하 실패면 null. */
    finalApproach: FinalApproachGeometry | null;
    /** 하단 2행 표시 입력(walk 전용 — 스팬 + 서버 live 조각, spec 2026-08-11). car는 []. */
    liveSteps: ReturnType<typeof liveStepsFrom>;
    /** 이 경로가 지나가는 경유지(N4 2026-09-24). 경유지 없이 조회했으면 null. */
    via: RouteGuideVia | null;
    /** 조회에 실은 출발점(실좌표 fix) — 시작 고지(A70 §2.3)가 첫 점까지를 잰다. */
    origin: { lat: number; lng: number };
    ok: true;
  } | {
    ok: false;
    failure: GuideRouteFailure;
    /** 실제로 실어 보낸 경유지(경유지 경로가 없어 `unavailable`일 때만) — 강등 통지가 요청 뒤 바뀐 입력을 읽지 않게. */
    via?: RouteGuideVia;
  }> => {
    // fail-closed: 실좌표가 없으면 안내를 시작하지 않는다. 수동 위치로 만든
    // 기존 경로 기하를 재사용하면 첫 실제 fix에서 즉시 이탈 판정이 난다.
    const fix = await awaitRealFix({ force });
    if (!fix) return { ok: false, failure: "noLocation" };
    const target = destRef.current;
    try {
      if (kindFixed === "car") {
        const res = await fetch(
          `/api/route/car?origin=${fix.lat},${fix.lng}` +
            `&dest=${target.lat},${target.lng}&includeGeometry=1&traffic=1`,
        );
        if (!res.ok) return { ok: false, failure: failureOfStatus(res.status) };
        const body: unknown = await res.json();
        if (isOutOfCoverageBody(body)) return { ok: false, failure: "outOfCoverage" };
        const briefing = body as CarRouteBriefing;
        // 카카오 폴백은 기하 미지원(§5) — 시작 폴백으로 정직 강등.
        if (briefing.provider !== "tmap") return { ok: false, failure: "unavailable" };
        const carGuide = buildCarGuide(briefing);
        if (!carGuide) return { ok: false, failure: "unavailable" };
        return {
          ok: true,
          route: carGuide.route,
          durationSeconds:
            Number.isFinite(briefing.durationSeconds) && briefing.durationSeconds > 0
              ? briefing.durationSeconds
              : null,
          roadSpans: carGuide.roadSpans,
          // 상세 안내는 Tmap 응답만 선다(위 가드) — 그래서 기준선도 늘 Tmap 정보다.
          jams: briefing.congestion?.jams ?? null,
          // 자동차에는 계단 회피·최종 접근 개념이 없다(실주행은 딥링크 위임이 정본).
          stepFree: null,
          stepFreeNotice: null,
          finalApproach: null,
          // 하단 2행 입력(K2 §4): live 조각 없음, 행동은 스텝의 서버 투영(liveStepsFrom이 싣는다).
          liveSteps: liveStepsFrom(carGuide.route, []),
          // 자동차 경유지 안내는 범위 밖(N4 spec 2026-09-24 §1) — 조회에 싣지 않는다.
          via: null,
          origin: { lat: fix.lat, lng: fix.lng },
        };
      }
      // 경유지(N4 spec 2026-09-24 §5.1): 이 세션이 이미 도착을 확정했으면 싣지 않는다 — 재조회는
      // 출발→도착이다(iOS `waypoint = nil` 동형).
      // 자동차 세션은 경유지를 받지 않는다(범위 밖) — 도보 조회만 싣는다.
      const via =
        kindFixed !== "walk" || sameVia(viaRef.current, excludedViaRef.current) ? null : viaRef.current;
      const res = await fetch(
        walkRouteUrl({
          origin: { lat: fix.lat, lng: fix.lng },
          dest: { lat: target.lat, lng: target.lng },
          accessible: walkAxisRef.current.accessible,
          variant: walkAxisRef.current.variant,
          includeGeometry: true,
          via: via ? { lat: via.lat, lng: via.lng } : null,
          lang: dataLocale(locale) === "ko" ? "ko" : "en",
        }),
      );
      if (!res.ok) return { ok: false, failure: failureOfStatus(res.status) };
      const body: unknown = await res.json();
      if (isOutOfCoverageBody(body)) return { ok: false, failure: "outOfCoverage" };
      const result = (body as { result?: WalkRouteBriefing | null }).result;
      // 서버가 null을 주는 것은 TOO_FAR_AWAY·ROUTE_RESULT_NOT_FOUND — 재시도해도 같다.
      if (!result) return { ok: false, failure: "unavailable", ...(via ? { via } : {}) };
      // 경유지를 보냈는데 응답이 경유지 위치를 모르면 상세 불가다 — 경유지를 모르는 경로로 조용히
      // 안내하지 않는다(iOS `fetchDetailData` 동형). 범위 밖 index는 `buildGuideRoute`가 null로 거른다.
      if (via && !result.waypoint) return { ok: false, failure: "unavailable", via };
      // 목적지는 이탈 중 도착 창 입구(A70 §4)가 직선거리를 잰다 — 소스 가드 `a70-destination-wiring.test.ts`.
      const route = buildGuideRoute(result.steps, {
        ...(via && result.waypoint ? { waypointStepIndex: result.waypoint.stepIndex } : {}),
        destination: { lat: target.lat, lng: target.lng },
      });
      // 경유지 표지가 범위 밖이라 걸러졌으면 그 실패도 경유지 몫이다 — 목적지 강등 문장이 아니라 경유지 문장을 낸다(N4).
      if (!route) return { ok: false, failure: "unavailable", ...(via && result.waypoint ? { via } : {}) };
      return {
        ok: true,
        route,
        durationSeconds:
          Number.isFinite(result.durationSeconds) && result.durationSeconds > 0
            ? result.durationSeconds
            : null,
        roadSpans: [],
        jams: null,
        stepFree: result.stepFree ?? null,
        stepFreeNotice: result.stepFreeNotice ?? null,
        finalApproach: result.finalApproach ?? null,
        liveSteps: liveStepsFrom(route, result.steps),
        via: route.waypointStepIndex !== undefined ? via : null,
        origin: { lat: fix.lat, lng: fix.lng },
      };
    } catch {
      // 네트워크 예외·JSON 파싱 실패 — 잘린 응답과 구분되지 않으므로 재시도 가능으로 본다.
      return { ok: false, failure: "retryable" };
    }
  }, [kindFixed, locale]);

  /**
   * 새 정체 한 문장(E80 spec §5): 재조회 응답의 정체 중 지금 안내 경로 위·앞쪽이고 아는 정체와 겹치지 않는 가장 가까운 하나.
   * 풀린 정체는 말하지 않는다. 판정은 `newJamsAhead`(Kit `newCarJamsAhead` 미러), 호출부 규칙은 넷:
   * ① 정보는 Tmap만 센다(카카오 폴백 응답은 코드표·경로가 달라 오보) ② 기준선이 없으면 이번 정보를 말없이 기준선으로
   * ③ 응답을 기다리는 사이 이탈했으면 낡은 경로 기준이라 말하지 않는다 ④ 보류 중인 통지(톤 뒤 임박 명령 등)가 있으면
   * 밀어내지 않고 이번엔 건너뛴다 — 아는 정체에 넣지 않아 다음 재조회가 다시 판정한다. 버려지면 알린 하나를 되돌린다.
   */
  const announceNewJam = useCallback(
    (briefing: CarRouteBriefing) => {
      const jams = briefing.provider === "tmap" ? briefing.congestion?.jams : undefined;
      const route = routeRef.current;
      const state = guideRef.current;
      if (!jams || !route || !state || state.phase === "offRoute") return;
      const known = knownJamsRef.current;
      if (known === null) {
        knownJamsRef.current = jams.map(({ start, end }) => ({ start, end }));
        return;
      }
      const out = newJamsAhead({ polyline: route.polyline, totalMeters: route.totalMeters, d: state.d, known, fresh: jams });
      if (!out.nearest || reannounceTimerRef.current !== null) return;
      const added = out.known[out.known.length - 1];
      knownJamsRef.current = out.known;
      announce(carNewJamLine(out.nearest.jam, out.nearest.aheadMeters, t, prefersEnglish(locale)), () => {
        knownJamsRef.current = knownJamsRef.current?.filter((k) => k !== added) ?? null;
      });
    },
    [announce, locale, t],
  );

  /**
   * car ETA 갱신(§4.6): 현 위치→목적지 재조회의 totalTime을 그대로 잔여 ETA로
   * 쓴다(기하·안내 상태는 교체하지 않는다). 세대 일치 시에만 커밋, 실패는 조용히
   * 직전 값 유지(stale 판정은 updatedAt이 담당). 캡은 시작 조회를 포함해 10회(E80 위원장 판정 ②).
   */
  const refreshCarEta = useCallback(async () => {
    if (kindFixed !== "car" || !trackingRef.current) return;
    if (modeRef.current !== "detail") return;
    if (etaCallCountRef.current >= CAR_ETA_CALL_CAP) return;
    // 이탈 중 동결(§4.4): 낡은 경로 기준 ETA 갱신은 거짓이라 건너뛴다.
    if (guideRef.current?.phase === "offRoute") return;
    const gen = genRef.current;
    etaCallCountRef.current += 1;
    try {
      // ETA는 "현 위치 → 목적지" 재조회값이라 좌표가 낡으면 카운트다운이 멎는다
      // (6분 주기 10회가 전부 같은 출발점을 조회하게 된다). fail-closed: 실좌표를
      // 못 얻으면 이번 주기는 건너뛰고 직전 값을 유지한다(수동 위치로 재조회하지 않음).
      const fix = await awaitRealFix({ force: true });
      if (!fix) return;
      const target = destRef.current;
      const res = await fetch(
        `/api/route/car?origin=${fix.lat},${fix.lng}` +
          `&dest=${target.lat},${target.lng}&traffic=1`,
      );
      if (!res.ok) return;
      const body: unknown = await res.json();
      if (isOutOfCoverageBody(body)) return;
      const briefing = body as CarRouteBriefing;
      if (!Number.isFinite(briefing.durationSeconds) || briefing.durationSeconds <= 0) return;
      // 세대 3중 일치(§4.6): 세션 세대·추적 유지·상세 모드일 때만 커밋.
      if (gen !== genRef.current || !trackingRef.current || modeRef.current !== "detail") {
        return;
      }
      etaRef.current = {
        seconds: briefing.durationSeconds,
        updatedAt: performance.now() / 1000,
      };
      const route = routeRef.current;
      const state = guideRef.current;
      if (route && state) setProgress(progressOf(route, state));
      announceNewJam(briefing);
    } catch {
      // 조용히 직전 값 유지 — 반복 실패가 polite 채널을 점유하지 않는다(§4.6).
    }
  }, [announceNewJam, kindFixed, progressOf]);

  const clearEtaTimer = useCallback(() => {
    if (etaTimerRef.current !== null) {
      window.clearInterval(etaTimerRef.current);
      etaTimerRef.current = null;
    }
  }, []);

  /**
   * 사용자가 연 조회(시작·버튼 재조회)의 출발점 고지(A70 spec §2.3): 새 경로 첫 점이 `rerouteMaxDriftM` 밖이면 앞에 붙일
   * 문장, 아니면 null. 자동 재조회는 이 경로를 거부한다(아래 `autoReroute`). 방향은 북 기준 8방위 — 시작 순간엔 진행 방위
   * 관측이 대개 없고, 상태 줄에 남는 문장이 나중에 다시 읽혀도 참이어야 한다(A57).
   */
  const routeStartsAwayText = useCallback(
    (route: GuideRoute, from: { lat: number; lng: number }): string | null => {
      const gap = routeStartGapMeters(route, from);
      if (gap <= tuning.rerouteMaxDriftM) return null;
      return t("routeStartsAway", {
        direction: tWhereAmI(`direction.${routeStartCompass(route, from)}`),
        distance: formatDistance(Math.round(gap)),
      });
    },
    [t, tWhereAmI, tuning],
  );

  /**
   * 세션의 최종 접근 상태를 새 경로 기준으로 되돌린다(시작·재조회·중지 공용). 진입 서술이 있을 경로면
   * 신호 횡단보도를 미리 조회한다(E95 ⑤ — 진입 순간에 부르면 종점에서 결과를 기다리는 침묵이 생긴다).
   */
  const resetFinalApproach = useCallback((geometry: FinalApproachGeometry | null, route: GuideRoute | null) => {
    inFinalApproachRef.current = false;
    briefNearSinceRef.current = null;
    finalApproachGeoRef.current = geometry;
    finalIntroSpokenRef.current = false;
    lastFinalTickAtRef.current = null;
    const points = route?.polyline.points ?? [];
    if (!geometry || geometry.bearingUnavailable === "tooClose" || points.length < 2) {
      approachCrossingRef.current?.ctrl?.abort();
      approachCrossingRef.current = null;
      return;
    }
    const end = points[points.length - 1];
    const dest = destRef.current;
    const key = `${end.lat.toFixed(5)},${end.lng.toFixed(5)}|${dest.lat.toFixed(5)},${dest.lng.toFixed(5)}`;
    const prev = approachCrossingRef.current;
    if (prev && prev.key === key && prev.state !== "failed") return;
    prev?.ctrl?.abort();
    const ctrl = new AbortController();
    const entry: NonNullable<typeof approachCrossingRef.current> = {
      key,
      state: "pending",
      ctrl,
    };
    approachCrossingRef.current = entry;
    void fetchApproachCrossing(end, { lat: dest.lat, lng: dest.lng }, ctrl).then((state) => {
      entry.state = state;
      entry.ctrl = null;
    });
  }, []);

  /**
   * 최종 접근 거리 사다리(§3.6). ⚠ **정확도가 좋아도 헤지를 빼지 않는다** — 보고 정확도
   * 5.4m에 실오차 36.5m인 실측이 있다(일반 안내 `confidenceDistance`와 갈리는 지점).
   * 임계 비교는 반올림 전 원거리로 한다.
   */
  const approachDistance = useCallback(
    (meters: number, accuracy: number): string => {
      const base = formatDistance(Math.round(meters));
      return accuracy <= 20
        ? t("approx", { distance: base })
        : t("rough", { distance: base });
    },
    [t],
  );

  /**
   * 주기 통지 한 문장. 방향을 모르면 거리만 남긴다(빈 문자열 보간 금지 —
   * "…, , 16미터"처럼 구분자가 겹친다).
   *
   * ⚠ 15초마다 반복되는 통지인데도 완성 문장인 것은 **일관성 우선 판정**이다
   * (위원장 2026-08-09). 실보행에서 길게 느껴지면 이 한 줄만 되돌린다.
   */
  const approachDetail = useCallback(
    (distance: string, direction: string | null): string =>
      direction
        ? t("finalApproachTick", { direction, distance })
        : t("finalApproachTickNoDir", { distance }),
    [t],
  );

  /**
   * 주기 통지 문장. ⚠ **진입 서술은 이 함수를 쓰지 않는다** — §3.6 사다리의
   * "≤15m 수치 생략" 행은 **fix에서 온 거리의 잡음**을 전제하는데, 진입 서술이 말하는
   * `offsetMeters`는 폴리라인에서 정적으로 계산된 값이라 그 전제가 성립하지 않는다
   * (iOS `GuideText.finalApproachEnter`/`finalApproachTick` 분리와 동형 — 종전에는
   * 웹만 한 함수를 공유해 오프셋 10~15m 진입 서술에서 거리를 통째로 빼먹었다).
   */
  const approachTick = useCallback(
    (meters: number, accuracy: number, direction: string | null): string => {
      if (meters <= ARRIVE_M) {
        return direction
          ? t("finalApproachNearDir", { direction })
          : t("finalApproachNear");
      }
      return approachDetail(approachDistance(meters, accuracy), direction);
    },
    [approachDetail, approachDistance, t],
  );

  /**
   * 최종 접근 fix 처리(§3.4). 거리는 항상 **현재 fix → 목적지 직선거리**다 —
   * `offsetMeters`는 진입 서술에서만 쓰고 재사용하지 않는다.
   *
   * ⚠ **시간 상한을 두지 않는다.** 종료 조건은 거리(도착)와 사용자의 중지뿐이다.
   * ⚠ 주기 통지에는 방향이 없다: `GeolocationCoordinates`에 `heading`은 있으나 정확도
   * 필드가 없어 품질 게이트(`courseStep`)를 통과할 수 없다(§3.5 검토 #32). 이것은
   * 플랫폼 사실이며, **진입 서술의 방향은 서버가 준 정적 기하라 웹에서도 나온다.**
   */
  const stepFinalApproach = useCallback(
    (fix: GuideFix, motion: MotionState, now: number) => {
      // ⚠ **신뢰 불가 fix에서는 거리·방향을 말하지 않는다**(§3.0 unreliable 최우선
      //   불변식). 이 경로는 리듀서를 타지 않으므로(§3.0 소유권) 리듀서의 uncertain
      //   게이트가 여기엔 없다 — 그 대가로 정확도 판정을 이 층이 직접 져야 한다.
      //   없으면 튄 fix가 도착 반경을 만족해 "도착했습니다"로 세션을 끝낼 수 있다.
      //   주기 시각도 갱신하지 않는다: 정지·유지이지 리셋이 아니다(§4).
      if (!(fix.accuracy > 0) || fix.accuracy > UNCERTAIN_ACCURACY_M) {
        emitTone(
          {
            unreliable: true,
            priorityTone: null,
            eventOwned: false,
            trend: null,
            arrived: false,
            rebaseTrend: false,
          },
          now,
        );
        return;
      }
      const distance = haversineMeters(
        fix.lat,
        fix.lng,
        destRef.current.lat,
        destRef.current.lng,
      );
      // 자동차는 부근에 서는 것이 도착이다(Kit 동형) — 도보 기준이면 역 앞 차로를 지나치기만 해도 도착이 된다.
      const arrived =
        kindFixed === "car"
          ? carArrivalStep(distance, fix.accuracy, motion)
          : walkFinalApproachArrived(distance, fix.accuracy);
      emitTone(
        {
          unreliable: false,
          priorityTone: null,
          eventOwned: false,
          trend: {
            distance,
            deadBand: Math.max(BASE_DEAD_BAND_M, fix.accuracy),
            deadBandFloor: fix.accuracy,
            motion,
            closerIntervalSeconds,
          },
          arrived,
          rebaseTrend: false,
        },
        now,
      );

      // ⚠ **진입 배치 서술이 도착보다 앞이다.** 뒤에 두면 오프셋 10~15m 구간에서
      //   진입 fix가 이미 도착 반경 안이라 배치 서술이 한 번도 나가지 않은 채 세션이
      //   끝난다 — 방향을 못 들은 채 "도착했습니다"만 듣는 것이 이번 작업이 고치려던
      //   증상 그 자체다(독립 리뷰 검출). 도착은 다음 fix(약 1초 뒤)가 낸다.
      const geometry = finalApproachGeoRef.current;
      if (!finalIntroSpokenRef.current && geometry) {
        // 신호 횡단보도는 진입 때 이미 온 결과만 읽는다 — 기다리지 않는다(진입 fix가 마지막 usable fix일 수 있다).
        const crossing = approachCrossingRef.current;
        finalIntroSpokenRef.current = true;
        lastFinalTickAtRef.current = now;
        const bearing = geometry.relativeBearing;
        // 진입 서술은 항상 수치를 낸다(§3.3) — `approachTick`의 "근처" 축약을 타지 않는다.
        const distance = approachDistance(geometry.offsetMeters, fix.accuracy);
        // 방향을 알면 "왼쪽으로 … 가면 {목적지}입니다", 모르면 "{목적지}까지 …입니다".
        // 목적지가 문장 끝에서 `입니다`/`까지`에 붙으므로 임의 고유명사여도 조사가
        // 걸리지 않는다 — 이 어순을 고른 이유다(spec §2).
        const approach =
          bearing !== undefined
            ? t("finalApproachToDest", {
                direction: t(DIRECTION_TO_KEY[relativeDirection(bearing)]),
                distance,
                dest: destRef.current.name,
              })
            : t("finalApproachToDestNoDir", {
                dest: destRef.current.name,
                distance,
              });
        // 「신호 증거 있음」만 말한다 — 없음·모름·실패·아직 안 옴은 침묵(spec 2026-12-05 §2.3).
        const base = `${t("finalApproachRouteEnd")} ${approach}`;
        const text = crossing?.state === "signal" ? `${base} ${t("finalApproachSignalCrossing")}` : base;
        rememberGuidance(text);
        // 하단 2행 윗줄 = 기존 최종 접근 문형(§4.2 우선순위 2 — 이 층이 행을 소유).
        setLiveRowsIfChanged({ top: text, next: null, crossing: null });
        announce(text);
        return;
      }

      if (arrived) {
        const text = arrivalTextRef.current ?? t("arrived");
        rememberGuidance(text);
        // ⚠ `stopRef`가 아니라 `sessionStopRef`를 쓴다. `stopRef`는 매 렌더 대입되는데,
        // 훅 인자로 캡처된 값을 나중에 수정하는 것을 React Compiler가 막는다
        // (react-hooks/immutability). `sessionStopRef`는 생성 후 읽기만 한다.
        arrivedRef.current = true;
        sessionStopRef.current();
        arrivedRef.current = false;
        announce(text);
        // 종료 통지는 도착 문장 커밋 **뒤**(A25 spec §6) — 부모가 같은 턴에 다음 세션을 시작해도
        // 도착 문장이 뒤에 오지 않는다.
        onSessionEndRef.current?.("arrived");
        return;
      }

      // 진입 서술이 없는 진입(기하 없음)은 null이라 그 자리에서 첫 통지가 난다(Kit 동형).
      const last = lastFinalTickAtRef.current;
      if (last !== null && now - last < FINAL_INTERVAL_S) return;
      lastFinalTickAtRef.current = now;
      const text = approachTick(distance, fix.accuracy, null);
      rememberGuidance(text);
      setLiveRowsIfChanged({ top: text, next: null, crossing: null });
      announce(text);
    },
    [
      announce,
      // `approachDetail`은 이제 `approachTick` 안에서만 쓰인다 — 진입 서술이 문구를
      // 직접 조립하도록 바뀌면서 이 콜백의 직접 의존에서 빠졌다.
      approachDistance,
      approachTick,
      closerIntervalSeconds,
      emitTone,
      kindFixed,
      rememberGuidance,
      setLiveRowsIfChanged,
      t,
    ],
  );

  const stepBrief = useCallback(
    (fix: GuideFix, motion: MotionState, now: number) => {
      const result = beaconStep(beaconRef.current, fix, destRef.current);
      beaconRef.current = result.state;
      // 뒤에 구간이 있는 도보는 경로를 받지 못해도 15m 안에서 도착한다(E97 §14, 역 바로 앞에서 시작하면 경로가 없다). 한 번의
      // 위치로는 열지 않는다: 이탈 중 도착 창(A70)과 같은 조건이 같은 시간 이어져야 하고, 도착은 다음 fix부터 최종 접근이 낸다.
      const near =
        leadsToNextRef.current &&
        tuning.offRouteArrivalEntry &&
        offRouteArrivalQualifies(haversineMeters(fix.lat, fix.lng, destRef.current.lat, destRef.current.lng), fix.accuracy);
      briefNearSinceRef.current = near ? (briefNearSinceRef.current ?? now) : null;
      if (briefNearSinceRef.current !== null && now - briefNearSinceRef.current >= OFF_ROUTE_ARRIVAL_HOLD_S) {
        inFinalApproachRef.current = true;
        finalIntroSpokenRef.current = true;
        lastFinalTickAtRef.current = now;
        return;
      }
      const weak = result.announce.kind === "weak";
      // 도착 톤 소유는 존 진입 1회뿐이다(리듀서 래치는 음성만 막는다).
      const nearbyEntry = result.announce.kind === "nearby" && result.announce.speak;
      // 톤 계층 입력 조립(간략 3단계: 신뢰 불가 → 도착 → 추세).
      emitTone(
        {
          unreliable: weak,
          priorityTone: nearbyEntry ? "nearby" : null,
          eventOwned: false,
          trend: weak
            ? null
            : {
                distance: result.announce.distance,
                deadBand: Math.max(BASE_DEAD_BAND_M, fix.accuracy),
                // 감쇠 하한은 그 fix의 정확도다 — 정확도보다 작은 변화는 아무리
                // 오래 기다려도 추세가 아니라 지터다.
                deadBandFloor: fix.accuracy,
                motion,
                closerIntervalSeconds,
              },
          arrived: result.state.nearby,
          rebaseTrend: false,
        },
        now,
      );
      // weak가 연속되면 재방출하지 않는다(polite live region 스팸 방지).
      if (weak && prevKindRef.current === "weak") return;
      prevKindRef.current = result.announce.kind;
      const text = briefText(result.announce, tBeacon);
      announce(text);
      if (text && result.announce.speak) rememberGuidance(text);
    },
    [announce, closerIntervalSeconds, emitTone, rememberGuidance, tBeacon, tuning],
  );

  /**
   * E69: 자동 판정이 손을 든 순간 버튼 래치를 세운다. 조회 실패·예산(ⓐⓑ)은 한 문장(회차에 한 번 — 재무장으로 실패가 되풀이돼도),
   * 정지(ⓒ)는 침묵. 포커스는 옮기지 않는다.
   */
  const raiseRerouteButton = useCallback(
    (speak: boolean) => {
      if (!rerouteGaveUpRef.current) {
        rerouteGaveUpRef.current = true;
        setRerouteGaveUp(true);
      }
      if (!speak || rerouteGaveUpSpokenRef.current) return;
      rerouteGaveUpSpokenRef.current = true;
      announce(t("rerouteAutoGaveUp"));
    },
    [announce, t],
  );

  const stepDetail = useCallback(
    (fix: GuideFix, route: GuideRoute, state: GuideState, motion: MotionState, now: number) => {
      // 방위 축은 위치 이력 유도라 웹에서도 켜진다(spec §4 재설계) — 관측은 리듀서
      // 내부 유도기가 fix 이력에서 만들고 플랫폼은 주입할 수 없다. 단 iOS 로그로만
      // 검증됐으므로 웹 실보행 검증은 spec §7 3단계 관측 항목이다.
      const result = guideStep(state, fix, route, now, tuning);
      guideRef.current = result.state;
      // 경유지 도착선 통과는 **감지(W1) 전이**에서 기록한다 — 발화가 임박 큐에 밀려 한 fix 늦어도(W2) 그 사이
      // 착지한 재조회를 폐기하고, 이후 재조회는 출발→도착이다(iOS `waypoint = nil` 동형, 코드 리뷰 L2).
      if (!state.waypointReached && result.state.waypointReached) {
        excludedViaRef.current = routeViaRef.current;
        viaPassedRef.current = true;
      }
      setOffRoute(result.state.phase === "offRoute");
      // E69: 이탈 회차가 새로 시작되면 버튼 래치를 내리고, 벗어난 채 정지가 30초 이어지면 조용히 세운다.
      if (result.event?.kind === "offRoute" && result.event.notice === "confirm") {
        rerouteGaveUpRef.current = false;
        rerouteGaveUpSpokenRef.current = false;
        setRerouteGaveUp(false);
        offRouteStillSinceRef.current = null;
      }
      // 리듀서 국면이 돌아가기인 fix만 센다 — uncertain·reacquiring(정확도 악화·공백)에서 비워 끊긴 시간을 정지로 세지 않는다.
      if (result.state.phase === "offRoute") {
        const still = rerouteStillStep(offRouteStillSinceRef.current, fix.stopped, now);
        offRouteStillSinceRef.current = still.since;
        if (still.reached) raiseRerouteButton(false);
      } else {
        offRouteStillSinceRef.current = null;
      }
      setProgress(progressOf(route, result.state));
      // 돌아가기 국면의 상태 행 문장(E63) — 아래 하단 2행 갱신보다 먼저(같은 fix의 윗줄이 이 문장이어야 한다). 벗어난 쪽만
      // 둔다(위원장 판정 2026-10-04): 시계 방향·"뒤로 도세요"는 그 순간의 진행 방위 기준이라 나중에 읽으면 거짓이 된다.
      if (result.event?.kind === "offRoute") {
        offRouteLineRef.current = offRouteSideText(result.event.side, t);
      }
      // 하단 2행(spec 2026-08-11, car는 K2 §7·E56): 이탈 복귀·재획득은 리듀서가 d를 재구성한
      // 지점이다 — 투영이 새 기준에 정렬됐으므로 램프인 기준점·클램프를 리셋한다.
      if (result.event?.kind === "backOnRoute" || result.event?.kind === "reacquired") {
        liveBaselineDRef.current = result.state.d;
        liveRowsStateRef.current = null;
      }
      // 매 fix 갱신 — 상태 국면(uncertain·offRoute)도 리듀서가 행을 소유한다.
      refreshLiveRows(result.state);
      if (
        kindFixed === "car" &&
        (result.state.phase === "following" || result.state.phase === "bundle")
      ) {
        // car "현재 도로" 행(E56) — 진행거리를 믿을 수 있는 국면에서만 옮긴다(iOS 동형).
        // 같은 이름이면 같은 문자열이라 React가 갱신을 건너뛴다(재낭독 없음).
        setCurrentText(currentRoadLine(result.state.d));
      }

      // 톤 계층 입력 조립(상세 4단계). ⚠ 종전의 "무이벤트 fix마다 3초 tick 하트비트"는
      // 폐기됐다(2026-08-08 — 같은 소리가 간략에서는 정체를 뜻해 한 소리에 두 뜻이 있었다).
      // 그 자리를 추세 축이 대신하므로 별도 중재가 필요 없다. 지금 tick은 나들이 10m 비프
      // 전용이고 안내 세션은 정지 fix에 소리를 내지 않는다(E55).
      const phase = result.state.phase;
      const remaining = Math.max(0, route.totalMeters - result.state.d);
      // 투영 점프 판정은 리듀서 소유다(A10 — `GuideTuning.maxSpeedMps` 주석). 튄 fix의
      // 진입 확정은 리듀서가 6b에서 이미 한 fix 미뤘으므로 여기서 사후 거부하지 않는다 —
      // 종전의 커밋 후 거부는 phase만 finalApproach로 잠긴 세션 영구 정지를 만들었다.
      const jumped = result.projectionJumped === true;
      // 최종 접근 진입은 **톤 조립 앞에서** 갈라진다. 이 fix의 소유권이 통째로 넘어가므로
      // 상세 톤 입력을 조립하면 안 된다 — `emitTone`은 톤 상태를 전진시켜서 한 fix에
      // 두 번 부르면 전이가 두 번 일어난다.
      if (result.event?.kind === "finalApproachEnter") {
        setProgress(null);
        // 스텝은 전부 소화됐다 — 낡은 도로 이름이 "현재 도로" 행에 남는 것을 막는다
        // (iOS beginFinalApproach 미러, 리뷰 HIGH 반영).
        setCurrentText(null);
        // 하단 2행: 윗줄 소유권이 최종 접근 층으로 넘어간다(§4.2 우선순위 2).
        // 아랫줄은 비운다 — 스텝 예고는 전부 소화됐다.
        liveRowsStateRef.current = null;
        setLiveRowsIfChanged({ top: null, next: null, crossing: null });
        clearEtaTimer(); // 최종 접근 중 ETA 재조회는 무의미(자원 위생)
        rebaseForAxisChange(); // 경로 거리 → 직선거리
        // ⚠ 오프셋이 하한 미만이면(`tooClose`) 종점 도달이 곧 목적지 도착이라
        //   최종 접근을 건너뛴다(§3.2). 말할 배치가 없는데 진입 서술을 내면
        //   "약 8미터" 다음에 곧바로 도착이 붙어 잉여다.
        const usableGeometry =
          finalApproachGeoRef.current?.bearingUnavailable === "tooClose" ? null : finalApproachGeoRef.current;
        if (usableGeometry === null && !leadsToNextRef.current) {
          // 기하가 없으면(구버전 응답) 말할 배치 정보가 없다. 종전 인계 그대로
          // 간략(비콘)으로 넘겨 거리 추적만 남긴다 — 침묵보다 낫다.
          modeRef.current = "brief";
          setMode("brief");
          prevKindRef.current = null;
          setOffRoute(false);
          // ⚠ 자동 강등에도 상시 표시가 필요하다(설계 리뷰 #5): 종전 `straightLineNote`가
          // 이 자리를 덮고 있었고, 사유 문장만 시작 실패에 달면 인계 세션은 표시가 빈다.
          setDegrade("handoff");
          return;
        }
        // 너무 가까운 기하는 「없음」으로 둔다 — 남기면 말할 배치가 없는 진입 서술이 나간다(Kit 동형).
        finalApproachGeoRef.current = usableGeometry;
        inFinalApproachRef.current = true;
        finalIntroSpokenRef.current = false;
        lastFinalTickAtRef.current = null;
        // 진입이 소유권을 넘겼으면 **같은 fix로** 첫 발화를 낸다. 다음 fix를 기다리면
        // 종점에 선 채 수 초 침묵하고, 그 침묵이 이번에 고치려는 증상이다.
        stepFinalApproach(fix, motion, now);
        return;
      }
      // 이탈 중 도착 창 — 두 번째 입구(A70 spec §4.2). 종점 진입과 같은 정리를 하되 셋이 다르다: 종점 기하 서술은 이탈 중엔
      // 거짓이라 내지 않고(서술 래치를 "냈음"으로), 기하가 없어도 간략 인계로 빠지지 않으며(이미 목적지 30m 안), 진입 fix에서
      // 도착을 판정하지 않고 「목적지 근처입니다」 한 번(설계 리뷰 high ② — 단발 fix로 도착을 선언하지 않는다). 이탈 표시는
      // 국면이 finalApproach라 위 `setOffRoute`가 이미 내렸다. 진행 중 자동 조회는 세대를 올려 채택을 막는다.
      if (result.event?.kind === "nearDestination") {
        setProgress(null);
        setCurrentText(null);
        liveRowsStateRef.current = null;
        clearEtaTimer();
        rebaseForAxisChange();
        autoRerouteGenRef.current += 1;
        // 회차 래치도 내린다(iOS·안드로이드와 같은 표면 상태 — 국면이 finalApproach라 화면엔 어차피 서지 않는다, 리뷰 m7).
        rerouteGaveUpRef.current = false;
        rerouteGaveUpSpokenRef.current = false;
        setRerouteGaveUp(false);
        inFinalApproachRef.current = true;
        finalIntroSpokenRef.current = true;
        lastFinalTickAtRef.current = now;
        const text = t("finalApproachNear");
        rememberGuidance(text);
        setLiveRowsIfChanged({ top: text, next: null, crossing: null });
        announce(text);
        return;
      }
      // 경유지 도착(N4): 이후 재조회는 경유지를 싣지 않는다(iOS `waypoint = nil` 동형). 도착 종은
      // 리듀서가 내지 않으므로 여기서 우선 톤으로 얹는다(iOS `playTone(.nearby)` 동형).
      const waypointReached = result.event?.kind === "waypointReached";
      // 추세 축은 정상 추종에서만 유효하다(이탈 중 잔여 거리는 낡은 투영이다).
      const trendable = (phase === "following" || phase === "bundle") && !jumped;
      emitTone(
        {
          unreliable: phase === "uncertain" || phase === "reacquiring",
          priorityTone: waypointReached ? "nearby" : result.tone,
          eventOwned: result.event !== null,
          trend: trendable
            ? {
                distance: remaining,
                // 상세는 정확도로 스케일하지 않는다(투영 안정성이 오차 축이다).
                deadBand: DETAIL_DEAD_BAND_M,
                deadBandFloor: DETAIL_DEAD_BAND_FLOOR_M,
                motion,
                closerIntervalSeconds,
              }
            : null,
          arrived: false,
          rebaseTrend: false,
        },
        now,
      );

      if (!result.event) return;
      if (result.event.kind === "offRoute") {
        if (result.event.notice === "confirm") offRouteSpokenRef.current = false;
      } else if (result.event.kind === "backOnRoute") {
        autoRerouteGenRef.current += 1; // 복귀 = 자동 재조회 근거 소멸(진행 중 조회의 채택 차단)
      } else if (result.event.kind === "rerouteNeeded") {
        autoRerouteRef.current();
      }
      const text = eventText(result.event, route, result.state.d);
      if (!text) return;
      announce(text);
      if (result.event.kind === "offRoute") offRouteSpokenRef.current = true;
      // 되읽기에는 거리 머리말 없는 원문을 둔다 — "약 20m 앞"은 그 순간에만 참이다(2026-10-03).
      if (isGuidanceEvent(result.event.kind)) {
        rememberGuidance(
          result.event.kind === "announceSteps" ? unitText(route, result.event.indices, t) : text,
        );
      }
      // ⚠ 실행 안내 이벤트로 화면 행을 갱신하지 않는다(실보행 라운드1 정정) —
      //   이 이벤트는 경계 30m 전 선행 + 1회 래치라 "지금 구간"과 어긋난다. 행은
      //   위의 상태 유도 세팅이 소유한다.
    },
    [
      announce,
      clearEtaTimer,
      closerIntervalSeconds,
      currentRoadLine,
      setDegrade,
      emitTone,
      eventText,
      kindFixed,
      refreshLiveRows,
      setLiveRowsIfChanged,
      stepFinalApproach,
      progressOf,
      raiseRerouteButton,
      rebaseForAxisChange,
      rememberGuidance,
      t,
      tuning,
    ],
  );

  const handleFix = useCallback(
    (pos: GeolocationPosition) => {
      if (!mountedRef.current || !trackingRef.current) return;
      const now = performance.now() / 1000;
      // 모든 fix에서 갱신한다(거리 미분 폴백이 직전 표본을 쓴다).
      const motion = judgeMotion(pos, now);
      const fix: GuideFix = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        // 멈추면 침묵(E62 판정 3) — `speedUnknown`은 정지가 아니다(E55 3-state).
        stopped: motion === "stopped",
      };
      lastFixRef.current = fix;
      lastFixAtRef.current = now;
      // 최종 접근은 모드보다 앞이다 — 이 국면의 발화 소유자는 이 층 하나뿐이라
      // 경로 리듀서도 비콘 리듀서도 이 fix를 보지 않는다(§3.0 소유권 계약).
      if (inFinalApproachRef.current) {
        stepFinalApproach(fix, motion, now);
        return;
      }
      const route = routeRef.current;
      const state = guideRef.current;
      if (modeRef.current === "detail" && route && state) {
        stepDetail(fix, route, state, motion, now);
        return;
      }
      // 시작 경로 조회 대기 중에는 간략 리듀서에 태우지 않는다(iOS 동형): 곧 나올
      // 상세 시작 요약과 이중 발화가 된다. `judgeMotion`은 위에서 이미 지났으므로
      // 도플러 표본은 끊기지 않고, 비콘 앵커는 상세 확정 시 어차피 재기준화된다.
      // 조회가 실패하면 이 플래그가 풀리며 다음 fix부터 간략 안내가 정상 동작한다.
      if (awaitingRouteRef.current) return;
      // ⚠ 위치를 되찾으면 `noLocation` 표시를 내린다(리뷰 검출). `watchPosition`은 시작 조회
      // 실패 뒤에도 살아 있어 다음 fix부터 거리를 또박또박 안내하는데, 패널은 "현재 위치를
      // 확인하지 못했습니다"를 계속 들고 있었다 — 상시 표시가 유일한 신호인 사용자에게
      // 그 모순은 반증 불가다. 경로는 여전히 없으므로 사유는 `retryable`로 내려간다
      // (다시 시작하면 조회가 다시 돈다). 새 정보가 아니므로 통지는 하지 않는다.
      if (degradeRef.current === "noLocation") setDegrade("retryable", { announce: false });
      stepBrief(fix, motion, now);
    },
    [judgeMotion, setDegrade, stepBrief, stepDetail, stepFinalApproach],
  );

  const clearWatch = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== "undefined" &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = null;
  }, []);

  const handleError = useCallback(
    (err: GeolocationPositionError) => {
      if (!mountedRef.current) return;
      if (err.code === err.PERMISSION_DENIED) {
        clearWatch();
        trackingRef.current = false;
        prevKindRef.current = null;
        void wakeLock.release();
        setStatus("denied");
        announce(tBeacon("denied"));
        onFailureRef.current?.(lastFixRef.current === null ? "start" : "running");
        return;
      }
      // POSITION_UNAVAILABLE·TIMEOUT: 추적 유지, 신호 약함만(전이 1회) 통지.
      if (prevKindRef.current === "weak") return;
      prevKindRef.current = "weak";
      announce(tBeacon("weak"));
    },
    [announce, clearWatch, tBeacon, wakeLock],
  );

  // 콜백을 ref로 우회 등록한다 — watchPosition에 넘긴 함수는 등록 시점 클로저에
  // 고정되므로, 로케일 전환 같은 재렌더가 옛 번역을 계속 쓰게 두지 않는다.
  // (갱신은 아래 단일 미러 effect에서 — 렌더 중 ref 쓰기 금지.)
  const handleFixRef = useRef(handleFix);
  const handleErrorRef = useRef(handleError);

  const stop = useCallback(() => {
    if (!trackingRef.current && watchIdRef.current === null) return;
    // 도착 종료는 도착 분기가 도착 문장을 커밋한 **뒤** 직접 통지한다(stop()이 live region을 비운다).
    if (!arrivedRef.current) onSessionEndRef.current?.("ended");
    genRef.current += 1;
    clearWatch();
    clearEtaTimer();
    releaseGuideSession(sessionStopRef.current);
    trackingRef.current = false;
    prevKindRef.current = null;
    void wakeLock.release();
    // 경로 데이터는 세션 메모리에만 둔다(스펙 §7.3) — 중지 시 폐기.
    beaconRef.current = INITIAL_BEACON_STATE;
    toneStateRef.current = INITIAL_TONE_LAYER_STATE;
    motionStateRef.current = INITIAL_MOTION_STATE;
    startedAtRef.current = null;
    guideRef.current = null;
    resetFinalApproach(null, null);
    routeRef.current = null;
    routeDurationRef.current = null;
    routeViaRef.current = null;
    excludedViaRef.current = null;
    viaPassedRef.current = false;
    roadSpansRef.current = [];
    knownJamsRef.current = null;
    etaRef.current = null;
    etaCallCountRef.current = 0;
    lastFixRef.current = null;
    lastFixAtRef.current = null;
    lastGuidanceRef.current = null;
    awaitingRouteRef.current = false;
    autoRerouteCountRef.current = 0;
    autoRerouteGenRef.current += 1;
    rerouteGaveUpRef.current = false;
    rerouteGaveUpSpokenRef.current = false;
    offRouteStillSinceRef.current = null;
    offRouteSpokenRef.current = false;
    offRouteLineRef.current = null;
    displayUnitsRef.current = [];
    liveStepsRef.current = [];
    liveRowsStateRef.current = null;
    liveBaselineDRef.current = 0;
    if (mountedRef.current) {
      setStatus("idle");
      setMode("brief");
      modeRef.current = "brief";
      setOffRoute(false);
      setRerouteGaveUp(false);
      setProgress(null);
      setCurrentText(null);
      setLiveRows({ top: null, next: null, crossing: null });
      setRerouting(false);
      clearDegrade();
      announce("");
    }
    playTone("stop", performance.now() / 1000);
  }, [announce, clearDegrade, clearEtaTimer, clearWatch, playTone, resetFinalApproach, wakeLock]);

  const start = useCallback(() => {
    if (!supported) {
      setStatus("unsupported");
      onFailureRef.current?.("start");
      return;
    }
    if (watchIdRef.current !== null) return;
    // 세션 단일성(§3.3): 다른 패널이 쥔 세션을 먼저 종료시킨 뒤 시작한다.
    claimGuideSession(sessionStopRef.current);
    genRef.current += 1;
    const gen = genRef.current;
    beaconRef.current = INITIAL_BEACON_STATE;
    toneStateRef.current = INITIAL_TONE_LAYER_STATE;
    motionStateRef.current = INITIAL_MOTION_STATE;
    // 첫 fix 대기도 워치독이 덮는다(기준을 세션 시작 시각으로).
    startedAtRef.current = performance.now() / 1000;
    guideRef.current = null;
    routeRef.current = null;
    routeDurationRef.current = null;
    routeViaRef.current = null;
    excludedViaRef.current = null;
    viaPassedRef.current = false;
    roadSpansRef.current = [];
    knownJamsRef.current = null;
    etaRef.current = null;
    etaCallCountRef.current = 0;
    lastFixRef.current = null;
    lastFixAtRef.current = null;
    lastGuidanceRef.current = null;
    lastStepFreeRef.current = null;
    prevKindRef.current = null;
    trackingRef.current = true;
    modeRef.current = "brief";
    setMode("brief");
    setOffRoute(false);
    setProgress(null);
    setStatus("tracking");
    clearDegrade();
    announce("");
    playTone("start", performance.now() / 1000);
    // 긴 톤 3종 사전 디코드(spec 2026-08-14 §6): 웹은 첫 재생이 fetch 왕복이라
    // 길이를 몰라, 프리로드 없이는 각 톤의 첫 발생에서 겹침 결함이 그대로 남는다.
    preload(["ahead", "warning", "nearby"]);
    void wakeLock.acquire();
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => handleFixRef.current(pos),
      (err) => handleErrorRef.current(err),
      WATCH_OPTS,
    );

    // 조회를 기다리는 동안 간략 발화를 보류한다(위 `awaitingRouteRef`).
    awaitingRouteRef.current = true;
    void (async () => {
      // 시작 조회는 정밀 재취득이다(§5) — 길찾기 조회 이후 이동해 있으면 낡은
      // 출발점 기하로 즉시 이탈·오투영이 난다.
      const fetched = await fetchGuideRoute(true);
      // ⚠ 세대가 어긋나면 **플래그를 건드리지 않고** 빠진다 — 이미 다음 세션의 것이다.
      if (gen !== genRef.current || !trackingRef.current || !mountedRef.current) return;
      // 이 세션이 맞다 — 성공·실패 어느 쪽이든 여기서 보류를 끝낸다(무한 억제 차단).
      awaitingRouteRef.current = false;
      // 출구 인계(E84): 첫 시작류 통지가 출구 문장부터 말한다. 없으면 null이라 아래 문장은 종전과 바이트 동일하다.
      const exitLead =
        kindFixed === "walk" && exitLeadRef.current && !exitLeadUsedRef.current
          ? t("exitLeadStart", { exit: exitLeadRef.current })
          : null;
      exitLeadUsedRef.current = true;
      if (!fetched.ok) {
        // 경로가 없으면 경로 기반 계단 판정도 없다(3-state). 복구된 상세가 열화면
        // 그때 다시 통지된다 — 새 경로에 대한 새 판정이므로 반복이 아니다.
        lastStepFreeRef.current = null;
        // 조용한 강등 금지. ⚠ 모드 이름이 아니라 **사유와 동작**을 말한다(E16 축2 §A2) —
        // 이름을 주면 고를 수 있는 모드로 읽힌다([[degraded-guidance-gets-no-mode-name]]).
        // 경유지 경로가 없어(`unavailable`) 간략(목적지 직선) 안내로 내려가면 강등 문장을 **경유지 문장 하나로
        // 대체**한다(N4 문안 위원장 확정 2026-09-26) — 화면엔 경유지가 남아 있어 말하지 않으면 거짓이 되고,
        // 강등 문장("이 목적지까지의 경로를 찾지 못했습니다")을 앞에 두면 실패 대상을 목적지로 잘못 짚으며
        // "안내합니다"가 두 번 이어진다. 원인절이 참인 사유(`unavailable`)에서만 낸다 — 위치·네트워크·커버리지
        // 실패에 붙이면 거짓 원인이 된다(a11y 감사 #1). 이름은 괄호 안이라 조사를 붙이지 않는다.
        // 실제로 실어 보낸 경유지만 말한다(자동차 조회는 싣지 않는다, 요청 뒤 바뀐 입력은 읽지 않는다).
        const droppedVia = fetched.failure === "unavailable" ? (fetched.via ?? null) : null;
        if (droppedVia) {
          excludedViaRef.current = droppedVia;
          setDegrade(fetched.failure, { announce: false });
          announce(tDirections("viaDropped", { label: droppedVia.label, dest: destRef.current.name }));
        } else if (exitLead) {
          setDegrade(fetched.failure, { announce: false });
          announce(`${exitLead} ${degradeMessage(fetched.failure)}`);
        } else {
          setDegrade(fetched.failure);
        }
        return;
      }
      const { route } = fetched;
      // 상세가 섰다 — 강등 문구를 지운다(설계 리뷰 #6: 복구 전이가 정의돼야 패널이 낡지 않는다).
      clearDegrade();
      routeDurationRef.current = fetched.durationSeconds;
      routeViaRef.current = fetched.via;
      roadSpansRef.current = fetched.roadSpans;
      // 시작 조회가 본 정체가 아는 정체의 기준선이다 — 새로 생긴 것만 주행 중에 말한다(E80 §5).
      knownJamsRef.current = fetched.jams?.map(({ start, end }) => ({ start, end })) ?? null;
      // 하단 2행 표시 유닛은 경로와 수명이 같다 — commitDetail(refreshLiveRows)보다 앞.
      displayUnitsRef.current =
        fetched.liveSteps.length > 0 ? buildDisplayUnits(fetched.liveSteps) : [];
      liveStepsRef.current = fetched.liveSteps;
      if (kindFixed === "car") {
        // 시작 조회가 ETA 1회차(§4.6 — 캡은 시작·주기·수동 재조회 전부 포함).
        etaCallCountRef.current = 1;
        etaRef.current =
          fetched.durationSeconds !== null
            ? { seconds: fetched.durationSeconds, updatedAt: performance.now() / 1000 }
            : null;
        clearEtaTimer();
        etaTimerRef.current = window.setInterval(() => {
          void refreshCarEta();
        }, CAR_ETA_INTERVAL_MS);
      }
      const now = performance.now() / 1000;
      resetFinalApproach(fetched.finalApproach, route);
      const init = initialGuideState(route, now, {
        hasFinalApproachGeometry: fetched.finalApproach !== null,
      });
      commitDetail(route, init.state);
      const first = unitText(route, init.firstIndices, t);
      rememberGuidance(first);
      const notice = consumeStepFreeNotice(fetched.stepFree, fetched.stepFreeNotice);
      // 요약과 첫 안내는 한 문장으로 — 두 통지가 경합하면 앞의 것이 잘린다(스펙 §5.3).
      // E40: 시작 통지가 목적지를 말한다(iOS `GuideText.start`·`carStart` 미러).
      // ⚠ **`destRef.current`를 읽는다**(원시 `dest`가 아니라) — 이 콜백은 목적지가 바뀐 렌더에서
      // 재생성되지 않아 직전 목적지 이름을 부른다. 하필 E40이 만든 유일한 목적지 채널이다
      // (code-quality 리뷰 2026-09-12). 같은 파일의 다른 4자리도 전부 `destRef.current`다.
      const summary = t(kindFixed === "car" ? "carStart" : "detailStart", {
        dest: destRef.current.name,
        count: route.steps.length,
        distance: formatDistance(route.totalMeters),
        first,
      });
      // 출발점 고지(A70 §2.3)가 맨 앞 — 첫 문장이 "경로가 여기서 시작하지 않는다"를 말한다. 계단 회피 문장은 그다음이다
      // (세션 전체에 걸린 조건이라 걷기 전에 들어야 한다).
      const away = routeStartsAwayText(route, fetched.origin);
      announce([exitLead, away, notice, summary].filter((x): x is string => x !== null).join(" "));
    })();
  }, [
    announce,
    clearDegrade,
    degradeMessage,
    setDegrade,
    clearEtaTimer,
    commitDetail,
    consumeStepFreeNotice,
    kindFixed,
    fetchGuideRoute,
    playTone,
    preload,
    refreshCarEta,
    rememberGuidance,
    resetFinalApproach,
    routeStartsAwayText,
    supported,
    t,
    tDirections,
    wakeLock,
  ]);

  const announceProgress = useCallback(() => {
    const route = routeRef.current;
    const state = guideRef.current;
    // 낡은 fix로 직선거리를 단정하지 않는다(3-state — 신호 끊긴 뒤의 거짓 정밀 차단).
    const fixAge =
      lastFixAtRef.current !== null
        ? performance.now() / 1000 - lastFixAtRef.current
        : Infinity;
    const fix = fixAge <= PROGRESS_FIX_MAX_AGE_S ? lastFixRef.current : null;
    const straight = fix
      ? formatDistance(
          haversineMeters(fix.lat, fix.lng, destRef.current.lat, destRef.current.lng),
        )
      : null;
    if (modeRef.current !== "detail" || !route || !state) {
      // 간략 모드의 진행 상황은 목적지 직선거리 하나다(스펙 §4.2).
      announce(straight ? tBeacon("first", { distance: straight }) : t("noGuidanceYet"));
      return;
    }
    const total = formatDistance(Math.max(0, route.totalMeters - state.d));
    if (state.phase === "offRoute") {
      announce(
        straight
          ? t("progressOffRoute", { distance: straight })
          : t("offRoute"),
      );
      return;
    }
    if (state.phase === "finalApproach") {
      // 경로 잔여는 이 국면에서 의미가 없다(이미 종점을 지났고 state가 동결된다).
      // 정직한 값은 목적지 직선거리뿐이고, 없으면 마지막 안내를 되돌린다
      // (iOS GuideText.progress .finalApproach 미러, 리뷰 HIGH 반영 — 종전에는
      // 이 국면이 following으로 흘러 동결 시점 기준 "{dest}까지 0m"류가 나갔다).
      announce(
        straight
          ? t("progressFinalApproach", { distance: straight })
          : t("progressUncertain", {
              last: lastGuidanceRef.current ?? t("noGuidanceYet"),
            }),
      );
      return;
    }
    if (state.phase === "uncertain" || state.phase === "reacquiring") {
      announce(
        t("progressUncertain", {
          last: lastGuidanceRef.current ?? t("noGuidanceYet"),
        }),
      );
      return;
    }
    // car 병기(§4.7): 현재 링크 도로명 + 진행 + ETA 오래됨(3-state — 갱신 실패의
    // 침묵을 여기서 보상). following·bundle 공통(iOS와 통일 — 리뷰 드리프트 반영).
    const wrapCar = (base: string): string => {
      if (kindFixed !== "car") return base;
      const road = roadNameAt(roadSpansRef.current, state.d);
      const eta = etaRef.current;
      const etaAgeS = eta ? performance.now() / 1000 - eta.updatedAt : null;
      return joinText(
        road !== null && t("carRoadNow", { road }),
        base,
        etaAgeS !== null &&
          etaAgeS > CAR_ETA_STALE_S &&
          t("etaStale", { minutes: Math.round(etaAgeS / 60) }),
      );
    };
    // 잔여 시간은 상시 표시 행과 같은 산식(etaSecondsFor)을 쓰되, 조망은 **총 잔여** 기준이다
    // (행은 다음 목표 기준 — N4 2026-09-24 판정 ①).
    const etaSeconds = etaSecondsFor(route, Math.max(0, route.totalMeters - state.d), false);
    const etaMinutes =
      etaSeconds !== null ? Math.max(1, Math.round(etaSeconds / 60)) : null;
    if (state.phase === "bundle") {
      // 묶음 국면은 통독 자체가 "다음 안내." 서두를 가지므로 다음 파트가 따로 없다.
      // walk는 되읽기와 같은 규칙 — 지금 스텝부터, 지금 스텝은 회전 문장을 뗀다(E62 확인 리뷰). car는 종전대로 유닛 전체.
      const unitText_ =
        kindFixed === "walk"
          ? rereadUnitText(
              route,
              unitAt(route, state.stepIndex).filter((i) => i >= state.stepIndex),
              liveStepsRef.current,
              t,
            )
          : unitText(route, unitAt(route, state.stepIndex), t);
      announce(wrapCar(`${progressFrameLine(route, state.stepIndex, total, etaMinutes, t)}. ${unitText_}`));
      return;
    }
    const cur = route.steps[state.stepIndex];
    announce(
      wrapCar(
        progressOverviewLine(
          route,
          state.stepIndex,
          destRef.current.name,
          total,
          formatDistance(Math.max(0, (cur?.endD ?? state.d) - state.d)),
          etaMinutes,
          t,
          liveStepsRef.current[state.stepIndex]?.body,
        ),
      ),
    );
  }, [announce, etaSecondsFor, kindFixed, t, tBeacon]);

  /**
   * 재조회·자동 재조회 공통의 성공 커밋(iOS `commitReroutedRoute` 미러 — 별도 채택 전이 신설 금지). 첫 유닛 인덱스와
   * 계단 회피 통지를 돌려준다. 발화 문구는 호출부 몫이다.
   */
  const commitRerouted = useCallback(
    (fetched: Extract<Awaited<ReturnType<typeof fetchGuideRoute>>, { ok: true }>) => {
      const { route } = fetched;
      // 상세가 섰다 — 강등 문구를 지운다(설계 리뷰 #6: 복구 전이 정의).
      clearDegrade();
      routeDurationRef.current = fetched.durationSeconds;
      routeViaRef.current = fetched.via;
      roadSpansRef.current = fetched.roadSpans;
      // 이 조회가 본 정체는 아는 정체다 — 새로 생긴 것만 주행 중에 말한다(E80 §5).
      if (fetched.jams) {
        knownJamsRef.current = [...(knownJamsRef.current ?? []), ...fetched.jams.map(({ start, end }) => ({ start, end }))];
      }
      // 새 경로 = 새 표시 유닛(commitDetail의 rows 리셋·재계산보다 앞).
      displayUnitsRef.current =
        fetched.liveSteps.length > 0 ? buildDisplayUnits(fetched.liveSteps) : [];
      liveStepsRef.current = fetched.liveSteps;
      if (kindFixed === "car") {
        // 수동 재조회도 ETA 호출 캡에 포함(§4.6). 새 경로 기준으로 원자 교체.
        etaCallCountRef.current = Math.min(
          CAR_ETA_CALL_CAP,
          etaCallCountRef.current + 1,
        );
        etaRef.current =
          fetched.durationSeconds !== null
            ? { seconds: fetched.durationSeconds, updatedAt: performance.now() / 1000 }
            : null;
      }
      // 새 경로는 현재 위치에서 출발하므로 진행거리 0에서 다시 시작한다.
      const now = performance.now() / 1000;
      // 새 경로는 새 종점·새 오프셋이다 — 래치·타이머·서술 래치를 전부 초기화한다.
      resetFinalApproach(fetched.finalApproach, route);
      const init = initialGuideState(route, now, {
        hasFinalApproachGeometry: fetched.finalApproach !== null,
        // 재조회는 같은 세션의 새 경로다 — 유도기 버퍼를 잇는다(spec §2.9.
        // 비우면 갈림 직후 재조회에서 축이 ~10m 냉시동돼, "이탈 → 재조회 →
        // 다시 잘못된 길" 시나리오에서 이 축의 이점이 사라진다).
        courseDerivation: guideRef.current?.courseDerivation,
        // 진행 방위 관측도 궤적의 사실이다 — 새 경로의 돌아가기·재통지 판정이 냉시동하지 않게(E63 spec §4.2).
        lastHeading: guideRef.current?.lastHeading,
      });
      commitDetail(route, init.state);
      const first = unitText(route, init.firstIndices, t);
      rememberGuidance(first);
      const notice = consumeStepFreeNotice(fetched.stepFree, fetched.stepFreeNotice);
      return { route, firstIndices: init.firstIndices, notice };
    },
    [clearDegrade, commitDetail, consumeStepFreeNotice, kindFixed, rememberGuidance, resetFinalApproach, t],
  );

  const requestReroute = useCallback(() => {
    if (!trackingRef.current || rerouteInFlightRef.current) return;
    rerouteInFlightRef.current = true;
    setRerouting(true);
    genRef.current += 1;
    // 진행 중 자동 재조회는 폐기한다 — 수동 조회가 이긴다(두 응답이 잇달아 커밋되면 첫 안내가 두 번 나간다, iOS 동형).
    autoRerouteGenRef.current += 1;
    const gen = genRef.current;
    void (async () => {
      try {
        // 재조회의 출발지는 **지금 서 있는 자리**여야 한다 — 캐시를 읽으면 이탈해서
        // 누른 재조회가 출발점에서 같은 경로를 다시 받아 온다(실사용 발견).
        const fetched = await fetchGuideRoute(true);
        // 도착 응답 폐기: 세대 불일치·중지·언마운트(채팅 이탈 게이트 동형). 왕복 중 최종 접근에 들었으면(이탈 중 목적지 곁 진입 —
        // 버튼이 서 있는 국면에서 열린다) 목적지 20m 안에서 새 경로로 되돌리지 않는다(A70 리뷰 m4).
        if (gen !== genRef.current || !trackingRef.current || !mountedRef.current || inFinalApproachRef.current) return;
        // 왕복 중에 그 경유지를 지났으면 응답 경로는 지난 경유지를 되살린다 — 폐기한다(iOS `rerouteToken`
        // 동형, 설계 리뷰 #2). 이탈 상태는 남으므로 버튼으로 다시 누를 수 있고, 무통지인 것은 직전의 도착
        // 문장이 이 활성화의 응답을 대신하기 때문이다(도착은 이탈 의심이 아닌 fix에서만 선다).
        if (fetched.ok && sameVia(fetched.via, excludedViaRef.current)) return;
        if (!fetched.ok) {
          // 경로가 없으면 경로 기반 계단 판정도 없다(3-state) — 시작 폴백과 동형.
          lastStepFreeRef.current = null;
          // ⚠ 재조회 실패는 **사용자 활성화의 직접 응답**이라 사유 문구가 아니라 종전
          // 재조회 실패 문장을 낸다(그 버튼이 무엇을 못 했는지가 답이다). 다만 강등 사유
          // 표시는 갱신한다 — 세션은 계속 그 상태에 있다.
          setDegrade(fetched.failure, { announce: false });
          announce(t("rerouteFailed"));
          return;
        }
        const { route, firstIndices, notice } = commitRerouted(fetched);
        // 첫 안내만 내보내면 그것이 **새 경로**인지 원래 경로의 다음 스텝인지 낭독으로
        // 구분되지 않는다(실사용 발견: 화면 출발지 필드는 길찾기 입력값이라 갱신되지
        // 않으므로, "출발지가 현재 위치로 바뀌었다"를 전할 채널이 이 문장뿐이다).
        // 시작 통지(`detailStart`)와 같은 구조 — 할 일 먼저, 규모는 뒤(E63 문안 라). 버튼 재조회는 방향 머리말이 없다.
        const summary = t("rerouteDone", {
          first: unitText(route, firstIndices, t),
          count: route.steps.length,
          distance: formatDistance(route.totalMeters),
        });
        // 사용자가 누른 조회는 첫 점이 멀어도 거부하지 않고 알린다(A70 §2.3 — 거부하면 버튼이 막다른 길이 된다).
        const away = routeStartsAwayText(route, lastFixRef.current ?? fetched.origin);
        announce([away, notice, summary].filter((x): x is string => x !== null).join(" "));
      } finally {
        rerouteInFlightRef.current = false;
        if (mountedRef.current) setRerouting(false);
      }
    })();
  }, [announce, commitRerouted, setDegrade, fetchGuideRoute, routeStartsAwayText, t]);

  /**
   * 자동 재조회(E63 spec §3.5·§3.9): 리듀서가 돌아가기 국면에서 `rerouteNeeded`(계속 멀어짐·나란히 계속 걸음)를 낼 때만
   * 조회·채택한다 — 이탈 확정 즉시가 아니다. 조회 실패·경로 없음·신선도 미달·예산 소진은 버튼을 세우고 한 번 말한 뒤(E69)
   * 돌아가기 국면을 잇고, 리듀서가 문턱을 다시 채우면 또 요청한다(세션 5회 상한). 채택 시점 신선도는 iOS `RerouteProposalGate` 미러(마지막 fix 15초 안 ∧
   * 요청 지점에서 수단별 이동 상한·120초 안).
   */
  const autoReroute = useCallback(() => {
    if (!trackingRef.current || modeRef.current !== "detail" || inFinalApproachRef.current) return;
    if (rerouteInFlightRef.current) return;
    if (autoRerouteInFlightGenRef.current !== null && autoRerouteInFlightGenRef.current === autoRerouteGenRef.current) return;
    // 예산 소진으로 요청을 무시하는 순간이 "판정했는데 실행할 수 없다"는 자리다(E69 ⓑ).
    if (!mayFetchReroute(autoRerouteCountRef.current)) {
      raiseRerouteButton(true);
      return;
    }
    const origin = lastFixRef.current;
    if (origin === null) return;
    autoRerouteCountRef.current += 1;
    const gen = genRef.current;
    autoRerouteGenRef.current += 1;
    const autoGen = autoRerouteGenRef.current;
    autoRerouteInFlightGenRef.current = autoGen;
    const proposal = { originLat: origin.lat, originLng: origin.lng, acquiredAt: performance.now() / 1000 };
    void (async () => {
      try {
        const fetched = await fetchGuideRoute(true);
        if (gen !== genRef.current || autoGen !== autoRerouteGenRef.current) return;
        if (!trackingRef.current || !mountedRef.current || rerouteInFlightRef.current) return;
        // 돌아가기 국면이 이어지는가 — 조회 중 정확도가 잠깐 나빠져(uncertain·reacquiring) 국면이 보존된 상태도 포함한다(iOS
        // `offRoute` 플래그와 같은 판정. 복귀는 세대 증가가 이미 걸렀다).
        const g = guideRef.current;
        if (
          !g ||
          !(g.phase === "offRoute" || (g.phase === "uncertain" && g.resumePhase === "offRoute") || g.reacquiringFromOffRoute)
        ) {
          return;
        }
        // 실패·경로 없음(지난 경유지를 되살린 경로 포함)·신선도 미달은 자동 판정이 손을 든 자리다(E69 ⓐ).
        if (!fetched.ok || sameVia(fetched.via, excludedViaRef.current)) {
          raiseRerouteButton(true);
          return;
        }
        const now = performance.now() / 1000;
        const cur = lastFixRef.current;
        const at = lastFixAtRef.current;
        if (
          cur === null ||
          at === null ||
          now - at > 15 ||
          !isRerouteProposalFresh(proposal, now, cur, tuning.rerouteMaxDriftM)
        ) {
          raiseRerouteButton(true);
          return;
        }
        // 새 경로 첫 점이 현재 위치에서 멀면 채택하지 않는다(A70 §2.2 — 요청이 신선해도 provider가 출발점을 멀리 붙인다).
        // `none`과 같은 결말이다(E69 ⓐ): 버튼 + 한 번 통지, 돌아가기 국면은 잇는다.
        if (!routeStartsNearby(fetched.route, cur, tuning.rerouteMaxDriftM)) {
          raiseRerouteButton(true);
          return;
        }
        // 머리말의 기준은 교체 **전** 세션의 진행 방위다(궤적의 사실). 자동차는 머리말 없음(문안 라 다섯째 줄).
        const headClock =
          kindFixed === "walk" && guideRef.current ? rerouteHeadClock(guideRef.current, fetched.route, now, tuning) : null;
        const { route, firstIndices, notice } = commitRerouted(fetched);
        const summary = t("autoReroute", {
          first: headedUnitText(route, firstIndices, liveStepsRef.current, headClock, t),
          count: route.steps.length,
          distance: formatDistance(route.totalMeters),
        });
        announce(notice ? `${notice} ${summary}` : summary);
      } finally {
        if (autoRerouteInFlightGenRef.current === autoGen) autoRerouteInFlightGenRef.current = null;
      }
    })();
  }, [announce, commitRerouted, fetchGuideRoute, kindFixed, raiseRerouteButton, t, tuning]);

  // 전경 전용(스펙 §9): 탭이 숨으면 중지하고 경로를 폐기한다. 복귀 후 자동 재개 없음
  // — 숨김 탭에서 멎은 watch·타이머가 좀비 상태를 만드는 것을 상태로 흡수한다.
  const stopRef = useRef(stop);
  /** 세션 스토어에 등록하는 안정 정체성 중지 함수(claim/release 짝 맞춤용). */
  const sessionStopRef = useRef(() => stopRef.current());

  // 최신 값 미러(매 렌더 후). 등록형 콜백이 등록 시점 클로저에 고정되는 것을 막는
  // 유일한 갱신 지점 — 렌더 중 ref 쓰기는 금지다(useNearbyFetch 관례 동형).
  useEffect(() => {
    destRef.current = spokenDest(locale, dest);
    walkAxisRef.current = walkAxis;
    viaRef.current = spokenVia(locale, options.via);
    onSessionEndRef.current = options.onSessionEnd;
    arrivalTextRef.current = options.arrivalText;
    exitLeadRef.current = options.exitLead ?? null;
    onFailureRef.current = options.onFailure;
    leadsToNextRef.current = options.leadsToNextSegment ?? false;
    handleFixRef.current = handleFix;
    handleErrorRef.current = handleError;
    stopRef.current = stop;
    autoRerouteRef.current = autoReroute;
  });

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") stopRef.current();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  /**
   * fix 부재 워치독. **타이머 구동**이라야 한다 — 권한 철회·위치 서비스 중단이면
   * `watchPosition` 콜백 자체가 오지 않아, 톤을 fix 처리에만 걸면 마지막 정상 톤
   * 이후 영구 침묵이 된다(그 침묵은 "안 움직이는 중"과 구분되지 않는다).
   * 세션 시작 후 첫 fix 대기도 같은 타이머가 덮는다.
   */
  useEffect(() => {
    if (status !== "tracking") return;
    const id = window.setInterval(() => {
      if (!trackingRef.current) return;
      const now = performance.now() / 1000;
      const reference = lastFixAtRef.current ?? startedAtRef.current;
      if (reference === null || now - reference < NO_FIX_S) return;
      emitTone(
        {
          unreliable: true,
          priorityTone: null,
          eventOwned: false,
          trend: null,
          arrived: false,
          rebaseTrend: false,
        },
        now,
      );
      // 텍스트 채널도 함께 연다. iOS에는 대응물이 있고(`noticeStaleIfNeeded`), 웹에는
      // 백그라운드 억제가 없으므로 이 침묵은 "발화를 막은 것"이 아니라 순수 누락이다 —
      // 소리만 나고 화면은 마지막 안내 그대로면 스크린 리더 사용자는 처음 듣는 소리의
      // 원인을 알 수 없다. geolocation 에러 콜백은 콜백이 조용히 멎는 경우를 못 잡는다.
      if (prevKindRef.current !== "weak") {
        prevKindRef.current = "weak";
        announce(tBeacon("weak"));
      }
    }, WATCHDOG_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [announce, emitTone, status, tBeacon]);

  // 언마운트 정리 — watch·Wake Lock·재통지 타이머.
  useEffect(() => {
    // 안정 정체성 함수의 스냅숏(ref cleanup 경고 대응 — 값은 마운트 내내 동일).
    const sessionStop = sessionStopRef.current;
    return () => {
      if (
        watchIdRef.current !== null &&
        typeof navigator !== "undefined" &&
        navigator.geolocation
      ) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      watchIdRef.current = null;
      trackingRef.current = false;
      routeRef.current = null;
      guideRef.current = null;
      if (reannounceTimerRef.current !== null) {
        window.clearTimeout(reannounceTimerRef.current);
        reannounceTimerRef.current = null;
      }
      if (etaTimerRef.current !== null) {
        window.clearInterval(etaTimerRef.current);
        etaTimerRef.current = null;
      }
      releaseGuideSession(sessionStop);
      void wakeLock.release();
    };
  }, [wakeLock]);

  return {
    status,
    supported,
    mode,
    liveText,
    offRoute,
    showReroute: offRoute && rerouteGaveUp,
    progress,
    currentText,
    liveRows,
    degradeText,
    rerouting,
    start,
    stop,
    announceProgress,
    requestReroute,
  };
}
