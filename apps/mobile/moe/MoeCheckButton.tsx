import React, { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Pressable, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import type { ThemeColors } from '../hooks/use-theme-colors';
import { useMoePreferences } from './preferences';
import { cubicRelease, resolveMoeCompletionMotion } from './completion-motion';
import Reanimated, { type AnimatedRef } from 'react-native-reanimated';
import { MoeCompletionCheck } from './MoeCompletionCheck';
import { MoeCompletionParticles } from './MoeCompletionParticles';

export function MoeCheckButton({ checked, disabled, label, onPress, tc, measurementRef, particleFeedback = 'local' }: {
  checked: boolean; disabled: boolean; label: string; onPress: () => void; tc: ThemeColors;
  measurementRef?: AnimatedRef<View>;
  particleFeedback?: 'local' | 'host';
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const mark = useRef(new Animated.Value(checked ? 1 : 0)).current;
  const emphasis = useRef(new Animated.Value(1)).current;
  const fragments = useRef(new Animated.Value(1)).current;
  const [bursting, setBursting] = useState(false);
  const previous = useRef(checked);
  const pressedValue = useRef<boolean | null>(null);
  const preferences = useMoePreferences();
  const reduced = useReducedMotion();
  useEffect(() => {
    const motion = resolveMoeCompletionMotion(preferences.motion, reduced);
    scale.stopAnimation();
    mark.stopAnimation();
    emphasis.stopAnimation();
    emphasis.setValue(1);
    fragments.stopAnimation(); fragments.setValue(1); setBursting(false);
    const changed = previous.current !== checked;
    previous.current = checked;
    if (!checked || !changed || motion.reduced || AppState.currentState !== 'active') {
      scale.setValue(1);
      mark.setValue(checked ? 1 : 0);
      return;
    }
    scale.setValue(1);
    if (checked) emphasis.setValue(0);
    if (checked && motion.particles && particleFeedback === 'local') { fragments.setValue(0); setBursting(true); }
    let current = true;
    const animation = Animated.parallel([
      Animated.timing(fragments, { toValue: 1, duration: motion.particleMs, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(mark, { toValue: checked ? 1 : 0, duration: motion.checkMs, easing: cubicRelease, useNativeDriver: false }),
      Animated.timing(emphasis, { toValue: 1, duration: motion.checkMs, easing: Easing.linear, useNativeDriver: true }),
    ]);
    animation.start(result => { if (current && result?.finished) setBursting(false); });
    return () => { current = false; animation.stop(); };
  }, [checked, preferences.motion, reduced, scale, mark, emphasis, fragments, particleFeedback]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') return;
      scale.stopAnimation(); mark.stopAnimation();
      emphasis.stopAnimation(); emphasis.setValue(1);
      fragments.stopAnimation(); fragments.setValue(1); setBursting(false);
      scale.setValue(1); mark.setValue(previous.current ? 1 : 0);
    });
    return () => { subscription.remove(); scale.stopAnimation(); mark.stopAnimation(); emphasis.stopAnimation(); fragments.stopAnimation(); };
  }, [scale, mark, emphasis, fragments]);
  const motion = resolveMoeCompletionMotion(preferences.motion, reduced);
  const release = () => {
    const completedDuringPress = pressedValue.current !== null && pressedValue.current !== previous.current;
    pressedValue.current = null;
    // Pressability may deliver onPressOut after React has started the completion
    // group. Releasing the original press must not interrupt that confirmation.
    if (completedDuringPress) return;
    scale.stopAnimation();
    if (motion.reduced) scale.setValue(1);
    else Animated.spring(scale, { toValue: 1, ...motion.spring, useNativeDriver: true }).start();
  };
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={label} disabled={disabled}
      onPressIn={() => {
        pressedValue.current = checked;
        if (disabled || motion.reduced) return;
        scale.stopAnimation();
        Animated.timing(scale, { toValue: motion.pressedScale, duration: motion.pressMs, useNativeDriver: true }).start();
      }}
      onPressOut={release}
      onPress={(event) => { event.stopPropagation(); if (!disabled) onPress(); }} style={styles.target}>
      {checked && bursting && motion.particles ? <View pointerEvents="none" style={styles.particleOrigin}>
        <MoeCompletionParticles progress={fragments} color={tc.success} secondaryColor={tc.tint} profile={motion.particleProfile} />
      </View> : null}
      <Animated.View style={{ transform: [{ scale }] }}>
        <Reanimated.View ref={measurementRef} collapsable={false} style={styles.checkFrame}>
          <View pointerEvents="none" style={[styles.outline, { borderColor: checked ? tc.success : tc.secondaryText }]} />
          {/* Checked state owns visibility. An interrupted SVG/opacity animation
              must never leave the old glyph visible after Undo or reset. */}
          {checked ? <MoeCompletionCheck reveal={mark} emphasis={emphasis} motion={motion} color={tc.success} foreground={tc.onTint} /> : null}
        </Reanimated.View>
      </Animated.View>
    </Pressable>
  );
}

export function MoeSelectionIndicator({ selected, visible, reduced, tc }: {
  selected: boolean; visible: boolean; reduced: boolean; tc: ThemeColors;
}) {
  const mark = useRef(new Animated.Value(reduced ? Number(selected) : 0)).current;
  useEffect(() => {
    if (reduced || !visible) {
      mark.setValue(Number(selected));
      return;
    }
    const spring = Animated.spring(mark, { toValue: Number(selected), damping: 17, stiffness: 310, mass: 0.62, useNativeDriver: true });
    spring.start();
    return () => spring.stop();
  }, [mark, reduced, selected, visible]);
  return (
    <View style={styles.target} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
      {visible && (
        <View style={styles.checkFrame}>
          <View style={[styles.outline, { borderColor: selected ? tc.tint : tc.secondaryText, backgroundColor: selected ? tc.tint : 'transparent' }]} />
          <Animated.View style={[styles.selectionMark, { opacity: mark, transform: [{ scale: mark }] }]}>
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
