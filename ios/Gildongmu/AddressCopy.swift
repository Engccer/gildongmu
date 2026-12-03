import SwiftUI
import UIKit
import Accessibility
import GildongmuKit

/// 클립보드 복사 + 완료 통지(웹 PlaceDetail.tsx의 sr-only live region 미러).
/// 포커스는 실행한 컨트롤(버튼·커스텀 액션의 행)에 그대로 남으므로 어느 주소를
/// 복사했는지 맥락이 유지된다. 장소 상세·주소 검색 결과 공용.
///
/// 통지는 `.high`(위원장 실사용 2026-09-02: 기본 우선순위로는 낭독되지 않았다).
/// 버튼·커스텀 액션 활성화의 **직접 응답** 통지는 VoiceOver의 활성화 처리에 잠식되어
/// 무발화될 수 있다(헌장 §5 — 비요청 interrupt가 아니라 사용자 행동의 응답이라 `.high`가
/// 의미상 정당). 화면 변화가 없는 동작이라 이 문장이 복사 성공의 **유일한 증거**다 —
/// 놓치면 "버튼이 동작하지 않는다"가 된다(PATTERNS "iOS 통지 우선순위"의 성공 통지 함정).
@MainActor
func copyAddressToPasteboard(_ address: String) {
    UIPasteboard.general.string = address
    ResultHaptic.fire(.success)
    var copied = AttributedString(appLocalized("place.addressCopied"))
    copied.accessibilitySpeechAnnouncementPriority = .high
    AccessibilityNotification.Announcement(copied).post()
}

/// 화면에 늘 보이는 주소 복사 버튼(장소 상세의 주소 줄 옆). 복사 결과가 낭독으로만 전해지면 눈으로 쓰는 사람은
/// 복사됐는지 알 수 없어(감사 2026-12-03 §3.4), VoiceOver가 꺼져 있을 때만 버튼 글자를 잠깐 통지 문장으로 바꿨다 되돌린다.
/// 역 제목 전화 걸기의 `visibleNotice`와 같은 판정이다(`SubwayNearbyView`).
/// ⚠ VoiceOver가 켜져 있으면 글자를 바꾸지 않는다 — 같은 문장을 통지로 이미 들었고, 커서가 놓인 버튼의 이름이 바뀌면 한 번 더 읽힌다.
/// 밀기 버튼·로터 동작에는 쓰지 않는다(누르면 닫혀 글자를 바꿀 자리가 없다).
struct AddressCopyButton: View {
    let title: String
    let address: String
    @State private var showsCopied = false
    @State private var revertTask: Task<Void, Never>?

    var body: some View {
        Button(showsCopied ? appLocalized("place.addressCopied") : title) {
            copyAddressToPasteboard(address)
            guard !UIAccessibility.isVoiceOverRunning else { return }
            showsCopied = true
            // 연달아 누르면 마지막 누름부터 다시 센다.
            revertTask?.cancel()
            revertTask = Task { @MainActor in
                try? await Task.sleep(for: .seconds(2))
                guard !Task.isCancelled else { return }
                showsCopied = false
            }
        }
    }
}

extension View {
    /// 주소 행 VoiceOver 커스텀 액션(한 손가락 위/아래 쓸기): 도로명·지번·영문
    /// 복사 — PlaceRow 전화·길찾기 동형. 종류별 분리는 장소 상세 복사 버튼
    /// 분리와 같은 근거(택배·행정서식은 지번 필요). 보유한 주소만 낸다
    /// (빈 주소 = 죽은 액션). 검색 결과·채팅 카드 공용.
    func addressCopyActions(_ address: JusoAddress) -> some View {
        // ⚠ 선언은 역순: VoiceOver 쓸기 메뉴가 빌더 선언의 역순으로 노출된다
        // (실기기 관측 2026-07-20). 사용자 경험 순서는 도로명 → 지번 → 영문.
        accessibilityActions {
            if !address.engAddr.isEmpty {
                Button(appLocalized("place.copyEnglishAddress")) { copyAddressToPasteboard(address.engAddr) }
            }
            if !address.jibunAddr.isEmpty {
                Button(appLocalized("place.copyJibunAddress")) { copyAddressToPasteboard(address.jibunAddr) }
            }
            if !address.roadAddr.isEmpty {
                Button(appLocalized("place.copyRoadAddress")) { copyAddressToPasteboard(address.roadAddr) }
            }
        }
    }
}
