package expo.modules.digitalwellbeing

import java.util.Calendar
import java.util.TimeZone

internal data class ParsedSchedule(
  val name: String, val enabled: Boolean, val startMinutes: Int, val endMinutes: Int,
  val activeDays: Set<Int>, val packages: Set<String>, val timezone: String
)

internal data class BlockDecision(val reason: String, val ruleLabel: String, val remainingMillis: Long)

// The service supplies verified targets, consent, and usage. No Android calls in the rule evaluator.
internal object RestrictionEngine {
  const val DAY = 86_400_000L

  // Elapsed time includes sleep and survives process death. Wall time is the fallback across boots.
  fun deadline(wall: Long, elapsedEnd: Long, sameBoot: Boolean, now: Long, elapsed: Long): Long {
    if (wall <= 0) return 0
    val left = if (sameBoot && elapsedEnd > 0) elapsedEnd - elapsed else wall - now
    return if (left in 1..DAY) now + left else 0
  }

  fun evaluate(
    name: String, now: Long, schedules: List<ParsedSchedule>, studyUntil: Long, detoxUntil: Long,
    quickUntil: Long, exceptionUntil: Long, manual: Boolean, limitMinutes: Int, limitUntil: Long
  ): BlockDecision? {
    if (exceptionUntil > now) return null
    if (manual) return BlockDecision("Turn off manual blocking in Digital wellbeing", "Manual", 0)
    var result: BlockDecision? = null
    fun include(until: Long, label: String, reason: String) {
      if (until > now && until - now > (result?.remainingMillis ?: 0L))
        result = BlockDecision(reason, label, until - now)
    }
    if (limitMinutes > 0) include(limitUntil, "Daily Usage Limit", "Daily limit of ${limitMinutes}m reached")
    include(quickUntil, "Quick Block", "Quick block active")
    for (rule in schedules) {
      if (!rule.enabled || name !in rule.packages || rule.startMinutes == rule.endMinutes) continue
      val zone = if (rule.timezone.isBlank() || rule.timezone == "LOCAL") TimeZone.getDefault()
        else TimeZone.getTimeZone(rule.timezone)
      val cal = Calendar.getInstance(zone).apply { timeInMillis = now }
      val minutes = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
      val day = (cal.get(Calendar.DAY_OF_WEEK) + 5) % 7
      val overnight = rule.startMinutes > rule.endMinutes
      val afterMidnight = overnight && minutes < rule.endMinutes
      val startDay = if (afterMidnight) (day + 6) % 7 else day
      if (startDay !in rule.activeDays) continue
      if (!afterMidnight && (minutes < rule.startMinutes || (!overnight && minutes >= rule.endMinutes))) continue
      if (overnight && !afterMidnight) cal.add(Calendar.DATE, 1)
      cal.set(Calendar.HOUR_OF_DAY, rule.endMinutes / 60)
      cal.set(Calendar.MINUTE, rule.endMinutes % 60)
      cal.set(Calendar.SECOND, 0)
      cal.set(Calendar.MILLISECOND, 0)
      include(cal.timeInMillis, rule.name, "Scheduled focus window: ${rule.name}")
    }
    include(detoxUntil, "Digital Detox", "Your independent countdown is running")
    include(studyUntil, "Strict Focus", "Your study session is in progress")
    return result
  }
}
