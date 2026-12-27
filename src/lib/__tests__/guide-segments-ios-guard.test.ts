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
    // 푸는 쪽은 뒤다: 다시 승차 중이면 승차 스트림이 이어받은 다음에 놓는다.
    expect(dispatch.indexOf("GuideSession.shared.transitLeftArrival()")).toBeGreaterThan(dispatch.indexOf("updateKeepAlive()"));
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
    expect(loop.indexOf("segmentStep(viewed: nil).next != nil")).toBeLessThan(loop.indexOf("beginHandoffHold"));
  });

  it("새 목적지의 경로 후보를 고르는 동안에는 넘기지 않는다 — 넘어가면 후보가 사라지고 옛 목적지로 걷기 시작한다", () => {
    const covered = body(session(), "advanceCovered");
    // 화면을 껐거나 안내를 접었으면 창도 후보도 기다리지 않는다.
    expect(covered).toMatch(/^\{\s*guard GuideSpeechOutput\.isForeground else \{ return false \}/);
    expect(covered).toContain(
      "presentedScreen == .transit && (!transit.arrivalPromptHostReady || transit.pendingDestChange != nil)",
    );
    // 기다림이 풀리는 길: 후보 줄의 취소 버튼은 조회 중·없음·실패에도 있다(분기 밖).
    const section = body(read("Directions/TransitTrackingSheet.swift"), "destChangeSection");
    expect(section.indexOf("model.cancelDestinationChange()")).toBeGreaterThan(section.lastIndexOf("case .loaded"));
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

describe("E97 넘기는 사이의 소리", () => {
  it("앞 세션의 오디오 원복은 넘기는 중이면 기다린다 — 배경에서는 낮춘 뒤 다시 올리지 못해 다음 구간이 통째로 무음이 된다", () => {
    for (const source of [beacon(), transit()]) {
      const calls = source.match(/tones\.endSession\([\s\S]*?\}\)\n/g) ?? [];
      expect(calls).toHaveLength(1);
      expect(calls[0]).toContain("GuideSession.shared.isHandingOff");
    }
  });

  it("넘기는 중 표식은 앞 세션을 끝내기 전에 선다", () => {
    const stop = beacon().slice(beacon().indexOf("func stop(playStopTone"));
    expect(stop.indexOf("GuideSession.shared.beaconArrived()")).toBeGreaterThan(-1);
    expect(stop.indexOf("GuideSession.shared.beaconArrived()")).toBeLessThan(stop.indexOf("tones.endSession("));
    const go = session().slice(session().indexOf("private func advanceNow("));
    expect(go.indexOf("beginHandoff()")).toBeGreaterThan(-1);
    expect(go.indexOf("beginHandoff()")).toBeLessThan(go.indexOf("transit.startLeg("));
  });
});

describe("E97 도보·자동차로 도착했을 때의 문장 순서", () => {
  it("앞 구간의 도착 문장이 끝난 뒤 다음 구간을 연다 — 도착음 뒤로 미뤄진 문장이 새 구간의 첫 문장을 끊지 않게", () => {
    const end = session().slice(session().indexOf("private func endPrewalk("));
    inOrder(end, ["case .arrived:", "await self.awaitArrivalSpeech()", "guard !Task.isCancelled", "self.transit.startAfterPrewalk("]);
    inOrder(body(session(), "prepareJourneyStage"), ["await self.awaitArrivalSpeech()", "self.advanceJourney(.prepared(ready)"]);
  });

  it("기다림은 넘기는 중에만 걸리고, 미룬 문장·통지 장부·기기 음성을 모두 본다", () => {
    const wait = body(session(), "awaitArrivalSpeech");
    inOrder(wait, ["guard isHandingOff else { return }", "awaitsArrivalSpeech = true", "beacon.speechSettled", "Self.walkSpeechWaitLimitMs"]);
    expect(beacon()).toContain(
      "var speechSettled: Bool { announcementsSettled && !GuideSpeechOutput.speechBusy(deviceSpeech) }",
    );
  });

  it("기다리는 동안은 예약 없음으로 읽지 않는다 — 1.5초 만에 위치와 소리의 보유가 풀리지 않게", () => {
    const idle = session().slice(session().indexOf("private var handoffIdle: Bool {"));
    expect(idle.slice(0, 200)).toContain("guard !isActive, !awaitsArrivalSpeech else { return false }");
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

  it("구간 줄과 시작은 본문에, 이전과 다음은 안내 종료 바로 위 고정 행에 한 번만 둔다", () => {
    inOrder(struct(views(), "GuideViewedSegment: View"), [
      'Button(appLocalized("transitGuide.startThisLeg"), action: onStart)', "TransitViaStopsRows(", "TransitAlightPrepRow(",
    ]);
    const buttons = struct(views(), "GuideSegmentButtons: View");
    inOrder(buttons, ["targets.previous != nil || targets.next != nil", "HStack(",
      '"transitGuide.viewPrevLeg"), row: .previous, target: targets.previous',
      '"transitGuide.viewNextLeg"), row: .next, target: targets.next']);
    expect(buttons).toContain("control.hidden().accessibilityHidden(true)");
    inOrder(body(transitSheet(), "viewedRows"), ["landingTarget(Text(viewedLineText), .legLine)", "GuideViewedSegment("]);
    inOrder(body(beaconSheet(), "viewedRows"), [".segmentLine)", "GuideViewedSegment("]);
    inOrder(body(journeySheet(), "body"), ["Text(segmentLine ?? journeyStatusText(session))", "GuideViewedSegment(", "if failedStage != nil, session.trip != nil", "GuideSegmentButtons("]);
    for (const [source, buttons] of [[beaconSheet(), "GuideSegmentButtons("], [transitSheet(), "segmentButtons(proxy: proxy)"], [journeySheet(), "GuideSegmentButtons("]]) {
      inOrder(source, [".safeAreaInset(edge: .bottom)", buttons, "GuideStopButton(tall:"]);
      expect(source.split(buttons)).toHaveLength(2);
    }
  });

  it("수동 전환만 방향별 단음과 선택 진동 한 번을 낸다. 안내 세션과 재생 중인 톤은 건드리지 않는다", () => {
    const buttons = struct(views(), "GuideSegmentButtons: View");
    inOrder(buttons, ["let control = Button {", "guard let target, target ==", "onView(target)", "BeaconTonePlayer.segmentFeedback(forward: row == .next)"]);
    const tones = read("Directions/BeaconTonePlayer.swift");
    const feedback = body(tones, "segmentFeedback");
    inOrder(feedback, ["outputSuppressed", "segmentHaptic.selectionChanged()",
      'forward ? "guide-segment-next" : "guide-segment-previous"', "AVAudioPlayer(contentsOf: url)", "segmentPlayer = player", "player.play()"]);
    expect(feedback.match(/selectionChanged\(\)/g)).toHaveLength(1);
    expect(feedback).not.toMatch(/dispatch\(|\.stop\(|toneEndsAt|AVAudioSession/);
    expect([views(), transitSheet(), beaconSheet(), journeySheet(), session()].join("").match(/\.segmentFeedback\(/g)).toHaveLength(1);
  });

  it("없앤 버튼은 문맥이 없을 때(정식 구성)만 선다", () => {
    const pinned = beaconSheet().slice(beaconSheet().indexOf(".safeAreaInset(edge: .bottom)"));
    inOrder(pinned, ["if GuideSession.shared.trip != nil {", "GuideSegmentButtons(", "} else {", "model.declarePrewalkArrival()", "if let journeyButton {", "GuideStopButton("]);
    expect(body(read("GildongmuApp.swift"), "journeyStageButton")).toMatch(/^\{\s*guard guideSession\.trip == nil else \{ return nil \}/);
    expect(body(transitSheet(), "currentLegViewControls")).toMatch(
      /^\{\s*if GuideSession\.shared\.trip == nil \{\s*if phase == \.arrived/,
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
    inOrder(reset, [
      "segmentRowLost = legChanged && !guidedButtonStays && (focusedSegmentRow != nil || focusedControl == .legLine)",
      "viewed = nil",
    ]);
    // 다른 구간을 보던 중이라도 남는 버튼에서 커서를 빼앗지 않는다.
    const stays = body(src, "guidedButtonStays");
    expect(stays).not.toContain("guard viewed");
    inOrder(stays, [
      "case .previous: GuideSession.shared.segmentStep(viewed: nil).previous != nil",
      "case .next: GuideSession.shared.segmentStep(viewed: nil).next != nil",
      "default: false",
    ]);
    const phase = src.slice(src.indexOf(".onChange(of: PhaseTransitionKey("));
    inOrder(phase, ["let lostRow = segmentRowLost", "segmentRowLost = false", "phaseTransitionLanding(", "lostFocus || lostRow"]);
    // 읽기만 한다 — 대입하면 상태 문장 착지와 다툰다.
    expect(src).not.toMatch(/focusedSegmentRow = /);
  });

  it("구간 줄 문장은 문맥 한 곳이 만든다 — 뷰와 착지 폴백이 같은 식을 읽는다", () => {
    const trip = read("Directions/GuideTrip.swift");
    const line = body(trip, "lineText");
    inOrder(line, ["index < guided", 'appLocalized("transitGuide.segmentReview"', 'appLocalized("transitGuide.segmentPreview"', '"transitGuide.segmentStationCount"']);
    expect(line).not.toMatch(/stationCountAbout|overviewLegUpcoming|overviewLegDone/);
    for (const key of ["transitGuide.segmentWalk", "transitGuide.segmentCar", "route.transit.legWalkToNoDistance", "route.transit.legWalkToDestNoDistance"]) {
      expect(trip.match(new RegExp(`"${key.replaceAll(".", "\\.")}"`, "g")), key).not.toBeNull();
    }
    expect(body(session(), "segmentLine")).toContain("trip.lineText(index, guided: guidedIndex)");
  });
});

describe("E97 다시 길찾기(D7)", () => {
  const between = (src: string, from: string, to: string) => {
    const at = src.indexOf(from);
    if (at < 0) throw new Error(`${from}을 찾지 못했다`);
    return src.slice(at, src.indexOf(to, at));
  };

  it("넓힌 판정은 문맥이 있을 때만 쓰고, 「탔다」는 문맥이 기억한 구간으로 가른다", () => {
    const offered = body(transit(), "recoveryOffered");
    inOrder(offered, [
      "if let trip = GuideSession.shared.trip",
      "guideRecoveryOffered(",
      "hasRidden: trip.lastRide != nil",
      "transitRecoveryOffered(",
    ]);
  });

  it("출발점은 대기·승차 확인이면 마지막으로 탄 구간, 아니면 지금 구간이다 — 역 목록과 고른 순번도 같은 구간을 읽는다", () => {
    const leg = body(transit(), "recoveryLeg");
    inOrder(leg, ["guideRecoveryUsesLastRide(", "return trip.lastRide", "return currentLeg"]);
    expect(body(transit(), "startRecovery")).toMatch(/^\{\s*guard let leg = recoveryLeg, recoveryOffered else \{ return \}/);
    const picked = between(transit(), "func recoverFrom(stationAt index: Int)", "\n    }");
    expect(picked).toContain("recoveryLeg");
    expect(picked).not.toContain("currentLeg");
    expect(body(read("Directions/TransitTrackingSheet.swift"), "recoveryControls")).toMatch(
      /if let leg = model\.recoveryLeg \{\s*stationPicker\(/,
    );
  });

  it("지금 구간이 버스여도 다시 길찾기는 역을 묻는다", () => {
    expect(body(read("Directions/TransitTrackingSheet.swift"), "reboardAsksStop")).toContain("model.pendingRecovery == nil");
  });

  it("역 질문은 하나만 뜬다 — 다시 길찾기가 「이미 탔어요」의 질문을 거둔다", () => {
    expect(body(transit(), "startRecovery")).toMatch(/if aboardStep == \.pickStation \{ aboardStep = nil \}/);
  });

  it("누른 순간 걸어 둔 자동 넘김을 거둔다 — 곧장 실패해도 결과 줄이 구간 이동에 지워지지 않게", () => {
    expect(body(transit(), "startRecovery")).toContain("GuideSession.shared.transitLeftArrival()");
  });

  it("결과 줄 없이 거두면 도착 화면의 자동 넘김을 다시 건다 — 결과 줄이 선 종료는 걸지 않는다", () => {
    const resume = body(transit(), "resumeAfterRecovery");
    expect(resume).toMatch(/if state\?\.phase == \.arrived \{ GuideSession\.shared\.transitArrived\(\) \}/);
    expect(body(transit(), "cancelRecovery")).toContain("resumeAfterRecovery()");
    expect(body(transit(), "scheduleRecoveryPickTimeout")).toMatch(
      /recoveryWithdrawnSeq \+= 1\s*if self\.state\?\.phase == \.arrived, GuideSession\.shared\.transitArrived\(\) \{ return \}/,
    );
    for (const name of ["prepareDestinationChange", "prepareAltRoutes"]) {
      expect(body(transit(), name)).toContain("if invalidateRecovery() { resumeAfterRecovery() }");
    }
    expect(body(transit(), "finishRecovery")).not.toMatch(/resumeAfterRecovery|transitArrived/);
  });

  it("하차 역을 지정한 복합 경로만 먼저 어디까지인지 묻고, 고르면 출발점으로 간다", () => {
    const start = body(transit(), "startRecovery");
    inOrder(start, ["goal ?? (asksRecoveryGoal ? nil : .transitEnd)", "phase: .pickGoal", "transitRecoveryOrigin(leg)"]);
    expect(start.match(/scheduleRecoveryPickTimeout\(token: recoveryToken\)/g)).toHaveLength(2);
    expect(body(transit(), "asksRecoveryGoal")).toContain("GuideSession.shared.trip?.alightDesignated == true");
    expect(body(transit(), "recoverTo")).toMatch(
      /guard pendingRecovery\?\.phase == \.pickGoal else \{ return \}\s*pendingRecovery = nil\s*startRecovery\(announcesLoading: false, goal: goal\)/,
    );
  });

  it("최종 목적지까지면 새 경로를 받은 뒤 복합 경로를 풀고, 경로 교체와 도보 인계보다 앞선다", () => {
    const commit = body(transit(), "commitRecovery");
    inOrder(commit, [
      "buildTransitGuideRoute(route)",
      "if pending.goal == .finalDest { GuideSession.shared.leaveJourney() }",
      "GuideSession.shared.tripRouteReplaced(",
      "GuideSession.shared.transitTransferWalk(",
      "changeRoute(transitRoute: route",
    ]);
    // 목적지는 고른 값에서만 온다 — 세션의 목적지(하차 역)를 그대로 쓰면 「목적지까지」를 골라도 역까지만 간다.
    expect(commit).not.toMatch(/destinationLabel: destinationLabel|dest: dest\b/);
    expect(body(transit(), "runRecovery")).toContain("fetchTransitCandidates(origin: start, dest: end.dest)");
    inOrder(body(session(), "leaveJourney"), ["finishJourney(stopSessions: false)", "trip?.leaveJourney()"]);
  });

  it("「목적지까지 걸어가기」는 고른 목적지로 걷고, 하차역까지 찾던 복합 경로에는 서지 않는다", () => {
    expect(body(transit(), "recoveryWalkOffered")).toContain("!(asksRecoveryGoal && recoveryGoal == .transitEnd)");
    const accept = body(session(), "acceptWalkHandoff");
    inOrder(accept, ["transit.walkHandoffEnd", "transit.recoveryWalksToFinalDest", "leaveJourney()", "transit.stop()"]);
  });

  it("목적지 질문은 헤딩 하나와 고르는 버튼 둘, 취소다", () => {
    const picker = body(read("Directions/TransitTrackingSheet.swift"), "recoveryGoalPicker");
    inOrder(picker, [
      '"transitGuide.recoveryAskGoal"',
      ".recoveryGoal)",
      "trip.transitEnd",
      "model.recoverTo(.transitEnd)",
      "trip.finalDest",
      "model.recoverTo(.finalDest)",
      '"transitGuide.recoveryCancel"',
      "model.cancelRecovery()",
    ]);
  });
});

describe("E97 걸어서 닿은 도착", () => {
  it("도보 경로가 목적지 바로 앞에서 끝나도 뒤에 구간이 있으면 간략 안내로 빠지지 않고 15m 도착 판정으로 들어간다", () => {
    const begin = body(read("Directions/BeaconModel.swift"), "beginFinalApproach");
    inOrder(begin, [
      "tuning.entersFinalApproachWithoutGeometry",
      "|| GuideSession.shared.segmentStep(viewed: nil).next != nil",
      "briefHandoff reason=",
      "finalApproachGeometry = usableGeometry",
      "inFinalApproach = true",
    ]);
  });

  it("경로를 받지 못해 간략 안내로 선 도보도 뒤에 구간이 있으면 근처 창이 이어진 뒤 최종 접근에 든다", () => {
    const model = read("Directions/BeaconModel.swift");
    const brief = model.slice(model.indexOf("let window = briefArrivalWindowStep("), model.indexOf("private func handleDetail("));
    inOrder(brief, [
      "now - enteredAt >= offRouteArrivalHoldSeconds",
      "tuning.offRouteArrivalEntry",
      "offRouteArrivalQualifies(distance: straightDistance, accuracy: fix.accuracy)",
      "GuideSession.shared.segmentStep(viewed: nil).next != nil",
      "beginFinalApproach(entry: .offRoute)",
      "return",
      "beaconGateStep(",
    ]);
  });
});
