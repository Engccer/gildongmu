package space.dodoplanet.gildongmu.kit

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** 웹 `clinic-kind.test.ts`·Kit `ClinicKindTests` 미러 — 두 값만 키, 그 밖은 null. */
class ClinicKindTest {
    @Test fun clinicKindKeyMapsOnlyTwoValues() {
        assertEquals("clinic", clinicKindKey("의원"))
        assertEquals("hospital", clinicKindKey(" 병원 "))
        assertNull(clinicKindKey("종합병원"))
        assertNull(clinicKindKey("보건소"))
        assertNull(clinicKindKey(""))
    }

    /** 마감 시각의 분: 한국어는 숫자 그대로, 그 밖은 두 자리. Kit `ClinicKindTests` 미러. */
    @Test fun clinicClosingMinutesPadsOnlyOutsideKorean() {
        assertEquals("0", clinicClosingMinutes(0, "ko"))
        assertEquals("5", clinicClosingMinutes(5, "ko"))
        assertEquals("00", clinicClosingMinutes(0, "en"))
        assertEquals("05", clinicClosingMinutes(5, "ja"))
        assertEquals("30", clinicClosingMinutes(30, "fr"))
    }
}
