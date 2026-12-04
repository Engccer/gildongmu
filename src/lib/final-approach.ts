/**
 * 경로 종점 → 목적지 오프셋 기하(spec 2026-08-08 §3.1). **정적 계산이라 GPS와 무관하다.**
 *
 * 이 값이 필요한 이유: 도보 경로는 목적지 좌표가 아니라 가장 가까운 보행로 지점에서
 * 끝난다(실측 16~89m). 그 구간이 곧 "마지막 몇 미터"이고, 거리·방향을 경로 수신
 * 시점에 확정할 수 있어 나침반·course 없이도 정직하게 말할 수 있다.
 *
 * Kit 미러는 `FinalApproach.swift`이고 공유 fixture `final-approach-scenarios.json`이
 * 동조를 강제한다.
 */
import type { Coord } from "./types";
import type { GuideRoute } from "./route-geometry";
import { haversineMeters } from "./geo";
import { bearingDegrees } from "./geo/bearing";
import { ARRIVAL_BASE_M } from "./beacon";

/** 이 미만이면 방향을 주장하지 않는다 — roundCoord(…,4) ±5.5m에서 방위가 뒤집힌다. */
export const OFFSET_MIN_M = 10;
/** 종점 진행 방위를 평균할 역방향 창(m). 마지막 세그먼트 단독은 실측에서 판정이 뒤집혔다. */
export const BEARING_WINDOW_M = 15;
/**
 * 도착 확정 반경(m). Soundscape `enterImmediateVicinityDistance`와 같은 값.
 *
 * **수치 없이 "목적지 근처"라고만 말하는 반경이기도 하다**(spec §3.6 사다리) — 두 이름을
 * 두지 않는 이유는 spec이 둘을 같은 15m로 정했고 이름이 갈리면 드리프트가 생기기 때문이다.
 *
 * ⚠ Soundscape의 이탈 히스테리시스(30m)는 **일부러 쓰지 않는다.** 목적지를 지나친
 * 사용자에게 안내가 사라지는 것이 초판 결함이었고, 도착이 세션을 끝내므로 되돌아오는
 * 전이 자체가 없어 히스테리시스가 할 일이 없다(상수를 두면 죽은 코드다).
 * ⚠ 실보행 판정 전까지 동결(spec §6-3).
 */
export const ARRIVE_M = 15;
/** 최종 접근 주기 통지 간격(초). Sendero "Getting Warmer" 실사양. 동결(spec §6-2). */
export const FINAL_INTERVAL_S = 15;

export interface FinalApproachGeometry {
  /** 경로 종점 → 목적지 직선거리(m), 반올림 전 원값. */
  offsetMeters: number;
  /** 종점 진행 방위 대비 목적지 상대각(-180~180, +우 -좌). */
  relativeBearing?: number;
  /** relativeBearing 부재 사유 — "모름"과 "실패"를 소비자가 가른다. */
  bearingUnavailable?: "tooClose" | "degenerateGeometry";
}

/**
 * 4분할 경계 소유권. **부등호까지 계약이다** — 웹과 Swift가 각각 `>`와 `>=`를
 * 고르면 경계 좌표에서 서로 다른 방향을 말한다.
 */
export function relativeDirection(
  theta: number,
): "ahead" | "left" | "right" | "behind" {
  const a = Math.abs(theta);
  if (a <= 45) return "ahead";
  if (a <= 135) return theta > 0 ? "right" : "left";
  return "behind";
}

/**
 * ⚠ **기준 도로명(`roadName`)은 두지 않는다**(2026-08-09 폐기). 종점 도로명을 말해도
 * 사용자의 다음 행동이 바뀌지 않고, 스펙 자신의 §2.6(가까울수록 발화를 줄인다)과
 * §2.5(랜드마크는 검증 가능해야 한다)에 어긋난다 — 종점에 선 시각장애 보행자가
 * 거기가 천호대로임을 확인할 수단이 없다. 게다가 실호출에서 "천호대로가 끝납니다"가
 * 거짓이었다(끝나는 것은 경로이지 도로가 아니다). 되살리려면 백로그 폐기 사유부터 볼 것.
 */
