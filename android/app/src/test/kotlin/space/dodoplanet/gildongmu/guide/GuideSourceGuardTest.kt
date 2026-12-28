package space.dodoplanet.gildongmu.guide

import space.dodoplanet.gildongmu.kit.Fixtures
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * `guide/`·`audio/` 구조 가드(spec §10-1 소스 가드 ①②③④⑥⑦⑧⑩⑪⑫⑬ — ⑤는 `ToneDurationsTest`, ⑨는 조각 ③에서 더한다).
 * 값을 특정 경로에서 배제할 때 1선은 구조, 2선이 이 가드다(CLAUDE.md). 어느 컴파일러도 잡지 못하는 배선 계약만 잠근다.
 */
class GuideSourceGuardTest {
    private val app = Fixtures.repoRoot.resolve("android/app/src/main")
    private val pkg = app.resolve("kotlin/space/dodoplanet/gildongmu")
    private val guide = pkg.resolve("guide")
    private val audio = pkg.resolve("audio")
    private val allSources = pkg.walkTopDown().filter { it.isFile && it.extension == "kt" }.toList()
    private val guideSources = listOf(guide, audio).flatMap { d -> d.walkTopDown().filter { it.isFile && it.extension == "kt" }.toList() }

    private fun offenders(files: List<java.io.File>, pattern: Regex): List<String> =
        files.flatMap { f -> f.readLines().withIndex().filter { pattern.containsMatchIn(it.value) }.map { "${f.name}:${it.index + 1}" } }

    @Test fun `① startWalk 호출부는 WalkGuideStartButton 한 곳`() {
        val callers = allSources.filter { it.name != "GuideSession.kt" && it.readText().contains("GuideSession.startWalk(") }.map { it.name }
        assertEquals(listOf("WalkGuideStartButton.kt"), callers)
    }

    /**
     * M5 시작 진입점(spec §2-2, iOS guidance-gate-drift 동형): 자동차 시작은 길찾기 자동차 결과의 버튼 한 곳, 세션 안의 `startWalk`는 자동차 도착 뒤
     * 인계 한 곳, 모델의 요청 창구는 거부 판정 없는 본문 한 곳이다. 대중교통 세션이 시작 함수를 더하면 이 표를 넓힌다.
     */
    @Test fun `①-2 startCar 호출부는 CarGuideStartButton 한 곳, 세션 안 startWalk는 자동차 인계뿐`() {
        val callers = allSources.filter { it.name != "GuideSession.kt" && it.readText().contains("GuideSession.startCar(") }.map { it.name }
        assertEquals(listOf("CarGuideStartButton.kt"), callers)
        val session = guide.resolve("GuideSession.kt").readText()
        assertEquals(1, Regex("""\bstartWalk\(request\)""").findAll(session).count(), "세션 안 startWalk 호출은 인계 한 곳")
        assertTrue(session.substringAfter("fun acceptCarWalkHandoff()").substringBefore("\n    }\n").contains("startWalk(request)"))
        assertEquals(1, Regex("""walk\.requestStart\(""").findAll(session).count(), "요청 창구는 beginBeacon 한 곳")
        assertTrue(session.substringAfter("private fun beginBeacon(").contains("walk.requestStart(request)"))
        // 공개 시작 함수는 둘 다 거부 판정을 먼저 지난다.
        for (fn in listOf("fun startWalk(", "fun startCar(")) {
            assertTrue(session.substringAfter(fn).substringBefore("\n    }\n").contains("refuseIfActive()"), fn)
        }
        // 길찾기 자동차 슬롯도 시작 고지를 잇는다(도보 슬롯과 같은 배선).
        val directions = pkg.resolve("directions/DirectionsScreen.kt").readText()
        assertTrue(directions.contains("carGuideStartSlot(s, dataLocale.rawValue, outcome.briefing.provider, onStart = { vm.announceGuideStartIfManualOrigin(GuideSession.isActive) })"), "길찾기 자동차 시작 슬롯 배선")
    }

