package com.ridialartvision.kemanailocal.voice

import android.content.Context
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import java.util.Locale

data class TtsUiState(
    val isReady: Boolean = false,
    val isSpeaking: Boolean = false,
    val activeMessageId: String? = null,
    val speechRate: Float = 1.0f,
    val pitch: Float = 1.0f,
    val wolofAdaptationEnabled: Boolean = true
)

class KemanTtsService(context: Context) : TextToSpeech.OnInitListener {

    private val tts = TextToSpeech(context.applicationContext, this)
    private val _state = MutableStateFlow(TtsUiState())
    val state: StateFlow<TtsUiState> = _state

    private val wolofLexicon = listOf(
        Regex("\\bj[aà]mm\\s+rekk\\b", RegexOption.IGNORE_CASE) to "diamm rèk",
        Regex("\\bj[aà]mm\\b", RegexOption.IGNORE_CASE) to "diamm",
        Regex("\\bnanga\\s+def\\b", RegexOption.IGNORE_CASE) to "nannga dèf",
        Regex("\\bwaxtaan\\b", RegexOption.IGNORE_CASE) to "wakhtaan",
        Regex("\\bxalaat\\b", RegexOption.IGNORE_CASE) to "khalaat",
        Regex("\\bligg[eé]ey\\b", RegexOption.IGNORE_CASE) to "liguéy",
        Regex("\\bteranga\\b", RegexOption.IGNORE_CASE) to "téranga",
        Regex("\\bg[eë]stu\\b", RegexOption.IGNORE_CASE) to "gueustou"
    )

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            tts.language = Locale.FRENCH
            tts.voices?.firstOrNull {
                it.locale.language == "fr" && !it.isNetworkConnectionRequired
            }?.let { tts.voice = it }

            tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {
                    _state.value = _state.value.copy(isSpeaking = true, activeMessageId = utteranceId)
                }

                override fun onDone(utteranceId: String?) {
                    _state.value = _state.value.copy(isSpeaking = false, activeMessageId = null)
                }

                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) {
                    _state.value = _state.value.copy(isSpeaking = false, activeMessageId = null)
                }
            })
            _state.value = _state.value.copy(isReady = true)
        }
    }

    fun updateParameters(rate: Float, pitch: Float, wolofAdaptation: Boolean) {
        val clampedRate = rate.coerceIn(0.6f, 1.6f)
        val clampedPitch = pitch.coerceIn(0.7f, 1.4f)
        tts.setSpeechRate(clampedRate)
        tts.setPitch(clampedPitch)
        _state.value = _state.value.copy(
            speechRate = clampedRate,
            pitch = clampedPitch,
            wolofAdaptationEnabled = wolofAdaptation
        )
    }

    fun speak(messageId: String, markdownText: String) {
        if (!_state.value.isReady) return
        if (_state.value.activeMessageId == messageId && _state.value.isSpeaking) {
            stop()
            return
        }
        var clean = markdownText
            .replace(Regex("\\*\\*(.*?)\\*\\*"), "$1")
            .replace(Regex("^#+\\s+", RegexOption.MULTILINE), "")
            .replace("`", "")

        if (_state.value.wolofAdaptationEnabled) {
            wolofLexicon.forEach { (regex, phonetic) -> clean = clean.replace(regex, phonetic) }
            clean = clean.replace("ñ", "gn").replace("ŋ", "ng")
        }

        tts.setSpeechRate(_state.value.speechRate)
        tts.setPitch(_state.value.pitch)
        tts.speak(clean, TextToSpeech.QUEUE_FLUSH, null, messageId)
    }

    fun stop() {
        tts.stop()
        _state.value = _state.value.copy(isSpeaking = false, activeMessageId = null)
    }

    fun shutdown() {
        tts.stop()
        tts.shutdown()
    }
}
