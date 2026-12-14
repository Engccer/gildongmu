import AVFoundation
import Foundation
import Observation
import GildongmuKit

/// 채팅 응답 '듣기' 버튼 재생 단일 진입점(dodo-planet `TtsPlayer` 이식, full 모드만 —
/// 요약 자동 듣기는 gildongmu에 해당 기능이 없어 이식하지 않았다. 듣기 속도 3단 설정은
/// 2026-07-28 이식: 규칙은 Kit `ListenSpeed`, 저장은 기기 로컬 `@AppStorage`).
/// `AVSpeechSynthesizer` 온디바이스 낭독이 정본이다(즉시 재생·비용 0, 2026-07-27 승격 —
/// 이전엔 서버 TTS가 정본이고 온디바이스가 폴백이었다). 서버 TTS(`POST /api/tts`,
/// Chirp MP3)는 현재 로케일 보이스가 기기에 없을 때만 폴백으로 호출하고, 그마저
/// 실패하면 시스템 기본 보이스로 낭독한다 — 듣기는 항상 동작한다.
/// 동시 재생은 앱 전역 1개만(새 재생 시작 시 기존 정지).
@Observable
@MainActor
final class TtsPlayer {
    /// 앱 전역 단일 인스턴스 — 채팅 탭과 장소 채팅 sheet가 공유해 동시 재생 1개를 보장한다.
    static let shared = TtsPlayer()

