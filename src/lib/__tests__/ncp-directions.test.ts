import { describe, it, expect } from "vitest";
import {
  normalizeNcpRoute,
  rewriteNcpInstruction,
  type NcpDrivingRoute,
} from "../providers/ncp-directions";
import corpus from "./fixtures/ncp-car-en-corpus.json";
import { durationToMinutes } from "../format";

describe("normalizeNcpRoute (NCP Directions 영문 자동차 경로)", () => {
  // 2026-06-17 실호출 응답(서울역→경복궁, lang=en)을 축약한 픽스처.
  // ⚠ NCP는 duration이 밀리초 — 카카오/CarRouteBriefing은 초이므로 변환 검증이 핵심.
  const ROUTE: NcpDrivingRoute = {
    summary: {
      distance: 5670,
      duration: 1685446, // 밀리초 → 1685초(약 28분)
      taxiFare: 8700,
      tollFare: 0,
    },
    guide: [
      {
        distance: 115,
        duration: 41399, // 밀리초 → 41초
        instructions: "Turn right toward 'Cheongpa-ro'",
        pointIndex: 6,
        type: 3,
      },
      {
        distance: 1200,
        duration: 120000, // 밀리초 → 120초
        instructions: "Turn left at Yeomcheongyo toward 'Tongil-ro'",
        pointIndex: 20,
        type: 2,
      },
    ],
  };

  it("summary의 밀리초 duration을 초로 변환한다", () => {
    const briefing = normalizeNcpRoute(ROUTE);
    expect(briefing.distanceMeters).toBe(5670);
    expect(briefing.durationSeconds).toBe(1685); // 1685446ms → 반올림 1685s
    expect(briefing.taxiFare).toBe(8700);
    expect(briefing.tollFare).toBe(0);
  });

  it("guide의 instructions를 다시 써서 guidance로, name은 빈 문자열로 매핑하고 duration을 초로 변환한다", () => {
    const briefing = normalizeNcpRoute(ROUTE);
    expect(briefing.guides).toHaveLength(2);
    expect(briefing.guides[0]).toEqual({
      name: "", // NCP guide엔 랜드마크 name이 없고 instructions 단일 문장만 있음
      guidance: "Turn right toward Cheongpa-ro",
      distanceMeters: 115,
      durationSeconds: 41, // 41399ms → 반올림 41s
    });
    expect(briefing.guides[1].guidance).toBe(
      "Turn left at Yeomcheongyo toward Tongil-ro",
    );
    expect(briefing.guides[1].durationSeconds).toBe(120); // 120000ms → 120s
  });

  it("변환된 초 단위가 durationToMinutes와 정합한다(28분, 468시간 오발화 방지)", () => {
    const briefing = normalizeNcpRoute(ROUTE);
    expect(durationToMinutes(briefing.durationSeconds)).toBe(29); // ceil(1685/60)
  });

  it("guide가 비어도 빈 배열로 정규화한다", () => {
    const briefing = normalizeNcpRoute({ ...ROUTE, guide: [] });
    expect(briefing.guides).toEqual([]);
  });
});