export function computeFinalApproach(
  route: GuideRoute,
  dest: Coord,
): FinalApproachGeometry | null {
  const { points, cum } = route.polyline;
  if (points.length < 2) return null;
  const end = points[points.length - 1];
  const offsetMeters = haversineMeters(end.lat, end.lng, dest.lat, dest.lng);
  if (!Number.isFinite(offsetMeters)) return null;

  const base: FinalApproachGeometry = { offsetMeters };
  if (offsetMeters < OFFSET_MIN_M) {
    return { ...base, bearingUnavailable: "tooClose" };
  }

  // 종점에서 역방향 BEARING_WINDOW_M 창의 길이 가중 단위벡터 합.
  //
  // ⚠ 각도를 산술 평균하지 않는다 — +179°와 -179°의 평균은 0°가 되어 뒤쪽이
  //   정면으로 뒤집힌다.
  // ⚠ 창에 걸치는 세그먼트는 **겹치는 길이만** 가중치로 쓴다(통째로 넣지 않는다).
  //   통째로 넣으면 "100m 직진 후 모퉁이를 돌아 10m" 경로에서 100m가 가중치를
  //   지배해 방위가 직진 방향으로 남고, 이미 목적지를 향해 선 사용자에게
  //   "오른쪽"을 말한다. 마지막 모퉁이야말로 이 기능이 존재하는 이유다.
  const total = cum[cum.length - 1];
  const from = Math.max(0, total - BEARING_WINDOW_M);
  let sx = 0;
  let sy = 0;
  for (let i = points.length - 1; i > 0; i--) {
    const d0 = cum[i - 1];
    const d1 = cum[i];
    if (d1 <= from) break; // 창보다 앞선 세그먼트 — 누적이라 더 볼 것이 없다
    const weight = d1 - Math.max(d0, from);
    if (weight <= 0) continue;
    const theta =
      (bearingDegrees(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng) *
        Math.PI) /
      180;
    sx += weight * Math.cos(theta);
    sy += weight * Math.sin(theta);
  }
  if (Math.hypot(sx, sy) < 1e-9) {
    return { ...base, bearingUnavailable: "degenerateGeometry" };
  }
  const heading = ((Math.atan2(sy, sx) * 180) / Math.PI + 360) % 360;
  const toDest = bearingDegrees(end.lat, end.lng, dest.lat, dest.lng);
  const relativeBearing = ((toDest - heading + 540) % 360) - 180;
  return { ...base, relativeBearing };
}

// ── 도착 추정(잊힌 세션 정리, spec 2026-08-13) ──────────────────────────────
// Kit 미러는 `FinalApproach.swift`, 공유 fixture `presumed-arrival-scenarios.json`.

/** 진행 관측 앵커 이탈 하한(m). 직전 fix 비교 금지 — 저속 연속 보행이 제자리로 오판된다. */
export const PROGRESS_EPSILON_M = 10;

/**
 * 도착 추정 임계 프로파일(수단별, spec 2026-08-31 §3). 값은 전부 잠정 — 실보행·실주행 재판정.
 * `presumedArrivalStep`의 필수 인자라 호출자가 어느 수단인지를 생략할 수 없다.
 */
export interface PresumedArrivalThresholds {
  /** usable fix 두절이 이만큼 지속되면 실내(지하) 진입으로 간주. */
  readonly noFixSeconds: number;
  /** usable fix는 오는데 무진행이 이만큼 지속되면 고정 좌표로 간주. */
  readonly stationarySeconds: number;
  /** 마지막 확인 거리 캡(m). 이 밖은 이탈이지 도착이 아니다. */
  readonly maxDistanceMeters: number;
}

/** 도보: 건물 진입 뒤 wifi 측위가 드문드문 이어지는 180초, 오프셋 실측 상한 89m + GPS 여유 150m. */
export const PRESUMED_ARRIVAL_WALK: PresumedArrivalThresholds = {
  noFixSeconds: 180,
  stationarySeconds: 300,
  maxDistanceMeters: 150,
};
/**
 * 자동차: 지하 주차장 진입은 fix가 끊기는 순간 운전이 끝나므로 두절 120초(08-22 짧은 공백
 * 46~96초가 하한 근거). 무이동 300초는 관측 최장 신호 대기 73초의 4배 — 40m 안 정차는 확정
 * 도착이 먼저 잡으므로 이 축의 몫은 40~150m뿐. 도보와 같은 값도 별 프로파일에 둔다(도보
 * 재판정이 자동차를 끌고 가면 안 된다).
 */