    /**
     * 자동차 실행 안내의 정숙 시간 기준(iOS `car-waypoint-approach-guard.test.ts`의 안드로이드 판, M5 §4-3): 리듀서 밖에서 갚는 발화 두 자리(억제 복구·전경
     * 복귀 상환)는 자동차 세션에서 `lastAnnouncedAt`을 적는다 — 빠지면 경유지 접근 예고가 갚은 회전 명령을 다음 fix에 끊는다.
     */
    @Test fun `①-4 자동차 갚은 발화 두 자리는 lastAnnouncedAt을 적는다`() {
        val model = guide.resolve("WalkGuideModel.kt").readText()
        val sites = Regex("""if \(sessionKind == GuideSessionKind\.car\) noteRepaidAnnouncement\(\)""").findAll(model).count()
        assertEquals(2, sites)
        assertEquals(3, Regex("""noteRepaidAnnouncement\(\)""").findAll(model).count(), "정의 1 + 호출 2")
        assertTrue(model.substringAfter("private fun noteRepaidAnnouncement()").substringBefore("\n    }\n").contains("lastAnnouncedAt = clock()"))
        assertTrue(model.substringAfter("var outputSuppressed: Boolean").substringBefore("\n        }\n").contains("noteRepaidAnnouncement()"), "억제 복구 자리")
        assertTrue(model.substringAfter("fun setForeground(foreground: Boolean) {").substringBefore("\n    }\n").contains("noteRepaidAnnouncement()"), "전경 복귀 자리")
    }

    /** 안내의 자동차 조회는 정체 재료(E80 §5)와 기하를 함께 받는다 — `traffic`을 빠뜨리면 새 정체 판정이 조용히 0이 된다. */
    @Test fun `①-3 안내의 자동차 조회는 traffic = true`() {
        val model = guide.resolve("WalkGuideModel.kt").readText()
        val calls = Regex("""routes\.car\([^\n]*\)""").findAll(model).map { it.value }.toList()
        assertEquals(2, calls.size, calls.toString())
        assertTrue(calls.all { it.contains("traffic = true") }, calls.toString())
        assertTrue(calls.any { it.contains("includeGeometry = true") }, calls.toString())
    }

    /**
     * 도보 안내는 정식 기능이다(E43 우선순위 4, iOS 2026-08-15 졸업 동형) — 진입점·세션·띠바가 빌드 구성 게이트를 보지 않는다.
     * 예외는 진단 로그(`GuideDiag`, iOS도 `DEBUG || EXPERIMENTAL`)뿐. 게이트가 되살아나면 정식판에서 진입점이 조용히 0이 된다.
     * 밖의 배선 두 자리(길찾기 슬롯·띠바)는 줄 그대로 잠근다. M5(자동차·대중교통) 게이트가 `guide/` 공유 파일에 들어오면 이 스캔을 도보 파일·함수 단위로 좁힌다.
     */
    @Test fun `② 도보 안내 경로는 빌드 구성 게이트를 보지 않는다`() {
        val gate = Regex("""BuildConfig\.EXPERIMENTAL|AppConfig\.experimental|experimentalEnabled""")
        val walkPath = guideSources.filter { it.name != "GuideDiag.kt" }
        assertTrue(walkPath.any { it.name == "WalkGuideStartButton.kt" } && walkPath.any { it.name == "GuideBottomBar.kt" })
        // 예외 하나: 안내 전체의 구간(E97 D9)은 세션 조립이 값을 한 번 싣는다. 그 줄 밖에서 게이트를 읽으면 정식 변형의 도보가 갈린다.
        val segments = "segmentsEnabled = AppConfig.experimentalGuideSegmentsEnabled"
        assertEquals(1, guide.resolve("GuideSession.kt").readLines().count { it.trim() == segments })
        assertEquals(emptyList(), offenders(walkPath, gate).filterNot { hit ->
            val (name, line) = hit.split(":")
            name == "GuideSession.kt" && guide.resolve(name).readLines()[line.toInt() - 1].trim() == segments
        })
        val directions = pkg.resolve("directions/DirectionsScreen.kt").readText()
        // 시작 고지(stale-origin §4.4) 배선까지 잠근다 — `onStart = {}`로 퇴행하면 수동·옛 위치 출발의 고지가 조용히 사라진다.
        assertTrue(
            Regex("""\n\s*guideStart = walkGuideStartSlot\(s, onStart = \{ vm\.announceGuideStartIfManualOrigin\(GuideSession\.isActive\) \}\),\n""").containsMatchIn(directions),
            "길찾기 도보 행의 시작 슬롯 배선",
        )
        // E42: 줄 안 버튼의 요청 축은 줄 종류의 투영이다 — 하드코딩하면 "계단 회피 경로로 안내 시작"이 기본 파이프라인으로 조용히 시작된다(A13 계열).
        val startButton = guide.resolve("ui/WalkGuideStartButton.kt").readText()
        assertTrue(startButton.contains("WalkStartRequest(dest, label, labelRoman, line.isAccessible, line.variant, line, alternate, waypoint, exitLead = null)"), "줄 안내 시작의 요청 축 배선")
        val root = pkg.resolve("nav/AppRoot.kt").readText()
        assertTrue(Regex("""bottomBar = \{\n\s*GuideBottomBar\(GuideNav\([^\n]*\)\) \{""").containsMatchIn(root), "하단 바 = GuideBottomBar(무조건)")
        val session = guide.resolve("GuideSession.kt").readText()
        val attach = session.substringAfter("fun attach(").substringAfter("{").trim().lineSequence().first()
        assertTrue(attach.startsWith("if (::walk.isInitialized) return"), "attach 첫 줄은 멱등 가드: $attach")
    }

