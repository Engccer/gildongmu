import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// iOS 중수준 UX 감사(2026-12-03) §3.1·§3.4·§4.1의 수정 배선을 잠근다.
// 앱 타깃의 뷰·모델은 테스트 레인이 없어 소스 가드로 지킨다(시뮬레이터 확인은 CHANGELOG에 적는다).
const read = (file: string) => readFileSync(file, "utf8");
const tab = read("ios/Gildongmu/Directions/DirectionsTabView.swift");

function body(source: string, signature: string): string {
  const start = source.indexOf(signature);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = source.indexOf("\n    }", start);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("길찾기 조회를 끊으면 진행 표시도 조회 전으로 돌아간다 (§3.1)", () => {
  it("cancel()이 조회 중 phase를 idle로 되돌린다", () => {
    const cancel = body(tab, "func cancel() {");
    expect(cancel).toContain("queryTask?.cancel()");
    expect(cancel).toMatch(/if isBusy \{ phase = \.idle \}/);
    // 진행 표시의 정의가 바뀌면 되돌림 조건도 함께 본다.
    expect(tab).toContain("var isBusy: Bool { phase == .locating || phase == .loading }");
  });

  it("끊긴 조회를 다시 걸지 않는다 (대중교통 조회는 건마다 요금이 든다)", () => {
    const cancel = body(tab, "func cancel() {");
    expect(cancel).not.toMatch(/runQuery\(|pendingPrefillQuery\s*=\s*true/);
    // 프리필 자동 조회 1회분을 되살리는 자리는 초기화뿐이다.
    expect(tab.match(/pendingPrefillQuery = (?!false)/g)).toHaveLength(1);
  });
});
