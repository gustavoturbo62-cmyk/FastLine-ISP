package com.fastline.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun FastlineWordmark(modifier: Modifier = Modifier) {
  Row(verticalAlignment = Alignment.CenterVertically, modifier = modifier) {
    Box(
      modifier =
        Modifier.size(34.dp)
          .clip(RoundedCornerShape(10.dp))
          .background(MaterialTheme.colorScheme.primary),
      contentAlignment = Alignment.Center,
    ) {
      Text(
        text = "F",
        color = MaterialTheme.colorScheme.onPrimary,
        fontWeight = FontWeight.Black,
        fontSize = 18.sp,
      )
    }
    Spacer(modifier = Modifier.width(10.dp))
    Text(
      text = "FASTLINE",
      style =
        MaterialTheme.typography.titleMedium.copy(
          fontWeight = FontWeight.ExtraBold,
          letterSpacing = 1.2.sp,
        ),
      color = MaterialTheme.colorScheme.onBackground,
    )
  }
}

@Composable
fun StatusPill(
  label: String,
  containerColor: Color,
  contentColor: Color,
  modifier: Modifier = Modifier,
  showDot: Boolean = true,
) {
  Surface(
    modifier = modifier,
    shape = RoundedCornerShape(999.dp),
    color = containerColor,
  ) {
    Row(
      modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      if (showDot) {
        Box(
          modifier =
            Modifier.size(6.dp)
              .clip(CircleShape)
              .background(contentColor),
        )
        Spacer(modifier = Modifier.width(6.dp))
      }
      Text(
        text = label,
        color = contentColor,
        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
      )
    }
  }
}

@Composable
fun DomainChip(
  domain: String,
  onClick: () -> Unit,
  modifier: Modifier = Modifier,
) {
  Surface(
    onClick = onClick,
    modifier = modifier,
    shape = RoundedCornerShape(999.dp),
    color = MaterialTheme.colorScheme.surface,
    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
  ) {
    Row(
      modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Box(
        modifier =
          Modifier.size(8.dp)
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.secondary),
      )
      Spacer(modifier = Modifier.width(8.dp))
      Text(
        text = domain,
        style =
          MaterialTheme.typography.labelMedium.copy(
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.Medium,
          ),
        color = MaterialTheme.colorScheme.onSurface,
      )
    }
  }
}

fun formatCurrency(cents: Int, currency: String): String {
  val symbol =
    when (currency.uppercase()) {
      "PEN" -> "S/"
      "USD" -> "$"
      "EUR" -> "€"
      else -> "$currency "
    }
  val whole = cents / 100
  val frac = (kotlin.math.abs(cents) % 100).toString().padStart(2, '0')
  return "$symbol $whole.$frac"
}
