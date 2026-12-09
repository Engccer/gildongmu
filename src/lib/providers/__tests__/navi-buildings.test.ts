import { describe, expect, it, vi } from "vitest";
import { createNaviBuildingStore, NAVI_SHARD_CACHE_MAX, type ShardMap } from "../navi-buildings";
import type { RoadKey } from "../kakao-address";

// E18 spec §4: 시군구 조각을 읽어 같은 주소의 건물 행을 준다. 좌표는 지어낸 값이다.
const key: RoadKey = { sigungu: "11110", road: "가상길", underground: false, bon: "48", bu: "0" };
const shard: ShardMap = {
  "가상길|0|48|0": [
    ["가상청사", 37.5, 127.0],
    ["", 37.5, 127.0],
  ],
  "가상길|1|48|0": [["가상지하상가", 37.5002, 127.0002]],
};

describe("createNaviBuildingStore", () => {
  it("주소가 맞는 행을 준다", async () => {
    const find = createNaviBuildingStore(async () => shard);
    expect(await find(key)).toEqual([
      { name: "가상청사", lat: 37.5, lng: 127.0 },
      { name: "", lat: 37.5, lng: 127.0 },
    ]);
  });

  it("지하 주소는 지하 행만", async () => {
    const find = createNaviBuildingStore(async () => shard);
    expect(await find({ ...key, underground: true })).toEqual([
      { name: "가상지하상가", lat: 37.5002, lng: 127.0002 },
    ]);
  });

  it("읽기 실패는 null, 조각 없음은 빈 배열", async () => {
    expect(await createNaviBuildingStore(async () => null)(key)).toBeNull();
    expect(await createNaviBuildingStore(async () => ({}))(key)).toEqual([]);
  });

  it("같은 시군구는 한 번만 읽는다", async () => {
    const load = vi.fn(async () => shard);
    const find = createNaviBuildingStore(load);
    await find(key);
    await find({ ...key, bon: "50" });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("상한을 넘으면 가장 오래 안 쓴 조각을 버린다", async () => {
    const load = vi.fn(async () => shard);
    const find = createNaviBuildingStore(load);
    for (let i = 0; i <= NAVI_SHARD_CACHE_MAX; i++) await find({ ...key, sigungu: String(10000 + i) });
    expect(load).toHaveBeenCalledTimes(NAVI_SHARD_CACHE_MAX + 1);
    await find({ ...key, sigungu: "10000" }); // 첫 조각은 밀려났다
    expect(load).toHaveBeenCalledTimes(NAVI_SHARD_CACHE_MAX + 2);
    await find({ ...key, sigungu: String(10000 + NAVI_SHARD_CACHE_MAX) }); // 최근 조각은 남았다
    expect(load).toHaveBeenCalledTimes(NAVI_SHARD_CACHE_MAX + 2);
  });

  it("같은 시군구를 동시에 물으면 한 번만 읽는다", async () => {
    let release!: (v: ShardMap) => void;
    const load = vi.fn(() => new Promise<ShardMap>((r) => (release = r)));
    const find = createNaviBuildingStore(load);
    const both = Promise.all([find(key), find({ ...key, bon: "50" })]);
    release(shard);
    const [a, b] = await both;
    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toHaveLength(2);
    expect(b).toEqual([]);
  });

  it("읽기 실패는 기억하지 않는다", async () => {
    const load = vi.fn<() => Promise<ShardMap | null>>().mockResolvedValueOnce(null).mockResolvedValueOnce(shard);
    const find = createNaviBuildingStore(load);
    expect(await find(key)).toBeNull();
    expect(await find(key)).toHaveLength(2);
  });
});
