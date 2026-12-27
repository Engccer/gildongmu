import { expect, test } from "@playwright/test";
import { GYEONGBOKGUNG, SEOUL_STATION } from "./fixtures";
import { isolateNetwork } from "./network";

test("구간 보기는 본문을 스크롤해도 두 열과 종료 순서를 지킨다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 560 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "vibrate", {
      value: (pattern: number | number[]) => {
        if (pattern === 20) {
          const root = document.documentElement;
          root.dataset.segmentVibrations = String(Number(root.dataset.segmentVibrations ?? 0) + 1);
        }
        return true;
      },
    });
  });

  const stops = [
    { name: "천호", stationId: "547", lat: 37.5385, lng: 127.1235 },
    ...Array.from({ length: 28 }, (_, index) => ({ name: `경유역 ${index + 1}`, lat: 37.53, lng: 127.08 })),
    { name: "여의도", stationId: "526", lat: 37.5216, lng: 126.924 },
  ];
  await isolateNetwork(page, {
    "/api/route/transit": {
      result: {
        recommended: {
          routeKey: "p0",
          summary: { totalMinutes: 40, fare: 1550, transfers: 0, walkMinutes: 6 },
          legs: [
            { mode: "walk", minutes: 3 },
            { mode: "subway", lineName: "수도권 5호선", fromName: "천호", toName: "여의도", minutes: 34, stationCount: 29, stops },
            { mode: "walk", minutes: 3 },
          ],
        },
        alternatives: [],
      },
    },
  });
  const endpoint = (p: typeof SEOUL_STATION) => `${encodeURIComponent(p.name)}@${p.lat},${p.lng}`;
  await page.goto(`/ko?dir=${encodeURIComponent(`${endpoint(GYEONGBOKGUNG)}/${endpoint(SEOUL_STATION)}`)}`);
  await page.getByRole("button", { name: "경로 조회" }).click();
  await page.getByRole("button", { name: "추천 경로 안내 시작" }).click();
  const previous = page.getByRole("button", { name: "이전 구간 보기" });
  const next = page.getByRole("button", { name: "다음 구간 보기" });
  const stop = page.getByRole("button", { name: "안내 종료", exact: true });

  await expect(previous).toHaveCount(0);
  await expect(next).toBeVisible();
  const firstNext = (await next.boundingBox())!;
  const firstOffset = firstNext.y - (await page.locator("[data-guide-body]").boundingBox())!.y;
  const nextTone = page.waitForResponse((response) => response.url().endsWith("/segment-next.mp3"));
  await next.click();
  expect((await nextTone).ok()).toBe(true);
  await expect(page.getByText("3구간 중 2번째 구간 미리보기. 지하철 수도권 5호선, 천호에서 여의도까지. 29개 정거장.", { exact: true })).toBeFocused();
  const midNext = (await next.boundingBox())!;
  const midPrevious = (await previous.boundingBox())!;
  expect(midNext.x).toBe(firstNext.x);
  expect(midNext.width).toBe(firstNext.width);
  expect(midPrevious.y).toBe(midNext.y);
  expect(midPrevious.width).toBe(midNext.width);
  expect(midPrevious.x).toBeLessThan(midNext.x);
  const body = page.locator("[data-guide-body]");
  expect(midNext.y - (await body.boundingBox())!.y).toBe(firstOffset);

  const startHere = page.getByRole("button", { name: "이 구간 안내 시작" });
  const viaStops = page.getByRole("button", { name: "경유역 29개" });
  await startHere.focus();
  await page.keyboard.press("Tab");
  await expect(viaStops).toBeFocused();
  const viaBox = (await viaStops.boundingBox())!;
  expect(viaBox.y + viaBox.height).toBeLessThan(midPrevious.y);
  await viaStops.press("Enter");
  await expect(viaStops).toHaveAttribute("aria-expanded", "true");
  const startScroll = await body.evaluate((el) => el.scrollTop);
  const beforeScroll = (await stop.boundingBox())!;
  await viaStops.hover();
  await page.mouse.wheel(0, 100);
  await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(startScroll);
  expect((await stop.boundingBox())?.y).toBe(beforeScroll.y);
  await expect(stop).toBeInViewport();

  await previous.focus();
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(stop).toBeFocused();

  await next.click();
  await expect(next).toHaveCount(0);
  const lastPrevious = (await previous.boundingBox())!;
  expect(lastPrevious.x).toBe(midPrevious.x);
  expect(lastPrevious.width).toBe(midPrevious.width);

  const previousTone = page.waitForResponse((response) => response.url().endsWith("/segment-previous.mp3"));
  await previous.click();
  expect((await previousTone).ok()).toBe(true);
  await expect(page.locator("html")).toHaveAttribute("data-segment-vibrations", "3");
});
