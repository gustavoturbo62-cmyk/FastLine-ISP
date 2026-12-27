package com.fastline.app.data

import android.util.Base64
import com.fastline.app.core.DomainNormalizer
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

object FastlineApiClient {
  private const val CONNECT_TIMEOUT_MS = 12_000
  private const val READ_TIMEOUT_MS = 15_000

  suspend fun checkHealth(domain: String): ApiResult<HealthInfo> =
    request(
      domain = domain,
      path = "/health",
      method = "GET",
    ) { data ->
      val obj = data as JSONObject
      HealthInfo(
        status = obj.optString("status", "ok"),
        service = obj.optString("service", "fastline-api"),
        version = obj.optString("version", "-"),
        db = obj.optString("db", "unknown"),
        uptimeSeconds = obj.optLong("uptimeSeconds", 0L),
      )
    }

  suspend fun fetchBootstrapConfig(domain: String): ApiResult<ServerBranding> =
    request(
      domain = domain,
      path = "/v1/public/bootstrap-config",
      method = "GET",
    ) { data ->
      val obj = data as JSONObject
      val company = obj.optJSONObject("company") ?: JSONObject()
      val app = obj.optJSONObject("appearance") ?: JSONObject()
      ServerBranding(
        tradeName = company.optString("tradeName", "FASTLINE").ifBlank { "FASTLINE" },
        legalName = company.optString("legalName", "FASTLINE").ifBlank { "FASTLINE" },
        faviconUrl =
          company.optString("faviconUrl").takeIf { it.isNotBlank() && it != "null" },
        logoLightUrl =
          company.optString("logoLightUrl").takeIf { it.isNotBlank() && it != "null" },
        logoDarkUrl =
          company.optString("logoDarkUrl").takeIf { it.isNotBlank() && it != "null" },
        supportEmail =
          company.optString("supportEmail").takeIf { it.isNotBlank() && it != "null" },
        phone = company.optString("phone").takeIf { it.isNotBlank() && it != "null" },
        currency = company.optString("currency", "PEN").ifBlank { "PEN" },
        appearance =
          AppearancePalette(
            defaultThemeMode = app.optString("defaultThemeMode", "SYSTEM"),
            lightPrimaryColor = app.optString("lightPrimaryColor", "#000000"),
            lightPrimaryForeground = app.optString("lightPrimaryForeground", "#FFFFFF"),
            lightSecondaryColor = app.optString("lightSecondaryColor", "#18181B"),
            lightAccentColor = app.optString("lightAccentColor", "#0070F3"),
            lightDangerColor = app.optString("lightDangerColor", "#EE0000"),
            lightBackgroundColor = app.optString("lightBackgroundColor", "#FAFAFA"),
            lightSurfaceColor = app.optString("lightSurfaceColor", "#FFFFFF"),
            darkPrimaryColor = app.optString("darkPrimaryColor", "#FFFFFF"),
            darkPrimaryForeground = app.optString("darkPrimaryForeground", "#000000"),
            darkSecondaryColor = app.optString("darkSecondaryColor", "#E4E4E7"),
            darkAccentColor = app.optString("darkAccentColor", "#3291FF"),
            darkDangerColor = app.optString("darkDangerColor", "#FF4545"),
            darkBackgroundColor = app.optString("darkBackgroundColor", "#000000"),
            darkSurfaceColor = app.optString("darkSurfaceColor", "#0A0A0A"),
          ),
      )
    }

