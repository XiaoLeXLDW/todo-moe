import React, { useLayoutEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { MOE_VISUAL } from './visual-system';
import { requestMotionFrames } from './frame-rate';

export function MoeSectionChevron({ collapsed, color, reduced, size = 16 }: {
  collapsed: boolean; color: string; reduced: boolean; size?: number;
}) {
  const angle = useSharedValue(collapsed ? -90 : 0);
  const previous = useRef(collapsed);
  useLayoutEffect(() => {
    const target = collapsed ? -90 : 0;
    if (reduced) angle.value = target;
    else if (previous.current !== collapsed) {
      requestMotionFrames(300);
      angle.value = withSpring(target, MOE_VISUAL.motion.controlSpring);
    }
    previous.current = collapsed;
  }, [angle, collapsed, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }));
  return (
    <Animated.View pointerEvents="none" accessible={false} style={style}>
      <ChevronDown size={size} color={color} strokeWidth={2.2} aria-hidden />
    </Animated.View>
  );
}
