import type { Metadata } from "next";
import { routing } from "@/i18n/routing";

/**
 * 공유 미리보기 정보(E94 W10). Next는 하위 화면이 `openGraph`를 정하면 레이아웃의 것을
 * 통째로 바꾸므로(얕은 병합), 화면마다 이 함수로 전부를 다시 만든다. 문장은 이미 있는
 * 문구 키(사이트 제목·설명, 화면 제목)만 쓴다. 미리보기 이미지는 두지 않는다.
 */
const OG_LOCALE: Record<string, string> = {
  ko: "ko_KR",
  en: "en_US",
  es: "es_ES",
  fr: "fr_FR",
  it: "it_IT",
  ja: "ja_JP",
};

export function openGraphFor(
  locale: string,
  page: { siteName: string; title: string; description: string; path: string },
): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: {
      type: "website",
      siteName: page.siteName,
      title: page.title,
      description: page.description,
      url: page.path,
      locale: OG_LOCALE[locale],
      alternateLocale: routing.locales.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
    },
    // 이미지 없는 요약 카드. 제목·설명은 X가 Open Graph에서 가져간다.
    twitter: { card: "summary" },
  };
}
