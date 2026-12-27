# 길동무 안드로이드

iOS 앱과 기능 등가인 안드로이드 네이티브 앱(판정 문서 `docs/superpowers/specs/2026-09-15-android-app-decisions.md`, 병렬 계획 `docs/superpowers/plans/2026-09-16-android-app-parallel-plan.md`). 이 문서는 **로직 세션이 이것만 읽고 같은 방식으로 이식하게** 쓴 작업 계약이다. 설계 근거는 위 두 문서에 있고 여기엔 절차와 관용구만 둔다.

## 배포 전 개발·검증 기준

- 실기기 테스트는 **한소네 7**로 진행한다.
- 배포 전까지 **정식판을 중점적으로 개발**하고, iOS 앱과의 기능 등가성 유지·동기화도 **iOS 정식판을 기준**으로 한다.
- 정식 기능 구성의 실기기 개발·검증에는 `debug`, 정식 배포에는 `release`를 쓴다. `experimental`은 별도 실험판이며 기본 개발·동기화 기준이 아니다. 기존 실험 기능의 정식판 승격에는 해당 기능의 검증이 필요하다.
- **도보·자동차·대중교통 실시간 안내와 여정은 정식 기능이다**(iOS 등가성, BACKLOG E43). 진입점은 빌드 구성 게이트를 보지 않고(세션이 보는 것은 구간 보기·자동 넘김 E97 하나) 전경 서비스·권한은 정식 매니페스트에 있다. 남은 완료 조건은 한소네 7 정식 기능 `debug` 검증과 실주행·실승차(BACKLOG §2 「E43 M5 …안드로이드」 행)다.

## 1. 모듈

```
android/
  app/   Jetpack Compose 화면 + 플랫폼 서비스([3]·[4]). 패키지 space.dodoplanet.gildongmu
         location/  현재 위치 공유 스토어(LocationStore: 캐시·권한·정밀도·게이트 취득, GMS 무의존 — GPS 층) · 앱 층 좌표 진입점 EffectiveLocation(수동 > GPS, 판정 38 소스 가드) · 수동 위치(ManualLocationStore·ManualLocationJudge·ManualLocationRoute·ManualLocationPicker{ViewModel,Screen}) · 표시줄(CurrentAddressStore·LocationBar = 버튼) (M2 spec §4·§12-4·§13)
         directions/ 길찾기(M3) · 끝점 검색 모델 EndpointPicker(길찾기 폼과 수동 지정 화면이 공유, spec §13-3) · 브리핑 역 작업 메뉴 BriefingStations(E45)
         a11y/      접근성 기본형(mergedRow·landingTarget·AppScreenScaffold·StatusLine) · 앱 통지 큐 AppNotices(화면 StatusLine이 한 문장으로 병합·RESUMED 소유자 claim, spec §13-5) · 결과 진동 Notice.haptic/LocalResultHaptics(§14-3)
         settings/  설정(SettingsStore 단일 소유자·순수 localeOverride/settingsRows·선택 다이얼로그·정보 출처·SettingsAction · 첫 착지 행 SettingsRoute(focusRow)) — 언어는 AppConfig.localized/localizedApp 한 경로(spec §14)
         nearby/    내 주변 허브·공통 껍데기(NearbyScreenViewModel = :kit NearbyLoadCore 소비)·kind 조립기 10종(NearbyKinds)·payload(NearbyPayloads·AroundPayload)·문장 조립(NearbyLines·DomainLines·WalkInfraLines·ConditionsLines·SceneLines)·본문(NearbyKindScreen·PlaceListBodies·WalkInfraBody·ConditionsBody·SceneSection — 자동 펼침 SceneAutoSection·버튼형 SceneButtonSection(안내 시트 주변 확인, M4b)) (M2 spec §3-4~3-9·§5·§12-1·§12-2)
         guide/·audio/ 도보 실시간 안내·톤(M4, 정식 기능) · 자동차는 같은 모델의 sessionKind=car 세션 + guide/ui/CarGuideStartButton · 대중교통 세션 guide/TransitGuideModel + guide/ui/Transit*(M5) · 여정 guide/JourneyPlan + guide/ui/JourneySheet(B26) · 안내 중 변경의 길찾기 폼 동기화 채널 GuideFormSync · 시트를 접고 여는 스택 push 왕복 guide/ui/GuidePlaceNav(장소 상세)·WeightSettingsNav(설정 체중 칸) (M4b·E31) · 장소 상세의 안내 중 목적지·경유지 버튼 guide/ui/GuideHereButtons · 시트 첫 정보 행 착지 상태 머신 guide/ui/GuideSheetLanding + 커서 노드 관찰 A11yFocusObserver (E57) · 백그라운드 음성 안내(E53 — 채널 술어·대기 칸은 :kit, 게시는 WalkGuideModel.post, 발화 토큰은 audio/TtsGuideSpeaker) · 앱 시작 시 새 소식 공지(길동무 3 공지 미러, 키 releaseNoticeV3) guide/ui/ReleaseNoticeSheet · 채팅 답변 듣기 재생기 audio/ChatTtsPlayer(기기 TTS 우선·/api/tts 폴백) · chat/ 채팅(M6) · search/ 검색 · speech/ 받아쓰기 · nav/ 탭·스택 골격 · i18n/·net/·storage/ 앱 층 공통
         place/     장소 상세(Place JSON 라우트 + PlaceDomain·영업시간·외부 지도 열기 판정·도메인 섹션·역 자동 섹션 5종(StationLines·StationSectionsView)·무장애 섹션) (M2 spec §3-2·§12-3) · 역 레이아웃 순서 정본 PlaceLayout·경유역 전화 저장소 StationPhoneStore·경유역 라우트 PlaceDetailRoute.ofTransitStop (E44) · 역 전화 단일 창구 callStationPhone (E45)
  kit/   순수 Kotlin/JVM, iOS GildongmuKit의 미러([2] 판정 계층). 패키지 space.dodoplanet.gildongmu.kit
         Models/*.swift → kit/.../kit/models/*.kt (하위 패키지 space.dodoplanet.gildongmu.kit.models)
  kit/mirrors/{foundation,core,guide}.json   미러 등록부(§5)
  scripts/messages-to-kit-strings.mjs         :kit 문자열 카탈로그 생성(§6)
  scripts/messages-to-android-strings.mjs     :app res/values(-lang)/strings.xml 생성(§6 앱 문자열)
  scripts/check-release-manifest.mjs          APK 병합 매니페스트 계약 검사(§7)
  scripts/play-upload.mjs                     Play 내부 테스트 트랙 업로드(골격, 기본 드라이런)
  i18n/{arg-order.json,android-extra/}         ko 위치 인자 잠금 · 안드로이드 전용 키
```

