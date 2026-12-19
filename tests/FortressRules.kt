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
  val usage = UsageWindow(setOf("a", "b"), 5000)
  usage.resume("a", 0)
  usage.resume("a", 200)
  usage.resume("b", 6000)
  usage.pause("a", 6100)
  usage.pause("b", 7000)
  usage.resume("b", 7100)
  usage.finish(8100)
  check(usage.used("a") == 6000L)
  check(usage.total() == 8000L)
  check(usage.hourly == 3000L)
  check(usage.openings("b") == 1)
  val windows = ResumedWindows()
  val selected = setOf("social", "video")
  fun candidate() = windows.candidate(selected) { true }
  windows.resume("social", "feed")
  windows.resume("social", "post")
  windows.pause("social", "feed")
  check(candidate() == "social")
  windows.resume("video", "watch")
  check(candidate() == "video")
  check(windows.candidate(selected) { it == "social" } == null)
  windows.pause("video", "watch")
  check(candidate() == "social")
  windows.pause("social", "post")
  check(candidate() == null)
  for (other in listOf("dialer", "upi", "launcher", "settings", "other")) {
    for (first in listOf(true, false)) {
      windows.clear()
      if (first) windows.resume(other, "main")
      windows.resume("social", "feed")
      if (!first) windows.resume(other, "main")
      check(candidate() == null)
      windows.pause(other, "main")
      check(candidate() == "social")
    }
  }
  windows.clear()
  check(candidate() == null)
  windows.resume("social", "feed")
  windows.resume("social", "feed")
  windows.pause("social", "feed")
  check(candidate() == null)
  windows.resume("social", "feed")
  windows.resume(null, null)
  check(candidate() == null)
  println("11 rule and usage checks plus 28 window-state checks passed")
}
