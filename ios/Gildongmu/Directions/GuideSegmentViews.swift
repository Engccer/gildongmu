import GildongmuKit
import SwiftUI
import UIKit

// 구간 보기의 공용 뷰(E97 D6, spec `2026-12-26-e97-segment-view-and-auto-advance-design.md`) — 도보·자동차 시트, 대중교통 시트,
// 복합 경로 화면이 함께 쓴다. 넘겨 본 화면의 순서는 셋이 같다: 구간 줄(착지, 각 시트의 착지 헬퍼가 붙인다) → 「이 구간 안내 시작」 →
// 승차 구간이면 정차역 목록과 하차 준비 줄 → 하단 고정 「이전 구간 보기」, 「다음 구간 보기」, 「안내 종료」.

/// 커서가 올라탄 줄. **읽기 전용이다** — 구간이 저절로 넘어가 그 줄이 사라질 때 커서가 거기 있었는지만 본다.
enum GuideSegmentRow: Hashable {
    case start, stopsHeader, stop(Int), alight, next, previous
}

typealias GuideSegmentFocus = AccessibilityFocusState<GuideSegmentRow?>.Binding

private struct GuideSegmentRowFocus: ViewModifier {
    /// nil이면 아무것도 붙이지 않는다(넘어갈 때 시트가 통째로 바뀌는 화면).
    let focus: GuideSegmentFocus?
    let row: GuideSegmentRow

    func body(content: Content) -> some View {
        if let focus { content.accessibilityFocused(focus, equals: row) } else { content }
    }
}

/// 안내 종료 바로 위 한 줄. 한쪽 끝에서도 반대편 버튼의 위치와 너비를 지킨다.
struct GuideSegmentButtons: View {
    let step: () -> (previous: Int?, next: Int?)
    let focus: GuideSegmentFocus?
    let onView: (Int) -> Void

    var body: some View {
        let targets = step()
        if targets.previous != nil || targets.next != nil {
            HStack(spacing: 8) {
                button(appLocalized("transitGuide.viewPrevLeg"), row: .previous, target: targets.previous)
                button(appLocalized("transitGuide.viewNextLeg"), row: .next, target: targets.next)
            }
            .buttonStyle(.bordered)
            .controlSize(.large)
            .padding(.horizontal)
            .padding(.top, 8)
            .background(.bar, ignoresSafeAreaEdges: [])
        }
    }

    @ViewBuilder private func button(_ label: String, row: GuideSegmentRow, target: Int?) -> some View {
        let control = Button {
            // 연타나 자동 전환으로 이미 지난 자리라면 화면과 피드백 모두 건너뛴다.
            let current = step()
            guard let target, target == (row == .next ? current.next : current.previous) else { return }
            onView(target)
            BeaconTonePlayer.segmentFeedback(forward: row == .next)
        } label: {
            Text(label).fixedSize(horizontal: false, vertical: true).frame(minWidth: 0, maxWidth: .infinity)
        }
        if target == nil {
            control.hidden().accessibilityHidden(true)
        } else {
            control.modifier(GuideSegmentRowFocus(focus: focus, row: row))
        }
    }
}

/// 넘겨 본 구간의 내용(구간 줄 다음) — 이미 받은 경로 정보만 보인다(추가 조회 0건, 실시간 줄 없음).
struct GuideViewedSegment: View {
    /// 승차 구간이면 그 구간.
    let leg: TransitGuideLeg?
    @Binding var stopsExpanded: Bool
    let focus: GuideSegmentFocus?
    let onStart: () -> Void
    let onNotice: (String) -> Void
    let onOpen: (TransitLegStop, String) -> Void

    var body: some View {
        Button(appLocalized("transitGuide.startThisLeg"), action: onStart)
            .modifier(GuideSegmentRowFocus(focus: focus, row: .start))
        if let leg {
            TransitViaStopsRows(
                leg: leg, currentIndex: nil, expanded: $stopsExpanded, focus: focus, onNotice: onNotice, onOpen: onOpen)
            TransitAlightPrepRow(leg: leg, focus: focus, onNotice: onNotice)
        }
    }
}

