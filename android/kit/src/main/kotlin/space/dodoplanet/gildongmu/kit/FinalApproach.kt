package space.dodoplanet.gildongmu.kit

import space.dodoplanet.gildongmu.kit.models.WalkInfraEnvelope
import space.dodoplanet.gildongmu.kit.models.WalkInfrastructure
import space.dodoplanet.gildongmu.kit.models.WalkSourceStatus
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * 경로 종점 → 목적지 오프셋 기하 — 웹 `src/lib/final-approach.ts` ↔ Kit `FinalApproach.swift`
 * 1:1 미러. 공유 fixture `final-approach-scenarios.json`이 동조를 강제한다.
 * **정적 계산이라 GPS와 무관하다.**
 */

/** 이 미만이면 방향을 주장하지 않는다 — 좌표 반올림 ±5.5m에서 방위가 뒤집힌다. */
const val offsetMinMeters = 10.0

/** 종점 진행 방위를 평균할 역방향 창(m). */
const val bearingWindowMeters = 15.0

/**
 * 도착 확정 반경(m)이자 수치 없이 "목적지 근처"라고만 말하는 반경. 두 이름을 두지 않는 이유는
 * spec이 둘을 같은 15m로 정했고 이름이 갈리면 드리프트가 생기기 때문이다. 실보행 판정 전까지 동결.
 */
const val finalApproachArriveMeters = 15.0

/** 최종 접근 주기 통지 간격(초). 동결. */
const val finalApproachIntervalSeconds = 15.0

enum class BearingUnavailable { tooClose, degenerateGeometry;
    val rawValue: String get() = name
    companion object { fun fromRawValue(raw: String): BearingUnavailable? = entries.firstOrNull { it.name == raw } }
}

enum class RelativeDirection { ahead, left, right, behind;
    val rawValue: String get() = name
}

data class FinalApproachGeometry(
    val offsetMeters: Double,
    val relativeBearing: Double?,
    val bearingUnavailable: BearingUnavailable?,
)

/** 4분할 경계 소유권. **부등호까지 계약이다**(웹 `relativeDirection` 미러). */
fun relativeDirection(theta: Double): RelativeDirection {
    val a = abs(theta)
    if (a <= 45) return RelativeDirection.ahead
    if (a <= 135) return if (theta > 0) RelativeDirection.right else RelativeDirection.left
    return RelativeDirection.behind
}

fun computeFinalApproach(route: GuideRoute, dest: RoutePoint): FinalApproachGeometry? {
    val points = route.polyline.points
    val cum = route.polyline.cum
    if (points.size < 2) return null
    val end = points[points.size - 1]
    val offset = haversineMeters(end.lat, end.lng, dest.lat, dest.lng)
    if (!offset.isFinite()) return null

    if (offset < offsetMinMeters) {
        return FinalApproachGeometry(offset, null, BearingUnavailable.tooClose)
    }

    // 종점에서 역방향 bearingWindowMeters 창의 길이 가중 단위벡터 합.
    // ⚠ 각도를 산술 평균하지 않는다(+179/-179 → 0°로 뒤집힘).
    // ⚠ 창에 걸치는 세그먼트는 **겹치는 길이만** 가중치로 쓴다.
    val total = cum[cum.size - 1]
    val from = maxOf(0.0, total - bearingWindowMeters)
    var sx = 0.0
    var sy = 0.0
    var i = points.size - 1
    while (i > 0) {
        val d0 = cum[i - 1]
        val d1 = cum[i]
        if (d1 <= from) break // 창보다 앞선 세그먼트 — 누적이라 더 볼 것이 없다
        val weight = d1 - maxOf(d0, from)
        if (weight > 0) {
            val theta = bearingDegrees(
                points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng,
            ) * PI / 180
            sx += weight * cos(theta)
            sy += weight * sin(theta)
        }
        i -= 1
    }
    if (!(sqrt(sx * sx + sy * sy) >= 1e-9)) { // NaN도 축퇴(Swift `guard … >= 1e-9`)
        return FinalApproachGeometry(offset, null, BearingUnavailable.degenerateGeometry)
    }
    val heading = (atan2(sy, sx) * 180 / PI + 360) % 360
    val toDest = bearingDegrees(end.lat, end.lng, dest.lat, dest.lng)
    val rel = (toDest - heading + 540) % 360 - 180
    return FinalApproachGeometry(offset, rel, null)
}

