package com.fastline.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable

private val DarkColorScheme = darkColorScheme(
  primary = DarkPrimary,
  onPrimary = DarkPrimaryForeground,
  primaryContainer = DarkAccentContainer,
  onPrimaryContainer = DarkAccent,
  secondary = DarkAccent,
  onSecondary = DarkPrimaryForeground,
  background = DarkCanvas,
  onBackground = DarkTextPrimary,
  surface = DarkSurface,
  onSurface = DarkTextPrimary,
  surfaceVariant = DarkSurfaceVariant,
  onSurfaceVariant = DarkTextMuted,
  outline = DarkBorder,
  outlineVariant = DarkBorder,
  error = DarkDanger,
  onError = DarkPrimaryForeground,
  errorContainer = DarkDangerContainer,
  onErrorContainer = DarkDanger,
)

private val LightColorScheme = lightColorScheme(
  primary = LightPrimary,
  onPrimary = LightPrimaryForeground,
  primaryContainer = LightAccentContainer,
  onPrimaryContainer = LightAccent,
  secondary = LightAccent,
  onSecondary = LightPrimaryForeground,
  background = LightCanvas,
  onBackground = LightTextPrimary,
  surface = LightSurface,
  onSurface = LightTextPrimary,
  surfaceVariant = LightSurfaceVariant,
  onSurfaceVariant = LightTextMuted,
  outline = LightBorder,
  outlineVariant = LightBorder,
  error = LightDanger,
  onError = LightPrimaryForeground,
  errorContainer = LightDangerContainer,
  onErrorContainer = LightDanger,
)

@Composable
fun FASTLINETheme(
  darkTheme: Boolean = isSystemInDarkTheme(),
  content: @Composable () -> Unit,
) {
  val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme

  MaterialTheme(
    colorScheme = colorScheme,
    typography = Typography,
    content = content,
  )
}
