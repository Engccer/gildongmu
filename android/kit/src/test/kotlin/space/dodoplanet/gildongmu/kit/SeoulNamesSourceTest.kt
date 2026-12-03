package space.dodoplanet.gildongmu.kit

import space.dodoplanet.gildongmu.kit.models.Place
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** 서울시 표기사전 출처 표시(E94) — 웹 `showsSeoulNamesSource`·`nameRomanSource` 미러. */
class SeoulNamesSourceTest {
    private fun decode(extra: String): Place = KitJson.decodeFromString(
        Place.serializer(),
        """{"id":"k1","name":"서울특별시청","nameRoman":"Seoul City Hall"$extra,"category":"공공","address":"a","roadAddress":"r","lat":37.566,"lng":126.978}""",
    )

    private val dict = decode(""","nameRomanSource":"seoul-dictionary"""")
    private val plain = decode("")

    @Test fun decodesPresentAbsentAndUnknownValue() {
        assertEquals("seoul-dictionary", dict.nameRomanSource)
        assertNull(plain.nameRomanSource)
        // 모르는 값이 와도 디코딩은 실패하지 않고, 사전 이름으로는 세지 않는다.
        val unknown = decode(""","nameRomanSource":"future-source"""")
        assertEquals("future-source", unknown.nameRomanSource)
        assertFalse(showsSeoulNamesSource("en", listOf(unknown)))
    }

    @Test fun koreanNeverShows() = assertFalse(showsSeoulNamesSource("ko", listOf(dict)))

    @Test fun englishWithDictionaryShows() = assertTrue(showsSeoulNamesSource("en", listOf(plain, dict)))

    @Test fun englishWithoutDictionaryDoesNotShow() {
        assertFalse(showsSeoulNamesSource("en", listOf(plain)))
        assertFalse(showsSeoulNamesSource("en", emptyList()))
    }
}
