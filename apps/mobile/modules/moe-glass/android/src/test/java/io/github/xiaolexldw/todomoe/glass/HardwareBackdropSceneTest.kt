package io.github.xiaolexldw.todomoe.glass

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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

  private fun inspect(view: Node): BackdropPlan<Node> = planner.inspect(view,
    childrenOf = { traversed.add(view); view.children.map { inspect(it) } },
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
}
