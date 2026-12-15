package io.github.xiaolexldw.todomoe.glass

import android.annotation.TargetApi
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Outline
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.RenderNode
import android.graphics.drawable.ColorDrawable
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.widget.ImageView
import android.widget.TextView
import com.facebook.react.uimanager.BackgroundStyleApplicator
import com.facebook.react.views.scroll.ReactScrollView
import com.facebook.react.views.view.ReactViewGroup
import java.util.IdentityHashMap

private typealias Plan = BackdropPlan<View>

/** Keep Activity first for transparent native dialogs. Only lifecycle
 * changes replace leases, never a draw or a scrolling frame. */
@TargetApi(31)
internal class BackdropSources(private val owner: View, private val changed: () -> Unit) {
  private val entries = ArrayList<HardwareBackdropScene.Lease>(2)
  val leases: List<HardwareBackdropScene.Lease> get() = entries
  val failed: Boolean get() {
    for (i in entries.indices) if (entries[i].failed) return true
    return false
  }

  fun update(active: Boolean, activity: View?, halo: Float) {
    if (active) {
      val own = owner.rootView
      val behind = activity?.takeIf { it !== own && it.isAttachedToWindow && it.isShown }
      if (entries.size != (if (behind == null) 1 else 2) || !entries.last().scene.owns(own) ||
          (behind != null && !entries.first().scene.owns(behind))) {
        release()
        if (behind != null) entries.add(HardwareBackdropScene.acquire(behind, owner, changed))
        entries.add(HardwareBackdropScene.acquire(own, owner, changed))
      }
    }
    for (i in entries.indices) entries[i].update(active, halo)
  }

  fun invalidateSource() {
    for (i in entries.indices) entries[i].scene.invalidateSource()
  }

  fun release() {
    for (i in entries.indices) entries[i].release()
    entries.clear()
  }
}

/** One hardware source and one pre-draw pass per native window. Consumers
 * register on lifecycle changes and never trigger a second traversal. */
@TargetApi(31)
internal class HardwareBackdropScene private constructor(private val root: View) {
  internal class Lease(
    val scene: HardwareBackdropScene, val owner: View, val changed: () -> Unit,
  ) {
    private val previousTransform = Matrix()
    private var released = false
    private val delivery = BackdropDelivery<RenderNode>()
    val active get() = delivery.active
    private var padding = 0f
    val rootToScreen = Matrix()
    val node get() = delivery.node
    val failed get() = scene.failed

    fun update(enabled: Boolean, halo: Float) {
      if (released) return
      if (padding != halo) {
        padding = halo
        delivery.moved()
      }
      if (active != enabled) {
        delivery.active = enabled
        if (active) scene.forceRecording = true
        scene.updateObservation()
      }
      if (active && delivery.pending) scene.root.invalidate()
    }

    fun collect() {
      val matrix = scene.ownerToScreen
      matrix.reset()
      owner.transformMatrixToGlobal(matrix)
      if (matrix != previousTransform) {
        previousTransform.set(matrix)
        delivery.moved()
      }
      val root = scene.root
      scene.ownerToRoot.setConcat(scene.screenToRoot, matrix)
      val bounds = scene.bounds
      bounds.set(-padding, -padding, owner.width + padding, owner.height + padding)
      val mapped = scene.invertible && scene.ownerToRoot.mapRect(bounds)
      scene.windows.addLease(owner.rootView === root, mapped, root.width, root.height,
        bounds.left, bounds.top, bounds.right, bounds.bottom)
    }

    fun retainsSource() = delivery.retains(scene.source)

    fun dispatch(sourceChanged: Boolean) {
      if (!released && delivery.publish(scene.source, sourceChanged)) {
        rootToScreen.set(scene.rootToScreen)
        changed()
      }
    }

    fun release() {
      if (released) return
      released = true
      scene.leases.remove(this)
      if (scene.leases.isEmpty()) {
        pool.remove(scene.root)
        scene.close()
      } else scene.updateObservation()
    }
  }

  companion object {
    private val pool = IdentityHashMap<View, HardwareBackdropScene>()
    private val planner = BackdropPlanner<View>(
      parentOf = { it.parent as? View },
      nativeId = { it.getTag(com.facebook.react.R.id.view_tag_native_id) },
    )
    fun markGlassAncestors(glass: View) {
      planner.markGlassAncestors(glass)
    }
    fun acquire(root: View, owner: View, changed: () -> Unit): Lease {
      val scene = pool[root] ?: HardwareBackdropScene(root).also { pool[root] = it }
      return Lease(scene, owner, changed).also { scene.leases.add(it) }
    }
  }

  private class Cached(view: View) : Plan(view) {
    val recording = BackdropRecording<RenderNode>()
    var visited = false
    var needsRecording = false
  }

