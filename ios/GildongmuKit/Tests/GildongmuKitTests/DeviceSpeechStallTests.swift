import Foundation
import Testing

@testable import GildongmuKit

/// 기기 음성 합성기 무음 감시(A86). 실기기 실측(2026-12-15): 엔진 프로세스가 끝난 뒤의 기존 합성기는 시작 신호만 주고
/// 단어 진행·끝 신호 없이 「말하는 중」에 갇히며, 새 합성기는 곧바로 말한다.
struct DeviceSpeechStallTests {
    private let t0 = Date(timeIntervalSince1970: 1_000_000)

    /// 단어 진행 신호를 낸 적이 있는 합성기(실사용의 상태 — 앱이 이미 한 번 말한 뒤).
    private func warmed() -> DeviceSpeechStall {
        var stall = DeviceSpeechStall()
        stall.spoke(generation: 1, at: t0)
        stall.progressed(word: true)
        return stall
    }

    @Test func 진행_신호가_없으면_갇힌_것이다() {
        var stall = warmed()
        stall.spoke(generation: 2, at: t0)
        let stalled1 = stall.expired(generation: 2, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(stalled1 == .speakAgain)
    }

    @Test func 단어_진행_신호가_오면_감시가_끝난다() {
        var stall = warmed()
        stall.spoke(generation: 2, at: t0)
        stall.progressed(word: true)
        let stalled2 = stall.expired(generation: 2, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(stalled2 == .fine)
    }

    @Test func 끝_신호만_와도_감시가_끝난다() {
        var stall = warmed()
        stall.spoke(generation: 2, at: t0)
        stall.progressed(word: false)
        let stalled3 = stall.expired(generation: 2, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(stalled3 == .fine)
    }

    @Test func 갇힘은_한_번만_참이다() {
        var stall = warmed()
        stall.spoke(generation: 2, at: t0)
        let stalled4 = stall.expired(generation: 2, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(stalled4 == .speakAgain)
        let stalled5 = stall.expired(generation: 2, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(stalled5 == .fine)
    }

    /// 다시 말하기는 새 합성기로 한 번뿐이다 — 새 합성기는 진행 신호를 낸 적이 없어 감시하지 않는다.
    @Test func 새_합성기의_다시_말하기는_감시하지_않는다() {
        var stall = warmed()
        stall.spoke(generation: 2, at: t0)
        let stalled6 = stall.expired(generation: 2, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(stalled6 == .speakAgain)
        stall.synthReplaced()
        stall.spoke(generation: 2, at: t0)
        let stalled7 = stall.expired(generation: 2, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(stalled7 == .fine)
        #expect(!stall.synthReportsProgress)
    }

    /// 새 합성기도 단어 진행 신호를 내면 그다음 발화부터 감시한다.
    @Test func 새_합성기도_진행_신호를_내면_다시_감시한다() {
        var stall = warmed()
        stall.synthReplaced()
        stall.spoke(generation: 3, at: t0)
        stall.progressed(word: true)
        stall.spoke(generation: 4, at: t0)
        let stalled8 = stall.expired(generation: 4, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(stalled8 == .speakAgain)
    }

    /// 단어 진행 신호를 내지 않는 음성은 감시하지 않는다(긴 문장을 갇힘으로 오판해 끊지 않게).
    @Test func 단어_진행_신호를_내지_않는_음성은_감시하지_않는다() {
        var stall = DeviceSpeechStall()
        stall.spoke(generation: 1, at: t0)
        stall.progressed(word: false)
        stall.spoke(generation: 2, at: t0)
        let stalled9 = stall.expired(generation: 2, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(stalled9 == .fine)
    }

    /// 끊긴 옛 세대의 늦은 만료는 새 발화의 감시를 건드리지 않는다.
    @Test func 옛_세대의_만료는_무시한다() {
        var stall = warmed()
        stall.spoke(generation: 2, at: t0)
        stall.spoke(generation: 3, at: t0)
        let stalled10 = stall.expired(generation: 2, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(stalled10 == .fine)
        let stalled11 = stall.expired(generation: 3, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(stalled11 == .speakAgain)
    }

    @Test("판정이 늦으면(앱 정지로 타이머가 늦게 깸) 다시 말하지 않고 버린다")
    func lateVerdictAbandons() {
        var stall = DeviceSpeechStall()
        stall.spoke(generation: 1, at: t0)
        stall.progressed(word: true)
        stall.spoke(generation: 2, at: t0)
        let late = stall.expired(generation: 2, at: t0 + DeviceSpeechStall.timeoutSeconds + DeviceSpeechStall.lateSeconds + 0.1)
        #expect(late == .abandon)
    }

    @Test("진행 신호 없이 오래 기다린 발화를 끊으면 합성기를 바꾼다 — 감시 시간 전이라도")
    func haltWhileSilentReplaces() {
        var stall = DeviceSpeechStall()
        stall.spoke(generation: 1, at: t0)
        stall.progressed(word: true)
        stall.spoke(generation: 2, at: t0)
        let replaced = stall.halted(at: t0 + 1.0)
        #expect(replaced)
        // 끊은 뒤에는 그 세대를 감시하지 않는다.
        let after = stall.expired(generation: 2, at: t0 + DeviceSpeechStall.timeoutSeconds)
        #expect(after == .fine)
    }

    @Test("이미 뜬 엔진의 첫 단어 전에 끊거나 진행 신호가 온 뒤 끊으면 합성기를 바꾸지 않는다")
    func haltNormalKeeps() {
        var stall = DeviceSpeechStall()
        stall.spoke(generation: 1, at: t0)
        stall.progressed(word: true)
        stall.spoke(generation: 2, at: t0)
        let early = stall.halted(at: t0 + 0.2)
        #expect(!early)
        stall.spoke(generation: 3, at: t0)
        stall.progressed(word: true)
        let progressed = stall.halted(at: t0 + 2.0)
        #expect(!progressed)
    }
}