    @Test fun `③ 오디오·진동·TTS 플랫폼 API는 audio 지정 파일만`() {
        val bad = Regex("""\bSoundPool\b|\bTextToSpeech\(|\bVibrator\b|\bVibrationEffect\b|\bAudioFocusRequest\b|\bVibratorManager\b""")
        val allowed = setOf("GuideTonePlayer.kt", "TtsGuideSpeaker.kt", "ToneHaptics.kt", "GuideAudioFocus.kt", "ChatTtsPlayer.kt")
        // 범위는 소유 패키지(guide/·audio/)다 — 채팅 듣기 재생기(`audio/ChatTtsPlayer.kt`, 2026-09-27)는 안내와 다른 엔진·포커스 핸들을 쓰는 지정 파일이다.
        val files = guideSources.filter { bad.containsMatchIn(it.readText()) }
        assertTrue(files.isNotEmpty())
        assertEquals(emptySet(), files.map { it.name }.toSet() - allowed, "audio/ 지정 파일 밖의 플랫폼 오디오 참조")
        assertTrue(files.all { it.parentFile.name == "audio" })
    }

    @Test fun `④ speaker_speak 호출부는 post의 전경 직접 발화와 대기 칸 배선뿐 — 모든 문장이 post의 채널 술어를 지난다(E53)`() {
        val callers = allSources.filter { it.name != "TtsGuideSpeaker.kt" && Regex("""speaker\.speak\(""").containsMatchIn(it.readText()) }.map { it.name }
        assertEquals(listOf("TransitGuideModel.kt", "WalkGuideModel.kt"), callers.sorted())
        val model = guide.resolve("WalkGuideModel.kt").readText()
        // 플랫폼 TTS 게시는 모델마다 토큰을 기록하는 한 자리(`speakTracked`, M5 §6-5 — 보류 버림이 발행 모델에만 간다)를 지난다.
        for (name in listOf("WalkGuideModel.kt", "TransitGuideModel.kt")) {
            val src = guide.resolve(name).readText()
            assertEquals(1, Regex("""speaker\.speak\(""").findAll(src).count(), "$name: speaker.speak는 speakTracked 한 자리")
            assertTrue(src.contains("speaker.speak(text, highPriority)?.also { lastSpeechToken = it }"), name)
        }
        val queue = model.substringAfter("private val deviceSpeech = DeviceSpeechQueue(").substringBefore("\n    )")
        assertEquals(2, Regex("""speakTracked\(""").findAll(queue).count(), "대기 칸의 발화·전경 게시 둘")
        val postBody = model.substringAfter("private fun post(").substringBefore("\n    }\n")
        assertEquals(1, Regex("""speakTracked\(""").findAll(postBody).count(), "전경 직접 발화 한 자리")
        assertEquals(4, Regex("""speakTracked\(""").findAll(model).count(), "정의 하나 + post와 대기 칸 밖의 직접 발화 금지")
        assertTrue(postBody.contains("val channel = speechChannel(speechClass)") && postBody.contains("deviceSpeech.submit("), postBody)
        // 전경 복귀는 인계를 상환과 한 문장으로(iOS 동형) — 합본이 버려지면 인계 문장의 장부도 되살린다.
        val ret = model.substringAfter("fun setForeground(foreground: Boolean) {").substringBefore("\n    }\n")
        assertTrue(ret.contains("deviceSpeech.handOver()") && ret.contains("handed.undelivered()"), ret)
        // 채널 술어는 기본값 없는 인자로 부르고, 토글 실효값은 Kit 한 함수, 가청은 미디어 볼륨 축.
        val channel = model.substringAfter("private fun speechChannel(").substringBefore("\n    )")
        assertTrue(channel.contains("BackgroundSpeech.isEnabled(store.getString(BackgroundSpeech.storageKey)") && channel.contains("backgroundAudible = !tones.isMediaVolumeZero"), channel)
        // 분류 인자는 기본값이 없다(새 통지 경로가 분류를 빠뜨리면 컴파일이 멈춘다).
        assertTrue(model.contains("private fun announce(message: String, highPriority: Boolean = false, speechClass: GuideSpeechClass, onDropped"))
        // 세션 경계마다 대기 칸을 비운다(지연 슬롯 세대와 같은 자리).
        val lines = model.lines()
        val boundaries = lines.indices.filter { lines[it].trim().startsWith("deferredAnnouncer.advanceGeneration()") }
        assertTrue(boundaries.isNotEmpty())
        assertTrue(boundaries.all { lines[it + 1].trim() == "deviceSpeech.reset()" }, "세션 경계마다 바로 다음 줄에 칸 reset")
        // 안드로이드의 voiceOver 채널(전경 직접 TTS)은 늘 들린다 — 거짓이면 복귀 인계가 꺼져 순서가 뒤집힌다.
        assertTrue(queue.contains("voiceOverRunning = { true }"), queue)
    }

