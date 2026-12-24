import type { QuickExit, TransitLeg, TransitLegStop, TransitRoute } from "./types";

/**
 * 대중교통 실시간 길 안내 상태 머신 (B2 스펙 §4.2) — 순수, React/Next 비의존.
 *
 * 입력은 GPS fix가 아니라 **폴링 응답·사용자 액션·시각**이다(도보·자동차의
 * route-guide 리듀서와 별개 — GuideKind 봉인 구성을 확장하지 않는다). 판정은
 * 전부 여기서 하고, 오케스트레이터(웹 useTransitGuide·iOS TransitGuideModel)는
 * 폴링 I/O·통지 게시만 한다. Kit `TransitGuide.swift`가 1:1 미러이며 공유
 * fixture(`transit-guide-scenarios.json`)가 동조를 강제한다.
 *
 * 핵심 계약:
 * - leg 전환은 사용자 확인(advance)이다. riding→arrived는 차량 신호 관측이고,
 *   arrived→다음 leg는 사용자 행위다(차량 도착 ≠ 사용자 하차, §1·§4.2).
 * - 신호 상태는 배타 enum — 데이터 없음(notYetVisible)과 조회 실패
 *   (upstreamFailed)를 절대 뭉개지 않는다(3-state 불변식의 세분).
 * - 잠금·매칭은 복합 키(§4.2), 식별자 원문 문자열 무변형.
 * - 폴링 응답은 phaseGen·seq 일치 시에만 커밋(늦은 응답 폐기 — 단일 비행의
 *   이중 방어).
 * - 낭독 문구 조립은 플랫폼 몫(웹 i18n·iOS GuideText) — 머신은 구조화 이벤트만
 *   낸다(E4 리듀서 관례). 완성 문장(message)은 서버가 준 대로 실어 나른다 — 여기서
 *   다시 파싱하지 않는다(서울버스 승차 국면은 서버가 이미 다듬었다,
 *   `transit-track.ts`의 `slotToItem`).
 */

export type TransitTrackMode = "seoulBus" | "tagoBus" | "subway";
/**
 * boarding(2026-08-22 N3): 차량을 골랐고 그 차량의 **승차 정류소 도착**을 기다린다.
 * 폴링 대상은 waiting과 같다(승차 정류소). riding 승격은 도착 관측 또는 사용자
 * 선언(confirmBoarded·restoreBoarding) 두 길뿐 — 미등장을 탑승으로 추론하지 않는다.
 */
export type TransitPhase = "waiting" | "boarding" | "riding" | "arrived" | "done";
export type TransitSignal =
  | "tracking"
  | "notYetVisible"
  /** 잠금 이후 한 번도 관측되지 않은 채 상한 경과(A16 L2) — signalLost와 원인이 다르다. */
  | "neverSeen"
  | "signalLost"
  | "upstreamFailed"
  | "untrackable";

/** 잠금·매칭 복합 키(§4.2). vehicleId "" = 근사 잠금(차량 식별자 부재, §13.2). */
export interface TransitLock {
  mode: TransitTrackMode;
  routeId: string;
  direction: string;
  vehicleId: string;
  /**
   * 근사 잠금의 급행 선언(위원장 판정 2026-09-02, spec 2026-09-02 §6): "이미 탔어요"에서 급행이라
   * 답한 세션. 하차역 도착 목록의 최근접 항목을 고를 때 급행 항목을 우선한다 — 완행을 잡으면 카운트다운이
   * 다른 열차 것이 된다. 식별자 잠금엔 의미 없음(부재).
   */
  express?: boolean;
}

/**
 * 근사 잠금 판별(§13.2): tagoBus(식별자 자체가 없다)와 "이미 탔어요"
 * (seoulBus·subway에서 식별자 없이 선언)가 같은 소비 한계를 상속한다 —
 * arrived 전이 금지·advance 상시·기준 차량 교체 통지·근사 주석.
 */
export function isApproxTransitLock(lock: TransitLock): boolean {
  return lock.vehicleId === "";
}

/**
 * 비관측 잠금(A34 2026-09-11, spec `2026-09-11-transit-reboard-and-handoff-design.md` §4.2): 근사 잠금 중
 * 지방버스가 아닌 것 — 지하철·서울버스의 "열차 정보 없이 계속" 폴백. 어느 열차인지 모르므로 하차역 도착
 * 목록을 매칭하지 않고(잔여 최소 열차 = 하차역 코앞 열차를 내 열차로 잡던 어림값의 폐지) 폴도 하지 않는다.
 * 출구는 `advance` 상시 + 탑승 변경 + 안내 종료. 지방버스 근사는 설계상 유일한 추적이라 종전 그대로.
 * Kit `transitLockIsUnobserved` 미러.
 */
export function isUnobservedTransitLock(lock: TransitLock): boolean {
  return isApproxTransitLock(lock) && lock.mode !== "tagoBus";
}

/**
 * boarding 국면에서 **도착 관측이 끝났는가**(N3 ① 2026-09-10 판정, spec
 * `2026-09-11-boarding-manual-advance-design.md` §4.1). 참일 때만 수동 진행 수단
 * ([선택한 열차에 탔어요])을 세운다 — 그 밖에는 승차 정류소 도착 관측이 riding 승격을
 * 자동으로 하므로 선언 버튼을 세울 이유가 없다(위원장: 고른 직후에는 아직 차량이 오지 않았다).
 * `signalLost`는 연속 미등장과 `vehiclePassed`가 모이는 자리이고 `upstreamFailed`는 조회
 * 실패(심야·미제공 포함)다. `neverSeen`은 riding 전용 축이라 이 국면에 없다.
 * Kit `transitBoardingObservationLost` 미러.
 */
export function boardingObservationLost(signal: TransitSignal): boolean {
  return signal === "signalLost" || signal === "upstreamFailed";
}

/**
 * boarding 국면에서 선언 버튼([선택한 열차에 탔어요])을 세우는가. 관측이 끝났거나(N3 ①), 고른 열차가
 * 고르는 순간 이미 승강장에 있어 자동 승격을 미룬 채 사용자 확인을 기다릴 때(A74)다.
 * Kit `transitBoardingDeclareOffered` 미러.
 */
export function boardingDeclareOffered(
  state: Pick<TransitGuideState, "signal" | "boardConfirmPending" | "boardDepartedSeen">,
): boolean {
  return boardingObservationLost(state.signal) || state.boardConfirmPending || state.boardDepartedSeen;
}

/**
 * 승차 대기 목록의 풀(A74): 조회 역을 이미 떠난 것으로 서버가 판정한 열차(`departedLikely`)를 뺀다 — 고르면 한 대
 * 앞 열차를 따라가게 된다. [이미 탔어요]의 열차 고르기는 이 필터를 지나지 않는다(그 열차에 타고 있는 사람의 길).
 * Kit `transitBoardablePool` 미러.
 */
export function boardablePool(items: TrackItem[]): TrackItem[] {
  return items.filter((item) => !item.departedLikely);
}

/**
 * "이미 탔어요" 흐름의 후보 필터(A34 ②, spec §4.2 리뷰 B2): 사용자가 "지금 지나는 역"이라 답한 역의
 * 도착 목록에서 **그 역에 있는 열차**(진입 0·도착 1·출발 2·전역 출발/진입/도착 3·4·5 — 한 정거장 안)만
 * 남긴다. `99`(N번째 전역)는 사용자가 타고 있을 수 없다. 이 필터가 N3의 교차검증과 같은 급의 증거를
 * 만들어 선언 식별 잠금(`boardAboard`)이 확정 도착 권한을 갖는 근거다. Kit `transitAboardCandidates` 미러.
 */
const ABOARD_CODES = new Set(["0", "1", "2", "3", "4", "5"]);
export function aboardCandidates(items: TrackItem[]): TrackItem[] {
  return items.filter((item) => item.arrivalCode != null && ABOARD_CODES.has(item.arrivalCode));
}

/**
 * 완성 문장과 그 영문을 **한 관측에서 함께** 뽑는다(E27 잔여 ①, spec 2026-09-01 §3.4).
 *
 * ⚠ 소비자가 이벤트만 보고 문장을 만들고 폴 항목을 붙들지 않으므로, ko만 실으면 소비자가
 * "마지막 항목"을 따로 기억해 짝지어야 하고 그 짝은 늦은 폴·국면 전이에서 조용히 어긋난다
 * (한국어 현재역과 직전 항목의 영문 현재역이 한 문장에). 같은 관측의 두 값은 같은 이벤트에.
 */
function messageOf(item: TrackItem): { message: string; messageEn?: string } {
  return {
    message: item.message,
    ...(item.messageEn !== undefined ? { messageEn: item.messageEn } : {}),
  };
}

/** 현재역과 그 영문 — 위와 같은 이유로 한 자리에서 함께 뽑는다. */
function currentLocationOf(
  item: TrackItem,
): { currentLocation: string | null; currentLocationEn?: string } {
  return {
    currentLocation: item.currentLocation ?? null,
    ...(item.currentLocationEn !== undefined ? { currentLocationEn: item.currentLocationEn } : {}),
  };
}

/** 안내 대상으로 조립된 탑승 leg(§4.1). 도보 leg는 대기 문맥으로 흡수된다. */
export interface TransitGuideLeg {
  mode: "bus" | "subway";
  lineName: string;
  /**
   * 영문 표시 조각(E27 잔여 ①, `lang=en` 조회에만 — spec 2026-09-01 §3.4).
   *
   * ⚠ 위 한국어 필드는 en 세션에서도 한국어다. 조인(매핑표·조회 쿼리·종착 검사)이 그 값으로
   * 돌기 때문이고, 여기 영문을 넣으면 오류가 아니라 "실시간 정보가 영영 안 뜬다"가 된다.
   * ⚠ **ko/en의 폴백 순서가 짝을 이뤄야 한다** — ko가 `fromName`을 골랐는데 en이
   * `boardStop.nameEn`을 고르면 같은 자리가 서로 다른 정류소를 가리킨다.
   */
  lineNameEn?: string;
  /** null = 추적 불가(비수도권 지하철·정보 결손) — 수동 전진만 가능. */
  trackMode: TransitTrackMode | null;
  boardName: string;
  boardNameEn?: string;
  alightName: string;
  alightNameEn?: string;
  boardStop: TransitLegStop | null;
  alightStop: TransitLegStop | null;
  /** 경유 전체(양 끝 포함, includeStops 미보유 시 []) — 종착 검사(§5.1) 축. */
  viaStops: TransitLegStop[];
  stationCount: number | null;
  /** 서울버스 TOPIS 노선 ID(leg.serviceRouteId). */
  routeId: string | null;
  /** 지하철 방향(ODsay wayCode 1=상행·2=하행). */
  wayCode: number | null;
  /** 이 leg 앞의 도보 시간(분) — 대기 문맥("도보 N분 이동 후 …"). */
  walkBeforeMinutes: number | null;
  /** 하차역 빠른하차 문 위치(E5). 판정 불가·미커버는 undefined. */
  quickExit?: QuickExit;
  /**
   * 이 노선의 급행 정차역 이름 집합(A16 L1, 서버가 단일 패턴 노선에만 싣는다 — 부재 = 판정 불가).
   * 빈 배열은 오지 않지만 소비자는 비어 있어도 부재로 본다(spec 2026-09-02 §4.2).
   */
  expressStops?: string[];
  /** `expressStops`와 같은 순서의 ODsay `stationID` — 있으면 ID 판정이 정본이고 이름은 폴백이다. */
  expressStopIds?: string[];
  /** 하차 출구 번호(E25). 서버가 형식·문맥(역 밖으로 나가는 하차)을 걸러 실은 값 + 소비자 형식 게이트. */
  exitAlight?: string;
  /** 구간 소요 분(ODsay `TransitLeg.minutes`) — Kit 미러(유휴 폴 정지 한계 근거, iOS 전용 소비). */
  minutes?: number;
  /**
   * 같은 승차·하차 정류소 쌍을 잇는 노선 전부(E76, 서버 `TransitLeg.lanes`의 안내 투영). 대기 국면은 이 집합 전부의
   * 도착을 한 목록으로 받고, 차량을 고르면 그 차량의 노선으로 leg가 바뀐다(`legWithLane` — `lineName`·`routeId`).
   * 순서·내용은 세션 내내 그대로다(첫 항목 = 경로가 추천한 노선). 서울버스·지방버스(E76 후속 ⓓ, 키 = 노선 번호) leg에만,
   * 둘 이상일 때만. 서울버스 정류장 재기준(`legFromStop`)은 지우고 서버 `phase=lanes`가 다시 채운다.
   */
  lanes?: TransitGuideLane[];
  /**
   * 재기준 정류장의 집합을 아직 모른다(E76 후속 ⓔ, 리뷰 M1) — `legFromStop`이 세우고 `phase=lanes` 응답 반영이 지운다.
   * 응답 전·실패·늦은 응답 폐기 뒤에도 남아 「노선 모름」(`rideLineUnconfirmed`)으로 읽힌다 — 집합 미조회를 단일 노선
   * 확정으로 읽으면 다른 버스를 탔을 수 있는데 번호를 확정해 말한다.
   */
  lanesPending?: true;
}

