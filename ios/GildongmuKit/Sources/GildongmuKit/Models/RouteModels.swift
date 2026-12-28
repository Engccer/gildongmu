import Foundation

// 경로 브리핑 도메인 모델: 웹 /api/route/car·/api/route/transit·/api/route/walk 계약 미러
// (계약 정본은 Fixtures/route-car.json·route-transit.json·route-walk.json).
// 단위 함정 주의: durationSeconds=초·totalMinutes/walkMinutes/minutes=분·fare류=원.
// mode는 신규 값 추가에 깨지지 않도록 String으로 둔다(기존 원칙).

// MARK: - 자동차 경로

/// 자동차 안내 구간의 링크별 도로명·길이(B1 기하 옵트인 — 무명 링크는 name nil).
public struct CarRoadLink: Codable, Sendable, Hashable {
    public let name: String?
    public let distanceMeters: Double

    public init(name: String?, distanceMeters: Double) {
        self.name = name
        self.distanceMeters = distanceMeters
    }
}

/// 자동차 경로 안내 구간 하나. guidance(한국어 완성 안내문)가 낭독 정본,
/// 빈 문자열이면 뷰가 name으로 폴백(둘 다 비면 행 생략).
/// pathCoords·roadLinks는 `includeGeometry=1` 요청에서만 오는 B1 기하(옵셔널).
public struct CarRouteGuide: Codable, Sendable, Hashable {
    /// 지점명(교차로·시설명). 빈 문자열 실측 존재(옵셔널 아님)
    public let name: String
    /// 안내문(예 "올림픽대교 왕십리역 방면으로 우회전")
    public let guidance: String
    /// 이 구간 거리(m)
    public let distanceMeters: Int
    /// 이 구간 소요(초)
    public let durationSeconds: Int
    /// 동작 이후 구간 폴리라인(기하 옵트인 전용)
    public let pathCoords: [RoutePoint]?
    /// 링크별 도로명·길이(기하 옵트인 전용)
    public let roadLinks: [CarRoadLink]?
    /// 결정 행동(서버 `turnType` 투영, 기하 옵트인 전용, K2 §2.3). 행동 없는 지점은 키 자체가 없다.
    /// ⚠ **미지 값은 nil로 떨어뜨린다** — 서버가 코드를 더했을 때 구버전 앱이 디코딩 실패로
    /// 상세 전체를 잃지 않게(`init(from:)`가 문자열을 읽어 케이스 없으면 nil).
    public let action: CarAction?
    /// 결정 지점 이름(E61, 서버 `at` — 기하 옵트인 전용, 이름 없는 "교차로"류는 서버가 뺀다).
    public let at: String?
    /// 결정 지점의 방면(E61, 서버 `toward` — 기하 옵트인 전용).
    public let toward: String?
    /// `guidance`에 거리를 넣은 완성 문장(E94, 카카오 폴백의 동작 줄만). 읽는 자리는 `carStepLine`.
    public let guidanceWithDistance: String?

    public init(
        name: String, guidance: String, distanceMeters: Int, durationSeconds: Int,
        pathCoords: [RoutePoint]? = nil, roadLinks: [CarRoadLink]? = nil, action: CarAction? = nil,
        at: String? = nil, toward: String? = nil, guidanceWithDistance: String? = nil
    ) {
        self.name = name
        self.guidance = guidance
        self.distanceMeters = distanceMeters
        self.durationSeconds = durationSeconds
        self.pathCoords = pathCoords
        self.roadLinks = roadLinks
        self.action = action
        self.at = at
        self.toward = toward
        self.guidanceWithDistance = guidanceWithDistance
    }

    private enum CodingKeys: String, CodingKey {
        case name, guidance, distanceMeters, durationSeconds, pathCoords, roadLinks, action, at, toward, guidanceWithDistance
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        name = try c.decode(String.self, forKey: .name)
        guidance = try c.decode(String.self, forKey: .guidance)
        distanceMeters = try c.decode(Int.self, forKey: .distanceMeters)
        durationSeconds = try c.decode(Int.self, forKey: .durationSeconds)
        pathCoords = try c.decodeIfPresent([RoutePoint].self, forKey: .pathCoords)
        roadLinks = try c.decodeIfPresent([CarRoadLink].self, forKey: .roadLinks)
        action = (try c.decodeIfPresent(String.self, forKey: .action)).flatMap(CarAction.init(rawValue:))
        at = try c.decodeIfPresent(String.self, forKey: .at)
        toward = try c.decodeIfPresent(String.self, forKey: .toward)
        guidanceWithDistance = try c.decodeIfPresent(String.self, forKey: .guidanceWithDistance)
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(name, forKey: .name)
        try c.encode(guidance, forKey: .guidance)
        try c.encode(distanceMeters, forKey: .distanceMeters)
        try c.encode(durationSeconds, forKey: .durationSeconds)
        try c.encodeIfPresent(pathCoords, forKey: .pathCoords)
        try c.encodeIfPresent(roadLinks, forKey: .roadLinks)
        try c.encodeIfPresent(action, forKey: .action)
        try c.encodeIfPresent(at, forKey: .at)
        try c.encodeIfPresent(toward, forKey: .toward)
        try c.encodeIfPresent(guidanceWithDistance, forKey: .guidanceWithDistance)
    }
}

/// 경유지 투영(N4, 서버 spec `2026-08-22-waypoint-server-web-cli-design.md` §2.2).
/// `via`를 보낸 요청에만 실린다. `stepIndex`는 경유지에서 시작하는 첫 안내 단계 —
/// 소비자가 그 자리에 자기 라벨로 "경유지 C 도착" 구획을 그린다(서버는 라벨을 모른다).
public struct RouteWaypoint: Codable, Sendable, Hashable {
    public let stepIndex: Int
    /// 경유지 도착 판정 좌표(provider가 보행로·도로 위로 스냅한 점).
    public let coord: RoutePoint

    public init(stepIndex: Int, coord: RoutePoint) {
        self.stepIndex = stepIndex
        self.coord = coord
    }
}

