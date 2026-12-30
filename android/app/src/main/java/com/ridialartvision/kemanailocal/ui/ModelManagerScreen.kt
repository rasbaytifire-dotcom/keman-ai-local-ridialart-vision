package com.ridialartvision.kemanailocal.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.Memory
import androidx.compose.material.icons.filled.Storage
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.ridialartvision.kemanailocal.llm.DeviceResourceStatus

@Composable
fun ModelManagerScreen(
    loadedModelName: String,
    isModelLoaded: Boolean,
    deviceStatus: DeviceResourceStatus,
    statusMessage: String?,
    onSelectLocalModelFile: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text(
            text = "Modèles MediaPipe LLM (.task / .bin)",
            style = MaterialTheme.typography.titleLarge,
            color = Color(0xFFCDD6F4)
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Surface(
                modifier = Modifier.weight(1f),
                color = Color(0xFF1E1E2E).copy(alpha = 0.85f),
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, Color(0xFF313244))
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Icon(Icons.Default.Memory, contentDescription = null, tint = Color(0xFF89B4FA))
                    Spacer(Modifier.height(6.dp))
                    Text("RAM libre", style = MaterialTheme.typography.labelSmall, color = Color(0xFFA6ADC8))
                    Text(
                        String.format("%.1f / %.1f Go", deviceStatus.availableRamGb, deviceStatus.totalRamGb),
                        color = Color(0xFFCDD6F4),
                        style = MaterialTheme.typography.titleSmall
                    )
                }
            }

            Surface(
                modifier = Modifier.weight(1f),
                color = Color(0xFF1E1E2E).copy(alpha = 0.85f),
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, Color(0xFF313244))
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Icon(Icons.Default.Storage, contentDescription = null, tint = Color(0xFFF59E0B))
                    Spacer(Modifier.height(6.dp))
                    Text("Stockage libre", style = MaterialTheme.typography.labelSmall, color = Color(0xFFA6ADC8))
                    Text(
                        String.format("%.1f Go", deviceStatus.availableStorageGb),
                        color = Color(0xFFCDD6F4),
                        style = MaterialTheme.typography.titleSmall
                    )
                }
            }
        }

        Surface(
            color = Color(0xFF1E1E2E).copy(alpha = 0.85f),
            shape = RoundedCornerShape(18.dp),
            border = BorderStroke(1.dp, if (isModelLoaded) Color(0xFFF59E0B) else Color(0xFF313244))
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = if (isModelLoaded) "Modèle MediaPipe actif" else "Mode synthèse RAG locale",
                    color = if (isModelLoaded) Color(0xFFF59E0B) else Color(0xFF89B4FA),
                    style = MaterialTheme.typography.labelMedium
                )
                Text(loadedModelName, color = Color(0xFFCDD6F4), style = MaterialTheme.typography.titleMedium)
                Text(
                    text = "Placez un fichier Gemma 2B ou Gemma 3n (.task ou .bin) dans votre dossier Téléchargements, puis sélectionnez-le ci-dessous.",
                    color = Color(0xFFA6ADC8),
                    style = MaterialTheme.typography.bodySmall
                )
            }
        }

        Button(
            onClick = onSelectLocalModelFile,
            colors = ButtonDefaults.buttonColors(
                containerColor = Color(0xFFF59E0B),
                contentColor = Color(0xFF11111B)
            ),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier
                .fillMaxWidth()
                .height(50.dp)
        ) {
            Icon(Icons.Default.FolderOpen, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text("Sélectionner un modèle .task / .bin")
        }

        if (statusMessage != null) {
            Surface(
                color = Color(0xFF89B4FA).copy(alpha = 0.14f),
                shape = RoundedCornerShape(12.dp),
                border = BorderStroke(1.dp, Color(0xFF89B4FA).copy(alpha = 0.35f))
            ) {
                Text(
                    text = statusMessage,
                    color = Color(0xFFCDD6F4),
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(12.dp)
                )
            }
        }
    }
}