/**
 * 노선 집합 대기 폴의 상한(E76). ODsay 실측 최대 10(서울역 환승센터 광역버스) + 여유. 서버(`/api/transit/track`
 * `routeIds`)가 이 값으로 400을 내고 클라이언트(`guideLanesOf`)가 같은 값으로 자른다 — 한쪽만 바꾸면 대기 폴이
 * 전부 400이 되어 목록이 「조회 실패」에 머문다.
 */
export const SEOUL_WAIT_ROUTE_SET_MAX = 12;

/** 안내 leg의 노선 하나(E76). `key`는 대기 폴 항목의 `route`와 맞추는 값(서울버스 busRouteId). */
export interface TransitGuideLane {
  lineName: string;
  lineNameEn?: string;
  key: string;
}

/**
 * 서버 노선 집합 → 안내 노선 집합(E76 §4.1). 서울버스는 키가 TOPIS ID라 키가 없는 노선은 대기 폴이 찾을 수 없으므로 빼고,
 * 지방버스(E76 후속 ⓓ)는 키가 노선 번호다. 첫 항목이 leg 자신이 아니면(계약 위반) 통째로 버린다.
 */
function guideLanesOf(leg: TransitLeg, trackMode: TransitTrackMode | null): TransitGuideLane[] | null {
  // 지방버스(E76 후속 ⓓ): 키는 노선 번호 — TAGO 도착 `routeno`와 같은 축(단일 노선 추적이 이미 `routeNo === lineName`으로
  // 거른다). 줄은 버튼이 아니고 잠금은 근사 버튼 하나라 고른 노선으로 leg를 바꾸는 일은 없다(집합은 폴·문장에만 쓰인다).
  if (trackMode === "tagoBus") {
    if (!leg.lanes || !leg.lineName) return null;
    const seen = new Set<string>();
    const lanes = leg.lanes.flatMap((lane): TransitGuideLane[] => {
      if (!lane.lineName || seen.has(lane.lineName)) return [];
      seen.add(lane.lineName);
      return [{ lineName: lane.lineName, ...(lane.lineNameEn ? { lineNameEn: lane.lineNameEn } : {}), key: lane.lineName }];
    });
    if (lanes.length < 2 || lanes[0].key !== leg.lineName) return null;
    return lanes.slice(0, SEOUL_WAIT_ROUTE_SET_MAX);
  }
  if (trackMode !== "seoulBus" || !leg.lanes || !leg.serviceRouteId) return null;
  const lanes = leg.lanes.flatMap((lane): TransitGuideLane[] =>
    lane.serviceRouteId
      ? [{ lineName: lane.lineName, ...(lane.lineNameEn ? { lineNameEn: lane.lineNameEn } : {}), key: lane.serviceRouteId }]
      : [],
  );
  if (lanes.length < 2 || lanes[0].key !== leg.serviceRouteId) return null;
  // 상한 밖은 ODsay 순서 뒤쪽부터 버린다(첫 항목 = 추천 노선은 남는다).
  return lanes.slice(0, SEOUL_WAIT_ROUTE_SET_MAX);
}

/** 대기 폴 항목의 노선(E76). 집합 폴이 아니거나(항목에 `route` 없음) 집합 밖 키면 null. */
export function laneForItem(leg: TransitGuideLeg, item: TrackItem): TransitGuideLane | null {
  if (!leg.lanes || item.route == null) return null;
  return leg.lanes.find((lane) => lane.key === item.route) ?? null;
}

/**
 * 고른 노선으로 바꾼 leg(E76 §4.3). 노선 이름·영문·TOPIS ID만 바뀌고 정류소·경유·집합은 그대로다 —
 * ODsay가 같은 정류소 쌍으로 묶은 노선들이라 승차·하차 정류소가 같다. 승차 뒤 폴(`phase=ride`)과
 * 상태 문장·통지가 전부 이 leg를 읽으므로 이 한 자리가 "고른 차량의 노선으로 잠긴다"의 구현이다.
 */
export function legWithLane(leg: TransitGuideLeg, lane: TransitGuideLane): TransitGuideLeg {
  const next: TransitGuideLeg = { ...leg, lineName: lane.lineName, routeId: lane.key };
  if (lane.lineNameEn) next.lineNameEn = lane.lineNameEn;
  else delete next.lineNameEn;
  return next;
}

/**
 * 승차 중 [탑승 변경]이 「지금 어느 역·정류장」을 먼저 묻는가(A16 L3, 서울버스는 E76 후속 ⓔ). 지하철은 역 이름으로 조회하고,
 * 서울버스는 고른 정류장의 `arsId`(대기 폴)·`localId`(하차 순번)가 있어야 그 정류장 기준으로 다시 기다릴 수 있다 — 하나라도
 * 없으면 종전대로 곧장 원래 승차 정류소 대기다. 지방버스는 [탑승 변경]이 없다. Kit `transitReboardStopPickable` 미러.
 */
export function reboardStopPickable(leg: TransitGuideLeg): boolean {
  if (leg.viaStops.length === 0) return false;
  if (leg.trackMode === "subway") return true;
  if (leg.trackMode === "seoulBus") return leg.viaStops.every((stop) => !!stop.arsId && !!stop.localId);
  return false;
}

/**
 * 고른 정류장 기준으로 바꾼 leg(E76 후속 ⓔ, spec `2026-11-07-e76-followup-design.md` §2.2) — 서울버스 재기준. 승차 정류장·경유·
 * 정거장 수가 그 정류장부터이고, 선행 도보는 지난 일이라 지우며, 집합은 그 정류장의 것이 아니라 지운다(서버 `phase=lanes`가
 * 다시 센다). 노선·하차는 그대로다. 지하철 L3처럼 표시 인덱스를 덧씌우지 않는 이유: 하차 추적(`phase=ride`)이 승차 정류장
 * `localId`로 하차 순번을 푸므로, 새 정류장에서 다른 노선을 고르면 원래 승차 정류장 기준으로는 그 노선을 풀 수 없다.
 * 첫 정류장(원래 승차)·하차 정류장·범위 밖은 null(바꾸지 않는다). Kit `transitLegFromStop` 미러.
 */
/** 재기준 leg의 소요 분 — 구간 분 × 남은 정거장 ÷ 정거장 수(반올림). 하나라도 모르면 null. Kit·`:kit` 미러. */
function rebasedMinutes(leg: TransitGuideLeg, stops: number): number | null {
  if (leg.minutes == null || leg.stationCount == null || leg.stationCount <= 0) return null;
  return Math.round((leg.minutes * stops) / leg.stationCount);
}

export function legFromStop(leg: TransitGuideLeg, index: number): TransitGuideLeg | null {
  if (!Number.isInteger(index) || index <= 0 || index >= leg.viaStops.length - 1) return null;
  const stop = leg.viaStops[index];
  const next: TransitGuideLeg = {
    ...leg,
    boardStop: stop,
    boardName: stop.name,
    viaStops: leg.viaStops.slice(index),
    stationCount: leg.stationCount == null ? null : leg.viaStops.length - 1 - index,
    walkBeforeMinutes: null,
    lanesPending: true,
  };
  if (stop.nameEn) next.boardNameEn = stop.nameEn;
  else delete next.boardNameEn;
  // 소요 분도 그 정류장부터 — 정거장 비율로 줄인다(남은 시간 줄이 구간 전체 분을 말하던 결함, E95 리뷰 #1). 모르면 뺀다.
  const minutes = rebasedMinutes(leg, leg.viaStops.length - 1 - index);
  if (minutes == null) delete next.minutes;
  else next.minutes = minutes;
  delete next.lanes;
  return next;
}

/** 재기준 집합 서버 응답의 노선 하나(`/api/transit/track?phase=lanes`, E76 후속 ⓔ). */
export interface TransitLaneRoute {
  routeId: string;
  lineName: string;
  lineNameEn?: string;
}

/**
 * `[지금 노선] + 서버 노선` → 안내 집합(E76 후속 ⓔ §2.4). 첫 항목은 언제나 leg 자신이다 — 서버가 지금 노선을 빼고 보내므로
 * 이름을 모르는 서버가 첫 항목 계약을 어길 길이 없다. 둘 미만이면 null(집합 없음), 상한 `SEOUL_WAIT_ROUTE_SET_MAX`.
 * Kit `transitLanesWithRoutes` 미러.
 */
export function lanesWithRoutes(leg: TransitGuideLeg, routes: TransitLaneRoute[]): TransitGuideLane[] | null {
  if (!leg.routeId) return null;
  const self: TransitGuideLane = {
    lineName: leg.lineName,
    ...(leg.lineNameEn ? { lineNameEn: leg.lineNameEn } : {}),
    key: leg.routeId,
  };
  const seen = new Set([self.key]);
  const rest = routes.flatMap((r): TransitGuideLane[] => {
    if (!r.routeId || !r.lineName || seen.has(r.routeId)) return [];
    seen.add(r.routeId);
    return [{ lineName: r.lineName, ...(r.lineNameEn ? { lineNameEn: r.lineNameEn } : {}), key: r.routeId }];
  });
  const lanes = [self, ...rest].slice(0, SEOUL_WAIT_ROUTE_SET_MAX);
  return lanes.length >= 2 ? lanes : null;
}

/**
 * 승차 중 노선을 모르는가(E76 후속 ⓕ·ⓓ) — 근사 잠금(서울버스 [이미 탔어요]·지방버스 근사) ∧ (같은 하차 정류소로 가는 노선이
 * 둘 이상 ∨ 재기준 정류장의 집합 미조회)이면 어느 노선에 탔는지 앱이 모른다. 그때 승차 중 문장의 노선 자리는 「버스」다(탄 노선을 묻지 않는다, 위원장 판정).
 * 상태에서 **유도**한다 — leg에 표식을 저장하면 탑승 변경·취소 경로마다 지우고 다시 세워야 하고 하나를 빠뜨리면 낡은 표식이
 * 남는다. Kit `transitRideLineUnconfirmed` 미러.
 */
export function rideLineUnconfirmed(leg: TransitGuideLeg, lock: TransitLock | null): boolean {
  return (
    lock != null &&
    isApproxTransitLock(lock) &&
    leg.mode === "bus" &&
    ((leg.lanes?.length ?? 0) >= 2 || leg.lanesPending === true)
  );
}

/**
 * 출구 번호 소비자 형식 게이트(spec 2026-09-02 §5.1): 양끝 공백만 제거한 뒤 `^\d+(-\d+)?$`.
 * 가운데 공백을 지우면 `"1 2"`가 12번 출구로 둔갑하므로 trim만 한다. 미달은 null(부재).
 */
export function validExitNo(raw: string | undefined | null): string | null {
  if (raw == null) return null;
  const t = raw.trim();
  return /^\d+(-\d+)?$/.test(t) ? t : null;
}

export interface TransitGuideRoute {
  legs: TransitGuideLeg[];
  /** 마지막 하차 뒤 목적지까지 도보(분) — 완료 문구 분기(§4.1). */
  walkAfterMinutes: number | null;
}

/**
 * 폴링 항목(라우트 판별 union의 클라 투영, §7). message는 완성 문장이되 **upstream
 * 원문이라고 가정하지 말 것** — 서울버스 승차 국면은 서버가 잔여 꼬리를 떼고 어미를
 * 다듬어 내려보낸다. 이 안에서 브래킷 패턴을 다시 파싱하면 조용히 어긋난다.
 */
export interface TrackItem {
  vehicleId: string | null;
  direction: string;
  message: string;
  /** 잔여 정거장 수(§6.2 추출 — 서버 계산). 추출 실패는 null(사다리만 비활성). */
  remainingStops: number | null;
  destinationName: string | null;
  express: boolean;
  arrivalCode: string | null;
  /** 현재 위치 역명(지하철 arvlMsg3, §12.2) — 미제공 수단은 null. */
  currentLocation?: string | null;
  /** 데이터 수신 시각 원문(recptnDt, §12.1 스냅숏 정체성) — 미제공은 null. */
  dataStamp?: string | null;
  /** 데이터 나이(초, 서버 계산·클램프). null = 미제공 또는 동결 판정 불가(§12.1 ⓑ). */
  dataAgeSeconds?: number | null;
  /**
   * 조회 역에 「도착」으로 실렸지만 이미 떠난 것으로 서버가 판정한 열차(A74, 지하철 arvlCd 1 한정). 참일 때만
   * 실린다. 승차 승격을 **막는 쪽으로만** 쓴다 — 하차역 도착 확정(코드 1)은 이 값을 읽지 않는다.
   */
  departedLikely?: boolean;
  /** 그 역 승강장에 선 뒤 지난 시간(초, A74 계측·로그용). 「도착」 항목에만, 알 수 없으면 부재. */
  platformAgeSeconds?: number;
  /**
   * 영문 조각(E27 잔여 ①, `lang=en` 요청에만 실린다 — spec 2026-09-01 §3.2 행렬).
   *
   * ⚠ 위 한국어 필드는 en 응답에서도 한국어다 — 실시간 매핑·종착 검사·현재역 인덱스가
   * 전부 그 값으로 조인하므로 여기 영문이 들어가면 조인이 조용히 죽는다.
   * ⚠ **`messageEn`만 빈 문자열이 유효한 값이다**(TAGO는 ko도 완성 문장이 없어 `""`).
   * 나머지 셋의 `""`는 정보 소실이라 투영 단계에서 부재로 정규화한다.
   */
  messageEn?: string;
  directionEn?: string;
  destinationNameEn?: string;
  currentLocationEn?: string;
  /**
   * 이 항목의 노선 키(E76, 노선 집합 대기 폴 응답에만 — 서울버스 busRouteId). 소비자는 leg의 `lanes`에서
   * 같은 키를 찾아 노선 번호를 읽는다(`laneForItem`). 단일 노선 폴엔 부재.
   */
  route?: string;
}

