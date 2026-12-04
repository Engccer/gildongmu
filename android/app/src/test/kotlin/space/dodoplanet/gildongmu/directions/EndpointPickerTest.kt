package space.dodoplanet.gildongmu.directions

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import space.dodoplanet.gildongmu.kit.APIClient
import space.dodoplanet.gildongmu.kit.DirectionsEndpoint
import space.dodoplanet.gildongmu.kit.HttpResponse
import space.dodoplanet.gildongmu.kit.HttpTransport
import space.dodoplanet.gildongmu.kit.InMemoryKeyValueStore
import space.dodoplanet.gildongmu.kit.NearbyCoord
import space.dodoplanet.gildongmu.kit.RecentEndpoint
import space.dodoplanet.gildongmu.kit.RecentEndpointScope
import space.dodoplanet.gildongmu.kit.RecentSearchStore
import space.dodoplanet.gildongmu.kit.SearchService
import space.dodoplanet.gildongmu.kit.pathOf
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** spec §13-3·판정 32 — 추출된 끝점 검색 모델: ranking 가중·타깃별 selectCurrent·close가 잡을 취소하고 착지를 발급하지 않음·postNotice·manualLocation 스코프. */
@OptIn(ExperimentalCoroutinesApi::class)
class EndpointPickerTest {
    private val dispatcher = StandardTestDispatcher()
    private val selected = ArrayList<Pair<DirectionsEndpoint, DirectionsFieldTarget>>()
    private val noted = ArrayList<space.dodoplanet.gildongmu.kit.models.Place>()

    private class Transport(val places: String, val addresses: String = """{"addresses":[],"query":"q"}""") : HttpTransport {
        val urls = ArrayList<String>()
        override suspend fun get(url: String, timeoutMs: Long?): HttpResponse {
            urls += url
            return when (pathOf(url)) {
                "/api/places" -> HttpResponse(200, places)
                "/api/address/search" -> HttpResponse(200, addresses)
                else -> HttpResponse(404, "")
            }
        }
    }
    private val onePlace = """{"places":[{"id":"k1","name":"강동역","category":"교통","address":"서울","roadAddress":"","lat":37.53,"lng":127.13}],"provider":"kakao-local","query":"강동"}"""

    private fun picker(scope: TestScope, transport: Transport = Transport(onePlace), ranking: suspend () -> NearbyCoord? = { NearbyCoord(37.5, 127.1) }, dictating: () -> Boolean = { false }): EndpointPicker {
        val client = APIClient("https://example.test", transport)
        return EndpointPicker(SearchService(client), RecentSearchStore(InMemoryKeyValueStore()), CatalogStrings("ko"), dispatcher, scope, { "ko" }, ranking, closesOnSelect = true, noteDestinationPhone = noted::add, dictating = dictating) { e, t -> selected += e to t }
    }

    @Test fun `open은 스코프별 최근 목록을 io에서 싣고 manualLocation은 도착지 스코프`() = runTest(dispatcher) {
        val store = RecentSearchStore(InMemoryKeyValueStore())
        store.recordEndpoint(RecentEndpoint("집", 37.5, 127.1), RecentEndpointScope.to)
        val p = EndpointPicker(SearchService(APIClient("https://example.test", Transport(onePlace))), store, CatalogStrings("ko"), dispatcher, this, { "ko" }, { null }, closesOnSelect = true, noteDestinationPhone = {}) { _, _ -> }
        p.open(DirectionsFieldTarget.manualLocation); testScheduler.advanceUntilIdle()
        assertEquals(listOf("집"), p.state.value!!.recentEndpoints.map { it.label })
        assertEquals(RecentEndpointScope.to, DirectionsFieldTarget.manualLocation.recentScope)
    }

