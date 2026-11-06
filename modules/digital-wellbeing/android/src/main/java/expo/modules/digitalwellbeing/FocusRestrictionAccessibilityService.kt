package expo.modules.digitalwellbeing

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.TimeZone

class FocusRestrictionAccessibilityService : AccessibilityService() {
  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    val packageName = event?.packageName?.toString() ?: return
    if (packageName == applicationContext.packageName) return

    val preferences = getSharedPreferences(
      "${applicationContext.packageName}.digital_wellbeing",
      MODE_PRIVATE
    )
    val blockedPackages = preferences.getStringSet("blocked_packages", emptySet()).orEmpty()
    val strictFocusActive = preferences.getLong("strict_focus_until", 0L) > System.currentTimeMillis()
    val scheduledRestrictionActive = isRestrictionWindowActive(preferences.getString("schedules_json", "[]"))
    if (packageName !in blockedPackages || (!strictFocusActive && !scheduledRestrictionActive)) {
      return
    }

    performGlobalAction(GLOBAL_ACTION_HOME)
  }

  override fun onInterrupt() = Unit

  private fun isRestrictionWindowActive(schedulesJson: String?): Boolean {
    val schedules = try {
      JSONArray(schedulesJson ?: "[]")
    } catch (_: Exception) {
      return false
    }

    if (schedules.length() == 0) return true

    return (0 until schedules.length()).any { index ->
      val schedule = schedules.optJSONObject(index) ?: return@any false
      schedule.optBoolean("enabled", false) && isScheduleActive(schedule)
    }
  }

  private fun isScheduleActive(schedule: JSONObject): Boolean {
    val timeZone = try {
      TimeZone.getTimeZone(schedule.optString("timezone", "UTC"))
    } catch (_: Exception) {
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
}
