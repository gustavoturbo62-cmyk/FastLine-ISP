package com.fastline.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.fastline.app.core.SessionStore
import com.fastline.app.data.ApiResult
import com.fastline.app.data.AttendanceStatus
import com.fastline.app.data.FastlineApiClient
import com.fastline.app.data.ServerBranding
import com.fastline.app.data.UserProfile
import com.fastline.app.ui.screens.AttendanceGateScreen
import com.fastline.app.ui.screens.ChatScreen
import com.fastline.app.ui.screens.CustomerHomeScreen
import com.fastline.app.ui.screens.InstallationDetailScreen
import com.fastline.app.ui.screens.LoginScreen
import com.fastline.app.ui.screens.ServerConfigScreen
import com.fastline.app.ui.screens.StaffHomeScreen
import com.fastline.app.ui.screens.TechnicianHomeScreen
import com.fastline.app.ui.theme.FASTLINETheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()
    setContent { FastlineRootApp() }
  }
}

@Composable
private fun FastlineRootApp() {
  val context = LocalContext.current
  val sessionStore = remember { SessionStore(context) }
  val scope = rememberCoroutineScope()

  var serverDomain by remember { mutableStateOf(sessionStore.serverDomain) }
  var editingServer by remember { mutableStateOf(serverDomain.isBlank()) }
  var accessToken by remember { mutableStateOf(sessionStore.accessToken) }
  var currentUser by remember { mutableStateOf<UserProfile?>(sessionStore.loadUser()) }
  var branding by remember { mutableStateOf(sessionStore.loadBranding()) }
  var faviconBitmap by remember { mutableStateOf<Bitmap?>(sessionStore.loadFaviconBitmap()) }
  var selectedInstallationId by remember { mutableStateOf<String?>(null) }
  var openSelectedOnChat by remember { mutableStateOf(false) }

  // HR Attendance Gate state
  var checkingAttendance by remember { mutableStateOf(false) }
  var attendanceStatus by remember { mutableStateOf<AttendanceStatus?>(null) }

  fun syncServerBranding(domain: String) {
    if (domain.isBlank()) return
    scope.launch {
      when (val res = FastlineApiClient.fetchBootstrapConfig(domain)) {
        is ApiResult.Success -> {
          val fetched = res.data
          sessionStore.saveBranding(fetched)
          branding = fetched
          val bytes = FastlineApiClient.downloadFaviconBytes(domain, fetched.faviconUrl)
          if (bytes != null) {
            sessionStore.saveFaviconBytes(bytes)
            faviconBitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
          }
        }
        is ApiResult.Error -> Unit
      }
    }
  }

  fun checkAttendance(domain: String, token: String, user: UserProfile) {
    val shouldCheck =
      user.accountType != "customer" &&
        !user.roleSlug.equals("customer", ignoreCase = true) &&
        !user.roleSlug.equals("superadmin", ignoreCase = true)
    if (!shouldCheck) {
      attendanceStatus = AttendanceStatus(required = false, blocked = false)
      checkingAttendance = false
      return
    }
    checkingAttendance = true
    scope.launch {
      when (val res = FastlineApiClient.fetchAttendanceStatus(domain, token)) {
        is ApiResult.Success -> attendanceStatus = res.data
        is ApiResult.Error -> {
          // Fail-open if endpoint unreachable to avoid unexpected lockout
          attendanceStatus = AttendanceStatus(required = false, blocked = false)
        }
      }
      checkingAttendance = false
    }
  }

  fun logout() {
    sessionStore.clearSession()
    accessToken = null
    currentUser = null
    selectedInstallationId = null
    attendanceStatus = null
    checkingAttendance = false
  }

  LaunchedEffect(serverDomain) {
    if (serverDomain.isNotBlank()) {
      syncServerBranding(serverDomain)
    }
  }

  LaunchedEffect(serverDomain, accessToken, currentUser?.id) {
    val tok = accessToken
    val usr = currentUser
    if (serverDomain.isNotBlank() && !tok.isNullOrBlank() && usr != null) {
      checkAttendance(serverDomain, tok, usr)
    }
  }

  FASTLINETheme(
    branding = branding,
    faviconBitmap = faviconBitmap,
  ) {
    Surface(
      modifier = Modifier.fillMaxSize(),
      color = MaterialTheme.colorScheme.background,
    ) {
      val usr = currentUser
      val tok = accessToken
      val att = attendanceStatus

      when {
        editingServer || serverDomain.isBlank() -> {
          ServerConfigScreen(
            initialDomain = serverDomain,
            canCancel = serverDomain.isNotBlank(),
            onBrandingLoaded = { testedDomain ->
              syncServerBranding(testedDomain)
            },
            onSaveDomain = { newDomain ->
              val domainChanged = newDomain != serverDomain
              sessionStore.serverDomain = newDomain
              serverDomain = newDomain
              if (domainChanged) {
                logout()
                sessionStore.clearBranding()
                branding = ServerBranding()
                faviconBitmap = null
              }
              syncServerBranding(newDomain)
              editingServer = false
            },
            onCancel = {
              editingServer = false
            },
          )
        }

        tok.isNullOrBlank() || usr == null -> {
          LoginScreen(
            domain = serverDomain,
            onChangeDomain = { editingServer = true },
            onAuthenticated = { session ->
              sessionStore.accessToken = session.accessToken
              sessionStore.saveUser(session.user)
              accessToken = session.accessToken
              currentUser = session.user
              attendanceStatus = null
            },
          )
        }

        usr.accountType == "customer" || usr.roleSlug.equals("customer", ignoreCase = true) -> {
          CustomerHomeScreen(
            domain = serverDomain,
            token = tok,
            user = usr,
            onChangeDomain = { editingServer = true },
            onLogout = { logout() },
          )
        }

        checkingAttendance || att == null -> {
          Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
          }
        }

        att.required || att.blocked -> {
          AttendanceGateScreen(
            domain = serverDomain,
            token = tok,
            user = usr,
            status = att,
            onRefreshStatus = { checkAttendance(serverDomain, tok, usr) },
            onUnlockedOrCheckedIn = {
              attendanceStatus = AttendanceStatus(required = false, blocked = false, checkedIn = true)
            },
            onLogout = { logout() },
          )
        }

        selectedInstallationId != null && openSelectedOnChat -> {
          ChatScreen(
            domain = serverDomain,
            token = tok,
            installationId = selectedInstallationId!!,
            onBack = {
              selectedInstallationId = null
              openSelectedOnChat = false
            },
          )
        }

        selectedInstallationId != null -> {
          InstallationDetailScreen(
            domain = serverDomain,
            token = tok,
            user = usr,
            installationId = selectedInstallationId!!,
            onBack = {
              selectedInstallationId = null
              openSelectedOnChat = false
            },
            onUpdated = {},
          )
        }

        usr.roleSlug.equals("technician", ignoreCase = true) -> {
          TechnicianHomeScreen(
            domain = serverDomain,
            token = tok,
            user = usr,
            onOpenInstallation = { id, openChat ->
              openSelectedOnChat = openChat
              selectedInstallationId = id
            },
            onChangeDomain = { editingServer = true },
            onLogout = { logout() },
          )
        }

        else -> {
          StaffHomeScreen(
            domain = serverDomain,
            token = tok,
            user = usr,
            onOpenInstallation = { id ->
              openSelectedOnChat = false
              selectedInstallationId = id
            },
            onChangeDomain = { editingServer = true },
            onLogout = { logout() },
          )
        }
      }
    }
  }
}