    @Test fun `submitCandidates는 ranking 좌표를 실어 검색하고 세대·통지를 올린다`() = runTest(dispatcher) {
        val t = Transport(onePlace); val p = picker(this, t)
        p.open(DirectionsFieldTarget.to); p.state.value!!.queryState.setTextAndPlaceCursorAtEnd("강동"); p.submitCandidates()
        assertTrue(p.state.value!!.isSearching); testScheduler.advanceUntilIdle()
        val s = p.state.value!!
        assertEquals(1, s.places.size); assertEquals(1, s.candidateRevision); assertFalse(s.isSearching); assertEquals("검색 결과 1건을 찾았습니다.", s.notice.text)
        assertTrue(t.urls.first { pathOf(it) == "/api/places" }.contains("lat=37.5"))
    }

    @Test fun `placesOnly면 주소 후보를 버려 후보 수 통지가 장소 줄 수와 같다(잘못 내림 복구 역 검색)`() = runTest(dispatcher) {
        val oneAddr = """{"addresses":[{"roadAddr":"서울 강동구 천호대로 1","roadAddrPart1":"서울 강동구 천호대로 1","jibunAddr":"길동 1","engAddr":"1 Cheonho-daero, Gangdong-gu, Seoul","zipNo":"05300","bdNm":""}],"query":"q"}"""
        for ((placesOnly, expect) in listOf(false to 2, true to 1)) {
            val p = picker(this, Transport(onePlace, oneAddr)).also { it.placesOnly = placesOnly }
            p.open(DirectionsFieldTarget.from); p.state.value!!.queryState.setTextAndPlaceCursorAtEnd("강동"); p.submitCandidates()
            testScheduler.advanceUntilIdle()
            assertEquals(expect, p.state.value!!.places.size + p.state.value!!.addresses.size, "placesOnly=$placesOnly")
            assertEquals("검색 결과 ${expect}건을 찾았습니다.", p.state.value!!.notice.text)
        }
    }

    @Test fun `selectCurrent는 from·manualLocation에서만 onSelect(Current), to·via는 무시`() = runTest(dispatcher) {
        val p = picker(this)
        for ((target, expect) in listOf(DirectionsFieldTarget.to to 0, DirectionsFieldTarget.via to 0, DirectionsFieldTarget.from to 1, DirectionsFieldTarget.manualLocation to 2)) {
            p.open(target); p.selectCurrent()
            assertEquals(expect, selected.size, target.name)
        }
        assertEquals(DirectionsEndpoint.Current to DirectionsFieldTarget.manualLocation, selected.last())
        assertNull(p.state.value) // 확정 뒤 닫힌다
    }

    @Test fun `수동 위치가 켜져 있으면 출발지 시트의 현재 위치 버튼은 되돌리기 라벨 상태, 도착지·꺼짐은 종전`() = runTest(dispatcher) {
        val p = picker(this)
        p.open(DirectionsFieldTarget.from); assertFalse(p.state.value!!.revertsManualLocation) // manualActive 미설정
        p.manualActive = { true }
        p.open(DirectionsFieldTarget.from); assertTrue(p.state.value!!.revertsManualLocation)
        p.open(DirectionsFieldTarget.to); assertFalse(p.state.value!!.revertsManualLocation)
        p.manualActive = { false }
        p.open(DirectionsFieldTarget.from); assertFalse(p.state.value!!.revertsManualLocation)
    }

    @Test fun `close는 진행 중 검색을 취소하고 타깃을 돌려주며 착지를 발급하지 않는다(발급은 호스트)`() = runTest(dispatcher) {
        val p = picker(this)
        p.open(DirectionsFieldTarget.from); p.state.value!!.queryState.setTextAndPlaceCursorAtEnd("강동"); p.submitCandidates()
        assertEquals(DirectionsFieldTarget.from, p.close())
        testScheduler.advanceUntilIdle()
        assertNull(p.state.value); assertTrue(selected.isEmpty()); assertNull(p.close())
    }

