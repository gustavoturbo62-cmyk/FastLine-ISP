package com.fastline.app.ui.theme

import android.graphics.Bitmap
import android.graphics.Color as AndroidColor
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import com.fastline.app.data.AppearancePalette
import com.fastline.app.data.ServerBranding

val LocalServerBranding = staticCompositionLocalOf { ServerBranding() }
val LocalFaviconBitmap = staticCompositionLocalOf<Bitmap?> { null }

private fun parseHexColor(raw: String?, fallback: Color): Color {
  if (raw.isNullOrBlank()) return fallback
  return runCatching {
    Color(AndroidColor.parseColor(raw.trim()))
  }.getOrDefault(fallback)
}

private fun contrastOn(background: Color): Color {
  return if (background.luminance() > 0.45f) Color(0xFF09090B) else Color(0xFFFFFFFF)
}

private fun buildLightColorScheme(palette: AppearancePalette): ColorScheme {
  val primary = parseHexColor(palette.lightPrimaryColor, LightPrimary)
  val onPrimary = parseHexColor(palette.lightPrimaryForeground, contrastOn(primary))
  val secondary = parseHexColor(palette.lightSecondaryColor, LightAccent)
  val accent = parseHexColor(palette.lightAccentColor, LightAccent)
  val danger = parseHexColor(palette.lightDangerColor, LightDanger)
  val background = parseHexColor(palette.lightBackgroundColor, LightCanvas)
  val surface = parseHexColor(palette.lightSurfaceColor, LightSurface)
  val surfaceVariant = lerp(surface, primary, 0.05f)
  val outline = lerp(surface, Color(0xFF09090B), 0.11f)
  val onSurface = contrastOn(surface)
  val onSurfaceVariant = lerp(onSurface, surface, 0.38f)

  return lightColorScheme(
    primary = primary,
    onPrimary = onPrimary,
    primaryContainer = lerp(surface, accent, 0.13f),
    onPrimaryContainer = lerp(accent, Color(0xFF09090B), 0.25f),
    secondary = accent,
    onSecondary = contrastOn(accent),
    secondaryContainer = lerp(surface, accent, 0.12f),
    onSecondaryContainer = lerp(accent, Color(0xFF09090B), 0.22f),
    tertiary = secondary,
    onTertiary = contrastOn(secondary),
    background = background,
    onBackground = contrastOn(background),
    surface = surface,
    onSurface = onSurface,
    surfaceVariant = surfaceVariant,
    onSurfaceVariant = onSurfaceVariant,
    surfaceContainerLowest = surface,
    surfaceContainerLow = lerp(surface, primary, 0.025f),
    surfaceContainer = lerp(surface, primary, 0.045f),
    surfaceContainerHigh = lerp(surface, primary, 0.065f),
    surfaceContainerHighest = lerp(surface, primary, 0.09f),
    outline = outline,
    outlineVariant = outline,
    error = danger,
    onError = contrastOn(danger),
    errorContainer = lerp(surface, danger, 0.11f),
    onErrorContainer = lerp(danger, Color(0xFF09090B), 0.20f),
  )
}

private fun buildDarkColorScheme(palette: AppearancePalette): ColorScheme {
  val primary = parseHexColor(palette.darkPrimaryColor, DarkPrimary)
  val onPrimary = parseHexColor(palette.darkPrimaryForeground, contrastOn(primary))
  val secondary = parseHexColor(palette.darkSecondaryColor, DarkAccent)
  val accent = parseHexColor(palette.darkAccentColor, DarkAccent)
  val danger = parseHexColor(palette.darkDangerColor, DarkDanger)
  val background = parseHexColor(palette.darkBackgroundColor, DarkCanvas)
  val surface = parseHexColor(palette.darkSurfaceColor, DarkSurface)
  val surfaceVariant = lerp(surface, Color.White, 0.08f)
  val outline = lerp(surface, Color.White, 0.14f)
  val onSurface = contrastOn(surface)
  val onSurfaceVariant = lerp(onSurface, surface, 0.36f)

  return darkColorScheme(
    primary = primary,
    onPrimary = onPrimary,
    primaryContainer = lerp(surface, accent, 0.22f),
    onPrimaryContainer = lerp(accent, Color.White, 0.35f),
    secondary = accent,
    onSecondary = contrastOn(accent),
    secondaryContainer = lerp(surface, accent, 0.20f),
    onSecondaryContainer = lerp(accent, Color.White, 0.30f),
    tertiary = secondary,
    onTertiary = contrastOn(secondary),
    background = background,
    onBackground = contrastOn(background),
    surface = surface,
    onSurface = onSurface,
    surfaceVariant = surfaceVariant,
    onSurfaceVariant = onSurfaceVariant,
    surfaceContainerLowest = background,
    surfaceContainerLow = lerp(surface, Color.White, 0.03f),
    surfaceContainer = lerp(surface, Color.White, 0.055f),
    surfaceContainerHigh = lerp(surface, Color.White, 0.08f),
    surfaceContainerHighest = lerp(surface, Color.White, 0.11f),
    outline = outline,
    outlineVariant = outline,
    error = danger,
    onError = contrastOn(danger),
    errorContainer = lerp(surface, danger, 0.22f),
    onErrorContainer = lerp(danger, Color.White, 0.30f),
  )
}

@Composable
fun FASTLINETheme(
  branding: ServerBranding = ServerBranding(),
  faviconBitmap: Bitmap? = null,
  systemDarkTheme: Boolean = isSystemInDarkTheme(),
  content: @Composable () -> Unit,
) {
  val useDark =
    when (branding.appearance.defaultThemeMode.uppercase()) {
      "DARK" -> true
      "LIGHT" -> false
      else -> systemDarkTheme
    }

  val colorScheme =
    if (useDark) buildDarkColorScheme(branding.appearance)
    else buildLightColorScheme(branding.appearance)

  CompositionLocalProvider(
    LocalServerBranding provides branding,
    LocalFaviconBitmap provides faviconBitmap,
  ) {
    MaterialTheme(
      colorScheme = colorScheme,
      typography = Typography,
      content = content,
    )
  }
}
