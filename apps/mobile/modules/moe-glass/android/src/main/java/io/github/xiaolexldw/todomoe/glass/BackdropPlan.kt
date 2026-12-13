package io.github.xiaolexldw.todomoe.glass

private const val FOREGROUND_OVERLAY = "moe-glass-foreground-overlay"

/** Keep the source selection and whole-subtree drawing decision independent
 * of Android's RecordingCanvas so both paths can run in JVM tests. */
internal class BackdropPlan<T : Any>(
  val view: T, val children: List<BackdropPlan<T>>, val hasGlass: Boolean,
  val signature: Long, val dirty: Boolean, val drawable: Boolean = true,
  val partition: Boolean = hasGlass,
) {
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

  // A native consumer can attach before the first inspect pass. Do not let
  // that independent entry point mark a sheet's owners either.
  fun markGlassAncestors(view: T) {
    var current: T? = view
    while (current != null) {
      if (nativeId(current) == FOREGROUND_OVERLAY) return
      current = parentOf(current)
    }
    history.markAncestors(view, parentOf)
  }

  inline fun inspect(
    view: T,
    childrenOf: () -> List<BackdropPlan<T>>,
    visible: () -> Boolean,
    dirty: () -> Boolean,
    signature: (List<BackdropPlan<T>>, Boolean) -> Long,
  ): BackdropPlan<T> {
    if (nativeId(view) == FOREGROUND_OVERLAY) {
      return BackdropPlan(view, emptyList(), hasGlass = false, signature = 0L, dirty = false,
        drawable = false, partition = true)
    }
    if (view is GlassSourceExcluded) {
      history.markAncestors(view, parentOf)
      return BackdropPlan(view, emptyList(), true, 0L, false, false)
    }
    // Inspect hidden containers too. Android/RNScreens retain removed
    // children in private transition lists, invisible to getChildAt.
    val children = childrenOf()
    val hasGlass = history.requiresPartition(view, children.any { it.hasGlass })
    if (hasGlass) history.markAncestors(view, parentOf)
    // Whole ViewGroup.draw would replay excluded children. Split this path
    // only while the sheet exists, without adding it to the glass history.
    val partition = hasGlass || children.any { it.partition }
    if (!visible()) return BackdropPlan(view, emptyList(), hasGlass, 0L, false, false, partition)

    val sources = children.filter { it.drawable }
    // Ignore ancestor dirt propagated by excluded views to prevent feedback.
    val sourceDirty = sources.any { it.dirty } || (!partition && dirty())
    return BackdropPlan(view, sources, hasGlass, signature(sources, partition), sourceDirty, partition = partition)
  }
}
