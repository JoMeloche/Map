package io.github.jomeloche.map.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val Light = lightColorScheme(
    primary = Color(0xFF0B5D4E),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFCDEBE2),
    onPrimaryContainer = Color(0xFF00201A),
    secondaryContainer = Color(0xFFDCE8E3),
    onSecondaryContainer = Color(0xFF12201C),
    surface = Color(0xFFFBFDFB),
    onSurface = Color(0xFF191C1B),
    surfaceVariant = Color(0xFFE6EBE8),
    onSurfaceVariant = Color(0xFF43504B),
    error = Color(0xFFB3261E),
)

private val Dark = darkColorScheme(
    primary = Color(0xFF8AD6C2),
    onPrimary = Color(0xFF00382D),
    primaryContainer = Color(0xFF0B5D4E),
    onPrimaryContainer = Color(0xFFCDEBE2),
    secondaryContainer = Color(0xFF2C3B36),
    onSecondaryContainer = Color(0xFFDCE8E3),
    surface = Color(0xFF111413),
    onSurface = Color(0xFFE1E3E1),
    surfaceVariant = Color(0xFF2A312E),
    onSurfaceVariant = Color(0xFFBDC9C4),
    error = Color(0xFFF2B8B5),
)

/** The same on the map, in lists and in alerts. */
object MapColors {
    val Route = Color(0xFF2A6FDB)
    val OtherRoute = Color(0xFF8A97A8)
    val Closed = Color(0xFFC62828)
    val Partial = Color(0xFFE07B00)
    val Info = Color(0xFF6B7280)
    val Pin = Color(0xFF0B5D4E)
}

@Composable
fun MapTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = if (isSystemInDarkTheme()) Dark else Light, content = content)
}
