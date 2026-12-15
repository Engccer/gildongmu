package space.dodoplanet.gildongmu.kit

import kotlinx.coroutines.test.runTest
import space.dodoplanet.gildongmu.kit.models.BusArrival
import space.dodoplanet.gildongmu.kit.models.CultureEvent
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * 내 주변 조회 쿼리 계약 — Kit `NearbyServiceQueryTests`(limit 옵트인) + `RouteServiceQueryTests.stationAndNearbyLangEnRequestsLangParam`의
 * NearbyService 부분 미러. "더 보기" 재료는 limit=50을 옵트인 명시 요청해야 하고, 비대상 메서드는 오염되지 않아야 한다.
 */
class NearbyServiceTest {
    private fun service(body: String): Pair<NearbyService, StubTransport> {
        val transport = StubTransport { HttpResponse(200, body) }
        return NearbyService(APIClient("https://example.test", transport)) to transport
    }

    @Test fun kidsPlacesRequestsFetchLimit() = runTest {
        val (svc, t) = service("""{"kids":[]}""")
        svc.kidsPlaces(37.5, 127.0)
        assertTrue(t.lastQuery().has("limit", "50"))
    }

    @Test fun surroundingsRequestsFetchLimit() = runTest {
        val (svc, t) = service("""{"places":[]}""")
        svc.surroundings(37.5, 127.0)
        assertTrue(t.lastQuery().has("limit", "50"))
    }

    /** kids·around 동형(Swift 주석 계약 — Kit 테스트 없음). */
    @Test fun cultureEventsRequestsFetchLimit() = runTest {
        val (svc, t) = service("""{"events":[],"total":0}""")
        svc.cultureEvents(37.5, 127.0, lang = "ko")
        assertTrue(t.lastQuery().has("limit", "50"))
        assertEquals("/api/events/nearby", pathOf(t.seenUrls.last()))
    }

    /** E94: 버스·행사도 비-ko만 `lang`을 싣는다. */
    @Test fun busAndEventsSendLangOnlyForNonKorean() = runTest {
        val (bus, bt) = service("""{"stops":[]}""")
        bus.busStops(37.5, 127.0, lang = "en"); assertTrue(bt.lastQuery().has("lang", "en"))
        bus.busStops(37.5, 127.0, lang = "ko"); assertFalse(bt.lastQuery().hasName("lang"))
        val (ev, et) = service("""{"events":[],"total":0}""")
        ev.cultureEvents(37.5, 127.0, lang = "en"); assertTrue(et.lastQuery().has("lang", "en")); assertTrue(et.lastQuery().has("limit", "50"))
        ev.cultureEvents(37.5, 127.0, lang = "ko"); assertFalse(et.lastQuery().hasName("lang"))
    }

    /** E94: 영문 필드는 있으면 값, 없으면 null(디코딩 호환). */
    @Test fun englishFieldsDecodeOptionally() {
        val bus = """{"routeId":"1","routeNo":"272","routeType":"간선버스","routeTypeEn":"Trunk bus","arrivalSeconds":60,"prevStationCount":1,"lowFloor":true,"source":"seoul"}"""
        assertEquals("Trunk bus", KitJson.decodeFromString(BusArrival.serializer(), bus).routeTypeEn)
        assertNull(KitJson.decodeFromString(BusArrival.serializer(), bus.replace("\"routeTypeEn\":\"Trunk bus\",", "")).routeTypeEn)
        assertNull(KitJson.decodeFromString(BusArrival.serializer(), bus).arrivalMessageEn)
        // E94 넷째 웨이브 2: 도착 문장 영문.
        val msg = KitJson.decodeFromString(BusArrival.serializer(), bus.replace("\"source\"", "\"arrivalMessage\":\"곧 도착\",\"arrivalMessageEn\":\"Arriving soon\",\"source\""))
        assertEquals("곧 도착", msg.arrivalMessage); assertEquals("Arriving soon", msg.arrivalMessageEn)
        val ev = """{"id":"e","title":"t","category":"전시/미술","categoryEn":"Exhibition","place":"p","district":"강남구","districtEn":"Gangnam-gu","dateText":"d","timeText":"t","isFree":true,"target":"x","lat":37.5,"lng":127.0,"distanceMeters":10}"""
        val e = KitJson.decodeFromString(CultureEvent.serializer(), ev)
        assertEquals("Exhibition", e.categoryEn); assertEquals("Gangnam-gu", e.districtEn)
        val e2 = KitJson.decodeFromString(CultureEvent.serializer(), ev.replace("\"categoryEn\":\"Exhibition\",", "").replace("\"districtEn\":\"Gangnam-gu\",", ""))
        assertNull(e2.categoryEn); assertNull(e2.districtEn)
    }

