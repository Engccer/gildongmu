import { describe, expect, it, vi } from "vitest";
import type { KakaoLocalDocument } from "@/lib/providers/kakao-local";
import {
  applyExitChoice,
  chooseExit,
  exitTargetKey,
  readKakaoExit,
  type ExitChoiceDeps,
  type ExitTarget,
  type ExitTargetTable,
} from "@/lib/transit-exit-choice";
import type { Coord, TransitRoute, WalkRouteBriefing } from "@/lib/types";

describe("readKakaoExit — 카카오 도보 원문에서 출구 번호 읽기", () => {
  it("하차: 앞 세 스텝의 「{역} N번 출구까지 역사 내」", () => {
    expect(readKakaoExit("alight", "등촌", ["등촌역 1번 출구까지 역사 내 이동", "우회전 후 120m 이동"])).toBe("1");
  });

  it("승차: 뒤 세 스텝의 「{역} N번 출구로 진입하여 역사 내」", () => {
    expect(readKakaoExit("board", "구의", ["직진 후 80m 이동", "구의역 2번 출구로 진입하여 역사 내 이동"])).toBe("2");
  });

  it("번호 앞에 다른 구절이 붙은 꼴은 번호 바로 앞 역 이름으로 본다", () => {
    expect(readKakaoExit("alight", "서울역", ["서울역으로 진입하여 서울역 7번 출구까지 역사 내 이동"])).toBe("7");
  });

  it("역을 지나가는 승차 꼴은 진입한 출구다(7, 5가 아니다)", () => {
    expect(
      readKakaoExit("board", "대방", ["대방역 7번 출구로 진입하여 대방역 5번 출구까지 역사 내 이동"]),
    ).toBe("7");
  });

  it("가지 번호도 받는다", () => {
    expect(readKakaoExit("alight", "종로3가", ["종로3가역 2-1번 출구까지 역사 내 이동"])).toBe("2-1");
  });

  it("「N번 출구 진출 후」는 읽지 않는다", () => {
    expect(readKakaoExit("board", "부평", ["부평역 2번 출구 진출 후 159m 이동", "부평역 지하상가 이동"])).toBeNull();
    expect(readKakaoExit("alight", "부평", ["부평역 2번 출구 진출 후 159m 이동"])).toBeNull();
  });

  it("번호 앞 역 이름이 다르거나 없으면 읽지 못한 것이다", () => {
    expect(readKakaoExit("alight", "등촌", ["염창역 1번 출구까지 역사 내 이동"])).toBeNull();
    expect(readKakaoExit("alight", "등촌", ["1번 출구까지 역사 내 이동"])).toBeNull();
    expect(readKakaoExit("board", "구의", ["강변역 2번 출구로 진입하여 역사 내 이동"])).toBeNull();
    // 문장 다른 자리에 그 역 이름이 있어도 번호 바로 앞이 다른 역이면 거절한다.
    expect(readKakaoExit("alight", "등촌", ["등촌역으로 진입하여 염창역 1번 출구까지 역사 내 이동"])).toBeNull();
  });

  it("승차는 진입 문장이 둘이면 마지막 것이다", () => {
    expect(
      readKakaoExit("board", "구의", [
        "구의역 4번 출구로 진입하여 구의역 1번 출구까지 역사 내 이동",
        "구의역 2번 출구로 진입하여 역사 내 이동",
      ]),
    ).toBe("2");
  });

  it("「역사 내」가 같은 문장에 없는 진입은 읽지 않는다", () => {
    expect(readKakaoExit("board", "구의", ["구의역 2번 출구로 진입하여 지하상가 이동"])).toBeNull();
  });

  it("값 계약 밖의 번호(0 계열)는 거절한다", () => {
    expect(readKakaoExit("alight", "등촌", ["등촌역 0번 출구까지 역사 내 이동"])).toBeNull();
  });

  it("하차는 앞 세 스텝만, 승차는 뒤 세 스텝만 본다", () => {
    const filler = ["직진", "좌회전", "직진"];
    expect(readKakaoExit("alight", "등촌", [...filler, "등촌역 1번 출구까지 역사 내 이동"])).toBeNull();
    expect(readKakaoExit("board", "구의", ["구의역 2번 출구로 진입하여 역사 내 이동", ...filler])).toBeNull();
  });
});

const STATION: Coord = { lat: 37.55, lng: 126.86 };
// 끝점은 출구 1·2·3 쪽이다(직선 가까운 셋 = 1·2·3, ODsay 8은 더해진다).
const END: Coord = { lat: 37.549, lng: 126.86 };

function target(over: Partial<ExitTarget> = {}): ExitTarget {
  return { side: "alight", stationName: "등촌", lineName: "수도권 9호선", station: STATION, endpoint: END, odsayExit: "8", ...over };
}

