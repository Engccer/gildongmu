import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { staleTranslations } from "./i18n-stale.mjs";

const SCRIPT = fileURLToPath(new URL("./i18n-stale.mjs", import.meta.url));

describe("staleTranslations", () => {
  const before = { ko: { a: { b: "옛", c: "같음" }, gone: "지움" }, en: { a: { b: "old", c: "same" }, gone: "x" }, ja: { a: { b: "古" } } };

  it("한국어가 바뀌었는데 값이 그대로인 키를 언어별로 낸다", () => {
    const after = { ko: { a: { b: "새", c: "같음" } }, en: { a: { b: "old", c: "same" } }, ja: { a: { b: "新" } } };
    expect(staleTranslations(before, after)).toEqual({
      en: [{ key: "a.b", koBefore: "옛", koAfter: "새", value: "old" }],
      ja: [],
    });
  });

  it("새 키·지운 키·새 언어·그때 없던 번역은 넣지 않는다", () => {
    const after = {
      ko: { a: { b: "새", c: "바뀜" }, added: "새 키" },
      en: { a: { b: "new" }, added: "added" },
      ja: { a: { b: "古", c: "同" } },
      fr: { a: { b: "vieux" } },
    };
    expect(staleTranslations(before, after)).toEqual({
      en: [],
      ja: [{ key: "a.b", koBefore: "옛", koAfter: "새", value: "古" }],
      fr: [],
    });
  });
});

describe("명령", () => {
  const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

  it("기준 ref가 없거나 읽지 못하면 0이 아니다", () => {
    expect(run().status).not.toBe(0);
    expect(run("no-such-ref").status).not.toBe(0);
  });

  it("목록이 있든 없든 0이다", () => {
    expect(run("HEAD").status).toBe(0);
  });
});
