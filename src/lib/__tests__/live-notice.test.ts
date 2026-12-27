import { describe, expect, it } from "vitest";
import { composeLiveLine, LIVE_NOTICE_CLEAR_MS, noticeLifetimeMs } from "../live-notice";

describe("noticeLifetimeMs", () => {
  it("지난 일은 10초, 상태 문장과 빈 줄은 시간을 재지 않는다", () => {
    expect(LIVE_NOTICE_CLEAR_MS).toBe(10_000);
    expect(noticeLifetimeMs({ text: "결과 3건", stays: false })).toBe(LIVE_NOTICE_CLEAR_MS);
    expect(noticeLifetimeMs({ text: "조회 중", stays: true })).toBeNull();
    expect(noticeLifetimeMs({ text: "", stays: false })).toBeNull();
  });
});

describe("composeLiveLine", () => {
  const ready = { text: "준비됨", stays: false };
  const failed = { text: "조회 실패", stays: true };
  const none = { text: "", stays: false };
  const deleted = { text: "삭제했습니다", stays: false };

  it("게시가 없으면 화면 문장을 내고, 비워진 뒤에는 빈 줄이다", () => {
    expect(composeLiveLine(ready, false, none, false)).toEqual({ live: "준비됨", standing: "" });
    expect(composeLiveLine(ready, true, none, false)).toEqual({ live: "", standing: "" });
  });

  it("게시가 화면 문장을 덮는다", () => {
    expect(composeLiveLine(failed, false, deleted, false)).toEqual({ live: "삭제했습니다", standing: "" });
  });

  it("게시가 비워지면 덮였던 상태 문장은 통지 줄 밖에서 되살고, 지난 일은 되살지 않는다", () => {
    expect(composeLiveLine(failed, false, deleted, true)).toEqual({ live: "", standing: "조회 실패" });
    expect(composeLiveLine(ready, true, deleted, true)).toEqual({ live: "", standing: "" });
    expect(composeLiveLine(ready, false, deleted, true)).toEqual({ live: "", standing: "" });
  });
});
