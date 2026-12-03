import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { routing } from "@/i18n/routing";

// E94 웹 점검: 서비스 워커의 오프라인 폴백이 ko·en만 있어 es·fr·it·ja가 한국어 화면을 봤다.
const sw = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");

describe("서비스 워커 오프라인 폴백", () => {
  it("모든 로케일의 오프라인 화면을 미리 저장한다", () => {
    const m = sw.match(/const LOCALES = (\[[^\]]*\]);/);
    expect(m).not.toBeNull();
    expect(JSON.parse(m![1])).toEqual([...routing.locales]);
  });

  it("요청 경로의 로케일로 폴백을 고르고, 접두가 없으면 기본 로케일이다", () => {
    const body = sw.match(/const offlineUrlFor = ([\s\S]*?\n};)/)![1];
    const LOCALES = [...routing.locales];
    const offlineUrlFor = new Function("LOCALES", `return ${body.replace(/;$/, "")}`)(LOCALES) as (
      p: string,
    ) => string;
    expect(offlineUrlFor("/ja/about")).toBe("/ja/offline");
    expect(offlineUrlFor("/en")).toBe("/en/offline");
    expect(offlineUrlFor("/")).toBe(`/${routing.defaultLocale}/offline`);
    expect(offlineUrlFor("/english-thing")).toBe("/ko/offline");
  });
});
