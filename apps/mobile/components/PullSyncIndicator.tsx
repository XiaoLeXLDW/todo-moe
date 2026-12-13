import React, { useLayoutEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { cubicRelease } from '@/moe/completion-motion';
import { requestMotionFrames } from '@/moe/frame-rate';
import { MOE_VISUAL } from '@/moe/visual-system';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

export type PullSyncIndicatorState = 'idle' | 'syncing' | 'success' | 'error';

type PullSyncIndicatorProps = {
  state: PullSyncIndicatorState;
};

export function PullSyncIndicator({ state }: PullSyncIndicatorProps) {
  return state === 'idle' ? null : <SyncPhase key={state} state={state} />;
}

function SyncPhase({ state }: PullSyncIndicatorProps) {
  const tc = useThemeColors();
  const reduced = useReducedMotion();
  const phase = useSharedValue(reduced ? 1 : 0);
  useLayoutEffect(() => {
    if (reduced) { phase.value = 1; return; }
    requestMotionFrames(350);
    phase.value = state === 'success'
      ? withSpring(1, MOE_VISUAL.motion.controlSpring)
      : withTiming(1, { duration: 340, easing: state === 'error' ? Easing.linear : cubicRelease });
    return () => cancelAnimation(phase);
  }, [phase, reduced, state]);
  const color = state === 'error'
    ? tc.danger
    : state === 'success'
      ? tc.success
      : tc.tint;

  const motion = useAnimatedStyle(() => {
    const remaining = reduced ? 0 : 1 - phase.value;
    return {
      backgroundColor: color,
      opacity: Math.min(1, 1 - 0.55 * remaining),
      transform: [
        { translateY: -4 * remaining },
        { translateX: state === 'error' && !reduced ? -9 * Math.sin(phase.value * 3 * Math.PI) * remaining : 0 },
        { scaleX: 1 - (state === 'success' ? 0.18 : 0.65) * remaining },
      ],
    };
  });

  return (
    <View pointerEvents="none" style={styles.root}>
      <Animated.View testID="pull-sync-motion-bar" style={[styles.bar, motion]} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
    alignItems: 'center',
    paddingTop: 0,
  },
  bar: {
    width: 112,
    height: 4,
    borderRadius: 999,
  },
});
