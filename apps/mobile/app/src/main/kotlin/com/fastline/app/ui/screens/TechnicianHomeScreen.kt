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
import androidx.compose.material.icons.automirrored.rounded.Assignment
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.fastline.app.core.PrivacyUtils
import com.fastline.app.core.StatusLabels
import com.fastline.app.data.ApiResult
import com.fastline.app.data.ChatConversation
import com.fastline.app.data.FastlineApiClient
import com.fastline.app.data.InstallationItem
import com.fastline.app.data.InstallationStats
import com.fastline.app.data.UserProfile
import com.fastline.app.ui.components.CircularIconActionButton
import com.fastline.app.ui.components.FastlineWordmark
import com.fastline.app.ui.components.FloatingNavItem
import com.fastline.app.ui.components.FloatingPillNavBar
import com.fastline.app.ui.components.StatusPill
import com.fastline.app.ui.components.ThreeStepProgressTracker
import com.fastline.app.ui.theme.LocalServerBranding
import kotlinx.coroutines.launch

private enum class TechTab(val label: String, val icon: ImageVector) {
  HOME("Hoy", Icons.Rounded.Dashboard),
  ORDERS("Actas", Icons.AutoMirrored.Rounded.Assignment),
  MESSAGES("Mensajes", Icons.AutoMirrored.Rounded.Chat),
  PROFILE("Perfil", Icons.Rounded.Person),
}

private val STATUS_FILTERS =
  listOf(
    "ALL" to "Todas",
    "SCHEDULED" to "Programadas",
    "IN_PROGRESS" to "En curso",
    "INSTALLED" to "Instaladas",
    "COMPLETED" to "Completadas",
  )

private fun installationStepIndex(status: String): Int =
  when (status.uppercase()) {
    "INSTALLED", "COMPLETED" -> 2
    "IN_PROGRESS" -> 1
    else -> 0
  }

