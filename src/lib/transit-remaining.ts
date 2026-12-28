/**
 * 대중교통 안내의 남은 정거장·환승·시간(E95 ③, spec 2026-12-05-e95-transit-progress-design §2) — 순수, I/O 비의존.
 * Kit 미러 `TransitRemaining.swift`, `:kit` 미러 `TransitRemaining.kt`. 공유 fixture
 * `src/lib/__tests__/fixtures/transit-remaining-cases.json`이 세 벌의 동조를 잠근다.
 *
 * 거리 자리를 정거장 수가 대신한다(위원장 판정 2026-12-04): 탑승 구간의 거리는 서버가 싣지 않고, 실어도 지하철에서는
 * 정거장 단위로 뚝뚝 줄어든다. **값을 모르는 조각은 null이고 문장에서 빠진다** — 모르는 수를 0이나 계획값으로 채우면
 * "0정거장 남음"과 "모름"이 한 문장으로 뭉개진다(3-state 불변식). 남은 분은 차량을 기다리는 시간을 세지 않는다
 * (길찾기 결과의 총 소요 시간과 같은 기준이라 문장이 「약」으로 말한다).
 */
import { parseBusArrmsg } from "./bus-arrival-en";
import type { TransitGuideLeg, TransitGuideRoute, TransitPhase, TransitSignal } from "./transit-guide";

export interface TransitRemainingInput {
  route: TransitGuideRoute;
  legIndex: number;
  phase: TransitPhase;
  /** 실시간 잔여 정거장(`state.remaining`, 하차역 도착 피드). null = 못 받음. */
  remaining: number | null;
  /** 승차 중 현재역의 정차역 순번(E35 위치·조망 `here`). null = 모름. */
  hereStopIndex: number | null;
  /** 잠금 항목의 도착 완성 문장(`state.lastMessage`) — 서울버스 「N분 M초후」만 분으로 읽는다. */
  lastMessage: string | null;
  /**
   * 지금 신호(`state.signal`). 추적 중이 아니면 승차 중 실시간 잔여·분은 낡은 값이라 모름으로 본다 — 관측이 끊긴 뒤에도
   * 마지막 값에 지금 시각을 더하면 도착 시각이 시간을 따라 계속 밀린다(리뷰 2026-12-05 #2).
   */
  signal: TransitSignal;
  /**
   * 대기·승차 대기 국면의 재선택 승차역 순번(지하철 탑승 변경·이미 탔어요, `viaStops` 순번). 없으면 null. 계획 승차역이 아니면
   * 그 역부터 센다(앞 도보는 이미 지났다, 리뷰 #1).
   */
  boardStopIndex: number | null;
  nowMs: number;
}

/** 한국 표준시 24시간제 시·분. */
export interface TransitClock {
  hour: number;
  minute: number;
}

export type TransitRemaining =
  | {
      kind: "ride";
      stops: number | null;
      transfers: number;
      minutes: number | null;
      arrival: TransitClock | null;
    }
  | { kind: "walk"; minutes: number; arrival: TransitClock };

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 기기 시각대와 무관하게 한국 표준시(UTC+9, 일광 절약 없음)로 굳힌다 — fixture가 결정적이다. */
export function kstClock(epochMs: number): TransitClock {
  const d = new Date(epochMs + KST_OFFSET_MS);
  return { hour: d.getUTCHours(), minute: d.getUTCMinutes() };
}

/**
 * 실시간 분(승차 대기는 고른 차가 승차 정류장에 오기까지, 승차 중은 하차역까지) — 서울버스 도착 문장만 시간을 준다(지하철 `arvlMsg2`는 역 단위 서술).
 * 「곧 도착」은 0분, 초는 올림. 그 밖(대기·회차·미지 모양)은 null.
 */
export function ridingEtaMinutes(mode: "bus" | "subway", message: string | null): number | null {
  if (mode !== "bus" || !message) return null;
  const parsed = parseBusArrmsg(message);
  if (parsed.kind === "soon") return 0;
  if (parsed.kind !== "eta") return null;
  const total = (parsed.minutes ?? 0) * 60 + (parsed.seconds ?? 0);
  return Math.ceil(total / 60);
}

function sumOrNull(values: (number | null | undefined)[]): number | null {
  let total = 0;
  for (const v of values) {
    if (v == null) return null;
    total += v;
  }
  return total;
}

/**
 * 승차 중 상태 문장 「약 N개 정거장.」의 수(A95) — 이 구간의 하차역까지. 지금 역(`hereStopIndex`)에서, 모르면 탄 역에서 센다.
 * 둘 다 모르거나 계획한 승차역이면 구간 전체다. 지금 역에서 세는 식은 `transitRemaining`의 승차 중과 같아 아래 줄과 어긋나지
 * 않는다. 셀 정거장이 없으면 null(문장 없음). 공유 fixture `transit-riding-stops-cases.json`.
 */