export const PRESUMED_ARRIVAL_CAR: PresumedArrivalThresholds = {
  noFixSeconds: 120,
  stationarySeconds: 300,
  maxDistanceMeters: 150,
};

export type PresumedArrivalReason = "noFix" | "stationary";

export interface PresumedArrivalInput {
  /**
   * 도착 창 안인가 — 최종 접근 국면 **또는** 간략 근처 창(`briefArrivalWindowStep`, spec 2026-09-02 §2).
   * 이름은 도착 추정 도입 시점(2026-08-13)의 것이고 뜻만 넓어졌다.
   */
  inFinalApproach: boolean;
  /** 기준: max(최종 접근 진입, 마지막 usable fix) — 진입 전 노화가 새면 즉시 발동한다. */
  secondsSinceUsableFix: number;
  /** 기준: max(최종 접근 진입, 마지막 진행 관측). */
  secondsSinceProgress: number;
  /** 마지막 usable fix 기준 목적지 직선거리. null = 미확인(발동 불가). */
  lastKnownDistanceToDestMeters: number | null;
}

const finiteNonNegative = (x: number) => Number.isFinite(x) && x >= 0;

/**
 * 도착 추정 판정. 판정 순서(국면 → 거리 캡 → noFix → stationary)까지 계약이다 —
 * 국면 게이트가 경로 중간 자동 종료 금지의 1선 방어다(spec §3).
 */
export function presumedArrivalStep(
  input: PresumedArrivalInput,
  thresholds: PresumedArrivalThresholds,
): PresumedArrivalReason | null {
  if (!input.inFinalApproach) return null;
  if (
    !finiteNonNegative(input.secondsSinceUsableFix) ||
    !finiteNonNegative(input.secondsSinceProgress)
  ) {
    return null;
  }
  const dist = input.lastKnownDistanceToDestMeters;
  if (dist === null || !finiteNonNegative(dist) || dist > thresholds.maxDistanceMeters) {
    return null;
  }
  if (input.secondsSinceUsableFix >= thresholds.noFixSeconds) return "noFix";
  if (input.secondsSinceProgress >= thresholds.stationarySeconds) return "stationary";
  return null;
}

/**
 * 진행 관측 앵커 전진. **직전 fix가 아니라 앵커 기준 누적 변위**다 — 직전 비교는
 * 1m/s 연속 보행(fix 간 1m)을 5분 300m 걷고도 제자리로 오판한다(설계 리뷰 C2).
 */
export function advanceProgressAnchor(
  anchor: Coord | null,
  fix: Coord,
  epsilonMeters: number = PROGRESS_EPSILON_M,
): { anchor: Coord; progressed: boolean } {
  if (!anchor) return { anchor: fix, progressed: false };
  if (haversineMeters(anchor.lat, anchor.lng, fix.lat, fix.lng) >= epsilonMeters) {
    return { anchor: fix, progressed: true };
  }
  return { anchor, progressed: false };
}

// ── 간략 창 자격(spec 2026-09-02 §2.1·§2.2) ─────────────────────────────────
// Kit 미러는 `FinalApproach.swift`, 공유 fixture `brief-arrival-window-cases.json`.

/**
 * 간략 창 정확도 상한(m). 비콘 `nearby` 래치는 정확도로 스케일돼(진입 `max(20, acc)`, 유지 `+max(15, acc)`)
 * usable 상한 100m fix에서는 관측 200m까지 켜져 있으므로 그대로는 종료 권한이 될 수 없다(설계 리뷰 BLOCKER).
 * `carArrivalMaxAccuracyMeters`와 같은 뜻("도착을 선언할 만큼 믿을 수 있는 정확도")의 같은 값 — 테스트가 동일을 단언.
 * 이 상한 아래에서 창의 공간 범위는 관측 ≤60m·참 위치 ≤90m(최종 접근 오프셋 실측 상한 89m와 같은 규모).
 */
