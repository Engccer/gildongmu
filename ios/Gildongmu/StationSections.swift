import SwiftUI
import Observation
import GildongmuKit

/// 역 조회 구역 하나의 상태(3-state). 조회 실패를 null(미커버)로 뭉개지 않는다 — "그 역에 원래 없음"은
/// 구역을 보이지 않고 "고장"은 제목과 실패 문장으로 남긴다(UX 감사 2026-12-03 4.2: 구역이 말없이 사라지면
/// 엘리베이터를 보러 온 사람에게 "이 역에는 없다"로 읽힌다).
enum StationFetch<Value> {
    case hidden // 조회 전이거나 미커버(null): 섹션 미노출
    case error // 조회 실패: 숨기지 않고 문장 노출(3-state)
    case done(Value)

    var value: Value? {
        if case .done(let value) = self { value } else { nil }
    }

    var isError: Bool {
        if case .error = self { true } else { false }
    }
}

/// 첫차·막차 시간표 상태(스펙 §2-D: 시간표는 의사결정 정보라 "원래 없음"과 "고장"을 구분해야 한다).
typealias TimetableState = StationFetch<StationTimetable>

/// 장소 상세의 역 자동 섹션 5종 모델. 5개 API를 async let으로 병렬 독립 로드하고,
/// 구역마다 없음(null)·실패·완료를 가른다(`StationFetch`). 서버 라우트가 미커버 역은 200 + null,
/// 장애는 502로 갈라 주므로 받는 자리만 뭉개지 않으면 된다.
/// station 파라미터는 place.name 그대로(매칭은 서버 몫).
@Observable @MainActor
final class StationSectionsModel {
    private(set) var meta: StationFetch<StationMeta> = .hidden
    private(set) var korailFacilities: StationFetch<StationFacilities> = .hidden
    private(set) var metroFacilities: StationFetch<SeoulMetroFacilities> = .hidden
    private(set) var arrivals: StationFetch<StationArrivals> = .hidden
    private(set) var timetable: TimetableState = .hidden
    private let service = StationService(client: APIClient(baseURL: AppConfig.apiBaseURL))
    /// 재진입 가드: 진행 중 재호출은 다시 조회하지 않는다. 새로고침 버튼을 비활성화하지 않는 대신 여기서 막는다
    /// (disabled는 포커스를 떨어뜨린다 — 접근성 헌장, 내 주변 `NearbyLoadCore`와 같은 규칙).
    private var isLoadingInFlight = false
    /// 진행 중인 조회가 통지 없는 자동 조회(화면 등장)인가. 그동안 누른 새로고침은 그 결과를 넘겨받는다.
    private var inFlightIsSilent = false
    /// 자동 조회가 끝나기를 기다리는 새로고침 하나(연타는 하나만 받는다).
    private var refreshWaiter: CheckedContinuation<RefreshOutcome?, Never>?
    /// 조회 결과를 한 번이라도 반영했는가. 참이면 `.hidden`은 "조회 전"이 아니라 "서버가 없다고 답함"이다.
    private var hasLoaded = false

    /// 새로고침 한 번의 결과. 모델은 발화하지 않고 화면이 이 값으로 통지 문장을 고른다.
    enum RefreshOutcome {
        case refreshed
        /// 일부 구역만 실패.
        case partlyFailed
        /// 다시 받으려던 것이 전부 실패(네트워크 두절 등). `keptContent`는 화면에 받은 내용이 남아 있는가 —
        /// 남은 것이 없는데 "기존 정보를 유지합니다"라고 말하지 않게 화면이 문장을 가른다.
        case failed(keptContent: Bool)
    }

    /// 조회 하나가 끝난 모양 — null(미커버)과 실패를 갈라 든다.
    private enum Settled<Value: Sendable>: Sendable {
        case value(Value?)
        case failed
    }

    /// 화면 등장의 조회. 자동 등장 보조 정보라 통지가 없고, 실패한 구역은 실패 문장으로 남는다.
    func load(stationName: String, lat: Double, lng: Double) async {
        _ = await fetchAll(stationName: stationName, lat: lat, lng: lng, isRefresh: false)
    }