// MARK: - 도보·자동차 시트와 복합 경로 화면의 상태와 창

/// 넘겨 보기의 화면 상태. 대중교통 시트는 같은 값을 자기 상태로 들고 있다(목적지 상세·착지 이월과 창을 나눠 쓴다).
struct GuideSegmentViewState {
    struct Station: Identifiable {
        let place: Place
        /// 역 상세의 노선 힌트 — 누르는 순간의 구간에서 확정한다(E44 §5.2).
        let lineName: String
        var id: String { place.id }
    }

    /// 넘겨 본 순번. nil이면 안내 중인 구간이다.
    var viewed: Int?
    var stopsExpanded = false
    var station: Station?
    /// 역 전화 결과를 화면으로 띄우는 문장(VoiceOver가 꺼져 있을 때만, E72).
    var phoneNotice: String?

    var modalUp: Bool { station != nil || phoneNotice != nil }

    mutating func view(_ index: Int, guided: Int?) {
        viewed = index == guided ? nil : index
        stopsExpanded = false
    }
}

/// 넘겨 본 구간의 역 상세와 전화 알림창. 정차역 목록을 펼치면 그 구간 역의 전화번호를 한 번에 조회한다(E44 §6).
struct GuideSegmentWindows: ViewModifier {
    @Binding var view: GuideSegmentViewState
    let trip: GuideTrip?

    func body(content: Content) -> some View {
        content
            .sheet(item: $view.station) { station in
                PlaceDetailSheet(place: station.place, showsDirectionsEntry: false, stationLineHint: station.lineName)
            }
            .alert(
                view.phoneNotice ?? "",
                isPresented: Binding(get: { view.phoneNotice != nil }, set: { if !$0 { view.phoneNotice = nil } })
            ) {
                Button(appLocalized("actions.close"), role: .cancel) {}
            }
            .onChange(of: view.stopsExpanded) { _, expanded in
                guard expanded, let index = view.viewed, let leg = trip?.leg(at: index), leg.mode == "subway"
                else { return }
                StationPhoneStore.shared.prefetch(stops: leg.viaStops, lineName: leg.lineName)
            }
    }
}

// MARK: - 승차 구간의 줄

/// 정차역 목록(§14.1, 피드백 #3): 기보유 viaStops의 정적 표시 — 추가
/// upstream 0회. 항목 무헤딩(도착편 관례)·단일 텍스트, 승차·하차 라벨과 현재
/// 위치(arvlMsg3 매칭, 지하철 잠금 추적에서만)를 쉼표로 흡수. 펼침 시맨틱은
/// DisclosureGroup이 정본(시뮬 무라벨 셰브런은 아티팩트 — 실기기 비문제).
/// 단계 공개(더 보기) 비적용: 정적 텍스트라 절단 너머가 행동을 바꾸지 않는다.
///
/// **지하철 leg의 각 행은 행 전체가 그 역의 장소 상세를 여는 버튼**(E33 — 행 하나 = 역 하나인 목록 행이라
/// 장소 목록 행의 링크 행과 같은 모양이다). 라벨 뷰는 종전 단일 `Text` 그대로라 한 줄 = 한 객체가 유지되고, VO는
/// "{역}, 승차, 버튼"으로 읽는다. 버스 leg는 종전 `Text`(정류장 상세는 범위 밖, spec §2).
/// 지하철 행의 "전화 걸기"(E44 → E72 밀기 버튼)는 하위 뷰 `ViaStopStationRow`가 단다 — 저장소를 시트 본문이 읽지 않게.
struct TransitViaStopsRows: View {
    let leg: TransitGuideLeg
    /// 지금 있는 역의 자리. 넘겨 본 구간엔 없다(nil).
    let currentIndex: Int?
    @Binding var expanded: Bool
    let focus: GuideSegmentFocus?
    let onNotice: (String) -> Void
    /// 역 상세를 연다(역, 노선 이름).
    let onOpen: (TransitLegStop, String) -> Void

