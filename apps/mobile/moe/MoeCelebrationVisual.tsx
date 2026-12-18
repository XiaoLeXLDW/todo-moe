import React, { useCallback, useLayoutEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Check } from 'lucide-react-native';
import type { ThemeColors } from '../hooks/use-theme-colors';
import type { resolveMoeCompletionMotion } from './completion-motion';
import { colorContrast, mixColor } from './themes';
import { requestMotionFrames } from './frame-rate';
import { MoeCompletionParticles, useMoeParticleRegistry } from './MoeCompletionParticles';

type Motion = ReturnType<typeof resolveMoeCompletionMotion>;

/** Launch at event time. A React batch can replace several badges before
 * the portal commits. All of those events still reach the native canvas. */
export function useListBurst(motion: Motion, tc: ThemeColors, owner: string) {
  const registry = useMoeParticleRegistry();
  const { particles, celebrationMs, particleProfile } = motion;
  const { success, tint } = tc;
  return useCallback((operationId: number) => {
    if (particles) registry?.launch({ variant: 'list', x: .5, y: .5, durationMs: celebrationMs,
      profile: particleProfile, color: success, secondaryColor: tint, operationId, owner });
  }, [registry, particles, celebrationMs, particleProfile, success, tint, owner]);
}

/** Keyed by the operation in both the preview and the real reward. */
export function MoeCelebrationVisual({ motion, tc, label, title, seed, operationId }: {
  seed: number; operationId?: number; motion: Motion; tc: ThemeColors; label: string; title: string;
}) {
  const registry = useMoeParticleRegistry();
  const { reduced, celebrationMs, particles, particleProfile } = motion;
  const maximal = particles && particleProfile === 'maximal';
  const progress = useSharedValue(reduced ? 1 : 0);
  // Let the confetti drift on after the compact confirmation has faded.
  const duration = Math.min(celebrationMs, 1250);
  useLayoutEffect(() => {
    if (reduced) return;
    if (!particles || !registry) requestMotionFrames(duration);
    progress.value = withTiming(1, { duration, easing: Easing.linear });
    return () => cancelAnimation(progress);
  }, [duration, particles, progress, reduced, registry]);
  const emblem = useAnimatedStyle(() => {
    const t = progress.value;
    return { transform: [
      { scale: interpolate(t, [0, .14, .24, .36, 1], [.68, maximal ? 1.12 : 1.06, .98, 1, 1]) },
      { rotate: `${interpolate(t, [0, .15, .32, 1], [-10, 4, 0, 0])}deg` },
    ] };
  }, [maximal, progress]);
  const card = useAnimatedStyle(() => {
    if (reduced) return { opacity: 1 };
    const t = progress.value;
    return {
      opacity: interpolate(t, [0, .09, .73, 1], [0, 1, 1, 0]),
      transform: [{ translateY: interpolate(t, [0, .18, .32, .72, 1], [12, -2, 0, 0, -14]) }],
    };
  }, [progress, reduced]);
  const checkColor = colorContrast(tc.success, '#FFFFFF') >= colorContrast(tc.success, '#000000') ? '#FFFFFF' : '#000000';
  const size = maximal ? 62 : 56;
  const edge = mixColor(tc.cardBg, tc.success, .32);
  return <View pointerEvents="none" style={styles.host}>
    {particles && !registry ? <MoeCompletionParticles seed={seed} operationId={operationId}
      color={tc.success} secondaryColor={tc.tint} durationMs={celebrationMs} variant="list" profile={particleProfile} /> : null}
    <Animated.View key={reduced ? 'static' : 'animated'} accessibilityLiveRegion="polite"
      style={[styles.card, { backgroundColor: mixColor(tc.cardBg, tc.success, .045) + 'F7', borderColor: edge }, card]}>
      {!reduced && <Animated.View testID="moe-celebration-emblem" pointerEvents="none" accessible={false}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={[styles.emblem, { width: size, height: size, backgroundColor: mixColor(tc.cardBg, tc.success, .16), borderColor: edge }, emblem]}>
        <View style={[styles.medallion, { backgroundColor: tc.success }]}>
          <View style={styles.glint} />
          <Check size={maximal ? 30 : 27} strokeWidth={3} color={checkColor} />
        </View>
      </Animated.View>}
      <View style={styles.copy}>
        <Text style={[styles.label, { color: tc.text }]}>{reduced ? label : label.replace(/^✓\s*/, '')}</Text>
        <Text style={{ color: tc.secondaryText, marginTop: 3 }} numberOfLines={2}>{title}</Text>
      </View>
    </Animated.View>
  </View>;
}
const styles = StyleSheet.create({
  host: { alignItems: 'center', maxWidth: 320, width: '100%', overflow: 'visible' },
  card: { flexDirection: 'row', alignItems: 'center', borderRadius: 28, borderWidth: 1, padding: 11, gap: 12,
    maxWidth: '100%', elevation: 5, shadowColor: '#141727', shadowOpacity: .15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  emblem: { padding: 6, borderRadius: 40, borderWidth: 1 },
  medallion: { flex: 1, borderRadius: 32, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  glint: { position: 'absolute', top: 1, width: '86%', height: '50%', borderRadius: 24, backgroundColor: '#FFFFFF29' },
  copy: { flexShrink: 1, paddingRight: 10 },
  label: { fontSize: 17, fontWeight: '800' },
});
