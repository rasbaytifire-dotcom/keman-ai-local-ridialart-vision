package com.ridialartvision.kemanailocal.ui

import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

data class GlassAppearanceState(
    val wallpaperUri: Uri? = null,
    val glassOpacity: Float = 0.48f,
    val bgBlurDp: Float = 0f,
    val backdropScrim: Float = 0.42f
)

@Composable
fun AppearanceCustomizerDialog(
    state: GlassAppearanceState,
    onUpdate: (GlassAppearanceState) -> Unit,
    onPickGalleryImage: () -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Color(0xFF161624).copy(alpha = 0.94f),
        title = {
            Text("Fond d'écran & Effet verre", color = Color(0xFFCDD6F4))
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = onPickGalleryImage,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color(0xFFF59E0B),
                            contentColor = Color(0xFF11111B)
                        ),
                        shape = CircleShape,
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Galerie")
                    }
                    if (state.wallpaperUri != null) {
                        OutlinedButton(
                            onClick = { onUpdate(state.copy(wallpaperUri = null)) },
                            shape = CircleShape
                        ) {
                            Text("Retirer", color = Color(0xFFF38BA8))
                        }
                    }
                }

                Text("Transparence des bulles (${((1f - state.glassOpacity) * 100).toInt()}%)", color = Color(0xFFA6ADC8), style = MaterialTheme.typography.labelMedium)
                Slider(
                    value = state.glassOpacity,
                    onValueChange = { onUpdate(state.copy(glassOpacity = it)) },
                    valueRange = 0.12f..0.85f
                )

                Text("Voile de contraste (${(state.backdropScrim * 100).toInt()}%)", color = Color(0xFFA6ADC8), style = MaterialTheme.typography.labelMedium)
                Slider(
                    value = state.backdropScrim,
                    onValueChange = { onUpdate(state.copy(backdropScrim = it)) },
                    valueRange = 0.05f..0.80f
                )

                Text("Flou de l'image de fond (${state.bgBlurDp.toInt()} dp)", color = Color(0xFFA6ADC8), style = MaterialTheme.typography.labelMedium)
                Slider(
                    value = state.bgBlurDp,
                    onValueChange = { onUpdate(state.copy(bgBlurDp = it)) },
                    valueRange = 0f..20f
                )
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Appliquer", color = Color(0xFFF59E0B))
            }
        }
    )
}
