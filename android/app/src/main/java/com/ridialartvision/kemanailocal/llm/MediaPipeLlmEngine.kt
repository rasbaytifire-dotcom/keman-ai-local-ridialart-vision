package com.ridialartvision.kemanailocal.llm

import android.app.ActivityManager
import android.content.Context
import android.os.Environment
import android.os.StatFs
import com.google.mediapipe.tasks.genai.llminference.LlmInference
import com.google.mediapipe.tasks.genai.llminference.LlmInferenceSession
import com.google.mediapipe.tasks.genai.llminference.ProgressListener
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.withContext
import java.io.File

data class DeviceResourceStatus(
    val totalRamGb: Float,
    val availableRamGb: Float,
    val availableStorageGb: Float
)

class MediaPipeLlmEngine(private val context: Context) {

    private var llmInference: LlmInference? = null
    private var session: LlmInferenceSession? = null
    var loadedModelName: String = "Synthèse RAG locale (aucun .task/.bin chargé)"
        private set

    fun isModelLoaded(): Boolean = session != null

    fun checkDeviceResources(): DeviceResourceStatus {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        am.getMemoryInfo(memInfo)
        val statFs = StatFs(Environment.getDataDirectory().path)
        val gb = 1024f * 1024f * 1024f
        return DeviceResourceStatus(
            totalRamGb = memInfo.totalMem / gb,
            availableRamGb = memInfo.availMem / gb,
            availableStorageGb = statFs.availableBytes / gb
        )
    }

    suspend fun loadModel(modelFile: File, maxTokens: Int = 2048): Result<Unit> =
        withContext(Dispatchers.IO) {
            runCatching {
                require(modelFile.exists()) { "Modèle introuvable : ${modelFile.absolutePath}" }
                require(modelFile.extension.lowercase() in listOf("task", "bin")) {
                    "Format non supporté : .${modelFile.extension}"
                }
                close()
                val options = LlmInference.LlmInferenceOptions.builder()
                    .setModelPath(modelFile.absolutePath)
                    .setMaxTokens(maxTokens)
                    .setPreferredBackend(LlmInference.Backend.GPU)
                    .build()
                val engine = LlmInference.createFromOptions(context, options)
                val sessionOptions = LlmInferenceSession.LlmInferenceSessionOptions.builder()
                    .setTopK(40)
                    .setTemperature(0.65f)
                    .build()
                llmInference = engine
                session = LlmInferenceSession.createFromOptions(engine, sessionOptions)
                loadedModelName = modelFile.name
            }
        }

    fun generateStreaming(promptWithContext: String): Flow<String> = callbackFlow {
        val activeSession = session
        if (activeSession == null) {
            close()
            return@callbackFlow
        }
        try {
            activeSession.addQueryChunk(promptWithContext)
            activeSession.generateResponseAsync(
                ProgressListener<String> { partialResult, done ->
                    if (!partialResult.isNullOrEmpty()) {
                        trySend(partialResult)
                    }
                    if (done) {
                        close()
                    }
                }
            )
        } catch (e: Exception) {
            close(e)
        }
        awaitClose { }
    }

    fun resetConversationContext() {
        val engine = llmInference ?: return
        session?.close()
        val sessionOptions = LlmInferenceSession.LlmInferenceSessionOptions.builder()
            .setTopK(40)
            .setTemperature(0.65f)
            .build()
        session = LlmInferenceSession.createFromOptions(engine, sessionOptions)
    }

    fun close() {
        session?.close()
        llmInference?.close()
        session = null
        llmInference = null
        loadedModelName = "Synthèse RAG locale (aucun .task/.bin chargé)"
    }
}