    private init() {
        synthesizer.delegate = playbackDelegate
        // 무음 감시(A86)의 진행 신호 — 지금 합성기의 지금 발화가 낸 것만 센다(끊긴 옛 발화·버린 합성기의 늦은 신호는 버린다).
        playbackDelegate.onProgress = { [weak self] synthID, utteranceID, word in
            guard let self, synthID == ObjectIdentifier(self.synthesizer),
                  let current = self.currentSpeech, ObjectIdentifier(current.utterance) == utteranceID
            else { return }
            self.stall.progressed(word: word)
        }
        // 오디오 인터럽션(전화 등)이 시작되면 안내 발화를 끊고 대기 칸에 알린다(E53 횡단 리뷰 F5, 접근성 감사 M2). 합성기가
        // 일시정지로 남겨 두면 그 문장은 들리지 않았는데 "전달됨"으로 셈되고(갚지 않는다), 인터럽션 뒤 이어 재생되면 지난
        // 모퉁이의 명령이 뒤늦게 들린다. 끊으면 칸이 `undelivered`로 장부·상환 표식을 되살린다(칸 밖의 정지와 같은 경로).
        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
        ) { note in
            let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            guard raw.flatMap(AVAudioSession.InterruptionType.init(rawValue:)) == .began else { return }
            // 앱이 중단됐다 돌아올 때 늦게 오는 `.began`(wasSuspended)은 지금 말하는 안내와 무관하다 — 끊지 않는다(증분 리뷰 m2).
            let suspended = (note.userInfo?[AVAudioSessionInterruptionWasSuspendedKey] as? Bool) ?? false
            MainActor.assumeIsolated {
                let player = TtsPlayer.shared
                // 계측: "인터럽션 순간 발화가 합성기에 남아 있다"는 전제를 실기기에서 가른다(E53 §2 ⑨, 릴리스 no-op).
                guideDiagLog(
                    "ttsInterruption began inSynth=\(player.guidanceInSynth) paused=\(player.synthesizer.isPaused) "
                        + "suspended=\(suspended)")
                if !suspended, player.guidanceInSynth { player.stop() }
            }
        }
    }

    @ObservationIgnored private var interruptionObserver: NSObjectProtocol?

    /// 현재 재생(네트워크 로딩 포함) 중인 메시지 id. 듣기 버튼 라벨 전환에 쓴다.
    private(set) var playingMessageID: UUID?

    /// 폴백 경로의 서버 TTS 호출 상한(dodo 웹 `TTS_FULL_TEXT_MAX` 동일값). 초과분은
    /// 서버를 건너뛰고 온디바이스 낭독으로 직행한다(전문 보장 + 비용 절약).
    static let serverTextMax = 4000

    /// 듣기 속도 배율(1/1.5/2) — 재생 시점마다 설정을 조회하므로 설정 변경은 다음
    /// 재생부터 적용된다(재생 중 실시간 변속은 비대상). 규칙·키 정본은 Kit `ListenSpeed`.
    private var listenSpeed: Double {
        ListenSpeed.normalizeSpeed(
            UserDefaults.standard.object(forKey: ListenSpeed.storageKey) as? Double
        )
    }

    private var audioPlayer: AVAudioPlayer?
    /// 앱 전역 합성기. 무음 감시(A86, Kit `DeviceSpeechStall`)가 갇힘을 보면 새로 만든다 — 음성 엔진 프로세스가 끝난 뒤의
    /// 합성기는 끊긴 연결을 쥔 채 소리 없이 「말하는 중」에 갇히고 `stopSpeaking`으로 풀리지 않는다(2026-12-15 실기기 실측).
    private var synthesizer = AVSpeechSynthesizer()
    @ObservationIgnored private var stall = DeviceSpeechStall()
    private enum SpeechKind { case guidance, chat }
    /// 지금 합성기에 넘긴 발화와 그 경로 — 갇히면 같은 문장을 새 합성기로 다시 말한다.
    @ObservationIgnored private var currentSpeech: (utterance: AVSpeechUtterance, kind: SpeechKind)?
    /// ⚠ delegate는 싱글턴과 수명을 같이한다(재생마다 생성·정지 시 해제 금지).
    /// `stopSpeaking(.immediate)` 직후 delegate를 해제하면 TextToSpeech의 비동기
    /// 취소 콜백(메인 큐 dispatch)이 해제된 객체를 retain하다 EXC_BAD_ACCESS로
    /// 크래시한다(시뮬레이터 재현+크래시 리포트 실측 2026-07-27). 재생 세대 구분은
    /// 객체 교체가 아니라 `onFinish`의 generation 가드가 담당한다.
    private let playbackDelegate = TtsPlaybackDelegate()
    /// 메시지별 MP3 캐시 — 같은 응답 재청취 시 서버 왕복(=비용)을 생략한다.
    private var audioCache: [UUID: Data] = [:]
    /// 정지·새 재생 시작마다 증가시켜, 이미 취소된 비동기 요청의 결과가 뒤늦게 적용되는 것을 막는다.
    private var generation = 0

    func isPlayingMessage(_ messageID: UUID) -> Bool {
        playingMessageID == messageID
    }

    /// 안내 발화 채널(K2 §6.2 운전자 모드). 즉시 발화하고 **직전 안내를 끊는다**(latest-wins —
    /// 임박 명령이 전문 뒤에 줄 서면 시점을 놓친다). 채팅 재생이 있으면 함께 끊는다.
    /// ⚠ `activatePlaybackSession()`을 부르지 않는다 — 안내 세션의 오디오 카테고리는
    /// `BeaconTonePlayer`가 소유한다(`.playback`, `didPromote` 원복 규칙). 여기서 `.duckOthers`로
    /// 다시 세팅하면 `GuideAudioSession` 판정 밖에서 카테고리가 바뀐다.
    ///
    /// 반환 = 발화 토큰(이 재생 세대). 다음 `stop()`·새 재생이 세대를 올리므로 `isSpeakingGuidance(token:)`으로 "지금 소리가
    /// 이 발화인가"를 가른다 — 안내 기기 음성 대기 칸의 복귀 인계가 다른 모델의 발화를 끊지 않게 한다(E53 리뷰 M-1).
    @discardableResult
    func speakGuidance(_ text: String) -> Int {
        // 끊는 안내가 있으면 알린다 — 다른 칸(다른 모델)의 발화를 끊는 경우다(코드 품질 리뷰 m1). 같은 칸의 선점은 칸이
        // `lastSpoken`을 먼저 비우고 `superseded`로 처리하므로 여기서 짝이 없다.
        let interrupted = guidanceInSynth ? generation : nil
        halt()  // 세대 증가 포함 — 직전 재생의 늦은 콜백을 무효화한다
        // 더 새 안내가 그 자리를 이었다 — `superseded`(복귀 상환 표식은 세우지 않고 1회성 장부만 되살린다. 증분 리뷰 m1: 끝난
        // 세션의 종료 문장을 다음 세션이 끊을 때 `undelivered`면 맥락 밖 상환이 선다).
        notifyInterrupted(interrupted, .superseded)
        let token = generation
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return token }
        let utterance = makeUtterance(trimmed)
        armGuidanceEnd(utterance, token: token)
        ttsDiag("speakGuidance u=\(ttsDiagID(utterance)) gen=\(token) chars=\(trimmed.count)")
        beginSpeaking(utterance, kind: .guidance)
        return token
    }

    /// 안내 발화의 끝 신호(E82 V0a) — 세대가 그대로일 때만 알린다. `halt()`가 끊은 발화의 늦은 취소 신호는 세대가 달라
    /// 버려진다(그 끊김은 끊은 쪽이 따로 알린다).
    private func armGuidanceEnd(_ utterance: AVSpeechUtterance, token: Int) {
        playbackDelegate.armGuidance(source: utterance) { [weak self] completed in
            guard let self, self.generation == token else { return }
            self.guidanceEndObservers.forEach { $0(token, completed) }
        }
    }

    private func makeUtterance(_ text: String) -> AVSpeechUtterance {
        let utterance = AVSpeechUtterance(string: text)
        // STT와 같은 로케일 정본(AppLanguage) — 매핑을 재서술하지 않는다.
        // 보이스 부재 시 nil 대입 = 시스템 기본 보이스(최후 폴백 경로).
        utterance.voice = AVSpeechSynthesisVoice(language: AppLanguage.speechLocaleIdentifier)
        // 곱셈 아님 — 실측 캘리브레이션 테이블(`ListenSpeed.speechRate` 주석의 실측 표 참조).
        utterance.rate = ListenSpeed.speechRate(forMultiplier: listenSpeed)
        return utterance
    }

    /// 합성기에 넘기고 무음 감시를 건다(A86). 감시 시간 안에 진행 신호(단어 진행·끝·취소)가 없으면 갇힌 것이다 — 시작
    /// 신호는 갇힌 합성기도 곧바로 주므로 증거가 아니다.
    private func beginSpeaking(_ utterance: AVSpeechUtterance, kind: SpeechKind) {
        currentSpeech = (utterance, kind)
        synthesizer.speak(utterance)
        let gen = generation
        stall.spoke(generation: gen, at: Date())
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(DeviceSpeechStall.timeoutSeconds))
            guard let self, self.generation == gen else { return }
            switch self.stall.expired(generation: gen, at: Date()) {
            case .fine: return
            case .speakAgain: self.speakAgainOnNewSynthesizer()
            case .abandon:
                // 늦게 깼다(앱 정지) — 지난 문장은 말하지 않는다. 정지가 안내 칸에 「말하지 못했다」를 알린다.
                ttsDiag("stall abandon gen=\(gen)")
                self.stop()
                self.replaceSynthesizer()
            }
        }
    }

    /// 합성기를 새로 만든다. 델리게이트 객체는 버리지 않고 새 합성기에 붙인다(재생 중 해제 크래시, 아래 주석).
    private func replaceSynthesizer() {
        synthesizer.stopSpeaking(at: .immediate)
        synthesizer = AVSpeechSynthesizer()
        synthesizer.delegate = playbackDelegate
        stall.synthReplaced()
    }

    /// 갇힌 합성기를 버리고 새 합성기로 같은 문장을 한 번 다시 말한다(A86). 세대(발화 토큰)는 그대로다 — 안내 대기 칸의
    /// 추적과 채팅 듣기 버튼 상태가 이어진다. 델리게이트 객체는 버리지 않고 새 합성기에 붙인다(재생 중 해제 크래시, 아래 주석).
    /// 버린 합성기의 늦은 취소·끝 신호는 옛 발화의 것이라 새 발화로 장전한 칸에 닿지 않는다.
    private func speakAgainOnNewSynthesizer() {
        guard let speech = currentSpeech else { return }
        ttsDiag("stall replace gen=\(generation) u=\(ttsDiagID(speech.utterance))")
        replaceSynthesizer()
        let utterance = makeUtterance(speech.utterance.speechString)
        switch speech.kind {
        case .guidance: armGuidanceEnd(utterance, token: generation)
        case .chat: armFinishCallback(source: utterance, generation: generation)
        }
        beginSpeaking(utterance, kind: speech.kind)
    }

    /// **안내** 발화가 말하는 중인가 — 안내 기기 음성 대기 칸(`DeviceSpeechQueue`, E53)과 세션 종료 원복 대기가 읽는다.
    /// 채팅 듣기(`playMessage` — `playingMessageID`가 선다)는 세지 않는다: 안내는 채팅을 기다리지 않고 끊는다(E53 설계
    /// 리뷰 M3, 운전자 채널과 같은 우선순위). 일시정지로 남은 발화(전화 등 오디오 인터럽션 뒤)도 세지 않는다 — `isSpeaking`은
    /// 일시정지 중에도 참이라, 세면 대기 칸이 선점 문장이 올 때까지 막히고 세션 종료 원복도 발화 대기 상한까지 붙들린다(E53
    /// 횡단 리뷰 F5). "내 문장이 아직 합성기에 있는가"는 다른 술어다(`isSpeakingGuidance(token:)` — 일시정지 포함, 코드 품질 리뷰 M1).
    var isSpeakingGuidance: Bool { guidanceInSynth && !synthesizer.isPaused }

    /// 안내 발화가 합성기에 남아 있는가(말하는 중이든 일시정지든) — 끊을 때 알릴 토큰과 인계·선점의 "이 칸의 문장인가" 판정.
    private var guidanceInSynth: Bool { synthesizer.isSpeaking && playingMessageID == nil }

    /// 그 발화 토큰(`speakGuidance`의 반환)의 안내가 아직 합성기에 있는가(말하는 중이든 일시정지든). 그 뒤 다른 재생·정지가
    /// 있었으면 거짓이다. 일시정지를 빼면 끊긴 이 칸의 문장에 버림을 통지하지 못한다(코드 품질 리뷰 M1).
    func isSpeakingGuidance(token: Int) -> Bool { guidanceInSynth && generation == token }

    /// 안내 발화만 끊는다(전경 복귀 인계 — 대기 칸 자신의 정지라 알리지 않는다). 채팅 듣기는 건드리지 않는다.
    func stopGuidance() {
        guard guidanceInSynth else { return }
        halt()
    }

    /// 안내 발화를 그 칸 **밖**의 정지(받아쓰기 시작·채팅 화면 이탈·채팅 듣기 시작·오디오 인터럽션·다른 칸의 발화)가 끊었을 때
    /// 부르는 관찰자 — 인자는 끊긴 발화 토큰(E53 횡단 리뷰 F4). 끊긴 문장이 1회성 경고면 그 칸이 버림을 통지해 장부가 되살아난다.
    @ObservationIgnored private var guidanceInterruptionObservers: [(Int, DeviceSpeechDrop) -> Void] = []

    func observeGuidanceInterruption(_ observer: @escaping (Int, DeviceSpeechDrop) -> Void) {
        guidanceInterruptionObservers.append(observer)
    }

    /// 안내 발화가 합성기에서 끝났을 때 부르는 관찰자 — 인자는 발화 토큰과 「끝까지 말했는가」(합성기 델리게이트의
    /// `didFinish`면 참, 합성기가 스스로 낸 `didCancel`이면 거짓). 안내 기기 음성 대기 칸의 「말했다」 신호다(E82 V0a).
    @ObservationIgnored private var guidanceEndObservers: [(Int, Bool) -> Void] = []

    func observeGuidanceEnd(_ observer: @escaping (Int, Bool) -> Void) {
        guidanceEndObservers.append(observer)
    }

    /// 모든 재생 정지. 안내 발화를 끊었으면 관찰자에게 알린다(인계의 정지는 알리지 않는 `stopGuidance`를 쓴다).
    func stop() {
        let interrupted = guidanceInSynth ? generation : nil
        halt()
        notifyInterrupted(interrupted, .undelivered)  // 아무것도 잇지 않고 끊었다
    }

    private func notifyInterrupted(_ token: Int?, _ reason: DeviceSpeechDrop) {
        guard let token else { return }
        guidanceInterruptionObservers.forEach { $0(token, reason) }
    }

    private func halt() {
        ttsDiag("halt gen=\(generation) isSpeaking=\(synthesizer.isSpeaking)")
        generation += 1
        audioPlayer?.stop()
        audioPlayer = nil
        synthesizer.stopSpeaking(at: .immediate)
        // 진행 신호 없이 끊는 발화면 합성기가 갇혔을 수 있다 — 감시 시간 전에 끊으면 감시가 판정하지 못하니 여기서 바꾼다(A86).
        if stall.halted(at: Date()) { replaceSynthesizer() }
        currentSpeech = nil
        playingMessageID = nil
    }

    /// 응답 전문 듣기(듣기 버튼). 같은 메시지 재호출은 정지 토글이다.
    /// `text`는 마크다운 원문 — 여기서 평문화하므로 호출부는 가공하지 않는다.
    func playMessage(messageID: UUID, text: String) async {
        if playingMessageID == messageID {
            stop()
            return
        }
        stop()
        let myGeneration = generation
        let speechText = MarkdownPlainText.strip(from: text)

        // 온디바이스 낭독이 정본. 서버 폴백은 현재 로케일 보이스가 기기에 없을 때만
        // (온디바이스 합성은 네트워크와 무관해 그 외 실패 모드가 없다).
        // 지원 6개 로케일 전부 iOS 기본 보이스가 내장되어 아래 서버 경로는
        // 실사용에서 거의 도달하지 않는 안전망이다.
        if AVSpeechSynthesisVoice(language: AppLanguage.speechLocaleIdentifier) != nil {
            speak(speechText, generation: myGeneration, messageID: messageID)
            return
        }

        if speechText.count > Self.serverTextMax {
            speak(speechText, generation: myGeneration, messageID: messageID)
            return
        }

        if let cached = audioCache[messageID] {
            play(data: cached, generation: myGeneration, messageID: messageID)
            return
        }

        playingMessageID = messageID // 네트워크 왕복 중에도 버튼을 "재생 중" 상태로 보여준다.

        do {
            let data = try await requestServerTts(text: speechText)
            guard myGeneration == generation else { return } // 그사이 정지되거나 다른 재생 시작
            audioCache[messageID] = data
            play(data: data, generation: myGeneration, messageID: messageID)
        } catch {
            guard myGeneration == generation else { return }
            // 서버까지 실패하면 시스템 기본 보이스로 최후 낭독(듣기 불능 상태 금지).
            speak(speechText, generation: myGeneration, messageID: messageID)
        }
    }

    private struct TtsRequestBody: Encodable {
        let text: String
        let locale: String
    }

    private func requestServerTts(text: String) async throws -> Data {
        var request = URLRequest(url: AppConfig.apiBaseURL.appending(path: "/api/tts"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.timeoutInterval = 30
        request.httpBody = try JSONEncoder().encode(
            TtsRequestBody(text: text, locale: AppLanguage.current)
        )
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            throw APIError.badStatus(code: status, message: nil)
        }
        return data
    }

    private func activatePlaybackSession() {
        // VoiceOver 발화와 공존(dodo 스펙 §10.7 계약): 다른 오디오는 낮추고 섞어 재생.
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.duckOthers])
        try? AVAudioSession.sharedInstance().setActive(true)
    }

    private func play(data: Data, generation: Int, messageID: UUID) {
        guard generation == self.generation else { return }
        activatePlaybackSession()
        do {
            let player = try AVAudioPlayer(data: data)
            // `AVAudioPlayer.rate`는 진짜 시간 배율이라 설정 배율을 그대로 대입한다
            // (온디바이스 낭독의 캘리브레이션 테이블과 축이 다름 — `ListenSpeed` 주석 참조).
            player.enableRate = true
            player.rate = Float(listenSpeed)
            player.delegate = playbackDelegate
            armFinishCallback(source: player, generation: generation)
            audioPlayer = player
            playingMessageID = messageID
            player.play()
        } catch {
            playingMessageID = nil
        }
    }

    private func speak(_ text: String, generation: Int, messageID: UUID) {
        guard generation == self.generation else { return }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            playingMessageID = nil
            return
        }
        activatePlaybackSession()
        let utterance = makeUtterance(trimmed)
        armFinishCallback(source: utterance, generation: generation)
        playingMessageID = messageID
        ttsDiag("speakChat u=\(ttsDiagID(utterance)) gen=\(generation) chars=\(trimmed.count)")
        beginSpeaking(utterance, kind: .chat)
    }

    /// 이번 재생 세대의 종료 콜백 장전. `source`(이번 세션의 player/utterance)의
    /// 아이덴티티와 generation 이중 가드로, 정지·새 재생 뒤 늦게 도착하는 이전 세션
    /// 콜백(didCancel 등)이 새 재생의 버튼 라벨 상태를 오클리어하지 못하게 막는다.
    private func armFinishCallback(source: AnyObject, generation: Int) {
        playbackDelegate.arm(source: source) { [weak self] in
            guard let self, self.generation == generation else { return }
            self.playingMessageID = nil
        }
    }
}