  private var observing = false
  private var forceRecording = false
  private var source: RenderNode? = null
  private var failed = false
  private val leases = ArrayList<Lease>(2)
  private val cache = IdentityHashMap<View, Cached>()
  private val tracked = ArrayList<Cached>()
  private val matrixValues = FloatArray(9)
  private val clip = Rect()
  private val outline = Outline()
  private val bounds = RectF()
  private val windows = SamplingWindows()
  private val rootToScreen = Matrix()
  private val ownerToScreen = Matrix()
  private val screenToRoot = Matrix()
  private val ownerToRoot = Matrix()
  private var invertible = false
  private val observer = root.viewTreeObserver
  private val preDraw = ViewTreeObserver.OnPreDrawListener {
    if (observing) {
      val changed = try { failed || refresh() }
      catch (_: RuntimeException) { failed = true; true }
      catch (_: OutOfMemoryError) { failed = true; true }
      // Callback failure can release this lease. Iterate backwards so removal
      // does not skip another owner or require a copied snapshot.
      for (i in leases.lastIndex downTo 0) leases[i].dispatch(changed)
    }
    true
  }

  private fun updateObservation() {
    if (!observer.isAlive) return
    var active = false
    for (i in leases.indices) if (leases[i].active) { active = true; break }
    if (active && !observing) {
      observer.addOnPreDrawListener(preDraw)
      observing = true
    } else if (!active && observing) {
      observer.removeOnPreDrawListener(preDraw)
      observing = false
    }
  }

  fun invalidateSource() {
    // A theme change can mutate an RN composite drawable in place.
    forceRecording = true
    root.invalidate()
  }

  private fun refresh(): Boolean {
    ownerToScreen.reset()
    root.transformMatrixToGlobal(ownerToScreen)
    val moved = rootToScreen != ownerToScreen
    rootToScreen.set(ownerToScreen)
    invertible = rootToScreen.invert(screenToRoot)
    windows.clear()
    var retained = false
    for (i in leases.indices) {
      val lease = leases[i]
      if (lease.active) lease.collect()
      else if (lease.retainsSource()) retained = true
    }
    // Don't mutate display lists still used by a paused page during its fade.
    if (retained) {
      cache.clear()
      tracked.clear()
    }
    val plan = inspect(root, 0f, 0f, cull = true, clippedByParent = false) ?: return false
    if (!plan.drawable) return false
    val previousVersion = plan.recording.version
    source = record(plan)
    forceRecording = false
    for (i in tracked.lastIndex downTo 0) {
      val entry = tracked[i]
      if (entry.visited) entry.visited = false
      else {
        cache.remove(entry.view)
        tracked[i] = tracked.last()
        tracked.removeAt(tracked.lastIndex)
      }
    }
    return moved || previousVersion != plan.recording.version
  }

  fun owns(view: View) = root === view

  private fun inspect(view: View, parentX: Float, parentY: Float, cull: Boolean, clippedByParent: Boolean): Cached? {
    val group = view as? ViewGroup
    var x = parentX
    var y = parentY
    var bounded = cull
    if (view !== root) {
      x += view.left
      y += view.top
      val matrix = view.matrix
      if (!matrix.isIdentity) {
        matrix.getValues(matrixValues)
        // Carry translations exactly. A scaled/rotated subtree (or a private
        // tween) is sampled conservatively, including its overflowing children.
        bounded = bounded && matrix.isAffine && matrixValues[0] == 1f && matrixValues[4] == 1f &&
          matrixValues[1] == 0f && matrixValues[3] == 0f
        x += matrixValues[2]
        y += matrixValues[5]
      }
      if (view.animation != null || view.z != 0f) bounded = false
    }
    val outside = bounded && view !== root && !windows.intersects(x, y, x + view.width, y + view.height)
    // RN defaults to clipChildren=false. Do not trim an unbounded wrapper
    // until we have checked its descendants for translated overflow.
    val plainGroup = view.javaClass == ReactViewGroup::class.java
    if (outside && (clippedByParent || view is TextView || view is ImageView ||
        (plainGroup && (view as ReactViewGroup).overflow != "visible") ||
        (view is ReactScrollView && view.overflow != "visible"))) return null

    val plan = cache[view] ?: Cached(view).also {
      cache[view] = it
      tracked.add(it)
    }
    plan.visited = true
    plan.z = view.z
    planner.inspect(plan,
      childrenOf = {
        if (group != null) {
          val childX = x - group.scrollX
          val childY = y - group.scrollY
          // Don't split custom drawing groups such as SVG solely to cull
          // their internals. Their onDraw cannot be replayed as child views.
          val trim = bounded && (group === root || plainGroup || planner.wasGlassAncestor(group) ||
            group is ReactScrollView || (group.willNotDraw() && group.foreground == null))
          val clipChildren = group.clipChildren
          for (i in 0 until group.childCount) {
            val child = group.getChildAt(group.getChildDrawingOrder(i))
            plan.add(inspect(child, childX, childY, trim, clipChildren))
          }
        }
      },
      visible = { view.visibility == View.VISIBLE && view.alpha > 0f && view.width > 0 && view.height > 0 },
      // Yoga can retain FORCE_LAYOUT after pixels settle. Use actual geometry.
      dirty = { view.isDirty },
      signature = { sources, partition -> signature(view, sources, partition) },
    )
    if (outside && plan.children.isEmpty() && plainGroup &&
        view.background == null && view.foreground == null) {
      plan.needsRecording = true
      return null
    }
    // A child may be drawn as part of a whole subtree for many frames before
    // a new exclusion requires its own node again. Keep dirty until recorded.
    plan.checkDisplayList(plan.recording.node?.hasDisplayList() == false)
    if (plan.dirty || plan.missingDisplayList || forceRecording || !plan.drawable) plan.needsRecording = true
    return plan
  }

