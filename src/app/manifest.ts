import type { MetadataRoute } from "next";
import { MANIFEST_BASE } from "./manifest-base";

// 기존 설치본이 가리키는 주소(/manifest.webmanifest)라 내용을 바꾸지 않는다.
// 페이지는 언어별 설치 정보(`[locale]/manifest.webmanifest`)를 연결한다.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "길동무 Gildongmu",
    short_name: "길동무",
    description: "누구나 쓸 수 있는 대한민국 길찾기",
    start_url: "/",
    scope: "/",
    lang: "ko",
    ...MANIFEST_BASE,
  };
}
