import React, { createContext, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { AppState, Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { NavigationContext } from '@react-navigation/core';
import { requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core';
import Animated, {
  cancelAnimation, Easing, measure, runOnJS, runOnUI, useAnimatedProps, useAnimatedRef, useAnimatedStyle, useSharedValue, withTiming,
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
export function useMoeParticleRegistry() { return useContext(Context)?.registry; }

function centerInWindow(root: AnimatedRef<View>, point: AnimatedRef<View>) {
  'worklet';
  const h = measure(root);
  const p = measure(point);
  return h && p && p.width > 0 && p.height > 0
    ? { x: p.pageX - h.pageX + p.width / 2, y: p.pageY - h.pageY + p.height / 2 } : null;
}

function measureOrigin(host: ParticleWindow, anchor: AnimatedRef<View>) {
  try {
    return runOnUISync(centerInWindow, host.hostRef, anchor);
  } catch { return null; }
}

type Origin = ReturnType<typeof centerInWindow>;
type PendingOrigin = { center?: Origin; receive?: (center: Origin) => void };

/** A step may disappear after release. Queue its measurement at touch-down,
 * without synchronously waiting for the UI thread on either touch event. */
export function useMoeParticleOrigin() {
  const host = useContext(Context);
  const ref = useAnimatedRef<View>();
  const pending = useRef<PendingOrigin | null>(null);
  const prepare = () => {
    if (!host) return;
    const request: PendingOrigin = {};
    pending.current = request;
    const epoch = host.registry.epoch;
    const resolve = (center: Origin) => {
      if (epoch !== host.registry.epoch) return;
      request.center = center;
      request.receive?.(center);
    };
    try {
      runOnUI((root: AnimatedRef<View>, point: AnimatedRef<View>) => {
        'worklet';
        runOnJS(resolve)(centerInWindow(root, point));
      })(host.hostRef, ref);
    } catch { resolve(null); }
  };
  const consume = (receive: (center: Origin) => void) => {
    if (!pending.current) prepare(); // Accessibility activation without press-in.
    const request = pending.current;
    pending.current = null;
    if (!request) receive(null);
    else if (request.center !== undefined) receive(request.center);
    else request.receive = receive;
  };
  return { ref, prepare, consume };
}

/** One always-mounted canvas serves concurrent checks, checklist steps and
 * list rewards in this window. Only start/stop events update its props. */
export function MoeParticleWindow({ children, hostRef, layoutGate, active, scopeKey }: {
  children: React.ReactNode; hostRef: AnimatedRef<View>; layoutGate: SharedValue<FeedbackLayoutGate>;
  active: boolean; scopeKey: string;
}) {
  const requests = useSharedValue<BurstUniforms[]>([]);
  const navigation = useContext(NavigationContext);
  const host = useMemo(() => ({
    hostRef, layoutGate, requests, registry: createBurstRegistry(next => { requests.value = next; }),
  }), [hostRef, requests, layoutGate]);
  useLayoutEffect(() => {
    const clear = host.registry.clear;
    const change = AppState.addEventListener('change', state => { if (state !== 'active') clear(); });
    // A retained root route may freeze before it re-renders with a new
    // pathname. A navigation blur is distinct from Android window focus.
    const leave = navigation?.addListener('blur', clear);
    return () => { change.remove(); leave?.(); clear(); };
  }, [host, navigation]);
  const previousScope = useRef(scopeKey);
  useLayoutEffect(() => {
    if (!active || previousScope.current !== scopeKey) host.registry.clear();
    previousScope.current = scopeKey;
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
  owner?: string;
  originX?: number;
  originY?: number;
}

export const MoeCompletionParticles = React.memo(function MoeCompletionParticles({
  color, secondaryColor = color, variant = 'task', profile = 'lively', durationMs = profile === 'maximal' ? 1250 : 680,
  reduced = false, seed = 1, operationId = 0, owner, originX, originY,
}: MoeCompletionParticlesProps) {
  const host = useContext(Context);
  if (reduced) return null;
  if (!host) return <FallbackBurst key={seed} {...{ variant, profile, seed, durationMs, color, secondaryColor }} />;
  return <NativeBurst key={seed} host={host}
    request={{ color, secondaryColor, variant, profile, durationMs, operationId, owner }} x={originX} y={originY} />;
});

type Launch = Parameters<ParticleWindow['registry']['launch']>[0];

/** One measurement lifecycle per event, including retries. A prop refresh
 * (e.g. theming) must never relaunch the same token or cancel a live one. */
function NativeBurst({ host, request, x, y }: {
  host: ParticleWindow; request: Omit<Launch, 'x' | 'y'>; x?: number; y?: number;
}) {
  const anchor = useAnimatedRef<View>();
  const start = useRef<() => void>(() => {});
  const initial = useRef({ request, x, y }).current;
  useLayoutEffect(() => {
    const { request, x, y } = initial;
    const epoch = host.registry.epoch;
    let disposed = false;
    let launched = false;
    let frame: number | undefined;
    let attempts = 0;
    const valid = () => !disposed && !launched && host.registry.epoch === epoch && AppState.currentState === 'active';
    const fire = (x: number, y: number) => {
      if (!valid() || !Number.isFinite(x) || !Number.isFinite(y)) return;
      launched = true;
      host.registry.launch({ ...request, x, y });
    };
    if (x !== undefined && y !== undefined) { fire(x, y); return; }
    const locate = () => {
      if (!valid() || frame !== undefined || attempts >= 5) return;
      attempts++;
      const center = measureOrigin(host, anchor);
      if (center) fire(center.x, center.y);
      if (!valid()) return;
      if (attempts < 5) {
        frame = requestAnimationFrame(() => { frame = undefined; locate(); });
        return;
      }
      // Last resort for a mounted RN view without a Reanimated shadow node.
      host.hostRef.current?.measureInWindow((left, top, width, height) => {
        if (!valid() || !width || !height) return;
        anchor.current?.measureInWindow((ax, ay, w, h) => {
          if (w && h) fire(ax - left + w / 2, ay - top + h / 2);
        });
      });
    };
    start.current = locate;
    // Fabric may coalesce layout events for a same-size replacement. Start
    // next frame even if no onLayout arrives. Both paths share the guard.
    const watchdog = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(locate) : undefined;
    return () => {
      disposed = true;
      if (watchdog !== undefined) cancelAnimationFrame(watchdog);
      if (frame !== undefined) cancelAnimationFrame(frame);
    };
  }, [anchor, host, initial]);
  if (x !== undefined && y !== undefined) return null;
  return <Animated.View collapsable={false} ref={anchor} onLayout={() => start.current()} pointerEvents="none" style={styles.anchor} />;
}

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
