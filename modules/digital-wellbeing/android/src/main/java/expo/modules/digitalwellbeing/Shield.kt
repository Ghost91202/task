package expo.modules.digitalwellbeing

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject
import android.os.SystemClock
import android.provider.Settings

internal object Shield {
  const val SERVICE = "expo.modules.digitalwellbeing.FocusRestrictionAccessibilityService"
  @Volatile var panes: PaneSnapshot? = null
  @Volatile var blockedPanes = 0L to emptySet<String>()
  @Volatile var coveredCount = 0
  @Volatile var connected = false
  @Volatile var filteredPackages: Set<String> = emptySet()

  private var boot: Int? = null
  private fun bootNumber(context: Context): Int = boot ?: runCatching {
    Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT)
  }.getOrDefault(-1).also { boot = it }

  fun setCountdown(context: Context, until: Long) {
    val now = System.currentTimeMillis()
    val end = RestrictionEngine.deadline(until, 0, false, now, 0)
    prefs(context).edit().putLong("detox_until", end)
      .putLong("detox_elapsed", if (end > now) SystemClock.elapsedRealtime() + (end - now) else 0)
      .putInt("detox_boot", bootNumber(context)).apply()
  }

  fun countdown(context: Context, prefs: SharedPreferences, now: Long = System.currentTimeMillis()): Long {
    val wall = prefs.getLong("detox_until", 0L)
    if (wall <= 0) return 0
    val bootId = bootNumber(context)
    return RestrictionEngine.deadline(wall, prefs.getLong("detox_elapsed", 0L),
      bootId >= 0 && prefs.getInt("detox_boot", -1) == bootId, now, SystemClock.elapsedRealtime())
  }

  fun studyUntil(prefs: SharedPreferences): Long {
    if (prefs.getBoolean("focus_break", false) && !prefs.getBoolean("block_breaks", false)) return 0L
    val subject = prefs.getString("subject_filter", "").orEmpty()
    if (subject.isNotEmpty() && subject != prefs.getString("focus_subject", "")) return 0L
    return prefs.getLong("strict_focus_until", 0L)
  }
  @Volatile var disable: (() -> Unit)? = null
  fun prefs(context: Context) = context.getSharedPreferences(
    "${context.packageName}.digital_wellbeing", Context.MODE_PRIVATE)

  fun reset(prefs: SharedPreferences, owner: String) {
    prefs.edit().remove("window_opt_in").remove("access_daily").remove("access_max").remove("access_requests")
      .remove("access_cooldown").remove("access_group").remove("group_daily").remove("group_hourly").remove("open_limit").remove("smart_enabled").remove("mindful_seconds").remove("shield_level").putString("shield_owner", owner).putBoolean("shield_opt_in", false)
      .remove("accessibility_consent").remove("blocked_packages").remove("shield_targets")
      .remove("schedules_json").remove("daily_limits_json").remove("temporary_blocks_json")
      .remove("temporary_exceptions_json").remove("pending_blocked_package")
      .remove("shield_last_block").remove("shield_last_package").remove("blocked_attempts_date").remove("subject_filter").remove("focus_subject").remove("shield_break")
      .remove("strict_focus_until").remove("detox_until").remove("detox_elapsed").remove("detox_boot")
      .remove("shield_style").remove("manual_block").remove("block_breaks").remove("focus_break").apply()
  }

  fun confirmed(context: Context, json: String): JSONObject {
    val input = JSONObject(json)
    val roles = runCatching { ProtectedApplicationPolicy.roles(context) }.getOrNull() ?: return JSONObject()
    val accepted = JSONObject()
    for (name in input.keys()) {
      val stamp = ProtectedApplicationPolicy.stamp(context, name, roles) ?: continue
      if (input.optString(name) == stamp) accepted.put(name, stamp)
    }
    return accepted
  }

  fun targets(context: Context): Set<String> {
    val prefs = prefs(context)
    if (!(if (BuildConfig.ADVANCED_SHIELD) prefs.getBoolean("shield_opt_in", false) else prefs.getBoolean("smart_enabled", false)) ||
        prefs.getString("shield_owner", "").isNullOrEmpty()) return emptySet()
    val stored = prefs.getString("shield_targets", null) ?: return emptySet()
    val storedJson = runCatching { JSONObject(stored) }.getOrNull() ?: return emptySet()
    val valid = runCatching { confirmed(context, stored) }.getOrNull() ?: return emptySet()
    if (valid.length() != storedJson.length()) {
      prefs.edit().putString("shield_targets", valid.toString()).apply()
    }
    return valid.keys().asSequence().toSet()
  }
}
