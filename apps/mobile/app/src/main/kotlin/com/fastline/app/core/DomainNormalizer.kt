package com.fastline.app.core

object DomainNormalizer {
  private val DOMAIN_REGEX = Regex("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+(:[0-9]{1,5})?$")
  private val LOCALHOST_OR_IP_REGEX = Regex("^(localhost|\\d{1,3}(\\.\\d{1,3}){3})(:[0-9]{1,5})?$")

  /**
   * Normalizes user input so only the clean domain (without https://, http:// or path) is stored.
   */
  fun normalize(raw: String): String {
    var value = raw.trim().lowercase()
    value = value.removePrefix("https://").removePrefix("http://")
    // Remove any accidental path, query or fragment
    val slashIdx = value.indexOfFirst { it == '/' || it == '?' || it == '#' }
    if (slashIdx >= 0) {
      value = value.substring(0, slashIdx)
    }
    return value.trim().trimEnd('.')
  }

  fun isValid(raw: String): Boolean {
    val clean = normalize(raw)
    if (clean.isEmpty()) return false
    return DOMAIN_REGEX.matches(clean) || LOCALHOST_OR_IP_REGEX.matches(clean)
  }

  fun apiBaseUrl(rawDomain: String): String {
    val domain = normalize(rawDomain)
    return "https://$domain/admin/api"
  }

  fun displayOrigin(rawDomain: String): String {
    val domain = normalize(rawDomain)
    return "https://$domain"
  }
}
