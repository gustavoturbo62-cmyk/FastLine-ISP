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

data class UserProfile(
  val id: String,
  val accountType: String,
  val email: String,
  val fullName: String,
  val documentNumber: String,
  val roleSlug: String,
  val roleName: String,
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
