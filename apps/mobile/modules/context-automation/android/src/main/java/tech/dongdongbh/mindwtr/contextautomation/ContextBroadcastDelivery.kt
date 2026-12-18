package tech.dongdongbh.mindwtr.contextautomation

// Shared by the service and the notification bridge, both on the main thread.
// Only outstanding events are stored. A redelivery can resume unfinished work
// even after a new process starts, without reopening a dismissed notification.
internal class ContextBroadcastDelivery(
  private val readPending: () -> Map<String, Long>,
  private val savePending: (Map<String, Long>) -> Boolean,
) {
  private fun read(): Map<String, Long>? = try {
    readPending()
  } catch (_: RuntimeException) {
    null
  }

  private fun save(pending: Map<String, Long>): Boolean = try {
    savePending(pending)
  } catch (_: RuntimeException) {
    false
  }

  fun begin(eventId: String, redelivered: Boolean): Boolean {
    val pending = read() ?: return false
    if (eventId in pending) return true
    if (redelivered) return false
    // Healthy jobs retire within the 15-second headless deadline. Bound
    // outstanding receipts if Android abandons interrupted service starts.
    val recent = if (pending.size < 128) pending else pending - pending.minBy { it.value }.key
    return save(recent + (eventId to ((pending.values.maxOrNull() ?: 0L) + 1L)))
  }

  fun finish(eventId: String): Boolean {
    val pending = read() ?: return false
    return eventId !in pending || save(pending - eventId)
  }

  fun clear(): Boolean = save(emptyMap())

  fun post(eventId: String, notify: (String) -> Unit): Boolean {
    val pending = read() ?: return false
    if (eventId !in pending) return true
    notify(eventId)
    return save(pending - eventId)
  }
}
