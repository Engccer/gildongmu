package space.dodoplanet.gildongmu.place

import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import space.dodoplanet.gildongmu.kit.StationService
import space.dodoplanet.gildongmu.kit.TransitDisplay
import space.dodoplanet.gildongmu.kit.bilingualName
import space.dodoplanet.gildongmu.kit.formatDistance
import space.dodoplanet.gildongmu.kit.joinText
import space.dodoplanet.gildongmu.kit.models.SeoulMetroFacilities
import space.dodoplanet.gildongmu.kit.models.SeoulMetroFacility
import space.dodoplanet.gildongmu.kit.models.SeoulMetroFacilityGroup
import space.dodoplanet.gildongmu.kit.models.StationArrivals
import space.dodoplanet.gildongmu.kit.models.StationFacilities
import space.dodoplanet.gildongmu.kit.models.StationMeta
import space.dodoplanet.gildongmu.kit.models.StationTimetable
import space.dodoplanet.gildongmu.kit.models.TimetableDirection
import space.dodoplanet.gildongmu.kit.models.TimetableLine
import space.dodoplanet.gildongmu.kit.models.TimetableTrain
import space.dodoplanet.gildongmu.nearby.LineText
import space.dodoplanet.gildongmu.net.settled

// 역 자동 섹션 5종의 상태·문장(iOS `StationSections.swift` 이식, spec §12-3). 리소스는 람다·낱말 주입(JVM 검증).

/**
 * 역 구역 하나의 상태(iOS `StationFetch`). 미커버(null)=미노출 ≠ 조회 실패=제목과 실패 문장 ≠ 성공. 실패를 미커버로 뭉개면 구역이 말없이 사라져 「이 역에는
 * 없다」로 읽힌다.
 */
sealed interface StationFetch<out T> {
    data object Hidden : StationFetch<Nothing>
    data object Error : StationFetch<Nothing>
    data class Done<T>(val content: T) : StationFetch<T>

    val value: T? get() = (this as? Done)?.content
}

/** 5조각 한 커밋. */
data class StationSections(
    val meta: StationFetch<StationMeta>,
    val arrivals: StationFetch<StationArrivals>,
    val timetable: StationFetch<StationTimetable>,
    val korail: StationFetch<StationFacilities>,
    val metro: StationFetch<SeoulMetroFacilities>,
) {
    val hasContent: Boolean get() = listOf(meta, arrivals, timetable, korail, metro).any { it is StationFetch.Done }
}

/** 새로고침 한 번의 결과(iOS `RefreshOutcome`) — 통지 문장은 뷰모델이 고른다. */
sealed interface StationRefresh {
    data object Refreshed : StationRefresh
    data object PartlyFailed : StationRefresh

    /** 다시 받으려던 것이 전부 실패. [keptContent]가 거짓이면 「기존 정보를 유지합니다」는 거짓말이 된다. */
    data class Failed(val keptContent: Boolean) : StationRefresh
}

data class StationLoad(val sections: StationSections, val outcome: StationRefresh)

/**
 * 5개 병렬 로드 — 한 조각의 실패가 다른 조각을 안 죽인다(`settled`, 취소는 통과).
 *
 * [current]는 지금 화면의 구역이고 첫 조회면 null이다(기본값 없음). 새로고침은 두 가지가 다르다(iOS `fetchAll`):
 * - 받은 뒤 바뀌지 않는 역 정보와 시간표는 실패했던 것만 다시 받는다. 시간표 라우트는 60초 10회 제한이라 늘 다시 받으면 429로 「일부 실패」가 들린다.
 * - 실패한 구역은 지금 상태 그대로다. 받은 내용은 남고, 없다고 답했던 구역은 계속 없다.
 */
