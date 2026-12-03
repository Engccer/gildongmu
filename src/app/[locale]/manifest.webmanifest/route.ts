import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { getTranslations } from "next-intl/server";
import { localeManifest } from "../../manifest-base";

// 언어별 웹앱 설치 정보(E94 3.15). 내용은 `localeManifest`가 만든다.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    return new Response("Not Found", { status: 404 });
  }
  const t = await getTranslations({ locale, namespace: "app" });
  return Response.json(localeManifest(locale, { title: t("title"), tagline: t("tagline") }), {
    headers: { "Content-Type": "application/manifest+json" },
  });
}
