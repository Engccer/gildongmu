package space.dodoplanet.gildongmu.kit

import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import space.dodoplanet.gildongmu.kit.models.CarRouteGuide
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** 자동차 구간 줄(E94) — 웹 `car-step-line.test.ts`·Kit `CarStepLineTests`와 같은 fixture. */
class CarStepLineTest {
    @Serializable
    private data class Case(val note: String, val text: String, val distanceMeters: Int, val english: Boolean, val expected: String, val withDistance: String? = null)

    @Test fun matchesSharedFixture() {
        val cases = Json.decodeFromString(ListSerializer(Case.serializer()), Fixtures.kit("car-step-line.json"))
        assertTrue(cases.size >= 7)
        for (c in cases) assertEquals(c.expected, carStepLine(c.text, c.distanceMeters, c.english, c.withDistance), c.note)
    }

    @Test fun decodesSentenceWithDistance() {
        val json = """{"name":"","guidance":"좌회전","distanceMeters":10,"durationSeconds":1,"guidanceWithDistance":"좌회전 후 10m 이동"}"""
        assertEquals("좌회전 후 10m 이동", Json.decodeFromString(CarRouteGuide.serializer(), json).guidanceWithDistance)
    }
}
