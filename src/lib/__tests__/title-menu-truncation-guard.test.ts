import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 앱 타깃에는 Swift 뷰 테스트 레인이 없다. 위쪽 막대 왼쪽 버튼 글자를 화면에서만 잘라 가운데 「길동무」 메뉴
// (설정으로 가는 유일한 길)를 지키는 배선을 잠근다(E94 넷째 웨이브 1, 위원장 판정 2026-12-03).
// 판정 자체(36조합에서 메뉴가 남는가)는 시뮬레이터 측정이 정본이고 → PATTERNS §iOS 위쪽 막대 버튼 이름에는 폭 상한이 있다.
const src = readFileSync(join(__dirname, "../../../ios/Gildongmu/TitleMenu.swift"), "utf8");
const toolbar = src.slice(src.indexOf(".toolbar {"), src.indexOf("/// 나들이 진입점은 한 자리다"));
const leading = toolbar.slice(toolbar.indexOf("placement: .topBarLeading"), toolbar.indexOf("placement: .principal"));

describe("위쪽 막대 왼쪽 버튼 글자 자르기", () => {
  it("한국어는 자르지도 재지도 않는 종전 버튼을 지난다(한국어 화면은 그대로, 계산이 아니라 구조로)", () => {
    const ko = leading.indexOf('if AppLanguage.current == "ko" {');
    const other = leading.indexOf("} else {");
    expect(ko).toBeGreaterThan(0);
    expect(other).toBeGreaterThan(ko);
    const koBranch = leading.slice(ko, other);
    expect(koBranch).toContain("Button(start, action: startOuting)");
    expect(koBranch).not.toMatch(/lineLimit|truncationMode|\.frame\(|GeometryReader|widths|limit/);
    expect(leading.slice(other)).toContain("Text(start)");
  });

  it("다른 언어의 왼쪽 글자는 한 줄로 끝을 자르고 최대 폭은 계산값이다", () => {
    expect(src).toContain("let limit = widths.startLimit()");
    expect(leading).toMatch(/Text\(start\)\s*\.lineLimit\(1\)\s*\.truncationMode\(\.tail\)\s*\.frame\(maxWidth: limit\)/);
  });

  it("접근성 이름을 덮지 않는다(잘려도 VoiceOver는 전체 이름을 읽는다)", () => {
    expect(src).not.toContain(".accessibilityLabel");
  });

  it("막대 버튼 라벨에 onGeometryChange를 붙이지 않는다(버튼 틀 여백이 바뀌어 모양이 달라진다)", () => {
    expect(toolbar).not.toContain("onGeometryChange");
    expect(toolbar).toContain("Button(refresh) { refreshTab() }");
  });

  it("측정용 글자는 막대처럼 xxl에서 글자 키우기를 멈춘다(접근성 크기에서 더 자르지 않는다)", () => {
    expect(src).toContain(".dynamicTypeSize(...DynamicTypeSize.xxLarge)");
  });

  it("왼쪽 위치는 자르지 않은 레이아웃에서 잰 값만, 그 값을 만든 측정 회차와 함께 받는다(도착 순서·시간에 기대지 않는다)", () => {
    expect(leading).toContain("widths.noteStartX(x, round: round, limited: limit != nil)");
    expect(leading).toMatch(/GeometryReader \{[\s\S]*\}\s*\.id\(round\)/);
    expect(src).toMatch(/guard r == round, x > 0 else \{ return \}/);
    expect(src).toMatch(/if !limited \{\s*startX = x\s*\}/);
    expect(src).not.toContain("Task.sleep");
  });

  it("자른 뒤 위치가 받은 값과 맞지 않으면 다시 재되, 막대 폭마다 횟수에 상한이 있다(멈춤 고리 방지)", () => {
    expect(src).toMatch(/\} else if x \+ 7 < startX, corrections < Self\.maxCorrections \{/);
    expect(src).toMatch(/static let maxCorrections = \d+/);
    expect(src).toMatch(/barMaxX = x\s*corrections = 0\s*remeasure\(\)/);
  });
});
