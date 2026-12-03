/**
 * 시내버스 도착 완성 문장(TOPIS `arrmsg1`)의 파싱과 영문 투영 (E27 잔여 ①, spec §3.11) — 순수.
 *
 * 영문 투영은 `lang=en` 응답에만 실린다. 원칙은 지하철 도착 영문(`subway-arrival-en.ts`)과 같다 —
 * **거짓 문장보다 부재**. 모양 밖·범위 밖은 전부 부재로 떨어지고 소비자가 한국어 원문으로 폴백한다.
 *
 * ⚠ **모양 판정(`parseBusArrmsg`)은 ko·en 두 소비자의 공통 한 자리다**(E39). ko 상태 문장
 * (`arrivalStatusLine`)도 이 `kind`로 우리 문장을 고르므로, 여기서 갈리면 한 원문을 두 언어가
 * 서로 다르게 해석한다. 꼬리 정규식은 `ARRMSG_REMAINING_TAIL`을 그대로 공유하고, 잔여 해석은
 * 계약 테스트가 기존 `remainingFromArrmsg`와의 일치를 전 코퍼스에서 단언한다.
 */
import { ARRMSG_REMAINING_TAIL, remainingFromArrmsg } from "./providers/seoul-bus";

export type BusArrmsgKind = "eta" | "soon" | "waiting" | "turning" | "ended" | "unknown";

export interface BusArrmsg {
  kind: BusArrmsgKind;
  /** eta일 때만 채워진다(분 없는 "55초후"는 null). */
  minutes: number | null;
  /** eta일 때만 채워진다(초 없는 "15분후"는 null). */
  seconds: number | null;
  /** 잔여 정거장 — 기존 `remainingFromArrmsg`와 같은 값(계약 테스트가 잠근다). */
  remainingStops: number | null;
}

/** "6분47초후" / "15분후" / "55초후" — 꼬리를 떼고 남은 몸통에 걸린다. */
const ETA_RE = /^(?:(\d+)분)?(?:\s*(\d+)초)?\s*후$/;

const warnedShapes = new Set<string>();
function warnShape(shape: string): void {
  if (warnedShapes.has(shape)) return;
  warnedShapes.add(shape);
  // 숫자만 N으로 마스킹한 모양(지하철 warnShape 동형) — 정류소명이 섞이지 않는 문장이지만
  // 계측 형태를 맞춘다. 조용한 강등 대신 로그로 provider 변형을 드러내는 것이 목적이다.
  console.warn(`[bus-arrival-en] 모양 밖 도착 문장: shape=${shape}`);
}

/** 원문 → 구조. 미지 모양은 `kind: "unknown"`이고 `remainingStops`는 그래도 채운다. */
export function parseBusArrmsg(message: string): BusArrmsg {
  const remainingStops = remainingFromArrmsg(message);
  const body = message.replace(ARRMSG_REMAINING_TAIL, "").trim();
  if (/^곧\s*도착$/.test(body)) return { kind: "soon", minutes: null, seconds: null, remainingStops };
  if (body === "출발대기") return { kind: "waiting", minutes: null, seconds: null, remainingStops };
  // 회차대기 = 종점에서 다음 운행을 기다리는 중. **vehId가 붙는 실재 상태**라 미지로 두면
  // 잠글 수 있는 차량의 상태 문장이 통째로 원문 폴백이 된다(A41 코퍼스 실측 120건,
  // spec 2026-09-12-transit-status-prose §1.3).
  if (body === "회차대기") return { kind: "turning", minutes: null, seconds: null, remainingStops };
  if (body === "운행종료") return { kind: "ended", minutes: null, seconds: null, remainingStops };
  const m = ETA_RE.exec(body);
  if (m && (m[1] != null || m[2] != null)) {
    const minutes = m[1] == null ? null : Number(m[1]);
    const seconds = m[2] == null ? null : Number(m[2]);
    return { kind: "eta", minutes, seconds, remainingStops };
  }
  return { kind: "unknown", minutes: null, seconds: null, remainingStops };
}

