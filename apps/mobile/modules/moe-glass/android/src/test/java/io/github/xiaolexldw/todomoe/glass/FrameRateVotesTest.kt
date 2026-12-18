package io.github.xiaolexldw.todomoe.glass

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FrameRateVotesTest {
  @Test fun lastOwnerRestoresPriorPreferenceOnce() {
    val votes = FrameRateVotes()
    assertEquals(120f, votes.acquire(60f, 120f))
    assertNull(votes.acquire(120f, 120f))
    assertNull(votes.release(120f))
    assertEquals(60f, votes.release(120f))
    assertNull(votes.release(120f))
  }

  @Test fun respectsLowerCapabilitiesAndExternalChanges() {
    val votes = FrameRateVotes()
    assertNull(votes.acquire(0f, 60f))
    assertNull(votes.release(0f))
    assertEquals(90f, votes.acquire(0f, 90f))
    assertNull(votes.release(72f))
    assertNull(votes.acquire(144f, 120f))
    assertNull(votes.release(144f))
  }
}
