import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import type { ThemeColors } from '../hooks/use-theme-colors';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { MoeCompletionParticles, useMoeParticleOrigin, useMoeParticleRegistry } from './MoeCompletionParticles';
import { MoeCheckStroke } from './MoeCompletionCheck';
import { colorContrast } from './themes';
import { useMoePreferences } from './preferences';
import { cubicRelease, resolveMoeCompletionMotion } from './completion-motion';
import { requestMotionFrames } from './frame-rate';
import { moeHaptic } from './haptics';
import { MOE_VISUAL } from './visual-system';

export function MoeChecklistItem({ checked, disabled, label, onPress, tc, finalStep, children }: {
  checked: boolean;
  disabled: boolean;
  label: string;
  onPress: () => void | Promise<void>;
  tc: ThemeColors;
  finalStep?: boolean;
  children?: React.ReactNode;
}) {
  const systemReduced = useReducedMotion();
  const { motion: preference } = useMoePreferences();
  const { particles, particleProfile, reduced } = resolveMoeCompletionMotion(preference, systemReduced);
  const maximal = particles && (particleProfile === 'maximal' || !!finalStep);
  const profile = maximal ? 'maximal' : 'lively';
  const durationMs = maximal ? 680 : 560;
  const owner = useId();
  const checkColor = tc.success ?? tc.tint;
  const foreground = checkColor && colorContrast(checkColor, '#fff') < 4.5 ? '#000' : '#fff';
  const registry = useMoeParticleRegistry();
  const origin = useMoeParticleOrigin();
  const scale = useSharedValue(1);
  const highlight = useSharedValue(0);
  const mark = useSharedValue(Number(checked));
  const strike = useSharedValue(Number(checked));
  const pressed = useRef(false);
  const last = useRef(checked);
  const sequence = useRef(0);
  const awaitingReceipt = useRef(false);
  const [optimistic, setOptimistic] = useState<boolean>();
  const active = optimistic ?? checked;
  const [bursting, setBursting] = useState(false);

  const snap = useCallback(() => {
    pressed.current = false;
    scale.value = 1;
    highlight.value = 0;
    mark.value = Number(last.current);
    strike.value = Number(last.current);
    setBursting(false);
  }, [highlight, mark, scale, strike]);

  const animate = useCallback((next: boolean) => {
    last.current = next;
    pressed.current = false;
    if (!next || !particles) registry?.cancelOwner(owner);
    if (reduced || AppState.currentState !== 'active') {
      snap();
      return;
    }
    requestMotionFrames(next && particles ? durationMs : 330);
    highlight.value = withTiming(0, { duration: 90, easing: cubicRelease });
    scale.value = withSequence(
      withTiming(next ? (maximal ? 1.2 : 1.12) : .92, { duration: 70, easing: cubicRelease }),
      withSpring(1, MOE_VISUAL.motion.controlSpring),
    );
    mark.value = withTiming(Number(next), { duration: next ? 175 : 125, easing: Easing.linear });
    strike.value = withTiming(Number(next), { duration: next ? 210 : 155, easing: cubicRelease });
    setBursting(next && particles);
  }, [durationMs, highlight, mark, maximal, owner, particles, reduced, registry, scale, snap, strike]);

  useLayoutEffect(() => {
    // Store echoes must neither relaunch a burst nor disturb a newer tap.
    if (!awaitingReceipt.current && optimistic === checked) setOptimistic(undefined);
    if (last.current !== active) animate(active);
    if (reduced || (disabled && pressed.current)) snap();
    if (!particles) registry?.cancelOwner(owner);
  }, [active, animate, checked, disabled, optimistic, owner, particles, reduced, registry, snap]);
  useEffect(() => {
    if (!bursting) return;
    const timer = setTimeout(() => setBursting(false), durationMs);
    return () => clearTimeout(timer);
  }, [bursting, durationMs]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') snap(); });
    return () => subscription.remove();
  }, [snap]);

  const rowStyle = useAnimatedStyle(() => ({ opacity: highlight.value }));
  const boxStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const markStyle = useAnimatedStyle(() => {
    const fill = cubicRelease(mark.value);
    return { opacity: fill, transform: [{ scale: .65 + .35 * fill }] };
  });
  const textStyle = useAnimatedStyle(() => ({
    opacity: 1 - .45 * mark.value,
    textDecorationLine: strike.value >= .97 ? 'line-through' : 'none',
  }));
  const strikeStyle = useAnimatedStyle(() => ({
    opacity: strike.value >= .97 ? 0 : 1,
    transform: [{ scaleX: strike.value }],
  }));

  return (
    <Pressable
      unstable_pressDelay={0}
      accessibilityLabel={label}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: active, disabled }}
      disabled={disabled}
      onPressIn={() => {
        if (disabled) return;
        pressed.current = true;
        if (reduced) { highlight.value = .09; return; }
        requestMotionFrames(310);
        const config = { duration: 45, easing: cubicRelease };
        scale.value = withTiming(.86, config);
        highlight.value = withTiming(.09, config);
        if (!last.current && particles && registry) origin.prepare();
      }}
      onPressOut={() => {
        if (!pressed.current) return;
        pressed.current = false;
        highlight.value = reduced ? 0 : withTiming(0, { duration: 95, easing: cubicRelease });
        scale.value = reduced ? 1 : withSpring(1, MOE_VISUAL.motion.controlSpring);
      }}
      onPress={disabled ? undefined : event => {
        event?.stopPropagation?.();
        const id = ++sequence.current;
        const next = !last.current;
        animate(next);
        setOptimistic(next);
        moeHaptic(next ? 'checklistStepConfirmed' : 'checklistStepReopened');
        if (next && particles && registry && AppState.currentState === 'active') {
          setBursting(false);
          origin.consume(center => {
            if (id !== sequence.current || !last.current || AppState.currentState !== 'active') return;
            if (!center) { setBursting(true); return; }
            registry.launch({ ...center, variant: 'checklist', profile, color: checkColor, secondaryColor: tc.tint,
              durationMs, owner, operationId: 0 });
          });
        }
        // Draft edits are synchronous. List writes return a receipt, including
        // failure when the parent value never changed in the first place.
        const receipt = onPress();
        awaitingReceipt.current = !!receipt;
        if (receipt) {
          const settle = () => {
            if (sequence.current !== id) return;
            awaitingReceipt.current = false;
            setOptimistic(undefined);
          };
          void receipt.then(settle, settle);
        }
      }}
      style={styles.row}
    >
      <Animated.View pointerEvents="none" style={[styles.highlight, { backgroundColor: tc.tint }, rowStyle]} />
      <View ref={origin.ref} collapsable={false} style={styles.target}>
        {active && bursting && particles ? <View pointerEvents="none" style={styles.particleOrigin}>
          <MoeCompletionParticles owner={owner} color={checkColor} secondaryColor={tc.tint} variant="checklist" durationMs={durationMs} profile={profile} />
        </View> : null}
        <Animated.View style={[styles.box, { borderColor: active ? checkColor : tc.secondaryText }, !reduced && boxStyle]}>
          <Animated.View style={[styles.fill, { backgroundColor: checkColor }, reduced ? { opacity: Number(active) } : markStyle]}>
            <MoeCheckStroke progress={mark} size={19} foreground={foreground} strokeWidth={2.8} maximal={maximal} reduced={reduced} />
          </Animated.View>
        </Animated.View>
      </View>
      <View style={styles.labelWrap}>
        <Animated.Text numberOfLines={children ? undefined : 2} style={[
          styles.label,
          { color: tc.text, textDecorationColor: tc.secondaryText },
          reduced ? { opacity: active ? .55 : 1, textDecorationLine: active ? 'line-through' : 'none' } : textStyle,
        ]}>
          {children ?? label}
        </Animated.Text>
        {!reduced && <Animated.View pointerEvents="none" style={[styles.strike, { backgroundColor: tc.tint }, strikeStyle]} />}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 42, flexDirection: 'row', alignItems: 'center', minWidth: 0 },
  highlight: { ...StyleSheet.absoluteFillObject, borderRadius: 10 },
  target: { width: 42, minHeight: 42, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  box: { width: 20, height: 20, borderRadius: 7, borderWidth: 1.65, alignItems: 'center', justifyContent: 'center' },
  fill: { width: 19, height: 19, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  particleOrigin: { position: 'absolute', left: 21, top: 21, overflow: 'visible' },
  labelWrap: { flex: 1, minWidth: 0, marginRight: 4, justifyContent: 'center' },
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
