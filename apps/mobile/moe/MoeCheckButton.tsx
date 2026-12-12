import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming, type AnimatedRef } from 'react-native-reanimated';
import { Check } from 'lucide-react-native';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import type { ThemeColors } from '../hooks/use-theme-colors';
import { useMoePreferences } from './preferences';
import { cubicRelease, resolveMoeCompletionMotion } from './completion-motion';
import { MoeCompletionCheck } from './MoeCompletionCheck';
import { MoeCompletionParticles, useMoeParticleRegistry } from './MoeCompletionParticles';

export function MoeCheckButton({ checked, disabled, label, onPress, tc, measurementRef, particleFeedback = 'local' }: {
  checked: boolean; disabled: boolean; label: string; onPress: () => void; tc: ThemeColors;
  measurementRef?: AnimatedRef<View>;
  particleFeedback?: 'local' | 'host';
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
  const { particles, particleMs } = motion;
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }), [scale]);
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
    const completedDuringPress = pressedValue.current !== null && pressedValue.current !== previous.current;
    pressedValue.current = null;
    // Android can deliver press-out after the check has already taken over.
    if (completedDuringPress || disabled) return;
    scale.value = motion.reduced ? 1 : withSpring(1, motion.spring);
  };
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={label} disabled={disabled}
      onPressIn={() => {
        if (disabled || motion.reduced) return;
        pressedValue.current = checked;
        scale.value = withTiming(motion.pressedScale, { duration: motion.pressMs, easing: cubicRelease });
      }}
      onPressOut={release}
      onPress={(event) => { event?.stopPropagation?.(); if (!disabled) onPress(); }} style={styles.target}>
      {checked && bursting && particles ? <View pointerEvents="none" style={styles.particleOrigin}>
        <MoeCompletionParticles owner={owner} durationMs={particleMs} color={tc.success} secondaryColor={tc.tint} profile={motion.particleProfile} />
      </View> : null}
      <Animated.View style={style}>
        <Animated.View ref={measurementRef} collapsable={false} style={styles.checkFrame}>
          <View pointerEvents="none" style={[styles.outline, { borderColor: checked ? tc.success : tc.secondaryText }]} />
          {checked ? <MoeCompletionCheck animate={!previous.current && AppState.currentState === 'active'}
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
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, mark.value)), transform: [{ scale: mark.value }] }), [mark]);
  useEffect(() => {
    mark.value = reduced || !visible ? Number(selected)
      : withSpring(Number(selected), { damping: 17, stiffness: 310, mass: .62 });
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
  selectionMark: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