export const BRIEF_ARRIVAL_WINDOW_MAX_ACC_M = 30;

export interface BriefArrivalWindowInput {
  /** 직전 usable fix까지의 창 플래그. */
  active: boolean;
  /** 비콘 리듀서의 `nearby` 래치(이 fix 반영 후). */
  nearby: boolean;
  /** 이 fix의 수평 정확도(m). ≤0·NaN은 자격 없음. */
  accuracy: number;
}

export interface BriefArrivalWindowStep {
  active: boolean;
  entered: boolean;
  exited: boolean;
}

/**
 * 복합 술어(래치 ∧ 정확도 ≤ 30)의 이전·이후 값으로 진입·이탈을 정한다 — raw `nearby` 변화로 관리하면
 * 모드 전환·래치 초기화 뒤 옛 에피소드가 살아남는다(설계 리뷰 MAJOR ①). 자격 없는 fix는 "무시"가
 * 아니라 "창 밖"이다: 무시하면 두절 축이 그 fix들을 건너뛰고 계속 센다.
 */
export function briefArrivalWindowStep(input: BriefArrivalWindowInput): BriefArrivalWindowStep {
  const qualifies =
    input.nearby && input.accuracy > 0 && input.accuracy <= BRIEF_ARRIVAL_WINDOW_MAX_ACC_M;
  return { active: qualifies, entered: qualifies && !input.active, exited: !qualifies && input.active };
}

// ── 이탈 중 도착 창의 두 번째 입구(A70 spec 2026-10-19 §4.1) ──────────────────────
// Kit 미러는 `FinalApproach.swift`, `:kit`은 `FinalApproach.kt`. 판정은 리듀서 돌아가기 국면이 쓴다.

/** 자격이 이만큼 이어져야 연다(초). 최종 접근은 단방향 래치라 단발 fix로 들어가면 안 된다(설계 리뷰 high ②). */
export const OFF_ROUTE_ARRIVAL_HOLD_S = 5;

/**
 * 간략 창 기준을 직선거리로 읽은 자격: 정확도 `(0, 30]` ∧ 목적지 직선거리 ≤ `max(20, 정확도)`(비콘 도착 존 진입 임계).
 * `briefArrivalWindowStep`(래치 ∧ 정확도)과 같은 두 문턱이고 그 함수는 바뀌지 않는다. 공간 범위는 관측 30m 이하.
 */
export function offRouteArrivalQualifies(distanceToDest: number, accuracy: number): boolean {
  if (!Number.isFinite(distanceToDest) || distanceToDest < 0) return false;
  if (!(accuracy > 0) || accuracy > BRIEF_ARRIVAL_WINDOW_MAX_ACC_M) return false;
  return distanceToDest <= Math.max(ARRIVAL_BASE_M, accuracy);
}

/**
 * 도보 최종 접근 도착 판정의 정확도 상한(m) — 웹 uncertain 게이트(`UNCERTAIN_ACCURACY_M` 50, 훅이 그 위 fix를 먼저 거른다)와
 * 같은 값(테스트가 동일을 단언). Kit·`:kit`은 `isUsableFix`가 상한을 두지 않아(비콘 앵커·최종 접근 틱의 느슨함이 의도다)
 * 도착 판정만 이 술어로 조인다(A70 안전 검토 M1 — 이탈 중 입구는 위치 사전 정보가 약한 쪽에서 열린다).
 */
export const FINAL_APPROACH_ARRIVE_MAX_ACC_M = 50;

/** 도보 최종 접근 도착: 정확도 `(0, 50]` ∧ 목적지 직선거리 ≤ `ARRIVE_M`. 공유 판정표 `final-approach-arrival-cases.json`. */
export function walkFinalApproachArrived(distanceToDest: number, accuracy: number): boolean {
  return accuracy > 0 && accuracy <= FINAL_APPROACH_ARRIVE_MAX_ACC_M && distanceToDest <= ARRIVE_M;
}