/// 자동차 경로 브리핑. ⚠ /api/route/car 응답은 envelope 없이 이 타입 직접.
public struct CarRouteBriefing: Codable, Sendable, Hashable {
    /// 총 거리(m)
    public let distanceMeters: Int
    /// 총 소요(초). 밀리초 아님(NCP ms→서버가 초로 정규화, 단위 회귀 테스트 대상)
    public let durationSeconds: Int
    /// 예상 택시 요금(원)
    public let taxiFare: Int
    /// 통행료(원). 0이면 뷰가 생략
    public let tollFare: Int
    /// 턴바이턴 안내 구간들
    public let guides: [CarRouteGuide]
    /// ko 서비스 provider 판별자("tmap"/"kakao") — 자동차 안내 버튼 게이트(B1 §3.1).
    /// en(NCP) 응답·구버전 서버는 nil.
    public let provider: String?
    /// 종점(E) 마커 좌표(기하 옵트인 전용, B1 §5 커버리지 검증 축).
    public let terminalCoord: RoutePoint?
    /// 경유지(N4, `via` 요청에만). 선택 디코딩 — 없는 응답에서 브리핑이 깨지면 안 된다.
    public let waypoint: RouteWaypoint?
    /// 안내문 언어 "ko"/"en"(A26, 웹 `guidanceLang` 미러). en 요청도 NCP 키 부재·경유지면 서버가
    /// ko로 폴백하고 그 사실을 이 필드로 알린다. 구버전 서버·구버전 응답은 nil.
    public let guidanceLang: String?
    /// 정체 구간(E80, 옵트인 `traffic=1`에만). nil = 미요청 또는 정보 없음(웹은 키 부재와 `null`을 가르지만 소비자는 둘 다
    /// 침묵이라 같은 값으로 받는다), 빈 `jams` = 문턱을 넘는 정체 없음.
    public let congestion: CarCongestion?

    public init(
        distanceMeters: Int, durationSeconds: Int, taxiFare: Int, tollFare: Int,
        guides: [CarRouteGuide], provider: String? = nil, terminalCoord: RoutePoint? = nil,
        waypoint: RouteWaypoint? = nil, guidanceLang: String? = nil, congestion: CarCongestion? = nil
    ) {
        self.distanceMeters = distanceMeters
        self.durationSeconds = durationSeconds
        self.taxiFare = taxiFare
        self.tollFare = tollFare
        self.guides = guides
        self.provider = provider
        self.terminalCoord = terminalCoord
        self.waypoint = waypoint
        self.guidanceLang = guidanceLang
        self.congestion = congestion
    }
}

extension CarRouteBriefing {
    /// 디코딩은 합성과 같되 **정체만 관용적이다**(E80 설계 리뷰 m7): 부가 정보의 형식 하나가 어긋났다고 경로 전체가
    /// 디코딩 실패(= 길찾기 실패)가 되면 안 된다. 정체가 해석되지 않으면 nil(정보 없음)로 접는다 — 일부만 버리면
    /// 「정체 없음」으로 위장할 수 있어 통째로 접는다. ⚠ 새 필드를 더하면 여기에도 디코딩을 더한다 — 생성자 기본값이
    /// 있어 빠뜨려도 컴파일되고 그 필드만 조용히 nil이 된다.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            distanceMeters: try c.decode(Int.self, forKey: .distanceMeters),
            durationSeconds: try c.decode(Int.self, forKey: .durationSeconds),
            taxiFare: try c.decode(Int.self, forKey: .taxiFare),
            tollFare: try c.decode(Int.self, forKey: .tollFare),
            guides: try c.decode([CarRouteGuide].self, forKey: .guides),
            provider: try c.decodeIfPresent(String.self, forKey: .provider),
            terminalCoord: try c.decodeIfPresent(RoutePoint.self, forKey: .terminalCoord),
            waypoint: try c.decodeIfPresent(RouteWaypoint.self, forKey: .waypoint),
            guidanceLang: try c.decodeIfPresent(String.self, forKey: .guidanceLang),
            congestion: (try? c.decodeIfPresent(CarCongestion.self, forKey: .congestion)) ?? nil)
    }
}

/// 정체 구간 하나(E80 spec §2, 웹 `CarJam` 미러). 거리는 경로 출발점 기준 정수 m.
public struct CarJam: Codable, Sendable, Hashable {
    /// 구간 안 가장 긴 이름 있는 도로. 무명이면 nil.
    public let road: String?
    public let startMeters: Int
    public let lengthMeters: Int
    /// 정체 시작·끝 좌표 — 주행 중 판정이 안내 경로에 투영한다.
    public let start: RoutePoint
    public let end: RoutePoint

    public init(road: String?, startMeters: Int, lengthMeters: Int, start: RoutePoint, end: RoutePoint) {
        self.road = road
        self.startMeters = startMeters
        self.lengthMeters = lengthMeters
        self.start = start
        self.end = end
    }
}

public struct CarCongestion: Codable, Sendable, Hashable {
    public let jams: [CarJam]

    public init(jams: [CarJam]) {
        self.jams = jams
    }
}

// MARK: - 대중교통 경로

/// 한 경로의 요약. 전부 분·원 단위(ODsay 정규화 후).
public struct TransitRouteSummary: Codable, Sendable, Hashable {
    /// 총 소요(분)
    public let totalMinutes: Int
    /// 요금(원)
    public let fare: Int
    /// 환승 횟수
    public let transfers: Int
    /// 도보 합계(분)
    public let walkMinutes: Int
    /// 출발 정류장·역명(없으면 nil)
    public let departName: String?
    /// 도착 정류장·역명(없으면 nil)
    public let arriveName: String?
    /// 영문 출발·도착 정류장(`lang=en` 응답에만, E27). 한국어 필드는 어느 응답에서도 그대로다.
    public let departNameEn: String?
    public let arriveNameEn: String?

