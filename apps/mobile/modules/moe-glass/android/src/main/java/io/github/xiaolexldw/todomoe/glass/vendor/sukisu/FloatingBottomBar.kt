// Todo Moe adaptation of pinned SukiSU 9fbe8fe8ca90c62c259c5894bf96d02ac31209b9.
// Adapted from compose-miuix-ui example (IosLiquidGlassNavigationBar) — Apache 2.0.
// Modified for LanMoe: namespace/palette adapters and API guard.
// Todo Moe uses Mana Moe's optical profile with a weighted three-tab frame.
// Exact source mapping and changes: assets/moe-glass/SUKISU-COMPOSE-SOURCES.md.

package io.github.xiaolexldw.todomoe.glass.vendor.sukisu

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseOut
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.fastCoerceIn
import androidx.compose.ui.util.fastRoundToInt
import androidx.compose.ui.util.lerp
import kotlinx.coroutines.launch
import io.github.xiaolexldw.todomoe.glass.LiquidBarGeometry
import io.github.xiaolexldw.todomoe.glass.LiquidPill
import io.github.xiaolexldw.todomoe.glass.vendor.sukisu.liquid.InnerShadow
import io.github.xiaolexldw.todomoe.glass.vendor.sukisu.liquid.innerShadow
import io.github.xiaolexldw.todomoe.glass.vendor.sukisu.liquid.lens
import io.github.xiaolexldw.todomoe.glass.vendor.sukisu.liquid.rememberCombinedBackdrop
import io.github.xiaolexldw.todomoe.glass.vendor.sukisu.liquid.vibrancy
import io.github.xiaolexldw.todomoe.glass.vendor.sukisu.animation.DampedDragAnimation
import io.github.xiaolexldw.todomoe.glass.vendor.sukisu.animation.InteractiveHighlight
import androidx.annotation.RequiresApi
import io.github.xiaolexldw.todomoe.glass.vendor.blur.Backdrop
import io.github.xiaolexldw.todomoe.glass.vendor.blur.BackdropEffectScope
import io.github.xiaolexldw.todomoe.glass.vendor.blur.blur
import io.github.xiaolexldw.todomoe.glass.vendor.blur.drawBackdrop
import io.github.xiaolexldw.todomoe.glass.vendor.blur.highlight.BloomStroke
import io.github.xiaolexldw.todomoe.glass.vendor.blur.highlight.Highlight
import io.github.xiaolexldw.todomoe.glass.vendor.blur.highlight.LightPosition
import io.github.xiaolexldw.todomoe.glass.vendor.blur.highlight.LightSource
import io.github.xiaolexldw.todomoe.glass.vendor.blur.layerBackdrop
import io.github.xiaolexldw.todomoe.glass.vendor.blur.rememberLayerBackdrop
import io.github.xiaolexldw.todomoe.glass.vendor.blur.sensor.DeviceTilt
import io.github.xiaolexldw.todomoe.glass.vendor.blur.sensor.rememberDeviceTilt

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sign
import kotlin.math.sin
import kotlin.math.sqrt

private val LocalFloatingBottomBarTabScale = staticCompositionLocalOf<(() -> Float)?> { null }
internal val LocalContentColor = staticCompositionLocalOf { Color.Unspecified }

private val iosIndicatorSpecular: Highlight = Highlight(
    width = 1.25.dp,
    alpha = 1f,
    style = BloomStroke(
        color = Color.White.copy(alpha = 0.24f),
        innerBlurRadius = 2.4.dp,
        primaryLight = LightSource(
            position = LightPosition(0.5f, -0.35f, -0.05f),
            color = Color.White,
            intensity = 1.35f,
        ),
        secondaryLight = LightSource(
            position = LightPosition(0.5f, 0.85f, -0.45f),
            color = Color(0xFFD8F6FF),
            intensity = 0.65f,
        ),
        dualPeak = true,
    ),
)

