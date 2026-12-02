import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 앱 타깃에는 Swift 뷰 테스트 레인이 없다. 안내 시트 제목 줄의 목적지가 앱의 다른 자리와 같은 병기
// (E28 `bilingual` → 시각 `Roman (한글)`, 낭독은 괄호 앞까지)를 지나는 배선을 잠근다(E94 넷째 웨이브 3:
// 영어 화면 제목이 「Walking guidance, 서울특별시청」이었다). 병기 판정 자체는 Kit 공유 fixture가 검증한다.
const read = (p: string) => readFileSync(join(__dirname, "../../..", p), "utf8");
const DIR = "ios/Gildongmu/Directions/";

describe("안내 시트 제목 줄의 목적지 병기", () => {
  it("제목 행은 병기 이름을 받아 시각은 display, 낭독은 primary로 한 객체에 그린다", () => {
    const row = read(DIR + "GuideTitleActionsRow.swift");
    expect(row).toContain("let label: BilingualName");
    expect(row).toMatch(
      /bilingualLine\(visible: joinText\(heading, label\.display\), accessible: joinText\(heading, label\.primary\)\)\s*\.accessibilityAddTraits\(\.isHeader\)/,
    );
  });

  it("도보·자동차와 대중교통 시트가 라틴 표기를 함께 넘긴다", () => {
    for (const file of ["BeaconTrackingSheet.swift", "TransitTrackingSheet.swift"]) {
      expect(read(DIR + file), file).toContain("label: bilingual(model.destinationLabel, roman: model.destinationRoman),");
    }
  });

  it("도보 도착 헤딩도 같은 병기다", () => {
    const sheet = read(DIR + "BeaconTrackingSheet.swift");
    expect(sheet).not.toContain("Text(joinText(endHeading, model.destinationLabel))");
    expect(sheet).toContain("bilingualLine(visible: joinText(endHeading, name.display), accessible: joinText(endHeading, name.primary))");
  });
});
