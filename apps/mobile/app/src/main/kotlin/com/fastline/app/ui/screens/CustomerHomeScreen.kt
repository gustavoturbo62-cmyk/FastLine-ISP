package com.fastline.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.SupportAgent
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.fastline.app.core.StatusLabels
import com.fastline.app.data.ApiResult
import com.fastline.app.data.FastlineApiClient
import com.fastline.app.data.ReceiptItem
import com.fastline.app.data.UserProfile
import com.fastline.app.ui.components.CircularIconActionButton
import com.fastline.app.ui.components.FastlineWordmark
import com.fastline.app.ui.components.FloatingNavItem
import com.fastline.app.ui.components.FloatingPillNavBar
import com.fastline.app.ui.components.StatusPill
import com.fastline.app.ui.components.formatCurrency
import com.fastline.app.ui.theme.LocalServerBranding
import kotlinx.coroutines.launch

private enum class CustomerTab(val label: String, val icon: ImageVector) {
  HOME("Inicio", Icons.Rounded.Home),
  RECEIPTS("Recibos", Icons.AutoMirrored.Rounded.ReceiptLong),
  SUPPORT("Soporte", Icons.Rounded.SupportAgent),
}

private val RECEIPT_FILTERS =
  listOf(
    "ALL" to "Todos",
    "PENDING" to "Pendientes",
    "PAID" to "Pagados",
    "OVERDUE" to "Vencidos",
  )

