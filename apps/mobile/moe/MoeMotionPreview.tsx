import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, AppState, StyleSheet, Text, View } from 'react-native';
import { cancelAnimation, Easing, useSharedValue, withTiming } from 'react-native-reanimated';
import { useThemeColors } from '../hooks/use-theme-colors';
import { useLanguage } from '../contexts/language-context';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { useMoePreferences } from './preferences';
import { cubicRelease, MOE_LIST_REFLOW_MS, resolveMoeCompletionMotion } from './completion-motion';
import { MoeCompletionParticles } from './MoeCompletionParticles';
import { moeHaptic } from './haptics';
import { MoeCheckButton } from './MoeCheckButton';
import { MoeCelebrationVisual } from './MoeCelebrationVisual';
import { MoeCelebrationLayer, MoeCelebrationStage, useMoeCelebrationScope } from './MoeCelebrationLayer';
import { AppPressable } from '../components/app-pressable';
import { styles as settingsStyles } from '../components/settings/settings.styles';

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
  const [front, setFront] = useState(0);
  const [burstId, setBurstId] = useState(0);
  const nextBurst = useRef(0);
  const [done, setDone] = useState(false);
  const [celebrating, setCelebrating] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const celebration = useSharedValue(1);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stopCelebration = useCallback(() => {
    clearTimeout(timer.current);
    cancelAnimation(celebration);
    celebration.value = 1;
    setCelebrating(0);
  }, [celebration]);
  const reset = useCallback(() => {
    progress.stopAnimation();
    progress.setValue(0);
    setDone(false);
    setFront(0);
    setBurstId(0);
    stopCelebration();
  }, [progress, stopCelebration]);
  useEffect(() => {
    if (!done || motion.reduced) return;
    let current = true;
    progress.setValue(0);
    const animation = Animated.timing(progress, { toValue: 1, duration: MOE_LIST_REFLOW_MS, delay: 72,
      easing: cubicRelease, useNativeDriver: true });
    animation.start(result => {
      if (!current || !result?.finished) return;
      setFront(index => (index + 1) % labels.length);
      setDone(false);
      progress.setValue(0);
    });
    return () => { current = false; animation.stop(); };
  }, [done, labels.length, motion.reduced, progress]);
  useEffect(() => {
    if (!burstId || !motion.particles) return;
    const expiry = setTimeout(() => setBurstId(id => id === burstId ? 0 : id), motion.particleMs);
    return () => clearTimeout(expiry);
  }, [burstId, motion.particleMs, motion.particles]);
  useLayoutEffect(() => { reset(); }, [preferences.motion, reduced, reset, scope]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') reset(); });
    const blur = AppState.addEventListener('blur', reset);
    return () => { subscription.remove(); blur.remove(); clearTimeout(timer.current); cancelAnimation(celebration); };
  }, [celebration, reset]);
  const undo = () => { moeHaptic('undoReleased'); reset(); };
  const complete = () => {
    if (done && !motion.reduced) { undo(); return; }
    stopCelebration();
    moeHaptic('taskConfirmed');
    if (motion.particles) setBurstId(++nextBurst.current);
    if (motion.reduced) setFront(index => (index + 1) % labels.length);
    setDone(!motion.reduced);
  };
  const completeList = () => {
    stopCelebration();
    moeHaptic('listCompleted');
    setBurstId(0);
    setDone(!motion.reduced);
    if (!preferences.celebration) return;
    setCelebrating(++nextBurst.current);
    celebration.value = motion.reduced ? 1 : 0;
    if (!motion.reduced) celebration.value = withTiming(1, { duration: motion.celebrationMs, easing: Easing.linear });
    timer.current = setTimeout(() => setCelebrating(0), motion.celebrationMs);
  };
  return <View style={[settingsStyles.settingCard, styles.card, { backgroundColor: tc.cardBg }]}>
    <Text style={{ color: tc.text, fontWeight: '700' }}>{zh ? '立即试试' : 'Try the motion'}</Text>
    <Text style={{ color: tc.secondaryText, marginTop: 4 }}>{zh ? '仅为演示，不会创建真实任务' : 'Preview only — no real tasks are created'}</Text>
    <View style={styles.stage}>
      <View style={styles.viewport}>
        <Animated.View style={[styles.row, { backgroundColor: tc.inputBg, opacity: progress.interpolate({
          inputRange: [0, 0.55, 1], outputRange: [1, 0.88, 0],
        }), transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, motion.travel] }) }] }]}>
          <MoeCheckButton key={front} checked={done} disabled={false} particleFeedback="host" tc={tc}
            label={zh ? '演示任务完成' : 'Complete demo task'} onPress={complete} />
          <Text numberOfLines={1} style={{ color: tc.text, flexShrink: 1, textDecorationLine: done ? 'line-through' : 'none' }}>{labels[front]}</Text>
        </Animated.View>
        <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={{ transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, motion.reduced ? 0 : -ROW_PITCH] }) }] }}>
          {[1, 2].map(offset => <View key={offset} style={[styles.row, { backgroundColor: tc.inputBg }]}>
            <View style={[styles.nextCheck, { borderColor: tc.secondaryText }]} />
            <Text numberOfLines={1} style={{ color: tc.text, flexShrink: 1 }}>{labels[(front + offset) % labels.length]}</Text>
          </View>)}
        </Animated.View>
      </View>
      {burstId > 0 && motion.particles && <View pointerEvents="none" style={styles.origin}>
        <MoeCompletionParticles seed={burstId} durationMs={motion.particleMs} profile={motion.particleProfile}
          color={tc.success} secondaryColor={tc.tint} />
      </View>}
    </View>
    <View style={styles.actions}>
      <AppPressable accessibilityRole="button" onPress={completeList} style={[settingsStyles.pickerOption, styles.button, { borderColor: tc.border, backgroundColor: tc.inputBg }]}><Text style={{ color: tc.tint }}>{zh ? '演示清单完成' : 'Complete demo list'}</Text></AppPressable>
      <AppPressable accessibilityRole="button" onPress={undo} style={[settingsStyles.pickerOption, styles.button, { borderColor: tc.border, backgroundColor: tc.inputBg }]}><Text style={{ color: tc.tint }}>{zh ? '撤销 / 重试' : 'Undo / retry'}</Text></AppPressable>
    </View>
    {celebrating ? <MoeCelebrationLayer><MoeCelebrationStage>
      <MoeCelebrationVisual seed={celebrating} progress={celebration} motion={motion} tc={tc} label={zh ? '✓ 演示清单已完成' : '✓ Demo list completed'} title={zh ? '我的演示清单' : 'My demo list'} />
    </MoeCelebrationStage></MoeCelebrationLayer> : null}
  </View>;
}
const ROW_PITCH = 58;
const styles = StyleSheet.create({
  card: { padding: 16, marginBottom: 20, overflow: 'visible' },
  stage: { marginVertical: 12, overflow: 'visible' },
  viewport: { height: ROW_PITCH * 2 - 6, overflow: 'hidden', borderRadius: 16 },
  row: { flexDirection: 'row', alignItems: 'center', height: ROW_PITCH - 6, marginBottom: 6, paddingHorizontal: 14, borderRadius: 16 },
  nextCheck: { width: 24, height: 24, borderWidth: 1.8, borderRadius: 9, marginLeft: 2, marginRight: 14 },
  origin: { position: 'absolute', left: 28, top: (ROW_PITCH - 6) / 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  button: { minHeight: 48, justifyContent: 'center', flexGrow: 1 },
});
