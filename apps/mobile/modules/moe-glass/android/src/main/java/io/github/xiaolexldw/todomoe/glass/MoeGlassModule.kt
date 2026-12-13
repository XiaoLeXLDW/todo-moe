package io.github.xiaolexldw.todomoe.glass

import android.os.Build
import android.view.View as AndroidView
import android.view.inspector.WindowInspector
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MoeGlassModule : Module() {
  private var foreground = true
  private var motionRoot: AndroidView? = null
  private var windowMotion: MotionFrameRate? = null
  private val detach = object : AndroidView.OnAttachStateChangeListener {
    override fun onViewAttachedToWindow(view: AndroidView) = Unit
    override fun onViewDetachedFromWindow(view: AndroidView) {
      if (view === motionRoot) releaseMotion()
    }
  }

  private fun releaseMotion() {
    motionRoot?.removeOnAttachStateChangeListener(detach)
    motionRoot = null
    windowMotion?.dispose()
    windowMotion = null
  }

  private fun leaveForeground() {
    // Do not let a queued JS press reacquire the Activity vote after pause.
    foreground = false
    releaseMotion()
  }

  override fun definition() = ModuleDefinition {
    Name("MoeGlass")
    Constant("soft") { Build.VERSION.SDK_INT >= 31 }
    Constant("liquid") { Build.VERSION.SDK_INT >= 33 }
    AsyncFunction("requestMotionFrames") { durationMs: Int ->
      val activityWindow = appContext.currentActivity?.window
      if (foreground && activityWindow != null && Build.VERSION.SDK_INT >= 34) {
        val activityRoot = activityWindow.decorView
        // RN Modal owns a separate decor view. On API 35+ put the View vote
        // on the focused surface, including a picker above an editor. Look
        // up process windows only when the previously used root loses focus.
        val root = when {
          Build.VERSION.SDK_INT == 34 || activityRoot.hasWindowFocus() -> activityRoot
          motionRoot?.hasWindowFocus() == true -> motionRoot
          else -> WindowInspector.getGlobalWindowViews().lastOrNull { it.isAttachedToWindow && it.hasWindowFocus() }
        } ?: activityRoot
        if (root !== motionRoot) {
          releaseMotion()
          motionRoot = root
          root.addOnAttachStateChangeListener(detach)
          // DecorContext need not wrap an Activity. Only API 34 owns a
          // foreground window vote, even when a Dialog has taken focus.
          windowMotion = MotionFrameRate(root, if (Build.VERSION.SDK_INT == 34) activityWindow else null)
        }
        windowMotion?.pulse(durationMs)
      }
    }.runOnQueue(Queues.MAIN)
    OnActivityEntersForeground { foreground = true }
    OnActivityEntersBackground { leaveForeground() }
    OnActivityDestroys { leaveForeground() }
    View(MoeGlassView::class) {
      // Exclude RN foreground children from background sampling as a group.
      GroupView<MoeGlassView> { }
      Prop("mode") { view: MoeGlassView, mode: String -> view.setMode(mode) }
      Prop("dark") { view: MoeGlassView, dark: Boolean -> view.setDark(dark) }
      Prop("reducedMotion") { view: MoeGlassView, reduced: Boolean -> view.setReducedMotion(reduced) }
      Prop("lensState") { view: MoeGlassView, values: List<Double> -> view.setLensState(values) }
      Prop("cornerRadius") { view: MoeGlassView, radius: Double -> view.setCornerRadius(radius) }
      Prop("samplingEnabled") { view: MoeGlassView, enabled: Boolean -> view.setSamplingEnabled(enabled) }
      Prop("retainBackdrop") { view: MoeGlassView, retain: Boolean -> view.setRetainBackdrop(retain) }
      Prop("surfaceTint") { view: MoeGlassView, value: String -> view.setSurfaceTint(value) }
      Prop("fallbackSurface") { view: MoeGlassView, value: String -> view.setFallbackSurface(value) }
      Prop("borderColor") { view: MoeGlassView, value: String -> view.setBorderColor(value) }
      Prop("tintOpacity") { view: MoeGlassView, value: Double -> view.setTintOpacity(value) }
      Prop("blurDp") { view: MoeGlassView, value: Double -> view.setBlurDp(value) }
      Prop("refractionDp") { view: MoeGlassView, value: Double -> view.setRefractionDp(value) }
      Prop("thickness") { view: MoeGlassView, value: Double -> view.setThickness(value) }
      Prop("highlight") { view: MoeGlassView, value: Double -> view.setHighlight(value) }
      Prop("innerShadow") { view: MoeGlassView, value: Double -> view.setInnerShadow(value) }
      Prop("chromaticEdge") { view: MoeGlassView, value: Double -> view.setChromaticEdge(value) }
      Prop("pressResponse") { view: MoeGlassView, value: Double -> view.setPressResponse(value) }
      Prop("velocityResponse") { view: MoeGlassView, value: Double -> view.setVelocityResponse(value) }
    }
  }
}
