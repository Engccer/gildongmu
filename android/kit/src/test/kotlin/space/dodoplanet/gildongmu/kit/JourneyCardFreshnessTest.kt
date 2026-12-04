package space.dodoplanet.gildongmu.kit

import kotlin.test.Test
import kotlin.test.assertEquals

/** Kit `JourneyCardFreshnessTests`·웹 `journey-card-freshness.test.ts`와 같은 경계. */
class JourneyCardFreshnessTest {
    private val origin = RoutePoint(37.55, 126.95)
    private val queriedAt = 1_800_000_000_000.0

    /** 북쪽으로 m미터 옮긴 좌표(위도 1도 = 111,195m, 웹 테스트와 같은 환산). */
    private fun north(m: Double) = RoutePoint(origin.lat + m / 111_195, origin.lng)

    @Test fun freshWhenJustQueriedAtSamePlace() {
        assertEquals(JourneyCardFreshness.fresh, journeyCardFreshness(origin, queriedAt, origin, queriedAt + 1000))
    }

    @Test fun ageLimitIsInclusive() {
        val limit = JourneyCardPolicy.maxAgeMs
        assertEquals(JourneyCardFreshness.fresh, journeyCardFreshness(origin, queriedAt, origin, queriedAt + limit))
        assertEquals(JourneyCardFreshness.expired, journeyCardFreshness(origin, queriedAt, origin, queriedAt + limit + 1))
    }

    @Test fun driftInsideLimitIsFreshBeyondIsMoved() {
        val limit = JourneyCardPolicy.maxDriftMeters
        assertEquals(JourneyCardFreshness.fresh, journeyCardFreshness(origin, queriedAt, north(limit - 5), queriedAt))
        assertEquals(JourneyCardFreshness.moved, journeyCardFreshness(origin, queriedAt, north(limit + 5), queriedAt))
    }

    @Test fun noFixIsNotFreshEvenIfJustQueried() {
        assertEquals(JourneyCardFreshness.noFix, journeyCardFreshness(origin, queriedAt, null, queriedAt))
    }

    @Test fun brokenTimeAndCoordinateDoNotLeakAsFresh() {
        assertEquals(JourneyCardFreshness.expired, journeyCardFreshness(origin, Double.NaN, origin, queriedAt))
        assertEquals(
            JourneyCardFreshness.moved,
            journeyCardFreshness(origin, queriedAt, RoutePoint(Double.NaN, origin.lng), queriedAt),
        )
    }

    @Test fun valuesMatchWebAndIos() {
        assertEquals(600_000.0, JourneyCardPolicy.maxAgeMs)
        assertEquals(100.0, JourneyCardPolicy.maxDriftMeters)
    }
}
