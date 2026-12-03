import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { openGraphFor } from "../../open-graph";

// 탭 제목과 공유 미리보기에 화면 이름을 싣는다(E94 W10, 종전엔 「길동무」뿐).
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "offline" });
  const tApp = await getTranslations({ locale, namespace: "app" });
  return {
    title: t("heading"),
    ...openGraphFor(locale, {
      siteName: tApp("title"),
      title: t("heading"),
      description: tApp("tagline"),
      path: `/${locale}/offline`,
    }),
  };
}

export default async function OfflinePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("offline");
  return (
    <>
      <h2 className="text-xl font-semibold">{t("heading")}</h2>
      <p className="mt-2">{t("body")}</p>
    </>
  );
}
