import { ShellFallback } from "./shell-fallback";
import "./globals.css";

// 로케일 경로 밖의 없는 주소(proxy가 건너뛰는 `/foo.txt` 같은 경로)(E94 W9). 로케일 안의
// 없는 주소는 `[locale]/not-found.tsx`가 머리글과 함께 그린다.
export default function RootNotFound() {
  return <ShellFallback kind="notFound" />;
}
