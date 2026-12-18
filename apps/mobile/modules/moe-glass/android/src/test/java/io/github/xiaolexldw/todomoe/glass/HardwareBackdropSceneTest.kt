package io.github.xiaolexldw.todomoe.glass

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class HardwareBackdropSceneTest {
  private open class Node(val parent: Node? = null, val nativeId: String? = null) {
    val children = mutableListOf<Node>()
    var dirty = false
    init { parent?.children?.add(this) }
  }
  private class Particle(parent: Node) : Node(parent), GlassSourceExcluded
  private val planner = BackdropPlanner<Node>({ it.parent }, { it.nativeId })
  private val traversed = mutableListOf<Node>()
  private val wholeDraws = mutableListOf<Node>()

  private fun inspect(view: Node, plan: BackdropPlan<Node> = BackdropPlan(view)): BackdropPlan<Node> = planner.inspect(plan,
    childrenOf = { traversed.add(view); view.children.forEach { plan.add(inspect(it)) } },
    visible = { true },
    dirty = { view.dirty },
    signature = { sources, partition ->
      sources.fold(if (partition) 2L else 1L) { hash, source -> hash * 31 + source.signature }
    },
  )

  private fun record(plan: BackdropPlan<Node>) {
    plan.draw(whole = { wholeDraws.add(it) }, parts = { _, sources -> sources.forEach { record(it) } })
  }

  @Test fun sheetSkipsParticlesAndCannotLeakThroughAnOrdinaryAncestorsWholeDraw() {
    val root = Node()
    val host = Node(root)
    val content = Node(host)
    val original = inspect(root)
    val sheet = Node(host, "moe-glass-foreground-overlay")
    Particle(Node(sheet))
    root.dirty = true
    host.dirty = true
    traversed.clear()
    val open = inspect(root)
    record(open)
    assertEquals(listOf(root, host, content), traversed)
    assertEquals(listOf(content), wholeDraws)
    assertFalse(open.hasGlass)
    assertFalse(open.children.single().hasGlass)
    assertFalse(open.dirty)
    assertEquals(0L, planner.revision)
    assertTrue(original.signature != open.signature)

    sheet.dirty = true
    Node(sheet)
    assertEquals(open.signature, inspect(root).signature)
    host.children.remove(sheet)
    wholeDraws.clear()
    val closed = inspect(root)
    record(closed)
    assertEquals(original.signature, closed.signature)
    assertEquals(listOf(root), wholeDraws)
  }

  @Test fun foregroundStopsDirectAttachmentMarksAndHasNoDrawableSource() {
    val root = Node()
    val sheet = Node(root, "moe-glass-foreground-overlay")
    planner.markGlassAncestors(Particle(Node(sheet)))
    val plan = inspect(sheet)
    record(plan)
    assertTrue(traversed.isEmpty())
    assertTrue(wholeDraws.isEmpty())
    assertTrue(plan.children.isEmpty())
    assertFalse(plan.hasGlass)
    assertFalse(plan.dirty)
    assertFalse(plan.drawable)
    assertEquals(0L, plan.signature)
    assertEquals(0L, planner.revision)
  }

  @Test fun removingTheSheetRestoresOnlyItsBranchWhileRealGlassKeepsItsHistory() {
    val root = Node()
    val content = Node(root)
    val sheet = Node(content, "moe-glass-foreground-overlay")
    Particle(sheet)
    val bar = Node(root)
    Particle(bar)
    val open = inspect(root)
    assertTrue(open.hasGlass)
    assertFalse(open.children.first().hasGlass)
    assertEquals(2L, planner.revision)
    bar.children.clear()
    content.children.clear()
    record(inspect(root))
    assertEquals(listOf(content), wholeDraws)
    assertEquals(2L, planner.revision)
  }

  @Test fun disjointLeaseWindowsPreserveTheGapAndIncludeHaloAndTranslatedContent() {
    val windows = SamplingWindows()
    val halo = 56f * 3f
    windows.add(12f - halo, 2360f - halo, 900f + halo, 2552f + halo)
    windows.add(0f, 0f, 1200f, 300f)
    windows.add(968f - halo, 2360f - halo, 1160f + halo, 2552f + halo)
    assertFalse(windows.intersects(0f, 301f, 1200f, 2360f - halo))
    assertTrue(windows.intersects(1100f, 2220f, 1180f, 2230f))
    assertTrue(windows.intersects(0f, 200f, 110f, 600f))
    val scrolled = 3200f - 1200f
    assertFalse(windows.intersects(0f, scrolled, 100f, scrolled + 100f))
    assertTrue(windows.intersects(0f, scrolled + 100f, 100f, scrolled + 200f))
    windows.clear()
    windows.add(0f, 2300f, 1200f, 2608f)
    assertFalse(windows.intersects(0f, 200f, 110f, 600f))
  }

  @Test fun omittedSiblingsDoNotPropagateDirtOrAllowWholeDrawAndZOrderIsStable() {
    val root = Node()
    val cached = BackdropPlan(root)
    val first = inspect(Node(root))
    val second = inspect(Node(root))
    val lower = inspect(Node(root)).also { it.z = -1f }
    fun sample() = planner.inspect(cached,
      childrenOf = { cached.add(first); cached.add(null); cached.add(second); cached.add(lower) },
      visible = { true }, dirty = { true },
      signature = { children, _ -> children.size.toLong() },
    )
    val plan = sample()
    assertFalse(plan.dirty)
    assertTrue(plan.partition)
    assertFalse(plan.hasGlass)
    assertEquals(0L, planner.revision)
    record(plan)
    assertEquals(listOf(lower.view, first.view, second.view), wholeDraws)
    first.dirty = true
    assertSame(plan, sample())
    assertEquals(3, plan.children.size)
    assertTrue(plan.dirty)
    assertFalse(inspect(root, cached).partition)
  }

  @Test fun renderNodeCacheReusesIdentityAndAdvancesVersionOnlyOnRecording() {
    val cache = BackdropRecording<Any>()
    var allocations = 0
    var recordings = 0
    fun update(key: Long, dirty: Boolean = false) =
      cache.update(key, dirty, { allocations++; Any() }) { recordings++ }
    val initial = update(42L)
    repeat(120) { assertSame(initial, update(42L)) }
    assertEquals(1L, cache.version)
    assertSame(initial, update(42L, true))
    assertSame(initial, update(43L))
    assertEquals(1, allocations)
    assertEquals(3, recordings)
    assertEquals(3L, cache.version)
  }

  @Test fun lostChildRecordingIsOnlyRelevantAlongTheActivePartitionChain() {
    val root = BackdropPlan(Node())
    val group = BackdropPlan(Node())
    val child = BackdropPlan(Node()).also { it.drawable = true }
    fun inspectLayers(split: Boolean, groupLost: Boolean = false) {
      group.reset()
      group.drawable = true
      group.add(child)
      if (split) group.add(null) // off-band sibling forces partition
      group.checkDisplayList(groupLost)
      root.reset()
      root.add(group)
      root.add(null)
      root.checkDisplayList(false)
    }
    child.checkDisplayList(true)
    repeat(300) {
      inspectLayers(split = false)
      assertFalse(root.missingDisplayList)
      assertFalse(root.dirty)
    }
    inspectLayers(split = true)
    assertTrue(root.missingDisplayList)
    inspectLayers(split = false, groupLost = true)
    assertTrue(root.missingDisplayList)
    child.dirty = true
    inspectLayers(split = false)
    assertTrue(root.dirty)
    assertFalse(root.missingDisplayList)
    child.drawable = false
    inspectLayers(split = true)
    assertFalse(root.dirty)
    assertFalse(root.missingDisplayList)
  }

  @Test fun dialogMotionAndUncertainTransformsNeverLeaveHolesInAStationaryActivity() {
    val windows = SamplingWindows()
    fun samplesHeader(sameWindow: Boolean, mapped: Boolean): Boolean {
      windows.clear()
      windows.addLease(sameWindow, mapped, 1200, 2608, 0f, 2192f, 1200f, 2608f)
      return windows.intersects(0f, 0f, 1200f, 160f)
    }
    assertFalse(samplesHeader(true, true))
    assertTrue(samplesHeader(false, true))
    assertTrue(samplesHeader(true, false))
  }

  @Test fun pausedConsumerRetainsItsSourceAndRejoiningForcesOneDelivery() {
    val tabBar = BackdropDelivery<Any>()
    val panel = BackdropDelivery<Any>()
    val first = Any()
    tabBar.active = true
    panel.active = true
    assertTrue(tabBar.publish(first, true))
    assertTrue(panel.publish(first, true))
    assertFalse(tabBar.publish(first, false))
    tabBar.active = false
    assertTrue(tabBar.retains(first))
    val next = Any()
    assertTrue(panel.publish(next, true))
    assertFalse(tabBar.publish(next, true))
    assertSame(first, tabBar.node)
    assertFalse(tabBar.retains(next))
    tabBar.active = true
    assertTrue(tabBar.publish(next, false))
    assertSame(next, tabBar.node)
    assertFalse(tabBar.publish(next, false))
    tabBar.moved()
    assertTrue(tabBar.publish(next, false))
    assertFalse(panel.publish(next, false))
  }
}
