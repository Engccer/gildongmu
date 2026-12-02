import SwiftUI

extension EnvironmentValues {
    /// 현재 탭만 초기 상태로 재생성하는 액션 — App이 탭별 epoch을 증가시킨다(스펙 §3).
    @Entry var refreshTab: () -> Void = {}
    /// 설정 시트를 여는 액션. 시트 표시 상태를 App이 소유하는 이유: 언어 전환은
    /// 탭 트리를 `.id`로 재생성하는데, 시트가 그 안에 있으면 설정 중에 시트가
    /// 닫혀 버린다(SR 사용자에겐 맥락 완전 상실). App 레벨은 재생성 밖이라 유지된다.
    @Entry var openSettings: () -> Void = {}
}

/// 네 탭 공통 상단 줄(E82 판정 8, 2026-11-16 실험판 → 3.0 정식판): 왼쪽 나들이 시작(E51 — 도착지 없는 도보 안내),
/// 가운데 principal "길동무" 메뉴(설정 시트), 오른쪽 새로고침(현재 탭만) 버튼.
/// Menu는 네이티브 disclosure라 VoiceOver가 "길동무, 팝업 버튼"으로 낭독한다.
/// 푸시된 상세 화면엔 표시되지 않는다(SwiftUI 화면별 toolbar 기본 동작).
///
/// ⚠ 양옆 이름이 길면 iOS가 가운데 메뉴를 경고 없이 그리지 않고 접근성 트리에서도 뺀다(설정으로 가는
/// 유일한 길이 사라진다, E94 넷째 웨이브). 그래서 왼쪽 글자 폭을 막대 폭과 다른 두 항목의 폭에서 계산해
/// 화면에서만 자른다(위원장 판정 2026-12-03, 한국어는 이 길을 지나지 않는다). 접근성 이름은 Text 전체 문자열 그대로다. → PATTERNS
private struct GildongmuTitleMenu: ViewModifier {
    @Environment(\.refreshTab) private var refreshTab
    @Environment(\.openSettings) private var openSettings
    @State private var widths = TitleBarWidths()

    func body(content: Content) -> some View {
        let start = appLocalized("ios.outing.start")
        let title = appLocalized("app.title")
        let refresh = appLocalized("ios.common.refresh")
        let limit = widths.startLimit()
        let round = widths.round
        content
            .onGeometryChange(for: CGFloat.self) { $0.frame(in: .global).maxX } action: { widths.noteBarMaxX($0) }
            .background { TitleBarProbe(start: start, title: title, refresh: refresh, widths: $widths) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    if AppLanguage.current == "ko" {
                        // 한국어 화면은 그대로다(위원장 판정 2026-12-03): 자르지도 재지도 않는 종전 버튼.
                        Button(start, action: startOuting)
                    } else {
                        Button(action: startOuting) {
                            Text(start)
                                .lineLimit(1)
                                .truncationMode(.tail)
                                .frame(maxWidth: limit)
                                .background {
                                    GeometryReader { g in
                                        Color.clear.onChange(of: g.frame(in: .global).minX, initial: true) { _, x in
                                            widths.noteStartX(x, round: round, limited: limit != nil)
                                        }
                                    }
                                    .id(round)
                                }
                        }
                    }
                }
                ToolbarItem(placement: .principal) {
                    Menu(appLocalized("app.title")) {
                        Button(appLocalized("ios.settings.title")) { openSettings() }
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button(refresh) { refreshTab() }
                }
            }
        }

    /// 나들이 진입점은 한 자리다(두 갈래가 같은 동작을 부른다).
    private func startOuting() { GuideSession.shared.startOuting() }
}

/// 위쪽 막대 왼쪽 글자의 시작 x와 화면 오른쪽 끝, 세 이름의 글자 폭. 막대 안쪽 여백은 기기·방향마다 달라
/// (17e 20, 18 Pro Max 24) 상수로 두지 않고 왼쪽 글자 위치에서 얻는다(좌우 여백은 같다).
/// 글자 폭은 숨긴 측정용 Text로 잰다: 가운데가 이미 빠진 상태에서도 잴 수 있어야 한다.
/// ⚠ 막대 버튼 라벨에 `onGeometryChange`를 붙이면 iOS가 버튼 틀 안쪽 여백을 12에서 6으로 바꾼다(한국어 모양이
/// 달라진다). 왼쪽 위치는 `.background`의 GeometryReader로 재고, 오른쪽 버튼은 손대지 않는다.
struct TitleBarWidths: Equatable {
    var startX: CGFloat = 0
    var barMaxX: CGFloat = 0
    /// 측정 회차. 막대 폭이 바뀌거나 받은 위치가 틀렸다고 드러나면 올리고 측정 뷰를 새로 만든다(`.id(round)`).
    var round = 0
    var corrections = 0
    var start: CGFloat = 0
    var title: CGFloat = 0
    var refresh: CGFloat = 0

