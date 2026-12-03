import { getTranslations } from "next-intl/server";

/**
 * 로케일 안 없는 주소 화면의 본문(E94 W9, `[locale]/not-found.tsx`). 머리글 h1 아래라 제목은
 * h2다. 처음 화면 링크는 머리글과 같이 일반 <a>(하드 내비)다.
 */
export async function NotFoundContent({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "shell" });
  return (
    <>
      <h2 className="text-xl font-semibold">{t("notFoundTitle")}</h2>
      <p className="mt-2">{t("notFoundBody")}</p>
      <p className="mt-4">
        <a href={`/${locale}`} className="inline-flex min-h-11 items-center underline">
          {t("home")}
        </a>
      </p>
    </>
  );
}