  // A local function capturing a mutable Long boxes it into Ref.LongRef once
  // per visited view. Keep the accumulator primitive throughout the hot path.
  private fun Long.mix(value: Int) = this * 31L + value

  private fun signature(view: View, sources: List<Plan>, partition: Boolean): Long {
    var signature = 17L.mix(System.identityHashCode(view))
      .mix(view.left).mix(view.top).mix(view.width).mix(view.height)
      .mix(view.scrollX).mix(view.scrollY).mix(view.alpha.toBits()).mix(view.z.toBits())
    view.matrix.getValues(matrixValues)
    for (value in matrixValues) signature = signature.mix(value.toBits())
    val background = view.background
    signature = signature.mix(if (view.getClipBounds(clip)) clip.hashCode() else 0)
      .mix(if (view.clipToOutline) 1 else 0)
      .mix(System.identityHashCode(background)).mix(background?.bounds?.hashCode() ?: 0)
      .mix(background?.state?.contentHashCode() ?: 0)
    if (background is ColorDrawable) signature = signature.mix(background.color)
    if (view is ViewGroup) {
      signature = signature.mix(if (view.clipChildren) 1 else 0).mix(if (view.clipToPadding) 1 else 0)
        .mix(view.paddingLeft).mix(view.paddingTop).mix(view.paddingRight).mix(view.paddingBottom)
    }
    if (view is ReactViewGroup) signature = signature.mix(view.overflow?.hashCode() ?: 0)
    if (view is ReactScrollView) signature = signature.mix(view.overflow?.hashCode() ?: 0)
    signature = signature.mix(if (partition) 1 else 0)
    for (i in sources.indices) signature = signature * 31L + sources[i].signature
    return signature
  }

  private fun record(plan: Cached): RenderNode = plan.recording.update(
    plan.signature, plan.needsRecording, { RenderNode("TodoMoeBackdropContent") },
  ) { node ->
    val view = plan.view
    node.setPosition(0, 0, view.width, view.height)
    node.clipToBounds = false
    node.alpha = view.alpha
    node.setClipRect(if (view.getClipBounds(clip)) clip else null)
    node.clipToOutline = view.clipToOutline
    if (view.clipToOutline) {
      outline.setEmpty()
      view.outlineProvider?.getOutline(view, outline)
      node.setOutline(outline)
    } else node.setOutline(null)
    val target = node.beginRecording(view.width, view.height)
    try {
      plan.draw(whole = { source ->
        target.translate(-source.scrollX.toFloat(), -source.scrollY.toFloat())
        source.draw(target)
      }, parts = { group, children ->
        // Never draw a whole former glass ancestor. Private disappearing
        // children can otherwise create root -> glass -> root display lists.
        group.background?.draw(target)
        drawChildren(target, group as ViewGroup, children)
      })
    } finally { node.endRecording() }
    plan.needsRecording = false
  }

  private fun drawChildren(target: Canvas, group: ViewGroup, children: List<Plan>) {
    val count = target.save()
    try {
      // Android applies padding only when nonzero. Clip the viewport before
      // translating, equivalent to dispatchDraw's scroll-adjusted rectangle.
      if (group.clipToPadding && (group.paddingLeft != 0 || group.paddingTop != 0 ||
          group.paddingRight != 0 || group.paddingBottom != 0)) {
        target.clipRect(group.paddingLeft, group.paddingTop,
          group.width - group.paddingRight, group.height - group.paddingBottom)
      }
      target.translate(-group.scrollX.toFloat(), -group.scrollY.toFloat())
      if ((group is ReactViewGroup && group.overflow != "visible") ||
          (group is ReactScrollView && group.overflow != "visible")) {
        BackgroundStyleApplicator.clipToPaddingBox(group, target)
      }
      for (i in children.indices) {
        val child = children[i] as Cached
        val childCount = target.save()
        try {
          target.translate(child.view.left.toFloat(), child.view.top.toFloat())
          target.concat(child.view.matrix)
          // clipChildren bounds the child in its own coordinate system.
          if (group.clipChildren) target.clipRect(0, 0, child.view.width, child.view.height)
          target.drawRenderNode(record(child))
        } finally { target.restoreToCount(childCount) }
      }
    } finally { target.restoreToCount(count) }
  }

  private fun close() {
    if (observer.isAlive) observer.removeOnPreDrawListener(preDraw)
    observing = false
    tracked.forEach { it.recording.node?.discardDisplayList() }
    cache.clear(); tracked.clear(); source = null
  }
}