@Composable
fun TechnicianHomeScreen(
  domain: String,
  token: String,
  user: UserProfile,
  onOpenInstallation: (String, Boolean) -> Unit,
  onChangeDomain: () -> Unit,
  onLogout: () -> Unit,
) {
  val branding = LocalServerBranding.current
  var currentTab by remember { mutableStateOf(TechTab.HOME) }
  var stats by remember { mutableStateOf<InstallationStats?>(null) }
  var installations by remember { mutableStateOf<List<InstallationItem>>(emptyList()) }
  var conversations by remember { mutableStateOf<List<ChatConversation>>(emptyList()) }
  var statusFilter by remember { mutableStateOf("ALL") }
  var searchQuery by remember { mutableStateOf("") }
  var homeSearch by remember { mutableStateOf("") }
  var isLoading by remember { mutableStateOf(false) }
  var errorMessage by remember { mutableStateOf<String?>(null) }
  val scope = rememberCoroutineScope()

  val navItems =
    remember {
      TechTab.entries.map { FloatingNavItem(key = it, label = it.label, icon = it.icon) }
    }

  fun loadData(query: String = searchQuery) {
    isLoading = true
    errorMessage = null
    scope.launch {
      when (currentTab) {
        TechTab.HOME -> {
          val statsRes = FastlineApiClient.fetchInstallationStats(domain, token)
          val listRes = FastlineApiClient.fetchInstallations(domain, token, query)
          when (statsRes) {
            is ApiResult.Success -> stats = statsRes.data
            is ApiResult.Error -> {
              if (statsRes.statusCode == 401) {
                onLogout()
                return@launch
              }
              errorMessage = statsRes.message
            }
          }
          if (listRes is ApiResult.Success) installations = listRes.data
        }
        TechTab.ORDERS -> {
          when (val res = FastlineApiClient.fetchInstallations(domain, token, query)) {
            is ApiResult.Success -> installations = res.data
            is ApiResult.Error -> {
              if (res.statusCode == 401) {
                onLogout()
                return@launch
              }
              errorMessage = res.message
            }
          }
        }
        TechTab.MESSAGES -> {
          val listRes = FastlineApiClient.fetchInstallations(domain, token, "")
          val convRes = FastlineApiClient.fetchWhatsAppConversations(domain, token, query)
          if (listRes is ApiResult.Success) installations = listRes.data
          when (convRes) {
            is ApiResult.Success -> conversations = convRes.data
            is ApiResult.Error -> {
              if (convRes.statusCode == 401) {
                onLogout()
                return@launch
              }
              errorMessage = convRes.message
            }
          }
        }
        TechTab.PROFILE -> Unit
      }
      isLoading = false
    }
  }

  LaunchedEffect(currentTab) {
    searchQuery = ""
    if (currentTab != TechTab.PROFILE) loadData("")
  }

  BackHandler(enabled = currentTab != TechTab.HOME) {
    currentTab = TechTab.HOME
  }

  val filteredOrders =
    remember(installations, statusFilter) {
      if (statusFilter == "ALL") installations
      else installations.filter { it.status.equals(statusFilter, ignoreCase = true) }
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
          onClick = { loadData() },
        )
      }
    },
  ) { innerPadding ->
    Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
      Column(
        modifier = Modifier.fillMaxSize().padding(horizontal = 20.dp),
      ) {
        if (errorMessage != null && currentTab != TechTab.PROFILE) {
          Surface(
            modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.errorContainer,
          ) {
            Row(
              modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.SpaceBetween,
            ) {
              Text(
                text = errorMessage!!,
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onErrorContainer,
              )
              TextButton(onClick = { loadData() }) {
                Text("Reintentar", color = MaterialTheme.colorScheme.onErrorContainer)
              }
            }
          }
        }

        when (currentTab) {
          TechTab.HOME -> {
            if (isLoading && stats == null) {
              TechLoadingBox()
            } else {
              LazyColumn(
                contentPadding = PaddingValues(top = 4.dp, bottom = 104.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
              ) {
                // Hero bold card using system primary color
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
                            text = "Actas pendientes",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f),
                          )
                          Spacer(modifier = Modifier.height(4.dp))
                          Text(
                            text = "${(stats?.scheduled ?: 0) + (stats?.inProgress ?: 0)}",
                            style =
                              MaterialTheme.typography.displaySmall.copy(
                                fontWeight = FontWeight.ExtraBold,
                                fontFeatureSettings = "tnum",
                              ),
                            color = MaterialTheme.colorScheme.onPrimary,
                          )
                        }
                        Surface(
                          onClick = { loadData() },
                          shape = RoundedCornerShape(999.dp),
                          color = MaterialTheme.colorScheme.surfaceContainerLowest,
                        ) {
                          Text(
                            text = "${stats?.installed ?: 0} listas",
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
                          onClick = { currentTab = TechTab.ORDERS },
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
                          onClick = { currentTab = TechTab.MESSAGES },
                          modifier = Modifier.weight(1f).height(48.dp),
                          shape = RoundedCornerShape(999.dp),
                          color = MaterialTheme.colorScheme.surfaceContainerLowest,
                        ) {
                          Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                          ) {
                            Icon(
                              imageVector = Icons.AutoMirrored.Rounded.Chat,
                              contentDescription = null,
                              tint = MaterialTheme.colorScheme.primary,
                              modifier = Modifier.size(18.dp),
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                              text = "Mensajes",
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

                // Clean pill search bar with circular primary button
                item {
                  Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                  ) {
                    OutlinedTextField(
                      value = homeSearch,
                      onValueChange = { homeSearch = it },
                      modifier = Modifier.weight(1f),
                      singleLine = true,
                      placeholder = { Text("Buscar acta o cliente...") },
                      leadingIcon = {
                        Icon(
                          imageVector = Icons.Rounded.Search,
                          contentDescription = null,
                          tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                      },
                      shape = RoundedCornerShape(999.dp),
                      colors =
                        OutlinedTextFieldDefaults.colors(
                          focusedBorderColor = MaterialTheme.colorScheme.primary,
                          unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                          focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLow,
                          unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLow,
                        ),
                    )
                    CircularIconActionButton(
                      icon = Icons.Rounded.Tune,
                      contentDescription = "Buscar",
                      filled = true,
                      modifier = Modifier.size(50.dp),
                      onClick = {
                        searchQuery = homeSearch
                        currentTab = TechTab.ORDERS
                      },
                    )
                  }
                }

                // Featured active tracking card with 3-step stepper
                val featured = installations.firstOrNull()
                if (featured != null) {
                  item {
                    Text(
                      text = "En seguimiento",
                      style =
                        MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                      color = MaterialTheme.colorScheme.onBackground,
                    )
                  }
                  item {
                    Surface(
                      onClick = { onOpenInstallation(featured.id, false) },
                      modifier = Modifier.fillMaxWidth(),
                      shape = RoundedCornerShape(24.dp),
                      color = MaterialTheme.colorScheme.surfaceContainerLow,
                      border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                    ) {
                      Column(modifier = Modifier.padding(18.dp)) {
                        Row(
                          modifier = Modifier.fillMaxWidth(),
                          horizontalArrangement = Arrangement.SpaceBetween,
                          verticalAlignment = Alignment.CenterVertically,
                        ) {
                          Column {
                            Text(
                              text = "Código de acta",
                              style = MaterialTheme.typography.labelSmall,
                              color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                              text = featured.code,
                              style =
                                MaterialTheme.typography.titleMedium.copy(
                                  fontFamily = FontFamily.Monospace,
                                  fontWeight = FontWeight.Bold,
                                ),
                            )
                          }
                          StatusPill(
                            label = StatusLabels.installation(featured.status),
                            containerColor = MaterialTheme.colorScheme.secondaryContainer,
                            contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                            showDot = false,
                          )
                        }

                        Spacer(modifier = Modifier.height(14.dp))

                        Row(
                          modifier = Modifier.fillMaxWidth(),
                          horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                          Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                            Text(
                              text = "Cliente",
                              style = MaterialTheme.typography.labelSmall,
                              color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                              text = featured.customerName,
                              style =
                                MaterialTheme.typography.bodyMedium.copy(
                                  fontWeight = FontWeight.SemiBold,
                                ),
                              maxLines = 1,
                              overflow = TextOverflow.Ellipsis,
                            )
                            if (featured.address.isNotBlank()) {
                              Text(
                                text = featured.address,
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                              )
                            }
                          }
                          Column(horizontalAlignment = Alignment.End) {
                            Text(
                              text = "Plan",
                              style = MaterialTheme.typography.labelSmall,
                              color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                              text = featured.serviceName,
                              style =
                                MaterialTheme.typography.bodyMedium.copy(
                                  fontWeight = FontWeight.SemiBold,
                                ),
                            )
                            Text(
                              text = featured.installedAt,
                              style =
                                MaterialTheme.typography.labelSmall.copy(
                                  fontFamily = FontFamily.Monospace,
                                ),
                              color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                          }
                        }

                        Spacer(modifier = Modifier.height(18.dp))

                        ThreeStepProgressTracker(
                          labels = Triple("Programada", "En curso", "Instalada"),
                          activeStep = installationStepIndex(featured.status),
                        )
                      }
                    }
                  }
                }

                // Compact recent activities section
                item {
                  Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                  ) {
                    Text(
                      text = "Actividades recientes",
                      style =
                        MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                    )
                    TextButton(onClick = { currentTab = TechTab.ORDERS }) {
                      Text("Ver todas", color = MaterialTheme.colorScheme.primary)
                    }
                  }
                }

                val recent = installations.drop(if (featured != null) 1 else 0).take(5)
                if (recent.isEmpty() && featured == null) {
                  item { TechEmptyCard("No hay actas registradas por el momento.") }
                } else {
                  items(recent, key = { it.id }) { item ->
                    CompactActivityCard(
                      item = item,
                      onClick = { onOpenInstallation(item.id, false) },
                    )
                  }
                }
              }
            }
          }

          TechTab.ORDERS -> {
            OutlinedTextField(
              value = searchQuery,
              onValueChange = { searchQuery = it },
              modifier = Modifier.fillMaxWidth(),
              singleLine = true,
              placeholder = { Text("Buscar acta, cliente o router...") },
              leadingIcon = {
                Icon(imageVector = Icons.Rounded.Search, contentDescription = null)
              },
              shape = RoundedCornerShape(999.dp),
              trailingIcon = {
                TextButton(onClick = { loadData(searchQuery) }) {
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
            Spacer(modifier = Modifier.height(10.dp))
            Row(
              modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
              horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
              STATUS_FILTERS.forEach { (key, label) ->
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
            if (isLoading) {
              TechLoadingBox()
            } else if (filteredOrders.isEmpty()) {
              TechEmptyCard("No se encontraron actas con este filtro.")
            } else {
              LazyColumn(
                contentPadding = PaddingValues(bottom = 104.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
              ) {
                items(filteredOrders, key = { it.id }) { item ->
                  CompactActivityCard(
                    item = item,
                    showAddressAndEquip = true,
                    onClick = { onOpenInstallation(item.id, false) },
                  )
                }
              }
            }
          }

          TechTab.MESSAGES -> {
            val activeActas =
              remember(installations) {
                installations.filter { !PrivacyUtils.isActaClosed(it.status, it.isSigned) }
              }
            val activeChatItems =
              remember(activeActas, conversations, searchQuery) {
                val q = searchQuery.trim().lowercase()
                activeActas
                  .map { acta ->
                    val phoneDigits = acta.customerPhone.filter { it.isDigit() }.takeLast(9)
                    val conv =
                      conversations.firstOrNull { c ->
                        (phoneDigits.isNotBlank() &&
                          c.contactPhone.filter { it.isDigit() }.endsWith(phoneDigits)) ||
                          c.contactName.equals(acta.customerName, ignoreCase = true)
                      }
                    acta to conv
                  }
                  .filter { (acta, conv) ->
                    if (q.isEmpty()) true
                    else
                      acta.code.lowercase().contains(q) ||
                        acta.customerName.lowercase().contains(q) ||
                        (conv?.lastMessage?.lowercase()?.contains(q) == true)
                  }
              }

            OutlinedTextField(
              value = searchQuery,
              onValueChange = { searchQuery = it },
              modifier = Modifier.fillMaxWidth(),
              singleLine = true,
              placeholder = { Text("Buscar chat de acta activa...") },
              leadingIcon = {
                Icon(imageVector = Icons.Rounded.Search, contentDescription = null)
              },
              shape = RoundedCornerShape(999.dp),
              trailingIcon = {
                TextButton(onClick = { loadData(searchQuery) }) {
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
            if (isLoading) {
              TechLoadingBox()
            } else if (activeChatItems.isEmpty()) {
              TechEmptyCard("No hay chats activos. Cuando un acta finaliza y se firma el contrato, su chat se oculta automáticamente.")
            } else {
              LazyColumn(
                contentPadding = PaddingValues(bottom = 104.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
              ) {
                items(activeChatItems, key = { it.first.id }) { (acta, conv) ->
                  ActiveActaChatCard(
                    acta = acta,
                    conversation = conv,
                    onClick = { onOpenInstallation(acta.id, true) },
                  )
                }
              }
            }
          }

          TechTab.PROFILE -> {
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
                      modifier = Modifier.size(68.dp),
                      shape = CircleShape,
                      color = MaterialTheme.colorScheme.primary,
                    ) {
                      Box(contentAlignment = Alignment.Center) {
                        Text(
                          text = user.fullName.firstOrNull()?.uppercase() ?: "T",
                          style =
                            MaterialTheme.typography.headlineSmall.copy(
                              fontWeight = FontWeight.Bold,
                            ),
                          color = MaterialTheme.colorScheme.onPrimary,
                        )
                      }
                    }
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                      text = user.fullName,
                      style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                    )
                    Text(
                      text = user.email,
                      style = MaterialTheme.typography.bodySmall,
                      color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                    StatusPill(
                      label = user.roleName.ifBlank { "Técnico" },
                      containerColor = MaterialTheme.colorScheme.secondaryContainer,
                      contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                    )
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
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                  ) {
                    Text(
                      text = "Servidor conectado · ${branding.tradeName}",
                      style = MaterialTheme.typography.labelMedium,
                      color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                      text = "https://$domain",
                      style =
                        MaterialTheme.typography.bodyMedium.copy(fontFamily = FontFamily.Monospace),
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    OutlinedButton(
                      onClick = onChangeDomain,
                      modifier = Modifier.fillMaxWidth().height(48.dp),
                      shape = RoundedCornerShape(999.dp),
                    ) {
                      Text("Cambiar servidor / dominio")
                    }
                  }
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
        onSelect = { key -> currentTab = key as TechTab },
        modifier = Modifier.align(Alignment.BottomCenter),
      )
    }
  }
}

@Composable
private fun CompactActivityCard(
  item: InstallationItem,
  showAddressAndEquip: Boolean = false,
  onClick: () -> Unit = {},
) {
  val (bg, fg) =
    when (item.status.uppercase()) {
      "INSTALLED", "COMPLETED" ->
        MaterialTheme.colorScheme.secondaryContainer to MaterialTheme.colorScheme.onSecondaryContainer
      "CANCELLED" ->
        MaterialTheme.colorScheme.errorContainer to MaterialTheme.colorScheme.onErrorContainer
      else ->
        MaterialTheme.colorScheme.surfaceContainerHigh to MaterialTheme.colorScheme.onSurface
    }
  val equipLabel =
    listOf(item.routerModel, item.routerSerial)
      .filter { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
      .joinToString(" · ")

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
      ) {
        Column(modifier = Modifier.weight(1f).padding(end = 10.dp)) {
          Text(
            text = "Acta",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
          Text(
            text = item.code,
            style =
              MaterialTheme.typography.bodyMedium.copy(
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Bold,
              ),
          )
        }
        Column(horizontalAlignment = Alignment.End, modifier = Modifier.weight(1f)) {
          Text(
            text = "Plan",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
          Text(
            text = item.serviceName,
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
          )
        }
      }

      Spacer(modifier = Modifier.height(6.dp))
      Text(
        text = item.customerName,
        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
      )

      if (showAddressAndEquip && item.address.isNotBlank()) {
        val closed = PrivacyUtils.isActaClosed(item.status, item.isSigned)
        Text(
          text = if (closed) PrivacyUtils.maskAddress(item.address) else item.address,
          style = MaterialTheme.typography.labelSmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
        )
      }

      if (showAddressAndEquip && equipLabel.isNotBlank()) {
        Text(
          text = "Equipo: $equipLabel",
          style = MaterialTheme.typography.labelSmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }

      Spacer(modifier = Modifier.height(10.dp))

      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        StatusPill(
          label = StatusLabels.installation(item.status),
          containerColor = bg,
          contentColor = fg,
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
private fun ActiveActaChatCard(
  acta: InstallationItem,
  conversation: ChatConversation?,
  onClick: () -> Unit,
) {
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
          text = acta.code,
          style =
            MaterialTheme.typography.labelLarge.copy(
              fontFamily = FontFamily.Monospace,
              fontWeight = FontWeight.Bold,
            ),
          color = MaterialTheme.colorScheme.primary,
        )
        StatusPill(
          label = StatusLabels.installation(acta.status),
          containerColor = MaterialTheme.colorScheme.secondaryContainer,
          contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
        )
      }
      Spacer(modifier = Modifier.height(6.dp))
      Text(
        text = acta.customerName,
        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
      )
      Spacer(modifier = Modifier.height(4.dp))
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Text(
          text =
            conversation?.lastMessage?.takeIf { it.isNotBlank() }
              ?: "Toca para iniciar conversación por WhatsApp",
          modifier = Modifier.weight(1f).padding(end = 8.dp),
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
        )
        if ((conversation?.unreadCount ?: 0) > 0) {
          Surface(
            shape = CircleShape,
            color = MaterialTheme.colorScheme.primary,
          ) {
            Text(
              text = "${conversation!!.unreadCount}",
              modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
              style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
              color = MaterialTheme.colorScheme.onPrimary,
            )
          }
        }
      }
    }
  }
}

@Composable
private fun TechEmptyCard(message: String) {
  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(22.dp),
    color = MaterialTheme.colorScheme.surfaceContainerLow,
    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
  ) {
    Box(modifier = Modifier.fillMaxWidth().padding(28.dp), contentAlignment = Alignment.Center) {
      Text(
        text = message,
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
    }
  }
}

@Composable
private fun TechLoadingBox() {
  Box(
    modifier = Modifier.fillMaxWidth().padding(vertical = 44.dp),
    contentAlignment = Alignment.Center,
  ) {
    CircularProgressIndicator(
      modifier = Modifier.size(30.dp),
      strokeWidth = 2.5.dp,
      color = MaterialTheme.colorScheme.primary,
    )
  }
}
