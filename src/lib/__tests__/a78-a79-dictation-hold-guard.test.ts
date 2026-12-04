import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * A78·A79 iOS 배선 소스 가드(spec `docs/superpowers/specs/2026-12-05-dictation-search-hold-design.md`). 보류 칸의 전이는
 * Kit `DictationDeliveryHoldTests`가 잠그고, 앱 타깃엔 테스트 레인이 없어 그 칸을 부르는 자리를 정규식으로 잠근다.
 *
 * A78: 검색 탭·끝점 검색의 결과 통지·진동·첫 결과 착지는 받아쓰기 중이면 칸에 쥐고, 새 검색 제출이 칸을 비우고,
 * 받아쓰기가 대기로 돌아오면 낸다. 판정은 그 화면의 받아쓰기 ∨ 앱의 다른 받아쓰기.
 * A79: 「음성 검색」 바로가기는 새 소식 창이 떠 있으면 자동 받아쓰기 요청을 세우지 않고, 콜드 런치는 창 판정이 먼저다.
 */

const APP = join(__dirname, "../../../ios/Gildongmu");
const read = (rel: string) => readFileSync(join(APP, rel), "utf8");

describe("A78 받아쓰기 중 검색 결과 보류 배선", () => {
  const screens = [
    { name: "검색 탭", model: read("SearchModel.swift"), view: read("SearchView.swift") },
    {
      name: "끝점 검색",
      model: read("Directions/DirectionsEndpointSearchView.swift"),
      view: read("Directions/DirectionsEndpointSearchView.swift"),
    },
  ];

  for (const { name, model, view } of screens) {
    it(`${name}: 제출이 칸을 비우고, 도착은 결과 도착 순간의 받아쓰기 상태로 칸을 지난다`, () => {
      expect(model).toMatch(/searchTask\?\.cancel\(\)[^\n]*\n\s*(\/\/[^\n]*\n\s*)?deliveryHold\.discard\(\)/);
      expect(model).toMatch(/deliveryHold\.arrive\(.*dictating: isDictating\(\)\)/);
      expect(model).toMatch(/func releaseHeldDelivery\(\)[\s\S]{0,80}deliveryHold\.release\(\)/);
    });

    it(`${name}: 통지 게시와 착지 세대 증가는 deliver 한 곳에서만`, () => {
      // 칸을 건너뛰는 직접 게시가 다시 생기면 녹음 중 통지가 되살아난다.
      expect(model.match(/resultsRevision \+= 1/g)).toHaveLength(1);
      expect(model).toMatch(/private func deliver\([\s\S]{0,200}resultsRevision \+= 1/);
    });

    it(`${name}: 뷰가 그 화면과 앱의 다른 받아쓰기를 함께 읽고, 대기 복귀에서 칸을 푼다`, () => {
      expect(view).toContain("model.isDictating = { speech.phase != .idle || SpeechService.isAnyActive }");
      expect(view).toMatch(/\.onChange\(of: speech\.phase\)[\s\S]{0,120}phase == \.idle[\s\S]{0,80}model\.releaseHeldDelivery\(\)/);
    });

    it(`${name}: 이미 걸린 첫 결과 착지는 대입마다 받아쓰기 중이면 그만둔다`, () => {
      const assigns = view.match(/guard !Task\.isCancelled, speech\.phase == \.idle else \{ return \}\n\s*apply\w+Focus/g);
      expect(assigns).toHaveLength(2);
    });
  }

  it("끝점 검색: 「지금 탄 열차」로 후보를 비우면 칸도 비운다", () => {
    const endpoint = read("Directions/DirectionsEndpointSearchView.swift");
    expect(endpoint).toMatch(/func startAboardSearch\(\) \{\s*searchTask\?\.cancel\(\)\s*deliveryHold\.discard\(\)/);
  });

  it("검색 탭: 받아쓰기 중에 끝난 다시 시도는 화면·「검색 중」 버튼을 남기고 대기 복귀에서 마무리한다", () => {
    const view = read("SearchView.swift");
    expect(view).toContain("if (model.failed || retryHeldOpen) && (!model.isSearching || retrying) {");
    expect(view).toContain('model.isSearching || retryHeldOpen ? "ios.search.searching"');
    expect(view).toMatch(/guard !searching, retrying, speech\.phase == \.idle else \{ return \}\s*finishRetry\(\)/);
    expect(view).toMatch(/model\.releaseHeldDelivery\(\)\s*(\/\/[^\n]*\n\s*)?if retrying, !model\.isSearching \{ finishRetry\(\) \}/);
  });

  it("떠날 때 쥔 통지를 버리고(폐기 대기 복귀는 녹음 끝이 아니다), 다시 나타나 받아쓰기가 없으면 낸다", () => {
    const view = read("SearchView.swift");
    expect(view).toMatch(/\.onDisappear \{[\s\S]{0,400}model\.discardHeldDelivery\(\)[\s\S]{0,40}speech\.cancel\(\)/);
    expect(view).toMatch(/\.onAppear \{\s*if speech\.phase == \.idle, !SpeechService\.isAnyActive \{ model\.releaseHeldDelivery\(\) \}/);
    const endpoint = read("Directions/DirectionsEndpointSearchView.swift");
    expect(endpoint).toMatch(/func cancel\(\) \{\s*searchTask\?\.cancel\(\)[\s\S]{0,120}deliveryHold\.discard\(\)/);
  });
});

describe("A79 새 소식 창 위 자동 받아쓰기 금지 배선", () => {
  const app = read("GildongmuApp.swift");

  it("음성 검색 소비는 창이 떠 있는지(또는 판정 전 미확인)로 요청을 가른다", () => {
    expect(app).toContain("launchStore.voiceStartRequested = !releaseNoticeShowing");
    expect(app).toMatch(/var releaseNoticeShowing: Bool \{\s*releaseNoticePresented \|\| \(!releaseNoticeDecided && !ReleaseNotice\.confirmed\)\s*\}/);
    // 요청을 참으로 세우는 자리는 이 한 곳뿐이다(창을 닫을 때 받아쓰기를 저절로 시작하지 않는다).
    expect(app.match(/voiceStartRequested = /g)).toHaveLength(2); // 잔존 소거(false) + 이 판정
  });

  it("콜드 런치는 창 표시 판정을 단축어 소비보다 먼저 한다", () => {
    expect(app).toMatch(
      /if !ReleaseNotice\.confirmed \{\s*releaseNoticePresented = true\s*\}\s*releaseNoticeDecided = true\s*consumeLaunchAction\(\)/,
    );
  });
});
