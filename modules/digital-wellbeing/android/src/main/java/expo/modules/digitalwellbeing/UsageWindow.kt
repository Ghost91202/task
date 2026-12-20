package expo.modules.digitalwellbeing

// A resumed activity closes the previous interval, including multi-window transitions.
// Only selected packages are accumulated. No event history leaves this object.
internal class UsageWindow(private val targets: Set<String>, private val hour: Long) {
  private var active: String? = null
  private var since = 0L
  private val totals = mutableMapOf<String, Long>()
  private val launches = mutableMapOf<String, Int>()
  private var last: String? = null
  private var ended = 0L
  var hourly = 0L
    private set

  fun resume(name: String?, time: Long) {
    if (name == active) return
    finish(time)
    if (name != null && name in targets) {
      active = name
      since = time
      if (last != name || time - ended > 1500) launches[name] = openings(name) + 1
    } else last = null
  }

  fun pause(name: String?, time: Long) {
    if (name == active) finish(time)
  }

  fun finish(time: Long) {
    val name = active ?: return
    totals[name] = used(name) + (time - since).coerceAtLeast(0)
    hourly += (time - maxOf(hour, since)).coerceAtLeast(0)
    last = name
    ended = time
    active = null
  }

  fun openings(name: String) = launches[name] ?: 0
  fun used(name: String) = totals[name] ?: 0L
  fun total() = totals.values.sum()

  fun quota(name: String, now: Long, dayEnd: Long, nextHour: Long,
            daily: Int, hourlyMinutes: Int, opens: Int): BlockDecision? = when {
    daily > 0 && total() >= daily * 60000L ->
      BlockDecision("Daily group budget reached", "Shared budget", dayEnd - now)
    opens > 0 && openings(name) > opens ->
      BlockDecision("You set a limit of $opens openings today", "Opening limit", dayEnd - now)
    hourlyMinutes > 0 && hourly >= hourlyMinutes * 60000L ->
      BlockDecision("Hourly group budget reached", "Shared budget", nextHour - now)
    else -> null
  }
}
