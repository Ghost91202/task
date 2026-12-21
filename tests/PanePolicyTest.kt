package expo.modules.digitalwellbeing

fun main() {
  val allowed = Pane(10,1080,1200,false)
  val unknown = Pane(11,600,600,false)
  val events = mapOf(10 to "calculator", 8 to "video", 9 to "social")
  val verified = setOf("video","social")
  val identity = WindowIdentity()
  val selectedApps = setOf("video")
  identity.remember(802,"video",100)
  check(identity.visible(setOf(802),selectedApps,101)[802]=="video")
  check(identity.visible(setOf(805),selectedApps,102).isEmpty())
  check(identity.visible(setOf(805,802),selectedApps,3200)==mapOf(802 to "video"))
  check(identity.visible(setOf(802),selectedApps,123201).isEmpty())
  identity.remember(802,"video",130000)
  check(identity.visible(setOf(802),emptySet(),130001).isEmpty())
  check(identity.visible(setOf(802),selectedApps,130002).isEmpty())
  identity.remember(802,"video",130003)
  identity.clear()
  check(identity.visible(setOf(802),selectedApps,130004).isEmpty())
  println("7 window re-entry checks passed")
  var cases = 0
  for (pip in listOf(false,true)) for (width in listOf(1,320,710,1080))
    for (height in listOf(1,200,930,1200,2400)) for (reverse in listOf(false,true)) {
      val selected = Pane(8,width,height,pip)
      val other = Pane(9,530,900,false)
      val panes = listOf(selected,allowed,other,unknown).let { if(reverse) it.reversed() else it }
      val targets = PanePolicy.identify(panes,events,verified)
      val snapshot = PaneSnapshot(1000,targets,true)
      check(targets.size==2)
      check(PanePolicy.cover(snapshot,1001,setOf("video")) == setOf(PaneTarget(selected,"video")))
      check(PanePolicy.cover(snapshot,1001,emptySet()).isEmpty())
      check(PanePolicy.cover(snapshot,1001,verified)==targets)
      check(PanePolicy.cover(snapshot,2501,verified).isEmpty())
      check(PanePolicy.cover(snapshot,999,verified).isEmpty())
      check(PanePolicy.identify(panes+selected,events,verified).none { it.name=="video" })
      check(PanePolicy.identify(panes,emptyMap(),verified).isEmpty())
      check(PanePolicy.identify(panes,events,emptySet()).isEmpty())
      check(PanePolicy.identify(listOf(selected.copy(width=0)),events,verified).isEmpty())
      cases++
    }
  println("$cases layout permutations passed")
}