@Composable
fun CustomerHomeScreen(
  domain: String,
  token: String,
  user: UserProfile,
  onChangeDomain: () -> Unit,
  onLogout: () -> Unit,
) {
  val branding = LocalServerBranding.current
  var currentTab by remember { mutableStateOf(CustomerTab.HOME) }
  var receipts by remember { mutableStateOf<List<ReceiptItem>>(emptyList()) }
  var statusFilter by remember { mutableStateOf("ALL") }
  var isLoading by remember { mutableStateOf(false) }
  var infoMessage by remember { mutableStateOf<String?>(null) }
  val scope = rememberCoroutineScope()

  val navItems =
    remember {
      CustomerTab.entries.map { FloatingNavItem(key = it, label = it.label, icon = it.icon) }
    }

  fun loadReceipts() {
    isLoading = true
    infoMessage = null
    scope.launch {
      when (val res = FastlineApiClient.fetchReceipts(domain, token, user.id)) {
        is ApiResult.Success -> receipts = res.data
        is ApiResult.Error -> {
          if (res.statusCode == 401) onLogout() else infoMessage = res.message
        }
      }
      isLoading = false
    }
  }

  LaunchedEffect(Unit) { loadReceipts() }

  BackHandler(enabled = currentTab != CustomerTab.HOME) {
    currentTab = CustomerTab.HOME
  }

  val pendingTotal =
    remember(receipts) {
      receipts
        .filter { it.status.equals("PENDING", true) || it.status.equals("OVERDUE", true) }
        .sumOf { it.totalCents }
    }
  val paidCount = remember(receipts) { receipts.count { it.status.equals("PAID", true) } }
  val filteredReceipts =
    remember(receipts, statusFilter) {
      if (statusFilter == "ALL") receipts
      else receipts.filter { it.status.equals(statusFilter, ignoreCase = true) }
    }

  Scaffold(
    modifier = Modifier.fillMaxSize().safeDrawingPadding(),
    containerColor = MaterialTheme.colorScheme.background,
    topBar = {
      Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 14.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        FastlineWordmark(
          subtitle = "Hola, ${user.fullName.substringBefore(" ")} · $domain",
        )
        CircularIconActionButton(
          icon = Icons.Rounded.Refresh,
          contentDescription = "Actualizar",
          onClick = { loadReceipts() },
        )
      }
    },
  ) { innerPadding ->
    Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
      Column(modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        when (currentTab) {
          CustomerTab.HOME -> {
            LazyColumn(
              contentPadding = PaddingValues(top = 4.dp, bottom = 104.dp),
              verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
              item {
                Surface(
                  modifier = Modifier.fillMaxWidth(),
                  shape = RoundedCornerShape(28.dp),
                  color = MaterialTheme.colorScheme.primary,
                ) {
                  Column(modifier = Modifier.padding(20.dp)) {
                    Row(
                      modifier = Modifier.fillMaxWidth(),
                      horizontalArrangement = Arrangement.SpaceBetween,
                      verticalAlignment = Alignment.Top,
                    ) {
                      Column {
                        Text(
                          text = "Saldo pendiente",
                          style = MaterialTheme.typography.labelLarge,
                          color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f),
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                          text = formatCurrency(pendingTotal, branding.currency),
                          style =
                            MaterialTheme.typography.displaySmall.copy(
                              fontWeight = FontWeight.ExtraBold,
                              fontFeatureSettings = "tnum",
                            ),
                          color = MaterialTheme.colorScheme.onPrimary,
                        )
                      }
                      Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerLowest,
                      ) {
                        Text(
                          text = "$paidCount pagados",
                          modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                          style =
                            MaterialTheme.typography.labelMedium.copy(
                              fontWeight = FontWeight.Bold,
                            ),
                          color = MaterialTheme.colorScheme.onSurface,
                        )
                      }
                    }

                    Spacer(modifier = Modifier.height(18.dp))

                    Row(
                      modifier = Modifier.fillMaxWidth(),
                      horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                      Surface(
                        onClick = { currentTab = CustomerTab.RECEIPTS },
                        modifier = Modifier.weight(1f).height(48.dp),
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerLowest,
                      ) {
                        Row(
                          verticalAlignment = Alignment.CenterVertically,
                          horizontalArrangement = Arrangement.Center,
                        ) {
                          Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ReceiptLong,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp),
                          )
                          Spacer(modifier = Modifier.width(6.dp))
                          Text(
                            text = "Mis Recibos",
                            style =
                              MaterialTheme.typography.labelLarge.copy(
                                fontWeight = FontWeight.SemiBold,
                              ),
                            color = MaterialTheme.colorScheme.onSurface,
                          )
                        }
                      }
                      Surface(
                        onClick = { currentTab = CustomerTab.SUPPORT },
                        modifier = Modifier.weight(1f).height(48.dp),
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerLowest,
                      ) {
                        Row(
                          verticalAlignment = Alignment.CenterVertically,
                          horizontalArrangement = Arrangement.Center,
                        ) {
                          Icon(
                            imageVector = Icons.Rounded.SupportAgent,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp),
                          )
                          Spacer(modifier = Modifier.width(6.dp))
                          Text(
                            text = "Soporte",
                            style =
                              MaterialTheme.typography.labelLarge.copy(
                                fontWeight = FontWeight.SemiBold,
                              ),
                            color = MaterialTheme.colorScheme.onSurface,
                          )
                        }
                      }
                    }
                  }
                }
              }

              item {
                Row(
                  modifier = Modifier.fillMaxWidth(),
                  horizontalArrangement = Arrangement.SpaceBetween,
                  verticalAlignment = Alignment.CenterVertically,
                ) {
                  Text(
                    text = "Últimos recibos",
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                  )
                  TextButton(onClick = { currentTab = CustomerTab.RECEIPTS }) {
                    Text("Ver todos", color = MaterialTheme.colorScheme.primary)
                  }
                }
              }

              if (isLoading && receipts.isEmpty()) {
                item {
                  Box(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 28.dp),
                    contentAlignment = Alignment.Center,
                  ) {
                    CircularProgressIndicator(
                      modifier = Modifier.size(28.dp),
                      strokeWidth = 2.5.dp,
                      color = MaterialTheme.colorScheme.primary,
                    )
                  }
                }
              } else if (receipts.isEmpty()) {
                item {
                  Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(22.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                  ) {
                    Text(
                      text = "No tienes recibos registrados todavía.",
                      modifier = Modifier.padding(24.dp),
                      style = MaterialTheme.typography.bodyMedium,
                      color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                  }
                }
              } else {
                items(receipts.take(4), key = { it.id }) { receipt ->
                  ReceiptMd3Card(receipt)
                }
              }
            }
          }

          CustomerTab.RECEIPTS -> {
            Row(
              modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
              horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
              RECEIPT_FILTERS.forEach { (key, label) ->
                FilterChip(
                  selected = statusFilter == key,
                  onClick = { statusFilter = key },
                  label = { Text(label) },
                  shape = RoundedCornerShape(999.dp),
                  colors =
                    FilterChipDefaults.filterChipColors(
                      selectedContainerColor = MaterialTheme.colorScheme.primary,
                      selectedLabelColor = MaterialTheme.colorScheme.onPrimary,
                    ),
                )
              }
            }
            Spacer(modifier = Modifier.height(10.dp))
            if (infoMessage != null) {
              Surface(
                modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp),
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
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
                CircularProgressIndicator(
                  modifier = Modifier.size(28.dp),
                  strokeWidth = 2.5.dp,
                  color = MaterialTheme.colorScheme.primary,
                )
              }
            } else if (filteredReceipts.isEmpty()) {
              Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(22.dp),
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
              ) {
                Text(
                  text = "Sin recibos para este filtro.",
                  modifier = Modifier.padding(24.dp),
                  style = MaterialTheme.typography.bodyMedium,
                  color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
              }
            } else {
              LazyColumn(
                contentPadding = PaddingValues(bottom = 104.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
              ) {
                items(filteredReceipts, key = { it.id }) { receipt ->
                  ReceiptMd3Card(receipt)
                }
              }
            }
          }

          CustomerTab.SUPPORT -> {
            LazyColumn(
              contentPadding = PaddingValues(top = 8.dp, bottom = 104.dp),
              verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
              item {
                Surface(
                  modifier = Modifier.fillMaxWidth(),
                  shape = RoundedCornerShape(28.dp),
                  color = MaterialTheme.colorScheme.surfaceContainerLow,
                  border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                ) {
                  Column(
                    modifier = Modifier.padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                  ) {
                    Surface(
                      modifier = Modifier.size(64.dp),
                      shape = CircleShape,
                      color = MaterialTheme.colorScheme.primary,
                    ) {
                      Box(contentAlignment = Alignment.Center) {
                        Text(
                          text = user.fullName.firstOrNull()?.uppercase() ?: "C",
                          style =
                            MaterialTheme.typography.headlineSmall.copy(
                              fontWeight = FontWeight.Bold,
                            ),
                          color = MaterialTheme.colorScheme.onPrimary,
                        )
                      }
                    }
                    Spacer(modifier = Modifier.height(10.dp))
                    Text(
                      text = user.fullName,
                      style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                    )
                    if (user.documentNumber.isNotBlank()) {
                      Text(
                        text = "DNI: ${user.documentNumber}",
                        style =
                          MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                      )
                    }
                  }
                }
              }
              item {
                Surface(
                  modifier = Modifier.fillMaxWidth(),
                  shape = RoundedCornerShape(24.dp),
                  color = MaterialTheme.colorScheme.surfaceContainerLow,
                  border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                ) {
                  Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                  ) {
                    Text(
                      text = "Canales de atención · ${branding.tradeName}",
                      style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                    )
                    if (!branding.supportEmail.isNullOrBlank()) {
                      Text(
                        text = "Correo: ${branding.supportEmail}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                      )
                    }
                    if (!branding.phone.isNullOrBlank()) {
                      Text(
                        text = "Teléfono: ${branding.phone}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                      )
                    }
                    Text(
                      text = "Portal web: https://$domain",
                      style =
                        MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                      color = MaterialTheme.colorScheme.primary,
                    )
                  }
                }
              }
              item {
                OutlinedButton(
                  onClick = onChangeDomain,
                  modifier = Modifier.fillMaxWidth().height(48.dp),
                  shape = RoundedCornerShape(999.dp),
                ) {
                  Text("Cambiar servidor / dominio")
                }
              }
              item {
                Button(
                  onClick = onLogout,
                  modifier = Modifier.fillMaxWidth().height(50.dp),
                  shape = RoundedCornerShape(999.dp),
                  colors =
                    ButtonDefaults.buttonColors(
                      containerColor = MaterialTheme.colorScheme.errorContainer,
                      contentColor = MaterialTheme.colorScheme.onErrorContainer,
                    ),
                ) {
                  Text("Cerrar sesión", fontWeight = FontWeight.SemiBold)
                }
              }
            }
          }
        }
      }

      FloatingPillNavBar(
        items = navItems,
        selectedKey = currentTab,
        onSelect = { key -> currentTab = key as CustomerTab },
        modifier = Modifier.align(Alignment.BottomCenter),
      )
    }
  }
}

