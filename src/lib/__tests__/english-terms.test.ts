import { describe, it, expect } from "vitest";
import { IntlMessageFormat } from "intl-messageformat";
import ko from "../../../messages/ko.json";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import fr from "../../../messages/fr.json";
import itMessages from "../../../messages/it.json";
import iosKo from "../../../ios/i18n/ios-extra/ko.json";
import iosEn from "../../../ios/i18n/ios-extra/en.json";
import iosEs from "../../../ios/i18n/ios-extra/es.json";
import iosFr from "../../../ios/i18n/ios-extra/fr.json";
import iosIt from "../../../ios/i18n/ios-extra/it.json";
import iosJa from "../../../ios/i18n/ios-extra/ja.json";
import androidEn from "../../../android/i18n/android-extra/en.json";

/**
 * 영어 용어표(E94, docs/PATTERNS.md §영어 용어표)의 결정론 부분과 E94 구조 결함 회귀 가드.
 * 용어표의 판단 부분(낱말 선택)은 문서가 정본이고, 여기서는 다시 섞이면 낭독에서 바로 티가 나는 것만 잠근다.
 */
function flatten(obj: unknown, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") Object.assign(out, flatten(v, path));
    else out[path] = String(v);
  }
  return out;
}

const EN = { ...flatten(en), ...flatten(iosEn), ...flatten(androidEn) };

describe("영어 용어표: 섞이면 안 되는 표기", () => {
  const banned: [string, RegExp][] = [
    ["통화는 won(KRW는 철자로 읽힌다)", /\bKRW\b/],
    ["지도 앱은 KakaoMap", /Kakao Map/],
    ["위치를 찾는 중은 Getting your location", /Checking your location|Locating you/],
    ["실패 문장의 머리는 Couldn't", /^(Could not|Failed to) /],
    ["경로의 한 구간은 segment", /\b(on this leg|current leg)\b/],
    ["아이 놀 곳은 Places for kids", /[Kk]ids play places/],
    ["음향신호기는 audible pedestrian signal", /[Aa]udio traffic signal/],
    ["베타는 소문자 (beta)", /\(Beta\)/],
    ["미국식 교차로 낱말", /crossroads|T-junction/],
  ];
  for (const [rule, re] of banned) {
    it(rule, () => {
      expect(Object.entries(EN).filter(([, v]) => re.test(v))).toEqual([]);
    });
  }
});

describe("E94 3.1: 진료 기관 마감 시각은 시각 꼴(분은 앱이 두 자리로 넘긴다)", () => {
  const fmt = (msg: string, locale: string, minutes: string) =>
    new IntlMessageFormat(msg, locale).format({ hours: "21", minutes }) as string;
  it("한국어는 그대로 「21시 0분까지」(분은 숫자 그대로)", () => {
    expect(fmt(iosKo.ios.nearby.untilTime, "ko", "0")).toBe("21시 0분까지");
  });
  it("다른 언어는 시각 꼴", () => {
    expect(fmt(iosEn.ios.nearby.untilTime, "en", "00")).toBe("until 21:00");
    expect(fmt(iosEs.ios.nearby.untilTime, "es", "05")).toBe("hasta las 21:05");
    expect(fmt(iosFr.ios.nearby.untilTime, "fr", "00")).toBe("jusqu'à 21 h 00");
    expect(fmt(iosIt.ios.nearby.untilTime, "it", "00")).toBe("fino alle 21:00");
    expect(fmt(iosJa.ios.nearby.untilTime, "ja", "00")).toBe("21:00まで");
  });
});

describe("E94 3.3: 기상청 하늘 상태 코드 3은 「구름많음」(구름 조금이 아니다)", () => {
  it("웹과 iOS가 같은 낱말", () => {
    expect(ko.weather.sky.partlyCloudy).toBe("구름많음");
    expect(iosKo.ios.nearby.skyPartly).toBe("구름많음");
    expect(en.weather.sky.partlyCloudy).toBe("Mostly cloudy");
    expect(iosEn.ios.nearby.skyPartly).toBe("Mostly cloudy");
  });
  it("강수확률은 눈 오는 날에도 맞는 말(위원장 판정 2026-12-02)", () => {
    expect(en.weather.precipProbability).toBe("Chance of precipitation {pop}%");
  });
  it("다른 언어에 「부분적으로」 꼴이 남지 않는다", () => {
    const partly = /Parcialmente|Partiellement|Parzialmente|時々/;
    for (const v of [es, fr, itMessages].map((m) => m.weather.sky.partlyCloudy)) expect(v).not.toMatch(partly);
    for (const v of [iosEs, iosFr, iosIt, iosJa].map((m) => m.ios.nearby.skyPartly)) expect(v).not.toMatch(partly);
  });
});

describe("E94 3.9: 누른 채 말하기 힌트는 한 틀(접근성 헌장 6절)", () => {
  it("검색·채팅·나들이 힌트가 같은 첫 문장과 「Lift your finger to」 틀", () => {
    for (const hint of [iosEn.ios.voice.holdHintSearch, iosEn.ios.voice.holdHintChat, iosEn.ios.outing.askHint]) {
      expect(hint).toMatch(/^Hold and speak\. Lift your finger to (search|send|ask)\./);
    }
  });
});
