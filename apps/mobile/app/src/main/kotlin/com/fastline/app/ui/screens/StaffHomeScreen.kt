package com.fastline.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Assignment
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.People
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.fastline.app.core.StatusLabels
import com.fastline.app.data.ApiResult
import com.fastline.app.data.CustomerItem
import com.fastline.app.data.FastlineApiClient
import com.fastline.app.data.InstallationItem
import com.fastline.app.data.InstallationStats
import com.fastline.app.data.UserProfile
import com.fastline.app.ui.components.CircularIconActionButton
import com.fastline.app.ui.components.FastlineWordmark
import com.fastline.app.ui.components.FloatingNavItem
import com.fastline.app.ui.components.FloatingPillNavBar
import com.fastline.app.ui.components.StatusPill
import kotlinx.coroutines.launch

private enum class StaffTab(val label: String, val icon: ImageVector) {
  HOME("Inicio", Icons.Rounded.Dashboard),
  INSTALLATIONS("Actas", Icons.AutoMirrored.Rounded.Assignment),
  CUSTOMERS("Clientes", Icons.Rounded.People),
}

@Composable
fun StaffHomeScreen(
  domain: String,
  token: String,
  user: UserProfile,
  onOpenInstallation: (String) -> Unit,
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

  val navItems =
    remember {
      StaffTab.entries.map { FloatingNavItem(key = it, label = it.label, icon = it.icon) }
    }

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

  BackHandler(enabled = currentTab != StaffTab.HOME) {
    currentTab = StaffTab.HOME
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
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          CircularIconActionButton(
            icon = Icons.Rounded.Refresh,
            contentDescription = "Actualizar",
            onClick = { refreshCurrent() },
          )
        }
      }
    },
  ) { innerPadding ->
    Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
      Column(modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        if (currentTab != StaffTab.HOME) {
          OutlinedTextField(
            value = searchQuery,
            onValueChange = { searchQuery = it },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            leadingIcon = {
              Icon(imageVector = Icons.Rounded.Search, contentDescription = null)
            },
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
                focusedBorderColor = MaterialTheme.colorScheme.primary,
                unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLow,
                unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLow,
              ),
          )
          Spacer(modifier = Modifier.height(12.dp))
        }

        if (errorMessage != null) {
          Surface(
            modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            shape = RoundedCornerShape(16.dp),
            color = MaterialTheme.colorScheme.errorContainer,
          ) {
            Text(
              text = errorMessage!!,
              modifier = Modifier.padding(14.dp),
              style = MaterialTheme.typography.bodySmall,
              color = MaterialTheme.colorScheme.onErrorContainer,
            )
          }
        }

        if (isLoading) {
          Box(
            modifier = Modifier.fillMaxWidth().padding(vertical = 36.dp),
            contentAlignment = Alignment.Center,
          ) {
            CircularProgressIndicator(
              modifier = Modifier.size(28.dp),
              strokeWidth = 2.5.dp,
              color = MaterialTheme.colorScheme.primary,
            )
          }
        } else {
          when (currentTab) {
            StaffTab.HOME -> {
              LazyColumn(
                contentPadding = PaddingValues(top = 4.dp, bottom = 104.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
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
                            text = "Total de actas",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f),
                          )
                          Spacer(modifier = Modifier.height(4.dp))
                          Text(
                            text = "${stats?.total ?: 0}",
                            style =
                              MaterialTheme.typography.displaySmall.copy(
                                fontWeight = FontWeight.ExtraBold,
                                fontFeatureSettings = "tnum",
                              ),
                            color = MaterialTheme.colorScheme.onPrimary,
                          )
                        }
                        Surface(
                          onClick = onChangeDomain,
                          shape = RoundedCornerShape(999.dp),
                          color = MaterialTheme.colorScheme.surfaceContainerLowest,
                        ) {
                          Text(
                            text = "Servidor",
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
                          onClick = { currentTab = StaffTab.INSTALLATIONS },
                          modifier = Modifier.weight(1f).height(48.dp),
                          shape = RoundedCornerShape(999.dp),
                          color = MaterialTheme.colorScheme.surfaceContainerLowest,
                        ) {
                          Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                          ) {
                            Icon(
                              imageVector = Icons.AutoMirrored.Rounded.Assignment,
                              contentDescription = null,
                              tint = MaterialTheme.colorScheme.primary,
                              modifier = Modifier.size(18.dp),
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                              text = "Ver Actas",
                              style =
                                MaterialTheme.typography.labelLarge.copy(
                                  fontWeight = FontWeight.SemiBold,
                                ),
                              color = MaterialTheme.colorScheme.onSurface,
                            )
                          }
                        }
                        Surface(
                          onClick = onLogout,
                          modifier = Modifier.weight(1f).height(48.dp),
                          shape = RoundedCornerShape(999.dp),
                          color = MaterialTheme.colorScheme.surfaceContainerLowest,
                        ) {
                          Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                          ) {
                            Text(
                              text = "Cerrar sesión",
                              style =
                                MaterialTheme.typography.labelLarge.copy(
                                  fontWeight = FontWeight.SemiBold,
                                ),
                              color = MaterialTheme.colorScheme.error,
                            )
                          }
                        }
                      }
                    }
                  }
                }

                if (stats != null) {
                  item {
                    Row(
                      modifier = Modifier.fillMaxWidth(),
                      horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                      AdminKpiCard("Programadas", stats!!.scheduled.toString(), Modifier.weight(1f))
                      AdminKpiCard("En curso", stats!!.inProgress.toString(), Modifier.weight(1f))
                    }
                  }
                  item {
                    Row(
                      modifier = Modifier.fillMaxWidth(),
                      horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                      AdminKpiCard("Instaladas", stats!!.installed.toString(), Modifier.weight(1f))
                      AdminKpiCard("Firmadas", stats!!.signed.toString(), Modifier.weight(1f))
                    }
                  }
                }
              }
            }
            StaffTab.INSTALLATIONS -> {
              LazyColumn(
                contentPadding = PaddingValues(bottom = 104.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
              ) {
                items(installations, key = { it.id }) { item ->
                  AdminInstallationCard(item = item, onClick = { onOpenInstallation(item.id) })
                }
              }
            }
            StaffTab.CUSTOMERS -> {
              LazyColumn(
                contentPadding = PaddingValues(bottom = 104.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
              ) {
                items(customers, key = { it.id }) { item ->
                  AdminCustomerCard(item)
                }
              }
            }
          }
        }
      }

      FloatingPillNavBar(
        items = navItems,
        selectedKey = currentTab,
        onSelect = { key -> currentTab = key as StaffTab },
        modifier = Modifier.align(Alignment.BottomCenter),
      )
    }
  }
}