    /// 사용자가 누른 새로고침(UX 감사 2026-12-03 3.3). 실패한 구역은 지금 상태를 그대로 둔다(아래 `fetchAll`).
    /// nil은 통지할 결과가 없다는 뜻이다: 앞선 새로고침이 아직 돌고 있거나(그쪽이 통지한다), 넘겨받으려던 자동 조회가
    /// 화면을 떠나 취소됐다. ⚠ 새로고침 자신은 화면을 떠나도 취소되지 않는다 — 버튼의 Task는 화면 수명에 묶이지 않아
    /// 끝까지 돌고 통지한다(내 주변과 같다). 커밋 게이트가 막는 것은 `.task`가 돌리는 자동 조회다.
    func refresh(stationName: String, lat: Double, lng: Double) async -> RefreshOutcome? {
        if isLoadingInFlight {
            // 통지 없는 자동 조회 중이면 그 결과를 넘겨받아 통지한다. 방금 시작한 조회라 다시 받을 것이 없고,
            // 그냥 무시하면 누른 사람이 아무 응답도 듣지 못한다(내 주변은 진행 중인 조회가 스스로 통지한다).
            guard inFlightIsSilent, refreshWaiter == nil else { return nil }
            return await withCheckedContinuation { refreshWaiter = $0 }
        }
        return await fetchAll(stationName: stationName, lat: lat, lng: lng, isRefresh: true)
    }

    private func fetchAll(stationName: String, lat: Double, lng: Double, isRefresh: Bool) async -> RefreshOutcome? {
        if isLoadingInFlight { return nil }
        isLoadingInFlight = true
        inFlightIsSilent = !isRefresh
        var outcome: RefreshOutcome?
        defer {
            isLoadingInFlight = false
            // 기다리던 새로고침에 결과를 넘긴다(취소 포함 전 경로 — 넘기지 않으면 그 Task가 영영 멈춘다).
            refreshWaiter?.resume(returning: outcome)
            refreshWaiter = nil
        }

        // 한 번 반영된 뒤의 새로고침만 "지금 상태"를 기준으로 삼는다.
        let refreshesLoaded = isRefresh && hasLoaded
        // 정적 자료(역 정보 seed, 하루 단위 시간표)는 받은 뒤 바뀌지 않아 새로고침은 실패했던 것만 다시 받는다.
        // 시간표 라우트는 IP당 60초 10회 제한이라, 매번 다시 받으면 도착을 자주 새로 받는 사람이 429로 "일부 실패"를 듣는다.
        let refetchesMeta = !refreshesLoaded || meta.isError
        let refetchesTimetable = !refreshesLoaded || timetable.isError

        let service = service
        let lang = AppLanguage.dataLocale
        // 한 조각의 실패가 다른 조각을 안 죽인다(병렬 독립).
        async let metaTask: Settled<StationMeta>? = refetchesMeta
            ? await Self.settle { try await service.meta(station: stationName, lang: lang, lat: lat, lng: lng) } : nil
        async let korailTask = Self.settle { try await service.korailFacilities(station: stationName) }
        async let metroTask = Self.settle { try await service.metroFacilities(station: stationName, lang: lang, lat: lat, lng: lng) }
        async let arrivalsTask = Self.settle { try await service.arrivals(station: stationName, lang: lang, lat: lat, lng: lng) }
        async let timetableTask: Settled<StationTimetable>? = refetchesTimetable
            ? await Self.settle { try await service.timetable(station: stationName, lang: lang, lat: lat, lng: lng) } : nil
        let (newMeta, newKorail, newMetro, newArrivals, newTimetable) = await (
            metaTask, korailTask, metroTask, arrivalsTask, timetableTask)
        // 커밋 게이트: 떠난 화면의 취소된 조회는 아무것도 쓰지 않는다 — 취소가 실패 문장으로 남으면
        // 돌아왔을 때 멀쩡한 구역이 "불러오지 못했습니다"가 된다.
        guard !Task.isCancelled else { return nil }

        var failed = 0
        var total = 0
        func merged<Value>(_ current: StationFetch<Value>, _ settled: Settled<Value>?) -> StationFetch<Value> {
            guard let settled else { return current } // 다시 받지 않은 정적 자료
            total += 1
            switch settled {
            case .value(let value):
                return value.map(StationFetch.done) ?? .hidden
            case .failed:
                failed += 1
                // 새로고침 실패는 지금 상태 그대로다(내 주변의 "재조회이지 포기 아님"): 받은 내용은 남고, 실패였던
                // 구역은 실패로 남고, 서버가 없다고 답했던 구역은 계속 없다 — 실패 한 번이 "없음"을 "고장"으로 바꾸지 않는다.
                return refreshesLoaded ? current : .error
            }
        }
        // 다섯 구역을 한 번에 커밋한다(구역이 하나씩 바뀌며 VoiceOver 커서 밑이 여러 번 흔들리지 않게).
        meta = merged(meta, newMeta)
        korailFacilities = merged(korailFacilities, newKorail)
        metroFacilities = merged(metroFacilities, newMetro)
        arrivals = merged(arrivals, newArrivals)
        timetable = merged(timetable, newTimetable)
        hasLoaded = true
        if failed == 0 {
            outcome = .refreshed
        } else if failed < total {
            outcome = .partlyFailed
        } else {
            let keptContent = meta.value != nil || korailFacilities.value != nil || metroFacilities.value != nil
                || arrivals.value != nil || timetable.value != nil
            outcome = .failed(keptContent: keptContent)
        }
        return outcome
    }