export type TrackPoll =
  | { kind: "ok"; items: TrackItem[] }
  | { kind: "empty" }
  | { kind: "unsupported" }
  | { kind: "failed" };

/** 대기 목록 0건 사유(§13.3): 진짜 0건 / 필터 전멸(rawCount>0) / 조회 실패·미지원. */
export type WaitingEmptyReason = "none" | "filtered" | "unavailable";

/** 대기 폴 결과 → 0건 사유 판정(§13.3). rawCount는 노선 필터 전 원시 건수. */
export function waitingEmptyReason(
  poll: TrackPoll,
  rawCount: number | null,
): WaitingEmptyReason | null {
  if (poll.kind === "ok" && poll.items.length > 0) return null;
  if (poll.kind === "empty" || poll.kind === "ok") {
    return (rawCount ?? 0) > 0 ? "filtered" : "none";
  }
  return "unavailable";
}

export type TransitInput =
  | { kind: "poll"; seq: number; phaseGen: number; poll: TrackPoll }
  | { kind: "board"; lock: TransitLock }
  /** boarding → riding 사용자 선언. 입력 자체는 불변이고 UI가 이 입력을 낼 수 있는 때만 좁혔다
   *  (N3 ① 2026-09-11 — 관측이 끝난 국면의 [선택한 열차에 탔어요]). Kit `.confirmBoarded` 미러. */
  | { kind: "confirmBoarded" }
  /** "탑승 변경 취소" — previousLock으로 previousPhase 복귀(종전 board(previousLock) 폐기). */
  | { kind: "restoreBoarding" }
  | { kind: "changeBoarding" }
  | { kind: "advance" }
  /** 하차역 선언(A37 ②, 2026-09-11): 역 선택에서 하차역을 고르면 그 leg를 확정 도착으로 끝낸다. */
  | { kind: "declareArrived" }
  /** "이미 탔어요" 흐름의 식별 잠금(A34 ②): 지나는 역 목록의 열차로 waiting → riding(declared) 직행. */
  | { kind: "boardAboard"; lock: TransitLock }
  /** 구간 직접 시작(A93 D4) — 넘겨 본 구간에서 안내를 시작한다. 국면과 무관하고 뒤로도 간다. `legs.length`는 승차 종료. */
  | { kind: "startLeg"; index: number }
  /** 하차역에 온 것으로 보인다(A93 D7) — 판정은 이 머신 밖이 하고, 여기서는 받을 수 있는 상태인지만 본다. */
  | { kind: "alightPresumed"; phaseGen: number };

/**
 * riding 진입 경위 — observed=승차 정류소 도착 관측(지하철 진입 0·도착 1), declared=사용자 선언·근사 잠금,
 * departed=서울버스 "곧 도착"(잔여 0) 뒤 소실 관측(A41 — 그 차량이 서고 떠났다. 정차 자체는 API에 없다).
 */
export type TransitBoardedCause = "observed" | "declared" | "departed";

/**
 * 구조화 안내 이벤트 — 한 입력당 최대 1개(§4.2 원자 전이). 문구는 플랫폼이
 * 조립하되 완성 문장(message)은 원문 병치(문법 결합 금지, §6.1).
 */
export type TransitGuideEvent =
  | { kind: "boarded"; legIndex: number; cause: TransitBoardedCause }
  /** 차량 선택(boarding 진입) — 활성화 응답은 소비자가 .high로 낭독. */
  | { kind: "vehicleSelected"; legIndex: number }
  /** boarding: 선택 차량의 승차 정류소 접근(첫 관측 + 사다리 3·2·1). */
  | { kind: "approaching"; remaining: number | null; message: string; messageEn?: string }
  /** boarding: 잔여 1에서 소실(잔여 0 미관측) — 지나갔을 수 있다. 국면 유지, 사용자 선택 요청. */
  | { kind: "vehiclePassed" }
  /**
   * boarding 지하철: 고른 뒤 첫 관측이 곧 「도착」(A74) — 그 도착은 관측이 아니라 이미 지난 일일 수 있어 승격하지
   * 않고 사용자 확인을 청한다. 국면 유지, 선언 버튼이 선다(`boardingDeclareOffered`).
   */
  | { kind: "boardConfirmNeeded" }
  /**
   * boarding 지하철: 확인을 기다리던(또는 다가오는 것을 지켜보던) 열차가 떠났다(A74) — 탔다면 선언, 아니면 다른 차량을 고르게 다시 묻는다.
   * 「이미 출발」만 말하면 탄 사람에게 거짓이고 riding으로 가는 길이 선언뿐임이 전해지지 않는다.
   */
  | { kind: "boardConfirmLapsed" }
  /**
   * boarding 서울버스: 잔여 0("곧 도착" = 직전 정류소 출발, A41 spec 2026-09-12 §0) 첫 관측. 승격이 아니라
   * 임박이다. payload 없음 — 문장에 항목 값이 필요 없다("곧 도착" 원문은 `lastMessage`로 이미 흐른다).
   */
  | { kind: "arrivingAtBoardStop" }
  /** riding 서울버스: 하차 정류소 기준 잔여 0 첫 관측(A41) — 직전 정류소 정차 중에도 켜진다(A69, 문장은 "다음 정류장"). */
  | { kind: "arrivingAtAlightStop" }
  | {
      kind: "trackingStarted";
      message: string;
      messageEn?: string;
      remaining: number | null;
      arrivalCode: string | null;
    }
  | {
      kind: "countdown";
      remaining: number;
      message: string;
      messageEn?: string;
      currentLocation: string | null;
      currentLocationEn?: string;
      arrivalCode: string | null;
    }
  | { kind: "messageChanged"; message: string; messageEn?: string; arrivalCode: string | null }
  | { kind: "arrived"; certain: boolean }
  | { kind: "backOnTrack"; message: string; messageEn?: string; arrivalCode: string | null }
  | { kind: "approxVehicleChanged"; message: string; messageEn?: string }
  | { kind: "signalLost" }
  | { kind: "neverSeen" }
  | { kind: "upstreamFailed" }
  | { kind: "signalRecovered" }
  | { kind: "legAdvanced"; legIndex: number; final: boolean }
  | { kind: "boardingReset" }
  | { kind: "capSlowed" };

export interface TransitStepResult {
  state: TransitGuideState;
  event: TransitGuideEvent | null;
}

export interface TransitGuideState {
  legIndex: number;
  phase: TransitPhase;
  /** phase 전이마다 증가 — 늦은 폴링 응답의 커밋 차단 축(§4.2). */
  phaseGen: number;
  /** 마지막으로 커밋한 폴링 seq(단조). */
  lastSeq: number;
  signal: TransitSignal;
  lock: TransitLock | null;
  /** 탑승 변경으로 해제한 직전 잠금(§13.1) — "탑승 변경 취소"의 복귀 대상. */
  previousLock: TransitLock | null;
  /** previousLock이 해제되기 전의 국면(boarding·riding) — restoreBoarding의 복귀 목적지. */
  previousPhase: TransitPhase | null;
  remaining: number | null;
  lastMessage: string | null;
  /** `lastMessage`의 영문(E27 잔여 ①) — 상시 표시 상태줄이 읽는다. 결측이면 그 줄은 ko. */
  lastMessageEn: string | null;
  /**
   * 잠금 항목의 도착 코드(지하철 arvlCd, A27) — 승차 국면 상태줄이 `lastMessage`(조회역 기준 열차 위치
   * 서술) 대신 탑승자 시점 문장을 고르는 축. 버스·미제공은 null.
   */
  lastArrivalCode: string | null;
  lastUpdatedAt: number | null;
  /** 잠금 항목의 현재 위치 역명(arvlMsg3, §12.2) — countdown 병치·M3 탑승 위치 축. */
  currentLocation: string | null;
  /** 잠금 항목의 recptnDt 원문(§12.1 스냅숏 정체성 — 동일 스냅숏 무정보 폴 판정). */
  dataStamp: string | null;
  /** 데이터 나이(초, 서버 계산). null = 미제공·동결 판정 불가(§12.1) — 표기 생략. */
  dataAgeSeconds: number | null;
  /** arrived 국면의 확정(도착 관측)/추정(소실) 구분 — 문구 3-state(§4.2). */
  arrivedCertain: boolean;
  /** 사다리 래치: 마지막 발화 잔여값(이보다 작아질 때만 재발화, 증가에 비가역). */
  ladderAnnounced: number | null;
  trackingAnnounced: boolean;
  /**
   * boarding에서 자동 승격을 미루고 사용자 확인을 기다리는 중(A74): 고른 뒤 첫 관측이 곧 「도착」이었다.
   * 서 있는 동안 도착 관측(진입 0·도착 1)은 승격하지 않는다. 잠금 추적 초기화가 내린다.
   */
  boardConfirmPending: boolean;
  /**
   * 이 잠금의 열차가 승차역을 떠난 것으로 한 번이라도 관측됐다(A74, 잠금 단위 래치). 서버의 「떠남」 판정은
   * 폴마다 풀릴 수 있어(위치 조회 실패·수신 시각 재기록) 값을 매번 새로 읽으면 떠난 열차가 다음 폴에 승격된다.
   * 한 번 서면 이 잠금으로는 자동 승격하지 않고, 탈출은 선언과 [다른 차량 선택]뿐이다. 떠남 통지의 1회 래치를 겸한다.
   */
  boardDepartedSeen: boolean;
  /**
   * 이번 riding 진입 이후 하차역 목록 조회가 결과(ok·empty)를 돌려준 횟수(A36 ①). 한 번도
   * 관측되지 않은 채 NEVER_SEEN_POLLS에 닿으면 neverSeen. 시간이 아니라 횟수인 이유: 벽시계는
   * 주머니에 넣어 둔 시간·조회 실패 구간·앱이 재워진 구간을 "차량 확인 안 됨"의 근거로 셌다(09-05
   * 실사고). 실패 폴은 세지 않고 riding 밖에서는 오르지 않는다. Kit `ridingPolls` 미러.
   */
  ridingPolls: number;
  /** 잠금 차량 연속 미등장 폴 수(소실·도착 추정 판정). */
  missCount: number;
  failCount: number;
  failSince: number | null;
  pollCount: number;
  capAnnounced: boolean;
}

// === 상수 (§4.2·§7) ===

/** 사다리 임계(잔여 정거장) — 이하 도달 시 낭독, 초과 감소는 표시만(§6.1). */
export const LADDER_MAX = 3;
/** 조회 실패 통지: 연속 N회 또는 첫 실패 후 N초 중 먼저(§4.2). */
export const FAIL_NOTIFY_COUNT = 3;
export const FAIL_NOTIFY_MS = 90_000;
/** 소실 판정: 관측되다 연속 N폴 미등장(§4.2). */
export const MISS_LOST_COUNT = 3;
/**
 * 도착 추정: 직전 잔여 ≤1 ∧ 연속 N폴 미등장(§4.2). A41부터는 서울버스 boarding의 `departed` 승격 임계이기도
 * 하다(잔여 0 뒤 연속 N폴 미등장 = 서고 떠났다 — 깜빡임 방어, 실호출 53대 재등장 0건).
 */
export const MISS_ARRIVE_COUNT = 2;
/**
 * 첫 관측 전 미등장 상한(A16 L2) — riding 조회 **횟수**(A36 ①, 2026-09-11). 관측된 뒤의 소실은
 * MISS_LOST_COUNT가 맡고, 이 축은 "한 번도 못 본" 상태 전용이라 두 축이 같은 결함을 잡지 않는다.
 *
 * ⚠ 종전엔 시간(10분)이었고 그 근거는 "화면 잠금 중 폴이 멎으면 횟수 기반은 시한이 늦게 온다"였다.
 * 그 전제(백그라운드 폴 정지)가 A36에서 결함으로 판정됐다 — 조회하지 않은 시간을 "못 봤다"의
 * 근거로 세면 안 된다. 10회 = 미등장 riding 주기 60초 × 10 = 종전 10분과 등가. Kit 미러.
 * ⚠ 잠정값 — 실승차 판정 대상(BACKLOG §2 A36 행).
 */