    /// 버튼 틀이 글자보다 넓은 폭(좌우 12씩). iPhone 17e·18 Pro Max 시뮬레이터 실측(2026-12-03).
    static let buttonChrome: CGFloat = 24
    /// 가운데 메뉴 양옆에 남길 여유의 합, 모든 글자 크기에서 같다. 시뮬레이터(iOS 27.0)는 약 18 아래에서 메뉴를 뺐고
    /// 실기기(13 Pro, iOS 27.2.1, 기본 크기)는 29에서도 뺐다. 실기기 쪽이 빡빡한 것은 구성 차이가 아니다(실험판과 Debug가
    /// 시뮬레이터에서 같다, 2026-12-03). 실기기에서 남는 선을 재지 못해 넉넉하게 둔다.
    static let centerClearance: CGFloat = 44
    /// 막대 폭 하나에서 다시 재는 횟수 상한. 상세 화면 복귀 애니메이션 동안 위치가 계속 움직여 여러 번 다시 잰다(시뮬레이터
    /// 실측: 두 번으로는 애니메이션 중간에 다 써서 지나치게 자른 채 남았다). 멈춘 화면에서는 다시 재기 조건이 서지 않는다.
    static let maxCorrections = 8

    /// 왼쪽 글자 위치는 자르지 않은 레이아웃에서 잰 값만 받는다. 자르면 iOS가 버튼 안쪽 여백을 12에서 6으로 줄여 위치가
    /// 흔들리고, 그 값을 받으면 다시 계산하는 고리로 화면이 멈춘다(시뮬레이터 실측 2026-12-03). 값마다 그 값을 만든
    /// 레이아웃의 조건(`limited`, 측정 회차 `round`)이 함께 오므로 도착 순서나 시간에 기대지 않는다.
    /// 회전이나 상세 화면 복귀 중에는 자리 잡기 전의 위치(더 오른쪽)가 먼저 와서 지나치게 자른다(시뮬레이터 실측).
    /// 자른 뒤의 위치는 여백이 6 줄어든 만큼만 왼쪽이어야 하니, 그보다 왼쪽이면 받은 값이 틀렸다고 보고 다시 잰다.
    /// 다시 재기는 막대 폭마다 `maxCorrections`번까지다(되풀이가 끝없는 고리가 되지 않게).
    mutating func noteStartX(_ x: CGFloat, round r: Int, limited: Bool) {
        guard r == round, x > 0 else { return }
        let x = x.rounded()
        if !limited {
            startX = x
        } else if x + 7 < startX, corrections < Self.maxCorrections {
            corrections += 1
            remeasure()
        }
    }

    mutating func noteBarMaxX(_ x: CGFloat) {
        let x = x.rounded()
        guard x != barMaxX else { return }
        barMaxX = x
        corrections = 0
        remeasure()
    }

    private mutating func remeasure() {
        startX = 0
        round += 1
    }

    /// 왼쪽 글자의 최대 폭. 다 잴 때까지와 자리가 넉넉할 때는 nil(제한 없음).
    func startLimit() -> CGFloat? {
        guard startX > 0, barMaxX > startX, start > 0, title > 0, refresh > 0 else { return nil }
        let inset = startX - Self.buttonChrome / 2
        let room = barMaxX - 2 * inset - title - (refresh + Self.buttonChrome) - Self.centerClearance - Self.buttonChrome
        return start <= room ? nil : max(room, 0)
    }
}

/// 위쪽 막대와 같은 글꼴로 세 이름을 잰다. 막대는 xxl에서 글자 키우기를 멈추므로 같은 상한을 건다.
private struct TitleBarProbe: View {
    let start: String
    let title: String
    let refresh: String
    @Binding var widths: TitleBarWidths

    var body: some View {
        VStack {
            Text(start).fixedSize()
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { widths.start = $0 }
            Text(title).fixedSize()
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { widths.title = $0 }
            Text(refresh).fixedSize()
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { widths.refresh = $0 }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .hidden()
        .accessibilityHidden(true)
    }
}

extension View {
    /// NavigationStack 안 탭 루트 화면에 부착한다(navigationTitle은 뒤로 버튼 라벨용으로 유지).
    func gildongmuTitleMenu() -> some View {
        modifier(GildongmuTitleMenu())
    }
}
