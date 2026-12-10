package tech.dongdongbh.mindwtr.contextautomation

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.SystemClock
import com.facebook.react.HeadlessJsTaskService

internal fun contextBroadcastPermission(context: Context): ContextBroadcastPermission {
  val manager = context.packageManager
  val receiver = ComponentName(context, ContextAutomationReceiver::class.java)
  return ContextBroadcastPermission(
    { manager.getComponentEnabledSetting(receiver) },
    { state -> manager.setComponentEnabledSetting(receiver, state, PackageManager.DONT_KILL_APP) },
  )
}

class ContextAutomationReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent == null) return
    val action = contextBroadcastPermission(context).acceptedAction(context.packageName, intent.action) ?: return
    val payload = try {
      ContextAutomationPayload.fromIntent(intent, action)
    } catch (_: RuntimeException) {
      // Android can throw while unparcelling extras or reading an opaque URI.
      null
    } ?: return
    if (!reserveWakeup(context, payload)) return
    val serviceIntent = Intent(context, ContextAutomationHeadlessService::class.java).apply {
      putExtra("action", payload.action)
      putExtra("context", payload.context)
      putExtra("source", "android_broadcast")
    }

    context.startService(serviceIntent)
    HeadlessJsTaskService.acquireWakeLockNow(context)
  }

  private fun reserveWakeup(context: Context, payload: ContextAutomationPayload): Boolean {
    val preferences = context.getSharedPreferences("context_broadcasts", Context.MODE_PRIVATE)
    val previous = preferences.getStringSet("starts", emptySet()).orEmpty()
    val next = reserveContextBroadcast(previous, payload.action, payload.context, SystemClock.elapsedRealtime()) ?: return false
    // onReceive runs on the application's main thread; apply publishes the new
    // state in memory before another delivery and writes it to disk asynchronously.
    preferences.edit().putStringSet("starts", next).apply()
    return true
  }
}

private data class ContextAutomationPayload(
  val action: String,
  val context: String
) {
  companion object {
    fun fromIntent(intent: Intent, contextAction: String): ContextAutomationPayload? {
      fun clean(value: String?): String? {
        val trimmed = value?.trim().orEmpty()
        return if (trimmed.isBlank()) null else trimmed
      }

      val data = intent.data
      val ignoredPathSegments = setOf("context", "contexts", "activate", "deactivate")
      val pathContext = data?.pathSegments
        ?.filter { segment -> !ignoredPathSegments.contains(segment) }
        ?.joinToString("/")
      val hostContext = data?.host?.takeIf { host -> host != "context" && host != "contexts" }
      val rawContext = clean(intent.getStringExtra("context"))
        ?: clean(intent.getStringExtra("name"))
        ?: clean(intent.getStringExtra("token"))
        ?: clean(intent.getStringExtra(Intent.EXTRA_TEXT))
        ?: clean(data?.getQueryParameter("context"))
        ?: clean(data?.getQueryParameter("name"))
        ?: clean(data?.getQueryParameter("token"))
        ?: clean(pathContext)
        ?: clean(hostContext)
        ?: return null

      return ContextAutomationPayload(contextAction, rawContext)
    }
  }
}