  suspend fun downloadFaviconBytes(domain: String, rawUrl: String?): ByteArray? =
    withContext(Dispatchers.IO) {
      val cleanDomain = DomainNormalizer.normalize(domain)
      val source = rawUrl?.trim().takeIf { !it.isNullOrBlank() } ?: return@withContext null
      if (source.startsWith("data:image/", ignoreCase = true)) {
        val commaIdx = source.indexOf(',')
        if (commaIdx <= 0) return@withContext null
        val header = source.substring(0, commaIdx)
        if (!header.contains(";base64", ignoreCase = true)) return@withContext null
        return@withContext runCatching {
          Base64.decode(source.substring(commaIdx + 1), Base64.DEFAULT)
        }.getOrNull()
      }

      val resolvedUrl =
        when {
          source.startsWith("http://", ignoreCase = true) ||
            source.startsWith("https://", ignoreCase = true) -> source
          source.startsWith("/") -> "${DomainNormalizer.displayOrigin(cleanDomain)}$source"
          else -> "${DomainNormalizer.displayOrigin(cleanDomain)}/$source"
        }

      var conn: HttpURLConnection? = null
      try {
        conn = (URL(resolvedUrl).openConnection() as HttpURLConnection).apply {
          requestMethod = "GET"
          connectTimeout = 8_000
          readTimeout = 10_000
          instanceFollowRedirects = true
        }
        if (conn.responseCode in 200..299) {
          conn.inputStream.use { it.readBytes() }.takeIf { it.isNotEmpty() }
        } else {
          null
        }
      } catch (_: Exception) {
        null
      } finally {
        conn?.disconnect()
      }
    }

  suspend fun loginStaff(
    domain: String,
    email: String,
    password: String,
  ): ApiResult<AuthSession> {
    val body =
      JSONObject().apply {
        put("email", email.trim())
        put("password", password)
        put("rememberMe", true)
      }
    return request(
      domain = domain,
      path = "/v1/auth/login",
      method = "POST",
      body = body,
    ) { parseSession(it as JSONObject) }
  }

  suspend fun loginPin(domain: String, pin: String): ApiResult<AuthSession> {
    val body =
      JSONObject().apply {
        put("pin", pin.trim())
        put("rememberMe", true)
      }
    return request(
      domain = domain,
      path = "/v1/auth/login-pin",
      method = "POST",
      body = body,
    ) { parseSession(it as JSONObject) }
  }

  suspend fun loginCustomer(domain: String, dni: String): ApiResult<AuthSession> {
    val body =
      JSONObject().apply {
        put("dni", dni.trim())
        put("rememberMe", true)
      }
    return request(
      domain = domain,
      path = "/v1/auth/login-customer",
      method = "POST",
      body = body,
    ) { parseSession(it as JSONObject) }
  }

  suspend fun fetchInstallationStats(
    domain: String,
    token: String,
  ): ApiResult<InstallationStats> =
    request(
      domain = domain,
      path = "/v1/installations/stats",
      method = "GET",
      token = token,
    ) { data ->
      val obj = data as JSONObject
      InstallationStats(
        total = obj.optInt("total"),
        draft = obj.optInt("draft"),
        scheduled = obj.optInt("scheduled"),
        inProgress = obj.optInt("inProgress"),
        installed = obj.optInt("installed"),
        completed = obj.optInt("completed"),
        cancelled = obj.optInt("cancelled"),
        signed = obj.optInt("signed"),
      )
    }

  private fun JSONObject.cleanString(key: String, fallback: String = ""): String {
    if (isNull(key)) return fallback
    val value = optString(key, "").trim()
    return if (value.isEmpty() || value.equals("null", ignoreCase = true)) fallback else value
  }

