import SwiftUI

/// 첫 실행 공지의 저장 키(2.0 spec 2026-10-01-release-2.0-graduation-design.md §1). 키의 V가 공지 버전이다 —
/// V3은 길동무 3 공지(E94, 3.0 내용과 한국어 전용 기능 고지)다. 새로 설치하거나 다시 설치한 사람에게만 뜨도록 2.0 공지(V2)를 닫은
/// 기존 설치자도 확인한 것으로 본다(위원장 판정 2026-12-25). 다음 큰 변경 때 V4 키로 새 공지를 낸다. `AIChatConsent` 동형 — 뷰는 상태로, 표시 판정은 `confirmed`로 같은 키를 읽는다.
enum ReleaseNotice {
    static let key = "releaseNoticeV3"
    static let previousKey = "releaseNoticeV2"
    static var confirmed: Bool {
        UserDefaults.standard.bool(forKey: key) || UserDefaults.standard.bool(forKey: previousKey)
    }
}

/// 앱을 열면 바로 뜨는 1회 공지 시트. 계약은 "한 번 뜨면 다시 안 뜬다"가 아니라
/// **"확인을 누르면 다시 뜨지 않는다"**다 — 드래그·VoiceOver 탈출은 막지 않되
/// (`interactiveDismissDisabled` 금지: 탈출 제스처는 이 앱 1급 사용자가 모달에서
/// 빠져나오는 표준 수단이라, 막으면 대화상자에 가두는 것이 된다) 저장하지 않아 다음
/// 실행에 다시 뜬다. 저장은 호출부의 onConfirm이 한다.
///
/// 접근성(spec 2026-08-15 §5.3): 제목·소제목 3개는 별도 `Text` + `.isHeader`(레벨 구분은 두지 않는다 —
/// 이 repo는 `.isHeader`만 쓴다). ⚠ 소제목을 본문 문자열 안에 마크다운으로 넣지 말 것: `appLocalized`는
/// `String`을 반환하고 `Text(String)` 오버로드는 마크다운을 파싱하지 않아 `### `가 화면과 낭독에 그대로
/// 나온다. 본문은 문단마다 별도 `Text`(블록별 접근성 객체, 헌장 §6). 모달 등장 자체가 발화되므로 별도
/// 통지를 게시하지 않는다.
struct ReleaseNoticeSheet: View {
    /// 확인 버튼 탭 시 호출 — 호출부가 UserDefaults를 갱신하고 시트를 닫는다.
    let onConfirm: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(appLocalized("ios.releaseNotice.title"))
                    .font(.title3.bold())
                    .accessibilityAddTraits(.isHeader)
                Text(appLocalized("ios.releaseNotice.intro"))
                Text(appLocalized("ios.releaseNotice.head1"))
                    .font(.headline)
                    .accessibilityAddTraits(.isHeader)
                // 구획 순서: 이런 걸 할 수 있어요, 길동무 3에서 새로 들어온 기능, 유의해야 할 것(3.1 공지 위원장 확정, E94).
                // 키 이름은 지난 공지의 자리 그대로라 화면 순서와 번호가 다르다: body7이 둘째 탭 설명, body4가 안전 문장 둘 사이의 한국어 전용 고지.
                Text(appLocalized("ios.releaseNotice.body1"))
                Text(appLocalized("ios.releaseNotice.body7"))
                Text(appLocalized("ios.releaseNotice.head3"))
                    .font(.headline)
                    .accessibilityAddTraits(.isHeader)
                Text(appLocalized("ios.releaseNotice.body2"))
                Text(appLocalized("ios.releaseNotice.body3"))
                Text(appLocalized("ios.releaseNotice.head2"))
                    .font(.headline)
                    .accessibilityAddTraits(.isHeader)
                Text(appLocalized("ios.releaseNotice.body5"))
                Text(appLocalized("ios.releaseNotice.body4"))
                Text(appLocalized("ios.releaseNotice.body6"))
                Button {
                    onConfirm()
                } label: {
                    Text(appLocalized("ios.releaseNotice.confirm"))
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
            }
            .padding()
        }
    }
}
