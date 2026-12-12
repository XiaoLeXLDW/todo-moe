import React, { useLayoutEffect } from 'react';
import { ChevronDown } from 'lucide-react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

export function MoeSectionChevron({ collapsed, color, reduced, size = 16 }: {
  collapsed: boolean; color: string; reduced: boolean; size?: number;
}) {
  const angle = useSharedValue(collapsed ? -90 : 0);
  useLayoutEffect(() => {
    const target = collapsed ? -90 : 0;
    angle.value = reduced ? target : withSpring(target, { damping: 16, stiffness: 300, mass: 0.58 });
  }, [angle, collapsed, reduced]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }));
  return (
    <Animated.View pointerEvents="none" accessible={false} style={style}>
      <ChevronDown size={size} color={color} strokeWidth={2.2} aria-hidden />
    </Animated.View>
  );
}