    var body: some View {
        if !leg.viaStops.isEmpty {
            DisclosureGroup(isExpanded: $expanded) {
                // 현재역 인덱스(E35): 도착 `arvlMsg3`와 실시간 열차 위치 중 큰 값 — 판정은 모델 한 곳(조인은 한국어 원문).
                let display = transitDisplayLeg(leg, boardOverrideIndex: nil)
                // `display.stops`는 `leg.viaStops.map(stopLabel)`이라 인덱스가 1:1 — 상세 진입은 원본 stop(좌표·ID).
                ForEach(Array(display.stops.enumerated()), id: \.offset) { index, stop in
                    let isAlight = index == display.stops.count - 1
                    let line = Text(TransitGuideTextRenderer.render(transitViaStopLine(
                        isEn: transitGuideIsEn, stop: stop,
                        role: index == 0 ? "board" : isAlight ? "alight" : "via",
                        here: index == currentIndex,
                        // 하차역 행에 출구 번호 병기(E25) — 정적 표시, 통지 없음.
                        exit: isAlight ? display.exitAlight : nil)))
                    Group {
                        if leg.mode == "subway" {
                            ViaStopStationRow(
                                stop: leg.viaStops[index], lineName: leg.lineName, label: line, onNotice: onNotice
                            ) {
                                onOpen(leg.viaStops[index], leg.lineName)
                            }
                        } else {
                            line
                        }
                    }
                    .modifier(GuideSegmentRowFocus(focus: focus, row: .stop(index)))
                }
            } label: {
                // 개수는 이동 역 수(승차역 제외 = viaStops − 1) — 목록은 승차·하차역을 다 싣지만 "경유역 N개"의
                // 관례와 경로 브리핑의 ODsay `stationCount`가 이 수다(웹 `TransitGuidePanel`과 동일).
                Text(appLocalized(
                    leg.mode == "subway" ? "transitGuide.viaStopsTrain" : "transitGuide.viaStopsBus",
                    max(0, leg.viaStops.count - 1)
                ))
                .modifier(GuideSegmentRowFocus(focus: focus, row: .stopsHeader))
            }
        }
    }
}

/// 하차 준비 줄(E84): 내릴 문과 나갈 출구를 한 줄로. 길찾기 결과의 하차 줄과 같은 함수·같은 문장이다. 정적 정보라
/// 통지·착지가 없다. 문 위치도 출구도 없으면 줄이 없다(부재 문구를 만들지 않는다).
/// 지하철이면 행 뿌리에 하차역 「전화 걸기」 밀기 버튼(E95 ②) — 경유역 행과 같은 하위 뷰라 저장소를 시트 본문이 읽지 않는다.
struct TransitAlightPrepRow: View {
    let leg: TransitGuideLeg
    let focus: GuideSegmentFocus?
    let onNotice: (String) -> Void

    var body: some View {
        let display = transitDisplayLeg(leg, boardOverrideIndex: nil)
        if let text = alightLineText(
               leg.quickExit,
               // 조인 필드를 문장에 넣지 않는다(E27).
               station: transitGuideIsEn ? (display.alight.en ?? display.alight.ko) : display.alight.ko,
               exitAlight: display.exitAlight,
               lang: AppLanguage.current,
               exitBound: { appLocalized("transitGuide.exitBound", $0) })
        {
            Group {
                if leg.mode == "subway", let alight = leg.viaStops.last {
                    // guard:allow — 노선 이름(조인 필드)은 전화번호 조회 키로만 쓴다. 글줄은 위에서 표시 라벨로 만든 `text`다.
                    ViaStopStationRow(
                        stop: alight, lineName: leg.lineName, label: Text(text), onNotice: onNotice, onOpen: nil)
                } else {
                    Text(text)
                }
            }
            .modifier(GuideSegmentRowFocus(focus: focus, row: .alight))
        }
    }
}

