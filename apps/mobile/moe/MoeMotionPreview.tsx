import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { requestMotionFrames } from './frame-rate';
import { useThemeColors } from '../hooks/use-theme-colors';
import { useLanguage } from '../contexts/language-context';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { useMoePreferences } from './preferences';
import { cubicRelease, MOE_LIST_REFLOW_MS, resolveMoeCompletionMotion } from './completion-motion';
import { MoeCompletionParticles, useMoeParticleOrigin, useMoeParticleRegistry } from './MoeCompletionParticles';
import { moeHaptic } from './haptics';
import { MoeCheckButton } from './MoeCheckButton';
import { MoeCelebrationVisual, useListBurst } from './MoeCelebrationVisual';
import { MoeCelebrationLayer, MoeCelebrationStage, useMoeCelebrationScope } from './MoeCelebrationLayer';
import { AppPressable } from '../components/app-pressable';
import { styles as settingsStyles } from '../components/settings/settings.styles';

type DemoStep = { completed: number; departure?: number };
const initial: DemoStep = { completed: 0 };

/** Settings-only fake content. No completion events, store or persisted task IDs. */
export function MoeMotionPreview() {
  const tc = useThemeColors();
  const { language } = useLanguage();
  const zh = language.startsWith('zh');
  const preferences = useMoePreferences();
  const reduced = useReducedMotion();
  const scope = useMoeCelebrationScope();
  const motion = resolveMoeCompletionMotion(preferences.motion, reduced);
  const labels = zh ? ['给今天一个小小的完成', '整理明天的清单', '留一点时间散步'] :
    ['A little win for today', 'Plan tomorrow', 'Make time for a walk'];
  const [step, setStep] = useState(initial);
  const [bursts, setBursts] = useState<number[]>([]);
  const nextBurst = useRef(0);
  const generation = useRef(0);
  const [celebrating, setCelebrating] = useState(0);
  const owner = useId();
  const registry = useMoeParticleRegistry();
  const origin = useMoeParticleOrigin();
  const emitList = useListBurst(motion, tc, owner);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clear = useCallback(() => {
    generation.current += 1;
    clearTimeout(timer.current);
    registry?.cancelOwner(owner);
  }, [registry, owner]);
  const reset = useCallback(() => {
    clear();
    setStep(initial);
    setBursts([]);
    setCelebrating(0);
  }, [clear]);
  const departure = motion.reduced ? undefined : step.departure;
  const progress = useSharedValue(0);
  const front = (step.completed - Number(!!departure)) % labels.length;
  const travel = motion.travel;
  const outgoing = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, .55, 1], [1, .88, 0]),
    transform: [{ translateX: progress.value * travel }],
  }));
  const nextRows = useAnimatedStyle(() => ({ transform: [{ translateY: -ROW_PITCH * progress.value }] }));
  useLayoutEffect(() => {
    progress.value = 0;
    if (!departure) return;
    requestMotionFrames(MOE_LIST_REFLOW_MS);
    const finish = () => setStep(current => current.departure === departure ? { completed: current.completed } : current);
    progress.value = withTiming(1, { duration: MOE_LIST_REFLOW_MS, easing: cubicRelease }, finished => {
      if (finished) runOnJS(finish)();
    });
    return () => cancelAnimation(progress);
  }, [departure, progress]);
  useEffect(() => {
    if (!bursts.length) return;
    const expiry = setTimeout(() => setBursts([]), motion.particleMs);
    return () => clearTimeout(expiry);
  }, [bursts, motion.particleMs]);
  useLayoutEffect(() => {
    reset();
    return clear;
  }, [preferences.motion, preferences.celebration, reduced, reset, clear, scope]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') reset(); });
    return () => subscription.remove();
  }, [reset]);
  const undo = () => { moeHaptic('undoReleased'); reset(); };
  const complete = () => {
    moeHaptic('taskConfirmed');
    const id = ++nextBurst.current;
    if (motion.particles) {
      const epoch = generation.current;
      origin.consume(center => {
        if (epoch !== generation.current) return;
        if (registry && center) registry.launch({ ...center, operationId: 0, variant: 'task', owner, durationMs: motion.particleMs,
          profile: motion.particleProfile, color: tc.success, secondaryColor: tc.tint });
        else setBursts(ids => [...ids.slice(-5), id]);
      });
    }
    // Advance at press time. A stale completion can only settle its own row.
    setStep(previous => ({ completed: previous.completed + 1, departure: motion.reduced ? undefined : id }));
  };
  const completeList = () => {
    moeHaptic('listCompleted');
    const id = ++nextBurst.current;
    clearTimeout(timer.current);
    emitList(0);
    setCelebrating(id);
    timer.current = setTimeout(() => setCelebrating(current => current === id ? 0 : current), motion.celebrationMs);
  };
  const taskLabel = zh ? '演示任务完成' : 'Complete demo task';
  return <View style={[settingsStyles.settingCard, styles.card, { backgroundColor: tc.cardBg }]}>
    <Text style={{ color: tc.text, fontWeight: '700' }}>{zh ? '立即试试' : 'Try the motion'}</Text>
    <Text style={{ color: tc.secondaryText, marginTop: 4 }}>{zh ? '仅为演示，不会创建真实任务' : 'Preview only — no real tasks are created'}</Text>
    {!preferences.celebration && <Text style={{ color: tc.secondaryText, marginTop: 4 }}>
      {zh ? '清单完成庆祝已关闭，仍可在这里试播。' : 'List celebrations are off. You can still preview them here.'}
    </Text>}
    <View style={styles.stage}>
      <View style={styles.viewport} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Animated.View style={[styles.row, { backgroundColor: tc.inputBg }, !!departure && outgoing]}>
          <MoeCheckButton key={front} checked={!!departure} disabled={false} particleFeedback="host" tc={tc}
            label={taskLabel} onPress={complete} />
          <Text numberOfLines={1} style={{ color: tc.text, flexShrink: 1, textDecorationLine: departure ? 'line-through' : 'none' }}>{labels[front]}</Text>
        </Animated.View>
        <Animated.View style={!!departure && nextRows}>
          {[1, 2].map(offset => <View key={offset} style={[styles.row, { backgroundColor: tc.inputBg }]}>
            <View style={[styles.nextCheck, { borderColor: tc.secondaryText }]} />
            <Text numberOfLines={1} style={{ color: tc.text, flexShrink: 1 }}>{labels[(front + offset) % labels.length]}</Text>
          </View>)}
        </Animated.View>
      </View>
      <AppPressable unstable_pressDelay={0} style={styles.taskTarget} accessibilityRole="checkbox" accessibilityLabel={taskLabel}
        onPressIn={motion.particles ? origin.prepare : undefined}
        accessibilityState={{ checked: false }} accessibilityValue={{ text: labels[step.completed % labels.length] }} onPress={complete} />
      {motion.particles && <View ref={origin.ref} collapsable={false} pointerEvents="none" style={styles.origin}>
        {bursts.map(id => <MoeCompletionParticles key={id} seed={id} owner={owner} durationMs={motion.particleMs}
          profile={motion.particleProfile} color={tc.success} secondaryColor={tc.tint} />)}
      </View>}
    </View>
    <View style={styles.actions}>
      <AppPressable accessibilityRole="button" onPress={completeList} style={[settingsStyles.pickerOption, styles.button, { borderColor: tc.border, backgroundColor: tc.inputBg }]}><Text style={{ color: tc.tint }}>{zh ? '演示清单完成' : 'Complete demo list'}</Text></AppPressable>
      <AppPressable accessibilityRole="button" onPress={undo} style={[settingsStyles.pickerOption, styles.button, { borderColor: tc.border, backgroundColor: tc.inputBg }]}><Text style={{ color: tc.tint }}>{zh ? '撤销 / 重试' : 'Undo / retry'}</Text></AppPressable>
    </View>
    {celebrating ? <MoeCelebrationLayer><MoeCelebrationStage>
      <MoeCelebrationVisual key={celebrating} seed={celebrating} motion={motion} tc={tc} label={zh ? '✓ 演示清单已完成' : '✓ Demo list completed'} title={zh ? '我的演示清单' : 'My demo list'} />
    </MoeCelebrationStage></MoeCelebrationLayer> : null}
  </View>;
}
const ROW_PITCH = 58;
const styles = StyleSheet.create({
  card: { padding: 16, marginBottom: 20, overflow: 'visible' },
  stage: { marginVertical: 12, overflow: 'visible' },
  viewport: { height: ROW_PITCH * 2 - 6, overflow: 'hidden', borderRadius: 16 },
  taskTarget: { position: 'absolute', top: 0, left: 0, right: 0, height: ROW_PITCH - 6, borderRadius: 16 },
  row: { flexDirection: 'row', alignItems: 'center', height: ROW_PITCH - 6, marginBottom: 6, paddingHorizontal: 14, borderRadius: 16 },
  nextCheck: { width: 24, height: 24, borderWidth: 1.8, borderRadius: 9, marginLeft: 2, marginRight: 14 },
  origin: { position: 'absolute', left: 27, top: (ROW_PITCH - 6) / 2 - 1, width: 2, height: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  button: { minHeight: 48, justifyContent: 'center', flexGrow: 1 },
});
