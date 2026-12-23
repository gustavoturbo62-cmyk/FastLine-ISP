package com.fastline.app.data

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
          add(
            InstallationItem(
              id = obj.optString("id"),
              code = obj.optString("code", "ACT"),
              status = obj.optString("status", "DRAFT"),
              address = obj.optString("address").ifBlank { customer?.optString("address") ?: "" },
              technicianName =
                obj.optString("technicianName").ifBlank { tech?.optString("fullName") ?: "Sin asignar" },
              customerName = customer?.optString("fullName") ?: "Sin cliente",
              customerPhone = customer?.optString("phone") ?: "",
              serviceName = service?.optString("name") ?: "Plan ISP",
              routerModel = obj.optString("routerModel"),
              routerSerial = obj.optString("routerSerial"),
              installedAt = obj.optString("installedAt").take(10),
              isSigned = !obj.isNull("customerSignature") && obj.optString("customerSignature").isNotBlank(),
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

  private fun parseSession(obj: JSONObject): AuthSession {
    val token = obj.optString("accessToken")
    val userObj = obj.getJSONObject("user")
    val roleObj = userObj.optJSONObject("role")
    val tenantObj = userObj.optJSONObject("activeTenant")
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
