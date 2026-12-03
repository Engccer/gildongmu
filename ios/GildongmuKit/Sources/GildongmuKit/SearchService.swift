import Foundation

/// 섹션 하나의 3-state: 성공(빈 배열 포함)과 조회 실패를 분리한다.
/// "0건"과 "실패"를 뭉개지 않는 3-state 불변식의 타입 표현(뷰가 섹션별로 실패를 낭독 가능).
public enum SectionState<Element: Sendable>: Sendable {
    case loaded([Element])
    case failed

    public var items: [Element] {
        if case .loaded(let items) = self { return items }
        return []
    }

    public var isFailed: Bool {
        if case .failed = self { return true }
        return false
    }
}

/// 검색 결과 섹션 하나. 순서는 SearchOutcome.orderedSections가 정한다.
public enum SearchSection: Sendable {
    case places([Place])
    case addresses([JusoAddress])
    case web([WebSearchResult])

    public var count: Int {
        switch self {
        case .places(let v): v.count
        case .addresses(let v): v.count
        case .web(let v): v.count
        }
    }
}

/// 한 검색의 최종 산출.
public struct SearchOutcome: Sendable {
    public let places: SectionState<Place>
    public let addresses: SectionState<JusoAddress>
    public let web: SectionState<WebSearchResult>
    /// 장소 섹션에 답한 provider(`PlaceSearchResult.provider`, 실패면 nil). iOS는 서버 키를
    /// 모르므로 "merged"·"naver-local"이 곧 네이버 키 보유의 유일한 관측 채널이다
    /// (리뷰순 토글 노출 조건, spec 2026-08-17 §6).
    public let placesProvider: String?

    public init(
        places: SectionState<Place>,
        addresses: SectionState<JusoAddress>,
        web: SectionState<WebSearchResult>,
        placesProvider: String? = nil
    ) {
        self.places = places
        self.addresses = addresses
        self.web = web
        self.placesProvider = placesProvider
    }

    /// 정본 두 트랙(장소·주소) 호출이 모두 실패했는가. 3-state 불변식의 신호:
    /// 뷰가 "결과 없음"과 "조회 실패"를 분리해 낭독한다. 빈 결과의 성공 응답은 false.
    public var allFailed: Bool { places.isFailed && addresses.isFailed }

    /// 빈 섹션 제외 + 건수 내림차순(웹 orderResultSections 미러, 안정 정렬).
    public var orderedSections: [SearchSection] {
        let all: [SearchSection] = [.places(places.items), .addresses(addresses.items), .web(web.items)]
        return all.filter { $0.count > 0 }.sorted { $0.count > $1.count }
    }
}

/// 검색 오케스트레이션. 웹 runQuerySearch의 의미론 미러:
/// 장소+주소 병렬, 웹은 둘 다 0건일 때만, 섹션 실패는 SectionState.failed로 격리.
/// 좌표는 있으면 그대로 API로 전달해 서버(카카오 정확도순+근접 블렌딩)가 정렬을
/// 담당한다(정확도순 전환, 웹 스펙 2026-07-20 미러). 클라 재정렬은 하지 않는다.
public struct SearchService: Sendable {
    let client: APIClient
    public init(client: APIClient) { self.client = client }

    /// includeWeb=false는 길찾기 필드 후보 검색용(웹 EndpointField 미러): 후보엔
    /// 좌표가 필요해 웹 결과가 무의미하고, 유료 Perplexity 폴백 호출도 회피한다.
    /// sort=.review는 장소 트랙만 네이버 리뷰순으로 바꾼다(주소·웹은 정렬 축이 없다).
    /// seoulNames는 **기본값 없는 필수 인자**: 검색 탭만 true(출처 줄을 그린다), 나머지는 false.
    /// 미지정(.accuracy)이면 sort 파라미터를 붙이지 않는다(기존 요청과 바이트 동일).
    public func search(query: String, lat: Double?, lng: Double?, lang: String, seoulNames: Bool, includeWeb: Bool = true, sort: PlaceSort = .accuracy) async -> SearchOutcome {
        var coordQuery: [URLQueryItem] = [URLQueryItem(name: "query", value: query)]
        if let lat, let lng {
            coordQuery.append(URLQueryItem(name: "lat", value: String(lat)))
            coordQuery.append(URLQueryItem(name: "lng", value: String(lng)))
        }
        var placesQuery = coordQuery + [URLQueryItem(name: "lang", value: lang)]
        if sort == .review {
            placesQuery.append(URLQueryItem(name: "sort", value: "review"))
        }
        // 서울시 표기사전 이름은 출처 문장을 그리는 화면(검색 탭)만 요청한다. 기본값을 두지 않는다 —
        // 생략이 컴파일을 통과하면 출처 문장 없는 화면에 사전 이름이 새어 나간다(E94). 영어일 때만 싣는다.
        if seoulNames && lang == "en" {
            placesQuery.append(URLQueryItem(name: "seoulNames", value: "1"))
        }
        async let placesTask: PlaceSearchResult? = try? client.get("/api/places", query: placesQuery)
        async let addressTask: AddressSearchResponse? = try? client.get("/api/address/search", query: [URLQueryItem(name: "query", value: query)])

        let placesResult = await placesTask
        let places: SectionState<Place> = placesResult.map { .loaded($0.places) } ?? .failed
        let addresses: SectionState<JusoAddress> = (await addressTask).map { .loaded($0.addresses) } ?? .failed

        // 웹 폴백: 정본 두 트랙이 모두 빈 결과일 때만(실패도 빈 결과로 취급, 기존 의미 유지).
        var web: SectionState<WebSearchResult> = .loaded([])
        if includeWeb && places.items.isEmpty && addresses.items.isEmpty {
            let webResponse: WebSearchResponse? = try? await client.get("/api/search/web", query: [URLQueryItem(name: "query", value: query)])
            web = webResponse.map { .loaded($0.web) } ?? .failed
        }
        return SearchOutcome(places: places, addresses: addresses, web: web, placesProvider: placesResult?.provider)
    }