suspend fun loadStationSections(
    service: StationService, station: String, dataLocale: String, lat: Double, lng: Double, current: StationSections?,
): StationLoad = coroutineScope {
    val meta = if (current == null || current.meta is StationFetch.Error) async { settled { service.meta(station, dataLocale, lat, lng) } } else null
    val korail = async { settled { service.korailFacilities(station) } }
    val metro = async { settled { service.metroFacilities(station, dataLocale, lat, lng) } }
    val arrivals = async { settled { service.arrivals(station, dataLocale, lat, lng) } }
    val timetable = if (current == null || current.timetable is StationFetch.Error) async { settled { service.timetable(station, dataLocale, lat, lng) } } else null
    val asked = listOfNotNull(meta, korail, metro, arrivals, timetable).awaitAll()
    val sections = StationSections(
        meta = merged(current?.meta, meta?.await()),
        arrivals = merged(current?.arrivals, arrivals.await()),
        timetable = merged(current?.timetable, timetable?.await()),
        korail = merged(current?.korail, korail.await()),
        metro = merged(current?.metro, metro.await()),
    )
    val outcome = when (asked.count { it.isFailure }) {
        0 -> StationRefresh.Refreshed
        asked.size -> StationRefresh.Failed(keptContent = sections.hasContent)
        else -> StationRefresh.PartlyFailed
    }
    StationLoad(sections, outcome)
}

/** [result]가 null이면 다시 받지 않은 구역이다(그때 [current]는 늘 있다). */
private fun <T> merged(current: StationFetch<T>?, result: Result<T?>?): StationFetch<T> = when {
    result == null || result.isFailure -> current ?: StationFetch.Error
    else -> result.getOrNull()?.let { StationFetch.Done(it) } ?: StationFetch.Hidden
}

/** 운행 중지 수 — 접힘 행 라벨에 붙는다(E44 spec §4). 모르는 상태(`operatingStatus` null·미지)는 세지 않는다. */
fun stoppedCount(group: SeoulMetroFacilityGroup): Int = group.facilities.count { it.operatingStatus == "stopped" }

/** 시설 수 3-state 문장: null="정보 없음" ≠ 0="없음" ≠ n="n대". 절대 뭉개지 않는다. */
fun countText(label: String, count: Int?, unknown: (String) -> String, none: (String) -> String, some: (String, Int) -> String): String {
    if (count == null) return unknown(label)
    return if (count == 0) none(label) else some(label, count)
}

/** 서버가 "선"을 떼어 준 노선(`lineCore`)은 접미를 앱 언어로 단다(A26). 노선명 자체는 원문 — 방향 행에 쓴다. */
fun lineKoName(line: TimetableLine, lineSuffixed: (String) -> String): String = line.lineCore?.let(lineSuffixed) ?: line.lineName

/** coverage 사유 줄의 노선명 — en 계열은 서버 영문(`lineNameEn`, E27) 우선, 없으면 접미 조립·원문. */
fun lineDisplayName(line: TimetableLine, isEn: Boolean, lineSuffixed: (String) -> String): String =
    if (isEn && line.lineNameEn != null) line.lineNameEn!! else lineKoName(line, lineSuffixed)

/** 종착이 없으면 영문이 필요 없고, 있으면 영문 종착이 있어야 영어 줄이 된다. */
fun terminusReady(train: TimetableTrain): Boolean = train.terminus.isEmpty() || train.terminusEn != null

/** 방향 행의 영어 노선명 — 노선 영문이 있고 첫차·막차 종착 자격이 다 갖춰질 때만(줄 단위 원자성, E27). 아니면 null(한국어 줄). */
fun timetableLineEnName(line: TimetableLine, direction: TimetableDirection, isEn: Boolean): String? =
    line.lineNameEn?.takeIf { isEn && terminusReady(direction.first) && terminusReady(direction.last) }

/**
 * 방향 행 대신 낼 coverage 문구. null이면 방향 행을 그린다(coverage "ok"). 구서버(coverage 없음)·필드 누락은 방향이 비면 가장 덜
 * 단정적인 "확인 불가"로(운행 없음으로 읽히지 않게), 미지의 값도 같다.
 */
fun coverageText(line: TimetableLine, lineDisplayName: (TimetableLine) -> String, noTrains: (String) -> String, unavailable: (String) -> String, unknown: (String) -> String): String? =
    when (line.coverage ?: (if (line.directions.isEmpty()) "unknown" else "ok")) {
        "ok" -> null
        "noTrains" -> noTrains(lineDisplayName(line))
        "unavailable" -> unavailable(lineDisplayName(line))
        else -> unknown(lineDisplayName(line))
    }

