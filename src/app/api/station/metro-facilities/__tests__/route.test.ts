import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import type { SeoulMetroFacilities } from "@/lib/types";

vi.mock("@/lib/providers/seoul-metro-facilities", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/providers/seoul-metro-facilities")>()),
  fetchSeoulMetroFacilities: vi.fn(),
}));

import { GET } from "../route";
import { fetchSeoulMetroFacilities } from "@/lib/providers/seoul-metro-facilities";

const req = (q: Record<string, string>) =>
  new NextRequest(`http://x/api/station/metro-facilities?${new URLSearchParams(q)}`);

const base = { location: undefined, floors: undefined, operatingStatus: undefined, detail: undefined };

/** 환승역 음성유도기 2건(5호선·표 밖 노선) + 노선 없는 엘리베이터 1건. */
const FOUND: SeoulMetroFacilities = {
  stationName: "천호",
  line: "5호선",
  groups: [
    {
      kind: "elevator",
      facilities: [{ ...base, name: "승강기)엘리베이터-천호 1호기", location: "1번 출구" }],
    },
    {
      kind: "voiceGuide",
      facilities: [
        { ...base, name: "3번 출구 5호선", parts: { location: "3번 출구", line: "5" } },
        { ...base, name: "7번 출구 99호선", parts: { location: "7번 출구", line: "99" } },
      ],
    },
  ],
};

/**
 * E27 잔여 — `lang`. 미지정·ko는 byte-identical, en은 `parts.lineEn`만 additive, 표 미스는 부재, 미지 값 400.
 */
describe("GET /api/station/metro-facilities — lang", () => {
  it("ko·미지정은 동일 본문이고 lineEn이 없다", async () => {
    vi.mocked(fetchSeoulMetroFacilities).mockResolvedValue(FOUND);
    const ko = await (await GET(req({ station: "천호역" }))).json();
    const ko2 = await (await GET(req({ station: "천호역", lang: "ko" }))).json();
    expect(JSON.stringify(ko2)).toBe(JSON.stringify(ko));
    expect(JSON.stringify(ko)).toBe(JSON.stringify({ facilities: FOUND }));
    expect(JSON.stringify(ko)).not.toContain("lineEn");
    expect(JSON.stringify(ko)).not.toContain("nameEn");
  });

  it("en은 표에 있는 노선만 parts.lineEn을 싣고 나머지 필드는 불변", async () => {
    vi.mocked(fetchSeoulMetroFacilities).mockResolvedValue(FOUND);
    const en = (await (await GET(req({ station: "천호역", lang: "en" }))).json()) as {
      facilities: SeoulMetroFacilities;
    };
    const guides = en.facilities.groups[1].facilities;
    expect(guides[0].parts).toEqual({ location: "3번 출구", line: "5", lineEn: "Line 5" });
    expect(guides[0].name).toBe("3번 출구 5호선");
    // 표 미스는 부재(거짓 영문보다 부재) — 소비자는 종전 조립으로 떨어진다.
    expect(guides[1].parts).toEqual({ location: "7번 출구", line: "99" });
    // 9종 그룹은 시설 이름의 영문(E94)만 더하고 나머지 필드는 그대로다.
    expect(en.facilities.groups[0].facilities[0]).toEqual({
      ...FOUND.groups[0].facilities[0],
      nameEn: "Elevator",
    });
    // 음성유도기 이름은 위치 원문이라 표를 타지 않는다.
    expect(guides[0]).not.toHaveProperty("nameEn");
    // 입력을 변형하지 않는다(en 투영이 provider 반환값을 건드리면 같은 프로세스의 ko 응답이 오염된다).
    expect(FOUND.groups[1].facilities[0].parts).not.toHaveProperty("lineEn");
  });

  it("미커버 역은 en에서도 facilities:null", async () => {
    vi.mocked(fetchSeoulMetroFacilities).mockResolvedValue(null);
    const en = await (await GET(req({ station: "없는역", lang: "en" }))).json();
    expect(en.facilities).toBeNull();
  });

  it("미지 lang은 400", async () => {
    expect((await GET(req({ station: "천호역", lang: "jp" }))).status).toBe(400);
  });
});

