package io.github.xiaolexldw.todomoe.glass

import android.os.VibrationEffect.Composition.PRIMITIVE_CLICK as CLICK
import android.os.VibrationEffect.Composition.PRIMITIVE_TICK as TICK
import org.junit.Assert.*
import org.junit.Test

class HapticPulsesTest {
  @Test fun taskTailTracksStrengthOrMaximalMotion() {
    val basic = listOf(Pulse(TICK, .45f), Pulse(CLICK, 1f, 22))
    assertEquals(basic, hapticPulses("taskConfirmed", false, false) { true })
    for ((strong, maximal) in listOf(true to false, false to true))
      assertEquals(basic + Pulse(TICK, .35f, 32), hapticPulses("taskConfirmed", strong, maximal) { true })
  }

  @Test fun missingPrimitivesPreserveRhythmOrRequestSystemFallback() {
    val list = hapticPulses("listCompleted", true, true) { it == CLICK }!!
    assertEquals(listOf(0, 26, 42, 30), list.map { it.delayMs })
    assertTrue(list.all { it.primitive == CLICK })
    assertEquals(listOf(Pulse(CLICK, 1f)), hapticPulses("deleteConfirmed", false, false) { it == CLICK })
    assertNull(hapticPulses("captureSaved", false, false) { false })
  }
}
