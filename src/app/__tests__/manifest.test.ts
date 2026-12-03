import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { routing } from "@/i18n/routing";
import rootManifest from "../manifest";
import { localeManifest } from "../manifest-base";

// E94 3.15: 웹앱 설치 정보는 언어별이고, 기존 설치본이 가리키는 루트 주소는 그대로 응답한다.
const appMessages = (locale: string) =>
  JSON.parse(readFileSync(join(process.cwd(), "messages", `${locale}.json`), "utf8")).app as {
    title: string;
    tagline: string;
  };

describe("언어별 웹앱 설치 정보", () => {
  it.each(routing.locales)("%s: 이름·설명은 사이트 문구, 시작 주소는 그 언어 화면", (locale) => {
    const app = appMessages(locale);
    const m = localeManifest(locale, app);
    expect(m.name).toBe(app.title);
    expect(m.short_name).toBe(app.title);
    expect(m.description).toBe(app.tagline);
    expect(m.start_url).toBe(`/${locale}`);
    expect(m.lang).toBe(locale);
  });

  it("영어 설치 정보에 한글이 없다", () => {
    const m = localeManifest("en", appMessages("en"));
    expect(JSON.stringify(m)).not.toMatch(/[가-힣]/);
  });

  it("한국어만 기존 설치본과 같은 앱 정체성(id '/')을 잇고, 나머지는 언어별로 따로다", () => {
    const ids = routing.locales.map((l) => localeManifest(l, appMessages(l)).id);
    expect(ids).toEqual(routing.locales.map((l) => (l === "ko" ? "/" : `/${l}`)));
  });

  it("루트 설치 정보(기존 설치본)는 한국어 그대로다", () => {
    const m = rootManifest();
    expect(m).toMatchObject({
      name: "길동무 Gildongmu",
      short_name: "길동무",
      start_url: "/",
      scope: "/",
      lang: "ko",
    });
    expect(m.icons).toHaveLength(3);
  });

  it("레이아웃이 언어별 설치 정보를 연결한다", () => {
    const src = readFileSync(join(process.cwd(), "src/app/[locale]/layout.tsx"), "utf8");
    expect(src).toContain("manifest: `/${locale}/manifest.webmanifest`");
    expect(src).not.toMatch(/title:\s*"길동무"/);
  });
});
