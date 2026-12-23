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
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.fastline.app.data.ApiResult
import com.fastline.app.data.CustomerItem
import com.fastline.app.data.FastlineApiClient
import com.fastline.app.data.InstallationItem
import com.fastline.app.data.InstallationStats
import com.fastline.app.data.UserProfile
import com.fastline.app.ui.components.DomainChip
import com.fastline.app.ui.components.FastlineWordmark
import com.fastline.app.ui.components.StatusPill
import com.fastline.app.ui.theme.LightAccent
import com.fastline.app.ui.theme.LightAccentContainer
import com.fastline.app.ui.theme.LightDanger
import com.fastline.app.ui.theme.LightDangerContainer
import com.fastline.app.ui.theme.LightSuccess
import com.fastline.app.ui.theme.LightSuccessContainer
import com.fastline.app.ui.theme.LightWarning
import com.fastline.app.ui.theme.LightWarningContainer
import kotlinx.coroutines.launch

private enum class StaffTab(val label: String) {
  HOME("Inicio"),
  INSTALLATIONS("Actas"),
  CUSTOMERS("Clientes"),
}

@Composable
fun StaffHomeScreen(
  domain: String,
  token: String,
  user: UserProfile,
  onChangeDomain: () -> Unit,
  onLogout: () -> Unit,
) {
  var currentTab by remember { mutableStateOf(StaffTab.HOME) }
  var stats by remember { mutableStateOf<InstallationStats?>(null) }
  var installations by remember { mutableStateOf<List<InstallationItem>>(emptyList()) }
  var customers by remember { mutableStateOf<List<CustomerItem>>(emptyList()) }
  var searchQuery by remember { mutableStateOf("") }
  var isLoading by remember { mutableStateOf(false) }
  var errorMessage by remember { mutableStateOf<String?>(null) }
  val scope = rememberCoroutineScope()

  fun refreshCurrent(query: String = searchQuery) {
    isLoading = true
    errorMessage = null
    scope.launch {
      when (currentTab) {
        StaffTab.HOME -> {
          when (val res = FastlineApiClient.fetchInstallationStats(domain, token)) {
            is ApiResult.Success -> stats = res.data
            is ApiResult.Error -> {
              if (res.statusCode == 401) onLogout() else errorMessage = res.message
            }
          }
        }
        StaffTab.INSTALLATIONS -> {
          when (val res = FastlineApiClient.fetchInstallations(domain, token, query)) {
            is ApiResult.Success -> installations = res.data
            is ApiResult.Error -> {
              if (res.statusCode == 401) onLogout() else errorMessage = res.message
            }
          }
        }
        StaffTab.CUSTOMERS -> {
          when (val res = FastlineApiClient.fetchCustomers(domain, token, query)) {
            is ApiResult.Success -> customers = res.data
            is ApiResult.Error -> {
              if (res.statusCode == 401) onLogout() else errorMessage = res.message
            }
          }
        }
      }
      isLoading = false
    }
  }

  LaunchedEffect(currentTab) {
    searchQuery = ""
    refreshCurrent("")
  }

  Scaffold(
    modifier = Modifier.fillMaxSize().safeDrawingPadding(),
    containerColor = MaterialTheme.colorScheme.background,
    topBar = {
      Column(
        modifier =
          Modifier.fillMaxWidth()
            .background(MaterialTheme.colorScheme.background)
            .padding(horizontal = 20.dp, vertical = 14.dp),
      ) {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          FastlineWordmark()
          Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onLogout) {
              Text(
                text = "Salir",
                color = MaterialTheme.colorScheme.error,
                fontWeight = FontWeight.SemiBold,
              )
            }
          }
        }
        Spacer(modifier = Modifier.height(6.dp))
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          Text(
            text = user.tenantName ?: user.roleName.ifBlank { "Operación FASTLINE" },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
          DomainChip(domain = domain, onClick = onChangeDomain)
        }
      }
    },
    bottomBar = {
      NavigationBar(
        containerColor = MaterialTheme.colorScheme.surface,
        tonalElevation = 0.dp,
      ) {
        StaffTab.entries.forEach { tab ->
          NavigationBarItem(
            selected = currentTab == tab,
            onClick = { currentTab = tab },
            icon = {
              Text(
                text =
                  when (tab) {
                    StaffTab.HOME -> "●"
                    StaffTab.INSTALLATIONS -> "▣"
                    StaffTab.CUSTOMERS -> "◉"
                  },
                style = MaterialTheme.typography.titleMedium,
              )
            },
            label = { Text(tab.label) },
          )
        }
      }
    },
  ) { innerPadding ->
    Column(
      modifier =
        Modifier.fillMaxSize()
          .padding(innerPadding)
          .padding(horizontal = 20.dp),
    ) {
      if (currentTab != StaffTab.HOME) {
        OutlinedTextField(
          value = searchQuery,
          onValueChange = { searchQuery = it },
          modifier = Modifier.fillMaxWidth(),
          singleLine = true,
          placeholder = {
            Text(
              if (currentTab == StaffTab.INSTALLATIONS) "Buscar acta, cliente o serie..."
              else "Buscar cliente, DNI o código...",
            )
          },
          shape = RoundedCornerShape(999.dp),
          trailingIcon = {
            TextButton(onClick = { refreshCurrent(searchQuery) }) {
              Text("Buscar", fontWeight = FontWeight.SemiBold)
            }
          },
          colors =
            OutlinedTextFieldDefaults.colors(
              focusedBorderColor = MaterialTheme.colorScheme.secondary,
              unfocusedBorderColor = MaterialTheme.colorScheme.outline,
            ),
        )
        Spacer(modifier = Modifier.height(12.dp))
      }

      if (errorMessage != null) {
        Surface(
          modifier = Modifier.fillMaxWidth(),
          shape = RoundedCornerShape(16.dp),
          color = MaterialTheme.colorScheme.errorContainer,
        ) {
          Column(modifier = Modifier.padding(14.dp)) {
            Text(
              text = errorMessage!!,
              style = MaterialTheme.typography.bodySmall,
              color = MaterialTheme.colorScheme.onErrorContainer,
            )
            Spacer(modifier = Modifier.height(6.dp))
            TextButton(onClick = { refreshCurrent() }) {
              Text("Reintentar")
            }
          }
        }
        Spacer(modifier = Modifier.height(12.dp))
      }

      if (isLoading) {
        Box(
          modifier = Modifier.fillMaxWidth().padding(vertical = 36.dp),
          contentAlignment = Alignment.Center,
        ) {
          CircularProgressIndicator(modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
        }
      } else {
        when (currentTab) {
          StaffTab.HOME -> HomeTabContent(user = user, stats = stats, onRefresh = { refreshCurrent() })
          StaffTab.INSTALLATIONS -> InstallationsTabContent(items = installations)
          StaffTab.CUSTOMERS -> CustomersTabContent(items = customers)
        }
      }
    }
  }
}