/**
 * 구조 → 영문 문장. **국면 인자는 필수다** — 같은 원문이 대기(버스가 오기까지)와 승차(내릴 곳까지)에서
 * 뜻이 다르고 영어는 어순 자체가 갈린다. 기본값을 두면 신규 호출부가 국면을 빠뜨려도 컴파일이
 * 통과해 조용히 틀린 문장을 낸다([[no-default-for-safety-parameters]], `slotToItem` 선례).
 */
export function busArrivalMessageEn(parsed: BusArrmsg, phase: "wait" | "ride"): string | undefined {
  switch (parsed.kind) {
    case "soon":
      return "Arriving soon";
    case "waiting":
      return "Waiting to depart";
    case "turning":
      return "Waiting at the terminus";
    case "ended":
      return "Service ended";
    case "eta": {
      const { minutes, seconds } = parsed;
      if (minutes != null && (!Number.isInteger(minutes) || minutes < 0)) return undefined;
      if (seconds != null && (!Number.isInteger(seconds) || seconds < 0 || seconds > 59)) return undefined;
      const parts: string[] = [];
      if (minutes != null && minutes > 0) parts.push(`${minutes} min`);
      if (seconds != null && seconds > 0) parts.push(`${seconds} sec`);
      // 분·초가 둘 다 0이면 남은 시간이 없다는 뜻인데 "In " / " left"에 담을 값이 없다 — 부재.
      if (parts.length === 0) return undefined;
      const body = parts.join(" ");
      // ⚠ **대기 국면에선 잔여 정거장을 붙인다.** ko 원문은 꼬리 `[N번째 전]`을 달고 있고
      // 대기 후보 목록은 `remainingStops`를 따로 렌더하지 않으므로 **그 꼬리가 잔여 정보의
      // 유일한 채널**이다 — 안 붙이면 en 사용자만 "몇 번째 전 버스인가"를 못 듣는다.
      // 승차 국면은 상태줄이 잔여 수를 따로 말하므로 붙이지 않는다.
      const eta = phase === "wait" ? `In ${body}` : `${body} left`;
      const stops = parsed.remainingStops;
      if (phase === "wait" && stops != null && stops > 0) {
        return `${eta}, ${stops === 1 ? "1 stop away" : `${stops} stops away`}`;
      }
      return eta;
    }
    default:
      return undefined;
  }
}

/**
 * 「[막차] 46분후[25번째 전]」의 머리 — TOPIS가 그 노선의 마지막 차에 붙인다(E94 넷째 웨이브 2, 운영 실호출
 * 2026-12-02 자정 무렵 도착 문장 1,068줄 중 47줄). 「[차고지출발] 」은 차고지를 막 떠나 본문(도착 예정)이 없는 차다(5줄).
 * ⚠ 둘 다 **영문 투영에서만** 읽는다. 모양 판정(`parseBusArrmsg`)은 한국어 상태 문장과 공유하므로 거기서 받으면
 * 한국어 출력이 바뀐다. 승차 국면은 종전대로 부재다(타고 있는 차의 막차 표시는 대기 문장과 뜻이 달라 실측 전이다).
 */
const LAST_BUS_HEAD = /^\[막차\]\s*/;
const DEPOT_RE = /^\[차고지출발\]\s*$/;

/** 원문 → 영문(계측 없음 — 클라이언트도 부른다). 모양 밖이면 부재. */
export function busArrivalMessageEnText(message: string, phase: "wait" | "ride"): string | undefined {
  if (phase === "wait") {
    if (DEPOT_RE.test(message)) return "Leaving the depot";
    if (LAST_BUS_HEAD.test(message)) {
      const rest = busArrivalMessageEnText(message.replace(LAST_BUS_HEAD, ""), phase);
      return rest ? `Last bus, ${rest.charAt(0).toLowerCase()}${rest.slice(1)}` : undefined;
    }
  }
  const parsed = parseBusArrmsg(message);
  return parsed.kind === "unknown" ? undefined : busArrivalMessageEn(parsed, phase);
}

/** 원문에서 바로 영문을 얻는 편의 판(라우트 투영용) — 미지 모양이면 계측하고 부재. */
export function busArrivalMessageEnFrom(message: string, phase: "wait" | "ride"): string | undefined {
  const text = busArrivalMessageEnText(message, phase);
  if (text === undefined && parseBusArrmsg(message).kind === "unknown") warnShape(message.replace(/\d+/g, "N"));
  return text;
}