    public init(
        totalMinutes: Int, fare: Int, transfers: Int, walkMinutes: Int,
        departName: String?, arriveName: String?,
        departNameEn: String? = nil, arriveNameEn: String? = nil
    ) {
        self.totalMinutes = totalMinutes
        self.fare = fare
        self.transfers = transfers
        self.walkMinutes = walkMinutes
        self.departName = departName
        self.arriveName = arriveName
        self.departNameEn = departNameEn
        self.arriveNameEn = arriveNameEn
    }
}

/// 경유 정류장·역 하나(웹 `TransitLegStop` 미러) — `includeStops=1` 옵트인 시에만 온다(B2 §7).
public struct TransitLegStop: Codable, Sendable, Hashable {
    public let name: String
    /// ODsay 내부 ID 원문(수도권 지하철은 4자리 zero-pad 시 seed stationId와 일치)
    public let stationId: String?
    /// 지역 정류소 ID(버스, 서울은 TOPIS stId 동일값)
    public let localId: String?
    /// 정류소 고유번호(버스 arsID — 서울 getStationByUid 조회 키)
    public let arsId: String?
    /// ODsay 정류소 도시 코드 원문(서울=1000) — TOPIS 추적 가능 판정 축
    public let cityCode: String?
    /// 영문 정류장·역명(`lang=en` 응답에만, E27). `name`은 어느 응답에서도 한국어(조인 키).
    public let nameEn: String?
    public let lat: Double
    public let lng: Double

    public init(
        name: String, stationId: String? = nil, localId: String? = nil,
        arsId: String? = nil, cityCode: String? = nil, lat: Double, lng: Double,
        nameEn: String? = nil
    ) {
        self.name = name
        self.stationId = stationId
        self.localId = localId
        self.arsId = arsId
        self.cityCode = cityCode
        self.nameEn = nameEn
        self.lat = lat
        self.lng = lng
    }
}

/// 경로 구간 하나. mode "walk"/"bus"/"subway".
/// walk leg는 lineName·fromName·stationCount가 전부 nil이고, toName·distanceMeters만
/// 가질 수 있다(도보 구간의 행선지·거리, spec §3.2).
/// ⚠ `lang=en` 응답에서도 `lineName`·`fromName`·`toName`은 **한국어**다(E27 원칙 1 — 운행시간·빠른하차·
///   실시간 추적·역명 매칭의 조인 키). 영문은 `*En`(additive, en에만) — 표시 전용.
public struct TransitLane: Codable, Sendable, Hashable {
    public let lineName: String
    public let lineNameEn: String?
    public let serviceRouteId: String?
    public let serviceCityCode: Int?
}

public struct TransitRouteLeg: Codable, Sendable, Hashable {
    public let lanes: [TransitLane]?
    public let mode: String
    /// 노선명(예 "수도권 5호선"·"342"), walk는 nil
    public let lineName: String?
    /// 영문 노선(지하철은 표 값 `Line 9 Express`, 버스는 영문 번호). 표 미스·ko 응답은 nil
    public let lineNameEn: String?
    /// 승차 지점명
    public let fromName: String?
    /// 영문 승차 지점명(`lang=en`에만)
    public let fromNameEn: String?
    /// 하차 지점명. 도보 구간에서는 "걸어서 도착할 곳"(뒤 첫 탑승 구간의 승차역).
    /// ⚠ 마지막 도보에는 없다. provider가 목적지 이름을 모른다(뒤에 탑승이 없다).
    public let toName: String?
    /// 영문 하차 지점명·도보 행선지(`lang=en`에만)
    public let toNameEn: String?
    /// 경유 역·정류장 수
    public let stationCount: Int?
    /// 도보 구간 거리(미터, ODsay 원값이 정수). 탑승 구간에는 오지 않는다.
    /// ⚠ 3-state: 서버가 결측·비수치를 0으로 채우지 않고 **필드를 빼므로** nil은
    ///   "0m"가 아니라 "거리 정보 없음"이다. 표시는 거리 없는 문구로 떨어진다.
    public let distanceMeters: Int?
    /// 이 구간 소요(분)
    public let minutes: Int
    /// 운행 시간 판정("running"·"outside"·"unknown"). 버스만, 그 외 nil
    public let serviceStatus: String?
    /// 첫차 시각 "04:00"(판정된 경우만)
    public let firstServiceTime: String?
    /// 막차 시각 "22:30"(판정된 경우만)
    public let lastServiceTime: String?
    /// TOPIS 노선 ID(서울버스 추적 조인 키, B2) — additive optional
    public let serviceRouteId: String?
    /// 지하철 방향(ODsay wayCode 1=상행·2=하행) — additive optional
    public let serviceWayCode: Int?
    /// 경유 정류장·역(양 끝 포함) — `includeStops=1` 시 탑승 leg에만
    public let stops: [TransitLegStop]?
    /// 하차역 빠른하차 문 위치(서울교통공사 1~8호선, E5) — additive optional.
    /// ⚠ additive라도 **여기 선언하지 않으면 값이 오지 않는다**. 서버가 실었는데
    ///   앱만 침묵하는 조용한 결함이라 계약 테스트가 디코딩부터 문장까지 훑는다.
    public let quickExit: QuickExit?
    /// 이 leg 노선의 급행 정차역 이름 전체 집합(노선 순서, ODsay 원문 — `stops[].name`과 같은 표기, A16 L1).
    /// 급행 운행이 있고 서버가 집합을 검증한 노선(현재 9호선)의 지하철 leg에만, 완행·급행 leg 둘 다.
    /// `includeStops=1` 응답에만 온다. ⚠ nil의 뜻은 "판정 불가"이지 "급행 없음"이 아니다 — 빈 배열은
    /// 오지 않는다(서버가 싣지 않는다). 소비자는 nil에서 종전 `expressCheck` 라벨을 유지한다.
    /// ⚠ 여기 선언하지 않으면 서버가 실어도 앱만 침묵한다(quickExit와 같은 additive 계약).
    public let expressStops: [String]?
    /// `expressStops`와 같은 순서의 ODsay `stationID` 원문(`stops[].stationId`와 같은 표기, 길이 동일). ID가 있으면
    /// 정규화 없이 ID로 판정하고 이름은 폴백이다.
    public let expressStopIds: [String]?
    /// 승차·하차 출구 번호(ODsay `startExitNo`/`endExitNo`, E25) — 지하철 leg·`includeStops=1`에만.
    /// 없는 쪽은 nil, 둘 다 없으면 `exit` 자체 nil. 환승 leg에는 대개 오지 않는다.
    public let exit: TransitLegExit?

