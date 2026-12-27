package com.fastline.app.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Dns
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.fastline.app.ui.theme.LocalFaviconBitmap
import com.fastline.app.ui.theme.LocalServerBranding

data class FloatingNavItem<T>(
  val key: T,
  val label: String,
  val icon: ImageVector,
)

@Composable
fun FastlineWordmark(
  modifier: Modifier = Modifier,
  subtitle: String? = null,
) {
  val branding = LocalServerBranding.current
  val favicon = LocalFaviconBitmap.current
  val imageBitmap = remember(favicon) { favicon?.asImageBitmap() }
  val displayName = branding.tradeName.ifBlank { "FASTLINE" }
  val initial = displayName.firstOrNull()?.uppercase() ?: "F"

  Row(verticalAlignment = Alignment.CenterVertically, modifier = modifier) {
    Surface(
      modifier = Modifier.size(40.dp),
      shape = CircleShape,
      color =
        if (imageBitmap != null) MaterialTheme.colorScheme.surfaceContainerLowest
        else MaterialTheme.colorScheme.primary,
      border =
        if (imageBitmap != null) BorderStroke(1.dp, MaterialTheme.colorScheme.outline) else null,
    ) {
      if (imageBitmap != null) {
        Image(
          bitmap = imageBitmap,
          contentDescription = displayName,
          modifier = Modifier.fillMaxSize().padding(4.dp).clip(CircleShape),
          contentScale = ContentScale.Fit,
        )
      } else {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxSize()) {
          Text(
            text = initial,
            color = MaterialTheme.colorScheme.onPrimary,
            fontWeight = FontWeight.Black,
            fontSize = 18.sp,
          )
        }
      }
    }
    Spacer(modifier = Modifier.width(10.dp))
    Column {
      Text(
        text = displayName.uppercase(),
        style =
          MaterialTheme.typography.titleMedium.copy(
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = 0.6.sp,
          ),
        color = MaterialTheme.colorScheme.onBackground,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
      )
      if (!subtitle.isNullOrBlank()) {
        Text(
          text = subtitle,
          style = MaterialTheme.typography.labelSmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
        )
      }
    }
  }
}

@Composable
fun FloatingPillNavBar(
  items: List<FloatingNavItem<*>>,
  selectedKey: Any,
  onSelect: (Any) -> Unit,
  modifier: Modifier = Modifier,
) {
  Box(
    modifier = modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 14.dp),
    contentAlignment = Alignment.Center,
  ) {
    Surface(
      modifier =
        Modifier.fillMaxWidth()
          .shadow(
            elevation = 14.dp,
            shape = RoundedCornerShape(999.dp),
            ambientColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.14f),
            spotColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.16f),
          ),
      shape = RoundedCornerShape(999.dp),
      color = MaterialTheme.colorScheme.surfaceContainerLowest,
      border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.65f)),
    ) {
      Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        items.forEach { item ->
          val selected = item.key == selectedKey
          val bgColor by
            animateColorAsState(
              targetValue =
                if (selected) MaterialTheme.colorScheme.primary else Color.Transparent,
              label = "navBg",
            )
          val fgColor by
            animateColorAsState(
              targetValue =
                if (selected) MaterialTheme.colorScheme.onPrimary
                else MaterialTheme.colorScheme.onSurfaceVariant,
              label = "navFg",
            )

          Box(
            modifier =
              Modifier.clip(RoundedCornerShape(999.dp))
                .background(bgColor)
                .clickable { onSelect(item.key as Any) }
                .padding(horizontal = if (selected) 18.dp else 14.dp, vertical = 11.dp),
            contentAlignment = Alignment.Center,
          ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
              Icon(
                imageVector = item.icon,
                contentDescription = item.label,
                tint = fgColor,
                modifier = Modifier.size(21.dp),
              )
              AnimatedVisibility(
                visible = selected,
                enter = fadeIn() + expandHorizontally(),
                exit = fadeOut() + shrinkHorizontally(),
              ) {
                Row {
                  Spacer(modifier = Modifier.width(7.dp))
                  Text(
                    text = item.label,
                    color = fgColor,
                    style =
                      MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                    maxLines = 1,
                  )
                }
              }
            }
          }
        }
      }
    }
  }
}