    @Test fun `closesOnSelect=false면 확정 뒤에도 열려 있고(지정 화면) 진행 중 검색은 취소된다`() = runTest(dispatcher) {
        val p = EndpointPicker(SearchService(APIClient("https://example.test", Transport(onePlace))), RecentSearchStore(InMemoryKeyValueStore()), CatalogStrings("ko"), dispatcher, this, { "ko" }, { null }, closesOnSelect = false, noteDestinationPhone = {}) { e, t -> selected += e to t }
        p.open(DirectionsFieldTarget.manualLocation); p.state.value!!.queryState.setTextAndPlaceCursorAtEnd("강동"); p.submitCandidates()
        p.selectCurrent(); testScheduler.advanceUntilIdle()
        assertEquals(1, selected.size); assertEquals(DirectionsFieldTarget.manualLocation, p.state.value!!.target)
        assertTrue(p.state.value!!.places.isEmpty()) // 확정이 취소한 검색은 상태를 바꾸지 않는다
        p.postNotice("현재 위치 확인 중"); assertEquals("현재 위치 확인 중", p.state.value!!.notice.text)
    }

    @Test fun `postNotice는 단일 창구의 seq를 올린다`() = runTest(dispatcher) {
        val p = picker(this); p.open(DirectionsFieldTarget.manualLocation)
        p.postNotice("현재 위치 확인 중"); assertEquals(1, p.state.value!!.notice.seq); assertEquals("현재 위치 확인 중", p.state.value!!.notice.text)
        p.postNotice("현재 위치 확인 중"); assertEquals(2, p.state.value!!.notice.seq)
    }

    @Test fun `selectPlace는 목적지 전화번호부에 적는 자리를 부른다(E90)`() = runTest(dispatcher) {
        val p = picker(this)
        p.open(DirectionsFieldTarget.to)
        val place = space.dodoplanet.gildongmu.kit.models.Place(id = "k1", name = "강동역", category = "", address = "", roadAddress = "", lat = 37.53, lng = 127.13, phone = "02-1")
        p.selectPlace(place)
        assertEquals(listOf(place), noted)
    }

    @Test fun `selectPlace는 nameRoman을 싣고 닫는다`() = runTest(dispatcher) {
        val p = picker(this); p.open(DirectionsFieldTarget.from)
        p.selectPlace(space.dodoplanet.gildongmu.kit.models.Place(id = "k1", name = "강동역", nameRoman = "Gangdong", category = "", address = "", roadAddress = "", lat = 37.53, lng = 127.13))
        val (e, t) = selected.single(); assertEquals(DirectionsFieldTarget.from, t)
        assertEquals(DirectionsEndpoint.Place("강동역", 37.53, 127.13, "Gangdong"), e); assertNull(p.state.value)
    }

    @Test fun `받아쓰기 전사는 다듬어 입력에 넣고 원문을 통지한 뒤 후보를 검색한다(B22 ②)`() = runTest(dispatcher) {
        val t = Transport(onePlace); val p = picker(this, t)
        p.open(DirectionsFieldTarget.from)
        p.submitVoice("강동역.")
        assertEquals("강동역", p.state.value!!.queryState.text.toString())
        assertEquals("강동역", p.state.value!!.notice.text) // 전사 원문 통지(헌장 §6) — 후보 수 통지는 도착 뒤
        assertTrue(p.state.value!!.isSearching)
        testScheduler.advanceUntilIdle()
        assertEquals("검색 결과 1건을 찾았습니다.", p.state.value!!.notice.text)
        assertTrue(t.urls.any { pathOf(it) == "/api/places" && it.contains("%EA%B0%95%EB%8F%99%EC%97%AD") && !it.contains("%EC%97%AD.") })
    }

