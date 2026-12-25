import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * 2.0 공지(spec `docs/superpowers/specs/2026-10-01-release-2.0-graduation-design.md` §1·§2) 소스 가드.
 * 계약은 "확인을 누르면 다시 뜨지 않는다"이고(저장은 확인 클로저 안에서만), 탈출 제스처는 막지 않는다
 * (`interactiveDismissDisabled` 금지 — 헌장 §5 모달 탈출). 도보 공지 V1은 이 공지가 대체했으므로 식별자가 남지 않는다.
 */

const ROOT = join(__dirname, "../../..");
const APP = join(ROOT, "ios/Gildongmu");
const SKIP = new Set(["build", ".build", "DerivedData", "node_modules", ".git"]);

function swiftFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...swiftFiles(full));
    else if (name.endsWith(".swift")) out.push(full);
  }
  return out;
}
const read = (path: string) => readFileSync(path, "utf8");
/** 주석 줄(`//`·`///`)을 뺀 코드 줄만 — 계약 설명 주석에 적힌 식별자·금지 문구는 판정 대상이 아니다. */
const codeOnly = (source: string) =>
  source
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n");

describe("첫 실행 공지 배선", () => {
  it("도보 공지 V1 식별자가 iOS 소스에 남아 있지 않다", () => {
    const offenders = swiftFiles(join(ROOT, "ios")).filter((f) =>
      /WalkGuideNotice|walkGuideNoticeV1|walkNoticePresented/.test(codeOnly(read(f))),
    );
    expect(offenders).toEqual([]);
  });

  it("공지는 루트 시트 한 자리에서 띄우고, 저장은 확인 클로저 안에서만 한다", () => {
    const app = read(join(APP, "GildongmuApp.swift"));
    expect(app.split(".sheet(isPresented: $releaseNoticePresented)").length - 1).toBe(1);
    // 저장 호출은 ReleaseNoticeSheet의 onConfirm 클로저 안 한 번뿐이다.
    const saves = swiftFiles(join(ROOT, "ios")).flatMap((f) =>
      (read(f).match(/set\(true, forKey: ReleaseNotice\.key\)/g) ?? []).map(() => f.split("/").pop()),
    );
    expect(saves).toEqual(["GildongmuApp.swift"]);
    expect(app).toMatch(
      /ReleaseNoticeSheet \{\s*UserDefaults\.standard\.set\(true, forKey: ReleaseNotice\.key\)\s*releaseNoticePresented = false\s*\}/,
    );
    // 미확인이면 앱 수명 1회 판정에서 켠다.
    expect(app).toMatch(/if !ReleaseNotice\.confirmed \{\s*releaseNoticePresented = true\s*\}/);
  });

  it("확인 키는 V3이고, 2.0 공지(V2)를 닫은 기존 설치자에게도 뜨지 않는다(iOS·안드로이드 같음)", () => {
    const ios = read(join(APP, "ReleaseNoticeSheet.swift"));
    const android = read(join(ROOT, "android/app/src/main/kotlin/space/dodoplanet/gildongmu/guide/ui/ReleaseNoticeSheet.kt"));
    expect(ios).toContain('static let key = "releaseNoticeV3"');
    expect(android).toContain('const val KEY = "releaseNoticeV3"');
    expect(ios).toContain('static let previousKey = "releaseNoticeV2"');
    expect(ios).toMatch(/UserDefaults\.standard\.bool\(forKey: key\) \|\| UserDefaults\.standard\.bool\(forKey: previousKey\)/);
    expect(android).toContain('const val PREVIOUS_KEY = "releaseNoticeV2"');
  });

  it("제목은 큰 판 번호 3만 말한다(다음 앱 버전에서 낡지 않게)", () => {
    for (const locale of ["ko", "en", "es", "fr", "it", "ja"]) {
      const { title } = JSON.parse(read(join(ROOT, `ios/i18n/ios-extra/${locale}.json`))).ios.releaseNotice;
      expect(title, locale).toMatch(/ 3(?![.\d])/);
    }
  });

  it("3.1 공지는 지난 판 번호를 말하지 않고, 한국어 전용 기능을 본문 4에서 알린다(E94)", () => {
    const KO_ONLY: Record<string, RegExp> = { ko: /한국어일 때만/, en: /only when the app language is Korean/ };
    for (const [locale, pattern] of Object.entries(KO_ONLY)) {
      // 안드로이드는 ios-extra의 미러를 그대로 쓴다(android-extra에 공지 덮어쓰기가 없다 — 아래 별도 단언).
      for (const platform of ["ios/i18n/ios-extra"]) {
        const root = JSON.parse(read(join(ROOT, `${platform}/${locale}.json`)));
        const notice = root.ios.releaseNotice as Record<string, string>;
        const where = `${platform} ${locale}`;
        expect(notice.title, where).not.toMatch(/2\.0/);
        expect(notice.body4, where).toMatch(pattern);
        // 자동차 안내의 한국어 한정은 본문 4 한 곳에서만 말한다(지난 공지 body3 끝 문장을 합쳤다).
        const others = Object.entries(notice).filter(([k]) => k !== "body4").map(([, v]) => v).join(" ");
        expect(others, where).not.toMatch(pattern);
        expect(others, where).not.toMatch(/에서만 돼요|available in Korean only/);
      }
    }
  });

  it("iOS 공지 구획 순서는 할 수 있는 것, 길동무 3 신규(head3), 유의해야 할 것이고 한국어 전용 고지는 안전 문장 둘 사이다(E94 확정)", () => {
    const sheet = codeOnly(read(join(APP, "ReleaseNoticeSheet.swift")));
    const order = [...sheet.matchAll(/ios\.releaseNotice\.(\w+)/g)].map((m) => m[1]);
    expect(order).toEqual(["title", "intro", "head1", "body1", "body7", "head3", "body2", "body3", "head2", "body5", "body4", "body6", "confirm"]);
  });

  it("안드로이드 공지는 iOS 원천을 그대로 받는다(android-extra에 덮어쓰기가 없다)", () => {
    for (const locale of ["ko", "en", "ja", "es", "fr", "it"]) {
      const extra = JSON.parse(read(join(ROOT, `android/i18n/android-extra/${locale}.json`)));
      expect(extra.android.releaseNotice, locale).toBeUndefined();
    }
  });

  it("공지 시트는 탈출 제스처를 막지 않는다", () => {
    expect(codeOnly(read(join(APP, "ReleaseNoticeSheet.swift")))).not.toContain("interactiveDismissDisabled");
    expect(codeOnly(read(join(APP, "GildongmuApp.swift")))).not.toContain("interactiveDismissDisabled");
  });

  it("공지 문자열 키 13개가 6로케일에 같다", () => {
    const KEYS = ["title", "intro", "head1", "body1", "body2", "body3", "body4", "head2", "body5", "body6", "head3", "body7", "confirm"];
    for (const locale of ["ko", "en", "ja", "es", "fr", "it"]) {
      const extra = JSON.parse(read(join(ROOT, `ios/i18n/ios-extra/${locale}.json`)));
      expect(Object.keys(extra.ios.releaseNotice), locale).toEqual(KEYS);
      expect(extra.ios.directions.walkNotice, locale).toBeUndefined();
    }
  });
});

describe("소개 화면 FAQ의 한국어 전용 기능 고지(E94)", () => {
  it("「한국어를 몰라도 쓸 수 있나요」의 답이 한국어에서만 되는 기능을 말한다", () => {
    const expected: Record<string, RegExp[]> = {
      ko: [/한국어일 때만/, /자동차 실시간 안내/, /복합 경로 안내/, /리뷰순 정렬/],
      en: [/only when the interface language is Korean/, /live car guidance/, /a taxi and transit/, /Naver reviews/],
    };
    for (const [locale, patterns] of Object.entries(expected)) {
      const answer = JSON.parse(read(join(ROOT, `messages/${locale}.json`))).about.faq3a as string;
      for (const p of patterns) expect(answer, locale).toMatch(p);
    }
  });
});
