package tech.dongdongbh.mindwtr.contextautomation

import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ContextAutomationModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MindwtrContextAutomationSettings")

    AsyncFunction("getEnabled") { permission().enabled }.runOnQueue(Queues.MAIN)
    AsyncFunction("setEnabled") { enabled: Boolean ->
      permission().setEnabled(enabled)
    }.runOnQueue(Queues.MAIN) // Serialize revocation with onReceive and service startup.
  }

  private fun permission() = contextBroadcastPermission(checkNotNull(appContext.reactContext))
}
