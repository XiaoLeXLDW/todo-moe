package io.github.xiaolexldw.todomoe.glass

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class LiquidBarGeometryTest {
  @Test fun threeTabsShareAvailableSpaceAfterTheCaptureButtonAndInsets() {
    assertEquals(64, LiquidBarGeometry.Height)
    assertEquals(56, LiquidBarGeometry.PillHeight)
    val bar = 400f - 2 * 16f - 12f - 64f
    val inset = LiquidBarGeometry.Inset.toFloat()
    assertEquals(94.66667f, LiquidBarGeometry.slotWidth(bar, inset, 3), 0.0001f)
    assertEquals(104f, LiquidBarGeometry.slotWidth(320f, inset, 3), 0f)
    assertEquals(0f, LiquidBarGeometry.slotWidth(6f, inset, 3), 0f)
    assertEquals(0f, LiquidBarGeometry.slotWidth(bar, inset, 0), 0f)
  }

  @Test fun pressedPillLeavesTheCaptureGapClearEvenWithVelocityAndRubberBand() {
    for (density in listOf(1f, 2.625f, 3f, 3.5f)) {
      for (slot in listOf(68f, 88f, 104f)) {
        val width = slot * density
        val offset = 4f * density
        for (index in listOf(0f, 2f)) {
          val scale = LiquidBarGeometry.maxScaleX(width, index, 3, offset, density)
          val extension = (scale - 1f) * width / 2f + offset - 4f * density
          assertTrue(extension <= 10f * density + 0.0001f)
        }
        assertTrue(LiquidBarGeometry.maxScaleX(width, 1f, 3, -offset, density) > 78f / 56f)
      }
    }
  }

  @Test fun secondTapDuringTravelUsesTheVisibleSlotInEitherLayoutDirection() {
    // Crossing from Today to Inbox. The lens currently straddles Today and Lists.
    assertEquals(0, LiquidBarGeometry.touchedSlot(0.7f, 10f, 100f, 3, true))
    assertEquals(1, LiquidBarGeometry.touchedSlot(0.7f, 70f, 100f, 3, true))
    assertEquals(1, LiquidBarGeometry.touchedSlot(0.7f, 10f, 100f, 3, false))
    assertEquals(0, LiquidBarGeometry.touchedSlot(0.7f, 90f, 100f, 3, false))
    assertEquals(2, LiquidBarGeometry.touchedSlot(2f, 101f, 100f, 3, true))
  }

  @Test fun blurSampleBoundsIncludeTheEntireLensOnTheDownsampleGrid() {
    for (density in listOf(1f, 1.5f, 2.625f, 3f, 3.5f, 4f)) {
      val padding = LiquidBarGeometry.sourcePadding(density)
      assertTrue(padding >= 34f * density)
      assertTrue(padding < 34f * density + 4f)
      assertEquals(0f, padding % 4f, 0f)
    }
  }

  @Test fun lensHoldsItsRefractionHighlightAndInnerShadowAtRest() {
    fun profile(progress: Float) = with(LiquidPill(progress)) {
      listOf(heightDp, amountDp, dispersion, highlight, shadowRadiusDp, shadowAlpha, contentScale)
    }
    val idle = listOf(7f, 11f, 0.45f, 0.62f, 3f, 0.45f, 1.04f)
    val pressed = listOf(18f, 26f, 0.9f, 1f, 9f, 0.85f, 1.22f)
    for (progress in listOf(0f, 0.25f, 0.5f, 0.75f, 1f)) {
      val values = profile(progress)
      for (i in values.indices) {
        assertEquals(idle[i] + progress * (pressed[i] - idle[i]), values[i], 0.00001f)
      }
    }
  }
}
