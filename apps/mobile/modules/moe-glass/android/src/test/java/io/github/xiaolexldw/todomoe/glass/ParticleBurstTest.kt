package io.github.xiaolexldw.todomoe.glass

import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class ParticleBurstTest {
  private fun request(token: Int) = listOf(token.toDouble(), 30.0, 205.0, 1250.0, 0.0, 1.0, 0x32ef92.toDouble(), 0xaa91ff.toDouble())
  private fun listRequest(token: Int) = request(token).toMutableList().apply {
    this[1] = 0.5
    this[2] = 0.5
    this[3] = 2100.0
    this[4] = 1.0
  }
  private val task = BurstSpec.decode(request(1), 0)!!

  @Test fun listCenterTracksEachCanvasWhileMeasuredRowsAndChecklistStepsKeepTheirDpOrigins() {
    val centered = BurstSpec.decode(listRequest(5), 0)!!
    assertEquals(200f, centered.originX(400f), .001f)
    assertEquals(400f, centered.originY(800f), .001f)
    assertEquals(360f, centered.originX(720f), .001f)
    assertEquals(175f, centered.originY(350f), .001f)
    assertEquals(30f, task.originX(400f), .001f)
    assertEquals(205f, task.copy(kind = BurstKind.CHECKLIST).originY(800f), .001f)
    assertEquals(null, BurstSpec.decode(listRequest(6).apply { this[2] = 205.0 }, 0))
  }

  @Test fun checklistProfilesBurstOutsideTheTwentyDpCheckAndEndOnTime() {
    val pose = ParticlePose()
    for (maximal in listOf(false, true)) {
      val duration = if (maximal) 680f else 560f
      val spec = task.copy(kind = BurstKind.CHECKLIST, durationMs = duration, maximal = maximal)
      val burst = ParticleBurst(spec, 0L, 400f)
      assertEquals(if (maximal) 32 else 18, burst.particles.size)
      val outside = burst.particles.count {
        it.sample(150f, pose) && (abs(pose.x) > 10f || abs(pose.y) > 10f)
      }
      assertTrue(outside > burst.particles.size / 2)
      assertTrue(burst.particles.none { it.sample(duration, pose) })
    }
  }

  @Test fun unreadyWindowLaunchesOnceOnVisibilityOrLayoutWithoutNeedingAnotherProp() {
    val timeline = BurstTimeline()
    timeline.update(listRequest(1), 0L, 0f, false)
    timeline.update(listRequest(1) + listRequest(2), 3_000_000L, 0f, false)
    assertTrue(timeline.active.isEmpty())
    timeline.launchPending(5_000_000L, 400f)
    assertEquals(listOf(1, 2), timeline.active.map { it.spec.token })
    val first = timeline.active.first()
    assertEquals(5_000_000L, first.startNs)
    timeline.launchPending(6_000_000L, 400f)
    timeline.update(listRequest(1) + listRequest(2) + listRequest(3), 7_000_000L, 400f, false)
    timeline.update(listRequest(1) + listRequest(2) + listRequest(3), 12_000_000L, 400f, true)
    assertSame(first, timeline.active.first())
    assertEquals(listOf(1, 2, 3), timeline.active.map { it.spec.token })
    assertEquals(12_000_000L, timeline.active.last().startNs)
  }

  @Test fun expiredCancelledAndDetachedPendingRequestsNeverReplay() {
    val timeline = BurstTimeline()
    timeline.update(request(1) + listRequest(2) + request(3), 0L, 0f, false)
    timeline.update(request(1) + listRequest(2), 1_240_000_000L, 0f, false)
    timeline.launchPending(1_250_000_000L, 400f)
    assertEquals(listOf(2), timeline.active.map { it.spec.token })
    timeline.update(request(1) + listRequest(2) + request(3), 1_255_000_000L, 400f, true)
    assertEquals(listOf(2), timeline.active.map { it.spec.token })
    timeline.update(listRequest(2) + listRequest(4), 1_260_000_000L, 400f, false)
    timeline.dismiss()
    timeline.launchPending(1_265_000_000L, 400f)
    timeline.update(listRequest(2) + listRequest(4), 1_270_000_000L, 400f, true)
    assertTrue(timeline.active.isEmpty())
  }

  @Test fun twentyRapidListCompletionsOverlapBothWavesUntilFifoUndoOrNaturalExpiry() {
    val timeline = BurstTimeline()
    for (token in 1..20) {
      val now = (token - 1) * 80_000_000L
      val previous = timeline.active.lastOrNull()
      val ids = (token - 5).coerceAtLeast(1)..token
      timeline.update(ids.flatMap(::listRequest), now, 400f, true)
      timeline.advance(now)
      assertEquals(ids.toList(), timeline.active.map { it.spec.token })
      val newest = timeline.active.last()
      assertEquals(now, newest.startNs)
      assertEquals(140, newest.particles.size)
      if (previous != null) {
        assertSame(previous, timeline.active[timeline.active.lastIndex - 1])
        assertEquals(80f, previous.elapsedMs, .01f)
      }
      if (token >= 4) {
        val older = timeline.active[timeline.active.lastIndex - 3]
        val pose = ParticlePose()
        assertTrue(older.particles.any { it.delayMs == 0f && it.sample(older.elapsedMs, pose) })
        assertTrue(older.particles.any { it.delayMs >= 110f && it.sample(older.elapsedMs, pose) })
      }
    }
    val retained = listOf(15, 16, 18, 19, 20)
    timeline.update(retained.flatMap(::listRequest), 1_600_000_000L, 400f, true)
    assertEquals(retained, timeline.active.map { it.spec.token })
    timeline.advance(3_220_000_000L)
    assertEquals(retained.drop(1), timeline.active.map { it.spec.token })
    timeline.advance(3_620_000_000L)
    assertTrue(timeline.active.isEmpty())
  }

  @Test fun simultaneousTasksDoNotRestartEachOtherAndUndoRemovesOnlyOne() {
    val timeline = BurstTimeline()
    timeline.update(request(1), 0L, 400f, true)
    timeline.update((1..5).flatMap(::request), 300_000_000L, 400f, true)
    timeline.advance(420_000_000L)
    assertEquals(420f, timeline.active.first().elapsedMs, .01f)
    assertEquals(120f, timeline.active.last().elapsedMs, .01f)
    timeline.update((1..5).filter { it != 3 }.flatMap(::request), 450_000_000L, 400f, true)
    assertEquals(listOf(1, 2, 4, 5), timeline.active.map { it.spec.token })
    timeline.advance(1_250_000_000L)
    timeline.update((1..5).flatMap(::request), 1_250_000_000L, 400f, true)
    assertEquals(listOf(2, 4, 5), timeline.active.map { it.spec.token })
    timeline.advance(1_550_000_000L)
    assertTrue(timeline.active.isEmpty())
  }

  @Test fun backgroundAndMalformedCommandsCannotReplayOrGrowTheSet() {
    val timeline = BurstTimeline()
    timeline.update((1..10).flatMap(::request), 0L, 400f, true)
    assertEquals((5..10).toList(), timeline.active.map { it.spec.token })
    timeline.dismiss()
    timeline.update(request(10), 1L, 400f, false)
    timeline.update(request(9) + request(10), 2L, 400f, true)
    assertTrue(timeline.active.isEmpty())
    for (i in request(11).indices) {
      timeline.update(request(11).toMutableList().apply { this[i] = Double.NaN }, 3L, 400f, true)
      assertTrue(timeline.active.isEmpty())
    }
    timeline.update(request(11), 4L, 400f, true)
    assertEquals(1, timeline.active.size)
    timeline.update(request(12).dropLast(1), 5L, 400f, true)
    assertTrue(timeline.active.isEmpty())
  }

  @Test fun continuousMotionLosesImpulseAndFallsIndependentOfFrameRate() {
    val fragment = Particle(Fragment.FOIL, 0, 1f, 1f, 0f, 1200f, 0f, 0f, 300f, -220f, 300f, 4f, 0f, 120f, 2f)
    fun at(ms: Float) = ParticlePose().also { assertTrue(fragment.sample(ms, it)) }
    val before = at(81f)
    val middle = at(81f + 1000f / 120f)
    val after = at(81f + 1000f / 60f)
    assertTrue(middle.x - before.x > after.x - middle.x)
    assertTrue(middle.y < (before.y + after.y) / 2)
    assertTrue(middle.vx < before.vx && middle.vx > after.vx)
    assertTrue(at(920f).y > after.y)
    assertTrue(at(920f).vy > 0)
    assertTrue(at(760f).squash < .25f)
    assertFalse(fragment.sample(1200f, ParticlePose()))
  }

  @Test fun twoWaveListAndDirectionalTaskStayFiniteAt120Hz() {
    val pose = ParticlePose()
    val list = ParticleBurst(BurstSpec.decode(listRequest(1), 0)!!, 0L, 400f)
    assertEquals(140, list.particles.size)
    val upperWave = list.particles.filter { it.delayMs >= 110f }
    assertTrue(upperWave.size > 40)
    for (p in upperWave) {
      assertFalse(p.sample(109f, pose))
      assertTrue(p.sample(p.delayMs, pose))
      assertTrue(pose.y < -60f)
      assertTrue(p.kind == Fragment.DUST || p.kind == Fragment.RIBBON)
    }
    val blast = ParticleBurst(task, 0L, 400f)
    assertEquals(60, blast.particles.size)
    assertTrue(blast.particles.count { it.sample(120f, pose) && pose.x > 0 } > 34)
    for (burst in listOf(blast, list)) {
      for (frame in 0..252) for (particle in burst.particles) {
        if (!particle.sample(frame * 1000f / 120f, pose)) continue
        assertTrue(abs(pose.x) < 420 && abs(pose.y) < 850)
        assertTrue(pose.vx.isFinite() && pose.vy.isFinite() && pose.rotation.isFinite())
        assertTrue(pose.scale in .1f..1f && pose.squash in .1f..1f && pose.opacity in 0f..1f)
      }
    }
  }
}
