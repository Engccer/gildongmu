import { describe, expect, it, vi } from "vitest";

vi.mock("@vercel/blob", () => ({ get: vi.fn() }));
vi.mock("../../env", () => ({ env: {}, hasNaviApartments: vi.fn(() => false) }));

import { hasNaviApartments } from "../../env";
import { createNaviApartmentStore, type ApartmentIndex, type ApartmentRow } from "../navi-apartments";
import { outingApartmentFinder, toOutingApartment } from "../surroundings";

/** 서울시청 앞 공개 좌표 기준 합성 단지. 이름은 지어낸 것이다(실제 단지와 무관). */
const LAT = 37.5663;
const LNG = 126.9779;
const M = 1 / 111_320;
const at = (north: number, east = 0): [number, number] => [
  LAT + north * M,
  LNG + east / (111_320 * Math.cos((LAT * Math.PI) / 180)),
];

const INDEX: ApartmentIndex = {
  "11140": [LAT - 0.01, LNG - 0.01, LAT + 0.01, LNG + 0.01],
  "11110": [LAT + 0.004, LNG - 0.01, LAT + 0.02, LNG + 0.01], // 북쪽 445m부터 — 반경 500m가 걸친다
  "26110": [35.0, 129.0, 35.1, 129.1], // 멀다
};
const SHARDS: Record<string, ApartmentRow[]> = {
  "11140": [
    ["가나아파트", 1, [at(300), at(120, 40), at(200, 80)]],
    ["다라아파트", 0, [at(450, -30)]],
    ["마바아파트", 1, [at(800)]],
  ],
  "11110": [["사아아파트", 1, [at(480)]]],
  "26110": [],
};

function store(fail: string[] = []) {
  const load = vi.fn(async (path: string) => {
    if (fail.includes(path)) return null;
    if (path === "index.json") return INDEX;
    return SHARDS[path.replace(".json", "")] ?? null;
  });
  return { find: createNaviApartmentStore(load), load };
}

describe("navi-apartments 저장소", () => {
  it("반경에 걸친 조각만 읽고, 가장 가까운 점이 500m 안인 단지만 준다", async () => {
    const { find, load } = store();
    const out = await find(LAT, LNG);
    expect(out.map((a) => a.name).sort()).toEqual(["가나아파트", "다라아파트", "사아아파트"]);
    expect(load.mock.calls.map((c) => c[0]).sort()).toEqual(["11110.json", "11140.json", "index.json"]);
    const ga = out.find((a) => a.name === "가나아파트")!;
    expect(Math.round(ga.distanceMeters)).toBe(126);
    expect(ga.points).toHaveLength(3);
    expect(ga.large).toBe(true);
    expect(out.find((a) => a.name === "다라아파트")!.large).toBe(false);
  });

  it("조각은 인스턴스에 남는다(다음 조회는 읽지 않는다)", async () => {
    const { find, load } = store();
    await find(LAT, LNG);
    await find(LAT, LNG);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("조각 하나라도 읽지 못하면 throw(부분 결과로 「없음」을 단정하지 않는다), 실패는 기억하지 않는다", async () => {
    const failing = store(["11110.json"]);
    await expect(failing.find(LAT, LNG)).rejects.toThrow("아파트 조각 읽기 실패");
    await expect(store(["index.json"]).find(LAT, LNG)).rejects.toThrow("아파트 색인 읽기 실패");
    await expect(failing.find(LAT, LNG)).rejects.toThrow();
    expect(failing.load.mock.calls.filter((c) => c[0] === "11110.json")).toHaveLength(2);
  });

  it("반경 안에 단지가 없으면 빈 배열(「없음」)", async () => {
    const { find } = store();
    expect(await find(35.05, 129.05)).toEqual([]);
  });
});

describe("toOutingApartment", () => {
  it("분류 apartment, 거리·방위·대표 좌표는 가장 가까운 점, 점들과 큰 단지를 싣는다", () => {
    const item = toOutingApartment(
      { id: "11140-0", name: "가나아파트", large: true, points: [at(300), at(120, 40)], distanceMeters: 126.4, nearest: at(120, 40) },
      LAT,
      LNG,
    );
    expect(item).toMatchObject({
      id: "apt-11140-0",
      name: "가나아파트",
      category: "apartment",
      categoryRaw: "부동산 > 주거시설 > 아파트",
      distanceMeters: 126,
      bearing: "n",
      large: true,
      roadAddress: null,
    });
    expect(item.points).toHaveLength(2);
    expect([item.lat, item.lng]).toEqual(at(120, 40));
  });
});

describe("outingApartmentFinder", () => {
  it("스위치가 꺼져 있으면 원천이 없다", () => {
    vi.mocked(hasNaviApartments).mockReturnValue(false);
    expect(outingApartmentFinder()).toBeNull();
    vi.mocked(hasNaviApartments).mockReturnValue(true);
    expect(outingApartmentFinder()).not.toBeNull();
  });
});
