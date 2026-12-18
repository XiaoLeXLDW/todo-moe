import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming, type AnimatedRef, type EntryExitAnimationFunction } from 'react-native-reanimated';
import { Check } from 'lucide-react-native';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import type { ThemeColors } from '../hooks/use-theme-colors';
import { useMoePreferences } from './preferences';
import { cubicRelease, resolveMoeCompletionMotion } from './completion-motion';
import { requestMotionFrames } from './frame-rate';
import { MOE_VISUAL } from './visual-system';
import { MoeCompletionCheck } from './MoeCompletionCheck';
import type { RecurringReset } from './completion';
import { MoeCompletionParticles, useMoeParticleRegistry } from './MoeCompletionParticles';

export function MoeCheckButton({ checked, disabled, label, onPress, tc, measurementRef, particleFeedback = 'local', checkExit, reset }: {
  checked: boolean; disabled: boolean; label: string; onPress: () => void; tc: ThemeColors;
  measurementRef?: AnimatedRef<View>;
  particleFeedback?: 'local' | 'host';
  checkExit?: EntryExitAnimationFunction;
  reset?: RecurringReset;
}) {
  const scale = useSharedValue(1);
  const owner = useId();
  const registry = useMoeParticleRegistry();
  const [bursting, setBursting] = useState(false);
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const previous = useRef(checked);
  const pressedValue = useRef<boolean | null>(null);
  const preferences = useMoePreferences();
  const reduced = useReducedMotion();
  const motion = resolveMoeCompletionMotion(preferences.motion, reduced);
  const { particles, particleMs, reduced: simple } = motion;
  const style = useAnimatedStyle(() => simple
    ? { opacity: scale.value }
    : { transform: [{ scale: scale.value }] }, [scale, simple]);
  useLayoutEffect(() => {
    const changed = previous.current !== checked;
    previous.current = checked;
    if (!checked && changed && particleFeedback === 'local') registry?.cancelOwner(owner);
    scale.value = 1;
    if (!changed || !checked || !particles || particleFeedback === 'host' || AppState.currentState !== 'active') {
      setBursting(false);
      return;
    }
    setBursting(true);
    const timer = setTimeout(() => setBursting(false), particleMs);
    expiry.current = timer;
    return () => clearTimeout(timer);
  }, [checked, particles, particleMs, particleFeedback, reduced, scale, registry, owner]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') return;
      pressedValue.current = null;
      scale.value = 1;
      clearTimeout(expiry.current);
      setBursting(false);
    });
    return () => { subscription.remove(); cancelAnimation(scale); };
  }, [scale]);
  const release = () => {
    if (pressedValue.current === null) return;
    const completedDuringPress = pressedValue.current !== previous.current;
    pressedValue.current = null;
    // Android can deliver press-out after the check has already taken over.
    if (completedDuringPress || disabled) { scale.value = 1; return; }
    if (!motion.reduced) requestMotionFrames(300);
    scale.value = motion.reduced ? 1 : withSpring(1, motion.spring);
  };
  return (
    <Pressable unstable_pressDelay={0} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={label} disabled={disabled}
      onPressIn={() => {
        if (disabled) return;
        pressedValue.current = checked;
        if (motion.reduced) { scale.value = .68; return; }
        requestMotionFrames(150);
        scale.value = withTiming(motion.pressedScale, { duration: motion.pressMs, easing: cubicRelease });
      }}
      onPressOut={release}
      onPress={(event) => { event?.stopPropagation?.(); release(); if (!disabled) onPress(); }} style={styles.target}>
      {checked && bursting && particles ? <View pointerEvents="none" style={styles.particleOrigin}>
        <MoeCompletionParticles owner={owner} durationMs={particleMs} color={tc.success} secondaryColor={tc.tint} profile={motion.particleProfile} />
      </View> : null}
      <Animated.View style={style}>
        <Animated.View ref={measurementRef} collapsable={false} style={styles.checkFrame}>
          <View pointerEvents="none" style={[styles.outline, { borderColor: checked ? tc.success : tc.secondaryText }]} />
          {checkExit && <Animated.View collapsable={false} pointerEvents="none" accessible={false}
            importantForAccessibility="no-hide-descendants" exiting={checkExit}
            style={[styles.departure, { backgroundColor: tc.success }]}>
            <View style={[styles.tick, { borderColor: tc.onTint }]} />
          </Animated.View>}
          {checked || reset ? <MoeCompletionCheck animate={!reset && !previous.current && AppState.currentState === 'active'}
            releasing={reset?.releasing}
            motion={motion} color={tc.success} foreground={tc.onTint} /> : null}
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

export function MoeSelectionIndicator({ selected, visible, reduced, tc }: {
  selected: boolean; visible: boolean; reduced: boolean; tc: ThemeColors;
}) {
  const mark = useSharedValue(reduced ? Number(selected) : 0);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, mark.value)), transform: reduced ? [] : [{ scale: mark.value }],
  }), [mark, reduced]);
  useEffect(() => {
    if (!reduced && visible) requestMotionFrames(300);
    mark.value = reduced || !visible ? Number(selected)
      : withSpring(Number(selected), MOE_VISUAL.motion.controlSpring);
    return () => cancelAnimation(mark);
  }, [mark, reduced, selected, visible]);
  return (
    <View style={styles.target} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      {visible && (
        <View style={styles.checkFrame}>
          <View style={[styles.outline, { borderColor: selected ? tc.tint : tc.secondaryText, backgroundColor: selected ? tc.tint : 'transparent' }]} />
          <Animated.View style={[styles.selectionMark, style]}>
            <Check size={16} strokeWidth={2.8} color={tc.onTint} />
          </Animated.View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  target: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginLeft: -10, marginRight: 2, overflow: 'visible' },
  particleOrigin: { zIndex: 1, position: 'absolute', left: '50%', top: '50%', overflow: 'visible' },
  checkFrame: { width: 24, height: 24 },
  outline: { ...StyleSheet.absoluteFillObject, borderRadius: 9, borderWidth: 1.8 },
  departure: { ...StyleSheet.absoluteFillObject, borderRadius: 9, opacity: 0, alignItems: 'center', justifyContent: 'center' },
  tick: { width: 13, height: 8, borderBottomWidth: 2.7, borderLeftWidth: 2.7, marginTop: -3, transform: [{ rotate: '-45deg' }] },
  selectionMark: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
