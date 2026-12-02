import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { SITE_ORIGIN } from "@/lib/site";
import { openGraphFor } from "../open-graph";
import { Analytics } from "@vercel/analytics/next";
import { Header } from "@/components/Header";
import { SWRegister } from "@/components/SWRegister";
import { IdleReset } from "@/components/IdleReset";
import "../globals.css";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// PWA 테마 색상(accent=#1d4ed8) — 상태바·주소창 채색.
export const viewport: Viewport = { themeColor: "#1d4ed8" };

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  // 로케일이 아닌 첫 마디(`/foo.txt`)는 없는 주소 화면이 제목을 낸다. 여기서 기본 언어 제목을
  // 내면 head에 한국어 <title>이 하나 더 붙는다.
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "app" });
  return {
    // 상대 canonical·OG URL을 대외 정본 도메인으로 절대화한다.
    metadataBase: new URL(SITE_ORIGIN),
    // 화면 이름이 있는 화면은 「화면 이름, 길동무」(E94 W10). 구분자는 쉼표(접근성 헌장 §4).
    title: { default: t("title"), template: `%s, ${t("title")}` },
    description: t("tagline"),
    ...openGraphFor(locale, {
      siteName: t("title"),
      title: t("title"),
      description: t("tagline"),
      path: `/${locale}`,
    }),
    // 언어별 설치 정보(E94 3.15). 루트 /manifest.webmanifest는 기존 설치본용으로 남는다.
    manifest: `/${locale}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: t("title"), statusBarStyle: "default" },
    icons: { apple: "/icons/apple-touch-icon.png" },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  setRequestLocale(locale);

  return (
    <html lang={locale}>
      <body className="antialiased">
        <NextIntlClientProvider>
          <Header />
          <main className="mx-auto max-w-2xl px-4 py-6">
            {children}
          </main>
          <SWRegister />
          <IdleReset locale={locale} />
        </NextIntlClientProvider>
        {/* 웹 방문 통계(익명·무쿠키). 시각 요소가 없어 접근성 트리에 영향이 없다. */}
        <Analytics />
      </body>
    </html>
  );
}
