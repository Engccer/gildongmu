// 없는 주소 화면 a11y 검증(E94 W9). Next 16은 404를 브라우저에서 그리므로 제목이 보일 때까지 기다린다.
import { expect, test } from "@playwright/test";
import { expectNoAxeViolationsOnPage } from "./axe-helper";
import { isolateNetwork } from "./network";

const CASES = [
  // 로케일 안: 머리글이 있는 앱 화면
  { route: "/en/nowhere", heading: "Page not found", level: 2, status: 404 },
  // 로케일 밖: 브라우저 언어로 고르는 껍데기 화면(테스트 브라우저 언어는 en-US)
  // 첫 요청만 200이고 다음부터 404다(Next 16 기존 동작, 화면은 같다). 상태는 단언하지 않는다.
  { route: "/nowhere.txt", heading: "Page not found", level: 1, status: undefined },
];

for (const { route, heading, level, status } of CASES) {
  test(`a11y: 없는 주소 ${route}`, async ({ page }, info) => {
    await isolateNetwork(page);
    const res = await page.goto(route);
    if (status) expect(res?.status(), `${route} — 응답 상태`).toBe(status);
    await expect(page.getByRole("heading", { level, name: heading })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expectNoAxeViolationsOnPage(page, info, route);
  });
}
