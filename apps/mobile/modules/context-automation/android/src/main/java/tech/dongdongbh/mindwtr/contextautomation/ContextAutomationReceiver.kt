package tech.dongdongbh.mindwtr.contextautomation

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.SystemClock
import android.provider.Settings
import com.facebook.react.HeadlessJsTaskService
import java.util.UUID

internal fun contextBroadcastBootCount(context: Context): Int = try {
  Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
} catch (_: RuntimeException) {
  -1
}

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
    val preferences = context.getSharedPreferences("context_broadcasts", Context.MODE_PRIVATE)
    val previous = preferences.getStringSet("starts", emptySet()).orEmpty()
    val boot = contextBroadcastBootCount(context)
    // An OEM that omits the boot counter must not compare uptimes from different boots.
    val now = if (boot >= 0) SystemClock.elapsedRealtime() else System.currentTimeMillis()
    val started = dispatchContextBroadcast(
      previous, payload.action, payload.context, now, boot,
      { preferences.edit().putStringSet("starts", it).apply() },
    ) {
      val serviceIntent = Intent(context, ContextAutomationHeadlessService::class.java).apply {
        putExtra("action", payload.action)
        putExtra("context", payload.context)
        putExtra("eventId", UUID.randomUUID().toString())
        putExtra("source", "android_broadcast")
      }
      context.startService(serviceIntent) != null
    }
    if (started) HeadlessJsTaskService.acquireWakeLockNow(context)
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
