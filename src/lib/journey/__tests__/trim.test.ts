import { describe, expect, it } from "vitest";
import type { TransitLeg, TransitRoute } from "../../types";
import { isTrimmedExit, trimJourneyTransit } from "../trim";

const sub1: TransitLeg = {
  mode: "subway", lineName: "수도권 2호선", fromName: "아현", toName: "충정로", minutes: 10,
  stops: [{ name: "아현", lat: 37.5574, lng: 126.9561 }, { name: "충정로", lat: 37.5597, lng: 126.9643 }],
};
const sub2: TransitLeg = {
  mode: "subway", lineName: "수도권 5호선", fromName: "충정로", toName: "광화문", minutes: 12,
  stops: [{ name: "충정로", lat: 37.5603, lng: 126.963 }, { name: "광화문", lat: 37.5717, lng: 126.9765 }],
};

/** 앞 도보 5분, 탈것, (거리 0·3분 환승 통로는 legs에서 이미 빠져 summary에만 남는다), 탈것, 뒤 도보 4분. total 40, walk 12 = 5+4+3. */
function sample(): TransitRoute {
  return {
    summary: {
      totalMinutes: 40, fare: 1550, transfers: 1, walkMinutes: 12, walkMeters: 800,
      departName: "아현", arriveName: "광화문",
    },
    legs: [
      { mode: "walk", toName: "아현", minutes: 5, distanceMeters: 300 },
      sub1,
      sub2,
      { mode: "walk", minutes: 4, distanceMeters: 250 },
    ],
    routeKey: "p3",
  };
}

describe("trimJourneyTransit", () => {
  it("승차·하차 둘 다 자르면 총시간·도보시간에서 뗀 도보 분만 뺀다(환승 통로 3분 보존)", () => {
    const r = trimJourneyTransit(sample(), { trimBoard: true, trimAlight: true });
    expect(r.summary.totalMinutes).toBe(31);
    expect(r.summary.walkMinutes).toBe(3);
    expect(r.legs).toEqual([sub1, sub2]);
    expect(r.routeKey).toBe("p3");
    expect(r.summary.fare).toBe(1550);
    expect(r.summary.transfers).toBe(1);
    expect(r.summary.walkMeters).toBe(250);
    expect(r.summary.departName).toBe("아현");
    expect(r.summary.arriveName).toBe("광화문");
  });

  it("승차만 자르면 뒤 도보는 남는다", () => {
    const r = trimJourneyTransit(sample(), { trimBoard: true, trimAlight: false });
    expect(r.legs).toHaveLength(3);
    expect(r.legs[2]).toEqual({ mode: "walk", minutes: 4, distanceMeters: 250 });
    expect(r.summary.totalMinutes).toBe(35);
    expect(r.summary.walkMinutes).toBe(7);
    expect(r.summary.walkMeters).toBe(500);
  });

  it("하차만 자르면 앞 도보는 남는다", () => {
    const r = trimJourneyTransit(sample(), { trimBoard: false, trimAlight: true });
    expect(r.legs[0].mode).toBe("walk");
    expect(r.summary.totalMinutes).toBe(36);
    expect(r.summary.walkMinutes).toBe(8);
  });

  it("아무것도 안 자르면 값이 같다(복사본)", () => {
    const src = sample();
    const r = trimJourneyTransit(src, { trimBoard: false, trimAlight: false });
    expect(r).toEqual(src);
    expect(r).not.toBe(src);
  });

  it("입력을 변형하지 않는다", () => {
    const src = sample();
    const snapshot = JSON.parse(JSON.stringify(src));
    trimJourneyTransit(src, { trimBoard: true, trimAlight: true });
    expect(src).toEqual(snapshot);
  });

  it("뗀 도보 중 거리를 모르는 leg가 있으면 walkMeters를 지운다(모름을 틀린 값으로 남기지 않는다)", () => {
    const src = sample();
    src.legs[0] = { mode: "walk", toName: "아현", minutes: 5 };
    const r = trimJourneyTransit(src, { trimBoard: true, trimAlight: false });
    expect("walkMeters" in r.summary).toBe(false);
    expect(r.summary.walkMinutes).toBe(7);
  });

  it("원래 walkMeters가 없으면 그대로 없다", () => {
    const src = sample();
    delete src.summary.walkMeters;
    const r = trimJourneyTransit(src, { trimBoard: true, trimAlight: true });
    expect("walkMeters" in r.summary).toBe(false);
  });

  it("합계는 0 아래로 내려가지 않는다", () => {
    const src = sample();
    src.summary.totalMinutes = 4;
    src.summary.walkMinutes = 2;
    const r = trimJourneyTransit(src, { trimBoard: true, trimAlight: true });
    expect(r.summary.totalMinutes).toBe(0);
    expect(r.summary.walkMinutes).toBe(0);
  });

  it("승차를 자르면 departName이, 하차를 자르면 arriveName이 첫·마지막 탈것 이름이 된다", () => {
    const src = sample();
    src.summary.departName = "아현역버스정류장";
    src.summary.arriveName = "광화문역버스정류장";
    const r = trimJourneyTransit(src, { trimBoard: true, trimAlight: false });
    expect(r.summary.departName).toBe("아현");
    expect(r.summary.arriveName).toBe("광화문역버스정류장");
    const r2 = trimJourneyTransit(src, { trimBoard: false, trimAlight: true });
    expect(r2.summary.departName).toBe("아현역버스정류장");
    expect(r2.summary.arriveName).toBe("광화문");
  });

  it("탈것 사이의 도보(환승 도보)는 자르지 않는다", () => {
    const src = sample();
    src.legs.splice(2, 0, { mode: "walk", minutes: 1, distanceMeters: 31 });
    const r = trimJourneyTransit(src, { trimBoard: true, trimAlight: true });
    expect(r.legs.map((l) => l.mode)).toEqual(["subway", "walk", "subway"]);
  });

  it("탈것이 없는 경로는 그대로 둔다", () => {
    const src: TransitRoute = {
      summary: { totalMinutes: 3, fare: 0, transfers: 0, walkMinutes: 3 },
      legs: [{ mode: "walk", minutes: 3 }],
      routeKey: "w",
    };
    expect(trimJourneyTransit(src, { trimBoard: true, trimAlight: true })).toEqual(src);
  });

  it("highlight 등 다른 필드를 유지한다", () => {
    const src = { ...sample(), highlight: ["fastest" as const] };
    expect(trimJourneyTransit(src, { trimBoard: true, trimAlight: true }).highlight).toEqual(["fastest"]);
  });
});

