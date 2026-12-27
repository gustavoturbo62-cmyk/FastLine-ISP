package com.fastline.app.ui.screens

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Paint
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Draw
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.EmojiEmotions
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import com.fastline.app.core.PrivacyUtils
import com.fastline.app.core.StatusLabels
import com.fastline.app.core.hasPermission
import com.fastline.app.data.ApiResult
import com.fastline.app.data.ChatMessage
import com.fastline.app.data.FastlineApiClient
import com.fastline.app.data.InstallationChecklist
import com.fastline.app.data.InstallationDetail
import com.fastline.app.data.InstallationMaterial
import com.fastline.app.data.UserProfile
import com.fastline.app.ui.components.CircularIconActionButton
import com.fastline.app.ui.components.StatusPill
import com.fastline.app.ui.components.formatCurrency
import com.fastline.app.ui.theme.LocalServerBranding
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class DetailTab(val label: String) {
  DETAILS("Detalles"),
  EDIT("Editar"),
  CONTRACT("Contrato y firma"),
}

private val ALL_STATUS_OPTIONS =
  listOf(
    "DRAFT" to "Borrador",
    "SCHEDULED" to "Programada",
    "IN_PROGRESS" to "En curso",
    "INSTALLED" to "Instalada",
    "COMPLETED" to "Completada",
    "CANCELLED" to "Cancelada",
  )

private val QUICK_UNITS = listOf("und", "m", "pza", "rollo", "kit", "caja")

