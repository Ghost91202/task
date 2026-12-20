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