  suspend fun fetchInstallations(
    domain: String,
    token: String,
    search: String = "",
  ): ApiResult<List<InstallationItem>> {
    val query =
      if (search.isNotBlank()) "?search=${URLEncoder.encode(search.trim(), "UTF-8")}" else ""
    return request(
      domain = domain,
      path = "/v1/installations$query",
      method = "GET",
      token = token,
    ) { data ->
      val arr = data as? JSONArray ?: JSONArray()
      buildList {
        for (i in 0 until arr.length()) {
          val obj = arr.optJSONObject(i) ?: continue
          val customer = obj.optJSONObject("customer")
          val service = obj.optJSONObject("service")
          val tech = obj.optJSONObject("technician")
          val sig = obj.cleanString("customerSignature")
          add(
            InstallationItem(
              id = obj.cleanString("id"),
              code = obj.cleanString("code", "ACT"),
              status = obj.cleanString("status", "DRAFT"),
              address = obj.cleanString("address").ifBlank { customer?.cleanString("address") ?: "" },
              technicianName =
                obj.cleanString("technicianName").ifBlank { tech?.cleanString("fullName") ?: "Sin asignar" },
              customerName = customer?.cleanString("fullName") ?: "Sin cliente",
              customerPhone = customer?.cleanString("phone") ?: "",
              serviceName = service?.cleanString("name") ?: "Plan ISP",
              routerModel = obj.cleanString("routerModel"),
              routerSerial = obj.cleanString("routerSerial"),
              installedAt = obj.cleanString("installedAt").take(10),
              isSigned = sig.isNotBlank(),
            ),
          )
        }
      }
    }
  }

  suspend fun fetchCustomers(
    domain: String,
    token: String,
    search: String = "",
  ): ApiResult<List<CustomerItem>> {
    val query =
      if (search.isNotBlank()) "?search=${URLEncoder.encode(search.trim(), "UTF-8")}" else ""
    return request(
      domain = domain,
      path = "/v1/customers$query",
      method = "GET",
      token = token,
    ) { data ->
      val arr =
        when (data) {
          is JSONArray -> data
          is JSONObject -> data.optJSONArray("items") ?: JSONArray()
          else -> JSONArray()
        }
      buildList {
        for (i in 0 until arr.length()) {
          val obj = arr.optJSONObject(i) ?: continue
          add(
            CustomerItem(
              id = obj.optString("id"),
              code = obj.optString("code", "CLI"),
              fullName = obj.optString("fullName", "Sin nombre"),
              documentType = obj.optString("documentType", "DNI"),
              documentNumber = obj.optString("documentNumber", ""),
              status = obj.optString("status", "ACTIVE"),
              type = obj.optString("type", "PERSON"),
              phone = obj.optString("phone", ""),
              address = obj.optString("address", ""),
              zone = obj.optString("zone", ""),
            ),
          )
        }
      }
    }
  }

  suspend fun fetchReceipts(
    domain: String,
    token: String,
    customerId: String? = null,
  ): ApiResult<List<ReceiptItem>> {
    val query =
      if (!customerId.isNullOrBlank()) {
        "?customerId=${URLEncoder.encode(customerId, "UTF-8")}"
      } else {
        ""
      }
    return request(
      domain = domain,
      path = "/v1/receipts$query",
      method = "GET",
      token = token,
    ) { data ->
      val arr =
        when (data) {
          is JSONArray -> data
          is JSONObject -> data.optJSONArray("items") ?: JSONArray()
          else -> JSONArray()
        }
      buildList {
        for (i in 0 until arr.length()) {
          val obj = arr.optJSONObject(i) ?: continue
          val totalCents =
            when {
              obj.has("totalCents") -> obj.optInt("totalCents", 0)
              obj.has("amountCents") -> obj.optInt("amountCents", 0)
              else -> 0
            }
          add(
            ReceiptItem(
              id = obj.optString("id"),
              code = obj.optString("code", "REC"),
              periodLabel = obj.optString("periodLabel", "Periodo"),
              status = obj.optString("status", "PENDING"),
              currency = obj.optString("currency", "PEN"),
              totalCents = totalCents,
              dueDate = obj.optString("dueDate").take(10),
              issuedAt = obj.optString("issuedAt").take(10),
            ),
          )
        }
      }
    }
  }

  suspend fun fetchInstallationDetail(
    domain: String,
    token: String,
    id: String,
  ): ApiResult<InstallationDetail> =
    request(
      domain = domain,
      path = "/v1/installations/$id",
      method = "GET",
      token = token,
    ) { data -> parseInstallationDetail(data as JSONObject) }

