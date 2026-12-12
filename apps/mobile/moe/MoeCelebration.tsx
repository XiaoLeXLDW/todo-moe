import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { cancelAnimation, Easing, useSharedValue, withTiming } from 'react-native-reanimated';
import { requestMotionFrames } from './frame-rate';
import { useIsFocused } from '@react-navigation/native';
import { useLanguage } from '../contexts/language-context';
import { useThemeColors } from '../hooks/use-theme-colors';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { useMoePreferences } from './preferences';
import { subscribeListCompleted, type ListCompletedEvent } from './completion';
import { resolveMoeCompletionMotion } from './completion-motion';

import { MoeCelebrationVisual } from './MoeCelebrationVisual';
import { MoeCelebrationLayer, MoeCelebrationStage, useMoeCelebrationScope } from './MoeCelebrationLayer';

export function MoeCelebration({ active, projectId }: { active?: boolean; projectId?: string } = {}) {
  const [event, setEvent] = useState<ListCompletedEvent | null>(null);
  const preferences = useMoePreferences();
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const scope = useMoeCelebrationScope();
  // A native Modal owns its presentation lifecycle; Activity blur describes
  // the window behind it. The tab instance keeps the original Activity gate.
  const hostActive = active ?? focused;
  const ownsModalLifecycle = active !== undefined;
  const tc = useThemeColors();
  const { language } = useLanguage();
  const progress = useSharedValue(1);
  const disposeCurrent = useRef<() => void>(() => {});
  const expiresAt = useRef(0);
  const appWindowFocused = useRef(AppState.currentState === 'active');
  const motion = resolveMoeCompletionMotion(preferences.motion, reduced);
  const clearCurrent = useCallback(() => {
    disposeCurrent.current();
    setEvent(null);
  }, []);
  useEffect(() => subscribeListCompleted((next) => {
    if (next && projectId !== undefined && next.projectId !== projectId) return;
    disposeCurrent.current();
    if (next && AppState.currentState === 'active' && (ownsModalLifecycle || appWindowFocused.current) && hostActive && preferences.celebration) {
      expiresAt.current = Date.now() + motion.celebrationMs;
      setEvent({ ...next });
    } else setEvent(null);
  }), [hostActive, ownsModalLifecycle, preferences.celebration, projectId, motion.celebrationMs]);
  useEffect(() => {
    if (!event || !preferences.celebration || !hostActive || (projectId !== undefined && event.projectId !== projectId)) return;
    const remainingMs = Math.max(0, expiresAt.current - Date.now());
    progress.value = motion.reduced ? 1 : Math.max(0, 1 - remainingMs / motion.celebrationMs);
    if (!motion.reduced) {
      if (!motion.particles) requestMotionFrames(remainingMs);
      progress.value = withTiming(1, { duration: remainingMs, easing: Easing.linear });
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) setEvent(current => current === event ? null : current);
    }, remainingMs);
    const dispose = () => {
      if (cancelled) return;
      cancelled = true;
      clearTimeout(timer);
      cancelAnimation(progress);
    };
    disposeCurrent.current = dispose;
    // Visibility belongs to this event's timer; native animation callbacks can
    // arrive after stop and must never dismiss a newer completion.
    return dispose;
  }, [event, hostActive, motion.reduced, motion.celebrationMs, motion.particles, preferences.celebration, progress, projectId]);
  useEffect(() => {
    if (!hostActive || !preferences.celebration) clearCurrent();
  }, [hostActive, preferences.celebration, clearCurrent]);
  useLayoutEffect(() => { clearCurrent(); }, [scope, projectId, clearCurrent]);
  useEffect(() => {
    const change = AppState.addEventListener('change', state => {
      appWindowFocused.current = state === 'active';
      if (state !== 'active') clearCurrent();
    });
    const blur = AppState.addEventListener('blur', () => {
      appWindowFocused.current = false;
      clearCurrent();
    });
    const focus = AppState.addEventListener('focus', () => { appWindowFocused.current = true; });
    return () => { change.remove(); blur.remove(); focus.remove(); };
  }, [clearCurrent]);
  if (!event || !preferences.celebration || !hostActive || (projectId !== undefined && event.projectId !== projectId)) return null;
  return <MoeCelebrationLayer><MoeCelebrationStage>
    <MoeCelebrationVisual seed={event.operationId} operationId={event.operationId} progress={progress} motion={motion} tc={tc}
      label={language.startsWith('zh') ? '✓ 清单已完成' : '✓ List completed'} title={event.title} />
  </MoeCelebrationStage></MoeCelebrationLayer>;
}
