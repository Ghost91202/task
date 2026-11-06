package expo.modules.digitalwellbeing

import android.Manifest
import android.app.AppOpsManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.usage.UsageStatsManager
import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.view.accessibility.AccessibilityEvent
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.TimeZone

class FocusRestrictionAccessibilityService : AccessibilityService() {
  private val enforcementHandler = Handler(Looper.getMainLooper())
  private var foregroundPackageName: String? = null
  private var lastBlockToastTime: Long = 0L

  private val enforcementRecheck = object : Runnable {
    override fun run() {
      val packageName = foregroundPackageName ?: return
      val preferences = restrictionPreferences()

      if (shouldBlock(packageName, preferences)) {
        performBlock(packageName)
        foregroundPackageName = null
        return
      }

      if (needsTimedRecheck(packageName, preferences)) {
        enforcementHandler.postDelayed(this, RECHECK_INTERVAL_MILLIS)
      }
    }
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    val packageName = event?.packageName?.toString() ?: return

    // Never block system core or ourselves
    if (isSystemPackage(packageName)) {
      foregroundPackageName = null
      return
    }

    foregroundPackageName = packageName
    enforcementHandler.removeCallbacks(enforcementRecheck)

    val preferences = restrictionPreferences()

    if (shouldBlock(packageName, preferences)) {
      performBlock(packageName)
      foregroundPackageName = null
      return
    }

    if (needsTimedRecheck(packageName, preferences)) {
      enforcementHandler.postDelayed(enforcementRecheck, RECHECK_INTERVAL_MILLIS)
    }
  }

  override fun onInterrupt() {
    enforcementHandler.removeCallbacks(enforcementRecheck)
    foregroundPackageName = null
  }

  override fun onDestroy() {
    enforcementHandler.removeCallbacks(enforcementRecheck)
    foregroundPackageName = null
    super.onDestroy()
  }

  private fun restrictionPreferences() = applicationContext.getSharedPreferences(
    "${applicationContext.packageName}.digital_wellbeing",
    Context.MODE_PRIVATE
  )

  private fun performBlock(packageName: String) {
    // 1. Immediately press HOME to minimize the distracting app
    performGlobalAction(GLOBAL_ACTION_HOME)

    // 2. Bring the Focus application back to the foreground
    try {
      val launchIntent = packageManager.getLaunchIntentForPackage(applicationContext.packageName)?.apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        putExtra("blocked_package", packageName)
      }
      if (launchIntent != null) {
        startActivity(launchIntent)
      }
    } catch (_: Exception) {}