    public init(
        mode: String, lineName: String?, fromName: String?, toName: String?,
        stationCount: Int?, minutes: Int, serviceStatus: String?,
        firstServiceTime: String?, lastServiceTime: String?,
        serviceRouteId: String? = nil, serviceWayCode: Int? = nil,
        stops: [TransitLegStop]? = nil, distanceMeters: Int? = nil,
        quickExit: QuickExit? = nil,
        lineNameEn: String? = nil, fromNameEn: String? = nil, toNameEn: String? = nil,
        expressStops: [String]? = nil, exit: TransitLegExit? = nil,
        expressStopIds: [String]? = nil, lanes: [TransitLane]? = nil
    ) {
        self.mode = mode
        self.lineName = lineName
        self.lineNameEn = lineNameEn
        self.fromName = fromName
        self.fromNameEn = fromNameEn
        self.toName = toName
        self.toNameEn = toNameEn
        self.stationCount = stationCount
        self.distanceMeters = distanceMeters
        self.minutes = minutes
        self.serviceStatus = serviceStatus
        self.firstServiceTime = firstServiceTime
        self.lastServiceTime = lastServiceTime
        self.serviceRouteId = serviceRouteId
        self.serviceWayCode = serviceWayCode
        self.stops = stops
        self.quickExit = quickExit
        self.expressStops = expressStops
        self.expressStopIds = expressStopIds
        self.exit = exit
        self.lanes = lanes
    }
}

/// 지하철 leg의 승차(`board`)·하차(`alight`) 출구 번호(E25). 서버가 없는 쪽 키를 빼므로 각각 옵셔널.
public struct TransitLegExit: Codable, Sendable, Hashable {
    public let board: String?
    public let alight: String?

    public init(board: String? = nil, alight: String? = nil) {
        self.board = board
        self.alight = alight
    }
}

/// 빠른하차 문 위치. `"6-4"`는 6번 칸 4번 문이고, 두 문 사이면 `kind == "between"`에
/// 두 문이 순서대로 담긴다(문 번호 자리에 `"3-2,3-3 사이"`를 넣으면 문장이 깨진다).
/// ⚠ `kind`는 String이다 — 서버가 형태를 늘려도 디코딩이 깨지지 않게(mode와 같은 원칙).
public struct QuickExitDoor: Codable, Sendable, Hashable {
    public let kind: String
    public let doors: [String]

    public init(kind: String, doors: [String]) {
        self.kind = kind
        self.doors = doors
    }
}

/// 한쪽 시설만 있으면 그쪽만 온다 — 없는 시설을 "없음"으로 표현하지 않는다(3-state).
/// `transfer`(환승 leg의 빠른환승 문, A20)와 `elevator|stairs`(최종 하차 leg의 seed)는 공존하지 않는다.
/// ⚠ `transfer`를 여기 선언하지 않으면 서버가 실어도 앱만 침묵한다(additive 디코딩 계약).
public struct QuickExit: Codable, Sendable, Hashable {
    public let transfer: QuickExitDoor?
    public let elevator: QuickExitDoor?
    public let stairs: QuickExitDoor?

    public init(transfer: QuickExitDoor? = nil, elevator: QuickExitDoor? = nil, stairs: QuickExitDoor? = nil) {
        self.transfer = transfer
        self.elevator = elevator
        self.stairs = stairs
    }
}

/// 대중교통 경로 하나(요약 + 구간들).
public struct TransitRoute: Codable, Sendable, Hashable {
    public let summary: TransitRouteSummary
    public let legs: [TransitRouteLeg]
    /// 응답 안에서 유일한 경로 식별자(서버가 정규화 시점에 부여).
    /// ⚠ 펼침 상태·안내 세션 추적·포커스 복귀는 **배열 인덱스가 아니라 이 키로** 한다.
    ///   강등 정렬·재조회로 표시 순서가 바뀌면 인덱스는 다른 경로를 가리킨다.
    public let routeKey: String
    /// 이 경로가 1순위보다 나은 축(여럿일 수 있다. E50에서 "leastWalk"·"busOnly"·"subwayOnly" 추가).
    /// 표시 이름은 `TransitAlternativeName`이 조각으로 고른다.
    /// ⚠ 서버가 축을 늘려도 깨지지 않도록 String 배열로 둔다(mode와 같은 원칙). 스토어 1.18·1.19가 이
    ///   원칙으로 새 축을 받는다(모르는 축은 무시 → 번호 이름).
    public let highlight: [String]?
    /// 옛 앱 호환 번호(1부터). 서버는 옛 앱이 아는 축(`fastest`·`fewestTransfers`)이 없는 대안에만
    /// 싣는다(E50 §3.1). 이름 조각은 아는 축이 하나도 없을 때만 이 값을 쓴다.
    public let displayIndex: Int?

    public init(
        summary: TransitRouteSummary, legs: [TransitRouteLeg], routeKey: String,
        highlight: [String]? = nil, displayIndex: Int? = nil
    ) {
        self.summary = summary
        self.legs = legs
        self.routeKey = routeKey
        self.highlight = highlight
        self.displayIndex = displayIndex
    }
}