  suspend fun updateInstallation(
    domain: String,
    token: String,
    id: String,
    code: String,
    status: String,
    installedAt: String,
    technicianName: String,
    address: String,
    city: String,
    zone: String,
    coordinates: String,
    routerModel: String,
    routerSerial: String,
    opticalPowerDbm: String,
    vlanOrPppoe: String,
    materials: List<InstallationMaterial>,
    evidencePhotos: List<String> = emptyList(),
    observations: String,
    checklist: InstallationChecklist,
    customerSignature: String? = null,
    technicianSignature: String? = null,
    signedByName: String? = null,
    signedByDocument: String? = null,
  ): ApiResult<InstallationDetail> {
    val matsJson = JSONArray()
    materials.forEach { m ->
      if (m.name.isNotBlank()) {
        matsJson.put(
          JSONObject().apply {
            put("kind", if (m.kind == "equipment") "equipment" else "material")
            put("name", m.name.trim())
            if (m.brand.isNotBlank()) put("brand", m.brand.trim())
            if (m.mac.isNotBlank()) put("mac", m.mac.trim())
            put("quantity", m.quantity.coerceAtLeast(0.01))
            put("unit", m.unit.trim().ifBlank { "und" })
            if (m.serial.isNotBlank()) put("serial", m.serial.trim())
          },
        )
      }
    }
    val body =
      JSONObject().apply {
        if (code.isNotBlank()) put("code", code.trim())
        put("status", status)
        if (installedAt.matches(Regex("^\\d{4}-\\d{2}-\\d{2}.*"))) {
          put("installedAt", installedAt.trim().take(10))
        }
        put("technicianName", technicianName.trim().ifEmpty { JSONObject.NULL })
        put("address", address.trim().ifEmpty { JSONObject.NULL })
        put("city", city.trim().ifEmpty { JSONObject.NULL })
        put("zone", zone.trim().ifEmpty { JSONObject.NULL })
        put("coordinates", coordinates.trim().ifEmpty { JSONObject.NULL })
        put("routerModel", routerModel.trim().ifEmpty { JSONObject.NULL })
        put("routerSerial", routerSerial.trim().ifEmpty { JSONObject.NULL })
        put("opticalPowerDbm", opticalPowerDbm.trim().ifEmpty { JSONObject.NULL })
        put("vlanOrPppoe", vlanOrPppoe.trim().ifEmpty { JSONObject.NULL })
        put("materials", matsJson)
        put("evidencePhotos", JSONArray(evidencePhotos))
        put("observations", observations.trim().ifEmpty { JSONObject.NULL })
        put(
          "checklist",
          JSONObject().apply {
            put("signalTested", checklist.signalTested)
            put("speedTested", checklist.speedTested)
            put("wifiConfigured", checklist.wifiConfigured)
            put("cablesLabeled", checklist.cablesLabeled)
            put("customerTrained", checklist.customerTrained)
          },
        )
        if (!customerSignature.isNullOrBlank()) {
          put("customerSignature", customerSignature)
        }
        if (!technicianSignature.isNullOrBlank()) {
          put("technicianSignature", technicianSignature)
        }
        if (signedByName != null) {
          put("signedByName", signedByName.trim().ifEmpty { JSONObject.NULL })
        }
        if (signedByDocument != null) {
          put("signedByDocument", signedByDocument.trim().ifEmpty { JSONObject.NULL })
        }
      }
    return request(
      domain = domain,
      path = "/v1/installations/$id",
      method = "PUT",
      token = token,
      body = body,
    ) { data -> parseInstallationDetail(data as JSONObject) }
  }

  suspend fun fetchInstallationShareToken(
    domain: String,
    token: String,
    id: String,
  ): ApiResult<String> =
    request(
      domain = domain,
      path = "/v1/installations/$id/share-token",
      method = "POST",
      token = token,
      body = JSONObject(),
    ) { data ->
      (data as JSONObject).cleanString("shareToken")
    }

