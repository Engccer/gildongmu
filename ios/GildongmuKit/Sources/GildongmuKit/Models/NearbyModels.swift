import Foundation

// 내 주변 6종 도메인 모델 — 웹 `src/lib/types.ts` 미러(계약 정본은 웹 + Fixtures/*-nearby.json).
// distanceMeters는 전 라우트가 정수(m)로 반올림해 내려준다(Haversine·카카오 정본 공통).
// status·kind류 문자열은 신규 값 추가에 깨지지 않도록 String으로 둔다(SearchModels provider와 동일 원칙).

// MARK: - 지하철 도착

/// 한 역에 도착 예정인 열차 하나. 낭독 정본은 완성 문장 `message`(arvlMsg2) —
/// arrivalSeconds를 슬롯형으로 환산하면 운행종료에도 비0이라 오발화(웹 계약).
public struct SubwayArrival: Codable, Sendable, Hashable {
    /// 호선명(subwayId 코드 매핑, 미매핑 코드면 nil)
    public let line: String?
    /// 영문 호선명(`lang=en`에만, E27 표). 표 미스면 nil
    public let lineEn: String?
    /// 상/하행 또는 내/외선
    public let direction: String
    /// 영문 방향(Up·Down·Inner Circle·Outer Circle, `lang=en`에만)
    public let directionEn: String?
    /// 행선 안내 완성 문구("{종착역}행 - {주요경유}방면") — 종착 낭독 정본
    public let trainLineNm: String
    /// 영문 행선("To Seongsu via Yeoksam", `lang=en`에만)
    public let trainLineNmEn: String?
    /// 종착역명(trainLineNm에 포함되나 정합·필터용 보조)
    public let destination: String
    /// 도착 메시지(완성 문장, 낭독 정본. 예 "곧 도착"·"전역 출발")
    public let message: String
    /// 영문 도착 문장(`lang=en`에만, 코드×문장 행렬 밖이면 nil — 그 줄은 한국어 원문으로)
    public let messageEn: String?
    /// 현재 위치(arvlMsg3, 없을 수 있음)
    public let currentLocation: String?
    /// 영문 현재 위치(`lang=en`에만)
    public let currentLocationEn: String?
    /// 도착 예정(초). 0이면 진입/도착
    public let arrivalSeconds: Int
    /// 급행 여부 — 텍스트로 흡수해 표시
    public let express: Bool
}

/// 내 주변 지하철역 + 실시간 도착 묶음.
public struct NearbySubwayStation: Codable, Sendable, Hashable {
    /// 역명("역" 접미사 제거)
    public let stationName: String
    /// 영문 역명(seed 메타, 없을 수 있음)
    public let nameEn: String?
    /// 이 역을 지나는 노선들(환승역은 여럿)
    public let lines: [String]
    /// `lines`의 영문(`lang=en`에만, 하나라도 미지면 배열 전체 nil — 한 줄 안 언어 혼합 금지)
    public let linesEn: [String]?
    public let distanceMeters: Int
    /// seed 역 좌표(옵트인 `coords=1`, E65) — 역 제목 로터(상세·길찾기·전화)의 재료. 없으면 그 액션도 없다.
    public var lat: Double? = nil
    public var lng: Double? = nil
    /// 넷을 뭉개지 않는다 — "ok"(arrivals 정본, 0건=정상적 열차 없음) /
    /// "unavailable"(조회 실패) / "closed"(운행 시간 밖 확정, firstTime 동반) /
    /// "unknown"(실시간 미제공 역이거나 판정 불가).
    public let arrivalStatus: String
    public let arrivals: [SubwayArrival]
    /// 다음 첫차 "HH:MM"(closed일 때만). 서버가 그 역 시간표로 판정한 값이다.
    public let firstTime: String?
}

