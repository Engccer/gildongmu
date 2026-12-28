import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * A55 소스 가드: en 도보·자동차 세션의 목적지 전환 통지와 시작 문장이 한글 원명을 싣지 않는다. 이름 판정은 Kit
 * `TransitWalkLegText.destinationName`(공유 fixture `transit-walk-destination-cases.json`)이 잠그고, 여기는 컴파일러가 못
 * 잡는 배선을 잠근다: 통지가 라벨을 직접 넣지 않고 같은 판정(`spokenDestinationName`)을 지나며, 라틴 표기를 운반하는 인자에
 * 기본값이 없다(빠뜨리면 조용히 원명으로 돌아간다).
 */
const DIR = join(__dirname, "../../../ios/Gildongmu/Directions");
const beacon = readFileSync(join(DIR, "BeaconModel.swift"), "utf8");

describe("도보 목적지 이름은 통지 언어로 판정한다(A55)", () => {
  it("목적지 전환 통지는 라벨을 직접 넣지 않고 spokenDestinationName·이름 없는 문구를 지난다", () => {
    expect(beacon).not.toMatch(/appLocalized\("ios\.guide\.destChanged",\s*label\)/);
    expect(beacon).toMatch(/spokenDestinationName\.map \{ appLocalized\("ios\.guide\.destChanged", \$0\) \}/);
    expect(beacon).toContain('appLocalized("ios.guide.destChangedNoName")');
  });

  it("판정은 대중교통과 같은 함수다", () => {
    expect(beacon).toMatch(
      /TransitWalkLegText\.destinationName\(label: destinationLabel, roman: destinationRoman, english: transitGuideIsEn\)/,
    );
  });

  it("시작 문장은 라벨이 아니라 spokenDestinationName을 받는다", () => {
    expect(beacon).not.toMatch(/GuideText\.(start|carStart)\([^)]*destination: destinationLabel\)/);
  });

  it("마지막 구간·최종 접근·간략 전환·진행 상황 문장도 라벨을 직접 싣지 않고, 라틴 표기가 없을 때만 원명으로 물러난다", () => {
    const name = "spokenDestinationName ?? destinationLabel";
    expect(beacon).toContain(`? appLocalized(key, ${name})`);
    expect(beacon).toMatch(/GuideText\.finalApproachEnter\(\s+destination: spokenDestinationName \?\? destinationLabel,/);
    for (const fn of ["periodicWalk", "periodicCar", "progress"]) {
      const call = beacon.slice(beacon.indexOf(`GuideText.${fn}(\n`));
      expect(beacon, fn).toContain(`GuideText.${fn}(\n`);
      expect(call.slice(0, 400), fn).toContain(`destinationLabel: ${name}`);
    }
    // 문장 함수와 문자열 조회에 라벨을 그대로 넘기는 자리가 남지 않는다.
    expect(beacon).not.toMatch(/destination(Label)?: destinationLabel\b/);
    expect(beacon).not.toMatch(/appLocalized\([^()]*[(,] ?destinationLabel\)/);
  });

  it("안내 띠도 같은 판정을 지난다", () => {
    const app = readFileSync(join(DIR, "../GildongmuApp.swift"), "utf8");
    const band = app.slice(app.indexOf("private var summaryText: String"));
    expect(band).toContain("let beaconDest = beacon.spokenDestinationName ?? beacon.destinationLabel");
    expect(band).toContain("?? transit.spokenDestinationName ?? transit.destinationLabel)");
    expect(band).toContain("destChangeLabel: transit.pendingDestChange?.spokenLabel,");
    // 목적지까지 자동차로 가는 구간의 줄도 같은 이름을 쓴다.
    expect(readFileSync(join(DIR, "GuideTrip.swift"), "utf8")).toContain(
      "case .taxiOut: return carSummary(to: plan?.finalDest.spokenLabel, plan?.egress?.taxiOut)",
    );
    const names = readFileSync(join(DIR, "GuideOverviewSheet.swift"), "utf8");
    expect(names).toContain("TransitWalkLegText.destinationName(label: label, roman: roman, english: transitGuideIsEn) ?? label");
    expect(band).not.toMatch(/appLocalized\([^()]*beacon\.destinationLabel/);
  });

  it("길찾기 결과 위의 안내 제목도 같은 판정을 지난다", () => {
    const tab = readFileSync(join(DIR, "DirectionsTabView.swift"), "utf8");
    expect(tab).toContain('joinText(appLocalized("beacon.heading"), spokenPlaceName(label: tracked.label, roman: destinationPlaceRoman))');
  });

  it("라틴 표기 운반 인자에 기본값이 없다", () => {
    expect(beacon).toMatch(/let labelRoman: String\?\n/);
    expect(beacon).toMatch(/func changeDestination\(dest newDest: BeaconDest, label: String, labelRoman: String\?\)/);
  });
});
