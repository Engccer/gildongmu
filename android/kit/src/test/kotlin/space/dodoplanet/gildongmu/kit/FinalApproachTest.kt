package space.dodoplanet.gildongmu.kit

import kotlinx.serialization.Serializable
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * 웹 정본과 같은 공유 fixture 셋(`final-approach-scenarios.json`·`presumed-arrival-scenarios.json`·
 * `brief-arrival-window-cases.json`)을 읽어 같은 경계표를 단언한다(Kit `FinalApproachTests` 미러).
 */
class FinalApproachTest {
    private val mPerDegLat = 111_320.0
    private val mPerDegLng = 111_320.0 * cos(37.5 * PI / 180)
    private fun toPoint(v: List<Double>) = RoutePoint(37.5 + v[0] / mPerDegLat, 127.1 + v[1] / mPerDegLng)

    @Serializable
    private data class FixtureFile(val scenarios: List<Scenario>) {
        @Serializable
        data class Scenario(val name: String, val segments: List<List<Double>>, val dest: List<Double>, val expect: Expect)
        @Serializable
        data class Expect(val offsetMeters: Double? = null, val relativeBearing: Double? = null, val bearingUnavailable: String? = null, val direction: String? = null)
    }

    @Test fun `공유 fixture 동조`() {
        val scenarios = Fixtures.sharedJson("final-approach-scenarios.json", FixtureFile.serializer()).scenarios
        assertTrue(scenarios.isNotEmpty())
        for (s in scenarios) {
            val route = checkNotNull(buildGuideRoute(listOf(GuideStepGeometry("고정", s.segments.map(::toPoint))))) { "${s.name} 경로 조립" }
            val out = checkNotNull(computeFinalApproach(route, toPoint(s.dest))) { "${s.name} 기하" }
            s.expect.offsetMeters?.let { assertTrue(abs(out.offsetMeters - it) < 1.0, "${s.name} 오프셋") }
            s.expect.relativeBearing?.let { want ->
                val got = assertNotNull(out.relativeBearing, "${s.name} 상대각 존재")
                assertTrue(abs(got - want) < 1.0, "${s.name} 상대각")
            }
            s.expect.bearingUnavailable?.let {
                assertEquals(it, out.bearingUnavailable?.rawValue, "${s.name} 부재 사유")
                assertNull(out.relativeBearing, "${s.name} 상대각은 비어야 한다")
            }
            s.expect.direction?.let {
                val got = assertNotNull(out.relativeBearing, "${s.name} 상대각 존재")
                assertEquals(it, relativeDirection(got).rawValue, "${s.name} 방향")
            }
        }
    }

    @Test fun `4분할 경계 소유권 — 부등호까지 웹과 같다`() {
        val table = listOf(
            0.0 to RelativeDirection.ahead, 45.0 to RelativeDirection.ahead, 45.1 to RelativeDirection.right,
            -45.0 to RelativeDirection.ahead, -45.1 to RelativeDirection.left,
            135.0 to RelativeDirection.right, 135.1 to RelativeDirection.behind,
            -135.0 to RelativeDirection.left, -135.1 to RelativeDirection.behind,
            180.0 to RelativeDirection.behind, -180.0 to RelativeDirection.behind,
        )
        for ((theta, want) in table) assertEquals(want, relativeDirection(theta), "${theta}도")
    }

    @Serializable
    private data class PresumedFixtureFile(val stepScenarios: List<StepScenario>, val anchorScenarios: List<AnchorScenario>) {
        @Serializable
        data class StepScenario(val name: String, val profile: String, val input: Input, val expect: String? = null)
        @Serializable
        data class Input(val inFinalApproach: Boolean, val secondsSinceUsableFix: Double, val secondsSinceProgress: Double, val lastKnownDistanceToDestMeters: Double? = null)
        @Serializable
        data class AnchorScenario(val name: String, val epsilonMeters: Double, val steps: List<List<Double>>, val expectProgressedAt: List<Int>)
    }

