package com.fastline.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.fastline.app.core.DomainNormalizer
import com.fastline.app.data.ApiResult
import com.fastline.app.data.FastlineApiClient
import com.fastline.app.data.HealthInfo
import com.fastline.app.ui.components.FastlineWordmark
import com.fastline.app.ui.components.StatusPill
import com.fastline.app.ui.theme.LightSuccess
import com.fastline.app.ui.theme.LightSuccessContainer
import kotlinx.coroutines.launch

@Composable
fun ServerConfigScreen(
  initialDomain: String,
  canCancel: Boolean,
  onBrandingLoaded: (String) -> Unit,
  onSaveDomain: (String) -> Unit,
  onCancel: () -> Unit,
) {
  var rawDomain by remember { mutableStateOf(DomainNormalizer.normalize(initialDomain)) }
  var isTesting by remember { mutableStateOf(false) }
  var healthInfo by remember { mutableStateOf<HealthInfo?>(null) }
  var errorMessage by remember { mutableStateOf<String?>(null) }
  val scope = rememberCoroutineScope()

  val cleanDomain = DomainNormalizer.normalize(rawDomain)
  val isValidDomain = DomainNormalizer.isValid(cleanDomain)

  BackHandler(enabled = canCancel) { onCancel() }

  fun testConnection() {
    if (!isValidDomain) {
      errorMessage = "Ingresa solo el dominio sin https:// (ejemplo: miisp.com)"
      healthInfo = null
      return
    }
    rawDomain = cleanDomain
    isTesting = true
    errorMessage = null
    healthInfo = null
    scope.launch {
      when (val result = FastlineApiClient.checkHealth(cleanDomain)) {
        is ApiResult.Success -> {
          healthInfo = result.data
          onBrandingLoaded(cleanDomain)
        }
        is ApiResult.Error -> {
          errorMessage = result.message
        }
      }
      isTesting = false
    }
  }

  Column(
    modifier =
      Modifier.fillMaxSize()
        .background(MaterialTheme.colorScheme.background)
        .safeDrawingPadding()
        .imePadding()
        .verticalScroll(rememberScrollState())
        .padding(horizontal = 24.dp, vertical = 20.dp),
    verticalArrangement = Arrangement.SpaceBetween,
  ) {
    Column {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        FastlineWordmark()
        if (canCancel) {
          TextButton(onClick = onCancel) {
            Text("Cancelar", color = MaterialTheme.colorScheme.onSurfaceVariant)
          }
        }
      }

      Spacer(modifier = Modifier.height(36.dp))

      Text(
        text = "Conectar servidor",
        style = MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.Bold),
        color = MaterialTheme.colorScheme.onBackground,
      )
      Spacer(modifier = Modifier.height(8.dp))
      Text(
        text = "Ingresa únicamente el dominio de tu plataforma FASTLINE. La app agregará https:// y /admin/api automáticamente.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )

      Spacer(modifier = Modifier.height(28.dp))

      Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(24.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
      ) {
        Column(modifier = Modifier.padding(20.dp)) {
          Text(
            text = "Dominio del servidor",
            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSurface,
          )
          Spacer(modifier = Modifier.height(10.dp))

          OutlinedTextField(
            value = rawDomain,
            onValueChange = { input ->
              // Strip accidental protocol automatically on paste/type
              rawDomain =
                input
                  .replace("https://", "", ignoreCase = true)
                  .replace("http://", "", ignoreCase = true)
                  .trim()
              healthInfo = null
              errorMessage = null
            },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            placeholder = {
              Text(
                text = "miisp.com",
                fontFamily = FontFamily.Monospace,
              )
            },
            prefix = {
              Text(
                text = "https://",
                color = MaterialTheme.colorScheme.secondary,
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.SemiBold,
              )
            },
            shape = RoundedCornerShape(16.dp),
            textStyle =
              MaterialTheme.typography.bodyLarge.copy(
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.Medium,
              ),
            keyboardOptions =
              KeyboardOptions(
                keyboardType = KeyboardType.Uri,
                imeAction = ImeAction.Done,
              ),
            keyboardActions = KeyboardActions(onDone = { testConnection() }),
            colors =
              OutlinedTextFieldDefaults.colors(
                focusedBorderColor = MaterialTheme.colorScheme.secondary,
                unfocusedBorderColor = MaterialTheme.colorScheme.outline,
              ),
          )

          Spacer(modifier = Modifier.height(10.dp))

          Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(12.dp),
            color = MaterialTheme.colorScheme.surfaceVariant,
          ) {
            Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
              Text(
                text = "Endpoint API resultante",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
              )
              Spacer(modifier = Modifier.height(2.dp))
              Text(
                text =
                  if (cleanDomain.isNotBlank()) DomainNormalizer.apiBaseUrl(cleanDomain)
                  else "https://tu-dominio.com/admin/api",
                style =
                  MaterialTheme.typography.bodySmall.copy(
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Medium,
                  ),
                color = MaterialTheme.colorScheme.onSurface,
              )
            }
          }

          Spacer(modifier = Modifier.height(16.dp))

          OutlinedButton(
            onClick = { testConnection() },
            enabled = !isTesting && cleanDomain.isNotBlank(),
            modifier = Modifier.fillMaxWidth().height(48.dp),
            shape = RoundedCornerShape(999.dp),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
          ) {
            if (isTesting) {
              CircularProgressIndicator(
                modifier = Modifier.size(18.dp),
                strokeWidth = 2.dp,
                color = MaterialTheme.colorScheme.onSurface,
              )
              Spacer(modifier = Modifier.width(10.dp))
              Text("Verificando conexión...")
            } else {
              Text(
                text = "Probar conexión",
                color = MaterialTheme.colorScheme.onSurface,
                fontWeight = FontWeight.SemiBold,
              )
            }
          }

          if (healthInfo != null) {
            val info = healthInfo!!
            Spacer(modifier = Modifier.height(14.dp))
            Surface(
              modifier = Modifier.fillMaxWidth(),
              shape = RoundedCornerShape(16.dp),
              color = LightSuccessContainer,
            ) {
              Column(modifier = Modifier.padding(14.dp)) {
                StatusPill(
                  label = "API conectada · v${info.version}",
                  containerColor = LightSuccess.copy(alpha = 0.14f),
                  contentColor = LightSuccess,
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                  text =
                    if (info.db == "connected") "Base de datos PostgreSQL activa."
                    else "API disponible (DB: ${info.db}).",
                  style = MaterialTheme.typography.bodySmall,
                  color = LightSuccess,
                )
              }
            }
          }

          if (errorMessage != null) {
            Spacer(modifier = Modifier.height(14.dp))
            Surface(
              modifier = Modifier.fillMaxWidth(),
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
        }
      }

      Spacer(modifier = Modifier.height(14.dp))
      Text(
        text = "Sin escribir https:// ni /admin/api. Ejemplo: portal.tuempresa.com",
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
    }

    Column(modifier = Modifier.padding(top = 24.dp)) {
      Button(
        onClick = {
          if (isValidDomain) {
            onSaveDomain(cleanDomain)
          } else {
            errorMessage = "Ingresa un dominio válido sin https:// (ejemplo: miisp.com)"
          }
        },
        enabled = isValidDomain && !isTesting,
        modifier = Modifier.fillMaxWidth().height(54.dp),
        shape = RoundedCornerShape(999.dp),
        colors =
          ButtonDefaults.buttonColors(
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary,
          ),
      ) {
        Text(
          text = "Guardar y continuar",
          style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
        )
      }
      Spacer(modifier = Modifier.height(10.dp))
      Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        Text(
          text = "Conexión segura HTTPS · FASTLINE Mobile",
          style = MaterialTheme.typography.labelSmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
    }
  }
}
