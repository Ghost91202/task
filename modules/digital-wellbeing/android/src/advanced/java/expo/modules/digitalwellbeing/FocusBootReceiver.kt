package expo.modules.digitalwellbeing

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class FocusBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val prefs = Shield.prefs(context)
    // Clock changes must never revive expired one-shot rules.
    if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
      Shield.reset(prefs, "")
    } else {
      prefs.edit().remove("strict_focus_until").remove("detox_until")
        .remove("temporary_blocks_json").putLong("shield_break", Long.MAX_VALUE).apply()
    }
  }
}