describe("rewriteNcpInstruction (E94 영어 구간 문장)", () => {
  // 2026-12-02 실호출 10경로 135문장(fixtures/ncp-car-en-corpus.json)에서 뽑은 예문.
  it.each([
    [95, "9 o'clock direction from the roundabout toward 'Jong-ro 1-gil'", "At the roundabout, take the exit at 9 o'clock toward Jong-ro 1-gil"],
    [22, "U-turn at the rotary at Paldalmun Rotary", "At Paldalmun Rotary, make a U-turn"],
    [13, "Left 11 o'clock direction toward 'Lotte Mall'", "Take the road at 11 o'clock on your left toward Lotte Mall"],
    [5, "Right side at Centum City Jct. toward 'Haeundae, Yachting Ctr.'", "Keep right at Centum City Intersection toward Haeundae and Yachting Center"],
    [41, "Use the left lane toward 'Seoul'", "Take the road on the left toward Seoul"],
    [74, "Lane right of the underpass toward 'Itaewon Station, Samgakji Station'", "Take the side road next to the underpass on the right toward Itaewon Station and Samgakji Station"],
    [68, "City-expressway entrance on the right at Hannamdaegyo Bridge Southern toward 'Olympic Daero (Sports Cmplx. · Gimpo Int'l Airport)'", "Enter the urban expressway on the right at Hannamdaegyo Bridge Southern toward Olympic Daero (Sports Complex, Gimpo International Airport)"],
    [3, "Turn right at Uiwon Hall Ap toward 'Olyimpic-daero'", "Turn right in front of Uiwon Hall toward Olympic-daero"],
    [6, "U-turn", "Make a U-turn"],
    // 실호출 게이트(덕수궁→창덕궁)에서 처음 본 꼴 — 코퍼스 밖
    [8, "Left turn yield at Jaedong Elementary School Ap toward 'Changdeokgung Palace'", "Make an unprotected left turn in front of Jaedong Elementary School toward Changdeokgung Palace"],
    [121, "Seoul TG (toll fee 1,900 KRW)", "Pay a toll of 1,900 won at Seoul Tollgate"],
    [121, "Namsan No. 1 Tunnel TG (Gangnam) (toll fee 0 KRW)", "Go through Namsan No. 1 Tunnel Tollgate (Gangnam), no toll"],
    [121, "Dongsuwon TG", "Go through Dongsuwon Tollgate"],
    [88, "Destination", "Arrive at your destination"],
  ])("코드 %i: %s", (type, text, expected) => {
    expect(rewriteNcpInstruction(type, text)).toBe(expected);
  });

  it("모르는 코드는 NCP 문장을 그대로 낸다(조용히 버리지 않는다)", () => {
    expect(rewriteNcpInstruction(999, "Something new toward 'X'")).toBe("Something new toward 'X'");
  });

  it("머리 구절에 동작 낱말 밖의 말이 있으면 다시 쓰지 않는다", () => {
    // 가상의 출구 번호 정보 — 코드만 보고 쓰면 "Exit 3"이 사라진다
    const text = "Expressway exit 3B on the right toward 'Seoul'";
    expect(rewriteNcpInstruction(67, text)).toBe(text);
  });

  it("한글이 섞인 문장은 그대로 둔다(로마자는 romanize.ts 한 곳의 몫)", () => {
    expect(rewriteNcpInstruction(3, "Turn right toward '세종대로'")).toBe("Turn right toward '세종대로'");
  });

  it("네이버 이름의 대괄호 구분 표기는 괄호로 읽는다(E94, 「Seokchon Hosu [ Buk ]」)", () => {
    expect(rewriteNcpInstruction(2, "Turn left at Seokchon Hosu [ Buk ] toward 'Ogeum-ro'")).toBe(
      "Turn left at Seokchon Hosu (Buk) toward Ogeum-ro",
    );
  });

  const all = Object.values(corpus.routes).flat();

  it("실응답 전 문장에서 따옴표 이름·KRW·가운뎃점·낭독을 해치는 약어가 사라진다", () => {
    expect(all.length).toBe(135);
    for (const g of all) {
      const out = rewriteNcpInstruction(g.type, g.instructions);
      expect(out, g.instructions).not.toMatch(/ toward '|KRW|·|Int'l|Nat'l|Cmplx\.|\bJct\.|\bJC\b|\bIC\b|\bTG\b|Olyimpic|[a-z]Bridge|\[/);
    }
  });

  it("실응답의 모든 코드가 아는 코드라 원문 통과가 없다(맨 Turn left/right는 같아도 된다)", () => {
    const passthrough = all.filter(
      (g) =>
        rewriteNcpInstruction(g.type, g.instructions) === g.instructions &&
        !/^Turn (left|right)$/.test(g.instructions),
    );
    expect(passthrough).toEqual([]);
  });
});
