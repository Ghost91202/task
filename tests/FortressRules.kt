package expo.modules.digitalwellbeing

import java.util.Calendar
import java.util.TimeZone

fun main() {
  val now = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
    clear()
    set(2026, Calendar.DECEMBER, 21, 0, 30)
  }.timeInMillis
  val sunday = ParsedSchedule("Night", true, 1380, 60, setOf(6), setOf("target"), "UTC")
  fun evaluate(at: Long = now, name: String = "target", pause: Long = 0, detox: Long = 0) =
    RestrictionEngine.evaluate(name, at, listOf(sunday), 0, detox, 0, pause, false, 0, 0)
  check(evaluate()?.remainingMillis == 1800000L)
  check(evaluate(now + 1800000) == null)
  check(evaluate(name = "other") == null)
  check(evaluate(pause = now + 1) == null)
  check(evaluate(detox = now + 3600000)?.ruleLabel == "Digital Detox")
  check(RestrictionEngine.deadline(now + 3600000, 5000, true, now, 5000) == 0L)
  check(RestrictionEngine.deadline(now + 3600000, 5000, false, now, 0) == now + 3600000)
  println("7 rule checks passed")
}