// Mirrors miuix-blur HighlightStyle's LIGHT_REF — keep in sync.
private const val LIGHT_REF_X = 0.5f
private const val LIGHT_REF_Y = 0.7f
private const val GRAVITY_DIR_THRESHOLD_SQ = 0.01f // |g_xy| > 0.1, ≈ 6° tilt

/** Tracks gravity for a `dualPeak` highlight's primary light, with an extra UV-clockwise offset on top. */
@Composable
private fun rememberGravityRotatedHighlight(
    base: Highlight,
    tiltState: State<DeviceTilt>,
    extraDegrees: Float = 0f,
): State<Highlight> = remember(base, tiltState, extraDegrees) {
    val baseStyle = base.style as BloomStroke
    val rad = extraDegrees * PI / 180.0
    val c = cos(rad).toFloat()
    val s = sin(rad).toFloat()
    derivedStateOf {
        val tilt = tiltState.value
        val basePrimary = baseStyle.primaryLight
        val gx = tilt.gravityX
        val gy = tilt.gravityY
        val gMagSq = gx * gx + gy * gy
        val (lx0, ly0) = if (gMagSq > GRAVITY_DIR_THRESHOLD_SQ) {
            val invMag = 1f / sqrt(gMagSq)
            (gx * invMag) to (gy * invMag)
        } else {
            0f to -1f
        }
        val lx = c * lx0 - s * ly0
        val ly = s * lx0 + c * ly0
        val rotatedPrimary = basePrimary.copy(
            position = LightPosition(
                x = LIGHT_REF_X + lx,
                y = LIGHT_REF_Y + ly,
                z = basePrimary.position.z,
            ),
        )
        base.copy(style = baseStyle.copy(primaryLight = rotatedPrimary))
    }
}

private fun BackdropEffectScope.glassPlate(blurPx: Float, liquid: Boolean) {
    if (liquid) padding = LiquidBarGeometry.sourcePadding(density)
    vibrancy()
    blur(blurPx)
    if (liquid) lens(
        refractionHeight = 28.dp.toPx(),
        refractionAmount = LiquidBarGeometry.RefractionAmount.dp.toPx(),
        depthEffect = true,
        chromaticAberration = 0.35f,
    )
}