private fun formatMessageTime(iso: String): String {
  val tIdx = iso.indexOf('T')
  if (tIdx >= 0 && iso.length >= tIdx + 6) {
    return iso.substring(tIdx + 1, tIdx + 6)
  }
  return iso.take(10)
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun InstallationDetailScreen(
  domain: String,
  token: String,
  user: UserProfile,
  installationId: String,
  openChatInitially: Boolean = false,
  onBack: () -> Unit,
  onUpdated: () -> Unit,
) {
  val context = LocalContext.current
  val branding = LocalServerBranding.current
  val scope = rememberCoroutineScope()
  val canEdit = remember(user) { user.hasPermission("installations.update") }

  var activeTab by remember {
    mutableStateOf(DetailTab.DETAILS)
  }
  var detail by remember { mutableStateOf<InstallationDetail?>(null) }
  var isLoading by remember { mutableStateOf(true) }
  var isSaving by remember { mutableStateOf(false) }
  var feedbackMsg by remember { mutableStateOf<String?>(null) }
  var errorMsg by remember { mutableStateOf<String?>(null) }

  // In-app Contract WebView dialog
  var contractWebUrl by remember { mutableStateOf<String?>(null) }

  // Dedicated non-scrolling Signature Pad dialog ("customer" | "technician" | null)
  var activeSignatureRole by remember { mutableStateOf<String?>(null) }

  // Complete Acta Edit Form state (matches InstallationEditorPage.tsx)
  var editCode by remember { mutableStateOf("") }
  var editStatus by remember { mutableStateOf("SCHEDULED") }
  var editInstalledAt by remember { mutableStateOf("") }
  var editTechName by remember { mutableStateOf("") }
  var editAddress by remember { mutableStateOf("") }
  var editCity by remember { mutableStateOf("") }
  var editZone by remember { mutableStateOf("") }
  var editCoordinates by remember { mutableStateOf("") }
  var editRouterModel by remember { mutableStateOf("") }
  var editRouterSerial by remember { mutableStateOf("") }
  var editOpticalPower by remember { mutableStateOf("") }
  var editVlan by remember { mutableStateOf("") }
  var editObservations by remember { mutableStateOf("") }
  var editChecklist by remember { mutableStateOf(InstallationChecklist()) }
  var editMaterials by remember { mutableStateOf<List<InstallationMaterial>>(emptyList()) }
  var editEvidencePhotos by remember { mutableStateOf<List<String>>(emptyList()) }
  var editSignedByName by remember { mutableStateOf("") }
  var editSignedByDoc by remember { mutableStateOf("") }

  // Code scanner / destination picker modal
  var showCodeAssignDialog by remember { mutableStateOf(false) }
  var scannedCodeInput by remember { mutableStateOf("") }

  // New material / equipment inline inputs
  var newEquipName by remember { mutableStateOf("") }
  var newEquipBrand by remember { mutableStateOf("") }
  var newEquipMac by remember { mutableStateOf("") }
  var newEquipSerial by remember { mutableStateOf("") }

  var newMatName by remember { mutableStateOf("") }
  var newMatQty by remember { mutableStateOf("1") }
  var newMatUnit by remember { mutableStateOf("und") }
  var newMatSerial by remember { mutableStateOf("") }

  // Customer & Technician Signature pads
  val custStrokes = remember { mutableStateListOf<List<Offset>>() }
  var custCurrentStroke by remember { mutableStateOf<List<Offset>>(emptyList()) }
  var custPadSize by remember { mutableStateOf(IntSize(600, 260)) }

  val techStrokes = remember { mutableStateListOf<List<Offset>>() }
  var techCurrentStroke by remember { mutableStateOf<List<Offset>>(emptyList()) }
  var techPadSize by remember { mutableStateOf(IntSize(600, 260)) }

  // Real CRM WhatsApp Chat state
  var conversationId by remember { mutableStateOf<String?>(null) }
  var chatMessages by remember { mutableStateOf<List<ChatMessage>>(emptyList()) }
  var chatLoading by remember { mutableStateOf(false) }
  var waMessage by remember { mutableStateOf("") }
  var waSending by remember { mutableStateOf(false) }
  var showAttachMenu by remember { mutableStateOf(false) }
  var pendingMediaType by remember { mutableStateOf("DOCUMENT") }
  val chatListState = rememberLazyListState()

  fun syncForm(d: InstallationDetail) {
    editCode = d.code
    editStatus = d.status
    editInstalledAt = d.installedAt
    editTechName = d.technicianName
    editAddress = d.address
    editCity = d.city
    editZone = d.zone
    editCoordinates = d.coordinates
    editRouterModel = d.routerModel
    editRouterSerial = d.routerSerial
    editOpticalPower = d.opticalPowerDbm
    editVlan = d.vlanOrPppoe
    editObservations = d.observations
    editChecklist = d.checklist
    editMaterials = d.materials
    editEvidencePhotos = d.evidencePhotos
    editSignedByName = d.signedByName.ifBlank { d.customerName }
    editSignedByDoc = d.signedByDocument.ifBlank { d.customerDocumentNumber }
  }

  fun publicActaUrl(shareToken: String): String = "https://$domain/admin/actas/$shareToken"

  fun resolveShareTokenAndDo(action: (String) -> Unit) {
    val current = detail ?: return
    if (current.shareToken.isNotBlank()) {
      action(current.shareToken)
      return
    }
    scope.launch {
      when (val res = FastlineApiClient.fetchInstallationShareToken(domain, token, current.id)) {
        is ApiResult.Success -> {
          detail = current.copy(shareToken = res.data)
          action(res.data)
        }
        is ApiResult.Error -> errorMsg = res.message
      }
    }
  }

  fun loadChatForInstallation(d: InstallationDetail) {
    chatLoading = true
    scope.launch {
      val searchKey = d.customerPhone.filter { it.isDigit() }.takeLast(9).ifBlank { d.customerName }
      val convListRes = FastlineApiClient.fetchWhatsAppConversations(domain, token, searchKey)
      if (convListRes is ApiResult.Success) {
        val phoneDigits = d.customerPhone.filter { it.isDigit() }.takeLast(9)
        val matched =
          convListRes.data.firstOrNull { conv ->
            (d.customerId.isNotBlank() && conv.customerId == d.customerId) ||
              (phoneDigits.isNotBlank() && conv.contactPhone.filter { it.isDigit() }.endsWith(phoneDigits))
          } ?: convListRes.data.firstOrNull()

        if (matched != null) {
          conversationId = matched.id
          when (val msgRes = FastlineApiClient.fetchConversationMessages(domain, token, matched.id)) {
            is ApiResult.Success -> chatMessages = msgRes.data
            is ApiResult.Error -> errorMsg = msgRes.message
          }
        } else {
          conversationId = null
          chatMessages = emptyList()
        }
      }
      chatLoading = false
    }
  }

  fun loadDetail() {
    isLoading = true
    errorMsg = null
    scope.launch {
      when (val res = FastlineApiClient.fetchInstallationDetail(domain, token, installationId)) {
        is ApiResult.Success -> {
          detail = res.data
          syncForm(res.data)
        }
        is ApiResult.Error -> errorMsg = res.message
      }
      isLoading = false
    }
  }

  LaunchedEffect(installationId) { loadDetail() }

  LaunchedEffect(activeTab, detail?.id) {
    // Chat moved to dedicated full-screen ChatScreen
  }

  // Handle Android system back gesture gracefully across dialogs & tabs
  BackHandler(enabled = true) {
    when {
      activeSignatureRole != null -> activeSignatureRole = null
      contractWebUrl != null -> contractWebUrl = null
      activeTab != DetailTab.DETAILS -> activeTab = DetailTab.DETAILS
      else -> onBack()
    }
  }

  fun saveChanges(
    customerSigOverride: String? = null,
    technicianSigOverride: String? = null,
  ) {
    val current = detail ?: return
    isSaving = true
    errorMsg = null
    feedbackMsg = null
    val finalCustSig =
      customerSigOverride
        ?: if (custStrokes.isNotEmpty()) renderSignatureDataUrl(custStrokes.toList(), custPadSize)
        else null
    val finalTechSig =
      technicianSigOverride
        ?: if (techStrokes.isNotEmpty()) renderSignatureDataUrl(techStrokes.toList(), techPadSize)
        else null

    scope.launch {
      val res =
        FastlineApiClient.updateInstallation(
          domain = domain,
          token = token,
          id = current.id,
          code = editCode,
          status = editStatus,
          installedAt = editInstalledAt,
          technicianName = editTechName,
          address = editAddress,
          city = editCity,
          zone = editZone,
          coordinates = editCoordinates,
          routerModel = editRouterModel,
          routerSerial = editRouterSerial,
          opticalPowerDbm = editOpticalPower,
          vlanOrPppoe = editVlan,
          materials = editMaterials,
          evidencePhotos = editEvidencePhotos,
          observations = editObservations,
          checklist = editChecklist,
          customerSignature = finalCustSig,
          technicianSignature = finalTechSig,
          signedByName = editSignedByName,
          signedByDocument = editSignedByDoc,
        )
      when (res) {
        is ApiResult.Success -> {
          detail = res.data
          syncForm(res.data)
          if (finalCustSig != null) {
            custStrokes.clear()
            custCurrentStroke = emptyList()
          }
          if (finalTechSig != null) {
            techStrokes.clear()
            techCurrentStroke = emptyList()
          }
          feedbackMsg = "Acta guardada correctamente con todos los cambios."
          onUpdated()
        }
        is ApiResult.Error -> errorMsg = res.message
      }
      isSaving = false
    }
  }

  fun sendChatMessage(text: String) {
    val current = detail ?: return
    val clean = text.trim()
    if (clean.isEmpty()) return
    waSending = true
    errorMsg = null
    scope.launch {
      val existingConvId = conversationId
      if (!existingConvId.isNullOrBlank()) {
        when (
          val res =
            FastlineApiClient.sendConversationMessage(
              domain = domain,
              token = token,
              conversationId = existingConvId,
              message = clean,
            )
        ) {
          is ApiResult.Success -> {
            chatMessages = chatMessages + res.data
            waMessage = ""
          }
          is ApiResult.Error -> errorMsg = res.message
        }
      } else {
        when (
          val res =
            FastlineApiClient.sendInstallationWhatsApp(
              domain = domain,
              token = token,
              id = current.id,
              message = clean,
            )
        ) {
          is ApiResult.Success -> {
            conversationId = res.data.conversationId
            waMessage = ""
            loadChatForInstallation(current)
          }
          is ApiResult.Error -> errorMsg = res.message
        }
      }
      waSending = false
    }
  }

  LaunchedEffect(chatMessages.size, activeTab) {
    // Chat moved to dedicated full-screen ChatScreen
  }

  val mediaPickerLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
      if (uri == null) return@rememberLauncherForActivityResult
      val current = detail ?: return@rememberLauncherForActivityResult
      waSending = true
      errorMsg = null
      scope.launch {
        try {
          val resolver = context.contentResolver
          val mime = resolver.getType(uri) ?: when (pendingMediaType) {
            "IMAGE" -> "image/jpeg"
            "VIDEO" -> "video/mp4"
            "AUDIO" -> "audio/mpeg"
            "STICKER" -> "image/webp"
            else -> "application/octet-stream"
          }
          var fileName = "archivo"
          resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
              val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
              if (idx >= 0) fileName = c.getString(idx) ?: "archivo"
            }
          }
          val bytes = resolver.openInputStream(uri)?.use { it.readBytes() }
          if (bytes == null || bytes.isEmpty()) {
            errorMsg = "No se pudo leer el archivo seleccionado."
            waSending = false
            return@launch
          }
          if (bytes.size > 12 * 1024 * 1024) {
            errorMsg = "El archivo supera el límite de 12 MB."
            waSending = false
            return@launch
          }
          val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
          val dataUrl = "data:$mime;base64,$b64"
          var cid = conversationId
          if (cid.isNullOrBlank()) {
            when (
              val initRes =
                FastlineApiClient.sendInstallationWhatsApp(
                  domain = domain,
                  token = token,
                  id = current.id,
                  message = "Archivo adjunto: $fileName",
                )
            ) {
              is ApiResult.Success -> {
                cid = initRes.data.conversationId
                conversationId = cid
              }
              is ApiResult.Error -> {
                errorMsg = initRes.message
                waSending = false
                return@launch
              }
            }
          }
          when (
            val res =
              FastlineApiClient.sendConversationMessage(
                domain = domain,
                token = token,
                conversationId = cid,
                message = waMessage.trim().ifBlank { fileName },
                messageType = pendingMediaType,
                mediaDataUrl = dataUrl,
                mediaName = fileName,
                mediaMime = mime,
                mediaSize = bytes.size.toLong(),
              )
          ) {
            is ApiResult.Success -> {
              chatMessages = chatMessages + res.data
              waMessage = ""
              showAttachMenu = false
            }
            is ApiResult.Error -> errorMsg = res.message
          }
        } catch (e: Exception) {
          errorMsg = e.message ?: "Error al adjuntar archivo."
        } finally {
          waSending = false
        }
      }
    }

  val isClosedActa =
    detail?.let { PrivacyUtils.isActaClosed(it.status, it.customerSignature.isNotBlank()) } ?: false

  LaunchedEffect(isClosedActa) {
    // Chat now lives exclusively in the full-screen ChatScreen inside Mensajes
  }

  val availableTabs =
    remember(canEdit) {
      DetailTab.entries.filter { tab ->
        when (tab) {
          DetailTab.EDIT -> canEdit
          else -> true
        }
      }
    }

  // Multi-photo evidence launchers (Camera + Gallery)
  val evidenceCameraLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.TakePicturePreview()) { bmp ->
      if (bmp != null) {
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 82, out)
        val dataUrl = "data:image/jpeg;base64,${Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)}"
        editEvidencePhotos = (editEvidencePhotos + dataUrl).take(20)
        feedbackMsg = "Foto agregada. Pulsa \"Guardar acta completa\" para subirla."
      }
    }

  val evidenceCamPermLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
      if (granted) evidenceCameraLauncher.launch(null)
      else errorMsg = "Permite el acceso a la cámara para tomar fotos de evidencia."
    }

  val evidenceGalleryLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
      if (uris.isEmpty()) return@rememberLauncherForActivityResult
      val added = mutableListOf<String>()
      uris.forEach { uri ->
        val bytes = runCatching { context.contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()
        if (bytes != null && bytes.isNotEmpty() && bytes.size <= 5 * 1024 * 1024) {
          val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
          val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
          added.add("data:$mime;base64,$b64")
        }
      }
      if (added.isNotEmpty()) {
        editEvidencePhotos = (editEvidencePhotos + added).take(20)
        feedbackMsg = "${added.size} foto(s) agregadas. Pulsa \"Guardar acta completa\" para subirlas."
      }
    }

  if (showCodeAssignDialog) {
    Dialog(onDismissRequest = { showCodeAssignDialog = false }) {
      Surface(
        shape = RoundedCornerShape(24.dp),
        color = MaterialTheme.colorScheme.surfaceContainerLowest,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
      ) {
        Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
          Text(
            text = "Asignar código / serie escaneada",
            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
          )
          Text(
            text = "Ingresa o escanea con lector el código y elige en qué campo guardarlo:",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
          OutlinedTextField(
            value = scannedCodeInput,
            onValueChange = { scannedCodeInput = it },
            label = { Text("Serie / MAC / Código") },
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
            singleLine = true,
          )
          val codeClean = scannedCodeInput.trim()
          val targets =
            listOf(
              "Serie del router / ONT" to { editRouterSerial = codeClean },
              "Serie de nuevo equipo" to { newEquipSerial = codeClean },
              "MAC de nuevo equipo" to { newEquipMac = codeClean },
              "Serie de nuevo material" to { newMatSerial = codeClean },
            )
          targets.forEach { (label, apply) ->
            OutlinedButton(
              onClick = {
                if (codeClean.isNotBlank()) {
                  apply()
                  scannedCodeInput = ""
                  showCodeAssignDialog = false
                  feedbackMsg = "Código asignado a: $label"
                }
              },
              modifier = Modifier.fillMaxWidth(),
              shape = RoundedCornerShape(999.dp),
            ) {
              Text(label)
            }
          }
          OutlinedButton(
            onClick = { showCodeAssignDialog = false },
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(999.dp),
          ) {
            Text("Cancelar")
          }
        }
      }
    }
  }

  // Full-screen in-app Signature Pad dialog (no LazyColumn scroll interception!)
  if (activeSignatureRole != null) {
    val isCustomerSig = activeSignatureRole == "customer"
    val strokes = if (isCustomerSig) custStrokes else techStrokes
    val currentStroke = if (isCustomerSig) custCurrentStroke else techCurrentStroke
    Dialog(
      onDismissRequest = { activeSignatureRole = null },
      properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
      Surface(
        modifier = Modifier.fillMaxSize().safeDrawingPadding().padding(20.dp),
        shape = RoundedCornerShape(28.dp),
        color = MaterialTheme.colorScheme.background,
      ) {
        Column(
          modifier = Modifier.fillMaxSize().padding(20.dp),
          verticalArrangement = Arrangement.SpaceBetween,
        ) {
          Column {
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.CenterVertically,
            ) {
              Text(
                text = if (isCustomerSig) "Firma del cliente" else "Firma del técnico",
                style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
              )
              CircularIconActionButton(
                icon = Icons.Rounded.Close,
                contentDescription = "Cerrar",
                onClick = { activeSignatureRole = null },
              )
            }
            Spacer(modifier = Modifier.height(6.dp))
            Text(
              text = "Firma libremente dentro del recuadro blanco con tu dedo.",
              style = MaterialTheme.typography.bodySmall,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
          }

          Spacer(modifier = Modifier.height(16.dp))

          Surface(
            modifier = Modifier.fillMaxWidth().weight(1f),
            shape = RoundedCornerShape(24.dp),
            color = Color.White,
            border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.outline),
          ) {
            Box(
              modifier =
                Modifier.fillMaxSize()
                  .onSizeChanged {
                    if (isCustomerSig) custPadSize = it else techPadSize = it
                  }
                  .pointerInput(activeSignatureRole) {
                    detectDragGestures(
                      onDragStart = { offset ->
                        if (isCustomerSig) custCurrentStroke = listOf(offset)
                        else techCurrentStroke = listOf(offset)
                      },
                      onDrag = { change, _ ->
                        change.consume()
                        if (isCustomerSig) custCurrentStroke = custCurrentStroke + change.position
                        else techCurrentStroke = techCurrentStroke + change.position
                      },
                      onDragEnd = {
                        if (isCustomerSig) {
                          if (custCurrentStroke.isNotEmpty()) {
                            custStrokes.add(custCurrentStroke)
                            custCurrentStroke = emptyList()
                          }
                        } else {
                          if (techCurrentStroke.isNotEmpty()) {
                            techStrokes.add(techCurrentStroke)
                            techCurrentStroke = emptyList()
                          }
                        }
                      },
                    )
                  },
            ) {
              Canvas(modifier = Modifier.fillMaxSize()) {
                val strokeStyle = Stroke(width = 7f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                strokes.forEach { pts ->
                  val p = Path()
                  pts.forEachIndexed { idx, offset ->
                    if (idx == 0) p.moveTo(offset.x, offset.y) else p.lineTo(offset.x, offset.y)
                  }
                  drawPath(p, color = Color(0xFF09090B), style = strokeStyle)
                }
                if (currentStroke.isNotEmpty()) {
                  val p = Path()
                  currentStroke.forEachIndexed { idx, offset ->
                    if (idx == 0) p.moveTo(offset.x, offset.y) else p.lineTo(offset.x, offset.y)
                  }
                  drawPath(p, color = Color(0xFF09090B), style = strokeStyle)
                }
              }
            }
          }

          Spacer(modifier = Modifier.height(16.dp))

          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
          ) {
            OutlinedButton(
              onClick = {
                strokes.clear()
                if (isCustomerSig) custCurrentStroke = emptyList() else techCurrentStroke = emptyList()
              },
              modifier = Modifier.weight(1f).height(52.dp),
              shape = RoundedCornerShape(999.dp),
            ) {
              Text("Limpiar")
            }
            Button(
              onClick = {
                if (strokes.isEmpty()) {
                  errorMsg = "Dibuja la firma antes de guardar."
                  activeSignatureRole = null
                  return@Button
                }
                val size = if (isCustomerSig) custPadSize else techPadSize
                val dataUrl = renderSignatureDataUrl(strokes.toList(), size)
                activeSignatureRole = null
                if (isCustomerSig) saveChanges(customerSigOverride = dataUrl)
                else saveChanges(technicianSigOverride = dataUrl)
              },
              enabled = !isSaving,
              modifier = Modifier.weight(1f).height(52.dp),
              shape = RoundedCornerShape(999.dp),
            ) {
              Text("Guardar firma", fontWeight = FontWeight.SemiBold)
            }
          }
        }
      }
    }
  }

  // Full-screen in-app WebView dialog for viewing the real contract/acta
  if (contractWebUrl != null) {
    Dialog(
      onDismissRequest = { contractWebUrl = null },
      properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
      Surface(
        modifier = Modifier.fillMaxSize().safeDrawingPadding(),
        color = MaterialTheme.colorScheme.background,
      ) {
        Column(modifier = Modifier.fillMaxSize()) {
          Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
              CircularIconActionButton(
                icon = Icons.Rounded.Close,
                contentDescription = "Cerrar",
                onClick = { contractWebUrl = null },
              )
              Spacer(modifier = Modifier.width(12.dp))
              Column {
                Text(
                  text = "Contrato / Acta ${detail?.code ?: ""}",
                  style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                )
                Text(
                  text = contractWebUrl!!,
                  style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                  color = MaterialTheme.colorScheme.onSurfaceVariant,
                  maxLines = 1,
                )
              }
            }
            CircularIconActionButton(
              icon = Icons.AutoMirrored.Rounded.OpenInNew,
              contentDescription = "Abrir en navegador",
              onClick = {
                runCatching {
                  context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(contractWebUrl)))
                }
              },
            )
          }
          AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
              WebView(ctx).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                webViewClient = WebViewClient()
                loadUrl(contractWebUrl!!)
              }
            },
            update = { view ->
              if (view.url != contractWebUrl) {
                view.loadUrl(contractWebUrl!!)
              }
            },
          )
        }
      }
    }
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
        Row(verticalAlignment = Alignment.CenterVertically) {
          CircularIconActionButton(
            icon = Icons.AutoMirrored.Rounded.ArrowBack,
            contentDescription = "Volver",
            onClick = onBack,
          )
          Spacer(modifier = Modifier.width(12.dp))
          Column {
            Text(
              text = detail?.code ?: "Detalle del acta",
              style =
                MaterialTheme.typography.titleMedium.copy(
                  fontFamily = FontFamily.Monospace,
                  fontWeight = FontWeight.Bold,
                ),
            )
            Text(
              text = if (canEdit) "Lectura y edición completa" else "Solo lectura",
              style = MaterialTheme.typography.labelSmall,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
          }
        }
        detail?.let { d ->
          val (bg, fg) =
            when (d.status.uppercase()) {
              "INSTALLED", "COMPLETED" ->
                MaterialTheme.colorScheme.secondaryContainer to
                  MaterialTheme.colorScheme.onSecondaryContainer
              "CANCELLED" ->
                MaterialTheme.colorScheme.errorContainer to
                  MaterialTheme.colorScheme.onErrorContainer
              else ->
                MaterialTheme.colorScheme.surfaceContainerHigh to
                  MaterialTheme.colorScheme.onSurface
            }
          StatusPill(
            label = StatusLabels.installation(d.status),
            containerColor = bg,
            contentColor = fg,
          )
        }
      }
    },
  ) { innerPadding ->
    if (isLoading) {
      Box(
        modifier = Modifier.fillMaxSize().padding(innerPadding),
        contentAlignment = Alignment.Center,
      ) {
        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
      }
      return@Scaffold
    }

    val d = detail
    if (d == null) {
      Box(
        modifier = Modifier.fillMaxSize().padding(innerPadding).padding(24.dp),
        contentAlignment = Alignment.Center,
      ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
          Text(errorMsg ?: "No se pudo cargar el acta.")
          Spacer(modifier = Modifier.height(12.dp))
          Button(onClick = { loadDetail() }, shape = RoundedCornerShape(999.dp)) {
            Text("Reintentar")
          }
        }
      }
      return@Scaffold
    }

    Column(
      modifier = Modifier.fillMaxSize().padding(innerPadding).padding(horizontal = 20.dp),
    ) {
      Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
      ) {
        availableTabs.forEach { tab ->
          FilterChip(
            selected = activeTab == tab,
            onClick = {
              activeTab = tab
              feedbackMsg = null
              errorMsg = null
            },
            label = { Text(tab.label) },
            leadingIcon = {
              val icon =
                when (tab) {
                  DetailTab.DETAILS -> Icons.Rounded.CheckCircle
                  DetailTab.EDIT -> Icons.Rounded.Edit
                  DetailTab.CONTRACT -> Icons.Rounded.Draw
                }
              Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp))
            },
            shape = RoundedCornerShape(999.dp),
            colors =
              FilterChipDefaults.filterChipColors(
                selectedContainerColor = MaterialTheme.colorScheme.primary,
                selectedLabelColor = MaterialTheme.colorScheme.onPrimary,
                selectedLeadingIconColor = MaterialTheme.colorScheme.onPrimary,
              ),
          )
        }
      }

      if (feedbackMsg != null) {
        Spacer(modifier = Modifier.height(8.dp))
        Surface(
          modifier = Modifier.fillMaxWidth(),
          shape = RoundedCornerShape(14.dp),
          color = MaterialTheme.colorScheme.secondaryContainer,
        ) {
          Text(
            text = feedbackMsg!!,
            modifier = Modifier.padding(12.dp),
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
            color = MaterialTheme.colorScheme.onSecondaryContainer,
          )
        }
      }

      if (errorMsg != null) {
        Spacer(modifier = Modifier.height(8.dp))
        Surface(
          modifier = Modifier.fillMaxWidth(),
          shape = RoundedCornerShape(14.dp),
          color = MaterialTheme.colorScheme.errorContainer,
        ) {
          Text(
            text = errorMsg!!,
            modifier = Modifier.padding(12.dp),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onErrorContainer,
          )
        }
      }

      Spacer(modifier = Modifier.height(10.dp))

      if (false) {
        Column(modifier = Modifier.fillMaxSize().padding(bottom = 12.dp)) {
          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
          ) {
            Column(modifier = Modifier.weight(1f)) {
              Text(
                text = d.customerName,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
              )
              Text(
                text = d.customerPhone.ifBlank { "Sin número registrado" },
                style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                color = MaterialTheme.colorScheme.primary,
              )
            }
            CircularIconActionButton(
              icon = Icons.Rounded.Refresh,
              contentDescription = "Actualizar chat",
              onClick = { loadChatForInstallation(d) },
            )
          }

          Spacer(modifier = Modifier.height(8.dp))

          val shareLink =
            if (d.shareToken.isNotBlank()) publicActaUrl(d.shareToken)
            else "https://$domain/admin/consulta/actas"
          val quickReplies =
            listOf(
              "En camino" to "Hola ${d.customerName.substringBefore(" ")}, estoy en camino a tu domicilio para la instalación (${d.code}).",
              "Enviar enlace de acta" to "Hola ${d.customerName.substringBefore(" ")}, aquí puedes revisar y firmar tu acta/contrato: $shareLink",
              "Instalación lista" to "Tu instalación ${d.code} ha sido completada con éxito. ¡Gracias por confiar en nosotros!",
            )
          Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
          ) {
            quickReplies.forEach { (chipLabel, template) ->
              Surface(
                modifier = Modifier.clickable { waMessage = template },
                shape = RoundedCornerShape(999.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
              ) {
                Text(
                  text = chipLabel,
                  modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                  style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                )
              }
            }
          }

          Spacer(modifier = Modifier.height(8.dp))

          Surface(
            modifier = Modifier.fillMaxWidth().weight(1f),
            shape = RoundedCornerShape(22.dp),
            color = MaterialTheme.colorScheme.surfaceContainerLow,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
          ) {
            if (chatLoading) {
              Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(
                  modifier = Modifier.size(26.dp),
                  strokeWidth = 2.5.dp,
                  color = MaterialTheme.colorScheme.primary,
                )
              }
            } else if (chatMessages.isEmpty()) {
              Box(
                modifier = Modifier.fillMaxSize().padding(20.dp),
                contentAlignment = Alignment.Center,
              ) {
                Text(
                  text = "No hay mensajes previos en el CRM. Escribe un mensaje para iniciar el chat por WhatsApp.",
                  style = MaterialTheme.typography.bodySmall,
                  color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
              }
            } else {
              LazyColumn(
                state = chatListState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
              ) {
                items(chatMessages, key = { it.id }) { msg ->
                  val isOutgoing =
                    msg.senderType.equals("AGENT", true) ||
                      msg.senderType.equals("BOT", true) ||
                      msg.senderType.equals("SYSTEM", true)
                  Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = if (isOutgoing) Arrangement.End else Arrangement.Start,
                  ) {
                    Surface(
                      modifier = Modifier.widthIn(max = 270.dp),
                      shape =
                        RoundedCornerShape(
                          topStart = 18.dp,
                          topEnd = 18.dp,
                          bottomStart = if (isOutgoing) 18.dp else 4.dp,
                          bottomEnd = if (isOutgoing) 4.dp else 18.dp,
                        ),
                      color =
                        if (isOutgoing) MaterialTheme.colorScheme.primary
                        else MaterialTheme.colorScheme.surfaceContainerHigh,
                    ) {
                      Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                        Text(
                          text = msg.senderName,
                          style =
                            MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                          color =
                            if (isOutgoing) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.78f)
                            else MaterialTheme.colorScheme.primary,
                        )
                        if (msg.messageType != "TEXT" && msg.mediaUrl.isNotBlank()) {
                          Spacer(modifier = Modifier.height(6.dp))
                          val resolvedMediaUrl =
                            if (msg.mediaUrl.startsWith("http", ignoreCase = true)) msg.mediaUrl
                            else "https://$domain${if (msg.mediaUrl.startsWith("/")) "" else "/"}${msg.mediaUrl}"
                          val mediaIcon =
                            when (msg.messageType.uppercase()) {
                              "IMAGE" -> Icons.Rounded.Image
                              "VIDEO" -> Icons.Rounded.Videocam
                              "AUDIO" -> Icons.Rounded.GraphicEq
                              "STICKER" -> Icons.Rounded.EmojiEmotions
                              else -> Icons.Rounded.Description
                            }
                          val mediaLabel =
                            when (msg.messageType.uppercase()) {
                              "IMAGE" -> msg.mediaName.ifBlank { "Foto" }
                              "VIDEO" -> msg.mediaName.ifBlank { "Video" }
                              "AUDIO" -> msg.mediaName.ifBlank { "Audio" }
                              "STICKER" -> "Sticker"
                              else -> msg.mediaName.ifBlank { "Documento" }
                            }
                          Surface(
                            onClick = {
                              runCatching {
                                context.startActivity(
                                  Intent(Intent.ACTION_VIEW, Uri.parse(resolvedMediaUrl)),
                                )
                              }
                            },
                            shape = RoundedCornerShape(12.dp),
                            color =
                              if (isOutgoing) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.16f)
                              else MaterialTheme.colorScheme.surfaceContainerLowest,
                          ) {
                            Row(
                              modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                              verticalAlignment = Alignment.CenterVertically,
                            ) {
                              Icon(
                                mediaIcon,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp),
                                tint =
                                  if (isOutgoing) MaterialTheme.colorScheme.onPrimary
                                  else MaterialTheme.colorScheme.primary,
                              )
                              Spacer(modifier = Modifier.width(8.dp))
                              Text(
                                text = mediaLabel,
                                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                color =
                                  if (isOutgoing) MaterialTheme.colorScheme.onPrimary
                                  else MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                              )
                            }
                          }
                        }
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                          text = msg.body,
                          style = MaterialTheme.typography.bodySmall,
                          color =
                            if (isOutgoing) MaterialTheme.colorScheme.onPrimary
                            else MaterialTheme.colorScheme.onSurface,
                        )
                        Spacer(modifier = Modifier.height(3.dp))
                        Text(
                          text = formatMessageTime(msg.createdAt),
                          style =
                            MaterialTheme.typography.labelSmall.copy(
                              fontFamily = FontFamily.Monospace,
                            ),
                          color =
                            if (isOutgoing) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.7f)
                            else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                      }
                    }
                  }
                }
              }
            }
          }

          Spacer(modifier = Modifier.height(8.dp))

          if (showAttachMenu) {
            Row(
              modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(bottom = 8.dp),
              horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
              val attachItems =
                listOf(
                  Triple("IMAGE", "Foto", Icons.Rounded.Image to arrayOf("image/*")),
                  Triple("VIDEO", "Video", Icons.Rounded.Videocam to arrayOf("video/*")),
                  Triple("AUDIO", "Audio", Icons.Rounded.GraphicEq to arrayOf("audio/*")),
                  Triple("DOCUMENT", "Documento", Icons.Rounded.Description to arrayOf("*/*")),
                  Triple("STICKER", "Sticker", Icons.Rounded.EmojiEmotions to arrayOf("image/webp", "image/png")),
                )
              attachItems.forEach { (type, label, pair) ->
                FilterChip(
                  selected = false,
                  onClick = {
                    pendingMediaType = type
                    mediaPickerLauncher.launch(pair.second)
                  },
                  label = { Text(label) },
                  leadingIcon = { Icon(pair.first, contentDescription = null, modifier = Modifier.size(16.dp)) },
                  shape = RoundedCornerShape(999.dp),
                )
              }
            }
          }

          Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
          ) {
            CircularIconActionButton(
              icon = if (showAttachMenu) Icons.Rounded.Close else Icons.Rounded.AttachFile,
              contentDescription = "Adjuntar",
              modifier = Modifier.size(46.dp),
              onClick = { showAttachMenu = !showAttachMenu },
            )
            OutlinedTextField(
              value = waMessage,
              onValueChange = { waMessage = it },
              modifier = Modifier.weight(1f).heightIn(min = 48.dp, max = 110.dp),
              placeholder = { Text("Escribe un mensaje...") },
              shape = RoundedCornerShape(24.dp),
              colors =
                OutlinedTextFieldDefaults.colors(
                  focusedBorderColor = MaterialTheme.colorScheme.primary,
                  unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                  focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLow,
                  unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLow,
                ),
            )
            CircularIconActionButton(
              icon = Icons.AutoMirrored.Rounded.Send,
              contentDescription = "Enviar",
              filled = true,
              modifier = Modifier.size(48.dp),
              onClick = { if (!waSending) sendChatMessage(waMessage) },
            )
          }
        }
      } else {
        LazyColumn(
          modifier = Modifier.fillMaxSize(),
          contentPadding = PaddingValues(bottom = 32.dp),
          verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
          when (activeTab) {
            DetailTab.DETAILS -> {
              item {
                DetailSectionCard("Datos del cliente y ubicación") {
                  DetailRow("Nombre", d.customerName)
                  if (d.customerDocumentNumber.isNotBlank()) {
                    DetailRow(
                      d.customerDocumentType,
                      if (isClosedActa) PrivacyUtils.maskDocument(d.customerDocumentNumber)
                      else d.customerDocumentNumber,
                    )
                  }
                  if (d.customerPhone.isNotBlank()) {
                    DetailRow(
                      "Teléfono",
                      if (isClosedActa) PrivacyUtils.maskPhone(d.customerPhone)
                      else d.customerPhone,
                    )
                  }
                  if (d.customerEmail.isNotBlank()) {
                    DetailRow(
                      "Correo",
                      if (isClosedActa) PrivacyUtils.maskEmail(d.customerEmail)
                      else d.customerEmail,
                    )
                  }
                  if (d.address.isNotBlank()) {
                    DetailRow(
                      "Dirección",
                      if (isClosedActa) PrivacyUtils.maskAddress(d.address)
                      else d.address,
                    )
                  }
                  if (d.city.isNotBlank()) DetailRow("Ciudad", d.city)
                  if (!isClosedActa && d.zone.isNotBlank()) DetailRow("Zona / Sector", d.zone)
                  if (!isClosedActa && d.coordinates.isNotBlank()) DetailRow("Coordenadas GPS", d.coordinates)
                  if (isClosedActa) {
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                      text = "Acta finalizada y firmada: datos sensibles y chat protegidos.",
                      style = MaterialTheme.typography.labelSmall,
                      color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                  }
                }
              }
              item {
                DetailSectionCard("Servicio, red y equipo") {
                  DetailRow("Plan", d.serviceName)
                  if (d.downloadMbps > 0 || d.uploadMbps > 0) {
                    DetailRow("Velocidad", "${d.downloadMbps} Mbps / ${d.uploadMbps} Mbps")
                  }
                  if (d.priceCents > 0) {
                    DetailRow("Tarifa mensual", formatCurrency(d.priceCents, d.currency))
                  }
                  DetailRow("Técnico", d.technicianName)
                  DetailRow("Fecha", d.installedAt)
                  if (d.routerModel.isNotBlank()) DetailRow("Router / ONT", d.routerModel)
                  if (d.routerSerial.isNotBlank()) DetailRow("Serie", d.routerSerial)
                  if (d.opticalPowerDbm.isNotBlank()) DetailRow("Potencia óptica", "${d.opticalPowerDbm} dBm")
                  if (d.vlanOrPppoe.isNotBlank()) DetailRow("VLAN / PPPoE", d.vlanOrPppoe)
                }
              }
              if (d.materials.isNotEmpty()) {
                item {
                  DetailSectionCard("Equipos y materiales (${d.materials.size})") {
                    d.materials.forEach { m ->
                      val tag = if (m.kind == "equipment") "Equipo" else "Material"
                      val extra =
                        listOf(m.brand, m.serial, m.mac)
                          .filter { it.isNotBlank() }
                          .joinToString(" · ")
                      DetailRow(
                        "$tag: ${m.name}",
                        "${m.quantity} ${m.unit}" + if (extra.isNotBlank()) " ($extra)" else "",
                      )
                    }
                  }
                }
              }
              item {
                DetailSectionCard("Checklist y firmas") {
                  DetailRow("Señal óptica", if (d.checklist.signalTested) "Verificada" else "Pendiente")
                  DetailRow("Prueba velocidad", if (d.checklist.speedTested) "Realizada" else "Pendiente")
                  DetailRow("Wi-Fi configurado", if (d.checklist.wifiConfigured) "Listo" else "Pendiente")
                  DetailRow("Cables etiquetados", if (d.checklist.cablesLabeled) "Listo" else "Pendiente")
                  DetailRow("Cliente capacitado", if (d.checklist.customerTrained) "Sí" else "Pendiente")
                  DetailRow("Firma cliente", if (d.customerSignature.isNotBlank()) "Firmada" else "Sin firma")
                  DetailRow("Firma técnico", if (d.technicianSignature.isNotBlank()) "Firmada" else "Sin firma")
                }
              }
              if (d.observations.isNotBlank()) {
                item {
                  DetailSectionCard("Observaciones") {
                    Text(text = d.observations, style = MaterialTheme.typography.bodyMedium)
                  }
                }
              }
              if (canEdit) {
                item {
                  Button(
                    onClick = { activeTab = DetailTab.EDIT },
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    shape = RoundedCornerShape(999.dp),
                  ) {
                    Icon(Icons.Rounded.Edit, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Editar acta", fontWeight = FontWeight.SemiBold)
                  }
                }
              }
            }

            DetailTab.EDIT -> {
              item {
                DetailSectionCard("1. Identificación y estado") {
                  OutlinedTextField(
                    value = editCode,
                    onValueChange = { editCode = it },
                    label = { Text("Código de acta") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                  Spacer(modifier = Modifier.height(10.dp))
                  Text(
                    text = "Estado del acta",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                  )
                  Spacer(modifier = Modifier.height(6.dp))
                  Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                  ) {
                    ALL_STATUS_OPTIONS.forEach { (code, label) ->
                      FilterChip(
                        selected = editStatus == code,
                        onClick = { editStatus = code },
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
                  OutlinedTextField(
                    value = editInstalledAt,
                    onValueChange = { editInstalledAt = it },
                    label = { Text("Fecha instalación (AAAA-MM-DD)") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                  Spacer(modifier = Modifier.height(10.dp))
                  OutlinedTextField(
                    value = editTechName,
                    onValueChange = { editTechName = it },
                    label = { Text("Nombre del técnico") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                }
              }

              item {
                DetailSectionCard("2. Ubicación de instalación") {
                  OutlinedTextField(
                    value = editAddress,
                    onValueChange = { editAddress = it },
                    label = { Text("Dirección") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                  Spacer(modifier = Modifier.height(10.dp))
                  Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                  ) {
                    OutlinedTextField(
                      value = editCity,
                      onValueChange = { editCity = it },
                      label = { Text("Ciudad") },
                      modifier = Modifier.weight(1f),
                      shape = RoundedCornerShape(14.dp),
                      singleLine = true,
                    )
                    OutlinedTextField(
                      value = editZone,
                      onValueChange = { editZone = it },
                      label = { Text("Zona / Sector") },
                      modifier = Modifier.weight(1f),
                      shape = RoundedCornerShape(14.dp),
                      singleLine = true,
                    )
                  }
                  Spacer(modifier = Modifier.height(10.dp))
                  OutlinedTextField(
                    value = editCoordinates,
                    onValueChange = { editCoordinates = it },
                    label = { Text("Coordenadas GPS (lat, lng)") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                }
              }

              item {
                DetailSectionCard("3. Red y equipamiento principal") {
                  OutlinedTextField(
                    value = editRouterModel,
                    onValueChange = { editRouterModel = it },
                    label = { Text("Modelo de router / ONT") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                  Spacer(modifier = Modifier.height(10.dp))
                  OutlinedTextField(
                    value = editRouterSerial,
                    onValueChange = { editRouterSerial = it },
                    label = { Text("Número de serie") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                  Spacer(modifier = Modifier.height(10.dp))
                  Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                  ) {
                    OutlinedTextField(
                      value = editOpticalPower,
                      onValueChange = { editOpticalPower = it },
                      label = { Text("Potencia (dBm)") },
                      modifier = Modifier.weight(1f),
                      shape = RoundedCornerShape(14.dp),
                      singleLine = true,
                    )
                    OutlinedTextField(
                      value = editVlan,
                      onValueChange = { editVlan = it },
                      label = { Text("VLAN / PPPoE") },
                      modifier = Modifier.weight(1f),
                      shape = RoundedCornerShape(14.dp),
                      singleLine = true,
                    )
                  }
                }
              }

              item {
                DetailSectionCard("4. Equipos instalados") {
                  val equips = editMaterials.withIndex().filter { it.value.kind == "equipment" }
                  equips.forEach { (idx, m) ->
                    Row(
                      modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                      verticalAlignment = Alignment.CenterVertically,
                      horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                      Column(modifier = Modifier.weight(1f)) {
                        Text(m.name, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold))
                        val info = listOf(m.brand, m.serial, m.mac).filter { it.isNotBlank() }.joinToString(" · ")
                        if (info.isNotBlank()) {
                          Text(info, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                      }
                      IconButton(onClick = { editMaterials = editMaterials.filterIndexed { i, _ -> i != idx } }) {
                        Icon(Icons.Rounded.Delete, contentDescription = "Quitar", tint = MaterialTheme.colorScheme.error)
                      }
                    }
                  }
                  Spacer(modifier = Modifier.height(6.dp))
                  Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                      value = newEquipName,
                      onValueChange = { newEquipName = it },
                      label = { Text("Equipo") },
                      modifier = Modifier.weight(1f),
                      shape = RoundedCornerShape(14.dp),
                      singleLine = true,
                    )
                    OutlinedTextField(
                      value = newEquipBrand,
                      onValueChange = { newEquipBrand = it },
                      label = { Text("Marca") },
                      modifier = Modifier.weight(1f),
                      shape = RoundedCornerShape(14.dp),
                      singleLine = true,
                    )
                  }
                  Spacer(modifier = Modifier.height(6.dp))
                  Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                      value = newEquipSerial,
                      onValueChange = { newEquipSerial = it },
                      label = { Text("Serie") },
                      modifier = Modifier.weight(1f),
                      shape = RoundedCornerShape(14.dp),
                      singleLine = true,
                    )
                    OutlinedTextField(
                      value = newEquipMac,
                      onValueChange = { newEquipMac = it },
                      label = { Text("MAC") },
                      modifier = Modifier.weight(1f),
                      shape = RoundedCornerShape(14.dp),
                      singleLine = true,
                    )
                  }
                  Spacer(modifier = Modifier.height(8.dp))
                  OutlinedButton(
                    onClick = {
                      scannedCodeInput = ""
                      showCodeAssignDialog = true
                    },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(999.dp),
                  ) {
                    Icon(Icons.Rounded.QrCodeScanner, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Escanear / asignar código a campo")
                  }
                  Spacer(modifier = Modifier.height(8.dp))
                  OutlinedButton(
                    onClick = {
                      if (newEquipName.isNotBlank()) {
                        editMaterials =
                          editMaterials +
                            InstallationMaterial(
                              kind = "equipment",
                              name = newEquipName.trim(),
                              brand = newEquipBrand.trim(),
                              serial = newEquipSerial.trim(),
                              mac = newEquipMac.trim(),
                              quantity = 1.0,
                              unit = "und",
                            )
                        newEquipName = ""
                        newEquipBrand = ""
                        newEquipSerial = ""
                        newEquipMac = ""
                      }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(999.dp),
                  ) {
                    Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Agregar equipo")
                  }
                }
              }

              item {
                DetailSectionCard("5. Materiales utilizados") {
                  val mats = editMaterials.withIndex().filter { it.value.kind != "equipment" }
                  mats.forEach { (idx, m) ->
                    Row(
                      modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                      verticalAlignment = Alignment.CenterVertically,
                      horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                      Column(modifier = Modifier.weight(1f)) {
                        Text(m.name, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold))
                        Text(
                          "${m.quantity} ${m.unit}" + if (m.serial.isNotBlank()) " · ${m.serial}" else "",
                          style = MaterialTheme.typography.labelSmall,
                          color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                      }
                      IconButton(onClick = { editMaterials = editMaterials.filterIndexed { i, _ -> i != idx } }) {
                        Icon(Icons.Rounded.Delete, contentDescription = "Quitar", tint = MaterialTheme.colorScheme.error)
                      }
                    }
                  }
                  Spacer(modifier = Modifier.height(6.dp))
                  Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                      value = newMatName,
                      onValueChange = { newMatName = it },
                      label = { Text("Material") },
                      modifier = Modifier.weight(2f),
                      shape = RoundedCornerShape(14.dp),
                      singleLine = true,
                    )
                    OutlinedTextField(
                      value = newMatQty,
                      onValueChange = { newMatQty = it },
                      label = { Text("Cant.") },
                      modifier = Modifier.weight(1f),
                      shape = RoundedCornerShape(14.dp),
                      singleLine = true,
                    )
                  }
                  Spacer(modifier = Modifier.height(6.dp))
                  Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                  ) {
                    QUICK_UNITS.forEach { unit ->
                      FilterChip(
                        selected = newMatUnit == unit,
                        onClick = { newMatUnit = unit },
                        label = { Text(unit) },
                        shape = RoundedCornerShape(999.dp),
                      )
                    }
                  }
                  Spacer(modifier = Modifier.height(6.dp))
                  OutlinedTextField(
                    value = newMatSerial,
                    onValueChange = { newMatSerial = it },
                    label = { Text("Serie / lote (opcional)") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                  Spacer(modifier = Modifier.height(8.dp))
                  OutlinedButton(
                    onClick = {
                      if (newMatName.isNotBlank()) {
                        val qty = newMatQty.replace(",", ".").toDoubleOrNull() ?: 1.0
                        editMaterials =
                          editMaterials +
                            InstallationMaterial(
                              kind = "material",
                              name = newMatName.trim(),
                              quantity = qty.coerceAtLeast(0.01),
                              unit = newMatUnit,
                              serial = newMatSerial.trim(),
                            )
                        newMatName = ""
                        newMatQty = "1"
                        newMatSerial = ""
                      }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(999.dp),
                  ) {
                    Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Agregar material")
                  }
                }
              }

              item {
                DetailSectionCard("6. Checklist de instalación") {
                  ChecklistSwitchRow("Potencia y señal óptica verificadas", editChecklist.signalTested) {
                    editChecklist = editChecklist.copy(signalTested = it)
                  }
                  ChecklistSwitchRow("Prueba de velocidad realizada", editChecklist.speedTested) {
                    editChecklist = editChecklist.copy(speedTested = it)
                  }
                  ChecklistSwitchRow("Red Wi-Fi configurada y entregada", editChecklist.wifiConfigured) {
                    editChecklist = editChecklist.copy(wifiConfigured = it)
                  }
                  ChecklistSwitchRow("Cableado ordenado y etiquetado", editChecklist.cablesLabeled) {
                    editChecklist = editChecklist.copy(cablesLabeled = it)
                  }
                  ChecklistSwitchRow("Cliente orientado sobre el servicio", editChecklist.customerTrained) {
                    editChecklist = editChecklist.copy(customerTrained = it)
                  }
                }
              }

              item {
                DetailSectionCard("7. Firmas y conformidad") {
                  OutlinedTextField(
                    value = editSignedByName,
                    onValueChange = { editSignedByName = it },
                    label = { Text("Nombre de quien firma") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                  Spacer(modifier = Modifier.height(10.dp))
                  OutlinedTextField(
                    value = editSignedByDoc,
                    onValueChange = { editSignedByDoc = it },
                    label = { Text("Documento de identidad (DNI / RUC)") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                  Spacer(modifier = Modifier.height(10.dp))
                  Text(
                    text =
                      "Firma del cliente: " +
                        if (d.customerSignature.isNotBlank()) "Ya registrada" else "Pendiente",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                  )
                  Spacer(modifier = Modifier.height(4.dp))
                  Text(
                    text =
                      "Firma del técnico: " +
                        if (d.technicianSignature.isNotBlank()) "Ya registrada" else "Pendiente",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                  )
                  Spacer(modifier = Modifier.height(8.dp))
                  OutlinedButton(
                    onClick = { activeTab = DetailTab.CONTRACT },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(999.dp),
                  ) {
                    Icon(Icons.Rounded.Draw, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Ir a firmas y contrato")
                  }
                }
              }

              item {
                DetailSectionCard("8. Fotos de evidencia (${editEvidencePhotos.size}/20)") {
                  Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                  ) {
                    OutlinedButton(
                      onClick = {
                        val hasCam =
                          ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                            PackageManager.PERMISSION_GRANTED
                        if (hasCam) evidenceCameraLauncher.launch(null)
                        else evidenceCamPermLauncher.launch(Manifest.permission.CAMERA)
                      },
                      modifier = Modifier.weight(1f),
                      shape = RoundedCornerShape(999.dp),
                    ) {
                      Icon(Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(18.dp))
                      Spacer(modifier = Modifier.width(6.dp))
                      Text("Cámara")
                    }
                    OutlinedButton(
                      onClick = { evidenceGalleryLauncher.launch("image/*") },
                      modifier = Modifier.weight(1f),
                      shape = RoundedCornerShape(999.dp),
                    ) {
                      Icon(Icons.Rounded.Image, contentDescription = null, modifier = Modifier.size(18.dp))
                      Spacer(modifier = Modifier.width(6.dp))
                      Text("Galería")
                    }
                  }
                  if (editEvidencePhotos.isNotEmpty()) {
                    Spacer(modifier = Modifier.height(10.dp))
                    editEvidencePhotos.forEachIndexed { idx, photo ->
                      Row(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                      ) {
                        Text(
                          text = "Evidencia #${idx + 1}" + if (photo.startsWith("data:")) " (nueva)" else " (guardada)",
                          style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                        )
                        IconButton(
                          onClick = { editEvidencePhotos = editEvidencePhotos.filterIndexed { i, _ -> i != idx } },
                        ) {
                          Icon(Icons.Rounded.Delete, contentDescription = "Quitar", tint = MaterialTheme.colorScheme.error)
                        }
                      }
                    }
                  }
                }
              }

              item {
                DetailSectionCard("9. Observaciones") {
                  OutlinedTextField(
                    value = editObservations,
                    onValueChange = { editObservations = it },
                    label = { Text("Notas u observaciones técnicas") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    minLines = 3,
                  )
                }
              }

              item {
                Button(
                  onClick = { saveChanges() },
                  enabled = !isSaving,
                  modifier = Modifier.fillMaxWidth().height(54.dp),
                  shape = RoundedCornerShape(999.dp),
                ) {
                  if (isSaving) {
                    CircularProgressIndicator(
                      modifier = Modifier.size(18.dp),
                      strokeWidth = 2.dp,
                      color = MaterialTheme.colorScheme.onPrimary,
                    )
                  } else {
                    Icon(Icons.Rounded.Save, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Guardar acta completa", fontWeight = FontWeight.SemiBold)
                  }
                }
              }
            }

            DetailTab.CONTRACT -> {
              item {
                DetailSectionCard("Resumen completo del contrato · ${branding.tradeName}") {
                  DetailRow("Acta N°", d.code)
                  DetailRow("Fecha", d.installedAt)
                  DetailRow("Titular", d.customerName)
                  if (d.customerDocumentNumber.isNotBlank()) {
                    DetailRow(d.customerDocumentType, d.customerDocumentNumber)
                  }
                  if (d.customerPhone.isNotBlank()) DetailRow("Teléfono", d.customerPhone)
                  if (d.address.isNotBlank()) DetailRow("Domicilio", d.address)
                  if (d.city.isNotBlank() || d.zone.isNotBlank()) {
                    DetailRow("Ciudad / Zona", listOf(d.city, d.zone).filter { it.isNotBlank() }.joinToString(" · "))
                  }
                  if (d.coordinates.isNotBlank()) DetailRow("GPS", d.coordinates)
                  DetailRow("Plan contratado", d.serviceName)
                  if (d.downloadMbps > 0 || d.uploadMbps > 0) {
                    DetailRow("Velocidad", "${d.downloadMbps} / ${d.uploadMbps} Mbps")
                  }
                  if (d.priceCents > 0) {
                    DetailRow("Tarifa mensual", formatCurrency(d.priceCents, d.currency))
                  }
                  DetailRow("Técnico", d.technicianName)
                  if (d.routerModel.isNotBlank()) DetailRow("Equipo", d.routerModel)
                  if (d.routerSerial.isNotBlank()) DetailRow("Serie", d.routerSerial)
                  if (d.opticalPowerDbm.isNotBlank()) DetailRow("Potencia óptica", "${d.opticalPowerDbm} dBm")
                  if (d.vlanOrPppoe.isNotBlank()) DetailRow("VLAN / PPPoE", d.vlanOrPppoe)
                  Spacer(modifier = Modifier.height(10.dp))
                  Button(
                    onClick = {
                      resolveShareTokenAndDo { tok -> contractWebUrl = publicActaUrl(tok) }
                    },
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(999.dp),
                  ) {
                    Text("Abrir contrato", fontWeight = FontWeight.SemiBold)
                  }
                }
              }

              item {
                DetailSectionCard("Datos de quien firma") {
                  OutlinedTextField(
                    value = editSignedByName,
                    onValueChange = { editSignedByName = it },
                    label = { Text("Nombre completo") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                  Spacer(modifier = Modifier.height(8.dp))
                  OutlinedTextField(
                    value = editSignedByDoc,
                    onValueChange = { editSignedByDoc = it },
                    label = { Text("DNI / Documento") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                  )
                }
              }

              item {
                DetailSectionCard("Firma del cliente") {
                  if (d.customerSignature.isNotBlank()) {
                    StatusPill(
                      label = "Cliente ya firmó",
                      containerColor = MaterialTheme.colorScheme.secondaryContainer,
                      contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                  }
                  if (canEdit) {
                    Button(
                      onClick = { activeSignatureRole = "customer" },
                      modifier = Modifier.fillMaxWidth().height(50.dp),
                      shape = RoundedCornerShape(999.dp),
                    ) {
                      Icon(Icons.Rounded.Draw, contentDescription = null, modifier = Modifier.size(18.dp))
                      Spacer(modifier = Modifier.width(8.dp))
                      Text(
                        if (d.customerSignature.isNotBlank()) "Volver a firmar (cliente)"
                        else "Firmar (cliente)",
                        fontWeight = FontWeight.SemiBold,
                      )
                    }
                  }
                }
              }

              item {
                DetailSectionCard("Firma del técnico") {
                  if (d.technicianSignature.isNotBlank()) {
                    StatusPill(
                      label = "Técnico ya firmó",
                      containerColor = MaterialTheme.colorScheme.secondaryContainer,
                      contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                  }
                  if (canEdit) {
                    Button(
                      onClick = { activeSignatureRole = "technician" },
                      modifier = Modifier.fillMaxWidth().height(50.dp),
                      shape = RoundedCornerShape(999.dp),
                      colors =
                        ButtonDefaults.buttonColors(
                          containerColor = MaterialTheme.colorScheme.primary,
                          contentColor = MaterialTheme.colorScheme.onPrimary,
                        ),
                    ) {
                      Icon(Icons.Rounded.Draw, contentDescription = null, modifier = Modifier.size(18.dp))
                      Spacer(modifier = Modifier.width(8.dp))
                      Text(
                        if (d.technicianSignature.isNotBlank()) "Volver a firmar (técnico)"
                        else "Firmar (técnico)",
                        fontWeight = FontWeight.SemiBold,
                      )
                    }
                  }
                }
              }
            }

            else -> Unit
          }
        }
      }
    }
  }
}

@Composable
private fun SignatureCanvasBox(
  strokes: List<List<Offset>>,
  currentStroke: List<Offset>,
  onCurrentStrokeChange: (List<Offset>) -> Unit,
  onCommitStroke: () -> Unit,
  onSizeChange: (IntSize) -> Unit,
) {
  Box(
    modifier =
      Modifier.fillMaxWidth()
        .height(160.dp)
        .clip(RoundedCornerShape(18.dp))
        .background(Color.White)
        .onSizeChanged(onSizeChange)
        .pointerInput(Unit) {
          detectDragGestures(
            onDragStart = { offset -> onCurrentStrokeChange(listOf(offset)) },
            onDrag = { change, _ ->
              change.consume()
              onCurrentStrokeChange(currentStroke + change.position)
            },
            onDragEnd = onCommitStroke,
          )
        },
  ) {
    Canvas(modifier = Modifier.fillMaxSize()) {
      val strokeStyle = Stroke(width = 6f, cap = StrokeCap.Round, join = StrokeJoin.Round)
      strokes.forEach { pts ->
        val p = Path()
        pts.forEachIndexed { idx, offset ->
          if (idx == 0) p.moveTo(offset.x, offset.y) else p.lineTo(offset.x, offset.y)
        }
        drawPath(p, color = Color(0xFF09090B), style = strokeStyle)
      }
      if (currentStroke.isNotEmpty()) {
        val p = Path()
        currentStroke.forEachIndexed { idx, offset ->
          if (idx == 0) p.moveTo(offset.x, offset.y) else p.lineTo(offset.x, offset.y)
        }
        drawPath(p, color = Color(0xFF09090B), style = strokeStyle)
      }
    }
  }
}

@Composable
private fun DetailSectionCard(
  title: String,
  content: @Composable () -> Unit,
) {
  Surface(
    modifier = Modifier.fillMaxWidth(),
    shape = RoundedCornerShape(24.dp),
    color = MaterialTheme.colorScheme.surfaceContainerLow,
    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
  ) {
    Column(modifier = Modifier.padding(18.dp)) {
      Text(
        text = title,
        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
        color = MaterialTheme.colorScheme.onSurface,
      )
      Spacer(modifier = Modifier.height(12.dp))
      content()
    }
  }
}

@Composable
private fun DetailRow(label: String, value: String) {
  Row(
    modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp),
    horizontalArrangement = Arrangement.SpaceBetween,
  ) {
    Text(
      text = label,
      style = MaterialTheme.typography.bodySmall,
      color = MaterialTheme.colorScheme.onSurfaceVariant,
      modifier = Modifier.padding(end = 12.dp),
    )
    Text(
      text = value,
      style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
      color = MaterialTheme.colorScheme.onSurface,
    )
  }
}

@Composable
private fun ChecklistSwitchRow(
  label: String,
  checked: Boolean,
  onCheckedChange: (Boolean) -> Unit,
) {
  Row(
    modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
    horizontalArrangement = Arrangement.SpaceBetween,
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Text(text = label, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
    Switch(checked = checked, onCheckedChange = onCheckedChange)
  }
}

private fun renderSignatureDataUrl(strokes: List<List<Offset>>, size: IntSize): String {
  val allPoints = strokes.flatten()
  if (allPoints.isEmpty()) {
    val emptyBmp = Bitmap.createBitmap(480, 160, Bitmap.Config.ARGB_8888)
    emptyBmp.eraseColor(android.graphics.Color.WHITE)
    val out = ByteArrayOutputStream()
    emptyBmp.compress(Bitmap.CompressFormat.PNG, 95, out)
    return "data:image/png;base64,${Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)}"
  }

  // Tightly crop to the drawn signature bounding box so it renders LARGE & crisp in acta/contract
  val minX = allPoints.minOf { it.x }
  val maxX = allPoints.maxOf { it.x }
  val minY = allPoints.minOf { it.y }
  val maxY = allPoints.maxOf { it.y }
  val rawW = (maxX - minX).coerceAtLeast(10f)
  val rawH = (maxY - minY).coerceAtLeast(10f)

  val targetW = 640
  val targetH = 220
  val padX = 28f
  val padY = 20f
  val scale = minOf((targetW - padX * 2f) / rawW, (targetH - padY * 2f) / rawH)
  val drawW = rawW * scale
  val drawH = rawH * scale
  val offsetX = (targetW - drawW) / 2f
  val offsetY = (targetH - drawH) / 2f

  val bitmap = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
  val canvas = AndroidCanvas(bitmap)
  canvas.drawColor(android.graphics.Color.WHITE)
  val paint =
    Paint().apply {
      color = android.graphics.Color.parseColor("#09090B")
      strokeWidth = 7.5f
      isAntiAlias = true
      style = Paint.Style.STROKE
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
    }
  strokes.forEach { pts ->
    val path = android.graphics.Path()
    pts.forEachIndexed { idx, pt ->
      val x = offsetX + (pt.x - minX) * scale
      val y = offsetY + (pt.y - minY) * scale
      if (idx == 0) path.moveTo(x, y) else path.lineTo(x, y)
    }
    canvas.drawPath(path, paint)
  }
  val out = ByteArrayOutputStream()
  bitmap.compress(Bitmap.CompressFormat.PNG, 95, out)
  val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
  return "data:image/png;base64,$b64"
}
