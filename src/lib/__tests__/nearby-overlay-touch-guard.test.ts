import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 내 주변 상태 덮개의 터치 정책 가드(UX 감사 2026-12-03 3.2).
 *
 * 덮개는 목록 위에 덮여 있어 글자가 터치를 받으면 그 자리에서 시작한 당겨서 새로고침이 죽는다(2026-07-12).
 * 그렇다고 덮개를 통째로 막으면 권한 안내의 버튼(「설정 열기」·「정확한 위치 허용」)이 손가락으로 눌리지 않는다
 * (`allowsHitTesting(false)`는 자식에서 되살릴 수 없다). 계약은 "글자는 막고 버튼만 연다"이고, 차단은 상태를 아는
 * `NearbyStateOverlayView` 안에서 건다. 앱 타깃엔 뷰 테스트 레인이 없어 소스로 잠근다.
 */
const ROOT = join(__dirname, "../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
/** 주석 줄을 뺀 코드(주석 속 `allowsHitTesting`이 판정에 섞이지 않게). */
const code = (src: string) =>
  src
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");

const REFRESH = code(read("ios/Gildongmu/Nearby/NearbyRefresh.swift"));
const OVERLAY = code(read("ios/Gildongmu/Nearby/NearbyOverlay.swift"));
const BLOCK = ".allowsHitTesting(false)";

/** `var body`의 `switch phase` 갈래들 — `case .x` 줄부터 다음 `case` 직전까지. */
function overlayCases(): { name: string; body: string }[] {
  const start = OVERLAY.indexOf("var body: some View {");
  const end = OVERLAY.indexOf("private func unavailableHereTitle");
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const parts = OVERLAY.slice(start, end).split(/\n {8}case \./);
  return parts.slice(1).map((part) => ({ name: part.slice(0, part.search(/[^\w]/)), body: part }));
}

describe("내 주변 상태 덮개의 터치 정책", () => {
  it("래퍼는 덮개를 통째로 막지 않고 NearbyStateOverlayView만 받는다", () => {
    expect(REFRESH).not.toContain("allowsHitTesting");
    expect(REFRESH).toMatch(/func nearbyStateOverlay<Payload: Sendable>\(\s*@ViewBuilder _ overlay: \(\) -> NearbyStateOverlayView<Payload>/);
  });

  it("버튼이 있는 갈래는 제목·설명만 막고 버튼은 열어 둔다", () => {
    const withButton = overlayCases().filter((c) => c.body.includes("Button("));
    expect(withButton.map((c) => c.name).sort()).toEqual(["denied", "reducedAccuracy"]);
    for (const c of withButton) {
      const [beforeActions, actions] = c.body.split("} actions: {");
      expect(actions, c.name).toBeDefined();
      // 제목(Label)과 설명(Text)에 하나씩
      expect(beforeActions.split(BLOCK).length - 1, c.name).toBe(2);
      // 버튼 쪽과 ContentUnavailableView 전체에는 차단이 없다
      expect(actions, c.name).not.toContain("allowsHitTesting");
    }
  });

  it("버튼이 없는 갈래는 그리는 것마다 통째로 막는다", () => {
    const copyView = OVERLAY.slice(OVERLAY.indexOf("private func copyView"));
    expect(copyView).toContain(BLOCK);
    const plain = overlayCases().filter((c) => !c.body.includes("Button("));
    expect(plain.map((c) => c.name).sort()).toEqual(
      ["empty", "failedLocation", "failedServer", "idle", "loaded", "loading", "outOfCoverage", "unavailableHere"].sort(),
    );
    for (const c of plain) {
      const draws = (c.body.match(/ContentUnavailableView|ProgressView/g) ?? []).length;
      const viaCopyView = (c.body.match(/copyView\(/g) ?? []).length;
      if (c.name === "idle") {
        expect(draws + viaCopyView, c.name).toBe(0);
        continue;
      }
      // 직접 그리는 뷰는 그 자리에서, copyView를 지나는 것은 copyView 안에서 막는다.
      expect(draws + viaCopyView, c.name).toBeGreaterThan(0);
      expect(c.body.split(BLOCK).length - 1, c.name).toBe(draws);
    }
  });
});