/// 추천 1건 + 축 이름이 붙는 대안만(E50 — 번호로 채우지 않는다). 대안은 뷰가 요약 라벨로 접어 표시.
public struct TransitRouteResult: Codable, Sendable, Hashable {
    public let recommended: TransitRoute
    public let alternatives: [TransitRoute]
    /// 절단 전 후보 경로 총수(조용한 절단 금지). 표시하지는 않는다.
    /// 표기 심사는 "사용자 행동을 바꾸는가"이고 후보 총수는 바꾸지 않는다.
    public let totalCandidates: Int
    /// 사용자가 눌러 한 번 더 조회할 수 있는 수단 축(E50 판정 2, 서버 원문 "busOnly"·"subwayOnly").
    /// 강등 뒤 **전체 후보**(운행 종료 포함)에 그 수단만 타는 경로가 없을 때만 온다(표시 경로 기준이 아니다).
    /// 필드 부재 = 제안 없음.
    /// ⚠ String 배열로 받고 아는 값만 `knownRequeryAxes`로 쓴다(서버가 늘려도 디코딩이 깨지지 않게).
    public let requeryAxes: [String]?

    public init(
        recommended: TransitRoute, alternatives: [TransitRoute], totalCandidates: Int,
        requeryAxes: [String]? = nil
    ) {
        self.recommended = recommended
        self.alternatives = alternatives
        self.totalCandidates = totalCandidates
        self.requeryAxes = requeryAxes
    }

    /// 아는 재조회 축만(서버 순서 유지, 중복 제거).
    public var knownRequeryAxes: [TransitModeAxis] {
        var seen = Set<TransitModeAxis>()
        return (requeryAxes ?? []).compactMap(TransitModeAxis.init(rawValue:)).filter { seen.insert($0).inserted }
    }
}

/// 수단 재조회 축(E50 판정 2, 웹 `TransitModeAxis` 미러). 원시값이 서버 `highlight`·`requeryAxes` 문자열이다.
public enum TransitModeAxis: String, Sendable, Hashable, CaseIterable {
    case busOnly, subwayOnly

    /// `/api/route/transit?pathType=` 값(ODsay `SearchPathType`: 2 버스·1 지하철).
    public var pathType: String { self == .busOnly ? "2" : "1" }
}

/// /api/route/transit envelope(자동차와 달리 result로 감싼다). ⚠ result는 optional.
/// null은 ODsay 경로 없음(graceful, 3-state: 조회 실패 아님, walk envelope와 동형).
public struct TransitRouteEnvelope: Codable, Sendable {
    public let result: TransitRouteResult?
}

// MARK: - 여정(E70 — 택시 → 대중교통 → 택시)

// /api/route/journey 응답(spec 2026-10-17-e70-mode-change-journey-design.md §4.7). ko 전용·iOS 실험판 전용이라
// 안드로이드 미이식. 좌표는 기존 `RoutePoint`, 택시 구간은 기존 `CarRouteBriefing`, 대중교통은 `TransitRoute` 그대로.

/// 지정 역을 찾지 못한 쪽(판정 14). 한쪽만 지정한 조회는 그쪽만 온다.
public enum JourneyMissingSide: String, Codable, Sendable, Hashable {
    case board, alight, both
}

public struct JourneyDesignatedMissing: Codable, Sendable, Hashable {
    public let side: JourneyMissingSide
    /// 지금 탄 열차의 승차 쪽에서 반대 방향에만 그 역 열차가 있을 때 true(E71 판정 R5). 키가 없으면 nil.
    public let oppositeDirection: Bool?

    public init(side: JourneyMissingSide, oppositeDirection: Bool?) {
        self.side = side
        self.oppositeDirection = oppositeDirection
    }
}

/// 변형의 갈래. 지정 역 경로와 추천 경로가 같으면 `designated` 하나만 온다.
public enum JourneyVariantKind: String, Codable, Sendable, Hashable {
    case designated, recommended
}

/// 이 변형이 실제로 타는(내리는) 역. `name`은 서버 표기 그대로이고 문장에는 `journeyStationDisplayName`을 거쳐 넣는다.
public struct JourneyStationRef: Codable, Sendable, Hashable {
    public let name: String
    public let coord: RoutePoint

    public init(name: String, coord: RoutePoint) {
        self.name = name
        self.coord = coord
    }
}

/// 하차 뒤 택시를 탈 자리의 종류. `none`은 후보가 없어 하차 정류 좌표에서 곧장 택시를 부르는 경우다.
public enum EgressKind: String, Codable, Sendable, Hashable {
    case exit, stand, none
}

/// 출구·승강장 후보 하나와 거기서 도착지까지의 택시 구간.
public struct EgressOption: Codable, Sendable, Hashable {
    public let kind: EgressKind
    /// 출구 번호("1", "3-1") · 승강장 이름 · `none`이면 "".
    public let label: String
    /// 카카오 POI 이름 원문(예 "광화문역 5호선 1번출구", `none`이면 ""). 출구 도보 세션의 목적지 이름이다.
    public let placeName: String
    public let lineName: String?
    public let coord: RoutePoint
    public let taxiOut: CarRouteBriefing

    public init(
        kind: EgressKind, label: String, placeName: String, lineName: String?,
        coord: RoutePoint, taxiOut: CarRouteBriefing
    ) {
        self.kind = kind
        self.label = label
        self.placeName = placeName
        self.lineName = lineName
        self.coord = coord
        self.taxiOut = taxiOut
    }
}

public struct JourneyEgress: Codable, Sendable, Hashable {
    /// [0] = 택시 시간 최단 출구(기본). 승강장은 있으면 마지막.
    public let options: [EgressOption]
    /// 출구 조회가 실패했다는 신호 — 후보 없음(`none`)과 다른 사실이라 문장이 갈린다(3-state).
    public let lookupFailed: Bool?

    public init(options: [EgressOption], lookupFailed: Bool?) {
        self.options = options
        self.lookupFailed = lookupFailed
    }
}

public struct JourneyTotals: Codable, Sendable, Hashable {
    public let minutes: Int
    public let taxiFare: Int
    public let transitFare: Int

    public init(minutes: Int, taxiFare: Int, transitFare: Int) {
        self.minutes = minutes
        self.taxiFare = taxiFare
        self.transitFare = transitFare
    }
}

