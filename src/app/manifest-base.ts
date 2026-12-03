import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";

// 설치 정보에서 언어와 무관한 부분. 루트 `manifest.ts`(기존 설치본용 한국어)와
// 언어별 `[locale]/manifest.webmanifest`가 함께 쓴다.
export const MANIFEST_BASE = {
  display: "standalone",
  background_color: "#ffffff",
  theme_color: "#1d4ed8",
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    {
      src: "/icons/icon-maskable-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
  ],
} satisfies MetadataRoute.Manifest;

// 언어별 웹앱 설치 정보(E94 3.15). 영어 화면에서 설치하면 이름·설명·시작 화면이
// 영어가 된다. 이름과 설명은 사이트 제목·설명 문구(`app.title`·`app.tagline`)를 쓴다.
export function localeManifest(
  locale: string,
  app: { title: string; tagline: string },
): MetadataRoute.Manifest {
  return {
    // 한국어는 기존 설치본(시작 주소 `/`에서 정해진 앱 정체성)과 같은 앱으로 이어지게 한다.
    // 다른 언어는 언어마다 따로 설치되는 앱이다.
    id: locale === routing.defaultLocale ? "/" : `/${locale}`,
    name: app.title,
    short_name: app.title,
    description: app.tagline,
    start_url: `/${locale}`,
    scope: "/",
    lang: locale,
    ...MANIFEST_BASE,
  };
}
