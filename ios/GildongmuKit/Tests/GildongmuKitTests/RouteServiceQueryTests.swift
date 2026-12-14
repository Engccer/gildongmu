import Testing
import Foundation
@testable import GildongmuKit

// StubURLProtocol.handler 공유 상태를 쓰므로 StubNetworkTests 직렬 스위트에 편입.
// 도보 계단 회피(웹 `?accessible=true` 계약) 쿼리 미러: 켜면 accessible=true를 명시하고,
// 기본값(false)이면 파라미터 자체를 생략해 기존 요청과 byte-identical이어야 한다
// (서버 zod가 "true"/"false" 외 값을 400으로 거부 — 조용한 강등 금지 계약).
extension StubNetworkTests {
    @Test func walkAccessibleRequestsAccessibleTrue() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"result":null}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).walk(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, accessible: true, lang: .ko, via: nil)
        #expect(capturedQuery?.contains(where: { $0.name == "accessible" && $0.value == "true" }) == true)
    }

    /// E16 축3: 안내 문장 언어. ko는 파라미터를 생략해 기존 요청과 byte-identical이고,
    /// 비-ko만 `lang`을 실어 서버가 en 문장을 만들게 한다.
    @Test func walkSendsLangOnlyForNonKorean() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"result":null}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).walk(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1,
            accessible: false, lang: .en, via: nil)
        #expect(capturedQuery?.contains(where: { $0.name == "lang" && $0.value == "en" }) == true)

        _ = try await RouteService(client: stubbedClient()).walk(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1,
            accessible: false, lang: .ko, via: nil)
        #expect(capturedQuery?.contains(where: { $0.name == "lang" }) == false)
    }

    /// 대조: 기본 모드는 accessible 파라미터를 보내지 않는다(기존 요청 byte-identical).
    @Test func walkDefaultOmitsAccessibleParam() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"result":null}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).walk(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, accessible: false, lang: .ko, via: nil)
        #expect(capturedQuery?.contains(where: { $0.name == "accessible" }) == false)
    }

    /// 실시간 상세 안내용 기하 옵트인(웹 `?includeGeometry=1` 계약).
    /// 서버가 "1"만 허용하고 그 외 값은 400이므로 문자열 그대로 보낸다.
    @Test func walkIncludeGeometryRequestsFlagOne() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"result":null}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).walk(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1,
            accessible: false, lang: .ko, includeGeometry: true, via: nil)
        #expect(capturedQuery?.contains(where: { $0.name == "includeGeometry" && $0.value == "1" }) == true)
    }

    /// 대조: 기본값은 파라미터 자체를 생략한다(기존 요청 byte-identical, accessible 동형).
    @Test func walkDefaultOmitsIncludeGeometryParam() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"result":null}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).walk(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, accessible: false, lang: .ko, via: nil)
        #expect(capturedQuery?.contains(where: { $0.name == "includeGeometry" }) == false)
    }

    /// M3 전환·재조회의 accessible 보존 게이트(spec §3.2 ⚠ — A4 회귀 축).
    /// variant가 붙어도 accessible이 조용히 탈락하지 않아야 한다.
    @Test func walkVariantKeepsAccessible() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"result":null}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).walk(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1,
            accessible: true, lang: .ko, includeGeometry: true, variant: .shortest, via: nil)
        #expect(capturedQuery?.contains(where: { $0.name == "variant" && $0.value == "shortest" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "accessible" && $0.value == "true" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "includeGeometry" && $0.value == "1" }) == true)
    }

    /// 대조: variant 미지정이면 파라미터 자체를 생략한다(기존 요청 byte-identical).
    @Test func walkDefaultOmitsVariantParam() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"result":null}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).walk(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, accessible: false, lang: .ko, via: nil)
        #expect(capturedQuery?.contains(where: { $0.name == "variant" }) == false)
    }

    /// 대안 병렬 조회도 accessible을 보존하고 alternatives=1을 명시한다(spec §3.1).
    @Test func walkAlternativesKeepsAccessible() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"result":null}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).walkAlternatives(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, accessible: true, lang: .ko, via: nil)
        #expect(capturedQuery?.contains(where: { $0.name == "alternatives" && $0.value == "1" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "accessible" && $0.value == "true" }) == true)
        // 조회 화면 전용 — 기하는 싣지 않는다(조합표: alternatives+includeGeometry는 400).
        #expect(capturedQuery?.contains(where: { $0.name == "includeGeometry" }) == false)
    }

    /// 줄 목록(E42·E52)은 `lines=2`(판본 2, 최대 세 줄) 단독 옵트인 — 계단 회피·경로 축·기하·alternatives와 조합하면 서버 400이다.
    /// 모르는 종류의 줄은 이름을 지어 붙이지 않고 뺀다(`stepFree` 원시 문자열 규율 동형).
    @Test func walkLinesIsSoloOptInAndDropsUnknownKinds() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            let body = #"{"lines":[{"kind":"scenic","route":{"distanceMeters":900,"durationSeconds":700,"steps":[]}},"#
                + #"{"kind":"shortest","route":{"distanceMeters":850,"durationSeconds":720,"steps":[]}},"#
                + #"{"kind":"broad","route":{"distanceMeters":880,"durationSeconds":780,"steps":[]}}]}"#
            return (200, Data(body.utf8))
        }
        let lines = try await RouteService(client: stubbedClient()).walkLines(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, lang: .ko, via: nil)
        #expect(lines.lines.map(\.lineKind) == [.shortest, .broad])
        #expect(lines.failedLines.isEmpty) // 필드 부재 = 실패 없음
        #expect(capturedQuery?.filter { $0.name == "lines" }.map(\.value) == ["2"])
        // 판본 2 문장(E62)을 늘 싣는다. 건너는 길 이름은 판본 2의 일부라 파라미터가 없다.
        #expect(capturedQuery?.filter { $0.name == "wording" }.map(\.value) == ["2"])
        #expect(capturedQuery?.contains(where: { $0.name == "crossingRoad" }) == false)
        for name in ["accessible", "variant", "includeGeometry", "alternatives", "lang"] {
            #expect(capturedQuery?.contains(where: { $0.name == name }) == false)
        }
    }

    /// 기하 응답의 `kind`(E42)는 받은 경로의 성질 — 원시 문자열로 받아 모르는 값·부재는 nil.
    @Test func walkBriefingKindDecodesLeniently() throws {
        func decode(_ kind: String?) throws -> WalkRouteBriefing {
            let tail = kind.map { #","kind":"\#($0)""# } ?? ""
            let json = #"{"distanceMeters":1,"durationSeconds":1,"steps":[]"# + tail + "}"
            return try JSONDecoder().decode(WalkRouteBriefing.self, from: Data(json.utf8))
        }
        #expect(try decode("broad").lineKind == .broad)
        #expect(try decode("scenic").lineKind == nil)
        #expect(try decode(nil).lineKind == nil)
    }

    /// 줄 종류의 안내 요청 축(E42): 최단→variant, 계단 회피→accessible, 큰길·추천→기본.
    @Test func walkLineKindProjectsGuideRequestAxis() {
        #expect(WalkLineKind.shortest.variant == .shortest && !WalkLineKind.shortest.accessible)
        #expect(WalkLineKind.accessible.variant == nil && WalkLineKind.accessible.accessible)
        #expect(WalkLineKind.broad.variant == nil && !WalkLineKind.broad.accessible)
        #expect(WalkLineKind.recommended.variant == nil && !WalkLineKind.recommended.accessible)
    }

    /// 조회가 실패해 빠진 줄(E52 판정 (나)): 판본 2 additive `failedLines`를 원시 문자열 그대로 나른다.
    @Test func walkLinesCarriesFailedLines() async throws {
        StubURLProtocol.handler = { _ in
            let body = #"{"lines":[{"kind":"shortest","route":{"distanceMeters":850,"durationSeconds":720,"steps":[]}}],"#
                + #""failedLines":["broad","accessible"]}"#
            return (200, Data(body.utf8))
        }
        let list = try await RouteService(client: stubbedClient()).walkLines(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, lang: .ko, via: nil)
        #expect(list.lines.map(\.lineKind) == [.shortest])
        #expect(list.failedLines == ["broad", "accessible"])
    }

    /// 안내 중 전환 대상(E52): 다른 줄 중 계단 회피 우선, 없으면 첫 다른 줄, 줄이 이것뿐이면 nil.
    @Test func walkSwitchAlternatePrefersAccessible() {
        let three: [WalkLineKind] = [.shortest, .broad, .accessible]
        #expect(WalkLineKind.switchAlternate(for: .shortest, among: three) == .accessible)
        #expect(WalkLineKind.switchAlternate(for: .broad, among: three) == .accessible)
        #expect(WalkLineKind.switchAlternate(for: .accessible, among: three) == .shortest)
        // 두 줄 이하는 종전("반대편 줄")과 같다.
        #expect(WalkLineKind.switchAlternate(for: .shortest, among: [.shortest, .broad]) == .broad)
        #expect(WalkLineKind.switchAlternate(for: .broad, among: [.shortest, .broad]) == .shortest)
        #expect(WalkLineKind.switchAlternate(for: .recommended, among: [.recommended, .shortest]) == .shortest)
        #expect(WalkLineKind.switchAlternate(for: .shortest, among: [.shortest]) == nil)
    }
}