export const NEVER_SEEN_POLLS = 10;
/** 세션 폴링 캡 — 도달 시 주기 강등 + 1회 통지(조용한 사망 금지, §7). */
export const SESSION_POLL_CAP = 240;
/**
 * boarding 도착 관측의 신선도 상한(초) — 서버 STALE_FROZEN_SECONDS와 같은 값. 종착
 * 코드(1·2)가 동결된 레코드는 선택 직후 폴에 "새 도착"으로 둔갑한다(설계 리뷰 C3).
 */
export const BOARD_STOP_FRESH_SECONDS = 120;

/**
 * A41(설계 리뷰 M1): 서울버스에서 잔여 0("곧 도착")을 본 뒤의 추정 도착 — 소실이 계속되는 것은 새 정보가 아니라
 * 예상된 후속이다(그 소실이 곧 "서고 떠났다"의 신호였다). 이 상태에선 `signalLost`를 내지 않고 폴을 60초로
 * 늦춘다(0이 아닌 이유: 재관측 `backOnTrack`이 가역성의 유일한 문). 지하철 추정(1정거장 전 소실)은 종전대로
 * 경고한다. 래치 0은 `resetLockTracking`을 지나지 않는 한 유지되므로 "0을 봤다"의 표식으로 쓴다.
 */
function seoulBusArrivedAfterSoon(state: TransitGuideState): boolean {
  return (
    state.phase === "arrived" &&
    !state.arrivedCertain &&
    state.lock?.mode === "seoulBus" &&
    state.ladderAnnounced === 0
  );
}

/** 폴링 주기(§7 적응형, M1 개정). 0 = 폴링 없음(done·untrackable). */
export function pollIntervalMs(state: TransitGuideState): number {
  if (state.phase === "done" || state.signal === "untrackable") return 0;
  // 확정 도착(관측·선언) 뒤의 폴은 상태를 바꿀 수 없다(backOnTrack은 추정 도착만) — 예산만 쓴다(A37 ②).
  if (state.phase === "arrived" && state.arrivedCertain) return 0;
  // 비관측 잠금의 riding(A34 ①): 매칭하지 않기로 한 목록을 읽지 않는다.
  if (state.phase === "riding" && state.lock != null && isUnobservedTransitLock(state.lock)) return 0;
  if (state.capAnnounced) return 60_000;
  // boarding은 waiting과 같은 엔드포인트(승차 정류소)라 같은 주기.
  if (state.phase === "waiting" || state.phase === "boarding") return 20_000;
  // A41(설계 리뷰 M2): riding 첫 조회 한 번만 15초. 서울버스 승격이 "곧 도착 뒤 소실"(출발 20~40초 뒤)로 밀려
  // 첫 하차 정류소 폴이 60초 뒤면 짧은 구간(마을버스 1~2정거장)의 하차 신호를 통째로 놓친다. 즉폴이 아닌
  // 이유는 승격 문장의 지연 슬롯을 침범하지 않기 위해서다(N3 ① H1). 선언 진입은 즉폴이 있어 ridingPolls가
  // 곧 1이 되므로 영향이 없다.
  if (state.phase === "riding" && !state.trackingAnnounced && state.ridingPolls === 0) return 15_000;
  if (seoulBusArrivedAfterSoon(state)) return 60_000;
  // riding·arrived(재관측 감시): 미등장 60s / 추적 중 15s(§12 — 원거리 30s 폐지:
  // upstream이 이미 15~25초 낡아 폴 간격이 체감 지연의 가산 항이었다).
  return state.trackingAnnounced ? 15_000 : 60_000;
}

/** 이벤트 → 통지 채널·톤 매핑(§6.1). 웹·iOS 공용 의미론(발화 채널은 플랫폼 재량). */
export function eventProfile(event: TransitGuideEvent): {
  interrupt: boolean;
  tone: "start" | "ladder" | "imminent" | "arrive" | "weak" | null;
} {
  switch (event.kind) {
    case "countdown":
      return event.remaining <= 1
        ? { interrupt: true, tone: "imminent" }
        : { interrupt: false, tone: "ladder" };
    case "approaching":
      // 내 정류소에 거의 왔다 — 지금 움직여야 하는 신호(riding 사다리와 같은 축).
      return event.remaining != null && event.remaining <= 1
        ? { interrupt: true, tone: "imminent" }
        : { interrupt: false, tone: "ladder" };
    case "arrivingAtBoardStop":
    case "arrivingAtAlightStop":
      // 곧 온다/곧 내린다 — 잔여 ≤1 사다리와 같은 축(A41).
      return { interrupt: true, tone: "imminent" };
    case "boardConfirmLapsed":
      // 답을 기다리는 질문이라 끼어든다. 탔다면 이 버튼이 하차 알림으로 가는 유일한 길이다.
      return { interrupt: true, tone: "weak" };
    case "arrived":
      return { interrupt: true, tone: "arrive" };
    case "boarded":
      // 도착 관측은 "지금 타라"라 interrupting, 선언·출발 관측(departed)은 사용자가 이미 행동한 뒤라 기본.
      return { interrupt: event.cause === "observed", tone: "start" };
    case "legAdvanced":
      // 마지막 구간 완료는 여정 종료라 도착 종(도보 도착 동형). 중간 구간은 다음 구간 시작.
      return { interrupt: false, tone: event.final ? "arrive" : "start" };
    case "vehiclePassed":
      return { interrupt: false, tone: "weak" };
    case "boardConfirmNeeded":
      // 열차가 지금 승강장에 있을 수 있다 — 지금 움직여야 하는 신호(도착 관측 승격과 같은 축).
      return { interrupt: true, tone: "imminent" };
    case "trackingStarted":
      return { interrupt: false, tone: "ladder" };
    case "signalLost":
    case "neverSeen":
    case "upstreamFailed":
      return { interrupt: false, tone: "weak" };
    default:
      return { interrupt: false, tone: null };
  }
}

// === 노선 매핑표 (§5.1) — ODsay 지하철 lane.name ↔ 서울 실시간 subwayId ===

/**
 * ODsay는 "수도권 5호선"·"수도권 수인.분당선"처럼 접두·구분자가 붙는다.
 * 실시간 API 커버 노선(seoul-subway-arrival SUBWAY_LINES)과의 명시 대응표.
 * 키는 구분자·공백 제거 + "수도권" 접두 제거의 정규화 코어.
 */
const ODSAY_SUBWAY_LINES: Record<string, string> = {
  "1호선": "1001",
  "2호선": "1002",
  "3호선": "1003",
  "4호선": "1004",
  "5호선": "1005",
  "6호선": "1006",
  "7호선": "1007",
  "8호선": "1008",
  "9호선": "1009",
  "GTX-A": "1032",
  중앙선: "1061",
  경의중앙선: "1063",
  공항철도: "1065",
  경춘선: "1067",
  수인분당선: "1075",
  신분당선: "1077",
  경강선: "1081",
  우이신설선: "1092",
  서해선: "1093",
  신림선: "1094",
};

function subwayLineCore(name: string): string {
  return name
    .replace(/^수도권\s*/, "")
    // ODsay는 급행 운행 구간을 별도 lane으로 주고 이름 끝에 "(급행)"을 붙인다
    // (실호출 2026-08-23: 급행 `수도권 9호선(급행)` / 완행 `수도권 9호선`).
    // 벗기지 않으면 매핑표가 미스라 급행 leg의 trackMode가 통째로 null이 되어
    // 급행을 탄 사용자에게만 실시간 안내가 사라진다.
    // ⚠ 괄호 일반이 아니라 이 한 토큰만 벗긴다 — 공항철도 "(직통)"처럼 실시간
    // 도착 피드에 축이 없는 다른 등급까지 매핑하면 영원한 미등장이 된다.
    .replace(/\(급행\)\s*$/, "")
    .replace(/[.·\s]/g, "")
    .trim();
}

/** ODsay 지하철 노선명 → 서울 실시간 subwayId(미수록 = 실시간 미커버 = null). */
export function subwayIdForOdsayLine(lineName: string): string | null {
  return ODSAY_SUBWAY_LINES[subwayLineCore(lineName)] ?? null;
}

// === 경로 조립 (§4.1) ===

/** 탑승 leg의 추적 수단 분류(§5.1 매핑표·§5.2 판별자). */
export function classifyTrackMode(
  leg: TransitLeg,
  boardStop: TransitLegStop | null,
  alightStop: TransitLegStop | null,
): TransitTrackMode | null {
  if (leg.mode === "subway") {
    return subwayIdForOdsayLine(leg.lineName ?? "") ? "subway" : null;
  }
  // 서울버스(TOPIS): 양 끝 정류소가 서울(stationCityCode 1000) ∧ arsID·stId ∧
  // TOPIS 노선 ID 보유. arsID·localStationID는 지방 BIS도 채우므로 단독 판별 금지.
  const topis =
    leg.serviceRouteId != null &&
    boardStop?.cityCode === "1000" &&
    alightStop?.cityCode === "1000" &&
    !!boardStop.arsId &&
    !!boardStop.localId &&
    !!alightStop.localId;
  if (topis) return "seoulBus";
  // 지방버스 근사: 하차 정류소 좌표(TAGO 최근접 해석)와 노선 번호만 있으면 성립.
  if (alightStop && leg.lineName) return "tagoBus";
  return null;
}

/**
 * TransitRoute(+stops) → 안내 경로. 탑승 leg가 없으면 null(시작 게이트 축).
 * 도보 leg는 다음 탑승 leg의 walkBeforeMinutes로, 말미 도보는 walkAfterMinutes로.
 */
export function buildTransitGuideRoute(route: TransitRoute): TransitGuideRoute | null {
  const legs: TransitGuideLeg[] = [];
  let pendingWalk: number | null = null;
  for (const leg of route.legs) {
    if (leg.mode === "walk") {
      pendingWalk = (pendingWalk ?? 0) + leg.minutes;
      continue;
    }
    const stops = leg.stops ?? [];
    const boardStop = stops.length > 0 ? stops[0] : null;
    const alightStop = stops.length > 1 ? stops[stops.length - 1] : null;
    // ⚠ ko/en 폴백 순서 짝(§3.4): ko가 `fromName`을 골랐으면 en도 `fromNameEn`을 봐야 한다.
    // `fromName`은 있는데 `fromNameEn`이 없을 때 `boardStop.nameEn`으로 흘러가면 같은 자리가
    // 서로 다른 정류소를 가리키게 된다 — 그래서 **같은 원천끼리만** 짝짓는다.
    const boardNameEn = leg.fromName != null ? leg.fromNameEn : boardStop?.nameEn;
    const alightNameEn = leg.toName != null ? leg.toNameEn : alightStop?.nameEn;
    const exitAlight = validExitNo(leg.exit?.alight);
    const trackMode = classifyTrackMode(leg, boardStop, alightStop);
    const lanes = guideLanesOf(leg, trackMode);
    legs.push({
      mode: leg.mode,
      lineName: leg.lineName ?? "",
      ...(leg.lineNameEn ? { lineNameEn: leg.lineNameEn } : {}),
      trackMode,
      boardName: leg.fromName ?? boardStop?.name ?? "",
      ...(boardNameEn ? { boardNameEn } : {}),
      alightName: leg.toName ?? alightStop?.name ?? "",
      ...(alightNameEn ? { alightNameEn } : {}),
      boardStop,
      alightStop,
      viaStops: stops,
      stationCount: leg.stationCount ?? null,
      routeId: leg.serviceRouteId ?? null,
      wayCode: leg.serviceWayCode ?? null,
      walkBeforeMinutes: pendingWalk,
      minutes: leg.minutes,
      ...(leg.quickExit ? { quickExit: leg.quickExit } : {}),
      ...(leg.expressStops?.length ? { expressStops: leg.expressStops } : {}),
      ...(leg.expressStopIds?.length ? { expressStopIds: leg.expressStopIds } : {}),
      ...(exitAlight ? { exitAlight } : {}),
      ...(lanes ? { lanes } : {}),
    });
    pendingWalk = null;
  }
  if (legs.length === 0) return null;
  return { legs, walkAfterMinutes: pendingWalk };
}

// === 승차 전 도보 핸드오프 판정 (A25, spec 2026-08-30 §3) — 순수, Kit 미러 ===

/** 첫 탑승 leg 앞 도보를 도보 실시간 안내로 돌릴 대상. null = 종전 경로(도보 없음·정보 결손). */
export interface TransitPrewalkTarget {
  name: string;
  /** 영문 승차역명(E27 잔여 ①) — 도보 세션 목적지 라벨·통지가 읽는다. 결측이면 그 줄은 ko. */
  nameEn?: string;
  lat: number;
  lng: number;
  minutes: number;
}

/**
 * 하한은 `walkBeforeMinutes ≥ 1`(0분은 역 안 이동), 좌표는 유한·(0,0) 아님. 거리 축을
 * 따로 두지 않는다(같은 정보의 두 임계는 drift). 두 번째 leg 이후의 도보는 대상이 아니다.
 */
export function transitPrewalkTarget(route: TransitGuideRoute): TransitPrewalkTarget | null {
  const leg = route.legs[0];
  if (!leg) return null;
  const minutes = leg.walkBeforeMinutes;
  if (minutes == null || minutes < 1) return null;
  const stop = leg.boardStop;
  if (!stop) return null;
  if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) return null;
  if (stop.lat === 0 && stop.lng === 0) return null;
  return {
    name: leg.boardName,
    ...(leg.boardNameEn ? { nameEn: leg.boardNameEn } : {}),
    lat: stop.lat,
    lng: stop.lng,
    minutes,
  };
}