/// `AVAudioPlayerDelegate`·`AVSpeechSynthesizerDelegate`는 `NSObject` 상속을 요구해
/// `@Observable` 본체와 분리한다(dodo 동일 이유). 두 재생 경로(MP3·온디바이스 합성)가
/// 재생 종료 시 같은 콜백을 쓰므로 델리게이트 하나로 합쳤다. 인스턴스는 `TtsPlayer`
/// 싱글턴이 영구 보유(수명 주석 참조 — 재생 중 해제가 크래시 원인이었다).
/// 프레임워크 콜백은 스레드 비보장이라 클래스 전체를 `@MainActor` 격리하고, 콜백은
/// 발신 객체 아이덴티티만 뽑아 메인으로 홉 — 가변 상태 접근이 전부 메인에 직렬화된다.
@MainActor
private final class TtsPlaybackDelegate: NSObject, AVAudioPlayerDelegate, AVSpeechSynthesizerDelegate {
    /// 현재 세션의 발신 객체(player/utterance) 아이덴티티. 단일 슬롯 콜백이 이전
    /// 세션의 지연 이벤트에 오호출되는 것을 발신자 대조로 차단한다.
    private var expectedSource: ObjectIdentifier?
    private var onFinish: (() -> Void)?

    /// 안내 발화의 끝 신호 칸(E82 V0a) — 채팅 듣기의 칸과 따로 둔다(안내는 버튼 라벨 상태를 쓰지 않는다).
    private var expectedGuidance: ObjectIdentifier?
    private var onGuidanceEnd: ((Bool) -> Void)?