@Composable
private fun HomeTabContent(
  user: UserProfile,
  stats: InstallationStats?,
  onRefresh: () -> Unit,
) {
  LazyColumn(
    contentPadding = PaddingValues(vertical = 8.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp),
  ) {
    item {
      Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(24.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
      ) {
        Column(modifier = Modifier.padding(20.dp)) {
          StatusPill(
            label = user.roleName.ifBlank { "Personal" },
            containerColor = LightAccentContainer,
            contentColor = LightAccent,
          )
          Spacer(modifier = Modifier.height(10.dp))
          Text(
            text = "Hola, ${user.fullName}",
            style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
            color = MaterialTheme.colorScheme.onSurface,
          )
          Spacer(modifier = Modifier.height(4.dp))
          Text(
            text = user.email.ifBlank { "Sesión activa en FASTLINE" },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
        }
      }
    }

    if (stats != null) {
      item {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
          KpiCard(
            title = "Total actas",
            value = stats.total.toString(),
            modifier = Modifier.weight(1f),
          )
          KpiCard(
            title = "Programadas",
            value = stats.scheduled.toString(),
            modifier = Modifier.weight(1f),
          )
        }
      }
      item {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
          KpiCard(
            title = "En curso",
            value = stats.inProgress.toString(),
            modifier = Modifier.weight(1f),
          )
          KpiCard(
            title = "Instaladas",
            value = stats.installed.toString(),
            modifier = Modifier.weight(1f),
          )
        }
      }
      item {
        KpiCard(
          title = "Actas con firma del cliente",
          value = stats.signed.toString(),
          modifier = Modifier.fillMaxWidth(),
        )
      }
    }

    item {
      Button(
        onClick = onRefresh,
        modifier = Modifier.fillMaxWidth().height(48.dp),
        shape = RoundedCornerShape(999.dp),
      ) {
        Text("Actualizar indicadores", fontWeight = FontWeight.SemiBold)
      }
    }
  }
}