/**
 * 도보를 안내로 소비한 뒤의 경로 — legs[0].walkBeforeMinutes만 null. 값 복사(원본 불변).
 * 대기 문맥·조망·legAdvanced가 같은 필드를 읽으므로 한 곳에서 지운다(문장마다 분기 금지).
 */
export function withoutPrewalk(route: TransitGuideRoute): TransitGuideRoute {
  return withoutWalkBefore(route, 0);
}

/**
 * 구간 `legIndex` 앞 도보를 지운 경로(Kit 동명 미러). 이전 구간으로 돌아갈 때(A93 D4) 그 승차역까지는 이미 걸었으므로
 * 「도보 N분 이동 후」를 다시 말하지 않게 한다. 범위 밖이면 그대로.
 */
export function withoutWalkBefore(route: TransitGuideRoute, legIndex: number): TransitGuideRoute {
  return { ...route, legs: route.legs.map((l, i) => (i === legIndex ? { ...l, walkBeforeMinutes: null } : l)) };
}

// === 열차 선택 목록 필터 (§5.1) — 순수 판정, UI가 소비 ===

/**
 * 급행 후보의 하차역 정차 판정(A16 L1, spec 2026-09-02 §4.2).
 * - `skips`: 결정적 미도달(활성화 차단 + "이 급행은 {하차역}에 서지 않습니다")
 * - `stops`: 정차 확정("급행, {하차역} 정차")
 * - `unknown`: 판정 불가(집합 부재·판정 자격 미달 — 종전 `expressCheck` 문장, 차단 금지)
 */
export type ExpressVerdict = "skips" | "stops" | "unknown";
/** 활성화 차단의 단일 사유 — 소비자는 `unreachable != null`로만 버튼을 만들지 않는다. */
export type UnreachableReason = "terminatesEarly" | "expressSkipsAlight";

export interface BoardingCandidate {
  item: TrackItem;
  /** 결정적 미도달 사유(종착 앞 / 급행 통과). null이면 선택 가능. 두 사유가 겹치면 종착이 앞이다. */
  unreachable: UnreachableReason | null;
  /** 급행 판정. 급행이 아니면 null. */
  express: ExpressVerdict | null;
  /** 방향 판정 성공 여부 — 전체 0건이면 목록 앞에 "방면 확인" 안내(§5.1). */
  directionMatched: boolean;
}

/**
 * 급행 판정. **ID 판정이 1순위**(`expressStopIds` ∧ `alightStop.stationId` — 정규화 없음, 별칭 위험 0),
 * 이름 판정은 ID가 없을 때의 폴백이고 자격이 붙는다(설계 리뷰 #11·2차 #2): ⓐ하차역 이름이
 * `viaStops` 표기와 조인되고 ⓑ집합이 `viaStops`와 이름을 공유해야 한다 — 그 밖의 미포함은 별칭일 수
 * 있어 `unknown`이다. 차단은 근거가 조인된 이름·ID에서만 나온다.
 */
export function expressVerdict(item: TrackItem, leg: TransitGuideLeg): ExpressVerdict | null {
  if (!item.express) return null;
  const ids = leg.expressStopIds;
  const alightId = leg.alightStop?.stationId;
  if (ids && ids.length > 0 && alightId) {
    return ids.includes(alightId) ? "stops" : "skips";
  }
  const names = leg.expressStops;
  if (!names || names.length === 0) return "unknown";
  const alight = normalizeStopName(leg.alightName);
  if (!alight) return "unknown";
  const viaNames = new Set(leg.viaStops.map((s) => normalizeStopName(s.name)));
  const expressNames = new Set(names.map(normalizeStopName));
  if (!viaNames.has(alight)) return "unknown"; // ⓐ
  if (![...expressNames].some((n) => viaNames.has(n))) return "unknown"; // ⓑ
  return expressNames.has(alight) ? "stops" : "skips";
}

/** "이미 탔어요"에서 급행 확인을 물어야 하는 leg인가 — 급행 집합이 있는 노선만(spec §6). */
export function needsExpressPrompt(leg: TransitGuideLeg): boolean {
  return (leg.expressStopIds?.length ?? 0) > 0 || (leg.expressStops?.length ?? 0) > 0;
}

/** 사용자가 "급행"이라 선언했을 때의 하차역 정차 판정 — 후보 항목 없이 leg만으로(§6). */
export function declaredExpressVerdict(leg: TransitGuideLeg): ExpressVerdict | null {
  return expressVerdict(
    { vehicleId: null, direction: "", message: "", remainingStops: null, destinationName: null, express: true, arrivalCode: null },
    leg,
  );
}

/**
 * 결정적 미도달 사유(단일 술어). 2호선 계열은 종착 축에서만 제외되고(`isLine2Direction`), 급행 축은
 * 순환선과 무관하다(2호선엔 급행이 없다). 선택 진입점(iOS `board(item:)`·웹 `boardCandidate`)도
 * 이 함수로 다시 판정한다(설계 리뷰 2차 #3).
 */
export function unreachableReason(item: TrackItem, leg: TransitGuideLeg): UnreachableReason | null {
  const terminates = isLine2Direction(item.direction)
    ? false
    : terminatesBeforeAlight(item.destinationName, leg);
  if (terminates) return "terminatesEarly";
  if (expressVerdict(item, leg) === "skips") return "expressSkipsAlight";
  return null;
}

/**
 * 2호선 계열 방향 표기. 내선·외선은 2호선 본선 순환과 두 지선(성수·신정)만 쓰고,
 * **그 계열의 종착 필드는 잔여 경로 판정에 쓸 수 없다**(실호출 2026-08-16).
 *
 * - 본선: 13개 역 52표본이 전부 `"성수"`인 **상수**라, 경유 목록에서 성수가
 *   하차역보다 앞선 구간이 통째로 오차단됐다. 닫힌 고리엔 종착 검사가 기대는
 *   전제("경유 순서 = 잔여 경로")가 없다 — 진행 방향 어느 역이든 앞에 있다.
 * - 지선: 종착이 `"성수지선"`·`"신도림지선"`(역명이 아님) 또는 `"신설동"`·`"까치산"`
 *   (그 지선의 종점)이라 어느 쪽도 하차역보다 앞설 수 없다. 지선은 선형이지만
 *   검사가 잡아낼 조기 종착이 애초에 존재하지 않아 제외해도 잃는 보호가 없다.
 */
function isLine2Direction(updnLine: string): boolean {
  return updnLine === "내선" || updnLine === "외선";
}

/**
 * wayCode(1 상행·2 하행) ↔ updnLine 원문 대응. **실호출로 확정한 표기만 판정**하고
 * 나머지는 유보한다(오필터가 과노출보다 나쁘다).
 *
 * 순환선 대응(내선=2·외선=1)은 2026-08-16 실호출로 확정했다: 순환선 반대편 4개 역
 * (을지로입구·강남·신도림·홍대입구)에서 뽑은 ODsay leg 8건이 방향별로 갈렸고,
 * 13개 역 도착 표본 52건의 직전 역(`currentLocation`)이 같은 순환 순서를 어긋남
 * 없이 따랐다.
 */
export function directionMatchesWayCode(updnLine: string, wayCode: number | null): boolean | null {
  if (wayCode == null) return null;
  switch (updnLine) {
    case "상행":
    case "외선":
      return wayCode === 1;
    case "하행":
    case "내선":
      return wayCode === 2;
    default:
      return null;
  }
}

/**
 * 승차 목록 후보 판정(§5.1): 반대 방향이 확실한 열차는 언제나 뺀다. 판정할 수 없는
 * 방향 표기만 매칭이 없을 때 남긴다(오필터로 숨기는 것이 과노출보다 나쁘다).
 *
 * `directionUncertain`은 **"방향 축이 있는데 매칭이 전멸했다"**로 좁힌다(A17,
 * 2026-08-17). 후보 전원의 `direction`이 비어 있으면 그 수단(버스 — upstream이
 * 방향 필드를 주지 않는다)에는 방향 축 자체가 없는 것이라 uncertain이 아니다.
 * 종전엔 빈 문자열이 매칭 실패로 분류돼 **모든 버스 세션**에 "방면을 확인해
 * 주세요"가 붙었는데, 버스 목록엔 방면 정보가 실려 있지 않아 확인할 대상 없는
 * 지시문이었다(마을버스 실승차 계측, 대기 12폴 전부 uncertain).
 */
export function classifyBoardingCandidates(
  items: TrackItem[],
  leg: TransitGuideLeg,
): { candidates: BoardingCandidate[]; directionUncertain: boolean } {
  const plausible = items.filter((item) => directionMatchesWayCode(item.direction, leg.wayCode) !== false);
  const decorated = plausible.map((item): BoardingCandidate => {
    const dir = directionMatchesWayCode(item.direction, leg.wayCode);
    return {
      item,
      // 2호선 계열의 종착 검사 제외는 unreachableReason 안에 있다(그 종착 필드가 판정 근거가
      // 아니라 오차단원이기 때문 — isLine2Direction 주석에 표본).
      unreachable: unreachableReason(item, leg),
      express: expressVerdict(item, leg),
      directionMatched: dir === true,
    };
  });
  const anyMatched = decorated.some((c) => c.directionMatched);
  const hasDirectionAxis = decorated.some((c) => c.item.direction !== "");
  const candidates = anyMatched ? decorated.filter((c) => c.directionMatched) : decorated;
  return { candidates, directionUncertain: hasDirectionAxis && !anyMatched };
}

/** 역명 표기 차이 흡수(부역명 괄호·"역" 접미) — 종착 검사·현재 위치 매칭 공용. */
export function normalizeStopName(s: string): string {
  return s.replace(/\s*\([^)]*\)/g, "").replace(/역$/, "").trim();
}

/**
 * 종착역이 경유 목록에서 하차역보다 앞이면 그 열차는 하차역에 가지 않는다(§5.1).
 * 결정적 판정이므로 활성화 차단 근거. 목록에 없는 종착(노선 밖·표기 상이)은
 * 판정 불가라 차단하지 않는다(오차단이 과노출보다 나쁘다).
 */
export function terminatesBeforeAlight(
  destinationName: string | null,
  leg: TransitGuideLeg,
): boolean {
  if (!destinationName || leg.viaStops.length === 0) return false;
  const dest = normalizeStopName(destinationName);
  const destIdx = leg.viaStops.findIndex((s) => normalizeStopName(s.name) === dest);
  const alightIdx = leg.viaStops.findIndex(
    (s) => normalizeStopName(s.name) === normalizeStopName(leg.alightName),
  );
  if (destIdx < 0 || alightIdx < 0) return false;
  return destIdx < alightIdx;
}

/**
 * 경유 목록에서 현재 위치 역명(arvlMsg3, §12.2)의 인덱스(§14.1 경유역 탑승 위치).
 * 지하철 잠금 추적에서만 값이 오고, 미매칭(노선 밖 표기·버스)은 무표기가 정답이라
 * null. 표기 차이는 종착 검사와 같은 정규화로 흡수한다.
 */
export function viaStopCurrentIndex(
  leg: TransitGuideLeg,
  currentLocation: string | null,
): number | null {
  if (!currentLocation) return null;
  const target = normalizeStopName(currentLocation);
  if (!target) return null;
  const idx = leg.viaStops.findIndex((s) => normalizeStopName(s.name) === target);
  return idx >= 0 ? idx : null;
}

// === 상태 머신 ===

/** 세션 시작 상태 — legIndex 0의 waiting. 시작 통지는 오케스트레이터 몫. */
export function initTransitGuide(route: TransitGuideRoute, _now: number): TransitGuideState {
  return {
    legIndex: 0,
    phase: "waiting",
    phaseGen: 0,
    lastSeq: 0,
    signal: route.legs[0]?.trackMode ? "notYetVisible" : "untrackable",
    lock: null,
    previousLock: null,
    previousPhase: null,
    remaining: null,
    lastMessage: null,
    lastMessageEn: null,
    lastArrivalCode: null,
    lastUpdatedAt: null,
    currentLocation: null,
    dataStamp: null,
    dataAgeSeconds: null,
    arrivedCertain: false,
    ladderAnnounced: null,
    trackingAnnounced: false,
    boardConfirmPending: false,
    boardDepartedSeen: false,
    ridingPolls: 0,
    missCount: 0,
    failCount: 0,
    failSince: null,
    pollCount: 0,
    capAnnounced: false,
  };
}

/** 복합 키 매칭(§4.2): 식별자 원문 동일 ∧ 방향(양측 보유 시) 동일. */
export function lockMatches(item: TrackItem, lock: TransitLock): boolean {
  if (!item.vehicleId || item.vehicleId !== lock.vehicleId) return false;
  if (item.direction && lock.direction && item.direction !== lock.direction) return false;
  return true;
}

