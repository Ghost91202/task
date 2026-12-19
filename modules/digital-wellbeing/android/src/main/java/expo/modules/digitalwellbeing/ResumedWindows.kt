package expo.modules.digitalwellbeing

/**
 * Worker-only, in-memory activity state. UsageEvents has no reliable window bounds
 * or unique task ID. Never infer that a paused PiP has stopped playing.
 */
internal class ResumedWindows {
  private data class Activity(val pkg: String, val component: String?)
  private val active = linkedSetOf<Activity>()

  fun resume(pkg: String?, component: String?) {
    if (pkg.isNullOrBlank()) return clear()
    val item = Activity(pkg, component)
    active.remove(item)
    active.add(item)
  }

  fun pause(pkg: String?, component: String?) {
    if (pkg.isNullOrBlank()) return clear()
    active.removeAll { it.pkg == pkg && (component == null || it.component == null || component == it.component) }
  }

  fun clear() = active.clear()

  fun packages() = active.mapTo(linkedSetOf()) { it.pkg }

  // A display-wide overlay must yield to ANY unselected or exempt window.
  // Never choose a target just because its resume event arrived last.
  fun candidate(targets: Set<String>, blocked: (String) -> Boolean): String? {
    val names = packages()
    if (names.any { it !in targets }) return null
    if (names.size > 1 && !names.all(blocked)) return null
    return active.lastOrNull()?.pkg
  }
}
