package space.dodoplanet.gildongmu.chat

import kotlinx.coroutines.test.runTest
import space.dodoplanet.gildongmu.directions.CardOriginFix
import space.dodoplanet.gildongmu.directions.DirectionsPrefill
import space.dodoplanet.gildongmu.directions.DirectionsPrefillRole
import space.dodoplanet.gildongmu.guide.JourneyPlan
import space.dodoplanet.gildongmu.kit.Fixtures
import space.dodoplanet.gildongmu.kit.KitJson
import space.dodoplanet.gildongmu.kit.NearbyCoord
import space.dodoplanet.gildongmu.kit.JourneyCardPolicy
import space.dodoplanet.gildongmu.kit.models.JourneyChatPayload
import space.dodoplanet.gildongmu.location.LocationException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue

/** 채팅 여정 카드 「안내 시작」·「길찾기에서 열기」의 갈래(B29, iOS `JourneyChatCardView.start`·`openInDirections`). 재료는 Kit 공유 fixture. */
class ChatJourneyCardTest {
    private val payload: JourneyChatPayload = KitJson.decodeFromString(JourneyChatPayload.serializer(), Fixtures.kit("chat-journey-render.json"))
    private val origin = NearbyCoord(payload.origin.lat, payload.origin.lng)
    private val notice = "위치가 바뀌어 경로를 다시 찾습니다."

    private class Env(
        var occupied: Boolean = false,
        var fix: CardOriginFix,
        var now: Double,
    ) : JourneyCardEnv {
        val events = ArrayList<String>()
        val started = ArrayList<JourneyPlan>()
        val opened = ArrayList<DirectionsPrefill>()
        override fun refuseIfOccupied(): Boolean { events += "refuse?"; return occupied }
        override suspend fun deviceFix(): CardOriginFix { events += "fix"; return fix }
        override fun nowMs() = now
        override fun notePhone(payload: JourneyChatPayload) { events += "phone" }
        override fun begin(plan: JourneyPlan, payload: JourneyChatPayload) { events += "begin"; started += plan }
        override fun openDirections(prefill: DirectionsPrefill) { events += "open"; opened += prefill }
    }

    private fun env(fix: CardOriginFix = CardOriginFix.Fix(origin), ageMs: Double = 1_000.0) = Env(fix = fix, now = payload.queriedAt + ageMs)

    @Test fun `신선하고 수동 위치가 아니면 카드의 첫 변형과 첫 출구로 바로 시작하고 길찾기는 열지 않는다`() = runTest {
        val e = env()
        startJourneyFromCard(payload, e, notice)
        assertEquals(listOf("refuse?", "fix", "begin"), e.events)
        val plan = e.started.single()
        val v = payload.result.variants.first()
        assertSame(v, plan.variant)
        assertEquals(v.egress?.options?.first(), plan.egress)
        assertNull(plan.aboard)
        assertEquals("잠실역", plan.destLabel)
        assertEquals(payload.dest.lat, plan.dest.lat)
    }

    @Test fun `안내 중이면 측위도 재조회도 하지 않는다(iOS S3)`() = runTest {
        val e = env().also { it.occupied = true }
        startJourneyFromCard(payload, e, notice)
        assertEquals(listOf("refuse?"), e.events)
    }

    @Test fun `낡음·이동·측위 실패는 시작하지 않고 그 기기 위치로 길찾기에서 다시 조회한다`() = runTest {
        val moved = CardOriginFix.Fix(NearbyCoord(origin.lat + 0.01, origin.lng))
        val failed = CardOriginFix.Failed(LocationException.Kind.Unavailable)
        for ((e, fix) in listOf(
            env(ageMs = JourneyCardPolicy.maxAgeMs + 1) to CardOriginFix.Fix(origin),
            env(fix = moved) to moved,
            env(fix = failed) to failed,
        )) {
            startJourneyFromCard(payload, e, notice)
            assertEquals(listOf("refuse?", "fix", "phone", "open"), e.events)
            val prefill = e.opened.single()
            assertEquals(DirectionsPrefillRole.to, prefill.role)
            assertEquals("잠실역", prefill.label)
            val j = prefill.journey!!
            assertNull(j.result, "다시 조회 — 카드의 결과를 넘기지 않는다")
            assertEquals(fix, j.realOrigin)
            assertEquals(notice, j.requeryNotice)
            assertEquals(payload.board, j.board)
            assertEquals(payload.alight, j.alight)
        }
    }

    @Test fun `수동 위치에서 조회한 카드는 신선해도 그 결과로 시작하지 않는다(E70-b2 ⑤)`() = runTest {
        val manual = payload.copy(manualOrigin = true)
        val e = env()
        startJourneyFromCard(manual, e, notice)
        assertEquals(listOf("refuse?", "fix", "phone", "open"), e.events)
        assertTrue(e.opened.single().journey!!.manualOrigin)
    }

    @Test fun `길찾기에서 열기는 카드의 결과를 재조회 없이 넘긴다`() {
        val e = env()
        openJourneyInDirections(payload, e)
        assertEquals(listOf("phone", "open"), e.events)
        val j = e.opened.single().journey!!
        assertSame(payload.result, j.result)
        assertNull(j.realOrigin)
        assertNull(j.requeryNotice)
    }
}
