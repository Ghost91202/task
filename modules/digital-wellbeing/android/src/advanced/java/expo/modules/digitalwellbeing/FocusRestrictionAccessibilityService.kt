package expo.modules.digitalwellbeing

import android.Manifest
import android.accessibilityservice.AccessibilityService
import android.app.AppOpsManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.BroadcastReceiver
import android.content.IntentFilter
import android.os.SystemClock
import androidx.core.content.ContextCompat
import java.util.concurrent.Executors
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.view.accessibility.AccessibilityEvent
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap

class FocusRestrictionAccessibilityService : AccessibilityService() {
  private val enforcementHandler = Handler(Looper.getMainLooper())
  private val worker = Executors.newSingleThreadExecutor()
  private val usageCache = ConcurrentHashMap<String, Pair<Long, Long>>()
  private val querying = ConcurrentHashMap.newKeySet<String>()
  private var lastBlockToastTime = 0L
  private var lastBlockedTimeMillis = 0L
  private var lastBlockedPackage: String? = null
  private var current: CachedRules? = null
  @Volatile private var generation = 0
  private var bound = false
  private val resume = Runnable { refresh() }
  private val preferenceListener = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
    if (key == null || key in RULE_PREFERENCE_KEYS) refresh()
  }
  private val packages = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      val changed = intent.data?.schemeSpecificPart ?: return
      if (ProtectedApplicationPolicy.reviewed(changed)) refresh()
    }
  }

  private fun filter(names: Set<String>) {
    current = null
    Shield.filteredCount = 0
    val info = serviceInfo ?: return
    info.eventTypes = if (names.isEmpty()) 0 else AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
    // Android interprets an empty list as all packages.
    info.packageNames = if (names.isEmpty()) arrayOf("invalid.no.shield.targets") else names.toTypedArray()
    serviceInfo = info
    Shield.filteredCount = names.size
  }

  private fun runOnWorker(block: () -> Unit) {
    if (worker.isShutdown) return
    runCatching { worker.execute(block) }
  }

  private fun refresh() {
    if (!bound) return
    val version = ++generation
    filter(emptySet())
    enforcementHandler.removeCallbacks(resume)
    usageCache.clear()
    val prefs = Shield.prefs(this)
    if (!BuildConfig.ADVANCED_SHIELD || !prefs.getBoolean("shield_opt_in", false)) return
    val pause = prefs.getLong("shield_break", 0L)
    val remaining = pause - System.currentTimeMillis()
    if (remaining > 0L) {
      if (pause != Long.MAX_VALUE) enforcementHandler.postDelayed(resume, remaining)
      return
    }
    runOnWorker {
      if (version != generation) return@runOnWorker
      val rules = runCatching { getRules(prefs) }.getOrNull() ?: return@runOnWorker
      if (rules.blockedPackages.isEmpty()) return@runOnWorker
      enforcementHandler.post {
        if (!bound || version != generation) return@post
        filter(rules.blockedPackages)
        current = rules
        for (name in rules.dailyLimits.keys.intersect(rules.blockedPackages)) updateUsage(name)
      }
    }
  }

  override fun onServiceConnected() {
    super.onServiceConnected()
    if (!BuildConfig.ADVANCED_SHIELD) {
      disableSelf()
      return
    }
    if (bound) return
    bound = true
    Shield.connected = true
    Shield.disable = { enforcementHandler.post { if (bound) disableSelf() } }
    Shield.prefs(this).registerOnSharedPreferenceChangeListener(preferenceListener)
    ContextCompat.registerReceiver(this, packages, IntentFilter().apply {
      addAction(Intent.ACTION_PACKAGE_CHANGED)
      addAction(Intent.ACTION_PACKAGE_REMOVED)
      addAction(Intent.ACTION_PACKAGE_ADDED)
      addDataScheme("package")
    }, ContextCompat.RECEIVER_NOT_EXPORTED)
    refresh()
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (!BuildConfig.ADVANCED_SHIELD || !bound || event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    val name = event.packageName?.toString() ?: return
    if (ProtectedApplicationPolicy.isExplicitlyProtected(name)) return
    val rules = current ?: return
    if (name !in rules.blockedPackages || SystemClock.uptimeMillis() - event.eventTime !in 0..1500L) return
    val prefs = Shield.prefs(this)
    if (!prefs.getBoolean("shield_opt_in", false) || prefs.getLong("shield_break", 0) > System.currentTimeMillis()) return
    val decision = evaluateBlock(name, rules, prefs) ?: return
    // Never act on a remembered foreground app. Other packages are filtered
    // out, so switching to a payment or emergency app produces no event here.
    performBlock(name, decision, prefs)
  }

  override fun onInterrupt() { refresh() }

  private fun disconnect() {
    if (!bound) return
    bound = false
    generation++
    current = null
    Shield.connected = false
    Shield.filteredCount = 0
    Shield.disable = null
    runCatching { unregisterReceiver(packages) }
    val prefs = Shield.prefs(this)
    prefs.unregisterOnSharedPreferenceChangeListener(preferenceListener)
    prefs.edit().putBoolean("shield_opt_in", false).apply()
    enforcementHandler.removeCallbacksAndMessages(null)
    usageCache.clear()
  }

  override fun onUnbind(intent: Intent?): Boolean {
    disconnect()
    return super.onUnbind(intent)
  }

  override fun onDestroy() {
    disconnect()
    worker.shutdownNow()
    super.onDestroy()
  }

  private fun getRules(preferences: SharedPreferences): CachedRules {
    val blockedPackages = Shield.targets(this)
    val schedules = parseSchedules(preferences.getString("schedules_json", "[]"))
    val dailyLimits = parseIntMap(preferences.getString("daily_limits_json", "{}"))
    val temporaryBlocks = parseLongMap(preferences.getString("temporary_blocks_json", "{}"))
    val temporaryExceptions = parseLongMap(preferences.getString("temporary_exceptions_json", "{}"))
    val subject = preferences.getString("subject_filter", "").orEmpty()
    val strictFocusUntil = if (subject.isEmpty() || subject == preferences.getString("focus_subject", "")) {
      preferences.getLong("strict_focus_until", 0L)
    } else 0L
    val detoxUntil = preferences.getLong("detox_until", 0L)
    val consent = preferences.getBoolean("shield_opt_in", false)

    val parsed = CachedRules(
      blockedPackages = blockedPackages,
      schedules = schedules,
      dailyLimits = dailyLimits,
      temporaryBlocks = temporaryBlocks,
      temporaryExceptions = temporaryExceptions,
      strictFocusUntil = strictFocusUntil,
      detoxUntil = detoxUntil,
      accessibilityConsent = consent
    )
    return parsed
  }

  private fun performBlock(
    packageName: String,
    decision: BlockDecision,
    preferences: SharedPreferences
  ) {
    val now = System.currentTimeMillis()
    if (packageName == lastBlockedPackage && now - lastBlockedTimeMillis < BLOCK_DEBOUNCE_MILLIS) {
      return
    }
    if (!performGlobalAction(GLOBAL_ACTION_HOME)) return
    lastBlockedPackage = packageName
    lastBlockedTimeMillis = now

    val appLabel = try {
      packageManager.getApplicationLabel(packageManager.getApplicationInfo(packageName, 0)).toString()
    } catch (_: Exception) {
      packageName
    }

    // Increment daily blocked attempt counter and store pending feedback for 7ask UI
    val todayKey = currentDateKey()
    val storedDate = preferences.getString("blocked_attempts_date", "")
    val currentCount = if (storedDate == todayKey) preferences.getInt("blocked_attempts_today", 0) else 0
    preferences.edit()
      .putString("blocked_attempts_date", todayKey)
      .putInt("blocked_attempts_today", currentCount + 1)
      .putString("pending_blocked_package", packageName)
      .putString("pending_blocked_label", appLabel)
      .putString("pending_blocked_reason", decision.reason)
      .putString("pending_blocked_rule", decision.ruleLabel)
      .putLong("pending_blocked_remaining_ms", decision.remainingMillis)
      .putLong("shield_last_block", now)
      .putString("shield_last_package", packageName)
      .putLong("pending_blocked_timestamp", now)
      .apply()

    // Display debounced toast
    if (now - lastBlockToastTime > 2500L) {
      lastBlockToastTime = now
      try {
        enforcementHandler.post {
          Toast.makeText(
            applicationContext,
            "7ask Focus: $appLabel is paused (${decision.reason})",
            Toast.LENGTH_SHORT
          ).show()
        }
      } catch (_: Exception) {}
    }
  }

  private fun evaluateBlock(
    packageName: String,
    rules: CachedRules,
    preferences: SharedPreferences
  ): BlockDecision? {
    if (packageName !in rules.blockedPackages) return null
    if (!rules.accessibilityConsent) return null

    val now = System.currentTimeMillis()
    val exceptionUntil = rules.temporaryExceptions[packageName] ?: 0L
    if (exceptionUntil > now) return null

    val strictRemaining = (rules.strictFocusUntil - now).coerceAtLeast(0L)
    val detoxRemaining = (rules.detoxUntil - now).coerceAtLeast(0L)
    val tempBlockUntil = rules.temporaryBlocks[packageName] ?: 0L
    val tempRemaining = (tempBlockUntil - now).coerceAtLeast(0L)

    val activeSchedule = rules.schedules.firstOrNull {
      it.enabled && scheduleAppliesToPackage(it, packageName) && isScheduleActive(it, now)
    }

    val limitMinutes = rules.dailyLimits[packageName] ?: 0
    val dailyLimitReached = limitMinutes > 0 && isDailyLimitReached(packageName, limitMinutes)
    if (dailyLimitReached) runOnWorker { notifyDailyLimitReached(packageName, preferences) }

    if (dailyLimitReached) {
      return BlockDecision(
        reason = "Daily limit of ${limitMinutes}m reached",
        ruleLabel = "Daily Usage Limit",
        remainingMillis = millisUntilMidnight()
      )
    }

    if (tempRemaining > 0L) {
      return BlockDecision(
        reason = "Quick block active",
        ruleLabel = "Temporary Block",
        remainingMillis = tempRemaining
      )
    }

    if (activeSchedule != null) {
      return BlockDecision(
        reason = "Scheduled focus window: ${activeSchedule.name}",
        ruleLabel = activeSchedule.name,
        remainingMillis = 0L
      )
    }

    if (packageName in rules.blockedPackages) {
      if (detoxRemaining > 0L) {
        return BlockDecision(
          reason = "Digital Detox session active",
          ruleLabel = "Digital Detox",
          remainingMillis = detoxRemaining
        )
      }
      if (strictRemaining > 0L) {
        return BlockDecision(
          reason = "Strict Focus session active",
          ruleLabel = "Strict Focus",
          remainingMillis = strictRemaining
        )
      }
    }

    return null
  }

  private fun updateUsage(name: String) {
    if (!bound || !querying.add(name)) return
    val version = generation
    runOnWorker {
      try {
        if (version != generation) return@runOnWorker
        val used = runCatching { if (hasUsageAccess()) getTodayUsageMillis(name) else 0L }.getOrDefault(0L)
        enforcementHandler.post {
          if (bound && version == generation) usageCache[name] = used to System.currentTimeMillis()
        }
      } finally {
        querying.remove(name)
      }
    }
  }

  private fun isDailyLimitReached(name: String, minutes: Int): Boolean {
    if (!hasUsageAccess()) return false
    val cached = usageCache[name]
    val now = System.currentTimeMillis()
    if (cached == null || now - cached.second >= USAGE_CACHE_TTL_MILLIS) updateUsage(name)
    if (cached == null || now < cached.second) return false
    val start = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    if (cached.second < start.timeInMillis) return false
    return cached.first >= minutes * 60000L
  }

  private fun hasUsageAccess(): Boolean {
    val appOps = getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    return appOps.checkOpNoThrow(
      AppOpsManager.OPSTR_GET_USAGE_STATS,
      Process.myUid(),
      applicationContext.packageName
    ) == AppOpsManager.MODE_ALLOWED
  }

  private fun getTodayUsageMillis(packageName: String): Long {
    val calendar = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    val startOfDay = calendar.timeInMillis
    val endOfDay = System.currentTimeMillis()
    val usageManager = getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val events = usageManager.queryEvents(startOfDay, endOfDay)
    val event = UsageEvents.Event()
    var totalMillis = 0L
    var activeStart: Long? = null
    var sawAnyEventForPkg = false

    while (events.hasNextEvent()) {
      events.getNextEvent(event)
      if (event.packageName != packageName) continue
      when (event.eventType) {
        UsageEvents.Event.ACTIVITY_RESUMED -> {
          sawAnyEventForPkg = true
          if (activeStart == null) activeStart = event.timeStamp
        }
        UsageEvents.Event.ACTIVITY_PAUSED, UsageEvents.Event.ACTIVITY_STOPPED -> {
          val started = activeStart
          if (started != null && event.timeStamp >= started) {
            totalMillis += (event.timeStamp - started)
          } else if (!sawAnyEventForPkg && event.timeStamp >= startOfDay) {
            // App was already open across midnight before the first pause/stop
            totalMillis += (event.timeStamp - startOfDay)
          }
          sawAnyEventForPkg = true
          activeStart = null
        }
      }
    }

    val remaining = activeStart
    if (remaining != null && endOfDay >= remaining) {
      totalMillis += (endOfDay - remaining)
    }
    return totalMillis
  }

  private fun millisUntilMidnight(): Long {
    val nextMidnight = Calendar.getInstance().apply {
      add(Calendar.DAY_OF_MONTH, 1)
      set(Calendar.HOUR_OF_DAY, 0)
      set(Calendar.MINUTE, 0)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    return (nextMidnight.timeInMillis - System.currentTimeMillis()).coerceAtLeast(0L)
  }

  private fun currentDateKey(): String = Calendar.getInstance().let { calendar ->
    "%04d-%02d-%02d".format(
      calendar.get(Calendar.YEAR),
      calendar.get(Calendar.MONTH) + 1,
      calendar.get(Calendar.DAY_OF_MONTH)
    )
  }

  private fun notifyDailyLimitReached(packageName: String, preferences: SharedPreferences) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) return

    val dateKey = currentDateKey()
    val notificationKey = "limit_notified_${packageName}_$dateKey"
    if (preferences.getBoolean(notificationKey, false)) return

    val pm = applicationContext.packageManager
    val appLabel = try {
      pm.getApplicationLabel(pm.getApplicationInfo(packageName, 0)).toString()
    } catch (_: Exception) {
      packageName
    }
    val channelId = "daily_app_limits"
    try {
      val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        notificationManager.createNotificationChannel(
          NotificationChannel(channelId, "7ask App Usage Limits", NotificationManager.IMPORTANCE_DEFAULT)
        )
      }

      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(this, channelId)
      } else {
        Notification.Builder(this)
      }
      val smallIcon = if (applicationInfo.icon != 0) applicationInfo.icon else android.R.drawable.ic_lock_idle_alarm
      val notification = builder
        .setSmallIcon(smallIcon)
        .setContentTitle("7ask: Daily app limit reached")
        .setContentText("Your daily limit for $appLabel has been reached.")
        .setAutoCancel(true)
        .build()
      notificationManager.notify(packageName.hashCode() and 0x7fffffff, notification)

      val editor = preferences.edit().putBoolean(notificationKey, true)
      for (existingKey in preferences.all.keys) {
        if (existingKey.startsWith("limit_notified_") && !existingKey.endsWith("_$dateKey")) {
          editor.remove(existingKey)
        }
      }
      editor.apply()
    } catch (_: Exception) {}
  }

  private fun parseSchedules(raw: String?): List<ParsedSchedule> {
    val array = try {
      JSONArray(raw ?: "[]")
    } catch (_: Exception) {
      return emptyList()
    }
    return (0 until array.length()).mapNotNull { idx ->
      val obj = array.optJSONObject(idx) ?: return@mapNotNull null
      val startMinutes = parseMinutes(obj.optString("start_time")) ?: return@mapNotNull null
      val endMinutes = parseMinutes(obj.optString("end_time")) ?: return@mapNotNull null
      val daysArr = obj.optJSONArray("days") ?: return@mapNotNull null
      val activeDays = (0 until daysArr.length()).mapNotNull { dIdx ->
        val day = daysArr.optInt(dIdx, -1)
        if (day in 0..6) (day + 6) % 7 else null
      }.toSet()
      val packagesArr = obj.optJSONArray("package_names")
      val packages = if (packagesArr != null) {
        (0 until packagesArr.length()).mapNotNull { pIdx ->
          packagesArr.optString(pIdx).takeIf { it.isNotBlank() }
        }.toSet()
      } else {
        emptySet()
      }
      ParsedSchedule(
        name = obj.optString("name", "Focus Schedule").ifBlank { "Focus Schedule" },
        enabled = obj.optBoolean("enabled", false),
        startMinutes = startMinutes,
        endMinutes = endMinutes,
        activeDays = activeDays,
        packages = packages,
        timezone = obj.optString("timezone", "")
      )
    }
  }

  private fun parseIntMap(raw: String?): Map<String, Int> {
    return try {
      val obj = JSONObject(raw ?: "{}")
      val map = HashMap<String, Int>(obj.length())
      val keys = obj.keys()
      while (keys.hasNext()) {
        val k = keys.next()
        val v = obj.optInt(k, 0)
        if (v > 0) map[k] = v
      }
      map
    } catch (_: Exception) {
      emptyMap()
    }
  }

  private fun parseLongMap(raw: String?): Map<String, Long> {
    return try {
      val obj = JSONObject(raw ?: "{}")
      val map = HashMap<String, Long>(obj.length())
      val keys = obj.keys()
      while (keys.hasNext()) {
        val k = keys.next()
        val v = obj.optLong(k, 0L)
        if (v > 0L) map[k] = v
      }
      map
    } catch (_: Exception) {
      emptyMap()
    }
  }

  private fun scheduleAppliesToPackage(schedule: ParsedSchedule, packageName: String): Boolean {
    return packageName in schedule.packages
  }

  private fun isScheduleActive(schedule: ParsedSchedule, nowMillis: Long): Boolean {
    val timeZone = if (schedule.timezone == "LOCAL" || schedule.timezone.isBlank()) {
      TimeZone.getDefault()
    } else if (schedule.timezone in TimeZone.getAvailableIDs()) {
      TimeZone.getTimeZone(schedule.timezone)
    } else {
      TimeZone.getDefault()
    }
    val calendar = Calendar.getInstance(timeZone).apply { timeInMillis = nowMillis }
    val currentMinutes = calendar.get(Calendar.HOUR_OF_DAY) * 60 + calendar.get(Calendar.MINUTE)
    val currentDay = (calendar.get(Calendar.DAY_OF_WEEK) + 5) % 7

    if (schedule.startMinutes == schedule.endMinutes) {
      return false
    }
    if (schedule.startMinutes < schedule.endMinutes) {
      return currentDay in schedule.activeDays &&
        currentMinutes >= schedule.startMinutes &&
        currentMinutes < schedule.endMinutes
    }

    val previousDay = (currentDay + 6) % 7
    return (currentDay in schedule.activeDays && currentMinutes >= schedule.startMinutes) ||
      (previousDay in schedule.activeDays && currentMinutes < schedule.endMinutes)
  }

  private fun parseMinutes(value: String): Int? {
    val parts = value.split(":")
    if (parts.size != 2) return null
    val hours = parts[0].toIntOrNull() ?: return null
    val minutes = parts[1].toIntOrNull() ?: return null
    if (hours !in 0..23 || minutes !in 0..59) return null
    return hours * 60 + minutes
  }

  private data class CachedRules(
    val blockedPackages: Set<String>,
    val schedules: List<ParsedSchedule>,
    val dailyLimits: Map<String, Int>,
    val temporaryBlocks: Map<String, Long>,
    val temporaryExceptions: Map<String, Long>,
    val strictFocusUntil: Long,
    val detoxUntil: Long,
    val accessibilityConsent: Boolean
  )

  private data class ParsedSchedule(
    val name: String,
    val enabled: Boolean,
    val startMinutes: Int,
    val endMinutes: Int,
    val activeDays: Set<Int>,
    val packages: Set<String>,
    val timezone: String
  )

  private data class BlockDecision(
    val reason: String,
    val ruleLabel: String,
    val remainingMillis: Long
  )

  companion object {
    private const val BLOCK_DEBOUNCE_MILLIS = 1_500L
    private const val USAGE_CACHE_TTL_MILLIS = 15_000L

    private val RULE_PREFERENCE_KEYS = setOf(
      "shield_targets", "shield_break", "focus_subject", "subject_filter",
      "schedules_json",
      "daily_limits_json",
      "temporary_blocks_json",
      "temporary_exceptions_json",
      "strict_focus_until",
      "detox_until",
      "shield_opt_in"
    )
  }
}