    /// 무음 감시(A86)의 진행 신호: 합성기·발화 아이덴티티와 「단어 진행 신호인가」(끝·취소는 거짓). `TtsPlayer`가 한 번 단다.
    var onProgress: ((ObjectIdentifier, ObjectIdentifier, Bool) -> Void)?

    private nonisolated func progressed(_ synthesizer: AVSpeechSynthesizer, _ utterance: AVSpeechUtterance, word: Bool) {
        let synthID = ObjectIdentifier(synthesizer)
        let utteranceID = ObjectIdentifier(utterance)
        Task { @MainActor in self.onProgress?(synthID, utteranceID, word) }
    }

    /// 안내 발화마다 `speakGuidance`가 호출한다. 콜백 인자 = 끝까지 말했는가.
    func armGuidance(source: AnyObject, onEnd: @escaping (Bool) -> Void) {
        expectedGuidance = ObjectIdentifier(source)
        onGuidanceEnd = onEnd
    }

    /// 재생 세대마다 `armFinishCallback`이 호출한다.
    func arm(source: AnyObject, onFinish: @escaping () -> Void) {
        expectedSource = ObjectIdentifier(source)
        self.onFinish = onFinish
        // 안내 칸을 비운다 — 이 재생이 안내 발화를 끊었고, 남아 있으면 같은 주소를 받은 새 객체의 끝 신호를 안내 칸이
        // 먼저 삼켜 채팅 듣기의 종료(버튼 라벨 원복)가 오지 않는다.
        expectedGuidance = nil
        onGuidanceEnd = nil
    }

