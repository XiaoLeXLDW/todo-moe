import React, { useLayoutEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { cubicRelease } from './completion-motion';
import { requestMotionFrames } from './frame-rate';
import { MOE_VISUAL } from './visual-system';

/** Crossfade only the fill. The label, hit target and accessible selection
 * change immediately, including when a rejected write restores the old value. */
export function MoeChoiceHighlight({ selected, color, radius }: {
  selected: boolean; color: string; radius: number;
}) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(Number(selected));
  const previous = useRef(selected);
  useLayoutEffect(() => {
    const changed = previous.current !== selected;
    previous.current = selected;
    if (reduced) opacity.value = Number(selected);
    else if (changed) {
      requestMotionFrames(MOE_VISUAL.motion.settleMs);
      opacity.value = withTiming(Number(selected), { duration: MOE_VISUAL.motion.settleMs, easing: cubicRelease });
    }
  }, [opacity, reduced, selected]);
  const fill = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View accessible={false} pointerEvents="none"
    style={[StyleSheet.absoluteFillObject, { borderRadius: radius, backgroundColor: color }, fill]} />;
}
