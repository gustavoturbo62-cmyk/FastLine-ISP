package com.fastline.app.ui.screens

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import android.util.Base64
import android.widget.MediaController
import android.widget.VideoView
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.AttachFile
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.EmojiEmotions
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import com.fastline.app.data.ApiResult
import com.fastline.app.data.ChatMessage
import com.fastline.app.data.FastlineApiClient
import com.fastline.app.data.InstallationDetail
import com.fastline.app.ui.components.CircularIconActionButton
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private fun formatChatTime(iso: String): String {
  val tIdx = iso.indexOf('T')
  if (tIdx >= 0 && iso.length >= tIdx + 6) {
    return iso.substring(tIdx + 1, tIdx + 6)
  }
  return iso.take(10)
}

private fun formatSeconds(sec: Int): String {
  val m = sec / 60
  val s = sec % 60
  return String.format("%02d:%02d", m, s)
}

private fun isImageFile(msg: ChatMessage): Boolean {
  val type = msg.messageType.uppercase()
  if (type == "IMAGE" || type == "STICKER") return true
  val name = (msg.mediaName.ifBlank { msg.mediaUrl }).lowercase()
  return name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".jpeg") || name.endsWith(".webp")
}

private suspend fun fetchBitmapFromUrl(urlStr: String): Bitmap? =
  withContext(Dispatchers.IO) {
    var conn: HttpURLConnection? = null
    try {
      conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
        connectTimeout = 8000
        readTimeout = 10000
      }
      if (conn.responseCode in 200..299) {
        conn.inputStream.use { BitmapFactory.decodeStream(it) }
      } else null
    } catch (_: Exception) {
      null
    } finally {
      conn?.disconnect()
    }
  }