    private nonisolated static func settle<Value: Sendable>(
        _ operation: @Sendable () async throws -> Value?
    ) async -> Settled<Value> {
        do {
            return .value(try await operation())
        } catch {
            return .failed
        }
    }
}

/// 역 정보 섹션(개편 전 모양, 제목 + 메타 한 줄) — `stationLayoutKind == nil`인 장소 상세 전용(E44 spec §3.1).
/// 자동 등장 보조 정보라 로딩 표시·통지 없음, 제목이 유일한 발견 경로(헌장 §3). 조회 실패는 제목과 실패 문장으로 남는다.
struct StationMetaSection: View {
    let model: StationSectionsModel
    /// 조회 실패를 보이는가 — 역이 아닌 장소에서만 끈다(`showsStationFailures`). ⚠ 기본값 없음.
    let showsFailure: Bool

    var body: some View {
        if showsFailure, model.meta.isError {
            Section {
                Text(appLocalized("ios.station.metaError"))
            } header: {
                Text(appLocalized("stationMeta.heading")).accessibilityAddTraits(.isHeader)
            }
        }
        if let meta = model.meta.value {
            Section {
                StationMetaText(meta: meta)
            } header: {
                Text(appLocalized("stationMeta.heading")).accessibilityAddTraits(.isHeader)
            }
        }
    }
}

/// 역 분기의 역 정보 섹션 안 메타 한 줄(E44 spec §3.2 1-②). 조회 전·null이면 행 없음, 조회 실패는 실패 문장 한 줄.
struct StationMetaLine: View {
    let model: StationSectionsModel

    var body: some View {
        if model.meta.isError {
            Text(appLocalized("ios.station.metaError"))
        }
        if let meta = model.meta.value {
            StationMetaText(meta: meta)
        }
    }
}

/// 역 메타 한 줄 — 시각·낭독이 갈리는 것은 병기뿐(ko는 둘이 같다). 한 줄=한 객체: 역명·영문명·노선·환승·운영기관.
/// en 계열은 역명을 병기 `Gangnam (강남)`(낭독은 영문만 — a11y 감사 #3)하고 노선·운영기관은 서버 영문(`linesEn`, E27·`operatorEn`).
struct StationMetaText: View {
    let meta: StationMeta

    var body: some View {
        let isEn = AppLanguage.dataLocale == "en"
        let lines = TransitDisplay.pickLine(
            isEn: isEn, ko: meta.lines.joined(separator: ", "),
            enParts: [meta.linesEn?.joined(separator: ", ")]) { $0[0] }
        let tail = joinText(
            lines, meta.isTransfer ? appLocalized("stationMeta.transfer") : nil,
            isEn ? (meta.operatorEn ?? meta.operatorName) : meta.operatorName)
        if isEn {
            let b = bilingualName(lang: AppLanguage.current, ko: meta.name, en: meta.nameEn, roman: nil)
            Text(joinText(b.display, tail)).accessibilityLabel(Text(joinText(b.primary, tail)))
        } else {
            Text(joinText(appLocalized("ios.station.nameSuffixed", meta.name), meta.nameEn, tail))
        }
    }
}

