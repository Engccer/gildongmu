import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * A97·A98(2026-12-27 실험판 실측) iOS 배선 가드. 앱 타깃엔 뷰 테스트 레인이 없어 소스로 잠근다.
 *
 * A97: 안내 시트에는 `NavigationStack`이 없어 「주변 확인」의 장소 링크가 비활성으로 그려졌다. 시트의 장소 행은 버튼이고
 *      상세는 중첩 시트로 연다. 스택 안의 화면(둘러보기·「지금 여기는 어디?」)은 종전 링크 그대로다.
 * A98: 다음 안내로 넘기는 도착은 종료 화면이 없어 문장이 길찾기 탭 선두에 남았다. 값은 전경 복귀 상환의 재료라 지우지
 *      않고 표시만 가른다.
 */

const APP = join(__dirname, "../../..", "ios/Gildongmu");
const read = (file: string) => readFileSync(join(APP, file), "utf8");

function swiftFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return swiftFiles(full);
    return name.endsWith(".swift") ? [full] : [];
  });
}

/** `open` 자리의 괄호부터 짝이 맞는 괄호까지. */
function balanced(src: string, open: number): string {
  const [o, c] = src[open] === "(" ? ["(", ")"] : ["{", "}"];
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === o) depth += 1;
    else if (src[i] === c && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error("짝이 맞지 않는 괄호");
}

/** 선언 뒤 첫 중괄호 본문. 선언이 하나가 아니면 실패한다(빈 통과 금지). */
function body(src: string, declaration: string): string {
  expect(src.split(declaration).length - 1, declaration).toBe(1);
  return balanced(src, src.indexOf("{", src.indexOf(declaration) + declaration.length));
}

const SCENE = read("Nearby/SurroundingsSceneSection.swift");
const TRANSIT = read("Directions/TransitTrackingSheet.swift");
const BEACON_SHEET = read("Directions/BeaconTrackingSheet.swift");
const MODEL = read("Directions/BeaconModel.swift");
const TAB = read("Directions/DirectionsTabView.swift");

describe("A97 안내 시트 「주변 확인」 장소 행", () => {
  it("버튼형 섹션의 호출부는 모두 장소를 여는 방법을 넘긴다", () => {
    const calls: Record<string, string> = {};
    for (const file of swiftFiles(APP)) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/\bSurroundingsSceneSection\(/g)) {
        calls[relative(APP, file)] = balanced(src, m.index + m[0].length - 1);
      }
    }
    expect(Object.keys(calls).sort()).toEqual([
      "Directions/BeaconTrackingSheet.swift",
      "Directions/TransitTrackingSheet.swift",
    ]);
    for (const [file, call] of Object.entries(calls)) expect(call, file).toContain("onOpenPlace:");
  });

  it("여는 방법에는 기본값이 없고 장소 행까지 전달된다", () => {
    const section = body(SCENE, "struct SurroundingsSceneSection: View");
    expect(section).toContain("let onOpenPlace: (Place) -> Void\n");
    expect(section).toContain("onOpenPlace: @escaping (Place) -> Void)");
    expect(section).toContain("focusedID: $focusedID, onOpenPlace: onOpenPlace)");
  });

  it("여는 방법이 있으면 버튼, 없으면 종전 링크이고 착지 대상은 둘 다 붙는다", () => {
    const groups = body(SCENE, "struct SurroundingsSceneGroupsView: View");
    expect(groups).toContain("if let onOpenPlace {");
    const branch = body(groups, "if let onOpenPlace");
    expect(branch).toContain("Button { onOpenPlace(sceneItemToPlace(item)) } label: { SceneText.itemRow(item) }");
    expect(branch).not.toContain("NavigationLink");
    const rowID = "sceneItemRowID(bucket: group.bucket, index: index)";
    expect(branch).toContain(`.id(${rowID})`);
    expect(branch).toMatch(/\.accessibilityFocused\(\s*focusedID,\s*equals: sceneItemRowID\(/);
    expect(groups).toContain("let link = NavigationLink {");
    expect(groups).toMatch(/\} else if let rowActionsAskAbout \{[\s\S]*?\} else \{\s*link\s*\}/);
  });

  it("스택 안의 두 화면은 버튼으로 바꾸지 않는다", () => {
    expect(body(SCENE, "struct SurroundingsSceneAutoSection: View")).not.toContain("onOpenPlace");
    expect(read("Directions/GuideOverviewSheet.swift")).not.toContain("onOpenPlace");
  });

  it("대중교통 시트는 기존 장소 상세 시트로 열고 지난 역의 노선 힌트를 비운다", () => {
    expect(TRANSIT).toContain("onOpenPlace: openSurroundingPlace)");
    const open = body(TRANSIT, "private func openSurroundingPlace(_ place: Place)");
    expect(open).toMatch(/model\.touchUserAction\(\)\s*detailLineHint = nil\s*detailPlace = place/);
    expect(TRANSIT).toContain(".sheet(item: $detailPlace");
    expect(TRANSIT).toMatch(/detailPlace != nil \|\| changeDestPresented/);
  });

  it("도보·자동차 도착 화면도 중첩 시트로 열고 떠 있는 동안 뒤 화면에 착지하지 않는다", () => {
    expect(BEACON_SHEET).toContain("onOpenPlace: { surroundingPlace = $0 })");
    const sheet = body(BEACON_SHEET, ".sheet(item: $surroundingPlace, onDismiss: landAfterSubSheet)");
    expect(sheet).toContain("PlaceDetailSheet(place: place, showsDirectionsEntry: false)");
    expect(body(BEACON_SHEET, "private var subSheetPresented: Bool")).toContain("surroundingPlace != nil");
  });
});

