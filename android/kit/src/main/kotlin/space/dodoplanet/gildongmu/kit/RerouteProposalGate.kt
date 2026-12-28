package space.dodoplanet.gildongmu.kit

/**
 * 이탈 확정 시 자동 조회해 보관한 제안 경로(E10ⓑ, spec 2026-08-12 §6). Kit `RerouteProposalGate.swift` 미러.
 * 취득 좌표·취득 시각(단조 시계 초)이 신선도 판정의 기준값이다.
 */
data class RerouteProposal(
    val originLat: Double,
    val originLng: Double,
    /**
     * 취득 시각 — 단조 시계 초(벽시계 점프 무관). iOS는 `ProcessInfo.systemUptime`(깊은 잠자기 중 정지)을 쓴다.
     * 안드로이드 시계(`uptimeMillis` 대 `elapsedRealtime`)는 [3] `:app`이 정하되 `nowUptime`과 같은 시계여야 한다.
     */
    val acquiredAt: Double,
)

/**
 * 자동 재조회의 순수 판정(신선도·세션당 조회 상한). 모델 계층은 이 판정만 소비한다 — 걷는 중 낡은 출발점의
 * 경로를 채택하면 도로 중앙 안내가 되므로, `isFresh`는 **채택 시점 1회 안전망**이다(2026-09-02 자동 채택
 * 개정 — 종전 수락제의 만료 능동 전이는 폐기됐고, `isFreshInTime`은 프로덕션 호출부 없이 테스트 전용 공개 API로 남았다).
 */
object RerouteProposalGate {
    /** 신선도 시간 한계(잠정값 — 실보행 판정 대상, spec §6). 이동 상한은 수단별 튜닝 `GuideTuning.rerouteMaxDriftM`(E63). */
    const val maxAgeSeconds: Double = 120.0

    /**
     * 세션당 자동 조회 상한(잠정값). GPS 진동으로 확정 회차가 반복 생성될 때 쿼터·통지 폭주를 막는
     * 마지막 방어선(spec §6 리뷰 #8).
     */
    const val maxFetchesPerSession = 5

    /**
     * 시간 축 단독 판정 — 현재 좌표를 단정할 수 없을 때(fix 끊김·최종 접근 중)의 만료 검사용. 시간 축을
     * fix 도착에만 걸면 실내·권한 철회에서 만료가 영구히 발동하지 못한다(fix 경로에만 걸면 영구 침묵).
     */
    fun isFreshInTime(proposal: RerouteProposal, nowUptime: Double): Boolean =
        nowUptime - proposal.acquiredAt <= maxAgeSeconds

    /** 취득 위치에서 `maxDriftMeters` 초과 이동 또는 120초 경과면 만료. 이동 상한은 세션 튜닝 값을 넘긴다(기본값 없음). */
    fun isFresh(
        proposal: RerouteProposal,
        nowUptime: Double,
        currentLat: Double,
        currentLng: Double,
        maxDriftMeters: Double,
    ): Boolean {
        if (!isFreshInTime(proposal, nowUptime)) return false
        val drift = haversineMeters(proposal.originLat, proposal.originLng, currentLat, currentLng)
        return drift <= maxDriftMeters
    }

    /** 세션당 자동 조회 허용 여부(확정 회차당 1회는 호출부 계약). */
    fun mayFetch(episodeFetchCount: Int): Boolean = episodeFetchCount < maxFetchesPerSession

    /**
     * E69 ⓒ: 벗어난 채 이만큼 서 있으면 그 회차의 자동 판정이 손을 든 것으로 래치를 조용히 세운다(초, 착수 기본값 — 실보행 판정 대상,
     * spec `2026-10-17-reroute-button-visibility-design.md` §1.2). Kit `stillButtonSeconds` 미러.
     */
    const val stillButtonSeconds: Double = 30.0

    /**
     * E69 ⓒ의 정지 연속 갱신. 새 정지 판정을 만들지 않고 `GuideFix.stopped`만 본다(E55 — `speedUnknown`은 정지가 아니라
     * 연속을 끊는다). Kit `stillStep(since:stopped:now:)` 미러.
     */
    fun stillStep(since: Double?, stopped: Boolean, now: Double): StillStep {
        if (!stopped) return StillStep(since = null, reached = false)
        val start = since ?: now
        return StillStep(since = start, reached = now - start >= stillButtonSeconds)
    }

    // ── 새 경로 첫 점 검사(A70 spec 2026-10-19 §2) — 공유 fixture `route-start-gap-cases.json` ──
    // 신선도(`isFresh`)는 요청 지점 ↔ 현재 위치만 본다. provider가 출발점을 멀리 붙이면 신선한 요청이 먼 경로를 낳는다 —
    // 그 축은 경로 첫 점 ↔ 현재 위치다. 문턱은 같은 수단별 데이터 `GuideTuning.rerouteMaxDriftM`. 웹 `routeStart*` 미러.

    /** 경로 첫 점까지의 직선거리(m). */
    fun routeStartGapMeters(route: GuideRoute, currentLat: Double, currentLng: Double): Double {
        val p = route.polyline.points[0]
        return haversineMeters(currentLat, currentLng, p.lat, p.lng)
    }

    /** 자동 재조회 채택 자격: 첫 점이 `maxDriftMeters` 안인가. 밖이면 채택하지 않고 `none`과 같은 결말(E69 ⓐ). */
    fun routeStartsNearby(route: GuideRoute, currentLat: Double, currentLng: Double, maxDriftMeters: Double): Boolean =
        routeStartGapMeters(route, currentLat, currentLng) <= maxDriftMeters

    private val compass8 = listOf("n", "ne", "e", "se", "s", "sw", "w", "nw")

    /**
     * 현재 위치에서 첫 점의 북 기준 8방위("n"·"ne"·…·"nw") — 사용자가 연 조회의 고지 문장(`guide.routeStartsAway`).
     * 진행 방위 기준 시계가 아닌 이유: 시작 순간엔 대개 관측이 없고, 상태 행에 남는 문장은 절대 방향이어야 나중에도 참이다(A57).
     * 웹 `bearingToCompass8`(45° 반올림, 음수·360+ 정규화) 미러. 양수 반올림은 JS `Math.round`와 같은 half-up이다.
     */
    fun routeStartCompass(route: GuideRoute, fromLat: Double, fromLng: Double): String {
        val p = route.polyline.points[0]
        val degrees = bearingDegrees(fromLat, fromLng, p.lat, p.lng)
        val norm = ((degrees % 360) + 360) % 360
        return compass8[Math.floor(norm / 45 + 0.5).toInt() % 8]
    }
}

/** [RerouteProposalGate.stillStep]의 결과 — 연속 시작 시각과 이 fix에서 문턱에 닿았는가. */
data class StillStep(val since: Double?, val reached: Boolean)