export function transitGuideStep(
  state: TransitGuideState,
  input: TransitInput,
  route: TransitGuideRoute,
  now: number,
): TransitStepResult {
  switch (input.kind) {
    case "board":
      return handleBoard(state, input.lock);
    case "confirmBoarded":
      return handleConfirmBoarded(state);
    case "restoreBoarding":
      return handleRestoreBoarding(state);
    case "changeBoarding":
      return handleChangeBoarding(state);
    case "advance":
      return handleAdvance(state, route);
    case "startLeg":
      return handleStartLeg(state, route, input.index);
    case "alightPresumed":
      return handleAlightPresumed(state, input.phaseGen);
    case "declareArrived":
      return handleDeclareArrived(state);
    case "boardAboard":
      return handleBoardAboard(state, input.lock);
    case "poll":
      return handlePoll(state, input, route, now);
  }
}

/**
 * 하차역 선언(A37 ②) — 사용자가 "지금 하차역을 지나고 있다"고 답했다. 확정 도착: 선언은 되돌릴 대상이
 * 아니라 `certain`이고(추정이면 늦은 폴의 재관측이 `backOnTrack`으로 riding에 되돌린다 — 막다른 길의
 * 재진입), 세대를 올려 선언 전에 나간 폴의 응답을 폐기한다. `lock`은 유지(급행 선언 상시 문장의 근거).
 * Kit `handleDeclareArrived` 미러.
 */
function handleDeclareArrived(state: TransitGuideState): TransitStepResult {
  if ((state.phase !== "waiting" && state.phase !== "riding") || state.signal === "untrackable") {
    return { state, event: null };
  }
  return {
    state: {
      ...resetLockTracking(state),
      phase: "arrived",
      phaseGen: state.phaseGen + 1,
      arrivedCertain: true,
      ridingPolls: 0,
      lastUpdatedAt: null,
    },
    event: { kind: "arrived", certain: true },
  };
}

/**
 * "이미 탔어요" 흐름의 식별 잠금(A34 ②) — 지나는 역의 목록에서 고른 열차로 riding 직행.
 * 근사 잠금은 이 입력의 대상이 아니다(그쪽은 `board`의 종전 경로). Kit `handleBoardAboard` 미러.
 */
function handleBoardAboard(state: TransitGuideState, lock: TransitLock): TransitStepResult {
  if (state.phase !== "waiting" || state.signal === "untrackable" || isApproxTransitLock(lock)) {
    return { state, event: null };
  }
  return enterRiding(state, lock, "declared");
}

/**
 * 잠금 추적 필드 초기화(국면 진입 공용). failCount/failSince도 함께 비운다 — 폴링
 * 대상이 바뀌는 전이(boarding→riding)에서 이전 대상의 실패 이력을 이월하면 새 대상
 * 첫 실패가 곧장 upstreamFailed가 된다(설계 리뷰 M6).
 */
function resetLockTracking(state: TransitGuideState): TransitGuideState {
  return {
    ...state,
    remaining: null,
    lastMessage: null,
    lastMessageEn: null,
    lastArrivalCode: null,
    lastUpdatedAt: null,
    currentLocation: null,
    dataStamp: null,
    dataAgeSeconds: null,
    arrivedCertain: false,
    ladderAnnounced: null,
    trackingAnnounced: false,
    boardConfirmPending: false,
    boardDepartedSeen: false,
    missCount: 0,
    failCount: 0,
    failSince: null,
  };
}

/** riding 진입 — 미관측 상한 카운터(ridingPolls, A16 L2·A36 ①)를 0에서 다시 센다(탑승 변경 취소 복귀 포함). */
function enterRiding(
  state: TransitGuideState,
  lock: TransitLock,
  cause: TransitBoardedCause,
): TransitStepResult {
  return {
    state: {
      ...resetLockTracking(state),
      phase: "riding",
      phaseGen: state.phaseGen + 1,
      signal: "notYetVisible",
      lock,
      previousLock: null,
      previousPhase: null,
      ridingPolls: 0,
    },
    event: { kind: "boarded", legIndex: state.legIndex, cause },
  };
}

/** boarding 진입 — 승차 정류소 폴링은 riding 카운터에 세지 않는다(0 유지). */
function enterBoarding(state: TransitGuideState, lock: TransitLock): TransitStepResult {
  return {
    state: {
      ...resetLockTracking(state),
      phase: "boarding",
      phaseGen: state.phaseGen + 1,
      signal: "notYetVisible",
      lock,
      previousLock: null,
      previousPhase: null,
      ridingPolls: 0,
    },
    event: { kind: "vehicleSelected", legIndex: state.legIndex },
  };
}

/**
 * "탑승" = 차량 선택(N3). 근사 잠금(tagoBus·"이미 탔어요")만 종전대로 riding —
 * 식별자가 없어 고를 차량도, 기다릴 도착도 없다.
 */
function handleBoard(state: TransitGuideState, lock: TransitLock): TransitStepResult {
  if (state.phase !== "waiting" || state.signal === "untrackable") {
    return { state, event: null };
  }
  return isApproxTransitLock(lock) ? enterRiding(state, lock, "declared") : enterBoarding(state, lock);
}

function handleConfirmBoarded(state: TransitGuideState): TransitStepResult {
  if (state.phase !== "boarding" || state.lock == null) return { state, event: null };
  return enterRiding(state, state.lock, "declared");
}

/** 탑승 변경 취소 — 해제 전 국면으로 복귀(boarding이면 다시 승차 정류소 대기). */
function handleRestoreBoarding(state: TransitGuideState): TransitStepResult {
  if (state.phase !== "waiting" || state.previousLock == null) return { state, event: null };
  const lock = state.previousLock;
  if (state.previousPhase === "boarding") return enterBoarding(state, lock);
  return enterRiding(state, lock, "declared");
}

function handleChangeBoarding(state: TransitGuideState): TransitStepResult {
  if (state.phase !== "boarding" && state.phase !== "riding" && state.phase !== "arrived") {
    return { state, event: null };
  }
  // 확정 도착(관측·선언) 뒤의 탑승 변경은 없다(A37 ② 리뷰 관찰): 허용하면 previousPhase = riding으로
  // 복귀해 선언이 막은 막다른 길이 되살아난다. UI가 arrived에서 그 버튼을 세우지 않지만 리듀서가 막는다.
  if (state.phase === "arrived" && state.arrivedCertain) return { state, event: null };
  return {
    state: {
      ...state,
      phase: "waiting",
      phaseGen: state.phaseGen + 1,
      lock: null,
      // 직전 잠금·국면 보존(§13.1) — "탑승 변경 취소"(restoreBoarding)의 복귀 대상.
      previousLock: state.lock,
      previousPhase: state.phase === "boarding" ? "boarding" : "riding",
      remaining: null,
      lastMessage: null,
      lastMessageEn: null,
      lastArrivalCode: null,
      currentLocation: null,
      dataStamp: null,
      dataAgeSeconds: null,
      arrivedCertain: false,
      ladderAnnounced: null,
      trackingAnnounced: false,
      boardConfirmPending: false,
      boardDepartedSeen: false,
      // 대기 국면엔 카운터가 없다 — 다음 riding 진입이 0에서 다시 센다.
      ridingPolls: 0,
      missCount: 0,
    },
    event: { kind: "boardingReset" },
  };
}

/** advance가 유효한 국면(§4.2): arrived 확인 / 추적 불가 수동 전진 / 근사 잠금 상시(§13.2). */
function canAdvance(state: TransitGuideState, _route: TransitGuideRoute): boolean {
  if (state.phase === "arrived") return true;
  if (state.signal === "untrackable") return true;
  return state.phase === "riding" && state.lock != null && isApproxTransitLock(state.lock);
}

/**
 * 다음 구간 전환 — 사용자 확인(§4.2 원자 전이). done까지 한 스텝.
 * 유효 국면 밖(waiting 미탑승·잠금형 riding)의 advance는 no-op — UI 버튼 노출
 * 조건에만 의존하면 웹·iOS가 같은 가드를 따로 재구현해 드리프트한다(독립 리뷰).
 */
function handleAdvance(state: TransitGuideState, route: TransitGuideRoute): TransitStepResult {
  if (state.phase === "done" || !canAdvance(state, route)) return { state, event: null };
  return enterLeg(state, route, state.legIndex + 1);
}

/**
 * 구간 직접 시작(A93 D4) — `advance`와 달리 국면을 묻지 않는다. 도착이 관측되지 않아도 사용자가 구간을 정할 수 있어야
 * 하기 때문이다. 지금 구간·범위 밖은 no-op, `legs.length`는 승차 종료다. Kit `handleStartLeg` 미러.
 */
function handleStartLeg(state: TransitGuideState, route: TransitGuideRoute, index: number): TransitStepResult {
  if (state.phase === "done" || index === state.legIndex || index < 0 || index > route.legs.length) {
    return { state, event: null };
  }
  return enterLeg(state, route, index);
}

/**
 * 추정 도착(A93 D7) — 도착 피드가 그 열차를 한 번도 못 본 식별 잠금 지하철에서만 받는다. 세대는 올리지 않는다(소실로 난
 * 추정 도착과 같다): 뒤의 폴이 재관측으로 확정하거나 되돌린다. Kit `handleAlightPresumed` 미러.
 */
function handleAlightPresumed(state: TransitGuideState, phaseGen: number): TransitStepResult {
  const lock = state.lock;
  if (
    state.phase !== "riding" ||
    phaseGen !== state.phaseGen ||
    (state.signal !== "notYetVisible" && state.signal !== "neverSeen") ||
    lock?.mode !== "subway" ||
    isApproxTransitLock(lock)
  ) {
    return { state, event: null };
  }
  return {
    state: { ...state, phase: "arrived", arrivedCertain: false },
    event: { kind: "arrived", certain: false },
  };
}

/** 구간 진입의 리셋 본체 — `advance`와 `startLeg`가 공유한다. `nextIndex`가 끝을 넘으면 승차 종료. */
function enterLeg(state: TransitGuideState, route: TransitGuideRoute, nextIndex: number): TransitStepResult {
  const final = nextIndex >= route.legs.length;
  const nextLeg = final ? null : route.legs[nextIndex];
  return {
    state: {
      ...state,
      legIndex: final ? state.legIndex : nextIndex,
      phase: final ? "done" : "waiting",
      phaseGen: state.phaseGen + 1,
      signal: final ? state.signal : nextLeg?.trackMode ? "notYetVisible" : "untrackable",
      lock: null,
      previousLock: null,
      previousPhase: null,
      remaining: null,
      lastMessage: null,
      lastMessageEn: null,
      lastArrivalCode: null,
      lastUpdatedAt: null,
      currentLocation: null,
      dataStamp: null,
      dataAgeSeconds: null,
      arrivedCertain: false,
      ladderAnnounced: null,
      trackingAnnounced: false,
      boardConfirmPending: false,
      boardDepartedSeen: false,
      ridingPolls: 0,
      missCount: 0,
      failCount: 0,
      failSince: null,
    },
    event: { kind: "legAdvanced", legIndex: final ? state.legIndex : nextIndex, final },
  };
}

