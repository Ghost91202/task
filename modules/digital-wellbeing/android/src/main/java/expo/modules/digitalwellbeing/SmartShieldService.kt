package expo.modules.digitalwellbeing

import android.app.*
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.*
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.*
import android.provider.Settings
import android.view.*
import android.widget.*
import org.json.JSONObject
import java.util.Calendar

class SmartShieldService : Service(), SharedPreferences.OnSharedPreferenceChangeListener {
  companion object {
    private const val CHANNEL = "shield_status"
    @Volatile var running = false
      private set
    @Volatile var verified = emptySet<String>()
      private set

    fun stop(context: Context) {
      Shield.prefs(context).edit().putBoolean("smart_enabled", false).apply()
      context.stopService(Intent(context, SmartShieldService::class.java))
    }
  }

  private val prefs by lazy { Shield.prefs(this) }
  private val main = Handler(Looper.getMainLooper())
  private val thread = HandlerThread("SmartShield")
  private lateinit var worker: Handler
  private val windows by lazy { getSystemService(WINDOW_SERVICE) as WindowManager }
  private val usage by lazy { getSystemService(USAGE_STATS_SERVICE) as UsageStatsManager }
  private var panel: View? = null
  private var current = ""
  private var label = ""
  private var expires = 0L
  private val clear = Runnable { hide() }
  @Volatile private var generation = 0L
  private val tick = object : Runnable {
    override fun run() {
      val epoch = generation
      val delay = runCatching { evaluate(epoch) }.getOrElse { main.post(clear); 2000L }
      if (running && epoch == generation) worker.postDelayed(this, delay)
    }
  }