/// 조회 반경 안에 역이 0건일 때만 실리는 최근접 역 1곳.
/// 반경 밖이므로 "그 자리에서 탈 수 있다"는 뜻이 아니라, 거리를 보고
/// "걸어갈 만한가 / 이 지역엔 도시철도가 없는가"를 사용자가 판단하기 위한 정보다.
public struct NearestSubwayStation: Codable, Sendable, Hashable {
    public let stationName: String
    public let nameEn: String?
    public let lines: [String]
    /// `lines`의 영문(`lang=en`에만)
    public let linesEn: [String]?
    public let distanceMeters: Int
}

public struct SubwayNearbyResponse: Codable, Sendable {
    public let stations: [NearbySubwayStation]
    /// 0건일 때만 서버가 싣는다(결과가 있으면 잉여라 부재).
    public let nearest: NearestSubwayStation?
}

/// 화면 payload — 목록과 "0건일 때의 최근접 역"을 함께 옮긴다.
/// 배열만 옮기면 0건 안내에 쓸 정보가 상태 머신을 통과하지 못한다.
public struct SubwayNearbyResult: Sendable {
    public let stations: [NearbySubwayStation]
    public let nearest: NearestSubwayStation?

    public init(stations: [NearbySubwayStation], nearest: NearestSubwayStation?) {
        self.stations = stations
        self.nearest = nearest
    }
}

// MARK: - 버스 도착

/// 정류소에 도착 예정인 버스 하나.
public struct BusArrival: Codable, Sendable, Hashable {
    public let routeId: String
    /// 노선번호(예 "272")
    public let routeNo: String
    /// 노선유형(한글, 예 "간선버스")
    public let routeType: String
    /// `routeType`의 영문(`lang=en`에만, E94). 없으면 nil — 한국어 원문을 그대로 보인다.
    public var routeTypeEn: String? = nil
    public let arrivalSeconds: Int
    /// 남은 정류장 수
    public let prevStationCount: Int
    /// 저상버스 여부 — 교통약자 정본, 텍스트로 흡수해 표시
    public let lowFloor: Bool
    /// 완성 도착 문장(낭독 정본). 서울 TOPIS만 채움(arrmsg1) — TAGO는 nil이라 슬롯 조합 렌더
    public let arrivalMessage: String?
    /// `arrivalMessage`의 영문(`lang=en`에만, E94 넷째 웨이브 2 — 대중교통 안내와 같은 투영). 모양 밖이면 nil — 한국어 원문을 그대로 보인다.
    public var arrivalMessageEn: String? = nil
    /// 제공자("tago"/"seoul")
    public let source: String
}

/// 내 주변 버스 정류소 + 도착 묶음.
public struct BusStop: Codable, Sendable, Hashable {
    public let nodeId: String
    public let cityCode: String
    /// 정류소명(한글)
    public let name: String
    /// 정류소명 로마자(E28)
    public var nameRoman: String? = nil
    /// 정류소 표지판 번호(없을 수 있음)
    public let stopNo: String?
    public let lat: Double
    public let lng: Double
    public let distanceMeters: Int
    /// 제공자("tago"/"seoul")
    public let source: String
    /// "ok" / "unavailable" 2-state — 지하철과 달리 시간표 조인이 없어 운행 시간
    /// 밖을 가려내지 못한다(버스는 실시간이 빈 것과 운행 종료를 구분할 소스가 없다).
    public let arrivalStatus: String
    public let arrivals: [BusArrival]
}

public struct BusNearbyResponse: Codable, Sendable {
    public let stops: [BusStop]
}

// MARK: - 따릉이

/// 따릉이 대여소 하나. 정수 필드라 "0대"와 "정보 없음"의 구조적 혼동 없음.
public struct BikeStation: Codable, Sendable, Hashable {
    /// 대여소 ID(예 "ST-2749")
    public let stationId: String
    /// 대여소명(번호 접두 포함 원문)
    public let name: String
    /// 대여소명 로마자(E28)
    public var nameRoman: String? = nil
    public let lat: Double
    public let lng: Double
    public let distanceMeters: Int
    /// 거치대 총수
    public let racksTotal: Int
    /// 대여 가능 자전거 수
    public let bikesAvailable: Int
}

