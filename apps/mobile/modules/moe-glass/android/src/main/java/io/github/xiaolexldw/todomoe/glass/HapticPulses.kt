package io.github.xiaolexldw.todomoe.glass

import android.os.VibrationEffect.Composition.PRIMITIVE_CLICK as CLICK
import android.os.VibrationEffect.Composition.PRIMITIVE_THUD as THUD
import android.os.VibrationEffect.Composition.PRIMITIVE_TICK as TICK

internal data class Pulse(val primitive: Int, val amplitude: Float, val delayMs: Int = 0)

internal fun hapticPulses(pattern: String, strong: Boolean, maximal: Boolean, supported: (Int) -> Boolean): List<Pulse>? {
  val pulses = when (pattern) {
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
  val replacements = mutableMapOf<Int, Int>()
  return pulses.map { pulse ->
    val primitive = replacements.getOrPut(pulse.primitive) {
      listOf(pulse.primitive, CLICK, TICK).distinct().firstOrNull(supported) ?: return null
    }
    pulse.copy(primitive = primitive)
  }
}
