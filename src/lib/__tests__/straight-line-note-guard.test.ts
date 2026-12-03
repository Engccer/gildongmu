import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * E94h(2026-12-03): 도보 안내 중 경유지를 넣었다 지울 때 본 두 증상. iOS 시트·탭은 테스트 레인이 없어 소스 가드로 잠그고,
 * 안드로이드는 같은 조건을 여기와 JVM 테스트(`DirectionsViewModelTest`·`GuideSheetTransitControlsTest`) 둘로 잠근다.
 *
 * ① 「직선거리 기준입니다.」(`beacon.straightLineNote`)는 직선거리로 안내하는 동안에만 참이다(PATTERNS §직선거리는 고를 수 있는
 *   모드가 아니라 이름 없는 내부 강등이다). 경로 조회를 기다리는 동안(`awaitingRoute`: 시작·경유지 넣기·지우기·목적지 바꾸기)은
 *   모드가 `brief`여도 톤·거리 안내가 멈춰 있어 거짓이다. 그 자리엔 기존 문장 「경로를 조회하고 있습니다.」를 둔다(위원장 판정).
 *   화면 줄이라 통지로 다시 싣지 않는다(누르는 순간의 통지가 이미 있다).
 * ② 안내 중에 경유지를 지우면 길찾기 폼에서도 지운다(위원장 판정, 넣을 때와 같은 채널·무통지 재조회). 종전 Q-m11을 바꿨다.
 */
const IOS_SHEET = readFileSync("ios/Gildongmu/Directions/BeaconTrackingSheet.swift", "utf8");
const IOS_APP = readFileSync("ios/Gildongmu/GildongmuApp.swift", "utf8");
const IOS_COORD = readFileSync("ios/Gildongmu/Directions/GuideSessionCoordinator.swift", "utf8");
const IOS_TAB = readFileSync("ios/Gildongmu/Directions/DirectionsTabView.swift", "utf8");
const ANDROID_SHEET = readFileSync(
  "android/app/src/main/kotlin/space/dodoplanet/gildongmu/guide/ui/GuideSheet.kt",
  "utf8",
);

function conditionBefore(src: string, marker: string): string {
  const at = src.indexOf(marker);
  expect(at, marker).toBeGreaterThan(-1);
  return src.slice(src.lastIndexOf("if ", at), at);
}

describe("경로 조회 대기 중 안내 시트의 간략 주석 자리", () => {
  it("iOS: 직선거리 주석은 대기 중에 서지 않고, 대기 중엔 기존 조회 문장이 선다", () => {
    const note = conditionBefore(IOS_SHEET, 'Text(appLocalized("beacon.straightLineNote"))');
    expect(note).toContain("model.mode == .brief");
    expect(note).toContain("!model.exitHoldActive");
    expect(note).toContain("!model.awaitingRoute");
    const fetching = conditionBefore(IOS_SHEET, 'Text(appLocalized("ios.guide.destChangedFetching"))');
    expect(fetching).toContain("model.mode == .brief");
    expect(fetching).toContain("!model.exitHoldActive");
    expect(fetching).toMatch(/, model\.awaitingRoute \{/);
  });

  it("안드로이드: 같은 두 조건", () => {
    const note = conditionBefore(ANDROID_SHEET, 'BodyLine(strings.get("beacon.straightLineNote")');
    expect(note).toContain("ui.mode == GuideMode.brief");
    expect(note).toContain("ui.exitHoldExit == null");
    expect(note).toContain("!ui.awaitingRoute");
    const fetching = conditionBefore(ANDROID_SHEET, 'BodyLine(strings.get("android.guide.destChangedFetching")');
    expect(fetching).toContain("ui.mode == GuideMode.brief");
    expect(fetching).toContain("ui.exitHoldExit == null");
    expect(fetching).toMatch(/&& ui\.awaitingRoute\)/);
  });
});

describe("안내 중 경유지 삭제는 길찾기 폼에서도 지운다(iOS)", () => {
  it("시트의 삭제는 세션에 반영됐을 때만 폼에 보낸다", () => {
    expect(IOS_SHEET).toContain(
      '{ let removed = model.waypoint; if model.removeWaypoint(), let removed { onWaypointRemoved(removed.dest); requestInfoLanding(note: "waypointRemoved") } }',
    );
    expect(IOS_APP).toContain("onWaypointRemoved: { GuideFormSyncStore.shared.postWaypointCleared(at: $0) },");
  });

  it("경유지 채널은 세우기·비우기 한 칸이고 마지막 게시가 이긴다", () => {
    expect(IOS_COORD).toContain("private(set) var pendingWaypoint: GuideWaypointSync?");
    expect(IOS_COORD).toContain("func postWaypoint(_ endpoint: DirectionsEndpoint) { pendingWaypoint = .set(endpoint) }");
    expect(IOS_COORD).toContain("func postWaypointCleared(at dest: BeaconDest) { pendingWaypoint = .cleared(dest) }");
  });

  // 비우기는 지운 경유지의 좌표를 싣고, 폼 경유지가 그 좌표일 때만 지운다(리뷰 반영): 채팅 카드처럼 폼을 거치지 않고 시작한 안내의
  // 삭제가 무관한 폼 경유지나 나중의 프리필 경유지를 지우지 않게.
  it("탭은 같은 좌표의 비우기를 받으면 폼 경유지를 지우고 무통지 재조회한다", () => {
    const at = IOS_TAB.indexOf("private func consumeGuideFormSync() {");
    const body = IOS_TAB.slice(at, IOS_TAB.indexOf("\n    }\n", at));
    expect(body).toContain("case .cleared(let removed)?:");
    expect(body).toContain("if case .place(_, let lat, let lng, _)? = model.via, lat == removed.lat, lng == removed.lng {");
    expect(body).toContain("model.clearVia()");
    expect(body).toContain("model.runQuery(silently: true)");
  });
});
