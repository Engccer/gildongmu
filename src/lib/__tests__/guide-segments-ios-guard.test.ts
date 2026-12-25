import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * E97 구간 보기·자동 넘김의 iOS 배선 가드(spec `2026-12-26-e97-segment-view-and-auto-advance-design.md` D2~D5·D9).
 * 앱 타깃에는 테스트 타깃이 없어 순서와 게이트를 소스로 잠근다. 판정 자체는 Kit fixture가 잠근다.
 */
const DIR = join(__dirname, "../../../ios/Gildongmu");
const read = (name: string) => readFileSync(join(DIR, name), "utf8");
const GATE = "AppConfig.experimentalGuideSegmentsEnabled";

/** 주석과 문자열을 뺀 선언 본문(첫 `{`부터 짝이 맞는 `}`까지). */
function body(source: string, name: string): string {
  const decl = new RegExp(`(?:var|func)\\s+${name}\\b`).exec(source);
  if (!decl) throw new Error(`Swift 선언 ${name}을 찾지 못했다`);
  const clean = source.replace(/\/\/[^\n]*/g, (m) => " ".repeat(m.length));
  const open = clean.indexOf("{", decl.index);
  let depth = 0;
  for (let i = open; i < clean.length; i++) {
    if (clean[i] === "{") depth++;
    if (clean[i] === "}" && --depth === 0) return clean.slice(open, i + 1);
  }
  throw new Error(`Swift 선언 ${name}의 끝을 찾지 못했다`);
}

const session = () => read("Directions/GuideSessionCoordinator.swift");
const transit = () => read("Directions/TransitGuideModel.swift");
const beacon = () => read("Directions/BeaconModel.swift");

