package expo.modules.digitalwellbeing

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Reconciles persisted focus, detox, temporary block, and temporary exception deadlines
 * after device reboot, package replacement, or clock/timezone changes.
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
    FocusRestrictionAccessibilityService.reconcileExpiredDeadlines(prefs)
  }
}
