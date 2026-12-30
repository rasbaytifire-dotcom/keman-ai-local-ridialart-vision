package com.ridialartvision.kemanailocal.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val KemanDarkPalette = darkColorScheme(
    primary = Color(0xFFF59E0B),
    onPrimary = Color(0xFF11111B),
    secondary = Color(0xFF89B4FA),
    onSecondary = Color(0xFF11111B),
    background = Color(0xFF08080F),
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
}
