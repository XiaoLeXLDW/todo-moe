package io.github.xiaolexldw.todomoe.glass

import androidx.compose.ui.util.lerp
import kotlin.math.abs
import kotlin.math.ceil

/** The host supplies a weighted row alongside a separate capture button. */
internal object LiquidBarGeometry {
  const val Height = 64
  const val Inset = 4
  const val PillHeight = Height - Inset * 2
  const val RefractionAmount = 34

  fun slotWidth(widthPx: Float, insetPx: Float, count: Int): Float =
    if (count > 0) ((widthPx - insetPx * 2) / count).coerceAtLeast(0f) else 0f

  // A moving lens can be over a different slot from the last route request.
  fun touchedSlot(position: Float, localX: Float, slotPx: Float, count: Int, ltr: Boolean): Int {
    if (slotPx <= 0f || count <= 0) return 0
    val fraction = if (ltr) localX / slotPx else 1f - localX / slotPx
    return (position + fraction).toInt().coerceIn(0, count - 1)
  }

  // Reserve the final lens padding before blur locks its clamped sample bounds.
  // Round to the downsampling grid so the lens and the source share an origin.
  fun sourcePadding(density: Float): Float = ceil(RefractionAmount * density / 4f) * 4f

  // The 78/56 press spring can extend well beyond a 104dp slot. Constrain only
  // the edge nearest the 12dp capture gap or page gutter, including rubber band.
  fun maxScaleX(slotPx: Float, position: Float, count: Int, panelOffsetPx: Float, density: Float): Float {
    if (slotPx <= 0f) return 1f
    val spare = ((Inset + 12 - 2) * density - abs(panelOffsetPx)).coerceAtLeast(0f)
    val room = minOf(position, count - 1 - position).coerceAtLeast(0f) * slotPx
    return 1f + 2f * (room + spare) / slotPx
  }
}

/** Mana Moe's optical profile stays refractive even at rest. */
@JvmInline
internal value class LiquidPill(private val progress: Float) {
  val heightDp get() = lerp(7f, 18f, progress)
  val amountDp get() = lerp(11f, 26f, progress)
  val dispersion get() = lerp(0.45f, 0.90f, progress)
  val highlight get() = lerp(0.62f, 1f, progress)
  val shadowRadiusDp get() = lerp(3f, 9f, progress)
  val shadowAlpha get() = lerp(0.45f, 0.85f, progress)
  val contentScale get() = lerp(1.04f, 1.22f, progress)
}
