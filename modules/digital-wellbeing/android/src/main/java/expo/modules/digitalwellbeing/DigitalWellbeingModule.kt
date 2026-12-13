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
  override fun definition() = ModuleDefinition {
    Name("DigitalWellbeing")

    Function("hasAccessibilityAccess") {
      hasAccessibilityEnabled(requireContext())
    }

    Function("hasUsageAccess") {
      hasUsageAccess(requireContext())
    }

    Function("isIgnoringBatteryOptimizations") {
      isIgnoringBatteryOptimizations(requireContext())
    }

    Function("getPermissionHealth") {
      val context = requireContext()
      val accessibilityEnabled = hasAccessibilityEnabled(context)
      val prefs = context.getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
      mapOf(
        "accessibilityEnabled" to accessibilityEnabled,
        "accessibilityConnected" to (accessibilityEnabled && FocusRestrictionAccessibilityService.isServiceConnected),
        "accessibilityConsent" to prefs.getBoolean("accessibility_consent", false),
        "usageAccessEnabled" to hasUsageAccess(context),
        "notificationEnabled" to hasNotificationPermission(context),
        "ignoringBatteryOptimizations" to isIgnoringBatteryOptimizations(context),
        "exactAlarmAccess" to hasExactAlarmAccess(context)
      )
    }

    Function("setAccessibilityConsent") { consented: Boolean ->
      requireContext()
        .getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
        .edit()
        .putBoolean("accessibility_consent", consented)
        .apply()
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

    Function("setBlockingRules") { blockedPackages: List<String>, schedulesJson: String, dailyLimitsJson: String, temporaryBlocksJson: String ->
      requireContext()
        .getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
        .edit()
        .putStringSet("blocked_packages", blockedPackages.toSet())
        .putString("schedules_json", schedulesJson)
        .putString("daily_limits_json", dailyLimitsJson)
        .putString("temporary_blocks_json", temporaryBlocksJson)
        .apply()
    }

    Function("setStrictFocusUntil") { untilTimestamp: Double ->
      requireContext()
        .getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
        .edit()
        .putLong("strict_focus_until", untilTimestamp.toLong())
        .apply()
    }

    Function("setDetoxUntil") { untilTimestamp: Double ->
      requireContext()
        .getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
        .edit()
        .putLong("detox_until", untilTimestamp.toLong())
        .apply()
    }

    Function("setTemporaryException") { packageName: String, untilTimestamp: Double ->
      val prefs = requireContext().getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
      val current = try {
        JSONObject(prefs.getString("temporary_exceptions_json", "{}") ?: "{}")
      } catch (_: Exception) {
        JSONObject()
      }
      val until = untilTimestamp.toLong()
      if (until > System.currentTimeMillis()) {
        current.put(packageName, until)
      } else {
        current.remove(packageName)
      }
      prefs.edit().putString("temporary_exceptions_json", current.toString()).apply()
    }

    Function("emergencyExitFocus") {
      requireContext()
        .getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
        .edit()
        .putLong("strict_focus_until", 0L)
        .putLong("detox_until", 0L)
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

      if (System.currentTimeMillis() - timestamp > 30_000L) {
        return@Function null
      }

      mapOf(
        "packageName" to pkg,
        "label" to label,
        "reason" to reason,
        "ruleLabel" to ruleLabel,
        "remainingMillis" to remainingMillis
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

      val bytes = Base64.decode(base64Data, Base64.DEFAULT)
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
      val bytes = Base64.decode(base64Data, Base64.DEFAULT)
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
      val packageManager = context.packageManager
      val launcherIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      val iconDir = File(context.cacheDir, "app_icons").apply { if (!exists()) mkdirs() }

      packageManager.queryIntentActivities(launcherIntent, 0)
        .mapNotNull { resolveInfo ->
          val activityInfo = resolveInfo.activityInfo ?: return@mapNotNull null
          val packageName = activityInfo.packageName ?: return@mapNotNull null
          if (FocusRestrictionAccessibilityService.isEssentialSystemPackage(context, packageName)) {
            return@mapNotNull null
          }
          val label = resolveInfo.loadLabel(packageManager)?.toString()?.trim().orEmpty()
          if (label.isEmpty()) return@mapNotNull null

          val iconUri = getOrCacheAppIconUri(packageManager, iconDir, packageName, resolveInfo.loadIcon(packageManager))
          mapOf(
            "packageName" to packageName,
            "label" to label,
            "iconUri" to iconUri
          )
        }
        .distinctBy { it["packageName"] }
        .sortedBy { (it["label"] as? String).orEmpty().lowercase() }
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
          acc.foregroundMillis >= 60_000L && !FocusRestrictionAccessibilityService.isEssentialSystemPackage(context, pkg)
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
    drawable: Drawable?
  ): String? {
    val safeName = packageName.replace(Regex("[^a-zA-Z0-9._-]"), "_")
    val outFile = File(iconDir, "$safeName.png")
    if (outFile.exists() && outFile.length() > 0L) {
      return Uri.fromFile(outFile).toString()
    }
    val d = drawable ?: try {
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
    val targetComponent = ComponentName(context, FocusRestrictionAccessibilityService::class.java)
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
