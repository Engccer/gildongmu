package space.dodoplanet.gildongmu.kit

import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** 최종 접근 신호 횡단보도 조회(E95 ⑤, Kit `WalkInfraService.approachCrossingInfra` 미러): `coords=1` 옵트인, 3초 상한, 판정 입력 변환. */
class ApproachCrossingInfraTest {
    private class TimeoutRecorder(private val body: String) : HttpTransport {
        val seen = mutableListOf<Pair<String, Long?>>()
        override suspend fun get(url: String, timeoutMs: Long?): HttpResponse {
            seen += url to timeoutMs
            return HttpResponse(200, body)
        }
    }

    // 공공장소 좌표(서울시청 앞). 신호기·OSM 횡단보도 한 점씩.
    private val okBody = """{"walk":{"audioSignals":{"status":"ok","data":{"deviceCount":1,"sites":[{"distanceMeters":10,"bearing":"n","deviceCount":1,"lat":37.5663,"lng":126.9779}],"baseDate":"2026-05-28"}},"osm":{"status":"ok","data":{"features":[{"osmId":"n1","crossing":true,"crossingSignal":"yes","tactilePaving":false,"distanceMeters":12,"bearing":"s","lat":37.5662,"lng":126.9780}],"totalCount":1,"listedCount":1,"truncated":true,"crossingTotal":1,"tactileTotal":0}}}}"""

    @Test fun queriesWithCoordsOptInAndThreeSecondCap() = runTest {
        val t = TimeoutRecorder(okBody)
        val walk = WalkInfraService(APIClient("https://example.test", t)).approachCrossingInfra(37.5663, 126.9779)
        val (url, timeout) = t.seen.single()
        assertEquals("/api/walk/nearby", pathOf(url))
        assertEquals("lat=37.5663&lng=126.9779&coords=1", queryOf(url))
        assertEquals(3000L, timeout)
        val infra = walk.toApproachCrossingInfra()
        assertEquals(listOf(ApproachCrossingSite(37.5663, 126.9779)), infra.audioSites)
        assertEquals(listOf(ApproachCrossingFeature(37.5662, 126.9780, crossing = true, crossingSignal = "yes")), infra.osmFeatures)
        assertEquals(true, infra.osmTruncated)
    }

    @Test fun nonOkSourceBecomesNullAndMissingCoordsStayNull() = runTest {
        val body = """{"walk":{"audioSignals":{"status":"ok","data":{"deviceCount":1,"sites":[{"distanceMeters":183,"bearing":"nw","deviceCount":1}],"baseDate":"2026-05-28"}},"osm":{"status":"error"}}}"""
        val infra = WalkInfraService(APIClient("https://example.test", TimeoutRecorder(body))).approachCrossingInfra(37.5, 127.0).toApproachCrossingInfra()
        assertEquals(listOf(ApproachCrossingSite(null, null)), infra.audioSites)
        assertNull(infra.osmFeatures)
        assertEquals(false, infra.osmTruncated)
    }
}
