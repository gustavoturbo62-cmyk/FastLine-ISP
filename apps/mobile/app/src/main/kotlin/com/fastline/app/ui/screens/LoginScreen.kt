package com.fastline.app.ui.screens

import androidx.compose.foundation.BorderStroke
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
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.fastline.app.data.ApiResult
import com.fastline.app.data.AuthSession
import com.fastline.app.data.FastlineApiClient
import com.fastline.app.ui.components.DomainChip
import com.fastline.app.ui.components.FastlineWordmark
import kotlinx.coroutines.launch

private enum class LoginMode(val label: String) {
  STAFF("Personal"),
  PIN("PIN"),
  CUSTOMER("Cliente"),
}

@Composable
fun LoginScreen(
  domain: String,
  onChangeDomain: () -> Unit,
  onAuthenticated: (AuthSession) -> Unit,
) {
  var mode by remember { mutableStateOf(LoginMode.STAFF) }
  var email by remember { mutableStateOf("") }
  var password by remember { mutableStateOf("") }
  var pin by remember { mutableStateOf("") }
  var dni by remember { mutableStateOf("") }
  var isLoading by remember { mutableStateOf(false) }
  var errorMessage by remember { mutableStateOf<String?>(null) }
  val scope = rememberCoroutineScope()

  fun submit() {
    errorMessage = null
    when (mode) {
      LoginMode.STAFF -> {
        if (email.isBlank() || password.isBlank()) {
          errorMessage = "Ingresa tu correo y contraseña."
          return
        }
      }
      LoginMode.PIN -> {
        val digits = pin.filter { it.isDigit() }
        if (digits.length != 6 && digits.length != 8) {
          errorMessage = "El PIN debe tener exactamente 6 u 8 dígitos."
          return
        }
      }
      LoginMode.CUSTOMER -> {
        if (dni.trim().length < 6) {
          errorMessage = "Ingresa un número de DNI válido."
          return
        }
      }
    }

    isLoading = true
    scope.launch {
      val result =
        when (mode) {
          LoginMode.STAFF -> FastlineApiClient.loginStaff(domain, email, password)
          LoginMode.PIN -> FastlineApiClient.loginPin(domain, pin.filter { it.isDigit() })
          LoginMode.CUSTOMER -> FastlineApiClient.loginCustomer(domain, dni)
        }
      when (result) {
        is ApiResult.Success -> onAuthenticated(result.data)
        is ApiResult.Error -> errorMessage = result.message
      }
      isLoading = false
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
        DomainChip(domain = domain, onClick = onChangeDomain)
      }

      Spacer(modifier = Modifier.height(36.dp))

      Text(
        text = "Iniciar sesión",
        style = MaterialTheme.typography.headlineMedium.copy(fontWeight = FontWeight.Bold),
        color = MaterialTheme.colorScheme.onBackground,
      )
      Spacer(modifier = Modifier.height(6.dp))
      Text(
        text = "Accede como técnico, administrador o cliente desde tu dispositivo.",
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )

      Spacer(modifier = Modifier.height(24.dp))

      // Pill segmented tabs
      Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(999.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
      ) {
        Row(modifier = Modifier.padding(4.dp)) {
          LoginMode.entries.forEach { tab ->
            val selected = mode == tab
            Box(
              modifier =
                Modifier.weight(1f)
                  .clip(RoundedCornerShape(999.dp))
                  .background(
                    if (selected) MaterialTheme.colorScheme.surface
                    else MaterialTheme.colorScheme.surfaceVariant,
                  )
                  .clickable {
                    mode = tab
                    errorMessage = null
                  }
                  .padding(vertical = 11.dp),
              contentAlignment = Alignment.Center,
            ) {
              Text(
                text = tab.label,
                style =
                  MaterialTheme.typography.labelLarge.copy(
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                  ),
                color =
                  if (selected) MaterialTheme.colorScheme.onSurface
                  else MaterialTheme.colorScheme.onSurfaceVariant,
              )
            }
          }
        }
      }

      Spacer(modifier = Modifier.height(20.dp))

      Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(24.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
      ) {
        Column(modifier = Modifier.padding(20.dp)) {
          when (mode) {
            LoginMode.STAFF -> {
              Text(
                text = "Correo electrónico",
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
              )
              Spacer(modifier = Modifier.height(6.dp))
              OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                placeholder = { Text("tecnico@tuempresa.com") },
                shape = RoundedCornerShape(16.dp),
                keyboardOptions =
                  KeyboardOptions(
                    keyboardType = KeyboardType.Email,
                    imeAction = ImeAction.Next,
                  ),
                colors =
                  OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = MaterialTheme.colorScheme.secondary,
                    unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                  ),
              )
              Spacer(modifier = Modifier.height(14.dp))
              Text(
                text = "Contraseña",
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
              )
              Spacer(modifier = Modifier.height(6.dp))
              OutlinedTextField(
                value = password,
                onValueChange = { password = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                placeholder = { Text("••••••••") },
                shape = RoundedCornerShape(16.dp),
                keyboardOptions =
                  KeyboardOptions(
                    keyboardType = KeyboardType.Password,
                    imeAction = ImeAction.Done,
                  ),
                keyboardActions = KeyboardActions(onDone = { submit() }),
                colors =
                  OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = MaterialTheme.colorScheme.secondary,
                    unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                  ),
              )
            }

            LoginMode.PIN -> {
              Text(
                text = "PIN de acceso rápido (6 u 8 dígitos)",
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
              )
              Spacer(modifier = Modifier.height(6.dp))
              OutlinedTextField(
                value = pin,
                onValueChange = { input ->
                  pin = input.filter { it.isDigit() }.take(8)
                },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                placeholder = { Text("••••••") },
                shape = RoundedCornerShape(16.dp),
                textStyle =
                  MaterialTheme.typography.titleLarge.copy(
                    textAlign = TextAlign.Center,
                    fontWeight = FontWeight.Bold,
                  ),
                keyboardOptions =
                  KeyboardOptions(
                    keyboardType = KeyboardType.NumberPassword,
                    imeAction = ImeAction.Done,
                  ),
                keyboardActions = KeyboardActions(onDone = { submit() }),
                colors =
                  OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = MaterialTheme.colorScheme.secondary,
                    unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                  ),
              )
            }

            LoginMode.CUSTOMER -> {
              Text(
                text = "Número de DNI",
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
              )
              Spacer(modifier = Modifier.height(6.dp))
              OutlinedTextField(
                value = dni,
                onValueChange = { input ->
                  dni = input.filter { it.isLetterOrDigit() }.take(15)
                },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                placeholder = { Text("Ej. 12345678") },
                shape = RoundedCornerShape(16.dp),
                keyboardOptions =
                  KeyboardOptions(
                    keyboardType = KeyboardType.Number,
                    imeAction = ImeAction.Done,
                  ),
                keyboardActions = KeyboardActions(onDone = { submit() }),
                colors =
                  OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = MaterialTheme.colorScheme.secondary,
                    unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                  ),
              )
            }
          }

          if (errorMessage != null) {
            Spacer(modifier = Modifier.height(14.dp))
            Surface(
              modifier = Modifier.fillMaxWidth(),
              shape = RoundedCornerShape(14.dp),
              color = MaterialTheme.colorScheme.errorContainer,
            ) {
              Text(
                text = errorMessage!!,
                modifier = Modifier.padding(12.dp),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onErrorContainer,
              )
            }
          }

          Spacer(modifier = Modifier.height(20.dp))

          Button(
            onClick = { submit() },
            enabled = !isLoading,
            modifier = Modifier.fillMaxWidth().height(52.dp),
            shape = RoundedCornerShape(999.dp),
            colors =
              ButtonDefaults.buttonColors(
                containerColor = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary,
              ),
          ) {
            if (isLoading) {
              CircularProgressIndicator(
                modifier = Modifier.size(18.dp),
                strokeWidth = 2.dp,
                color = MaterialTheme.colorScheme.onPrimary,
              )
              Spacer(modifier = Modifier.width(10.dp))
              Text("Ingresando...")
            } else {
              Text(
                text = "Entrar a FASTLINE",
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
              )
            }
          }
        }
      }
    }

    Box(
      modifier = Modifier.fillMaxWidth().padding(top = 24.dp),
      contentAlignment = Alignment.Center,
    ) {
      Text(
        text = "Toca el dominio arriba para cambiar de servidor",
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
    }
  }
}