/// 역 자동 섹션 — 실시간 도착·첫차막차·교통약자 시설 2종. 자동 등장 보조 정보라 로딩 표시·통지 없음(조용히 나타남),
/// 각 섹션 헤더의 heading이 유일한 발견 경로(접근성 헌장 §3, .isHeader 필수). 로드 트리거는 PlaceDetailView의 .task.
/// 구역마다 3-state다: 미커버는 미노출, 조회 실패는 같은 자리에 제목과 실패 문장(`failedSection`), 완료는 내용.
/// 교통약자 시설(서울 지하철)은 종류마다 접는다(E44 spec §4) — 천호역 72행이 접힘 행 7개가 된다.
struct StationDetailSections: View {
    let model: StationSectionsModel
    /// 조회 실패를 보이는가 — 역이 아닌 장소에서만 끈다(`showsStationFailures`). ⚠ 기본값 없음.
    let showsFailures: Bool
    /// 펼친 시설 종류(뷰 수명, 영속 안 함). 장소가 바뀌면 새 뷰라 비어서 시작한다.
    @State private var expandedKinds: Set<String> = []

    var body: some View {
        if showsFailures, model.arrivals.isError {
            // 실패 문장은 내 주변 지하철 도착 화면과 같은 문장이다(같은 정보의 같은 고장).
            failedSection(
                heading: appLocalized("ios.station.arrivalHeading"),
                message: appLocalized("ios.nearby.arrivalUnavailable"))
        }
        if let arrivals = model.arrivals.value {
            Section {
                if arrivals.arrivals.isEmpty {
                    // fetch 성공의 0건은 문장으로 노출("조회 실패"와 뭉개지 않는 3-state)
                    Text(appLocalized("ios.station.noArrivals"))
                } else {
                    ForEach(Array(arrivals.arrivals.enumerated()), id: \.offset) { _, arrival in
                        // ko는 완성 문장 정본 message 그대로(급행은 텍스트로 흡수, M2와 동일), en은 서버 영문(E27).
                        Text(subwayArrivalLine(arrival, isEn: AppLanguage.dataLocale == "en", looseProse: AppLanguage.usesLooseSubwayProse))
                    }
                }
            } header: {
                Text(appLocalized("ios.station.arrivalHeading")).accessibilityAddTraits(.isHeader)
            }
        }

        // 첫차·막차: 웹 배선 순서 미러(meta→arrivals→timetable→facilities). 단 3-state 유지
        // (미커버만 미노출, 실패는 문장 노출. 위 TimetableState 주석 참고).
        switch model.timetable {
        case .hidden:
            EmptyView()
        case .error:
            if showsFailures {
                failedSection(heading: appLocalized("timetable.heading"), message: appLocalized("timetable.error"))
            }
        case .done(let timetable):
            Section {
                Text(joinText(
                    dailyTypeLabel(timetable.dailyType),
                    timetable.partial == true ? appLocalized("timetable.partial") : nil))
                // 매칭된 노선은 전부 온다(A19). ok만 방향 행이고 나머지는 왜 없는지를 노선명과 함께
                // 한 줄로 — "확인 불가"·"편성 없음"·"조회 실패"가 같은 문장이면 SR 사용자가 못 가른다.
                ForEach(timetable.lines, id: \.lineName) { line in
                    if let text = coverageText(line) {
                        Text(text)
                    } else {
                        ForEach(line.directions, id: \.direction) { direction in
                            // 한 줄=한 객체: 노선·방향·첫차·막차를 단일 텍스트로(웹 StationTimetable.tsx 미러).
                            // en은 노선 영문·종착 영문이 다 있을 때만 영어 줄(줄 단위 원자성, E27) — 아니면 한국어.
                            let en = AppLanguage.dataLocale == "en" && line.lineNameEn != nil
                                && terminusReady(direction.first) && terminusReady(direction.last)
                            Text(joinText(
                                "\(en ? line.lineNameEn! : lineKoName(line)) \(directionLabel(direction.direction))",
                                "\(appLocalized("timetable.first")) \(trainText(direction.first, en: en))",
                                "\(appLocalized("timetable.last")) \(trainText(direction.last, en: en))"))
                        }
                    }
                }
            } header: {
                Text(appLocalized("timetable.heading")).accessibilityAddTraits(.isHeader)
            }
        }

        if showsFailures, model.korailFacilities.isError {
            failedSection(heading: appLocalized("ios.station.railFacilities"), message: appLocalized("station.error"))
        }
        if let facilities = model.korailFacilities.value {
            Section {
                Text(facilities.accessibleToilet ? appLocalized("ios.station.accessibleToiletYes") : appLocalized("ios.station.accessibleToiletNo"))
                // 정수 3-state: nil="정보 없음" ≠ 0="없음" ≠ n="n대"
                Text(countText(appLocalized("station.wheelchairLifts"), facilities.wheelchairLifts))
                Text(facilities.accessibleSlope ? appLocalized("ios.station.accessibleSlopeYes") : appLocalized("ios.station.accessibleSlopeNo"))
                Text(countText(appLocalized("station.elevators"), facilities.elevators))
            } header: {
                Text(appLocalized("ios.station.railFacilities")).accessibilityAddTraits(.isHeader)
            }
        }

        if showsFailures, model.metroFacilities.isError {
            failedSection(heading: appLocalized("ios.station.seoulFacilities"), message: appLocalized("subway.error"))
        }
        if let facilities = model.metroFacilities.value {
            Section {
                // 보강 소스(OA-21212) 실패는 은폐하지 않고 문장으로 — 어느 종류를 펼칠지 고르기 전에 알아야 한다(spec §4).
                if facilities.supplementFailed == true {
                    Text(appLocalized("subway.supplementFailed"))
                }
                ForEach(facilities.groups, id: \.kind) { group in
                    let lines = facilityLines(group)
                    if lines.isEmpty && group.kind != "voiceGuide" {
                        // 줄이 하나도 없는 묶음(교통약자 도우미 — upstream이 수만 준다)은 펼쳐도 빈 컨트롤이라 평문 한 줄이다(웹 동조).
                        Text(kindLabel(group))
                    } else {
                        // 접힘 행이 곧 개수 줄이다. 펼친 뒤 커서는 이 행에 남고 다음 스와이프가 첫 시설(포커스 코드 없음).
                        DisclosureGroup(isExpanded: expansion(for: group.kind)) {
                            ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                                Text(line)
                            }
                            // 음성유도기 데이터 기준일 고지(정적 seed) — 그 묶음을 펼친 사람에게만 의미가 있다.
                            if group.kind == "voiceGuide" {
                                Text(appLocalized("subway.voiceGuideSource"))
                            }
                        } label: {
                            Text(kindLabel(group))
                        }
                    }
                }
            } header: {
                Text(appLocalized("ios.station.seoulFacilities")).accessibilityAddTraits(.isHeader)
            }
        }
    }

    /// 조회에 실패한 구역 — 완료 구역과 같은 자리·같은 제목에 실패 문장 한 줄(첫차·막차의 `.error`와 같은 꼴).
    /// 제목을 남기는 이유는 발견 경로다: 제목이 없으면 "이 역에는 그 정보가 없다"와 구별되지 않는다.
    private func failedSection(heading: String, message: String) -> some View {
        Section {
            Text(message)
        } header: {
            Text(heading).accessibilityAddTraits(.isHeader)
        }
    }

    /// 묶음의 시설 줄 — 필드가 전부 빈 항목은 빈 행(SR에 이름 없는 항목)이라 떨어뜨린다. 수는 접힘 행이 이미 말한다.
    private func facilityLines(_ group: SeoulMetroFacilityGroup) -> [String] {
        group.facilities
            .map { facility in
                joinText(
                    facilityName(facility), facility.locationEn ?? facility.location, facility.floorsEn ?? facility.floors,
                    operatingStatusText(facility.operatingStatus), facilityDetail(facility))
            }
            .filter { !$0.isEmpty }
    }

    /// 종류별 펼침 바인딩.
    private func expansion(for kind: String) -> Binding<Bool> {
        Binding(
            get: { expandedKinds.contains(kind) },
            set: { expanded in
                if expanded { expandedKinds.insert(kind) } else { expandedKinds.remove(kind) }
            })
    }

    /// 접힘 행 라벨 — 운행 중지가 있으면 그 수를 같은 줄에(spec §4, 리뷰 M8: 접으면 줄마다 보이던 "운행 중지"가 가려진다).
    private func kindLabel(_ group: SeoulMetroFacilityGroup) -> String {
        let stopped = group.facilities.filter { $0.operatingStatus == "stopped" }.count
        if stopped > 0 {
            return appLocalized("ios.station.kindCountStopped", metroKindLabel(group.kind), group.facilities.count, stopped)
        }
        return appLocalized("ios.station.kindCount", metroKindLabel(group.kind), group.facilities.count)
    }

    /// 시설 수 3-state 문장: nil="정보 없음" ≠ 0="없음" ≠ n="n대". 절대 뭉개지 않는다.
    private func countText(_ label: String, _ count: Int?) -> String {
        guard let count else { return appLocalized("ios.station.countUnknown", label) }
        return count == 0
            ? appLocalized("ios.station.countNone", label)
            : appLocalized("ios.station.countSome", label, count)
    }

    /// 가동현황 텍스트(엘리베이터·에스컬레이터만 존재, 그 외 nil은 생략)
    private func operatingStatusText(_ status: String?) -> String? {
        switch status {
        case "normal": appLocalized("ios.station.operatingNormal")
        case "stopped": appLocalized("ios.station.operatingStopped")
        default: nil
        }
    }

    /// 시설 종류 한국어 라벨(웹 messages/ko.json subway.kind 미러). 미지의 키는 원문 유지.
    private func metroKindLabel(_ kind: String) -> String {
        switch kind {
        case "elevator": appLocalized("subway.kind.elevator")
        case "escalator": appLocalized("subway.kind.escalator")
        case "wheelchairLift": appLocalized("subway.kind.wheelchairLift")
        case "movingWalk": appLocalized("subway.kind.movingWalk")
        case "wheelchairCharger": appLocalized("subway.kind.wheelchairCharger")
        case "safetyPlatform": appLocalized("subway.kind.safetyPlatform")
        case "signLangPhone": appLocalized("subway.kind.signLangPhone")
        case "helper": appLocalized("subway.kind.helper")
        case "restroom": appLocalized("subway.kind.restroom")
        case "voiceGuide": appLocalized("subway.kind.voiceGuide")
        case "elevatorLocation": appLocalized("subway.kind.elevatorLocation")
        default: kind
        }
    }

    /// 서비스데이 타입 기준 라벨(웹 messages timetable.dailyType 미러). 미지의 값은 원문 유지.
    private func dailyTypeLabel(_ dailyType: String) -> String {
        switch dailyType {
        case "weekday": appLocalized("timetable.dailyType.weekday")
        case "saturday": appLocalized("timetable.dailyType.saturday")
        case "sunday": appLocalized("timetable.dailyType.sunday")
        default: dailyType
        }
    }

    /// 진행 방향 라벨(웹 timetable.direction 미러). 미지의 값은 원문 유지.
    private func directionLabel(_ direction: String) -> String {
        switch direction {
        case "up": appLocalized("timetable.direction.up")
        case "down": appLocalized("timetable.direction.down")
        default: direction
        }
    }

    /// coverage 사유 줄의 노선명 — en 계열은 서버 영문(`lineNameEn`, E27)이 우선, 없으면 접미 조립·원문.
    private func lineDisplayName(_ line: TimetableLine) -> String {
        if AppLanguage.dataLocale == "en", let en = line.lineNameEn { return en }
        return lineKoName(line)
    }

    /// 서버가 "선"을 덧붙인 노선(lineCore)은 접미를 앱 언어로 단다(A26, 웹 `timetableLineItems` 미러).
    /// 노선명 자체는 원문 — 영문화는 E27 소관.
    private func lineKoName(_ line: TimetableLine) -> String {
        line.lineCore.map { appLocalized("timetable.lineSuffixed", $0) } ?? line.lineName
    }

    /// 종착이 없으면 영문이 필요 없고, 있으면 영문 종착이 있어야 영어 줄이 된다.
    private func terminusReady(_ train: TimetableTrain) -> Bool {
        train.terminus.isEmpty || train.terminusEn != nil
    }

    /// 서버 합성 한국어(`name`) 대신 구조화 조각(`parts`, A26)이 있으면 앱 언어로 조립한다
    /// (웹 `metroFacilityGroups.nameOf` 미러). 부재면 문자열 그대로.
    private func facilityName(_ f: SeoulMetroFacility) -> String {
        if let p = f.parts, let compass = p.compass, let meters = p.meters, let direction = compassLabel(compass) {
            return joinText(
                appLocalized("subway.elevatorAt", direction, formatDistance(meters)),
                p.dong)
        }
        if let p = f.parts, let location = p.location {
            // 노선명은 서버 표(`lineEn`, E27)가 정본이고 앱 언어 접미 조립은 표 미스·ko 폴백이다 —
            // 같은 화면의 역 메타 줄(`linesEn`)과 한 노선이 두 이름으로 읽히지 않게(CLAUDE.md A26 예외).
            return joinText(location, p.lineEn ?? p.line.map { appLocalized("subway.lineNumber", $0) })
        }
        return f.nameEn ?? f.name
    }

    private func facilityDetail(_ f: SeoulMetroFacility) -> String? {
        if let p = f.parts, p.restroomType != nil || p.wheelchairAccessible == true {
            return joinText(
                p.restroomTypeEn ?? p.restroomType,
                p.wheelchairAccessible == true ? appLocalized("subway.wheelchairAccessible") : nil)
        }
        return f.detailEn ?? f.detail
    }

    /// 8방위 코드 → 앱 언어 낱말. 키 린터가 리터럴만 스캔하므로 switch로 되받는다.
    /// 모르는 코드는 nil — 호출부가 서버 문장(`name`)으로 폴백한다(틀린 방위를 읽는 것보다 낫다).
    private func compassLabel(_ code: String) -> String? {
        switch code {
        case "n": return appLocalized("subway.direction.n")
        case "ne": return appLocalized("subway.direction.ne")
        case "e": return appLocalized("subway.direction.e")
        case "se": return appLocalized("subway.direction.se")
        case "s": return appLocalized("subway.direction.s")
        case "sw": return appLocalized("subway.direction.sw")
        case "w": return appLocalized("subway.direction.w")
        case "nw": return appLocalized("subway.direction.nw")
        default: return nil
        }
    }

    /// 방향 행 대신 낼 coverage 문구. nil이면 방향 행을 그린다(coverage "ok").
    /// 구서버(coverage 없음)는 directions 빈 노선을 보내지 않지만, 혹시 그 조합이 오면
    /// 가장 덜 단정적인 "확인 불가"로 떨어뜨린다(운행 없음으로 읽히지 않게). 미지의 값도 같다.
    private func coverageText(_ line: TimetableLine) -> String? {
        let coverage = line.coverage ?? (line.directions.isEmpty ? "unknown" : "ok")
        switch coverage {
        case "ok": return nil
        case "noTrains": return appLocalized("timetable.coverage.noTrains", lineDisplayName(line))
        case "unavailable": return appLocalized("timetable.coverage.unavailable", lineDisplayName(line))
        default: return appLocalized("timetable.coverage.unknown", lineDisplayName(line))
        }
    }

    /// 첫차·막차 한 편성의 표시 텍스트("00:42 왕십리행"·익일 접두·en 종착지 폴백).
    /// 웹 StationTimetable.tsx의 train() 함수를 그대로 미러.
    private func trainText(_ train: TimetableTrain, en: Bool) -> String {
        let time = train.nextDay == true
            ? "\(appLocalized("timetable.nextDay")) \(train.time)"
            : train.time
        let terminus = en ? (train.terminusEn ?? train.terminus) : train.terminus
        if terminus.isEmpty { return time }
        return "\(time) \(appLocalized("timetable.toTerminus", terminus))"
    }
}
