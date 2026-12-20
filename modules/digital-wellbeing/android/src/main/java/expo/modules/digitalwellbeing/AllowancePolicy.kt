package expo.modules.digitalwellbeing

internal data class AllowancePolicy(
  val daily: Int = 900, val maximum: Int = 300, val requests: Int = 3,
  val cooldown: Int = 1800, val group: Boolean = false
) {
  fun available(spent: Int, count: Int, next: Long, now: Long, midnight: Long): Int {
    if (count >= requests || now < next || midnight <= now) return 0
    return minOf(maximum, daily - spent, ((midnight - now) / 1000L).toInt()).coerceAtLeast(0)
  }
  fun options(available: Int): List<Int> =
    (listOf(30, 60, 120, 300, 600, 900, 1800) + maximum)
      .distinct().sorted().filter { it in 30..available }
}
