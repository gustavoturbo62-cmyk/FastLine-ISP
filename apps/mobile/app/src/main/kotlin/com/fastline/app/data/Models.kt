package com.fastline.app.data

sealed interface ApiResult<out T> {
  data class Success<T>(val data: T) : ApiResult<T>
  data class Error(val message: String, val code: String? = null, val statusCode: Int? = null) :
    ApiResult<Nothing>
}

data class HealthInfo(
  val status: String,
  val service: String,
  val version: String,
  val db: String,
  val uptimeSeconds: Long,
)

data class AppearancePalette(
  val defaultThemeMode: String = "SYSTEM",
  val lightPrimaryColor: String = "#000000",
  val lightPrimaryForeground: String = "#FFFFFF",
  val lightSecondaryColor: String = "#18181B",
  val lightAccentColor: String = "#0070F3",
  val lightDangerColor: String = "#EE0000",
  val lightBackgroundColor: String = "#FAFAFA",
  val lightSurfaceColor: String = "#FFFFFF",
  val darkPrimaryColor: String = "#FFFFFF",
  val darkPrimaryForeground: String = "#000000",
  val darkSecondaryColor: String = "#E4E4E7",
  val darkAccentColor: String = "#3291FF",
  val darkDangerColor: String = "#FF4545",
  val darkBackgroundColor: String = "#000000",
  val darkSurfaceColor: String = "#0A0A0A",
)

data class ServerBranding(
  val tradeName: String = "FASTLINE",
  val legalName: String = "FASTLINE",
  val faviconUrl: String? = null,
  val logoLightUrl: String? = null,
  val logoDarkUrl: String? = null,
  val supportEmail: String? = null,
  val phone: String? = null,
  val currency: String = "PEN",
  val appearance: AppearancePalette = AppearancePalette(),
)

data class UserProfile(
  val id: String,
  val accountType: String,
  val email: String,
  val fullName: String,
  val documentNumber: String,
  val roleSlug: String,
  val roleName: String,
  val permissions: List<String> = emptyList(),
  val tenantId: String?,
  val tenantName: String?,
)

data class AuthSession(
  val accessToken: String,
  val user: UserProfile,
)

data class InstallationStats(
  val total: Int,
  val draft: Int,
  val scheduled: Int,
  val inProgress: Int,
  val installed: Int,
  val completed: Int,
  val cancelled: Int,
  val signed: Int,
)

data class InstallationItem(
  val id: String,
  val code: String,
  val status: String,
  val address: String,
  val technicianName: String,
  val customerName: String,
  val customerPhone: String,
  val serviceName: String,
  val routerModel: String,
  val routerSerial: String,
  val installedAt: String,
  val isSigned: Boolean,
)

data class InstallationChecklist(
  val signalTested: Boolean = false,
  val speedTested: Boolean = false,
  val wifiConfigured: Boolean = false,
  val cablesLabeled: Boolean = false,
  val customerTrained: Boolean = false,
)

data class InstallationMaterial(
  val kind: String = "material", // "material" | "equipment"
  val name: String,
  val brand: String = "",
  val mac: String = "",
  val quantity: Double = 1.0,
  val unit: String = "und",
  val serial: String = "",
)

data class InstallationDetail(
  val id: String,
  val code: String,
  val status: String,
  val installedAt: String,
  val shareToken: String,
  val address: String,
  val city: String,
  val zone: String,
  val coordinates: String,
  val technicianName: String,
  val customerId: String,
  val customerName: String,
  val customerDocumentType: String,
  val customerDocumentNumber: String,
  val customerPhone: String,
  val customerEmail: String,
  val serviceName: String,
  val downloadMbps: Int,
  val uploadMbps: Int,
  val priceCents: Int,
  val currency: String,
  val routerModel: String,
  val routerSerial: String,
  val opticalPowerDbm: String,
  val vlanOrPppoe: String,
  val materials: List<InstallationMaterial> = emptyList(),
  val evidencePhotos: List<String> = emptyList(),
  val observations: String,
  val checklist: InstallationChecklist,
  val customerSignature: String,
  val technicianSignature: String = "",
  val signedByName: String,
  val signedByDocument: String,
)

data class WhatsAppSendResult(
  val sent: Boolean,
  val conversationId: String,
  val messageId: String,
)

data class ChatConversation(
  val id: String,
  val customerId: String,
  val contactName: String,
  val contactPhone: String,
  val channel: String,
  val status: String,
  val lastMessage: String,
  val lastMessageAt: String,
  val unreadCount: Int,
)

data class ChatMessage(
  val id: String,
  val conversationId: String,
  val senderType: String, // CUSTOMER | AGENT | BOT | SYSTEM
  val senderName: String,
  val body: String,
  val messageType: String, // TEXT | IMAGE | VIDEO | AUDIO | DOCUMENT | STICKER
  val mediaUrl: String = "",
  val mediaName: String = "",
  val mediaMime: String = "",
  val mediaSize: Long = 0L,
  val createdAt: String,
)

data class AttendanceConfig(
  val enabled: Boolean = false,
  val defaultEntryTime: String = "08:30",
  val toleranceMinutes: Int = 10,
  val requireLocation: Boolean = false,
  val requireSelfie: Boolean = false,
  val blockOnLate: Boolean = false,
  val timezone: String = "America/Lima",
)

data class AttendanceStatus(
  val required: Boolean = false,
  val blocked: Boolean = false,
  val checkedIn: Boolean = false,
  val expectedTime: String = "",
  val config: AttendanceConfig? = null,
  val minutesLate: Int = 0,
  val recordStatus: String = "",
)

data class CustomerItem(
  val id: String,
  val code: String,
  val fullName: String,
  val documentType: String,
  val documentNumber: String,
  val status: String,
  val type: String,
  val phone: String,
  val address: String,
  val zone: String,
)

data class ReceiptItem(
  val id: String,
  val code: String,
  val periodLabel: String,
  val status: String,
  val currency: String,
  val totalCents: Int,
  val dueDate: String,
  val issuedAt: String,
)
