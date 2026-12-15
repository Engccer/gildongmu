import Foundation

/// 옵트인 확장 요청 — 라우트 기본 상한(around=12·kids=8)은 limit 미지정 소비자(CLI/MCP)용,
/// "더 보기" 재료는 이 앱이 limit으로 명시 확보한다(웹 FETCH_LIMIT 미러).
private let fetchLimit = 50

/// 내 주변 6종 조회. 전 라우트 `GET ?lat=&lng=` 균일 계약(M2 plan).
/// 실패는 throw(APIError) — 3-state(권한 거부/조회 실패/0건) 매핑은 뷰모델 몫.
public struct NearbyService: Sendable {
    let client: APIClient

    public init(client: APIClient) { self.client = client }

    /// `lang`(E27) — en이면 노선·도착 영문 필드를 additive로 받는다(비-ko만 파라미터, 기본값 없음).
    /// `coords=1`(E65)은 역 좌표 옵트인 — 역 제목 로터의 재료라 이 앱은 늘 보낸다.
    public func subwayArrivals(lat: Double, lng: Double, lang: String) async throws -> SubwayNearbyResult {
        var query = coordQuery(lat: lat, lng: lng) + [URLQueryItem(name: "coords", value: "1")]
        if lang != "ko" { query.append(URLQueryItem(name: "lang", value: lang)) }
        let response: SubwayNearbyResponse = try await client.get(
            "/api/station/subway-arrival/nearby", query: query)
        return SubwayNearbyResult(stations: response.stations, nearest: response.nearest)
    }

    /// `lang`(E94) — en이면 `routeTypeEn`이 additive로 온다(비-ko만 파라미터, 기본값 없음).
    public func busStops(lat: Double, lng: Double, lang: String) async throws -> [BusStop] {
        var query = coordQuery(lat: lat, lng: lng)
        if lang != "ko" { query.append(URLQueryItem(name: "lang", value: lang)) }
        let response: BusNearbyResponse = try await client.get("/api/bus/nearby", query: query)
        return response.stops
    }

    public func bikeStations(lat: Double, lng: Double) async throws -> [BikeStation] {
        let response: BikeNearbyResponse = try await client.get(
            "/api/bike/nearby", query: coordQuery(lat: lat, lng: lng))
        return response.stations
    }

    /// 응답 전체를 넘긴다 — 절단(total)·소스 구분·보완 실패를 화면이 밝혀야 한다.
    public func clinics(lat: Double, lng: Double) async throws -> ClinicNearbyResponse {
        try await client.get("/api/clinic/nearby", query: coordQuery(lat: lat, lng: lng))
    }

    public func kidsPlaces(lat: Double, lng: Double) async throws -> [KidsPlace] {
        let response: KidsNearbyResponse = try await client.get(
            "/api/places/kids",
            query: coordQuery(lat: lat, lng: lng) + [URLQueryItem(name: "limit", value: String(fetchLimit))])
        return response.kids
    }

    public func surroundings(lat: Double, lng: Double) async throws -> [SurroundingPlace] {
        let response: AroundNearbyResponse = try await client.get(
            "/api/places/around",
            query: coordQuery(lat: lat, lng: lng) + [URLQueryItem(name: "limit", value: String(fetchLimit))])
        return response.places
    }

    /// 오늘 진행 중인 근처 문화행사(서울). 라우트 기본 상한은 12라 "더 보기" 재료를
    /// limit으로 명시 확보한다(kids·around 동형).
    /// `lang`(E94) — en이면 `categoryEn`·`districtEn`이 additive로 온다(비-ko만 파라미터, 기본값 없음).
    public func cultureEvents(lat: Double, lng: Double, lang: String) async throws -> [CultureEvent] {
        var query = coordQuery(lat: lat, lng: lng) + [URLQueryItem(name: "limit", value: String(fetchLimit))]
        if lang != "ko" { query.append(URLQueryItem(name: "lang", value: lang)) }
        let response: EventsNearbyResponse = try await client.get("/api/events/nearby", query: query)
        return response.events
    }

    /// M4 한눈에 보기 — 공통 반경 1km 집계. nil = data:null(전 키 부재, 구성 결함).
    /// `bars=1`은 술집 불릿 옵트인이다(서버 기본 응답에는 없다).
    /// `places=1`(E65)은 문장 속 장소의 상세 진입 재료 옵트인(로터 「상세 보기」).
    /// `lang`(E94) — en이면 역 노선 `lineEn`과 행사 `categoryEn`·`districtEn`이 additive로 온다(비-ko만 파라미터, 기본값 없음).
    public func nearbyOverview(lat: Double, lng: Double, lang: String) async throws -> NearbyOverview? {
        var query = coordQuery(lat: lat, lng: lng) + [URLQueryItem(name: "places", value: "1"), URLQueryItem(name: "bars", value: "1")]
        if lang != "ko" { query.append(URLQueryItem(name: "lang", value: lang)) }
        let response: NearbyOverviewResponse = try await client.get("/api/nearby/overview", query: query)
        return response.data
    }

    /// M1 부근 상황 재구성(요청형). 앵커 좌표 하나를 받아 입구 기준 좌우 묶음을 준다.
    /// nil = data:null(서버 키 미보유) — 소비자가 오류로 태운다(웹 parse 미러, 3-state).
    public func surroundingsScene(lat: Double, lng: Double) async throws -> SurroundingsScene? {
        let response: SurroundingsSceneResponse = try await client.get(
            "/api/surroundings/scene", query: coordQuery(lat: lat, lng: lng))
        return response.data
    }

    /// 노선 경유정류소(lazy 펼치기). cityCode는 source=="tago"일 때만 쿼리에 포함(웹 BusRouteStops.tsx 미러).
    public func busRouteStops(source: String, cityCode: String?, routeId: String) async throws -> [BusRouteStop] {
        var query = [
            URLQueryItem(name: "source", value: source),
            URLQueryItem(name: "routeId", value: routeId),
        ]
        if source == "tago", let cityCode {
            query.append(URLQueryItem(name: "cityCode", value: cityCode))
        }
        let response: BusRouteStopsResponse = try await client.get("/api/bus/route", query: query)
        return response.stops
    }
}
