import React, { useLayoutEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, ListChecks } from 'lucide-react-native';

import type { ThemeColors } from '../hooks/use-theme-colors';
import { requestMotionFrames } from './frame-rate';
import { useReducedMotion } from '../hooks/use-reduced-motion';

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
  const fill = useRef(new Animated.Value(progress.percent)).current;
  const lastCompleted = useRef(progress.completed);
  const countScale = useRef(new Animated.Value(1)).current;
  const chevron = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  const complete = progress.total > 0 && progress.completed === progress.total;
  useLayoutEffect(() => {
    fill.stopAnimation();
    countScale.stopAnimation();
    const changed = progress.completed !== lastCompleted.current;
    lastCompleted.current = progress.completed;
    if (reduced || !changed) {
      fill.setValue(progress.percent);
      countScale.setValue(1);
      return;
    }
    requestMotionFrames(340);
    const animation = Animated.parallel([
      Animated.spring(fill, {
        toValue: progress.percent,
        damping: 18,
        stiffness: 210,
        mass: 0.7,
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(countScale, { toValue: complete ? 1.18 : 1.07, duration: 85, useNativeDriver: true }),
        Animated.spring(countScale, { toValue: 1, damping: 13, stiffness: 260, mass: .55, useNativeDriver: true }),
      ]),
    ]);
    animation.start();
    return () => animation.stop();
  }, [complete, countScale, fill, progress.completed, progress.percent, reduced]);

  useLayoutEffect(() => {
    chevron.stopAnimation();
    if (reduced) chevron.setValue(expanded ? 1 : 0);
    else Animated.spring(chevron, {
      toValue: expanded ? 1 : 0,
      damping: 18,
      stiffness: 220,
      mass: 0.7,
      useNativeDriver: true,
    }).start();
  }, [chevron, expanded, reduced]);

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled, expanded }}
      accessibilityValue={{ text: `${progress.completed}/${progress.total}` }}
      disabled={disabled}
      hitSlop={4}
      onPress={(event) => {
        event?.stopPropagation?.();
        if (disabled) return;
        if (!reduced) requestMotionFrames(350);
        onPress();
      }}
      style={({ pressed }) => [styles.root, pressed ? styles.pressed : null]}
    >
      <ListChecks size={15} color={complete ? tc.success : tc.tint} strokeWidth={2.2} />
      <View style={[styles.track, { backgroundColor: tc.border }]}>
        <Animated.View
          style={[
            styles.fill,
            {
              backgroundColor: complete ? tc.success : tc.tint,
              transform: [{ scaleX: fill }],
            },
          ]}
        />
      </View>
      <Animated.View style={!reduced && { transform: [{ scale: countScale }] }}>
        <Text style={[styles.count, { color: complete ? tc.success : tc.secondaryText }]}>
          {progress.completed}/{progress.total}
        </Text>
      </Animated.View>
      <Animated.View style={{ transform: [{ rotate: chevron.interpolate({
        inputRange: [0, 1], outputRange: ['0deg', '180deg'], extrapolate: 'clamp',
      }) }] }}>
        <ChevronDown size={15} color={tc.secondaryText} strokeWidth={2.2} />
      </Animated.View>
    </Pressable>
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
  pressed: { opacity: 0.72 },
  track: { width: 46, height: 4, borderRadius: 999, overflow: 'hidden' },
  fill: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    transformOrigin: 'left center',
  },
  count: { minWidth: 27, fontSize: 12, fontWeight: '700', lineHeight: 16 },
});