public struct BikeNearbyResponse: Codable, Sendable {
    public let stations: [BikeStation]
}

// MARK: - 소아 야간진료

/// 진료시간 한 칸 — HHMM 정수(예 1800, 2400=자정). 그 요일 정보가 없으면 둘 다 nil(=마감 아님, "정보 없음").
public struct ClinicHours: Codable, Sendable, Hashable {
    public let start: Int?
    public let end: Int?
}

/// 소아 야간진료 기관 하나. openStatus는 라우트가 요청 시점 KST로 덧붙이는 필드.
public struct NightClinic: Codable, Sendable, Identifiable, Hashable {
    /// 진료 상태 3-state — "정보 없음(unknown)"과 "마감(closed)"을 뭉개지 않는다.
    public struct OpenStatus: Codable, Sendable, Hashable {
        /// "open" / "closed" / "unknown"
        public let state: String
        /// 그 요일 진료 시작/종료 HHMM(없으면 nil)
        public let start: Int?
        public let end: Int?
    }

    /// 기관 ID(hpid)
    public let id: String
    public let name: String
    /// 기관명 로마자(E28)
    public var nameRoman: String? = nil
    public let address: String
    /// 대표 전화 — 없으면 ""
    public let phone: String
    /// 기관 종별(예 "의원"/"병원")
    public let kind: String
    /// 응급의료기관 분류명
    public let emergencyClass: String
    /// 찾아오는 길 안내 — 없으면 ""
    public let directions: String
    public let lat: Double
    public let lng: Double
    public let distanceMeters: Int
    /// 월~일·공휴일 진료시간(8칸)
    public let hours: [ClinicHours]
    /// 현재 진료 상태(라우트 계산)
    public let openStatus: OpenStatus
    /// 달빛어린이병원 지정 여부 — 지정 명부 true, 일반 소아과 보완 소스 false.
    /// 커버리지 확장(2026-07-26)으로 두 소스가 섞이면서 품질 보증 유무가 정보가 됐다.
    /// 구버전 응답 호환을 위해 optional(부재 = 구분 정보 없음).
    public let designated: Bool?
}

public struct ClinicNearbyResponse: Codable, Sendable {
    public let clinics: [NightClinic]
    /// 병합 후 전체 수(절단 전) — "N곳 중 M곳" 표기용. 구버전 응답은 nil.
    public let total: Int?
    /// 지정 명부(달빛) 분 — radiusMeters 내.
    public let designatedTotal: Int?
    /// 보완 소스(일반 소아청소년과) 분 — supplementRadiusMeters 내.
    public let supplementTotal: Int?
    public let radiusMeters: Int?
    public let supplementRadiusMeters: Int?
    /// 진료시간 판정 축("holiday"/"weekday") — 어느 기준으로 읽었는지 UI가 밝힌다.
    public let basis: String?
    /// 보완 소스 조회 실패 — 지정 기관만 표시 중임을 밝힌다(은폐 금지).
    public let supplementFailed: Bool?
}

// MARK: - 아이 놀 곳

/// 아이 놀 곳 하나(카카오 화이트리스트 정규화).
public struct KidsPlace: Codable, Sendable, Identifiable, Hashable {
    /// 카카오 장소 id("kakao-" 접두)
    public let id: String
    public let name: String
    /// 이름 로마자(E28)
    public var nameRoman: String? = nil
    /// 카카오 category_name 전체 계층
    public let category: String
    /// `category`의 영문 경로(A28, 전부 등재일 때만)
    public var categoryEn: String? = nil
    /// "kidscafe" / "playground" / "playcenter" / "park"
    public let kind: String
    /// "indoor" / "outdoor" / "unknown" — 3-state, unknown도 문장으로 표시
    public let indoorOutdoor: String
    public let distanceMeters: Int
    public let address: String
    public let roadAddress: String?
    public let lat: Double
    public let lng: Double
    public let phone: String?
    /// 카카오맵 상세 페이지
    public let link: String?
}