**화면 패키지 규약**(병렬 세션 소유권): 화면은 하위 패키지 하나씩 — `search/`·`place/`·`nearby/`·`directions/`·`chat/`. 탭·스택 골격은 `nav/`(`AppRoot`가 하단 탭 4개 + 단일 `NavHost`; 탭 순서는 기본 채팅 맨 앞이고 실험판만 설정 「탭 순서」로 바꾼다(E68, 게이트 `AppConfig.experimentalTabOrderEnabled`, 그래프 시작 탭은 액티비티 저장 상태 동안 고정: spec `2026-12-05-and-tab-order-design.md` §2.3). 새 화면은 자기 패키지에 `@Serializable` 라우트를 두고 `AppRoot`의 `NavHost`에 **등록 한 줄**만 더한다. 병렬 세션을 다시 열 때 파일 소유권은 병렬 계획 §2 표를 따른다(웨이브 0~3 세션은 2026-09-17 전부 종료). 내비게이션은 `navigation-compose` 2.x(탭별 백스택 `saveState/restoreState`) — Navigation 3는 탭별 백스택을 위해 상태·내비게이터·데코레이터를 앱이 소유해야 해서 택하지 않았다(M2 spec §10).

- `:kit`은 **안드로이드 의존이 0**이다. `import android.`·`import androidx.`가 한 줄이라도 들어오면 `KitPurityTest`가 빨개지고, `kit/build.gradle.kts`에 안드로이드 플러그인·의존성을 더해도 같은 테스트가 잡는다. 저장·네트워크·시계처럼 플랫폼이 필요한 것은 인터페이스(`HttpTransport`·`KeyValueStore`)로 두고 `:app`이 구현한다(D5 경계).
- 길찾기 주소 요청은 `DirectionsAddressState`가 측위 전부터 소유한다. 초기 진입·재선택·경로 조회 모두 같은 요청을 주소 커밋까지 전달하고, 필드 변경은 작업과 요청을 함께 취소한다. 언어 변경은 주소 상태를 초기화하며 이전 요청의 종료는 최신 로딩을 건드리지 않는다. 회귀 검증은 Kit `DirectionsAddressStateTest`와 앱 `DirectionsAddressTest`다.
- 빌드 구성은 셋(iOS Debug/Release/Experimental 미러): `debug` · `release` · `experimental`. 실험판은 applicationId `space.dodoplanet.gildongmu.dev`, 표시 이름 "길동무 실험"(`app/src/experimental/res/values/strings.xml` — 스크린 리더 사용자의 유일한 구분 수단이라 반드시 유지), 아이콘 배경색 구분. 코드 게이트는 `AppConfig`의 `BuildConfig.EXPERIMENTAL` 플래그(현재 탭 순서·결과 진동 설정 행·모든 구간 보기와 자동 넘김(E97))이고, 검증되면 플래그 선언째 지운다. 자동차·대중교통 안내와 여정(M5)은 실험 플래그 없이 정식 구성에 들어왔다. 매니페스트 항목도 게이트의 일부다 — 실험 기능 전용 권한·서비스는 `src/experimental/AndroidManifest.xml`에 두고, 졸업 때 코드 게이트와 함께 `src/main`으로 승격한다.

## 2. 환경

| 항목 | 값 |
|---|---|
| JDK | 21 (`gradle/gradle-daemon-jvm.properties`가 데몬을 21로 고정하고 없으면 foojay가 `~/.gradle/jdks`에 내려받는다. 기계 경로는 어디에도 없다) |
| Android SDK | `~/Library/Android/sdk` (platform-tools 37 · platforms;android-37.2(compileSdk) · platforms;android-36 · build-tools;36.0.0). 위치는 `ANDROID_HOME`으로 알린다 |
| Gradle | 9.7.1 (wrapper) · AGP 9.4.0(built-in Kotlin — 내장 KGP 2.2.10이 같은 클래스패스에서 2.4.20으로 올라가 :kit·:app이 한 컴파일러를 쓴다, `./gradlew buildEnvironment`로 확인) · Kotlin 2.4.20 · Compose BOM 2026.09.00 · kotlinx.serialization 1.11.0 · coroutines 1.11.0 (`gradle/libs.versions.toml`) |
| minSdk / targetSdk / compileSdk | 31 / 36 / 37.2 (Compose 1.12가 37 이상을 요구. D8의 min·target은 그대로) |

```bash
export ANDROID_HOME=~/Library/Android/sdk
export PATH="$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin"   # adb · android(공식 CLI 1.0)
cd android
./gradlew :kit:test                         # 판정 계층 테스트(fixture 포함)
./gradlew :app:testDebugUnitTest            # 화면 상태 머신·언어·소스 가드(JVM)
./gradlew :app:connectedDebugAndroidTest    # 실기기 접근성 검사 레인(ATF) — adb 연결 시에만
./gradlew :app:assembleDebug                # 정식 번들 디버그 APK
./gradlew :app:assembleExperimental         # 실험판 APK (…gildongmu.dev, "길동무 실험")
./gradlew :app:assembleRelease              # 미서명 릴리스(스토어 업로드는 Play App Signing, 계정 개설 뒤)
adb install -r app/build/outputs/apk/experimental/app-experimental.apk
adb exec-out timeout 10 uiautomator dump /dev/tty   # 접근성 트리(스크린 리더가 읽는 구조)
./gradlew --stop                            # 끝나면 데몬을 내린다(16GB 머신)
```

**무거운 게이트는 머신 전역 락 안에서 돈다** — 절차는 §7. Gradle 워커는 `gradle.properties`가 2로 묶어 두었다.

### 실기기 도구 — 구글 공식 `android` CLI(우선) · `adb`(폴백)

`android` CLI는 `cmdline-tools/latest/bin`에 있다(위 PATH). 실기기 작업은 `adb exec-out uiautomator dump`보다 이것을 먼저 쓴다 — 접근성 트리를 JSON으로 주고(`contentDesc`·`interactions`·`state`·`off-screen`), 공식 문서 검색이 붙어 있다. 사용 전 `.claude/skills/android-cli/references/interact.md`를 읽는다.

| 명령 | 용도 |
|---|---|
| `android install --apks=<apk>` | APK 설치(증분 배포, adb보다 빠름). `adb install -r`는 폴백 |
| `android run --apks=<apk> [--activity=…]` | 빌드·배포·실행 |
| `android layout [--pretty] [--full] [--flat] [-o file]` | 화면의 접근성 트리 JSON. `--full`은 비상호작용·숨김 요소까지. `uiautomator dump`는 폴백 |
| `android screen capture [--annotate] -o <png>` | 스크린샷(`--annotate`는 요소 번호·경계 상자). WebView·애니메이션으로 `layout`이 실패할 때 |
| `android docs <키워드>` | 공식 Android 문서 검색(API·마이그레이션·모범 사례) |
| `android skills add <id> --agent=claude-code,codex --project=.` | 공식 Android 스킬 설치. **worktree마다** `android skills add android-cli navigation-3 testing-setup adaptive styles edge-to-edge play-policy-insights --agent=claude-code,codex --project=.`로 두 에이전트를 명시한다. 생성물 `.claude/skills/`·`.agents/skills/`는 `.gitignore`에 있어 커밋되지 않는다 |

### 화면 읽기 프로그램 자동 점검 — 한소네 점자, 가상 기기 톡백

두 화면 읽기 프로그램은 같은 화면을 다르게 읽는다(한소네는 낭독용 이름과 화면 글자를 이어 붙인다, A75·A77). 한쪽 결과로 다른 쪽을 대신하지 않는다.

- **한소네 7 점자 흐름**: `H7_SCRIPTS=~/.claude/skills/hansone-control/scripts python3 android/scripts/hansone-smoke.py [검색어]`. 점자 키를 주입하고 점자·화면 출력 기록으로 검색 → 장소 상세 → 길찾기 → 도보 안내 → 제목 메뉴 → 안내 종료를 판정한다. 키 주입 도구 `h7.py`와 기기 조작 규칙은 `hansone-control` 스킬에 있다. 한소네가 터미널 모드(화면 읽기 프로그램의 점자 단말)이면 종료 코드 2로 거절한다. 이동 키는 출력이 나온 뒤 0.35초 동안 새 줄이 없으면 바로 다음 키로 가고, 출력이 없으면 1.8초까지 기다린다(출력 지연 실측: 중앙값 0.45초, 최대 0.97초). 조회·화면 전환이 따르는 키는 정한 시간을 다 기다린다. 한소네에는 `uiautomator dump`·`android layout`을 쓰지 않는다. 전 구간 실행은 4분쯤 걸리고(2026-12-17 실측 338초 → 229초), 중간에 끊겨 안내가 남았으면 `--cleanup`으로 끝낸다. adb 서버가 뜨다 죽는 날은 `adb shell true`가 성공할 때까지 되풀이한 뒤 같은 명령 줄에서 이어 실행한다.
- **한소네에서 두 칸 사이를 건너는 키**(B30, 2026-11-24 한소네 7 실측): 칸을 바로 건너는 전용 키는 없다. 로터를 「제목」 단위로 바꾸고(백스페이스-스페이스-엔터-5-6점을 「제목」이 나올 때까지) 백스페이스-스페이스-엔터-4점을 누르면 왼쪽 칸에서 오른쪽 칸 첫 제목(검색 「장소」)으로 한 번에 간다. 화면에 보이는 제목으로만 가므로(스크롤 아래 「주소」 제목에는 「다음 제목 없음」) 오른쪽 칸은 제목으로 시작해야 한다. 스페이스-1-2-3점·4-5-6점은 칸이 아니라 화면 전체의 처음·끝이고, F3은 다음 컨트롤이다.
- **한소네 작업 메뉴(사용자 지정 액션)**: 로터 단위를 「작업」으로 바꾸면 연다(단위 다음 백스페이스-스페이스-엔터-5-6, 이전 …-2-3; 단위 차례는 문자 → 단어 → 줄 → 단락 → 제목 → 컨트롤 → 링크 → 작업). 항목 이동은 …-4(다음)·…-1(이전), 실행은 …-1-4이고 목록 끝은 「활성화」(누르기)다. 실행하면 항목 커서가 처음으로 돌아간다. 장소 줄 메뉴 대본은 `android/scripts/hansone-and-rows.py [--only search|subway|around|english]`(앱 언어만 바꿔 영어 줄을 관측하고 원상 복구한다). 기기는 병렬 세션이 함께 쓰므로 점검 한 번을 기기 락 하나 안에서 처음부터 끝까지 돈다(나눠 잡으면 사이에 다른 세션이 앱을 다시 깔거나 커서를 옮긴다).
- **가상 기기 톡백 낭독**: `python3 android/scripts/talkback-speech.py on|tab [횟수]|since <초>`. 톡백이 음성 합성기로 넘긴 문장을 logcat에서 읽는다. 준비는 한 번이다.
  1. `sdkmanager "emulator" "system-images;android-35;google_apis_playstore;arm64-v8a"`, `avdmanager create avd -n gildongmu-talkback -k <그 이미지> -d pixel_7`, `emulator -avd gildongmu-talkback -no-window -no-audio`. Play 스토어 이미지에 톡백이 들어 있다.
  2. 톡백 설정 → 고급 설정 → 개발자 설정 → Log output level을 VERBOSE로 바꾼다(루트가 없어 화면에서만 바뀐다. 톡백을 끈 채 `uiautomator dump`로 좌표를 읽어 누른다).
  3. `pm grant com.google.android.marvin.talkback android.permission.POST_NOTIFICATIONS`. 주지 않으면 권한 창이 화면 위에 남는다.
  - ⚠ **톡백 쓸기 제스처는 주입되지 않는다**(`input swipe`, 톡백 키보드 단축키 Alt+방향키 모두 무반응). 이동은 탭 키뿐이라 조작 대상만 지나고 본문 글줄의 읽기 순서는 판정하지 못한다. 화면 조작은 톡백을 끈 채 좌표로 하고, 읽을 자리에서 톡백을 켠다.
  - 한글은 `input text`로 들어가지 않는다(영문 자판 글쇠로 바뀌어 들어간다). 가상 기기는 화면 없이 띄우면 위치를 잡지 못했다(`emu geo fix` 뒤에도 「위치를 확인할 수 없습니다」) — 거리가 붙는 줄의 낭독은 아직 확인하지 못했다.
  - 한소네가 USB로 함께 물려 있으면 adb 서버가 수시로 죽는다(`libunwind: stepWithCompactEncoding`). 명령은 다시 서버를 띄워 통과하지만 느려진다.

## 3. 이식 관용구 (Swift → Kotlin)

정본은 **Swift**다. 웹 TS 판과 공유 fixture로 교차 검증하고, Kit 테스트(`ios/GildongmuKit/Tests/GildongmuKitTests/<이름>Tests.swift`)를 `kit/src/test/.../<이름>Test.kt`로 함께 옮긴다(fixture 없는 것도 테스트는 있다). 파일 이름은 Swift를 따른다(`Coverage.swift` → `Coverage.kt`).

| Swift | Kotlin | 비고 |
|---|---|---|
| `public struct X: Codable, Sendable, Hashable` | `@Serializable data class X(...)` | 직렬화는 `KitJson`(`ignoreUnknownKeys`, `explicitNulls = false`) 하나로 통일 |
| `let name: String?` (옵셔널 필드) | `val name: String? = null` | 없는 키 = null. 기본값을 두어 생성도 편하게 |
| `public enum E: String { case a, keepLeft }` | `enum class E { a, keepLeft }` + `val rawValue get() = name` + `companion fun fromRawValue(raw): E?` | **엔트리 이름을 Swift raw 값 그대로** 둔다(직렬화 문자열이자 fixture 표기, 대문자 변환 금지). raw가 이름과 다르면(`no_stepfree_route`) 생성자 인자 `rawValue` |
| `enum E { case ok(T), failed }` (연관값) | `sealed class E { data class Ok(...) : E(); data object Failed : E() }` | 케이스는 타입이라 PascalCase. Swift `.empty`(nil 충돌 회피 이름)도 `Empty` |
| `init(from decoder:)` 커스텀 | `@Serializable(with = XSerializer::class)` + `KSerializer<X>`가 `JsonDecoder.decodeJsonElement()`로 읽기 | 예: `ChatModels.kt`·`NearbyModels.kt`·`WalkInfraModels.kt`(제네릭) |
| `flatMap(E.init(rawValue:))` 전방 호환 디코딩 | `@Serializable(with = LenientXSerializer::class) val action: E? = null` | 모르는 문자열은 실패가 아니라 null(`models/LenientEnums.kt`) |
| `public let fooBar = 40.0` | `const val fooBar = 40.0` | **식별자는 camelCase 그대로**(세 플랫폼 grep이 통하게). Kotlin 예약어(`object`)만 개명하고 등록부 `note`에 적는다 |
| `func f(_ x: [A], bucket: String?)` / `func f(_ x: [A], region: String?)` (라벨 오버로드) | `filterPlacesByBucket` / `filterPlacesByRegion` | Kotlin은 인자 이름으로 오버로드 못 한다 — 웹 이름을 따른다 |
| `s.split(separator: ">")` | `s.split('>').filter { it.isNotEmpty() }` | Swift는 빈 조각을 버린다(Kotlin은 남긴다) — 끝 구분자가 있으면 "마지막 조각"이 빈 문자열이 되어 판정이 갈린다(`StationPhone.kt` `stationLayoutKind`) |
| `Double.truncatingRemainder(dividingBy:)` | `%` | 부호 규약 같다 |
| `x.isFinite`, `accuracy > 0` 가드 | `x.isFinite()`, `!(accuracy > 0)` | NaN 비교는 false라 Swift와 같은 식으로 쓰면 결과도 같다 |
| `String(format: "%.4f", v)` | `String.format(Locale.ROOT, "%.4f", v)` | 로케일을 반드시 ROOT로(소수점 `,` 지역) |
| `String(Double)` | `Double.toString()` | 정수는 "1.0"이 남는다(Swift와 같은 함정) — `formatDistance`가 정수 분기를 따로 둔다 |
| `unicodeScalars.last` | `codePointBefore(length)` / `codePoints()` | UTF-16 단위 `last()` 금지 |
| `Character.isLetter \|\| isNumber` | `Character.isLetterOrDigit(codePoint)` | |
| `async let a = …; await a` | `coroutineScope { val a = async { optional { … } }; a.await() }` | `try?`는 `APIError`만 잡는 공용 `optional { }`(`APIClient.kt`, internal). `runCatching`은 suspend 블록·`async` 안에서 금지(취소를 삼킨다) — 동기 파싱(`Coverage`·`Localization`의 리소스 로드)은 무방 |
| `init(from:)`의 `container.decode(_:forKey:)` | `obj.required("k")`·`requiredString`·`requiredInt`·`requiredArray`·`asObjectOrThrow` (`models/JsonSupport.kt`) | **커스텀 serializer가 던지는 것은 `SerializationException`뿐**이다 — `Map.getValue`(NoSuchElementException)는 `APIError` 분류를 뚫어 "조회 실패"가 크래시가 된다. 판별자(`type`·`status`) 부재는 throw, 미지 값은 전방 호환 갈래 |
| `timeout: TimeInterval?`(초) | `timeoutMs: Long?`(밀리초) | `HttpTransport`·`APIClient.get`의 단위. 구현이 무엇을 던지든(`IOException`·`withTimeout`·런타임 예외) `APIClient`가 `APIError.Network`로 접고 바깥 취소만 통과시킨다 |
| `Date`·`TimeInterval` | `Double` 초(Swift와 같은 단위) | 판정 함수는 시각을 인자로 받는다. `System.currentTimeMillis()`를 :kit 안에서 부르지 않는다 |
| 거리 | 미터 `Double`/`Int`(Swift와 같은 필드 타입 그대로) | `formatDistance`만 지난다(소수 km 직접 조립 금지) |
| `Bundle.module.url(forResource:)` | `X::class.java.getResourceAsStream("/name")` | 리소스는 `kit/src/main/resources/` |
| `#filePath` 5단계 상위 fixture 로딩 | `Fixtures.shared("x.json")` / `Fixtures.kit("x.json")` (§4) | |
| `func f() -> (a: A, b: B)` (튜플 반환) | `data class <함수명 PascalCase>Result(val a: A, val b: B)` | 예: `deriveCourse` → `DeriveCourseResult`. 필드 이름은 튜플 라벨 그대로 |
| `CLLocation`의 `-1` = 무효(`horizontalAccuracy`·`speed`·`course`) | `Location.hasX()`가 false면 **`-1.0`을 넘긴다** | 판정 함수의 `> 0`·`isFinite` 가드가 Swift와 같이 무효로 거른다. null 인자를 새로 만들지 않는다(시그니처가 Swift와 갈린다) |

### 화면 관용구 — 작업 메뉴 순서·push 왕복 상태

- **접근성 사용자 지정 액션(`customActions`)은 목록 순서 그대로 노출된다.** iOS가 로터 액션을 역순으로 선언하는 것은 SwiftUI 빌더 고유 함정이라 옮기지 않는다(채팅 산문 블록·E45 브리핑 선례). 액션 목록은 순수 함수로 만들어 JVM이 길이·순서를 잠근다(`briefingCustomActions`).
- **상태에 따라 남거나 바뀌는 버튼은 호출 자리를 하나로 둔다.** `when` 갈래마다 같은 버튼을 부르면 Compose가 갈래 전이(조회 중 → 실패 → 재시도)에서 노드를 새로 만들어 쥐고 있던 포커스가 떨어진다. 문장만 `if`로 앞에 두고 버튼은 한 자리에서(`RouteRows.kt` `TransitRequeryRows`, E50).
- **안내 시트(`ModalBottomSheet`, 자기 윈도) 안의 다단 화면은 같은 시트 안의 페이지 전환이다**(도보·자동차 조망·다른 경로·끝점 검색, M4b). 시트 위에 시트를 또 올리지 않는다. 스택 화면(장소 상세·설정)이 필요하면 시트를 접고(띠바 착지 1회 억제) push하고, **push한 그 엔트리 id**가 백스택에서 빠지면 시트를 다시 연다(`guide/ui/GuidePlaceNav.kt`·`WeightSettingsNav.kt`) — 타입 조회(`getBackStackEntry<Route>()`)는 다른 탭 스택의 같은 화면을 잡아 오판한다. 재개하지 않는 갈래(그 사이 세션 종료)도 착지 표식을 함께 지운다.
- **시트 윈도와 밑 탭 화면은 둘 다 RESUMED라 앱 통지(`AppNotices`) 소유자가 둘이 된다.** 시트 안에 재사용 화면의 `StatusLine`이 들어오면 `LocalModalOpen = true`로 감싸고(M4b 끝점 검색 페이지), 밑 탭 화면 쪽은 `AppRoot`가 시트가 펼쳐진 동안 `NavHost`를 `guideSheetShowing()`으로 감싼다(통지는 시트를 접은 뒤 밑 화면이 읽는다). ⚠ 화면 안에서 `LocalModalOpen`을 공급할 때는 **바깥 값과 OR**한다(`dialog != null || LocalModalOpen.current`) — 자기 값으로 덮으면 시트 뒤에서 통지를 집는다(`GuideSheetModalGuardTest`가 전수로 잠근다). 시트는 IME를 밀어 올리지 않으므로 입력 페이지 루트에 `imePadding()`.
- **안내 시트의 첫 착지는 첫 정보 행이다**(E57, `GuideSheetLanding` 한 입구 `request(note, expectsSystemPlacement)` — 시스템 배치 인자는 기본값 없음): 경로 조회와 안내 TTS가 끝난 뒤 앉는다. 안드로이드는 안내 문장이 TTS 한 채널이라 끝을 발화 완료 콜백으로 직접 안다(`WalkGuideModel.announcementsSettled`, iOS 게시 장부 불요). 배경 판정은 대입 시점의 앱 상태다 — 배경에선 프레임 시계가 멈춰 컴포지션 효과가 전환을 보지 못한다. ⚠ **Compose 1.12의 접근성 초점 이벤트엔 노드 이름이 실리지 않는다** — 커서가 앉은 행은 이벤트 시점에 노드 제공자의 `findFocus`로 초점 노드를 얻어 리소스 id(`testTag` + 조상 `testTagsAsResourceId`)로 가린다(`A11yFocusObserver`). ⚠ 입력 초점 이동은 못 잡는다 — Compose 1.12는 내부 노드 사이 입력 초점 이동에 `TYPE_VIEW_FOCUSED`를 보내지 않아 한소네 키보드 모드(터치 탐색이 꺼지면 접근성 초점 이벤트가 0건) 이동은 대기 취소로 세지 않는다(실기기 판정 행). 낭독 문장으로 가르면 늘 빈 문자열이라 소실 복구가 죽는다(세 리뷰 독립 수렴). 렌더 조건과 착지 판정은 `sheetRowExists` 한 함수를 읽는다.
- **시트를 접었다 펴도 남아야 하는 화면 상태는 앱 수명 세션이 든다**(`GuideSession.sceneLookup(slot, anchor)`) — 시트 콘텐츠는 최소화로 컴포지션을 통째로 떠난다(iOS 루트 시트 파괴와 같다). 그 사이 끝난 비동기의 결과 착지는 소비된 것으로 둔다(돌아온 시트의 진입 착지와 두 번 갈리지 않게).
- **스택 push로 목적지가 컴포지션에서 내려가면 `remember` 상태는 사라진다**(iOS `NavigationStack`은 루트 `@State`가 산다). 돌아왔을 때 보던 자리가 남아야 하는 상태(펼침)는 `rememberSaveable`, 착지는 엔트리 복귀 슬롯(`ReturnFocusViewModel`) + 그 줄의 `mergedRow(focus)`.

### 안내 음성 채널 — TTS 하나와 E53 술어 매핑

안드로이드 안내 문장은 TalkBack 통지가 아니라 앱 TTS(`TtsGuideSpeaker`) 한 채널이다(M4 spec §5-3). iOS 채널 술어(`:kit` `guideSpeechChannel`)는 이렇게 읽는다: `voiceOver` = **전경 직접 발화**(종전 `QUEUE_FLUSH`, 새 문장이 말하는 중인 안내를 끊는다), `device` = 백그라운드 행동 문장이 지나는 대기 칸(`DeviceSpeechQueue`, 말하는 중이면 한 칸 대기, `.high`·임박만 선점), `drop` = 백그라운드 주기·상태 문장과 토글 끔(효과음 + 복귀 상환). **잠금과 다른 앱은 같은 백그라운드다**(위원장 판정 2026-10-02 — 종전 "화면 꺼짐이면 전부 말함" 축 `isInteractive`는 지웠다). 가청 인자는 미디어 볼륨 0이 아닌가, 대기 칸의 `voiceOverRunning`은 늘 참(전경 채널은 늘 들린다 — 거짓이면 복귀 인계가 꺼져 순서가 뒤집힌다). 채팅 듣기는 기다리지 않는다: 안내가 오디오 포커스(MAY_DUCK)를 잡는 순간 `ChatTtsPlayer`가 스스로 멈춘다. 대기 칸의 "지금 이 칸의 문장"은 발화 토큰(utteranceId 수)으로 가르고, 새 발화가 끝나지 않은 발화를 끊으면 `TtsGuideSpeaker.onInterrupted`가 `superseded`로 알린다(엔진이 거절했으면 알리지 않는다). 옮기지 않은 것: 인터럽션(통화 등) 때 안내 TTS를 끊고 갚는 iOS ⑩ — 실기기 판정 뒤. iOS와 달라지는 자리(E62·E63 이식): 전경 발화가 늘 앞 문장을 끊으므로 `highPriority`(복귀 문장 등)의 실효는 백그라운드 대기 칸 선점뿐이고, 전경 복귀 상환이 상태 행이 비었을 때 마지막 안내로 대신하는 것은 안드로이드 고유라 이미 들어선 스텝이면 회전 문장을 뗀 문장(`currentGuidance`)을 쓴다.

### JDK API 표면은 Android 12(API 31)까지

`:kit`은 JVM 21에서 테스트되지만 실행은 minSdk 31 기기다. 안드로이드 lint `NewApi`는 JVM 모듈을 보지 않으므로 어느 게이트도 못 잡는다 — **API 33에서 추가된 JDK 오버로드를 부르지 않는다**: `URLEncoder.encode(String, Charset)`(→ `encode(s, "UTF-8")`), `InputStream.readAllBytes()`(→ Kotlin `readBytes()`), `String.repeat`류 Java 11+ 문자열 API(→ Kotlin stdlib). 의심되면 Android SDK 문서의 "Added in API level"을 본다(실사고: `URLEncoder.encode(value, Charsets.UTF_8)`가 리뷰에서 잡혔다).

### 정규식 함정

- **문자 클래스 안 `[`는 반드시 `\[`로 이스케이프한다**(`[(\[]`). Java도 Swift(ICU)처럼 `[[]`를 중첩 집합으로 읽어 웹(JS)만 초록이고 Kotlin·iOS만 전량을 놓친다(CLAUDE.md 함정). 공유 fixture를 Kotlin에서도 돌리는 것이 유일한 검출 수단이다.
- `\b`는 한글·한자를 word character로 본다(웹·Swift와 같다). CJK 직결 꼴에는 부정 전방탐색을 쓴다(`Format.kt`).
- 전방·후방탐색(`(?<!키즈)카페`)은 Java에서 그대로 통한다.
- **단축 클래스 `\d`·`\s`·`\w`·`\h`(대문자 포함)는 쓰지 않는다** — JVM은 ASCII, 기기(ICU)는 유니코드로 읽어 전각 숫자·전각 공백에서 결과가 갈리는데 JVM 테스트는 초록이다. 명시 클래스(`[0-9]`·`[$REGEX_SPACE_MEMBERS]`(Swift 공백 뜻, `SwiftSemantics.kt`)·`[A-Za-z0-9_]`)만 쓴다. `RegexPortabilityTest`가 :kit 소스를 스캔한다.
- **유니코드 프로퍼티 클래스 `\p{…}`는 두 엔진 동치를 전수 실측한 일반 카테고리(`Z`·`N`·`Nd`·`L`·`Nl`·`M`·`Pc`)만 쓴다** — POSIX 계열(`\p{Alpha}`·`\p{Punct}`·`\p{Digit}` 등)은 JVM이 ASCII, ICU가 유니코드로 읽어 약칭 클래스와 같은 함정이다. POSIX 괄호식 `[[:alpha:]]`(JVM은 문자 집합 `{:,a,h,l,p}`로 읽는다)와 중괄호 없는 `\pL`(Apple ICU는 컴파일 오류)도 쓰지 않는다. 새 카테고리는 실측한 뒤 `RegexPortabilityTest` 허용 목록에 더한다.
- 정규식은 raw string `"""…"""`에 쓴다(일반 문자열이면 `\\[`처럼 이중 이스케이프가 필요해 읽기 어렵다).
- KDoc·주석 안에 `/*`를 쓰지 않는다 — Kotlin은 **중첩 블록 주석**이라 `/api/*` 같은 경로 하나가 주석을 열어 파일 전체를 삼킨다(실사고: `APIClient.kt` "Unclosed comment").

### 컴파일 규율

`:kit`은 `allWarningsAsErrors`다. 경고 하나가 곧 빌드 실패이므로 미사용 변수·불필요한 캐스트를 남기지 않는다. `ExperimentalSerializationApi`(`descriptor.nullable` 등)는 `@OptIn`으로 명시한다.

## 4. fixture 로더 (`kit/src/testFixtures/.../Fixtures.kt`)

```kotlin
val cases = Fixtures.sharedJson("korea-boundary-cases.json", BoundaryCaseFile.serializer()).cases  // src/lib/__tests__/fixtures/
val places = Fixtures.kitJson("places.json", PlaceSearchResult.serializer())                     // ios/GildongmuKit/Tests/GildongmuKitTests/Fixtures/
val lines = Fixtures.kit("chat-stream.ndjson").lines()                                            // 원문
```

- 저장소 루트는 `:kit build.gradle.kts`가 넘기는 `gildongmu.kitDir`에서 위로 올라가 `package.json` + `ios/GildongmuKit/Package.swift`가 있는 곳. 못 찾거나 파일이 없거나 비면 **실패한다**(조용히 통과하지 않는다).
- ⚠ `:kit` 테스트는 모듈 밖 파일(두 fixture 디렉터리, Swift·TS 소스 드리프트 가드, `messages`)을 읽어 Gradle이 그 변경을 모르므로 `kit/build.gradle.kts`가 `outputs.upToDateWhen { false }`로 늘 다시 돌린다(없으면 판정표만 고친 실행이 `:kit:test UP-TO-DATE`로 건너뛰어 게이트가 초록으로 남는다). `:app` 테스트(같은 로더·`Fixtures.repoRoot` 소스 가드)는 아직 그 설정이 없다: 모듈 밖 파일만 바꾼 뒤 `:app` 게이트를 볼 때는 `--rerun-tasks`로 돌린다.
- fixture 모양은 테스트 파일 안의 `@Serializable private data class`로 그때그때 선언한다(Swift 테스트의 `private struct … Decodable`과 같은 자리).
- 두 fixture 디렉터리는 **읽기만** 한다. 틀렸다고 판단되면 고치지 말고 코디네이터에 보고한다(웹·iOS 테스트도 같이 바뀌어야 한다).
- 네트워크 계층 테스트는 `stubbedClient { url -> HttpResponse(status, body) }` / `StubTransport`(경로 판정은 `pathOf(url)`·`queryOf(url)`), 저장소는 `InMemoryKeyValueStore` — 로더와 함께 `kit/src/testFixtures`에 있어 `:app` 테스트(`testFixtures(project(":kit"))`)도 같은 것을 쓴다(`Fixtures.repoRoot`로 소스 가드의 스캔 루트를 잡는다).

## 5. 미러 등록부 갱신법 (`kit/mirrors/<그룹>.json`)

자기 그룹 파일만 고친다. 형식:

```json
{ "swift": "TransitGuide.swift", "status": "ported",
  "kotlin": "android/kit/src/main/kotlin/space/dodoplanet/gildongmu/kit/TransitGuide.kt",
  "test":   "android/kit/src/test/kotlin/space/dodoplanet/gildongmu/kit/TransitGuideTest.kt",
  "note":   "이름 변경·미이식 함수·경계 판정 같은, 다음 사람이 모르면 틀리는 것" }
```

- 상태는 `pending`(아직) → `ported`(kotlin 경로 실재, test 있으면 그것도) 셋 중 하나이고 `excluded`는 3건뿐이다(AudioSignalProtocol·Localizable.xcstrings·GuideAudioSession — `mirror-registry.test.ts`가 기대 목록을 잠근다).
- 경로는 **저장소 루트 상대**. 검사는 웹 vitest `src/lib/__tests__/mirror-registry.test.ts`가 매 커밋 돈다(`npm run test:run`): Kit 원본 전수가 정확히 한 등록부에, ported의 경로 실재, iOS에 새 Kit 파일이 생기면 빨강.
- `foundation.json`의 `deferredTests`는 FOUNDATION 테스트 중 CORE/GUIDE 심볼에 걸려 못 옮긴 케이스 목록이다(`blockedBy` = 막는 Swift 파일). 해당 그룹이 그 파일을 이식할 때 함께 옮기고 항목을 지운다 — `blockedBy` 전부가 `ported`인데 항목이 남아 있으면 검사가 빨개진다.
- 부분 이식(한 함수만 다른 그룹 의존)은 `ported`로 두고 `note`에 무엇을 뺐는지 적는다(예: `WalkAction.swift`의 `imminentTone` → GUIDE `RouteGuide.kt`).

## 6. 문자열 카탈로그 (`:kit` i18n)

`kitLocalized("category.food", lang)`는 `kit/src/main/resources/gildongmu-kit-strings.json`을 읽는다. 이 파일은 **생성물**이다:

```bash
node android/scripts/messages-to-kit-strings.mjs          # messages/*.json + ios/i18n/kit-extra → 카탈로그
node android/scripts/messages-to-kit-strings.mjs --check  # 최신 여부
```

iOS Kit 카탈로그와 같은 빌더(`ios/scripts/messages-to-xcstrings.mjs`의 `buildCatalog`)를 import해 만들므로 네임스페이스(`category`·`region`·`route`·`whereAmI`)·ko 위치 인자 순서(`ios/i18n/arg-order.json`)가 iOS와 같고, 지정자만 `%N$@` → `%N$s`다. 복수형은 ICU 블록 `{N, plural, one {…} other {…}}` 문자열 그대로 실려 `formatLocalized`가 푼다(A29). 드리프트 가드 `src/lib/__tests__/android-kit-drift.test.ts`가 (1) 생성물 최신 (2) xcstrings와 값 대응 (3) 국경 링 바이트 동일 (4) 거리 표기 표를 매 커밋 본다. `messages/*.json`을 고쳤으면 iOS 스크립트와 이 스크립트를 둘 다 돌린다.

### 앱 문자열 (`:app`)

`res/values(-lang)/strings.xml`도 **생성물**이다 — 손으로 고치지 않는다. 정본은 `messages/*.json` + `ios/i18n/ios-extra/*.json`의 `ios.` 접두 키(→ `android.*`로 개명해 일괄 도입, 읽기만) + `android/i18n/android-extra/*.json`(안드로이드 전용 키·플랫폼 문안 오버라이드 — 같은 이름이면 android-extra가 이긴다). ios-extra의 비접두 키(웹 키를 덮는 iOS 오버라이드, "iPhone 만보계" 등)는 들이지 않는다.

```bash
node android/scripts/messages-to-android-strings.mjs            # 생성(기존 키 순서 변경은 exit 1)
node android/scripts/messages-to-android-strings.mjs --check    # 최신 여부
node android/scripts/messages-to-android-strings.mjs --update-arg-order   # 호출부 인자 순서를 함께 고친 뒤에만
```

- 값은 iOS 카탈로그와 같은 모양(`%N$s` 위치 지정자 + ICU 복수 블록 원문). 복수형은 `<plurals>`가 아니라 `:kit` `formatLocalized`가 런타임에 푼다 — **인자 있는 문자열은 `appLocalized(res, R.string.x, args)`만** 지난다(`getString(id, args)`·`stringResource(id, args)`·`pluralStringResource` 금지, `LocalizedCallSiteGuardTest`가 잠근다). 인자 없는 것은 `stringResource(id)` 그대로.
- ⚠ **`%%`·`%N$s` 밖의 `%`가 남은 값은 스크립트가 거부한다** — iOS 지정자 `%@`가 원문에 박힌 키(`ios.nearby.subwayEmptyNearest`·`subwayClosed`)가 그대로 들어오면 aapt2 거부 또는 `String.format` 예외다. 그런 키는 android-extra에 **명명 플레이스홀더**로 다시 쓰고 드리프트 테스트의 `INTENDED_DIFFERENCES`에 사유를 적는다(iOS 문안과 다른 모든 `android.X`는 그 목록에 있어야 하고, 목록에 있는데 어느 로케일에서도 같으면 낡은 항목으로 잡힌다).
- 리소스 이름은 키의 `.`→`_`(`search.placeCount` → `R.string.search_placeCount`).
- 언어 판정은 `AppLocale.current(res)` = 각 로케일 파일의 마커 `app_locale`(리소스 해석기가 고른 폴더가 곧 정답). `dataLocale`은 ko 외 전부 en.
- ko 위치 인자 순서는 `android/i18n/arg-order.json`이 잠근다(iOS와 같은 게이트, 개명 키는 `ios.X` 순서와 대조). 드리프트 가드 `src/lib/__tests__/android-strings-drift.test.ts`(최신·arg-order·왕복·리소스 이름·ios-extra 문안 동일(의도된 차이 목록)·거부 키·도입/무시·개명 arg-order).
- 문장은 ViewModel에 **호출 시점 람다**로 주입한다(`SearchStrings`·`NearbyStrings`·`PlaceStrings` — 앱별 언어 변경을 따라간다, JVM 테스트 가능). 거리 풀어쓰기 `spokenDistanceUnits(text, "미터")`는 상태 통지·안내 음성 채널에만 쓴다. 검색·내 주변·채팅의 병합 줄은 거리를 보이는 글자 그대로 한 번만 낸다(A75 판정 ⓐ — 병합 노드에 글자와 다른 낭독 이름을 얹으면 한소네가 이름과 자식 글자를 이어 붙여 줄을 두 번 출력한다, 가드 `RowSpokenDistanceGuardTest`). 낭독 이름은 영문 병기처럼 글자와 달라야 할 때만 준다.

## 7. 게이트 락 절차

Gradle은 가벼운 실행(`--tests` 하나)까지 전부 머신 전역 락 안에서 돌린다. 게이트 끝의 `./gradlew --stop`이 머신의 데몬을 모두 내려 락 밖 실행을 죽이기 때문이다. 락은 병렬 세션 스킬의 `gate-lock.py`이고 `<이름>`은 잠금 보유자로 출력되는 세션 이름이다. 같은 락을 다른 저장소의 안드로이드 세션도 쓴다. 선착순이 아니므로 잘게 여러 번 부르지 말고 묶어서 한 번에 돌린다. 종료 코드 75는 60분 대기 초과이고 출력된 보유자를 확인한 뒤 같은 명령을 다시 돌린다.

1. `export ANDROID_HOME=~/Library/Android/sdk`
2. `python3 ~/.claude/skills/parallel-sessions/scripts/gate-lock.py <이름> -- bash -c 'cd android && ./gradlew :kit:test :app:testDebugUnitTest :app:assembleDebug :app:assembleRelease :app:assembleExperimental :app:compileDebugAndroidTestKotlin; code=$?; ./gradlew --stop >/dev/null 2>&1; exit $code'`
3. `VITEST_MAX_WORKERS=2 python3 ~/.claude/skills/parallel-sessions/scripts/gate-lock.py <이름> -- npm run test:run`
   - androidTest(ATF)는 기기에서만 돈다(`connectedDebugAndroidTest`, 계측 변형은 `testBuildType` 기본값 = debug 하나뿐이라 `androidTestExperimental/` 소스셋은 **돌지 않는다**). 도보 안내 ATF(`guide/GuideSheetA11yTest`)는 `debugSetUi`로 상태만 넣어 전경 서비스를 띄우지 않는다(서비스 선언은 정식 매니페스트에 있어 debug 변형에서도 띄울 수 있다).
   - 기기 테스트의 계약 JSON은 `DeviceFixtures`로 테스트 APK assets에서 읽는다. JVM `Fixtures`의 Mac 저장소 탐색은 기기에서 실패한다. 개별 클래스 필터 실행 뒤에는 XML의 실제 클래스·테스트 수를 확인한다.
   - APK 매니페스트 계약 검사(도보 안내 전경 서비스·권한 존재, 백그라운드 위치 0, 패키지): `node android/scripts/check-release-manifest.mjs android/app/build/outputs/apk/debug/app-debug.apk`(release도 같게, 실험판은 `--experimental`).
4. 판정은 출력이 아니라 종료 코드로 한다(로그는 파일로 받는다. `| tail`로 넘기면 종료 코드가 가려진다). 락은 명령이 끝나면 `gate-lock.py`가 놓는다.
5. 한소네 실기기 점검은 기기 락(`GATE_LOCK_FILE=~/.claude/parallel-sessions/hansone.lock`) 안에서 설치·키 주입만 한다. APK는 게이트 락에서 먼저 빌드해 두고, 두 락을 겹쳐 쥐지 않는다.
