"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";

/**
 * 도착 창(A93 D5) — 하차역에 도착하면 다음 구간으로 넘어갈지 묻는다. 네이티브 `<dialog>`(`JourneyTransferDialog`와 같은
 * 뼈대): 전체 문장이 이름이고, 열리면 첫 버튼에 포커스를 준다. Esc는 「나중에」다.
 *
 * ⚠ 모달이 열린 동안 바깥 live region은 읽히지 않으므로 도착 문장은 이 창 안에만 있다. 글은 열릴 때 굳힌다 — 추정이 확정으로
 * 바뀌어도 듣고 있는 문장을 갈아 끼우지 않는다.
 */
export function TransitArrivalDialog({
  text,
  lang,
  actionLabel,
  onAction,
  onLater,
}: {
  text: string;
  lang: "ko" | undefined;
  actionLabel: string;
  onAction: () => void;
  onLater: () => void;
}) {
  const t = useTranslations("transitGuide");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [frozen] = useState({ text, lang });

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    // jsdom 등 `showModal` 없는 환경은 열림 속성만(포커스 이동은 같다).
    if (typeof el.showModal === "function") {
      if (!el.open) el.showModal();
    } else {
      el.setAttribute("open", "");
    }
    actionRef.current?.focus();
  }, []);

  function close() {
    const el = dialogRef.current;
    if (!el) return;
    if (typeof el.close === "function") el.close();
    else el.removeAttribute("open");
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
        onLater();
      }}
      className="max-w-md rounded-lg border border-border bg-background p-4 text-foreground backdrop:bg-black/40"
    >
      <p id={titleId} className="text-base font-medium" lang={frozen.lang}>
        {frozen.text}
      </p>
      <div className="mt-3 flex flex-col items-stretch gap-2">
        <button
          type="button"
          ref={actionRef}
          onClick={() => {
            close();
            onAction();
          }}
          className="min-h-11 rounded-md border border-blue-700 px-3 py-2 text-left text-sm text-blue-700 dark:text-blue-300"
        >
          {actionLabel}
        </button>
        <button
          type="button"
          onClick={() => {
            close();
            onLater();
          }}
          className="min-h-11 rounded-md border border-border px-3 py-2 text-left text-sm"
        >
          {t("arrivalLater")}
        </button>
      </div>
    </dialog>
  );
}
