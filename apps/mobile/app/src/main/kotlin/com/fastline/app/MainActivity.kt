package com.fastline.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.fastline.app.core.SessionStore
import com.fastline.app.data.UserProfile
import com.fastline.app.ui.screens.CustomerHomeScreen
import com.fastline.app.ui.screens.LoginScreen
import com.fastline.app.ui.screens.ServerConfigScreen
import com.fastline.app.ui.screens.StaffHomeScreen
import com.fastline.app.ui.theme.FASTLINETheme

class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()
    setContent {
      FASTLINETheme {
        Surface(
          modifier = Modifier.fillMaxSize(),
          color = MaterialTheme.colorScheme.background,
        ) {
          FastlineRootApp()
        }
      }
    }
  }
}

@Composable
private fun FastlineRootApp() {
  val context = LocalContext.current
  val sessionStore = remember { SessionStore(context) }

  var serverDomain by remember { mutableStateOf(sessionStore.serverDomain) }
  var editingServer by remember { mutableStateOf(serverDomain.isBlank()) }
  var accessToken by remember { mutableStateOf(sessionStore.accessToken) }
  var currentUser by remember { mutableStateOf<UserProfile?>(sessionStore.loadUser()) }

  when {
    editingServer || serverDomain.isBlank() -> {
      ServerConfigScreen(
        initialDomain = serverDomain,
        canCancel = serverDomain.isNotBlank(),
        onSaveDomain = { newDomain ->
          val domainChanged = newDomain != serverDomain
          sessionStore.serverDomain = newDomain
          serverDomain = newDomain
          if (domainChanged) {
            sessionStore.clearSession()
            accessToken = null
            currentUser = null
          }
          editingServer = false
        },
        onCancel = {
          editingServer = false
        },
      )
    }

    accessToken.isNullOrBlank() || currentUser == null -> {
      LoginScreen(
        domain = serverDomain,
        onChangeDomain = { editingServer = true },
        onAuthenticated = { session ->
          sessionStore.accessToken = session.accessToken
          sessionStore.saveUser(session.user)
          accessToken = session.accessToken
          currentUser = session.user
        },
      )
    }

    currentUser!!.accountType == "customer" -> {
      CustomerHomeScreen(
        domain = serverDomain,
        token = accessToken!!,
        user = currentUser!!,
        onChangeDomain = { editingServer = true },
        onLogout = {
          sessionStore.clearSession()
          accessToken = null
          currentUser = null
        },
      )
    }

    else -> {
      StaffHomeScreen(
        domain = serverDomain,
        token = accessToken!!,
        user = currentUser!!,
        onChangeDomain = { editingServer = true },
        onLogout = {
          sessionStore.clearSession()
          accessToken = null
          currentUser = null
        },
      )
    }
  }
}
