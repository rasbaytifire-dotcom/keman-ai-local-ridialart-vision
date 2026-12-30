package com.ridialartvision.kemanailocal.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.ridialartvision.kemanailocal.rag.DocumentEntity

@Composable
fun RagDashboardScreen(
    documents: List<DocumentEntity>,
    totalChunks: Int,
    roomDbSizeBytes: Long,
    onPickFiles: () -> Unit,
    onReindexAll: () -> Unit,
    onClearIndex: () -> Unit,
    onDeleteDocument: (String) -> Unit
) {
    val dbSizeLabel = if (roomDbSizeBytes < 1024 * 1024) {
        String.format("%.1f Ko", roomDbSizeBytes / 1024f)
    } else {
        String.format("%.2f Mo", roomDbSizeBytes / (1024f * 1024f))
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = "Tableau de bord RAG Local",
            style = MaterialTheme.typography.titleLarge,
            color = Color(0xFFCDD6F4)
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            RagMetricTile("Fichiers", documents.size.toString(), Modifier.weight(1f))
            RagMetricTile("Chunks", totalChunks.toString(), Modifier.weight(1f))
            RagMetricTile("Base Room", dbSizeLabel, Modifier.weight(1f))
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Button(
                onClick = onPickFiles,
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color(0xFFF59E0B),
                    contentColor = Color(0xFF11111B)
                ),
                modifier = Modifier.weight(1f)
            ) {
                Icon(Icons.Default.FolderOpen, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("Indexer")
            }

            OutlinedButton(onClick = onReindexAll, modifier = Modifier.weight(1f)) {
                Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("Mettre à jour")
            }

            OutlinedButton(onClick = onClearIndex) {
                Icon(
                    Icons.Default.DeleteSweep,
                    contentDescription = "Effacer l'index",
                    tint = Color(0xFFF38BA8),
                    modifier = Modifier.size(18.dp)
                )
            }
        }

        if (documents.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = "Aucun fichier indexé. Appuyez sur Indexer pour ajouter vos PDF, DOCX, TXT, MD, SRT ou JSON.",
                    color = Color(0xFFA6ADC8),
                    style = MaterialTheme.typography.bodyMedium
                )
            }
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                items(documents, key = { it.id }) { doc ->
                    Surface(
                        color = Color(0xFF1E1E2E).copy(alpha = 0.85f),
                        shape = RoundedCornerShape(16.dp),
                        border = BorderStroke(1.dp, Color(0xFF313244))
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(doc.name, color = Color(0xFFCDD6F4), style = MaterialTheme.typography.bodyMedium)
                                Text(
                                    "${doc.folderPath} · ${doc.chunkCount} chunks · ${doc.extension.uppercase()}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = Color(0xFFA6ADC8)
                                )
                            }
                            IconButton(onClick = { onDeleteDocument(doc.id) }) {
                                Icon(
                                    Icons.Default.Delete,
                                    contentDescription = "Retirer",
                                    tint = Color(0xFFF38BA8)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RagMetricTile(label: String, value: String, modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier,
        color = Color(0xFF1E1E2E).copy(alpha = 0.85f),
        shape = RoundedCornerShape(16.dp),
        border = BorderStroke(1.dp, Color(0xFF313244))
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = Color(0xFFA6ADC8))
            Spacer(Modifier.height(4.dp))
            Text(value, style = MaterialTheme.typography.titleMedium, color = Color(0xFF89B4FA))
        }
    }
}
