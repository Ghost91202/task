package expo.modules.digitalwellbeing

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Process
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Calendar

class DigitalWellbeingModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DigitalWellbeing")

    Function("hasAccessibilityAccess") {
      val context = requireContext()
      val am = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
      val enabledServices = am?.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK).orEmpty()
      val targetPackage = context.packageName
      val targetClass = FocusRestrictionAccessibilityService::class.java.name

      val isEnabledViaManager = enabledServices.any {
        val info = it.resolveInfo?.serviceInfo ?: return@any false
        info.packageName == targetPackage && (info.name == targetClass || info.name.endsWith("FocusRestrictionAccessibilityService"))
      }

      if (isEnabledViaManager) {
        context.getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
          .edit()
          .putBoolean("accessibility_consent", true)
          .apply()
        return@Function true
      }

      // Fallback check via Settings.Secure
      val componentName = ComponentName(context, FocusRestrictionAccessibilityService::class.java).flattenToString()
      val shortComponentName = ComponentName(context, FocusRestrictionAccessibilityService::class.java).flattenToShortString()
      val settingString = Settings.Secure.getString(
        context.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
      ).orEmpty()

      val isEnabledViaSettings = settingString.split(':').any {
        it.equals(componentName, ignoreCase = true) ||
        it.equals(shortComponentName, ignoreCase = true) ||
        it.contains("FocusRestrictionAccessibilityService", ignoreCase = true)
      }

      if (isEnabledViaSettings) {
        context.getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
          .edit()
          .putBoolean("accessibility_consent", true)
          .apply()
        return@Function true
      }

      return@Function false
    }

    Function("hasUsageAccess") {
      hasUsageAccess(requireContext())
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
      val totals = requestedPackages.associateWith { 0L }.toMutableMap()
      val usageManager = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager

      usageManager.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, startOfDay, endOfDay)
        .orEmpty()
        .filter { it.packageName in requestedPackages }
        .forEach { usage ->
          totals[usage.packageName] = (totals[usage.packageName] ?: 0L) + usage.totalTimeInForeground
        }

      totals.map { (packageName, foregroundMillis) ->
        mapOf(
          "packageName" to packageName,
          "foregroundMillis" to foregroundMillis,
          "launches" to 0
        )
      }
    }
  }

  private fun requireContext(): Context = requireNotNull(appContext.reactContext)

  private fun preferencesName(): String = "${requireContext().packageName}.digital_wellbeing"

  private fun hasUsageAccess(context: Context): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    return appOps.checkOpNoThrow(
      AppOpsManager.OPSTR_GET_USAGE_STATS,
      Process.myUid(),
      context.packageName
    ) == AppOpsManager.MODE_ALLOWED
  }
}
