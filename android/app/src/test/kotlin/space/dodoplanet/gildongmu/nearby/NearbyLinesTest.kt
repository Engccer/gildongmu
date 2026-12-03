package space.dodoplanet.gildongmu.nearby

import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import space.dodoplanet.gildongmu.kit.models.BikeStation
import space.dodoplanet.gildongmu.kit.models.BusArrival
import space.dodoplanet.gildongmu.kit.models.BusStop
import space.dodoplanet.gildongmu.kit.Fixtures
import space.dodoplanet.gildongmu.kit.KitJson
import space.dodoplanet.gildongmu.kit.ManualLocation
import space.dodoplanet.gildongmu.kit.NearbyCoord
import space.dodoplanet.gildongmu.R
import space.dodoplanet.gildongmu.kit.models.SubwayArrival
import space.dodoplanet.gildongmu.kit.SubwayArrivalSegment
import space.dodoplanet.gildongmu.kit.models.SurroundingPlace
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class NearbyLinesTest {
    @Test fun `usedManualCoordinate는 정확 비교이고 aroundHereResId는 payload에 굳힌 usedManual × 장소 4분기`() {
        val coord = NearbyCoord(37.5, 127.1)
        val same = ManualLocation(1, "길동역", null, 37.5, 127.1, null, 1.0)
        assertEquals(true, usedManualCoordinate(coord, same))
        assertEquals(false, usedManualCoordinate(coord, null))
        assertEquals(false, usedManualCoordinate(coord, same.copy(lat = 37.5000001)))
        val manual = AroundPayload(37.5, 127.1, null, false, null, true, usedManual = true)
        val gps = AroundPayload(37.5, 127.1, null, false, null, true)
        assertEquals(R.string.android_nearby_aroundHereManual, aroundHereResId(manual, hasPlace = true))
        assertEquals(R.string.android_nearby_aroundHereManualNoPlace, aroundHereResId(manual, hasPlace = false))
        assertEquals(R.string.android_nearby_aroundHere, aroundHereResId(gps, hasPlace = true))
        assertEquals(R.string.android_nearby_aroundHereNoPlace, aroundHereResId(gps, hasPlace = false))
    }

    private val segmentText: (SubwayArrivalSegment) -> String = { "${it.key}(${it.args.joinToString("|")})" }

    @Test fun `역 헤딩은 역명·노선이 둘 다 영문일 때만 영어`() {
        assertEquals(LineText("강남, 2호선", "강남, 2호선"), subwayStationLine(false, "ko", "강남", "Gangnam", listOf("2호선"), listOf("Line 2")))
        assertEquals(LineText("Gangnam (강남), Line 2", "Gangnam, Line 2"), subwayStationLine(true, "en", "강남", "Gangnam", listOf("2호선"), listOf("Line 2")))
        assertEquals(LineText("강남, 2호선", "강남, 2호선"), subwayStationLine(true, "en", "강남", "Gangnam", listOf("2호선"), null)) // 노선 영문 결측 → 둘 다 ko
    }

    @Test fun `도착 문장 조각 키 13개가 전부 리소스에 매핑된다(공유 fixture 전수)`() {
        val cases = KitJson.parseToJsonElement(Fixtures.shared("subway-arrival-prose-cases.json")).jsonObject["cases"]!!.jsonArray
        val keys = LinkedHashSet<String>()
        for (c in cases) {
            val k = c.jsonObject["keys"]?.jsonObject ?: continue
            k["joined"]?.jsonArray?.forEach { keys += it.jsonPrimitive.content }
            k["tail"]?.let { if (it.toString() != "null") keys += it.jsonPrimitive.content }
        }
        assertEquals(13, keys.size, keys.toString())
        for (key in keys) assertNotNull(subwayArrivalSegmentResId(key), "미매핑 키 $key")
        assertNull(subwayArrivalSegmentResId("future"))
    }

    @Test fun `도착 한 줄 — 문장형은 우리 문장, 못 알아본 문장은 원문 + 현재역 꼬리`() {
        val prose = SubwayArrival(line = "5호선", direction = "상행", trainLineNm = "방화행 - 강동방면", destination = "방화", message = "길동 도착", currentLocation = "길동", arrivalSeconds = 60, express = false)
        assertEquals("5호선, 방화행 - 강동방면, arrived(길동)", subwayArrivalLine(prose, false, false, segmentText, "급행") { "현재 $it" })
        val raw = SubwayArrival(line = "5호선", direction = "상행", trainLineNm = "방화행", destination = "방화", message = "알 수 없는 문장", currentLocation = "고덕", arrivalSeconds = 0, express = true)
        assertEquals("5호선, 급행, 방화행, 알 수 없는 문장, 현재 고덕", subwayArrivalLine(raw, false, false, segmentText, "급행") { "현재 $it" })
        // en: 편성 조각 영문이 하나라도 없으면 줄 전체 ko — 그것도 문장형이 아니라 **원문 경로**(iOS 동형: 문장 틀은 앱 언어 하나뿐이라
        // "이 줄만 한국어 문장"을 만들 수단이 없다)
        assertEquals("5호선, 방화행 - 강동방면, 길동 도착", subwayArrivalLine(prose.copy(lineEn = "Line 5"), true, false, segmentText, "express") { "now at $it" })
        val en = prose.copy(lineEn = "Line 5", directionEn = "Up", trainLineNmEn = "to Banghwa", currentLocationEn = "Gildong")
        assertEquals("Line 5 Up, to Banghwa, arrived(Gildong)", subwayArrivalLine(en, true, false, segmentText, "express") { "now at $it" })
    }

    @Test fun `도착 한 줄 — 보조 읽기(E94)는 es·ja 화면만, en·ko 화면은 종전 원문 경로`() {
        val loose = SubwayArrival(
            line = "8호선", direction = "상행", trainLineNm = "모란행 - 암사방면", destination = "모란",
            message = "광나루(장신대) 전역출발", currentLocation = "천호(풍납토성)", arrivalSeconds = 0, express = false,
            lineEn = "Line 8", directionEn = "Up", trainLineNmEn = "to Moran",
            messageEn = "Departed previous station", currentLocationEn = "Cheonho (Pungnaptoseong)",
        )
        // es·ja 화면(데이터는 영어, looseProse 참): 문장형 — 현재역 꼬리는 영문 역명
        val es = subwayArrivalLine(loose, true, true, segmentText, "express") { "now at $it" }
        assertEquals("Line 8 Up, to Moran, departedStopsBack(1) nowAt(Cheonho (Pungnaptoseong))", es)
        // en 화면(looseProse 거짓): 서버 영문 원문 경로 — 종전 출력
        assertEquals("Line 8 Up, to Moran, Departed previous station, now at Cheonho (Pungnaptoseong)", subwayArrivalLine(loose, true, false, segmentText, "express") { "now at $it" })
        // ko 화면: 원문 경로 — 종전 출력
        assertEquals("8호선, 모란행 - 암사방면, 광나루(장신대) 전역출발, 현재 천호(풍납토성)", subwayArrivalLine(loose, false, false, segmentText, "급행") { "현재 $it" })
    }

    @Test fun `버스 도착 줄은 완성 문장이 있으면 그대로, 없으면 슬롯 조합`() {
        val seoul = BusArrival(routeId = "1", routeNo = "130", routeType = "간선버스", arrivalSeconds = 0, prevStationCount = 0, lowFloor = true, arrivalMessage = "4분후[1번째 전]", source = "seoul")
        assertEquals("130번, 간선버스, 저상, 4분후[1번째 전]", busArrivalLine(false, seoul, { "${it}번" }, "저상", { "${it}정류장 전" }, { "약 ${it}분 후" }))
        val tago = seoul.copy(arrivalMessage = null, prevStationCount = 3, arrivalSeconds = 200, lowFloor = false)
        assertEquals("130번, 간선버스, 3정류장 전, 약 3분 후", busArrivalLine(false, tago, { "${it}번" }, "저상", { "${it}정류장 전" }, { "약 ${it}분 후" }))
        assertEquals("130번, 간선버스, 0정류장 전, 약 1분 후", busArrivalLine(false, tago.copy(prevStationCount = 0, arrivalSeconds = 10), { "${it}번" }, "저상", { "${it}정류장 전" }, { "약 ${it}분 후" }))
        // E94 넷째 웨이브 2: 영어 응답의 도착 문장 영문을 쓰고, 없으면(모양 밖) 원문. 한국어 줄은 남은 영어 응답을 쓰지 않는다.
        val en = seoul.copy(routeTypeEn = "Trunk bus", arrivalMessageEn = "In 4 min, 1 stop away")
        assertEquals("Bus 130, Trunk bus, low-floor, In 4 min, 1 stop away", busArrivalLine(true, en, { "Bus $it" }, "low-floor", { "$it" }, { "$it" }))
        assertEquals("Bus 130, Trunk bus, low-floor, 4분후[1번째 전]", busArrivalLine(true, en.copy(arrivalMessageEn = null), { "Bus $it" }, "low-floor", { "$it" }, { "$it" }))
        assertEquals("130번, 간선버스, 저상, 4분후[1번째 전]", busArrivalLine(false, en, { "${it}번" }, "저상", { "${it}정류장 전" }, { "약 ${it}분 후" }))
    }

    @Test fun `정류소 헤딩·대여소 줄은 비-ko에서 시각 병기, 낭독은 로마자만`() {
        val stop = BusStop(nodeId = "1", cityCode = "seoul", name = "강동역", nameRoman = "Gangdong Station", stopNo = "25224", lat = 0.0, lng = 0.0, distanceMeters = 155, source = "seoul", arrivalStatus = "ok", arrivals = emptyList())
        assertEquals(LineText("강동역, 25224, 155m", "강동역, 25224, 155m"), busStopHeading(stop, "ko"))
        assertEquals(LineText("Gangdong Station (강동역), 25224, 155m", "Gangdong Station, 25224, 155m"), busStopHeading(stop, "en"))
        val bike = BikeStation(stationId = "ST-1", name = "길동 마루빌딩", nameRoman = "Gildong Marubuilding", lat = 0.0, lng = 0.0, distanceMeters = 293, racksTotal = 10, bikesAvailable = 3)
        assertEquals("Gildong Marubuilding, 293m, 대여 가능 3대, 거치대 10대", bikeLine(bike, "en", { "대여 가능 ${it}대" }, { "거치대 ${it}대" }).spoken)
    }

    @Test fun `방위·제목·둘러보기 보조 줄`() {
        assertEquals("북동쪽", bearingLabel("ne", { mapOf("ne" to "북동")[it] }, { "${it}쪽" }))
        assertNull(bearingLabel("up", { "x" }, { "${it}쪽" }))
        assertEquals("지하철 도착", nearbyTitle("지하철 도착", null, "ko"))
        assertEquals("Subway arrivals, Gangnam Station", nearbyTitle("Subway arrivals", PlaceAnchor(0.0, 0.0, "강남역", "Gangnam Station"), "en"))
        val place = SurroundingPlace(id = "kakao-1", name = "CU 강동풍차점", category = "convenience", categoryRaw = "가정,생활 > 편의점 > CU", distanceMeters = 10, bearing = "ne", lat = 0.0, lng = 0.0)
        assertEquals("CU, 북동쪽, 약 10m", aroundSecondary(place, "ko", { mapOf("ne" to "북동")[it] }, { "${it}쪽" }, { "약 $it" }))
    }
}
