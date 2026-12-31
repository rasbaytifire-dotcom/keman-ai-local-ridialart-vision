import JSZip from 'jszip';

export interface AndroidSourceFile {
  path: string;
  category: 'Configuration' | 'IA & RAG' | 'Voix & Export' | 'Interface Compose';
  description: string;
  content: string;
}

export const ANDROID_PROJECT_FILES: AndroidSourceFile[] = [
  {
    path: 'app/build.gradle.kts',
    category: 'Configuration',
    description: 'Dépendances MediaPipe Tasks GenAI, Room SQLite, PdfBox-Android et Jetpack Compose Material 3.',
    content: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

android {
    namespace = "com.ridialartvision.kemanailocal"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.ridialartvision.kemanailocal"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    buildFeatures {
        compose = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2025.02.00")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.navigation:navigation-compose:2.8.9")

    // Google MediaPipe LLM Inference (100 % hors-ligne)
    implementation("com.google.mediapipe:tasks-genai:0.10.27")

    // Persistance locale Room / SQLite (2.7.1 compatible Kotlin 2.1 + KSP)
    val roomVersion = "2.7.1"
    implementation("androidx.room:room-runtime:\$roomVersion")
    implementation("androidx.room:room-ktx:\$roomVersion")
    ksp("androidx.room:room-compiler:\$roomVersion")

    // Extraction PDF native + DocumentFile SAF
    implementation("com.tom-roush:pdfbox-android:2.0.27.0")
    implementation("androidx.documentfile:documentfile:1.0.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}`,
  },
  {
    path: 'app/src/main/AndroidManifest.xml',
    category: 'Configuration',
    description: 'Permissions stockage complet (MANAGE_EXTERNAL_STORAGE + SAF) et requêtes VoxArt Studio.',
    content: `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- Accès complet au stockage pour explorer Documents, Téléchargements et dossiers personnels -->
    <uses-permission android:name="android.permission.MANAGE_EXTERNAL_STORAGE"
        tools:ignore="ScopedStorage" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE"
        android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE"
        android:maxSdkVersion="29" />
    <!-- Optionnel uniquement si l'utilisateur télécharge un modèle Gemma depuis l'écran Modèles -->
    <uses-permission android:name="android.permission.INTERNET" />

    <queries>
        <intent>
            <action android:name="android.intent.action.SEND" />
            <data android:mimeType="text/plain" />
        </intent>
    </queries>

    <application
        android:name=".KemanApplication"
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="Keman AI Local"
        android:supportsRtl="true"
        android:theme="@style/Theme.KemanAiLocal">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>`,
  },
  {
    path: 'app/src/main/java/com/ridialartvision/kemanailocal/llm/MediaPipeLlmEngine.kt',
    category: 'IA & RAG',
    description: 'Moteur local MediaPipe LlmInference (.task / .bin) avec streaming temps réel et mémoire conversationnelle.',
    content: `package com.ridialartvision.kemanailocal.llm

import android.app.ActivityManager
import android.content.Context
import android.os.Environment
import android.os.StatFs
import com.google.mediapipe.tasks.genai.llminference.LlmInference
import com.google.mediapipe.tasks.genai.llminference.LlmInferenceSession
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
    private var loadedModelPath: String? = null

    val systemPersonaPrompt = """
        Tu es Keman AI Local, conçu par Studio RidiaLArt-Vision.
        Tu fonctionnes 100 % hors-ligne sur smartphone.
        Identité : assistant rigoureux, fidèle aux réalités culturelles sénégalaises et africaines (zéro cliché),
        bilingue français avec respect des expressions wolof (Jàmm rekk, Teranga, Waxtaan, Xalaat, Liggéey).
        Règle stricte : cite toujours exactement les fichiers et dossiers fournis dans le contexte RAG.
    """.trimIndent()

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
                require(modelFile.exists()) { "Modèle introuvable : \${modelFile.absolutePath}" }
                require(modelFile.extension in listOf("task", "bin")) {
                    "Format non supporté : .\${modelFile.extension} (attendu .task ou .bin)"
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
                loadedModelPath = modelFile.absolutePath
            }
        }

    fun generateStreaming(promptWithContext: String): Flow<String> = callbackFlow {
        val activeSession = session ?: run {
            trySend("Aucun modèle .task/.bin n'est chargé. Ouvrez l'écran Modèles.")
            close()
            return@callbackFlow
        }
        activeSession.addQueryChunk(promptWithContext)
        activeSession.generateResponseAsync { partialResult, done ->
            if (partialResult != null) {
                trySend(partialResult)
            }
            if (done) {
                close()
            }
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
        loadedModelPath = null
    }
}`,
  },
  {
    path: 'app/src/main/java/com/ridialartvision/kemanailocal/rag/KemanDatabase.kt',
    category: 'IA & RAG',
    description: 'Base Room/SQLite persistante pour documents, chunks vectoriels/TF-IDF, fiches culturelles et historique.',
    content: `package com.ridialartvision.kemanailocal.rag

import android.content.Context
import androidx.room.*
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "indexed_documents")
data class DocumentEntity(
    @PrimaryKey val id: String,
    val name: String,
    val folderPath: String,
    val extension: String,
    val sizeBytes: Long,
    val fullText: String,
    val chunkCount: Int,
    val indexedAt: Long,
    val isCulturalSheet: Boolean = false
)

@Entity(
    tableName = "document_chunks",
    foreignKeys = [ForeignKey(
        entity = DocumentEntity::class,
        parentColumns = ["id"],
        childColumns = ["documentId"],
        onDelete = ForeignKey.CASCADE
    )],
    indices = [Index("documentId")]
)
data class ChunkEntity(
    @PrimaryKey val id: String,
    val documentId: String,
    val documentName: String,
    val folderPath: String,
    val chunkIndex: Int,
    val text: String,
    val serializedTermFreq: String,
    val tokenCount: Int
)

@Entity(tableName = "conversations")
data class ConversationEntity(
    @PrimaryKey val id: String,
    val title: String,
    val updatedAt: Long
)

@Entity(tableName = "messages")
data class MessageEntity(
    @PrimaryKey val id: String,
    val conversationId: String,
    val role: String,
    val content: String,
    val citationsJson: String,
    val timestamp: Long
)

@Dao
interface RagDao {
    @Query("SELECT * FROM indexed_documents ORDER BY indexedAt DESC")
    fun observeDocuments(): Flow<List<DocumentEntity>>

    @Query("SELECT * FROM indexed_documents")
    suspend fun getAllDocuments(): List<DocumentEntity>

    @Query("SELECT * FROM document_chunks")
    suspend fun getAllChunks(): List<ChunkEntity>

    @Query("SELECT COUNT(*) FROM document_chunks")
    fun observeChunkCount(): Flow<Int>

    @Query("SELECT * FROM indexed_documents WHERE name = :name AND folderPath = :folderPath LIMIT 1")
    suspend fun findDocumentByNameAndFolder(name: String, folderPath: String): DocumentEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertDocument(doc: DocumentEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertChunks(chunks: List<ChunkEntity>)

    @Query("DELETE FROM document_chunks WHERE documentId = :docId")
    suspend fun deleteChunksForDocument(docId: String)

    @Query("DELETE FROM indexed_documents WHERE id = :docId")
    suspend fun deleteDocument(docId: String)

    @Query("DELETE FROM indexed_documents")
    suspend fun clearAllDocuments()
}

@Database(
    entities = [DocumentEntity::class, ChunkEntity::class, ConversationEntity::class, MessageEntity::class],
    version = 1,
    exportSchema = false
)
abstract class KemanDatabase : RoomDatabase() {
    abstract fun ragDao(): RagDao

    companion object {
        const val DB_NAME = "keman_local_rag.db"

        fun getDatabaseSizeBytes(context: Context): Long {
            val dbFile = context.getDatabasePath(DB_NAME)
            val walFile = context.getDatabasePath("\$DB_NAME-wal")
            return (if (dbFile.exists()) dbFile.length() else 0L) +
                   (if (walFile.exists()) walFile.length() else 0L)
        }
    }
}`,
  },
  {
    path: 'app/src/main/java/com/ridialartvision/kemanailocal/rag/DocumentExtractors.kt',
    category: 'IA & RAG',
    description: 'Extracteurs natifs Android hors-ligne : TXT, MD, SRT, VTT, JSON, CSV, LRC, PDF (PdfBox) et DOCX (XML ZipInputStream).',
    content: `package com.ridialartvision.kemanailocal.rag

import android.content.Context
import android.net.Uri
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import com.tom_roush.pdfbox.text.PDFTextStripper
import org.xmlpull.v1.XmlPullParser
import org.xmlpull.v1.XmlPullParserFactory
import java.io.InputStream
import java.util.zip.ZipInputStream

object DocumentExtractors {

    fun initPdfBox(context: Context) {
        PDFBoxResourceLoader.init(context.applicationContext)
    }

    fun extractText(context: Context, uri: Uri, fileName: String): String {
        val ext = fileName.substringAfterLast('.', "").lowercase()
        context.contentResolver.openInputStream(uri)?.use { stream ->
            return when (ext) {
                "pdf" -> extractPdf(stream)
                "docx" -> extractDocx(stream)
                "srt", "vtt" -> cleanSubtitles(stream.bufferedReader().readText())
                "lrc" -> cleanLrc(stream.bufferedReader().readText())
                else -> stream.bufferedReader().readText()
            }
        } ?: error("Impossible d'ouvrir le flux pour \$fileName")
    }

    private fun extractPdf(stream: InputStream): String {
        PDDocument.load(stream).use { document ->
            val stripper = PDFTextStripper()
            return stripper.getText(document).trim()
        }
    }

    private fun extractDocx(stream: InputStream): String {
        val sb = StringBuilder()
        ZipInputStream(stream).use { zip ->
            var entry = zip.nextEntry
            while (entry != null) {
                if (entry.name == "word/document.xml") {
                    val parser = XmlPullParserFactory.newInstance().newPullParser()
                    parser.setInput(zip, "UTF-8")
                    var eventType = parser.eventType
                    while (eventType != XmlPullParser.END_DOCUMENT) {
                        if (eventType == XmlPullParser.START_TAG && parser.name == "t") {
                            sb.append(parser.nextText())
                        } else if (eventType == XmlPullParser.END_TAG && parser.name == "p") {
                            sb.append("\\n\\n")
                        }
                        eventType = parser.next()
                    }
                    break
                }
                entry = zip.nextEntry
            }
        }
        return sb.toString().trim()
    }

    private fun cleanSubtitles(raw: String): String =
        raw.lines()
            .filterNot { it.trim().matches(Regex("^\\\\d+\$")) || it.contains("-->") || it.startsWith("WEBVTT") }
            .joinToString("\\n")
            .replace(Regex("\\\\n{3,}"), "\\n\\n")
            .trim()

    private fun cleanLrc(raw: String): String =
        raw.lines()
            .map { it.replace(Regex("\\\\[\\\\d{1,2}:\\\\d{2}(?:[.:]\\\\d{1,3})?\\\\]"), "").trim() }
            .filter { it.isNotEmpty() }
            .joinToString("\\n")
}`,
  },
  {
    path: 'app/src/main/java/com/ridialartvision/kemanailocal/rag/BilingualRagEngine.kt',
    category: 'IA & RAG',
    description: 'Découpage en chunks et moteur TF-IDF / BM25 bilingue français/wolof sans internet avec traçabilité.',
    content: `package com.ridialartvision.kemanailocal.rag

import java.text.Normalizer
import kotlin.math.ln

data class RagCitation(
    val documentId: String,
    val documentName: String,
    val folderPath: String,
    val chunkIndex: Int,
    val score: Double,
    val excerpt: String
)

object BilingualRagEngine {

    private val frStopwords = setOf("le", "la", "les", "de", "des", "du", "un", "une", "et", "ou", "dans", "pour", "avec", "sur", "par", "est", "sont")
    private val woStopwords = setOf("ci", "bi", "gi", "ji", "ki", "li", "mi", "si", "wi", "yi", "ak", "ne", "di", "dafa", "dina", "na", "nga", "nu", "ko", "leen")

    private val bilingualBridge = mapOf(
        "teranga" to listOf("hospitalite", "accueil", "partage"),
        "jamm" to listOf("paix", "serenite", "concorde"),
        "xalaat" to listOf("reflexion", "pensee", "analyse"),
        "waxtaan" to listOf("dialogue", "discussion", "parole"),
        "liggeey" to listOf("travail", "effort", "oeuvre"),
        "gestu" to listOf("recherche", "etude", "enquete")
    )

    fun normalize(text: String): String =
        Normalizer.normalize(text.lowercase(), Normalizer.Form.NFD)
            .replace(Regex("\\\\p{InCombiningDiacriticalMarks}+"), "")
            .replace("ñ", "n")
            .replace("ŋ", "n")

    fun tokenize(text: String): List<String> =
        normalize(text).split(Regex("[^a-z0-9]+"))
            .filter { it.length >= 2 && it !in frStopwords && it !in woStopwords }

    fun chunkDocument(doc: DocumentEntity, maxChars: Int = 680): List<ChunkEntity> {
        val paragraphs = doc.fullText.split(Regex("\\\\n{2,}")).map { it.trim() }.filter { it.isNotEmpty() }
        val chunks = mutableListOf<String>()
        var buffer = ""
        for (para in paragraphs) {
            if ((buffer.length + para.length) > maxChars && buffer.isNotEmpty()) {
                chunks.add(buffer.trim())
                buffer = para
            } else {
                buffer = if (buffer.isEmpty()) para else "$buffer\\n\\n$para"
            }
        }
        if (buffer.isNotEmpty()) chunks.add(buffer.trim())

        return chunks.mapIndexed { idx, text ->
            val tokens = tokenize("\${doc.name} \${doc.folderPath} $text")
            val tfMap = tokens.groupingBy { it }.eachCount()
            val serialized = tfMap.entries.joinToString(";") { "\${it.key}:\${it.value}" }
            ChunkEntity(
                id = "\${doc.id}::\$idx",
                documentId = doc.id,
                documentName = doc.name,
                folderPath = doc.folderPath,
                chunkIndex = idx,
                text = text,
                serializedTermFreq = serialized,
                tokenCount = tokens.size.coerceAtLeast(1)
            )
        }
    }

    fun search(query: String, chunks: List<ChunkEntity>, topK: Int = 5): List<RagCitation> {
        if (chunks.isEmpty()) return emptyList()
        val baseTokens = tokenize(query)
        val queryTokens = (baseTokens + baseTokens.flatMap { bilingualBridge[it].orEmpty() }).distinct()
        val total = chunks.size
        val avgLen = chunks.map { it.tokenCount }.average().coerceAtLeast(1.0)

        return chunks.mapNotNull { chunk ->
            val tfMap = chunk.serializedTermFreq.split(";").mapNotNull {
                val p = it.split(":")
                if (p.size == 2) p[0] to (p[1].toIntOrNull() ?: 0) else null
            }.toMap()

            var score = 0.0
            for (token in queryTokens) {
                val tf = tfMap[token] ?: 0
                if (tf > 0) {
                    val idf = ln(1.0 + total.toDouble())
                    val bm25 = (tf * 2.4) / (tf + 1.4 * (0.28 + 0.72 * (chunk.tokenCount / avgLen)))
                    score += idf * bm25 * if (token in baseTokens) 1.0 else 0.65
                }
            }
            if (score > 0.2) {
                RagCitation(chunk.documentId, chunk.documentName, chunk.folderPath, chunk.chunkIndex, score, chunk.text.take(200))
            } else null
        }.sortedByDescending { it.score }.take(topK)
    }

    fun findMatchingDocument(query: String, documents: List<DocumentEntity>): DocumentEntity? {
        val tokens = tokenize(query)
        if (tokens.isEmpty()) return null
        return documents.maxByOrNull { doc: DocumentEntity ->
            val normName = normalize(doc.name)
            val normBody = normalize(doc.fullText)
            var score = 0
            for (t in tokens) {
                score += when {
                    normName.contains(t) -> 3
                    normBody.contains(t) -> 1
                    else -> 0
                }
            }
            score
        }?.takeIf { doc ->
            val normName = normalize(doc.name)
            tokens.any { t -> normName.contains(t) }
        }
    }
}`,
  },
  {
    path: 'app/src/main/java/com/ridialartvision/kemanailocal/voice/KemanTtsService.kt',
    category: 'Voix & Export',
    description: 'Service TextToSpeech natif hors-ligne avec contrôle vitesse, ton et adaptation phonétique bilingue français-wolof.',
    content: `package com.ridialartvision.kemanailocal.voice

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
        Regex("\\\\bj[aà]mm\\\\s+rekk\\\\b", RegexOption.IGNORE_CASE) to "diamm rèk",
        Regex("\\\\bj[aà]mm\\\\b", RegexOption.IGNORE_CASE) to "diamm",
        Regex("\\\\bnanga\\\\s+def\\\\b", RegexOption.IGNORE_CASE) to "nannga dèf",
        Regex("\\\\bwaxtaan\\\\b", RegexOption.IGNORE_CASE) to "wakhtaan",
        Regex("\\\\bxalaat\\\\b", RegexOption.IGNORE_CASE) to "khalaat",
        Regex("\\\\bligg[eé]ey\\\\b", RegexOption.IGNORE_CASE) to "liguéy",
        Regex("\\\\bteranga\\\\b", RegexOption.IGNORE_CASE) to "téranga",
        Regex("\\\\bg[eë]stu\\\\b", RegexOption.IGNORE_CASE) to "gueustou"
    )

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            tts.language = Locale.FRENCH
            // Privilégier une voix française hors-ligne si disponible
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
            .replace(Regex("\\\\*\\\\*(.*?)\\\\*\\\\*"), "\$1")
            .replace(Regex("^#+\\\\s+", RegexOption.MULTILINE), "")
            .replace("\`", "")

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
}`,
  },
  {
    path: 'app/src/main/java/com/ridialartvision/kemanailocal/voice/VoxArtAndExportBridge.kt',
    category: 'Voix & Export',
    description: 'Passerelle VoxArt Studio (ACTION_SEND text/plain), sauvegarde directe sur stockage et export PDF Studio RidiaLArt-Vision.',
    content: `package com.ridialartvision.kemanailocal.voice

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import android.os.Environment
import java.io.File

object VoxArtAndExportBridge {

    fun shareToVoxArtStudio(context: Context, text: String, title: String = "Création Keman AI") {
        val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, title)
            putExtra(Intent.EXTRA_TEXT, text)
        }
        val chooser = Intent.createChooser(sendIntent, "Partager vers VoxArt Studio")
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(chooser)
    }

    fun saveDirectTextFile(folderRelativePath: String, fileName: String, content: String): File {
        val root = Environment.getExternalStorageDirectory()
        val targetDir = File(root, folderRelativePath).apply { mkdirs() }
        val safeName = if (fileName.endsWith(".txt") || fileName.endsWith(".md")) fileName else "\$fileName.md"
        val outFile = File(targetDir, safeName)
        outFile.writeText(content, Charsets.UTF_8)
        return outFile
    }

    fun exportStructuredPdf(title: String, body: String, fileName: String): File {
        val pdf = PdfDocument()
        val pageInfo = PdfDocument.PageInfo.Builder(595, 842, 1).create()
        val page = pdf.startPage(pageInfo)
        val canvas = page.canvas

        val headerBg = Paint().apply { color = Color.parseColor("#11111B") }
        val accentPaint = Paint().apply {
            color = Color.parseColor("#F59E0B")
            textSize = 14f
            isFakeBoldText = true
        }
        val bodyPaint = Paint().apply {
            color = Color.parseColor("#1E1E2E")
            textSize = 11f
        }

        canvas.drawRect(0f, 0f, 595f, 72f, headerBg)
        canvas.drawText("STUDIO RIDIALART-VISION — Keman AI Local", 36f, 42f, accentPaint)

        var y = 104f
        canvas.drawText(title, 36f, y, bodyPaint.apply { isFakeBoldText = true; textSize = 15f })
        y += 28f
        bodyPaint.isFakeBoldText = false
        bodyPaint.textSize = 11f

        body.lines().forEach { line ->
            if (y < 800f) {
                canvas.drawText(line.take(86), 36f, y, bodyPaint)
                y += 16f
            }
        }
        pdf.finishPage(page)

        val outDir = File(
            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),
            "Studio_RidiaLArt_Vision"
        ).apply { mkdirs() }
        val outFile = File(outDir, "\$fileName.pdf")
        outFile.outputStream().use { pdf.writeTo(it) }
        pdf.close()
        return outFile
    }
}`,
  },
  {
    path: 'app/src/main/java/com/ridialartvision/kemanailocal/ui/RagDashboardScreen.kt',
    category: 'Interface Compose',
    description: 'Tableau de bord RAG Jetpack Compose : fichiers indexés, nombre de chunks, taille Room, réindexation et purge à la demande.',
    content: `package com.ridialartvision.kemanailocal.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.ridialartvision.kemanailocal.rag.DocumentEntity

@Composable
fun RagDashboardScreen(
    documents: List<DocumentEntity>,
    totalChunks: Int,
    roomDbSizeBytes: Long,
    onPickFolderOrFiles: () -> Unit,
    onReindexAll: () -> Unit,
    onClearIndex: () -> Unit,
    onDeleteDocument: (String) -> Unit
) {
    val dbSizeFormatted = String.format("%.2f Mo", roomDbSizeBytes / (1024f * 1024f))

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Tableau de bord RAG Local", style = MaterialTheme.typography.titleLarge, color = Color(0xFFCDD6F4))

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            MetricTile("Fichiers", documents.size.toString(), Modifier.weight(1f))
            MetricTile("Chunks", totalChunks.toString(), Modifier.weight(1f))
            MetricTile("Base Room", dbSizeFormatted, Modifier.weight(1f))
        }

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(
                onClick = onPickFolderOrFiles,
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFF59E0B), contentColor = Color(0xFF11111B))
            ) {
                Icon(Icons.Default.FolderOpen, contentDescription = null)
                Spacer(Modifier.width(6.dp))
                Text("Indexer")
            }
            OutlinedButton(onClick = onReindexAll) {
                Icon(Icons.Default.Refresh, contentDescription = null)
                Spacer(Modifier.width(6.dp))
                Text("Mettre à jour")
            }
            OutlinedButton(onClick = onClearIndex) {
                Icon(Icons.Default.DeleteSweep, contentDescription = null, tint = Color(0xFFF38BA8))
                Spacer(Modifier.width(6.dp))
                Text("Effacer", color = Color(0xFFF38BA8))
            }
        }

        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(documents, key = { it.id }) { doc ->
                Surface(
                    color = Color(0xFF1E1E2E),
                    shape = MaterialTheme.shapes.medium,
                    border = BorderStroke(1.dp, Color(0xFF313244))
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(doc.name, color = Color(0xFFCDD6F4))
                            Text(
                                "\${doc.folderPath} · \${doc.chunkCount} chunks · \${doc.extension.uppercase()}",
                                style = MaterialTheme.typography.bodySmall,
                                color = Color(0xFFA6ADC8)
                            )
                        }
                        TextButton(onClick = { onDeleteDocument(doc.id) }) {
                            Text("Retirer", color = Color(0xFFF38BA8))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MetricTile(label: String, value: String, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier,
        color = Color(0xFF1E1E2E),
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(1.dp, Color(0xFF313244))
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = Color(0xFFA6ADC8))
            Text(value, style = MaterialTheme.typography.titleMedium, color = Color(0xFF89B4FA))
        }
    }
}`,
  },
  {
    path: 'app/src/main/java/com/ridialartvision/kemanailocal/ui/KemanTheme.kt',
    category: 'Interface Compose',
    description: 'Thème sombre Studio RidiaLArt-Vision (#11111B / #1E1E2E, accents or #F59E0B et bleu #89B4FA).',
    content: `package com.ridialartvision.kemanailocal.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val KemanDarkPalette = darkColorScheme(
    primary = Color(0xFFF59E0B),
    onPrimary = Color(0xFF11111B),
    secondary = Color(0xFF89B4FA),
    onSecondary = Color(0xFF11111B),
    background = Color(0xFF11111B),
    onBackground = Color(0xFFCDD6F4),
    surface = Color(0xFF1E1E2E),
    onSurface = Color(0xFFCDD6F4),
    outline = Color(0xFF313244)
)

@Composable
fun KemanAiLocalTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = KemanDarkPalette,
        content = content
    )
}`,
  },
  {
    path: 'app/src/main/java/com/ridialartvision/kemanailocal/ui/KemanBrandLogo.kt',
    category: 'Interface Compose',
    description: 'Composant Jetpack Compose affichant le logo circulaire officiel Keman AI par Studio RidiaLArt-Vision.',
    content: `package com.ridialartvision.kemanailocal.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.ridialartvision.kemanailocal.R

@Composable
fun KemanBrandLogo(size: Dp = 44.dp, modifier: Modifier = Modifier) {
    Image(
        painter = painterResource(id = R.drawable.keman_logo),
        contentDescription = "Logo Keman AI par Studio RidiaLArt-Vision",
        contentScale = ContentScale.Crop,
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .border(1.5.dp, Color(0xFFF59E0B).copy(alpha = 0.55f), CircleShape)
    )
}`,
  },
  {
    path: 'app/src/main/java/com/ridialartvision/kemanailocal/ui/GlassChatAndWallpaper.kt',
    category: 'Interface Compose',
    description: 'Interface chat épurée style Gemini avec sélecteur d’image galerie et effet verre réglable (opacité & flou).',
    content: `package com.ridialartvision.kemanailocal.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

data class GlassAppearanceState(
    val wallpaperUri: Uri? = null,
    val glassOpacity: Float = 0.48f,
    val glassBlurDp: Float = 18f,
    val backdropScrim: Float = 0.42f
)

@Composable
fun GlassChatTopBar(
    onOpenDrawer: () -> Unit,
    onOpenModelDropdown: () -> Unit,
    onOpenAppearance: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onOpenDrawer) {
                Icon(Icons.Default.Menu, contentDescription = "Menu", tint = Color(0xFFCDD6F4))
            }
            TextButton(onClick = onOpenModelDropdown) {
                Text("Keman AI", color = Color(0xFFCDD6F4))
                Icon(Icons.Default.KeyboardArrowDown, contentDescription = "Modèles", tint = Color(0xFFA6ADC8))
            }
        }
        IconButton(onClick = onOpenAppearance) {
            KemanBrandLogo(size = 34.dp)
        }
    }
}

@Composable
fun AppearanceCustomizerSheet(
    state: GlassAppearanceState,
    onUpdate: (GlassAppearanceState) -> Unit
) {
    val galleryPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            onUpdate(state.copy(wallpaperUri = uri))
        }
    }

    Surface(
        color = Color(0xFF161624).copy(alpha = state.glassOpacity.coerceAtLeast(0.68f)),
        shape = RoundedCornerShape(24.dp),
        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.14f))
    ) {
        Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Button(
                onClick = {
                    galleryPicker.launch(
                        PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                    )
                },
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFF59E0B), contentColor = Color(0xFF11111B)),
                shape = CircleShape,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Choisir une image de la galerie")
            }

            Text("Transparence verre", color = Color(0xFFA6ADC8))
            Slider(
                value = state.glassOpacity,
                onValueChange = { onUpdate(state.copy(glassOpacity = it)) },
                valueRange = 0.10f..0.85f
            )

            Text("Flou de l'effet verre", color = Color(0xFFA6ADC8))
            Slider(
                value = state.glassBlurDp,
                onValueChange = { onUpdate(state.copy(glassBlurDp = it)) },
                valueRange = 0f..28f
            )
        }
    }
}`,
  },
  {
    path: 'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
    category: 'Configuration',
    description: 'Icône adaptative Android référençant drawable/keman_logo sur fond #000000.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@android:color/black" />
    <foreground android:drawable="@drawable/keman_logo" />
</adaptive-icon>`,
  },
  {
    path: 'app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml',
    category: 'Configuration',
    description: 'Icône adaptative circulaire Android pour lanceurs Pixel / Samsung / OnePlus.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@android:color/black" />
    <foreground android:drawable="@drawable/keman_logo" />
</adaptive-icon>`,
  },
  {
    path: 'README_ANDROID.md',
    category: 'Configuration',
    description: 'Guide de compilation Android Studio, placement du modèle Gemma .task/.bin et passerelle VoxArt Studio.',
    content: `# Keman AI Local — Studio RidiaLArt-Vision (Android Native)

## Prérequis de compilation
1. Android Studio Ladybug / Meerkat ou supérieur (AGP 8.7+, Kotlin 2.0+, JDK 17).
2. Ouvrir le dossier du projet et synchroniser Gradle.
3. Télécharger un modèle Gemma 2B / Gemma 3n au format \`.task\` ou \`.bin\` et le placer dans \`/Download/KemanModels/\` sur le smartphone (ou le sélectionner depuis l'écran **Modèles**).

## Fonctionnalités natives intégrées
- **MediaPipe Tasks GenAI** : streaming temps réel hors-ligne + mémoire de session.
- **RAG Room/SQLite bilingue FR/WO** : chunking par paragraphes + scoring BM25/TF-IDF local avec citations exactes.
- **Tableau de bord RAG** : suivi des fichiers, chunks, taille de la base Room, réindexation et purge à la demande.
- **TextToSpeech bilingue FR/WO** : contrôle de la vitesse, du ton et normalisation phonétique wolof hors-ligne.
- **Passerelle VoxArt Studio** : partage \`ACTION_SEND text/plain\`, sauvegarde directe et export PDF avec en-tête Studio RidiaLArt-Vision.`,
  },
];

export async function downloadAndroidProjectZip(): Promise<string> {
  const zip = new JSZip();
  const root = zip.folder('KemanAiLocal_Android')!;

  for (const file of ANDROID_PROJECT_FILES) {
    root.file(file.path, file.content);
  }

  try {
    const logoResp = await fetch('/assets/aistudio/image_bef51855_7d1a5054.jpg');
    if (logoResp.ok) {
      const logoBuf = await logoResp.arrayBuffer();
      root.file('app/src/main/res/drawable/keman_logo.jpg', logoBuf);
    }
  } catch {
    // Skip binary logo embed if offline fetch fails
  }

  root.file(
    'settings.gradle.kts',
    `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "KemanAiLocal"
include(":app")
`
  );

  root.file(
    'build.gradle.kts',
    `plugins {
    id("com.android.application") version "8.7.3" apply false
    id("org.jetbrains.kotlin.android") version "2.1.0" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.1.0" apply false
    id("com.google.devtools.ksp") version "2.1.0-1.0.29" apply false
}
`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'KemanAiLocal_Android_Kotlin_Studio_RidiaLArt.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return 'KemanAiLocal_Android_Kotlin_Studio_RidiaLArt.zip';
}
