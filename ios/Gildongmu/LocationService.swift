import Foundation
import CoreLocation
import Observation
import GildongmuKit

/// 현재 위치 공유 싱글턴 — 웹 geolocation 모듈 싱글턴(`src/lib/geolocation.ts`)의 iOS 판.
/// 각 화면은 CLLocationManager 직접 생성 금지, 반드시 이 서비스 경유(spec §3).
/// 권한 요청은 "내 주변" 기능 최초 사용 시점(앱 시작 즉시 금지, When In Use만).
@Observable @MainActor
final class LocationService: NSObject, CLLocationManagerDelegate {
    static let shared = LocationService()

    enum LocationError: Error {
        case denied           // 권한 거부/제한
        case reducedAccuracy  // 권한은 있으나 "정확한 위치" 꺼짐(좌표 1~20km 오차)
        case unavailable      // 취득 실패
    }

    /// 저장된 fix. **좌표·정확도·시각을 한 값으로 묶는다** — 셋이 갈라지면 읽는 쪽이
    /// 그 좌표가 40m인지 2km인지 구분할 수 없어, 게이트가 거부한 좌표가 캐시를 통해
    /// "현재 위치"로 승격된다.
    private struct StoredFix {
        let coord: (lat: Double, lng: Double)
        let accuracy: Double
        /// **fix가 실제로 측정된 시각**(수신 시각이 아니다). 수신 시각으로 도장을
        /// 찍으면 나이가 최대 `acceptAge`만큼 과소평가되어 실효 수명이 늘어난다.
        let fixedAt: Date

        var age: Double { -fixedAt.timeIntervalSinceNow }
    }

    private var stored: StoredFix?

    /// 직전 성공 좌표 — 재취득 실패 시에도 보존(새로고침=재조회이지 데이터 포기 아님)
    var lastCoordinate: (lat: Double, lng: Double)? { stored?.coord }

    private let manager = CLLocationManager()
    /// 위치 쪽과 동일하게 배열 — 최초 권한 요청 구간에 동시 호출이 겹쳐도 전부 resume(스칼라면 덮어써 영구 대기)
    private var authContinuations: [CheckedContinuation<Void, Never>] = []

    /// 대기 중인 단발 취득. **세대를 함께 든다.**
    ///
    /// 단일 배열로 두면 소비자마다 다른 타임아웃이 섞인다: 검색(2초)의 타이머가
    /// "내 주변"(8초)의 continuation까지 재개해 **8초를 요구한 취득이 3초 만에
    /// 실패로 판정**된다. 좋은 fix는 모두에게 답이 되므로 성공은 전량 재개하고,
    /// 타임아웃 판정만 자기 세대로 좁힌다.
    private struct PendingFix {
        let epoch: UInt64
        let continuation: CheckedContinuation<(lat: Double, lng: Double), any Error>
    }
    private var pendingFixes: [PendingFix] = []

    // MARK: - 비콘 연속 모드 (거리 추적 전용)

    /// 연속 fix 페이로드. `timestamp`가 있어야 캐시 위치를 가려낼 수 있다
    /// (`startUpdatingLocation()`의 첫 콜백은 흔히 캐시라 앵커가 수백 m 어긋난다).
    struct BeaconFixPayload: Sendable {
        let lat: Double
        let lng: Double
        /// 미터. **음수는 좌표 무효 신호**이므로 소비자가 걸러야 한다.
        let accuracy: Double
        let timestamp: Date
        /// m/s(도플러). **음수는 속도 무효 신호**(CLLocation 계약). 정지 판정이 소비한다.
        /// 여기서는 원값만 싣고 신뢰 판정은 Kit `motionStep`이 한다.
        let speed: Double
        /// m/s. 음수는 무효. ⚠ **음수 여부만으로 신뢰를 판정하면 안 된다** —
        /// `speed = 0.2`인데 이 값이 매우 크면 정지 근거가 못 된다.
        let speedAccuracy: Double
        /// 도(진북 기준). **음수는 무효 신호**(CLLocation 계약).
        /// 최종 접근의 실시간 상대 방향이 소비한다.
        let course: Double
        /// 도. 음수는 무효. ⚠ **음수 여부만으로 판정하면 안 된다** — 120°도 양수라
        /// 통과하고, 그러면 반대 방향을 말한다. 품질 게이트는 Kit `courseStep`이 소유한다.
        ///
        /// ⚠ `course`와 **함께** 싣는다. 하나만 넣으면 방향이 영영 "모름"이 되거나
        /// 소비자가 임의 기본값을 채워 웹과 iOS가 다른 방향을 말한다(spec §3.5).
        let courseAccuracy: Double
    }

    private var beaconFixSink: ((BeaconFixPayload) -> Void)?
    private var beaconErrorSink: ((CLError.Code) -> Void)?
    private var beaconAuthSink: ((CLAuthorizationStatus) -> Void)?
    private var beaconAccuracySink: ((CLAccuracyAuthorization) -> Void)?

    // MARK: - 단발 취득 상태

    /// 단발 취득이 스트림을 켠 상태인지. 비콘과 매니저를 공유하므로 **끄는 쪽이
    /// 서로를 죽이지 않게** 이 플래그로 소유권을 가른다.
    private var isOneShotActive = false

    /// 취득 세대. ⚠ **타임아웃 감시 Task는 비구조 태스크라 성공한 취득의 타이머도
    /// 끝까지 잔다.** 그 사이 새 취득이 시작되면 옛 타이머가 새 취득의 continuation을
    /// 판정해 8초 예산을 임의로 잘라먹는다(새로고침이 정확히 이 경로다). 타이머가
    /// 자기 세대만 판정하게 해 조기 종료·후보 소실·교차 판정을 함께 닫는다.
    private var oneShotEpoch: UInt64 = 0

    /// 이번 단발 취득에서 본 최선 fix(타임아웃 시 반환분).
    private var oneShotBest: StoredFix?

    /// 추적 중인지. one-shot 경로가 이 값을 보고 분기한다.
    private(set) var isBeaconTracking = false

