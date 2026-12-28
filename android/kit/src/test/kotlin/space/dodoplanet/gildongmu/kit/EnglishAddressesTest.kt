package space.dodoplanet.gildongmu.kit

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** 부른 묶음을 적고, 답을 테스트가 정한 때에 돌려주는 가짜 조회. */
private class Lookup {
    val asked = mutableListOf<List<String>>()
    private val waiting = mutableListOf<CompletableDeferred<List<String?>>>()

    suspend fun call(batch: List<String>): List<String?> {
        asked.add(batch)
        return CompletableDeferred<List<String?>>().also(waiting::add).await()
    }

    fun answer(index: Int, value: List<String?>) { waiting[index].complete(value) }
    fun fail(index: Int, error: Throwable) { waiting[index].completeExceptionally(error) }
}

private fun roads(range: IntRange) = range.map { "세종대로 $it" }

/** Kit `EnglishAddressesTests.swift` 미러. */
@OptIn(ExperimentalCoroutinesApi::class)
class EnglishAddressesTest {
    private val lookup = Lookup()
    private val book = EnglishAddressBook(lookup::call)

    private fun TestScope.load(visible: List<String>, lang: String = "en") {
        launch { book.load(visible, lang) }
        runCurrent()
    }

    @Test fun koreanScreenNeverAsks() = runTest {
        load(roads(0..9), lang = "ko")
        assertTrue(lookup.asked.isEmpty())
        assertNull(book.received.value["세종대로 0"])
    }

    /** 처음 10곳, 「더 보기」 뒤에는 새로 보인 곳만. 앞 묶음의 답이 늦어도 버리지 않는다. */
    @Test fun asksOnlyNewlyVisibleAddresses() = runTest {
        load(roads(0..9))
        load(roads(0..14))
        assertEquals(listOf(roads(0..9), roads(10..14)), lookup.asked)
        lookup.answer(1, (10..14).map { "EN $it" })
        lookup.answer(0, (0..9).map { "EN $it" })
        runCurrent()
        assertEquals("EN 0", book.received.value["세종대로 0"])
        assertEquals("EN 14", book.received.value["세종대로 14"])
    }

    @Test fun skipsDuplicateBlankAndTooLongAddresses() = runTest {
        load(listOf("세종대로 1", "세종대로 1", "", " ", "가".repeat(101), "세종대로 2"))
        lookup.answer(0, listOf("EN 1", null))
        runCurrent()
        assertEquals(listOf(listOf("세종대로 1", "세종대로 2")), lookup.asked)
        assertEquals(mapOf("세종대로 1" to "EN 1"), book.received.value)
    }

    /** 한 요청은 열 개를 넘지 않는다. */
    @Test fun splitsIntoBatchesOfTen() = runTest {
        load(roads(0..11))
        lookup.answer(0, List(10) { null })
        runCurrent()
        lookup.answer(1, listOf(null, null))
        runCurrent()
        assertEquals(listOf(roads(0..9), roads(10..11)), lookup.asked)
    }

    /** 실패한 묶음은 한국어로 남고, 같은 결과에서는 다시 묻지 않는다. */
    @Test fun failureLeavesKoreanWithoutRetry() = runTest {
        load(roads(0..1))
        lookup.fail(0, APIError.BadStatus(429, null))
        runCurrent()
        load(roads(0..1))
        assertEquals(1, lookup.asked.size)
        assertTrue(book.received.value.isEmpty())
    }

    /** 새 목록이 선 뒤에 온 옛 답은 버리고, 새 목록은 같은 주소라도 다시 묻는다. */
    @Test fun resetDropsLateAnswerOfOldResult() = runTest {
        load(listOf("세종대로 1"))
        book.reset()
        load(listOf("세종대로 1"))
        assertEquals(2, lookup.asked.size)
        lookup.answer(0, listOf("OLD"))
        runCurrent()
        assertTrue(book.received.value.isEmpty())
        lookup.answer(1, listOf("NEW"))
        runCurrent()
        assertEquals("NEW", book.received.value["세종대로 1"])
        book.reset()
        assertTrue(book.received.value.isEmpty())
    }

    @Test fun sendsRepeatedParameterAndDecodesNull() = runTest {
        var captured = ""
        val client = stubbedClient { url -> captured = url; HttpResponse(200, """{"englishAddresses":["110 Sejong-daero",null]}""") }
        assertEquals(listOf("110 Sejong-daero", null), fetchEnglishAddresses(client, listOf("세종대로 110", "없는로 1")))
        assertEquals("/api/address/english", pathOf(captured))
        assertEquals(listOf("address" to "세종대로 110", "address" to "없는로 1"), queryItemsOf(captured))
    }
}