    @Test fun `고정 최근 장소 순서 바꾸기는 그 칸의 스코프에 저장하고 새 자리를 통지한다(B23)`() = runTest(dispatcher) {
        val store = RecentSearchStore(InMemoryKeyValueStore())
        for (i in 1..3) { val e = RecentEndpoint("P$i", 37.0 + i, 127.0); store.recordEndpoint(e, RecentEndpointScope.from); store.setEndpointPinned(e, RecentEndpointScope.from, true) }
        val p = EndpointPicker(SearchService(APIClient("https://example.test", Transport(onePlace))), store, CatalogStrings("ko"), dispatcher, this, { "ko" }, { null }, closesOnSelect = true, noteDestinationPhone = {}) { _, _ -> }
        p.open(DirectionsFieldTarget.from); testScheduler.advanceUntilIdle()
        val before = p.state.value!!.recentEndpoints
        p.moveRecentEndpoint(before.last(), space.dodoplanet.gildongmu.kit.ReorderMove.toTop)
        val after = p.state.value!!.recentEndpoints
        assertEquals(before.last().id, after.first().id)
        assertEquals(after, store.endpoints(RecentEndpointScope.from))
        assertTrue(store.endpoints(RecentEndpointScope.to).isEmpty()) // 다른 칸은 그대로
        assertEquals("1번째로 옮겼습니다", p.state.value!!.notice.text)
    }

    // ── A78: 받아쓰기 중에 도착한 후보는 줄만 바꾸고 통지·첫 후보 착지 세대를 쥔다(spec 2026-12-05-and-dictation-hold-design.md §2)
    @Test fun `A78 받아쓰기 중 도착한 후보는 끝날 때 한 번 통지하고 착지 세대를 올린다`() = runTest(dispatcher) {
        var dictating = true
        val p = picker(this, dictating = { dictating })
        p.open(DirectionsFieldTarget.to); testScheduler.advanceUntilIdle()
        p.state.value!!.queryState.setTextAndPlaceCursorAtEnd("강동")
        p.submitCandidates(); testScheduler.advanceUntilIdle()
        var s = p.state.value!!
        assertEquals(1, s.places.size); assertFalse(s.isSearching)
        assertEquals(0, s.candidateRevision); assertEquals(0, s.notice.seq)
        dictating = false
        p.releaseHeldDelivery()
        s = p.state.value!!
        assertEquals(1, s.candidateRevision); assertEquals("검색 결과 1건을 찾았습니다.", s.notice.text)
        p.releaseHeldDelivery()
        assertEquals(1, p.state.value!!.candidateRevision)
    }

    @Test fun `A78 받아쓴 말의 새 후보 검색과 닫기는 쥔 후보를 버린다`() = runTest(dispatcher) {
        var dictating = true
        val p = picker(this, dictating = { dictating })
        p.open(DirectionsFieldTarget.to); testScheduler.advanceUntilIdle()
        p.state.value!!.queryState.setTextAndPlaceCursorAtEnd("강동")
        p.submitCandidates(); testScheduler.advanceUntilIdle()
        dictating = false
        p.submitVoice("강동역.")
        p.releaseHeldDelivery()
        assertEquals(0, p.state.value!!.candidateRevision) // 옛 후보의 통지·착지는 버려졌다
        testScheduler.advanceUntilIdle()
        assertEquals(1, p.state.value!!.candidateRevision) // 새 후보 하나뿐
        dictating = true
        p.submitCandidates(); testScheduler.advanceUntilIdle()
        p.close()
        p.open(DirectionsFieldTarget.to)
        dictating = false
        p.releaseHeldDelivery()
        assertEquals(0, p.state.value!!.candidateRevision)
    }

    @Test fun `A78 받아쓰기 안내는 쥔 후보와 한 문장으로 나간다`() = runTest(dispatcher) {
        var dictating = true
        val p = picker(this, dictating = { dictating })
        p.open(DirectionsFieldTarget.to); testScheduler.advanceUntilIdle()
        p.state.value!!.queryState.setTextAndPlaceCursorAtEnd("강동")
        p.submitCandidates(); testScheduler.advanceUntilIdle()
        dictating = false
        p.postDictationNotice("받아쓰기를 시작하지 못했습니다.")
        assertEquals("받아쓰기를 시작하지 못했습니다. 검색 결과 1건을 찾았습니다.", p.state.value!!.notice.text)
        p.releaseHeldDelivery()
        assertEquals(0, p.state.value!!.candidateRevision)
    }
}