  suspend fun sendInstallationWhatsApp(
    domain: String,
    token: String,
    id: String,
    message: String,
  ): ApiResult<WhatsAppSendResult> {
    val body = JSONObject().apply { put("message", message.trim()) }
    return request(
      domain = domain,
      path = "/v1/installations/$id/notify-whatsapp",
      method = "POST",
      token = token,
      body = body,
    ) { data ->
      val obj = data as JSONObject
      WhatsAppSendResult(
        sent = obj.optBoolean("sent", true),
        conversationId = obj.cleanString("conversationId"),
        messageId = obj.cleanString("messageId"),
      )
    }
  }

  suspend fun fetchWhatsAppConversations(
    domain: String,
    token: String,
    search: String = "",
  ): ApiResult<List<ChatConversation>> {
    val encoded = URLEncoder.encode(search.trim(), "UTF-8")
    val query =
      if (search.isNotBlank()) "?channel=WHATSAPP&search=$encoded" else "?channel=WHATSAPP"
    return request(
      domain = domain,
      path = "/v1/messages/conversations$query",
      method = "GET",
      token = token,
    ) { data ->
      val arr = data as? JSONArray ?: JSONArray()
      buildList {
        for (i in 0 until arr.length()) {
          val obj = arr.optJSONObject(i) ?: continue
          val customer = obj.optJSONObject("customer")
          add(
            ChatConversation(
              id = obj.cleanString("id"),
              customerId = obj.cleanString("customerId").ifBlank { customer?.cleanString("id") ?: "" },
              contactName = obj.cleanString("contactName", "Contacto"),
              contactPhone = obj.cleanString("contactPhone"),
              channel = obj.cleanString("channel", "WHATSAPP"),
              status = obj.cleanString("status", "OPEN"),
              lastMessage = obj.cleanString("lastMessage"),
              lastMessageAt = obj.cleanString("lastMessageAt"),
              unreadCount = obj.optInt("unreadCount", 0),
            ),
          )
        }
      }
    }
  }

  suspend fun fetchConversationMessages(
    domain: String,
    token: String,
    conversationId: String,
  ): ApiResult<List<ChatMessage>> =
    request(
      domain = domain,
      path = "/v1/messages/conversations/$conversationId/messages",
      method = "GET",
      token = token,
    ) { data ->
      val arr = data as? JSONArray ?: JSONArray()
      buildList {
        for (i in 0 until arr.length()) {
          val obj = arr.optJSONObject(i) ?: continue
          add(
            ChatMessage(
              id = obj.cleanString("id"),
              conversationId = obj.cleanString("conversationId"),
              senderType = obj.cleanString("senderType", "CUSTOMER"),
              senderName = obj.cleanString("senderName", "Usuario"),
              body = obj.cleanString("body"),
              messageType = obj.cleanString("messageType", "TEXT"),
              mediaUrl = obj.cleanString("mediaUrl"),
              mediaName = obj.cleanString("mediaName"),
              mediaMime = obj.cleanString("mediaMime"),
              mediaSize = obj.optLong("mediaSize", 0L),
              createdAt = obj.cleanString("createdAt"),
            ),
          )
        }
      }
    }

  suspend fun sendConversationMessage(
    domain: String,
    token: String,
    conversationId: String,
    message: String,
    messageType: String = "TEXT",
    mediaDataUrl: String? = null,
    mediaName: String? = null,
    mediaMime: String? = null,
    mediaSize: Long? = null,
  ): ApiResult<ChatMessage> {
    val body =
      JSONObject().apply {
        put("body", message.trim())
        put("messageType", messageType)
        if (!mediaDataUrl.isNullOrBlank()) put("mediaUrl", mediaDataUrl)
        if (!mediaName.isNullOrBlank()) put("mediaName", mediaName)
        if (!mediaMime.isNullOrBlank()) put("mediaMime", mediaMime)
        if (mediaSize != null && mediaSize > 0L) put("mediaSize", mediaSize)
      }
    return request(
      domain = domain,
      path = "/v1/messages/conversations/$conversationId/messages",
      method = "POST",
      token = token,
      body = body,
    ) { data ->
      val obj = data as JSONObject
      ChatMessage(
        id = obj.cleanString("id"),
        conversationId = obj.cleanString("conversationId"),
        senderType = obj.cleanString("senderType", "AGENT"),
        senderName = obj.cleanString("senderName", "Agente"),
        body = obj.cleanString("body"),
        messageType = obj.cleanString("messageType", "TEXT"),
        mediaUrl = obj.cleanString("mediaUrl"),
        mediaName = obj.cleanString("mediaName"),
        mediaMime = obj.cleanString("mediaMime"),
        mediaSize = obj.optLong("mediaSize", 0L),
        createdAt = obj.cleanString("createdAt"),
      )
    }
  }

