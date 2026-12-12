import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Animated as NativeAnimated, AppState, type TextProps } from 'react-native';
import { NavigationContext } from '@react-navigation/core';
import Animated, { LinearTransition, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { runOnUISync } from 'react-native-worklets';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { requestMotionFrames } from './frame-rate';
import { hasTaskEntry, consumeTaskEntry } from './motion';
import { useMoePreferences } from './preferences';
import { cubicRelease, MOE_LIST_REFLOW_MS, resolveMoeCompletionMotion } from './completion-motion';
import { useMoeCompletionFeedback } from './MoeCompletionFeedback';
import type { FeedbackAppearance } from './MoeCompletionFeedbackState';

// Bounded, short-lived visual identities only. No Task objects, rendered rows,
// store data, business callbacks or timers are retained here.
const restores = new Map<string, { operationId: number; expiresAt: number }>();
function takeRestore(taskId: string): boolean {
    const now = Date.now();
    for (const [id, value] of restores) if (value.expiresAt < now) restores.delete(id);
    const restored = restores.has(taskId);
    restores.delete(taskId);
    return restored;
}
function markRestore(taskId: string, operationId: number) {
    restores.delete(taskId);
    restores.set(taskId, { operationId, expiresAt: Date.now() + 1000 });
    if (restores.size > 32) restores.delete(restores.keys().next().value!);
}

function useCompletionMotion() {
    const preferences = useMoePreferences();
    const reduced = useReducedMotion();
    return resolveMoeCompletionMotion(preferences.motion, reduced);
}

/** The row exists only as long as the original list includes its task. Native
 * layout animations retain the departing visual node after React unmounts it. */
export function useMoeCompletionRow(taskId: string, completed: boolean, skipUnmeasuredExit = false) {
    const motion = useCompletionMotion();
    const navigation = useContext(NavigationContext);
    const mounted = useRef(true);
    const operation = useRef(0);
    const undoneOperation = useRef<number | null>(null);
    const feedbackOperation = useRef<number | null>(null);
    const { refs: measurementRefs, present: presentFeedback, cancel: cancelFeedback,
        retainParticles,
        beginUndo: beginHostUndo, finishUndo: finishHostUndo, undoPending } = useMoeCompletionFeedback(taskId);
    const restored = useRef<boolean | undefined>(undefined);
    if (restored.current === undefined) restored.current = takeRestore(taskId);
    const inserted = useRef<boolean | undefined>(undefined);
    if (inserted.current === undefined) inserted.current = !completed && !restored.current && !motion.reduced
        && hasTaskEntry(taskId) && AppState.currentState === 'active' && navigation?.isFocused() !== false;
    useLayoutEffect(() => {
        // A mount in quiet mode must not replay if the preference changes
        // and FlatList recycles the cell before the receipt expires.
        consumeTaskEntry(taskId);
        if (inserted.current) requestMotionFrames(340);
    }, [taskId]);
    const visual = useSharedValue({ operationId: 0, armed: false });
    const nativeExitArmed = useRef(false);
    const setVisual = useCallback((operationId: number, armed: boolean) => {
        try {
            // A JS SharedValue setter is queued. Fabric can remove the row
            // before that queue runs, so commit this tiny gate on UI first.
            runOnUISync((value, nextId, nextArmed) => {
                'worklet';
                value.value = { operationId: nextId, armed: nextArmed };
            }, visual, operationId, armed);
            nativeExitArmed.current = armed;
            return true;
        } catch {
            // An unavailable animation runtime must never block the store.
            return false;
        }
    }, [visual]);
    const cancel = useCallback((operationId?: number, undo = false) => {
        if (!operation.current || (operationId !== undefined && operation.current !== operationId)) return;
        if (undo) undoneOperation.current = operation.current;
        cancelFeedback(taskId, operation.current);
        if (nativeExitArmed.current) setVisual(operation.current, false);
        if (restores.get(taskId)?.operationId === operation.current) restores.delete(taskId);
        if (undo && feedbackOperation.current !== operation.current && !mounted.current && AppState.currentState === 'active') markRestore(taskId, operation.current);
    }, [cancelFeedback, setVisual, taskId]);
    const arm = useCallback((operationId: number, appearance?: FeedbackAppearance) => {
        operation.current = operationId;
        undoneOperation.current = null;
        cancelFeedback(taskId);
        const allowed = !motion.reduced && AppState.currentState === 'active' && navigation?.isFocused() !== false;
        if (allowed) requestMotionFrames(motion.rowExitMs);
        const painted = Boolean(allowed && appearance && presentFeedback(taskId, operationId, appearance, motion.tailMs));
        feedbackOperation.current = painted ? operationId : null;
        // Today's exit worklet always hides the card. Its measured check and
        // particles can finish independently, even if the native gate is unavailable.
        if (skipUnmeasuredExit) return;
        // Snapshot paint belongs to the stable host. Suppress this native old
        // row immediately on removal, rather than keeping two visual copies.
        if (!setVisual(operationId, allowed && !painted) && painted) {
            cancelFeedback(taskId, operationId);
            feedbackOperation.current = null;
            setVisual(operationId, allowed);
        }
    }, [cancelFeedback, motion.reduced, motion.rowExitMs, motion.tailMs, navigation, presentFeedback, setVisual, skipUnmeasuredExit, taskId]);
    const settle = useCallback((operationId: number, succeeded: boolean) => {
        if (operation.current !== operationId || undoneOperation.current === operationId) return false;
        // A successful promise can settle before React commits the filter's
        // unmount. Only a failed write disarms here; retained Done rows disarm
        // in their committed layout effect below.
        if (!succeeded) cancel(operationId);
        return true;
    }, [cancel]);
    const beginUndo = useCallback((operationId: number) => {
        if (operation.current !== operationId) return false;
        const guarded = beginHostUndo(taskId, operationId);
        if (guarded) restores.delete(taskId);
        return guarded;
    }, [beginHostUndo, taskId]);
    const finishUndo = useCallback((operationId: number) => finishHostUndo(taskId, operationId), [finishHostUndo, taskId]);
    useLayoutEffect(() => {
        // A Done row still present (All/expanded Completed) must not animate a
        // later ordinary filter, deletion, navigation or virtualization removal.
        if (!completed || !operation.current) return;
        // The real retained row owns its check/text; its fragments still need
        // the external host because Swipeable clips its own row contents.
        if (motion.particles && feedbackOperation.current === operation.current && retainParticles(taskId, operation.current)) return;
        cancel();
    }, [cancel, completed, motion.particles, retainParticles, taskId]);
    useEffect(() => {
        mounted.current = true;
        const inactive = () => {
            if (!nativeExitArmed.current && feedbackOperation.current === null) return;
            cancel();
            restores.delete(taskId);
        };
        const subscription = AppState.addEventListener('change', (state) => { if (state !== 'active') inactive(); });
        const blur = navigation?.addListener('blur', inactive);
        const leave = navigation?.addListener('beforeRemove', inactive);
        return () => {
            mounted.current = false;
            subscription.remove(); blur?.(); leave?.();
            // Do not clear the visual SharedValue here: React unmount is the
            // trigger for the native exit. There is no JS completion timer.
        };
    }, [cancel, navigation, taskId]);
    const exiting = useMemo(() => () => {
        'worklet';
        const current = visual.value;
        // Reanimated merges these targets with an unfinished entering animation.
        // An empty object would keep that old fade-in alive after this row left.
        if (skipUnmeasuredExit || !current.armed || motion.reduced) return { initialValues: { opacity: 0 }, animations: { opacity: 0 } };
        visual.value = { operationId: current.operationId, armed: false };
        return {
            initialValues: { opacity: 1, transform: [{ translateX: 0 }] },
            animations: {
                opacity: withTiming(0, { duration: motion.rowExitMs }),
                transform: [{ translateX: withTiming(motion.travel, { duration: motion.rowExitMs }) }],
            },
            // No business or JS callbacks. A remounted row owns a different
            // SharedValue, so finishing this old node cannot affect the new row.
        };
    }, [motion.reduced, motion.rowExitMs, motion.travel, skipUnmeasuredExit, visual]);
    const entering = useMemo(() => {
        if (motion.reduced || (!restored.current && !inserted.current)) return undefined;
        if (inserted.current) return () => {
            'worklet';
            const spring = { damping: 19, stiffness: 330, mass: 0.62 };
            return {
                initialValues: { opacity: 0.40, transform: [{ translateY: 14 }, { scale: 0.968 }] },
                animations: { opacity: withTiming(1, { duration: 160, easing: cubicRelease }),
                    transform: [{ translateY: withSpring(0, spring) }, { scale: withSpring(1, spring) }] },
            };
        };
        return () => {
            'worklet';
            return { initialValues: { opacity: 0 }, animations: { opacity: withTiming(1, { duration: motion.enterMs }) } };
        };
    }, [motion.enterMs, motion.reduced]);
    return { arm, cancel, settle, entering, exiting, measurementRefs, beginUndo, finishUndo, undoPending };
}

export function MoeCompletionRow({ transition, children }: {
    transition: ReturnType<typeof useMoeCompletionRow>; children: React.ReactNode;
}) {
    return <Animated.View collapsable={false} entering={transition.entering} exiting={transition.exiting}
        style={transition.undoPending ? { opacity: 0 } : undefined}
        pointerEvents={transition.undoPending ? 'none' : undefined}
        accessibilityElementsHidden={transition.undoPending}
        importantForAccessibility={transition.undoPending ? 'no-hide-descendants' : 'auto'}>{children}</Animated.View>;
}

export function useMoeCompletionListLayout() {
    const motion = useCompletionMotion();
    return useMemo(() => motion.reduced ? undefined : LinearTransition.duration(MOE_LIST_REFLOW_MS).easing(cubicRelease), [motion.reduced]);
}

/** Only this task row's title fades; its text and business status stay original. */
export function MoeCompletionTitle({ completed, style, ...props }: TextProps & { completed: boolean }) {
    const motion = useCompletionMotion();
    const target = completed ? motion.finishedOpacity : 1;
    const opacity = useRef(new NativeAnimated.Value(target)).current;
    const previousTarget = useRef(target);
    useEffect(() => {
        const changed = previousTarget.current !== target;
        previousTarget.current = target;
        if (motion.reduced || AppState.currentState !== 'active') { opacity.setValue(target); return; }
        if (!changed) return;
        const animation = NativeAnimated.timing(opacity, { toValue: target, duration: motion.textMs, easing: cubicRelease, useNativeDriver: true });
        animation.start();
        const subscription = AppState.addEventListener('change', (state) => {
            if (state !== 'active') { animation.stop(); opacity.setValue(target); }
        });
        return () => { animation.stop(); subscription.remove(); };
    }, [motion.reduced, motion.textMs, opacity, target]);
    return <NativeAnimated.Text {...props} style={[style, completed && { textDecorationLine: 'line-through' }, { opacity }]} />;
}
