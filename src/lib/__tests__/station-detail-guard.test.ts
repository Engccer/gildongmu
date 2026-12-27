import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 역 장소 상세 개편(E44, spec docs/superpowers/specs/2026-09-17-station-detail-reorg-design.md)의 소스 가드.
 * 앱 타깃엔 뷰 테스트 레인이 없어 구조를 소스로 잠근다(저장소 관례 — transit-landing-guard.test.ts).
 */
const ROOT = join(__dirname, "../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const SECTIONS = read("ios/Gildongmu/StationSections.swift");

const structBody = (src: string, name: string) => {
  const start = src.indexOf(`struct ${name}`);
  expect(start).toBeGreaterThan(-1);
  return src.slice(start, src.indexOf("\n}\n", start));
};

describe("교통약자 시설 종류별 접기 (spec §4)", () => {
  const body = structBody(SECTIONS, "StationDetailSections");

  it("종류마다 DisclosureGroup이고 펼침 집합은 비어서 시작한다", () => {
    expect(body).toContain("@State private var expandedKinds: Set<String> = []");
    expect(body).toMatch(/DisclosureGroup\(isExpanded: expansion\(for: group\.kind\)\)/);
  });

  it("접힘 라벨은 운행 중지 수를 싣는다", () => {
    expect(body).toContain('appLocalized("ios.station.kindCountStopped"');
    expect(body).toContain('$0.operatingStatus == "stopped"');
    // 키가 본문에 있어도 라벨이 kindLabel을 안 거치면 중지 수는 화면에 오지 않는다.
    expect(body).toMatch(/label:\s*\{\s*Text\(kindLabel\(group\)\)/);
  });

  it("줄이 하나도 없는 묶음(교통약자 도우미)은 접기 행이 아니라 평문 한 줄 — 웹 SeoulMetroFacilities 동조", () => {
    // 판정은 항목 수가 아니라 조립된 줄 — 도우미는 필드가 전부 빈 항목 N개로 온다.
    expect(body).toMatch(/\.filter \{ !\$0\.isEmpty \}/);
    const groups = body.indexOf("ForEach(facilities.groups");
    const plain = body.indexOf('if lines.isEmpty && group.kind != "voiceGuide" {', groups);
    const disclosure = body.indexOf("DisclosureGroup(isExpanded:", groups);
    expect(plain).toBeGreaterThan(groups);
    expect(plain).toBeLessThan(disclosure);
    expect(body.slice(plain, disclosure)).toMatch(/Text\(kindLabel\(group\)\)\s*\} else \{/);
    // 펼친 본문은 걸러진 줄만 그린다(빈 Text 행 0).
    expect(body.slice(disclosure)).toContain("ForEach(Array(lines.enumerated())");
  });

  it("보강 실패 줄은 종류 행들 앞, 음성유도기 기준일 줄은 음성유도기 묶음 안", () => {
    const failed = body.indexOf('appLocalized("subway.supplementFailed")');
    const groups = body.indexOf("ForEach(facilities.groups");
    expect(failed).toBeGreaterThan(-1);
    expect(failed).toBeLessThan(groups);
    const source = body.indexOf('appLocalized("subway.voiceGuideSource")');
    expect(source).toBeGreaterThan(groups);
    expect(body.slice(groups, source)).toContain('group.kind == "voiceGuide"');
  });

  it("역 정보 섹션(제목 포함)은 StationDetailSections에 없다 — 레이아웃이 자리를 정한다", () => {
    expect(body).not.toContain("stationMeta.heading");
    expect(SECTIONS).not.toContain("struct StationSectionsView");
  });
});

describe("경유역 전화번호 저장소 (spec §5.3·§5.6)", () => {
  const STORE = read("ios/Gildongmu/StationPhoneStore.swift");
  const KIT = read("ios/GildongmuKit/Sources/GildongmuKit/StationPhone.swift");
  /** 4칸 들여쓴 메서드 본문(서명부터 닫는 `    }`까지). 안쪽 블록은 들여쓰기가 더 깊어 끝으로 잡히지 않는다. */
  const funcBody = (signature: string) => {
    const start = STORE.indexOf(signature);
    expect(start).toBeGreaterThan(-1);
    const end = STORE.indexOf("\n    }\n", start);
    expect(end).toBeGreaterThan(start);
    return STORE.slice(start, end);
  };

  it("메모리만 쓴다 — 영속 API 0", () => {
    expect(STORE).not.toMatch(
      /UserDefaults|AppStorage|FileManager|\.write\(to:|NSCache|URLCache|Keychain|SwiftData/,
    );
  });

  it("조회는 URL 캐시 없는 전용 세션으로 — 공유 세션이면 카카오 결과가 디스크 캐시에 남는다(spec §7)", () => {
    expect(STORE).toContain("config.urlCache = nil");
    expect(STORE).toContain("APIClient(baseURL: AppConfig.apiBaseURL, session: StationPhoneStore.session)");
    expect(STORE).not.toContain("APIClient(baseURL: AppConfig.apiBaseURL))");
  });

  it("싱글턴 하나만 — 인스턴스가 갈라지면 캐시·진행 중 공유가 갈라진다", () => {
    expect(STORE).toContain("static let shared = StationPhoneStore()");
    expect(STORE).toContain("private init() {}");
  });

  it("번호·없음은 5분 신선, 소비자 재확인 30초, 보관 한도는 재확인 간격 둘 뒤(갱신이 삭제를 앞서게)", () => {
    expect(STORE).toContain("static let freshSeconds: TimeInterval = 300");
    expect(STORE).toContain("static let recheckSeconds: TimeInterval = 30");
    expect(STORE).toContain(
      "static let evictAfterSeconds: TimeInterval = freshSeconds + 2 * recheckSeconds",
    );
  });

  it("표시는 마지막 값 — result는 시계·신선도를 보지 않는다(재렌더로 번호가 조용히 사라지지 않게)", () => {
    const body = funcBody("func result(");
    expect(body).toContain("return results[key]");
    expect(body).not.toMatch(/Date\(\)|freshSeconds|fetchedAt|evictAfterSeconds/);
  });

  it("resolve: 신선하면 반환 → 진행 중 공유 → 조회 Task 순서, 재시도 시작이 표시 값을 지우지 않는다", () => {
    const body = funcBody("func resolve(");
    const fresh = body.indexOf("Date().timeIntervalSince(at) < Self.freshSeconds");
    const join = body.indexOf("if let running = inflight[key] { return await running.value }");
    const task = body.indexOf("let task = Task {");
    expect(fresh).toBeGreaterThan(-1);
    expect(join).toBeGreaterThan(fresh);
    expect(task).toBeGreaterThan(join);
    // 실패 줄은 재시도 중에도 참이다 — 지우면 30초마다 실패 줄 ↔ 빈 줄로 바뀌어 VoiceOver 커서가 떨어진다.
    expect(body).not.toContain("results[key] = nil");
  });

  it("기록은 조회 Task 본문이 한다 — 첫 소비자의 재개 뒤가 아니다", () => {
    const body = funcBody("func resolve(");
    const taskStart = body.indexOf("let task = Task {");
    const taskEnd = body.indexOf("inflight[key] = task");
    expect(taskEnd).toBeGreaterThan(taskStart);
    const taskBody = body.slice(taskStart, taskEnd);
    expect(taskBody).toContain("self.inflight[key] = nil");
    expect(taskBody).toContain("self.record(value, for: key)");
    const tail = body.slice(body.indexOf("return await task.value"));
    expect(tail).not.toMatch(/record\(|inflight\[key\] = nil|results\[key\] =/);
  });

  it("실패 기록: 낡은 번호·없음은 덮지 않고 표식만, 그 밖엔 실패로 — 도장은 건드리지 않는다", () => {
    const body = funcBody("private func record(");
    const branch = body.indexOf("if value == .failed {");
    const current = body.indexOf("if let current = results[key], current != .failed {");
    const insert = body.indexOf("refreshFailed.insert(key)");
    // 이미 실패면 다시 대입하지 않는다(재확인마다 관찰자를 깨우지 않게).
    const onlyIfNotFailed = body.indexOf("} else if results[key] != .failed {");
    const setFailed = body.indexOf("results[key] = .failed");
    const success = body.indexOf("\n        results[key] = value\n");
    expect(branch).toBeGreaterThan(-1);
    expect(current).toBeGreaterThan(branch);
    expect(insert).toBeGreaterThan(current);
    expect(onlyIfNotFailed).toBeGreaterThan(insert);
    expect(setFailed).toBeGreaterThan(onlyIfNotFailed);
    expect(success).toBeGreaterThan(setFailed);
    // 도장을 지우거나 바꾸면 낡은 번호의 보관 한도 예약이 무효가 된다.
    expect(body.slice(branch, success)).not.toContain("fetchedAt");
  });

  it("성공 기록은 표식을 지우고 도장을 찍으며, 도장이 그대로일 때만 보관 한도에서 실패 또는 모름으로 바꾼다", () => {
    const body = funcBody("private func record(");
    const success = body.indexOf("\n        results[key] = value\n");
    const clearMark = body.indexOf("\n        refreshFailed.remove(key)\n");
    const stampDecl = body.indexOf("\n        let stamp = Date()\n");
    const stampSet = body.indexOf("\n        fetchedAt[key] = stamp\n");
    const sleep = body.indexOf("try? await Task.sleep(for: .seconds(Self.evictAfterSeconds))");
    const guardStamp = body.indexOf("guard self.fetchedAt[key] == stamp else { return }");
    const clearStamp = body.indexOf("self.fetchedAt[key] = nil");
    const evict = body.indexOf(
      "self.results[key] = self.refreshFailed.remove(key) != nil ? .failed : nil",
    );
    expect(success).toBeGreaterThan(-1);
    expect(clearMark).toBeGreaterThan(success);
    expect(stampDecl).toBeGreaterThan(clearMark);
    expect(stampSet).toBeGreaterThan(stampDecl);
    expect(sleep).toBeGreaterThan(stampSet);
    expect(guardStamp).toBeGreaterThan(sleep);
    expect(clearStamp).toBeGreaterThan(guardStamp);
    expect(evict).toBeGreaterThan(clearStamp);
  });

  it("조회 서비스는 장소 트랙만 부른다(주소·유료 웹검색 0) — 3초 상한", () => {
    expect(KIT).toContain('client.get("/api/places", query: query, timeout: 3)');
    expect(KIT).not.toMatch(/\/api\/address\/search|\/api\/search\/web/);
  });
});

describe("역 장소 상세 레이아웃 (spec §3)", () => {
  const VIEW = read("ios/Gildongmu/PlaceDetailView.swift");
  const bodyStart = VIEW.indexOf("var body: some View {");
  const stationStart = VIEW.indexOf("if let kind = layoutKind {", bodyStart);
  const elseStart = VIEW.indexOf("} else {", stationStart);
  const elseEnd = VIEW.indexOf("\n            }\n", elseStart);
  const station = VIEW.slice(stationStart, elseStart);
  const general = VIEW.slice(elseStart, elseEnd);
  const order = (src: string, marks: string[]) => marks.map((m) => {
    const at = src.indexOf(m);
    expect(at, m).toBeGreaterThan(-1);
    return at;
  });

  it("역 분기 순서: 역 정보 → 상세 섹션(도착·시간표·시설) → 무장애 → 길찾기 → 이 장소 주변", () => {
    const at = order(station, [
      "stationInfoSection(kind)",
      "StationDetailSections(model: stationSections, showsFailures: true)",
      "BarrierFreeInfoSection(model: barrierFreeInfo)",
      "routeSection",
      "nearbySection(includesSubway: false)",
    ]);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("현행 분기 순서는 개편 전 그대로: 기본 정보 → 길찾기 → 이 장소 주변(지하철 포함) → 역 섹션 → 무장애", () => {
    const at = order(general, [
      "generalInfoSection",
      "routeSection",
      "nearbySection(includesSubway: true)",
      "StationMetaSection(model: stationSections, showsFailure: showsFailures)",
      "StationDetailSections(model: stationSections, showsFailures: showsFailures)",
      "BarrierFreeInfoSection(model: barrierFreeInfo)",
    ]);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("현행 분기 역 섹션은 isStation일 때만(출구 POI 등 드문 경우)", () => {
    const guardAt = general.indexOf("if isStation(place) {");
    const metaAt = general.indexOf("StationMetaSection(model: stationSections, showsFailure: showsFailures)");
    expect(guardAt).toBeGreaterThan(-1);
    // 이름만 역인 장소는 조회 실패를 보이지 않는다(위원장 판정 2026-12-28). 역과 출구의 판정은 Kit 한 자리다.
    expect(VIEW).toContain("private var showsFailures: Bool { showsStationFailures(place) }");
    expect(metaAt).toBeGreaterThan(guardAt);
  });

  it("현행 분기 기본 정보 행은 개편 전 구성·순서 그대로이고 대표번호 표기를 쓰지 않는다(spec §5.5)", () => {
    const start = VIEW.indexOf("private var generalInfoSection");
    expect(start).toBeGreaterThan(-1);
    const info = VIEW.slice(start, VIEW.indexOf("\n    }\n", start));
    const at = order(info, [
      "categoryRow",
      "addressRows",
      "PlaceHoursLine(model: placeHours)",
      'Link(appLocalized("ios.place.callLine", phone)',
      "homepageRow",
      "chatRow",
    ]);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(info).not.toContain("stationPhoneLink");
  });

  it("지하철 도착 링크는 includesSubway가 참일 때만", () => {
    const nearby = VIEW.slice(VIEW.indexOf("private func nearbySection("));
    expect(nearby.slice(0, nearby.indexOf("SubwayNearbyView"))).toContain("if includesSubway");
  });

  it("역 분기에는 지하철 도착 링크가 없다(spec §8 ③)", () => {
    expect(station).not.toContain("SubwayNearbyView");
    expect(station).not.toContain("includesSubway: true");
  });

  it("역 정보 섹션: 전화 줄이 첫 행, 메타 줄이 다음, 분류 줄은 .rail만, 제목은 항상", () => {
    const info = VIEW.slice(VIEW.indexOf("private func stationInfoSection("), VIEW.indexOf("private var stationPhoneRow"));
    const at = order(info, ["stationPhoneRow", "StationMetaLine(model: stationSections)", "if kind == .rail"]);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(info).toContain('Text(appLocalized("stationMeta.heading")).accessibilityAddTraits(.isHeader)');
  });

  it("전화 줄: 대표번호 표기·조회 실패 줄·조회는 경유역만", () => {
    expect(VIEW).toContain('appLocalized("ios.place.callRepresentativeLine", phone)');
    expect(VIEW).toContain('appLocalized("ios.station.phoneError")');
    const lookup = VIEW.slice(VIEW.indexOf("private func lookupStationPhoneIfNeeded("));
    const lookupBody = lookup.slice(0, lookup.indexOf("\n    }\n"));
    expect(lookupBody).toContain('place.id.hasPrefix("transit-stop:")');
    // 저장소는 마지막 값을 신선도 없이 돌려준다 — 화면에 떠 있는 동안 재확인하지 않으면 보관 한도에 지워진다.
    expect(lookupBody).toContain("while !Task.isCancelled");
    expect(lookupBody).toContain("StationPhoneStore.recheckSeconds");
  });

  it("길찾기 제목은 명시 heading이다(화면 아래로 내려가 제목 점프 의존이 커진다)", () => {
    const route = VIEW.slice(VIEW.indexOf("private var routeSection"));
    expect(route.slice(0, route.indexOf("\n    }\n"))).toContain(
      'Text(appLocalized("ios.route.section")).accessibilityAddTraits(.isHeader)',
    );
  });
});

describe("안내 시트 경유역 로터 (spec §5.2·§6)", () => {
  const SHEET = read("ios/Gildongmu/Directions/TransitTrackingSheet.swift");
  // 정차역 행은 세 시트가 함께 쓰는 파일에 있다(E97 D6).
  const SEGMENT_VIEWS = read("ios/Gildongmu/Directions/GuideSegmentViews.swift");
  const row = structBody(SEGMENT_VIEWS, "ViaStopStationRow");

  // ⚠ E45 판정 ⑤로 개정: 로터 액션은 **상시 1개**이고 라벨만 직통·대표번호로 갈린다. 종전 계약
  //   (번호가 확정된 행에만 액션)은 "없음·조회 중·실패"를 액션 부재로 뭉개 3상태를 잃었다.
  //   spec 2026-09-18-briefing-station-entry-design.md §5.3.
  it("경유역 행 하위 뷰만 저장소를 읽고, 로터는 직통·대표번호 라벨을 가른다", () => {
    // 줄바꿈은 계약이 아니다 — 호출과 인자를 따로 본다.
    expect(row).toContain("phoneStore.result(");
    expect(row).toContain("stationName: stop.name");
    expect(row).toContain('appLocalized("ios.place.call")');
    expect(row).toContain('appLocalized("ios.place.callRepresentative")');
    // 저장소는 마지막 값을 신선도 없이 돌려준다 — 행이 떠 있는 동안 재확인하지 않으면 보관 한도에 지워진다.
    expect(row).toContain("while !Task.isCancelled");
    expect(row).toContain("StationPhoneStore.recheckSeconds");
    // 행 밖(시트 본문·공용 뷰의 나머지)은 저장소를 읽지 않는다. 수신자 이름과 무관하게(`phoneStore`·`StationPhoneStore.shared`)
    // 저장소 읽기 호출 모양으로 잡는다.
    expect(SHEET).not.toMatch(/\.result\(stationName:/);
    expect(SEGMENT_VIEWS.slice(0, SEGMENT_VIEWS.indexOf("struct ViaStopStationRow"))).not.toMatch(/\.result\(\s*stationName:/);
  });

  it("목록을 펼치는 순간 그 구간 역을 일괄 조회한다", () => {
    expect(SHEET).toMatch(/\.onChange\(of: viaExpanded\) \{ _, expanded in\s+if expanded \{ prefetchViaPhones\(\) \}/);
    const fn = SHEET.slice(SHEET.indexOf("private func prefetchViaPhones("));
    expect(fn.slice(0, fn.indexOf("\n    }\n"))).toContain(
      "StationPhoneStore.shared.prefetch(stops: leg.viaStops, lineName: leg.lineName)",
    );
  });

  it("노선 힌트는 누르는 순간 확정해 상세와 함께 나른다 — 목적지 상세는 nil", () => {
    const open = SHEET.slice(SHEET.indexOf("private func openStationDetail("));
    expect(open.slice(0, open.indexOf("\n    }\n"))).toContain("detailLineHint = lineName");
    expect(SHEET).toContain("detailLineHint = nil");
    expect(SHEET).toContain("PlaceDetailSheet(place: place, showsDirectionsEntry: false, stationLineHint: detailLineHint)");
  });
});

describe("역 조회 구역의 3-state와 새로고침 (UX 감사 2026-12-03 3.3·4.2)", () => {
  const DETAIL_SRC = read("ios/Gildongmu/PlaceDetailView.swift");
  const REFRESH_SRC = read("ios/Gildongmu/Nearby/NearbyRefresh.swift");
  const model = SECTIONS.slice(
    SECTIONS.indexOf("final class StationSectionsModel"),
    SECTIONS.indexOf("struct StationMetaSection"),
  );
  const sections = structBody(SECTIONS, "StationDetailSections");

  it("조회 실패를 null과 뭉개지 않는다 — try?가 없고 다섯 구역이 같은 3-state 타입이다", () => {
    expect(model.length).toBeGreaterThan(0);
    // `try?`는 throw(고장)를 nil(그 역엔 없음)로 접는다 — 구역이 말없이 사라지는 원인이었다.
    expect(model).not.toMatch(/try\?/);
    for (const [name, type] of [
      ["meta", "StationMeta"],
      ["korailFacilities", "StationFacilities"],
      ["metroFacilities", "SeoulMetroFacilities"],
      ["arrivals", "StationArrivals"],
    ]) {
      expect(model).toContain(`private(set) var ${name}: StationFetch<${type}> = .hidden`);
    }
    expect(SECTIONS).toContain("typealias TimetableState = StationFetch<StationTimetable>");
    // 조회 다섯이 전부 같은 창구(settle)와 같은 반영(merged)을 지난다.
    expect(model.match(/Self\.settle \{ try await service\.\w+\(/g)).toHaveLength(5);
    expect(model.match(/ = merged\(\w+, new\w+\)/g)).toHaveLength(5);
  });

  it("취소된 조회는 아무것도 쓰지 않는다 — 커밋 게이트가 반영보다 앞이다", () => {
    const gate = model.indexOf("guard !Task.isCancelled else { return nil }");
    const firstCommit = model.indexOf("meta = merged(");
    expect(gate).toBeGreaterThan(-1);
    expect(firstCommit).toBeGreaterThan(gate);
  });

  it("재진입은 모델이 막는다(in-flight) — 자동 조회 중 누른 새로고침만 그 결과를 넘겨받는다", () => {
    const fetchAll = model.slice(model.indexOf("private func fetchAll("));
    expect(fetchAll).toContain("if isLoadingInFlight { return nil }");
    expect(fetchAll).toContain("inFlightIsSilent = !isRefresh");
    // 해제와 넘겨주기는 defer 한 자리 — 취소 경로에서 빠지면 기다리던 Task가 영영 멈춘다.
    expect(fetchAll).toMatch(
      /defer \{\s+isLoadingInFlight = false\s+(?:\/\/[^\n]*\n\s+)*refreshWaiter\?\.resume\(returning: outcome\)\s+refreshWaiter = nil\s+\}/,
    );
    const refresh = model.slice(model.indexOf("func refresh(stationName: String, lat: Double, lng: Double)"), model.indexOf("private func fetchAll("));
    // 새로고침끼리와 두 번째 대기는 무시한다(통지가 두 번 나가지 않게).
    expect(refresh).toContain("guard inFlightIsSilent, refreshWaiter == nil else { return nil }");
    expect(refresh).toContain("return await withCheckedContinuation { refreshWaiter = $0 }");
    expect(refresh).toContain("return await fetchAll(stationName: stationName, lat: lat, lng: lng, isRefresh: true)");
    expect(model).toMatch(/func load\(stationName: String, lat: Double, lng: Double\) async \{\s+_ = await fetchAll\(stationName: stationName, lat: lat, lng: lng, isRefresh: false\)/);
  });

  it("새로고침 실패는 지금 상태 그대로다 — 없다고 답했던 구역이 실패 구역으로 바뀌지 않는다", () => {
    // 기준은 "한 번 반영된 뒤의 새로고침"이다. 반영 전의 `.hidden`은 조회 전이라 실패를 숨기면 안 된다.
    expect(model).toContain("let refreshesLoaded = isRefresh && hasLoaded");
    expect(model).toContain("return refreshesLoaded ? current : .error");
    // `.done`일 때만 남기면 `.hidden`(서버가 없다고 답함)이 실패 한 번에 실패 구역이 된다(리뷰 지적 1).
    expect(model).not.toMatch(/case \.done = current \{ return current \}/);
    const commit = model.indexOf("timetable = merged(timetable, newTimetable)");
    expect(model.indexOf("hasLoaded = true")).toBeGreaterThan(commit);
  });

  it("정적 자료(역 정보, 첫차·막차)는 새로고침에서 실패했던 것만 다시 받는다", () => {
    expect(model).toContain("let refetchesMeta = !refreshesLoaded || meta.isError");
    expect(model).toContain("let refetchesTimetable = !refreshesLoaded || timetable.isError");
    expect(model).toMatch(/async let metaTask: Settled<StationMeta>\? = refetchesMeta\s+\? await Self\.settle/);
    expect(model).toMatch(/async let timetableTask: Settled<StationTimetable>\? = refetchesTimetable\s+\? await Self\.settle/);
    // 다시 받지 않은 것은 상태도 실패 집계도 건드리지 않는다.
    expect(model).toMatch(/guard let settled else \{ return current \}[^\n]*\n\s+total \+= 1/);
  });

  it("실패한 구역은 완료 구역 바로 앞, 같은 제목에 실패 문장 한 줄이다", () => {
    for (const [state, heading, message] of [
      ["arrivals", "ios.station.arrivalHeading", "ios.nearby.arrivalUnavailable"],
      ["korailFacilities", "ios.station.railFacilities", "station.error"],
      ["metroFacilities", "ios.station.seoulFacilities", "subway.error"],
    ]) {
      const failed = sections.indexOf(`if showsFailures, model.${state}.isError {`);
      const done = sections.indexOf(`model.${state}.value {`);
      expect(failed, state).toBeGreaterThan(-1);
      expect(done, state).toBeGreaterThan(failed);
      const between = sections.slice(failed, done);
      expect(between, state).toContain(`appLocalized("${heading}")`);
      expect(between, state).toContain(`appLocalized("${message}")`);
      expect(between, state).toContain("failedSection(");
    }
    expect(sections).toMatch(/case \.error:\s+if showsFailures \{\s+failedSection\(heading: appLocalized\("timetable\.heading"\), message: appLocalized\("timetable\.error"\)\)/);
    // 생략하면 실패가 조용히 숨거나 역 아닌 장소에 선다 — 기본값을 두지 않는다.
    expect(sections).toMatch(/let showsFailures: Bool\n/);
    expect(structBody(SECTIONS, "StationMetaSection")).toMatch(/let showsFailure: Bool\n/);
    // 제목은 헤딩이어야 발견 경로가 된다(헌장 §3).
    const helper = sections.slice(sections.indexOf("private func failedSection("));
    expect(helper.slice(0, helper.indexOf("\n    }\n"))).toContain("Text(heading).accessibilityAddTraits(.isHeader)");
  });

  it("역 정보의 실패 문장은 두 레이아웃 모두에 있다", () => {
    for (const name of ["StationMetaSection", "StationMetaLine"]) {
      const body = structBody(SECTIONS, name);
      expect(body, name).toContain(name === "StationMetaSection" ? "if showsFailure, model.meta.isError {" : "if model.meta.isError {");
      expect(body, name).toContain('Text(appLocalized("ios.station.metaError"))');
      expect(body, name).toContain("if let meta = model.meta.value {");
    }
  });

  it("새로고침 버튼은 내 주변과 한 벌이고, 역과 출구의 화면에만 선다", () => {
    // 한 벌: 내 주변 수식어와 역 상세가 같은 ToolbarContent를 쓴다(자리·이름이 갈리지 않게).
    const item = REFRESH_SRC.slice(REFRESH_SRC.indexOf("struct RefreshToolbarItem: ToolbarContent"));
    const itemBody = item.slice(0, item.indexOf("\n}\n"));
    expect(itemBody).toContain("ToolbarItem(placement: .primaryAction)");
    expect(itemBody).toContain('Label(appLocalized("ios.common.refresh"), systemImage: "arrow.clockwise")');
    expect(REFRESH_SRC).toContain("toolbar { RefreshToolbarItem(action: action) }");
    expect(DETAIL_SRC).toMatch(
      /\.toolbar \{\s+(?:\/\/[^\n]*\n\s+)*if showsFailures \{\s+RefreshToolbarItem \{ await refreshStationSections\(\) \}/,
    );
    // 버튼을 끄면 포커스가 떨어진다 — 재진입은 모델 가드가 막는다.
    expect(itemBody).not.toContain(".disabled(");
  });

  it("새로고침 결과 문장은 여섯 언어 모두 마침표로 끝난다", () => {
    for (const locale of ["ko", "en", "es", "fr", "it", "ja"]) {
      const { station } = JSON.parse(read(`ios/i18n/ios-extra/${locale}.json`)).ios;
      for (const key of ["refreshed", "refreshPartlyFailed"]) {
        expect(station[key].at(-1), `${locale} ${key}`).toBe(locale === "ja" ? "。" : ".");
      }
    }
  });

  it("새로고침 결과는 통지 한 번이고 포커스를 옮기지 않는다", () => {
    const fn = DETAIL_SRC.slice(DETAIL_SRC.indexOf("private func refreshStationSections() async {"));
    const body = fn.slice(0, fn.indexOf("\n    }\n"));
    expect(body).toContain("guard let outcome = await stationSections.refresh(stationName: place.name, lat: place.lat, lng: place.lng) else { return }");
    expect(body).toMatch(/case \.refreshed:\s+ResultHaptic\.fire\(\.success\)\s+AccessibilityNotification\.Announcement\(appLocalized\("ios\.station\.refreshed"\)\)\.post\(\)/);
    expect(body).toMatch(/case \.partlyFailed:\s+ResultHaptic\.fire\(\.failure\)\s+AccessibilityNotification\.Announcement\(appLocalized\("ios\.station\.refreshPartlyFailed"\)\)\.post\(\)/);
    // 전부 실패: 남은 내용이 있을 때만 "기존 정보를 유지합니다", 없으면 실패만 말한다.
    expect(body).toMatch(
      /case \.failed\(let keptContent\):\s+ResultHaptic\.fire\(\.failure\)\s+if keptContent \{\s+announceRefreshFailed\(\)\s+\} else \{\s+(?:\/\/[^\n]*\n\s+)*AccessibilityNotification\.Announcement\(appLocalized\("ios\.common\.failedTitle"\)\)\.post\(\)/,
    );
    // 갈래마다 통지는 하나다.
    expect(body.match(/\.post\(\)|announceRefreshFailed\(\)/g)).toHaveLength(4);
    expect(body.match(/ResultHaptic\.fire\(/g)).toHaveLength(3);
    expect(body).not.toMatch(/Focus|focus/);
  });
});
