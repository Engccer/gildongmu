import SwiftUI

/// 내 주변 공통 새로고침 인터페이스: 내비 바 명시 버튼 + 당겨서 새로고침을 한 modifier로 묶는다.
/// VoiceOver에서 pull-to-refresh는 발견 경로가 사실상 없어 명시 버튼이 정본이고,
/// 제스처는 시각 사용자 보조 경로다. 재진입은 각 모델의 in-flight 가드가 차단하므로
/// 버튼을 비활성화하지 않는다(disabled는 포커스를 떨어뜨림 — 접근성 헌장).
/// 내비 바 오른쪽 위의 「새로고침」 버튼 한 벌. 내 주변 화면들과 역 상세가 같은 자리·같은 이름을 쓴다
/// (UX 감사 2026-12-03 3.3). 버튼은 비활성화하지 않는다 — 재진입은 각 모델의 in-flight 가드가 막는다.
struct RefreshToolbarItem: ToolbarContent {
    let action: () async -> Void

    var body: some ToolbarContent {
        // 시맨틱 placement(iOS 내비 바 트레일링) — ChatView .cancellationAction과 같은 관례
        ToolbarItem(placement: .primaryAction) {
            Button {
                Task { await action() }
            } label: {
                Label(appLocalized("ios.common.refresh"), systemImage: "arrow.clockwise")
            }
        }
    }
}

extension View {
    func nearbyRefreshable(_ action: @escaping () async -> Void) -> some View {
        toolbar { RefreshToolbarItem(action: action) }
            .refreshable { await action() }
    }

    /// 상태 오버레이(실패·0건·권한 거부) 전용 래퍼. 오버레이가 터치를 삼키면 정확히
    /// "첫 시도 실패" 상황에서 당겨서 새로고침이 죽는다(2026-07-12). 그래서 오버레이의 글자는
    /// 터치를 받지 않는데, 그 차단은 여기가 아니라 `NearbyStateOverlayView` 안에서 조각마다 건다:
    /// 여기서 통째로 끄면 권한 안내의 버튼(「설정 열기」·「정확한 위치 허용」)까지 손가락으로
    /// 눌리지 않는다(`allowsHitTesting(false)`는 자식에서 되살릴 수 없다, UX 감사 2026-12-03 3.2).
    /// 인자를 `NearbyStateOverlayView`로 좁힌 것은 그 차단을 건너뛴 오버레이가 들어오지 못하게 하려는 것이다.
    func nearbyStateOverlay<Payload: Sendable>(
        @ViewBuilder _ overlay: () -> NearbyStateOverlayView<Payload>
    ) -> some View {
        self.overlay { overlay() }
    }
}
