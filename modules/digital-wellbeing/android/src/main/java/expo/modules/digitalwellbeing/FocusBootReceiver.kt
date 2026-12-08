package expo.modules.digitalwellbeing

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Reconciles persisted focus, detox, and temporary restriction deadlines after device reboot.
 * SharedPreferences persists across reboots; expired one-shot deadlines are cleared cleanly,
 * while recurring schedules and daily limits remain intact for the AccessibilityService.
 */
class FocusBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action ?: return
    if (
      action != Intent.ACTION_BOOT_COMPLETED &&
      action != Intent.ACTION_MY_PACKAGE_REPLACED &&
      action != Intent.ACTION_TIMEZONE_CHANGED &&
      action != Intent.ACTION_TIME_CHANGED
    ) {
      return
    }

    val prefs = context.getSharedPreferences(
      "${context.packageName}.digital_wellbeing",
      Context.MODE_PRIVATE
    )
    val now = System.currentTimeMillis()
    val editor = prefs.edit()
    var changed = false

    val strictUntil = prefs.getLong("strict_focus_until", 0L)
    if (strictUntil in 1L..now) {
      editor.putLong("strict_focus_until", 0L)
      changed = true
    }

    val detoxUntil = prefs.getLong("detox_until", 0L)
    if (detoxUntil in 1L..now) {
      editor.putLong("detox_until", 0L)
      changed = true
    }

    if (changed) {
      editor.apply()
    }
  }
}
