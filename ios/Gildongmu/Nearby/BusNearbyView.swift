import SwiftUI
import Observation
import GildongmuKit

/// 내 주변 버스 도착 — NearbyLoadCore 껍데기(SubwayNearbyModel 규범 패턴 미러).
/// 도착 문장 정본은 서울 TOPIS arrivalMessage(arrmsg1), TAGO는 arrivalMessage가 nil이라
/// 슬롯(정류장 수·초)을 조합해 렌더.
/// anchor: nil = 현재 위치(내 주변 허브), 좌표 = 그 좌표 고정(장소 상세 "이 장소 주변").
@Observable @MainActor
final class BusNearbyModel {
    private let core: NearbyLoadCore<[BusStop]>
    var phase: NearbyLoadPhase<[BusStop]> { core.phase }

    init(anchor: PlaceAnchor? = nil) {
        let service = NearbyService(client: APIClient(baseURL: AppConfig.apiBaseURL))
        core = NearbyLoadCore(
            coordinate: anchor.map { .fixed($0.coord) } ?? LocationService.nearbyCoordinateSource(),
            coverage: .korea,
            fetch: { coord, _ in
                guard let coord else { preconditionFailure("current·fixed 소스는 좌표 보장") }
                return try await service.busStops(lat: coord.lat, lng: coord.lng, lang: AppLanguage.dataLocale)
            },
            onEvent: nearbyAnnouncer(loaded: { stops in
                nearbyLoadedNotice(count: stops.count, kind: .busStops)
            }))
    }

    func load(force: Bool = false) async { await core.load(force: force) }
    /// 화면 등장 — push했던 화면에서 돌아온 한 번은 다시 조회하지 않는다(A64, 판정은 코어).
    func appear() async { await core.appear() }
    /// 이 화면이 push한 화면이 나타났다(A64).
    func notePushed() { core.notePushed() }
}

struct BusNearbyView: View {
    private let anchor: PlaceAnchor?
    @State private var model: BusNearbyModel
    /// 항목 정체성 옵셔널 바인딩(Bool 다중 부착 금지 — SubwayNearbyView 주석 참고)
    @AccessibilityFocusState private var focusedStop: String?
    @State private var lander = NearbyFocusLander()
    /// 제목 밀기 버튼의 「여기까지 길찾기」를 낼 수 있는가(E65, `SubwayNearbyView`와 같은 계약).
    private let directionsEntryAllowed: Bool

    /// anchor 기본값 nil = 현재 위치(내 주변 허브 호출처 무변경).
    /// State(initialValue:) 인자는 순수 생성만(부수효과 금지) — [[swiftui-state-initialvalue-side-effect]]
    /// `directionsEntryAllowed`는 기본값이 없다 — 새 호스트가 빠뜨리면 조용히 허용 쪽으로 가기 때문이다(안전 인자 기본값 금지).
    init(anchor: PlaceAnchor? = nil, directionsEntryAllowed: Bool) {
        self.anchor = anchor
        self.directionsEntryAllowed = directionsEntryAllowed
        _model = State(initialValue: BusNearbyModel(anchor: anchor))
    }

    /// 정류소명 병기(E28) — 도착 목록은 E27(대중교통 영문화) 소관이라 손대지 않는다.
    private func busStopHeading(_ stop: BusStop) -> some View {
        let name = bilingual(stop.name, roman: stop.nameRoman)
        let rest = joinText(stop.stopNo, formatDistance(stop.distanceMeters))
        return bilingualLine(visible: joinText(name.display, rest), accessible: joinText(name.primary, rest))
    }

    /// 정류소 제목(헤딩) + 제목 밀기 버튼(E65 → E72). 정류소 상세 화면은 없어 「여기까지 길찾기」 하나뿐이다. 길찾기를
    /// 숨기는 자리(안내 시트·길찾기 탭 스택)에선 버튼을 붙이지 않는다(빈 빌더도 두지 않는다). 값은 화면 수명 내내 같아
    /// 두 갈래가 오가지 않는다. 장소 행·역 제목처럼 오른쪽 밀기에 두고 끝까지 밀기 실행은 끈다 — 프리필은 앞서 조회한
    /// 길찾기를 지우고 자동 조회를 낸다(`PlaceRowActions`와 같은 이유).
    @ViewBuilder
    private func stopTitle(_ stop: BusStop) -> some View {
        let heading = busStopHeading(stop).accessibilityAddTraits(.isHeader)
        if directionsEntryAllowed {
            heading.swipeActions(edge: .leading, allowsFullSwipe: false) {
                Button(appLocalized("directions.toHere")) {
                    DirectionsPrefillStore.shared.pending = DirectionsPrefill(
                        role: .to, endpoint: .place(
                            label: stop.name, lat: stop.lat, lng: stop.lng, labelRoman: stop.nameRoman))
                }
            }
        } else {
            heading
        }
    }

