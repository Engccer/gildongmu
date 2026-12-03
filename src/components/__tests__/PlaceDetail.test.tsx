// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// 로케일은 테스트가 바꿔 끼운다(A28 분류 영문화 케이스) — 기본 ko.
const localeState = vi.hoisted(() => ({ locale: "ko" }));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  // DistanceBeacon(useRouteGuide)이 상세 안내 ko 게이트에 쓴다.
  useLocale: () => localeState.locale,
}));
vi.mock("@/lib/station-match", () => ({ isStation: () => false }));
vi.mock("../RouteLinks", () => ({ RouteLinks: () => null }));
vi.mock("../StationMeta", () => ({ StationMeta: () => null }));
vi.mock("../StationFacilities", () => ({ StationFacilities: () => null }));
vi.mock("../SeoulMetroFacilities", () => ({ SeoulMetroFacilities: () => null }));
vi.mock("../SeoulSubwayArrival", () => ({ SeoulSubwayArrival: () => null }));
vi.mock("../BusArrivals", () => ({ BusArrivals: () => null }));
vi.mock("../BikeStations", () => ({ BikeStations: () => null }));
vi.mock("../LocalConditions", () => ({ LocalConditions: () => null }));
vi.mock("../BarrierFreeInfo", () => ({ BarrierFreeInfo: () => null }));
vi.mock("../chat/ChatOverlay", () => ({ ChatOverlay: () => null }));

import { PlaceDetail } from "../PlaceDetail";
import type { Place } from "@/lib/types";

const place = {
  id: "place-1",
  name: "경복궁 관훈점",
  category: "음식점 > 한식",
  address: "서울 종로구 관훈동 198-42",
  roadAddress: "서울 종로구 인사동5길 38",
  englishAddress: "38 Insadong 5-gil, Jongno-gu, Seoul",
  lat: 37.5725,
  lng: 126.9842,
  phone: "02-722-7713",
};

function renderDetail(overrides: Partial<Place> = {}) {
  return render(
    <PlaceDetail
      place={{ ...place, ...overrides }}
      canShowBus={false}
      canShowBike={false}
      canShowSubway={false}
      canShowAir={false}
      canShowBarrierFree={false}
      onBack={() => {}}
    />,
  );
}

function mockClipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  return writeText;
}

afterEach(cleanup);

