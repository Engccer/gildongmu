package space.dodoplanet.gildongmu.kit

import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.Json
import space.dodoplanet.gildongmu.kit.models.ChatRenderPayload
import space.dodoplanet.gildongmu.kit.models.ChatRequestBody
import space.dodoplanet.gildongmu.kit.models.ChatStreamEvent
import space.dodoplanet.gildongmu.kit.models.JourneyChatPayload
import space.dodoplanet.gildongmu.kit.models.JourneyMissingSide
import space.dodoplanet.gildongmu.kit.models.JourneyVariantKind
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Kit `JourneyChatDecodeTests`·`ChatRequestCapabilitiesTests` 대응(E70-b). 공유 Kit fixture
 * `chat-journey-render.json`은 서버 `journey-tool.ts` render 모양에 실호출 여정 응답(홍대입구 승차 → 잠실 하차)을 담은 것이다.
 */
class JourneyChatDecodeTest {
    private fun render(name: String = "chat-journey-render") = Json.parseToJsonElement(Fixtures.kit("$name.json")).jsonObject

    private fun doneLine(vararg renders: JsonObject): String =
        """{"type":"done","text":"답","renders":[${renders.joinToString(",")}],"sources":[]}"""

    private fun decode(line: String) = KitJson.decodeFromString(ChatStreamEvent.serializer(), line)

    private fun journey(obj: JsonObject): JourneyChatPayload {
        val done = assertIs<ChatStreamEvent.Done>(decode(doneLine(obj)))
        return assertIs<ChatRenderPayload.Journey>(done.renders.first()).payload
    }

    @Test fun journeyRenderDecodes() {
        val p = journey(render())
        assertEquals(JourneyVariantKind.designated, p.result.variants.first().kind)
        assertEquals(RoutePoint(37.5563, 126.9236), p.origin)
        assertEquals(1_800_000_000_000.0, p.queriedAt)
        assertFalse(p.manualOrigin)
        assertEquals("홍대입구역", p.board?.label)
        assertNull(p.board?.line)
        assertEquals("잠실역", p.alight?.label)
        assertNull(p.alight?.line)
        assertEquals("잠실역", p.destLabel)
        assertNull(p.destRoman)
    }

    @Test fun stopMissingManualOriginVariantDecodes() {
        val p = journey(render("chat-journey-render-stop-missing"))
        assertEquals(JourneyStationKind.busStop, p.board?.kind)
        assertNull(p.alight)
        assertEquals(JourneyMissingSide.board, p.result.designatedMissing?.side)
        assertTrue(p.manualOrigin)
        assertEquals("Jamsil Station", p.destRoman)
    }

    @Test fun explicitNullBoardAndAlightDecodeAsNull() {
        val obj = JsonObject(render() + mapOf(
            "board" to JsonNull, "alight" to JsonNull,
            "destRoman" to JsonPrimitive("Jamsil"), "manualOrigin" to JsonPrimitive(true),
        ))
        val p = journey(obj)
        assertNull(p.board)
        assertNull(p.alight)
        assertEquals("Jamsil", p.destRoman)
        assertTrue(p.manualOrigin)
    }

    @Test fun absentOptionalKeysDecodeAsNull() {
        val p = journey(JsonObject(render() - "board" - "alight" - "destRoman" - "destPhone"))
        assertNull(p.board)
        assertNull(p.alight)
        assertNull(p.destRoman)
        assertNull(p.destPhone)
    }

    @Test fun brokenJourneyRenderFoldsToUnsupportedWithoutLosingOtherRenders() {
        val broken = JsonObject(render() - "queriedAt")
        val web = Json.parseToJsonElement("""{"type":"web-results","results":[{"title":"t","url":"https://a.b","snippet":"s"}]}""").jsonObject
        val done = assertIs<ChatStreamEvent.Done>(decode(doneLine(broken, web)))
        assertEquals("답", done.text)
        assertEquals(2, done.renders.size)
        assertIs<ChatRenderPayload.Unsupported>(done.renders[0])
        assertIs<ChatRenderPayload.WebResults>(done.renders[1])
    }

    @Test fun routeStartStaysUnsupported() {
        val line = """{"type":"done","text":"답","renders":[{"type":"route-start"}],"sources":[]}"""
        assertIs<ChatRenderPayload.Unsupported>(assertIs<ChatStreamEvent.Done>(decode(line)).renders.single())
    }

    @Test fun routeOpenStaysUnsupported() {
        val line = """{"type":"done","text":"답","renders":[{"type":"route-open"}],"sources":[]}"""
        assertIs<ChatRenderPayload.Unsupported>(assertIs<ChatStreamEvent.Done>(decode(line)).renders.single())
    }

    @Test fun requestBodyOmitsCapabilitiesWhenNull() {
        val body = ChatRequestBody(listOf(ChatRequestBody.Turn("user", "안녕")), userLocation = null, locale = "ko", placeContext = null)
        assertEquals("""{"messages":[{"role":"user","text":"안녕"}],"locale":"ko"}""", ChatService.encodeBody(body))
    }

    @Test fun requestBodyCarriesCapabilitiesAndManualFlag() {
        val body = ChatRequestBody(
            listOf(ChatRequestBody.Turn("user", "안녕")), userLocation = ChatRequestBody.Coordinate(37.5, 127.0), locale = "ko",
            placeContext = null, capabilities = listOf("journey"), userLocationManual = false,
        )
        assertEquals(
            """{"messages":[{"role":"user","text":"안녕"}],"userLocation":{"lat":37.5,"lng":127.0},"locale":"ko","capabilities":["journey"],"userLocationManual":false}""",
            ChatService.encodeBody(body),
        )
    }
}