    /// 대중교통 승차 국면의 **keep-alive 스트림**이 열려 있는지(E36, spec 2026-09-11 §4.2.3 ⓐ).
    /// 첫 목적은 소리 없는 대중교통 세션을 iOS가 재우지 않게 하는 것이다(`audio` 모드는 소리를 내는
    /// 동안만 앱을 살린다). 좌표는 버스 승차 중 현재 정류장 표식만 소비한다(E48, `keepAliveFixSink` —
    /// 공유 스토어에는 쓰지 않는다). 비콘 스트림과 같은 매니저를 쓰되
    /// 프로파일이 다르다(`Profile.keepAlive`). ⚠ 단발 취득(`endOneShotIfIdle`)이 이 플래그를 모르면
    /// 스트림을 끊는다(설계 리뷰 M2) — 끄는 쪽은 셋(비콘·keep-alive·단발) 모두를 본다.
    private(set) var isKeepAliveActive = false

    /// 구간 사이 **인계 보유**(E97 D5): 도착에서 다음 구간의 스트림이 설 때까지 저전력 스트림을 끄지 않는다. 「앱을 사용하는 동안」
    /// 권한은 배경에서 스트림을 새로 열지 못하므로, 한 번 꺼지면 화면을 끈 사용자의 다음 구간이 시작되지 않는다.
    /// 세우고 푸는 것은 `GuideSession`뿐이고 푸는 때는 Kit `guideHoldRelease`가 가른다.
    private(set) var isHandoffHeld = false

    /// 비콘·단발 취득 말고 스트림을 쥔 소유자가 있는가 — 매니저를 멈추기 전에 반드시 이것을 본다.
    private var holdsStream: Bool { isKeepAliveActive || isHandoffHeld }

    /// keep-alive 스트림의 fix를 받는 싱크(E48, spec 2026-09-23 bus-current-stop §4.1) — 대중교통 안내 세션만
    /// 건다. **판정 없이 원값**을 넘기고(판정은 Kit `transitBusStopStep`), 정밀 위치가 꺼진 세션의 fix는 넘기지
    /// 않는다(공유 스토어 저장과 같은 규칙). ⚠ 공유 스토어 미기록(`isKeepAliveOnly`)은 그대로다 — 이 싱크는
    /// 그 세션의 표시 상태만 채운다.
    var keepAliveFixSink: ((BeaconFixPayload) -> Void)?

    /// 버스 승차 중인가 — keep-alive 프로파일을 정류장 판정이 가능한 정밀도로 올린다(spec §4.2). 켜는 쪽은
    /// `TransitGuideModel.updateKeepAlive`, `stopKeepAliveUpdates`가 내린다(다음 세션이 정밀로 시작하지 않게).
    private var keepAliveBusRiding = false

    /// 매니저 설정 프로파일 — 세 스트림이 한 매니저를 공유하므로 설정 변경을 한 곳에 모은다
    /// (단발 취득이 `desiredAccuracy = Best`를 대입하고 되돌리지 않던 것이 M2의 둘째 구멍).
    private enum Profile { case beacon, keepAlive, oneShot }

    private func applyProfile(_ profile: Profile) {
        switch profile {
        case .beacon:
            // 서 있는 동안 시스템이 업데이트를 자동 정지하면(기본값 true) fix 워치독이 8초 뒤
            // 거짓 "신뢰 불가"를 낸다 — 정지 중 침묵이 정상인 것은 fix가 계속 올 때뿐이다(E55).
            // 보행 프로파일로 고정하고 거리 필터는 끈다
            // (데드밴드가 이미 필터라 이중 필터링 금지).
            manager.pausesLocationUpdatesAutomatically = false
            manager.activityType = .fitness
            manager.desiredAccuracy = kCLLocationAccuracyBest
            manager.distanceFilter = kCLDistanceFilterNone
        case .keepAlive:
            // ⚠ `pausesLocationUpdatesAutomatically = false`가 전제의 일부다(설계 리뷰 M3): 기본값
            // true면 정차·터널에서 시스템이 "정지"로 판단해 갱신을 멈추고 그때 백그라운드 근거도
            // 사라진다.
            manager.pausesLocationUpdatesAutomatically = false
            if keepAliveBusRiding {
                // 버스 승차(E48 §4.2): 1km·500m로는 정류장을 가를 수 없다. 10m급을 요청하는 것은 판정 상한(100m)
                // 때문이 아니라 측위 **원천**을 GPS 쪽으로 기울이려는 것이다 — 100m급은 Wi-Fi로 채워질 수 있고
                // 차내 Wi-Fi AP는 버스와 함께 움직인다(설계 리뷰 m1). 거리 필터를 끄는 것은 신호 대기·정체 중에도
                // fix가 흘러 "아직 여기"를 증언하게 하려는 것이다(필터가 있으면 보존 창이 지나 표식이 사라진다).
                manager.activityType = .automotiveNavigation
                manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
                manager.distanceFilter = kCLDistanceFilterNone
            } else {
                // 저정밀·500m 필터라 GPS 칩은 대개 꺼진다(배터리 실측 BACKLOG §2 E36 ③).
                manager.activityType = .otherNavigation
                manager.desiredAccuracy = kCLLocationAccuracyKilometer
                manager.distanceFilter = 500
            }
        case .oneShot:
            // 단발 취득은 정확도만 올린다(pauses·activity는 바깥 스트림 것 유지). 거리 필터는 꺼야
            // keep-alive의 500m 필터 아래에서도 개선 fix가 들어온다.
            manager.desiredAccuracy = kCLLocationAccuracyBest
            manager.distanceFilter = kCLDistanceFilterNone
        }
    }