public struct JourneyVariant: Codable, Sendable, Hashable {
    public let kind: JourneyVariantKind
    public let boardStation: JourneyStationRef?
    public let alightStation: JourneyStationRef?
    /// 승차 역을 지정했을 때만 온다.
    public let taxiIn: CarRouteBriefing?
    /// 앞뒤 도보를 자른 경로. `routeKey` 유지라 실시간 안내가 그대로 읽는다.
    public let transit: TransitRoute
    /// 하차 역을 지정한 변형에만 온다(하차 역을 지정하지 않았으면 부재). 마지막 탈것이 버스여도 싣고, 그때 후보는
    /// `kind: none`(내린 정류장에서 택시) 하나다.
    public let egress: JourneyEgress?
    public let totals: JourneyTotals

    public init(
        kind: JourneyVariantKind, boardStation: JourneyStationRef?, alightStation: JourneyStationRef?,
        taxiIn: CarRouteBriefing?, transit: TransitRoute, egress: JourneyEgress?, totals: JourneyTotals
    ) {
        self.kind = kind
        self.boardStation = boardStation
        self.alightStation = alightStation
        self.taxiIn = taxiIn
        self.transit = transit
        self.egress = egress
        self.totals = totals
    }
}

public struct JourneyResult: Codable, Sendable, Hashable {
    /// 0~2개. [0]이 기본 선택(지정 역 경로, 없으면 추천). 빈 배열은 "경로 없음"이지 조회 실패가 아니다.
    public let variants: [JourneyVariant]
    public let designatedMissing: JourneyDesignatedMissing?

    public init(variants: [JourneyVariant], designatedMissing: JourneyDesignatedMissing?) {
        self.variants = variants
        self.designatedMissing = designatedMissing
    }
}

/// `journey` 조회의 결과. 서버의 서비스 지역 밖 마커(`{"outOfCoverage":true}`, 200)는 `APIClient`가 throw하는
/// `APIError.outOfCoverage`를 `RouteService.journey`가 이 갈래로 바꿔 돌려준다(경로 없음·조회 실패와 다른 신호).
public enum JourneyResponse: Sendable, Hashable {
    case result(JourneyResult)
    case outOfCoverage
}

/// 정류장 이름 검색 한 건(E70-e spec §4.6). `source`는 서울 TOPIS / 지방 TAGO.
public struct JourneyStopHit: Codable, Sendable, Hashable {
    public enum Source: String, Codable, Sendable, Hashable { case seoul, tago }
    public let name: String
    public let lat: Double
    public let lng: Double
    public let stopNo: String?
    public let source: Source

    public init(name: String, lat: Double, lng: Double, stopNo: String?, source: Source) {
        self.name = name
        self.lat = lat
        self.lng = lng
        self.stopNo = stopNo
        self.source = source
    }
}

/// 정류장 이름 검색 응답. 3-state: 정상 0건(`stops` 빈 배열, 플래그 없음) / 미유도(`unsearched`) / 일부 실패(`failed`).
/// `truncated` = TAGO 페이지 상한에 걸려 가까운 정류장이 빠졌을 수 있다. 플래그 부재 = false.
public struct JourneyStopsResult: Codable, Sendable, Hashable {
    public let stops: [JourneyStopHit]
    public let unsearched: Bool
    public let failed: Bool
    public let truncated: Bool

    public init(stops: [JourneyStopHit], unsearched: Bool, failed: Bool, truncated: Bool) {
        self.stops = stops
        self.unsearched = unsearched
        self.failed = failed
        self.truncated = truncated
    }

    private enum CodingKeys: String, CodingKey { case stops, unsearched, failed, truncated }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        stops = try c.decode([JourneyStopHit].self, forKey: .stops)
        unsearched = try c.decodeIfPresent(Bool.self, forKey: .unsearched) ?? false
        failed = try c.decodeIfPresent(Bool.self, forKey: .failed) ?? false
        truncated = try c.decodeIfPresent(Bool.self, forKey: .truncated) ?? false
    }
}

// MARK: - 도보 경로

/// 도보 안내 단계 하나. description이 낭독 정본(완성 문장, 예 "천호대로를 따라 119m 이동").
/// distanceMeters는 optional — 현재 서버가 미전송(웹 계약상 옵셔널 필드).
/// pathCoords는 `includeGeometry=1` 요청에서만 오는 스텝 폴리라인(실시간 상세 안내용).
/// 미요청 응답엔 없으므로 옵셔널이고, 요청해도 스텝별로 빠질 수 있다.
public struct WalkRouteStep: Codable, Sendable, Hashable {
    public let description: String
    public let distanceMeters: Int?
    public let pathCoords: [RoutePoint]?
    /// 실시간 표시 계층용 구조화 조각(spec 2026-08-11 §5). `includeGeometry=1` 응답에만
    /// 온다. ⚠ 선택 디코딩 — 필수로 두면 구버전 응답에서 브리핑 전체가 실패한다.
    public let live: WalkLiveFragments?
    /// **서버가 투영한 결정 지점 행동**(E16 축3 §4.2.1). 도보 리듀서는 문장 분류 폴백 없이
    /// 이 필드만 본다 — 여기서 디코딩하지 않으면 임박 큐(명령형 문장·행동별 톤·햅틱)가
    /// 통째로 침묵한다. ⚠ 선택 디코딩(구버전 서버 호환, `live`와 같은 이유).
    public let action: WalkAction?
    /// **이 스텝의 구간 전체가 횡단이다**(A26, 웹 `WalkRouteStep.crossing` 미러). 표시 계층의
    /// 횡단 유닛 판정(`isCrossingStep`)이 읽는 유일한 근거 — 종전 "건너" 부분 문자열 판정은
    /// en 안내에서 횡단 유닛을 한 번도 세우지 못했다. `action`과 같은 게이트(`includeGeometry=1`)로만
    /// 오고, 선택 디코딩(구버전 서버 응답 호환).
    public let crossing: Bool?
    /// 방향 구절과 나머지 문장(E62 판본 2 — 웹 `WalkRouteStep.parts` 미러). 되읽기·억제 복구·횡단 윗줄은 `body`를
    /// 쓴다(들어선 스텝의 회전을 다시 지시하지 않는다). `wording=2` ∧ `includeGeometry=1` 응답에만 온다. 선택 디코딩.
    public let parts: WalkStepParts?
    /// 횡단보도 건너는 방향 시(E62, 1~12 — 12 = 진행 방향 그대로, 6 = 뒤). 임박 문장이 쓴다. 선택 디코딩.
    public let crossingClock: Int?

