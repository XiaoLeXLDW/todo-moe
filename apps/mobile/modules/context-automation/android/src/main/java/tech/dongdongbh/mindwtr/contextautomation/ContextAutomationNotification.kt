package tech.dongdongbh.mindwtr.contextautomation

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build

internal fun contextBroadcastDelivery(context: Context): ContextBroadcastDelivery {
  val boot = contextBroadcastBootCount(context)
  fun preferences() = context.getSharedPreferences("pending_context_broadcasts", Context.MODE_PRIVATE)
  return ContextBroadcastDelivery({
    val saved = preferences().all
    // Service redelivery ends at reboot. A new event replaces obsolete receipts.
    val savedBoot = saved["boot"] as? Int
    val changedBoot = boot >= 0 && savedBoot != null && savedBoot >= 0 && savedBoot != boot
    if (changedBoot) emptyMap() else saved.mapNotNull { (id, order) -> (order as? Long)?.let { id to it } }.toMap()
  }) { pending ->
    val disk = preferences()
    val rememberedBoot = if (boot >= 0) boot else disk.getInt("boot", -1)
    val edit = disk.edit().clear().putInt("boot", rememberedBoot)
    pending.forEach { (id, order) -> edit.putLong(id, order) }
    edit.commit()
  }
}

internal fun postContextNotification(
  context: Context, eventId: String, name: String, title: String, body: String, channel: String,
) {
  val delivery = contextBroadcastDelivery(context)
  if (!contextBroadcastPermission(context).enabled) {
    delivery.finish(eventId)
    return
  }
  val acknowledged = delivery.post(eventId) { id ->
    val manager = checkNotNull(context.getSystemService(NotificationManager::class.java))
    val activity = checkNotNull(context.packageManager.getLaunchIntentForPackage(context.packageName)?.component)
    val launch = Intent("${context.packageName}.context-notification.$id").setComponent(activity).apply {
      addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
      putExtra("kind", "context-automation")
      putExtra("context", name)
    }
    val open = PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, channel)
      else Notification.Builder(context).setDefaults(Notification.DEFAULT_SOUND).setPriority(Notification.PRIORITY_HIGH)
    val launcherIcon = context.resources.getIdentifier("ic_launcher", "mipmap", context.packageName)
    val notification = builder
      .setSmallIcon(if (launcherIcon != 0) launcherIcon else context.applicationInfo.icon)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(Notification.BigTextStyle().bigText(body))
      .setContentIntent(open)
      .setColor(Color.rgb(59, 130, 246))
      .setAutoCancel(true)
      .setOnlyAlertOnce(true)
      .build()
    // If the process dies between notify and acknowledging the event, replay
    // addresses the same Android notification and does not alert it twice.
    manager.notify("context-automation:$id", 0, notification)
  }
  check(acknowledged) { "Could not acknowledge context notification" }
}
