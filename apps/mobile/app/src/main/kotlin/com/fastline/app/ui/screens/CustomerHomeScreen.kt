package com.fastline.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.fastline.app.data.ApiResult
import com.fastline.app.data.FastlineApiClient
import com.fastline.app.data.ReceiptItem
import com.fastline.app.data.UserProfile
import com.fastline.app.ui.components.DomainChip
import com.fastline.app.ui.components.FastlineWordmark
import com.fastline.app.ui.components.StatusPill
import com.fastline.app.ui.components.formatCurrency
import com.fastline.app.ui.theme.LightAccent
import com.fastline.app.ui.theme.LightAccentContainer
import com.fastline.app.ui.theme.LightDanger
import com.fastline.app.ui.theme.LightDangerContainer
import com.fastline.app.ui.theme.LightSuccess
import com.fastline.app.ui.theme.LightSuccessContainer
import com.fastline.app.ui.theme.LightWarning
import com.fastline.app.ui.theme.LightWarningContainer
import kotlinx.coroutines.launch

@Composable
fun CustomerHomeScreen(
  domain: String,
  token: String,
  user: UserProfile,
  onChangeDomain: () -> Unit,
  onLogout: () -> Unit,
) {
  var receipts by remember { mutableStateOf<List<ReceiptItem>>(emptyList()) }
  var isLoading by remember { mutableStateOf(false) }
  var infoMessage by remember { mutableStateOf<String?>(null) }
  val scope = rememberCoroutineScope()

  fun loadReceipts() {
    isLoading = true
    infoMessage = null
    scope.launch {
      when (val res = FastlineApiClient.fetchReceipts(domain, token, user.id)) {
        is ApiResult.Success -> receipts = res.data
        is ApiResult.Error -> {
          if (res.statusCode == 401) {
            onLogout()
          } else {
            infoMessage = res.message
          }
        }
      }
      isLoading = false
    }
  }

  LaunchedEffect(Unit) { loadReceipts() }

  Column(
    modifier =
      Modifier.fillMaxSize()
        .background(MaterialTheme.colorScheme.background)
        .safeDrawingPadding()
        .padding(horizontal = 20.dp, vertical = 14.dp),
  ) {
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      FastlineWordmark()
      TextButton(onClick = onLogout) {
        Text(
          text = "Salir",
          color = MaterialTheme.colorScheme.error,
          fontWeight = FontWeight.SemiBold,
        )
      }
    }

    Spacer(modifier = Modifier.height(6.dp))
    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Text(
        text = user.tenantName ?: "Portal Cliente",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
      DomainChip(domain = domain, onClick = onChangeDomain)
    }

    Spacer(modifier = Modifier.height(18.dp))

    Surface(
      modifier = Modifier.fillMaxWidth(),
      shape = RoundedCornerShape(24.dp),
      color = MaterialTheme.colorScheme.surface,
      border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
    ) {
      Column(modifier = Modifier.padding(20.dp)) {
        StatusPill(
          label = "Portal Cliente",
          containerColor = LightAccentContainer,
          contentColor = LightAccent,
        )
        Spacer(modifier = Modifier.height(10.dp))
        Text(
          text = user.fullName,
          style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
        )
        if (user.documentNumber.isNotBlank()) {
          Spacer(modifier = Modifier.height(4.dp))
          Text(
            text = "DNI: ${user.documentNumber}",
            style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
        }
      }
    }

    Spacer(modifier = Modifier.height(18.dp))

    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Text(
        text = "Mis recibos",
        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
      )
      TextButton(onClick = { loadReceipts() }) {
        Text("Actualizar")
      }
    }

    if (infoMessage != null) {
      Surface(
        modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
      ) {
        Text(
          text = infoMessage!!,
          modifier = Modifier.padding(14.dp),
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
    }

    if (isLoading) {
      Box(
        modifier = Modifier.fillMaxWidth().padding(vertical = 32.dp),
        contentAlignment = Alignment.Center,
      ) {
        CircularProgressIndicator(modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
      }
    } else if (receipts.isEmpty()) {
      Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
      ) {
        Column(
          modifier = Modifier.padding(24.dp),
          horizontalAlignment = Alignment.CenterHorizontally,
        ) {
          Text(
            text = "No tienes recibos registrados por mostrar.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
          Spacer(modifier = Modifier.height(12.dp))
          Button(
            onClick = { loadReceipts() },
            shape = RoundedCornerShape(999.dp),
          ) {
            Text("Volver a consultar")
          }
        }
      }
    } else {
      LazyColumn(
        contentPadding = PaddingValues(bottom = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
      ) {
        items(receipts, key = { it.id }) { receipt ->
          val (bg, fg) =
            when (receipt.status.uppercase()) {
              "PAID" -> LightSuccessContainer to LightSuccess
              "OVERDUE" -> LightDangerContainer to LightDanger
              else -> LightWarningContainer to LightWarning
            }
          Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(20.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
          ) {
            Column(modifier = Modifier.padding(16.dp)) {
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Text(
                  text = receipt.code,
                  style =
                    MaterialTheme.typography.labelLarge.copy(
                      fontFamily = FontFamily.Monospace,
                      fontWeight = FontWeight.Bold,
                    ),
                )
                StatusPill(label = receipt.status, containerColor = bg, contentColor = fg)
              }
              Spacer(modifier = Modifier.height(6.dp))
              Text(
                text = receipt.periodLabel,
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
              )
              Spacer(modifier = Modifier.height(8.dp))
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Text(
                  text = "Vence: ${receipt.dueDate}",
                  style = MaterialTheme.typography.bodySmall,
                  color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                  text = formatCurrency(receipt.totalCents, receipt.currency),
                  style =
                    MaterialTheme.typography.titleMedium.copy(
                      fontWeight = FontWeight.Bold,
                      fontFeatureSettings = "tnum",
                    ),
                )
              }
            }
          }
        }
      }
    }
  }
}
