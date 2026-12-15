import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/nearby-overview", async (orig) => ({
  ...(await orig<typeof import("@/lib/nearby-overview")>()),
  assembleNearbyOverview: vi.fn(),
}));

import { GET } from "../route";
import { assembleNearbyOverview } from "@/lib/nearby-overview";

const mockAssemble = vi.mocked(assembleNearbyOverview);
const req = (qs: string) => new NextRequest(`http://x/api/nearby/overview${qs}`);

beforeEach(() => {
  mockAssemble.mockReset();
});

describe("GET /api/nearby/overview", () => {
  it("좌표 누락은 400 — (0,0)으로 흘려보내지 않는다", async () => {
    expect((await GET(req("?lng=127.0"))).status).toBe(400);
    expect(mockAssemble).not.toHaveBeenCalled();
  });

  it("한국 밖은 200 outOfCoverage (upstream 미호출)", async () => {
    const res = await GET(req("?lat=48.85&lng=2.35")); // 파리(bbox 밖 — 후쿠오카는 bbox 안, E19)
    expect(await res.json()).toEqual({ outOfCoverage: true });
    expect(mockAssemble).not.toHaveBeenCalled();
  });

  it("정상은 { data }", async () => {
    const data = { place: "x", radiusMeters: 1000, bullets: [{ kind: "transit", state: "ok", station: null, busStops: null }] };
    mockAssemble.mockResolvedValue({ overview: data, places: [] } as never);
    expect(await (await GET(req("?lat=37.5385&lng=127.143"))).json()).toEqual({ data });
  });

  it("전 키 부재여도 data는 null이 아니다 — 대중교통 불릿은 seed라 항상 있다", async () => {
    const data = { place: null, radiusMeters: 1000, bullets: [{ kind: "transit", state: "ok", station: null, busStops: null }] };
    mockAssemble.mockResolvedValue({ overview: data, places: [] } as never);
    expect(await (await GET(req("?lat=37.5385&lng=127.143"))).json()).toEqual({ data });
  });

  it("places=1(E65)만 상세 재료를 요청하고, 미지정은 종전 호출 그대로", async () => {
    mockAssemble.mockResolvedValue({ overview: { place: null, radiusMeters: 1000, bullets: [] }, places: [] } as never);
    await GET(req("?lat=37.5385&lng=127.143"));
    expect(mockAssemble).toHaveBeenLastCalledWith(37.5385, 127.143, false, false);
    await GET(req("?lat=37.5385&lng=127.143&places=1"));
    expect(mockAssemble).toHaveBeenLastCalledWith(37.5385, 127.143, true, false);
  });

  it("bars=1만 술집 항목을 요청한다 — 이미 배포된 CLI는 모르는 종류를 받으면 깨진다", async () => {
    mockAssemble.mockResolvedValue({ overview: { place: null, radiusMeters: 1000, bullets: [] }, places: [] } as never);
    await GET(req("?lat=37.5385&lng=127.143&bars=1"));
    expect(mockAssemble).toHaveBeenLastCalledWith(37.5385, 127.143, false, true);
    expect((await GET(req("?lat=37.5385&lng=127.143&bars=true"))).status).toBe(400);
  });

  it("places의 미지 값은 400(조용히 무시하지 않는다)", async () => {
    expect((await GET(req("?lat=37.5385&lng=127.143&places=true"))).status).toBe(400);
    expect(mockAssemble).not.toHaveBeenCalled();
  });

  // E94: 영어 화면의 둘러보기 노선 이름(W8)과 한눈에 보기에서 연 문화행사의 분류·자치구.
  const event = {
    id: "e", title: "t", category: "전시/미술", place: "p", district: "종로구", dateText: "d", timeText: "",
    isFree: true, target: "", lat: 37.57, lng: 126.97,
  };
  const withTerms = {
    place: null, radiusMeters: 1000,
    bullets: [
      { kind: "transit", state: "ok", station: { name: "시청", nameEn: "City Hall", line: "1호선", bearing: "s", distanceMeters: 15 }, busStops: null },
      { kind: "events", state: "ok", count: 1, countCapped: false, nearest: [{ name: "t", distanceMeters: 10, bearing: "n", event }] },
    ],
  };

  it("lang=en(E94)은 노선 lineEn과 행사 categoryEn·districtEn을 더하고 한국어 필드는 그대로 둔다", async () => {
    mockAssemble.mockResolvedValue({ overview: structuredClone(withTerms), places: [] } as never);
    const { data } = await (await GET(req("?lat=37.5658&lng=126.9779&places=1&lang=en"))).json();
    expect(data.bullets[0].station).toMatchObject({ line: "1호선", lineEn: "Line 1" });
    expect(data.bullets[1].nearest[0].event).toMatchObject({
      category: "전시/미술", categoryEn: "Exhibition and art", district: "종로구", districtEn: "Jongno-gu",
    });
  });

  it("lang 미지정·ko는 종전 응답 그대로, 미지 값은 400", async () => {
    mockAssemble.mockResolvedValue({ overview: structuredClone(withTerms), places: [] } as never);
    expect(await (await GET(req("?lat=37.5658&lng=126.9779&places=1"))).json()).toEqual({ data: withTerms });
    expect(await (await GET(req("?lat=37.5658&lng=126.9779&places=1&lang=ko"))).json()).toEqual({ data: withTerms });
    expect((await GET(req("?lat=37.5658&lng=126.9779&lang=fr"))).status).toBe(400);
  });

  it("표에 없는 노선은 lineEn 부재(한국어 원문으로 남는다)", async () => {
    const o = structuredClone(withTerms);
    o.bullets[0].station!.line = "없는선";
    mockAssemble.mockResolvedValue({ overview: o, places: [] } as never);
    const { data } = await (await GET(req("?lat=37.5658&lng=126.9779&lang=en"))).json();
    expect(data.bullets[0].station.lineEn).toBeUndefined();
  });

  it("조립 예외는 502", async () => {
    mockAssemble.mockRejectedValue(new Error("boom"));
    expect((await GET(req("?lat=37.5385&lng=127.143"))).status).toBe(502);
  });
});
