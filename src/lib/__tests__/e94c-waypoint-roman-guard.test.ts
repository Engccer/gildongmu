import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * E94 셋째 웨이브(2026-12-02): 영어 화면에서 경유지 이름이 한글로 남던 세 자리. iOS 화면 계층은 테스트 레인이 없어 소스 가드로 잠근다.
 * - 채팅 카드와 나들이 「말로 묻기」 카드가 넘기는 경유지는 서버 렌더 `via.labelRoman`(route-start-render.test.ts가 잠근다)을
 *   그대로 싣는다. `labelRoman: nil`로 두면 그 경로로 시작한 안내가 영어에서 한글 이름을 낭독한다.
 * - 길찾기 결과의 「Waypoint {label} reached」 줄은 안내 중 `Waypoint.spokenName`과 같은 판정의 이름을 쓴다(`viaBriefingName`).
 */
const CARD = readFileSync("ios/Gildongmu/Chat/RouteStartChatCardView.swift", "utf8");
const OUTING = readFileSync("ios/Gildongmu/Directions/OutingSheet.swift", "utf8");
const TAB = readFileSync("ios/Gildongmu/Directions/DirectionsTabView.swift", "utf8");

describe("E94 경유지 영문 이름(채팅 카드·나들이·결과 행)", () => {
  it("채팅 카드는 경유지 로마자를 안내와 최근 경로에 싣는다", () => {
    expect(CARD).toContain("label: $0.label, labelRoman: $0.labelRoman) }");
    expect(CARD).toContain("RecentEndpoint(label: $0.label, lat: $0.lat, lng: $0.lng, labelRoman: $0.labelRoman)");
    expect(CARD).not.toContain("labelRoman: nil");
  });

  it("나들이 카드도 경유지 로마자를 싣는다", () => {
    expect(OUTING).toContain("label: $0.label, labelRoman: $0.labelRoman) }");
  });

  it("결과 행의 경유지 도착 줄은 영어 판정을 지난 이름을 쓴다", () => {
    expect(TAB).toContain(
      "TransitWalkLegText.destinationName(label: label, roman: roman, english: transitGuideIsEn) ?? label",
    );
    expect(TAB).not.toContain("waypointLabel: model.viaLabel");
    expect(TAB.match(/waypointLabel: model\.viaBriefingName/g)).toHaveLength(2);
  });
});