describe("PlaceDetail 주소 복사", () => {
  it("주소 종류마다 텍스트와 전용 복사 버튼을 같은 반응형 블록에 묶는다", () => {
    renderDetail();
    const road = screen.getByText(`place.roadAddress ${place.roadAddress}`);
    const copyRoad = screen.getByRole("button", { name: "place.copyRoadAddress" });
    const addressRow = road.parentElement;

    expect(addressRow?.contains(copyRoad)).toBe(true);
    expect(addressRow?.classList.contains("flex")).toBe(true);
    expect(addressRow?.classList.contains("items-start")).toBe(true);
    expect(addressRow?.classList.contains("gap-2")).toBe(true);
    expect(addressRow?.classList.contains("w-fit")).toBe(true);
    expect(addressRow?.classList.contains("max-w-full")).toBe(true);
    expect(copyRoad.classList.contains("min-h-11")).toBe(true);
    expect(copyRoad.classList.contains("min-w-11")).toBe(true);
    expect(copyRoad.classList.contains("shrink-0")).toBe(true);
  });

  it("도로명·지번 주소를 각각 줄과 버튼으로 낸다", () => {
    renderDetail();
    expect(screen.getByText(`place.roadAddress ${place.roadAddress}`)).toBeTruthy();
    expect(screen.getByText(`place.jibunAddress ${place.address}`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "place.copyRoadAddress" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "place.copyJibunAddress" })).toBeTruthy();
  });

  it("빈 주소는 줄도 복사 버튼도 만들지 않는다", () => {
    renderDetail({ englishAddress: undefined, roadAddress: "" });
    expect(screen.queryByRole("button", { name: "place.copyEnglishAddress" })).toBeNull();
    expect(screen.queryByRole("button", { name: "place.copyRoadAddress" })).toBeNull();
    expect(screen.getByRole("button", { name: "place.copyJibunAddress" })).toBeTruthy();
  });

  it("주소 다음에 복사 버튼, 전화번호 순으로 읽히고 통지 영역은 하나뿐이다", () => {
    const { container } = renderDetail();
    const road = screen.getByText(`place.roadAddress ${place.roadAddress}`);
    const copyRoad = screen.getByRole("button", { name: "place.copyRoadAddress" });
    const phone = screen.getByText("02-722-7713").closest("p");
    expect(phone).toBeTruthy();

    expect(
      road.compareDocumentPosition(copyRoad) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      copyRoad.compareDocumentPosition(phone!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const liveRegions = container.querySelectorAll('[aria-live="polite"]');
    expect(liveRegions.length).toBe(1);
    // 통지 전용 영역 — 주소 줄을 감싸면 장소 전환 시 주소가 통째로 재낭독된다.
    expect(liveRegions[0].contains(road)).toBe(false);
    expect(liveRegions[0].textContent).toBe("");
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(screen.queryByText("place.addressCopied")).toBeNull();
  });

  it("도로명 버튼은 도로명을, 지번 버튼은 지번을 복사하고 각각 통지한다", async () => {
    const writeText = mockClipboard();
    renderDetail();

    fireEvent.click(screen.getByRole("button", { name: "place.copyRoadAddress" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(place.roadAddress);
      expect(screen.getByText("place.addressCopied").classList.contains("sr-only")).toBe(true);
    });

    fireEvent.click(screen.getByRole("button", { name: "place.copyJibunAddress" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(place.address);
      expect(screen.getByText("place.addressCopied").classList.contains("sr-only")).toBe(true);
    });
  });

  it("영문 주소가 있으면 영문 복사 버튼이 영문 주소를 복사한다", async () => {
    const writeText = mockClipboard();
    renderDetail();

    fireEvent.click(screen.getByRole("button", { name: "place.copyEnglishAddress" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(place.englishAddress);
    });
  });
});

describe("PlaceDetail 분류 줄의 언어 표기(A26)", () => {
  it("한국어 분류는 lang=\"ko\"(en 페이지에서 한국어 엔진으로 읽힌다)", () => {
    renderDetail();
    const line = screen.getByText(/음식점 > 한식/);
    expect(line.getAttribute("lang")).toBe("ko");
  });

  it("영문 분류(TourAPI en)는 lang을 달지 않는다", () => {
    renderDetail({ category: "Tourist Attractions" });
    const line = screen.getByText(/Tourist Attractions/);
    expect(line.hasAttribute("lang")).toBe(false);
  });

  // E94 웹 점검: 영문 TourAPI는 영어 주소를 도로명·지번 자리에 준다.
  it("한글 주소 줄은 lang=\"ko\", 영문 값이면 lang을 달지 않는다", () => {
    renderDetail({ roadAddress: "161 Sajik-ro, Jongno-gu, Seoul", englishAddress: undefined });
    expect(
      screen.getByText("place.roadAddress 161 Sajik-ro, Jongno-gu, Seoul").hasAttribute("lang"),
    ).toBe(false);
    expect(screen.getByText(`place.jibunAddress ${place.address}`).getAttribute("lang")).toBe("ko");
  });
});

describe("PlaceDetail 분류 영문화(A28)", () => {
  afterEach(() => {
    localeState.locale = "ko";
  });

  it("en + categoryEn: 영문 경로, lang 없음", () => {
    localeState.locale = "en";
    renderDetail({ category: "교육,학문 > 학교 > 중학교", categoryEn: "Education & Academia > School > Middle School" } as never);
    const line = screen.getByText(/Education & Academia > School > Middle School/);
    expect(line.hasAttribute("lang")).toBe(false);
    expect(screen.queryByText(/교육,학문/)).toBeNull();
  });

  it("en + categoryEn 부재: 한국어 원문 + lang=\"ko\"", () => {
    localeState.locale = "en";
    renderDetail({ category: "교육,학문 > 학교 > 중학교" });
    expect(screen.getByText(/교육,학문 > 학교 > 중학교/).getAttribute("lang")).toBe("ko");
  });

  it("ko: categoryEn이 있어도 원문", () => {
    renderDetail({ category: "교육,학문 > 학교 > 중학교", categoryEn: "Education & Academia > School > Middle School" } as never);
    expect(screen.getByText(/교육,학문 > 학교 > 중학교/)).toBeTruthy();
    expect(screen.queryByText(/Middle School/)).toBeNull();
  });
});

// E32: 길찾기 두 방향. 별개 버튼 = 별개 접근성 객체이고 서로 다른 끝을 채운다 —
// 한 버튼이 둘을 겸하면(모드 토글) 라벨이 동작의 범위를 말하지 못한다.
describe("PlaceDetail 길찾기 진입", () => {
  it("두 방향 버튼이 각각의 콜백을 부른다", () => {
    localeState.locale = "ko";
    const to = vi.fn();
    const from = vi.fn();
    render(
      <PlaceDetail
        place={place}
        canShowBus={false}
        canShowBike={false}
        canShowSubway={false}
        canShowAir={false}
        canShowBarrierFree={false}
        onOpenDirections={to}
        onOpenDirectionsFrom={from}
        onBack={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "directions.toHere" }));
    fireEvent.click(screen.getByRole("button", { name: "directions.fromHere" }));
    expect(to).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledTimes(1);
  });

  it("길찾기 게이트가 닫히면 두 버튼 다 없다", () => {
    localeState.locale = "ko";
    renderDetail();
    expect(screen.queryByRole("button", { name: "directions.toHere" })).toBeNull();
    expect(screen.queryByRole("button", { name: "directions.fromHere" })).toBeNull();
  });
});

describe("PlaceDetail — 서울시 표기사전 출처 문장(E94)", () => {
  afterEach(() => {
    localeState.locale = "ko";
  });
  const dict = { name: "서울특별시청", category: "공공,사회기관", nameRoman: "Seoul City Hall", nameRomanSource: "seoul-dictionary" as const };

  it("이름이 사전에서 왔으면 비-ko 화면 맨 끝에 한 줄", () => {
    localeState.locale = "en";
    const { container } = renderDetail(dict);
    const line = screen.getByText("place.seoulNamesSource");
    expect(line.tagName).toBe("P");
    expect(container.firstElementChild!.lastElementChild).toBe(line);
  });

  it("사전 이름이 아니거나 한국어 화면이면 그리지 않는다", () => {
    localeState.locale = "en";
    renderDetail({ ...dict, nameRomanSource: undefined });
    expect(screen.queryByText("place.seoulNamesSource")).toBeNull();
    cleanup();
    localeState.locale = "ko";
    renderDetail(dict);
    expect(screen.queryByText("place.seoulNamesSource")).toBeNull();
  });
});