// 경유지(N4): `via`는 "위도,경도" 한 파라미터(서버 spec §2.1). nil이면 파라미터 자체를
// 생략해 기존 요청과 byte-identical(옵트인 필드는 키 자체가 없다).
extension StubNetworkTests {
    @Test func walkViaSendsLatLngPair() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"result":null}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).walk(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, accessible: false, lang: .ko,
            via: (lat: 37.55, lng: 127.05))
        #expect(capturedQuery?.contains(where: { $0.name == "via" && $0.value == "37.55,127.05" }) == true)
    }

    @Test func carViaNilOmitsParam() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"distanceMeters":1,"durationSeconds":1,"taxiFare":0,"tollFare":0,"guides":[]}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).car(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, lang: "ko", via: nil, traffic: false)
        #expect(capturedQuery?.contains(where: { $0.name == "via" }) == false)
    }

    /// A26: 자동차도 walk와 같은 규율 — `lang`은 기본값 없는 필수 인자이고, ko는 파라미터를
    /// 생략해 기존 요청과 byte-identical, 비-ko만 실어 서버가 en 문장(NCP)을 고르게 한다.
    @Test func carSendsLangOnlyForNonKorean() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"distanceMeters":1,"durationSeconds":1,"taxiFare":0,"tollFare":0,"guides":[]}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).car(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, lang: "en", via: nil, traffic: false)
        #expect(capturedQuery?.contains(where: { $0.name == "lang" && $0.value == "en" }) == true)

        _ = try await RouteService(client: stubbedClient()).car(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, lang: "ko", via: nil, traffic: false)
        #expect(capturedQuery?.contains(where: { $0.name == "lang" }) == false)
    }

    /// E80 §2: 정체는 옵트인 — 켜면 `traffic=1`, 끄면 파라미터 없음(종전 요청과 byte-identical). 응답 `congestion`은
    /// 정체 목록·null·키 부재 모두 디코딩된다.
    @Test func carTrafficOptIn() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"distanceMeters":1,"durationSeconds":1,"taxiFare":0,"tollFare":0,"guides":[],"congestion":{"jams":[{"road":null,"startMeters":10,"lengthMeters":600,"start":{"lat":37.5,"lng":127},"end":{"lat":37.5,"lng":127.01}}]}}"#.utf8))
        }
        let on = try await RouteService(client: stubbedClient()).car(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, lang: "ko", via: nil, traffic: true)
        #expect(capturedQuery?.contains(where: { $0.name == "traffic" && $0.value == "1" }) == true)
        #expect(on.congestion?.jams.first?.lengthMeters == 600)
        #expect(on.congestion?.jams.first?.road == nil)

        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"distanceMeters":1,"durationSeconds":1,"taxiFare":0,"tollFare":0,"guides":[],"congestion":null}"#.utf8))
        }
        let off = try await RouteService(client: stubbedClient()).car(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, lang: "ko", via: nil, traffic: false)
        #expect(capturedQuery?.contains(where: { $0.name == "traffic" }) == false)
        #expect(off.congestion == nil)
    }

    /// E80 설계 리뷰 m7: 정체 형식이 어긋나도 경로는 산다 — 정체만 nil(정보 없음)로 접는다.
    @Test func carMalformedCongestionKeepsRoute() async throws {
        StubURLProtocol.handler = { _ in
            (200, Data(#"{"distanceMeters":1,"durationSeconds":1,"taxiFare":0,"tollFare":0,"guides":[],"provider":"tmap","congestion":{"jams":[{"road":null,"startMeters":"x"}]}}"#.utf8))
        }
        let b = try await RouteService(client: stubbedClient()).car(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, lang: "ko", via: nil, traffic: true)
        #expect(b.provider == "tmap")
        #expect(b.congestion == nil)
    }
}

// E27: 대중교통 `lang` — 비-ko만 파라미터를 실어 ko 요청은 종전과 byte-identical(walk 동형).
extension StubNetworkTests {
    @Test func transitLangEnRequestsLangParam() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"result":null}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).transit(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, includeStops: true, lang: "en")
        #expect(capturedQuery?.contains(where: { $0.name == "lang" && $0.value == "en" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "includeStops" && $0.value == "1" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "lanes" && $0.value == "1" }) == true)
        _ = try await RouteService(client: stubbedClient()).transit(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1, lang: "ko")
        #expect(capturedQuery?.contains(where: { $0.name == "lang" }) == false)
        #expect(capturedQuery?.contains(where: { $0.name == "includeStops" }) == false)
    }

    @Test func stationAndNearbyLangEnRequestsLangParam() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"meta":null,"arrivals":null,"timetable":null,"stations":[]}"#.utf8))
        }
        let station = StationService(client: stubbedClient())
        _ = try await station.meta(station: "강남", lang: "en", lat: 37.5, lng: 127.0)
        #expect(capturedQuery?.contains(where: { $0.name == "lang" && $0.value == "en" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "lat" && $0.value == "37.5" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "lng" && $0.value == "127.0" }) == true)
        _ = try await station.arrivals(station: "강남", lang: "ko", lat: 37.5, lng: 127.0)
        #expect(capturedQuery?.contains(where: { $0.name == "lang" }) == false)
        #expect(capturedQuery?.contains(where: { $0.name == "lat" && $0.value == "37.5" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "lng" && $0.value == "127.0" }) == true)
        _ = try await station.metroFacilities(station: "강남", lang: "en", lat: 37.5, lng: 127.0)
        #expect(capturedQuery?.contains(where: { $0.name == "lat" && $0.value == "37.5" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "lng" && $0.value == "127.0" }) == true)
        _ = try await station.timetable(station: "강남", lang: "en", lat: 37.5, lng: 127.0)
        #expect(capturedQuery?.contains(where: { $0.name == "lang" && $0.value == "en" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "lat" && $0.value == "37.5" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "lng" && $0.value == "127.0" }) == true)
        _ = try await NearbyService(client: stubbedClient()).subwayArrivals(lat: 37.5, lng: 127.0, lang: "en")
        #expect(capturedQuery?.contains(where: { $0.name == "lang" && $0.value == "en" }) == true)
    }

    /// E62: 안내 조회는 판본 2를 늘 싣고, 건너는 길 이름은 판본 2의 일부라 따로 보내지 않는다(정식판 졸업).
    @Test func walkSendsWordingTwoWithoutCrossingRoad() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"result":null}"#.utf8))
        }
        _ = try await RouteService(client: stubbedClient()).walk(
            originLat: 37.5, originLng: 127.0, destLat: 37.6, destLng: 127.1,
            accessible: false, lang: .ko, includeGeometry: true, via: nil)
        #expect(capturedQuery?.filter { $0.name == "wording" }.map(\.value) == ["2"])
        #expect(capturedQuery?.contains(where: { $0.name == "crossingRoad" }) == false)
    }
}


