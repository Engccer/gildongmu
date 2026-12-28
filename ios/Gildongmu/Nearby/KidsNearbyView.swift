import SwiftUI
import Observation
import GildongmuKit

/// 내 주변 아이 놀 곳 — NearbyLoadCore 껍데기(SubwayNearbyModel 규범 패턴 미러).
/// 평면 행이라 Section·heading 없이 한 항목을 단일 텍스트로 합친다.
/// indoorOutdoor는 3-state라 unknown도 문장으로 표시(생략 금지).
@Observable @MainActor
final class KidsNearbyModel {
    private var core: NearbyLoadCore<[KidsPlace]>!   // willCommit이 self 캡처 — IUO 2단 초기화
    private(set) var window = RevealWindow()
    /// 보이는 줄의 영문 주소(비-ko 화면만 묻는다).
    private let englishAddresses: EnglishAddressBook
    var phase: NearbyLoadPhase<[KidsPlace]> { core.phase }
    var visibleCount: Int { window.visibleCount }

    init() {
        let client = APIClient(baseURL: AppConfig.apiBaseURL)
        let service = NearbyService(client: client)
        englishAddresses = EnglishAddressBook(client: client)
        core = NearbyLoadCore(
            coordinate: LocationService.nearbyCoordinateSource(),
            coverage: .korea,
            fetch: { coord, _ in
                guard let coord else { preconditionFailure("current 소스는 좌표 보장") }
                return try await service.kidsPlaces(lat: coord.lat, lng: coord.lng)
            },
            willCommit: { [weak self] places in   // 커밋과 원자(스펙 §4)
                self?.window.reset()
                self?.englishAddresses.reset()
                self?.loadEnglishAddresses(places)
            },
            onEvent: nearbyAnnouncer(loaded: { places in
                nearbyLoadedNotice(count: places.count, kind: .places)
            }))
    }

    func load(force: Bool = false) async { await core.load(force: force) }
    /// 화면 등장 — push했던 화면에서 돌아온 한 번은 다시 조회하지 않는다(A64·A66, 판정은 코어).
    func appear() async { await core.appear() }
    /// 이 화면이 push한 화면이 나타났다(A64·A66).
    func notePushed() { core.notePushed() }

    /// 줄에 보일 주소. 영문이 왔으면 영문, 아니면 한국어 그대로다.
    func address(of place: KidsPlace) -> String {
        let korean = Self.koreanAddress(of: place)
        return englishAddresses.english(for: korean) ?? korean
    }

    private static func koreanAddress(of place: KidsPlace) -> String { place.roadAddress ?? place.address }

    /// 목록은 이 응답을 기다리지 않는다. 화면의 `.task`에 걸지 않는 이유는 `EnglishAddressBook` 머리말.
    private func loadEnglishAddresses(_ places: [KidsPlace]) {
        let visible = places.prefix(visibleCount).map(Self.koreanAddress)
        Task { await englishAddresses.load(visible: visible, lang: AppLanguage.dataLocale) }
    }

    /// "더 보기": 공개 수를 늘리고 첫 새 항목 id를 반환한다(VO 포커스 이동 대상).
    func revealMore() -> String? {
        guard case .loaded(let places) = phase,
              let firstNewIndex = window.revealMore(totalCount: places.count) else { return nil }
        loadEnglishAddresses(places)
        return places[firstNewIndex].id
    }
}

struct KidsNearbyView: View {
    @State private var model = KidsNearbyModel()
    /// 장소 채팅 sheet(웹 계약 미러). 표시마다 새 ChatView = 장소마다 새 대화
    @State private var chatPlace: Place?
    /// "더 보기" 후 첫 새 행으로 VO 커서 이동(V1 포커스 계약 복제).
    @AccessibilityFocusState private var focusedPlaceID: String?
    @State private var lander = NearbyFocusLander()

    /// 첫 항목 ID. nil→값 전이가 곧 "로드 완료"다(0건·실패는 nil 유지, 이동 없음).
    private var firstRowID: String? {
        guard case .loaded(let places) = model.phase else { return nil }
        return places.first?.id
    }

    var body: some View {
        // ScrollViewReader+proxy.scrollTo 선행(ClinicNearbyView 미러): List는 화면 밖
        // 행을 AX 트리에서 컬링하므로 scrollTo로 먼저 가시화한 뒤에 포커스를 대입한다.
        ScrollViewReader { proxy in
            List {
                if case .loaded(let places) = model.phase {
                    ForEach(places.prefix(model.visibleCount)) { place in
                        // 보조 텍스트 정보량은 현행 유지(종류·실내외·거리·주소), 이름은 PlaceRow 1행에 결합.
                        NavigationLink {
                            PlaceDetailView(place: kidsPlaceToPlace(place))
                                .onAppear { model.notePushed() }
                        } label: {
                            PlaceRow(
                                place: kidsPlaceToPlace(place),
                                secondaryOverride: joinText(
                                    kindLabel(place.kind), inOutLabel(place.indoorOutdoor),
                                    appLocalized("place.distance", formatDistance(place.distanceMeters)),
                                    model.address(of: place)))
                        }
                        .placeRowSwipeActions(kidsPlaceToPlace(place), onAskAbout: { chatPlace = kidsPlaceToPlace(place) })
                        .id(place.id)
                        .accessibilityFocused($focusedPlaceID, equals: place.id)
                    }
                    if places.count > model.visibleCount {
                        Button(appLocalized("actions.showMore")) {
                            if let id = model.revealMore() {
                                proxy.scrollTo(id, anchor: .top)
                                DispatchQueue.main.async { focusedPlaceID = id }
                            }
                        }
                    }
                }
            }
            .nearbyFocusOnLoad(
                id: firstRowID, lander: lander, proxy: proxy,
                current: { focusedPlaceID },
                apply: { focusedPlaceID = $0 })
        }
        .navigationTitle(appLocalized("ios.nearby.kids"))
        .nearbyStateOverlay {
            NearbyStateOverlayView(
                phase: model.phase,
                onPreciseGranted: { Task { await model.load(force: true) } },
                descriptor: .list(
                empty: NearbyOverlayCopy(appLocalized("ios.nearby.kidsEmpty"), systemImage: "figure.and.child.holdinghands"),
                isEmpty: \.isEmpty))
        }
        .task { await model.appear() }
        .nearbyRefreshable { await model.load(force: true) }
        .sheet(item: $chatPlace) { ChatView(place: $0) }
    }

    /// kind 코드 → 한글 라벨. 미지 값은 원문 그대로 노출(계약 확장에 깨지지 않게).
    private func kindLabel(_ kind: String) -> String {
        switch kind {
        case "kidscafe": return appLocalized("kidsNearby.kind.kidscafe")
        case "playground": return appLocalized("kidsNearby.kind.playground")
        case "playcenter": return appLocalized("kidsNearby.kind.playcenter")
        case "park": return appLocalized("ios.nearby.kidsPark")
        default: return kind
        }
    }

    /// indoor/outdoor 3-state: unknown도 "실내외 정보 없음"으로 명시(0건·미확인 혼동 방지).
    private func inOutLabel(_ value: String) -> String {
        switch value {
        case "indoor": return appLocalized("kidsNearby.indoor.indoor")
        case "outdoor": return appLocalized("kidsNearby.indoor.outdoor")
        default: return appLocalized("kidsNearby.indoor.unknown")
        }
    }
}
