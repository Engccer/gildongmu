"use client";

import { ShellFallback } from "./shell-fallback";
import "./globals.css";

// 로케일 레이아웃 자체가 실패했을 때의 오류 화면(E94 W9). 화면 안의 오류는 `[locale]/error.tsx`.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return <ShellFallback kind="error" retry={retry} />;
}