extension StubNetworkTests {
    @Test func seoulWaitRouteSetAndSingleRouteAreExclusive() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"mode":"seoulBus","status":"empty"}"#.utf8))
        }
        let service = TransitTrackService(client: stubbedClient())
        _ = try await service.seoulWait(arsId: "01001", routeId: "R1", routeIds: ["R1", "R2"], lang: "ko")
        #expect(capturedQuery?.contains(where: { $0.name == "routeIds" && $0.value == "R1,R2" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "routeId" }) == false)
        _ = try await service.seoulWait(arsId: "01001", routeId: "R2", routeIds: nil, lang: "en")
        #expect(capturedQuery?.contains(where: { $0.name == "routeId" && $0.value == "R2" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "routeIds" }) == false)
    }
}

extension StubNetworkTests {
    @Test func tagoTrackRouteNosAndRouteNoAreExclusive() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"mode":"tagoBus","status":"empty"}"#.utf8))
        }
        let service = TransitTrackService(client: stubbedClient())
        _ = try await service.tagoTrack(
            cityCode: "25", nodeId: "DJB1", routeNo: "1711", routeNos: ["1711", "7016"], lang: "ko")
        #expect(capturedQuery?.contains(where: { $0.name == "routeNos" && $0.value == "1711,7016" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "routeNo" }) == false)
        _ = try await service.tagoTrack(cityCode: "25", nodeId: "DJB1", routeNo: "1711", routeNos: nil, lang: "ko")
        #expect(capturedQuery?.contains(where: { $0.name == "routeNo" && $0.value == "1711" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "routeNos" }) == false)
    }

    @Test func seoulLanesSendsSixParamsAndDecodes() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"status":"ok","routes":[{"routeId":"R2","lineName":"273"}],"unverified":2}"#.utf8))
        }
        let service = TransitTrackService(client: stubbedClient())
        let env = try await service.seoulLanes(
            arsId: "13045", boardId: "112000430", alightId: "100000384", routeId: "100100047", lang: "en")
        let got = Dictionary(uniqueKeysWithValues: (capturedQuery ?? []).map { ($0.name, $0.value ?? "") })
        #expect(got == [
            "mode": "seoulBus", "phase": "lanes", "arsId": "13045", "boardId": "112000430",
            "alightId": "100000384", "routeId": "100100047", "lang": "en",
        ])
        #expect(env.routes == [TransitLaneRoute(routeId: "R2", lineName: "273")])
        #expect(env.unverified == 2)
    }

    @Test func seoulLanesDecodesAbsentRoutes() async throws {
        StubURLProtocol.handler = { _ in (200, Data(#"{"status":"ok"}"#.utf8)) }
        let service = TransitTrackService(client: stubbedClient())
        let env = try await service.seoulLanes(arsId: "a", boardId: "b", alightId: "c", routeId: "d", lang: "ko")
        #expect(env.routes == nil && env.unverified == nil)
    }
}
