package expo.modules.digitalwellbeing

import android.content.SharedPreferences
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale
import java.text.SimpleDateFormat
import java.util.Date

// Only daily counts and granted seconds are retained. No package, reason or window history.
internal object AllowanceLedger {
  fun policy(p: SharedPreferences) = AllowancePolicy(
    p.getInt("access_daily",900), p.getInt("access_max",300),
    p.getInt("access_requests",3), p.getInt("access_cooldown",1800),
    p.getBoolean("access_group",false))
  private fun key(p: SharedPreferences) = "access_days:" + p.getString("shield_owner","")
  private fun day(now: Long) = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(now))
  private fun midnight(now: Long) = Calendar.getInstance().apply {
    timeInMillis = now
    add(Calendar.DAY_OF_YEAR,1)
    set(Calendar.HOUR_OF_DAY,0)
    set(Calendar.MINUTE,0)
    set(Calendar.SECOND,0)
    set(Calendar.MILLISECOND,0)
  }.timeInMillis
  private fun days(p: SharedPreferences) = JSONObject(p.getString(key(p),"{}") ?: "{}")
  private fun save(p: SharedPreferences, history: JSONObject, row: JSONObject, now: Long) =
    p.edit().putString(key(p),history.apply {
      put(day(now),row)
      if (length()>740) keys().asSequence().toList().sorted().dropLast(740).forEach { remove(it) }
    }.toString())

  @Synchronized fun event(p: SharedPreferences, kind: String) {
    if (p.getString("shield_owner","").isNullOrBlank()) return
    val now = System.currentTimeMillis()
    val history = days(p)
    val row = history.optJSONObject(day(now)) ?: JSONObject()
    row.put(kind,row.optInt(kind)+1)
    if (kind=="blocks") {
      val hour = "h" + Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
      row.put(hour,row.optInt(hour)+1)
    }
    save(p,history,row,now).apply()
  }

  @Synchronized fun status(p: SharedPreferences, now: Long): Map<String,Any> {
    val row = days(p).optJSONObject(day(now)) ?: JSONObject()
    val policy = policy(p)
    val next = row.optLong("next")
    val available = policy.available(row.optInt("seconds"),row.optInt("requests"),next,now,midnight(now))
    return mapOf("seconds" to row.optInt("seconds"), "requests" to row.optInt("requests"),
      "next" to next, "options" to policy.options(available))
  }

  @Synchronized fun grant(p: SharedPreferences, owner: String, pkg: String, seconds: Int,
                          verified: Set<String>, group: Boolean): Boolean {
    if (owner.isBlank() || owner!=p.getString("shield_owner","") || pkg !in verified) return false
    val now = System.currentTimeMillis()
    val policy = policy(p)
    val history = days(p)
    val row = history.optJSONObject(day(now)) ?: JSONObject()
    val spent = row.optInt("seconds")
    val count = row.optInt("requests")
    val end = midnight(now)
    val available = policy.available(spent,count,row.optLong("next"),now,end)
    if (seconds !in 30..available || (group && !policy.group)) return false
    val exceptions = JSONObject(p.getString("temporary_exceptions_json","{}") ?: "{}")
    val targets = if (group) verified else setOf(pkg)
    if (targets.any { exceptions.optLong(it)>now }) return false
    val until = now + seconds * 1000L
    targets.forEach { exceptions.put(it,until) }
    row.put("seconds",spent+seconds).put("requests",count+1)
      .put("next",minOf(end,until+policy.cooldown*1000L))
    save(p,history,row,now).putString("temporary_exceptions_json",exceptions.toString()).apply()
    return true
  }

  @Synchronized fun history(p: SharedPreferences, owner: String): String =
    if (owner.isNotBlank() && owner == p.getString("shield_owner","")) days(p).toString() else "{}"
}
