package com.ridialartvision.kemanailocal.voice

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

    fun saveDirectTextFile(
        context: Context,
        folderRelativePath: String,
        fileName: String,
        content: String
    ): File {
        val baseDir = context.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS)
            ?: Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS)
        val targetDir = File(baseDir, folderRelativePath).apply { mkdirs() }
        val safeName = if (fileName.endsWith(".txt") || fileName.endsWith(".md")) {
            fileName
        } else {
            "$fileName.md"
        }
        val outFile = File(targetDir, safeName)
        outFile.writeText(content, Charsets.UTF_8)
        return outFile
    }

    fun exportStructuredPdf(context: Context, title: String, body: String, fileName: String): File {
        val pdf = PdfDocument()
        val pageInfo = PdfDocument.PageInfo.Builder(595, 842, 1).create()
        val page = pdf.startPage(pageInfo)
        val canvas = page.canvas

        val headerBg = Paint().apply { color = Color.parseColor("#11111B") }
        val accentPaint = Paint().apply {
            color = Color.parseColor("#F59E0B")
            textSize = 13f
            isFakeBoldText = true
        }
        val bodyPaint = Paint().apply {
            color = Color.parseColor("#1E1E2E")
            textSize = 11f
        }

        canvas.drawRect(0f, 0f, 595f, 70f, headerBg)
        canvas.drawText("STUDIO RIDIALART-VISION — Keman AI Local", 36f, 42f, accentPaint)

        var y = 104f
        bodyPaint.isFakeBoldText = true
        bodyPaint.textSize = 14f
        canvas.drawText(title.take(65), 36f, y, bodyPaint)
        y += 28f

        bodyPaint.isFakeBoldText = false
        bodyPaint.textSize = 10.5f
        body.lines().forEach { line ->
            if (y < 800f) {
                canvas.drawText(line.take(86), 36f, y, bodyPaint)
                y += 15f
            }
        }
        pdf.finishPage(page)

        val outDir = File(
            context.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS) ?: context.filesDir,
            "Studio_RidiaLArt_Vision"
        ).apply { mkdirs() }
        val outFile = File(outDir, "${fileName.replace(Regex("[^a-zA-Z0-9_-]"), "_")}.pdf")
        outFile.outputStream().use { pdf.writeTo(it) }
        pdf.close()
        return outFile
    }
}