/// 지하철 경유역 행(E33 행 전체 버튼 + E44 "전화 걸기", E72부터 밀기 버튼). **저장소는 이 하위 뷰만 관찰한다** — 번호 도착이
/// 시트 본문 재렌더가 되지 않게(spec §6, `rendered` 참조 상자와 같은 계열). 번호가 늦게 와도 뷰 종류는 언제나
/// 같은 `Button`이라 포커스가 튀지 않는다. **액션은 저장소 상태와 무관하게 항상 하나**이고 라벨만 갈린다
/// (E45 판정 ⑤ — 종전 "번호가 확정된 행에만"은 3상태를 액션 부재로 뭉갰다).
struct ViaStopStationRow: View {
    let stop: TransitLegStop
    let lineName: String
    let label: Text
    /// 전화 결과 문장을 화면으로 띄울 자리(VoiceOver가 꺼져 있을 때만, E72 — 역 목록 제목과 같은 계약). 알림창은 시트가 든다:
    /// 행이 따로 들면 시트가 떠 있는 창을 몰라 자동 넘김이 읽던 창을 치운다(E97 D4).
    let onNotice: (String) -> Void
    /// 행 전체가 여는 상세. nil이면 행은 글줄 그대로다(하차 준비 줄, E95 ② — 밀기 버튼만 얹는다).
    let onOpen: (() -> Void)?
    @Environment(\.openURL) private var openURL
    private let phoneStore = StationPhoneStore.shared

    var body: some View {
        row
        // ⚠ 전화 액션은 **저장소 상태와 무관하게 항상 있다**(E45 판정 ⑤ — E44 §5.5 개정). 종전엔 번호가
        // 확정된 행에만 섰는데, 그러면 "번호 없음"·"찾는 중"·"조회 실패"가 전부 **액션 부재**로 뭉개져
        // 3상태가 사라진다(헌장 §1). 지하는 통신이 끊기기 쉬워 이 화면에서 특히 필요하다. 액션 목록
        // 길이가 불변이라 로터를 열어 둔 사이 목록이 변하지도 않는다.
        // 밀기 버튼(E72 판정 1): iOS가 같은 버튼을 VoiceOver 동작 목록에 넣는다. 오른쪽 밀기이고 전화는 되돌릴 수
        // 없어 끝까지 밀기 실행을 끈다(역 목록 제목과 같은 배치).
        .swipeActions(edge: .leading, allowsFullSwipe: false) {
            Button(callLabel) { call() }
        }
        // 행이 떠 있는 동안 `recheckSeconds`마다 다시 부른다(펼침 일괄 조회가 1차) — 신선하면 네트워크 없이 돌아오고,
        // 낡으면 저장소 보관 한도 전에 갱신한다. 같은 키 중복은 저장소가 막는다.
        .task(id: "\(stop.name)|\(lineName)") {
            while !Task.isCancelled {
                await phoneStore.resolve(stationName: stop.name, lat: stop.lat, lng: stop.lng, lineName: lineName)
                try? await Task.sleep(for: .seconds(StationPhoneStore.recheckSeconds))
            }
        }
    }

    @ViewBuilder private var row: some View {
        if let onOpen {
            Button(action: onOpen) {
                label.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        } else {
            label
        }
    }

    /// **라벨만** 상태로 갈린다. 행 이름이 곧 역명이라 라벨에는 역 이름을 넣지 않는다.
    private var callLabel: String {
        if case .representative? = phoneStore.result(
            stationName: stop.name, lat: stop.lat, lng: stop.lng, lineName: lineName) {
            return appLocalized("ios.place.callRepresentative")
        }
        return appLocalized("ios.place.call")
    }

    /// 브리핑 로터와 같은 창구를 지난다 — 번호면 걸고, 그 밖이면 3상태를 통지·진동으로 알린다.
    private func call() {
        callStationPhone(
            stationName: stop.name, lat: stop.lat, lng: stop.lng, lineName: lineName, openURL: openURL,
            onNotice: { text in
                // VoiceOver 사용자는 같은 문장을 통지로 이미 들었다(알림창까지 내면 두 번 듣는다).
                if !UIAccessibility.isVoiceOverRunning { onNotice(text) }
            })
    }
}
