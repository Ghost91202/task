package expo.modules.digitalwellbeing

import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Calendar

class DigitalWellbeingModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DigitalWellbeing")

    Function("hasAccessibilityAccess") {
      val context = requireContext()
      val componentName = ComponentName(context, FocusRestrictionAccessibilityService::class.java)
        .flattenToString()
      val enabledServices = Settings.Secure.getString(
        context.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
      ).orEmpty()
      enabledServices.split(':').any { it.equals(componentName, ignoreCase = true) }
    }

    Function("hasUsageAccess") {
      hasUsageAccess(requireContext())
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

    Function("setBlockingRules") { blockedPackages: List<String>, schedulesJson: String ->
      requireContext()
        .getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
        .edit()
        .putStringSet("blocked_packages", blockedPackages.toSet())
        .putString("schedules_json", schedulesJson)
        .apply()
    }

    Function("setStrictFocusUntil") { untilTimestamp: Double ->
      requireContext()
        .getSharedPreferences(preferencesName(), Context.MODE_PRIVATE)
        .edit()
        .putLong("strict_focus_until", untilTimestamp.toLong())
        .apply()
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
