package expo.modules.digitalwellbeing

import java.time.Instant
import java.util.TimeZone

// Standalone Kotlin/JVM test. Compile alongside RestrictionEngine.kt.
fun main() {
  val minute = 60000L
  val hour = minute * 60
  val pkg = "org.example.reader"
  val start = Instant.parse("2026-12-14T23:00:00Z").toEpochMilli() // Monday
  fun decision(now: Long = start, focus: Long = 0, detox: Long = 0, quick: Long = 0,
               exception: Long = 0, manual: Boolean = false, limit: Long = 0,
               schedules: List<ParsedSchedule> = emptyList()) =
    RestrictionEngine.evaluate(pkg, now, schedules, focus, detox, quick, exception, manual, 20, limit)

  check(decision() == null)
  for (minutes in listOf(1, 5, 15, 30, 45, 60, 120, 137, 180, 360, 720, 1440)) {
    val end = start + minutes * minute
    check(decision(detox = end)?.remainingMillis == minutes * minute)
    check(decision(end - 1, detox = end)?.remainingMillis == 1L)
    check(decision(end, detox = end) == null)
  }
  val end = start + 2 * hour
  check(decision(focus = start + 25 * minute, detox = end)?.remainingMillis == 2 * hour)
  check(decision(start + 25 * minute, focus = 0, detox = end)?.remainingMillis == 95 * minute)
  check(decision(quick = end, focus = start + hour)?.ruleLabel == "Quick Block")
  check(decision(quick = end, exception = start + minute) == null)
  check(decision(start + minute, quick = end, exception = start + minute) != null)
  check(decision(manual = true, detox = end)?.ruleLabel == "Manual")
  check(decision(manual = true, exception = end) == null)
  check(decision(limit = start + hour)?.ruleLabel == "Daily Usage Limit")
  check(decision(start + hour, limit = start + hour) == null)

  val night = ParsedSchedule("Bedtime", true, 23 * 60, 7 * 60, setOf(0), setOf(pkg), "UTC")
  val rules = listOf(night)
  check(decision(start - 1, schedules = rules) == null)
  check(decision(schedules = rules)?.remainingMillis == 8 * hour)
  check(decision(end, schedules = rules)?.remainingMillis == 6 * hour)
  check(decision(start + 8 * hour, schedules = rules) == null)
  check(decision(start + 24 * hour, schedules = rules) == null)
  check(decision(start + 168 * hour, schedules = rules) != null)
  check(decision(schedules = listOf(night.copy(packages = emptySet()))) == null)
  check(decision(schedules = listOf(night.copy(enabled = false))) == null)
  val longer = night.copy(name = "Exam", startMinutes = 22 * 60, endMinutes = 9 * 60)
  check(decision(detox = end, schedules = listOf(night, longer))?.remainingMillis == 10 * hour)
  check(decision(start + 9 * hour, schedules = listOf(night, longer))?.ruleLabel == "Exam")
  val daytime = night.copy(startMinutes = 9 * 60, endMinutes = 12 * 60, timezone = "LOCAL")
  TimeZone.setDefault(TimeZone.getTimeZone("UTC"))
  check(decision(start - 14 * hour, schedules = listOf(daytime))?.remainingMillis == 3 * hour)
  TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"))
  check(decision(start - 14 * hour, schedules = listOf(daytime)) == null)
  val elapsedEnd = 10 * hour
  check(RestrictionEngine.deadline(end, elapsedEnd, true, start + 5 * hour, 9 * hour) == start + 6 * hour)
  check(RestrictionEngine.deadline(end, elapsedEnd, true, start - hour, elapsedEnd) == 0L)
  check(RestrictionEngine.deadline(end, elapsedEnd, false, start + hour, 0) == end)
  check(RestrictionEngine.deadline(end, elapsedEnd, false, end, 0) == 0L)
  check(RestrictionEngine.deadline(start + 25 * hour, 0, false, start, 0) == 0L)
  println("Native restriction rule checks passed")
}
