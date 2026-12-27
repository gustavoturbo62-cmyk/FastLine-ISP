package com.fastline.app.core

import android.content.Context
import android.content.SharedPreferences
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import com.fastline.app.data.AppearancePalette
import com.fastline.app.data.ServerBranding
import com.fastline.app.data.UserProfile
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

class SessionStore(private val context: Context) {
  private val prefs: SharedPreferences =
    context.getSharedPreferences("fastline_session_prefs", Context.MODE_PRIVATE)
  private val faviconFile: File = File(context.filesDir, "server_favicon.bin")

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
        put("permissions", JSONArray(user.permissions))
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
        permissions =
          buildList {
            val permsArr = obj.optJSONArray("permissions")
            if (permsArr != null) {
              for (i in 0 until permsArr.length()) {
                val p = permsArr.optString(i)
                if (p.isNotBlank()) add(p)
              }
            }
          },
        tenantId = obj.optString("tenantId").takeIf { it.isNotBlank() },
        tenantName = obj.optString("tenantName").takeIf { it.isNotBlank() },
      )
    }.getOrNull()
  }

  fun saveBranding(branding: ServerBranding) {
    val app = branding.appearance
    val json =
      JSONObject().apply {
        put("tradeName", branding.tradeName)
        put("legalName", branding.legalName)
        put("faviconUrl", branding.faviconUrl ?: "")
        put("logoLightUrl", branding.logoLightUrl ?: "")
        put("logoDarkUrl", branding.logoDarkUrl ?: "")
        put("supportEmail", branding.supportEmail ?: "")
        put("phone", branding.phone ?: "")
        put("currency", branding.currency)
        put(
          "appearance",
          JSONObject().apply {
            put("defaultThemeMode", app.defaultThemeMode)
            put("lightPrimaryColor", app.lightPrimaryColor)
            put("lightPrimaryForeground", app.lightPrimaryForeground)
            put("lightSecondaryColor", app.lightSecondaryColor)
            put("lightAccentColor", app.lightAccentColor)
            put("lightDangerColor", app.lightDangerColor)
            put("lightBackgroundColor", app.lightBackgroundColor)
            put("lightSurfaceColor", app.lightSurfaceColor)
            put("darkPrimaryColor", app.darkPrimaryColor)
            put("darkPrimaryForeground", app.darkPrimaryForeground)
            put("darkSecondaryColor", app.darkSecondaryColor)
            put("darkAccentColor", app.darkAccentColor)
            put("darkDangerColor", app.darkDangerColor)
            put("darkBackgroundColor", app.darkBackgroundColor)
            put("darkSurfaceColor", app.darkSurfaceColor)
          },
        )
      }
    prefs.edit().putString(KEY_BRANDING_JSON, json.toString()).apply()
  }

  fun loadBranding(): ServerBranding {
    val raw = prefs.getString(KEY_BRANDING_JSON, null) ?: return ServerBranding()
    return runCatching {
      val obj = JSONObject(raw)
      val app = obj.optJSONObject("appearance") ?: JSONObject()
      ServerBranding(
        tradeName = obj.optString("tradeName", "FASTLINE").ifBlank { "FASTLINE" },
        legalName = obj.optString("legalName", "FASTLINE").ifBlank { "FASTLINE" },
        faviconUrl = obj.optString("faviconUrl").takeIf { it.isNotBlank() },
        logoLightUrl = obj.optString("logoLightUrl").takeIf { it.isNotBlank() },
        logoDarkUrl = obj.optString("logoDarkUrl").takeIf { it.isNotBlank() },
        supportEmail = obj.optString("supportEmail").takeIf { it.isNotBlank() },
        phone = obj.optString("phone").takeIf { it.isNotBlank() },
        currency = obj.optString("currency", "PEN").ifBlank { "PEN" },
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
    }.getOrDefault(ServerBranding())
  }

  fun saveFaviconBytes(bytes: ByteArray?) {
    runCatching {
      if (bytes == null || bytes.isEmpty()) {
        if (faviconFile.exists()) faviconFile.delete()
      } else {
        faviconFile.writeBytes(bytes)
      }
    }
  }

  fun loadFaviconBitmap(): Bitmap? =
    runCatching {
      if (!faviconFile.exists()) return null
      val bytes = faviconFile.readBytes()
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
    }.getOrNull()

  fun clearBranding() {
    prefs.edit().remove(KEY_BRANDING_JSON).apply()
    runCatching { if (faviconFile.exists()) faviconFile.delete() }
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
    private const val KEY_BRANDING_JSON = "branding_json"
  }
}