    /// 아이덴티티는 Sendable이라 격리 경계를 안전하게 넘는다(객체 자체는 안 넘김).
    private nonisolated func finished(from source: AnyObject, completed: Bool) {
        let sourceID = ObjectIdentifier(source)
        Task { @MainActor in
            if sourceID == self.expectedGuidance {
                let onEnd = self.onGuidanceEnd
                self.expectedGuidance = nil
                self.onGuidanceEnd = nil
                onEnd?(completed)
                return
            }
            guard sourceID == self.expectedSource else { return }
            self.onFinish?()
        }
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        finished(from: player, completed: flag)
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
        ttsDiag("didStart u=\(ttsDiagID(utterance))")
    }

    nonisolated func speechSynthesizer(
        _ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString characterRange: NSRange,
        utterance: AVSpeechUtterance
    ) {
        ttsDiag("willSpeak u=\(ttsDiagID(utterance)) loc=\(characterRange.location)")
        progressed(synthesizer, utterance, word: true)
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        finished(from: utterance, completed: true)
        progressed(synthesizer, utterance, word: false)
        ttsDiag("didFinish u=\(ttsDiagID(utterance))")
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        finished(from: utterance, completed: false)
        progressed(synthesizer, utterance, word: false)
        ttsDiag("didCancel u=\(ttsDiagID(utterance))")
    }
}