function briefing(distanceMeters: number, ...descriptions: string[]): WalkRouteBriefing {
  return {
    distanceMeters,
    durationSeconds: distanceMeters,
    steps: (descriptions.length > 0 ? descriptions : ["직진 후 이동"]).map((description) => ({ description })),
  };
}

const exitCoord = (n: number): Coord => ({ lat: 37.55 + n * 0.0001, lng: 126.86 });

function exitDoc(label: string, coord: Coord, line?: string): KakaoLocalDocument {
  return {
    id: `${line ?? ""}${label}`,
    place_name: `등촌역 ${line ? `${line} ` : ""}${label}번출구`,
    category_name: "교통,수송 > 지하철,전철 > 지하철출구",
    category_group_code: "",
    phone: "",
    address_name: "",
    road_address_name: "",
    x: String(coord.lng),
    y: String(coord.lat),
    place_url: "",
    distance: "",
  };
}

const same = (a: Coord, b: Coord) => a.lat === b.lat && a.lng === b.lng;

/** 역 좌표에서 나가는 ① 조회와 출구 좌표에서 나가는 ② 조회를 가르는 가짜. */
function fakeDeps(opts: {
  first: WalkRouteBriefing | null | Error;
  byExit?: Map<string, WalkRouteBriefing | null | Error | "hang">;
  docs?: KakaoLocalDocument[] | Error;
}) {
  const walk = vi.fn(async (origin: Coord, dest: Coord) => {
    const from = same(origin, END) ? dest : origin;
    let r: WalkRouteBriefing | null | Error | "hang" | undefined;
    if (same(from, STATION)) r = opts.first;
    else {
      const label = [...(opts.byExit?.keys() ?? [])].find((l) => same(exitCoord(Number(l.split("-")[0])), from));
      r = label === undefined ? new Error("unexpected") : opts.byExit!.get(label);
    }
    if (r === "hang") return new Promise<never>(() => {});
    if (r instanceof Error) throw r;
    return r ?? null;
  });
  const exits = vi.fn(async () => {
    if (opts.docs instanceof Error) throw opts.docs;
    return opts.docs ?? [];
  });
  return { walk, exits } satisfies ExitChoiceDeps;
}

const OPTS = { walkTimeoutMs: 50 };
const LINE_DOCS = ["1", "2", "3", "8"].map((l) => exitDoc(l, exitCoord(Number(l)), "9호선"));

