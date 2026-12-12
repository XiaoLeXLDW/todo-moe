package io.github.xiaolexldw.todomoe.glass

import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.sin
import kotlin.random.Random

internal enum class BurstKind { TASK, LIST, CHECKLIST }
internal enum class Fragment { SPARK, FOIL, DUST, RIBBON }

internal data class BurstSpec(
  val token: Int, val x: Float, val y: Float, val durationMs: Float,
  val kind: BurstKind, val maximal: Boolean, val primary: Int, val accent: Int,
) {
  // A list reward is relative to this window. Row and checklist anchors are in dp.
  fun originX(widthDp: Float) = if (kind == BurstKind.LIST) x * widthDp else x
  fun originY(heightDp: Float) = if (kind == BurstKind.LIST) y * heightDp else y

  companion object {
    // The JS side sends a bounded flat list of numeric paint uniforms. No task data.
    const val STRIDE = 8
    fun decode(values: List<Double>, index: Int): BurstSpec? {
      if (index < 0 || index + STRIDE > values.size) return null
      for (i in index until index + STRIDE) if (!values[i].isFinite()) return null
      val kind = BurstKind.entries.getOrNull(values[index + 4].toInt()) ?: return null
      if (kind == BurstKind.LIST && (values[index + 1] !in 0.0..1.0 || values[index + 2] !in 0.0..1.0)) return null
      if (values[index] !in 1.0..Int.MAX_VALUE.toDouble() || values[index + 3] !in 1.0..2200.0 ||
        abs(values[index + 1]) > 10000 || abs(values[index + 2]) > 10000) return null
      return BurstSpec(
        values[index].toInt(), values[index + 1].toFloat(), values[index + 2].toFloat(),
        values[index + 3].toFloat(), kind, values[index + 5] == 1.0,
        values[index + 6].toInt() or 0xff000000.toInt(), values[index + 7].toInt() or 0xff000000.toInt(),
      )
    }
  }
}

/** One reusable output buffer for the entire Canvas. Units are dp and seconds. */
internal class ParticlePose {
  var x = 0f
  var y = 0f
  var vx = 0f
  var vy = 0f
  var rotation = 0f
  var scale = 0f
  var squash = 0f
  var opacity = 0f
}

internal class Particle(
  val kind: Fragment, val color: Int, val width: Float, val height: Float,
  val delayMs: Float, val lifetimeMs: Float, private val x0: Float, private val y0: Float,
  private val vx: Float, private val vy: Float, private val gravity: Float, private val drag: Float,
  private val phase: Float, private val spin: Float, private val tumble: Float,
) {
  // Solve at the display timestamp. No integration drift, fixed stepping or frame table.
  fun sample(elapsedMs: Float, out: ParticlePose): Boolean {
    val age = elapsedMs - delayMs
    if (age < 0f || age >= lifetimeMs) return false
    val u = age / lifetimeMs
    val t = age * .001f
    val speed = exp(-drag * t)
    val travel = (1f - speed) / drag
    val dust = kind == Fragment.DUST
    out.x = x0 + vx * travel + if (dust) sin(phase + t * 7f) * t * 4f else 0f
    out.y = y0 + vy * travel + gravity * t * t * .5f
    out.vx = vx * speed
    out.vy = vy * speed + gravity * t
    out.rotation = phase * 57.29578f + spin * t
    out.squash = if (dust || kind == Fragment.SPARK) 1f else .12f + .88f * abs(cos(phase + tumble * t))
    out.scale = (.68f + .32f * (u * 16f).coerceAtMost(1f)) * (1f - .34f * u * u)
    val fade = ((1f - u) * 2.2f).coerceAtMost(1f)
    val shimmer = if (dust) .68f + .32f * cos(phase + t * 21f) else .92f + .08f * out.squash
    out.opacity = fade * fade * (3f - 2f * fade) * shimmer
    return true
  }
}

internal class ParticleBurst(val spec: BurstSpec, val startNs: Long, viewportWidth: Float) {
  val particles: Array<Particle>
  var elapsedMs = 0f
    private set

