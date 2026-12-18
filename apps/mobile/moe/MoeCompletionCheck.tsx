import React, { useLayoutEffect, useState } from 'react';
import { AppState, StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation, Easing, interpolate, useAnimatedProps, useAnimatedStyle, useSharedValue, withTiming, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { checkImpactScale, cubicRelease, type resolveMoeCompletionMotion } from './completion-motion';
import { requestMotionFrames } from './frame-rate';
import { RESET_MORPH_MS } from './completion';

const AnimatedPath = Animated.createAnimatedComponent(Path);

export function checkDashOffset(progress: number, maximal: boolean) {
  'worklet';
  const reveal = cubicRelease(progress);
  return 17 * (1 - Math.min(1, Math.max(0, maximal ? (reveal - .04) / .26 : reveal / .85)));
}

/** The same silhouette follows either the task or the checklist's own UI clock. */
export function MoeCheckStroke({ progress, maximal, reduced, size, foreground, strokeWidth = 2.7 }: {
  progress: SharedValue<number>;
  maximal: boolean;
  reduced: boolean;
  size: number;
  foreground: string;
  strokeWidth?: number;
}) {
  const stroke = useAnimatedProps(() => ({
    strokeDashoffset: reduced ? 0 : checkDashOffset(progress.value, maximal),
  }), [progress, reduced, maximal]);
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    <AnimatedPath d="M 6.5 12.3 L 10.2 16 L 17.8 8.3" fill="none" stroke={foreground}
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
      strokeDasharray="17 17" animatedProps={stroke} />
  </Svg>;
}

/** One UI clock drives the silhouette, spring and SVG stroke. Mounted only
 * while checked, so Undo removes the entire mark even mid-stroke. */
export function MoeCompletionCheck({ animate = true, motion, color, foreground, size = 24, releasing = false }: {
  animate?: boolean;
  motion: ReturnType<typeof resolveMoeCompletionMotion>;
  color: string;
  foreground: string;
  size?: number;
  releasing?: boolean;
}) {
  const { reduced, pressedScale, completedScale, checkMs } = motion;
  const maximal = motion.particleProfile === 'maximal';
  const [play] = useState(animate && !reduced);
  const progress = useSharedValue(play ? 0 : 1);
  useLayoutEffect(() => {
    if (releasing && !reduced) {
      progress.value = withTiming(0, { duration: RESET_MORPH_MS, easing: Easing.linear });
      return;
    }
    if (!play || reduced) { progress.value = 1; return; }
    requestMotionFrames(checkMs);
    progress.value = withTiming(1, { duration: checkMs, easing: Easing.linear });
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') progress.value = 1;
    });
    return () => { listener.remove(); cancelAnimation(progress); };
  }, [checkMs, play, progress, reduced, releasing]);
  const style = useAnimatedStyle(() => {
    if (reduced) return { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] };
    const t = progress.value;
    if (releasing) return { opacity: t, transform: [{ scale: .68 + .32 * t }, { rotate: '0deg' }] };
    return {
      opacity: Math.min(1, cubicRelease(t) / (maximal ? .035 : .12)),
      transform: [
        { scale: checkImpactScale(t, pressedScale, completedScale) },
        { rotate: `${maximal ? interpolate(t, [0, .14, .36, .56, 1], [0, -10, 4, -1, 0]) : 0}deg` },
      ],
    };
  }, [reduced, maximal, pressedScale, completedScale, progress, releasing]);
  return <Animated.View pointerEvents="none" accessible={false} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    style={[styles.check, { width: size, height: size, borderRadius: size * .375, backgroundColor: color }, style]}>
    <MoeCheckStroke {...{ progress, maximal, reduced, size, foreground }} />
  </Animated.View>;
}

const styles = StyleSheet.create({ check: { position: 'absolute', left: 0, top: 0 } });