public struct KidsNearbyResponse: Codable, Sendable {
    public let kids: [KidsPlace]
}

// MARK: - 둘러보기

/// 둘러보기 장소 하나. bearing은 북 기준 절대 8방위 — heading 없는 기기라 정면-상대 방향 금지(웹 계약).
public struct SurroundingPlace: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let name: String
    /// 이름 로마자(E28)
    public var nameRoman: String? = nil
    /// 카테고리 키(10종: convenience·subway·restaurant·cafe·bank·pharmacy·hospital·mart·public·attraction)
    public let category: String
    /// 카카오 category_name 전체 계층(보조 표시)
    public let categoryRaw: String
    /// `categoryRaw`의 영문 경로(A28, 전부 등재일 때만)
    public var categoryEn: String? = nil
    public let distanceMeters: Int
    /// 8방위 소문자("n"·"ne"·"e"·"se"·"s"·"sw"·"w"·"nw") — fixture 실측
    public let bearing: String
    public let lat: Double
    public let lng: Double
    public let phone: String?
    public let link: String?
    /// 도로명주소(서버가 이미 싣는다). 나들이 「말로 묻기」 답 줄의 주소 복사가 쓴다(E82 spec 2026-12-09 A8). 없으면 nil.
    public var roadAddress: String? = nil
}

public struct AroundNearbyResponse: Codable, Sendable {
    public let places: [SurroundingPlace]
}

// MARK: - 버스 노선 경유 정류소

/// 노선 경유 정류소 하나(도착 항목 lazy 펼치기 전용). 거의 불변 데이터라 서버가 하루 캐시(웹 계약).
public struct BusRouteStop: Codable, Sendable, Hashable {
    public let nodeId: String
    public let name: String
    /// 정류소 순번(nodeord) — 오름차순
    public let order: Int
    public let lat: Double
    public let lng: Double
}

public struct BusRouteStopsResponse: Codable, Sendable {
    public let stops: [BusRouteStop]
}

// MARK: - 문화행사

/// 근처 문화행사 하나(서울 `culturalEventInfo` 슬림 투영, 웹 CultureEvent 미러).
/// 오늘 진행 중인 것만 서버가 판정해 내려주므로 앱에서 날짜를 다시 해석하지 않는다.
public struct CultureEvent: Codable, Sendable, Identifiable, Hashable {
    /// HMPG_ADDR의 cultcode("seoul-" 접두) 또는 제목|장소|시작일 복합키
    public let id: String
    public let title: String
    /// 제목·장소 로마자(E28). 분류는 로마자를 만들지 않는다.
    public var titleRoman: String? = nil
    /// "전시/미술"·"교육/체험"·"콘서트" 등
    public let category: String
    /// `category`의 영문(`lang=en`에만, E94). 없으면 nil.
    public var categoryEn: String? = nil
    public let place: String
    public var placeRoman: String? = nil
    /// 자치구
    public let district: String
    /// `district`의 영문(`lang=en`에만, E94). 없으면 nil.
    public var districtEn: String? = nil
    /// 원본 완성 표기("2026-06-04~2026-08-23") — 재조합 금지
    public let dateText: String
    /// "19:30"·"10:00 ~ 18:00 (월요일 휴관)" 등 자유텍스트
    public let timeText: String
    public let isFree: Bool
    /// 유료일 때만 존재하는 요금 원문
    public let fee: String?
    /// "누구나"·"24개월이상 관람가능" 등 자유텍스트
    public let target: String
    /// 상세·예매 페이지 — 유일한 후속 행동
    public let link: String?
    public let lat: Double
    public let lng: Double
    public let distanceMeters: Int
}

