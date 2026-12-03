import { notFound } from "next/navigation";

// 로케일 안의 없는 주소(`/en/없는주소`)를 이 언어의 없는 주소 화면으로 보낸다(E94 W9).
// 이 경로가 없으면 Next 기본 404가 레이아웃 밖에서 그려져 `html lang`과 머리글이 없다
// (있어도 Next 16은 404를 브라우저에서 그린다: 서버 원본은 `__next_error__` 문서).
export default function CatchAllPage() {
  notFound();
}
