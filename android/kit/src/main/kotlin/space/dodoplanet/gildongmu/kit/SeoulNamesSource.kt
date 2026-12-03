package space.dodoplanet.gildongmu.kit

import space.dodoplanet.gildongmu.kit.models.Place

/** 서버 `nameRomanSource`의 유일한 값(E94). 모르는 값은 사전 이름이 아닌 것으로 본다. */
const val NAME_ROMAN_SOURCE_SEOUL_DICTIONARY = "seoul-dictionary"

/**
 * 서울시 외국어 표기사전 이름(E94)이 이 화면에 보이는가 — 웹 `showsSeoulNamesSource` 미러. 출처 문장
 * `place_seoulNamesSource`를 그릴 조건(서울 열린데이터광장 이용약관 제10조③)이다. 한국어 화면은 영어 이름을
 * 병기하지 않으므로 그리지 않는다(`lang`은 앱 선택 언어, ko 외 전부 영문 데이터 — `bilingualName`과 같은 판정).
 */
fun showsSeoulNamesSource(lang: String, places: List<Place>): Boolean =
    lang != "ko" && places.any { it.nameRomanSource == NAME_ROMAN_SOURCE_SEOUL_DICTIONARY }