/** 첫차·막차 한 편성("00:42 왕십리행"·익일 접두·en 종착 폴백). 종착이 비면 시각만. */
fun trainText(train: TimetableTrain, en: Boolean, nextDay: String, toTerminus: (String) -> String): String {
    val time = if (train.nextDay == true) "$nextDay ${train.time}" else train.time
    val terminus = if (en) (train.terminusEn ?: train.terminus) else train.terminus
    return if (terminus.isEmpty()) time else "$time ${toTerminus(terminus)}"
}

/**
 * 서버 합성 한국어(`name`) 대신 구조화 조각(`parts`, A26)이 있으면 앱 언어로 조립한다. 방위가 표에 없으면(`compass` → null) 서버 문장 폴백.
 * 노선명은 서버 표(`lineEn`, E27)가 정본이고 앱 언어 접미 조립은 표 미스·ko 폴백이다.
 */
fun facilityName(en: Boolean, f: SeoulMetroFacility, compass: (String) -> String?, elevatorAt: (direction: String, distance: String) -> String, lineNumber: (String) -> String): String {
    val name = if (en) f.nameEn ?: f.name else f.name
    val p = f.parts ?: return name
    val c = p.compass
    val m = p.meters
    if (c != null && m != null) {
        val direction = compass(c)
        if (direction != null) return joinText(elevatorAt(direction, formatDistance(m)), p.dong)
    }
    val location = p.location ?: return name
    return joinText(location, p.lineEn ?: p.line?.let(lineNumber))
}

/**
 * 한 묶음의 시설 줄들(웹 `metroFacilityGroups`의 `lines` 동형). 필드가 전부 빈 항목(교통약자 도우미 — upstream이 수만 준다, 서울역 실측
 * 2026-08-30)은 빈 줄 = 스크린 리더에 "이름 없는 항목"이라 떨어뜨린다. 수는 묶음 이름이 이미 말한다.
 */
fun metroFacilityLines(group: SeoulMetroFacilityGroup, line: (SeoulMetroFacility) -> String): List<String> =
    group.facilities.map(line).filter { it.isNotEmpty() }

/**
 * 줄이 하나도 없는 묶음은 펼침 행이 아니라 평문 한 줄이다 — 펼쳐도 빈 컨트롤이 된다(웹 `SeoulMetroFacilities` 동형). 음성유도기는 기준일
 * 고지가 본문이라 예외다. 판정은 항목 수가 아니라 **조립된 줄**로 한다(서버는 도우미 묶음을 빈 항목 N개로 보낸다).
 */
fun metroGroupIsPlain(group: SeoulMetroFacilityGroup, lines: List<String>): Boolean = lines.isEmpty() && group.kind != "voiceGuide"

/** 상세 조각도 parts 우선(화장실 종류·휠체어 접근), 없을 때만 서버 `detail`. 영문(E94)은 `en`(기본값 없음)일 때만. */
fun facilityDetail(en: Boolean, f: SeoulMetroFacility, wheelchairAccessible: String): String? {
    val p = f.parts
    if (p != null && (p.restroomType != null || p.wheelchairAccessible == true)) {
        return joinText(if (en) p.restroomTypeEn ?: p.restroomType else p.restroomType, if (p.wheelchairAccessible == true) wheelchairAccessible else null)
    }
    return if (en) f.detailEn ?: f.detail else f.detail
}

/**
 * 역 메타 한 줄 — ko: `joinText(nameSuffixed(name), nameEn, tail)`, en: `joinText(bilingualName(name, en = nameEn).display, tail)`(낭독은 영문만).
 * `tail = joinText(노선(en이면 linesEn — 줄 단위 원자성), 환승?, 운영기관(en이면 operatorEn))`.
 */
fun stationMetaLine(meta: StationMeta, lang: String, isEn: Boolean, nameSuffixed: (String) -> String, transfer: String): LineText {
    val lines = TransitDisplay.pickLine(isEn = isEn, ko = meta.lines.joinToString(", "), enParts = listOf(meta.linesEn?.joinToString(", "))) { it[0] }
    val tail = joinText(lines, if (meta.isTransfer) transfer else null, if (isEn) meta.operatorEn ?: meta.operatorName else meta.operatorName)
    if (!isEn) {
        val ko = joinText(nameSuffixed(meta.name), meta.nameEn, tail)
        return LineText(ko, ko)
    }
    val b = bilingualName(lang, meta.name, en = meta.nameEn, roman = null)
    return LineText(joinText(b.display, tail), joinText(b.primary, tail))
}
