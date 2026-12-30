package com.ridialartvision.kemanailocal.rag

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

    val SUPPORTED_EXTENSIONS = setOf("txt", "md", "srt", "vtt", "json", "csv", "lrc", "pdf", "docx")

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
        } ?: error("Impossible d'ouvrir le fichier $fileName")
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
                            sb.append("\n\n")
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
            .filterNot { line ->
                val t = line.trim()
                t.matches(Regex("^\\d+$")) || t.contains("-->") || t.startsWith("WEBVTT")
            }
            .joinToString("\n")
            .replace(Regex("\n{3,}"), "\n\n")
            .trim()

    private fun cleanLrc(raw: String): String =
        raw.lines()
            .map { it.replace(Regex("\\[\\d{1,2}:\\d{2}(?:[.:]\\d{1,3})?\\]"), "").trim() }
            .filter { it.isNotEmpty() }
            .joinToString("\n")
}