    public init(
        description: String, distanceMeters: Int? = nil, pathCoords: [RoutePoint]? = nil,
        live: WalkLiveFragments? = nil, action: WalkAction? = nil, crossing: Bool? = nil,
        parts: WalkStepParts? = nil, crossingClock: Int? = nil
    ) {
        self.description = description
        self.distanceMeters = distanceMeters
        self.pathCoords = pathCoords
        self.live = live
        self.action = action
        self.crossing = crossing
        self.parts = parts
        self.crossingClock = crossingClock
    }

    private enum CodingKeys: String, CodingKey {
        case description, distanceMeters, pathCoords, live, action, crossing, parts, crossingClock
    }

    /// `WalkAction`이 `Codable`이 아니라 파생 구현을 쓸 수 없다(자동차 스텝과 같은 형태).
    /// ⚠ `flatMap(init(rawValue:))`는 **모르는 행동 문자열을 nil로 떨군다** — 서버가 행동
    /// 종류를 늘려도 구버전 앱이 브리핑 전체를 실패시키지 않는다(전방 호환).
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        description = try c.decode(String.self, forKey: .description)
        distanceMeters = try c.decodeIfPresent(Int.self, forKey: .distanceMeters)
        pathCoords = try c.decodeIfPresent([RoutePoint].self, forKey: .pathCoords)
        live = try c.decodeIfPresent(WalkLiveFragments.self, forKey: .live)
        action = (try c.decodeIfPresent(String.self, forKey: .action))
            .flatMap(WalkAction.init(rawValue:))
        crossing = try c.decodeIfPresent(Bool.self, forKey: .crossing)
        parts = try c.decodeIfPresent(WalkStepParts.self, forKey: .parts)
        crossingClock = try c.decodeIfPresent(Int.self, forKey: .crossingClock)
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(description, forKey: .description)
        try c.encodeIfPresent(distanceMeters, forKey: .distanceMeters)
        try c.encodeIfPresent(pathCoords, forKey: .pathCoords)
        try c.encodeIfPresent(live, forKey: .live)
        try c.encodeIfPresent(action?.rawValue, forKey: .action)
        try c.encodeIfPresent(crossing, forKey: .crossing)
        try c.encodeIfPresent(parts, forKey: .parts)
        try c.encodeIfPresent(crossingClock, forKey: .crossingClock)
    }
}

/// 방향 구절(`turn`, 마침표 없음)과 그것을 뺀 나머지(`body`, 주석 꼬리 포함). E62 spec §3.4.
public struct WalkStepParts: Codable, Sendable, Hashable {
    public let turn: String
    public let body: String

    public init(turn: String, body: String) {
        self.turn = turn
        self.body = body
    }
}

/// 서버 재작성 정규식이 분해한 이름 조각(웹 `WalkLiveFragments` 미러).
/// 추출 실패는 필드 부재 — 클라이언트가 한국어 문장을 재파싱해 채우지 않는다.
public struct WalkLiveFragments: Codable, Sendable, Hashable {
    public let target: String?
    public let anchor: String?
}

/// 계단 회피 적용 상태(웹 `StepFreeStatus` 미러 — applied·no_stepfree_route·unavailable).
public enum StepFreeStatus: String, Codable, Sendable, Hashable {
    case applied
    case noStepFreeRoute = "no_stepfree_route"
    case unavailable
}

/// 도보 경로 브리핑(자동차 CarRouteBriefing과 동형, 지도 없이 완결되는 텍스트 정본).
public struct WalkRouteBriefing: Codable, Sendable, Hashable {
    /// 총 거리(m)
    public let distanceMeters: Int
    /// 총 소요(초)
    public let durationSeconds: Int
    /// 안내 단계들
    public let steps: [WalkRouteStep]
    /// 계단 회피 판정(원시 문자열). `accessible` 요청에만 존재한다.
    /// ⚠ **raw enum으로 디코딩하지 않는다** — 서버가 넷째 상태를 추가하면
    /// 브리핑 전체의 디코딩이 실패한다. 판독은 `stepFreeStatus`가 한다.
    public let stepFree: String?
    /// 열화 상태의 안내 문장(서버 정본). `applied`이거나 미요청이면 nil.
    /// ⚠ `includeGeometry=1` 응답에는 유사 스텝이 없으므로 이것이 유일한 채널이다.
    public let stepFreeNotice: String?
    /// 경로 종점 → 목적지 오프셋 기하(spec 2026-08-08 §3.1).
    /// ⚠ **선택 필드로 디코딩한다** — 필수로 두면 구버전 응답에서 브리핑 전체가 실패한다.
    public let finalApproach: FinalApproachPayload?
    /// 경유지(N4, `via` 요청에만). 선택 디코딩 — 없는 응답에서 브리핑이 깨지면 안 된다.
    public let waypoint: RouteWaypoint?
    /// 이 경로의 줄 종류(E42, 원시 문자열) — 기하 응답(`includeGeometry=1`)에만 온다. 요청이 아니라
    /// 서버가 실제로 돌려준 경로의 성질이다(계단 회피 요청이 큰길로 내려가면 `broad`). 판독은 `lineKind`.
    public let kind: String?

    /// 알려진 상태만 매핑하고 미지의 값은 nil("판정 없음")이다.
    public var stepFreeStatus: StepFreeStatus? {
        stepFree.flatMap(StepFreeStatus.init(rawValue:))
    }

    /// 알려진 줄 종류만 매핑하고 미지의 값·부재는 nil — 이름을 지어 붙이지 않는다.
    public var lineKind: WalkLineKind? { kind.flatMap(WalkLineKind.init(rawValue:)) }
}

