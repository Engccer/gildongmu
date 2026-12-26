import type { ReactNode, RefObject } from "react";
import { useTranslations } from "next-intl";

/** 본문만 스크롤하고 하단 버튼은 같은 자리에 둔다. 본문 포커스와 버튼 영역은 겹치지 않는다. */
export function GuidePanel({
  children,
  buttons,
  onStop,
  stopRef,
}: {
  children: ReactNode;
  buttons?: ReactNode;
  onStop: () => void;
  stopRef?: RefObject<HTMLButtonElement | null>;
}) {
  const t = useTranslations("beacon");
  return (
    <div
      className="mt-2 flex h-[min(28rem,68dvh)] min-h-52 flex-col gap-2"
      onFocus={(event) => event.currentTarget.scrollIntoView?.({ block: "nearest" })}
    >
      <div
        data-guide-body
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-md border border-gray-300 p-3"
      >
        {children}
      </div>
      <div className="grid shrink-0 gap-2 px-1 pb-1">
        {buttons}
        <button
          ref={stopRef}
          data-guide-stop
          type="button"
          onClick={onStop}
          className="min-h-11 rounded-md border border-gray-400 px-3 text-sm"
        >
          {t("stop")}
        </button>
      </div>
    </div>
  );
}
