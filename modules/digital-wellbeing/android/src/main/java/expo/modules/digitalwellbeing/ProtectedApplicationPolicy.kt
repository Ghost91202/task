package expo.modules.digitalwellbeing

import android.app.admin.DevicePolicyManager
import android.app.role.RoleManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.os.Build
import android.provider.Settings
import android.provider.Telephony
import android.telecom.TelecomManager

// Suggestions and category hints do not determine eligibility for downloaded apps.
internal object ProtectedApplicationPolicy {
  private val recommended = setOf(
    "com.instagram.android", "com.instagram.lite", "com.instagram.barcelona",
    "com.facebook.katana", "com.facebook.lite", "com.snapchat.android",
    "com.twitter.android", "com.reddit.frontpage", "com.pinterest", "com.pinterest.twa",
    "com.zhiliaoapp.musically", "com.ss.android.ugc.trill", "com.zhiliaoapp.musically.go",
    "com.google.android.youtube", "in.mohalla.sharechat", "in.mohalla.video",
    "com.eterno.shortvideos", "com.linkedin.android", "xyz.blueskyweb.app",
    "com.tumblr", "org.joinmastodon.android"
  )
  private val manual = mapOf(
    "Messaging" to setOf("org.telegram.messenger", "org.thoughtcrime.securesms", "com.discord", "com.facebook.orca"),
    "Browsers" to setOf("org.mozilla.firefox", "com.android.chrome", "com.brave.browser", "com.sec.android.app.sbrowser", "com.opera.browser"),
    "Games" to setOf("com.supercell.clashofclans", "com.supercell.clashroyale", "com.roblox.client", "com.king.candycrushsaga", "com.mojang.minecraftpe", "com.pubg.imobile", "com.dts.freefiremax"),
    "Shopping" to setOf("com.myntra.android", "com.meesho.supply", "com.etsy.android"),
    "Streaming" to setOf("com.netflix.mediaclient", "com.hotstar.app", "com.amazon.avod.thirdpartyclient", "tv.twitch.android.app", "com.google.android.apps.youtube.music"),
    "Entertainment" to setOf("com.spotify.music", "com.soundcloud.android", "com.jio.media.ondemand"),
    "News" to setOf("com.google.android.apps.magazines", "com.bbc.news", "com.nis.app", "com.toi.reader.activities"),
    "Other" to setOf("com.goodreads", "com.duolingo", "com.wattpad", "com.coursera.android", "com.udemy.android")
  ).flatMap { (category, names) -> names.map { it to category } }.toMap()

  private val reviewedPreloads = setOf(
    "com.google.android.youtube",
    "com.facebook.katana",
    "com.android.chrome",
    "com.netflix.mediaclient",
    "com.sec.android.app.sbrowser"
  )

  // Defense-in-depth exclusion list for financial, payment, wallet, authentication,
  // security, calling, emergency, launcher, and core system packages.
  private val explicitlyProtected = setOf(
    // UPI, Payments, Wallets & Banking
    "com.google.android.apps.nbu.paisa.user",
    "com.phonepe.app",
    "in.amazon.mShop.android.shopping",
    "com.kotak811mobilebankingapp.instantsavingsupiscanandpay",
    "com.google.android.apps.walletnfcrel",
    "com.google.android.apps.nbu.paisa.user.beta",
    "com.samsung.android.authfw",
    "com.android.credentials",
    "com.microsoft.authenticator",
    "net.one97.paytm",
    "in.org.npci.upiapp",
    "com.samsung.android.spay",
    "com.samsung.android.spaymini",
    "com.dreamplug.androidapp",
    "com.mobikwik_new",
    "com.freecharge.android",
    "com.sbi.lotusintouch",
    "com.sbi.SBIFreedomPlus",
    "com.snapwork.hdfc",
    "com.csam.icici.bank.imobile",
    "com.axis.mobile",
    "com.msf.kbank.mobile",
    "com.paypal.android.p2pmobile",
    "com.whatsapp",
    "com.whatsapp.w4b",
    // Authentication & Password Managers
    "com.google.android.apps.authenticator2",
    "com.azure.authenticator",
    "com.authy.authy",
    "com.x8bit.bitwarden",
    "com.onepassword.android",
    "com.lastpass.lpandroid",
    "com.dashlane",
    "com.kunzisoft.keepass.free",
    // Core System, Calling, Emergency, Settings, Security & Launchers
    "android",
    "com.android.systemui",
    "com.android.phone",
    "com.android.dialer",
    "com.google.android.dialer",
    "com.samsung.android.dialer",
    "com.samsung.android.incallui",
    "com.android.server.telecom",
    "com.android.emergency",
    "com.android.permissioncontroller",
    "com.google.android.permissioncontroller",
    "com.android.settings",
    "com.samsung.android.settings",
    "com.android.packageinstaller",
    "com.google.android.packageinstaller",
    "com.samsung.android.packageinstaller",
    "com.google.android.gms",
    "com.android.vending",
    "com.samsung.android.lool",
    "com.sec.android.app.launcher",
    "com.samsung.android.app.launcher",
    "com.google.android.apps.nexuslauncher",
    "com.android.launcher",
    "com.android.launcher3"
  )

  private val protectedPrefixes = listOf(
    "com.google.android.inputmethod",
    "com.android.inputmethod",
    "com.samsung.android.honeyboard",
    "com.samsung.android.knox",
    "com.samsung.android.settings",
    "com.android.settings"
  )