// ── 도착 추정(잊힌 세션 정리) — 공유 fixture `presumed-arrival-scenarios.json` ──

/** 진행 관측 앵커 이탈 하한(m). 직전 fix 비교 금지 — 저속 연속 보행이 제자리로 오판된다. */
const val progressEpsilonMeters = 10.0

/**
 * 도착 추정 임계 프로파일(수단별, 웹 `PresumedArrivalThresholds` 미러). 값은 전부 잠정 —
 * 실보행·실주행 재판정. `presumedArrivalStep`의 필수 인자라 수단을 생략할 수 없다.
 */
data class PresumedArrivalThresholds(
    /** usable fix 두절이 이만큼 지속되면 실내(지하) 진입으로 간주. */
    val noFixSeconds: Double,
    /** usable fix는 오는데 무진행이 이만큼 지속되면 고정 좌표로 간주. */
    val stationarySeconds: Double,
    /** 마지막 확인 거리 캡(m). 이 밖은 이탈이지 도착이 아니다. */
    val maxDistanceMeters: Double,
) {
    companion object {
        /** 도보: 건물 진입 뒤 wifi 측위가 드문드문 이어지는 180초, 오프셋 상한 89m + GPS 여유 150m. */
        val walk = PresumedArrivalThresholds(noFixSeconds = 180.0, stationarySeconds = 300.0, maxDistanceMeters = 150.0)

        /** 자동차: 지하 주차장 진입은 fix가 끊기는 순간 운전이 끝나므로 두절 120초. 도보와 같은 값도 별 프로파일에. */
        val car = PresumedArrivalThresholds(noFixSeconds = 120.0, stationarySeconds = 300.0, maxDistanceMeters = 150.0)
    }
}

enum class PresumedArrivalReason { noFix, stationary;
    val rawValue: String get() = name
}

private fun finiteNonNegative(x: Double): Boolean = x.isFinite() && x >= 0

/**
 * 도착 추정 판정. 판정 순서(국면 → 거리 캡 → noFix → stationary)까지 계약이다 — 국면 게이트가
 * 경로 중간 자동 종료 금지의 1선 방어다. `inFinalApproach` = 도착 창 안인가.
 */
fun presumedArrivalStep(
    inFinalApproach: Boolean,
    secondsSinceUsableFix: Double,
    secondsSinceProgress: Double,
    lastKnownDistanceToDestMeters: Double?,
    thresholds: PresumedArrivalThresholds,
): PresumedArrivalReason? {
    if (!inFinalApproach) return null
    if (!finiteNonNegative(secondsSinceUsableFix) || !finiteNonNegative(secondsSinceProgress)) return null
    val dist = lastKnownDistanceToDestMeters ?: return null
    if (!finiteNonNegative(dist) || dist > thresholds.maxDistanceMeters) return null
    if (secondsSinceUsableFix >= thresholds.noFixSeconds) return PresumedArrivalReason.noFix
    if (secondsSinceProgress >= thresholds.stationarySeconds) return PresumedArrivalReason.stationary
    return null
}

/** `advanceProgressAnchor` 결과(Swift 튜플 `(anchor, progressed)` 대응). */
data class ProgressAnchorStep(val anchor: RoutePoint, val progressed: Boolean)

/**
 * 진행 관측 앵커 전진. **직전 fix가 아니라 앵커 기준 누적 변위**다 — 직전 비교는 1m/s 연속
 * 보행을 5분 300m 걷고도 제자리로 오판한다.
 */
fun advanceProgressAnchor(
    anchor: RoutePoint?,
    fix: RoutePoint,
    epsilonMeters: Double = progressEpsilonMeters,
): ProgressAnchorStep {
    if (anchor == null) return ProgressAnchorStep(fix, false)
    val moved = haversineMeters(anchor.lat, anchor.lng, fix.lat, fix.lng)
    if (moved >= epsilonMeters) return ProgressAnchorStep(fix, true)
    return ProgressAnchorStep(anchor, false)
}

// ── 간략 창 자격 — 공유 fixture `brief-arrival-window-cases.json` ──

/**
 * 간략 창 정확도 상한(m). `carArrivalMaxAccuracyMeters`(GUIDE `CarArrival`)와 같은 뜻의 같은 값 —
 * 그 동일은 `CarArrivalTest`가 단언한다.
 */
