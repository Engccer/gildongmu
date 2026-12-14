import Foundation
import os

// 기기 음성 진단(A86). 합성기 호출과 델리게이트 신호를 시스템 기록(os_log, 범주 `tts`)에 남긴다 —
// `pymobiledevice3 syslog collect`로 받은 기록에서 음성 엔진 프로세스(MauiAUSP)의 종료·기동 줄과 시각으로 맞춘다.
// ⚠ Experimental 구성은 DEBUG를 정의하지 않으므로 게이트에 EXPERIMENTAL 명시 필수. 정식판은 no-op.

#if DEBUG || EXPERIMENTAL
private let ttsLog = Logger(subsystem: "app.gildongmu", category: "tts")

nonisolated func ttsDiag(_ msg: @autoclosure () -> String) {
    let line = msg()
    ttsLog.notice("[TtsDiag] \(line, privacy: .public)")
}

#else
@inline(__always) nonisolated func ttsDiag(_ msg: @autoclosure () -> String) {}
#endif

/// 진단 줄에서 발화를 가르는 짧은 번호(객체 식별자 해시의 끝 다섯 자리, 한 실행 안에서만 같다).
nonisolated func ttsDiagID(_ object: AnyObject) -> String {
    String(UInt(bitPattern: ObjectIdentifier(object).hashValue) % 100_000)
}
