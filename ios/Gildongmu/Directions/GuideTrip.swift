import Foundation
import GildongmuKit

/// 안내 전체의 문맥(E97 D2, spec `2026-12-26-e97-segment-view-and-auto-advance-design.md`) — 대중교통 안내 하나를 앞뒤 도보·
/// 자동차까지 묶은 것이다. `GuideSession`이 들고, 도보·자동차 단독 안내에는 없다(nil).
///
/// 세션의 경로는 걸어온 구간의 도보 분을 지우며 가고 말미 도보에 들어가면 사라진다. 여기 있는 경로는 끝까지 처음 모양 그대로라
/// 구간 수가 줄지 않고 지난 구간도 볼 수 있다.
struct GuideTrip {
    struct Place {
        let label: String
        let roman: String?
        let dest: BeaconDest
        var spokenLabel: String { spokenPlaceName(label: label, roman: roman) }
    }

    /// 앞 도보 분을 지우지 않은 경로.
    private(set) var route: TransitGuideRoute
    /// 복합 경로의 계획. 하차 역을 지정하지 않은 복합 경로는 마지막 승차에서 `GuideSession.journeyPlan`이 사라지지만 여기에는 남는다.
    let plan: JourneyPlan?
    /// 구간 목록이 보는 복합 경로의 모양. 가는 길에 경로를 새로 찾으면 앞쪽 자동차는 더는 이 여행의 구간이 아니다.
    private(set) var shape: JourneyShape?
    private(set) var startsAboard: Bool
    let accessible: Bool
    /// 대중교통이 끝나는 곳(하차 역을 지정한 복합 경로면 그 역, 아니면 목적지).
    private(set) var transitEnd: Place
    private(set) var finalDest: Place
    /// 마지막으로 탄 구간(D7). 보기로 건너뛴 구간은 타지 않았으므로 구간 번호로 가르지 않고 승차 국면이 여기에 적는다.
    var lastRide: TransitGuideLeg?

    init?(
        route: TransitRoute, plan: JourneyPlan?, startsAboard: Bool, accessible: Bool, transitEnd: Place, finalDest: Place
    ) {
        guard let guideRoute = buildTransitGuideRoute(route) else { return nil }
        self.route = guideRoute
        self.plan = plan
        shape = plan?.shape
        self.startsAboard = startsAboard
        self.accessible = accessible
        self.transitEnd = transitEnd
        self.finalDest = finalDest
    }

    /// 하차 역을 지정한 복합 경로인가 — 대중교통의 끝이 최종 목적지가 아니다.
    var alightDesignated: Bool { shape?.alightDesignated == true }

    var segments: [GuideSegment] {
        guideSegments(
            route: route, journey: shape, startsAboard: startsAboard,
            dest: RoutePoint(lat: finalDest.dest.lat, lng: finalDest.dest.lng))
    }

    /// 노선·정류장을 다시 골랐다(E76). 앞 도보 분은 문맥의 값을 지킨다.
    mutating func replaceLeg(_ leg: TransitGuideLeg, at index: Int) {
        route = guideRouteWithLeg(route, index: index, leg: leg)
    }

    /// 가는 길에 경로를 새로 받았다(다른 경로·목적지 바꾸기·다시 길찾기). 하차 역을 지정한 복합 경로만 뒤쪽 구간이 남는다.
    mutating func replaceRoute(_ newRoute: TransitGuideRoute, transitEnd end: Place) {
        route = newRoute
        startsAboard = false
        transitEnd = end
        if let old = shape {
            shape = JourneyShape(
                startsWithTaxi: false, alightDesignated: old.alightDesignated, hasEgressWalk: old.hasEgressWalk)
        }
        if !alightDesignated { finalDest = end }
    }

    /// 가는 길에 최종 목적지까지 다시 찾았다(D7). 뒤쪽 출구 도보와 자동차는 더는 이 여행의 구간이 아니다.
    mutating func leaveJourney() { shape = nil }

    /// 승차 구간 `leg` 앞의 도보로 넘기는 값. 걷기 안내가 따로 서는 도보가 아니면 nil.
    func walkHandoff(to leg: Int) -> TransitTransferWalkHandoff? {
        let target = leg == 0 ? transitPrewalkTarget(route) : transitTransferWalkTarget(route, legIndex: leg)
        guard let target else { return nil }
        return TransitTransferWalkHandoff(
            route: route, legIndex: leg, target: target, destinationLabel: transitEnd.label,
            destinationRoman: transitEnd.roman, dest: transitEnd.dest, accessible: accessible, lead: nil)
    }
}