    private fun thresholds(profile: String) = when (profile) {
        "walk" -> PresumedArrivalThresholds.walk
        "car" -> PresumedArrivalThresholds.car
        else -> error("미지 프로파일 $profile")
    }

    @Test fun `도착 추정 판정 공유 fixture 동조`() {
        val file = Fixtures.sharedJson("presumed-arrival-scenarios.json", PresumedFixtureFile.serializer())
        assertTrue(file.stepScenarios.isNotEmpty())
        for (s in file.stepScenarios) {
            val got = presumedArrivalStep(
                s.input.inFinalApproach, s.input.secondsSinceUsableFix, s.input.secondsSinceProgress,
                s.input.lastKnownDistanceToDestMeters, thresholds(s.profile),
            )
            assertEquals(s.expect, got?.rawValue, s.name)
        }
    }

    @Test fun `프로파일 car는 두절이 더 짧고 나머지는 같다`() {
        assertTrue(PresumedArrivalThresholds.car.noFixSeconds < PresumedArrivalThresholds.walk.noFixSeconds)
        assertEquals(PresumedArrivalThresholds.walk.stationarySeconds, PresumedArrivalThresholds.car.stationarySeconds)
        assertEquals(PresumedArrivalThresholds.walk.maxDistanceMeters, PresumedArrivalThresholds.car.maxDistanceMeters)
    }

    @Test fun `진행 앵커 공유 fixture 동조`() {
        val file = Fixtures.sharedJson("presumed-arrival-scenarios.json", PresumedFixtureFile.serializer())
        for (s in file.anchorScenarios) {
            var anchor: RoutePoint? = null
            val progressedAt = ArrayList<Int>()
            for ((i, step) in s.steps.withIndex()) {
                val out = advanceProgressAnchor(anchor, toPoint(step), s.epsilonMeters)
                anchor = out.anchor
                if (out.progressed) progressedAt.add(i)
            }
            assertEquals(s.expectProgressedAt, progressedAt, s.name)
        }
    }

    @Test fun `도착 추정 무효 입력은 null`() {
        val walk = PresumedArrivalThresholds.walk
        assertNull(presumedArrivalStep(true, -1.0, 0.0, 20.0, walk))
        assertNull(presumedArrivalStep(true, Double.NaN, 0.0, 20.0, walk))
        assertNull(presumedArrivalStep(true, 200.0, Double.POSITIVE_INFINITY, 20.0, walk))
        assertNull(presumedArrivalStep(true, 200.0, 0.0, -5.0, walk))
    }

    @Serializable
    private data class BriefWindowFixtureFile(val cases: List<Case>) {
        @Serializable
        data class Case(val name: String, val input: Input, val expect: Expect)
        @Serializable
        data class Input(val active: Boolean, val nearby: Boolean, val accuracy: Double)
        @Serializable
        data class Expect(val active: Boolean, val entered: Boolean, val exited: Boolean)
    }

    @Test fun `간략 창 자격 공유 fixture 동조`() {
        val cases = Fixtures.sharedJson("brief-arrival-window-cases.json", BriefWindowFixtureFile.serializer()).cases
        assertTrue(cases.isNotEmpty())
        for (c in cases) {
            assertEquals(
                BriefArrivalWindowStep(c.expect.active, c.expect.entered, c.expect.exited),
                briefArrivalWindowStep(c.input.active, c.input.nearby, c.input.accuracy), c.name,
            )
        }
    }

    @Test fun `NaN 정확도는 자격 없음`() {
        assertEquals(BriefArrivalWindowStep(false, false, true), briefArrivalWindowStep(true, true, Double.NaN))
    }

    // A70 spec 2026-10-19 §4.1 — 이탈 중 도착 창 입구 자격. 판정표는 웹·Kit과 공유한다.
    @Serializable
    private data class OffRouteArrivalFile(val cases: List<Case>) {
        @Serializable
        data class Case(val name: String, val distance: Double, val accuracy: Double, val qualifies: Boolean)
    }

