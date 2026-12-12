package io.github.xiaolexldw.todomoe.glass

import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ParticleBurstTest {
  private fun request(token: Int) = listOf(token.toDouble(), 30.0, 205.0, 1250.0, 0.0, 1.0, 0x32ef92.toDouble(), 0xaa91ff.toDouble())
  private val task = BurstSpec.decode(request(1), 0)!!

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
    assertEquals(6, timeline.active.size)
    timeline.dismiss()
    timeline.update(request(7), 1L, 400f, false)
    timeline.update(request(6) + request(7), 2L, 400f, true)
    assertTrue(timeline.active.isEmpty())
    for (i in request(8).indices) {
      timeline.update(request(8).toMutableList().apply { this[i] = Double.NaN }, 3L, 400f, true)
      assertTrue(timeline.active.isEmpty())
    }
    timeline.update(request(8), 4L, 400f, true)
    assertEquals(1, timeline.active.size)
    timeline.update(request(9).dropLast(1), 5L, 400f, true)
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
    val list = ParticleBurst(task.copy(kind = BurstKind.LIST, durationMs = 2100f), 0L, 400f)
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
    assertEquals(10, ParticleBurst(task.copy(kind = BurstKind.CHECKLIST), 0L, 400f).particles.size)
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
