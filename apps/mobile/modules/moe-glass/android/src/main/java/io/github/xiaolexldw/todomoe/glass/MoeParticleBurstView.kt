package io.github.xiaolexldw.todomoe.glass

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.view.Choreographer
import android.view.View
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import kotlin.math.sqrt

class MoeParticleBurstModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MoeParticleBurst")
    View(MoeParticleBurstView::class) {
      Prop("bursts") { view: MoeParticleBurstView, values: List<Double> -> view.update(values) }
    }
  }
}

/** A childless, non-interactive drawing surface per native window. Only launch
 * and cancel commands travel through Fabric. All subsequent frames stay here. */
class MoeParticleBurstView(context: Context, appContext: AppContext) :
  ExpoView(context, appContext), GlassSourceExcluded, Choreographer.FrameCallback {
  private val timeline = BurstTimeline()
  private val frameRate = MotionFrameRate(this)
  private val pose = ParticlePose()
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeCap = Paint.Cap.ROUND }
  private val density = resources.displayMetrics.density
  private var running = false

  init {
    setWillNotDraw(false)
    isClickable = false
    isFocusable = false
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
  }

  // A native dialog can take input focus while this canvas remains visible.
  private fun ready() = isAttachedToWindow && isShown && windowVisibility == View.VISIBLE &&
    width > 0 && height > 0

  fun update(values: List<Double>) {
    timeline.update(values, System.nanoTime(), width / density, ready())
    syncDrawing()
  }

  private fun launchWhenReady() {
    if (!ready()) return
    timeline.launchPending(System.nanoTime(), width / density)
    syncDrawing()
  }

  private fun syncDrawing() {
    if (timeline.active.isEmpty()) stop()
    else {
      if (!running) {
        running = true
        frameRate.hold()
        Choreographer.getInstance().postFrameCallback(this)
      }
      // The first flash is ready for the current traversal, before the next vsync.
      invalidate()
    }
  }

  override fun doFrame(frameTimeNanos: Long) {
    if (!running) return
    timeline.advance(frameTimeNanos)
    if (timeline.active.isEmpty()) {
      stop()
      return
    }
    invalidate()
    Choreographer.getInstance().postFrameCallback(this)
  }

  private fun stop() {
    if (!running) return
    running = false
    Choreographer.getInstance().removeFrameCallback(this)
    frameRate.release()
    invalidate() // discard the last recorded drawing, including on Undo
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    launchWhenReady()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    launchWhenReady()
  }

  override fun onVisibilityAggregated(isVisible: Boolean) {
    super.onVisibilityAggregated(isVisible)
    if (isVisible) launchWhenReady()
    else if (running) {
      timeline.dismiss()
      stop()
    }
  }

  override fun onDetachedFromWindow() {
    timeline.dismiss()
    stop()
    frameRate.dispose()
    super.onDetachedFromWindow()
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (!running) return
    val root = canvas.save()
    canvas.scale(density, density)
    for (i in timeline.active.indices) {
      val burst = timeline.active[i]
      val saved = canvas.save()
      canvas.translate(burst.spec.originX(width / density), burst.spec.originY(height / density))
      val radius = when (burst.spec.kind) {
        BurstKind.LIST -> 90f
        BurstKind.TASK -> 32f
        BurstKind.CHECKLIST -> if (burst.spec.maximal) 32f else 24f
      }
      flare(canvas, burst.elapsedMs, radius)
      for (particle in burst.particles) {
        if (!particle.sample(burst.elapsedMs, pose)) continue
        paint.color = particle.color
        val alpha = (pose.opacity * 255f).toInt().coerceIn(0, 255)
        if (alpha == 0) continue
        if (particle.kind == Fragment.SPARK) {
          val factor = .026f.coerceAtMost(37f / sqrt(pose.vx * pose.vx + pose.vy * pose.vy + 1f))
          val dx = pose.vx * factor
          val dy = pose.vy * factor
          paint.alpha = alpha / 3
          paint.strokeWidth = particle.width * 1.8f
          canvas.drawLine(pose.x - dx, pose.y - dy, pose.x, pose.y, paint)
          paint.alpha = alpha
          paint.strokeWidth = particle.width
          canvas.drawLine(pose.x - dx * .62f, pose.y - dy * .62f, pose.x, pose.y, paint)
        } else {
          paint.alpha = alpha
          val halfW = particle.width * pose.squash * pose.scale * .5f
          val halfH = particle.height * pose.scale * .5f
          if (particle.kind == Fragment.DUST) {
            canvas.drawRoundRect(pose.x - halfW, pose.y - halfH, pose.x + halfW, pose.y + halfH, halfW, halfH, paint)
          } else {
            val position = canvas.save()
            canvas.translate(pose.x, pose.y)
            canvas.rotate(pose.rotation)
            canvas.drawRoundRect(-halfW, -halfH, halfW, halfH, .9f, .9f, paint)
            canvas.restoreToCount(position)
          }
        }
      }
      canvas.restoreToCount(saved)
    }
    canvas.restoreToCount(root)
  }

  private fun flare(canvas: Canvas, ageMs: Float, radius: Float) {
    if (ageMs >= 110f) return
    val progress = ageMs / 110f
    val saved = canvas.save()
    canvas.rotate(-14f + 8f * progress)
    for (i in 0 until 4) {
      val reach = radius * (.68f + .65f * progress) * if (i % 2 == 0) 1f else .54f
      paint.color = if (i % 2 == 0) 0xfffff6cd.toInt() else 0xffffffff.toInt()
      paint.alpha = (245f * (1f - progress) * (1f - progress)).toInt()
      paint.strokeWidth = if (i % 2 == 0) 2.6f else 1.5f
      canvas.drawLine(-reach, 0f, reach, 0f, paint)
      canvas.rotate(45f)
    }
    canvas.restoreToCount(saved)
  }
}
