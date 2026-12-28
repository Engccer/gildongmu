import { describe, it, expect, vi, beforeEach } from "vitest";
import { englishAddressOf, enrichEnglishAddresses } from "../providers/places";
import { geocodeEnglishAddress } from "../providers/ncp-geocode";
import { geocodeEnglishAddressJuso } from "../providers/juso-address";
import { hasJusoKey, hasNcpMapsKeys } from "../env";
import type { Place } from "../types";

// places.ts가 ../env에서 import하는 모든 게이트를 명시적으로 mock한다
// (auto-mock 부작용 회피). enrich는 hasJusoKey·hasNcpMapsKeys만 쓴다.
vi.mock("../providers/ncp-geocode");
vi.mock("../providers/juso-address");
vi.mock("../env", () => ({
  hasJusoKey: vi.fn(),
  hasNcpMapsKeys: vi.fn(),
  hasKakaoKey: vi.fn(() => false),
  hasNaverLocalKeys: vi.fn(() => false),
  hasTourApiKey: vi.fn(() => false),
  env: {},
}));

const ncpMock = vi.mocked(geocodeEnglishAddress);
const jusoMock = vi.mocked(geocodeEnglishAddressJuso);
const hasJuso = vi.mocked(hasJusoKey);
const hasNcp = vi.mocked(hasNcpMapsKeys);

function place(over: Partial<Place> & Pick<Place, "id">): Place {
  return {
    name: "",
    category: "",
    address: "지번주소",
    roadAddress: "서울 중구 세종대로 110",
    lat: 37.5,
    lng: 127.0,
    ...over,
  };
}

describe("enrichEnglishAddresses 폴백 체인 (juso 우선 → NCP)", () => {
  beforeEach(() => {
    ncpMock.mockReset();
    jusoMock.mockReset();
    hasJuso.mockReset();
    hasNcp.mockReset();
  });

  it("juso 키 있고 juso 성공 → juso 영문주소, NCP 미호출", async () => {
    hasJuso.mockReturnValue(true);
    hasNcp.mockReturnValue(true);
    jusoMock.mockResolvedValue("110 Sejong-daero, Jung-gu, Seoul");

    const [out] = await enrichEnglishAddresses([place({ id: "kakao-1" })]);

    expect(jusoMock).toHaveBeenCalledWith("서울 중구 세종대로 110");
    expect(ncpMock).not.toHaveBeenCalled();
    expect(out.englishAddress).toBe("110 Sejong-daero, Jung-gu, Seoul");
  });

  it("juso null → NCP 폴백 성공", async () => {
    hasJuso.mockReturnValue(true);
    hasNcp.mockReturnValue(true);
    jusoMock.mockResolvedValue(null);
    ncpMock.mockResolvedValue("161, Sajik-ro, Jongno-gu, Seoul");

    const [out] = await enrichEnglishAddresses([place({ id: "kakao-1" })]);

    expect(jusoMock).toHaveBeenCalled();
    expect(ncpMock).toHaveBeenCalledWith("서울 중구 세종대로 110");
    expect(out.englishAddress).toBe("161, Sajik-ro, Jongno-gu, Seoul");
  });

  it("juso·NCP 둘 다 null → 한글 주소 유지", async () => {
    hasJuso.mockReturnValue(true);
    hasNcp.mockReturnValue(true);
    jusoMock.mockResolvedValue(null);
    ncpMock.mockResolvedValue(null);

    const [out] = await enrichEnglishAddresses([place({ id: "kakao-1" })]);

    expect(out.englishAddress).toBeUndefined();
    expect(out.roadAddress).toBe("서울 중구 세종대로 110");
  });

  it("juso 키 없음 → juso 미호출, NCP만 사용", async () => {
    hasJuso.mockReturnValue(false);
    hasNcp.mockReturnValue(true);
    ncpMock.mockResolvedValue("161, Sajik-ro");

    const [out] = await enrichEnglishAddresses([place({ id: "kakao-1" })]);

    expect(jusoMock).not.toHaveBeenCalled();
    expect(ncpMock).toHaveBeenCalled();
    expect(out.englishAddress).toBe("161, Sajik-ro");
  });

  it("juso 키만 있고 NCP 키 없음 → juso 성공 시 NCP 미호출", async () => {
    hasJuso.mockReturnValue(true);
    hasNcp.mockReturnValue(false);
    jusoMock.mockResolvedValue("110 Sejong-daero");

    const [out] = await enrichEnglishAddresses([place({ id: "kakao-1" })]);

    expect(out.englishAddress).toBe("110 Sejong-daero");
    expect(ncpMock).not.toHaveBeenCalled();
  });

  it("juso 키만 있고 juso null → NCP 키 없으면 한글 유지(NCP 미호출)", async () => {
    hasJuso.mockReturnValue(true);
    hasNcp.mockReturnValue(false);
    jusoMock.mockResolvedValue(null);

    const [out] = await enrichEnglishAddresses([place({ id: "kakao-1" })]);

    expect(out.englishAddress).toBeUndefined();
    expect(ncpMock).not.toHaveBeenCalled();
  });

  it("TourAPI 카드(kakao- 아님)는 변환하지 않고 그대로 둔다", async () => {
    hasJuso.mockReturnValue(true);
    hasNcp.mockReturnValue(true);

    const [out] = await enrichEnglishAddresses([place({ id: "tour-1" })]);

    expect(jusoMock).not.toHaveBeenCalled();
    expect(ncpMock).not.toHaveBeenCalled();
    expect(out.englishAddress).toBeUndefined();
  });
});

describe("englishAddressOf는 번지가 있는 주소만 묻는다", () => {
  beforeEach(() => {
    jusoMock.mockReset().mockResolvedValue("ENG");
    ncpMock.mockReset().mockResolvedValue("ENG");
    hasJuso.mockReset().mockReturnValue(true);
    hasNcp.mockReset().mockReturnValue(true);
  });

  // 실호출 2026-12-28: 앞의 둘은 그 마을 첫 건물의 주소(「18-1 Bangpohang-gil…」)가 돌아왔다.
  it.each([
    "충청남도 태안군 안면읍 승언리",
    "충청북도 단양군 영춘면 하리",
    "강원특별자치도 강릉시 창해로",
    "강원특별자치도 강릉시 창해로350번길",
    "서울특별시 종로구 종로1가",
    "전북특별자치도 전주시 완산구 풍남동3가 (학동 17) 2층",
  ])("%s → 묻지 않고 null", async (address) => {
    expect(await englishAddressOf(address)).toBeNull();
    expect(jusoMock).not.toHaveBeenCalled();
    expect(ncpMock).not.toHaveBeenCalled();
  });

  it.each([
    "부산광역시 해운대구 해운대해변로 257 (우동) 202호",
    "서울특별시 강북구 4.19로2길 1-2 (수유동) 1층",
    "전북특별자치도 전주시 완산구 풍남동3가 26-5 라한호텔 전주",
    "경상북도 경주시 진현동 산 15",
    "경상북도 경주시 진현동 산15",
    "충청남도 태안군 안면읍 승언리 339번지",
    "서울특별시 중구 세종대로 110(태평로1가)",
    "서울특별시 강남구 강남대로 지하396",
  ])("%s → 묻는다", async (address) => {
    expect(await englishAddressOf(address)).toBe("ENG");
    expect(jusoMock).toHaveBeenCalledWith(address);
  });
});
