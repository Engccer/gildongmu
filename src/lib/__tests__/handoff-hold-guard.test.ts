import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * 구간 사이 인계 보유(E97 D5, spec `2026-12-26-e97-segment-view-and-auto-advance-design.md`)의 소스 가드.
 *
 * 「앱을 사용하는 동안」 권한은 배경에서 위치 스트림을 새로 열지 못한다. 승차 세션의 스트림이 꺼지고 도보 세션이 새로 열기까지의
 * 틈에 매니저가 멈추면 화면을 끈 사용자는 다음 구간에서 침묵을 만난다. 오류도 로그도 없어 실기기에서만 드러난다.
 */
const ROOT = join(__dirname, "../../..");
const APP = join(ROOT, "ios/Gildongmu");
const LOCATION = readFileSync(join(APP, "LocationService.swift"), "utf8");

function body(signature: string): string {
  const start = LOCATION.indexOf(signature);
  expect(start, `함수 미발견: ${signature}`).toBeGreaterThanOrEqual(0);
  const rest = LOCATION.slice(start);
  return rest.slice(0, rest.search(/\n    }\n/));
}

describe("인계 보유 소스 가드 (E97 D5)", () => {
  it("스트림의 배경 소유자는 keep-alive와 보유 둘이고 술어 하나로 묻는다", () => {
    expect(LOCATION).toMatch(/private var holdsStream: Bool \{ isKeepAliveActive \|\| isHandoffHeld \}/);
    expect(LOCATION).toMatch(/private var isKeepAliveOnly: Bool \{ holdsStream && !isBeaconTracking && !isOneShotActive \}/);
  });

  it("매니저를 멈추는 자리는 모두 그 술어를 먼저 본다", () => {
    for (const fn of [
      "func stopKeepAliveUpdates()",
      "func stopBeaconUpdates()",
      "private func endOneShotIfIdle()",
      "func endHandoffHold()",
    ]) {
      const src = body(fn);
      const check = src.indexOf("holdsStream");
      const stop = src.indexOf("stopUpdatingLocation()");
      expect(check, `${fn}: 술어 없음`).toBeGreaterThanOrEqual(0);
      expect(stop, `${fn}: 멈추는 자리 없음`).toBeGreaterThan(check);
    }
    // 멈추는 자리가 새로 생기면 이 목록에 더한다.
    expect(LOCATION.match(/manager\.stopUpdatingLocation\(\)/g)).toHaveLength(4);
  });

  it("보유를 세우고 푸는 자리는 세션 소유자뿐이다", () => {
    const callers = (readdirSync(APP, { recursive: true }) as string[])
      .filter((f) => f.endsWith(".swift") && !f.endsWith("LocationService.swift"))
      .filter((f) => /\.(begin|end)HandoffHold\(/.test(readFileSync(join(APP, f), "utf8")));
    for (const f of callers) expect(f).toBe("Directions/GuideSessionCoordinator.swift");
  });
});
