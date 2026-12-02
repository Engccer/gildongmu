"use client";

import { useEffect, useRef, useState } from "react";
import { routing } from "@/i18n/routing";
import { pickSupportedLanguage } from "@/i18n/accept-language";

type ShellCopy = Record<
  "notFoundTitle" | "notFoundBody" | "errorTitle" | "errorBody" | "retry" | "home",
  string
>;

/**
 * 문구 파일을 끝내 못 받을 때(네트워크가 끊겼거나 배포 직후 옛 청크 이름) 빈 화면으로 남지 않게
 * 영어 문구를 직접 둔다. `messages/en.json`의 `shell`과 같은지는 `shell-screens.test.tsx`가 지킨다.
 */
export const SHELL_EN: ShellCopy = {
  notFoundTitle: "Page not found",
  notFoundBody: "The address may have changed or been mistyped.",
  home: "Go to the main page",
  errorTitle: "Couldn't show this page",
  errorBody: "Try again in a moment.",
  retry: "Refresh",
};

/**
 * 로케일 레이아웃 밖에서 그리는 껍데기 화면(E94 W9): 로케일 경로 밖의 없는 주소
 * (`app/not-found.tsx`, 정적으로 미리 그려져 요청 정보를 읽을 수 없다)와 레이아웃 자체의
 * 오류(`app/global-error.tsx`). 번역 제공자가 없어 브라우저에서 언어를 고르고 그 언어의 문구
 * 파일 하나만 불러온다(여섯 언어를 함께 싣지 않는다). 언어는 주소의 첫 마디 → 브라우저 언어 → en.
 * 문구는 `[locale]/not-found`·`[locale]/error`와 같은 `shell` 키다.
 */
export function ShellFallback({ kind, retry }: { kind: "notFound" | "error"; retry?: () => void }) {
  // 언어와 문구는 함께 정해진다(문구가 오기 전에는 그릴 것이 없다).
  const [shown, setShown] = useState<{ locale: string; copy: ShellCopy } | null>(null);
  const locale = shown?.locale ?? "en";
  const copy = shown?.copy ?? null;
  useEffect(() => {
    const first = window.location.pathname.split("/")[1];
    const l = (routing.locales as readonly string[]).includes(first)
      ? first
      : pickSupportedLanguage(undefined, navigator.languages.join(","), routing.locales);
    import(`../../messages/${l}.json`).then(
      (m: { default: { shell: ShellCopy } }) => setShown({ locale: l, copy: m.default.shell }),
      () => setShown({ locale: "en", copy: SHELL_EN }),
    );
  }, []);
  const title = copy && (kind === "notFound" ? copy.notFoundTitle : copy.errorTitle);
  // 전역 오류는 쓰던 화면을 통째로 갈아 끼우므로 문구가 오면 제목으로 포커스를 옮긴다
  // (`[locale]/error.tsx`와 같다). 없는 주소는 새로 연 페이지라 옮기지 않는다.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (copy && kind === "error") headingRef.current?.focus();
  }, [copy, kind]);
  return (
    <html lang={locale}>
      <body className="antialiased">
        {copy && (
          <main className="mx-auto max-w-2xl px-4 py-6">
            <title>{title}</title>
            <h1
              ref={headingRef}
              tabIndex={kind === "error" ? -1 : undefined}
              className="text-xl font-semibold"
            >
              {title}
            </h1>
            <p className="mt-2">{kind === "notFound" ? copy.notFoundBody : copy.errorBody}</p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              {retry && (
                <button
                  type="button"
                  onClick={() => retry()}
                  className="min-h-11 rounded border border-border px-4"
                >
                  {copy.retry}
                </button>
              )}
              <a href={`/${locale}`} className="inline-flex min-h-11 items-center underline">
                {copy.home}
              </a>
            </div>
          </main>
        )}
      </body>
    </html>
  );
}
