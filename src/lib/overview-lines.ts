import type { NearbyOverview, OverviewPlace } from "./nearby-overview";
import type { CompassDirection } from "./geo/bearing";
import { formatDistance } from "./format";
import { subjectParticle, topicParticle } from "./korean-particle";
import { bilingualName } from "./bilingual-name";
import { prefersEnglish } from "./data-locale";
import { subwayLineNameEn } from "./subway-line-names";

/**
 * "한눈에 보기" 불릿 문장 조립 — Kit `buildOverviewLines`(`LocationNarrative.swift`) ↔ CLI
 * `formatNearbyOverview` 미러. 서버는 구조화 데이터만 내고 문장은 소비자가 `whereAmI.overview.*`
 * 템플릿(6 로케일)으로 만든다(LLM 아님). 불릿당 문장 묶음 하나 = 한 접근성 객체.
 *
 * 상태별 문장이 전부 다르다(3-state 불변식: 0건 ≠ 정보 없음 ≠ 실패). 반경 문구는 헤딩 부제가
 * 한 번만 말하고 `none` 문장만 반경을 품는다.
 *
 * 조사는 코드가 고른다(ko만): 라벨은 전부 한글이라 판정 불가가 없고, 장소명은 동적이라 판정
 * 불가(비한글)면 조사 자리를 비운다("… 북쪽 40m 지점에 GS25 있습니다" — 조사를 못 정하는
 * 것이 낭독 불능이 되면 안 된다).
 */

/** next-intl `useTranslations("whereAmI")`와 같은 모양 — 컴포넌트가 주입한다. */
export type OverviewTranslator = (key: string, params?: Record<string, string | number>) => string;

/** 불릿 한 줄의 문장 + 한글 병기 꼬리(E28). `secondary`는 병기한 이름들의 한글 원문을 순서대로 쉼표로 이었고, 없으면 null. */
export interface OverviewLine {
  text: string;
  secondary: string | null;
}

/** 불릿 하나가 병기한 한글 이름을 모은다. */
type KoSink = string[];

/**
 * 불릿에 넣을 이름 — 비-ko는 원천 영문(역 `nameEn`) → 로마자 → 한글 순(`bilingualName` 규칙 그대로).
 * 병기한 한글은 sink에 쌓여 줄 끝 괄호가 된다(웹 R1·R5: 괄호는 접근성 객체의 마지막 노드).
 */
function pickName(
  p: { name: string; nameEn?: string; nameRoman?: string },
  locale: string,
  sink: KoSink,
): string {
  const b = bilingualName(locale, p.name, { en: p.nameEn, roman: p.nameRoman });
  if (b.secondary) sink.push(b.secondary);
  return b.primary;
}

/** 노선 이름: 비-ko는 E27 표의 영문("Line 1", W8). 표 미스는 한국어 원문 그대로(서버 `lineEn`과 같은 표). */
function stationLine(line: string, locale: string): string {
  return prefersEnglish(locale) ? (subwayLineNameEn(line) ?? line) : line;
}

function withSubject(label: string, ko: boolean): string {
  return ko ? label + (subjectParticle(label) ?? "") : label;
}

function withTopic(label: string, ko: boolean): string {
  return ko ? label + (topicParticle(label) ?? "") : label;
}

function direction(t: OverviewTranslator, bearing: CompassDirection): string {
  return t(`direction.${bearing}`);
}

/**
 * "가장 가까운 곳은 {첫 곳}이고, {나머지}가 있습니다." — 거리·방위를 이름 앞에 두는 어순
 * (위원장 판정 2026-09-13). 첫 곳만 `nearestFirst`("…지점에 있는 {name}")로 서술격 조사를
 * 받고, 나머지는 `nearestItem`으로 나열하며 ko는 마지막 이름에만 주격 조사가 붙는다.
 * 한 곳뿐이면 나열이 없으므로 `nearestOne`.
 */
function nearestSentence(
  t: OverviewTranslator,
  items: OverviewPlace[],
  locale: string,
  sink: KoSink,
): string {
  const ko = locale === "ko";
  const [head, ...rest] = items;
  if (!head) return "";
  const first = t("overview.nearestFirst", {
    name: pickName(head, locale, sink),
    direction: direction(t, head.bearing),
    distance: formatDistance(head.distanceMeters),
  });
  if (rest.length === 0) return t("overview.nearestOne", { first });
  const parts = rest.map((p, i) => {
    const name = pickName(p, locale, sink);
    return t("overview.nearestItem", {
      name: i === rest.length - 1 ? withSubject(name, ko) : name,
      direction: direction(t, p.bearing),
      distance: formatDistance(p.distanceMeters),
    });
  });
  return t("overview.nearestLead", { first, items: parts.join(", ") });
}

const LABEL_KEY = {
  food: "overview.labelFood",
  cafe: "overview.labelCafe",
  bar: "overview.labelBar",
  kids: "overview.labelKids",
  events: "overview.labelEvents",
  barrierFree: "overview.labelBarrierFree",
} as const;

/** 불릿 순서 그대로, 불릿당 문장 묶음 하나(+한글 병기 꼬리). */
export function buildOverviewLines(
  overview: NearbyOverview,
  t: OverviewTranslator,
  locale: string,
): OverviewLine[] {
  const ko = locale === "ko";
  const radius = formatDistance(overview.radiusMeters);
  return overview.bullets.map((b) => {
    const sink: KoSink = [];
    const text = bulletText(b, t, locale, ko, radius, sink);
    return { text, secondary: sink.length > 0 ? sink.join(", ") : null };
  });
}

function bulletText(
  b: NearbyOverview["bullets"][number],
  t: OverviewTranslator,
  locale: string,
  ko: boolean,
  radius: string,
  sink: KoSink,
): string {
  {
    if (b.kind === "transit") {
      const parts: string[] = [];
      if (b.station) {
        parts.push(
          t("overview.transitStation", {
            line: b.station.line ? t("overview.transitLine", { line: stationLine(b.station.line, locale) }) : "",
            name: pickName(b.station, locale, sink),
            direction: direction(t, b.station.bearing),
            distance: formatDistance(b.station.distanceMeters),
          }),
        );
      } else {
        parts.push(t("overview.transitNoStation", { distance: radius }));
      }
      const bus = b.busStops;
      if (bus) {
        if (bus.state === "ok") {
          parts.push(
            t("overview.transitBus", {
              count: bus.count,
              nearest: nearestSentence(t, bus.nearest, locale, sink),
            }),
          );
        } else if (bus.state === "none") parts.push(t("overview.transitBusNone"));
        else if (bus.state === "uncovered") parts.push(t("overview.transitBusUncovered"));
        else parts.push(t("overview.transitBusFailed"));
      }
      return t("overview.transitLead", { body: parts.join(" ") });
    }
    const label = t(LABEL_KEY[b.kind]);
    if (b.state === "ok") {
      return t(b.countCapped ? "overview.okCapped" : "overview.ok", {
        label: withSubject(label, ko),
        count: b.count,
        nearest: nearestSentence(t, b.nearest, locale, sink),
      });
    }
    if (b.state === "none") {
      return t("overview.none", { label: withTopic(label, ko), distance: radius });
    }
    if (b.state === "unavailable") {
      return t("overview.unavailableSeoulOnly", { label: withTopic(label, ko) });
    }
    return t("overview.failedItem", { label });
  }
}
