/** 끊는 신호에 조회 예산을 더한 신호(먼저 오는 쪽). `AbortSignal.any`는 Safari 17.4+라 직접 엮는다. */
export function withBudget(signal: AbortSignal, ms: number): AbortSignal {
  const combined = new AbortController();
  if (signal.aborted) {
    combined.abort();
    return combined.signal;
  }
  const abort = () => combined.abort();
  const timer = setTimeout(abort, ms);
  signal.addEventListener("abort", abort, { once: true });
  combined.signal.addEventListener("abort", () => {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  });
  return combined.signal;
}
