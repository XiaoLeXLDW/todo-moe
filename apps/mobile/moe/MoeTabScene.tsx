import React, { useLayoutEffect } from 'react';
import { useIsFocused } from '@react-navigation/native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { MOE_TABS } from './navigation';
import { cubicRelease } from './completion-motion';
import { requestMotionFrames } from './frame-rate';

/** The route declaration order differs from the visible lens order. Only a
 * committed focus changes direction, including deep links and Back navigation. */
export function MoeTabScene({ name, lastTab, children }: React.PropsWithChildren<{
  name: string; lastTab: React.MutableRefObject<number | null>;
}>) {
  const focused = useIsFocused();
  const reduced = useReducedMotion();
  const index = MOE_TABS.findIndex(tab => tab === name);
  const offset = useSharedValue(0);
  useLayoutEffect(() => {
    if (!focused) return;
    const previous = lastTab.current;
    lastTab.current = index;
    if (reduced || previous === null || previous === index) {
      offset.value = 0;
      return;
    }
    requestMotionFrames(168);
    offset.value = index > previous ? 16 : -16;
    offset.value = withTiming(0, { duration: 168, easing: cubicRelease });
    return () => {
      cancelAnimation(offset);
      offset.value = 0;
    };
  }, [focused, index, lastTab, offset, reduced]);
  const style = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : 1 - Math.abs(offset.value) * 0.02,
    transform: [{ translateX: reduced ? 0 : offset.value }],
  }));
  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}
