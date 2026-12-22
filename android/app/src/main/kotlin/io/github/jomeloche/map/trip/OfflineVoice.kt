package io.github.jomeloche.map.trip

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.Voice
import com.stadiamaps.ferrostar.core.AndroidTtsObserver
import com.stadiamaps.ferrostar.core.AndroidTtsStatusListener
import io.github.jomeloche.map.core.ApiLanguage
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import uniffi.ferrostar.SpokenInstruction

enum class VoiceStatus { STARTING, READY, NO_OFFLINE_VOICE }

/**
 * Speaks directions with a voice that is stored on the phone.
 *
 * Some voices are made on the speech company's servers, Google's on most phones. They would receive
 * every street name of the trip, so this stays silent when no offline voice is installed.
 */
class OfflineVoice(context: Context, language: ApiLanguage) : AndroidTtsStatusListener {
    private val locale = if (language == ApiLanguage.FRENCH) Locale.CANADA_FRENCH else Locale.CANADA

    val observer = AndroidTtsObserver(context, statusObserver = this)

    private val _status = MutableStateFlow(VoiceStatus.STARTING)
    val status: StateFlow<VoiceStatus> = _status.asStateFlow()

    /** Call again after the user may have installed a voice. */
    fun start() {
        if (observer.tts != null) return
        _status.value = VoiceStatus.STARTING
        observer.start()
    }

    fun say(text: String) =
        observer.onSpokenInstructionTrigger(SpokenInstruction(text, null, 0.0, UUID.randomUUID()))

    override fun onTtsInitialized(tts: TextToSpeech?, status: Int) {
        val voice = tts?.let(::offlineVoice)
        if (voice != null && tts.setVoice(voice) == TextToSpeech.SUCCESS) {
            _status.value = VoiceStatus.READY
        } else {
            observer.shutdown()
            _status.value = VoiceStatus.NO_OFFLINE_VOICE
        }
    }

    private fun offlineVoice(tts: TextToSpeech): Voice? {
        val usable = tts.voices.orEmpty().filter {
            it.locale.language == locale.language && !it.isNetworkConnectionRequired &&
                TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features.orEmpty()
        }
        // The user's own choice first, then a Canadian voice, then the best that is there.
        return usable.firstOrNull { it.name == tts.defaultVoice?.name }
            ?: usable.filter { it.locale.country == locale.country }.maxByOrNull { it.quality }
            ?: usable.maxByOrNull { it.quality }
    }

    override fun onTtsShutdownAndRelease() = Unit

    override fun onTtsSpeakError(utteranceId: String, status: Int) = Unit
}