public struct EventsNearbyResponse: Codable, Sendable {
    public let events: [CultureEvent]
    /// 반경 내 절단 전 전체 수
    public let total: Int
}

// MARK: - 한눈에 보기 (M4, /api/nearby/overview)

// 웹 `src/lib/nearby-overview.ts` 미러. 서버는 구조화 데이터(개수·가까운 곳 2개·상태)만 내고
// 문장은 `buildOverviewLines`(LocationNarrative.swift)가 결정론 템플릿으로 조립한다.
// 불릿별 독립 3-state: 0건(none) ≠ 정보 없음(unavailable·uncovered) ≠ 실패(failed), 키 없음은 불릿 부재.

public struct OverviewPlace: Codable, Sendable, Hashable {
    public let name: String
    /// 이름 로마자(E28) — 비-ko 불릿이 `name` 대신 넣는다.
    public var nameRoman: String? = nil
    public let distanceMeters: Int
    /// 8방위 소문자(SurroundingPlace 동형)
    public let bearing: String
    /// 상세 진입 재료(옵트인 `places=1`, E65) — 식당·카페·아이 놀 곳·무장애. 채팅 카드와 같은 투영.
    public var place: Place? = nil
    /// 상세 진입 재료(옵트인 `places=1`, E65) — 문화 행사 원본.
    public var event: CultureEvent? = nil

    private enum CodingKeys: String, CodingKey { case name, nameRoman, distanceMeters, bearing, place, event }

    /// 옵트인 재료(`place`·`event`)는 관대하게 받는다 — 로터 액션 하나의 재료가 깨졌다고 「한눈에 보기」 문장 전체가
    /// 실패로 떨어지면 안 된다. 깨진 재료는 nil(= 그 장소의 액션 없음, 죽은 액션 금지와 같은 결과).
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decode(String.self, forKey: .name)
        nameRoman = try c.decodeIfPresent(String.self, forKey: .nameRoman)
        distanceMeters = try c.decode(Int.self, forKey: .distanceMeters)
        bearing = try c.decode(String.self, forKey: .bearing)
        place = try? c.decodeIfPresent(Place.self, forKey: .place)
        event = try? c.decodeIfPresent(CultureEvent.self, forKey: .event)
    }
}

public struct OverviewStation: Codable, Sendable, Hashable {
    public let name: String
    /// seed 영문 역명(원천 영문 — 로마자를 만들지 않는다).
    public var nameEn: String? = nil
    public let line: String?
    /// `line`의 영문 노선명(E94, `lang=en` 요청에만, 서버 E27 표). 부재면 `line` 그대로.
    public var lineEn: String? = nil
    public let bearing: String
    public let distanceMeters: Int
    /// seed 역 좌표(옵트인 `places=1`, E65) — 역 상세 진입 재료.
    public var lat: Double? = nil
    public var lng: Double? = nil
}

public enum OverviewBusStops: Sendable, Hashable {
    case ok(count: Int, nearest: [OverviewPlace])
    /// 반경 내 0건(JSON "none"). Swift 이름이 `empty`인 이유: Optional 스위치에서 `.none`이 nil과 겹친다.
    case empty
    /// TAGO 미커버 지역 — "없음"과 다르다(다시 볼 여지까지 없애는 것이 더 나쁘다).
    case uncovered
    case failed
}

public enum OverviewPlaceKind: String, Sendable, Hashable {
    case food, cafe, bar, kids, events, barrierFree
}

public enum OverviewPlaceState: Sendable, Hashable {
    /// countCapped = 상류 캡에 걸려 "N곳 이상"으로 말해야 하는 경우(식당·카페 30).
    case ok(count: Int, countCapped: Bool, nearest: [OverviewPlace])
    /// 반경 내 0건(JSON "none").
    case empty
    case unavailableSeoulOnly
    case failed
}