    // 3. Display user-friendly Toast notification (debounced to avoid spam)
    val now = System.currentTimeMillis()
    if (now - lastBlockToastTime > 2500L) {
      lastBlockToastTime = now
      try {
        val appLabel = try {
          packageManager.getApplicationLabel(packageManager.getApplicationInfo(packageName, 0)).toString()
        } catch (_: Exception) {
          packageName
        }
        Handler(Looper.getMainLooper()).post {
          Toast.makeText(
            applicationContext,
            "Focus session active: $appLabel is restricted",
            Toast.LENGTH_SHORT
          ).show()
        }
      } catch (_: Exception) {}
    }
  }

  private fun isSystemPackage(packageName: String): Boolean {
    if (packageName == applicationContext.packageName) return true
    if (packageName == "android") return true
    if (packageName == "com.android.systemui") return true
    if (packageName == "com.android.settings") return true
    if (packageName.startsWith("com.google.android.inputmethod")) return true
    if (packageName.startsWith("com.android.inputmethod")) return true
    return false
  }

  private fun shouldBlock(
    packageName: String,
    preferences: android.content.SharedPreferences
  ): Boolean {
    if (isSystemPackage(packageName)) return false

    val blockedPackages = preferences.getStringSet("blocked_packages", emptySet()).orEmpty()
    val isExplicitlyBlocked = packageName in blockedPackages

    val strictFocusActive = preferences.getLong("strict_focus_until", 0L) > System.currentTimeMillis()
    val scheduledRestrictionActive = isRestrictionWindowActive(
      preferences.getString("schedules_json", "[]"),
      packageName
    )
    val temporaryBlockActive = getTemporaryBlockUntil(packageName, preferences) > System.currentTimeMillis()
    val dailyLimitReached = isDailyLimitReached(packageName, preferences)
    if (dailyLimitReached) notifyDailyLimitReached(packageName, preferences)

    // If app is explicitly blocked by user selection
    if (isExplicitlyBlocked) {
      return strictFocusActive || scheduledRestrictionActive || temporaryBlockActive || dailyLimitReached
    }

    // If strict focus is active and user has not configured custom apps, block common distractions
    if (strictFocusActive && blockedPackages.isEmpty() && isCommonDistractionPackage(packageName)) {
      return true
    }

    return false
  }

  private fun isCommonDistractionPackage(packageName: String): Boolean {
    val norm = packageName.lowercase()
    return norm.contains("instagram") ||
      norm.contains("tiktok") ||
      norm.contains("youtube") ||
      norm.contains("facebook") ||
      norm.contains("twitter") ||
      norm.contains("reddit") ||
      norm.contains("snapchat") ||
      norm.contains("netflix") ||
      norm.contains("discord") ||
      norm.contains("pinterest")
  }

  private fun needsTimedRecheck(
    packageName: String,
    preferences: android.content.SharedPreferences
  ): Boolean {
    if (packageName !in preferences.getStringSet("blocked_packages", emptySet()).orEmpty()) return false
    val hasDailyLimit = try {
      JSONObject(preferences.getString("daily_limits_json", "{}") ?: "{}").optInt(packageName, 0) > 0
    } catch (_: Exception) {
      false
    }
    val temporaryBlockActive = getTemporaryBlockUntil(packageName, preferences) > System.currentTimeMillis()
    return hasDailyLimit || temporaryBlockActive ||
      hasEnabledSchedules(preferences.getString("schedules_json", "[]"), packageName)
  }

  private fun getTemporaryBlockUntil(
    packageName: String,
    preferences: android.content.SharedPreferences
  ): Long = try {
    JSONObject(preferences.getString("temporary_blocks_json", "{}") ?: "{}")
      .optLong(packageName, 0L)
  } catch (_: Exception) {
    0L
  }

  private fun hasEnabledSchedules(schedulesJson: String?, packageName: String): Boolean {
    val schedules = try {
      JSONArray(schedulesJson ?: "[]")
    } catch (_: Exception) {
      return false
    }
    return (0 until schedules.length()).any { index ->
      val schedule = schedules.optJSONObject(index) ?: return@any false
      schedule.optBoolean("enabled", false) && scheduleAppliesToPackage(schedule, packageName)
    }
  }

  private fun isDailyLimitReached(
    packageName: String,
    preferences: android.content.SharedPreferences
  ): Boolean {
    if (!hasUsageAccess()) return false
    val limitMinutes = try {
      JSONObject(preferences.getString("daily_limits_json", "{}") ?: "{}").optInt(packageName, 0)
    } catch (_: Exception) {
      0
    }
    if (limitMinutes <= 0) return false
    return getTodayUsageMillis(packageName) >= limitMinutes * 60_000L
  }

  private fun hasUsageAccess(): Boolean {
    val appOps = getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    return appOps.checkOpNoThrow(
      AppOpsManager.OPSTR_GET_USAGE_STATS,
      Process.myUid(),
      applicationContext.packageName
    ) == AppOpsManager.MODE_ALLOWED
  }

  private fun getTodayUsageMillis(packageName: String): Long {
    val calendar = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val usageManager = getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    return usageManager.queryUsageStats(
      UsageStatsManager.INTERVAL_DAILY,
      calendar.timeInMillis,
      System.currentTimeMillis()
    ).orEmpty()
      .filter { it.packageName == packageName }
      .sumOf { it.totalTimeInForeground }
  }

  private fun notifyDailyLimitReached(
    packageName: String,
    preferences: android.content.SharedPreferences
  ) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) return

    val dateKey = Calendar.getInstance().let { calendar ->
      "%04d-%02d-%02d".format(
        calendar.get(Calendar.YEAR),
        calendar.get(Calendar.MONTH) + 1,
        calendar.get(Calendar.DAY_OF_MONTH)
      )
    }
    val notificationKey = "limit_notified_${packageName}_$dateKey"
    if (preferences.getBoolean(notificationKey, false)) return

    val packageManager = applicationContext.packageManager
    val appLabel = try {
      packageManager.getApplicationLabel(packageManager.getApplicationInfo(packageName, 0)).toString()
    } catch (_: Exception) {
      packageName
    }
    val channelId = "daily_app_limits"
    try {
      val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        notificationManager.createNotificationChannel(
          NotificationChannel(channelId, "App usage limits", NotificationManager.IMPORTANCE_DEFAULT)
        )
      }

      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(this, channelId)
      } else {
        Notification.Builder(this)
      }
      val notification = builder
        .setSmallIcon(applicationInfo.icon)
        .setContentTitle("Daily app limit reached")
        .setContentText("Your limit for $appLabel has been reached.")
        .setAutoCancel(true)
        .build()
      notificationManager.notify(packageName.hashCode() and 0x7fffffff, notification)
      preferences.edit().putBoolean(notificationKey, true).apply()
    } catch (_: Exception) {
      return
    }
  }

  private fun isRestrictionWindowActive(schedulesJson: String?, packageName: String): Boolean {
    val schedules = try {
      JSONArray(schedulesJson ?: "[]")
    } catch (_: Exception) {
      return false
    }

    val matchingSchedules = (0 until schedules.length())
      .mapNotNull { schedules.optJSONObject(it) }
      .filter { scheduleAppliesToPackage(it, packageName) }
    if (matchingSchedules.isEmpty()) return true

    return matchingSchedules.any { schedule ->
      schedule.optBoolean("enabled", false) && isScheduleActive(schedule)
    }
  }

  private fun scheduleAppliesToPackage(schedule: JSONObject, packageName: String): Boolean {
    val packages = schedule.optJSONArray("package_names") ?: return true
    if (packages.length() == 0) return true
    return (0 until packages.length()).any { packages.optString(it) == packageName }
  }

  private fun isScheduleActive(schedule: JSONObject): Boolean {
    val requestedTimeZone = schedule.optString("timezone", "")
    val timeZone = if (requestedTimeZone == "LOCAL") {
      TimeZone.getDefault()
    } else if (requestedTimeZone in TimeZone.getAvailableIDs()) {
      TimeZone.getTimeZone(requestedTimeZone)
    } else {
      TimeZone.getDefault()
    }
    val calendar = Calendar.getInstance(timeZone)
    val currentMinutes = calendar.get(Calendar.HOUR_OF_DAY) * 60 + calendar.get(Calendar.MINUTE)
    val currentDay = (calendar.get(Calendar.DAY_OF_WEEK) + 5) % 7
    val startMinutes = parseMinutes(schedule.optString("start_time")) ?: return false
    val endMinutes = parseMinutes(schedule.optString("end_time")) ?: return false
    val days = schedule.optJSONArray("days") ?: return false
    val activeDays = (0 until days.length())
      .map { (days.optInt(it, -1) + 6) % 7 }
      .toSet()

    if (startMinutes <= endMinutes) {
      return currentDay in activeDays && currentMinutes >= startMinutes && currentMinutes < endMinutes
    }

    val previousDay = (currentDay + 6) % 7
    return (currentDay in activeDays && currentMinutes >= startMinutes) ||
      (previousDay in activeDays && currentMinutes < endMinutes)
  }

  private fun parseMinutes(value: String): Int? {
    val parts = value.split(":")
    if (parts.size != 2) return null
    val hours = parts[0].toIntOrNull() ?: return null
    val minutes = parts[1].toIntOrNull() ?: return null
    if (hours !in 0..23 || minutes !in 0..59) return null
    return hours * 60 + minutes
  }

  private companion object {
    const val RECHECK_INTERVAL_MILLIS = 30_000L
  }
}