export function transitRidingStops(
  leg: Pick<TransitGuideLeg, "stationCount" | "viaStops">,
  hereStopIndex: number | null,
  boardedStopIndex: number | null,
): number | null {
  const count = leg.stationCount;
  const viaLast = leg.viaStops.length - 1;
  const here = hereStopIndex != null && viaLast > 0 && hereStopIndex <= viaLast ? hereStopIndex : null;
  const boarded = boardedStopIndex != null && boardedStopIndex > 0 && boardedStopIndex < viaLast ? boardedStopIndex : null;
  const from = here ?? boarded;
  const stops = from == null ? count : count == null ? viaLast - from : Math.min(viaLast - from, count);
  return stops != null && stops > 0 ? stops : null;
}

export function transitRemaining(input: TransitRemainingInput): TransitRemaining | null {
  const { route, phase } = input;
  if (phase === "done" || route.legs.length === 0) return null;
  const index = Math.min(Math.max(input.legIndex, 0), route.legs.length - 1);
  const leg = route.legs[index];
  const later = route.legs.slice(index + 1);
  const isLast = index === route.legs.length - 1;
  const walkAfter = route.walkAfterMinutes ?? 0;

  // 마지막 구간 도착 = 마지막 도보 구간(도보 인계 직전). 남은 도보가 없으면 줄이 없다.
  if (phase === "arrived" && isLast) {
    if (walkAfter <= 0) return null;
    return { kind: "walk", minutes: walkAfter, arrival: kstClock(input.nowMs + walkAfter * 60_000) };
  }

  const count = leg.stationCount;
  const viaLast = leg.viaStops.length - 1;
  /** 구간 분을 정거장 비율로 나눈다(모르면 null). */
  const share = (stops: number | null): number | null =>
    stops != null && count != null && count > 0 && leg.minutes != null ? Math.round((leg.minutes * stops) / count) : null;
  const moved =
    input.boardStopIndex != null && input.boardStopIndex > 0 && input.boardStopIndex < viaLast ? input.boardStopIndex : null;
  let currentStops: number | null;
  let currentMinutes: number | null;
  /**
   * 도착 시각을 말할 수 있는가(위원장 판정 2026-12-05): 대기 국면은 탈 차를 아직 고르지 않아 기다리는 시간을 모르니 빼고,
   * 승차 대기 국면은 고른 차가 승차 정류장에 오는 분을 더할 수 있을 때만 말한다.
   */
  let arrivalKnown = true;
  switch (phase) {
    case "waiting":
    case "boarding":
      if (moved != null) {
        currentStops = viaLast - moved;
        currentMinutes = share(currentStops);
      } else {
        currentStops = count;
        currentMinutes =
          leg.minutes == null ? null : (phase === "waiting" ? (leg.walkBeforeMinutes ?? 0) : 0) + leg.minutes;
      }
      if (phase === "waiting") {
        arrivalKnown = false;
      } else {
        const wait = input.signal === "tracking" ? ridingEtaMinutes(leg.mode, input.lastMessage) : null;
        if (wait == null) arrivalKnown = false;
        else if (currentMinutes != null) currentMinutes += wait;
      }
      break;
    case "riding": {
      const live = input.signal === "tracking";
      const raw =
        (live ? input.remaining : null) ??
        (input.hereStopIndex != null && viaLast > 0 && input.hereStopIndex <= viaLast
          ? viaLast - input.hereStopIndex
          : null);
      currentStops = raw == null ? null : count != null ? Math.min(Math.max(raw, 0), count) : Math.max(raw, 0);
      const eta = live ? ridingEtaMinutes(leg.mode, input.lastMessage) : null;
      currentMinutes = eta ?? share(currentStops);
      break;
    }
    case "arrived":
      currentStops = 0;
      currentMinutes = 0;
      break;
  }

  const laterStops = sumOrNull(later.map((l) => l.stationCount));
  const laterMinutes = sumOrNull(later.map((l) => (l.minutes == null ? null : (l.walkBeforeMinutes ?? 0) + l.minutes)));
  const stops = currentStops == null || laterStops == null ? null : currentStops + laterStops;
  const minutes =
    currentMinutes == null || laterMinutes == null ? null : currentMinutes + laterMinutes + walkAfter;
  return {
    kind: "ride",
    stops,
    transfers: later.length,
    minutes,
    arrival: minutes == null || !arrivalKnown ? null : kstClock(input.nowMs + minutes * 60_000),
  };
}
