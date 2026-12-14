import Foundation

/// 기기 음성 합성기의 무음 감시(A86).
///
/// iOS 기기 음성은 앱 밖의 음성 엔진 프로세스(MauiAUSP)가 만든다. 그 프로세스가 끝나면(앱이 배경에 있는 동안의 유휴 종료,
/// 실기기 재현은 강제 종료) 앱이 계속 쓰던 `AVSpeechSynthesizer`는 끊긴 연결을 쥔 채 남는다. 그 뒤의 `speak`는 시작 신호
/// (`didStart`)만 곧바로 주고, 단어 진행 신호(`willSpeakRange`)와 끝 신호를 주지 않으며 `isSpeaking`이 참으로 남는다 — 소리
/// 없이 「말하는 중」에 갇힌다. `stopSpeaking`으로는 풀리지 않고 새로 만든 합성기는 곧바로 새 엔진을 띄워 말한다(2026-12-15
/// 실기기 실측). 그래서 시작 신호는 소리의 증거가 아니고, 감시하는 것은 그 뒤의 **진행 신호**(단어 진행·끝·취소)다.
///
/// 판정: 이 합성기가 단어 진행 신호를 낸 적이 있는데(그런 음성이다) 발화 뒤 `timeoutSeconds` 동안 진행 신호가 하나도
/// 없으면 갇힌 것이다 — 합성기를 새로 만들어 한 번 다시 말한다. 새 합성기는 아직 진행 신호를 낸 적이 없어 감시하지
/// 않으므로 다시 말하기는 한 번뿐이다. 단어 진행 신호를 내지 않는 음성(처음부터 끝 신호만 오는 음성)은 감시하지 않는다 —
/// 긴 문장을 갇힘으로 오판해 끊고 다시 말하지 않게.
public struct DeviceSpeechStall: Equatable, Sendable {
    /// 진행 신호를 기다리는 시간(초). 엔진을 새로 띄우는 첫 발화의 첫 단어까지가 실측 1.0~1.8초, 이미 뜬 엔진은 0.1~0.2초다.
    public nonisolated static let timeoutSeconds = 3.0

    /// 지금 합성기가 단어 진행 신호를 낸 적이 있는가.
    public private(set) var synthReportsProgress = false
    /// 진행 신호를 기다리는 발화 세대.
    private var watching: Int?

    public init() {}

    /// 지금 합성기에 발화를 넘겼다. 이 합성기가 진행 신호를 내는 음성이면 그 세대를 감시한다.
    public mutating func spoke(generation: Int) {
        watching = synthReportsProgress ? generation : nil
    }

    /// 지금 합성기의 지금 발화가 진행 신호를 냈다. `word`는 단어 진행 신호인가(끝·취소 신호는 거짓).
    public mutating func progressed(word: Bool) {
        if word { synthReportsProgress = true }
        watching = nil
    }

    /// 합성기를 새로 만들었다 — 새 합성기는 진행 신호를 낸 적이 없다.
    public mutating func synthReplaced() {
        synthReportsProgress = false
        watching = nil
    }

    /// 감시 시간이 지났다. 그 세대를 아직 기다리고 있으면 갇힌 것이다(참 — 합성기를 새로 만들어 다시 말한다). 한 번만 참이다.
    public mutating func expired(generation: Int) -> Bool {
        guard watching == generation else { return false }
        watching = nil
        return true
    }
}
