package io.github.xiaolexldw.todomoe.glass

import android.os.VibrationEffect.Composition.PRIMITIVE_CLICK as CLICK
import android.os.VibrationEffect.Composition.PRIMITIVE_TICK as TICK
import org.junit.Assert.*
import org.junit.Test

class HapticPulsesTest {
  @Test fun taskTailTracksStrengthOrMaximalMotion() {
    val basic = listOf(Pulse(TICK, .45f), Pulse(CLICK, 1f, 22))
    assertEquals(basic, hapticPulses("taskConfirmed", false, false))
    for ((strong, maximal) in listOf(true to false, false to true))
      assertEquals(basic + Pulse(TICK, .35f, 32), hapticPulses("taskConfirmed", strong, maximal))
  }

  @Test fun missingPrimitivesPreserveRhythmOrRequestWaveformFallback() {
    val list = supportedPulses(hapticPulses("listCompleted", true, true)) { it == CLICK }!!
    assertEquals(listOf(0, 26, 42, 30), list.map { it.delayMs })
    assertTrue(list.all { it.primitive == CLICK })
    assertEquals(listOf(Pulse(CLICK, 1f)), supportedPulses(hapticPulses("deleteConfirmed", false, false)) { it == CLICK })
    assertNull(supportedPulses(hapticPulses("captureSaved", false, false)) { false })
  }

  @Test fun amplitudeOnlyHalKeepsDistinctAccentsAndRests() {
    val pulses = hapticPulses("taskConfirmed", false, true)
    val (timings, amplitudes) = pulseWaveform(pulses, .68f)
    assertArrayEquals(longArrayOf(0, 4, 5, 22, 8, 8, 32, 4, 5), timings)
    assertArrayEquals(intArrayOf(0, 78, 45, 0, 173, 100, 0, 61, 35), amplitudes)
  }
}
