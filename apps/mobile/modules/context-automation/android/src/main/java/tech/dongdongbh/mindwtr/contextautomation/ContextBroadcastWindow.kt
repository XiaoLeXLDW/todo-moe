package tech.dongdongbh.mindwtr.contextautomation

import java.security.MessageDigest

/** Saved per installation so tearing down the headless process doesn't replenish its budget. */
internal fun reserveContextBroadcast(previous: Set<String>, action: String, context: String, nowMs: Long): Set<String>? {
  val recent = previous.mapNotNull { record ->
    val timestamp = record.substringBefore(':').toLongOrNull() ?: return@mapNotNull null
    if (nowMs - timestamp in 0L..60_000L) record to timestamp else null
  }.toMap()
  if (recent.size >= 12) return null

  // Keep context names out of preferences. Equivalent spelling shares a wakeup.
  val name = context.trim().trimStart('/').trimStart('@', '#').trim()
  if (name.isEmpty()) return null
  val digest = MessageDigest.getInstance("SHA-256").digest("$action:$name".toByteArray(Charsets.UTF_8))
  val key = digest.joinToString("") { it.toUByte().toString(16).padStart(2, '0') }
  if (recent.any { (record, timestamp) -> nowMs - timestamp <= 10_000L && record.substringAfter(':') == key }) return null
  return recent.keys + "$nowMs:$key"
}
