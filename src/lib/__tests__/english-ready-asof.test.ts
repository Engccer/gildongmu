import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * E94 웹 점검: "내 주변" 패널 머리줄은 `${t("ready")} ${t("asOf")}`로 두 문장을 잇는다.
 * 영어 `ready`가 마침표로 끝나면 `asOf`는 대문자로 시작해야 한다
 * ("…near you. as of 10:03 AM"이 화면에 나왔다).
 */
const root = process.cwd();
const en = JSON.parse(readFileSync(join(root, "messages/en.json"), "utf8")) as Record<
  string,
  Record<string, unknown>
>;
const dir = join(root, "src/components");
const PATTERN = '${t("ready")} ${t("asOf"';

const consumers = readdirSync(dir)
  .filter((f) => f.endsWith(".tsx"))
  .map((f) => readFileSync(join(dir, f), "utf8"))
  .filter((src) => src.includes(PATTERN))
  .map((src) => src.match(/useTranslations\("([A-Za-z]+)"\)/)![1]);

describe("영어 패널 머리줄의 두 문장", () => {
  it("소비 화면을 찾는다(스캔이 비지 않는다)", () => {
    expect(consumers.length).toBeGreaterThanOrEqual(5);
  });

  it.each(consumers)("%s: ready가 마침표로 끝나면 asOf는 대문자로 시작한다", (ns) => {
    const ready = en[ns].ready as string;
    const asOf = en[ns].asOf as string;
    if (ready.endsWith(".")) expect(asOf).toMatch(/^[A-Z]/);
  });
});
