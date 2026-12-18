package io.github.xiaolexldw.todomoe.glass

import android.os.VibrationEffect.Composition.PRIMITIVE_CLICK as CLICK
import android.os.VibrationEffect.Composition.PRIMITIVE_THUD as THUD
import android.os.VibrationEffect.Composition.PRIMITIVE_TICK as TICK
import kotlin.math.roundToInt

internal data class Pulse(val primitive: Int, val amplitude: Float, val delayMs: Int = 0)

internal fun hapticPulses(pattern: String, strong: Boolean, maximal: Boolean): List<Pulse> =
  when (pattern) {
    "taskConfirmed" -> buildList {
      add(Pulse(TICK, .45f))
      add(Pulse(CLICK, 1f, 22))
      if (strong || maximal) add(Pulse(TICK, .35f, 32))
    }
    "checklistStepConfirmed" -> listOf(Pulse(TICK, .36f), Pulse(CLICK, .56f, 14))
    "listCompleted" -> listOf(Pulse(TICK, .48f), Pulse(CLICK, .72f, 26), Pulse(CLICK, 1f, 42), Pulse(TICK, .28f, 30))
    "captureSaved" -> listOf(Pulse(TICK, .38f), Pulse(CLICK, .82f, 18))
    "deleteConfirmed" -> listOf(Pulse(THUD, 1f))
    "auditionDouble", "errorRejected" -> listOf(Pulse(CLICK, 1f), Pulse(CLICK, 1f, 48))
    "auditionTriple" -> listOf(Pulse(CLICK, .68f), Pulse(CLICK, .84f, 48), Pulse(CLICK, 1f, 56))
    "selectionTick", "checklistStepReopened", "undoReleased", "dragStarted", "tabSelected" -> listOf(Pulse(TICK, 1f))
    else -> listOf(Pulse(CLICK, 1f))
  }

internal fun supportedPulses(pulses: List<Pulse>, supported: (Int) -> Boolean): List<Pulse>? {
  val replacements = mutableMapOf<Int, Int>()
  return pulses.map { pulse ->
    val primitive = replacements.getOrPut(pulse.primitive) {
      listOf(pulse.primitive, CLICK, TICK).distinct().firstOrNull(supported) ?: return null
    }
    pulse.copy(primitive = primitive)
  }
}

// Some amplitude-controlled HALs expose predefined effects but no composition
// primitives. Encode the same accents and inter-pulse rests in one native call.
internal fun pulseWaveform(pulses: List<Pulse>, scale: Float): Pair<LongArray, IntArray> {
  val timings = LongArray(3 * pulses.size)
  val amplitudes = IntArray(timings.size)
  pulses.forEachIndexed { index, pulse ->
    val at = 3 * index
    val duration = when (pulse.primitive) {
      TICK -> 9L
      THUD -> 24L
      else -> 16L
    }
    timings[at] = pulse.delayMs.toLong()
    timings[at + 1] = duration / 2
    timings[at + 2] = duration - duration / 2
    val attack = (255 * scale * pulse.amplitude).roundToInt().coerceIn(1, 255)
    amplitudes[at + 1] = attack
    amplitudes[at + 2] = (attack * .58f).roundToInt().coerceAtLeast(1)
  }
  return timings to amplitudes
}
