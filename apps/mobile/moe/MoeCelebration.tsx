import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useLanguage } from '../contexts/language-context';
import { useThemeColors } from '../hooks/use-theme-colors';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { useMoePreferences } from './preferences';
import { subscribeListCompleted, type ListCompletedEvent } from './completion';
import { resolveMoeCompletionMotion } from './completion-motion';

import { MoeCelebrationVisual, useListBurst } from './MoeCelebrationVisual';
import { useMoeParticleRegistry } from './MoeCompletionParticles';
import { MoeCelebrationLayer, MoeCelebrationStage, useMoeCelebrationScope } from './MoeCelebrationLayer';

export function MoeCelebration({ active, projectId }: { active?: boolean; projectId?: string } = {}) {
  const [event, setEvent] = useState<ListCompletedEvent | null>(null);
  const preferences = useMoePreferences();
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const scope = useMoeCelebrationScope();
  const hostActive = active ?? focused;
  const tc = useThemeColors();
  const { language } = useLanguage();
  const motion = resolveMoeCompletionMotion(preferences.motion, reduced);
  const owner = useId();
  const registry = useMoeParticleRegistry();
  const burst = useListBurst(motion, tc, owner);
  const current = useRef<number | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clearCurrent = useCallback(() => {
    clearTimeout(timer.current);
    current.current = undefined;
    setEvent(null);
  }, []);
  useLayoutEffect(() => {
    if (!hostActive || !preferences.celebration) return;
    return subscribeListCompleted((next, canceledId) => {
      if (!next) {
        if (canceledId !== undefined) registry?.cancelOperation(canceledId);
        else registry?.cancelOwner(owner);
        if (canceledId === undefined || current.current === canceledId) clearCurrent();
        return;
      }
      if (AppState.currentState !== 'active') return;
      clearTimeout(timer.current);
      burst(next.operationId);
      current.current = next.operationId;
      setEvent(next);
      timer.current = setTimeout(() => {
        if (current.current === next.operationId) clearCurrent();
      }, motion.celebrationMs);
    }, { projectId, modal: active !== undefined });
  }, [active, burst, clearCurrent, hostActive, motion.celebrationMs, owner, preferences.celebration, projectId, registry]);
  useLayoutEffect(() => {
    clearCurrent();
    return () => { clearTimeout(timer.current); registry?.cancelOwner(owner); };
  }, [scope, projectId, hostActive, preferences.celebration, clearCurrent, registry, owner]);
  useEffect(() => {
    const change = AppState.addEventListener('change', state => {
      if (state !== 'active') clearCurrent();
    });
    return () => change.remove();
  }, [clearCurrent]);
  if (!event || !preferences.celebration || !hostActive || (projectId !== undefined && event.projectId !== projectId)) return null;
  return <MoeCelebrationLayer><MoeCelebrationStage>
    <MoeCelebrationVisual key={event.operationId} seed={event.operationId} operationId={event.operationId} motion={motion} tc={tc}
      label={language.startsWith('zh') ? '✓ 清单已完成' : '✓ List completed'} title={event.title} />
  </MoeCelebrationStage></MoeCelebrationLayer>;
}
