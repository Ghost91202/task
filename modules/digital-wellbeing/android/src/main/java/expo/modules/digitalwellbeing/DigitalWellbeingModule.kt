package expo.modules.digitalwellbeing

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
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
      mapOf(
        "accessibilityEnabled" to hasAccessibilityEnabled(context),
        "usageAccessEnabled" to hasUsageAccess(context),
        "ignoringBatteryOptimizations" to isIgnoringBatteryOptimizations(context)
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
      requireContext().startActivity(
        Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }

    Function("openUsageAccessSettings") {
      requireContext().startActivity(
        Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }

    Function("openBatteryOptimizationSettings") {
      val context = requireContext()
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
      } else {
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))
      }
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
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
      prefs.getInt("blocked_attempts_today", 0)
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

      packageManager.queryIntentActivities(launcherIntent, 0)
        .mapNotNull { resolveInfo ->
          val activityInfo = resolveInfo.activityInfo ?: return@mapNotNull null
          val packageName = activityInfo.packageName
          if (packageName == context.packageName) return@mapNotNull null
          mapOf(
            "packageName" to packageName,
            "label" to resolveInfo.loadLabel(packageManager).toString()
          )
        }
        .distinctBy { it["packageName"] }
        .sortedBy { it["label"].orEmpty().lowercase() }
    }

    AsyncFunction("getDailyUsage") { packageNames: List<String> ->
      val context = requireContext()
      if (!hasUsageAccess(context) || packageNames.isEmpty()) return@AsyncFunction emptyList<Map<String, Any>>()

      val calendar = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }
      val startOfDay = calendar.timeInMillis
      val endOfDay = System.currentTimeMillis()
      val requestedPackages = packageNames.toSet()
      val usageMap = computeTodayUsageFromEvents(context, requestedPackages, startOfDay, endOfDay)

      requestedPackages.map { pkg ->
        val stats = usageMap[pkg]
        mapOf(
          "packageName" to pkg,
          "foregroundMillis" to (stats?.foregroundMillis ?: 0L),
          "launches" to (stats?.launches ?: 0)
        )
      }
    }
  }

  private data class PackageUsageAccumulator(
    var foregroundMillis: Long = 0L,
    var launches: Int = 0,
    var activeStartMillis: Long? = null
  )

  private fun computeTodayUsageFromEvents(
    context: Context,
    requestedPackages: Set<String>,
    startOfDay: Long,
    endOfDay: Long
  ): Map<String, PackageUsageAccumulator> {
    val usageManager = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val events = usageManager.queryEvents(startOfDay, endOfDay)
    val accumulators = requestedPackages.associateWith { PackageUsageAccumulator() }.toMutableMap()
    val event = UsageEvents.Event()

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      val pkg = event.packageName ?: continue
      if (pkg !in requestedPackages) continue
      val acc = accumulators[pkg] ?: continue

      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> {
          acc.launches += 1
          if (acc.activeStartMillis == null) {
            acc.activeStartMillis = event.timeStamp
          }
        }
        UsageEvents.Event.ACTIVITY_PAUSED, UsageEvents.Event.ACTIVITY_STOPPED -> {
          val started = acc.activeStartMillis
          if (started != null && event.timeStamp >= started) {
            acc.foregroundMillis += (event.timeStamp - started)
          }
          acc.activeStartMillis = null
        }
      }
    }

    // Close any still-foregrounded session at endOfDay
    for (acc in accumulators.values) {
      val started = acc.activeStartMillis
      if (started != null && endOfDay >= started) {
        acc.foregroundMillis += (endOfDay - started)
      }
      acc.activeStartMillis = null
    }
    return accumulators
  }

  private fun requireContext(): Context = requireNotNull(appContext.reactContext)

  private fun preferencesName(): String = "${requireContext().packageName}.digital_wellbeing"

  private fun hasAccessibilityEnabled(context: Context): Boolean {
    val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
    val enabledServices = am?.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK).orEmpty()
    val targetPackage = context.packageName
    val targetClass = FocusRestrictionAccessibilityService::class.java.name

    val isEnabledViaManager = enabledServices.any {
      val info = it.resolveInfo?.serviceInfo ?: return@any false
      info.packageName == targetPackage && (info.name == targetClass || info.name.endsWith("FocusRestrictionAccessibilityService"))
    }
    if (isEnabledViaManager) return true

    val componentName = ComponentName(context, FocusRestrictionAccessibilityService::class.java).flattenToString()
    val shortComponentName = ComponentName(context, FocusRestrictionAccessibilityService::class.java).flattenToShortString()
    val settingString = Settings.Secure.getString(
      context.contentResolver,
      Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
    ).orEmpty()

    return settingString.split(':').any {
      it.equals(componentName, ignoreCase = true) ||
      it.equals(shortComponentName, ignoreCase = true) ||
      it.contains("FocusRestrictionAccessibilityService", ignoreCase = true)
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

  private fun isIgnoringBatteryOptimizations(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
    val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
    return pm.isIgnoringBatteryOptimizations(context.packageName)
  }
}
