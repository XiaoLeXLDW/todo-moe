package tech.dongdongbh.mindwtr.contextautomation

import android.content.pm.PackageManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ContextBroadcastWindowTest {
  @Test
  fun boundsAbandonedEventsAndDeclinesWorkIfItsReceiptCannotBeSaved() {
    var pending = emptyMap<String, Long>()
    var writable = true
    val delivery = ContextBroadcastDelivery({ pending.toMap() }) {
      if (!writable) throw IllegalStateException("preferences temporarily unavailable")
      pending = it
      true
    }
    repeat(129) { assertTrue(delivery.begin("event-$it", false)) }
    assertFalse(delivery.begin("event-0", true))
    assertTrue(delivery.begin("event-1", true))
    assertEquals(128, pending.size)
    writable = false
    assertFalse(delivery.begin("retry", false))
    assertEquals(128, pending.size)
  }

  @Test
  fun reusesTheNotificationKeyAfterPostingIfTheAcknowledgementCannotBePersisted() {
    var pending = emptyMap<String, Long>()
    var writable = true
    fun reopen() = ContextBroadcastDelivery({ pending }) {
      if (writable) pending = it
      writable
    }
    val visible = mutableMapOf<String, String>()
    val post = { id: String -> visible[id] = "next action" }
    assertTrue(reopen().begin("A", false))
    writable = false
    assertFalse(reopen().post("A", post))
    writable = true
    assertTrue(reopen().begin("A", true))
    assertTrue(reopen().post("A", post))
    assertEquals(mapOf("A" to "next action"), visible)
    visible.clear() // The user dismissed it after acknowledgement.
    assertFalse(reopen().begin("A", true))
    assertTrue(reopen().post("A", post))
    assertTrue(visible.isEmpty())
  }

  @Test
  fun redeliveryResumesAnUnfinishedEventButCannotRepostAnAcknowledgedNotification() {
    var pending = emptyMap<String, Long>()
    fun reopen() = ContextBroadcastDelivery({ pending.toMap() }) {
      pending = it
      true
    }
    val delivered = mutableListOf<String>()
    val original = reopen()
    assertTrue(original.begin("A", false))
    assertTrue(original.begin("B", false))
    // The second event finishes first. The first process dies before posting A.
    original.post("B") { delivered.add(it) }
    val afterRestart = reopen()
    assertFalse(afterRestart.begin("B", true))
    afterRestart.post("B") { delivered.add(it) }
    assertTrue(afterRestart.begin("A", true))
    runCatching { afterRestart.post("A") { throw IllegalStateException("notification unavailable") } }
    assertTrue(reopen().begin("A", true))
    reopen().post("A") { delivered.add(it) }
    assertEquals(listOf("B", "A"), delivered)
    assertFalse(reopen().begin("A", true))
    assertTrue(pending.isEmpty())
  }

  private fun reserveContextBroadcast(previous: Set<String>, action: String, context: String, nowMs: Long): Set<String>? {
    var saved = previous
    return if (dispatchContextBroadcast(previous, action, context, nowMs, 1, { saved = it }) { true }) saved else null
  }

  @Test
  fun equalUptimeOnTheNextBootStartsANewWindowButProcessRestartDoesNot() {
    var persisted = emptySet<String>()
    fun send(boot: Int, now: Long) = dispatchContextBroadcast(
      persisted.toSet(), "activate", "@Home", now, boot, { persisted = it },
    ) { true }
    assertTrue(send(41, 120_000L))
    assertFalse(send(41, 121_000L))
    assertTrue(send(42, 121_000L))
    assertFalse(send(42, 121_001L))
  }

  @Test
  fun retriesARejectedStartButCountsEveryAttemptEvenAtTheSameMillisecond() {
    var history = emptySet<String>()
    var attempts = 0
    fun send(accept: Boolean): Boolean = dispatchContextBroadcast(
      history, "activate", "@Home", 120_000L, 1, { history = it },
    ) {
      attempts++
      if (!accept && attempts == 1) throw IllegalStateException("background start denied")
      if (!accept && attempts == 2) throw SecurityException("service permission denied")
      accept
    }

    repeat(11) { assertFalse(send(false)) }
    assertTrue(send(true))
    assertFalse(send(true))
    assertEquals(12, attempts)
    assertFalse(dispatchContextBroadcast(history, "activate", "@Other", 120_001L, 1, { history = it }) {
      throw AssertionError("Global budget should also count rejected starts")
    })
  }

  @Test
  fun requiresThisInstallationsExplicitOptInAndRevokesItAcrossRestarts() {
    var storedState = PackageManager.COMPONENT_ENABLED_STATE_DEFAULT
    fun reopen() = ContextBroadcastPermission({ storedState }, { storedState = it })
    val installation = "io.github.xiaolexldw.todomoe.dev"
    val local = "io.github.xiaolexldw.todomoe.dev.action.ACTIVATE_CONTEXT"
    assertFalse(reopen().enabled)
    assertNull(reopen().acceptedAction(installation, local))
    assertTrue(reopen().setEnabled(true))
    assertTrue(reopen().enabled)
    assertEquals("activate", reopen().acceptedAction(installation, local))
    assertNull(reopen().acceptedAction(installation, "io.github.xiaolexldw.todomoe.action.ACTIVATE_CONTEXT"))
    assertFalse(reopen().setEnabled(false))
    assertFalse(reopen().enabled)
    assertNull(reopen().acceptedAction(installation, local))
  }

  @Test
  fun suppressesRepeatWakeupsAcrossReceiverInstancesButPreservesTheOppositeAction() {
    val history = reserveContextBroadcast(emptySet(), "activate", "@Home", 100L)!!
    assertFalse(history.any { it.contains("Home", ignoreCase = true) })
    assertNull(reserveContextBroadcast(history.toSet(), "activate", "Home", 10_099L))
    assertNotNull(reserveContextBroadcast(history, "activate", "@home", 101L))
    assertNotNull(reserveContextBroadcast(history, "deactivate", "@Home", 101L))
    assertNotNull(reserveContextBroadcast(history, "activate", "@Home", 10_101L))
  }

  @Test
  fun limitsAllNamesTogetherEvenAfterAProcessRestartsAndExpiresOldStarts() {
    var history = emptySet<String>()
    repeat(12) { index ->
      history = reserveContextBroadcast(history, "activate", "context-$index", 100L + index)!!
    }
    assertNull(reserveContextBroadcast(history.toSet(), "activate", "another", 60_099L))
    assertEquals(12, reserveContextBroadcast(history, "activate", "another", 60_101L)!!.size)
    // elapsedRealtime starts over at boot.
    assertEquals(1, reserveContextBroadcast(history, "activate", "another", 0L)!!.size)
  }
}
