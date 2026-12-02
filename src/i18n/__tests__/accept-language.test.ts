import { describe, expect, it } from "vitest";
import { hasSupportedLanguage, pickSupportedLanguage } from "../accept-language";

const LOCALES = ["ko", "en", "es", "fr", "it", "ja"] as const;

describe("hasSupportedLanguage", () => {
  it("헤더가 없으면 true (신호 없음 → 기본 로케일 유지, 개입 안 함)", () => {
    expect(hasSupportedLanguage(null, LOCALES)).toBe(true);
    expect(hasSupportedLanguage("", LOCALES)).toBe(true);
    expect(hasSupportedLanguage("   ", LOCALES)).toBe(true);
  });

  it("지원 언어가 있으면 true (지역 변형은 기본 언어로 매칭)", () => {
    expect(hasSupportedLanguage("ko-KR,ko;q=0.9", LOCALES)).toBe(true);
    expect(hasSupportedLanguage("en-US,en;q=0.9", LOCALES)).toBe(true);
    expect(hasSupportedLanguage("fr-FR", LOCALES)).toBe(true);
    expect(hasSupportedLanguage("ja-JP,ja;q=0.9", LOCALES)).toBe(true);
    expect(hasSupportedLanguage("EN-us", LOCALES)).toBe(true);
  });

  it("미지원 언어만 있으면 false", () => {
    expect(hasSupportedLanguage("zh-CN", LOCALES)).toBe(false);
    expect(hasSupportedLanguage("de-DE, pt;q=0.5", LOCALES)).toBe(false);
  });

  it("미지원 언어 뒤에 지원 언어가 섞여 있으면 true", () => {
    expect(hasSupportedLanguage("zh-CN,zh;q=0.9,en;q=0.1", LOCALES)).toBe(true);
  });

  it("와일드카드(*)는 true (아무 언어나 허용 → 기본 로케일)", () => {
    expect(hasSupportedLanguage("*", LOCALES)).toBe(true);
    expect(hasSupportedLanguage("zh, *;q=0.1", LOCALES)).toBe(true);
  });

  it("q=0은 거부 표시이므로 매칭에서 제외", () => {
    expect(hasSupportedLanguage("en;q=0", LOCALES)).toBe(false);
    expect(hasSupportedLanguage("zh,en;q=0", LOCALES)).toBe(false);
  });
});

describe("pickSupportedLanguage (로케일 경로 밖의 껍데기 화면 언어, E94 W9)", () => {
  const locales = ["ko", "en", "es", "fr", "it", "ja"] as const;
  it("언어 쿠키가 지원 언어면 쿠키가 먼저다", () => {
    expect(pickSupportedLanguage("ja", "fr-FR,fr;q=0.9", locales)).toBe("ja");
  });
  it("q가 높은 지원 언어를 고르고, 같으면 앞의 것", () => {
    expect(pickSupportedLanguage(undefined, "de;q=1,it;q=0.5,fr;q=0.8", locales)).toBe("fr");
    expect(pickSupportedLanguage(undefined, "ko-KR,ko,en-US", locales)).toBe("ko");
  });
  it("q=0은 거부, 지원 언어가 없거나 헤더가 없으면 en", () => {
    expect(pickSupportedLanguage(undefined, "ko;q=0,zh-CN", locales)).toBe("en");
    expect(pickSupportedLanguage("xx", null, locales)).toBe("en");
  });
});