describe("A98 다음 안내로 넘긴 도착 문장", () => {
  it("길찾기 탭은 표시용 문장만 읽는다", () => {
    expect(TAB).not.toMatch(/beacon\.statusText\b/);
    expect(TAB).toContain("&& !beacon.idleStatusText.isEmpty)");
    expect(TAB).toContain("if !beacon.isTracking, !beacon.idleStatusText.isEmpty {");
    expect(TAB).toContain("distanceText(beacon.idleStatusText)");
  });

  it("넘긴 도착만 가리고, 상태 문장이 바뀌면 표식이 풀린다", () => {
    expect(MODEL).toContain('var idleStatusText: String { statusIsHandoffArrival ? "" : statusText }');
    expect(body(MODEL, 'private(set) var statusText = ""')).toContain("statusIsHandoffArrival = false");
  });

  it("도착으로 끝내는 자리는 셋이고 모두 문장을 넣은 뒤 표식을 세운다", () => {
    // 자리가 늘면 그 도착도 종료 화면이 있는지 판정해야 한다.
    expect(MODEL.split("pendingEndReason = .arrived\n").length - 1).toBe(3);
    const declared = body(MODEL, "func declarePrewalkArrival()");
    expect(declared).toMatch(/stop\(\)\s*statusText = text\s*statusIsHandoffArrival = true/);
    // 단독 도보·자동차 도착은 종료 화면이 있어 문장을 그대로 보인다.
    const conditional = /statusText = text\s*statusIsHandoffArrival = prewalk != nil \|\| chained != nil\n/g;
    expect(MODEL.match(conditional)).toHaveLength(2);
    expect(MODEL.match(/statusIsHandoffArrival = (?!false)/g)).toHaveLength(3);
  });

  it("시작 실패는 표식을 세우지 않고, 전경 복귀 상환은 원문을 읽는다", () => {
    const fail = MODEL.slice(MODEL.indexOf("private func fail("), MODEL.indexOf("func stop(playStopTone"));
    expect(fail).toContain("statusText = ");
    expect(fail).not.toContain("statusIsHandoffArrival");
    const resume = body(MODEL, "func handleScenePhaseChange(to phase: ScenePhase)");
    expect(resume).toContain("statusText");
    expect(resume).not.toMatch(/idleStatusText|statusIsHandoffArrival/);
  });
});
