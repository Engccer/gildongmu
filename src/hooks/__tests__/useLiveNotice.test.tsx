// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { LiveNotice } from "@/lib/live-notice";
import { useLiveNotice } from "../useLiveNotice";

function Line({ base, posted }: { base: LiveNotice; posted?: LiveNotice }) {
  const { live, standing } = useLiveNotice(base, posted);
  return (
    <>
      <p role="status">{live}</p>
      <p data-testid="standing">{standing}</p>
    </>
  );
}

const past = (text: string, seq?: number): LiveNotice => ({ text, stays: false, seq });
const state = (text: string): LiveNotice => ({ text, stays: true });
const live = () => screen.getByRole("status").textContent;
const standing = () => screen.getByTestId("standing").textContent;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useLiveNotice", () => {
  it("지난 일은 9.9초에 남아 있고 10초에 비운다", () => {
    render(<Line base={past("결과 3건")} />);
    wait(9_900);
    expect(live()).toBe("결과 3건");
    wait(100);
    expect(live()).toBe("");
  });

  it("새 통지가 오면 10초를 다시 센다", () => {
    const { rerender } = render(<Line base={past("결과 3건")} />);
    wait(9_000);
    rerender(<Line base={past("결과 5건")} />);
    wait(9_900);
    expect(live()).toBe("결과 5건");
    wait(100);
    expect(live()).toBe("");
  });

  it("같은 문장의 재렌더는 다시 세지 않고, 순번이 오르면 새 통지로 다시 센다", () => {
    const { rerender } = render(<Line base={state("")} posted={past("삭제했습니다", 1)} />);
    wait(9_000);
    rerender(<Line base={state("")} posted={past("삭제했습니다", 1)} />);
    wait(1_000);
    expect(live()).toBe("");
    rerender(<Line base={state("")} posted={past("삭제했습니다", 2)} />);
    expect(live()).toBe("삭제했습니다");
    wait(9_900);
    expect(live()).toBe("삭제했습니다");
    wait(100);
    expect(live()).toBe("");
  });

  it("비운 뒤 다른 문장을 거쳐 같은 문장이 오면 다시 보인다", () => {
    const { rerender } = render(<Line base={past("준비됨")} />);
    wait(10_000);
    rerender(<Line base={state("조회 중")} />);
    rerender(<Line base={past("준비됨")} />);
    expect(live()).toBe("준비됨");
  });

  it("상태 문장은 시간이 지나도 남는다", () => {
    render(<Line base={state("조회에 실패했습니다")} />);
    wait(60_000);
    expect(live()).toBe("조회에 실패했습니다");
  });

  it("게시가 비워지면 덮였던 상태 문장이 통지 줄 밖에 남는다", () => {
    render(<Line base={state("조회 중")} posted={past("종료했습니다", 1)} />);
    expect(live()).toBe("종료했습니다");
    expect(standing()).toBe("");
    wait(10_000);
    expect(live()).toBe("");
    expect(standing()).toBe("조회 중");
  });

  it("게시가 비워진 뒤에 바뀐 화면 문장은 통지 줄로 나간다", () => {
    const posted = past("해제했습니다", 1);
    const { rerender } = render(<Line base={past("결과 3건")} posted={posted} />);
    wait(10_000);
    expect(live()).toBe("");
    rerender(<Line base={state("위치를 확인하지 못했습니다")} posted={posted} />);
    expect(live()).toBe("위치를 확인하지 못했습니다");
    expect(standing()).toBe("");
    rerender(<Line base={past("결과 3건")} posted={posted} />);
    expect(live()).toBe("결과 3건");
    wait(10_000);
    expect(live()).toBe("");
  });

  it("화면이 사라지면 타이머를 거둔다", () => {
    const { unmount } = render(<Line base={past("결과 3건")} />);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