@Composable
fun CircularIconActionButton(
  icon: ImageVector,
  contentDescription: String,
  onClick: () -> Unit,
  modifier: Modifier = Modifier,
  filled: Boolean = false,
) {
  Surface(
    onClick = onClick,
    modifier = modifier.size(42.dp),
    shape = CircleShape,
    color =
      if (filled) MaterialTheme.colorScheme.primary
      else MaterialTheme.colorScheme.surfaceContainerLow,
    border =
      if (filled) null else BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
  ) {
    Box(contentAlignment = Alignment.Center) {
      Icon(
        imageVector = icon,
        contentDescription = contentDescription,
        tint =
          if (filled) MaterialTheme.colorScheme.onPrimary
          else MaterialTheme.colorScheme.onSurface,
        modifier = Modifier.size(20.dp),
      )
    }
  }
}

@Composable
fun ThreeStepProgressTracker(
  labels: Triple<String, String, String>,
  activeStep: Int, // 0, 1, or 2
  modifier: Modifier = Modifier,
) {
  val primary = MaterialTheme.colorScheme.primary
  val trackInactive = MaterialTheme.colorScheme.outline

  Column(modifier = modifier.fillMaxWidth()) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      StepNode(active = activeStep >= 0, completed = activeStep > 0)
      Box(
        modifier =
          Modifier.weight(1f)
            .height(2.5.dp)
            .background(if (activeStep >= 1) primary else trackInactive),
      )
      StepNode(active = activeStep >= 1, completed = activeStep > 1)
      Box(
        modifier =
          Modifier.weight(1f)
            .height(2.5.dp)
            .background(if (activeStep >= 2) primary else trackInactive),
      )
      StepNode(active = activeStep >= 2, completed = activeStep >= 2)
    }
    Spacer(modifier = Modifier.height(6.dp))
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
    ) {
      Text(
        text = labels.first,
        style =
          MaterialTheme.typography.labelSmall.copy(
            fontWeight = if (activeStep >= 0) FontWeight.SemiBold else FontWeight.Normal,
          ),
        color =
          if (activeStep >= 0) MaterialTheme.colorScheme.onSurface
          else MaterialTheme.colorScheme.onSurfaceVariant,
      )
      Text(
        text = labels.second,
        style =
          MaterialTheme.typography.labelSmall.copy(
            fontWeight = if (activeStep >= 1) FontWeight.SemiBold else FontWeight.Normal,
          ),
        color =
          if (activeStep >= 1) MaterialTheme.colorScheme.onSurface
          else MaterialTheme.colorScheme.onSurfaceVariant,
      )
      Text(
        text = labels.third,
        style =
          MaterialTheme.typography.labelSmall.copy(
            fontWeight = if (activeStep >= 2) FontWeight.SemiBold else FontWeight.Normal,
          ),
        color =
          if (activeStep >= 2) MaterialTheme.colorScheme.onSurface
          else MaterialTheme.colorScheme.onSurfaceVariant,
      )
    }
  }
}

@Composable
private fun StepNode(active: Boolean, completed: Boolean) {
  val bg = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
  Box(
    modifier = Modifier.size(20.dp).clip(CircleShape).background(bg),
    contentAlignment = Alignment.Center,
  ) {
    if (completed || active) {
      Icon(
        imageVector = Icons.Rounded.Check,
        contentDescription = null,
        tint = MaterialTheme.colorScheme.onPrimary,
        modifier = Modifier.size(12.dp),
      )
    }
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
      modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      if (showDot) {
        Box(
          modifier = Modifier.size(6.dp).clip(CircleShape).background(contentColor),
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
    color = MaterialTheme.colorScheme.surfaceContainerLow,
    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
  ) {
    Row(
      modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Icon(
        imageVector = Icons.Rounded.Dns,
        contentDescription = null,
        tint = MaterialTheme.colorScheme.primary,
        modifier = Modifier.size(14.dp),
      )
      Spacer(modifier = Modifier.width(6.dp))
      Text(
        text = domain,
        style =
          MaterialTheme.typography.labelMedium.copy(
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.Medium,
          ),
        color = MaterialTheme.colorScheme.onSurface,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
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