    @Test fun `debugSetUi 호출부는 androidTest뿐`() {
        assertEquals(emptyList(), allSources.filter { it.readText().contains("debugSetUi(") && it.name != "WalkGuideModel.kt" }.map { it.name })
    }

    @Test fun `⑨ 안내 시트·띠바에 live region 0 — 문장은 TTS 한 채널`() {
        val ui = guide.resolve("ui")
        val files = ui.walkTopDown().filter { it.isFile && it.extension == "kt" }.toList()
        assertTrue(files.isNotEmpty())
        assertEquals(emptyList(), offenders(files, Regex("""liveRegion|StatusLine\(""")))
    }

    @Test fun `⑥ 위치 플랫폼 API는 GuideLocationStream 한 곳`() {
        val bad = Regex("""import android\.location|LocationManager|LocationListener""")
        val files = guideSources.filter { bad.containsMatchIn(it.readText()) }.map { it.name }
        assertEquals(listOf("GuideLocationStream.kt"), files)
    }

    @Test fun `⑦ 매니페스트 — location 전경 서비스 1개, 배경 위치 0, MainActivity launchMode는 singleTop만`() {
        // 전경 서비스 선언은 정식 매니페스트에(세 구성 공통 — `AppSourceGuardTest`가 다른 소스셋 중복을 막는다).
        val manifest = app.resolve("AndroidManifest.xml").readText()
        assertEquals(1, Regex("""foregroundServiceType="location"""").findAll(manifest).count())
        assertTrue(manifest.contains("android:name=\".guide.GuideForegroundService\""))
        assertTrue(!manifest.contains("ACCESS_BACKGROUND_LOCATION"))
        // 알림 탭은 인텐트 플래그(SINGLE_TOP)로 기존 화면을 앞으로 가져온다(M4 §4-3). singleTop은 바로가기·알림 뒤 런처 아이콘 복귀의
        // 화면 겹침을 막으려 더했다(재리뷰 지적 1) — 같은 기존 화면 재사용이라 알림 경로와 어긋나지 않는다. 다른 값(singleTask 등)은 들이지 않는다.
        assertEquals(listOf("singleTop"), Regex("""launchMode="(\w+)"""").findAll(manifest).map { it.groupValues[1] }.toList())
    }

    @Test fun `⑧ guide·audio 소스의 문자열 키는 전부 매핑 표에 있다`() {
        val keyShape = Regex("""^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9]+)+$""")
        val used = guideSources.filter { it.name != "GuideStrings.kt" }
            .flatMap { f -> Regex(""""((?:[^"\\]|\\.)*)"""").findAll(f.readText()).map { it.groupValues[1] }.toList() }
            .filter { keyShape.matches(it) }
            // 인텐트 액션·태그는 키 모양이지만 문자열 자원이 아니다.
            .filterNot { it.startsWith("space.dodoplanet.") || it.startsWith("gildongmu.") || it.startsWith("android.location.") }
            .toSet()
        assertTrue(used.size > 40, "스캔이 살아 있다: ${used.size}")
        assertTrue("guide.detailStart" in used && "android.guide.serviceStartFailed" in used)
        val missing = used.filter { guideStringId(it) == null }.sorted()
        assertEquals(emptyList(), missing)
        // 안내 시트가 `guideStrings`를 넘기는 공용 줄(`DisclosureRow`)의 키도 표에 있어야 한다 — 없으면 경유역 펼침을 그리는 순간 앱이 죽는다(한소네 실측).
        val disclosure = pkg.resolve("directions/RouteRows.kt").readText().let { it.substring(it.indexOf("fun DisclosureRow("), it.indexOf("data class TransitRouteEntry")) }
        val sharedKeys = Regex(""""(android\.common\.[A-Za-z]+)"""").findAll(disclosure).map { it.groupValues[1] }.toList()
        assertEquals(listOf("android.common.expanded", "android.common.collapsed"), sharedKeys)
        assertEquals(emptyList(), sharedKeys.filter { guideStringId(it) == null })
    }

    @Test fun `⑩ androidx_core 의존 0 — 플랫폼 API만`() {
        assertEquals(emptyList(), offenders(guideSources, Regex("""import androidx\.core\.""")))
    }

    @Test fun `⑪ requestFocus는 runCatching 안에서만`() {
        val bad = guideSources.flatMap { f ->
            val lines = f.readLines()
            lines.withIndex().filter { (i, line) ->
                line.contains(".requestFocus()") && !line.contains("runCatching") && !(i > 0 && lines[i - 1].contains("runCatching {"))
            }.map { "${f.name}:${it.index + 1}" }
        }
        assertEquals(emptyList(), bad)
    }

    @Test fun `⑫ guide에 focusRequester 직접 부착 0 — mergedRow·landingTarget만`() {
        assertEquals(emptyList(), offenders(guideSources, Regex("""\.focusRequester\(""")))
    }

    @Test fun `⑬ PendingIntent는 전부 FLAG_IMMUTABLE`() {
        val calls = guideSources.flatMap { f ->
            val text = f.readText()
            Regex("""PendingIntent\.get\w+\(""").findAll(text).map { m -> text.substring(m.range.first, minOf(text.length, m.range.first + 400)) }.toList()
        }
        assertTrue(calls.isNotEmpty())
        assertTrue(calls.all { it.contains("FLAG_IMMUTABLE") }, calls.joinToString("\n---\n"))
    }

    /** 안전망 무이동 축은 도착 추정이 발동할 수 있는 동안(창 ∧ 거리 캡) 유예를 두고 늦게 켠다(나들이 spec §9, iOS 동형). */
    @Test fun `⑭ 안전망 무이동 축은 도착 추정이 발동할 수 있는 동안 늦게 켠다`() {
        val src = guide.resolve("WalkGuideModel.kt").readText()
        val idle = src.substring(src.indexOf("fun maybeEndIdleSession"), src.indexOf("fun maybePresumeArrival"))
        assertTrue(idle.contains("(lastUsableDistanceToDest ?: Double.POSITIVE_INFINITY) <= it.maxDistanceMeters"), idle)
        assertTrue(idle.contains("exitHoldAwareSessionIdleStep(") && idle.contains("presumedArrivalCanFire = presumedArrivalCanFire"), idle)
    }

    @Test fun `⑮ TransitGuideModel_kt에 단계 3 표식이 남지 않는다`() {
        val src = guide.resolve("TransitGuideModel.kt").readText()
        assertEquals(0, Regex("단계 3:").findAll(src).count(), "단계 3 표식 잔여")
    }

    @Test fun `⑯ 단계 4 — 표식 0, 서비스는 GuideSession_walk를 직접 부르지 않고 세대를 싣는다, 대중교통 톤에 리터럴 true 0`() {
        val transit = guide.resolve("TransitGuideModel.kt").readText()
        assertEquals(0, Regex("단계 4:").findAll(transit).count(), "단계 4 표식 잔여")
        val service = guide.resolve("GuideForegroundService.kt").readText()
        assertFalse(service.contains("GuideSession.walk"), "서비스의 다섯 경로는 serviceOwner()만 지난다(M5 §6-4)")
        for (route in listOf("GuideSession.serviceFix(", "GuideSession.serviceProviderDisabled(", "GuideSession.serviceStopFromNotification(", "GuideSession.serviceStartFailed(")) {
            assertTrue(service.contains(route), route)
        }
        val session = guide.resolve("GuideSession.kt").readText()
        assertTrue(session.contains("owner.serviceGeneration != generation"), "세대 대조 한 자리")
        // E79 백그라운드 톤 허용은 Kit 한 판정 — 리터럴 true로 우회하지 않는다(iOS `transit-background-guards.test.ts`의 안드로이드 판).
        assertEquals(0, Regex("""allowedInBackground\s*=\s*true""").findAll(transit).count())
    }

    /** iOS `beacon-dest-name-guard.test.ts` 동형: 문장 함수와 문자열 조회에 원명을 그대로 넘기는 자리가 없다(영어 화면이 한글 이름을 말하게 된다). */
    @Test fun `도보·자동차 안내 문장은 destinationLabel을 직접 싣지 않는다(E94)`() {
        val model = guide.resolve("WalkGuideModel.kt").readLines()
        val sentence = Regex("""(strings\.get|text\.\w+)\([^\n]*(?<![=.] )\bdestinationLabel\b""")
        val continued = Regex("""^\s+route, state, destinationLabel\b""")
        assertEquals(emptyList(), model.filter { sentence.containsMatchIn(it) || continued.containsMatchIn(it) })
        assertTrue(model.any { it.contains("route, state, spokenDestinationName") })
    }

    /** 조인용 원문과 목적지 원명을 문장에 바로 싣던 자리들(iOS `transit-display-guard.test.ts` 동형). */
    @Test fun `대중교통 띠바와 시트 줄은 원문 이름을 직접 싣지 않는다(E94)`() {
        val raw = Regex("""(strings\.get|guideBandSummary)\([^\n]*(pending|transitEnd|finalDest)\.label\)|(boardStop|line) = leg\?\.|" to anchor\.stop\.name""")
        val files = listOf("GuideNotification.kt", "ui/TransitGuideSheet.kt", "ui/TransitSheetRows.kt", "ui/TransitSheetRecovery.kt").map(guide::resolve)
        assertEquals(emptyList(), offenders(files, raw))
    }

    /** 길찾기 결과 위 「실시간 길 안내, {도착지}」 제목(추적 중, 인계 도보의 시작 실패). iOS `beacon-dest-name-guard.test.ts` 동형. */
    @Test fun `길찾기 화면의 안내 제목은 원명을 직접 싣지 않는다(E94)`() {
        val files = listOf("../directions/DirectionsScreen.kt", "ui/WalkGuideStartButton.kt").map(guide::resolve)
        assertEquals(emptyList(), offenders(files, Regex("""(heading\(|"beacon\.heading"\), )(ui|guideUi)\.destinationLabel\)""")))
    }

    /** 제목을 화면이 직접 잇지 않는다 — 원명만 싣거나 낭독 이름을 빠뜨리면 영어 화면이 한글을 읽는다. */
    @Test fun `대중교통 시트 제목은 transitSheetTitleTexts의 시각·낭독 짝을 싣는다(E94)`() {
        val sheet = guide.resolve("ui/TransitGuideSheet.kt").readText()
        assertFalse(sheet.contains("beacon.transitHeading"))
        val menu = sheet.substringAfter("transitSheetTitleTexts(ui, ").substringBefore("items = ")
        assertTrue(menu.contains("title = titleVisual") && menu.contains("spokenTitle = titleSpoken"), menu)
    }
}
