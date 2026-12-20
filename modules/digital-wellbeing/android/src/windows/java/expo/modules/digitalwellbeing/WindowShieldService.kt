package expo.modules.digitalwellbeing

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.KeyguardManager
import android.content.Intent
import android.content.SharedPreferences
import android.graphics.Color
import android.graphics.Rect
import android.os.*
import android.view.*
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.TextView
import android.hardware.display.DisplayManager

/** QA only. Never request nodes, titles, app text, screenshots or gesture injection. */
@android.annotation.TargetApi(34)
class WindowShieldService : AccessibilityService(), SharedPreferences.OnSharedPreferenceChangeListener {
  private val handler = Handler(Looper.getMainLooper())
  private val prefs by lazy { Shield.prefs(this) }
  private val identities = mutableMapOf<Int,String>()
  private var subscribed = emptySet<String>()
  private var bound = false
  private val covers = mutableMapOf<Int,Cover>()
  private val poll = Runnable { refresh() }

  private class Cover(val target: PaneTarget, val host: SurfaceControlViewHost,
                      val pkg: SurfaceControlViewHost.SurfacePackage) {
    fun close() {
      runCatching { SurfaceControl.Transaction().use { it.reparent(pkg.surfaceControl,null).apply() } }
      runCatching { pkg.release() }
      runCatching { host.release() }
    }
  }

  private fun clear() {
    Shield.panes = null
    Shield.coveredCount = 0
    covers.values.forEach { it.close() }
    covers.clear()
  }

  private fun active() = bound && SmartShieldService.running &&
    prefs.getBoolean("smart_enabled",false) && prefs.getBoolean("window_opt_in",false) &&
    prefs.getLong("shield_break",0) <= System.currentTimeMillis() &&
    getSystemService(PowerManager::class.java).isInteractive &&
    !getSystemService(KeyguardManager::class.java).isKeyguardLocked

  override fun onServiceConnected() {
    if (Build.VERSION.SDK_INT < 34 || !prefs.getBoolean("window_opt_in",false)) {
      disableSelf()
      return
    }
    bound = true
    Shield.connected = true
    Shield.disable = { handler.post { if (bound) { clear(); disableSelf() } } }
    prefs.registerOnSharedPreferenceChangeListener(this)
    refresh()
  }

  private fun subscribe(names: Set<String>) {
    if (names == subscribed) return
    val info = serviceInfo ?: return
    info.packageNames = if (names.isEmpty()) arrayOf("invalid.no.shield.targets") else names.toTypedArray()
    info.eventTypes = if (names.isEmpty()) 0 else AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
    val flag = AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS
    info.flags = if (names.isEmpty()) info.flags and flag.inv() else info.flags or flag
    serviceInfo = info
    subscribed = names
    identities.entries.removeAll { it.value !in names }
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED || !active()) return
    val name = event.packageName?.toString() ?: return
    if (event.windowId < 0 || name !in subscribed || name !in SmartShieldService.verified ||
      SystemClock.uptimeMillis() - event.eventTime !in 0..1500 || ProtectedApplicationPolicy.isExplicitlyProtected(name)) return
    identities[event.windowId] = name
    handler.removeCallbacks(poll)
    handler.postDelayed(poll,70)
  }

  private fun refresh() {
    handler.removeCallbacks(poll)
    if (!bound) return
    runCatching {
      val enabled = active()
      subscribe(if (enabled) SmartShieldService.verified else emptySet())
      if (!enabled || subscribed.isEmpty()) { clear(); return@runCatching }
      val apps = windows.filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION &&
        it.displayId == Display.DEFAULT_DISPLAY }
      val panes = apps.map {
        val rect = Rect()
        it.getBoundsInScreen(rect)
        Pane(it.id,rect.width(),rect.height(),it.isInPictureInPictureMode)
      }
      identities.keys.retainAll(panes.map { it.id }.toSet())
      val targets = PanePolicy.identify(panes,identities,subscribed)
      val view = PaneSnapshot(SystemClock.elapsedRealtime(),targets,panes.size > 1 || panes.any { it.pip })
      Shield.panes = view
      val blocked = Shield.blockedPanes
      val wanted = if (view.multiple && view.at - blocked.first in 0..1550)
        PanePolicy.cover(view,view.at,blocked.second) else emptySet()
      covers.keys.toList().forEach { id ->
        if (covers[id]?.target !in wanted) covers.remove(id)?.close()
      }
      wanted.forEach { if (!covers.containsKey(it.pane.id)) attach(it) }
      Shield.coveredCount = covers.size
    }.onFailure { clear() }
    if (bound) handler.postDelayed(poll,if (subscribed.isEmpty()) 900 else 350)
  }

  private fun attach(target: PaneTarget) {
    val p = target.pane
    val display = getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY) ?: return
    val host = SurfaceControlViewHost(this,display,null as IBinder?)
    var pack: SurfaceControlViewHost.SurfacePackage? = null
    try {
      val panel = TextView(this).apply {
        setBackgroundColor(Color.rgb(19,49,43))
        setTextColor(Color.WHITE)
        gravity = Gravity.CENTER
        textSize = if (p.pip) 12f else 16f
        text = if (p.pip) "7ask · Restricted" else "7ask · Restricted\nFull screen for access options\nStop via the Shield notification"
        isClickable = true
        isFocusable = false
      }
      host.setView(panel,p.width,p.height)
      val pkg = host.surfacePackage ?: error("No window surface")
      pack = pkg
      attachAccessibilityOverlayToWindow(p.id,pkg.surfaceControl)
      SurfaceControl.Transaction().use { it.setLayer(pkg.surfaceControl,1).show(pkg.surfaceControl).apply() }
      covers[p.id] = Cover(target,host,pkg)
    } catch (_: Exception) {
      pack?.release()
      host.release()
    }
  }

  override fun onSharedPreferenceChanged(p: SharedPreferences?, key: String?) {
    if (key?.startsWith("access_days:") == true || key?.startsWith("shield_last") == true) return
    if (key in setOf("window_opt_in","shield_owner","shield_targets","smart_enabled")) identities.clear()
    clear()
    handler.removeCallbacks(poll)
    handler.post(poll)
  }

  override fun onInterrupt() { clear() }

  private fun detach() {
    bound = false
    Shield.connected = false
    Shield.disable = null
    prefs.unregisterOnSharedPreferenceChangeListener(this)
    handler.removeCallbacksAndMessages(null)
    identities.clear()
    clear()
  }
  override fun onUnbind(intent: Intent?): Boolean { detach(); return super.onUnbind(intent) }
  override fun onDestroy() { detach(); super.onDestroy() }
}
