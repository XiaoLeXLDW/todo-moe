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
internal class MotionFrameRate(private val sdk: Int, private val target: Target) {
  constructor(view: View, activityWindow: Window? = null) :
    this(Build.VERSION.SDK_INT, AndroidTarget(view, activityWindow))

  internal interface Target {
    val visible: Boolean
    fun setViewRate(rate: Float)
    fun acquireWindow()
    fun releaseWindow()
    fun now(): Long
    fun schedule(callback: Runnable, delayMs: Long)
    fun cancel(callback: Runnable)
  }

  private var active = false
  private var until = 0L
  private val expire = object : Runnable {
    override fun run() {
      val remaining = until - target.now()
      if (remaining > 0 && target.visible) target.schedule(this, remaining)
      else release()
    }
  }

  fun hold() {
    if (until != 0L) {
      target.cancel(expire)
      until = 0L
    }
    if (active || sdk < 34 || !target.visible) return
    active = true
    if (sdk >= 35) target.setViewRate(120f) else target.acquireWindow()
  }

  fun pulse(durationMs: Int = 100) {
    if (!active) hold()
    // API 34 shares a window preference. The Activity root keeps its first
    // vote until background/detach, across presses and Dialog focus changes.
    if (!active || sdk == 34) return
    val duration = durationMs.coerceIn(1, 2500).toLong()
    if (until == 0L) target.schedule(expire, duration)
    until = maxOf(until, target.now() + duration)
  }

  fun release() {
    if (!active) return
    active = false
    if (until != 0L) target.cancel(expire)
    until = 0L
    if (sdk >= 35) target.setViewRate(View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT)
    else target.releaseWindow()
  }

  fun dispose() = release()
}

private class AndroidTarget(private val view: View, private val activityWindow: Window?) : MotionFrameRate.Target {
  private var window: Window? = null
  override val visible get() = view.isAttachedToWindow && view.windowVisibility == View.VISIBLE
  override fun now() = SystemClock.uptimeMillis()
  override fun schedule(callback: Runnable, delayMs: Long) { view.postDelayed(callback, delayMs) }
  override fun cancel(callback: Runnable) { view.removeCallbacks(callback) }
  override fun setViewRate(rate: Float) {
    if (Build.VERSION.SDK_INT >= 35) view.requestedFrameRate = rate
  }

  override fun acquireWindow() {
    val host = activityWindow ?: findWindow(view.context) ?: return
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

  override fun releaseWindow() {
    val host = window ?: return
    window = null
    val params = host.attributes
    votes[host]?.release(params.preferredRefreshRate)?.let {
      params.preferredRefreshRate = it
      if (host.decorView.isAttachedToWindow) host.attributes = params
    }
  }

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
