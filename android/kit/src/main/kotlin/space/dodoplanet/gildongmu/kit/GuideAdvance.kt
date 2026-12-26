package space.dodoplanet.gildongmu.kit

// 자동 넘김(E97 D4), 인계 보유 해제(D5), 다시 길찾기를 세우는 때(D7)의 판정 — 순수, Kit `GuideAdvance.swift` 미러
// (웹 `src/lib/guide-advance.ts`). 공유 fixture `guide-advance-cases.json`이 동조를 강제한다.

object GuideAdvanceTuning {
    /** 도착 문장을 기다리는 상한. 끝 신호가 오지 않아도 여기서 넘어간다. */
    const val limitMs: Int = 8_000

    /** 인계 보유의 상한. 넘김을 시작한 때부터 센다. 도착 문장 대기(8초)와 승차 대기 문장(한소네 78자에 11초)을 합친 것보다 길어야 말하는 도중에 풀리지 않는다. */
    const val holdLimitMs: Int = 30_000

    /** 세션 사이의 짧은 틈(600ms)을 「예약 없음」으로 읽지 않게 두는 유예. */
    const val holdIdleGraceMs: Int = 1_500
}

/** go 넘긴다, wait 문장을 기다린다(시간을 센다), hold 창이 닫히기를 기다린다(세지 않는다), drop 예약을 버린다. */
enum class GuideAdvanceVerdict {
    go, wait, hold, drop;

    val rawValue: String get() = name
}

/**
 * 도착에 들어설 때 정한 표(경로 세대·구간 번호)로 지금 넘겨도 되는지 가른다.
 *
 * ⚠ 표 대조가 맨 앞이다. 기다리는 사이 사용자가 직접 넘겼는데 확인하지 않으면 한 구간을 더 건너뛴다.
 * ⚠ `deviceSpeaking`을 빼지 말 것. 잠근 화면에서는 도착 문장이 기기 음성으로 나가 스크린 리더 장부가 비어 있다.
 */
fun guideAdvanceVerdict(
    ticketRouteGen: Int,
    ticketLeg: Int,
    routeGen: Int,
    legIndex: Int?,
    arrived: Boolean,
    recovering: Boolean,
    covered: Boolean,
    speechQueued: Boolean,
    announcementsFinished: Boolean,
    deviceSpeaking: Boolean,
    waitedMs: Int,
): GuideAdvanceVerdict {
    val same = arrived && routeGen == ticketRouteGen && legIndex == ticketLeg
    if (!same || recovering) return GuideAdvanceVerdict.drop
    if (covered) return GuideAdvanceVerdict.hold
    if (waitedMs >= GuideAdvanceTuning.limitMs) return GuideAdvanceVerdict.go
    val speaking = speechQueued || !announcementsFinished || deviceSpeaking
    return if (speaking) GuideAdvanceVerdict.wait else GuideAdvanceVerdict.go
}

enum class GuideHoldRelease {
    walk, ride, waiting, idle, timeout;

    val rawValue: String get() = name
}

/** 인계 보유를 풀 사유. null이면 계속 든다. 앞 세션이 끝나는 순간은 사유가 아니다. */
fun guideHoldRelease(
    walkStreaming: Boolean,
    rideStreaming: Boolean,
    waitingSpoken: Boolean,
    idle: Boolean,
    elapsedMs: Int,
): GuideHoldRelease? {
    if (walkStreaming) return GuideHoldRelease.walk
    if (rideStreaming) return GuideHoldRelease.ride
    if (waitingSpoken) return GuideHoldRelease.waiting
    if (idle && elapsedMs >= GuideAdvanceTuning.holdIdleGraceMs) return GuideHoldRelease.idle
    return if (elapsedMs >= GuideAdvanceTuning.holdLimitMs) GuideHoldRelease.timeout else null
}

/**
 * 「여기서 다시 길찾기」를 세우는가(E78의 세우는 때 + 한 번이라도 탄 뒤의 대기·승차 확인).
 * `hasRidden`은 승차 국면에 들어선 구간이 있었는가다. 구간 번호로 가르지 않는다(보기로 건너뛴 사용자는 타지 않았다).
 */
fun guideRecoveryOffered(phase: TransitPhase, untrackable: Boolean, hasRidden: Boolean): Boolean {
    if (phase == TransitPhase.done) return false
    return untrackable || hasRidden || phase == TransitPhase.riding || phase == TransitPhase.arrived
}

/**
 * 출발점을 마지막으로 탄 구간에서 찾는가. 대기·승차 확인 국면에서는 지금 구간을 아직 타지 않았다. 추적 불가 구간은 타고 있어도
 * 대기 국면에 머무르므로 지금 구간에서 찾는다.
 */
fun guideRecoveryUsesLastRide(phase: TransitPhase, untrackable: Boolean): Boolean =
    !untrackable && (phase == TransitPhase.waiting || phase == TransitPhase.boarding)