    /// keep-alive 스트림 시작(boarding·riding 진입). 권한이 없으면 열지 않고 false — 여기서 권한 팝업을 띄우지
    /// 않는다(대중교통 시작은 권한 요청 지점이 아니다). 비콘 스트림이 열려 있으면 플래그만 세운다
    /// (비콘 프로파일이 더 강하고, 비콘이 끝나면 `stopBeaconUpdates`가 이 프로파일로 내려온다).
    func startKeepAliveUpdates() -> Bool {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways: break
        default: return false
        }
        guard !isKeepAliveActive else { return true }
        isKeepAliveActive = true
        if Self.backgroundLocationDeclared {
            manager.allowsBackgroundLocationUpdates = true
        }
        // 단발 취득 중이면 그 프로파일(Best)을 존중하고 끝날 때 `endOneShotIfIdle`이 내려온다.
        if !isBeaconTracking, !isOneShotActive {
            applyProfile(.keepAlive)
            manager.startUpdatingLocation()
        }
        return true
    }

    /// 버스 승차 프로파일 전환(E48 §4.2). keep-alive **단독** 구간이면 즉시 다시 적용한다 — 비콘·단발 취득이 쥐고
    /// 있으면 그쪽 프로파일을 존중하고, 끝나며 keep-alive로 내려올 때(`endOneShotIfIdle`·`stopBeaconUpdates`)
    /// 이 플래그를 읽는다. 값이 바뀌었으면 true(호출부 계측용).
    @discardableResult
    func setKeepAliveBusRiding(_ on: Bool) -> Bool {
        guard keepAliveBusRiding != on else { return false }
        keepAliveBusRiding = on
        if isKeepAliveOnly { applyProfile(.keepAlive) }
        return true
    }

    func stopKeepAliveUpdates() {
        keepAliveBusRiding = false
        keepAliveFixSink = nil
        guard isKeepAliveActive else { return }
        isKeepAliveActive = false
        guard !isBeaconTracking else { return }  // 비콘이 쥔 스트림은 비콘이 끈다
        if holdsStream {
            // 인계 보유가 다음 구간까지 이어 쥔다(E97 D5) — 버스 승차 프로파일에서 저전력으로만 내려온다.
            if !isOneShotActive { applyProfile(.keepAlive) }
            return
        }
        // 단발 취득이 진행 중이면 그 취득이 끝날 때(`endOneShotIfIdle`) 매니저를 멈춘다 — 여기서 프로파일만 되돌리면
        // 진행 중인 취득이 자동 정지에 걸린다(코드 리뷰 C10). `endOneShotIfIdle`은 keep-alive 플래그가 내려간 뒤라
        // 종전대로 `stopUpdatingLocation()`을 부른다.
        guard !isOneShotActive else { return }
        // 세션 밖에서 켜 두면 one-shot 취득까지 백그라운드 자격을 얻으므로 여기서 내린다.
        manager.allowsBackgroundLocationUpdates = false
        manager.pausesLocationUpdatesAutomatically = true
        manager.stopUpdatingLocation()
    }

    /// 인계 보유를 세운다. 권한이 없으면 아무것도 열지 않고 false — `startKeepAliveUpdates`와 같은 규칙이다.
    /// ⚠ 앞 세션의 스트림이 꺼지기 **전에** 불러야 한다. 배경에서는 꺼진 뒤 다시 열 수 없다.
    @discardableResult
    func beginHandoffHold() -> Bool {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways: break
        default: return false
        }
        guard !isHandoffHeld else { return true }
        let streaming = holdsStream || isBeaconTracking || isOneShotActive
        isHandoffHeld = true
        if Self.backgroundLocationDeclared {
            manager.allowsBackgroundLocationUpdates = true
        }
        if !streaming {
            applyProfile(.keepAlive)
            manager.startUpdatingLocation()
        }
        return true
    }

    /// 인계 보유를 푼다. 다른 소유자가 있으면 그쪽이 쥔 스트림을 건드리지 않는다.
    func endHandoffHold() {
        guard isHandoffHeld else { return }
        isHandoffHeld = false
        // 단발 취득 중이면 그 취득이 끝날 때(`endOneShotIfIdle`) 멈춘다 — `stopKeepAliveUpdates`와 같은 이유.
        guard !holdsStream, !isBeaconTracking, !isOneShotActive else { return }
        manager.allowsBackgroundLocationUpdates = false
        manager.pausesLocationUpdatesAutomatically = true
        manager.stopUpdatingLocation()
    }

    /// keep-alive **단독** 구간(비콘·단발 없음)인가 — 그 fix는 공유 스토어에 쓰지 않는다(spec §4.2.3 ⓐ "좌표를 소비하지
    /// 않는다"를 가정이 아니라 구조로: 저정밀 요청이라도 도심 Wi-Fi에서 100m 이내 fix가 와 캐시를 덮을 수 있다).
    /// 인계 보유의 스트림도 같다 — 저전력 fix가 다음 구간의 출발점으로 쓰이면 안 된다.
    private var isKeepAliveOnly: Bool { holdsStream && !isBeaconTracking && !isOneShotActive }

    /// 현재 권한 상태. ⚠ `currentCoordinate()`는 **캐시 우선**이라 권한을 보지 않고
    /// 반환하는 경로가 있다. 권한 게이트가 필요한 호출부는 이 값을 직접 봐야 한다
    /// (그러지 않으면 권한 회수 후에도 캐시 좌표로 "성공"해 무한 침묵이 된다).
    var authorizationSnapshot: CLAuthorizationStatus { manager.authorizationStatus }

    /// **표시용** 권한 상태 미러. 위 `authorizationSnapshot`은 계산 프로퍼티라
    /// `@Observable`이 추적하지 못해, 그것을 읽는 뷰는 권한이 바뀌어도 다시 그려지지
    /// 않는다(설정에서 회수하고 돌아와도 표시줄이 옛 상태를 말한다).
    /// 가드는 계속 라이브 값(`authorizationSnapshot`)을 써야 한다 — 이 미러는 델리게이트
    /// 콜백 뒤에야 갱신되므로 팝업 직후 판정에는 늦을 수 있다.
    private(set) var observedAuthorization: CLAuthorizationStatus = .notDetermined

    /// 마지막 단발 취득 시도가 **실패했는가**(권한은 있는데 좌표를 못 받은 상태).
    ///
    /// 왜 필요한가: 표시줄은 `lastCoordinate == nil`을 전부 "확인 중"으로 읽었다. 권한을
    /// 아직 안 물은 상태(진짜 진행 중)와 허용된 뒤 실내·타임아웃으로 실패한 상태가
    /// 구분되지 않아, 후자가 **무기한 "확인 중"에 머문다**(백로그 D22). 거짓 성공이
    /// 아니라 멈춘 진행이라 화면으로 반증되지 않는다 — 웹은 거부·위치불가·타임아웃을
    /// 모두 `denied`로 합쳐 이 갈래가 애초에 없다.
    private(set) var lastFixFailed = false

    /// 보관 좌표를 마지막으로 쓴 뒤 **취득 실패**(시간 초과·fix 0·추적 중 재사용 거부)가 있었는가.
    /// 권한 거부·정밀 위치 꺼짐은 세우지 않는다 — 그 둘은 옛 위치로 답하지 않는 상태다.
    /// 내리는 자리는 `stored`를 쓰는 곳 하나(`didUpdateLocations`)다: 단발·스트림·타임아웃 최선값
    /// 어느 경로든 좌표가 새로 들어오면 옛 위치가 풀린다(spec 2026-09-23 stale-origin §2).
    private(set) var failedSinceLastStore = false

    /// 옛 위치: 보관 좌표를 쓴 뒤 취득 실패가 있었으면 그 좌표와 측정 시각. 아니면 nil.
    ///
    /// 표시줄·길찾기 "현재 위치"는 이것이 있으면 옛 주소를 "현재 위치"로 말하지 않고 옛 위치임과
    /// 시각을 밝히며, 길찾기 조회는 이 좌표로 계속한다(위원장 판정 2026-09-23).
    var staleFix: (lat: Double, lng: Double, fixedAt: Date)? {
        guard failedSinceLastStore, isAuthorized, manager.accuracyAuthorization == .fullAccuracy,
              let stored
        else { return nil }
        return (lat: stored.coord.lat, lng: stored.coord.lng, fixedAt: stored.fixedAt)
    }

    /// 현재 정밀도 허가. 권한(허용/거부)과 **다른 축**이라 따로 노출한다 —
    /// reduced면 좌표가 1~20km 오차이고 `desiredAccuracy` 변경이 무효가 된다.
    var accuracySnapshot: CLAccuracyAuthorization { manager.accuracyAuthorization }

    /// 표시용 정확도 허가 미러. 측위·안내 판정에는 계속 accuracySnapshot을 쓴다.
    private(set) var observedAccuracy: CLAccuracyAuthorization = .fullAccuracy

    /// 기기 위치 서비스 자체가 꺼져 있는지. 권한(앱별)과 다른 축이라 문구도 달라야 한다.
    nonisolated var isLocationServiceEnabled: Bool { CLLocationManager.locationServicesEnabled() }

    /// 연속 위치 업데이트 시작. 매니저는 이 싱글턴이 단독 소유하므로
    /// 화면이 별도 `CLLocationManager`를 만들지 않는다(spec §3.5).
    ///
    /// ⚠ 권한 요청은 호출부(`BeaconModel`)가 먼저 처리한다. 여기서는 이미 허용된
    /// 상태를 전제로 스트림만 연다.
    func startBeaconUpdates(
        onFix: @escaping (BeaconFixPayload) -> Void,
        onError: @escaping (CLError.Code) -> Void,
        onAuthChange: @escaping (CLAuthorizationStatus) -> Void,
        onAccuracyChange: @escaping (CLAccuracyAuthorization) -> Void
    ) {
        beaconFixSink = onFix
        beaconErrorSink = onError
        beaconAuthSink = onAuthChange
        beaconAccuracySink = onAccuracyChange
        isBeaconTracking = true

        applyProfile(.beacon)
        // 백그라운드 지속(피드백 라운드1 #11나): 주머니에 넣고 걸어도 안내가 살아야
        // 한다. When In Use로 충분하다 — 전경에서 시작한 스트림은 이 플래그만으로
        // 백그라운드에서 계속되고, 파란 표시줄은 시스템이 띄운다(끌 수 없음, 감수).
        // 이 스트림의 소비자는 도보·자동차 세션(BeaconModel)뿐이다. 대중교통 추적은 위치가 아니라
        // 네트워크 폴링이 생명선이지만, 2026-09-11(E36)부터 승차 국면이 **프로세스를 살려 두기 위해**
        // 별도 진입점(`startKeepAliveUpdates`)으로 같은 매니저를 켠다(버스 승차 중 현재 정류장 표식이
        // 그 fix를 읽는다 — E48 `keepAliveFixSink`).
        if Self.backgroundLocationDeclared {
            manager.allowsBackgroundLocationUpdates = true
        }
        manager.startUpdatingLocation()
    }

    /// `UIBackgroundModes: location` 선언 여부. **미선언 빌드에서 `allowsBackground-
    /// LocationUpdates = true` 대입은 런타임 예외**라 반드시 이 가드를 지난다.
    /// 모드는 Experimental 구성만 선언한다(공식판에 쓰지 않는 백그라운드 모드를
    /// 선언하면 심사 대상만 넓어진다). 기능이 플래그를 졸업하면 `Support/Info.plist`
    /// (부분 plist)로 이 키를 옮긴다 — ⚠ `INFOPLIST_KEY_UIBackgroundModes` 빌드
    /// 설정은 존재하지 않아 조용히 무시된다(산출물 실측 2026-08-06).
    /// `BeaconModel`이 전경 복귀 리셋 게이트로도 읽는다(선언 빌드는 공백이 없다).
    static let backgroundLocationDeclared: Bool =
        (Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String])?
            .contains("location") ?? false

    func stopBeaconUpdates() {
        guard isBeaconTracking else { return }
        if holdsStream {
            // 대중교통 keep-alive나 인계 보유가 같은 매니저를 쥐고 있다(prewalk 뒤 승차 등) — 끄지 않고 내려온다.
            applyProfile(.keepAlive)
        } else {
            manager.stopUpdatingLocation()
            manager.pausesLocationUpdatesAutomatically = true
            // false 대입은 선언 여부와 무관하게 안전하다. 세션 밖에서 켜 두면 one-shot
            // 취득까지 백그라운드 자격을 얻으므로 세션 경계에서 반드시 내린다.
            manager.allowsBackgroundLocationUpdates = false
        }
        isBeaconTracking = false
        beaconFixSink = nil
        beaconErrorSink = nil
        beaconAuthSink = nil
        beaconAccuracySink = nil
    }

    private override init() {
        super.init()
        manager.delegate = self
        observedAuthorization = manager.authorizationStatus
        observedAccuracy = manager.accuracyAuthorization
    }

    /// **순위 가중용**(검색 근접 블렌딩, 2026-07-21). 낡거나 거친 좌표도 좌표
    /// 없음보다 낫다: 순위가 이상하면 결과 목록을 훑어 알 수 있으므로 반증 가능하고,
    /// 좌표 없이 나가면 전국 정확도순이 되어 근처 지점이 매몰된다(아쿠아리움 실측:
    /// 충주 1위). 미허용·거부·취득 실패는 조용히 nil.
    ///
    /// ⚠ TTL과 함께 **정확도 바도 연다**(`storeCeiling`). TTL만 늘리고 바를 30m로
    /// 두면 실내·도심 협곡처럼 정확도가 계속 30m를 넘는 환경에서 캐시가 **한 번도
    /// 재사용되지 않아** 매 검색이 재측위한다. `softTTL`을 둔 근거가 정확히 그 근거가
    /// 필요한 환경에서 무효가 된다.
    ///
    /// ⚠ 그래도 reduced 좌표는 오지 않는다. 저장 게이트가 `accuracyAuthorization`을
    /// 직접 보므로 `stored`에는 정밀 fix만 담긴다. 순위 가중만 놓고 보면 reduced를
    /// 받아도 거짓 주장이 아니지만(반증 가능), 열려면 저장 게이트를 우회하는 별도
    /// 경로가 필요하고 이득은 "정밀 위치를 끈 사용자의 검색 순위"뿐이라 두지 않았다.
    ///
    /// ⚠ **수동 위치가 켜져 있으면 그 좌표가 먼저다**(백로그 D18①). 검색 결과에는
    /// 거리가 붙고 근접이 관련도에 블렌딩되는데, 화면 첫 줄의 표시줄이 "지정한 위치,
    /// X"라고 알리는 상태에서 그 거리가 GPS 기준이면 표시줄이 약속한 조회 기준이
    /// 거짓이 된다(채팅 앵커가 같은 이유로 수동 우선이다). 수동 좌표는 측위가 아니라
    /// **사용자가 고른 값**이므로 권한·타임아웃·TTL 정책이 적용되지 않는다.
    func coordinateForRanking() async -> (lat: Double, lng: Double)? {
        if let manual = ManualLocationStore.shared.current {
            return (lat: manual.lat, lng: manual.lng)
        }
        guard isAuthorized else { return nil }
        let coord = try? await currentCoordinate(
            timeout: LocationFixPolicy.softTimeout,
            ttl: LocationFixPolicy.softTTL,
            acceptAccuracy: LocationFixPolicy.storeCeiling
        )
        return coord ?? stored?.coord
    }

    /// **표시용.** 게이트를 통과한 좌표만 준다. 실패는 nil이고 호출부는 라벨을
    /// 그대로 둔다("현재 위치" 단독 — 주소 없음은 정보 없음이지 거짓이 아니다).
    ///
    /// ⚠ **가중용과 갈라 두는 이유**: 이 좌표는 역지오코딩되어 "현재 위치, 〈주소〉"로
    /// 화면에 **표시**된다. 낡은 좌표로 만든 주소는 화면으로 반증할 수 없는 거짓
    /// 위치 주장이다(아침에 잡은 좌표가 점심에 "현재 위치"로 낭독되는 경로). 거칢을
    /// 이유로 reduced를 막은 것과 같은 판단이고 축만 다르다(낡음).
    func coordinateForDisplay() async -> (lat: Double, lng: Double)? {
        guard isAuthorized else { return nil }
        return try? await currentCoordinate(timeout: LocationFixPolicy.softTimeout)
    }

    /// **판정용 fix** — 좌표에 정확도와 측정 시각을 함께 준다.
    ///
    /// `currentCoordinate`는 좌표만 반환해 수동 위치 이동 판정에 쓸 수 없다:
    /// 오차 원을 차감하려면 정확도가, 신선도를 보려면 측정 시각이 필요하다.
    /// `stored`는 `currentCoordinate`가 성공하면 반드시 채워져 있다.
    func currentFix(force: Bool = false) async throws(LocationError) -> ManualFix {
        _ = try await currentCoordinate(force: force)
        guard let fix = stored else { throw LocationError.unavailable }
        return ManualFix(
            lat: fix.coord.lat,
            lng: fix.coord.lng,
            accuracy: fix.accuracy,
            at: fix.fixedAt.timeIntervalSince1970
        )
    }

    /// 이미 허용된 세션인가. ⚠ 이 가드가 있어야 `currentCoordinate`의 `.notDetermined`
    /// 분기에 닿지 않는다 — 닿으면 탭 진입만으로 권한 팝업이 뜬다(계약: 권한 요청은
    /// "내 주변" 최초 사용 시점).
    private var isAuthorized: Bool {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways: true
        default: false
        }
    }

    /// "정확한 위치 한 번 허용" 시스템 팝업(공식 API, `Support/Info.plist`의
    /// `NSLocationTemporaryUsageDescriptionDictionary`가 전제). 성공하면 앱이 전경에
    /// 있는 동안 만료가 유예되어 사실상 세션 내내 정밀 좌표를 쓴다.
    ///
    /// 설정 앱으로 보내는 것보다 낫다: `openSettingsURLString`이 여는 화면(앱 >
    /// 길동무)에는 정확한 위치 토글이 **없다**(위원장 실기기 확인 2026-08-02.
    /// 그 토글은 개인정보 보호 및 보안 > 위치 서비스 > 길동무에만 있다).
    ///
    /// 요청 결과 3-상태. ⚠ **in-flight를 denied와 같은 값으로 뭉개면 안 된다** —
    /// VO 더블탭 활성화의 빠른 2연타에서 두 번째 호출이 "거부" 통지를 내면, 시스템
    /// 알럿 낭독과 경합하는 헛된 실패 안내가 된다(리뷰 I-2). 호출부는 inFlight를
    /// 무시(no-op)한다.
    enum PreciseAccuracyRequest { case granted, denied, alreadyInFlight }

    private var isPreciseRequestInFlight = false

    /// ⚠ 완료 핸들러의 error는 "프롬프트를 못 띄운 이유"이지 허가 판정이 아니다.
    /// 결과는 `accuracyAuthorization` 재조회로 판정한다(조사 문서 §4 계약).
    /// 같은 세션에서 이미 물었으면 재프롬프트 없이 즉시 완료된다(그때 denied).
    /// completion은 어떤 경우에도 호출이 보장된다(Apple 문서 명시)라 continuation
    /// 누수가 없다.
    func requestTemporaryPreciseAccuracy() async -> PreciseAccuracyRequest {
        guard !isPreciseRequestInFlight else { return .alreadyInFlight }
        isPreciseRequestInFlight = true
        defer { isPreciseRequestInFlight = false }
        return await withCheckedContinuation { continuation in
            manager.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "PreciseLocation") { [weak self] _ in
                Task { @MainActor in
                    continuation.resume(returning:
                        self?.manager.accuracyAuthorization == .fullAccuracy ? .granted : .denied)
                }
            }
        }
    }

    /// 권한 팝업만 띄우고 좌표는 취득하지 않는다.
    ///
    /// 쓰는 곳은 **좌표를 정말로 버리는** 소비자 하나뿐이다: 비콘의 `.notDetermined`
    /// 분기는 팝업만 필요하고 곧바로 `startBeaconUpdates`로 스트림을 연다. 거기서
    /// `currentCoordinate()`를 부르면 목적이 팝업인데 최대 8초 측위를 완주한다.
    ///
    /// ⚠ **반환값을 버린다고 이 함수로 바꾸면 안 되는 호출이 있다.** 채팅 전송 전
    /// 호출은 반환값을 버리지만 공유 스토어 갱신이 목적이라, 이 함수로 바꾸면 이미
    /// 허용된 세션에서 즉시 반환해 좌표 없이 전송된다(실제로 그렇게 깼다가 되돌렸다).
    func primeAuthorization() async {
        guard manager.authorizationStatus == .notDetermined else { return }
        await withCheckedContinuation { continuation in
            authContinuations.append(continuation)
            manager.requestWhenInUseAuthorization()
        }
    }

    /// 권한 요청(최초 1회 시스템 팝업) + 현재 위치 1회 취득.
    /// force=true면 캐시를 버리고 정밀 재취득(웹 awaitGeolocation({force:true}) 계약).
    /// 실패해도 저장된 좌표는 유지된다.
    func currentCoordinate(
        force: Bool = false,
        timeout: Double = LocationFixPolicy.timeout,
        ttl: Double = LocationFixPolicy.freshTTL,
        acceptAccuracy: Double = LocationFixPolicy.acceptAccuracy
    ) async throws(LocationError) -> (lat: Double, lng: Double) {
        // 추적 중에는 별도 취득을 걸지 않고 최신 스트림 fix로 답한다(spec §3.5).
        // 스트림이 이미 최고 정확도로 돌고 있어 더 나은 값을 만들 수 없고, 같은
        // 매니저를 두 주체가 켜고 끄면 소유권이 꼬인다. 스트림 fix가 저장 스토어를
        // 갱신하므로 이 값이 오히려 더 신선하다.
        //
        // ⚠ **여기도 재사용 게이트를 지난다.** 스트림이 살아 있어도 `stored`는 동결될
        // 수 있다: 추적 중 품질이 떨어져 accuracy가 저장 상한을 계속 넘으면 저장이
        // 전부 거부되어 마지막 양호값에 멈추고 나이만 자란다. 그대로 반환하면 몇 분
        // 전 좌표가 "현재 위치"로 나간다(비콘 워치독은 fix 부재를 잡지 이 동결을
        // 잡지 않는다). 추적 중 잠깐 조용할 때 "내 주변"이 실패하는 값을 치르더라도,
        // 조용히 옛 좌표로 답하는 것보다 낫다(3-state).
        if isBeaconTracking {
            guard let latest = stored,
                  canReuseCachedFix(accuracy: latest.accuracy, age: latest.age, ttl: ttl, acceptAccuracy: acceptAccuracy)
            else {
                // 동결된 스트림(정확도가 저장 상한을 계속 넘는 구간)에서 옛 좌표를 "현재"로 말하지 않게
                // 실패로 기록한다 — 다음 storable 스트림 fix가 곧바로 풀어 준다(stale-origin §2).
                failedSinceLastStore = true
                throw LocationError.unavailable
            }
            return latest.coord
        }

        // ⚠ 나이만 보지 않는다. 저장 상한(100m)이 재사용 기준(30m)보다 느슨하므로
        // 나이만 보는 읽기는 게이트가 거부한 좌표를 "현재 위치"로 승격시킨다.
        if !force, let cached = stored,
           canReuseCachedFix(accuracy: cached.accuracy, age: cached.age, ttl: ttl, acceptAccuracy: acceptAccuracy) {
            return cached.coord
        }

        if manager.authorizationStatus == .notDetermined {
            await withCheckedContinuation { continuation in
                authContinuations.append(continuation)
                manager.requestWhenInUseAuthorization()
            }
        }
        switch manager.authorizationStatus {
        case .denied, .restricted:
            throw LocationError.denied
        default:
            break
        }

        // "정확한 위치"가 꺼져 있으면 좌표가 1~20km 오차이고 desiredAccuracy 변경이
        // 무효가 된다(Apple 문서). 그 좌표로 "주변"을 말하면 있지도 않은 정보를
        // 안내하게 되므로, 조회하지 않고 별개 상태로 돌린다(3-state 불변식).
        if manager.accuracyAuthorization == .reducedAccuracy {
            lastFixFailed = true
            throw LocationError.reducedAccuracy
        }

        do {
            // 저장은 fix 수신 지점(`didUpdateLocations`)이 담당한다. 여기서 다시 쓰면
            // **수신 시각으로 도장을 덮어써** 나이가 과소평가되고 실효 수명이 늘어난다.
            let coord = try await acquireGatedFix(timeout: timeout)
            lastFixFailed = false
            return coord
        } catch let error as LocationError {
            lastFixFailed = true
            if case .unavailable = error { failedSinceLastStore = true }
            throw error
        } catch {
            lastFixFailed = true
            failedSinceLastStore = true
            throw LocationError.unavailable
        }
    }

    /// 정확도·신선도 게이트를 통과하는 fix를 기다린다. 타임아웃이면 그때까지의
    /// 최선 fix를 쓰고, 하나도 못 받았으면 실패한다.
    ///
    /// ⚠ `requestLocation()`을 쓰지 않는 이유: 목표 정확도에 못 미치면 오류가 아니라
    /// **더 나쁜 값을 조용히 주고 스스로 멈춘다**(Apple 문서). 여러 fix를 받아 개선을
    /// 기다리는 것이 문서가 뒷받침하는 패턴이다.
    private func acquireGatedFix(timeout: Double) async throws -> (lat: Double, lng: Double) {
        oneShotEpoch &+= 1
        let epoch = oneShotEpoch
        // ⚠ 이미 진행 중이면 **후보를 지우지 않는다.** 두 번째 호출자가 진입하면서
        // 첫 번째가 모아 둔 최선 fix를 비우면, 그 뒤 fix가 끊겼을 때 둘 다 실패한다
        // (혼자였으면 성공했을 취득이다). 좋은 fix는 모두에게 답이라 공유가 맞다.
        if !isOneShotActive { oneShotBest = nil }
        isOneShotActive = true
        // 비콘 스트림 중이면 이미 Best·필터 없음이라 무해. keep-alive 중이면 잠시 올리고
        // `endOneShotIfIdle`이 되돌린다(M2 — 종전엔 Best를 대입하고 되돌리지 않았다).
        applyProfile(.oneShot)
        manager.startUpdatingLocation()
        defer { endOneShotIfIdle() }

        return try await withCheckedThrowingContinuation { continuation in
            pendingFixes.append(PendingFix(epoch: epoch, continuation: continuation))
            // 타임아웃 감시. 게이트 통과분이 먼저 오면 이 세대의 대기가 이미 비어 있어
            // 재개가 no-op이 된다.
            Task { @MainActor [weak self] in
                try? await Task.sleep(for: .seconds(timeout))
                guard let self else { return }
                // **자기 세대만** 판정한다. `isOneShotActive`로 가드하지 않는 이유는
                // 다른 취득이 먼저 끝나며 그 값을 내렸을 수 있고, 그러면 이 세대가
                // 영영 재개되지 않아 화면이 로딩에 고착되기 때문이다.
                if let best = self.oneShotBest {
                    self.resumeFixes(epoch: epoch, with: .success(best.coord))
                } else {
                    self.resumeFixes(epoch: epoch, with: .failure(LocationError.unavailable))
                }
            }
        }
    }

    /// 단발 취득 종료. **마지막 대기자가 나갈 때만** 정리한다.
    ///
    /// ⚠ 먼저 끝난 호출자가 무조건 정리하면, 아직 기다리는 다른 취득의 스트림이
    /// 끊기고 그 뒤 fix가 무시되어 **영영 재개되지 않는다**(화면이 로딩에 고착되고
    /// 새로고침도 먹지 않아 시각장애 사용자에겐 크래시와 구분되지 않는다).
    ///
    /// ⚠ 비콘이 그 사이 시작됐으면 매니저를 멈추지 않는다 — 멈추면 추적이 조용히
    /// 죽고 라벨은 "중지"인데 소리만 사라진다.
    private func endOneShotIfIdle() {
        guard pendingFixes.isEmpty else { return }
        isOneShotActive = false
        oneShotBest = nil
        guard !isBeaconTracking else { return }
        // ⚠ keep-alive 스트림(대중교통 승차·인계 보유)이 열려 있으면 끊지 않고 그 프로파일로 되돌린다 —
        // 끊으면 오류도 로그도 없이 프로세스가 잠들어 E36이 침묵으로 실패한다(설계 리뷰 M2).
        if holdsStream {
            applyProfile(.keepAlive)
            return
        }
        // keep-alive가 단발 취득 도중에 꺼졌으면(`stopKeepAliveUpdates`가 미룬 정리) 여기서 자격도 함께 내린다.
        manager.allowsBackgroundLocationUpdates = false
        manager.pausesLocationUpdatesAutomatically = true
        manager.stopUpdatingLocation()
    }

    // MARK: - CLLocationManagerDelegate (콜백 스레드 비보장 → 원시값만 MainActor로 반입)

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        // ⚠ `manager`는 nonisolated 인자라 MainActor Task 안으로 넘기면 데이터 레이스다.
        // status와 같이 여기서 값으로 읽어 반입한다.
        let accuracy = manager.accuracyAuthorization
        Task { @MainActor in
            // 표시용 미러를 continuation 재개보다 **먼저** 갱신한다 — 뒤에 두면
            // 깨어난 호출부가 옛 상태를 읽는 창이 생긴다.
            self.observedAuthorization = status
            self.observedAccuracy = accuracy
            let continuations = self.authContinuations
            self.authContinuations = []
            for continuation in continuations { continuation.resume() }
            // 추적 중 권한 회수는 continuation이 비어 있어 소실된다. 별도 싱크로 알린다
            // (라벨은 "중지"인데 소리만 사라지는 무한 침묵 방지).
            // ⚠ 이 델리게이트는 **정확도 허가가 바뀔 때도** 불린다. status만 실어
            // 보내면 세션 중 "정확한 위치"가 꺼져도 비콘이 못 잡고, 1~20km 오차
            // 좌표로 "가까워지는 중"을 계속 소리로 안내한다.
            if self.isBeaconTracking {
                self.beaconAuthSink?(status)
                self.beaconAccuracySink?(accuracy)
            }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last else { return }
        let lat = location.coordinate.latitude
        let lng = location.coordinate.longitude
        let accuracy = location.horizontalAccuracy
        let timestamp = location.timestamp
        // 도플러 속도는 CLLocation이 이미 들고 있어 새 호출이 없다. 정지 판정의 축이며
        // 경로·목적지 양쪽에 독립이라 간략·상세 두 모드가 공유할 수 있다.
        let speed = location.speed
        let speedAccuracy = location.speedAccuracy
        // 진행 방위도 CLLocation이 이미 들고 있어 새 호출이 없다(속도와 같은 자리).
        // 원값만 싣고 신뢰 판정은 Kit `courseStep`이 한다 — 두 필드는 짝이라 함께 읽는다.
        let course = location.course
        let courseAccuracy = location.courseAccuracy
        // ⚠ 정밀도 허가를 **값으로 직접 읽는다.** `storeCeiling`만으로 reduced 좌표를
        // 막는 것은 "reduced fix가 km급 accuracy로 보고된다"는 가정에 기대는 것이고,
        // 그 가정이 틀리면 흐릿한 좌표가 공유 스토어에 들어가 앱 전역이 오염된다.
        // 여기서 읽는 이유는 `manager`가 nonisolated 인자라 Task 안으로 못 넘겨서다.
        let isPrecise = manager.accuracyAuthorization == .fullAccuracy
        Task { @MainActor in
            let age = -timestamp.timeIntervalSinceNow
            let fix = StoredFix(coord: (lat: lat, lng: lng), accuracy: accuracy, fixedAt: timestamp)
            // 단발 취득의 수용 기준(정확도 상한 30m까지 본다) — 여러 fix 중 최선을
            // 고르는 창이 있으므로 엄격해도 된다.
            let accepted = shouldAcceptFix(accuracy: accuracy, age: age)
            // 저장 기준은 상한이 느슨하다(100m). 근거와 경계는 `isStorableFix` 참조.
            // 정밀 위치가 꺼진 세션의 fix는 값과 무관하게 저장하지 않는다(위 주석).
            let storable = isPrecise && isStorableFix(accuracy: accuracy, age: age)

            // 스트림 fix도 공유 스토어를 갱신한다. 안 하면 500m 걷고 조회했을 때
            // 출발 전 캐시 좌표로 경로가 계산된다("현재 위치는 한 곳" 불변식은
            // 호출 경로만이 아니라 값의 단일성까지를 뜻한다).
            if storable, !self.isKeepAliveOnly {
                self.stored = fix
                // 좌표가 새로 들어왔다 — 옛 위치를 푼다(단발·스트림 공통, stale-origin §2).
                self.failedSinceLastStore = false
            }

            if self.isOneShotActive {
                if accepted {
                    self.resumeLocationContinuations(with: .success(fix.coord))
                } else if storable, isBetterFix(accuracy, than: self.oneShotBest?.accuracy) {
                    // 정확도 게이트는 못 넘었지만 타임아웃 시 쓸 후보로 보관한다.
                    // ⚠ `storable` 조건이 필수다: 나이 검사 없이 후보로 받으면 **낡은
                    // 캐시 fix가 타임아웃 폴백으로 나가** 이번에 고치려던 결함이
                    // 폴백 경로로 되살아난다. 폴백은 "정밀하지 않을 수 있다"이지
                    // "옛날 것일 수 있다"가 아니다.
                    self.oneShotBest = fix
                }
            }

            let payload = BeaconFixPayload(
                lat: lat, lng: lng, accuracy: accuracy, timestamp: timestamp,
                speed: speed, speedAccuracy: speedAccuracy,
                course: course, courseAccuracy: courseAccuracy
            )
            if self.isBeaconTracking {
                self.beaconFixSink?(payload)
            }
            // keep-alive 소비자(E48): 정밀 위치가 꺼진 세션의 fix는 넘기지 않는다(위 `isPrecise` 주석과 같은 이유).
            if self.isKeepAliveActive, isPrecise {
                self.keepAliveFixSink?(payload)
            }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error) {
        let code = (error as? CLError)?.code
        Task { @MainActor in
            // ⚠ `startUpdatingLocation()`은 준비 중에 locationUnknown을 반복해서 낸다.
            // Apple이 무시를 권하는 일시 오류이므로 단발 취득을 여기서 끝내지 않고
            // 타임아웃이 판정하게 둔다(`requestLocation()` 시절엔 종료성 오류였다).
            if self.isOneShotActive, code == .locationUnknown {
                return
            }
            self.resumeLocationContinuations(with: .failure(error))
            // 오류 코드를 버리면 "위치 서비스 꺼짐"과 "일시적 취득 실패"가 한 문구로
            // 뭉개진다. locationUnknown은 Apple이 무시를 권하는 일시 오류다.
            if self.isBeaconTracking {
                self.beaconErrorSink?((error as? CLError)?.code ?? .locationUnknown)
            }
        }
    }

    /// 대기 중인 모든 세대를 재개한다. 좋은 fix와 진짜 오류(권한 회수 등)는 세대를
    /// 가리지 않고 모두에게 같은 답이다.
    private func resumeLocationContinuations(with result: Result<(lat: Double, lng: Double), any Error>) {
        let pending = pendingFixes
        pendingFixes = []
        for entry in pending { entry.continuation.resume(with: result) }
    }

    /// 한 세대만 재개한다(타임아웃 전용). 소비자마다 예산이 다르므로 짧은 쪽의
    /// 타이머가 긴 쪽을 대신 판정하면 안 된다.
    private func resumeFixes(epoch: UInt64, with result: Result<(lat: Double, lng: Double), any Error>) {
        let mine = pendingFixes.filter { $0.epoch == epoch }
        guard !mine.isEmpty else { return }
        pendingFixes.removeAll { $0.epoch == epoch }
        for entry in mine { entry.continuation.resume(with: result) }
    }
}
