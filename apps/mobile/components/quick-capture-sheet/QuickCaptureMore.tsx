import React, { useLayoutEffect, useRef } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { requestMotionFrames } from '../../moe/frame-rate';
import { cubicRelease } from '../../moe/completion-motion';
import { MOE_VISUAL } from '../../moe/visual-system';

/** Disclosure inside the existing scroll viewport: no IME dismissal or global
 * layout animation, and the title and save actions stay outside this region. */
export function QuickCaptureMore({ expanded, reduced, children }: {
  expanded: boolean; reduced: boolean; children: () => React.ReactNode;
}) {
  const height = useSharedValue(0);
  const progress = useSharedValue(Number(expanded));
  const previous = useRef(expanded);
  const opened = useRef(expanded);
  useLayoutEffect(() => {
    if (expanded) opened.current = true;
    if (!reduced && previous.current !== expanded) requestMotionFrames(MOE_VISUAL.motion.settleMs);
    previous.current = expanded;
    progress.value = reduced ? Number(expanded) :
      withTiming(Number(expanded), { duration: MOE_VISUAL.motion.settleMs, easing: cubicRelease });
  }, [expanded, progress, reduced]);
  const style = useAnimatedStyle(() => ({ height: height.value * progress.value, opacity: progress.value }));
  return (
    <Animated.View testID="quick-capture-more" pointerEvents={expanded ? 'auto' : 'none'}
      accessibilityElementsHidden={!expanded} importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
      style={[{ overflow: 'hidden' }, style]}>
      {/* Keep the measured content through a collapse, but do no hidden
          form work before the first expansion of this capture session. */}
      {(expanded || opened.current) && <View style={{ position: 'absolute', left: 0, right: 0 }}
        onLayout={(event) => { height.value = event.nativeEvent.layout.height; }}>
        {children()}
      </View>}
    </Animated.View>
  );
}