function handlePoll(
  state: TransitGuideState,
  input: { seq: number; phaseGen: number; poll: TrackPoll },
  route: TransitGuideRoute,
  now: number,
): TransitStepResult {
  // 세대·순번 불일치 — 늦은 응답 폐기(§4.2). 단일 비행의 이중 방어라 조용히 무시.
  if (input.phaseGen !== state.phaseGen || input.seq <= state.lastSeq) {
    return { state, event: null };
  }
  if (state.phase === "done" || state.signal === "untrackable") {
    return { state, event: null };
  }

  const next: TransitGuideState = { ...state, lastSeq: input.seq, pollCount: state.pollCount + 1 };
  let event: TransitGuideEvent | null = null;

  // 폴링 캡(§7): 도달 시 주기 강등을 1회 알린다(조용한 사망 금지).
  if (!next.capAnnounced && next.pollCount >= SESSION_POLL_CAP) {
    next.capAnnounced = true;
    event = { kind: "capSlowed" };
  }

  const poll = input.poll;
  if (poll.kind === "failed" || poll.kind === "unsupported") {
    // unsupported가 세션 중간에 오는 것은 구성 불일치 — 실패와 동일한 정직 강등.
    next.failCount += 1;
    next.failSince = next.failSince ?? now;
    const notify =
      next.signal !== "upstreamFailed" &&
      (next.failCount >= FAIL_NOTIFY_COUNT || now - next.failSince >= FAIL_NOTIFY_MS);
    if (notify) {
      next.signal = "upstreamFailed";
      return { state: next, event: { kind: "upstreamFailed" } };
    }
    return { state: next, event };
  }

  // ok·empty — 실패 카운터 리셋 + 회복 통지(있다면 이번 스텝의 이벤트로 우선).
  const recovered = next.signal === "upstreamFailed";
  next.failCount = 0;
  next.failSince = null;
  if (recovered) {
    next.signal = state.trackingAnnounced ? "signalLost" : "notYetVisible";
    event = { kind: "signalRecovered" };
  }

  if (state.phase === "waiting") {
    // 대기 목록은 오케스트레이터가 직접 소비(§4.2) — 머신은 갱신 시각만 기록.
    next.lastUpdatedAt = now;
    return { state: next, event };
  }

  // 비관측 잠금(A34 ①): 매칭·미등장 판정을 지나지 않는다 — trackingStarted·countdown·approxVehicleChanged·
  // signalLost·neverSeen이 구조적으로 나지 않는다(표시만 가리면 톤 계층이 잔여 앵커로 소리를 낸다).
  // 폴 주기 0이라 정상 경로에선 도달하지 않는 방어선.
  if (state.phase === "riding" && state.lock != null && isUnobservedTransitLock(state.lock)) {
    next.lastUpdatedAt = now;
    return { state: next, event };
  }

  // A36 ①: riding에서 결과를 받은 조회를 센다(실패 폴은 위에서 반환됐다). 국면 가드가 필수다 —
  // 이 자리는 boarding·추정 arrived 폴도 지나는데, enterRiding이 0으로 리셋해 실해는 없어도
  // 필드 이름("riding 조회 수")을 거짓으로 만든다. 그 위반은 어떤 fixture도 잡지 못한다(검출력 0).
  if (next.phase === "riding") next.ridingPolls += 1;
  const items = poll.kind === "ok" ? poll.items : [];
  const lock = state.lock;
  const matched = lock ? findLockedItem(items, lock) : null;

  if (state.phase === "boarding") {
    return matched
      ? commitBoardingMatched(next, matched, event, now)
      : boardingUnmatched(next, event, now);
  }

  if (matched) {
    return commitMatched(next, matched, event, now);
  }

  // 미등장 — 잠금 차량이 목록에 없다(멀거나·지나갔거나·오선택).
  if (!next.trackingAnnounced) {
    // 아직 한 번도 관측 전: 정상 미등장(도착 API는 근접 차량만 담는다, §5.2).
    // ⚠ neverSeen을 이 목록에서 빼면 매 폴마다 notYetVisible로 되돌아가 아래
    // 1회성 가드가 무력화된다(반복 발화). 확정된 신호는 여기서 덮지 않는다.
    if (
      next.signal !== "upstreamFailed" &&
      next.signal !== "signalLost" &&
      next.signal !== "neverSeen"
    ) {
      next.signal = "notYetVisible";
    }
    next.lastUpdatedAt = now;
    // 그러나 그 상태를 빠져나오는 문이 있어야 한다(A16 L2). 종전에는 여기서
    // 바로 반환해 missCount가 오르지 않았고, 그래서 signalLost 임계에 도달할
    // 산술적 경로가 없어 침묵이 무한했다(실측 35분).
    //
    // 판정하지 않는 경우 둘:
    //  - recovered: 방금 조회가 살아난 폴이다. 최소 한 번은 실제로 보고 나서
    //    말한다(그리고 signalRecovered 이벤트를 덮지 않는다 — 입력당 1이벤트).
    //  - signal !== notYetVisible: 원인이 다른 신호(upstreamFailed·signalLost)와
    //    이미 확정된 자기 자신을 배제한다(1회성).
    // 축은 조회 횟수(A36 ①, 2026-09-11) — 시계가 아니다. 종전 `ridingSince` 시간 축과
    // 그 타입 검사 방어(TS18047)는 필드와 함께 사라졌고, 횟수는 fixture의 `ridingPolls`
    // 단언이 직접 잠근다.
    //
    // ⚠ 변이 주입 실측(2026-08-16): recovered·확정 신호 보존은 fixture가 잡는다.
    // 반면 phase === "riding"은 어느 게이트도 잡지 못한다 — 위 waiting 조기 반환·boarding
    // 분기 때문에 현재 도달 불가한 방어다. 지우지 않는 이유는 이 축의 불변식("riding 전용")을
    // 다른 블록의 조기 반환에 의존하지 않고 여기서 자립적으로 표현하기 위해서이고,
    // 검증된 가드가 아니라는 사실을 여기 적어 두어 다음 사람이 오해하지 않게 한다.
    if (
      !recovered &&
      next.signal === "notYetVisible" &&
      next.phase === "riding" &&
      next.ridingPolls >= NEVER_SEEN_POLLS
    ) {
      next.signal = "neverSeen";
      return { state: next, event: { kind: "neverSeen" } };
    }
    return { state: next, event };
  }
  next.missCount += 1;
  next.lastUpdatedAt = now;
  // 도착 추정(§4.2): 직전 잔여 ≤1에서 소실 — 확정과 문구 구분, 가역(재관측 복귀).
  // 근사 잠금은 제외(§13.2 소비 한계 — 식별자가 없어 "소실"이 하차 신호가 아니다).
  if (
    state.phase === "riding" &&
    state.remaining != null &&
    state.remaining <= 1 &&
    next.missCount >= MISS_ARRIVE_COUNT &&
    lock != null &&
    !isApproxTransitLock(lock)
  ) {
    next.phase = "arrived";
    next.phaseGen = state.phaseGen; // poll 커밋 축은 유지(재관측 감시 계속)
    next.arrivedCertain = false;
    return { state: next, event: { kind: "arrived", certain: false } };
  }
  // A41(설계 리뷰 M1): 서울버스 "0을 본 뒤의 추정 도착"에선 소실 지속이 예상된 후속이라 signalLost를 내지 않는다
  // — 내리는 중에 "차량 신호를 찾지 못하고 있습니다"가 거짓이 된다(종전 확정 도착이 침묵하던 자리).
  if (seoulBusArrivedAfterSoon(state)) return { state: next, event };
  if (next.missCount >= MISS_LOST_COUNT && next.signal !== "signalLost") {
    next.signal = "signalLost";
    return { state: next, event: { kind: "signalLost" } };
  }
  return { state: next, event };
}

/**
 * boarding 매칭(승차 정류소 기준 도착 정보, N3 spec §3.3). riding의 commitMatched와
 * 달리 ①동일 스냅숏도 missCount를 올리고(동결 레코드가 국면을 영구 고착시키는 것을
 * 막는다 — 이 국면엔 neverSeen 시간축이 없다) ②도착 관측(지하철)이 riding 승격이다 — 서울버스는
 * 잔여 0이 임박이고 승격은 그 뒤 소실(A41, boardingUnmatched).
 */
function commitBoardingMatched(
  base: TransitGuideState,
  item: TrackItem,
  carriedEvent: TransitGuideEvent | null,
  now: number,
): TransitStepResult {
  const stamp = item.dataStamp ?? null;
  // A74: 같은 스냅숏이어도 서버의 "떠났다" 판정은 새 정보다(「도착」 레코드는 떠난 뒤에도 그대로 남는다) —
  // 아직 알리지 않았으면 조기 반환이 그 전이를 삼키지 않게 한다.
  const departedNow =
    base.lock?.mode === "subway" &&
    (item.departedLikely === true || (item.arrivalCode === "2" && base.boardConfirmPending));
  const departureNews = departedNow && !base.boardDepartedSeen;
  if (!departureNews && stamp != null && stamp === base.dataStamp && item.message === base.lastMessage) {
    return {
      state: {
        ...base,
        missCount: base.missCount + 1,
        lastUpdatedAt: now,
        dataAgeSeconds: item.dataAgeSeconds ?? null,
      },
      event: carriedEvent,
    };
  }
  const prevRemaining = base.remaining;
  const wasTracking = base.trackingAnnounced;
  const next: TransitGuideState = {
    ...base,
    signal: "tracking",
    missCount: 0,
    remaining: item.remainingStops,
    lastMessage: item.message,
    lastMessageEn: item.messageEn ?? null,
    lastArrivalCode: item.arrivalCode,
    lastUpdatedAt: now,
    currentLocation: item.currentLocation ?? null,
    dataStamp: stamp,
    dataAgeSeconds: stamp != null && stamp === base.dataStamp ? null : (item.dataAgeSeconds ?? null),
    trackingAnnounced: true,
  };

  // A41(spec 2026-09-12 §0): 서울버스 잔여 0("곧 도착")은 **직전 정류소 출발**이지 정차가 아니다(실호출
  // 2,430행에서 `isArrive1`은 0 고정 — 정차 신호가 API에 없다). 임박 1회(`ladderAnnounced = 0` 래치)만
  // 내고 국면을 유지한다. 승격은 그 뒤 소실(boardingUnmatched)이 맡는다. 첫 관측이 곧 잔여 0이어도
  // 이 문장이 "추적합니다"보다 먼저다(재선택 직후 실사고 2026-09-11 20:43).
  if (base.lock?.mode === "seoulBus" && item.remainingStops === 0) {
    // 래치 0은 매칭 커밋에서만 서고 리셋 전이는 trackingAnnounced와 함께 지우므로 "첫 관측인데 래치 0"은 없다.
    const announced = base.ladderAnnounced === 0;
    next.ladderAnnounced = 0;
    if (!announced) return { state: next, event: { kind: "arrivingAtBoardStop" } };
    if (base.signal === "signalLost" && carriedEvent === null) {
      return { state: next, event: { kind: "signalRecovered" } };
    }
    return { state: next, event: carriedEvent };
  }
  // 도착 관측 = riding 승격(지하철 진입 0·도착 1). 출발 2는 제외 — 이미 떠난 열차에 "탑승하세요"를
  // 말하지 않는다. 동결 레코드(나이 > BOARD_STOP_FRESH_SECONDS)는 도착으로 보지 않는다(설계 리뷰 C3·M1).
  const fresh = item.dataAgeSeconds == null || item.dataAgeSeconds <= BOARD_STOP_FRESH_SECONDS;
  const arrivedAtBoardStop =
    base.lock?.mode === "subway" && (item.arrivalCode === "0" || item.arrivalCode === "1");
  // A74 ①: 떠난 열차(서버 판정 `departedLikely`, 또는 확인을 기다리던 중에 본 출발 2)는 승격하지 않는다(따라가면 한 대 앞 열차의 도착을
  // 알린다). **잠금 단위 래치**라 한 번 서면 다음 폴에 판정이 풀려도 이 잠금으로는 자동 승격이 없다. 표시는 관측이
  // 끝난 자리(signalLost)에 두고, 처음 한 번만 말한다 — 확인을 기다리던 중이거나 지켜보던 열차면 다시 묻는 문장으로.
  if (departedNow || base.boardDepartedSeen) {
    next.signal = "signalLost";
    next.boardDepartedSeen = true;
    if (!base.boardDepartedSeen) {
      return {
        state: next,
        // 기다리며 지켜보던 열차라면 탔을 수 있다 — 「이미 출발」만 말하지 않고 다시 묻는다(구현 리뷰 M1).
        // 고른 뒤 첫 관측이 곧 떠남(= 떠난 열차를 골랐다)일 때만 「이미 출발」이다.
        event: { kind: base.boardConfirmPending || wasTracking ? "boardConfirmLapsed" : "vehiclePassed" },
      };
    }
    // 이미 말했다. 장애 회복 통지("신호가 회복됐습니다")는 떠난 열차에 싣지 않는다.
    return { state: next, event: carriedEvent?.kind === "signalRecovered" ? null : carriedEvent };
  }
  if (base.lock != null && fresh && arrivedAtBoardStop) {
    // A74 ②: 고른 뒤 첫 관측이 곧 「도착」이면 그것은 관측이 아니라 이미 지난 일일 수 있다(처음 보이는 「도착」도
    // 나이가 30초를 넘는다, 실측 2026-11-17). 승격을 미루고 확인을 청한다. 진입(0)과 기다리다 본 도착은 종전대로.
    if (base.boardConfirmPending || (item.arrivalCode === "1" && !wasTracking)) {
      next.boardConfirmPending = true;
      return {
        state: next,
        event: base.boardConfirmPending ? carriedEvent : { kind: "boardConfirmNeeded" },
      };
    }
    return enterRiding(next, base.lock, "observed");
  }

  // 첫 관측 — signalLost 뒤의 재발견도 이 문장이 이긴다(문장 자체가 "찾았다", 리뷰 M4).
  if (!wasTracking) {
    next.ladderAnnounced = item.remainingStops;
    return {
      state: next,
      event: { kind: "approaching", remaining: item.remainingStops, ...messageOf(item) },
    };
  }
  const remaining = item.remainingStops;
  if (remaining == null) {
    if (item.message !== base.lastMessage && base.lastMessage !== null) {
      return {
        state: next,
        event: { kind: "messageChanged", ...messageOf(item), arrivalCode: item.arrivalCode },
      };
    }
    return { state: next, event: carriedEvent };
  }
  const latch = next.ladderAnnounced;
  if (
    remaining <= LADDER_MAX &&
    remaining >= 0 &&
    (latch == null || remaining < latch) &&
    prevRemaining != null &&
    remaining < prevRemaining
  ) {
    next.ladderAnnounced = remaining;
    return { state: next, event: { kind: "approaching", remaining, ...messageOf(item) } };
  }
  if (base.signal === "signalLost" && carriedEvent === null) {
    return { state: next, event: { kind: "signalRecovered" } };
  }
  return { state: next, event: carriedEvent };
}

