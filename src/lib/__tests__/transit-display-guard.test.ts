import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TRANSIT_TEXT_KEYS } from "../transit-guide-text";

/**
 * 표시/조인 분리의 **2선**(E27 잔여 ①, spec 2026-09-01 §5.2·§5.3).
 *
 * 1선은 구조다 — 문장 계층은 조인 필드가 타입에 없는 투영만 받는다. 이 파일은 그 구조를
 * 우회하는 경로(원본 leg·item에서 이름을 직접 읽어 화면에 꽂기)를 소스에서 막고, 게이트가
 * **개수가 아니라 조건**으로 유지되는지 본다(자리 수만 세면 같은 자리에 조건이 되돌아와도
 * 통과한다 — 설계 리뷰 #17).
 *
 * Swift 소스를 웹 테스트가 읽는 선례: `guidance-gate-drift.test.ts`·`place-hours-tts-drift.test.ts`.
 */
const ROOT = join(__dirname, "../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

/** 조인 필드 — 조회 쿼리·매핑표·종착 검사가 이 값으로 돈다(en 세션에서도 한국어 원문). */
const JOIN_FIELDS = [
  "lineName",
  "boardName",
  "alightName",
  "destinationName",
  "direction",
  "stop\\.name",
  // 경유역 배열을 직접 인덱싱한 이름(E48 잔여 ⑤ — 조망 "다른 경로" 헤더가 이 모양으로 사각이었다).
  "viaStops\\[[^\\]]*\\]\\.name",
  "prewalkTarget\\.name",
  // 주변 확인 앵커의 역(`case let .alightStop(s)`)과 목적지 이름표 — 영어 화면에서 한글이 새던 자리(2026-12-28 실기기).
  "s\\.name",
  "pending\\.label",
  "transitEnd\\.label",
  "finalDest\\.label",
];

/**
 * 문구를 만드는 호출 — 여기에 조인 값이 들어가는 것이 정확한 실패 모드다.
 *
 * ⚠ 술어를 "조인 필드가 파일에 등장하는가"로 넓히면 정당한 조인 자리(URL 조립·잠금 routeId)가
 * 전부 걸려 allowlist가 커지고, 커진 allowlist가 다음 위반을 숨긴다. 좁은 술어가 낫다.
 * ⚠ `quickExitText`처럼 **문장을 만드는 다른 진입점**도 여기 넣는다 — 빠뜨리면 그 자리만 사각이
 * 된다(리뷰 검출: iOS 빠른하차 줄이 "영어 틀 + 한국어 역명"으로 남아 있었다).
 */
const RENDER_CALLS = /(appLocalized\(|\bt\(|Text\(|joinText\(|render\(|quickExitText\(|guideBandSummary\()/;

/**
 * ⚠ **줄 단위 스캔은 줄바꿈만으로 무력화된다**(리뷰 검출). Swift·TSX는 인자가 많으면 호출이
 * 여러 줄로 쪼개지므로, 렌더 호출과 조인 필드가 같은 물리적 줄에 없다. 그래서 **연속 3줄 창**을
 * 본다 — 창 안에 렌더 호출과 조인 필드가 함께 있으면 위반으로 센다.
 */
function offendingLines(file: string): string[] {
  const lines = read(file).split("\n");
  const hits: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!RENDER_CALLS.test(lines[i])) continue;
    const window = lines.slice(i, i + 3);
    // 명시 허용 표식 — 의도된 한국어 폴백 자리에만 단다(근거를 주석으로 함께 남긴다).
    // 앞 2줄까지 보는 이유: 여러 줄로 쪼개진 호출은 주석이 첫 줄 위에 붙는다.
    if (lines.slice(Math.max(0, i - 2), i + 3).some((l) => l.includes("guard:allow"))) continue;
    // 라벨을 **만드는** 자리는 위반이 아니다: `{ ko: leg.boardName, en: … }`는 조인 값을
    // 표시 라벨로 승격시키는 정상 경로다. 문구 조회에 **직접** 꽂는 것만 잡는다.
    // `case let .leg(legIndex, _, lineName, …)` 같은 **패턴 바인딩**은 문구 조회가 아니다 —
    // 이름이 같을 뿐이라 창에 섞이면 오탐이 된다.
    // 패턴만 떼고 콜론 뒤 본문은 본다 — 줄째 버리면 `case let .alightStop(s): appLocalized(…, s.name)`이 빠져나간다.
    const text = window
      .map((l) => l.replace(/^\s*case\b[^:]*:?/, ""))
      .join(" ")
      .replace(/\bko:\s*[\w.?[\]]+/g, "");
    if (!JOIN_FIELDS.some((f) => new RegExp(`\\b${f}\\b`).test(text))) continue;
    hits.push(`${file}:${i + 1} ${lines[i].trim()}`);
  }
  return hits;
}

describe("조인 값이 문구 조회에 들어가지 않는다 (2선 = 소스 가드)", () => {
  it("웹 훅·패널", () => {
    expect(offendingLines("src/hooks/useTransitGuide.ts")).toEqual([]);
    expect(offendingLines("src/components/TransitGuidePanel.tsx")).toEqual([]);
  });

  it("iOS 모델·시트·조망", () => {
    expect(offendingLines("ios/Gildongmu/Directions/TransitGuideModel.swift")).toEqual([]);
    expect(offendingLines("ios/Gildongmu/Directions/TransitTrackingSheet.swift")).toEqual([]);
    expect(offendingLines("ios/Gildongmu/Directions/GuideOverviewSheet.swift")).toEqual([]);
  });

  it("iOS 안내 띠", () => {
    expect(offendingLines("ios/Gildongmu/GildongmuApp.swift")).toEqual([]);
  });

  it("iOS 승차 전 도보 자리 — 역명이 문구 조회에 원문으로 들어가지 않는다", () => {
    // 웹만 배선하고 iOS 네 자리를 빠뜨렸던 자리(시작 통지·선언 버튼·확정/추정 도착 문장).
    // `prewalkTarget`이 이제 ko·en 쌍이라 `appLocalized(..., station)` 형태면 컴파일이 막지만,
    // 새 문자열 자리가 생겼을 때를 위해 소스에서도 본다.
    for (const file of [
      "ios/Gildongmu/Directions/BeaconModel.swift",
      "ios/Gildongmu/Directions/GuideSessionCoordinator.swift",
      "ios/Gildongmu/Directions/BeaconTrackingSheet.swift",
    ]) {
      const hits = read(file)
        .split("\n")
        .map((l, i) => ({ l, i }))
        // **역명을 인자로 받는 키만** 본다 — `prewalkUnavailable`·`prewalkCancelled`는 인자가
        // 없는 순수 UI 문구라 언어 선택 축이 아니다(넓게 잡으면 잡음이 allowlist를 키운다).
        .filter(({ l }) =>
          /appLocalized\("transitGuide\.(prewalkStart|prewalkArrived|prewalkArrivedButton)"/.test(l),
        )
        .map(({ l, i }) => `${file}:${i + 1} ${l.trim()}`);
      // 이 키들은 전부 descriptor(`transitPrewalk*Line`)를 지나야 한다.
      expect(hits).toEqual([]);
    }
  });
});

describe("iOS 리터럴 switch 망라성 (앱 타깃엔 테스트 레인이 없다)", () => {
  it("descriptor가 낼 수 있는 모든 키가 렌더러에 리터럴 case로 있다", () => {
    const src = read("ios/Gildongmu/Directions/TransitGuideTextRenderer.swift");
    for (const key of TRANSIT_TEXT_KEYS) {
      expect(src, key).toContain(`case "${key}": return appLocalized("transitGuide.${key}"`);
    }
  });

  it("Kit 키 목록이 웹과 같다", () => {
    const swift = read("ios/GildongmuKit/Sources/GildongmuKit/TransitGuideText.swift");
    const listed = swift
      .slice(swift.indexOf("public let transitTextKeys"))
      .match(/"([a-zA-Z]+)"/g)!
      .map((s) => s.slice(1, -1));
    expect([...listed].sort()).toEqual([...TRANSIT_TEXT_KEYS].sort());
  });
});

describe("iOS 폴링 URL의 lang 파라미터 (spec §3.3)", () => {
  it("추적 4메서드가 전부 `lang` 쿼리를 같은 이름으로 싣는다", () => {
    // ⚠ `lang`이 필수 인자라 **누락**은 컴파일이 잡지만 파라미터 **이름 오타**는 못 잡는다 —
    // 서버가 400도 내지 않고 조용히 무시하므로 실시간 줄만 한국어로 떨어진다. 웹은 URL 문자열
    // 완전 일치로 잡고(`transit-track-url.test.ts`), iOS는 HTTP 스텁 대신 이 소스 가드가
    // 그 자리를 대신한다(같은 계열: 이름이 맞는지만 보면 되고 조립은 APIClient가 한다).
    const src = read("ios/GildongmuKit/Sources/GildongmuKit/TransitTrackService.swift");
    const methods = ["seoulWait", "seoulRide", "tagoTrack", "subwayTrack"];
    for (const m of methods) {
      const start = src.indexOf(`public func ${m}(`);
      expect(start, m).toBeGreaterThan(-1);
      const body = src.slice(start, src.indexOf("\n    }", start));
      expect(body, m).toContain('URLQueryItem(name: "lang", value: lang)');
    }
    // resolveTagoStop은 의도적으로 대상 밖이다(정류소명을 표시하지 않고 영문 원천도 없다).
    const resolve = src.slice(
      src.indexOf("public func resolveTagoStop("),
      src.indexOf("public func tagoTrack("),
    );
    expect(resolve).not.toContain('name: "lang"');
  });
});

describe("대중교통 안내 시작 게이트 (조건으로 본다, 개수로 세지 않는다)", () => {
  it("웹 두 자리에 로케일 조건이 없다", () => {
    // 판정은 채팅 안내 시작 카드와 나눠 쓰는 한 함수다(E83 R10) — 두 자리는 그 함수를 부르고, 함수에 로케일 조건이 없다.
    const src = read("src/components/DirectionsView.tsx");
    expect(src).toContain("startable: transitGuideStartable(route),");
    expect(src).toContain("const guideStartable = transitGuideStartable(route);");
    const shared = read("src/lib/guide-startable.ts");
    const fn = shared.slice(shared.indexOf("export function transitGuideStartable("));
    expect(fn).toContain("return buildTransitGuideRoute(route) !== null;");
    expect(fn).not.toMatch(/english|locale/i);
  });

  it("iOS 대중교통 게이트에 로케일 조건이 없다(실험 플래그는 2.0에서 졸업)", () => {
    const src = read("ios/Gildongmu/Directions/DirectionsTabView.swift");
    const alt = src.slice(
      src.indexOf("private func altTransitGuideStartable"),
      src.indexOf("/// 안내 시작의 직접 응답"),
    );
    // 판정은 파일 수준 함수 한 곳이다(E83 — 채팅 경로 카드의 대중교통 버튼과 같이 쓴다).
    expect(alt).toContain("transitGuideStartable(route)");
    const shared = src.slice(src.indexOf("func transitGuideStartable("), src.indexOf("/// 추천은 축 라벨을 갖지 않는다"));
    expect(shared).toContain("buildTransitGuideRoute(route) != nil");
    expect(shared).not.toContain("dataLocale");
    expect(shared).not.toContain("experimental");
    expect(alt).not.toContain('AppLanguage.dataLocale == "ko"');
    expect(alt).not.toContain("experimental");
  });

  it("다른 축의 게이트는 **여전히 있다**(같이 지워지지 않았음을 증명)", () => {
    // 반대 방향 단언 — 자동차 ko 게이트는 이 마일스톤의 대상이 아니다(자동차 문장은 서버 ko 재작성).
    const ios = read("ios/Gildongmu/Directions/DirectionsTabView.swift");
    const car = ios.slice(
      ios.indexOf("private var carGuideStartable"),
      ios.indexOf("private func altTransitGuideStartable"),
    );
    // 판정은 Kit 한 곳이다(E83 — 채팅 경로 카드의 자동차 버튼과 같이 쓴다). 화면은 데이터 언어를 넘기고 Kit이 ko를 요구한다.
    expect(car).toContain("canStartCarGuide(dataLocale: AppLanguage.dataLocale, provider: briefing.provider)");
    const kit = read("ios/GildongmuKit/Sources/GildongmuKit/GuideStart.swift");
    expect(kit).toContain('dataLocale == "ko" && provider == "tmap"');
  });
});

describe("승차 중 상태 문장의 정거장 수는 구간 전체가 아니라 지금 역이나 탄 역부터 센다(A95)", () => {
  // iOS 모델은 앱 타깃이라 Swift 단위 테스트가 없다 — 조립 함수와 탄 역을 적는 자리를 소스에서 잘라 본다.
  const src = read("ios/Gildongmu/Directions/TransitGuideModel.swift");
  it("iOS statusLineText는 Kit 판정만 읽는다", () => {
    const from = src.indexOf("func statusLineText(");
    const to = src.indexOf('parts.filter { !$0.isEmpty }.joined(separator: " ")', from);
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    const body = src.slice(from, to);
    expect(body).toContain("transitRidingStops(");
    expect(body).not.toContain("leg.stationCount");
  });
  it("iOS는 승차할 때 기준 역을 지우기 전에 탄 역으로 옮긴다", () => {
    expect(src).toMatch(/if !sameRide \{ boardedStopIndex = boardOverrideIndex \}\s+boardOverrideIndex = nil/);
  });
});
