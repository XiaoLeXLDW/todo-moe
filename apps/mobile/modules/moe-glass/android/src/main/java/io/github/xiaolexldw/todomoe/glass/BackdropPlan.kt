package io.github.xiaolexldw.todomoe.glass

private const val FOREGROUND_OVERLAY = "moe-glass-foreground-overlay"

/** Retain the plan and its child buffer per source. No map/filter/sort copies
 * on the drawing path. An omitted child always forbids whole-subtree draw. */
internal open class BackdropPlan<T : Any>(val view: T) {
  private val sources = ArrayList<BackdropPlan<T>>()
  val children: List<BackdropPlan<T>> get() = sources
  var signature = 0L
  var dirty = false
  var missingDisplayList = false
    private set
  var hasGlass = false
  var drawable = false
  var partition = false
  var z = 0f

  fun reset() {
    sources.clear()
    signature = 0L
    dirty = false
    missingDisplayList = false
    hasGlass = false
    drawable = false
    partition = false
  }

  fun add(child: BackdropPlan<T>?) {
    if (child == null) {
      partition = true
      return
    }
    hasGlass = hasGlass || child.hasGlass
    partition = partition || child.partition
    if (!child.drawable) return
    dirty = dirty || child.dirty
    missingDisplayList = missingDisplayList || child.missingDisplayList
    // Keep getChildDrawingOrder for equal z, the usual case on RN.
    var index = sources.size
    while (index > 0 && sources[index - 1].z > child.z) index--
    sources.add(index, child)
  }

  // Whole View.draw references the framework's child nodes, not our cached
  // child recordings. A discarded recording below that boundary cannot be
  // restored by re-drawing the parent and must not keep the scene invalid.
  fun checkDisplayList(ownMissing: Boolean) {
    missingDisplayList = ownMissing || (partition && missingDisplayList)
  }

  inline fun draw(whole: (T) -> Unit, parts: (T, List<BackdropPlan<T>>) -> Unit) {
    if (!drawable) return
    if (partition) parts(view, children) else whole(view)
  }
}

internal class BackdropPlanner<T : Any>(
  private val parentOf: (T) -> T?,
  private val nativeId: (T) -> Any?,
) {
  private val history = GlassAncestorHistory<T>()
  val revision get() = history.revision
  fun wasGlassAncestor(view: T) = history.requiresPartition(view, false)

  fun markGlassAncestors(view: T) {
    var current: T? = view
    while (current != null) {
      if (nativeId(current) == FOREGROUND_OVERLAY) return
      current = parentOf(current)
    }
    history.markAncestors(view, parentOf)
  }

  inline fun inspect(
    plan: BackdropPlan<T>,
    childrenOf: () -> Unit,
    visible: () -> Boolean,
    dirty: () -> Boolean,
    signature: (List<BackdropPlan<T>>, Boolean) -> Long,
  ): BackdropPlan<T> {
    val view = plan.view
    plan.reset()
    if (nativeId(view) == FOREGROUND_OVERLAY) {
      plan.partition = true
      return plan
    }
    if (view is GlassSourceExcluded) {
      history.markAncestors(view, parentOf)
      plan.partition = true
      plan.hasGlass = true
      return plan
    }
    // Hidden containers can retain private disappearing children. Keep history
    // separate from temporary partitioning for a sheet or an off-band sibling.
    childrenOf()
    plan.hasGlass = history.requiresPartition(view, plan.hasGlass)
    if (plan.hasGlass) history.remember(view)
    plan.partition = plan.partition || plan.hasGlass
    plan.drawable = visible()
    if (plan.drawable) {
      plan.dirty = plan.dirty || (!plan.partition && dirty())
      plan.signature = signature(plan.children, plan.partition)
    }
    return plan
  }
}

/** A union of disjoint sampling windows, not their enclosing rectangle. A
 * header and a bottom bar should not make every row between them a source. */
internal class SamplingWindows {
  private var coordinates = FloatArray(8)
  private var size = 0

  fun clear() { size = 0 }

  // A dialog can move while its Activity is not traversing. Never crop the
  // independent window to a stale local rectangle. Similarly a singular or
  // rotated transform cannot be represented by our axis-aligned fast path.
  fun addLease(sameWindow: Boolean, rectilinear: Boolean, width: Int, height: Int,
    left: Float, top: Float, right: Float, bottom: Float) {
    if (sameWindow && rectilinear && left < right && top < bottom) add(left, top, right, bottom)
    else add(0f, 0f, width.toFloat(), height.toFloat())
  }

  fun add(left: Float, top: Float, right: Float, bottom: Float) {
    if (size == coordinates.size) coordinates = coordinates.copyOf(size * 2)
    coordinates[size++] = left
    coordinates[size++] = top
    coordinates[size++] = right
    coordinates[size++] = bottom
  }

  fun intersects(left: Float, top: Float, right: Float, bottom: Float): Boolean {
    var i = 0
    while (i < size) {
      if (right > coordinates[i] && bottom > coordinates[i + 1] &&
        left < coordinates[i + 2] && top < coordinates[i + 3]) return true
      i += 4
    }
    return false
  }
}

/** A paused owner keeps its published node. The scene must fork the entire
 * source tree before writing to it while another owner still reads it. */
internal class BackdropDelivery<N : Any> {
  var node: N? = null
    private set
  var active = false
    set(value) {
      if (field != value) pending = true
      field = value
    }
  var pending = true
    private set

  fun moved() { pending = true }
  fun retains(source: N?) = !active && node != null && node === source
  fun publish(source: N?, changed: Boolean): Boolean {
    if (!active || (!changed && !pending)) return false
    node = source
    pending = false
    return true
  }
}

/** Node identity is stable across recordings. Version changes follow actual
 * recordings, not object identity. Also used by the JVM cache contract test. */
internal class BackdropRecording<N : Any> {
  var node: N? = null
    private set
  var version = 0L
    private set
  private var signature = 0L

  inline fun update(key: Long, dirty: Boolean, create: () -> N, record: (N) -> Unit): N {
    val previous = node
    if (previous != null && !dirty && signature == key) return previous
    val next = previous ?: create()
    record(next)
    node = next
    signature = key
    version++
    return next
  }
}
