package space.dodoplanet.gildongmu.kit

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.Serializable

/** `/api/address/english` 한 요청의 상한(웹 `english-address-limits.ts` 미러). */
private const val maxCount = 10
private const val maxLength = 100

@Serializable
private data class EnglishAddressesResponse(val englishAddresses: List<String?>)

/** 한국어 주소(1~10개) → 영문 주소. 보낸 순서 그대로이고 영문이 없거나 실패한 줄은 null이다. */
suspend fun fetchEnglishAddresses(client: APIClient, of: List<String>): List<String?> =
    client.get("/api/address/english", of.map { "address" to it }, EnglishAddressesResponse.serializer()).englishAddresses

/**
 * 목록에 보이는 줄의 영문 주소(Kit `EnglishAddresses.swift` 미러, 무장애 관광지·아이 놀 곳). 비-ko 화면만 묻고, 한 결과 안에서 이미 물은 주소는 실패했더라도 다시
 * 묻지 않는다. 통지하지 않는다.
 *
 * `load`는 화면이 아니라 뷰모델의 코루틴에서 부른다. 상세로 넘어가며 취소되면 물은 것으로 남은 채 답을 잃는다. 모든 호출은 메인 스레드다.
 */
class EnglishAddressBook(private val lookup: suspend (List<String>) -> List<String?>) {
    constructor(client: APIClient) : this({ fetchEnglishAddresses(client, it) })

    private val _received = MutableStateFlow<Map<String, String>>(emptyMap())

    /** 한국어 주소 → 영문 주소. 없는 줄은 화면이 한국어 주소를 그대로 보인다(Swift `english(for:)` 자리 — 화면이 구독한다). */
    val received: StateFlow<Map<String, String>> = _received
    private val asked = mutableSetOf<String>()

    /** 결과 번호. 늦게 온 옛 답을 가른다. */
    private var generation = 0

    /** 새 목록이 설 때(`NearbyLoadCore.willCommit`) 부른다. */
    fun reset() {
        generation += 1
        _received.value = emptyMap()
        asked.clear()
    }

    /** `visible`은 지금 보이는 줄의 주소 전부다. 아직 묻지 않은 것만 묻는다. */
    suspend fun load(visible: List<String>, lang: String) {
        if (lang == "ko") return
        val current = generation
        val fresh = visible.filter { it.trimSwiftWhitespaces().isNotEmpty() && it.codePointCount(0, it.length) <= maxLength && asked.add(it) }
        for (batch in fresh.chunked(maxCount)) {
            val english = optional { lookup(batch) } ?: emptyList()
            if (generation != current) return
            _received.value += batch.zip(english).mapNotNull { (korean, value) -> value?.let { korean to it } }
        }
    }
}
