// 실제 문서(<html lang>)는 `[locale]/layout.tsx`가 그린다. 이 파일은 로케일 경로 밖의
// 없는 주소 화면(`app/not-found.tsx`)이 루트 레이아웃을 요구해서 있다(next-intl 관례).
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