describe("E97 게이트(D9)", () => {
  it("플래그는 빌드 구성이 가른다", () => {
    expect(read("AppConfig.swift")).toMatch(
      /#if EXPERIMENTAL\s*static let experimentalGuideSegmentsEnabled = true\s*#else\s*static let experimentalGuideSegmentsEnabled = false\s*#endif/,
    );
  });

  it("문맥을 세우는 자리는 게이트를 지난 한 함수뿐이다 — 정식 구성에서는 늘 비어 있다", () => {
    const src = session();
    expect(src.match(/GuideTrip\(/g)).toHaveLength(1);
    expect(body(src, "setTrip")).toMatch(new RegExp(`trip = ${GATE.replace(".", "\\.")}\\s*\\?\\s*GuideTrip\\(`));
    // 그 밖의 대입은 비우기뿐이다.
    const assigns = [...src.matchAll(/^\s+trip = (.*)$/gm)].map((m) => m[1].trim());
    expect(assigns.filter((v) => !v.startsWith("nil") && !v.startsWith(GATE))).toEqual([]);
  });

  it("구간 시작·자동 넘김·도보 도착의 입구는 저마다 게이트가 첫 문장이다", () => {
    for (const name of ["startSegment", "transitArrived", "beaconArrived"]) {
      expect(body(session(), name), name).toMatch(new RegExp(`^\\{\\s*guard ${GATE.replace(".", "\\.")}, `));
    }
  });

  it("게이트 안에서는 도착 창이 서지 않는다", () => {
    expect(body(transit(), "arrivalPromptDue")).toMatch(new RegExp(`^\\{\\s*guard !${GATE.replace(".", "\\.")}, `));
  });

  it("게이트 안의 도착 문장은 도착 사실과 확정 도착의 출구뿐이다(D4 1단계)", () => {
    const pieces = body(transit(), "afterArrivalPieces");
    const cut = pieces.indexOf(`if ${GATE} { return out }`);
    expect(cut).toBeGreaterThan(pieces.indexOf("transitExitBoundLine"));
    expect(cut).toBeLessThan(pieces.indexOf('"transitGuide.nextLeg"'));
    const text = body(transit(), "announcementText");
    const arrived = text.slice(text.indexOf("case let .arrived(certain)"), text.indexOf("case let .backOnTrack"));
    expect(arrived).toMatch(
      new RegExp(`^case let \\.arrived\\(certain\\):\\s*if ${GATE.replace(".", "\\.")}, let leg \\{\\s*parts\\.append\\(arrivalTitle\\(leg, certain: certain\\)\\)\\s*\\} else if`),
    );
  });
});

describe("E97 자동 넘김(D4)", () => {
  it("보유를 세우는 도착 알림이 승차 스트림을 끄는 판정보다 앞이다(D5 — 배경에서는 꺼진 뒤 다시 열지 못한다)", () => {
    const dispatch = body(transit(), "dispatch");
    const arrived = dispatch.indexOf("GuideSession.shared.transitArrived()");
    expect(arrived).toBeGreaterThan(-1);
    expect(arrived).toBeLessThan(dispatch.indexOf("updateKeepAlive()"));
    expect(body(session(), "transitArrived")).toContain("LocationService.shared.beginHandoffHold()");
    // 도보·자동차도 같다: 세션이 스트림을 끄기 전에 알린다.
    const stop = body(beacon(), "stop");
    const walk = stop.indexOf("if pendingEndReason == .arrived { GuideSession.shared.beaconArrived() }");
    expect(walk).toBeGreaterThan(-1);
    expect(walk).toBeLessThan(stop.indexOf("LocationService.shared.stopBeaconUpdates()"));
  });

  it("넘기기 직전에 표·다시 길찾기·덮임·세 신호를 모두 Kit 판정에 넘긴다", () => {
    const loop = body(session(), "transitArrived");
    for (const arg of [
      "ticketRouteGen: routeGen", "ticketLeg: leg", "routeGen: self.transit.routeGen",
      "legIndex: self.transit.state?.legIndex", "arrived: self.transit.state?.phase == .arrived",
      "recovering: self.transit.pendingRecovery != nil", "covered: self.advanceCovered",
      "speechQueued: self.transit.speechQueued", "announcementsFinished: GuideSpeechOutput.announcementsFinished",
      "deviceSpeaking: self.transit.deviceSpeaking",
    ]) {
      expect(loop, arg).toContain(arg);
    }
    // 이어질 구간이 없으면 아무것도 세우지 않는다(마지막 도착은 화면에 머문다).
    expect(loop.indexOf("transit.hasNextAfterArrival")).toBeLessThan(loop.indexOf("beginHandoffHold"));
  });

  it("넘기는 주체는 세션 소유자이고 사용자 조작이 아니다", () => {
    const go = body(session(), "advanceNow");
    expect(go).toMatch(/if transit\.startLeg\(leg \+ 1, byUser: false, route: nil\) \{ acceptWalkHandoff\(\) \}/);
    expect(session().match(/byUser: false/g)).toHaveLength(1);
    // 화면이 부르는 시작은 언제나 사용자 조작이다.
    const sheet = read("Directions/TransitTrackingSheet.swift");
    expect(sheet.match(/model\.startLeg\([^)]*\)/g)).toEqual(["model.startLeg(index, byUser: true, route: nil)"]);
  });

  it("구간 시작 입력은 분류를 밝힌 한 자리에서만 들어간다", () => {
    const src = transit();
    expect(src.match(/dispatch\(\.startLeg\(/g)).toHaveLength(1);
    expect(body(src, "completeOrAdvance")).toContain("dispatch(.startLeg(index: index), userAction: byUser)");
    expect(src).toMatch(/func startLeg\(_ index: Int, byUser: Bool, route fresh: TransitGuideRoute\?\) -> Bool/);
  });

  it("넘어가면 유휴 시계를 새로 잰다 — 긴 승차 뒤 짧은 구간으로 넘어가자마자 조회가 멈추지 않게", () => {
    const start = body(transit(), "startLeg");
    expect(start.indexOf("noteUserAction()")).toBeGreaterThan(-1);
    expect(start.indexOf("noteUserAction()")).toBeLessThan(start.indexOf("completeOrAdvance("));
  });

  it("도착 국면을 벗어나는 전이와 세션 종료가 예약을 거둔다", () => {
    expect(body(transit(), "dispatch")).toMatch(
      /if state\.phase == \.arrived, result\.state\.phase != \.arrived \{ GuideSession\.shared\.transitLeftArrival\(\) \}/,
    );
    expect(body(transit(), "stop")).toContain("GuideSession.shared.transitLeftArrival()");
    const left = body(session(), "transitLeftArrival");
    // 넘기는 중이면 보유를 놓지 않는다(다음 세션이 받을 때까지 이어 쥔다).
    expect(left).toMatch(/if !isHandingOff \{ LocationService\.shared\.endHandoffHold\(\) \}/);
  });
});

describe("E97 구간 시작(D3)", () => {
  it("고른 구간으로 갈 때 종료 훅을 먼저 떼고 끝낸다 — 옛 세션의 끝이 대중교통을 잇거나 여정을 끝내지 않게", () => {
    const end = body(session(), "endForSegment");
    expect(end.indexOf("beacon.onSessionEnd = nil")).toBeGreaterThan(-1);
    expect(end.indexOf("beacon.onSessionEnd = nil")).toBeLessThan(end.indexOf("beacon.stop()"));
    expect(end.indexOf("transit.onJourneyStopped = nil")).toBeLessThan(end.indexOf("transit.stop()"));
    expect(end).not.toContain("playStopTone");
  });

  it("복합 경로의 대중교통 단계는 고른 자리로 열고, 그 자리는 한 번만 쓴다", () => {
    const stage = body(session(), "startJourneyStage");
    expect(stage).toMatch(/if let entry = tripEntry \{\s*tripEntry = nil/);
    expect(body(session(), "finishJourney")).toContain("tripEntry = nil");
  });

  it("바깥 시작은 문맥을 비우고, 말미 도보 인계만 이어 쓴다", () => {
    expect(body(session(), "startBeacon")).toContain("if !continuingTrip { trip = nil }");
    expect(body(session(), "startOuting")).toContain("trip = nil");
    expect(body(session(), "acceptWalkHandoff")).toMatch(/self\.continuingTrip = true\s*self\.startBeacon\(/);
    expect(body(session(), "acceptCarWalkHandoff")).not.toContain("continuingTrip");
    expect(body(beacon(), "changeDestination")).toContain("GuideSession.shared.tripDestinationChanged()");
  });

  it("세션의 경로가 바뀌면 문맥도 바뀐다(노선 재선택·경로 교체·다시 길찾기의 두 갈래)", () => {
    expect(body(transit(), "replaceCurrentLeg")).toContain("GuideSession.shared.tripLegReplaced(leg, at: state.legIndex)");
    expect(body(transit(), "changeRoute")).toContain("GuideSession.shared.tripRouteReplaced(");
    const recovery = body(transit(), "commitRecovery");
    expect(recovery.indexOf("GuideSession.shared.tripRouteReplaced(")).toBeGreaterThan(-1);
    expect(recovery.indexOf("GuideSession.shared.tripRouteReplaced(")).toBeLessThan(
      recovery.indexOf("GuideSession.shared.transitTransferWalk("),
    );
  });

  it("넘기는 사이 화면이 없어져도 접힘을 풀지 않는다(D6)", () => {
    expect(read("GildongmuApp.swift")).toContain(".onChange(of: guideSession.hasScreen || guideSession.isHandingOff)");
  });
});

/** 조각들이 모두 있고 적은 순서로 나온다. */
function inOrder(source: string, parts: string[]): void {
  let from = 0;
  for (const part of parts) {
    const at = source.indexOf(part, from);
    expect(at, part).toBeGreaterThan(-1);
    from = at + part.length;
  }
}

describe("E97 화면(D6)", () => {
  const views = () => read("Directions/GuideSegmentViews.swift");
  const transitSheet = () => read("Directions/TransitTrackingSheet.swift");
  const beaconSheet = () => read("Directions/BeaconTrackingSheet.swift");
  const journeySheet = () => read("Directions/JourneySheet.swift");
  const struct = (source: string, name: string) => {
    const start = source.indexOf(`struct ${name}`);
    expect(start, name).toBeGreaterThan(-1);
    return source.slice(start, source.indexOf("\n}\n", start));
  };

  it("넘겨 본 화면의 순서는 세 시트가 같다: 구간 줄 → 시작 → 정차역·하차 줄 → 다음 → 이전", () => {
    inOrder(struct(views(), "GuideViewedSegment: View"), [
      'Button(appLocalized("transitGuide.startThisLeg"), action: onStart)', "TransitViaStopsRows(", "TransitAlightPrepRow(",
    ]);
    inOrder(struct(views(), "GuideSegmentButtons: View"), ['"transitGuide.viewNextLeg"', '"transitGuide.viewPrevLeg"']);
    inOrder(body(transitSheet(), "viewedRows"), ["landingTarget(Text(viewedLineText), .legLine)", "GuideViewedSegment(", "segmentButtons("]);
    inOrder(body(beaconSheet(), "viewedRows"), [".segmentLine)", "GuideViewedSegment("]);
    inOrder(body(journeySheet(), "body"), ["Text(segmentLine ?? journeyStatusText(session))", "GuideViewedSegment(", "GuideSegmentButtons("]);
  });

  it("없앤 버튼은 문맥이 없을 때(정식 구성)만 선다", () => {
    const pinned = beaconSheet().slice(beaconSheet().indexOf(".safeAreaInset(edge: .bottom)"));
    inOrder(pinned, ["if GuideSession.shared.trip != nil {", "GuideSegmentButtons(", "} else {", "model.declarePrewalkArrival()", "if let journeyButton {", "GuideStopButton("]);
    expect(body(read("GildongmuApp.swift"), "journeyStageButton")).toMatch(/^\{\s*guard guideSession\.trip == nil else \{ return nil \}/);
    expect(body(transitSheet(), "currentLegViewControls")).toMatch(
      /^\{\s*if GuideSession\.shared\.trip != nil \{\s*segmentButtons\(proxy: proxy\)\s*\} else \{\s*if phase == \.arrived/,
    );
    const failed = body(journeySheet(), "failedControls");
    inOrder(failed, ["if session.trip == nil {", '"ios.journey.taxiDropped"', '"ios.journey.taxiBoarded"']);
  });

  it("보기는 화면만 바꾸고, 시작은 세션의 한 입구를 부른다", () => {
    for (const [name, source] of [["show", transitSheet()], ["view", beaconSheet()], ["view", journeySheet()]] as const) {
      expect(body(source, name), name).not.toMatch(/startSegment|startLeg|dispatch|announce/);
    }
    for (const source of [transitSheet(), beaconSheet(), journeySheet()]) {
      expect(source.match(/\b(?:GuideSession\.shared|session)\.startSegment\(/g)).toHaveLength(1);
    }
  });

  it("도보·자동차 시트는 넘겨 보는 동안 정보 행을 내리고, 착지는 구간 줄로 간다", () => {
    const src = beaconSheet();
    expect(body(src, "rowExists")).toMatch(/^\{\s*if segmentView\.viewed != nil, row\.isInfoRow \|\| row == \.exitRelease \{ return false \}/);
    expect(body(src, "bandExists")).toContain("case .next: segmentView.viewed == nil && ");
    expect(body(src, "landFirstInfoRow")).toContain("segmentView.viewed == nil ? firstInfoRow : .segmentLine");
    expect(body(src, "view")).toMatch(/requestInfoLanding\([\s\S]*landFocus\(\.segmentLine/);
    // 다른 창이 떠 있으면 착지하지 않는다 — 넘겨 본 구간의 역 상세와 전화 알림도 창이다.
    expect(body(src, "subSheetPresented")).toContain("segmentView.modalUp");
  });

  it("안내 구간이 바뀌면 안내 중인 구간으로 돌아온다", () => {
    for (const source of [beaconSheet(), journeySheet()]) {
      expect(source).toMatch(/\.onChange\(of: (?:GuideSession\.shared|session)\.guidedIndex\) \{ segmentView = GuideSegmentViewState\(\) \}/);
    }
    // 대중교통은 종전 키(구간·경로·도착·복구)에 자동 넘김의 도착을 더한다.
    expect(transitSheet()).toContain("arrival: model.arrivalPromptDue || (GuideSession.shared.trip != nil && model.state?.phase == .arrived)");
  });

  it("자동으로 넘어갈 때는 커서가 사라지는 줄에 있었을 때만 상태 문장으로 옮긴다", () => {
    const src = transitSheet();
    const reset = body(src, "resetView");
    inOrder(reset, ["segmentRowLost = legChanged && (focusedSegmentRow != nil || focusedControl == .legLine)", "viewed = nil"]);
    const phase = src.slice(src.indexOf(".onChange(of: PhaseTransitionKey("));
    inOrder(phase, ["let lostRow = segmentRowLost", "segmentRowLost = false", "phaseTransitionLanding(", "lostFocus || lostRow"]);
    // 읽기만 한다 — 대입하면 상태 문장 착지와 다툰다.
    expect(src).not.toMatch(/focusedSegmentRow = /);
  });

  it("구간 줄 문장은 문맥 한 곳이 만든다 — 뷰와 착지 폴백이 같은 식을 읽는다", () => {
    const trip = read("Directions/GuideTrip.swift");
    inOrder(body(trip, "lineText"), ['"transitGuide.overviewOrdinal"', '"transitGuide.stationCountAbout"']);
    for (const key of ["transitGuide.segmentWalk", "transitGuide.segmentCar", "route.transit.legWalkToNoDistance", "route.transit.legWalkToDestNoDistance"]) {
      expect(trip.match(new RegExp(`"${key.replaceAll(".", "\\.")}"`, "g")), key).not.toBeNull();
    }
    expect(body(session(), "segmentLine")).toContain("trip.lineText(index, guided: guidedIndex)");
  });
});
