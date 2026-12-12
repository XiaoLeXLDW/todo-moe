package io.github.xiaolexldw.todomoe.glass

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.view.Window
import java.util.WeakHashMap

/** A window can contain a sliding lens, a burst and a screen transition at once. */
internal class FrameRateVotes {
  private var owners = 0
  private var requested = 0f
  private var original = 0f

  fun acquire(current: Float, supported: Float): Float? {
    if (owners++ != 0) return null
    original = current
    requested = supported.coerceAtMost(120f)
    return requested.takeIf { it > 60f && it > current }
  }

  fun release(current: Float): Float? {
    if (owners == 0 || --owners != 0) return null
    // Another subsystem may have taken over the window since the first vote.
    return original.takeIf { requested > 60f && requested > original && current == requested }
  }
}

/** Main thread only. No recurring callback or frame clock while idle. */
internal class MotionFrameRate(private val view: View) {
  private var active = false
  private var window: Window? = null
  private var until = 0L
  private val expire = object : Runnable {
    override fun run() {
      val remaining = until - SystemClock.uptimeMillis()
      if (remaining > 0 && view.isAttachedToWindow) view.postDelayed(this, remaining)
      else release()
    }
  }

  fun hold() {
    if (until != 0L) {
      view.removeCallbacks(expire)
      until = 0L
    }
    if (active || Build.VERSION.SDK_INT < 34 || !view.isAttachedToWindow ||
        view.windowVisibility != View.VISIBLE) return
    active = true
    if (Build.VERSION.SDK_INT >= 35) view.requestedFrameRate = View.REQUESTED_FRAME_RATE_CATEGORY_HIGH
    // API 34 has no View vote. Also hint at the desired rate on LTPO devices
    // where the HIGH category alone can resolve to 90 Hz. Never switch resolution.
    val host = findWindow(view.context) ?: return
    val params = host.attributes
    if (params.preferredDisplayModeId != 0) return
    val display = view.display ?: return
    val mode = display.mode
    val supported = display.supportedModes.filter {
      it.physicalWidth == mode.physicalWidth && it.physicalHeight == mode.physicalHeight && it.refreshRate <= 120.5f
    }.maxOfOrNull { it.refreshRate } ?: return
    window = host
    votes.getOrPut(host) { FrameRateVotes() }.acquire(params.preferredRefreshRate, supported)?.let {
      params.preferredRefreshRate = it
      host.attributes = params
    }
  }

  fun pulse(durationMs: Int = 100) {
    if (Build.VERSION.SDK_INT < 34) return
    if (!active) hold()
    if (!active) return
    val duration = durationMs.coerceIn(1, 2500).toLong()
    if (until == 0L) view.postDelayed(expire, duration)
    until = maxOf(until, SystemClock.uptimeMillis() + duration)
  }

  fun release() {
    if (!active) return
    active = false
    if (until != 0L) view.removeCallbacks(expire)
    until = 0L
    if (Build.VERSION.SDK_INT >= 35) view.requestedFrameRate = View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT
    val host = window ?: return
    window = null
    val params = host.attributes
    votes[host]?.release(params.preferredRefreshRate)?.let {
      params.preferredRefreshRate = it
      if (host.decorView.isAttachedToWindow) host.attributes = params
    }
  }

  fun dispose() = release()

  private companion object {
    val votes = WeakHashMap<Window, FrameRateVotes>()
    fun findWindow(context: Context): Window? {
      var current = context
      while (current is ContextWrapper) {
        if (current is Activity) return current.window
        current = current.baseContext
      }
      return null
    }
  }
}