  private val screen = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      hide()
      wake()
    }
  }

  override fun onBind(intent: Intent?) = null

  override fun onCreate() {
    super.onCreate()
    thread.start()
    worker = Handler(thread.looper)
    prefs.registerOnSharedPreferenceChangeListener(this)
    registerReceiver(screen, IntentFilter(Intent.ACTION_SCREEN_OFF).apply {
      addAction(Intent.ACTION_USER_PRESENT)
      addAction(Intent.ACTION_SCREEN_ON)
    })
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == "stop" || !enabled()) {
      stop(this)
      return START_NOT_STICKY
    }
    val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    val action = PendingIntent.getService(this, 9, Intent(this, javaClass).setAction("stop"),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    runCatching {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Smart Shield", NotificationManager.IMPORTANCE_LOW))
      val notification = Notification.Builder(this, CHANNEL)
        .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
        .setContentTitle("7ask · Smart Shield")
        .setContentText("Checking your selected apps against local rules")
        .setOngoing(true).addAction(android.R.drawable.ic_delete, "Stop protection", action).build()
      startForeground(7401, notification)
    }.onFailure { stop(this); return START_NOT_STICKY }
    running = true
    wake()
    return START_STICKY
  }

  private fun enabled() = !BuildConfig.ADVANCED_SHIELD && Build.VERSION.SDK_INT >= 26 &&
    prefs.getBoolean("smart_enabled", false) && !prefs.getString("shield_owner", "").isNullOrBlank()

  private fun wake() {
    generation++
    worker.removeCallbacks(tick)
    worker.post(tick)
  }

  override fun onSharedPreferenceChanged(sharedPreferences: SharedPreferences?, key: String?) {
    if (key?.startsWith("blocked_attempts") == true || key?.startsWith("shield_last") == true) return
    hide()
    if (!enabled()) stopSelf() else wake()
  }

  override fun onDestroy() {
    generation++
    running = false
    verified = emptySet()
    prefs.unregisterOnSharedPreferenceChangeListener(this)
    unregisterReceiver(screen)
    worker.removeCallbacksAndMessages(null)
    thread.quitSafely()
    main.removeCallbacksAndMessages(null)
    hide()
    super.onDestroy()
  }

  private fun unlocked() = (getSystemService(POWER_SERVICE) as PowerManager).isInteractive &&
    !(getSystemService(KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked

  private var foreground: String? = null
  private var cursor = 0L
  private var lastCheck = 0L
  private var cachedTargets = ""
  private var lastValidation = 0L
  private var usageUntil = 0L
  private var usageName = ""
  private var used = 0L

  private fun evaluate(epoch: Long): Long {
    val now = System.currentTimeMillis()
    val ops = getSystemService(APP_OPS_SERVICE) as AppOpsManager
    val notifications = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (!enabled() || !Settings.canDrawOverlays(this) || !notifications.areNotificationsEnabled() ||
        notifications.getNotificationChannel(CHANNEL)?.importance == NotificationManager.IMPORTANCE_NONE ||
        ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, android.os.Process.myUid(), packageName) != AppOpsManager.MODE_ALLOWED) {
      main.post { hide(); stop(this) }
      return 60_000
    }
    val raw = prefs.getString("shield_targets", "").orEmpty()
    if (raw != cachedTargets || now - lastValidation !in 0..60_000) {
      verified = Shield.targets(this)
      cachedTargets = raw
      lastValidation = now
    }
    val targets = verified
    if (!unlocked() || targets.isEmpty() || prefs.getLong("shield_break", 0) > now) {
      foreground = null
      main.post(clear)
      return 60_000
    }
    val schedules = ScheduleParser.parseSchedules(prefs.getString("schedules_json", "[]"))
    val limits = JSONObject(prefs.getString("daily_limits_json", "{}") ?: "{}")
    val quick = JSONObject(prefs.getString("temporary_blocks_json", "{}") ?: "{}")
    val exceptions = JSONObject(prefs.getString("temporary_exceptions_json", "{}") ?: "{}")
    val wait = prefs.getInt("mindful_seconds", 0)
    val study = Shield.studyUntil(prefs)
    val detox = Shield.countdown(this, prefs, now)
    fun decision(name: String, midnight: Long = 0L) = RestrictionEngine.evaluate(
      name, now, schedules, study, detox, quick.optLong(name), exceptions.optLong(name),
      prefs.getBoolean("manual_block", false), limits.optInt(name), midnight)
    if (wait == 0 && limits.length() == 0 && targets.none { decision(it) != null }) {
      foreground = null
      main.post(clear)
      val resume = targets.map { exceptions.optLong(it) - now }.filter { it > 0 }.minOrNull()
      return minOf(60_000L - now % 60_000L, resume ?: 60_000L).coerceAtLeast(100)
    }

    // Do not retain a package after an ambiguous transition or a gap in observation.
    if (now - cursor !in 0..3000) {
      foreground = null
      cursor = now - 60_000
    }
    val events = usage.queryEvents(cursor, now) ?: error("Usage unavailable")
    cursor = now
    val event = UsageEvents.Event()
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> foreground = event.packageName
        UsageEvents.Event.ACTIVITY_PAUSED -> if (foreground == event.packageName) foreground = null
        UsageEvents.Event.SCREEN_NON_INTERACTIVE, UsageEvents.Event.KEYGUARD_SHOWN -> foreground = null
      }
    }
    val name = foreground
    if (name == null || name !in targets || exceptions.optLong(name) > now) {
      main.post(clear)
      return 650
    }
    val limit = limits.optInt(name)
    var midnight = 0L
    if (limit > 0) {
      val date = Calendar.getInstance().apply {
        timeInMillis = now
        set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
      }
      val start = date.timeInMillis
      date.add(Calendar.DAY_OF_YEAR, 1)
      if (name != usageName || now >= usageUntil || usageUntil > date.timeInMillis) {
        val stream = usage.queryEvents(start, now) ?: error("Usage unavailable")
        var from: Long? = null
        used = 0
        while (stream.hasNextEvent()) {
          stream.getNextEvent(event)
          if (event.eventType == UsageEvents.Event.ACTIVITY_RESUMED && event.packageName == name) {
            if (from == null) from = event.timeStamp
          } else if ((event.eventType == UsageEvents.Event.ACTIVITY_PAUSED && event.packageName == name) ||
            event.eventType == UsageEvents.Event.SCREEN_NON_INTERACTIVE || event.eventType == UsageEvents.Event.ACTIVITY_RESUMED) {
            from?.let { used += (event.timeStamp - it).coerceAtLeast(0) }
            from = null
          }
        }
        from?.let { used += (now - it).coerceAtLeast(0) }
        usageUntil = minOf(now + 5000, date.timeInMillis)
        usageName = name
      }
      if (used >= limit * 60_000L) midnight = date.timeInMillis
    }
    val block = decision(name, midnight) ?: if (wait > 0)
      BlockDecision("What do you want to do here?", "Mindful opening", 0) else null
    if (block == null) { main.post(clear); return 750 }
    val stamp = JSONObject(raw).optString(name)
    if (ProtectedApplicationPolicy.stamp(this, name, ProtectedApplicationPolicy.roles(this)) != stamp) {
      main.post(clear)
      return 650
    }
    val checkedAt = SystemClock.elapsedRealtime()
    main.post {
      if (generation != epoch || !running || !enabled() || !unlocked() || !Settings.canDrawOverlays(this) ||
        prefs.getString("shield_targets", "") != raw || prefs.getLong("shield_break", 0) > System.currentTimeMillis() ||
        SystemClock.elapsedRealtime() - checkedAt > 500) hide()
      else runCatching { show(name, block, wait) }.onFailure { hide() }
    }
    return 280
  }

  private fun hide() {
    main.removeCallbacks(clear)
    panel?.let { runCatching { windows.removeViewImmediate(it) } }
    panel = null
    current = ""
  }

  private fun show(name: String, rule: BlockDecision, wait: Int) {
    main.removeCallbacks(clear)
    main.postDelayed(clear, 1100)
    if (current == name && label == rule.ruleLabel) return
    hide()
    val level = prefs.getInt("shield_level", 2)
    val mindful = rule.ruleLabel == "Mindful opening"
    val delay = if (mindful) wait else listOf(0, 0, 5, 15, 60)[level]
    val style = prefs.getString("shield_style", "Calm")
    val view = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setPadding(48, 32, 48, 32)
      setBackgroundColor(Color.parseColor(when (style) {
        "Playful" -> "#303059"
        "Calm" -> "#14352D"
        else -> "#151C26"
      }))
    }
    fun text(value: String, size: Float) = TextView(this).apply {
      text = value
      textSize = size
      gravity = Gravity.CENTER
      setTextColor(Color.WHITE)
      setPadding(0, 12, 0, 12)
      view.addView(this)
    }
    fun button(title: String, action: () -> Unit) = Button(this).apply {
      text = title
      isAllCaps = false
      setOnClickListener { action() }
      view.addView(this)
    }
    text(if (style == "Playful") "🌱  Taskling · Take a breath" else "7ask  /  Smart Shield", 16f)
    text(rule.ruleLabel, 26f)
    text(rule.reason, 18f)
    val end = SystemClock.elapsedRealtime() + rule.remainingMillis
    val remaining = if (rule.remainingMillis > 0) text("", 15f) else null
    button("Return home") {
      hide()
      runCatching { startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }
    val title = if (mindful) "Continue for 5 minutes" else "Take a 1-minute break"
    val proceed = button(title) {
      val key = "temporary_exceptions_json"
      val values = JSONObject(prefs.getString(key, "{}") ?: "{}")
      values.put(name, System.currentTimeMillis() + if (mindful) 300000L else 60000L)
      prefs.edit().putString(key, values.toString()).apply()
      hide()
    }
    button("Emergency exit · Stop Shield") { hide(); stop(this) }
    val params = WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT,
      WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.OPAQUE)
    val scroll = ScrollView(this).apply {
      isFillViewport = true
      addView(view)
    }
    windows.addView(scroll, params)
    panel = scroll
    current = name
    label = rule.ruleLabel
    main.postDelayed(clear, 1100)
    expires = SystemClock.elapsedRealtime() + delay * 1000L
    fun update() {
      if (panel !== scroll) return
      val left = (expires - SystemClock.elapsedRealtime() + 999) / 1000
      proceed.isEnabled = left <= 0
      proceed.text = if (left > 0) "Breathe · ${left}s" else title
      val seconds = ((end - SystemClock.elapsedRealtime()) / 1000).coerceAtLeast(0)
      remaining?.text = "%d:%02d remaining".format(seconds / 60, seconds % 60)
      if (left > 0 || remaining != null) main.postDelayed({ update() }, 1000)
    }
    update()
    val now = System.currentTimeMillis()
    val date = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.getDefault()).format(java.util.Date(now))
    if (now - lastCheck > 2000) {
      val count = if (prefs.getString("blocked_attempts_date", "") == date) prefs.getInt("blocked_attempts_today", 0) else 0
      prefs.edit().putString("blocked_attempts_date", date).putInt("blocked_attempts_today", count + 1)
        .putLong("shield_last_block", now).putString("shield_last_package", name).apply()
      lastCheck = now
    }
  }
}
