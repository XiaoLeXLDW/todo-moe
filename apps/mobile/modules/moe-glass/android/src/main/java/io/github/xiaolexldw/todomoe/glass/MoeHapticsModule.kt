package io.github.xiaolexldw.todomoe.glass

import android.os.Build
import android.os.VibrationEffect
import android.os.VibrationAttributes
import android.os.VibratorManager
import android.provider.Settings
import android.view.HapticFeedbackConstants
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** One native call owns each crisp pattern. No JS timers and no global vibrator
 * cancellation, so unrelated app/system feedback survives. */
class MoeHapticsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MoeHaptics")
    AsyncFunction("performPatternAsync") { pattern: String, strength: String, maximal: Boolean ->
      perform(pattern, strength, maximal)
    }.runOnQueue(Queues.MAIN)
  }

  private fun perform(pattern: String, strength: String, maximal: Boolean): Boolean {
    val context = appContext.reactContext ?: return false
    val root = appContext.currentActivity?.window?.decorView ?: return false
    val systemEnabled = Settings.System.getInt(context.contentResolver, Settings.System.HAPTIC_FEEDBACK_ENABLED, 1) != 0
    if (!systemEnabled) return false
    if (strength == "system" || Build.VERSION.SDK_INT < 31) {
      return root.performHapticFeedback(systemFeedback(pattern))
    }
    val vibrator = context.getSystemService(VibratorManager::class.java)?.defaultVibrator ?: return false
    if (!vibrator.hasVibrator()) return false
    val pulses = hapticPulses(pattern, strength == "strong", maximal)
    val supported = supportedPulses(pulses) { vibrator.areAllPrimitivesSupported(it) }
    val scale = if (strength == "strong") 1f else 0.68f
    val effect = if (supported != null) {
      val builder = VibrationEffect.startComposition()
      for (pulse in supported) builder.addPrimitive(pulse.primitive, pulse.amplitude * scale, pulse.delayMs)
      builder.compose()
    } else if (vibrator.hasAmplitudeControl()) {
      val (timings, amplitudes) = pulseWaveform(pulses, scale)
      VibrationEffect.createWaveform(timings, amplitudes, -1)
    } else {
      return root.performHapticFeedback(systemFeedback(pattern))
    }
    if (Build.VERSION.SDK_INT >= 33) {
      val attributes = VibrationAttributes.Builder().setUsage(VibrationAttributes.USAGE_TOUCH).build()
      vibrator.vibrate(effect, attributes)
    } else {
      @Suppress("DEPRECATION")
      vibrator.vibrate(effect)
    }
    return true
  }

  private fun systemFeedback(pattern: String): Int = when (pattern) {
    "selectionTick", "checklistStepConfirmed", "tabSelected" -> HapticFeedbackConstants.CLOCK_TICK
    "checklistStepReopened", "undoReleased", "auditionDouble" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.GESTURE_END else HapticFeedbackConstants.VIRTUAL_KEY
    "dragStarted" -> if (Build.VERSION.SDK_INT >= 34) HapticFeedbackConstants.DRAG_START else HapticFeedbackConstants.LONG_PRESS
    "deleteConfirmed" -> HapticFeedbackConstants.LONG_PRESS
    "errorRejected" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
    else -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
  }
}
