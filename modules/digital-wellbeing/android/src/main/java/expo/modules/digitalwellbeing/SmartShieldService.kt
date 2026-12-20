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
    @Volatile var mixedAt = 0L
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
  private var rebuildAt = Long.MAX_VALUE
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

  @Volatile private var limitedShown = false
  private fun statusNotification(limited: Boolean): Notification {
    val action = PendingIntent.getService(this, 9, Intent(this, javaClass).setAction("stop"),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      return Notification.Builder(this, CHANNEL)
        .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
        .setContentTitle("7ask · Smart Shield")
        .setOnlyAlertOnce(true)
        .setContentText(if (limited) "Mixed windows · Use full screen for blocking" else "Checking your selected apps against local rules")
        .setOngoing(true).addAction(Notification.Action.Builder(
          android.graphics.drawable.Icon.createWithResource(this, android.R.drawable.ic_delete),
          "Stop protection", action).build()).build()
  }

  private fun reportVisibility(limited: Boolean, now: Long, epoch: Long) {
    if (limited && mixedAt == 0L) AllowanceLedger.event(prefs, "mixed")
    mixedAt = if (limited) now else 0L
    if (limited == limitedShown) return
    main.post {
      if (running && generation == epoch && limited == (mixedAt != 0L) && limited != limitedShown) {
        runCatching {
          (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).notify(7401,statusNotification(limited))
          limitedShown = limited
        }
      }
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == "stop" || !enabled()) {
      stop(this)
      return START_NOT_STICKY
    }
    val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    runCatching {
      manager.createNotificationChannel(NotificationChannel(CHANNEL, "Smart Shield", NotificationManager.IMPORTANCE_LOW))
      startForeground(7401, statusNotification(false))
      limitedShown = false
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
    if (key?.startsWith("access_days:") == true || key?.startsWith("blocked_attempts") == true || key?.startsWith("shield_last") == true) return
    Shield.blockedPanes = 0L to emptySet()
    hide()
    if (!enabled()) stopSelf() else wake()
  }

  override fun onDestroy() {
    generation++
    running = false
    Shield.blockedPanes = 0L to emptySet()
    mixedAt = 0L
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

  private val resumed = ResumedWindows()
  private var cursor = 0L
  private var lastCheck = 0L
  private var cachedTargets = ""
  private var lastValidation = 0L
  private var usageUntil = 0L
  private var usageName = ""
  private var window = UsageWindow(emptySet(), 0L)
  private var usageTargets = ""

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
    val breakDelay = ResumedWindows.breakDelay(now, prefs.getLong("shield_break", 0))
    if (!unlocked() || targets.isEmpty() || breakDelay > 0) {
      Shield.blockedPanes = 0L to emptySet()
      reportVisibility(false,now,epoch)
      resumed.clear()
      cursor = 0L
      main.post(clear)
      return if (breakDelay > 0) breakDelay else 60_000L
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
    val daily = prefs.getInt("group_daily", 0)
    val hourly = prefs.getInt("group_hourly", 0)
    val opens = prefs.getInt("open_limit", 0)
    val budgets = daily > 0 || hourly > 0 || opens > 0
    // A long grant can outlast the event replay horizon. Keep consuming
    // activity transitions when a pass is the only reason to allow a target.
    if (!budgets && wait == 0 && limits.length() == 0 &&
        targets.none { decision(it) != null || exceptions.optLong(it) > now }) {
      Shield.blockedPanes = 0L to emptySet()
      reportVisibility(false,now,epoch)
      resumed.clear()
      cursor = 0L
      main.post(clear)
      return (60_000L - now % 60_000L).coerceAtLeast(100)
    }

    // Rebuild from a bounded history after a worker gap. A lock event invalidates
    // all older observations. A pause from one activity must not erase its sibling.
    if (now - cursor !in 0..3000) {
      resumed.clear()
      cursor = now - 60_000
    }
    val observedAt = SystemClock.elapsedRealtime()
    val events = usage.queryEvents(cursor, now) ?: error("Usage unavailable")
    cursor = now
    val event = UsageEvents.Event()
    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> resumed.resume(event.packageName, event.className)
        UsageEvents.Event.ACTIVITY_PAUSED, UsageEvents.Event.ACTIVITY_STOPPED ->
          resumed.pause(event.packageName, event.className)
        UsageEvents.Event.SCREEN_NON_INTERACTIVE, UsageEvents.Event.KEYGUARD_SHOWN,
        UsageEvents.Event.DEVICE_SHUTDOWN -> resumed.clear()
      }
    }
    val snapshot = if (BuildConfig.WINDOW_SHIELD && Shield.connected && prefs.getBoolean("window_opt_in",false))
      Shield.panes?.takeIf { SystemClock.elapsedRealtime() - it.at in 0..1500 } else null
    val selective = snapshot?.multiple == true
    val visible = if (selective) snapshot!!.targets.mapTo(linkedSetOf()) { it.name } else resumed.packages()
    if (!selective) Shield.blockedPanes = 0L to emptySet()
    val mixed = visible.size > 1 && visible.any { it in targets } &&
      visible.any { it !in targets || exceptions.optLong(it) > now }
    if (visible.isEmpty() || visible.any { it !in targets } ||
        (!selective && visible.any { exceptions.optLong(it) > now })) {
      Shield.blockedPanes = 0L to emptySet()
      reportVisibility(mixed,now,epoch)
      main.post(clear)
      return 650
    }
    val latest = visible.lastOrNull() ?: return 650
    var dayEnd = 0L
    var nextHour = 0L
    if (budgets || visible.any { limits.optInt(it) > 0 }) {
      val date = Calendar.getInstance().apply {
        timeInMillis = now
        set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
      }
      val start = date.timeInMillis
      date.add(Calendar.DAY_OF_YEAR, 1)
      val hour = Calendar.getInstance().apply {
        timeInMillis = now
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }.timeInMillis
      dayEnd = date.timeInMillis
      nextHour = hour + 3600000L
      if (raw != usageTargets || latest != usageName || now >= usageUntil || usageUntil - now > 5000) {
        val stream = usage.queryEvents(start, now) ?: error("Usage unavailable")
        val next = UsageWindow(targets, hour)
        while (stream.hasNextEvent()) {
          stream.getNextEvent(event)
          when (event.eventType) {
            UsageEvents.Event.ACTIVITY_RESUMED -> next.resume(event.packageName, event.timeStamp)
            UsageEvents.Event.ACTIVITY_PAUSED -> next.pause(event.packageName, event.timeStamp)
            UsageEvents.Event.SCREEN_NON_INTERACTIVE, UsageEvents.Event.DEVICE_SHUTDOWN -> next.finish(event.timeStamp)
          }
        }
        next.finish(now)
        window = next
        usageUntil = minOf(now + 5000, date.timeInMillis, nextHour)
        usageName = latest
        usageTargets = raw
      }
    }
    fun restriction(pkg: String): BlockDecision? {
      if (exceptions.optLong(pkg) > now) return null
      val limit = limits.optInt(pkg)
      val until = if (limit > 0 && window.used(pkg) >= limit * 60_000L) dayEnd else 0L
      return decision(pkg, until)
        ?: window.quota(pkg, now, dayEnd, nextHour, daily, hourly, opens)
        ?: if (wait > 0) BlockDecision("What do you want to do here?", "Mindful opening", 0) else null
    }
    val decisions = visible.associateWith { restriction(it) }
    if (selective) {
      main.post(clear)
      val stamps = JSONObject(raw)
      val roles = ProtectedApplicationPolicy.roles(this)
      val blocked = visible.filterTo(mutableSetOf()) { pkg ->
        val stamp = stamps.optString(pkg)
        decisions[pkg] != null && stamp.isNotBlank() && ProtectedApplicationPolicy.stamp(this,pkg,roles) == stamp
      }
      if (generation == epoch && running && enabled() && unlocked() &&
          prefs.getString("shield_targets","") == raw && prefs.getBoolean("window_opt_in",false)) {
        Shield.blockedPanes = SystemClock.elapsedRealtime() to blocked
      }
      reportVisibility(blocked.isNotEmpty(),now,epoch)
      return 400
    }
    reportVisibility(visible.size > 1 && decisions.values.any { it == null } && decisions.values.any { it != null },now,epoch)
    val name = resumed.candidate(targets) { decisions[it] != null }
    val block = decisions[name]
    if (name == null || block == null) { main.post(clear); return 650 }
    val stamps = JSONObject(raw)
    val roles = ProtectedApplicationPolicy.roles(this)
    if (resumed.packages().any { pkg ->
        val stamp = stamps.optString(pkg)
        stamp.isBlank() || ProtectedApplicationPolicy.stamp(this, pkg, roles) != stamp
      }) {
      main.post(clear)
      return 650
    }
    main.post {
      if (Shield.panes?.multiple == true || generation != epoch || !running || !enabled() || !unlocked() || !Settings.canDrawOverlays(this) ||
        prefs.getString("shield_targets", "") != raw || prefs.getLong("shield_break", 0) > System.currentTimeMillis() ||
        SystemClock.elapsedRealtime() - observedAt > 500) hide()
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
    if (current == name && label == rule.ruleLabel && System.currentTimeMillis() < rebuildAt) return
    hide()
    val level = prefs.getInt("shield_level", 2)
    val mindful = rule.ruleLabel == "Mindful opening"
    val delay = maxOf(if (mindful) wait else 0, listOf(0, 0, 5, 15, 60)[level])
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
    val owner = prefs.getString("shield_owner","").orEmpty()
    val policy = AllowanceLedger.policy(prefs)
    val status = AllowanceLedger.status(prefs, System.currentTimeMillis())
    val options = (status["options"] as List<*>).filterIsInstance<Int>()
    val next = status["next"] as Long
    val midnight = Calendar.getInstance().apply {
      add(Calendar.DAY_OF_YEAR, 1)
      set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis
    rebuildAt = if (next > System.currentTimeMillis()) next else midnight
    fun duration(s: Int) = if (s % 60 == 0) "${s/60} min" else "${s}s"
    val scope = if (policy.group) "selected group" else "this app"
    var selected = options.indexOf(if (mindful) 300 else 60).coerceAtLeast(0)
    val budget = policy.daily - (status["seconds"] as Int)
    val info = text(when {
      next > System.currentTimeMillis() -> "Next request at " + android.text.format.DateFormat.getTimeFormat(this).format(java.util.Date(next))
      options.isEmpty() -> "No more access available today"
      else -> "${duration(budget.coerceAtLeast(0))} left today · ${status["requests"]}/${policy.requests} requests used"
    }, 15f)
    if (options.size > 1) {
      val choices = RadioGroup(this).apply { orientation = RadioGroup.HORIZONTAL }
      options.forEachIndexed { i, seconds ->
        choices.addView(RadioButton(this).apply {
          id = View.generateViewId()
          text = duration(seconds)
          setTextColor(Color.WHITE)
          isChecked = i == selected
          setOnClickListener { selected = i }
        })
      }
      view.addView(HorizontalScrollView(this).apply { addView(choices) })
    }
    val proceed = button("Request access") {
      val seconds = options.getOrNull(selected) ?: return@button
      if (SystemClock.elapsedRealtime() < expires || !enabled() || !unlocked()) return@button
      val granted = AllowanceLedger.grant(prefs, owner, name, seconds, Shield.targets(this), policy.group)
      if (granted) hide() else info.text = "Access unavailable. Check your remaining budget."
    }
    if (options.isEmpty()) proceed.visibility = View.GONE
    button("Emergency exit · Stop Shield") {
      AllowanceLedger.event(prefs,"emergency")
      hide()
      stop(this)
    }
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
      proceed.text = if (left > 0) "Breathe · ${left}s" else
        "Allow $scope for ${duration(options.getOrNull(selected) ?: 0)}"
      val seconds = ((end - SystemClock.elapsedRealtime()) / 1000).coerceAtLeast(0)
      remaining?.text = "%d:%02d remaining".format(seconds / 60, seconds % 60)
      if (left > 0 || remaining != null || options.size > 1) main.postDelayed({ update() }, 1000)
    }
    update()
    val now = System.currentTimeMillis()
    val date = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.getDefault()).format(java.util.Date(now))
    if (now - lastCheck > 2000) {
      AllowanceLedger.event(prefs,"blocks")
      val count = if (prefs.getString("blocked_attempts_date", "") == date) prefs.getInt("blocked_attempts_today", 0) else 0
      prefs.edit().putString("blocked_attempts_date", date).putInt("blocked_attempts_today", count + 1)
        .putLong("shield_last_block", now).putString("shield_last_package", name).apply()
      lastCheck = now
    }
  }
}
