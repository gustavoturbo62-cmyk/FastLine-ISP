package com.fastline.app.core

import android.content.Context
import android.content.SharedPreferences
import com.fastline.app.data.UserProfile
import org.json.JSONObject

class SessionStore(context: Context) {
  private val prefs: SharedPreferences =
    context.getSharedPreferences("fastline_session_prefs", Context.MODE_PRIVATE)

  var serverDomain: String
    get() = prefs.getString(KEY_SERVER_DOMAIN, "") ?: ""
    set(value) {
      prefs.edit().putString(KEY_SERVER_DOMAIN, DomainNormalizer.normalize(value)).apply()
    }

  var accessToken: String?
    get() = prefs.getString(KEY_ACCESS_TOKEN, null)?.takeIf { it.isNotBlank() }
    set(value) {
      if (value.isNullOrBlank()) {
        prefs.edit().remove(KEY_ACCESS_TOKEN).apply()
      } else {
        prefs.edit().putString(KEY_ACCESS_TOKEN, value).apply()
      }
    }

  fun saveUser(user: UserProfile) {
    val json =
      JSONObject().apply {
        put("id", user.id)
        put("accountType", user.accountType)
        put("email", user.email)
        put("fullName", user.fullName)
        put("documentNumber", user.documentNumber)
        put("roleSlug", user.roleSlug)
        put("roleName", user.roleName)
        put("tenantId", user.tenantId ?: "")
        put("tenantName", user.tenantName ?: "")
      }
    prefs.edit().putString(KEY_USER_JSON, json.toString()).apply()
  }

  fun loadUser(): UserProfile? {
    val raw = prefs.getString(KEY_USER_JSON, null) ?: return null
    return runCatching {
      val obj = JSONObject(raw)
      UserProfile(
        id = obj.optString("id"),
        accountType = obj.optString("accountType", "staff"),
        email = obj.optString("email"),
        fullName = obj.optString("fullName"),
        documentNumber = obj.optString("documentNumber"),
        roleSlug = obj.optString("roleSlug"),
        roleName = obj.optString("roleName"),
        tenantId = obj.optString("tenantId").takeIf { it.isNotBlank() },
        tenantName = obj.optString("tenantName").takeIf { it.isNotBlank() },
      )
    }.getOrNull()
  }

  fun clearSession() {
    prefs.edit()
      .remove(KEY_ACCESS_TOKEN)
      .remove(KEY_USER_JSON)
      .apply()
  }

  companion object {
    private const val KEY_SERVER_DOMAIN = "server_domain"
    private const val KEY_ACCESS_TOKEN = "access_token"
    private const val KEY_USER_JSON = "user_json"
  }
}
