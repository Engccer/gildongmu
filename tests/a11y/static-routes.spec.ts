// 정적 라우트 a11y 검증. 외부 요청은 끊고(지도 SDK·분석) `/api/**`는 502로 답한 화면을 본다.
import { expect, test } from "@playwright/test";
import { expectNoAxeViolations } from "./axe-helper";
import { isolateNetwork } from "./network";

const ROUTES = ["/ko", "/en", "/ko/about", "/ko/privacy", "/ko/offline"];

for (const route of ROUTES) {
  test(`a11y: ${route}`, async ({ page }, info) => {
    await isolateNetwork(page);
    await expectNoAxeViolations(page, info, route);
  });
}

// 머리글 「길동무」 링크(처음으로)의 터치 타깃(E94). 크기는 실브라우저 레이아웃에서만 잴 수 있다.
for (const route of ["/ko", "/en"]) {
  test(`터치 타깃 44px: ${route} 머리글 링크`, async ({ page }) => {
    await isolateNetwork(page);
    await page.goto(route);
    const box = await page.getByRole("heading", { level: 1 }).getByRole("link").boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
  });
}