  fun category(info: ApplicationInfo): String {
    val name = info.packageName
    if (isRecommended(name)) return "Social"
    manual[name]?.let { return it }
    return when (info.category) {
      ApplicationInfo.CATEGORY_GAME -> "Games"
      ApplicationInfo.CATEGORY_AUDIO, ApplicationInfo.CATEGORY_VIDEO -> "Entertainment"
      ApplicationInfo.CATEGORY_SOCIAL -> "Social"
      ApplicationInfo.CATEGORY_NEWS -> "News"
      ApplicationInfo.CATEGORY_PRODUCTIVITY -> "Productivity"
      else -> "Other"
    }
  }
  fun isRecommended(name: String) = name in recommended && !isExplicitlyProtected(name)
  fun isExplicitlyProtected(name: String) =
    name in explicitlyProtected || protectedPrefixes.any { name.startsWith(it) }
  fun suggested(name: String) = !isExplicitlyProtected(name) && (name in recommended || name in manual)

  fun roles(context: Context): Set<String> {
    val result = mutableSetOf(context.packageName)
    // Also protect apps that expose financial or authentication features under unrelated names.
    context.packageManager.queryIntentActivities(
      Intent(Intent.ACTION_VIEW, android.net.Uri.parse("upi://pay")), 0
    ).forEach { result.add(it.activityInfo.packageName) }
    context.getSystemService(android.view.accessibility.AccessibilityManager::class.java)
      ?.installedAccessibilityServiceList?.forEach { result.add(it.resolveInfo.serviceInfo.packageName) }
    context.getSystemService(android.view.inputmethod.InputMethodManager::class.java)
      ?.inputMethodList?.forEach { result.add(it.packageName) }

    runCatching {
      context.packageManager.queryIntentActivities(
        Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0
      ).forEach { result.add(it.activityInfo.packageName) }
    }

    runCatching {
      context.getSystemService(DevicePolicyManager::class.java)?.activeAdmins.orEmpty()
        .forEach { result.add(it.packageName) }
    }

    runCatching { Telephony.Sms.getDefaultSmsPackage(context)?.let(result::add) }
    runCatching { context.getSystemService(TelecomManager::class.java)?.defaultDialerPackage?.let(result::add) }
    runCatching {
      Settings.Secure.getString(context.contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD)
        ?.substringBefore('/')?.takeIf { it.isNotBlank() }?.let(result::add)
    }
    runCatching {
      Settings.Secure.getString(context.contentResolver, "autofill_service")
        ?.substringBefore('/')?.takeIf { it.isNotBlank() }?.let(result::add)
    }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val roleManager = runCatching { context.getSystemService(RoleManager::class.java) }.getOrNull()
      if (roleManager != null) {
        val roleNames = listOf(
          RoleManager.ROLE_HOME,
          RoleManager.ROLE_DIALER,
          RoleManager.ROLE_SMS,
          RoleManager.ROLE_EMERGENCY
        )
        for (role in roleNames) {
          runCatching {
            val method = roleManager.javaClass.getMethod("getRoleHolders", String::class.java)
            @Suppress("UNCHECKED_CAST")
            (method.invoke(roleManager, role) as? List<String>)?.let(result::addAll)
          }
        }
      }
    }

    return result
  }

  fun eligible(info: ApplicationInfo, protected: Set<String>): Boolean {
    val name = info.packageName
    if (isExplicitlyProtected(name) || name in protected || !info.enabled || info.uid < 10000) return false
    // Only explicitly reviewed preloads may be selected on OEM devices.
    if (info.flags and (ApplicationInfo.FLAG_SYSTEM or ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) != 0 &&
        name !in reviewedPreloads) return false
    return Build.VERSION.SDK_INT < 24 || info.flags and ApplicationInfo.FLAG_SUSPENDED == 0
  }

  private val sensitive = Regex(
    "bank|wallet|payment|paytm|phonepe|bhim|gpay|finance|fintech|credit|debit|loans?|money|cash|authenticat|authy|duomobile|passwort|password|passkey|keychain|keepass|vault|security|emergency|dialer|launcher|keyboard|autofill|accessibility|permissioncontroller|(^|[^a-z])(upi|pay|otp|2fa|mfa|auth|sms|pin)([^a-z]|$)",
    RegexOption.IGNORE_CASE
  )
  private val sensitiveServices = setOf(
    "android.permission.BIND_ACCESSIBILITY_SERVICE", "android.permission.BIND_INPUT_METHOD",
    "android.permission.BIND_AUTOFILL_SERVICE", "android.permission.BIND_CREDENTIAL_PROVIDER_SERVICE",
    "android.permission.BIND_NFC_SERVICE", "android.permission.BIND_INCALL_SERVICE",
    "android.permission.BIND_TELECOM_CONNECTION_SERVICE", "android.permission.BIND_DEVICE_ADMIN"
  )

  fun safePackage(context: Context, name: String, protected: Set<String>): android.content.pm.PackageInfo? = runCatching {
    val pm = context.packageManager
    if (isExplicitlyProtected(name) || name in protected || sensitive.containsMatchIn(name)) return null
    val pkg = pm.getPackageInfo(name, android.content.pm.PackageManager.GET_SERVICES)
    val info = pkg.applicationInfo ?: return null
    if (!eligible(info, protected) || pkg.services.orEmpty().any { it.permission in sensitiveServices }) return null
    if (sensitive.containsMatchIn(info.loadLabel(pm).toString()) || pm.getLaunchIntentForPackage(name) == null) return null
    pkg
  }.getOrNull()

  fun stamp(context: Context, name: String, protected: Set<String>): String? =
    safePackage(context, name, protected)?.firstInstallTime?.toString()
}