  suspend fun fetchAttendanceStatus(
    domain: String,
    token: String,
  ): ApiResult<AttendanceStatus> =
    request(
      domain = domain,
      path = "/v1/hr/attendance/status",
      method = "GET",
      token = token,
    ) { data ->
      val obj = data as JSONObject
      val cfgObj = obj.optJSONObject("config")
      val recObj = obj.optJSONObject("record")
      AttendanceStatus(
        required = obj.optBoolean("required", false),
        blocked = obj.optBoolean("blocked", false),
        checkedIn = obj.optBoolean("checkedIn", false),
        expectedTime = obj.cleanString("expectedTime"),
        minutesLate = recObj?.optInt("minutesLate", 0) ?: 0,
        recordStatus = recObj?.cleanString("status") ?: "",
        config =
          cfgObj?.let {
            AttendanceConfig(
              enabled = it.optBoolean("enabled", false),
              defaultEntryTime = it.cleanString("defaultEntryTime", "08:30"),
              toleranceMinutes = it.optInt("toleranceMinutes", 10),
              requireLocation = it.optBoolean("requireLocation", false),
              requireSelfie = it.optBoolean("requireSelfie", false),
              blockOnLate = it.optBoolean("blockOnLate", false),
              timezone = it.cleanString("timezone", "America/Lima"),
            )
          },
      )
    }

  suspend fun submitAttendanceCheckIn(
    domain: String,
    token: String,
    lat: Double?,
    lng: Double?,
    accuracyMeters: Int?,
    photoDataUrl: String?,
  ): ApiResult<Boolean> {
    val body =
      JSONObject().apply {
        if (lat != null) put("lat", lat)
        if (lng != null) put("lng", lng)
        if (accuracyMeters != null) put("accuracyMeters", accuracyMeters)
        if (!photoDataUrl.isNullOrBlank()) put("photoDataUrl", photoDataUrl)
      }
    return request(
      domain = domain,
      path = "/v1/hr/attendance/check-in",
      method = "POST",
      token = token,
      body = body,
    ) { data ->
      val obj = data as JSONObject
      obj.optBoolean("blocked", false)
    }
  }

  suspend fun unlockAttendanceTotp(
    domain: String,
    token: String,
    code: String,
  ): ApiResult<Boolean> {
    val body = JSONObject().apply { put("code", code.trim()) }
    return request(
      domain = domain,
      path = "/v1/hr/attendance/unlock-totp",
      method = "POST",
      token = token,
      body = body,
    ) { data ->
      val obj = data as JSONObject
      obj.optBoolean("unlocked", true)
    }
  }

  suspend fun deleteInstallation(
    domain: String,
    token: String,
    id: String,
  ): ApiResult<Boolean> =
    request(
      domain = domain,
      path = "/v1/installations/$id",
      method = "DELETE",
      token = token,
    ) { true }

