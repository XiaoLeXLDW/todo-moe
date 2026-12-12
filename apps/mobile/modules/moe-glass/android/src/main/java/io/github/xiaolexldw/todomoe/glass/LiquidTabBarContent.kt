package io.github.xiaolexldw.todomoe.glass

import android.os.Build
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.xiaolexldw.todomoe.glass.vendor.sukisu.FloatingBottomBar
import io.github.xiaolexldw.todomoe.glass.vendor.sukisu.FloatingBottomBarItem
import io.github.xiaolexldw.todomoe.glass.vendor.sukisu.LocalContentColor
import io.github.xiaolexldw.todomoe.glass.vendor.blur.sensor.LocalDeviceTiltEnabled

private fun color(value: String, fallback: Int) = Color(try { android.graphics.Color.parseColor(value) } catch (_: IllegalArgumentException) { fallback })

@OptIn(ExperimentalComposeUiApi::class)
@Composable
internal fun LiquidTabBarContent(host: MoeLiquidTabBarView) {
  val props = host.props
  val accent = color(props.accentColor, 0xff625bd3.toInt())
  val surface = color(props.surfaceColor, 0xffffffff.toInt())
  val content = color(props.contentColor, 0xff667085.toInt())
  val backdrop = if (host.fullEffects()) host.backdrop() else null
  val enabled = props.samplingEnabled && host.activeWindow
  val modifier = Modifier.fillMaxWidth().height(LiquidBarGeometry.Height.dp).selectableGroup()
    .semantics { testTagsAsResourceId = true }.testTag("moe-sukisu-navigation")
  CompositionLocalProvider(LocalDeviceTiltEnabled provides (enabled && props.mode == "liquid")) {
    if (Build.VERSION.SDK_INT >= 33 && backdrop != null && !backdrop.failed) {
      FloatingBottomBar(modifier = modifier, selectedIndex = { props.selectedIndex }, selectionRevision = props.selectionRevision,
        onSelected = host::select, backdrop = backdrop, tabsCount = props.labels.size,
        interactionsEnabled = enabled, onMotionChanged = host::onMotionChanged,
        isLiquid = props.mode == "liquid", isInDark = props.dark, accentColor = accent,
        tabContentColor = content, surfaceContainer = surface) {
        props.labels.forEachIndexed { index, label ->
          FloatingBottomBarItem(onClick = { host.select(index) }, enabled = enabled,
            modifier = Modifier.semantics { selected = props.selectedIndex == index }) {
            TabLabel(index, label, LocalContentColor.current)
          }
        }
      }
    } else {
      Row(modifier.background(surface, CircleShape).padding(LiquidBarGeometry.Inset.dp), verticalAlignment = Alignment.CenterVertically) {
        props.labels.forEachIndexed { index, label ->
          val active = props.selectedIndex == index
          Column(Modifier.weight(1f).fillMaxHeight().clip(CircleShape)
            .background(if (active) accent.copy(alpha = 0.16f) else Color.Transparent)
            .selectable(selected = active, enabled = enabled, role = Role.Tab, onClick = { host.select(index) }),
            verticalArrangement = Arrangement.spacedBy(1.dp, Alignment.CenterVertically), horizontalAlignment = Alignment.CenterHorizontally) {
            TabLabel(index, label, if (active) accent else content.copy(alpha = 0.78f))
          }
        }
      }
    }
  }
}

/** The lens already scales the tinted copy, so the icon and label stay in sync. */
@Composable
private fun TabLabel(index: Int, label: String, color: Color) {
  val icon = remember(index) { roundedIcon(index) }
  Canvas(Modifier.size(22.dp)) {
    scale(size.width / 24f, size.height / 24f, Offset.Zero) { drawPath(icon, color) }
  }
  BasicText(label, style = TextStyle(color = color, fontSize = 11.sp, fontWeight = FontWeight.Medium),
    maxLines = 1, overflow = TextOverflow.Ellipsis)
}

// Transparent cutouts let the live backdrop show through without a Material dependency.
private fun roundedIcon(index: Int) = Path().apply {
  fillType = PathFillType.EvenOdd
  when (index) {
    0 -> {
      addRoundRect(RoundRect(Rect(2f, 4f, 22f, 22f), CornerRadius(4f)))
      addRoundRect(RoundRect(Rect(6f, 1.5f, 8.5f, 4f), CornerRadius(1.25f)))
      addRoundRect(RoundRect(Rect(15.5f, 1.5f, 18f, 4f), CornerRadius(1.25f)))
      addRoundRect(RoundRect(Rect(4.5f, 8f, 19.5f, 10f), CornerRadius(1f)))
      addRoundRect(RoundRect(Rect(6f, 13f, 11f, 18f), CornerRadius(1.5f)))
    }
    1 -> {
      moveTo(1f, 7f)
      quadraticTo(1f, 3.5f, 4.5f, 3.5f)
      lineTo(8.5f, 3.5f)
      cubicTo(10.8f, 3.5f, 11f, 6.5f, 13.5f, 6.5f)
      lineTo(19.5f, 6.5f)
      quadraticTo(23f, 6.5f, 23f, 10f)
      lineTo(23f, 17f)
      quadraticTo(23f, 20.5f, 19.5f, 20.5f)
      lineTo(4.5f, 20.5f)
      quadraticTo(1f, 20.5f, 1f, 17f)
      close()
      addRoundRect(RoundRect(Rect(4.5f, 9f, 13f, 11f), CornerRadius(1f)))
    }
    else -> {
      moveTo(1f, 14f)
      quadraticTo(1f, 13f, 1.5f, 11.8f)
      lineTo(4.5f, 5f)
      quadraticTo(5.4f, 3f, 7.5f, 3f)
      lineTo(16.5f, 3f)
      quadraticTo(18.6f, 3f, 19.5f, 5f)
      lineTo(22.5f, 11.8f)
      quadraticTo(23f, 13f, 23f, 14f)
      lineTo(23f, 17.5f)
      quadraticTo(23f, 21f, 19.5f, 21f)
      lineTo(4.5f, 21f)
      quadraticTo(1f, 21f, 1f, 17.5f)
      close()
      moveTo(4.5f, 12f)
      lineTo(7f, 6f)
      lineTo(17f, 6f)
      lineTo(19.5f, 12f)
      lineTo(16.5f, 12f)
      cubicTo(14.5f, 12f, 15.8f, 15f, 12f, 15f)
      cubicTo(8.2f, 15f, 9.5f, 12f, 7.5f, 12f)
      close()
    }
  }
}
