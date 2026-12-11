package tech.dongdongbh.mindwtr.contextautomation

import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ContextAutomationModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MindwtrContextAutomationSettings")

    AsyncFunction("getEnabled") { permission().enabled }.runOnQueue(Queues.MAIN)
    AsyncFunction("setEnabled") { enabled: Boolean ->
      val gate = permission()
      val delivery = contextBroadcastDelivery(checkNotNull(appContext.reactContext))
      // If revocation encountered a storage error, a later grant must still
      // start with an empty set of authorized events.
      if (enabled && !gate.enabled) check(delivery.clear()) { "Could not reset pending context events" }
      val allowed = gate.setEnabled(enabled)
      if (!allowed) delivery.clear()
      allowed
    }.runOnQueue(Queues.MAIN) // Serialize revocation with onReceive and service startup.
    AsyncFunction("finishEvent") { id: String ->
      check(contextBroadcastDelivery(checkNotNull(appContext.reactContext)).finish(id)) { "Could not finish context event" }
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("postNotification") { id: String, context: String, title: String, body: String, channel: String ->
      postContextNotification(checkNotNull(appContext.reactContext), id, context, title, body, channel)
    }.runOnQueue(Queues.MAIN)
  }

  private fun permission() = contextBroadcastPermission(checkNotNull(appContext.reactContext))
}
