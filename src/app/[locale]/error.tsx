"use client";

import { useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";

/**
 * 화면 오류(E94 W9). 로케일 레이아웃 안에서 그려 머리글과 `html lang`이 남는다.
 * 문장은 「무엇이 실패했는지(제목), 다음에 할 일(설명)」 순서다. 화면을 쓰던 중에 오류가
 * 나면 포커스를 쥔 요소가 사라져 커서가 페이지 맨 위로 떨어지므로 제목으로 옮긴다
 * (접근성 헌장 §5). 다시 시도는 Next 16의 `retry`(다시 받아 그린다)다.
 */
export default function LocaleError({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("shell");
  const locale = useLocale();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  return (
    <>
      <title>{t("errorTitle")}</title>
      <h2 ref={headingRef} tabIndex={-1} className="text-xl font-semibold">
        {t("errorTitle")}
      </h2>
      <p className="mt-2">{t("errorBody")}</p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => retry()}
          className="min-h-11 rounded border border-border px-4"
        >
          {t("retry")}
        </button>
        <a href={`/${locale}`} className="inline-flex min-h-11 items-center underline">
          {t("home")}
        </a>
      </div>
    </>
  );
}