// ── 최종 접근의 신호 횡단보도(E95 ⑤, spec 2026-12-05-e95-approach-crossing-design.md §2) ──────────
// Kit 미러는 `FinalApproach.swift`, `:kit`은 `FinalApproach.kt`. 공유 판정표 `approach-crossing-cases.json`.

/** 경로 끝 → 목적지 선분에서 이 거리(m, 같음 포함) 안의 신호 증거만 센다. 그날 경로 끝 모서리 음향신호기 3.6m, 반대 모서리 20.5m. */
export const APPROACH_CROSSING_CORRIDOR_M = 15;
/** 보행 인프라 조회 상한(초). 웹·iOS가 같은 값이다. 진입 서술은 결과를 기다리지 않는다(진입 때 이미 온 결과만 읽는다). */
export const APPROACH_CROSSING_TIMEOUT_S = 3;

/**
 * `signal` = 신호 증거 있음, `none` = 두 원천이 정상인데 증거 없음, `unknown` = 그 밖(서울 밖·오류·좌표 없음·잘린 목록).
 * 조회 자체의 실패는 호출부가 따로 든다. 말하는 것은 `signal`뿐이다(spec §2.3).
 */
export type ApproachCrossingVerdict = "signal" | "none" | "unknown";

type SourceLike<T> = { status: "ok"; data: T } | { status: "unsupported" | "error" };

/** `/api/walk/nearby?coords=1` 응답의 `walk` 중 이 판정이 읽는 부분(서버 `WalkInfrastructure`의 부분 모양). */
export interface ApproachCrossingInfra {
  audioSignals: SourceLike<{ sites: Array<{ lat?: number; lng?: number }> }>;
  osm: SourceLike<{
    truncated: boolean;
    features: Array<{ lat: number; lng: number; crossing: boolean; crossingSignal: string }>;
  }>;
}

/** 조회점: 경로 끝과 목적지의 중점(반경 300m가 선분 570m까지 덮는다). */
export function approachCrossingQueryPoint(end: Coord, dest: Coord): Coord {
  return { lat: (end.lat + dest.lat) / 2, lng: (end.lng + dest.lng) / 2 };
}

/**
 * 점 → 선분(경로 끝 → 목적지) 거리(m). 경로 끝을 원점으로 한 국소 평면이고 상수까지 Kit·`:kit`과 같아야 한다
 * (경계 사례 14.9m·15.1m가 판정표에 있다).
 */
export function approachCrossingDistance(p: Coord, end: Coord, dest: Coord): number {
  const kx = 111320 * Math.cos((end.lat * Math.PI) / 180);
  const ky = 110540;
  const px = (p.lng - end.lng) * kx;
  const py = (p.lat - end.lat) * ky;
  const bx = (dest.lng - end.lng) * kx;
  const by = (dest.lat - end.lat) * ky;
  const len2 = bx * bx + by * by;
  const t = len2 > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
  return Math.hypot(px - t * bx, py - t * by);
}

/** 신호 증거 판정(spec §2.2). 증거 하나가 원천 오류를 이긴다 — 「있다」는 그 증거만으로 참이다. */
export function approachCrossingVerdict(
  walk: ApproachCrossingInfra,
  end: Coord,
  dest: Coord,
): ApproachCrossingVerdict {
  const near = (lat: number, lng: number) =>
    approachCrossingDistance({ lat, lng }, end, dest) <= APPROACH_CROSSING_CORRIDOR_M;
  const audio = walk.audioSignals;
  const osm = walk.osm;
  let audioComplete = false;
  if (audio.status === "ok") {
    audioComplete = true;
    for (const s of audio.data.sites) {
      if (typeof s.lat !== "number" || typeof s.lng !== "number") {
        audioComplete = false;
        continue;
      }
      if (near(s.lat, s.lng)) return "signal";
    }
  }
  if (osm.status === "ok") {
    for (const f of osm.data.features) {
      if (f.crossing && f.crossingSignal === "yes" && near(f.lat, f.lng)) return "signal";
    }
  }
  return audioComplete && osm.status === "ok" && !osm.data.truncated ? "none" : "unknown";
}
