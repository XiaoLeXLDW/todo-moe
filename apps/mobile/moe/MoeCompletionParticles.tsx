import React, { useMemo } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { colorContrast, mixColor } from './themes';
import { createCompletionParticles, type CompletionParticleProfile, type CompletionParticleVariant } from './completion-particles';

export interface MoeCompletionParticlesProps {
  progress: Animated.Value;
  durationMs?: number;
  color: string;
  secondaryColor?: string;
  variant?: CompletionParticleVariant;
  profile?: CompletionParticleProfile;
  reduced?: boolean;
  seed?: number;
}

/** Place the zero-size origin at the check's centre in an unclipped overlay. */
export const MoeCompletionParticles = React.memo(function MoeCompletionParticles({
  progress, color, secondaryColor = color, variant = 'task', profile = 'lively', durationMs = profile === 'maximal' ? 1250 : 680, reduced = false, seed = 1,
}: MoeCompletionParticlesProps) {
  const particles = useMemo(() => reduced ? [] : createCompletionParticles(variant, seed, profile), [variant, seed, profile, reduced]);
  const animatedParticles = useMemo(() => particles.map(particle => {
    const interpolate = (outputRange: number[]) => progress.interpolate({ inputRange: particle.frames, outputRange, extrapolate: 'clamp' });
    return {
      particle,
      opacity: interpolate(particle.opacity),
      x: interpolate(particle.x),
      y: interpolate(particle.y),
      scale: interpolate(particle.scale),
      squash: interpolate(particle.squash),
      rotate: progress.interpolate({ inputRange: particle.frames, outputRange: particle.rotation, extrapolate: 'clamp' }),
    };
  }), [particles, progress]);
  if (reduced) return null;
  // Light themes use much darker success/accent tokens for text contrast.
  // Blend the actual theme channels into brighter chromatic shard faces.
  const brightSuccess = colorContrast(color, '#000000') > 7;
  const primary = mixColor(color, '#32EF92', brightSuccess ? 0.34 : 0.67);
  const secondary = mixColor(secondaryColor, '#AA91FF', brightSuccess ? 0.30 : 0.55);
  const amber = brightSuccess ? '#FFDA72' : '#FFB52E';
  const flareEnd = Math.min(1, 80 / durationMs);
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.origin}>
      {profile === 'maximal' && <Animated.View style={[styles.origin, {
        opacity: progress.interpolate({ inputRange: [0, flareEnd * 0.16, flareEnd, 1], outputRange: [0.7, 1, 0, 0] }),
        transform: [{ rotate: '-18deg' }],
      }]}>
        <View style={styles.flashAcross} /><View style={styles.flashUp} />
      </Animated.View>}
      {animatedParticles.map(({ particle, opacity, x, y, rotate, scale, squash }) => {
        const fill = particle.tone === 'highlight' ? '#FFFFFF' : particle.tone === 'amber' ? amber : particle.tone === 'secondary' ? secondary : primary;
        return (
          <Animated.View key={particle.id} style={[
            styles.particle,
            {
              width: particle.width, height: particle.height,
              left: -particle.width / 2, top: -particle.height / 2,
              opacity,
              transform: [{ translateX: x }, { translateY: y }, { rotate }, { scale }, { scaleX: squash }],
            },
          ]}>
            {particle.shape === 'triangle' ? (
              <View style={{
                width: 0, height: 0,
                borderLeftWidth: particle.width * 0.3, borderRightWidth: particle.width * 0.7,
                borderBottomWidth: particle.height,
                borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: fill,
              }} />
            ) : (
              <View style={[
                styles.fragment,
                {
                  backgroundColor: fill,
                  borderRadius: particle.shape === 'fleck' ? 1 : 0.6,
                  transform: [{ skewX: `${particle.tilt}deg` }],
                },
              ]} />
            )}
          </Animated.View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  origin: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, overflow: 'visible' },
  particle: { position: 'absolute', overflow: 'visible' },
  flashAcross: { position: 'absolute', left: -17, top: -1, width: 34, height: 2, borderRadius: 1, backgroundColor: '#FFF4C5' },
  flashUp: { position: 'absolute', left: -1, top: -12, width: 2, height: 24, borderRadius: 1, backgroundColor: '#FFFFFF' },
  fragment: { width: '100%', height: '100%' },
});
