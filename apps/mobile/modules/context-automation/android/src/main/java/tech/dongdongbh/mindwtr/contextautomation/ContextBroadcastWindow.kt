package tech.dongdongbh.mindwtr.contextautomation

import java.security.MessageDigest

internal fun dispatchContextBroadcast(
  previous: Set<String>, action: String, context: String, nowMs: Long, bootCount: Int,
  save: (Set<String>) -> Unit, startService: () -> Boolean,
): Boolean {
  val recent = previous.mapNotNull { record ->
    if (record.substringBefore(':').toIntOrNull() != bootCount) return@mapNotNull null
    val timestamp = record.substringAfter(':').substringBefore(':').toLongOrNull() ?: return@mapNotNull null
    if (nowMs - timestamp in 0L..60_000L) record to timestamp else null
  }.toMap()
  if (recent.size >= 12) return false

  // Keep context names out of preferences. Equivalent spelling shares a wakeup.
  val name = context.trim().trimStart('/').trimStart('@', '#').trim()
  if (name.isEmpty()) return false
  val digest = MessageDigest.getInstance("SHA-256").digest("$action:$name".toByteArray(Charsets.UTF_8))
  val key = digest.joinToString("") { it.toUByte().toString(16).padStart(2, '0') }
  if (recent.any { (record, timestamp) -> nowMs - timestamp <= 10_000L && record.substringAfterLast(':') == key }) return false
  // A denied service start consumes an attempt, but only Android accepting the
  // start suppresses retries of this context. Distinguish attempts in one tick.
  val attempt = "$bootCount:$nowMs:${recent.values.count { it == nowMs }}:"
  save(recent.keys + attempt)
  val started = try {
    startService()
  } catch (_: IllegalStateException) {
    false // BackgroundServiceStartNotAllowedException is a subclass on newer Android.
  } catch (_: SecurityException) {
    false
  }
  if (started) save(recent.keys + "$attempt$key")
  return started
}
