// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import en from "../../../messages/en.json";
import ko from "../../../messages/ko.json";
import { StationMeta } from "../StationMeta";
import { StationTimetable } from "../StationTimetable";

/**
 * 역 정보의 3-state(E94): 조회 실패는 제목과 실패 문장으로 남고, 그 역에 원래 없는 것(`meta: null`)과 조회 중은 보이지 않는다
 * (iOS `StationMetaSection`·`StationMetaLine`과 같다).
 */
const MESSAGES = { ko, en };

function stubMeta(res: { ok: boolean; status: number; body: unknown } | "network") {
  const fetchMock = vi.fn(async () => {
    if (res === "network") throw new TypeError("Failed to fetch");
    return { ok: res.ok, status: res.status, json: async () => res.body } as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function show(locale: keyof typeof MESSAGES, embedded: boolean, onShownChange?: (shown: boolean) => void, showsFailure = true) {
  return render(
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
      <StationMeta stationName="서울역" near={undefined} showsFailure={showsFailure} embedded={embedded} onShownChange={onShownChange} />
    </NextIntlClientProvider>,
  );
}

const FAILED = { ok: false, status: 502, body: { error: "x" } };
const NONE = { ok: true, status: 200, body: { meta: null } };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("StationMeta 3-state(E94)", () => {
  it.each([
    ["ko", "역 정보", "노선 정보를 불러오지 못했습니다."],
    ["en", "Station info", "Couldn't load line info."],
  ] as const)("%s: 조회 실패는 제목 있는 구역에 실패 문장 한 줄로 남는다", async (locale, heading, message) => {
    stubMeta(FAILED);
    const { container } = show(locale, false);
    const line = await screen.findByText(message);
    expect(line.children).toHaveLength(0);
    const region = screen.getByRole("region", { name: heading });
    expect(region.contains(line)).toBe(true);
    expect(screen.getByRole("heading", { level: 3, name: heading })).toBeTruthy();
    // 자동 등장 보조 정보라 통지하지 않고, 없는 자료의 출처를 적지 않는다.
    expect(container.querySelector("[aria-live], [role='status']")).toBeNull();
    expect(container.textContent).toBe(heading + message);
  });

  it("네트워크 오류도 조회 실패다", async () => {
    stubMeta("network");
    show("en", false);
    expect(await screen.findByText("Couldn't load line info.")).toBeTruthy();
  });

  it("역 상세 안에서는 섹션 제목이 이미 있어 실패 문장만 낸다. 출처 줄은 켜지 않는다", async () => {
    stubMeta(FAILED);
    const onShownChange = vi.fn();
    const { container } = show("en", true, onShownChange);
    await screen.findByText("Couldn't load line info.");
    expect(container.textContent).toBe("Couldn't load line info.");
    expect(screen.queryByRole("heading")).toBeNull();
    expect(onShownChange).not.toHaveBeenCalledWith(true);
  });

  it.each([true, false])("그 역에 원래 없으면 아무것도 보이지 않는다(embedded=%s)", async (embedded) => {
    const fetchMock = stubMeta(NONE);
    const { container } = show("en", embedded);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(container.innerHTML).toBe("");
  });

  it("서버가 받지 않는 이름(400)은 다시 물어도 같으므로 조회 실패로 말하지 않는다", async () => {
    const fetchMock = stubMeta({ ok: false, status: 400, body: { error: "잘못된 요청" } });
    const { container } = show("en", false);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(container.innerHTML).toBe("");
  });

  it("역이 아닌 장소에서는 조회 실패를 보이지 않고, 자료를 받으면 보인다", async () => {
    const failed = stubMeta(FAILED);
    const { container } = show("ko", false, undefined, false);
    await waitFor(() => expect(failed).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(container.innerHTML).toBe("");
    cleanup();
    stubMeta({ ok: true, status: 200, body: { meta: { name: "서울", nameEn: "Seoul Station", lines: ["1호선"], isTransfer: false, operatorName: "코레일" } } });
    show("ko", false, undefined, false);
    expect(await screen.findByRole("region", { name: "역 정보" })).toBeTruthy();
  });

  it("첫차·막차도 역이 아닌 장소에서만 조회 실패를 보이지 않는다", async () => {
    const timetable = (showsFailure: boolean) =>
      render(
        <NextIntlClientProvider locale="ko" messages={ko}>
          <StationTimetable stationName="서울역" lat={37.55} lng={126.97} showsFailure={showsFailure} />
        </NextIntlClientProvider>,
      );
    const failed = stubMeta(FAILED);
    const { container } = timetable(false);
    await waitFor(() => expect(failed).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(container.innerHTML).toBe("");
    cleanup();
    timetable(true);
    expect(await screen.findByText(ko.timetable.error)).toBeTruthy();
  });

  it("실패 문장은 여섯 언어 모두 iOS와 같다", () => {
    const root = join(__dirname, "../../..");
    const read = (p: string) => JSON.parse(readFileSync(join(root, p), "utf8"));
    for (const l of ["ko", "en", "es", "fr", "it", "ja"]) {
      expect(read(`messages/${l}.json`).stationMeta.error, l).toBe(read(`ios/i18n/ios-extra/${l}.json`).ios.station.metaError);
    }
  });
});