@Composable
private fun AdminKpiCard(title: String, value: String, modifier: Modifier = Modifier) {
  Surface(
    modifier = modifier,
    shape = RoundedCornerShape(22.dp),
    color = MaterialTheme.colorScheme.surfaceContainerLow,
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
            fontWeight = FontWeight.ExtraBold,
            fontFeatureSettings = "tnum",
          ),
      )
    }
  }
}

@Composable
private fun AdminInstallationCard(item: InstallationItem, onClick: () -> Unit = {}) {
  val (bg, fg) =
    when (item.status.uppercase()) {
      "INSTALLED", "COMPLETED" ->
        MaterialTheme.colorScheme.secondaryContainer to MaterialTheme.colorScheme.onSecondaryContainer
      "CANCELLED" ->
        MaterialTheme.colorScheme.errorContainer to MaterialTheme.colorScheme.onErrorContainer
      else ->
        MaterialTheme.colorScheme.surfaceContainerHigh to MaterialTheme.colorScheme.onSurface
    }
  Surface(
    onClick = onClick,
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(22.dp),
    color = MaterialTheme.colorScheme.surfaceContainerLow,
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
        StatusPill(
          label = StatusLabels.installation(item.status),
          containerColor = bg,
          contentColor = fg,
        )
      }
      Spacer(modifier = Modifier.height(6.dp))
      Text(
        text = item.customerName,
        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
      )
      if (item.address.isNotBlank()) {
        Text(
          text = item.address,
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
      Spacer(modifier = Modifier.height(8.dp))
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
          style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
    }
  }
}

@Composable
private fun AdminCustomerCard(item: CustomerItem) {
  val (bg, fg) =
    when (item.status.uppercase()) {
      "ACTIVE" ->
        MaterialTheme.colorScheme.secondaryContainer to MaterialTheme.colorScheme.onSecondaryContainer
      "SUSPENDED" ->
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
        StatusPill(
          label = StatusLabels.customer(item.status),
          containerColor = bg,
          contentColor = fg,
        )
      }
      Spacer(modifier = Modifier.height(6.dp))
      Text(
        text = item.fullName,
        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
      )
      if (item.documentNumber.isNotBlank()) {
        Text(
          text = "${item.documentType}: ${item.documentNumber}",
          style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
    }
  }
}