/**
 * boarding 미등장 — 선택 시점에 목록에 있던 차량이라 첫 관측 전에도 센다. **순서가 곧 3-state다**:
 * ①signalLost면 조기 반환(장애 구간에 걸친 소실은 어떤 증거도 아니다) ②서울버스 잔여 0을 본 뒤의
 * 연속 미등장 = 서고 떠났다 → riding 승격(departed, A41) ③잔여 1(0 미관측)에서 사라지면 "지나갔을
 * 수 있다"(vehiclePassed)이지 탑승이 아니다(설계 리뷰 C2) ④그 밖 연속 미등장은 signalLost. ③④는
 * signalLost 상태로 떨어져 1회만 말하고, **그 신호가 곧 수동 진행 수단의 등장 조건이다**(N3 ①
 * `boardingObservationLost`) — 탈출은 [선택한 열차에 탔어요] 또는 [다른 차량 선택]이다.
 */
function boardingUnmatched(
  base: TransitGuideState,
  carriedEvent: TransitGuideEvent | null,
  now: number,
): TransitStepResult {
  const next: TransitGuideState = { ...base, missCount: base.missCount + 1, lastUpdatedAt: now };
  if (next.signal === "signalLost") return { state: next, event: carriedEvent };
  // A41: 잔여 0("곧 도착")을 본 뒤의 소실 = 그 차량이 서고 떠났다 → riding 승격(departed). 놓쳤으면
  // [탑승 변경]이 boarding으로 되돌린다(restoreBoarding). 0을 못 본 소실(마을버스 짧은 구간·데이터 공백)은
  // "서고 떠났다"의 증거가 아니라 아래 vehiclePassed 그대로다.
  if (
    base.remaining === 0 &&
    base.lock != null &&
    base.lock.mode === "seoulBus" &&
    next.missCount >= MISS_ARRIVE_COUNT
  ) {
    return enterRiding(next, base.lock, "departed");
  }
  if (base.remaining != null && base.remaining <= 1 && next.missCount >= MISS_ARRIVE_COUNT) {
    next.signal = "signalLost";
    // A74: 확인을 기다리던 열차가 사라졌다 = 떠났다. 래치를 세워 재등장해도 자동 승격하지 않고, 다시 묻는다.
    if (base.boardConfirmPending) {
      next.boardDepartedSeen = true;
      return { state: next, event: { kind: "boardConfirmLapsed" } };
    }
    return { state: next, event: { kind: "vehiclePassed" } };
  }
  if (next.missCount >= MISS_LOST_COUNT) {
    next.signal = "signalLost";
    return { state: next, event: { kind: "signalLost" } };
  }
  return { state: next, event: carriedEvent };
}

/**
 * 잠금 항목 매칭(리듀서 정본). 계측(iOS `logRidingPoll`)이 같은 함수·같은 입력(dispatch 전 lock)으로
 * 매칭 여부를 기록한다 — 판정을 복제하면 드리프트한다(spec 2026-09-02 §3).
 */
export function findLockedItem(items: TrackItem[], lock: TransitLock): TrackItem | null {
  if (isApproxTransitLock(lock)) {
    // 근사(§5.2·§13.2): 방향 일치(양측 보유 시) 항목 중 최근접 접근 차량(잔여 최소).
    // tagoBus는 방향이 ""라 무필터 — 기존 행동 불변.
    const byDirection = items.filter(
      (it) => !lock.direction || !it.direction || it.direction === lock.direction,
    );
    // ⚠ 급행 선언 근사 잠금의 "급행 항목 우선" 분기는 2026-09-11 은퇴했다(A34 ① — 지하철 근사 잠금이
    // 비관측이 되어 유일한 소비자가 사라졌다). 급행 확인에 남는 가치는 통과 급행 잠금 거절과 상시 문장.
    const pool = byDirection;
    let best: TrackItem | null = null;
    for (const it of pool) {
      if (it.remainingStops == null) continue;
      if (best == null || it.remainingStops < (best.remainingStops ?? Infinity)) best = it;
    }
    return best ?? (pool.length > 0 ? pool[0] : null);
  }
  return items.find((it) => lockMatches(it, lock)) ?? null;
}

function commitMatched(
  base: TransitGuideState,
  item: TrackItem,
  carriedEvent: TransitGuideEvent | null,
  now: number,
): TransitStepResult {
  const prevRemaining = base.remaining;
  const wasTracking = base.trackingAnnounced;

  // 동일 스냅숏 무정보 폴(§12.1): 잠금 항목의 recptnDt와 완성 문장이 직전 커밋과
  // 같으면 새 정보가 없다 — phase·signal 불변, 이벤트 없음(동결 레코드 재등장이
  // backOnTrack·재발화로 이어지는 경로 차단). ⚠ 문장 동일 조건 필수: 신분당선은
  // stamp 동결 + 문장 정상 갱신이라 stamp만으로 억제하면 사다리가 죽는다(실측).
  const stamp = item.dataStamp ?? null;
  if (stamp != null && stamp === base.dataStamp && item.message === base.lastMessage) {
    // 무정보여도 매칭은 매칭이다 — 연속 미등장 카운터(missCount)는 끊는다.
    // 안 끊으면 미등장↔동결재등장 반복(분기역 근접)에서 "N연속" 계약(§4.2)보다
    // 빨리 signalLost·도착 추정이 오발화된다(독립 리뷰 MAJOR).
    return {
      state: { ...base, missCount: 0, lastUpdatedAt: now, dataAgeSeconds: item.dataAgeSeconds ?? null },
      event: carriedEvent,
    };
  }

  const next: TransitGuideState = {
    ...base,
    signal: "tracking",
    missCount: 0,
    remaining: item.remainingStops,
    lastMessage: item.message,
    lastMessageEn: item.messageEn ?? null,
    lastArrivalCode: item.arrivalCode,
    lastUpdatedAt: now,
    currentLocation: item.currentLocation ?? null,
    dataStamp: stamp,
    // stamp 동결 감지(신분당선형): 같은 stamp인데 문장이 갱신됐다면 recptnDt가
    // 고장난 것 — 그 나이는 거짓 정밀이라 null(§12.1, 접근성 감사 반영).
    dataAgeSeconds: stamp != null && stamp === base.dataStamp ? null : (item.dataAgeSeconds ?? null),
    trackingAnnounced: true,
  };

  // 도착 추정 상태에서 재관측 — riding 복귀(추정은 가역, §4.2).
  if (base.phase === "arrived" && !base.arrivedCertain) {
    // 지하철은 조회 역이 하차역이라 도착(1)·출발(2)이면 추정이 맞았던 것이다 — 되돌리지 않고 확정한다. 이미 한 번
    // 알렸으므로 사건은 없다(A93 D7).
    if (base.lock?.mode === "subway" && (item.arrivalCode === "1" || item.arrivalCode === "2")) {
      next.arrivedCertain = true;
      return { state: next, event: carriedEvent };
    }
    next.phase = "riding";
    return {
      state: next,
      event: { kind: "backOnTrack", ...messageOf(item), arrivalCode: item.arrivalCode },
    };
  }
  if (base.phase !== "riding") {
    return { state: next, event: carriedEvent };
  }

  // 도착 관측(§4.2): 지하철 arvlCd "1"(도착)만 확정. 근사 잠금은 arrived 전이 없음
  // (§5.2·§13.2 — 식별자가 없어 그 도착이 내 차량이라는 확정이 불가능하다).
  const approx = base.lock != null && isApproxTransitLock(base.lock);
  // A41: 서울버스 잔여 0("곧 도착")은 차량이 하차 정류소 직전 구간에 든 상태이지 도착이 아니다(실호출 spec 2026-09-12 §0).
  // ⚠ 직전 정류소에 **정차한 순간**에 이미 켜진다(A69 실승차) — 그래서 문장은 "이번"이 아니라 "다음 정류장 {하차}"다. 임박 1회(`ladderAnnounced = 0` 래치)만 내고 riding 유지.
  // 확정 도착은 없다(정차 신호가 API에 없다) — 소실이 종전 도착 추정(가역)으로 간다.
  if (!approx && base.lock?.mode === "seoulBus" && item.remainingStops === 0) {
    // 래치 0은 매칭 커밋에서만 서고 리셋 전이는 trackingAnnounced와 함께 지우므로 "첫 관측인데 래치 0"은 없다.
    const announced = base.ladderAnnounced === 0;
    next.ladderAnnounced = 0;
    if (!announced) return { state: next, event: { kind: "arrivingAtAlightStop" } };
    if (base.signal === "signalLost" && carriedEvent === null) {
      return { state: next, event: { kind: "signalRecovered" } };
    }
    return { state: next, event: carriedEvent };
  }
  const arrivedObserved = !approx && base.lock?.mode === "subway" && item.arrivalCode === "1";
  if (arrivedObserved) {
    next.phase = "arrived";
    next.arrivedCertain = true;
    return { state: next, event: { kind: "arrived", certain: true } };
  }

  // 등장 1회 통지(§6.1) — 사다리 래치를 현재 잔여로 함께 세워 같은 값 중복 발화 차단.
  if (!wasTracking) {
    next.ladderAnnounced = item.remainingStops;
    return {
      state: next,
      event: {
        kind: "trackingStarted",
        ...messageOf(item),
        remaining: item.remainingStops,
        arrivalCode: item.arrivalCode,
      },
    };
  }

  const remaining = item.remainingStops;
  if (remaining == null) {
    // 잔여 추출 실패(§6.2) — 사다리만 비활성, 완성 문장 변화 통지로 폴백.
    if (item.message !== base.lastMessage && base.lastMessage !== null) {
      return {
        state: next,
        event: { kind: "messageChanged", ...messageOf(item), arrivalCode: item.arrivalCode },
      };
    }
    return { state: next, event: carriedEvent };
  }

  // 근사 기준 차량 교체(§5.2·§13.2): 잔여 역행 관측 — 조용한 기준 교체 금지.
  if (approx && prevRemaining != null && remaining > prevRemaining) {
    next.ladderAnnounced = null; // 새 차량 기준으로 사다리 재무장
    return { state: next, event: { kind: "approxVehicleChanged", ...messageOf(item) } };
  }

  // 사다리(§6.1): {3,2,1} 도달, 임계 건너뜀은 현재 값 하나만, 증가에 래치 비가역.
  const latch = next.ladderAnnounced;
  if (
    remaining <= LADDER_MAX &&
    remaining >= 0 &&
    (latch == null || remaining < latch) &&
    prevRemaining != null &&
    remaining < prevRemaining
  ) {
    next.ladderAnnounced = remaining;
    return {
      state: next,
      event: {
        kind: "countdown",
        remaining,
        ...messageOf(item),
        ...currentLocationOf(item),
        arrivalCode: item.arrivalCode,
      },
    };
  }
  // 소실 후 재관측 회복(§4.2 신호 상태 변화 1회) — 상위 이벤트가 없을 때만
  // (카운트다운·도착이 나가면 그 자체가 회복 신호라 중복 통지 금지).
  if (base.signal === "signalLost" && carriedEvent === null) {
    return { state: next, event: { kind: "signalRecovered" } };
  }
  return { state: next, event: carriedEvent };
}


// === 승차 국면 지하철 상태줄 (A27, 위원장 실승차 피드백 2026-08-29) — 순수, Kit 미러 ===

/**
 * 지하철 `arvlMsg2`는 조회역(=하차역) 기준 **열차 위치 서술**("전역 도착"·"[3]번째 전역")이라 버스 완성
 * 문장("2분 남음")을 전제한 `messageFrame`("{stop}까지 {message}")에 넣으면 뜻이 뒤집힌다
 * ("충정로까지 전역 도착"). 승차 국면은 코드로 탑승자 시점 문장을 고른다:
 * - 3·4·5(전역 출발·진입·도착) → `subwayNextStop`("다음 역 {stop}에서 내리세요.", A71)
 * - 0(진입) → `subwayArriving` · 1(도착) → `subwayAtStop` · 2(출발) → `subwayDeparted`(하차역을 지나친
 *   신호 — 상태 머신의 도착 판정은 1만 보므로 충돌 없음)
 * - 99(운행중) → `omit`(잔여 수는 `remainingCount`가 이미 말한다)
 * - 미지·결측 → `raw`(원문을 **까지 틀 없이** 그대로, 3-state 폴백)
 * ⚠ 대기 국면 후보 목록·내 주변 도착 목록은 완성 문장 정본 불변(`.claude/rules/guidance.md`) — 여기는 riding 상태줄뿐.
 */
export type SubwayRidingMessage =
  | { kind: "key"; key: "subwayNextStop" | "subwayArriving" | "subwayAtStop" | "subwayDeparted" }
  | { kind: "omit" }
  | { kind: "raw" };

export function subwayRidingMessage(arrivalCode: string | null | undefined): SubwayRidingMessage {
  switch (arrivalCode) {
    case "0":
      return { kind: "key", key: "subwayArriving" };
    case "1":
      return { kind: "key", key: "subwayAtStop" };
    case "2":
      return { kind: "key", key: "subwayDeparted" };
    case "3":
    case "4":
    case "5":
      return { kind: "key", key: "subwayNextStop" };
    case "99":
      return { kind: "omit" };
    default:
      return { kind: "raw" };
  }
}