/// 서버 `FinalApproachGeometry`의 디코딩 표면.
///
/// Kit 계산 타입(`FinalApproachGeometry`)과 분리한 이유는 서버가 부재 사유에 넷째 값을
/// 추가해도 디코딩이 죽지 않게 하기 위해서다 — `stepFree`를 원시 문자열로 받는 것과
/// 같은 규율이다. 판독은 `unavailableReason`이 하고 미지의 값은 nil("판정 없음")이다.
public struct FinalApproachPayload: Codable, Sendable, Hashable {
    /// 경로 종점 → 목적지 직선거리(m), 반올림 전 원값.
    public let offsetMeters: Double
    /// 종점 진행 방위 대비 목적지 상대각(-180~180, +우 -좌).
    public let relativeBearing: Double?
    /// relativeBearing 부재 사유(원시 문자열).
    public let bearingUnavailable: String?

    /// ⚠ 기본값을 두지 않는다 — `relativeBearing`과 `bearingUnavailable`은
    /// "방향을 안다"와 "왜 모르는가"의 짝이라, 둘 다 생략된 payload는 계약 위반인데
    /// 기본값이 있으면 그것이 조용히 컴파일된다(`WalkRouteBriefing` 규율 동형).
    public init(
        offsetMeters: Double,
        relativeBearing: Double?,
        bearingUnavailable: String?
    ) {
        self.offsetMeters = offsetMeters
        self.relativeBearing = relativeBearing
        self.bearingUnavailable = bearingUnavailable
    }

    public var unavailableReason: BearingUnavailable? {
        bearingUnavailable.flatMap(BearingUnavailable.init(rawValue:))
    }
}

/// /api/route/walk envelope. ⚠ transit과 달리 result가 optional —
/// null은 "경로 없음"(3-state: 조회 실패 아님, throw 대상 아님).
/// `shortest`(M3, additive): `alternatives=1` 응답에만 실린다. 필드 부재(키 없음·
/// 옵트인 미요청)와 null(최단 조회 실패 흡수) 모두 nil로 안전 디코딩한다 —
/// 両경우 소비자 행동이 같다(최단 행을 그리지 않는다).
public struct WalkRouteEnvelope: Codable, Sendable {
    public let result: WalkRouteBriefing?
    public let shortest: WalkRouteBriefing?
}

/// 조회 화면 도보 줄의 종류(E42, 웹 `WalkLineKind` 미러). 이름이 곧 그 경로의 성질에 대한
/// 약속이라 **서버가 판정**하고 클라이언트는 이름·안내 요청으로 투영만 한다.
/// ko는 `shortest`·`accessible`|`broad`, en은 `recommended`·`shortest`.
public enum WalkLineKind: String, Sendable, Hashable, CaseIterable {
    case shortest, accessible, broad, recommended

    /// 안내 요청의 경로 축 — 최단 줄만 `.shortest`.
    public var variant: WalkRouteVariant? { self == .shortest ? .shortest : nil }
    /// 안내 요청의 계단 회피 — 계단 회피 줄만 참. 큰길·추천은 기본 파이프라인이다.
    public var accessible: Bool { self == .accessible }

    /// 안내 중 전환·대안 프리뷰의 대상(E52): 조회 화면의 다른 줄 중 **계단 회피가 있으면 그것**, 없으면 첫 다른 줄.
    /// 셋째 줄(계단 회피)은 앞의 두 줄과 다른 길일 때만 서므로(역사 통과를 피하는 길) 세 줄 화면에서 "첫 다른 줄"로
    /// 고르면 그 줄로는 영영 전환할 수 없다. 두 줄 이하에서는 종전("반대편 줄")과 같다. 줄이 이것뿐이면 nil(진입점 없음).
    public static func switchAlternate(for kind: WalkLineKind, among kinds: [WalkLineKind]) -> WalkLineKind? {
        let others = kinds.filter { $0 != kind }
        return others.first(where: \.accessible) ?? others.first
    }
}

/// `/api/route/walk?lines=2` 응답의 한 줄. 줄 경로엔 `stepFree`·`stepFreeNotice`가 없다(이름이 그 정보다).
public struct WalkRouteLine: Codable, Sendable, Hashable {
    /// 줄 종류(원시 문자열). ⚠ **raw enum으로 디코딩하지 않는다** — 서버가 다섯째 종류를 더하면
    /// 응답 전체의 디코딩이 실패한다(`stepFree` 규율 동형). 판독은 `lineKind`가 한다.
    public let kind: String
    public let route: WalkRouteBriefing

    /// 알려진 종류만 매핑하고 미지의 값은 nil — 이름을 지어 붙이지 않고 화면에서 뺀다.
    public var lineKind: WalkLineKind? { WalkLineKind(rawValue: kind) }
}

/// `/api/route/walk?lines=2` envelope(E42·E52 판본). 배열 순서가 화면 순서이고 첫 원소가 기본 펼침이다.
/// 빈 배열은 "경로 없음"(3-state — 조회 실패는 서버가 502로 던진다).
public struct WalkRouteLinesEnvelope: Codable, Sendable {
    public let lines: [WalkRouteLine]
    /// 조회가 실패해 빠진 줄(E52 위원장 판정 (나), 판본 2 additive — 없으면 실패 없음). 원시 문자열이다(`kind` 규율 동형).
    public let failedLines: [String]?
}

/// 조회 화면 도보 줄 목록(`RouteService.walkLines`의 반환) — 알려진 종류의 줄과 조회가 실패해 빠진 줄.
public struct WalkRouteLineList: Sendable, Equatable {
    public let lines: [WalkRouteLine]
    /// 조회가 실패해 빠진 줄 종류(원시 문자열, 화면 순서). 같은 길·경로 없음으로 빠진 줄은 여기 없다.
    public let failedLines: [String]

    public init(lines: [WalkRouteLine], failedLines: [String]) {
        self.lines = lines
        self.failedLines = failedLines
    }
}