@Composable
private fun ReceiptMd3Card(receipt: ReceiptItem) {
  val (bg, fg) =
    when (receipt.status.uppercase()) {
      "PAID" ->
        MaterialTheme.colorScheme.secondaryContainer to MaterialTheme.colorScheme.onSecondaryContainer
      "OVERDUE" ->
        MaterialTheme.colorScheme.errorContainer to MaterialTheme.colorScheme.onErrorContainer
      else ->
        MaterialTheme.colorScheme.surfaceContainerHigh to MaterialTheme.colorScheme.onSurface
    }
  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(22.dp),
    color = MaterialTheme.colorScheme.surfaceContainerLow,
    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
  ) {
    Column(modifier = Modifier.padding(16.dp)) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        Column {
          Text(
            text = "Recibo",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
          Text(
            text = receipt.code,
            style =
              MaterialTheme.typography.bodyMedium.copy(
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
              ),
          )
        }
        Column(horizontalAlignment = Alignment.End) {
          Text(
            text = "Monto",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
          Text(
            text = formatCurrency(receipt.totalCents, receipt.currency),
            style =
              MaterialTheme.typography.titleMedium.copy(
                fontWeight = FontWeight.ExtraBold,
                fontFeatureSettings = "tnum",
              ),
          )
        }
      }
      Spacer(modifier = Modifier.height(6.dp))
      Text(
        text = receipt.periodLabel,
        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
      )
      Spacer(modifier = Modifier.height(10.dp))
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        StatusPill(
          label = StatusLabels.receipt(receipt.status),
          containerColor = bg,
          contentColor = fg,
        )
        Text(
          text = "Vence: ${receipt.dueDate}",
          style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
    }
  }
}