@Composable
fun ChatScreen(
  domain: String,
  token: String,
  installationId: String,
  onBack: () -> Unit,
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  val listState = rememberLazyListState()

  var detail by remember { mutableStateOf<InstallationDetail?>(null) }
  var conversationId by remember { mutableStateOf<String?>(null) }
  var messages by remember { mutableStateOf<List<ChatMessage>>(emptyList()) }
  var isLoading by remember { mutableStateOf(true) }
  var isSending by remember { mutableStateOf(false) }
  var messageText by remember { mutableStateOf("") }
  var showAttachMenu by remember { mutableStateOf(false) }
  var pendingMediaType by remember { mutableStateOf("DOCUMENT") }
  var errorMsg by remember { mutableStateOf<String?>(null) }

  // Full-screen inline viewers
  var previewImageUrl by remember { mutableStateOf<String?>(null) }
  var previewVideoUrl by remember { mutableStateOf<String?>(null) }

  // Inline audio playback state
  var playingAudioId by remember { mutableStateOf<String?>(null) }
  var mediaPlayer by remember { mutableStateOf<MediaPlayer?>(null) }

  // Modern audio recorder state
  var isRecording by remember { mutableStateOf(false) }
  var recordSeconds by remember { mutableIntStateOf(0) }
  var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
  var recordedFile by remember { mutableStateOf<File?>(null) }

  fun stopAudioPlayback() {
    runCatching {
      mediaPlayer?.stop()
      mediaPlayer?.release()
    }
    mediaPlayer = null
    playingAudioId = null
  }

  fun releaseRecorder(deleteFile: Boolean) {
    runCatching {
      recorder?.stop()
    }
    runCatching {
      recorder?.release()
    }
    recorder = null
    isRecording = false
    recordSeconds = 0
    if (deleteFile) {
      recordedFile?.delete()
      recordedFile = null
    }
  }

  DisposableEffect(Unit) {
    onDispose {
      stopAudioPlayback()
      releaseRecorder(deleteFile = true)
    }
  }

  LaunchedEffect(isRecording) {
    if (isRecording) {
      recordSeconds = 0
      while (isRecording) {
        delay(1000)
        recordSeconds += 1
      }
    }
  }

  BackHandler {
    when {
      previewImageUrl != null -> previewImageUrl = null
      previewVideoUrl != null -> previewVideoUrl = null
      isRecording -> releaseRecorder(deleteFile = true)
      showAttachMenu -> showAttachMenu = false
      else -> onBack()
    }
  }

  fun publicActaUrl(shareToken: String): String = "https://$domain/admin/actas/$shareToken"

  fun loadMessagesForDetail(d: InstallationDetail, showLoader: Boolean = false) {
    if (showLoader) isLoading = true
    scope.launch {
      val searchKey = d.customerPhone.filter { it.isDigit() }.takeLast(9).ifBlank { d.customerName }
      val convListRes = FastlineApiClient.fetchWhatsAppConversations(domain, token, searchKey)
      if (convListRes is ApiResult.Success) {
        val phoneDigits = d.customerPhone.filter { it.isDigit() }.takeLast(9)
        val matched =
          convListRes.data.firstOrNull { conv ->
            (d.customerId.isNotBlank() && conv.customerId == d.customerId) ||
              (phoneDigits.isNotBlank() &&
                conv.contactPhone.filter { it.isDigit() }.endsWith(phoneDigits))
          } ?: convListRes.data.firstOrNull()

        if (matched != null) {
          conversationId = matched.id
          when (val msgRes = FastlineApiClient.fetchConversationMessages(domain, token, matched.id)) {
            is ApiResult.Success -> messages = msgRes.data
            is ApiResult.Error -> errorMsg = msgRes.message
          }
        } else {
          conversationId = null
          messages = emptyList()
        }
      }
      if (showLoader) isLoading = false
    }
  }

  suspend fun ensureConversationId(d: InstallationDetail, fallbackText: String): String? {
    val existing = conversationId
    if (!existing.isNullOrBlank()) return existing
    return when (
      val res =
        FastlineApiClient.sendInstallationWhatsApp(
          domain = domain,
          token = token,
          id = d.id,
          message = fallbackText,
        )
    ) {
      is ApiResult.Success -> {
        conversationId = res.data.conversationId
        res.data.conversationId
      }
      is ApiResult.Error -> {
        errorMsg = res.message
        null
      }
    }
  }

  fun sendMediaBytes(
    bytes: ByteArray,
    fileName: String,
    mime: String,
    messageType: String,
    caption: String,
  ) {
    val d = detail ?: return
    if (bytes.size > 12 * 1024 * 1024) {
      errorMsg = "El archivo supera el límite de 12 MB."
      return
    }
    isSending = true
    errorMsg = null
    scope.launch {
      val cid = ensureConversationId(d, caption.ifBlank { fileName }) ?: run {
        isSending = false
        return@launch
      }
      val dataUrl = "data:$mime;base64,${Base64.encodeToString(bytes, Base64.NO_WRAP)}"
      when (
        val res =
          FastlineApiClient.sendConversationMessage(
            domain = domain,
            token = token,
            conversationId = cid,
            message = caption.ifBlank { fileName },
            messageType = messageType,
            mediaDataUrl = dataUrl,
            mediaName = fileName,
            mediaMime = mime,
            mediaSize = bytes.size.toLong(),
          )
      ) {
        is ApiResult.Success -> {
          messages = messages + res.data
          messageText = ""
          showAttachMenu = false
        }
        is ApiResult.Error -> errorMsg = res.message
      }
      isSending = false
    }
  }

  fun startAudioRecording() {
    val outputFile = File(context.cacheDir, "voice_${System.currentTimeMillis()}.m4a")
    try {
      val r =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) MediaRecorder(context)
        else @Suppress("DEPRECATION") MediaRecorder()
      r.apply {
        setAudioSource(MediaRecorder.AudioSource.MIC)
        setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
        setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
        setAudioEncodingBitRate(96000)
        setAudioSamplingRate(44100)
        setOutputFile(outputFile.absolutePath)
        prepare()
        start()
      }
      recorder = r
      recordedFile = outputFile
      isRecording = true
      errorMsg = null
    } catch (e: Exception) {
      errorMsg = "No se pudo iniciar la grabación de audio."
      releaseRecorder(deleteFile = true)
    }
  }

  fun sendRecordedAudio() {
    val file = recordedFile
    val durationSec = recordSeconds
    releaseRecorder(deleteFile = false)
    if (file != null && file.exists() && file.length() > 0) {
      val bytes = runCatching { file.readBytes() }.getOrNull()
      file.delete()
      recordedFile = null
      if (bytes != null) {
        sendMediaBytes(
          bytes = bytes,
          fileName = "audio_${durationSec}s.m4a",
          mime = "audio/mp4",
          messageType = "AUDIO",
          caption = "Nota de voz (${formatSeconds(durationSec)})",
        )
      }
    }
  }

  val audioPermLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
      if (granted) startAudioRecording()
      else errorMsg = "Permite el acceso al micrófono para grabar notas de voz."
    }

  val cameraCaptureLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.TakePicturePreview()) { bmp ->
      if (bmp != null) {
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 85, out)
        sendMediaBytes(
          bytes = out.toByteArray(),
          fileName = "foto_${System.currentTimeMillis()}.jpg",
          mime = "image/jpeg",
          messageType = "IMAGE",
          caption = messageText.trim().ifBlank { "Foto" },
        )
      }
    }

  val cameraPermLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
      if (granted) cameraCaptureLauncher.launch(null)
      else errorMsg = "Permite el acceso a la cámara para tomar fotos."
    }

  val mediaPickerLauncher =
    rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
      if (uri == null) return@rememberLauncherForActivityResult
      val resolver = context.contentResolver
      val mime =
        resolver.getType(uri)
          ?: when (pendingMediaType) {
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
      if (bytes != null && bytes.isNotEmpty()) {
        sendMediaBytes(
          bytes = bytes,
          fileName = fileName,
          mime = mime,
          messageType = pendingMediaType,
          caption = messageText.trim().ifBlank { fileName },
        )
      } else {
        errorMsg = "No se pudo leer el archivo seleccionado."
      }
    }

  fun toggleAudio(msgId: String, url: String) {
    if (playingAudioId == msgId) {
      stopAudioPlayback()
      return
    }
    stopAudioPlayback()
    scope.launch {
      try {
        val player =
          MediaPlayer().apply {
            setDataSource(url)
            setOnCompletionListener { stopAudioPlayback() }
            prepareAsync()
            setOnPreparedListener {
              playingAudioId = msgId
              it.start()
            }
            setOnErrorListener { _, _, _ ->
              stopAudioPlayback()
              errorMsg = "No se pudo reproducir el audio."
              true
            }
          }
        mediaPlayer = player
      } catch (_: Exception) {
        errorMsg = "No se pudo reproducir el audio."
      }
    }
  }

  LaunchedEffect(installationId) {
    isLoading = true
    when (val res = FastlineApiClient.fetchInstallationDetail(domain, token, installationId)) {
      is ApiResult.Success -> {
        detail = res.data
        loadMessagesForDetail(res.data, showLoader = true)
      }
      is ApiResult.Error -> {
        errorMsg = res.message
        isLoading = false
      }
    }
  }

  LaunchedEffect(detail?.id, conversationId) {
    val d = detail ?: return@LaunchedEffect
    while (true) {
      delay(4000)
      val cid = conversationId
      if (!cid.isNullOrBlank()) {
        when (val msgRes = FastlineApiClient.fetchConversationMessages(domain, token, cid)) {
          is ApiResult.Success -> messages = msgRes.data
          is ApiResult.Error -> Unit
        }
      } else {
        loadMessagesForDetail(d, showLoader = false)
      }
    }
  }

  LaunchedEffect(messages.size) {
    if (messages.isNotEmpty()) {
      listState.scrollToItem(messages.lastIndex)
    }
  }

  fun sendText(text: String) {
    val d = detail ?: return
    val clean = text.trim()
    if (clean.isEmpty()) return
    isSending = true
    errorMsg = null
    scope.launch {
      val cid = ensureConversationId(d, clean) ?: run {
        isSending = false
        return@launch
      }
      when (
        val res =
          FastlineApiClient.sendConversationMessage(
            domain = domain,
            token = token,
            conversationId = cid,
            message = clean,
          )
      ) {
        is ApiResult.Success -> {
          messages = messages + res.data
          messageText = ""
        }
        is ApiResult.Error -> errorMsg = res.message
      }
      isSending = false
    }
  }

  // Full-screen inline Image viewer dialog
  if (previewImageUrl != null) {
    Dialog(
      onDismissRequest = { previewImageUrl = null },
      properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
      var bmp by remember(previewImageUrl) { mutableStateOf<Bitmap?>(null) }
      LaunchedEffect(previewImageUrl) { bmp = fetchBitmapFromUrl(previewImageUrl!!) }
      Box(
        modifier = Modifier.fillMaxSize().background(Color.Black).safeDrawingPadding(),
      ) {
        if (bmp != null) {
          Image(
            bitmap = bmp!!.asImageBitmap(),
            contentDescription = "Imagen",
            modifier = Modifier.fillMaxSize().padding(16.dp),
            contentScale = ContentScale.Fit,
          )
        } else {
          CircularProgressIndicator(
            color = Color.White,
            modifier = Modifier.align(Alignment.Center),
          )
        }
        CircularIconActionButton(
          icon = Icons.Rounded.Close,
          contentDescription = "Cerrar",
          modifier = Modifier.align(Alignment.TopEnd).padding(16.dp),
          onClick = { previewImageUrl = null },
        )
      }
    }
  }

  // Full-screen inline Video player dialog
  if (previewVideoUrl != null) {
    Dialog(
      onDismissRequest = { previewVideoUrl = null },
      properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
      Box(
        modifier = Modifier.fillMaxSize().background(Color.Black).safeDrawingPadding(),
      ) {
        AndroidView(
          modifier = Modifier.fillMaxSize().align(Alignment.Center),
          factory = { ctx ->
            VideoView(ctx).apply {
              val mc = MediaController(ctx)
              mc.setAnchorView(this)
              setMediaController(mc)
              setVideoURI(Uri.parse(previewVideoUrl))
              setOnPreparedListener { it.start() }
            }
          },
        )
        CircularIconActionButton(
          icon = Icons.Rounded.Close,
          contentDescription = "Cerrar",
          modifier = Modifier.align(Alignment.TopEnd).padding(16.dp),
          onClick = { previewVideoUrl = null },
        )
      }
    }
  }

  Scaffold(
    modifier = Modifier.fillMaxSize().safeDrawingPadding().imePadding(),
    containerColor = MaterialTheme.colorScheme.background,
    topBar = {
      Surface(
        color = MaterialTheme.colorScheme.surfaceContainerLowest,
        border = BorderStroke(0.5.dp, MaterialTheme.colorScheme.outline),
      ) {
        Row(
          modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.SpaceBetween,
        ) {
          Row(
            modifier = Modifier.weight(1f),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            CircularIconActionButton(
              icon = Icons.AutoMirrored.Rounded.ArrowBack,
              contentDescription = "Volver",
              onClick = onBack,
              modifier = Modifier.size(38.dp),
            )
            Spacer(modifier = Modifier.width(10.dp))
            Surface(
              modifier = Modifier.size(40.dp),
              shape = CircleShape,
              color = MaterialTheme.colorScheme.primary,
            ) {
              Box(contentAlignment = Alignment.Center) {
                Text(
                  text = detail?.customerName?.firstOrNull()?.uppercase() ?: "C",
                  style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                  color = MaterialTheme.colorScheme.onPrimary,
                )
              }
            }
            Spacer(modifier = Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
              Text(
                text = detail?.customerName ?: "Cargando...",
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
              )
              Text(
                text =
                  listOfNotNull(detail?.code, detail?.customerPhone?.takeIf { it.isNotBlank() })
                    .joinToString(" · "),
                style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
              )
            }
          }
          CircularIconActionButton(
            icon = Icons.Rounded.Refresh,
            contentDescription = "Actualizar",
            modifier = Modifier.size(38.dp),
            onClick = { detail?.let { loadMessagesForDetail(it, showLoader = false) } },
          )
        }
      }
    },
  ) { innerPadding ->
    Column(
      modifier =
        Modifier.fillMaxSize()
          .padding(innerPadding)
          .background(MaterialTheme.colorScheme.surfaceContainerLow),
    ) {
      if (errorMsg != null) {
        Surface(
          modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
          shape = RoundedCornerShape(14.dp),
          color = MaterialTheme.colorScheme.errorContainer,
        ) {
          Text(
            text = errorMsg!!,
            modifier = Modifier.padding(10.dp),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onErrorContainer,
          )
        }
      }

      Box(modifier = Modifier.fillMaxWidth().weight(1f)) {
        if (isLoading) {
          Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
          }
        } else if (messages.isEmpty()) {
          Box(
            modifier = Modifier.fillMaxSize().padding(28.dp),
            contentAlignment = Alignment.Center,
          ) {
            Text(
              text = "Sin mensajes aún. Escribe, toma una foto o graba una nota de voz.",
              style = MaterialTheme.typography.bodyMedium,
              color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
          }
        } else {
          LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
          ) {
            items(messages, key = { it.id }) { msg ->
              val isOutgoing =
                msg.senderType.equals("AGENT", true) ||
                  msg.senderType.equals("BOT", true) ||
                  msg.senderType.equals("SYSTEM", true)
              val resolvedUrl =
                if (msg.mediaUrl.isNotBlank()) {
                  if (msg.mediaUrl.startsWith("http", ignoreCase = true)) msg.mediaUrl
                  else "https://$domain${if (msg.mediaUrl.startsWith("/")) "" else "/"}${msg.mediaUrl}"
                } else ""

              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = if (isOutgoing) Arrangement.End else Arrangement.Start,
              ) {
                Surface(
                  modifier = Modifier.widthIn(max = 290.dp),
                  shape =
                    RoundedCornerShape(
                      topStart = 18.dp,
                      topEnd = 18.dp,
                      bottomStart = if (isOutgoing) 18.dp else 4.dp,
                      bottomEnd = if (isOutgoing) 4.dp else 18.dp,
                    ),
                  color =
                    if (isOutgoing) MaterialTheme.colorScheme.primary
                    else MaterialTheme.colorScheme.surfaceContainerLowest,
                  border =
                    if (isOutgoing) null
                    else BorderStroke(0.5.dp, MaterialTheme.colorScheme.outline),
                ) {
                  Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                    Text(
                      text = msg.senderName,
                      style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                      color =
                        if (isOutgoing) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.78f)
                        else MaterialTheme.colorScheme.primary,
                    )

                    if (resolvedUrl.isNotBlank() && isImageFile(msg)) {
                      var thumb by remember(resolvedUrl) { mutableStateOf<Bitmap?>(null) }
                      LaunchedEffect(resolvedUrl) { thumb = fetchBitmapFromUrl(resolvedUrl) }
                      Spacer(modifier = Modifier.height(6.dp))
                      Box(
                        modifier =
                          Modifier.fillMaxWidth()
                            .heightIn(min = 120.dp, max = 210.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(Color.Black.copy(alpha = 0.08f))
                            .clickable { previewImageUrl = resolvedUrl },
                        contentAlignment = Alignment.Center,
                      ) {
                        if (thumb != null) {
                          Image(
                            bitmap = thumb!!.asImageBitmap(),
                            contentDescription = msg.mediaName,
                            modifier = Modifier.fillMaxWidth().heightIn(max = 210.dp),
                            contentScale = ContentScale.Crop,
                          )
                        } else {
                          CircularProgressIndicator(
                            modifier = Modifier.size(22.dp),
                            strokeWidth = 2.dp,
                            color =
                              if (isOutgoing) MaterialTheme.colorScheme.onPrimary
                              else MaterialTheme.colorScheme.primary,
                          )
                        }
                      }
                    } else if (resolvedUrl.isNotBlank() && msg.messageType.equals("AUDIO", true)) {
                      val isPlaying = playingAudioId == msg.id
                      Spacer(modifier = Modifier.height(6.dp))
                      Surface(
                        onClick = { toggleAudio(msg.id, resolvedUrl) },
                        shape = RoundedCornerShape(14.dp),
                        color =
                          if (isOutgoing) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.16f)
                          else MaterialTheme.colorScheme.surfaceContainerHigh,
                      ) {
                        Row(
                          modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                          verticalAlignment = Alignment.CenterVertically,
                        ) {
                          Icon(
                            if (isPlaying) Icons.Rounded.Pause else Icons.Rounded.PlayArrow,
                            contentDescription = null,
                            tint =
                              if (isOutgoing) MaterialTheme.colorScheme.onPrimary
                              else MaterialTheme.colorScheme.primary,
                          )
                          Spacer(modifier = Modifier.width(6.dp))
                          Text(
                            text = if (isPlaying) "Reproduciendo audio..." else msg.mediaName.ifBlank { "Nota de voz" },
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color =
                              if (isOutgoing) MaterialTheme.colorScheme.onPrimary
                              else MaterialTheme.colorScheme.onSurface,
                          )
                        }
                      }
                    } else if (resolvedUrl.isNotBlank() && msg.messageType.equals("VIDEO", true)) {
                      Spacer(modifier = Modifier.height(6.dp))
                      Surface(
                        onClick = { previewVideoUrl = resolvedUrl },
                        shape = RoundedCornerShape(14.dp),
                        color =
                          if (isOutgoing) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.16f)
                          else MaterialTheme.colorScheme.surfaceContainerHigh,
                      ) {
                        Row(
                          modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                          verticalAlignment = Alignment.CenterVertically,
                        ) {
                          Icon(
                            Icons.Rounded.PlayArrow,
                            contentDescription = null,
                            tint =
                              if (isOutgoing) MaterialTheme.colorScheme.onPrimary
                              else MaterialTheme.colorScheme.primary,
                          )
                          Spacer(modifier = Modifier.width(6.dp))
                          Text(
                            text = msg.mediaName.ifBlank { "Ver video" },
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color =
                              if (isOutgoing) MaterialTheme.colorScheme.onPrimary
                              else MaterialTheme.colorScheme.onSurface,
                          )
                        }
                      }
                    } else if (resolvedUrl.isNotBlank()) {
                      Spacer(modifier = Modifier.height(6.dp))
                      Surface(
                        onClick = {
                          runCatching {
                            context.startActivity(
                              Intent(Intent.ACTION_VIEW, Uri.parse(resolvedUrl)),
                            )
                          }
                        },
                        shape = RoundedCornerShape(12.dp),
                        color =
                          if (isOutgoing) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.16f)
                          else MaterialTheme.colorScheme.surfaceContainerHigh,
                      ) {
                        Row(
                          modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                          verticalAlignment = Alignment.CenterVertically,
                        ) {
                          Icon(
                            Icons.Rounded.Description,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                            tint =
                              if (isOutgoing) MaterialTheme.colorScheme.onPrimary
                              else MaterialTheme.colorScheme.primary,
                          )
                          Spacer(modifier = Modifier.width(8.dp))
                          Text(
                            text = msg.mediaName.ifBlank { "Documento" },
                            style =
                              MaterialTheme.typography.labelMedium.copy(
                                fontWeight = FontWeight.SemiBold,
                              ),
                            color =
                              if (isOutgoing) MaterialTheme.colorScheme.onPrimary
                              else MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                          )
                        }
                      }
                    }

                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                      text = msg.body,
                      style = MaterialTheme.typography.bodyMedium,
                      color =
                        if (isOutgoing) MaterialTheme.colorScheme.onPrimary
                        else MaterialTheme.colorScheme.onSurface,
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                      text = formatChatTime(msg.createdAt),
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

      // Bottom composer (transforms into modern Audio Recorder when recording!)
      Surface(
        color = MaterialTheme.colorScheme.surfaceContainerLowest,
        border = BorderStroke(0.5.dp, MaterialTheme.colorScheme.outline),
      ) {
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp)) {
          if (isRecording) {
            // Modern full-width Audio Recorder Card
            Surface(
              modifier = Modifier.fillMaxWidth(),
              shape = RoundedCornerShape(999.dp),
              color = MaterialTheme.colorScheme.errorContainer,
            ) {
              Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
              ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                  CircularIconActionButton(
                    icon = Icons.Rounded.Delete,
                    contentDescription = "Cancelar audio",
                    modifier = Modifier.size(40.dp),
                    onClick = { releaseRecorder(deleteFile = true) },
                  )
                  Spacer(modifier = Modifier.width(12.dp))
                  Box(
                    modifier = Modifier.size(10.dp).clip(CircleShape).background(Color(0xFFEE0000)),
                  )
                  Spacer(modifier = Modifier.width(8.dp))
                  Text(
                    text = "Grabando ${formatSeconds(recordSeconds)}",
                    style =
                      MaterialTheme.typography.titleSmall.copy(
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold,
                      ),
                    color = MaterialTheme.colorScheme.onErrorContainer,
                  )
                }
                CircularIconActionButton(
                  icon = Icons.AutoMirrored.Rounded.Send,
                  contentDescription = "Enviar audio",
                  filled = true,
                  modifier = Modifier.size(44.dp),
                  onClick = { sendRecordedAudio() },
                )
              }
            }
          } else {
            detail?.let { d ->
              val shareLink =
                if (d.shareToken.isNotBlank()) publicActaUrl(d.shareToken)
                else "https://$domain/admin/consulta/actas"
              val quickReplies =
                listOf(
                  "En camino" to
                    "Hola ${d.customerName.substringBefore(" ")}, estoy en camino a tu domicilio (${d.code}).",
                  "Enlace de acta" to
                    "Hola ${d.customerName.substringBefore(" ")}, aquí puedes revisar y firmar tu acta/contrato: $shareLink",
                  "Instalación lista" to
                    "Tu instalación ${d.code} fue completada con éxito. ¡Gracias por confiar en nosotros!",
                )
              Row(
                modifier =
                  Modifier.fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(bottom = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
              ) {
                quickReplies.forEach { (label, tpl) ->
                  Surface(
                    modifier = Modifier.clickable { messageText = tpl },
                    shape = RoundedCornerShape(999.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                  ) {
                    Text(
                      text = label,
                      modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                      style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                    )
                  }
                }
              }
            }

            if (showAttachMenu) {
              Row(
                modifier =
                  Modifier.fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(bottom = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
              ) {
                val attachItems =
                  listOf(
                    Triple("IMAGE", "Foto", Icons.Rounded.Image to arrayOf("image/*")),
                    Triple("VIDEO", "Video", Icons.Rounded.Videocam to arrayOf("video/*")),
                    Triple("AUDIO", "Audio", Icons.Rounded.GraphicEq to arrayOf("audio/*")),
                    Triple("DOCUMENT", "Documento", Icons.Rounded.Description to arrayOf("*/*")),
                    Triple(
                      "STICKER",
                      "Sticker",
                      Icons.Rounded.EmojiEmotions to arrayOf("image/webp", "image/png"),
                    ),
                  )
                attachItems.forEach { (type, label, pair) ->
                  FilterChip(
                    selected = false,
                    onClick = {
                      pendingMediaType = type
                      mediaPickerLauncher.launch(pair.second)
                    },
                    label = { Text(label) },
                    leadingIcon = {
                      Icon(pair.first, contentDescription = null, modifier = Modifier.size(16.dp))
                    },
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
                modifier = Modifier.size(44.dp),
                onClick = { showAttachMenu = !showAttachMenu },
              )
              OutlinedTextField(
                value = messageText,
                onValueChange = { messageText = it },
                modifier = Modifier.weight(1f).heightIn(min = 48.dp, max = 120.dp),
                placeholder = { Text("Mensaje...") },
                trailingIcon = {
                  Icon(
                    imageVector = Icons.Rounded.CameraAlt,
                    contentDescription = "Tomar foto",
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier =
                      Modifier.padding(end = 6.dp).clickable {
                        val hasCam =
                          ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                            PackageManager.PERMISSION_GRANTED
                        if (hasCam) cameraCaptureLauncher.launch(null)
                        else cameraPermLauncher.launch(Manifest.permission.CAMERA)
                      },
                  )
                },
                shape = RoundedCornerShape(24.dp),
                colors =
                  OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = MaterialTheme.colorScheme.primary,
                    unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                    focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLow,
                    unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLow,
                  ),
              )
              val hasText = messageText.isNotBlank()
              CircularIconActionButton(
                icon = if (hasText) Icons.AutoMirrored.Rounded.Send else Icons.Rounded.Mic,
                contentDescription = if (hasText) "Enviar" else "Grabar audio",
                filled = true,
                modifier = Modifier.size(48.dp),
                onClick = {
                  if (isSending) return@CircularIconActionButton
                  if (hasText) {
                    sendText(messageText)
                  } else {
                    val hasMic =
                      ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                        PackageManager.PERMISSION_GRANTED
                    if (hasMic) startAudioRecording()
                    else audioPermLauncher.launch(Manifest.permission.RECORD_AUDIO)
                  }
                },
              )
            }
          }
        }
      }
    }
  }
}