    /** 대조: clinics는 limit 확장 대상이 아니다 — 오염 방지 단언. */
    @Test fun clinicsDoesNotRequestFetchLimit() = runTest {
        val (svc, t) = service("""{"clinics":[]}""")
        svc.clinics(37.5, 127.0)
        assertFalse(t.lastQuery().hasName("limit"))
    }

    /** E27: 비-ko만 `lang`을 싣는다. */
    @Test fun subwayArrivalsSendsLangOnlyForNonKorean() = runTest {
        val (svc, t) = service("""{"stations":[]}""")
        svc.subwayArrivals(37.5, 127.0, lang = "en")
        assertTrue(t.lastQuery().has("lang", "en"))
        val result = svc.subwayArrivals(37.5, 127.0, lang = "ko")
        assertFalse(t.lastQuery().hasName("lang"))
        assertTrue(result.stations.isEmpty()); assertNull(result.nearest)
    }

    /** cityCode는 source=="tago"일 때만 쿼리에 포함(웹 BusRouteStops.tsx 미러, Kit 테스트 없음). */
    @Test fun busRouteStopsSendsCityCodeOnlyForTago() = runTest {
        val (svc, t) = service("""{"stops":[]}""")
        svc.busRouteStops(source = "tago", cityCode = "25", routeId = "DJB30300004")
        assertEquals(listOf("source" to "tago", "routeId" to "DJB30300004", "cityCode" to "25"), t.lastQuery())
        svc.busRouteStops(source = "seoul", cityCode = "25", routeId = "100100118")
        assertFalse(t.lastQuery().hasName("cityCode"))
    }

    /** data:null은 조회 실패가 아니라 구성 결함 신호(null 반환, throw 아님). */
    @Test fun overviewAndSceneDataNullReturnsNull() = runTest {
        val (svc, _) = service("""{"data":null}""")
        assertNull(svc.nearbyOverview(37.5, 127.0, "ko"))
        assertNull(svc.surroundingsScene(37.5, 127.0))
    }

    /** E65: 둘러보기의 상세 진입 재료(`places=1`)는 옵트인이다. */
    @Test fun nearbyOverviewRequestsDetailPlaces() = runTest {
        val (svc, t) = service("""{"data":null}""")
        svc.nearbyOverview(37.5, 127.0, "ko")
        assertTrue(t.lastQuery().has("places", "1"))
        assertTrue(t.lastQuery().has("bars", "1"))
        assertTrue(t.lastQuery().none { it.first == "lang" })
        svc.nearbyOverview(37.5, 127.0, "en")
        assertTrue(t.lastQuery().has("lang", "en"))
    }

    /** E65: 역 제목 로터의 재료(`coords=1`)는 옵트인이다 — lang은 비-ko만. */
    @Test fun subwayArrivalsRequestsStationCoords() = runTest {
        val (svc, t) = service("""{"stations":[]}""")
        svc.subwayArrivals(37.5, 127.0, lang = "ko")
        assertTrue(t.lastQuery().has("coords", "1"))
        assertFalse(t.lastQuery().hasName("lang"))
    }
}
