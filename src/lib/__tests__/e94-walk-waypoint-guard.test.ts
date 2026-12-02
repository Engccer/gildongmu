import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * E94(2026-12-02): 도보 안내 중 경유지를 모든 언어에 연다. iOS 모델·화면 계층은 테스트 레인이 없어 소스 가드로 잠근다.
 * - 여는 조건은 `GuideSessionCoordinator.waypointAvailable` 한 자리다(자동차는 ko 전용 그대로, 여정 중 제외 그대로).
 *   영어 실보행에서 문제가 나오면 `beacon.sessionKind == .walk ||` 한 항을 지워 닫는다 — 그때 이 가드도 함께 고친다.
 * - 경유지 이름은 목적지(A55)와 같은 판정으로 낭독한다: 라틴 표기를 함께 싣고(`labelRoman`, 기본값 없음) 화면·통지는
 *   `spokenName`만 읽는다. 원시 `label`을 문장 틀에 넣으면 영어 안내가 한글 이름을 낭독한다.
 */
const COORD = readFileSync("ios/Gildongmu/Directions/GuideSessionCoordinator.swift", "utf8");
const BEACON = readFileSync("ios/Gildongmu/Directions/BeaconModel.swift", "utf8");
const SHEET = readFileSync("ios/Gildongmu/Directions/BeaconTrackingSheet.swift", "utf8");
const ANDROID = readFileSync("android/app/src/main/kotlin/space/dodoplanet/gildongmu/guide/WalkGuideModel.kt", "utf8");

describe("E94 도보 안내 중 경유지", () => {
  it("여는 조건은 도보 ∨ ko, 여정 밖이다(자동차는 ko 전용)", () => {
    expect(COORD).toContain(
      'beacon.isTracking && (beacon.sessionKind == .walk || AppLanguage.dataLocale == "ko") && journey == nil',
    );
  });

  it("경유지는 라틴 표기를 기본값 없이 싣는다", () => {
    const struct = BEACON.slice(BEACON.indexOf("struct Waypoint: Equatable {"));
    const body = struct.slice(0, struct.indexOf("\n    }\n"));
    expect(body).toContain("let labelRoman: String?\n");
    expect(body).toContain("TransitWalkLegText.destinationName(label: label, roman: labelRoman, english: transitGuideIsEn)");
    expect(BEACON).toContain("func setWaypoint(dest newDest: BeaconDest, label: String, labelRoman: String?) -> Bool {");
  });

  it("경유지 문장 틀과 경로 결박 라벨은 spokenName만 읽는다", () => {
    for (const key of ["waypointSet", "waypointKept", "waypointRemoved", "waypointDropped", "waypointSkipped"]) {
      const at = BEACON.indexOf(`appLocalized("ios.guide.${key}"`);
      expect(at, key).toBeGreaterThan(-1);
      const call = BEACON.slice(at, BEACON.indexOf(")", at));
      expect(call, key).toContain(".spokenName");
    }
    expect(BEACON).not.toMatch(/routeWaypointLabel = [^\n]*waypoint(AtFetch)?\?\.label\b/);
    expect(BEACON).toContain('"directions.viaArrivedContinue", reached.spokenName,');
    expect(BEACON).toContain("destinationWithDirectionParticle(spokenDestinationName ?? destinationLabel)");
    expect(BEACON).toContain('"directions.viaDestRemaining", spokenDestinationName ?? destinationLabel,');
    expect(SHEET).toContain('appLocalized("ios.guide.titleWaypointChange", $0.spokenName)');
  });

  it("안드로이드도 같은 조건과 같은 이름 판정이다", () => {
    expect(ANDROID).toContain(
      "isTracking && (sessionKind == GuideSessionKind.walk || dataLocale() == DataLocale.ko) && !inJourney()",
    );
    expect(ANDROID).toContain('"directions.viaArrivedContinue", reached.spokenName(transitGuideIsEn(dataLocale()))');
  });
});
