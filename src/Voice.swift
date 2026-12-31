import AppKit
import AVFoundation
import Speech

@MainActor
final class Voice: NSObject, AVSpeechSynthesizerDelegate {
    var emit: (Payload) -> Void = { _ in }

    private var capture: String?
    private var engine: AVAudioEngine?
    private var recognizer: SFSpeechRecognizer?
    private var job: SFSpeechRecognitionTask?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var lastPhrase = ""
    private var silenceTimer, limitTimer: DispatchWorkItem?

    private let synth = AVSpeechSynthesizer()
    private var utterance: AVSpeechUtterance?
    private var finished: CheckedContinuation<Void, Never>?

    private func permissions() async throws {
        let mic = await AVCaptureDevice.requestAccess(for: .audio)
        guard mic else { throw Problem("Allow Jarv microphone access in System Settings to use voice.") }
        var auth = SFSpeechRecognizer.authorizationStatus()
        if auth == .notDetermined {
            auth = await withCheckedContinuation { c in
                SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) }
            }
        }
        guard auth == .authorized else { throw Problem("Allow Jarv speech recognition in System Settings.") }
    }

    func listen(_ id: String) async throws {
        stop()
        guard NSApp.isActive else { throw Problem("Bring Jarv to the front to use the microphone.") }
        capture = id
        do {
            try await permissions()
            guard capture == id, NSApp.isActive else { throw Problem("Tap the microphone again to start.") }
            guard let sr = SFSpeechRecognizer(locale: Locale(identifier: "en-US")),
                  sr.supportsOnDeviceRecognition else {
                throw Problem("On-device English recognition isn’t ready. Check English (US) dictation in System Settings or type your command.")
            }
            let req = SFSpeechAudioBufferRecognitionRequest()
            req.requiresOnDeviceRecognition = true
            req.shouldReportPartialResults = true
            req.contextualStrings = ["Hey Jarvis", "Jarvis", "Claude Code", "Codex", "Daybook", "Coding Station"]
            let audio = AVAudioEngine()
            let input = audio.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.channelCount > 0, format.sampleRate > 0 else { throw Problem("No microphone is available.") }
            recognizer = sr
            request = req
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                req.append(buffer)
            }
            engine = audio
            audio.prepare()
            try audio.start()
            let start = Date()
            job = sr.recognitionTask(with: req) { [weak self] result, error in
                let phrase = result?.bestTranscription.formattedString
                let final = result?.isFinal ?? false
                let code = (error as NSError?)?.code
                DispatchQueue.main.async {
                    guard let self, self.capture == id else { return }
                    if let phrase { self.receive(id, phrase, final: final) }
                    if let code, self.capture == id {
                        if code == 1110 && Date().timeIntervalSince(start) > 2 {
                            self.finish(id)
                        } else {
                            self.micOff(id)
                            self.event(id, "error", "Recognition stopped. Check your microphone and on-device English dictation, then try again.")
                        }
                    }
                }
            }
            let timeout = DispatchWorkItem { [weak self] in self?.finish(id) }
            limitTimer = timeout
            DispatchQueue.main.asyncAfter(deadline: .now() + 45, execute: timeout)
        } catch {
            micOff(id)
            throw error
        }
    }

    private func receive(_ id: String, _ phrase: String, final: Bool) {
        guard capture == id else { return }
        if !phrase.isEmpty { lastPhrase = String(phrase.prefix(4000)) }
        if final { finish(id); return }
        if lastPhrase.isEmpty { return }
        event(id, "partial", lastPhrase)
        silenceTimer?.cancel()
        let timer = DispatchWorkItem { [weak self] in self?.finish(id) }
        silenceTimer = timer
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.45, execute: timer)
    }

    private func event(_ id: String, _ type: String, _ value: String) {
        emit(["kind": "speech", "id": id, "type": type, "value": value])
    }

    private func finish(_ id: String) {
        guard id == capture else { return }
        let value = lastPhrase
        micOff(id)
        if NSApp.isActive { event(id, value.isEmpty ? "timeout" : "final", value) }
    }

    func micOff(_ id: String) {
        guard id == capture else { return }
        capture = nil
        silenceTimer?.cancel()
        limitTimer?.cancel()
        if let engine {
            engine.stop()
            engine.inputNode.removeTap(onBus: 0)
        }
        engine = nil
        request?.endAudio()
        job?.cancel()
        request = nil
        job = nil
        recognizer = nil
        lastPhrase = ""
    }

    func stop() {
        if let capture { micOff(capture) }
        quiet()
    }

    func voices() -> [[String: String]] {
        AVSpeechSynthesisVoice.speechVoices()
            .filter { $0.language.hasPrefix("en") }
            .sorted { $0.name.localizedCompare($1.name) == .orderedAscending }
            .map { ["name": $0.name, "id": $0.identifier, "lang": $0.language] }
    }

    func speak(_ text: String, voice: String) async {
        stop()
        guard NSApp.isActive, !text.isEmpty else { return }
        let item = AVSpeechUtterance(string: text)
        item.voice = (voice.isEmpty ? nil : AVSpeechSynthesisVoice(identifier: voice))
            ?? AVSpeechSynthesisVoice(language: "en-GB") ?? AVSpeechSynthesisVoice(language: "en-US")
        item.rate = AVSpeechUtteranceDefaultSpeechRate
        synth.delegate = self
        await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
            utterance = item
            finished = c
            synth.speak(item)
        }
    }

    func quiet() {
        if utterance != nil { synth.stopSpeaking(at: .immediate) }
        resolveSpeech()
    }

    private func resolveSpeech() {
        utterance = nil
        let callback = finished
        finished = nil
        callback?.resume()
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { [weak self] in
            if self?.utterance === utterance { self?.resolveSpeech() }
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        DispatchQueue.main.async { [weak self] in
            if self?.utterance === utterance { self?.resolveSpeech() }
        }
    }
}