    /// 주소 → 좌표(카카오 지오코딩 프록시 `/api/geocode`). 웹 EndpointField
    /// selectAddress 미러: 주소 후보엔 좌표가 없어 선택 시점에 변환한다.
    /// 실패는 throw(호출자가 coordError 통지, 3-state).
    public func geocode(query: String, limit: Int = 1) async throws -> [AddressMatch] {
        let response: GeocodeResponse = try await client.get("/api/geocode", query: [
            URLQueryItem(name: "query", value: query),
            URLQueryItem(name: "limit", value: String(limit)),
        ])
        return response.matches
    }

    /// 좌표 → 대표 주소(역지오코딩 `/api/geocode/reverse`, 웹 F-B 미러).
    /// "현재 위치" 라벨 주소 병기용. 매칭 없음은 `address` nil(정보 없음), 실패는 throw —
    /// 호출자는 주소가 부가 정보이므로 조용히 병기를 생략한다(3-state).
    /// `lang`은 **기본값 없는 필수 인자**다(`AppLanguage.dataLocale`) — en이면 서버가 juso 공식 영문
    /// (`addressEn`) 또는 규칙 로마자(`addressRoman`)를 함께 싣는다(E28). 빠뜨린 호출은 조용히
    /// 한글만 받는 경로가 되므로 인자로 강제한다.
    public func reverseGeocode(lat: Double, lng: Double, lang: String) async throws -> ReverseGeocodeResponse {
        try await client.get("/api/geocode/reverse", query: [
            URLQueryItem(name: "lat", value: String(lat)),
            URLQueryItem(name: "lng", value: String(lng)),
            URLQueryItem(name: "lang", value: lang),
        ])
    }

    /// 목적지 출입구 승격 조회(A11, `/api/places/entrance`).
    ///
    /// 넓은 부지(학교·아파트단지)는 검색이 주는 대표 좌표가 본관이고 도보 경로는 정문에서
    /// 끝나, 그 차이가 통째로 종점 오프셋이 되어 도착 판정이 성립하지 않는다(등교 실보행
    /// 실측 58.8m → 승격 후 4.5m).
    ///
    /// ⚠ 어느 출입구인지는 **서버가 정한다**(자격·이득 게이트 포함) — Kit 미러를 두지
    /// 않는 것이 설계다. 여기서는 좌표 하나를 받아 그대로 목적지로 삼는다.
    ///
    /// ⚠ 실패·부재 모두 nil이다. 둘 다 "대표 좌표로 안내"라는 같은 행동으로 수렴하므로
    /// 호출자가 가를 이유가 없다(3-state의 예외가 아니라, 상태가 둘뿐인 축이다).
    public func destinationEntrance(
        name: String, lat: Double, lng: Double, fromLat: Double?, fromLng: Double?
    ) async -> EntranceMatch? {
        var query = [
            URLQueryItem(name: "name", value: name),
            URLQueryItem(name: "lat", value: String(lat)),
            URLQueryItem(name: "lng", value: String(lng)),
        ]
        if let fromLat, let fromLng {
            query.append(URLQueryItem(name: "fromLat", value: String(fromLat)))
            query.append(URLQueryItem(name: "fromLng", value: String(fromLng)))
        }
        // 웹 `fetchEntrance`와 같은 2초 예산(spec §5). 대부분의 목적지는 출입구가 없어
        // 이 왕복은 **이득 없이 본 조회 앞에 붙는 지연**이고, 상한이 없으면 upstream이
        // 느릴 때 길찾기 조회 전체가 최대 60초 멈춘다(독립 리뷰 2건이 같은 지적).
        let response: EntranceResponse? = try? await client.get(
            "/api/places/entrance", query: query, timeout: 2
        )
        return response?.entrance
    }
}

/// 승격된 출입구. `meters`는 대표 좌표에서의 거리(= 승격 폭).
public struct EntranceMatch: Decodable, Sendable, Equatable {
    public let name: String
    public let lat: Double
    public let lng: Double
    public let meters: Double
}

struct EntranceResponse: Decodable, Sendable {
    let entrance: EntranceMatch?
}
