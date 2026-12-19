package expo.modules.digitalwellbeing

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class FocusBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val prefs = Shield.prefs(context)
    // Never grant consent or resume a user pause here. Preserve live countdowns and recurring rules.
    val now = System.currentTimeMillis()
    Shield.setCountdown(context, Shield.countdown(context, prefs, now))
    val edit = prefs.edit()
    if (prefs.getLong("strict_focus_until", 0L) <= now) edit.remove("strict_focus_until")
    for (key in listOf("temporary_blocks_json", "temporary_exceptions_json")) {
      val rules = runCatching { org.json.JSONObject(prefs.getString(key, "{}") ?: "{}") }.getOrNull() ?: continue
      for (name in rules.keys().asSequence().toList()) {
        if (rules.optLong(name) - now !in 1..RestrictionEngine.DAY) rules.remove(name)
      }
      edit.putString(key, rules.toString())
    }
    edit.apply()
  }
}
