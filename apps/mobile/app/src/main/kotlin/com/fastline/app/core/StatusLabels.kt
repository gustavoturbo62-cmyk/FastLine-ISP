package com.fastline.app.core

import com.fastline.app.data.UserProfile

object StatusLabels {
  fun installation(status: String): String =
    when (status.trim().uppercase()) {
      "DRAFT" -> "Borrador"
      "SCHEDULED" -> "Programada"
      "IN_PROGRESS" -> "En curso"
      "INSTALLED" -> "Instalada"
      "COMPLETED" -> "Completada"
      "CANCELLED" -> "Cancelada"
      else -> status
    }

  fun customer(status: String): String =
    when (status.trim().uppercase()) {
      "ACTIVE" -> "Activo"
      "SUSPENDED" -> "Suspendido"
      "PENDING" -> "Pendiente"
      "INACTIVE" -> "Inactivo"
      else -> status
    }

  fun receipt(status: String): String =
    when (status.trim().uppercase()) {
      "PENDING" -> "Pendiente"
      "PAID" -> "Pagado"
      "OVERDUE" -> "Vencido"
      "VOID" -> "Anulado"
      else -> status
    }
}

fun UserProfile.hasPermission(permission: String): Boolean {
  if (roleSlug.equals("superadmin", ignoreCase = true) ||
    roleSlug.equals("tenant_admin", ignoreCase = true)
  ) {
    return true
  }
  // Standard technician permissions fallback if session was cached before permissions persistence
  if (roleSlug.equals("technician", ignoreCase = true) && permissions.isEmpty()) {
    return permission in setOf(
      "dashboard.read",
      "customers.read",
      "services.read",
      "installations.read",
      "installations.create",
      "installations.update",
      "maps.read",
      "messages.read",
      "messages.create",
    )
  }
  return permissions.any { it.equals(permission, ignoreCase = true) }
}

object PrivacyUtils {
  fun isActaClosed(status: String, isSigned: Boolean): Boolean {
    val s = status.trim().uppercase()
    return s == "CANCELLED" || s == "COMPLETED" || (s == "INSTALLED" && isSigned)
  }

  fun maskDocument(doc: String): String {
    val clean = doc.trim()
    if (clean.length <= 3) return "•••"
    return "•".repeat((clean.length - 3).coerceAtMost(6)) + clean.takeLast(3)
  }

  fun maskPhone(phone: String): String {
    val clean = phone.trim()
    if (clean.length <= 4) return "••••"
    return "•".repeat((clean.length - 4).coerceAtMost(6)) + clean.takeLast(4)
  }

  fun maskEmail(email: String): String {
    val clean = email.trim()
    val at = clean.indexOf('@')
    if (at <= 1) return "•••"
    return clean.first() + "•••" + clean.substring(at)
  }

  fun maskAddress(address: String): String {
    if (address.isBlank()) return ""
    return "Dirección protegida (acta finalizada)"
  }
}
