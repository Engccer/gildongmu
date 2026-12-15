import Testing
import Foundation
@testable import GildongmuKit

// StubURLProtocol.handler 공유 상태를 쓰므로 StubNetworkTests 직렬 스위트에 편입.
// "더 보기" 단계 공개(웹 계약 미러): kidsPlaces·surroundings·BarrierFreeService.nearby는
// limit=50을 옵트인 명시 요청해야 하고, 비대상 메서드(clinics)는 오염되지 않아야 한다.
extension StubNetworkTests {
    @Test func kidsPlacesRequestsFetchLimit() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"kids":[]}"#.utf8))
        }
        _ = try await NearbyService(client: stubbedClient()).kidsPlaces(lat: 37.5, lng: 127.0)
        #expect(capturedQuery?.contains(where: { $0.name == "limit" && $0.value == "50" }) == true)
    }

    @Test func surroundingsRequestsFetchLimit() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"places":[]}"#.utf8))
        }
        _ = try await NearbyService(client: stubbedClient()).surroundings(lat: 37.5, lng: 127.0)
        #expect(capturedQuery?.contains(where: { $0.name == "limit" && $0.value == "50" }) == true)
    }

    @Test func barrierFreeNearbyRequestsFetchLimit() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"places":[]}"#.utf8))
        }
        _ = try await BarrierFreeService(client: stubbedClient()).nearby(lat: 37.5, lng: 127.0)
        #expect(capturedQuery?.contains(where: { $0.name == "limit" && $0.value == "50" }) == true)
    }

    /// 대조: clinics는 limit 확장 대상이 아니다 — 오염 방지 단언.
    @Test func clinicsDoesNotRequestFetchLimit() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"clinics":[]}"#.utf8))
        }
        _ = try await NearbyService(client: stubbedClient()).clinics(lat: 37.5, lng: 127.0)
        #expect(capturedQuery?.contains(where: { $0.name == "limit" }) == false)
    }

    /// E65: 둘러보기의 로터 「상세 보기」 재료(`places=1`)와 역 제목 로터 재료(`coords=1`)는 옵트인이다.
    @Test func nearbyOverviewRequestsDetailPlaces() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"data":null}"#.utf8))
        }
        _ = try await NearbyService(client: stubbedClient()).nearbyOverview(lat: 37.5, lng: 127.0, lang: "ko")
        #expect(capturedQuery?.contains(where: { $0.name == "places" && $0.value == "1" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "bars" && $0.value == "1" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "lang" }) == false)
        _ = try await NearbyService(client: stubbedClient()).nearbyOverview(lat: 37.5, lng: 127.0, lang: "en")
        #expect(capturedQuery?.contains(where: { $0.name == "lang" && $0.value == "en" }) == true)
    }

    @Test func subwayArrivalsRequestsStationCoords() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            return (200, Data(#"{"stations":[]}"#.utf8))
        }
        _ = try await NearbyService(client: stubbedClient()).subwayArrivals(lat: 37.5, lng: 127.0, lang: "ko")
        #expect(capturedQuery?.contains(where: { $0.name == "coords" && $0.value == "1" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "lang" }) == false)
    }

    /// E94: 버스·행사도 비-ko에만 `lang`을 싣는다.
    @Test func busAndEventsSendLangOnlyForNonKorean() async throws {
        var capturedQuery: [URLQueryItem]?
        StubURLProtocol.handler = { request in
            capturedQuery = URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems
            let path = request.url!.path
            return (200, Data((path.hasSuffix("/bus/nearby") ? #"{"stops":[]}"# : #"{"events":[],"total":0}"#).utf8))
        }
        let svc = NearbyService(client: stubbedClient())
        _ = try await svc.busStops(lat: 37.5, lng: 127.0, lang: "en")
        #expect(capturedQuery?.contains(where: { $0.name == "lang" && $0.value == "en" }) == true)
        _ = try await svc.busStops(lat: 37.5, lng: 127.0, lang: "ko")
        #expect(capturedQuery?.contains(where: { $0.name == "lang" }) == false)
        _ = try await svc.cultureEvents(lat: 37.5, lng: 127.0, lang: "en")
        #expect(capturedQuery?.contains(where: { $0.name == "lang" && $0.value == "en" }) == true)
        #expect(capturedQuery?.contains(where: { $0.name == "limit" && $0.value == "50" }) == true)
        _ = try await svc.cultureEvents(lat: 37.5, lng: 127.0, lang: "ko")
        #expect(capturedQuery?.contains(where: { $0.name == "lang" }) == false)
    }

    /// E94: 영문 필드는 있으면 값, 없으면 nil(디코딩 호환).
    @Test func englishFieldsDecodeOptionally() throws {
        let bus = #"{"routeId":"1","routeNo":"272","routeType":"간선버스","routeTypeEn":"Trunk bus","arrivalSeconds":60,"prevStationCount":1,"lowFloor":true,"source":"seoul"}"#
        let a = try JSONDecoder().decode(BusArrival.self, from: Data(bus.utf8))
        #expect(a.routeTypeEn == "Trunk bus")
        let b = try JSONDecoder().decode(BusArrival.self, from: Data(bus.replacingOccurrences(of: #""routeTypeEn":"Trunk bus","#, with: "").utf8))
        #expect(b.routeTypeEn == nil)
        #expect(b.arrivalMessageEn == nil)
        // E94 넷째 웨이브 2: 도착 문장 영문.
        let c = try JSONDecoder().decode(BusArrival.self, from: Data(bus.replacingOccurrences(of: #""source""#, with: #""arrivalMessage":"곧 도착","arrivalMessageEn":"Arriving soon","source""#).utf8))
        #expect(c.arrivalMessage == "곧 도착"); #expect(c.arrivalMessageEn == "Arriving soon")
        let ev = #"{"id":"e","title":"t","category":"전시/미술","categoryEn":"Exhibition","place":"p","district":"강남구","districtEn":"Gangnam-gu","dateText":"d","timeText":"t","isFree":true,"target":"x","lat":37.5,"lng":127.0,"distanceMeters":10}"#
        let e = try JSONDecoder().decode(CultureEvent.self, from: Data(ev.utf8))
        #expect(e.categoryEn == "Exhibition"); #expect(e.districtEn == "Gangnam-gu")
        let e2 = try JSONDecoder().decode(CultureEvent.self, from: Data(ev.replacingOccurrences(of: #""categoryEn":"Exhibition","#, with: "").replacingOccurrences(of: #""districtEn":"Gangnam-gu","#, with: "").utf8))
        #expect(e2.categoryEn == nil); #expect(e2.districtEn == nil)
    }
}
