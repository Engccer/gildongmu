import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { NotFoundContent } from "../not-found-content";

// 탭 제목은 레이아웃 템플릿을 거쳐 「찾는 화면이 없습니다, 길동무」가 된다.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: await getLocale(), namespace: "shell" });
  return { title: t("notFoundTitle") };
}

// 로케일 레이아웃 안에서 그린다: 하이드레이션 뒤 `html lang`, 머리글, 언어 메뉴가 있다(E94 W9).
export default async function LocaleNotFound() {
  return <NotFoundContent locale={await getLocale()} />;
}