  init {
    val random = Random(spec.token)
    fun range(min: Float, max: Float) = min + random.nextFloat() * (max - min)
    val list = spec.kind == BurstKind.LIST
    val small = spec.kind == BurstKind.CHECKLIST
    val maximal = spec.maximal
    val count = when {
      small -> if (maximal) 32 else 18
      list -> if (maximal) 140 else 72
      else -> if (maximal) 60 else 32
    }
    val centerBias = if (list || small || viewportWidth <= 0f) 0f
      else (1f - 2f * spec.x / viewportWidth).coerceIn(-1f, 1f)
    val angle0 = range(-3.14f, 3.14f)
    val reach = when {
      small -> if (maximal) 70f else 48f
      list -> if (maximal) 246f else 176f
      else -> if (maximal) 168f else 103f
    }
    particles = Array(count) { i ->
      val second = list && i % 3 == 2
      val kind = when {
        second -> if (i % 2 == 0) Fragment.DUST else Fragment.RIBBON
        i % 5 == 0 -> Fragment.SPARK
        i % 5 == 1 -> Fragment.DUST
        i % 5 == 2 -> Fragment.RIBBON
        else -> Fragment.FOIL
      }
      val color = when {
        second -> if (i % 4 < 2) 0xffffdb7d.toInt() else 0xffe1f6ff.toInt()
        kind == Fragment.SPARK -> if (i % 2 == 0) 0xffffbf50.toInt() else 0xfffff4d4.toInt()
        i % 7 == 0 -> 0xffff7997.toInt()
        i % 4 == 1 -> 0xff52d9ff.toInt()
        i % 4 == 2 -> 0xffffce65.toInt()
        else -> if (i % 2 == 0) spec.primary else spec.accent
      }
      val delay = when {
        second -> 110f + range(0f, 55f)
        kind == Fragment.SPARK -> 0f
        else -> range(0f, if (small) 14f else 38f)
      }
      val life = (spec.durationMs - delay).coerceAtLeast(1f) * when {
        kind == Fragment.SPARK -> range(.20f, .38f)
        second || kind == Fragment.DUST -> range(.88f, 1f)
        else -> range(.65f, .96f)
      }
      val drag = range(3.8f, 6.4f) * if (small) 1.45f else if (list) .72f else 1f
      val angle = angle0 + i * 2.399963f + range(-.29f, .29f)
      val distance = reach * when {
        second -> range(.28f, .78f)
        kind == Fragment.DUST -> range(.26f, .77f)
        kind == Fragment.SPARK -> range(.85f, 1.3f)
        else -> range(.45f, 1f)
      }
      val velocity = distance * drag
      val drop = when {
        small -> range(24f, 46f)
        list -> range(235f, 455f)
        else -> range(66f, 152f)
      } * if (kind == Fragment.DUST) .56f else 1f
      val size = if (small) range(3.2f, 5.6f) else range(4.6f, 9f) * if (list) 1.25f else 1f
      val width = when (kind) {
        Fragment.SPARK -> size * .23f
        Fragment.DUST -> size * .35f
        Fragment.RIBBON -> size * .29f
        Fragment.FOIL -> size
      }
      val height = when (kind) {
        Fragment.RIBBON -> size * if (second) 1.9f else 1.45f
        Fragment.FOIL -> size * range(.55f, 1.1f)
        else -> width
      }
      val spread = if (second) 36f else if (small) 2f else 6f
      Particle(kind, color, width, height, delay, life,
        range(-spread, spread), if (second) -.38f * reach else range(-spread, spread),
        (cos(angle) + .58f * centerBias) * velocity, (sin(angle) - if (list) .45f else .31f) * velocity,
        2e6f * drop / (spec.durationMs * spec.durationMs), drag,
        range(0f, 6.283f), range(240f, 780f) * if (random.nextBoolean()) 1f else -1f, range(6f, 15f))
    }
  }

  fun advance(frameNs: Long): Boolean {
    elapsedMs = ((frameNs - startNs).coerceAtLeast(0L) * .000001).toFloat()
    return elapsedMs < spec.durationMs
  }
}

/** The per-window registry publishes a full, monotonically numbered snapshot.
 * Missing tokens are cancelled, expired or displaced by the six-burst FIFO.
 * Fabric can deliver that snapshot before the canvas is attached and laid out. */
internal class BurstTimeline {
  private companion object { const val CAPACITY = 6 }
  private class Pending(val spec: BurstSpec, val receivedNs: Long)
  val active = ArrayList<ParticleBurst>(CAPACITY)
  private val pending = LinkedHashMap<Int, Pending>(CAPACITY)
  private var settledThrough = 0

  fun update(values: List<Double>, nowNs: Long, viewportWidth: Float, visible: Boolean) {
    val requested = HashSet<Int>(CAPACITY)
    if (values.size % BurstSpec.STRIDE == 0) {
      val start = (values.size - CAPACITY * BurstSpec.STRIDE).coerceAtLeast(0)
      for (index in start until values.size step BurstSpec.STRIDE) {
        val spec = BurstSpec.decode(values, index) ?: continue
        if (requested.add(spec.token) && spec.token > settledThrough) {
          // Repeated snapshots must never extend an unlaunched request's lifetime.
          pending.getOrPut(spec.token) { Pending(spec, nowNs) }
        }
      }
    }
    for (i in active.lastIndex downTo 0) if (active[i].spec.token !in requested) active.removeAt(i)
    pending.keys.removeAll { token ->
      if (token in requested) false else {
        settledThrough = maxOf(settledThrough, token)
        true
      }
    }
    if (visible) launchPending(nowNs, viewportWidth)
  }

  fun launchPending(nowNs: Long, viewportWidth: Float) {
    if (pending.isEmpty()) return
    for ((token, request) in pending) {
      if ((nowNs - request.receivedNs) * .000001 < request.spec.durationMs) {
        active.add(ParticleBurst(request.spec, nowNs, viewportWidth))
      }
      settledThrough = maxOf(settledThrough, token)
    }
    pending.clear()
  }

  fun advance(frameNs: Long) {
    for (i in active.lastIndex downTo 0) if (!active[i].advance(frameNs)) active.removeAt(i)
  }

  fun dismiss() {
    active.clear()
    for (token in pending.keys) settledThrough = maxOf(settledThrough, token)
    pending.clear()
  }
}
