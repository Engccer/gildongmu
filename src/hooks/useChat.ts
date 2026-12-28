"use client";

/**
 * 채팅 메시지 상태와 전송 로직을 관리하는 훅.
 *
 * - useGeolocation()으로 현재 위치를 읽기만 한다 (요청/권한 처리는 PlaceSearch 담당).
 * - in-flight ref로 중복 전송을 막는다.
 * - 에러는 "chat_failed" 코드로 설정하고, dismissError()로 초기화한다.
 * - NDJSON 스트림을 라인 단위로 읽어 status/done/error 이벤트를 처리한다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { useGeolocation } from "@/hooks/useGeolocation";
import { useManualLocation } from "@/hooks/useManualLocation";
import type { ChatMessage, ChatStreamEvent } from "@/lib/chat/types";

let counter = 0;
const nextId = () => `m${++counter}`;

export interface PlaceContext {
  name: string;
  lat: number;
  lng: number;
  category?: string;
  isStation?: boolean;
}

export function useChat(opts?: {
  placeContext?: PlaceContext;
  /**
   * 여정 능력 신고(E70-b spec D7) — 여정 카드를 그리고 그 버튼을 길찾기 화면으로 이을 수 있는 채팅만 참을 준다(웹 ko 옴니박스
   * 범용 채팅). 참이면 요청에 `capabilities: ["journey"]`와 `userLocationManual`을 싣는다. **거짓·생략이면 요청 본문은 종전과 같다**
   * (서버가 `plan_journey`를 선언하지 않는다 — 카드를 못 잇는 자리가 유료 조회만 일으키지 않게).
   */
  journeyCapable?: boolean;
  /**
   * 경로 안내 시작 카드 능력 신고(E83 spec R2) — 그 카드를 그리고 버튼을 길찾기 화면으로 이을 수 있는 채팅만 참을 준다(웹 옴니박스
   * 범용 채팅, 전 로케일). 여정 신고와 서로 독립이다. 참이면 요청의 `capabilities`에 `"route-start"`와 말한 출발지의 카드
   * `"route-open"`(E93, 같은 카드 컴포넌트가 그린다)이 실리고 `userLocationManual`도
   * 함께 간다. **둘 다 거짓·생략이면 요청 본문은 종전과 같다.**
   */
  routeStartCapable?: boolean;
  /**
   * 이어 갈 대화(E70-b2 판정 ①) — 여정 카드 버튼으로 닫혔던 채팅을 다시 열 때 그 대화와 카드를 첫 상태로 세운다. 마운트 때 한 번만
   * 읽는다. 답을 받지 못한 마지막 질문(닫히며 끊긴 전송)은 싣지 않는다 — 질문만 둘이 이어진 히스토리를 서버에 보내지 않는다.
   */
  initialMessages?: ChatMessage[];
  /** 대화가 바뀔 때마다 최신 목록을 알린다(부모가 다시 열 때를 위해 들고 있는다). 신원이 안정된 콜백을 넘긴다. */
  onMessages?: (messages: ChatMessage[]) => void;
}) {
  const placeContext = opts?.placeContext;
  const journeyCapable = opts?.journeyCapable === true;
  const routeStartCapable = opts?.routeStartCapable === true;
  const locale = useLocale();
  const geo = useGeolocation();
  const manual = useManualLocation();
  // 채팅 앵커 우선순위: 장소 앵커 > 수동 위치 > GPS.
  //
  // 첫 단계는 서버가 이미 보장한다(`anchorOf = placeAnchor ?? userLocation`).
  // 나머지 두 단계가 이 자리다 — 화면 첫 줄의 위치 표시줄이 "지정한 위치, X"라고
  // 알리는데 답이 GPS 좌표로 오면, 그 표시줄은 시각장애 사용자에게 조회 기준을
  // 알리는 신호이므로 신호 자체가 거짓이 된다.
  //
  // ⚠ 길찾기 도구(자동차·대중교통 출발지)도 이 필드를 쓰며 그것이 맞다 —
  // 브리핑은 수동 위치를 쓰고, 실좌표를 요구하는 것은 실시간 안내뿐이다
  // (안내 시작 도구가 채팅에 생기면 그때 `RealFix`와 분리한다, spec §4.4).
  //
  // 스토어의 동기 읽기다(판정은 트리거 3종이 이미 돌린다). `useCallback` deps에
  // 실리므로 참조 안정성이 필요해 두 스토어 객체에서만 새로 만든다.
  const geoCoords = geo.status === "ready" ? geo.coords : undefined;
  const userLocation = useMemo(
    () => (manual ? { lat: manual.lat, lng: manual.lng } : geoCoords),
    [manual, geoCoords],
  );

  const onMessages = opts?.onMessages;
  const [initial] = useState<ChatMessage[]>(() => {
    const seed = opts?.initialMessages ?? [];
    return seed.at(-1)?.role === "user" ? seed.slice(0, -1) : seed;
  });
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  // 렌더용 messages의 미러 — 히스토리 구성(전송 payload)의 단일 출처로 쓴다.
  // 이렇게 하면 sendMessage가 messages를 deps로 잡지 않아(신원 안정화 → onSend churn
  // 제거), 비동기 중 stale 클로저로 직전 응답이 히스토리에서 누락되는 경쟁 창도 닫힌다.
  const messagesRef = useRef<ChatMessage[]>(initial);
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progressCategories, setProgressCategories] = useState<string[]>([]);
  const inFlight = useRef(false);
  // 닫힌 채팅의 늦은 응답이 부모의 대화 미러를 덮지 않게 한다 — 그 사이 열린 새 채팅의 대화가 옛 대화로 바뀌면
  // Esc로 버린 대화가 다음에 되살아난다(E70-b2 리뷰 S1). 알림은 살아 있는 채팅만 한다.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const notify = useCallback(
    (next: ChatMessage[]) => {
      if (mountedRef.current) onMessages?.(next);
    },
    [onMessages],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || inFlight.current) return;

      inFlight.current = true;
      setError(null);

      const userMsg: ChatMessage = { id: nextId(), role: "user", text: trimmed };
      const history = [...messagesRef.current, userMsg];
      messagesRef.current = history;
      setMessages(history);
      notify(history);
      setLoading(true);

      // 타임아웃은 fetch 헤더 수신뿐 아니라 스트림 본문 소비(read 루프)까지 전체에
      // 적용한다 — controller/timeoutId를 read 루프 바깥 상위 스코프에 두고, 외곽
      // finally에서 한 번만 clearTimeout 한다. (헤더만 받고 본문이 stall하면 abort)
      const controller = new AbortController();
      // 서버 maxDuration(120s)보다 약간 길게 — 동률이면 서버 컷오프와 클라 abort가
      // 같은 시점에 걸려 결과가 timeout/chat_failed로 비결정적이 된다. 클라가 더
      // 길면 "서버가 끝까지 시도 → 그 결과/에러 수신"이 결정적이 된다.
      const timeoutId = setTimeout(() => controller.abort(), 130_000);
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: history.map((m) => ({ role: m.role, text: m.text })),
            userLocation,
            locale,
            placeContext,
            // 채팅 답변 모델(E92 §3): 웹은 고르는 자리 없이 GPT-6.1 Terra로 묻는다. 서버의 값 없음 = Gemini는 2.8 이하 앱을 위한 것이다.
            chatModel: "openai",
            // 여정 능력(E70-b): 신고할 때만 두 필드가 생긴다. `userLocationManual`은 위 `userLocation`이 수동 지정 위치인가 —
            // 서버가 카드에 `manualOrigin`으로 돌려준다(그 카드의 [안내 시작]은 실제 위치로 다시 조회한다, E70-b2 ③).
            // 경로 안내 시작 카드(E83)도 같은 두 필드를 쓴다 — 신고한 능력만 순서대로(여정, 경로 안내 시작) 싣는다.
            ...(journeyCapable || routeStartCapable
              ? {
                  capabilities: [...(journeyCapable ? ["journey"] : []), ...(routeStartCapable ? ["route-start", "route-open"] : [])],
                  userLocationManual: manual !== null,
                }
              : {}),
          }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          // 라우트가 내는 코드(rate_limited·chat_unavailable)를 읽어 분기 — 전부
          // chat_failed로 뭉개면 레이트리밋과 키 미설정이 일반 실패로 오낭독된다.
          let code = "chat_failed";
          try {
            const body = (await res.json()) as { error?: string };
            if (body.error === "rate_limited" || body.error === "chat_unavailable") {
              code = body.error;
            }
          } catch {
            // 본문 없음/비JSON — 일반 실패 유지
          }
          setError(code);
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let done: { text: string; renders?: unknown[]; sources?: unknown[] } | null = null;
        let streamError: string | null = null;

        while (true) {
          const { done: streamDone, value } = await reader.read();
          if (streamDone) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            let evt: ChatStreamEvent;
            try { evt = JSON.parse(line); } catch { continue; }
            if (evt.type === "status") setProgressCategories(evt.categories);
            else if (evt.type === "done") done = evt;
            else if (evt.type === "error") streamError = evt.code;
          }
        }

        if (streamError) { setError(streamError); return; }
        // done 이벤트 없이 스트림이 끝나면 빈 버블 삽입을 막고 에러 처리(I-2 정신).
        if (!done) { setError("chat_failed"); return; }
        const assistantMsg: ChatMessage = {
          id: nextId(), role: "assistant",
          text: done.text ?? "",
          renders: (done.renders as ChatMessage["renders"]) ?? undefined,
          sources: (done.sources as ChatMessage["sources"]) ?? undefined,
        };
        const next = [...messagesRef.current, assistantMsg];
        messagesRef.current = next;
        setMessages(next);
        notify(next);
      } catch (e) {
        setError(e instanceof DOMException && e.name === "AbortError" ? "timeout" : "chat_failed");
      } finally {
        clearTimeout(timeoutId);
        setProgressCategories([]);
        setLoading(false);
        inFlight.current = false;
      }
    },
    [userLocation, locale, placeContext, journeyCapable, routeStartCapable, manual, notify],
  );

  const dismissError = useCallback(() => setError(null), []);

  return { messages, isLoading, error, progressCategories, sendMessage, dismissError };
}
