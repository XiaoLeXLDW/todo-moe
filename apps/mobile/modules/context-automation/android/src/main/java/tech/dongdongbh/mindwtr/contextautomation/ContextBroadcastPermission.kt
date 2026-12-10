package tech.dongdongbh.mindwtr.contextautomation

import android.content.pm.PackageManager

/** DEFAULT covers new installs and upgrades from versions with no consent setting. */
internal class ContextBroadcastPermission(
  private val readState: () -> Int,
  private val writeState: (Int) -> Unit,
) {
  val enabled: Boolean get() = readState() == PackageManager.COMPONENT_ENABLED_STATE_ENABLED

  fun acceptedAction(packageName: String, action: String?): String? {
    if (!enabled) return null
    return when (action) {
      "$packageName.action.ACTIVATE_CONTEXT" -> "activate"
      "$packageName.action.DEACTIVATE_CONTEXT" -> "deactivate"
      else -> null
    }
  }

  fun setEnabled(allow: Boolean): Boolean {
    writeState(if (allow) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED)
    return enabled
  }
}
