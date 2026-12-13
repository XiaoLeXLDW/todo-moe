import React, { useLayoutEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { ChevronDown, ListChecks } from 'lucide-react-native';

import { AppPressable } from '../components/app-pressable';
import type { ThemeColors } from '../hooks/use-theme-colors';
import { requestMotionFrames } from './frame-rate';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { cubicRelease } from './completion-motion';
import { MOE_VISUAL } from './visual-system';

type Progress = { completed: number; percent: number; total: number };

export function MoeChecklistProgress({ disabled = false, expanded, label, onPress, progress, tc }: {
  disabled?: boolean;
  expanded: boolean;
  label: string;
  onPress: () => void;
  progress: Progress;
  tc: ThemeColors;
}) {
  const reduced = useReducedMotion();
  const fill = useSharedValue(progress.percent);
  const countScale = useSharedValue(1);
  const chevron = useSharedValue(Number(expanded));
  const lastCompleted = useRef(progress.completed);
  const lastExpanded = useRef(expanded);
  const complete = progress.total > 0 && progress.completed === progress.total;
  useLayoutEffect(() => {
    const changed = progress.completed !== lastCompleted.current;
    lastCompleted.current = progress.completed;
    if (reduced || !changed) {
      fill.value = progress.percent;
      countScale.value = 1;
      return;
    }
    requestMotionFrames(340);
    fill.value = withSpring(progress.percent, MOE_VISUAL.motion.controlSpring);
    countScale.value = withSequence(
      withTiming(complete ? 1.15 : 1.07, { duration: 78, easing: cubicRelease }),
      withSpring(1, MOE_VISUAL.motion.controlSpring),
    );
  }, [complete, countScale, fill, progress.completed, progress.percent, reduced]);

  useLayoutEffect(() => {
    const changed = lastExpanded.current !== expanded;
    lastExpanded.current = expanded;
    if (reduced || !changed) { chevron.value = Number(expanded); return; }
    requestMotionFrames(300);
    chevron.value = withSpring(Number(expanded), MOE_VISUAL.motion.controlSpring);
  }, [chevron, expanded, reduced]);

  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.min(1, Math.max(0, fill.value)) }] }));
  const countStyle = useAnimatedStyle(() => ({ transform: [{ scale: countScale.value }] }));
  const chevronStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${180 * chevron.value}deg` }] }));

  return (
    <AppPressable
      unstable_pressDelay={0}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled, expanded }}
      accessibilityValue={{ text: `${progress.completed}/${progress.total}` }}
      disabled={disabled}
      hitSlop={4}
      onPress={event => {
        event?.stopPropagation?.();
        if (!disabled) onPress();
      }}
      style={styles.root}
    >
      <ListChecks size={15} color={complete ? tc.success : tc.tint} strokeWidth={2.2} />
      <View style={[styles.track, { backgroundColor: tc.border }]}>
        <Animated.View style={[styles.fill, { backgroundColor: complete ? tc.success : tc.tint }, fillStyle]} />
      </View>
      <Animated.View style={!reduced && countStyle}>
        <Text style={[styles.count, { color: complete ? tc.success : tc.secondaryText }]}>
          {progress.completed}/{progress.total}
        </Text>
      </Animated.View>
      <Animated.View style={chevronStyle}>
        <ChevronDown size={15} color={tc.secondaryText} strokeWidth={2.2} />
      </Animated.View>
    </AppPressable>
  );
}

const styles = StyleSheet.create({
  root: {
    alignSelf: 'flex-start',
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 3,
    paddingHorizontal: 5,
    marginLeft: -5,
    borderRadius: 999,
  },
  track: { width: 46, height: 4, borderRadius: 999, overflow: 'hidden' },
  fill: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    transformOrigin: 'left center',
  },
  count: { minWidth: 27, fontSize: 12, fontWeight: '700', lineHeight: 16 },
});