describe("chooseExit — 판정 순서", () => {
  it("①이 출구를 말하면 그 번호이고 출구 조회는 0", async () => {
    const deps = fakeDeps({ first: briefing(300, "등촌역 1번 출구까지 역사 내 이동") });
    expect(await chooseExit(target(), deps, OPTS)).toEqual({ exit: "1", source: "kakao" });
    expect(deps.exits).not.toHaveBeenCalled();
    expect(deps.walk).toHaveBeenCalledTimes(1);
    expect(deps.walk).toHaveBeenCalledWith(STATION, END);
  });

  it("승차의 ①은 끝점에서 역으로 조회한다", async () => {
    const deps = fakeDeps({ first: briefing(300, "직진", "등촌역 3번 출구로 진입하여 역사 내 이동") });
    expect(await chooseExit(target({ side: "board" }), deps, OPTS)).toEqual({ exit: "3", source: "kakao" });
    expect(deps.walk).toHaveBeenCalledWith(END, STATION);
  });

  it("①이 말하지 않으면 ②의 최단(가까운 셋 + ODsay 출구), 질의 이름은 괄호와 「역」을 뗀 것", async () => {
    const deps = fakeDeps({
      first: briefing(300),
      docs: LINE_DOCS,
      byExit: new Map([
        ["1", briefing(150)],
        ["2", briefing(210)],
        ["3", briefing(400)],
        ["8", briefing(500)],
      ]),
    });
    expect(await chooseExit(target({ stationName: "등촌역" }), deps, OPTS)).toEqual({ exit: "1", source: "distance" });
    expect(deps.exits).toHaveBeenCalledWith("등촌", STATION);
    expect(deps.walk).toHaveBeenCalledWith(exitCoord(1), END);
    expect(deps.walk).toHaveBeenCalledTimes(1 + 4);
  });

  it("후보 경로가 역 안을 지나 다른 출구를 말하면 그 거리는 말한 출구의 것이다", async () => {
    const deps = fakeDeps({
      first: briefing(300),
      docs: LINE_DOCS,
      byExit: new Map([
        // 2번은 자기 좌표로는 210m, 1번 좌표에서 2번으로 나가는 길은 150m다. 3번 180m보다 짧은 것은 150m뿐이다.
        ["1", briefing(150, "등촌역 2번 출구까지 역사 내 이동")],
        ["2", briefing(210)],
        ["3", briefing(180)],
        ["8", briefing(500)],
      ]),
    });
    expect(await chooseExit(target(), deps, OPTS)).toEqual({ exit: "2", source: "distance" });
  });

  it("닫힌 출구(이름 뒤 「(임시폐쇄)」)는 후보가 아니다", async () => {
    const closed = { ...exitDoc("2", exitCoord(2), "9호선") };
    closed.place_name = `${closed.place_name}(임시폐쇄)`;
    const deps = fakeDeps({
      first: briefing(300),
      docs: [LINE_DOCS[0], closed, LINE_DOCS[2], LINE_DOCS[3]],
      byExit: new Map([
        ["1", briefing(250)],
        ["2", briefing(100)],
        ["3", briefing(400)],
        ["8", briefing(500)],
      ]),
    });
    expect(await chooseExit(target(), deps, OPTS)).toEqual({ exit: "1", source: "distance" });
    expect(deps.walk).not.toHaveBeenCalledWith(exitCoord(2), END);
  });

  it("ODsay 출구가 출구 목록에 없으면 재지 않고 ODsay 값이다", async () => {
    const deps = fakeDeps({
      first: briefing(300),
      docs: LINE_DOCS.slice(0, 3),
      byExit: new Map([
        ["1", briefing(150)],
        ["2", briefing(210)],
        ["3", briefing(400)],
      ]),
    });
    expect(await chooseExit(target(), deps, OPTS)).toEqual({ exit: "8", source: "odsay", reason: "odsayUnmeasured" });
    expect(deps.walk).toHaveBeenCalledTimes(1);
  });

  it("동률은 ODsay 출구, 그다음 번호가 작은 쪽", async () => {
    const tie = fakeDeps({
      first: briefing(300),
      docs: LINE_DOCS,
      byExit: new Map([
        ["1", briefing(200)],
        ["2", briefing(300)],
        ["3", briefing(300)],
        ["8", briefing(200)],
      ]),
    });
    expect(await chooseExit(target(), tie, OPTS)).toEqual({ exit: "8", source: "distance" });
    const noOdsay = fakeDeps({
      first: briefing(300),
      docs: LINE_DOCS,
      byExit: new Map([
        ["1", briefing(250)],
        ["2", briefing(200)],
        ["3", briefing(200)],
        ["8", briefing(500)],
      ]),
    });
    expect(await chooseExit(target(), noOdsay, OPTS)).toEqual({ exit: "2", source: "distance" });
  });

  it("다른 노선 출구는 거른다", async () => {
    const docs = [...LINE_DOCS.slice(0, 3), exitDoc("8", exitCoord(8), "9호선"), exitDoc("4", exitCoord(4), "5호선")];
    const deps = fakeDeps({
      first: briefing(300),
      docs,
      byExit: new Map([
        ["1", briefing(300)],
        ["2", briefing(300)],
        ["3", briefing(300)],
        ["8", briefing(100)],
      ]),
    });
    expect(await chooseExit(target(), deps, OPTS)).toEqual({ exit: "8", source: "distance" });
    expect(deps.walk).not.toHaveBeenCalledWith(exitCoord(4), END);
  });

  it("① 실패·경로 없음·상한 초과는 ODsay", async () => {
    for (const first of [new Error("HTTP 500"), null]) {
      const deps = fakeDeps({ first, docs: LINE_DOCS });
      expect((await chooseExit(target(), deps, OPTS)).exit).toBe("8");
      expect(deps.exits).not.toHaveBeenCalled();
    }
    const hang: ExitChoiceDeps = { walk: () => new Promise(() => {}), exits: vi.fn() };
    expect(await chooseExit(target(), hang, OPTS)).toEqual({ exit: "8", source: "odsay", reason: "timeout" });
  });

  it("② 출구 0·출구 조회 실패·후보 일부 실패·후보 상한 초과는 ODsay", async () => {
    const cases: Array<Parameters<typeof fakeDeps>[0]> = [
      { first: briefing(300), docs: [] },
      { first: briefing(300), docs: [exitDoc("4", exitCoord(4), "5호선")] },
      { first: briefing(300), docs: new Error("HTTP 429") },
      {
        first: briefing(300),
        docs: LINE_DOCS,
        byExit: new Map<string, WalkRouteBriefing | Error>([["1", briefing(100)], ["2", new Error("HTTP 500")], ["3", briefing(300)], ["8", briefing(300)]]),
      },
      {
        first: briefing(300),
        docs: LINE_DOCS,
        byExit: new Map<string, WalkRouteBriefing | null>([["1", briefing(100)], ["2", null], ["3", briefing(300)], ["8", briefing(300)]]),
      },
      {
        first: briefing(300),
        docs: LINE_DOCS,
        byExit: new Map<string, WalkRouteBriefing | "hang">([["1", briefing(100)], ["2", "hang"], ["3", briefing(300)], ["8", briefing(300)]]),
      },
    ];
    for (const c of cases) {
      const r = await chooseExit(target(), fakeDeps(c), OPTS);
      expect(r).toMatchObject({ exit: "8", source: "odsay" });
    }
  });

  it("주입이 동기로 throw해도 throw하지 않는다", async () => {
    const boom: ExitChoiceDeps = {
      walk: () => {
        throw new Error("sync");
      },
      exits: () => {
        throw new Error("sync");
      },
    };
    await expect(chooseExit(target(), boom, OPTS)).resolves.toMatchObject({ exit: "8", source: "odsay" });
    const firstOk: ExitChoiceDeps = {
      walk: async () => briefing(100),
      exits: () => {
        throw new Error("sync");
      },
    };
    await expect(chooseExit(target(), firstOk, OPTS)).resolves.toMatchObject({ exit: "8", source: "odsay" });
  });
});