  private fun parseInstallationDetail(obj: JSONObject): InstallationDetail {
    val customer = obj.optJSONObject("customer")
    val service = obj.optJSONObject("service")
    val tech = obj.optJSONObject("technician")
    val chk = obj.optJSONObject("checklist")
    val matsArr = obj.optJSONArray("materials")
    val parsedMaterials =
      buildList {
        if (matsArr != null) {
          for (i in 0 until matsArr.length()) {
            val m = matsArr.optJSONObject(i) ?: continue
            add(
              InstallationMaterial(
                kind = m.cleanString("kind", "material"),
                name = m.cleanString("name"),
                brand = m.cleanString("brand"),
                mac = m.cleanString("mac"),
                quantity = m.optDouble("quantity", 1.0).let { if (it.isNaN()) 1.0 else it },
                unit = m.cleanString("unit", "und"),
                serial = m.cleanString("serial"),
              ),
            )
          }
        }
      }
    val evidenceArr = obj.optJSONArray("evidencePhotos")
    val parsedEvidence =
      buildList {
        if (evidenceArr != null) {
          for (i in 0 until evidenceArr.length()) {
            val url = evidenceArr.optString(i)
            if (url.isNotBlank() && !url.equals("null", ignoreCase = true)) add(url)
          }
        }
      }
    return InstallationDetail(
      id = obj.cleanString("id"),
      code = obj.cleanString("code", "ACT"),
      status = obj.cleanString("status", "DRAFT"),
      installedAt = obj.cleanString("installedAt").take(10),
      shareToken = obj.cleanString("shareToken"),
      address = obj.cleanString("address").ifBlank { customer?.cleanString("address") ?: "" },
      city = obj.cleanString("city").ifBlank { customer?.cleanString("city") ?: "" },
      zone = obj.cleanString("zone").ifBlank { customer?.cleanString("zone") ?: "" },
      coordinates = obj.cleanString("coordinates"),
      technicianName =
        obj.cleanString("technicianName").ifBlank { tech?.cleanString("fullName") ?: "Sin asignar" },
      customerId = customer?.cleanString("id") ?: "",
      customerName = customer?.cleanString("fullName") ?: "Sin cliente",
      customerDocumentType = customer?.cleanString("documentType", "DNI") ?: "DNI",
      customerDocumentNumber = customer?.cleanString("documentNumber") ?: "",
      customerPhone = customer?.cleanString("phone") ?: "",
      customerEmail = customer?.cleanString("email") ?: "",
      serviceName = service?.cleanString("name") ?: "Plan ISP",
      downloadMbps = service?.optInt("downloadMbps", 0) ?: 0,
      uploadMbps = service?.optInt("uploadMbps", 0) ?: 0,
      priceCents = service?.optInt("priceCents", 0) ?: 0,
      currency = service?.cleanString("currency", "PEN") ?: "PEN",
      routerModel = obj.cleanString("routerModel"),
      routerSerial = obj.cleanString("routerSerial"),
      opticalPowerDbm = obj.cleanString("opticalPowerDbm"),
      vlanOrPppoe = obj.cleanString("vlanOrPppoe"),
      materials = parsedMaterials,
      evidencePhotos = parsedEvidence,
      observations = obj.cleanString("observations"),
      checklist =
        InstallationChecklist(
          signalTested = chk?.optBoolean("signalTested", false) ?: false,
          speedTested = chk?.optBoolean("speedTested", false) ?: false,
          wifiConfigured = chk?.optBoolean("wifiConfigured", false) ?: false,
          cablesLabeled = chk?.optBoolean("cablesLabeled", false) ?: false,
          customerTrained = chk?.optBoolean("customerTrained", false) ?: false,
        ),
      customerSignature = obj.cleanString("customerSignature"),
      technicianSignature = obj.cleanString("technicianSignature"),
      signedByName = obj.cleanString("signedByName"),
      signedByDocument = obj.cleanString("signedByDocument"),
    )
  }

