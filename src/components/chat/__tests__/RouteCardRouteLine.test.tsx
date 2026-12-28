// @vitest-environment jsdom
/**
 * 말한 출발지가 둘 이상인 답의 카드 첫 줄(E93, 위원장 판정 2026-12-28)을 실제 문구로 확인한다. 줄의 조건 전수는 Kit과 공유하는
 * fixture(`route-start-groups.test.ts`)가 본다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RenderPayload, RouteOpenRenderPayload } from "@/lib/chat/types";
import { MessageBubble } from "../MessageBubble";
import en from "../../../../messages/en.json";
import ko from "../../../../messages/ko.json";

afterEach(cleanup);

const open = (over: Partial<RouteOpenRenderPayload> = {}): RouteOpenRenderPayload => ({
  type: "route-open",
  origin: { lat: 37.5547, lng: 126.9707 },
  originLabel: "서울역",
  originRoman: "Seoul Station",
  dest: { lat: 37.5796, lng: 126.977 },
  destLabel: "경복궁",
  destRoman: "Gyeongbokgung",
  destPhone: null,
  via: null,
  ...over,
});
const yongsan = (over: Partial<RouteOpenRenderPayload> = {}) =>
  open({ origin: { lat: 37.5299, lng: 126.9648 }, originLabel: "용산역", originRoman: "Yongsan Station", ...over });

function bubble(locale: "ko" | "en", renders: RenderPayload[]) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "ko" ? ko : en} timeZone="Asia/Seoul">
      <MessageBubble message={{ id: "m1", role: "assistant", text: "", renders }} onRouteStartAction={() => {}} />
    </NextIntlClientProvider>,
  );
}
const lines = (container: HTMLElement) => [...container.querySelectorAll("p")];

describe("말한 출발지가 둘 이상인 답의 카드 첫 줄(E93)", () => {
  it("카드마다 버튼 앞에 출발지와 도착지를 평문 한 줄로 둔다", () => {
    const { container } = bubble("ko", [open(), yongsan()]);
    expect(lines(container).map((p) => p.textContent)).toEqual(["서울역에서 경복궁까지", "용산역에서 경복궁까지"]);
    const buttons = screen.getAllByRole("button", { name: "길찾기에서 열기" });
    expect(buttons).toHaveLength(2);
    lines(container).forEach((p, i) => {
      expect(p.childNodes).toHaveLength(1);
      expect(p.compareDocumentPosition(buttons[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    expect(screen.queryByRole("heading")).toBeNull();
    expect(container.querySelector("[aria-live], [role=status], [role=alert]")).toBeNull();
  });

  it("도착지까지 둘이어도 줄은 카드마다 하나다", () => {
    const { container } = bubble("ko", [
      open(),
      yongsan({ dest: { lat: 37.4979, lng: 127.0276 }, destLabel: "강남역", destRoman: "Gangnam Station" }),
    ]);
    expect(lines(container).map((p) => p.textContent)).toEqual(["서울역에서 경복궁까지", "용산역에서 강남역까지"]);
  });

  it("영어 화면은 라틴 표기 하나만 넣고, 없으면 원명으로 두고 그 줄에 언어를 표시한다", () => {
    const { container } = bubble("en", [open(), yongsan({ originRoman: null })]);
    const [roman, original] = lines(container);
    expect(roman.textContent).toBe("Seoul Station to Gyeongbokgung");
    expect(roman.hasAttribute("lang")).toBe(false);
    expect(original.textContent).toBe("용산역 to Gyeongbokgung");
    expect(original.getAttribute("lang")).toBe("ko");
  });

  it("출발지가 하나인 답은 버튼만 둔다", () => {
    const { container } = bubble("ko", [open(), open()]);
    expect(lines(container)).toHaveLength(0);
    expect(container.textContent).toBe("길찾기에서 열기");
  });
});
