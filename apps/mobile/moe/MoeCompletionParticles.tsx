import React, { createContext, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { AppState, Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core';
import Animated, {
  cancelAnimation, Easing, measure, useAnimatedProps, useAnimatedRef, useAnimatedStyle, useSharedValue, withTiming,
  type AnimatedRef, type SharedValue,
} from 'react-native-reanimated';
import { runOnUISync } from 'react-native-worklets';
import {
  createBurstRegistry, createCompletionParticles, particlePose, visibleBursts,
  type BurstUniforms, type CompletionParticleProfile, type CompletionParticleVariant,
} from './completion-particles';
import type { FeedbackLayoutGate } from './MoeCompletionFeedbackState';

type NativeProps = ViewProps & { bursts?: number[] };
let NativeSurface: React.ComponentType<NativeProps> | null = null;
try {
  if (Platform.OS === 'android' && requireOptionalNativeModule('MoeParticleBurst')) {
    NativeSurface = requireNativeViewManager<NativeProps>('MoeParticleBurst');
  }
} catch { /* Expo Go uses the small worklet fallback. */ }
const Surface = NativeSurface ? Animated.createAnimatedComponent(NativeSurface) : null;
type ParticleWindow = {
  registry: ReturnType<typeof createBurstRegistry>; hostRef: AnimatedRef<View>;
  requests: SharedValue<BurstUniforms[]>; layoutGate: SharedValue<FeedbackLayoutGate>;
};
const Context = createContext<ParticleWindow | null>(null);

/** One always-mounted canvas serves concurrent checks, checklist steps and
 * list rewards in this window. Only start/stop events update its props. */
export function MoeParticleWindow({ children, hostRef, layoutGate, active, scopeKey }: {
  children: React.ReactNode; hostRef: AnimatedRef<View>; layoutGate: SharedValue<FeedbackLayoutGate>;
  active: boolean; scopeKey: string;
}) {
  const requests = useSharedValue<BurstUniforms[]>([]);
  const host = useMemo(() => ({
    hostRef, layoutGate, requests, registry: createBurstRegistry(next => { requests.value = next; }),
  }), [hostRef, requests, layoutGate]);
  useLayoutEffect(() => {
    const clear = host.registry.clear;
    const change = AppState.addEventListener('change', state => { if (state !== 'active') clear(); });
    const blur = AppState.addEventListener('blur', clear);
    return () => { change.remove(); blur.remove(); clear(); };
  }, [host, active, scopeKey]);
  return <Context.Provider value={Surface ? host : null}>{children}</Context.Provider>;
}

/** Keep the native surface inside the existing RN pointerEvents="none" host.
 * An Expo LinearLayout alone does not own React Native's touch targeting. */
export function MoeParticleCanvas({ active }: { active: boolean }) {
  const host = useContext(Context);
  const requests = host?.requests;
  const gate = host?.layoutGate;
  const animatedProps = useAnimatedProps(() => ({
    bursts: active && requests && gate ? visibleBursts(requests.value, gate.value.canceledOperationIds) : [],
  }), [active, requests, gate]);
  if (!Surface) return null;
  return <Surface pointerEvents="none" accessible={false} accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFillObject} animatedProps={animatedProps} />;
}

export interface MoeCompletionParticlesProps {
  durationMs?: number;
  color: string;
  secondaryColor?: string;
  variant?: CompletionParticleVariant;
  profile?: CompletionParticleProfile;
  reduced?: boolean;
  seed?: number;
  operationId?: number;
  originX?: number;
  originY?: number;
}

export const MoeCompletionParticles = React.memo(function MoeCompletionParticles({
  color, secondaryColor = color, variant = 'task', profile = 'lively', durationMs = profile === 'maximal' ? 1250 : 680,
  reduced = false, seed = 1, operationId = 0, originX, originY,
}: MoeCompletionParticlesProps) {
  const host = useContext(Context);
  const anchor = useAnimatedRef<View>();
  const release = useRef<(() => void) | undefined>(undefined);
  const measured = originX !== undefined && originY !== undefined;
  useLayoutEffect(() => {
    if (!host || reduced || !measured) return;
    return host.registry.launch({ x: originX, y: originY, color, secondaryColor, variant, profile, durationMs, operationId });
  }, [host, reduced, measured, originX, originY, color, secondaryColor, variant, profile, durationMs, operationId, seed]);
  useLayoutEffect(() => () => { release.current?.(); release.current = undefined; }, [host, reduced, seed]);
  if (reduced) return null;
  if (!host) return <FallbackBurst key={seed} {...{ variant, profile, seed, durationMs, color, secondaryColor }} />;
  if (measured) return null;

  // Local checklist and celebration anchors are outside the feedback store.
  // Measure once in the same window, never on an animation frame.
  const onLayout = () => {
    if (release.current || AppState.currentState !== 'active') return;
    try {
      const center = runOnUISync((root, point) => {
        'worklet';
        const h = measure(root);
        const p = measure(point);
        return h && p ? { x: p.pageX - h.pageX + p.width / 2, y: p.pageY - h.pageY + p.height / 2 } : null;
      }, host.hostRef, anchor);
      if (center) release.current = host.registry.launch({ ...center, color, secondaryColor, variant, profile, durationMs, operationId });
    } catch { /* Unmounted or offscreen before the anchor could be measured. */ }
  };
  return <Animated.View key={seed} collapsable={false} ref={anchor} onLayout={onLayout} pointerEvents="none" style={styles.anchor} />;
});

function FallbackBurst({ color, secondaryColor, variant, profile, seed, durationMs }: Required<Pick<MoeCompletionParticlesProps,
  'color' | 'secondaryColor' | 'variant' | 'profile' | 'seed' | 'durationMs'>>) {
  const progress = useSharedValue(0);
  useLayoutEffect(() => {
    progress.value = withTiming(1, { duration: durationMs, easing: Easing.linear });
    return () => cancelAnimation(progress);
  }, [durationMs, progress]);
  const particles = useMemo(() => createCompletionParticles(variant, seed, profile), [variant, seed, profile]);
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={styles.origin}>
    {particles.map(fragment => <FallbackFragment key={fragment.id} fragment={fragment} progress={progress}
      color={[color, secondaryColor, '#FFBF50'][fragment.id % 3]} />)}
  </View>;
}

function FallbackFragment({ fragment, color, progress }: {
  fragment: ReturnType<typeof createCompletionParticles>[number]; color: string; progress: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const pose = particlePose(fragment, progress.value);
    return { opacity: pose.opacity, transform: [
      { translateX: pose.x }, { translateY: pose.y }, { rotate: `${pose.rotate}rad` }, { scaleX: pose.squash },
    ] };
  }, [fragment, progress]);
  return <Animated.View style={[{ position: 'absolute', width: fragment.size, height: fragment.size * .8,
    backgroundColor: color, borderRadius: 1 }, style]} />;
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', width: 2, height: 2, left: -1, top: -1 },
  origin: { position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, overflow: 'visible' },
});