const val briefArrivalWindowMaxAccuracyMeters = 30.0

data class BriefArrivalWindowStep(val active: Boolean, val entered: Boolean, val exited: Boolean)

/**
 * 복합 술어(래치 ∧ 정확도 ≤ 30)의 이전·이후 값으로 진입·이탈을 정한다. 자격 없는 fix는 "무시"가
 * 아니라 "창 밖"이다. ≤0·NaN 정확도는 자격 없음.
 */
fun briefArrivalWindowStep(active: Boolean, nearby: Boolean, accuracy: Double): BriefArrivalWindowStep {
    val qualifies = nearby && accuracy > 0 && accuracy <= briefArrivalWindowMaxAccuracyMeters
    return BriefArrivalWindowStep(active = qualifies, entered = qualifies && !active, exited = !qualifies && active)
}

// ── 이탈 중 도착 창의 두 번째 입구(A70 spec 2026-10-19 §4.1) — 공유 fixture `off-route-arrival-cases.json` ──

/** 자격이 이만큼 이어져야 연다(초). 최종 접근은 단방향 래치라 단발 fix로 들어가면 안 된다(설계 리뷰 high ②). 웹 `OFF_ROUTE_ARRIVAL_HOLD_S` 미러. */
const val offRouteArrivalHoldSeconds = 5.0

/**
 * 간략 창 기준을 직선거리로 읽은 자격: 정확도 `(0, 30]` ∧ 목적지 직선거리 ≤ `max(20, 정확도)`(비콘 도착 존 진입 임계).
 * [briefArrivalWindowStep]과 같은 두 문턱이고 그 함수는 바뀌지 않는다. 웹 `offRouteArrivalQualifies` 미러.
 */
fun offRouteArrivalQualifies(distance: Double, accuracy: Double): Boolean {
    if (!distance.isFinite() || distance < 0) return false
    if (!(accuracy > 0) || accuracy > briefArrivalWindowMaxAccuracyMeters) return false
    return distance <= maxOf(BeaconConstants.arrivalBase, accuracy)
}

/**
 * 도보 최종 접근 도착 판정(A70 안전 검토 M1, 웹 `walkFinalApproachArrived` ↔ Kit 미러): 정확도 `(0, uncertainAccuracyMeters]` ∧
 * 목적지 직선거리 ≤ [finalApproachArriveMeters]. `isUsableFix`엔 상한이 없어 멀티패스 fix 하나로 도착이 났다 — 도착 선언만 조인다.
 * 공유 판정표 `final-approach-arrival-cases.json`. 자동차는 `carArrivalStep`이 정본이다.
 */
fun walkFinalApproachArrived(distance: Double, accuracy: Double): Boolean =
    accuracy > 0 && accuracy <= uncertainAccuracyMeters && distance <= finalApproachArriveMeters

// ── 최종 접근의 신호 횡단보도(E95 ⑤) — 웹 `final-approach.ts` ↔ Kit `FinalApproach.swift` 미러 ──────
// 공유 판정표 `approach-crossing-cases.json`. 앱 배선(조회·낭독)은 이 판정 밖이다.

/** 경로 끝 → 목적지 선분에서 이 거리(m, 같음 포함) 안의 신호 증거만 센다. */
const val approachCrossingCorridorMeters = 15.0

/** 보행 인프라 조회 상한(초). 웹·iOS와 같은 값이다. */
const val approachCrossingTimeoutSeconds = 3.0

/** `Signal` = 신호 증거 있음, `None` = 두 원천이 정상인데 증거 없음, `Unknown` = 그 밖. 말하는 것은 `Signal`뿐이다. */
enum class ApproachCrossingVerdict(val raw: String) { Signal("signal"), None("none"), Unknown("unknown") }

/** 음향신호기 지점. 좌표가 없는 지점은 "없음"을 말할 수 없게 한다. */
data class ApproachCrossingSite(val lat: Double?, val lng: Double?)

/** OSM feature 중 이 판정이 읽는 부분. */
data class ApproachCrossingFeature(val lat: Double?, val lng: Double?, val crossing: Boolean, val crossingSignal: String)