@Composable
fun RowScope.FloatingBottomBarItem(
    onClick: () -> Unit,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit
) {
    val scale = LocalFloatingBottomBarTabScale.current
    // The hidden tinted copy paints into the lens, never into the hit-test tree.
    val item = if (scale == null) {
        modifier.clickable(
            enabled = enabled,
            interactionSource = null,
            indication = null,
            role = Role.Tab,
            onClick = onClick
        )
    } else {
        Modifier.graphicsLayer { scaleX = scale(); scaleY = scaleX }
    }
    Column(
        item.fillMaxHeight().weight(1f),
        verticalArrangement = Arrangement.spacedBy(1.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
        content = content
    )
}

@RequiresApi(33)
@Composable
internal fun FloatingBottomBar(
    modifier: Modifier = Modifier,
    selectedIndex: () -> Int,
    selectionRevision: Int = 0,
    isLiquid: Boolean = true,
    interactionsEnabled: Boolean = true,
    onMotionChanged: (Boolean) -> Unit,
    onSelected: (index: Int) -> Unit,
    backdrop: Backdrop,
    tabsCount: Int,
    isBlurEnabled: Boolean = true,
    isInDark: Boolean,
    accentColor: Color,
    tabContentColor: Color,
    surfaceContainer: Color,
    content: @Composable RowScope.() -> Unit
) {
    val pillShape = remember { CircleShape }
    val containerColor = when {
        !isBlurEnabled -> surfaceContainer
        !isLiquid -> surfaceContainer.copy(alpha = 0.48f)
        isInDark -> Color(0xFF0E1626).copy(alpha = 0.24f)
        else -> Color.White.copy(alpha = 0.28f)
    }

    val tabsBackdrop = rememberLayerBackdrop()
    val density = LocalDensity.current
    val isLtr = LocalLayoutDirection.current == LayoutDirection.Ltr
    val animationScope = rememberCoroutineScope()

    var tabWidthPx by remember { mutableFloatStateOf(0f) }
    var totalWidthPx by remember { mutableFloatStateOf(0f) }

    val offsetAnimation = remember { Animatable(0f) }
    val rubberBandPx = with(density) { 4.dp.toPx() }
    val panelOffset by remember(rubberBandPx) {
        derivedStateOf {
            if (totalWidthPx == 0f) {
                0f
            } else {
                val fraction = (offsetAnimation.value / totalWidthPx).fastCoerceIn(-1f, 1f)
                rubberBandPx * fraction.sign * EaseOut.transform(abs(fraction))
            }
        }
    }

    val externalIndex by rememberUpdatedState(selectedIndex())
    val dispatchSelected by rememberUpdatedState(onSelected)

    class DampedDragAnimationHolder {
        var instance: DampedDragAnimation? = null
    }

    val holder = remember { DampedDragAnimationHolder() }

    val dampedDragAnimation = remember(animationScope, tabsCount, density, isLtr, isLiquid) {
        DampedDragAnimation(
            animationScope = animationScope,
            initialValue = selectedIndex().toFloat(),
            valueRange = 0f..(tabsCount - 1).toFloat(),
            visibilityThreshold = 0.001f,
            initialScale = 1f,
            pressedScale = if (isLiquid) 78f / 56f else 1f,
            canDrag = { offset ->
                val anim = holder.instance ?: return@DampedDragAnimation true
                if (tabWidthPx == 0f) return@DampedDragAnimation false

                val currentValue = anim.value
                val indicatorX = currentValue * tabWidthPx
                val padding = with(density) { 4.dp.toPx() }
                val globalTouchX = if (isLtr) {
                    padding + indicatorX + offset.x
                } else {
                    totalWidthPx - padding - tabWidthPx - indicatorX + offset.x
                }
                globalTouchX in 0f..totalWidthPx
            },
            onDragStarted = { down ->
                // A fast second tap may hit the travelling lens. Start this
                // gesture in the slot under the finger, not at the old target.
                if (tabWidthPx > 0f && abs(targetValue - value) > 0.01f) {
                    val touched = LiquidBarGeometry.touchedSlot(value, down.x, tabWidthPx, tabsCount, isLtr)
                    updateValue(touched.toFloat())
                }
            },
            onDragStopped = {
                val targetIndex = targetValue.fastRoundToInt().fastCoerceIn(0, tabsCount - 1)
                if (targetIndex != externalIndex) dispatchSelected(targetIndex)
                animateToValue(targetIndex.toFloat())
                animationScope.launch {
                    offsetAnimation.animateTo(0f, spring(1f, 300f, 0.5f))
                }
            },
            onDragCancelled = {
                animateToValue(externalIndex.toFloat())
                animationScope.launch { offsetAnimation.animateTo(0f, spring(1f, 300f, 0.5f)) }
            },
            onDrag = { _, dragAmount ->
                if (tabWidthPx > 0 && dragAmount.x != 0f) {
                    updateValue(
                        (targetValue + dragAmount.x / tabWidthPx * if (isLtr) 1f else -1f)
                            .fastCoerceIn(0f, (tabsCount - 1).toFloat())
                    )
                    animationScope.launch {
                        offsetAnimation.snapTo(offsetAnimation.value + dragAmount.x)
                    }
                }
            }
        ).also { holder.instance = it }
    }

    LaunchedEffect(externalIndex, selectionRevision, dampedDragAnimation) {
        if (dampedDragAnimation.targetValue != externalIndex.toFloat()) {
            dampedDragAnimation.animateToValue(externalIndex.toFloat())
        }
    }

    val interactiveHighlight = remember(animationScope, tabWidthPx, dampedDragAnimation, isLtr) {
        InteractiveHighlight(
            animationScope = animationScope,
            position = { size, _ ->
                Offset(
                    if (isLtr) (dampedDragAnimation.value + 0.5f) * tabWidthPx + panelOffset
                    else size.width - (dampedDragAnimation.value + 0.5f) * tabWidthPx + panelOffset,
                    size.height / 2f
                )
            }
        )
    }

    LaunchedEffect(dampedDragAnimation, interactiveHighlight, interactionsEnabled) {
        if (!interactionsEnabled) return@LaunchedEffect
        try {
            snapshotFlow {
                dampedDragAnimation.isRunning || offsetAnimation.isRunning || interactiveHighlight.isRunning
            }.collect { onMotionChanged(it) }
        } finally {
            onMotionChanged(false)
        }
    }
    // One sensor per bar. Read the derived lights in draw, outside composition.
    val tilt = rememberDeviceTilt()
    val baseHighlight by rememberGravityRotatedHighlight(iosIndicatorSpecular, tilt, extraDegrees = -45f)
    val pillHighlight by rememberGravityRotatedHighlight(iosIndicatorSpecular, tilt, extraDegrees = 90f)

    val combinedBackdrop = rememberCombinedBackdrop(backdrop, tabsBackdrop)

    Box(
        modifier = modifier,
        contentAlignment = Alignment.CenterStart
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .onGloballyPositioned { coords ->
                    totalWidthPx = coords.size.width.toFloat()
                    val inset = with(density) { LiquidBarGeometry.Inset.dp.roundToPx().toFloat() }
                    tabWidthPx = LiquidBarGeometry.slotWidth(totalWidthPx, inset, tabsCount)
                }
                .graphicsLayer { translationX = panelOffset }
                .dropShadow(
                    shape = pillShape,
                    shadow = Shadow(
                        radius = 18.dp,
                        color = Color.Black,
                        alpha = if (isInDark) 0.36f else 0.16f,
                    ),
                )
                .then(
                    if (isBlurEnabled) {
                        Modifier.drawBackdrop(
                            backdrop = backdrop,
                            shape = { pillShape },
                            effects = { glassPlate(8.dp.toPx(), isLiquid) },
                            highlight = { baseHighlight.copy(alpha = if (isInDark) 0.92f else 0.96f) },
                            layerBlock = {
                                val width = size.width.coerceAtLeast(1f)
                                val s = lerp(1f, 1f + 16.dp.toPx() / width, (if (isLiquid) dampedDragAnimation.pressProgress else 0f))
                                scaleX = s
                                scaleY = s
                            },
                            onDrawSurface = { drawRect(containerColor) },
                        )
                    } else {
                        Modifier.background(containerColor, pillShape)
                    }
                )
                .then(if (isBlurEnabled) interactiveHighlight.modifier else Modifier)
                .height(LiquidBarGeometry.Height.dp)
                .padding(LiquidBarGeometry.Inset.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CompositionLocalProvider(LocalContentColor provides tabContentColor.copy(alpha = 0.78f)) {
                content()
            }
        }

        if (isBlurEnabled) {
            CompositionLocalProvider(
                LocalFloatingBottomBarTabScale provides {
                    if (isLiquid) LiquidPill(dampedDragAnimation.pressProgress).contentScale else 1f
                },
                LocalContentColor provides accentColor,
            ) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clearAndSetSemantics {}
                        .alpha(0f)
                        .layerBackdrop(tabsBackdrop)
                        .graphicsLayer { translationX = panelOffset }
                        .drawBackdrop(
                            backdrop = backdrop,
                            shape = { pillShape },
                            effects = { glassPlate(6.dp.toPx(), isLiquid) },
                            onDrawSurface = { drawRect(containerColor) },
                        )
                        .then(interactiveHighlight.modifier)
                        .height(LiquidBarGeometry.PillHeight.dp)
                        .padding(horizontal = LiquidBarGeometry.Inset.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    content = content
                )
            }
        }

        if (tabWidthPx > 0f) {
            val tabWidthDp = with(density) { tabWidthPx.toDp() }
            if (isBlurEnabled) {
                Box(
                    Modifier
                        .padding(horizontal = LiquidBarGeometry.Inset.dp)
                        .graphicsLayer {
                            val progressOffset = dampedDragAnimation.value * tabWidthPx
                            translationX = if (isLtr) progressOffset + panelOffset else -progressOffset + panelOffset
                        }
                        .then(if (interactionsEnabled) interactiveHighlight.gestureModifier else Modifier)
                        .then(if (interactionsEnabled) dampedDragAnimation.modifier else Modifier)
                        .drawBackdrop(
                            backdrop = combinedBackdrop,
                            shape = { pillShape },
                            effects = {
                                if (isLiquid) {
                                    val pill = LiquidPill(dampedDragAnimation.pressProgress)
                                    lens(
                                        refractionHeight = pill.heightDp.dp.toPx(),
                                        refractionAmount = pill.amountDp.dp.toPx(),
                                        depthEffect = true,
                                        chromaticAberration = pill.dispersion,
                                    )
                                }
                            },
                            highlight = {
                                if (isLiquid) pillHighlight.copy(alpha = LiquidPill(dampedDragAnimation.pressProgress).highlight)
                                else null
                            },
                            layerBlock = {
                                scaleX = dampedDragAnimation.scaleX
                                scaleY = dampedDragAnimation.scaleY
                                val velocity = if (isLiquid) dampedDragAnimation.velocity / 10f else 0f
                                scaleX /= 1f - (velocity * 0.75f).fastCoerceIn(-0.22f, 0.22f)
                                scaleY *= 1f - (velocity * 0.28f).fastCoerceIn(-0.22f, 0.22f)
                                scaleX = minOf(scaleX, LiquidBarGeometry.maxScaleX(
                                    tabWidthPx, dampedDragAnimation.value, tabsCount, panelOffset, this.density,
                                ))
                                scaleY = minOf(scaleY, 88f / LiquidBarGeometry.PillHeight)
                            },
                            onDrawSurface = {
                                val progress = if (isLiquid) dampedDragAnimation.pressProgress else 0f
                                drawRect(
                                    color = Color.White.copy(alpha = if (isInDark) 0.14f else 0.28f),
                                    alpha = lerp(1f, 0.35f, progress),
                                )
                                drawRect(
                                    color = accentColor.copy(alpha = if (isInDark) 0.10f else 0.08f),
                                    alpha = 1f - progress * 0.5f,
                                )
                            },
                        )
                        .innerShadow(shape = pillShape) {
                            if (!isLiquid) null else {
                                val pill = LiquidPill(dampedDragAnimation.pressProgress)
                                InnerShadow(
                                    radius = pill.shadowRadiusDp.dp,
                                    color = if (isInDark) Color.White.copy(alpha = 0.16f) else Color.Black.copy(alpha = 0.12f),
                                    alpha = pill.shadowAlpha,
                                )
                            }
                        }
                        .height(LiquidBarGeometry.PillHeight.dp)
                        .width(tabWidthDp)
                )
            } else {
                Box(
                    Modifier
                        .padding(horizontal = LiquidBarGeometry.Inset.dp)
                        .graphicsLayer {
                            val progressOffset = dampedDragAnimation.value * tabWidthPx
                            translationX = if (isLtr) progressOffset + panelOffset else -progressOffset + panelOffset
                        }
                        .then(if (interactionsEnabled) dampedDragAnimation.modifier else Modifier)
                        .clip(pillShape)
                        .background(accentColor.copy(alpha = 0.15f), pillShape)
                        .height(LiquidBarGeometry.PillHeight.dp)
                        .width(tabWidthDp)
                )
            }
        }
    }
}