    var body: some View {
        ScrollViewReader { proxy in
            List {
                if case .loaded(let stops) = model.phase {
                    // 정류소명 중복 실존(같은 이름 서로 다른 nodeId) → id는 nodeId
                    ForEach(stops, id: \.nodeId) { stop in
                        Section {
                            // 정류소명만 heading(웹 h4 규칙). 표지판 번호·거리는 같은 줄에 흡수.
                            stopTitle(stop)
                                // 첫 로드 착지 대상. 키는 ForEach 정체성(nodeId)과 같은 값.
                                .accessibilityFocused($focusedStop, equals: stop.nodeId)
                            if stop.arrivalStatus == "unavailable" {
                                Text(appLocalized("ios.nearby.arrivalUnavailable"))   // 조회 실패 ≠ 버스 없음
                            } else if stop.arrivals.isEmpty {
                                Text(appLocalized("ios.nearby.noBusArrivals"))
                            } else {
                                ForEach(Array(stop.arrivals.enumerated()), id: \.offset) { _, arrival in
                                    NavigationLink {
                                        BusRouteStopsView(
                                            source: stop.source,
                                            cityCode: stop.source == "tago" ? stop.cityCode : nil,
                                            routeId: arrival.routeId,
                                            routeNo: arrival.routeNo)
                                        .onAppear { model.notePushed() }
                                    } label: {
                                        Text(arrivalLine(arrival))
                                    }
                                    .accessibilityHint(appLocalized("ios.nearby.routeStopsHint"))
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle(nearbyTitle(appLocalized("ios.nearby.bus"), anchor: anchor))
            .nearbyStateOverlay {
                NearbyStateOverlayView(
                phase: model.phase,
                onPreciseGranted: { Task { await model.load(force: true) } },
                descriptor: .list(
                    empty: NearbyOverlayCopy(appLocalized("ios.nearby.busEmpty"), systemImage: "bus"),
                    isEmpty: \.isEmpty))
            }
            .task { await model.appear() }
            .nearbyRefreshable { await model.load(force: true) }
            .nearbyFocusOnLoad(
                id: firstStopID, lander: lander, proxy: proxy,
                current: { focusedStop },
                apply: { focusedStop = $0 })
        }
    }

    /// 첫 정류소 nodeId — nil→값 전이가 곧 "로드 완료"다.
    private var firstStopID: String? {
        guard case .loaded(let stops) = model.phase else { return nil }
        return stops.first?.nodeId
    }

    /// 도착 한 줄 결합. 저상은 교통약자 정본이라 텍스트로 흡수.
    /// arrivalMessage(서울 완성 문장)가 있으면 그것(영어 응답이면 영문 `arrivalMessageEn`, E94 넷째 웨이브 2), 없으면(TAGO) 슬롯 조합.
    private func arrivalLine(_ arrival: BusArrival) -> String {
        let lowFloor = arrival.lowFloor ? appLocalized("ios.nearby.lowFloor") : nil
        if let message = arrival.arrivalMessage, !message.isEmpty {
            return joinText(appLocalized("ios.nearby.routeNo", arrival.routeNo), arrival.routeTypeEn ?? arrival.routeType, lowFloor,
                            arrival.arrivalMessageEn ?? message)
        }
        return joinText(appLocalized("ios.nearby.routeNo", arrival.routeNo), arrival.routeTypeEn ?? arrival.routeType, lowFloor,
                        appLocalized("ios.nearby.stopsBefore", arrival.prevStationCount),
                        appLocalized("ios.nearby.minutesAway", String(max(1, arrival.arrivalSeconds / 60))))
    }
}