public enum OverviewBullet: Sendable, Hashable {
    /// busStops nil = 버스 조각 키 없음(조각 생략), station nil = 반경 내 역 없음.
    case transit(station: OverviewStation?, busStops: OverviewBusStops?)
    case place(OverviewPlaceKind, OverviewPlaceState)
}

public struct NearbyOverview: Sendable {
    /// 위치 문장 재료(행정동 + 도로명). 못 얻으면 nil.
    public let place: String?
    /// `place`의 로마자(주소 규칙, E28).
    public let placeRoman: String?
    public let radiusMeters: Int
    /// 순서 고정(transit, food, cafe, bar, kids, events, barrierFree). 모르는 kind·state는 버린다(화면이 죽지 않는다).
    public let bullets: [OverviewBullet]

    public init(place: String?, placeRoman: String? = nil, radiusMeters: Int, bullets: [OverviewBullet]) {
        self.place = place
        self.placeRoman = placeRoman
        self.radiusMeters = radiusMeters
        self.bullets = bullets
    }
}

extension NearbyOverview: Decodable {
    private enum Keys: String, CodingKey { case place, placeRoman, radiusMeters, bullets }
    private enum BulletKeys: String, CodingKey {
        case kind, state, station, busStops, count, countCapped, nearest, reason
    }
    private enum BusKeys: String, CodingKey { case state, count, nearest }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        place = try c.decodeIfPresent(String.self, forKey: .place)
        placeRoman = try c.decodeIfPresent(String.self, forKey: .placeRoman)
        radiusMeters = try c.decode(Int.self, forKey: .radiusMeters)
        var list = try c.nestedUnkeyedContainer(forKey: .bullets)
        var decoded: [OverviewBullet] = []
        while !list.isAtEnd {
            let b = try list.nestedContainer(keyedBy: BulletKeys.self)
            let kind = try b.decode(String.self, forKey: .kind)
            let state = try b.decode(String.self, forKey: .state)
            if kind == "transit" {
                let station = try b.decodeIfPresent(OverviewStation.self, forKey: .station)
                var bus: OverviewBusStops? = nil
                if b.contains(.busStops), !(try b.decodeNil(forKey: .busStops)) {
                    let bc = try b.nestedContainer(keyedBy: BusKeys.self, forKey: .busStops)
                    switch try bc.decode(String.self, forKey: .state) {
                    case "ok":
                        bus = .ok(count: try bc.decode(Int.self, forKey: .count),
                                  nearest: try bc.decode([OverviewPlace].self, forKey: .nearest))
                    case "none": bus = .empty
                    case "uncovered": bus = .uncovered
                    case "failed": bus = .failed
                    default: bus = nil
                    }
                }
                decoded.append(.transit(station: station, busStops: bus))
                continue
            }
            guard let placeKind = OverviewPlaceKind(rawValue: kind) else { continue }
            let placeState: OverviewPlaceState?
            switch state {
            case "ok":
                placeState = .ok(
                    count: try b.decode(Int.self, forKey: .count),
                    countCapped: try b.decodeIfPresent(Bool.self, forKey: .countCapped) ?? false,
                    nearest: try b.decodeIfPresent([OverviewPlace].self, forKey: .nearest) ?? [])
            case "none": placeState = .empty
            case "unavailable":
                placeState = (try b.decodeIfPresent(String.self, forKey: .reason)) == "seoulOnly" ? .unavailableSeoulOnly : nil
            case "failed": placeState = .failed
            default: placeState = nil
            }
            if let placeState { decoded.append(.place(placeKind, placeState)) }
        }
        bullets = decoded
    }
}

public struct NearbyOverviewResponse: Decodable, Sendable {
    /// null = 전 불릿 키 부재 + 위치 문장 없음(구성 결함). 소비자는 실패와 다른 문구로.
    public let data: NearbyOverview?
}
