package tech.dongdongbh.mindwtr.contextautomation

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

private const val CONTEXT_AUTOMATION_HEADLESS_TASK_NAME = "MindwtrContextAutomation"
private const val CONTEXT_AUTOMATION_HEADLESS_TIMEOUT_MS = 15_000L

class ContextAutomationHeadlessService : HeadlessJsTaskService() {
  private var dispatchedTask = false

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val id = intent?.getStringExtra("eventId")
    val redelivered = flags and START_FLAG_REDELIVERY != 0
    if (id == null || !contextBroadcastPermission(this).enabled || !contextBroadcastDelivery(this).begin(id, redelivered)) {
      // An older, accepted task can still be using this service and its wake lock.
      if (!dispatchedTask) stopSelf(startId)
      return START_NOT_STICKY
    }
    intent?.putExtra("redelivered", redelivered)
    val result = super.onStartCommand(intent, flags, startId)
    if (result == START_REDELIVER_INTENT) dispatchedTask = true else {
      contextBroadcastDelivery(this).finish(id)
      if (!dispatchedTask) stopSelf(startId)
    }
    return result
  }

  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
    val action = intent?.getStringExtra("action")?.trim().orEmpty()
    val context = intent?.getStringExtra("context")?.trim().orEmpty()
    if (action.isBlank() || context.isBlank()) return null

    val data = Arguments.createMap().apply {
      putString("action", action)
      putString("context", context)
      putString("eventId", intent?.getStringExtra("eventId"))
      putBoolean("redelivered", intent?.getBooleanExtra("redelivered", false) == true)
    }

    return HeadlessJsTaskConfig(
      CONTEXT_AUTOMATION_HEADLESS_TASK_NAME,
      data,
      CONTEXT_AUTOMATION_HEADLESS_TIMEOUT_MS,
      true
    )
  }
}