describe("trimJourneyTransit — 택시가 대신하는 쪽의 ODsay 출구 번호", () => {
  const leg = (exit: { board?: string; alight?: string }) =>
    ({ mode: "subway", lineName: "수도권 2호선", fromName: "가", toName: "나", minutes: 5, exit }) as const;
  const route: TransitRoute = {
    summary: { totalMinutes: 20, fare: 1550, transfers: 1, walkMinutes: 4 },
    legs: [{ mode: "walk", minutes: 2 }, leg({ board: "3" }), leg({ alight: "7" }), { mode: "walk", minutes: 2 }],
    routeKey: "p0",
  };
  it("승차를 자르면 첫 탈것의 board, 하차를 자르면 마지막 탈것의 alight를 뗀다", () => {
    const both = trimJourneyTransit(route, { trimBoard: true, trimAlight: true });
    expect(both.legs.map((l) => l.exit)).toEqual([undefined, undefined]);
    expect(both.legs.every((l) => !("exit" in l))).toBe(true);
  });
  it("자르지 않은 쪽의 출구 번호는 남긴다", () => {
    const boardOnly = trimJourneyTransit(route, { trimBoard: true, trimAlight: false });
    expect(boardOnly.legs.map((l) => l.exit)).toEqual([undefined, { alight: "7" }, undefined]);
    expect(route.legs[1].exit).toEqual({ board: "3" }); // 입력 불변
  });
});

describe("isTrimmedExit — 자르기가 뗄 출구인가(A85 §10.2)", () => {
  // legs: 0 도보, 1 지하철(아현→충정로), 2 지하철(충정로→광화문), 3 도보.
  const route = sample();
  const both = { trimBoard: true, trimAlight: true };

  it("지정한 쪽 끝 탈것의 그쪽 출구만 떼인다", () => {
    expect(isTrimmedExit(route, 1, "board", both)).toBe(true);
    expect(isTrimmedExit(route, 2, "alight", both)).toBe(true);
  });

  it("지정한 쪽과 같은 쪽이어도 가운데 탈것의 출구는 떼이지 않는다", () => {
    expect(isTrimmedExit(route, 2, "board", both)).toBe(false);
    expect(isTrimmedExit(route, 1, "alight", both)).toBe(false);
  });

  it("지정하지 않은 쪽은 떼이지 않는다", () => {
    expect(isTrimmedExit(route, 1, "board", { trimBoard: false, trimAlight: true })).toBe(false);
    expect(isTrimmedExit(route, 2, "alight", { trimBoard: true, trimAlight: false })).toBe(false);
  });
});

