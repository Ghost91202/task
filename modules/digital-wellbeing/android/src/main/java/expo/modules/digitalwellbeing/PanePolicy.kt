package expo.modules.digitalwellbeing

/** Only names from selected-package events are ever associated with IDs. */
internal data class Pane(val id: Int, val width: Int, val height: Int, val pip: Boolean)
internal data class PaneTarget(val pane: Pane, val name: String)
internal data class PaneSnapshot(val at: Long, val targets: Set<PaneTarget>, val multiple: Boolean)
internal object PanePolicy {
  fun identify(panes: List<Pane>, events: Map<Int,String>, verified: Set<String>): Set<PaneTarget> {
    val unique = panes.groupingBy { it.id }.eachCount()
    return panes.mapNotNull { pane ->
      val name = events[pane.id] ?: return@mapNotNull null
      if (name !in verified || pane.id < 0 || unique[pane.id] != 1 ||
        pane.width <= 0 || pane.height <= 0) null else PaneTarget(pane, name)
    }.toSet()
  }

  fun cover(snapshot: PaneSnapshot?, now: Long, blocked: Set<String>): Set<PaneTarget> {
    if (snapshot == null || now - snapshot.at !in 0..1500) return emptySet()
    return snapshot.targets.filterTo(mutableSetOf()) { it.name in blocked }
  }
}

// A Samsung task may disappear from the window list while its partner launches
// and then return with the same window ID and no new state-change event.
internal class WindowIdentity {
  private val observations = linkedMapOf<Int,Pair<String,Long>>()
  fun remember(id: Int, name: String, now: Long) {
    if (id < 0 || name.isBlank()) return
    observations.remove(id)
    observations[id] = name to now
    while (observations.size > 48) observations.remove(observations.keys.first())
  }
  fun visible(ids: Set<Int>, verified: Set<String>, now: Long): Map<Int,String> {
    observations.entries.removeAll { (_,entry) ->
      entry.first !in verified || now - entry.second !in 0..120_000L
    }
    val matches = mutableMapOf<Int,String>()
    for (id in ids) {
      val name = observations[id]?.first ?: continue
      observations[id] = name to now
      matches[id] = name
    }
    return matches
  }
  fun clear() = observations.clear()
}
