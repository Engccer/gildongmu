import Testing

@testable import GildongmuKit

/// 기기 음성 합성기 무음 감시(A86). 실기기 실측(2026-12-15): 엔진 프로세스가 끝난 뒤의 기존 합성기는 시작 신호만 주고
/// 단어 진행·끝 신호 없이 「말하는 중」에 갇히며, 새 합성기는 곧바로 말한다.
struct DeviceSpeechStallTests {
    /// 단어 진행 신호를 낸 적이 있는 합성기(실사용의 상태 — 앱이 이미 한 번 말한 뒤).
    private func warmed() -> DeviceSpeechStall {
        var stall = DeviceSpeechStall()
        stall.spoke(generation: 1)
        stall.progressed(word: true)
        return stall
    }

    @Test func 진행_신호가_없으면_갇힌_것이다() {
        var stall = warmed()
        stall.spoke(generation: 2)
        let stalled1 = stall.expired(generation: 2)
        #expect(stalled1)
    }

    @Test func 단어_진행_신호가_오면_감시가_끝난다() {
        var stall = warmed()
        stall.spoke(generation: 2)
        stall.progressed(word: true)
        let stalled2 = stall.expired(generation: 2)
        #expect(!stalled2)
    }

    @Test func 끝_신호만_와도_감시가_끝난다() {
        var stall = warmed()
        stall.spoke(generation: 2)
        stall.progressed(word: false)
        let stalled3 = stall.expired(generation: 2)
        #expect(!stalled3)
    }

    @Test func 갇힘은_한_번만_참이다() {
        var stall = warmed()
        stall.spoke(generation: 2)
        let stalled4 = stall.expired(generation: 2)
        #expect(stalled4)
        let stalled5 = stall.expired(generation: 2)
        #expect(!stalled5)
    }

    /// 다시 말하기는 새 합성기로 한 번뿐이다 — 새 합성기는 진행 신호를 낸 적이 없어 감시하지 않는다.
    @Test func 새_합성기의_다시_말하기는_감시하지_않는다() {
        var stall = warmed()
        stall.spoke(generation: 2)
        let stalled6 = stall.expired(generation: 2)
        #expect(stalled6)
        stall.synthReplaced()
        stall.spoke(generation: 2)
        let stalled7 = stall.expired(generation: 2)
        #expect(!stalled7)
        #expect(!stall.synthReportsProgress)
    }

    /// 새 합성기도 단어 진행 신호를 내면 그다음 발화부터 감시한다.
    @Test func 새_합성기도_진행_신호를_내면_다시_감시한다() {
        var stall = warmed()
        stall.synthReplaced()
        stall.spoke(generation: 3)
        stall.progressed(word: true)
        stall.spoke(generation: 4)
        let stalled8 = stall.expired(generation: 4)
        #expect(stalled8)
    }

    /// 단어 진행 신호를 내지 않는 음성은 감시하지 않는다(긴 문장을 갇힘으로 오판해 끊지 않게).
    @Test func 단어_진행_신호를_내지_않는_음성은_감시하지_않는다() {
        var stall = DeviceSpeechStall()
        stall.spoke(generation: 1)
        stall.progressed(word: false)
        stall.spoke(generation: 2)
        let stalled9 = stall.expired(generation: 2)
        #expect(!stalled9)
    }

    /// 끊긴 옛 세대의 늦은 만료는 새 발화의 감시를 건드리지 않는다.
    @Test func 옛_세대의_만료는_무시한다() {
        var stall = warmed()
        stall.spoke(generation: 2)
        stall.spoke(generation: 3)
        let stalled10 = stall.expired(generation: 2)
        #expect(!stalled10)
        let stalled11 = stall.expired(generation: 3)
        #expect(stalled11)
    }
}