  private fun parseSession(obj: JSONObject): AuthSession {
    val token = obj.optString("accessToken")
    val userObj = obj.getJSONObject("user")
    val roleObj = userObj.optJSONObject("role")
    val tenantObj = userObj.optJSONObject("activeTenant")
    val perms =
      buildList {
        val arr = roleObj?.optJSONArray("permissions")
        if (arr != null) {
          for (i in 0 until arr.length()) {
            val p = arr.optString(i)
            if (p.isNotBlank()) add(p)
          }
        }
      }
    return AuthSession(
      accessToken = token,
      user =
        UserProfile(
          id = userObj.optString("id"),
          accountType = userObj.optString("accountType", "staff"),
          email = userObj.optString("email"),
          fullName = userObj.optString("fullName", "Usuario"),
          documentNumber = userObj.optString("documentNumber"),
          roleSlug = roleObj?.optString("slug") ?: "",
          roleName = roleObj?.optString("name") ?: "",
          permissions = perms,
          tenantId = tenantObj?.optString("id")?.takeIf { it.isNotBlank() },
          tenantName = tenantObj?.optString("name")?.takeIf { it.isNotBlank() },
        ),
    )
  }

  private suspend fun <T> request(
    domain: String,
    path: String,
    method: String,
    token: String? = null,
    body: JSONObject? = null,
    parser: (Any) -> T,
  ): ApiResult<T> =
    withContext(Dispatchers.IO) {
      val cleanDomain = DomainNormalizer.normalize(domain)
      if (!DomainNormalizer.isValid(cleanDomain)) {
        return@withContext ApiResult.Error(
          message = "El dominio configurado no es válido. Ingresa solo el dominio, sin https://",
          code = "INVALID_DOMAIN",
        )
      }

      val fullUrl = "${DomainNormalizer.apiBaseUrl(cleanDomain)}$path"
      var connection: HttpURLConnection? = null
      try {
        connection = (URL(fullUrl).openConnection() as HttpURLConnection).apply {
          requestMethod = method
          connectTimeout = CONNECT_TIMEOUT_MS
          readTimeout = READ_TIMEOUT_MS
          setRequestProperty("Accept", "application/json")
          if (!token.isNullOrBlank()) {
            setRequestProperty("Authorization", "Bearer $token")
          }
          if (body != null) {
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            OutputStreamWriter(outputStream, Charsets.UTF_8).use { writer ->
              writer.write(body.toString())
              writer.flush()
            }
          }
        }

        val statusCode = connection.responseCode
        val stream =
          if (statusCode in 200..299) connection.inputStream else connection.errorStream
        val rawResponse =
          stream?.let {
            BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use { reader ->
              reader.readText()
            }
          } ?: ""

        if (rawResponse.isBlank()) {
          return@withContext ApiResult.Error(
            message = "Respuesta vacía del servidor (HTTP $statusCode).",
            statusCode = statusCode,
          )
        }

        val root = JSONObject(rawResponse)
        val ok = root.optBoolean("ok", statusCode in 200..299)

        if (!ok || statusCode !in 200..299) {
          val errorObj = root.optJSONObject("error")
          val msg =
            errorObj?.optString("message")?.takeIf { it.isNotBlank() }
              ?: "Error HTTP $statusCode al conectar con el servidor."
          val code = errorObj?.optString("code")?.takeIf { it.isNotBlank() }
          return@withContext ApiResult.Error(message = msg, code = code, statusCode = statusCode)
        }

        val dataNode = root.opt("data") ?: root
        ApiResult.Success(parser(dataNode))
      } catch (e: Exception) {
        val message =
          when {
            e.message?.contains("Unable to resolve host", ignoreCase = true) == true ->
              "No se pudo resolver el dominio $cleanDomain. Verifica que esté bien escrito y sin https://."
            e.message?.contains("timeout", ignoreCase = true) == true ->
              "Tiempo de espera agotado al conectar con https://$cleanDomain."
            e.message?.contains("SSL", ignoreCase = true) == true ||
              e.message?.contains("Cert", ignoreCase = true) == true ->
              "Error de certificado SSL en https://$cleanDomain."
            else -> e.message ?: "No se pudo conectar con https://$cleanDomain."
          }
        ApiResult.Error(message = message, code = "NETWORK_ERROR")
      } finally {
        connection?.disconnect()
      }
    }
}