// MARK: - 구간 줄 (D6, 문구 §4)

extension GuideTrip {
    /// 그 순번이 승차 구간이면 그 구간.
    func leg(at index: Int) -> TransitGuideLeg? {
        guard segments.indices.contains(index), case .ride(let leg) = segments[index] else { return nil }
        return route.legs[leg]
    }

    /// 넘겨 본 구간의 줄. 어디까지 몇 분인지만 말한다(자동차를 부르는 일이나 요금은 그 구간의 안내가 말한다).
    func lineText(_ index: Int, guided: Int?) -> String {
        guard segments.indices.contains(index) else { return "" }
        let count = String(segments.count)
        let number = String(index + 1)
        let ordinal: String
        if let guided, index != guided {
            ordinal = index < guided
                ? appLocalized("transitGuide.segmentReview", count, number)
                : appLocalized("transitGuide.segmentPreview", count, number)
        } else {
            ordinal = appLocalized("transitGuide.overviewOrdinal", count, number)
        }
        let detail = summary(segments[index])
        return [
            ordinal,
            detail.isEmpty ? nil : "\(detail).",
            leg(at: index)?.stationCount.map { appLocalized("transitGuide.segmentStationCount", $0) },
        ].compactMap { $0 }.joined(separator: " ")
    }

    private func summary(_ segment: GuideSegment) -> String {
        switch segment {
        case .ride(let leg):
            let display = transitDisplayLeg(route.legs[leg], boardOverrideIndex: nil)
            return TransitGuideTextRenderer.render(transitOverviewLegLine(isEn: transitGuideIsEn, leg: display))
        case .walkBefore(let leg):
            guard let target = leg == 0 ? transitPrewalkTarget(route) : transitTransferWalkTarget(route, legIndex: leg)
            else { return "" }
            let label = transitPrewalkLabel(target)
            return appLocalized(
                "route.transit.legWalkToNoDistance", transitGuideIsEn ? (label.en ?? label.ko) : label.ko,
                String(target.minutes))
        case .finalWalk:
            let exit = route.legs.last.flatMap { transitDisplayLeg($0, boardOverrideIndex: nil).exitAlight }
            return joinText(
                route.walkAfterMinutes.map { appLocalized("route.transit.legWalkToDestNoDistance", String($0)) },
                exit.map {
                    TransitGuideTextRenderer.render(
                        transitExitBoundLine(isEn: transitGuideIsEn, exit: $0, sentence: false))
                })
        case .taxiIn: return carSummary(to: plan?.boardLabel, plan?.variant.taxiIn)
        case .accessWalk: return plan?.boardLabel.map { appLocalized("transitGuide.segmentWalk", $0) } ?? ""
        case .egressWalk: return plan?.egress.map { appLocalized("transitGuide.segmentWalk", $0.placeName) } ?? ""
        case .taxiOut: return carSummary(to: plan?.finalDest.spokenLabel, plan?.egress?.taxiOut)
        }
    }

    private func carSummary(to name: String?, _ briefing: CarRouteBriefing?) -> String {
        guard let name, let briefing else { return name ?? "" }
        return appLocalized("transitGuide.segmentCar", name, String(minutesOf(briefing)))
    }
}

extension JourneyPlan {
    /// 타는 곳의 이름. 정류장이면 「역」을 붙이지 않는다.
    var boardLabel: String? {
        variant.boardStation.map { variant.boardsAtBusStop ? $0.name : journeyStationDisplayName($0.name) + "역" }
    }

    /// 대중교통 구간의 끝. 역 B를 지정했으면 그 역이다(말미 도보는 출구 도보·택시가 잇는다).
    var transitEnd: GuideTrip.Place {
        guard shape.alightDesignated, let alight = variant.alightStation else { return finalDest }
        return GuideTrip.Place(
            label: variant.alightsAtBusStop ? alight.name : journeyStationDisplayName(alight.name) + "역",
            roman: nil, dest: BeaconDest(lat: alight.coord.lat, lng: alight.coord.lng))
    }

    var finalDest: GuideTrip.Place { GuideTrip.Place(label: destLabel, roman: destRoman, dest: dest) }
}

extension GuideSegment {
    /// 복합 경로에서 이 구간이 속한 단계. 말미 도보는 복합 경로가 끝난 뒤의 일이라 nil이다.
    var journeyStage: JourneyStage? {
        switch self {
        case .taxiIn: .taxiIn
        case .accessWalk: .access
        case .walkBefore, .ride: .transit
        case .egressWalk: .egress
        case .taxiOut: .taxiOut
        case .finalWalk: nil
        }
    }
}
