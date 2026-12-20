package expo.modules.digitalwellbeing

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.AlarmManager
import android.app.AppOpsManager
import android.app.NotificationManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.ContentValues
import android.content.Context
import android.content.BroadcastReceiver
import android.content.pm.PackageManager
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.PowerManager
import android.os.Process
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.view.accessibility.AccessibilityManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.Calendar

class DigitalWellbeingModule : Module() {
  private var capture: expo.modules.kotlin.Promise? = null
  private val metadata = android.util.LruCache<String, String>(128)
  private val packagesChanged = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (intent.action != Intent.ACTION_PACKAGE_REMOVED || !intent.getBooleanExtra(Intent.EXTRA_REPLACING, false)) {
        sendEvent("appsChanged", emptyMap<String, Any>())
      }
    }
  }

  override fun definition() = ModuleDefinition {
    Name("DigitalWellbeing")

    Events("appsChanged")

    // Delegate capture to the system camera. Keep only the returned preview in memory.
    AsyncFunction("workspacePreview") { promise: expo.modules.kotlin.Promise ->
      val activity = appContext.currentActivity
      if (activity == null) promise.resolve(null) else activity.runOnUiThread {
        if (capture != null) promise.resolve(null) else {
          capture = promise
          runCatching { activity.startActivityForResult(Intent(MediaStore.ACTION_IMAGE_CAPTURE), 7314) }
            .onFailure { capture = null; promise.resolve(null) }
        }
      }
    }
    OnActivityResult { _, result ->
      if (result.requestCode == 7314) {
        val pending = capture
        capture = null
        val preview = runCatching {
          if (result.resultCode != android.app.Activity.RESULT_OK) return@runCatching null
          @Suppress("DEPRECATION")
          val image = result.data?.extras?.get("data") as? Bitmap ?: return@runCatching null
          val bytes = java.io.ByteArrayOutputStream()
          image.compress(Bitmap.CompressFormat.JPEG, 76, bytes)
          if (bytes.size() > 300000) null else "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
        }.getOrNull()
        pending?.resolve(preview)
      }
    }

    AsyncFunction("studyArea") { promise: expo.modules.kotlin.Promise ->
      val context = requireContext()
      if (Build.VERSION.SDK_INT < 30 || context.checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
        promise.resolve(null)
        return@AsyncFunction
      }
      val manager = context.getSystemService(Context.LOCATION_SERVICE) as android.location.LocationManager
      val cancel = android.os.CancellationSignal()
      val handler = android.os.Handler(android.os.Looper.getMainLooper())
      val timeout = Runnable { cancel.cancel(); promise.resolve(null) }
      handler.postDelayed(timeout, 10000)
      try {
        manager.getCurrentLocation(android.location.LocationManager.NETWORK_PROVIDER, cancel, context.mainExecutor) { loc ->
          if (!cancel.isCanceled) {
            handler.removeCallbacks(timeout)
            // A coarse grid is only used for matching. No location history leaves the device.
            val area = loc?.let { kotlin.math.floor(it.latitude * 25).toInt().toString() + "/" +
              kotlin.math.floor(it.longitude * 25).toInt() }
            promise.resolve(area)
          }
        }
      } catch (_: Exception) {
        handler.removeCallbacks(timeout)
        promise.resolve(null)
      }
    }
    OnStartObserving {
      ContextCompat.registerReceiver(requireContext(), packagesChanged, IntentFilter().apply {
        addAction(Intent.ACTION_PACKAGE_ADDED)
        addAction(Intent.ACTION_PACKAGE_REMOVED)
        addAction(Intent.ACTION_PACKAGE_CHANGED)
        addDataScheme("package")
      }, ContextCompat.RECEIVER_NOT_EXPORTED)
    }
    OnStopObserving { runCatching { requireContext().unregisterReceiver(packagesChanged) } }

    Function("setShieldOwner") { owner: String ->
      val prefs = Shield.prefs(requireContext())
      if (prefs.getString("shield_owner", null) != owner) {
        Shield.reset(prefs, owner)
      } else if (owner.isNotBlank() && !BuildConfig.ADVANCED_SHIELD && prefs.getBoolean("smart_enabled",false)) {
        // A package replacement stops the service. Recover once on the next visible
        // launch for the same owner, without changing breaks, rules or consent.
        val activity = appContext.currentActivity
        activity?.runOnUiThread {
          runCatching {
            val info = activity.packageManager.getPackageInfo(activity.packageName, 0)
            if (!activity.hasWindowFocus() || activity.isFinishing ||
                prefs.getString("shield_owner","") != owner || !prefs.getBoolean("smart_enabled",false) ||
                prefs.getLong("shield_seen_update",0L) >= info.lastUpdateTime) return@runCatching
            prefs.edit().putLong("shield_seen_update",info.lastUpdateTime).apply()
            if (info.lastUpdateTime > info.firstInstallTime && !SmartShieldService.running &&
                Build.VERSION.SDK_INT >= 26 && Settings.canDrawOverlays(activity) &&
                hasUsageAccess(activity) && hasNotificationPermission(activity)) {
              activity.startForegroundService(Intent(activity,SmartShieldService::class.java))
            }
          }
        }
      }
    }

    Function("hasAccessibilityAccess") {
      hasAccessibilityEnabled(requireContext())
    }

    Function("hasUsageAccess") {
      hasUsageAccess(requireContext())
    }

    Function("isIgnoringBatteryOptimizations") {
      isIgnoringBatteryOptimizations(requireContext())
    }

    Function("openOverlaySettings") {
      val context = requireContext()
      openSettingsWithFallbacks(context, listOf(
        Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, android.net.Uri.parse("package:" + context.packageName)),
        Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)))
    }

    Function("setSmartShield") { owner: String, enabled: Boolean ->
      val context = requireContext()
      val prefs = Shield.prefs(context)
      if (BuildConfig.ADVANCED_SHIELD || owner.isBlank() || owner != prefs.getString("shield_owner", "")) return@Function false
      if (!enabled) {
        SmartShieldService.stop(context)
        return@Function true
      }
      if (!Settings.canDrawOverlays(context) || !hasUsageAccess(context) || !hasNotificationPermission(context)) return@Function false
      val updated = context.packageManager.getPackageInfo(context.packageName,0).lastUpdateTime
      prefs.edit().putBoolean("smart_enabled", true).putLong("shield_seen_update",updated).remove("shield_break").apply()
      runCatching {
        val intent = Intent(context, SmartShieldService::class.java)
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
      }.getOrNull() != null || run { SmartShieldService.stop(context); false }
    }

    AsyncFunction("getAllowanceHistory") { owner: String ->
      AllowanceLedger.history(Shield.prefs(requireContext()), owner)
    }

    Function("getPermissionHealth") {
      val context = requireContext()
      val accessibilityEnabled = hasAccessibilityEnabled(context)
      val filtered = if (BuildConfig.ADVANCED_SHIELD) Shield.filteredPackages else SmartShieldService.verified
      val prefs = context.getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
      val quick = runCatching { JSONObject(prefs.getString("temporary_blocks_json", "{}") ?: "{}") }.getOrDefault(JSONObject())
      mapOf(
        "accessibilityEnabled" to accessibilityEnabled,
        "accessibilityConnected" to (accessibilityEnabled && Shield.connected),
        "windowAvailable" to (BuildConfig.WINDOW_SHIELD && Build.VERSION.SDK_INT >= 34),
        "windowConsent" to prefs.getBoolean("window_opt_in",false),
        "windowCovers" to Shield.coveredCount,
        "smartAvailable" to (!BuildConfig.ADVANCED_SHIELD && Build.VERSION.SDK_INT >= 26),
        "smartEnabled" to prefs.getBoolean("smart_enabled", false),
        "smartRunning" to SmartShieldService.running,
        "mixedWindow" to (SmartShieldService.running && System.currentTimeMillis() - SmartShieldService.mixedAt in 0..2500),
        "allowance" to AllowanceLedger.status(prefs,System.currentTimeMillis()),
        "overlayAllowed" to Settings.canDrawOverlays(context),
        "advancedAvailable" to BuildConfig.ADVANCED_SHIELD,
        "accessibilityConsent" to prefs.getBoolean("shield_opt_in", false),
        "filterCount" to filtered.size,
        "filteredPackages" to filtered.toList(),
        "studyUntil" to Shield.studyUntil(prefs),
        "breakUntil" to prefs.getLong("shield_break", 0L),
        "detoxUntil" to Shield.countdown(context, prefs),
        "quickUntil" to quick.keys().asSequence().associateWith { quick.optLong(it) },
        "manualBlock" to prefs.getBoolean("manual_block", false),
        "lastBlock" to prefs.getLong("shield_last_block", 0L),
        "lastBlockPackage" to prefs.getString("shield_last_package", ""),
        "usageAccessEnabled" to hasUsageAccess(context),
        "notificationEnabled" to hasNotificationPermission(context),
        "ignoringBatteryOptimizations" to isIgnoringBatteryOptimizations(context),
        "exactAlarmAccess" to hasExactAlarmAccess(context)
      )
    }

    Function("setAccessibilityConsent") { consented: Boolean ->
      val prefs = Shield.prefs(requireContext())
      if (BuildConfig.WINDOW_SHIELD) {
        if (!consented || (Build.VERSION.SDK_INT >= 34 && !prefs.getString("shield_owner","").isNullOrEmpty())) {
          prefs.edit().putBoolean("window_opt_in",consented).apply()
          if (!consented) Shield.disable?.invoke()
        }
        return@Function
      }
      if (!consented) {
        Shield.reset(prefs, prefs.getString("shield_owner", "").orEmpty())
        Shield.disable?.invoke()
      } else if (BuildConfig.ADVANCED_SHIELD && !prefs.getString("shield_owner", "").isNullOrEmpty()) {
        prefs.edit().putBoolean("shield_opt_in", true).remove("shield_break").apply()
      }
    }

    Function("pauseShield") { until: Double ->
      val prefs = Shield.prefs(requireContext())
      prefs.edit().putLong("shield_break", until.toLong()).apply()
    }

    Function("openAccessibilitySettings") {
      val context = requireContext()
      openSettingsWithFallbacks(
        context,
        listOf(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
      )
    }

    Function("openAppInfoSettings") {
      val context = requireContext()
      openSettingsWithFallbacks(
        context,
        listOf(
          Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")),
          Intent(Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS)
        )
      )
    }

    Function("openNotificationSettings") {
      val context = requireContext()
      val intents = mutableListOf<Intent>()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        intents.add(
          Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        )
      }
      intents.add(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
      )
      openSettingsWithFallbacks(context, intents)
    }

    Function("openUsageAccessSettings") {
      val context = requireContext()
      val intents = mutableListOf<Intent>()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        intents.add(
          Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.parse("package:${context.packageName}"))
        )
      }
      intents.add(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
      intents.add(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
      )
      openSettingsWithFallbacks(context, intents)
    }

    Function("openBatteryOptimizationSettings") {
      val context = requireContext()
      val intents = mutableListOf<Intent>()
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        intents.add(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
      }
      intents.add(
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
      )
      openSettingsWithFallbacks(context, intents)
    }

    AsyncFunction("configureShield") { owner: String, raw: String ->
      val context = requireContext()
      val prefs = Shield.prefs(context)
      val config = runCatching { JSONObject(raw) }.getOrNull() ?: return@AsyncFunction emptyList<String>()
      val rawTargets = config.optJSONObject("targets") ?: return@AsyncFunction emptyList<String>()
      val targets = Shield.confirmed(context, rawTargets.toString())
      val packages = targets.keys().asSequence().toSet()
      val limits = JSONObject()
      val previous = runCatching {
        JSONObject(prefs.getString("temporary_blocks_json", "{}") ?: "{}")
      }.getOrDefault(JSONObject())
      val temporary = JSONObject()
      val now = System.currentTimeMillis()
      for (name in packages) {
        val limit = config.optJSONObject("limits")?.optInt(name) ?: 0
        if (limit in 1..1440) limits.put(name, limit)
        val existing = previous.optLong(name)
        val requested = config.optJSONObject("temporary")
        val until = if (requested?.has(name) == true && requested.optLong(name) == 0L) 0L
          else maxOf(existing, requested?.optLong(name) ?: 0L)
        if (until > now && until <= now + 86400000L) temporary.put(name, until)
      }
      val schedules = config.optJSONArray("schedules") ?: org.json.JSONArray()
      for (index in 0 until schedules.length()) {
        schedules.optJSONObject(index)?.put("package_names", org.json.JSONArray(packages))
      }
      if (owner.isBlank() || owner != prefs.getString("shield_owner", "")) error("Inactive Shield profile")
      run {
        prefs.edit().putInt("mindful_seconds", config.optInt("mindfulSeconds").coerceIn(0, 120))
          .putInt("group_daily", config.optInt("groupDaily").coerceIn(0, 1440))
          .putInt("group_hourly", config.optInt("groupHourly").coerceIn(0, 60))
          .putInt("open_limit", config.optInt("openLimit").coerceIn(0, 500))
          .putInt("access_daily", config.optInt("accessDaily",900).coerceIn(30,86400))
          .putInt("access_max",config.optInt("accessMax",300).coerceIn(30,1800))
          .putInt("access_requests",config.optInt("accessRequests",3).coerceIn(1,100))
          .putInt("access_cooldown",config.optInt("accessCooldown",1800).coerceIn(0,86400))
          .putBoolean("access_group",config.optBoolean("accessGroup",false))
          .putInt("shield_level", config.optInt("level", 2).coerceIn(1, 4))
          .putString("shield_targets", targets.toString())
          .putString("schedules_json", schedules.toString())
          .putString("daily_limits_json", limits.toString())
          .putString("temporary_blocks_json", temporary.toString())
          .putBoolean("manual_block", packages.isNotEmpty() && config.optBoolean("manual", false))
          .putString("shield_style", config.optString("style", "Calm"))
          .putBoolean("block_breaks", config.optBoolean("blockBreaks", false))
          .putString("subject_filter", config.optString("subject", "")).apply()
      }
      packages.toList()
    }

    Function("setStrictFocusUntil") { untilTimestamp: Double, subject: String, onBreak: Boolean ->
      Shield.prefs(requireContext()).edit()
        .putBoolean("focus_break", onBreak).putString("focus_subject", subject)
        .putLong("strict_focus_until", untilTimestamp.toLong()).apply()
    }

    Function("setDetoxUntil") { owner: String, untilTimestamp: Double ->
      val context = requireContext()
      val prefs = Shield.prefs(context)
      if (owner.isBlank() || owner != prefs.getString("shield_owner", "")) return@Function false
      Shield.setCountdown(context, untilTimestamp.toLong())
      true
    }

    Function("setTemporaryException") { packageName: String, untilTimestamp: Double ->
      val context = requireContext()
      val prefs = context.getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
      val current = try {
        JSONObject(prefs.getString("temporary_exceptions_json", "{}") ?: "{}")
      } catch (_: Exception) {
        JSONObject()
      }
      val now = System.currentTimeMillis()
      val until = untilTimestamp.toLong().coerceAtMost(now + 86_400_000L)
      if (until > now && packageName in Shield.filteredPackages &&
          !ProtectedApplicationPolicy.isExplicitlyProtected(packageName)) {
        val owner = prefs.getString("shield_owner","").orEmpty()
        AllowanceLedger.grant(prefs, owner, packageName, ((until-now+999)/1000).toInt(), Shield.filteredPackages, false)
        return@Function
      } else {
        current.remove(packageName)
      }
      prefs.edit().putString("temporary_exceptions_json", current.toString()).apply()
    }

    Function("emergencyExitFocus") {
      requireContext()
        .getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
        .edit()
        .putLong("shield_break", Long.MAX_VALUE)
        .apply()
    }

    Function("consumePendingBlockedFeedback") {
      val prefs = requireContext().getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
      val pkg = prefs.getString("pending_blocked_package", null) ?: return@Function null
      val timestamp = prefs.getLong("pending_blocked_timestamp", 0L)
      val label = prefs.getString("pending_blocked_label", pkg) ?: pkg
      val reason = prefs.getString("pending_blocked_reason", "Focus restriction active") ?: "Focus restriction active"
      val ruleLabel = prefs.getString("pending_blocked_rule", "Distraction Shield") ?: "Distraction Shield"
      val remainingMillis = prefs.getLong("pending_blocked_remaining_ms", 0L)

      prefs.edit()
        .remove("pending_blocked_package")
        .remove("pending_blocked_label")
        .remove("pending_blocked_reason")
        .remove("pending_blocked_rule")
        .remove("pending_blocked_remaining_ms")
        .remove("pending_blocked_timestamp")
        .apply()

      val age = System.currentTimeMillis() - timestamp
      if (age !in 0L..30_000L || (remainingMillis > 0 && age >= remainingMillis) ||
          pkg !in Shield.filteredPackages || !prefs.getBoolean("shield_opt_in", false)) {
        return@Function null
      }

      mapOf(
        "packageName" to pkg,
        "label" to label,
        "reason" to reason,
        "ruleLabel" to ruleLabel,
        "style" to prefs.getString("shield_style", "Calm"),
        "endsAt" to if (remainingMillis > 0) timestamp + remainingMillis else 0L,
        "remainingMillis" to (remainingMillis - age).coerceAtLeast(0L)
      )
    }

    Function("updateWidgetSnapshot") { snapshotJson: String ->
      val context = requireContext()
      context
        .getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
        .edit()
        .putString("widget_snapshot_json", snapshotJson)
        .apply()
      WidgetSnapshotStore.updateAllWidgets(context)
    }

    Function("getBlockedAttemptsCount") {
      val prefs = requireContext().getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
      val todayKey = currentDateKey()
      val storedDate = prefs.getString("blocked_attempts_date", "")
      if (storedDate == todayKey) prefs.getInt("blocked_attempts_today", 0) else 0
    }

    AsyncFunction("writeTempShareImage") { base64Data: String, fileName: String, format: String ->
      val context = requireContext()
      val dir = File(context.cacheDir, "share_cards")
      if (!dir.exists()) dir.mkdirs()
      val cutoff = System.currentTimeMillis() - 3600_000L
      dir.listFiles()?.forEach { f -> if (f.lastModified() < cutoff) f.delete() }

      val rawBase64 = base64Data.substringAfter("base64,", base64Data).trim()
      val bytes = Base64.decode(rawBase64, Base64.DEFAULT)
      val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        ?: throw IllegalArgumentException("Invalid share card image data")
      val ext = if (format.equals("jpeg", ignoreCase = true)) "jpg" else "png"
      val compressFmt = if (ext == "jpg") Bitmap.CompressFormat.JPEG else Bitmap.CompressFormat.PNG
      val outFile = File(dir, "$fileName.$ext")
      FileOutputStream(outFile).use { stream ->
        bitmap.compress(compressFmt, 94, stream)
      }
      Uri.fromFile(outFile).toString()
    }

    AsyncFunction("saveGalleryShareImage") { base64Data: String, fileName: String, format: String ->
      val context = requireContext()
      val rawBase64 = base64Data.substringAfter("base64,", base64Data).trim()
      val bytes = Base64.decode(rawBase64, Base64.DEFAULT)
      val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        ?: throw IllegalArgumentException("Invalid share card image data")
      val ext = if (format.equals("jpeg", ignoreCase = true)) "jpg" else "png"
      val mime = if (ext == "jpg") "image/jpeg" else "image/png"
      val compressFmt = if (ext == "jpg") Bitmap.CompressFormat.JPEG else Bitmap.CompressFormat.PNG

      val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, "$fileName.$ext")
        put(MediaStore.Images.Media.MIME_TYPE, mime)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          put(MediaStore.Images.Media.RELATIVE_PATH, "${Environment.DIRECTORY_PICTURES}/7ask")
        }
      }
      val uri = context.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
        ?: throw IllegalStateException("Could not save image to gallery")
      context.contentResolver.openOutputStream(uri)?.use { stream ->
        bitmap.compress(compressFmt, 94, stream)
      }
      uri.toString()
    }

    AsyncFunction("getInstalledApps") {
      val context = requireContext()
      val pm = context.packageManager
      val roles = ProtectedApplicationPolicy.roles(context)
      val prefs = Shield.prefs(context)
      val activeTargets = if (!BuildConfig.ADVANCED_SHIELD) SmartShieldService.verified else if (prefs.getBoolean("shield_opt_in", false)) {
        runCatching {
          JSONObject(prefs.getString("shield_targets", "{}") ?: "{}").keys().asSequence().toSet()
        }.getOrDefault(emptySet())
      } else {
        emptySet()
      }
      val usage = if (hasUsageAccess(context)) runCatching {
        computeUsageFromEvents(context, null, startOfLocalDayMillis(0), System.currentTimeMillis())
      }.getOrNull() else null
      val launcher = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      pm.queryIntentActivities(launcher, 0).distinctBy { it.activityInfo.packageName }
        .mapNotNull { item ->
          val info = item.activityInfo.applicationInfo
          val name = info.packageName
          if (!ProtectedApplicationPolicy.eligible(info, roles)) return@mapNotNull null
          val pkg = ProtectedApplicationPolicy.safePackage(context, name, roles) ?: return@mapNotNull null
          val cacheKey = "$name:${pkg.lastUpdateTime}:${context.resources.configuration.locales}"
          val label = metadata.get(cacheKey) ?: info.loadLabel(pm).toString().also { metadata.put(cacheKey, it) }
          mapOf(
            "packageName" to name, "label" to label, "eligible" to true,
            "restricted" to (name in activeTargets),
            "stamp" to pkg.firstInstallTime.toString(),
            "category" to ProtectedApplicationPolicy.category(info),
            "usageMillis" to usage?.let { it[name]?.foregroundMillis ?: 0L },
            "lastUsed" to usage?.get(name)?.lastUsed,
            "launches" to usage?.get(name)?.launches,
            "androidCategory" to if (Build.VERSION.SDK_INT >= 26) info.category else -1,
            "recommended" to ProtectedApplicationPolicy.isRecommended(name)
          )
        }.sortedBy { it["label"].toString().lowercase() }
    }

    AsyncFunction("getAppIcon") { name: String ->
      if (ProtectedApplicationPolicy.isExplicitlyProtected(name)) return@AsyncFunction null
      val context = requireContext()
      val pm = context.packageManager
      val dir = File(context.cacheDir, "app_icons").apply { mkdirs() }
      val updated = runCatching { pm.getPackageInfo(name, 0).lastUpdateTime }.getOrNull() ?: return@AsyncFunction null
      getOrCacheAppIconUri(pm, dir, name, updated)
    }

    AsyncFunction("todayUsage") { names: List<String> ->
      val context = requireContext()
      if (!hasUsageAccess(context)) return@AsyncFunction null
      val usage = computeUsageFromEvents(context, null, startOfLocalDayMillis(0), System.currentTimeMillis())
      val selected = names.toSet()
      val rows = usage.filterKeys { it in selected || ProtectedApplicationPolicy.suggested(it) }
        .entries.sortedByDescending { it.value.foregroundMillis }
        .filterIndexed { index, entry -> index < 4 || entry.key in selected }
        .map { (name, stats) ->
          val label = runCatching {
            val pm = context.packageManager
            pm.getApplicationLabel(pm.getApplicationInfo(name, 0)).toString()
          }.getOrDefault(name)
          mapOf("label" to label, "packageName" to name,
            "foregroundMillis" to stats.foregroundMillis, "launches" to stats.launches)
        }
      mapOf("total" to usage.values.sumOf { it.foregroundMillis }, "rows" to rows)
    }

    AsyncFunction("getDailyUsage") { packageNames: List<String> ->
      val context = requireContext()
      if (!hasUsageAccess(context) || packageNames.isEmpty()) return@AsyncFunction emptyList<Map<String, Any>>()

      val startOfDay = startOfLocalDayMillis(0)
      val endOfDay = System.currentTimeMillis()
      val requestedPackages = packageNames.toSet()
      val usageMap = computeUsageFromEvents(context, requestedPackages, startOfDay, endOfDay)

      requestedPackages.map { pkg ->
        val stats = usageMap[pkg]
        mapOf(
          "packageName" to pkg,
          "foregroundMillis" to (stats?.foregroundMillis ?: 0L),
          "launches" to (stats?.launches ?: 0)
        )
      }
    }

    AsyncFunction("getMostUsedApps") { days: Int ->
      val context = requireContext()
      if (!hasUsageAccess(context)) return@AsyncFunction emptyList<Map<String, Any>>()

      val clampedDays = days.coerceIn(1, 30)
      val startMillis = startOfLocalDayMillis(-(clampedDays - 1))
      val endMillis = System.currentTimeMillis()
      val usageMap = computeUsageFromEvents(context, null, startMillis, endMillis)
      val pm = context.packageManager

      usageMap.entries
        .filter { (pkg, acc) ->
          acc.foregroundMillis >= 60_000L && pkg != context.packageName && ProtectedApplicationPolicy.suggested(pkg)
        }
        .sortedByDescending { it.value.foregroundMillis }
        .take(20)
        .map { (pkg, acc) ->
          val label = try {
            pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
          } catch (_: Exception) {
            pkg
          }
          mapOf(
            "packageName" to pkg,
            "label" to label,
            "foregroundMillis" to acc.foregroundMillis,
            "launches" to acc.launches
          )
        }
    }
  }

  private data class PackageUsageAccumulator(
    var foregroundMillis: Long = 0L,
    var launches: Int = 0,
    var lastUsed: Long = 0L,
    var activeStartMillis: Long? = null,
    var sawAnyEvent: Boolean = false
  )

  private fun startOfLocalDayMillis(dayOffset: Int): Long {
    return Calendar.getInstance().apply {
      add(Calendar.DAY_OF_MONTH, dayOffset)
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }.timeInMillis
  }

  private fun currentDateKey(): String = Calendar.getInstance().let { calendar ->
    "%04d-%02d-%02d".format(
      calendar.get(Calendar.YEAR),
      calendar.get(Calendar.MONTH) + 1,
      calendar.get(Calendar.DAY_OF_MONTH)
    )
  }

  private fun computeUsageFromEvents(
    context: Context,
    requestedPackages: Set<String>?,
    startMillis: Long,
    endMillis: Long
  ): Map<String, PackageUsageAccumulator> {
    val usageManager = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val events = usageManager.queryEvents(startMillis, endMillis)
    val accumulators = if (requestedPackages != null) {
      requestedPackages.associateWith { PackageUsageAccumulator() }.toMutableMap()
    } else {
      HashMap()
    }
    val event = UsageEvents.Event()

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val pkg = event.packageName ?: continue
      if (requestedPackages != null && pkg !in requestedPackages) continue
      val acc = accumulators.getOrPut(pkg) { PackageUsageAccumulator() }

      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> {
          acc.sawAnyEvent = true
          acc.lastUsed = event.timeStamp
          acc.launches += 1
          if (acc.activeStartMillis == null) {
            acc.activeStartMillis = event.timeStamp
          }
        }
        UsageEvents.Event.ACTIVITY_PAUSED, UsageEvents.Event.ACTIVITY_STOPPED -> {
          val started = acc.activeStartMillis
          if (started != null && event.timeStamp >= started) {
            acc.foregroundMillis += (event.timeStamp - started)
          } else if (!acc.sawAnyEvent && event.timeStamp >= startMillis) {
            acc.foregroundMillis += (event.timeStamp - startMillis)
          }
          acc.sawAnyEvent = true
          acc.activeStartMillis = null
        }
      }
    }

    for (acc in accumulators.values) {
      val started = acc.activeStartMillis
      if (started != null && endMillis >= started) {
        acc.foregroundMillis += (endMillis - started)
      }
      acc.activeStartMillis = null
    }
    return accumulators
  }

  private fun getOrCacheAppIconUri(
    packageManager: android.content.pm.PackageManager,
    iconDir: File,
    packageName: String,
    updated: Long
  ): String? {
    val safeName = packageName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
    val outFile = File(iconDir, "$safeName.png")
    if (outFile.exists() && outFile.length() > 0L && outFile.lastModified() >= updated) {
      return Uri.fromFile(outFile).toString()
    }
    val d = try {
      packageManager.getApplicationIcon(packageName)
    } catch (_: Exception) {
      return null
    }
    return try {
      val bitmap = drawableToBitmap(d, 72)
      FileOutputStream(outFile).use { stream ->
        bitmap.compress(Bitmap.CompressFormat.PNG, 90, stream)
      }
      Uri.fromFile(outFile).toString()
    } catch (_: Exception) {
      null
    }
  }

  private fun drawableToBitmap(drawable: Drawable, sizePx: Int): Bitmap {
    if (drawable is BitmapDrawable && drawable.bitmap != null) {
      return Bitmap.createScaledBitmap(drawable.bitmap, sizePx, sizePx, true)
    }
    val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    drawable.setBounds(0, 0, canvas.width, canvas.height)
    drawable.draw(canvas)
    return bitmap
  }

  private fun requireContext(): Context = requireNotNull(appContext.reactContext)

  private fun preferencesName(): String = "${requireContext().packageName}.digital_wellbeing"

  private fun hasAccessibilityEnabled(context: Context): Boolean {
    if (!BuildConfig.ADVANCED_SHIELD && !BuildConfig.WINDOW_SHIELD) return false
    val targetComponent = ComponentName(context.packageName, if (BuildConfig.WINDOW_SHIELD)
      "expo.modules.digitalwellbeing.WindowShieldService" else Shield.SERVICE)
    val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
    val enabledServices = am?.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK).orEmpty()

    val isEnabledViaManager = enabledServices.any {
      val info = it.resolveInfo?.serviceInfo ?: return@any false
      ComponentName(info.packageName, info.name) == targetComponent
    }
    if (isEnabledViaManager) return true

    val settingString = Settings.Secure.getString(
      context.contentResolver,
      Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
    ).orEmpty()

    return settingString.split(':').any { entry ->
      val trimmed = entry.trim()
      if (trimmed.isEmpty()) return@any false
      val parsed = ComponentName.unflattenFromString(trimmed)
      parsed == targetComponent
    }
  }

  private fun hasUsageAccess(context: Context): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    return appOps.checkOpNoThrow(
      AppOpsManager.OPSTR_GET_USAGE_STATS,
      Process.myUid(),
      context.packageName
    ) == AppOpsManager.MODE_ALLOWED
  }

  private fun openSettingsWithFallbacks(context: Context, intents: List<Intent>) {
    val pm = context.packageManager
    for (intent in intents) {
      try {
        val flagged = Intent(intent).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (flagged.resolveActivity(pm) != null) {
          context.startActivity(flagged)
          return
        }
      } catch (_: Exception) {}
    }
    try {
      context.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: Exception) {}
  }

  private fun hasNotificationPermission(context: Context): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED
    } else {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.areNotificationsEnabled()
    }
  }

  private fun hasExactAlarmAccess(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    return alarmManager.canScheduleExactAlarms()
  }

  private fun isIgnoringBatteryOptimizations(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
    val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
    return pm.isIgnoringBatteryOptimizations(context.packageName)
  }
}
