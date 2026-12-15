package io.github.xiaolexldw.todomoe.glass

import android.annotation.TargetApi
import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.unit.Density
import io.github.xiaolexldw.todomoe.glass.vendor.blur.Backdrop
import io.github.xiaolexldw.todomoe.glass.vendor.blur.BackdropEffectScope
import io.github.xiaolexldw.todomoe.glass.vendor.blur.internal.InverseLayerScope
import kotlin.math.round

/** The only page source. The original Compose tabsBackdrop captures ONLY its
 * hidden tinted tab copy; this adapter never records the Compose glass host. */
@TargetApi(33)
internal class HardwareComposeBackdrop(private val host: MoeLiquidTabBarView) : Backdrop {
  private var generation by mutableIntStateOf(0)
  private val sources = BackdropSources(host, ::onSourcesChanged)
  var failed by mutableStateOf(false)
    private set
  private val inverse = InverseLayerScope()
  private val onScreen = IntArray(2)
  private val inWindow = IntArray(2)
  override val isCoordinatesDependent = true
  override var offsetResidualX = 0f
  override var offsetResidualY = 0f

  private fun onSourcesChanged() {
    if (sources.failed) fail() else generation++
  }

  fun updateSources() {
    if (failed) return
    try {
      sources.update(host.maySample() && host.width > 0 && host.height > 0,
        host.activityRoot(), 56f * host.resources.displayMetrics.density)
    }
    catch (_: RuntimeException) { fail() }
    catch (_: OutOfMemoryError) { fail() }
  }
  private fun fail() {
    if (failed) return
    failed = true
    release()
    Log.w("MoeGlass", "Compose backdrop source failed; keeping basic tab navigation.")
  }
  fun resetFailure() { failed = false }
  fun invalidateSource() { sources.invalidateSource() }
  fun release() { sources.release(); generation = 0 }

  override fun DrawScope.drawBackdrop(density: Density, coordinates: LayoutCoordinates?,
    layerBlock: (GraphicsLayerScope.() -> Unit)?, downscaleFactor: Int) {
    if (coordinates == null || !coordinates.isAttached) return
    // Snapshot read invalidates this draw only. Leases keep their last node
    // and transformation during a paused page or keyboard fade.
    if (generation == 0) return
    val frames = sources.leases
    host.rootView.getLocationOnScreen(onScreen); host.rootView.getLocationInWindow(inWindow)
    val offset = coordinates.positionInWindow() + Offset((onScreen[0] - inWindow[0]).toFloat(), (onScreen[1] - inWindow[1]).toFloat())
    val consumerSize = (density as? BackdropEffectScope)?.size ?: size
    withTransform({
      if (layerBlock != null) with(inverse.apply { reset() }) { inverseTransform(density, consumerSize, layerBlock) }
      if (downscaleFactor > 1) {
        val sf = downscaleFactor.toFloat()
        val x = offset.x / sf; val y = offset.y / sf
        val rx = round(x * 0.5f) * 2f; val ry = round(y * 0.5f) * 2f
        offsetResidualX = (x - rx) * sf; offsetResidualY = (y - ry) * sf
        translate(-rx, -ry); scale(1f / sf, 1f / sf, Offset.Zero)
      } else {
        offsetResidualX = 0f; offsetResidualY = 0f
        translate(-offset.x, -offset.y)
      }
    }) {
      val canvas = drawContext.canvas.nativeCanvas
      if (!canvas.isHardwareAccelerated) return@withTransform
      for (i in frames.indices) {
        val source = frames[i]
        val node = source.node ?: continue
        val count = canvas.save()
        try { canvas.concat(source.rootToScreen); canvas.drawRenderNode(node) }
        finally { canvas.restoreToCount(count) }
      }
    }
  }
}
