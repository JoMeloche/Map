import AVFoundation
@preconcurrency import FerrostarCore
import Foundation

/// Speaks with a voice in the language of the directions. The voices are part of iOS and run on the phone.
final class Voice: SpeechSynthesizer {
    private let synthesizer = AVSpeechSynthesizer()
    private let voice: AVSpeechSynthesisVoice? = {
        let languages = Preferences.isFrench ? ["fr-CA", "fr-FR"] : ["en-CA", "en-US"]
        return languages.lazy.compactMap { AVSpeechSynthesisVoice(language: $0) }.first
    }()

    var isSpeaking: Bool { synthesizer.isSpeaking }

    func speak(_ utterance: AVSpeechUtterance) {
        utterance.voice = voice
        synthesizer.speak(utterance)
    }

    @discardableResult func stopSpeaking(at boundary: AVSpeechBoundary) -> Bool {
        synthesizer.stopSpeaking(at: boundary)
    }
}
