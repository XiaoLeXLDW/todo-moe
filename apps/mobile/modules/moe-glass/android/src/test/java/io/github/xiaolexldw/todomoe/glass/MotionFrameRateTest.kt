package io.github.xiaolexldw.todomoe.glass

import android.view.View
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class MotionFrameRateTest {
  private class Surface : MotionFrameRate.Target {
    override var visible = true
    val viewRates = mutableListOf<Float>()
    val windowVotes = mutableListOf<Boolean>()
    var time = 0L
    var due: Long? = null
    private var pending: Runnable? = null

    override fun setViewRate(rate: Float) { viewRates.add(rate) }
    override fun acquireWindow() { windowVotes.add(true) }
    override fun releaseWindow() { windowVotes.add(false) }
    override fun now() = time
    override fun schedule(callback: Runnable, delayMs: Long) {
      check(pending == null)
      pending = callback
      due = time + delayMs
    }
    override fun cancel(callback: Runnable) {
      if (pending === callback) {
        pending = null
        due = null
      }
    }
    fun runNext() {
      time = checkNotNull(due)
      val callback = checkNotNull(pending)
      cancel(callback)
      callback.run()
    }
  }

  @Test fun modernPressThenDialogThenActivityOnlyVoteOnTheirOwnViews() {
    val cycle = listOf(120f, View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT)
    for (sdk in listOf(35, 36, 37)) {
      val activity = Surface()
      val dialog = Surface()
      val press = MotionFrameRate(sdk, activity)
      press.pulse(150)
      press.dispose()
      assertNull(activity.due)
      val picker = MotionFrameRate(sdk, dialog)
      picker.hold()
      picker.hold()
      picker.release()
      picker.dispose()
      val close = MotionFrameRate(sdk, activity)
      close.pulse(210)
      activity.runNext()
      assertEquals(cycle + cycle, activity.viewRates)
      assertEquals(cycle, dialog.viewRates)
      assertEquals(0, activity.windowVotes.size + dialog.windowVotes.size)
    }
  }

  @Test fun extendingAnAnimationDoesNotBrieflyReleaseOrScheduleTwoTimers() {
    val surface = Surface()
    val rate = MotionFrameRate(37, surface)
    rate.pulse(150)
    surface.time = 30
    rate.pulse(280)
    surface.runNext()
    assertEquals(310L, surface.due)
    assertEquals(listOf(120f), surface.viewRates)
    surface.runNext()
    assertNull(surface.due)
    assertEquals(listOf(120f, View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT), surface.viewRates)
    assertEquals(0, surface.windowVotes.size)
  }

  @Test fun android14KeepsOneWindowVoteUntilActivityBackgroundOrDetach() {
    val activity = Surface()
    val rate = MotionFrameRate(34, activity)
    repeat(10) {
      rate.pulse(150)
      activity.time += 500
    }
    assertNull(activity.due)
    assertEquals(listOf(true), activity.windowVotes)
    rate.dispose()
    rate.dispose()
    assertEquals(listOf(true, false), activity.windowVotes)
    assertEquals(0, activity.viewRates.size)
  }

  @Test fun unsupportedOrInvisibleViewsDoNotVote() {
    for (sdk in listOf(33, 34, 37)) {
      val surface = Surface().apply { visible = sdk == 33 }
      val rate = MotionFrameRate(sdk, surface)
      rate.pulse()
      rate.dispose()
      assertNull(surface.due)
      assertEquals(0, surface.windowVotes.size + surface.viewRates.size)
    }
  }
}
