// @vitest-environment jsdom
import { vi } from "vitest";

vi.mock("next-intl", () => ({
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
  useLocale: () => "en",
}));

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import LocaleError from "../[locale]/error";
import { openGraphFor } from "../open-graph";
import { SHELL_EN } from "../shell-fallback";
import { readFileSync } from "node:fs";
import { join } from "node:path";

afterEach(cleanup);

// E94 W9: 화면 오류는 로케일 레이아웃 안에서 제목 → 설명 → 다시 시도·처음 화면 순으로 그린다.
describe("화면 오류(`[locale]/error.tsx`)", () => {
  it("제목으로 포커스를 옮기고, 다시 시도는 retry를 부르며, 처음 화면 링크는 그 언어 홈이다", () => {
    const retry = vi.fn();
    render(<LocaleError error={new Error("x")} retry={retry} />);
    const heading = screen.getByRole("heading", { level: 2, name: "shell.errorTitle" });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText("shell.errorBody")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "shell.retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "shell.home" }).getAttribute("href")).toBe("/en");
  });
});

// E94 W10: 공유 미리보기는 언어별 제목·설명·언어를 싣고, 다른 다섯 언어를 대체 언어로 둔다.
describe("openGraphFor", () => {
  it("화면 제목·설명·주소와 그 언어의 og:locale을 낸다", () => {
    const m = openGraphFor("en", {
      siteName: "Gildongmu",
      title: "Privacy Policy",
      description: "Navigation in Korea, usable by everyone",
      path: "/en/privacy",
    });
    expect(m.openGraph).toMatchObject({
      siteName: "Gildongmu",
      title: "Privacy Policy",
      description: "Navigation in Korea, usable by everyone",
      url: "/en/privacy",
      locale: "en_US",
      alternateLocale: ["ko_KR", "es_ES", "fr_FR", "it_IT", "ja_JP"],
    });
    expect(m.twitter).toEqual({ card: "summary" });
  });
});

// 껍데기 화면은 문구 파일을 못 받으면 영어 상수로 그린다. 상수가 en.json과 어긋나지 않게 묶는다.
describe("SHELL_EN", () => {
  it("messages/en.json의 shell과 같다", () => {
    const en = JSON.parse(readFileSync(join(process.cwd(), "messages/en.json"), "utf8"));
    expect(SHELL_EN).toEqual(en.shell);
  });
});
