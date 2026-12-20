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
  val budget = UsageWindow(selected, 0)
  budget.resume("social", 0)
  budget.resume("video", 30000)
  budget.resume("social", 60000)
  budget.finish(61000)
  fun byQuota(day: Int = 0, hour: Int = 0, launches: Int = 0) =
    windows.candidate(selected) { budget.quota(it, 61000, 86400000, 3600000, day, hour, launches) != null }
  windows.resume("video", "watch")
  check(byQuota(launches = 1) == null)
  windows.resume("social", "feed")
  check(byQuota(day = 1) == "social")
  check(byQuota(hour = 1) == "social")
  check(byQuota(day = 2) == null)
  check(byQuota(launches = 1) == null)
  windows.pause("video", "watch")
  check(byQuota(launches = 1) == "social")
  windows.resume("settings", "main")
  check(byQuota(day = 1) == null)
  check(ResumedWindows.breakDelay(now, now + 750) == 750L)
  check(ResumedWindows.breakDelay(now, now) == 0L)
  check(ResumedWindows.breakDelay(now, now - 1) == 0L)
  check(ResumedWindows.breakDelay(now, Long.MAX_VALUE) == 60000L)
  // Exercise all orderings of three different panes and all exception sets.
  var combinations = 0
  val panes = setOf("social", "video", "reader")
  for (first in panes) for (second in panes - first) {
    val order = listOf(first, second, (panes - first - second).single())
    for (targetMask in 0..7) for (ruleMask in 0..7) for (paused in 0..7) {
      windows.clear()
      val targets = mutableSetOf<String>()
      val restricted = mutableSetOf<String>()
      val shown = mutableListOf<String>()
      for ((i, pkg) in order.withIndex()) {
        windows.resume(pkg, "activity")
        if (targetMask and (1 shl i) != 0) targets.add(pkg)
        if (ruleMask and (1 shl i) != 0) restricted.add(pkg)
        if (paused and (1 shl i) == 0) shown.add(pkg)
      }
      for (pkg in panes - shown.toSet()) windows.pause(pkg, "activity")
      val expected = if ((shown - (targets intersect restricted)).isEmpty()) shown.lastOrNull() else null
      check(windows.candidate(targets) { it in restricted } == expected)
      combinations++
    }
  }
  check(combinations == 3072)
  val policy = AllowancePolicy()
  fun remaining(spent: Int=0, count: Int=0, next: Long=0, midnight: Long=3601000) =
    policy.available(spent,count,next,1000L,midnight)
  check(remaining()==300)
  check(remaining(850)==50)
  check(remaining(900)==0)
  check(remaining(950)==0)
  check(remaining(count=3)==0)
  check(remaining(next=1001)==0)
  check(remaining(next=1000)==300)
  check(remaining(midnight=31000)==30)
  check(remaining(midnight=1000)==0)
  check(policy.options(remaining(midnight=30999)).isEmpty())
  check(policy.options(remaining())==listOf(30,60,120,300))
  check(policy.copy(maximum=91).options(91)==listOf(30,60,91))
  println("12 allowance checks passed")
  println("46 baseline checks, 4 break checks and $combinations pane combinations passed")
}