/**
 * `/api/walk/nearby?coords=1` 응답의 `walk` 중 이 판정이 읽는 부분. `null`은 원천이 ok가 아님(미제공·오류)이다.
 * 기존 `WalkInfrastructure` 모델은 좌표를 담지 않아 별도 입력 모양을 둔다.
 */
data class ApproachCrossingInfra(
    val audioSites: List<ApproachCrossingSite>?,
    val osmFeatures: List<ApproachCrossingFeature>?,
    val osmTruncated: Boolean,
)

/** 조회점: 경로 끝과 목적지의 중점. */
fun approachCrossingQueryPoint(end: RoutePoint, dest: RoutePoint): RoutePoint =
    RoutePoint((end.lat + dest.lat) / 2, (end.lng + dest.lng) / 2)

/** 점 → 선분(경로 끝 → 목적지) 거리(m). 경로 끝을 원점으로 한 국소 평면이고 상수까지 웹·Kit과 같다. */
fun approachCrossingDistance(p: RoutePoint, end: RoutePoint, dest: RoutePoint): Double {
    val kx = 111320.0 * cos(Math.toRadians(end.lat))
    val ky = 110540.0
    val px = (p.lng - end.lng) * kx
    val py = (p.lat - end.lat) * ky
    val bx = (dest.lng - end.lng) * kx
    val by = (dest.lat - end.lat) * ky
    val len2 = bx * bx + by * by
    val t = if (len2 > 0) maxOf(0.0, minOf(1.0, (px * bx + py * by) / len2)) else 0.0
    return kotlin.math.hypot(px - t * bx, py - t * by)
}

/** 신호 증거 판정. 증거 하나가 원천 오류를 이긴다. */
fun approachCrossingVerdict(walk: ApproachCrossingInfra, end: RoutePoint, dest: RoutePoint): ApproachCrossingVerdict {
    fun near(lat: Double, lng: Double) = approachCrossingDistance(RoutePoint(lat, lng), end, dest) <= approachCrossingCorridorMeters
    var audioComplete = false
    walk.audioSites?.let { sites ->
        audioComplete = true
        for (s in sites) {
            if (s.lat == null || s.lng == null) { audioComplete = false; continue }
            if (near(s.lat, s.lng)) return ApproachCrossingVerdict.Signal
        }
    }
    walk.osmFeatures?.let { features ->
        for (f in features) {
            if (f.crossing && f.crossingSignal == "yes" && f.lat != null && f.lng != null && near(f.lat, f.lng)) {
                return ApproachCrossingVerdict.Signal
            }
        }
    }
    // 좌표 없는 횡단이 있으면 「없음」이라 말할 수 없다(Kit과 같은 보수 규칙).
    val osmComplete = walk.osmFeatures?.none { it.crossing && (it.lat == null || it.lng == null) } == true && !walk.osmTruncated
    return if (audioComplete && osmComplete) ApproachCrossingVerdict.None else ApproachCrossingVerdict.Unknown
}

/** 최종 접근용 조회(Kit `WalkInfraService.approachCrossingInfra`): 좌표를 싣는 `coords=1` 옵트인, 상한 [approachCrossingTimeoutSeconds]. */
suspend fun WalkInfraService.approachCrossingInfra(lat: Double, lng: Double): WalkInfrastructure =
    client.get<WalkInfraEnvelope>(
        "/api/walk/nearby",
        coordQuery(lat, lng) + QueryItem("coords", "1"),
        timeoutMs = (approachCrossingTimeoutSeconds * 1000).toLong(),
    ).walk

/**
 * 응답 모델 → 판정 입력. 원천이 ok가 아니면 null(Kit 판정이 `.ok` 케이스만 읽는 것과 같다). OSM 절단 표식은 ok일 때만 의미가 있다.
 */
fun WalkInfrastructure.toApproachCrossingInfra(): ApproachCrossingInfra = ApproachCrossingInfra(
    audioSites = (audioSignals as? WalkSourceStatus.Ok)?.data?.sites?.map { ApproachCrossingSite(it.lat, it.lng) },
    osmFeatures = (osm as? WalkSourceStatus.Ok)?.data?.features?.map { ApproachCrossingFeature(it.lat, it.lng, it.crossing, it.crossingSignal) },
    osmTruncated = (osm as? WalkSourceStatus.Ok)?.data?.truncated ?: false,
)