@Composable
private fun KpiCard(
  title: String,
  value: String,
  modifier: Modifier = Modifier,
) {
  Surface(
    modifier = modifier,
    shape = RoundedCornerShape(20.dp),
    color = MaterialTheme.colorScheme.surface,
    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
  ) {
    Column(modifier = Modifier.padding(18.dp)) {
      Text(
        text = title,
        style = MaterialTheme.typography.labelMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
      Spacer(modifier = Modifier.height(6.dp))
      Text(
        text = value,
        style =
          MaterialTheme.typography.headlineMedium.copy(
            fontWeight = FontWeight.Bold,
            fontFeatureSettings = "tnum",
          ),
        color = MaterialTheme.colorScheme.onSurface,
      )
    }
  }
}

@Composable
private fun InstallationsTabContent(items: List<InstallationItem>) {
  if (items.isEmpty()) {
    EmptyStateCard("No se encontraron actas de instalación.")
    return
  }
  LazyColumn(
    contentPadding = PaddingValues(bottom = 16.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp),
  ) {
    items(items, key = { it.id }) { item ->
      val (bg, fg) =
        when (item.status.uppercase()) {
          "INSTALLED", "COMPLETED" -> LightSuccessContainer to LightSuccess
          "IN_PROGRESS", "SCHEDULED" -> LightAccentContainer to LightAccent
          "CANCELLED" -> LightDangerContainer to LightDanger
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
              text = item.code,
              style =
                MaterialTheme.typography.labelLarge.copy(
                  fontFamily = FontFamily.Monospace,
                  fontWeight = FontWeight.Bold,
                ),
              color = MaterialTheme.colorScheme.onSurface,
            )
            StatusPill(label = item.status, containerColor = bg, contentColor = fg)
          }
          Spacer(modifier = Modifier.height(8.dp))
          Text(
            text = item.customerName,
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurface,
          )
          if (item.address.isNotBlank()) {
            Spacer(modifier = Modifier.height(2.dp))
            Text(
              text = item.address,
              style = MaterialTheme.typography.bodySmall,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
          }
          Spacer(modifier = Modifier.height(10.dp))
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
          ) {
            Text(
              text = "Técnico: ${item.technicianName}",
              style = MaterialTheme.typography.labelSmall,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
              text = item.installedAt,
              style =
                MaterialTheme.typography.labelSmall.copy(
                  fontFamily = FontFamily.Monospace,
                ),
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
          }
          if (item.routerModel.isNotBlank() || item.routerSerial.isNotBlank()) {
            Spacer(modifier = Modifier.height(4.dp))
            Text(
              text = "Equipo: ${listOf(item.routerModel, item.routerSerial).filter { it.isNotBlank() }.joinToString(" · ")}",
              style = MaterialTheme.typography.labelSmall,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
          }
        }
      }
    }
  }
}

@Composable
private fun CustomersTabContent(items: List<CustomerItem>) {
  if (items.isEmpty()) {
    EmptyStateCard("No se encontraron clientes.")
    return
  }
  LazyColumn(
    contentPadding = PaddingValues(bottom = 16.dp),
    verticalArrangement = Arrangement.spacedBy(12.dp),
  ) {
    items(items, key = { it.id }) { item ->
      val (bg, fg) =
        when (item.status.uppercase()) {
          "ACTIVE" -> LightSuccessContainer to LightSuccess
          "SUSPENDED" -> LightDangerContainer to LightDanger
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
              text = item.code,
              style =
                MaterialTheme.typography.labelLarge.copy(
                  fontFamily = FontFamily.Monospace,
                  fontWeight = FontWeight.Bold,
                ),
            )
            StatusPill(label = item.status, containerColor = bg, contentColor = fg)
          }
          Spacer(modifier = Modifier.height(6.dp))
          Text(
            text = item.fullName,
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
          )
          if (item.documentNumber.isNotBlank()) {
            Spacer(modifier = Modifier.height(2.dp))
            Text(
              text = "${item.documentType}: ${item.documentNumber}",
              style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
          }
          if (item.address.isNotBlank() || item.zone.isNotBlank()) {
            Spacer(modifier = Modifier.height(4.dp))
            Text(
              text = listOf(item.address, item.zone).filter { it.isNotBlank() }.joinToString(" · "),
              style = MaterialTheme.typography.bodySmall,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
          }
          if (item.phone.isNotBlank()) {
            Spacer(modifier = Modifier.height(4.dp))
            Text(
              text = "Tel: ${item.phone}",
              style = MaterialTheme.typography.labelSmall,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
          }
        }
      }
    }
  }
}

@Composable
private fun EmptyStateCard(message: String) {
  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(20.dp),
    color = MaterialTheme.colorScheme.surface,
    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
  ) {
    Box(
      modifier = Modifier.fillMaxWidth().padding(28.dp),
      contentAlignment = Alignment.Center,
    ) {
      Text(
        text = message,
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
    }
  }
}
