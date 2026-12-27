package com.fastline.app.ui.screens

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.location.Location
import android.location.LocationManager
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.fastline.app.data.ApiResult
import com.fastline.app.data.AttendanceStatus
import com.fastline.app.data.FastlineApiClient
import com.fastline.app.data.UserProfile
import com.fastline.app.ui.components.FastlineWordmark
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.launch

@SuppressLint("MissingPermission")
private fun readLastLocation(context: Context): Location? {
  val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
  val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER)
  var best: Location? = null
  for (provider in providers) {
    val loc = runCatching { manager.getLastKnownLocation(provider) }.getOrNull() ?: continue
    if (best == null || loc.accuracy < best.accuracy) best = loc
  }
  return best
}

private fun bitmapToDataUrl(bitmap: Bitmap): String {
  val out = ByteArrayOutputStream()
  bitmap.compress(Bitmap.CompressFormat.JPEG, 82, out)
  val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
  return "data:image/jpeg;base64,$b64"
}

@Composable
fun AttendanceGateScreen(
  domain: String,
  token: String,
  user: UserProfile,
  status: AttendanceStatus,
  onRefreshStatus: () -> Unit,
  onUnlockedOrCheckedIn: () -> Unit,
  onLogout: () -> Unit,
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  val cfg = status.config

  var lat by remember { mutableStateOf<Double?>(null) }
  var lng by remember { mutableStateOf<Double?>(null) }
  var accuracy by remember { mutableStateOf<Int?>(null) }
  var photoBitmap by remember { mutableStateOf<Bitmap?>(null) }
  var photoDataUrl by remember { mutableStateOf<String?>(null) }
  var totpCode by remember { mutableStateOf("") }
  var isSubmitting by remember { mutableStateOf(false) }
  var errorMsg by remember { mutableStateOf<String?>(null) }

  val locationLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
      val granted =
        grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
          grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
      if (granted) {
        val loc = readLastLocation(context)
        if (loc != null) {
          lat = loc.latitude
          lng = loc.longitude
          accuracy = loc.accuracy.toInt()
          errorMsg = null
        } else {
          errorMsg = "Activa el GPS del dispositivo e intenta nuevamente."
        }
      } else {
        errorMsg = "Debes permitir la ubicación GPS para registrar asistencia."
      }
    }

  val cameraPreviewLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.TakePicturePreview()) { bmp ->
      if (bmp != null) {
        photoBitmap = bmp
        photoDataUrl = bitmapToDataUrl(bmp)
        errorMsg = null
      }
    }

  val cameraPermLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
      if (granted) {
        cameraPreviewLauncher.launch(null)
      } else {
        errorMsg = "Debes permitir el uso de la cámara para tomarte la selfie."
      }
    }

  fun captureLocation() {
    val hasFine =
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
        PackageManager.PERMISSION_GRANTED
    val hasCoarse =
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) ==
        PackageManager.PERMISSION_GRANTED
    if (hasFine || hasCoarse) {
      val loc = readLastLocation(context)
      if (loc != null) {
        lat = loc.latitude
        lng = loc.longitude
        accuracy = loc.accuracy.toInt()
        errorMsg = null
      } else {
        errorMsg = "No se encontró señal GPS aún. Verifica que la ubicación esté activa."
      }
    } else {
      locationLauncher.launch(
        arrayOf(
          Manifest.permission.ACCESS_FINE_LOCATION,
          Manifest.permission.ACCESS_COARSE_LOCATION,
        ),
      )
    }
  }

  fun captureSelfie() {
    val hasCam =
      ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
        PackageManager.PERMISSION_GRANTED
    if (hasCam) {
      cameraPreviewLauncher.launch(null)
    } else {
      cameraPermLauncher.launch(Manifest.permission.CAMERA)
    }
  }

  fun submitCheckIn() {
    if (cfg?.requireLocation == true && (lat == null || lng == null)) {
      errorMsg = "Primero captura tu ubicación GPS."
      return
    }
    if (cfg?.requireSelfie == true && photoDataUrl.isNullOrBlank()) {
      errorMsg = "Primero tómate la foto de asistencia."
      return
    }
    isSubmitting = true
    errorMsg = null
    scope.launch {
      when (
        val res =
          FastlineApiClient.submitAttendanceCheckIn(
            domain = domain,
            token = token,
            lat = lat,
            lng = lng,
            accuracyMeters = accuracy,
            photoDataUrl = photoDataUrl,
          )
      ) {
        is ApiResult.Success -> {
          if (res.data) {
            onRefreshStatus()
          } else {
            onUnlockedOrCheckedIn()
          }
        }
        is ApiResult.Error -> errorMsg = res.message
      }
      isSubmitting = false
    }
  }

  fun submitTotpUnlock() {
    val digits = totpCode.filter { it.isDigit() }
    if (digits.length != 6) {
      errorMsg = "Ingresa el código de 6 dígitos de Google Authenticator."
      return
    }
    isSubmitting = true
    errorMsg = null
    scope.launch {
      when (val res = FastlineApiClient.unlockAttendanceTotp(domain, token, digits)) {
        is ApiResult.Success -> {
          if (res.data) onUnlockedOrCheckedIn()
          else errorMsg = "Código inválido."
        }
        is ApiResult.Error -> errorMsg = res.message
      }
      isSubmitting = false
    }
  }

  Column(
    modifier =
      Modifier.fillMaxSize()
        .background(MaterialTheme.colorScheme.background)
        .safeDrawingPadding()
        .verticalScroll(rememberScrollState())
        .padding(horizontal = 24.dp, vertical = 20.dp),
    verticalArrangement = Arrangement.SpaceBetween,
  ) {
    Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
      Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
      ) {
        FastlineWordmark(subtitle = "Control de Asistencia RRHH")
        TextButton(onClick = onLogout) {
          Text("Salir", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.SemiBold)
        }
      }

      if (status.blocked) {
        Surface(
          modifier = Modifier.fillMaxWidth(),
          shape = RoundedCornerShape(28.dp),
          color = MaterialTheme.colorScheme.errorContainer,
        ) {
          Column(modifier = Modifier.padding(22.dp)) {
            Icon(
              Icons.Rounded.Lock,
              contentDescription = null,
              tint = MaterialTheme.colorScheme.onErrorContainer,
              modifier = Modifier.size(32.dp),
            )
            Spacer(modifier = Modifier.height(10.dp))
            Text(
              text = "Ingreso bloqueado por tardanza",
              style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
              color = MaterialTheme.colorScheme.onErrorContainer,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
              text =
                "Registraste tu asistencia con ${status.minutesLate} min de retraso. Solicita el código de 6 dígitos (Google Authenticator) al administrador para desbloquear tu turno.",
              style = MaterialTheme.typography.bodySmall,
              color = MaterialTheme.colorScheme.onErrorContainer.copy(alpha = 0.9f),
            )
          }
        }

        Surface(
          modifier = Modifier.fillMaxWidth(),
          shape = RoundedCornerShape(24.dp),
          color = MaterialTheme.colorScheme.surfaceContainerLow,
          border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        ) {
          Column(modifier = Modifier.padding(20.dp)) {
            OutlinedTextField(
              value = totpCode,
              onValueChange = { input -> totpCode = input.filter { it.isDigit() }.take(6) },
              label = { Text("Código TOTP (6 dígitos)") },
              modifier = Modifier.fillMaxWidth(),
              shape = RoundedCornerShape(16.dp),
              singleLine = true,
              textStyle =
                MaterialTheme.typography.titleLarge.copy(
                  textAlign = TextAlign.Center,
                  fontFamily = FontFamily.Monospace,
                  fontWeight = FontWeight.Bold,
                ),
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            )
            Spacer(modifier = Modifier.height(14.dp))
            Button(
              onClick = { submitTotpUnlock() },
              enabled = !isSubmitting,
              modifier = Modifier.fillMaxWidth().height(52.dp),
              shape = RoundedCornerShape(999.dp),
            ) {
              if (isSubmitting) {
                CircularProgressIndicator(
                  modifier = Modifier.size(18.dp),
                  strokeWidth = 2.dp,
                  color = MaterialTheme.colorScheme.onPrimary,
                )
              } else {
                Icon(Icons.Rounded.VerifiedUser, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(modifier = Modifier.width(8.dp))
                Text("Desbloquear turno", fontWeight = FontWeight.SemiBold)
              }
            }
          }
        }
      } else {
        Surface(
          modifier = Modifier.fillMaxWidth(),
          shape = RoundedCornerShape(28.dp),
          color = MaterialTheme.colorScheme.primary,
        ) {
          Column(modifier = Modifier.padding(22.dp)) {
            Text(
              text = "Registro obligatorio",
              style = MaterialTheme.typography.labelLarge,
              color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f),
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
              text = "Hola, ${user.fullName.substringBefore(" ")}",
              style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
              color = MaterialTheme.colorScheme.onPrimary,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
              text =
                "Antes de ingresar a tus actas y clientes debes marcar tu asistencia." +
                  if (status.expectedTime.isNotBlank()) " Hora programada: ${status.expectedTime}" else "",
              style = MaterialTheme.typography.bodySmall,
              color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.88f),
            )
          }
        }

        if (cfg?.requireLocation == true) {
          Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(22.dp),
            color = MaterialTheme.colorScheme.surfaceContainerLow,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
          ) {
            Column(modifier = Modifier.padding(18.dp)) {
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                  Icon(
                    Icons.Rounded.LocationOn,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                  )
                  Spacer(modifier = Modifier.width(8.dp))
                  Text(
                    "Ubicación GPS",
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                  )
                }
                if (lat != null && lng != null) {
                  Icon(
                    Icons.Rounded.CheckCircle,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                  )
                }
              }
              if (lat != null && lng != null) {
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                  text =
                    String.format("%.5f, %.5f", lat, lng) +
                      (accuracy?.let { " (±${it}m)" } ?: ""),
                  style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                  color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
              }
              Spacer(modifier = Modifier.height(10.dp))
              OutlinedButton(
                onClick = { captureLocation() },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                shape = RoundedCornerShape(999.dp),
              ) {
                Text(if (lat != null) "Actualizar ubicación" else "Obtener ubicación GPS")
              }
            }
          }
        }

        if (cfg?.requireSelfie == true) {
          Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(22.dp),
            color = MaterialTheme.colorScheme.surfaceContainerLow,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
          ) {
            Column(modifier = Modifier.padding(18.dp)) {
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
              ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                  Icon(
                    Icons.Rounded.CameraAlt,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                  )
                  Spacer(modifier = Modifier.width(8.dp))
                  Text(
                    "Foto de asistencia",
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                  )
                }
                if (photoBitmap != null) {
                  Icon(
                    Icons.Rounded.CheckCircle,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                  )
                }
              }
              if (photoBitmap != null) {
                Spacer(modifier = Modifier.height(10.dp))
                Image(
                  bitmap = photoBitmap!!.asImageBitmap(),
                  contentDescription = "Foto asistencia",
                  modifier = Modifier.fillMaxWidth().height(170.dp).clip(RoundedCornerShape(16.dp)),
                  contentScale = ContentScale.Crop,
                )
              }
              Spacer(modifier = Modifier.height(10.dp))
              OutlinedButton(
                onClick = { captureSelfie() },
                modifier = Modifier.fillMaxWidth().height(46.dp),
                shape = RoundedCornerShape(999.dp),
              ) {
                Text(if (photoBitmap != null) "Volver a tomar foto" else "Tomar foto")
              }
            }
          }
        }

        Button(
          onClick = { submitCheckIn() },
          enabled = !isSubmitting,
          modifier = Modifier.fillMaxWidth().height(54.dp),
          shape = RoundedCornerShape(999.dp),
          colors =
            ButtonDefaults.buttonColors(
              containerColor = MaterialTheme.colorScheme.primary,
              contentColor = MaterialTheme.colorScheme.onPrimary,
            ),
        ) {
          if (isSubmitting) {
            CircularProgressIndicator(
              modifier = Modifier.size(18.dp),
              strokeWidth = 2.dp,
              color = MaterialTheme.colorScheme.onPrimary,
            )
          } else {
            Text("Registrar asistencia e ingresar", fontWeight = FontWeight.SemiBold)
          }
        }
      }

      if (errorMsg != null) {
        Surface(
          modifier = Modifier.fillMaxWidth(),
          shape = RoundedCornerShape(16.dp),
          color = MaterialTheme.colorScheme.errorContainer,
        ) {
          Text(
            text = errorMsg!!,
            modifier = Modifier.padding(14.dp),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onErrorContainer,
          )
        }
      }
    }

    TextButton(
      onClick = onRefreshStatus,
      modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
    ) {
      Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
      Spacer(modifier = Modifier.width(6.dp))
      Text("Verificar estado de RRHH")
    }
  }
}
