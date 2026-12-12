import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Animated, AppState, Pressable, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';

import type { ThemeColors } from '../hooks/use-theme-colors';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { MoeCompletionParticles, useMoeParticleOrigin, useMoeParticleRegistry } from './MoeCompletionParticles';
import { colorContrast } from './themes';
import { useMoePreferences } from './preferences';
import { cubicRelease, resolveMoeCompletionMotion } from './completion-motion';

export function MoeChecklistItem({ checked, disabled, label, onPress, tc, finalStep, children }: {
  checked: boolean;
  disabled: boolean;
  label: string;
  onPress: () => void;
  tc: ThemeColors;
  finalStep?: boolean;
  children?: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const { motion: preference } = useMoePreferences();
  const motion = resolveMoeCompletionMotion(preference, reduced);
  const { particles } = motion;
  const maximal = particles && (motion.particleProfile === 'maximal' || !!finalStep);
  const particleProfile = maximal ? 'maximal' : 'lively';
  const durationMs = maximal ? 680 : 560;
  const owner = useId();
  const checkColor = tc.success ?? tc.tint;
  const foreground = checkColor && colorContrast(checkColor, '#fff') < 4.5 ? '#000' : '#fff';
  const registry = useMoeParticleRegistry();
  const origin = useMoeParticleOrigin();
  const launched = useRef(false);
  const scale = useRef(new Animated.Value(1)).current;
  const mark = useRef(new Animated.Value(checked ? 1 : 0)).current;
  const strike = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(checked ? 0.55 : 1)).current;
  const previous = useRef(checked);
  const [bursting, setBursting] = useState(false);
  const [sweeping, setSweeping] = useState(false);

  useLayoutEffect(() => {
    if (!checked || !particles) {
      registry?.cancelOwner(owner);
      launched.current = false;
    }
  }, [checked, owner, particles, registry]);

  useLayoutEffect(() => {
    const changed = previous.current !== checked;
    previous.current = checked;
    scale.stopAnimation();
    mark.stopAnimation();
    strike.stopAnimation();
    textOpacity.stopAnimation();

    if (!changed || motion.reduced || AppState.currentState !== 'active') {
      scale.setValue(1);
      mark.setValue(checked ? 1 : 0);
      strike.setValue(0);
      textOpacity.setValue(checked ? 0.55 : 1);
      setBursting(false);
      setSweeping(false);
      return;
    }
    const fallback = checked && particles && !launched.current;
    setBursting(fallback);
    const expiry = fallback ? setTimeout(() => setBursting(false), durationMs) : undefined;
    strike.setValue(checked ? 0 : 1);
    setSweeping(true);
    const animation = Animated.parallel([
      Animated.sequence([
        Animated.timing(scale, { toValue: checked ? (maximal ? 1.25 : 1.12) : .92, duration: 75, easing: cubicRelease, useNativeDriver: true }),
        Animated.spring(scale, { toValue: 1, damping: 13, stiffness: 310, mass: .55, useNativeDriver: true }),
      ]),
      Animated.timing(mark, {
        toValue: checked ? 1 : 0,
        duration: checked ? 190 : 150,
        easing: cubicRelease,
        useNativeDriver: true,
      }),
      Animated.timing(strike, {
        toValue: checked ? 1 : 0,
        duration: checked ? 220 : 170,
        easing: cubicRelease,
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: checked ? 0.55 : 1,
        duration: 180,
        easing: cubicRelease,
        useNativeDriver: true,
      }),
    ]);
    let current = true;
    animation.start((result) => {
      if (current && result?.finished !== false) {
        setSweeping(false);
      }
    });
    return () => { current = false; clearTimeout(expiry); animation.stop(); };
  }, [checked, mark, maximal, durationMs, particles, motion.reduced, scale, strike, textOpacity]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') return;
      scale.stopAnimation(); mark.stopAnimation(); strike.stopAnimation(); textOpacity.stopAnimation();
      scale.setValue(1); mark.setValue(previous.current ? 1 : 0); strike.setValue(0);
      textOpacity.setValue(previous.current ? 0.55 : 1); setBursting(false); setSweeping(false);
    });
    return () => subscription.remove();
  }, [mark, scale, strike, textOpacity]);

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : (event) => {
        event?.stopPropagation?.();
        onPress();
        if (checked || !particles || !registry || AppState.currentState !== 'active') return;
        const center = origin.locate();
        if (!center) return;
        launched.current = true;
        registry.launch({ ...center, variant: 'checklist', profile: particleProfile, color: checkColor, secondaryColor: tc.tint,
          durationMs, owner, operationId: 0 });
      }}
      style={styles.row}
    >
      <View ref={origin.ref} collapsable={false} style={styles.target}>
        {checked && bursting && particles ? <View pointerEvents="none" style={styles.particleOrigin}>
          <MoeCompletionParticles owner={owner} color={checkColor} secondaryColor={tc.tint} variant="checklist" durationMs={durationMs} profile={particleProfile} />
        </View> : null}
        <Animated.View style={[
          styles.box,
          {
            backgroundColor: checked ? checkColor : 'transparent',
            borderColor: checked ? checkColor : tc.secondaryText,
            transform: motion.reduced ? undefined : [{ scale }],
          },
        ]}>
          <Animated.View style={{ opacity: mark, transform: motion.reduced ? undefined : [{ scale: mark }] }}>
            <Check size={13.5} color={foreground} strokeWidth={2.8} />
          </Animated.View>
        </Animated.View>
      </View>
      <View style={styles.labelWrap}>
        <Animated.Text numberOfLines={children ? undefined : 2} style={[
          styles.label,
          {
            color: tc.text,
            opacity: textOpacity,
            textDecorationColor: tc.secondaryText,
            textDecorationLine: checked ? 'line-through' : 'none',
          },
        ]}>
          {children ?? label}
        </Animated.Text>
        {sweeping ? <Animated.View pointerEvents="none" style={[
          styles.strike,
          { backgroundColor: tc.tint, transform: [{ scaleX: strike }] },
        ]} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 42, flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  target: { width: 42, minHeight: 42, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  box: { width: 20, height: 20, borderRadius: 7, borderWidth: 1.65, alignItems: 'center', justifyContent: 'center' },
  particleOrigin: { position: 'absolute', left: 21, top: 21, overflow: 'visible' },
  labelWrap: { flex: 1, minWidth: 0, justifyContent: 'center', marginRight: 4 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  strike: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: 1.5, borderRadius: 1,
    transformOrigin: 'left center',
  },
});