function subwayRoute(routeKey: string, exit: { board?: string; alight?: string }): TransitRoute {
  return {
    summary: { totalMinutes: 20, fare: 1500, transfers: 0, walkMinutes: 5 },
    routeKey,
    legs: [
      { mode: "walk", minutes: 3, distanceMeters: 200 },
      { mode: "subway", lineName: "수도권 9호선", fromName: "가양", toName: "등촌", minutes: 10, exit },
      { mode: "walk", minutes: 2, distanceMeters: 300 },
    ],
  };
}

const ENDS = { origin: { lat: 37.56, lng: 126.85 }, dest: END };

function tableFor(routeKeys: string[]): ExitTargetTable {
  return new Map(
    routeKeys.map((k) => [
      exitTargetKey(k, 1),
      [{ side: "alight" as const, stationName: "등촌", lineName: "수도권 9호선", station: STATION, endpoint: "dest" as const, odsayExit: "8" }],
    ]),
  );
}

describe("applyExitChoice — 응답에 실리는 경로", () => {
  const LIMITS = { walkTimeoutMs: 50, stageTimeoutMs: 200 };

  it("같은 역·끝점 두 경로는 조회 한 번이고 둘 다 바뀐다, exit 말고는 같다", async () => {
    const deps = fakeDeps({ first: briefing(300, "등촌역 1번 출구까지 역사 내 이동") });
    const routes = [subwayRoute("p0", { alight: "8" }), subwayRoute("p1", { alight: "8" })];
    const out = await applyExitChoice(routes, tableFor(["p0", "p1"]), ENDS, deps, LIMITS);
    expect(deps.walk).toHaveBeenCalledTimes(1);
    expect(deps.walk).toHaveBeenCalledWith(STATION, END);
    expect(out.routes.map((r) => r.legs[1].exit)).toEqual([{ alight: "1" }, { alight: "1" }]);
    expect(out.routes[0]).toEqual({ ...routes[0], legs: [routes[0].legs[0], { ...routes[0].legs[1], exit: { alight: "1" } }, routes[0].legs[2]] });
    expect(out.stats).toMatchObject({ judged: 1, kakao: 1, distance: 0, odsay: 0, walkCalls: 1, exitLookups: 0 });
    expect(routes[0].legs[1].exit).toEqual({ alight: "8" });
  });

  it("단계 상한을 넘긴 출구는 ODsay 값이다", async () => {
    const deps: ExitChoiceDeps = { walk: () => new Promise(() => {}), exits: vi.fn() };
    const routes = [subwayRoute("p0", { alight: "8" })];
    const out = await applyExitChoice(routes, tableFor(["p0"]), ENDS, deps, { walkTimeoutMs: 1000, stageTimeoutMs: 20 });
    expect(out.routes[0]).toBe(routes[0]);
    expect(out.decisions[0].choice).toEqual({ exit: "8", source: "odsay", reason: "timeout" });
    expect(out.stats).toMatchObject({ judged: 1, odsay: 1 });
  });

  it("표의 자리와 구간의 값이 어긋나면 판정하지 않는다", async () => {
    const deps = fakeDeps({ first: briefing(300, "등촌역 1번 출구까지 역사 내 이동") });
    const routes = [subwayRoute("p0", { alight: "5" })];
    const out = await applyExitChoice(routes, tableFor(["p0"]), ENDS, deps, LIMITS);
    expect(deps.walk).not.toHaveBeenCalled();
    expect(out.routes[0]).toBe(routes[0]);
    expect(out.stats.judged).toBe(0);
  });
});