    @Test fun `이탈 중 도착 창 입구 자격 공유 fixture 동조`() {
        val cases = Fixtures.sharedJson("off-route-arrival-cases.json", OffRouteArrivalFile.serializer()).cases
        assertTrue(cases.isNotEmpty())
        for (c in cases) assertEquals(c.qualifies, offRouteArrivalQualifies(c.distance, c.accuracy), c.name)
    }

    @Test fun `이탈 중 도착 창 상수 - 정확도 상한은 간략 창과 같고 유지 시간은 5초다`() {
        assertEquals(30.0, briefArrivalWindowMaxAccuracyMeters)
        assertEquals(5.0, offRouteArrivalHoldSeconds)
        assertTrue(!offRouteArrivalQualifies(Double.NaN, 10.0))
    }

    // A70 안전 검토 M1 — 도보 최종 접근 도착의 정확도 상한. 판정표는 웹·Kit과 공유한다.
    @Serializable
    private data class FinalApproachArrivalFile(val cases: List<Case>) {
        @Serializable
        data class Case(val name: String, val distance: Double, val accuracy: Double, val arrived: Boolean)
    }

    @Test fun `도보 최종 접근 도착 공유 fixture 동조`() {
        val cases = Fixtures.sharedJson("final-approach-arrival-cases.json", FinalApproachArrivalFile.serializer()).cases
        assertTrue(cases.isNotEmpty())
        for (c in cases) assertEquals(c.arrived, walkFinalApproachArrived(c.distance, c.accuracy), c.name)
        assertEquals(50.0, uncertainAccuracyMeters)
    }

    // E95 ⑤ — 최종 접근 신호 횡단보도 판정표. 웹·Kit과 공유한다.
    @Serializable
    private data class CrossingFile(val corridorMeters: Double, val timeoutSeconds: Double, val cases: List<Case>) {
        @Serializable
        data class Pt(val lat: Double, val lng: Double)
        @Serializable
        data class Site(val lat: Double? = null, val lng: Double? = null)
        @Serializable
        data class Feature(val lat: Double? = null, val lng: Double? = null, val crossing: Boolean, val crossingSignal: String)
        @Serializable
        data class Audio(val status: String, val data: AudioData? = null)
        @Serializable
        data class AudioData(val sites: List<Site>)
        @Serializable
        data class Osm(val status: String, val data: OsmData? = null)
        @Serializable
        data class OsmData(val truncated: Boolean, val features: List<Feature>)
        @Serializable
        data class Walk(val audioSignals: Audio, val osm: Osm)
        @Serializable
        data class Case(val name: String, val end: Pt, val dest: Pt, val walk: Walk, val verdict: String)
    }

    @Test fun `신호 횡단보도 판정 공유 fixture 동조`() {
        val file = Fixtures.sharedJson("approach-crossing-cases.json", CrossingFile.serializer())
        assertEquals(file.corridorMeters, approachCrossingCorridorMeters)
        assertEquals(file.timeoutSeconds, approachCrossingTimeoutSeconds)
        assertTrue(file.cases.isNotEmpty())
        for (c in file.cases) {
            val audio = c.walk.audioSignals.takeIf { it.status == "ok" }?.data?.sites?.map { ApproachCrossingSite(it.lat, it.lng) }
            val osm = c.walk.osm.takeIf { it.status == "ok" }?.data
            val infra = ApproachCrossingInfra(
                audio,
                osm?.features?.map { ApproachCrossingFeature(it.lat, it.lng, it.crossing, it.crossingSignal) },
                osm?.truncated ?: false,
            )
            val got = approachCrossingVerdict(infra, RoutePoint(c.end.lat, c.end.lng), RoutePoint(c.dest.lat, c.dest.lng))
            assertEquals(c.verdict, got.raw, c.name)
        }
    }

    @Test fun `신호 횡단보도 조회점은 경로 끝과 목적지의 중점이다`() {
        val q = approachCrossingQueryPoint(RoutePoint(37.5, 127.0), RoutePoint(37.502, 127.004))
        assertEquals(37.501, q.lat, 1e-9)
        assertEquals(127.002, q.lng, 1e-9)
    }
}