/** E94 — 화장실 종류와 시설 이름의 영문. 표 미스는 부재(한국어 원문으로 떨어진다). */
describe("GET /api/station/metro-facilities — 시설 이름·화장실 종류 en", () => {
  const RESTROOM: SeoulMetroFacilities = {
    stationName: "서울역",
    line: "1호선",
    groups: [
      {
        kind: "restroom",
        facilities: [
          {
            ...base,
            name: "건축)대합실화장실-서울역(1)",
            location: "대합실",
            floors: "B1",
            detail: "일반(남,여) / 교통약자(남,여) · 휠체어 접근 가능",
            parts: { restroomType: "일반(남,여) / 교통약자(남,여)", wheelchairAccessible: true },
          },
          { ...base, name: "건축)새화장실-서울역(1)", location: "대합실", floors: "옥상", parts: { restroomType: "새 종류" } },
        ],
      },
      // 휠체어리프트는 위치 필드가 없어 이름 꼬리가 유일한 위치라 종류만 옮기고 꼬리는 남긴다.
      { kind: "wheelchairLift", facilities: [{ ...base, name: "승강기)휠체어리프트-신당(6) 내부1" }] },
    ],
  };

  it("en은 nameEn·restroomTypeEn을 더하고 표에 없는 값은 부재", async () => {
    vi.mocked(fetchSeoulMetroFacilities).mockResolvedValue(RESTROOM);
    const en = (await (await GET(req({ station: "서울역", lang: "en" }))).json()) as {
      facilities: SeoulMetroFacilities;
    };
    const [known, unknown] = en.facilities.groups[0].facilities;
    expect(known.nameEn).toBe("Concourse restroom");
    expect(known.parts?.restroomTypeEn).toBe("Men's and women's, accessible men's and women's");
    expect(known.floorsEn).toBe("Basement 1");
    expect(known.floors).toBe("B1");
    expect(known.detail).toBe(RESTROOM.groups[0].facilities[0].detail);
    // 위치 「대합실」은 꼴이 정해진 값이라 옮기고(e94h), 표에 없는 화장실 종류·층은 부재로 남는다.
    expect(unknown).toEqual({ ...RESTROOM.groups[0].facilities[1], locationEn: "Concourse" });
    expect(en.facilities.groups[1].facilities[0]).toEqual({ ...RESTROOM.groups[1].facilities[0], nameEn: "Wheelchair lift, 신당(6) 내부1" });
  });

  it("en은 꼴이 정해진 위치(locationEn)와 에스컬레이터 방향(detailEn)을 더하고 자유 문장은 부재 (E94 e94h)", async () => {
    vi.mocked(fetchSeoulMetroFacilities).mockResolvedValue({
      stationName: "서울역",
      line: "1호선",
      groups: [
        {
          kind: "elevator",
          facilities: [
            { ...base, name: "승강기)엘리베이터-서울역 내부1", location: "시청 방면5-1,남영 방면6-4" },
            { ...base, name: "승강기)엘리베이터-서울역 외부1", location: "3번 출입구" },
          ],
        },
        {
          kind: "escalator",
          facilities: [{ ...base, name: "승강기)에스컬레이터-서울역 하행1", location: "4번 출입구", detail: "하행" }],
        },
        { kind: "signLangPhone", facilities: [{ ...base, name: "수어영상전화기", location: "고객안전실" }] },
        {
          kind: "restroom",
          facilities: [{ ...base, name: "건축)대합실화장실-서울역(1)", location: "지하1층 2번 출입구 부근" }],
        },
        // 음성유도기 위치는 자유 문장이라 옮기지 않는다(9종 그룹만).
        { kind: "voiceGuide", facilities: [{ ...base, name: "3번 출입구", parts: { location: "3번 출입구" } }] },
      ],
    });
    const en = (await (await GET(req({ station: "서울역", lang: "en" }))).json()) as {
      facilities: SeoulMetroFacilities;
    };
    const [elevator, escalator, phone, restroom, voice] = en.facilities.groups.map((g) => g.facilities);
    expect(elevator.map((x) => x.locationEn)).toEqual([
      "at door 5-1 toward City Hall and door 6-4 toward Namyeong",
      "Exit 3",
    ]);
    expect(escalator[0]).toMatchObject({ locationEn: "Exit 4", detail: "하행", detailEn: "Going down" });
    expect(phone[0].locationEn).toBe("Customer safety office");
    expect(restroom[0].locationEn).toBeUndefined();
    expect(restroom[0].location).toBe("지하1층 2번 출입구 부근");
    expect(voice[0].locationEn).toBeUndefined();
  });

  it("ko는 종전과 같다", async () => {
    vi.mocked(fetchSeoulMetroFacilities).mockResolvedValue(RESTROOM);
    const ko = await (await GET(req({ station: "서울역" }))).json();
    expect(JSON.stringify(ko)).toBe(JSON.stringify({ facilities: RESTROOM }));
  });
});

/** A88 — 선택 `lat`·`lng`는 역 좌표로 provider에 넘기고, 빠지거나 반쪽이면 좌표 없는 요청이다(400 아님). */
describe("GET /api/station/metro-facilities — 역 좌표(A88)", () => {
  it("둘 다 오면 provider에 near로 넘긴다", async () => {
    vi.mocked(fetchSeoulMetroFacilities).mockResolvedValue(null);
    const res = await GET(req({ station: "송정", lat: "35.1878", lng: "129.2021" }));
    expect(res.status).toBe(200);
    expect(vi.mocked(fetchSeoulMetroFacilities)).toHaveBeenLastCalledWith("송정", { lat: 35.1878, lng: 129.2021 });
  });

  it("반쪽·빈 값이면 near 없이 부른다", async () => {
    vi.mocked(fetchSeoulMetroFacilities).mockResolvedValue(null);
    expect((await GET(req({ station: "송정", lat: "35.1878" }))).status).toBe(200);
    expect(vi.mocked(fetchSeoulMetroFacilities)).toHaveBeenLastCalledWith("송정", undefined);
    expect((await GET(req({ station: "송정", lat: "", lng: "" }))).status).toBe(200);
    expect(vi.mocked(fetchSeoulMetroFacilities)).toHaveBeenLastCalledWith("송정", undefined);
  });
});
