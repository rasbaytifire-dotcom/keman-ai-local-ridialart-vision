package com.ridialartvision.kemanailocal.rag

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

    private val frStopwords = setOf(
        "le", "la", "les", "de", "des", "du", "un", "une", "et", "ou",
        "dans", "pour", "avec", "sur", "par", "est", "sont", "mon", "ton", "son"
    )
    private val woStopwords = setOf(
        "ci", "bi", "gi", "ji", "ki", "li", "mi", "si", "wi", "yi",
        "ak", "ne", "di", "dafa", "dina", "na", "nga", "nu", "ko", "leen"
    )

    private val bilingualBridge = mapOf(
        "teranga" to listOf("hospitalite", "accueil", "partage"),
        "hospitalite" to listOf("teranga", "accueil"),
        "jamm" to listOf("paix", "serenite", "concorde"),
        "paix" to listOf("jamm", "concorde"),
        "xalaat" to listOf("reflexion", "pensee", "analyse"),
        "waxtaan" to listOf("dialogue", "discussion", "parole"),
        "liggeey" to listOf("travail", "effort", "oeuvre"),
        "gestu" to listOf("recherche", "etude", "enquete")
    )

    fun normalize(text: String): String =
        Normalizer.normalize(text.lowercase(), Normalizer.Form.NFD)
            .replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "")
            .replace("ñ", "n")
            .replace("ŋ", "n")

    fun tokenize(text: String): List<String> =
        normalize(text).split(Regex("[^a-z0-9]+"))
            .filter { it.length >= 2 && it !in frStopwords && it !in woStopwords }

    fun chunkDocument(doc: DocumentEntity, maxChars: Int = 680): List<ChunkEntity> {
        val paragraphs = doc.fullText
            .split(Regex("\n{2,}"))
            .map { it.trim() }
            .filter { it.isNotEmpty() }

        val chunks = mutableListOf<String>()
        var buffer = ""
        for (para in paragraphs) {
            if ((buffer.length + para.length) > maxChars && buffer.isNotEmpty()) {
                chunks.add(buffer.trim())
                buffer = para
            } else {
                buffer = if (buffer.isEmpty()) para else "$buffer\n\n$para"
            }
        }
        if (buffer.isNotEmpty()) chunks.add(buffer.trim())
        if (chunks.isEmpty() && doc.fullText.isNotBlank()) chunks.add(doc.fullText.trim())

        return chunks.mapIndexed { idx, text ->
            val tokens = tokenize("${doc.name} ${doc.folderPath} $text")
            val tfMap = tokens.groupingBy { it }.eachCount()
            val serialized = tfMap.entries.joinToString(";") { "${it.key}:${it.value}" }
            ChunkEntity(
                id = "${doc.id}::$idx",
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

    fun search(query: String, chunks: List<ChunkEntity>, topK: Int = 4): List<RagCitation> {
        if (chunks.isEmpty()) return emptyList()
        val baseTokens = tokenize(query)
        if (baseTokens.isEmpty()) return emptyList()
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
                RagCitation(
                    documentId = chunk.documentId,
                    documentName = chunk.documentName,
                    folderPath = chunk.folderPath,
                    chunkIndex = chunk.chunkIndex,
                    score = score,
                    excerpt = chunk.text.take(220)
                )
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
}
