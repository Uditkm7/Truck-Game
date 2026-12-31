package com.example.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val HighwayDarkColorScheme = darkColorScheme(
    primary = DhabaAmber,
    onPrimary = NightVoid,
    primaryContainer = DhabaAmberDeep,
    onPrimaryContainer = TextPrimary,
    secondary = DhabaEmerald,
    onSecondary = NightVoid,
    tertiary = RainCyan,
    onTertiary = NightVoid,
    background = NightVoid,
    onBackground = TextPrimary,
    surface = NightSlate,
    onSurface = TextPrimary,
    surfaceVariant = GlassSurfaceStrong,
    onSurfaceVariant = TextSecondary,
    error = DangerRed,
    onError = TextPrimary,
    outline = GlassBorder
)

@Composable
fun HighwayDhabaTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = HighwayDarkColorScheme,
        typography = AppTypography,
        content = content
    )
}
