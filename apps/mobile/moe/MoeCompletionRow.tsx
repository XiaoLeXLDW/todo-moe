import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { AppState, type TextProps } from 'react-native';
import { NavigationContext } from '@react-navigation/core';
import Animated, { LinearTransition, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { MOE_VISUAL } from './visual-system';
import { runOnUISync } from 'react-native-worklets';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { requestMotionFrames } from './frame-rate';
import { recurringResetFor, subscribeRecurringReset } from './completion';
import { hasTaskEntry, consumeTaskEntry } from './motion';
import { useMoePreferences } from './preferences';
import { cubicRelease, MOE_LIST_REFLOW_MS, resolveMoeCompletionMotion } from './completion-motion';
import { useMoeCompletionFeedback } from './MoeCompletionFeedback';
import type { FeedbackAppearance } from './MoeCompletionFeedbackState';

// Bounded, short-lived visual identities only. No Task objects, rendered rows,
// store data, business callbacks or timers are retained here.
const restores = new Map<string, { operationId: number; expiresAt: number }>();
const noSubscribe = () => () => {};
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
export function useMoeCompletionRow(taskId: string, completed: boolean, recurring = false) {
    const motion = useCompletionMotion();
    const readReset = () => recurring && !completed ? recurringResetFor(taskId) : undefined;
    const reset = useSyncExternalStore(recurring ? subscribeRecurringReset : noSubscribe, readReset, readReset);
    const navigation = useContext(NavigationContext);
    const mounted = useRef(true);
    const operation = useRef(0);
    const undoneOperation = useRef<number | null>(null);
    const feedbackOperation = useRef<number | null>(null);
    const { refs: measurementRefs, present: presentFeedback, cancel: cancelFeedback,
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
    const visual = useSharedValue({ operationId: 0, armed: false, checked: false, recurring: false });
    const nativeExitArmed = useRef(false);
    const setVisual = useCallback((operationId: number, armed: boolean, recurring = false) => {
        try {
            // A JS SharedValue setter is queued. Fabric can remove the row
            // before that queue runs, so commit this tiny gate on UI first.
            runOnUISync((value, nextId, nextArmed, nextRecurring) => {
                'worklet';
                value.value = { operationId: nextId, armed: nextArmed, checked: nextArmed, recurring: nextRecurring };
            }, visual, operationId, armed, recurring);
            nativeExitArmed.current = armed;
        } catch {
            // An unavailable animation runtime must never block the store.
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
    const arm = useCallback((operationId: number, appearance?: FeedbackAppearance, recurring = false) => {
        operation.current = operationId;
        undoneOperation.current = null;
        cancelFeedback(taskId);
        const allowed = !motion.reduced && AppState.currentState === 'active' && navigation?.isFocused() !== false;
        if (allowed) {
            requestMotionFrames(motion.rowExitMs);
            setVisual(operationId, true, recurring);
        } else if (nativeExitArmed.current) setVisual(operationId, false);
        const painted = Boolean(allowed && motion.particles && appearance
            && presentFeedback(taskId, operationId, appearance, motion.tailMs, true));
        feedbackOperation.current = painted ? operationId : null;
    }, [cancelFeedback, motion.particles, motion.reduced, motion.rowExitMs, motion.tailMs, navigation, presentFeedback, setVisual, taskId]);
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
        if ((completed || reset) && nativeExitArmed.current) setVisual(operation.current, false);
    }, [completed, reset, setVisual]);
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
        if (!current.armed || motion.reduced) return { initialValues: { opacity: 0 }, animations: { opacity: 0 } };
        visual.value = { ...current, armed: false };
        // A new occurrence may occupy the same slot. Crossfade the outgoing
        // card in place so it never carries a second check across the new row.
        const distance = current.recurring ? 0 : Math.max(28, motion.travel);
        const config = { duration: motion.rowExitMs, easing: (t: number) => {
            const latest = visual.value;
            return latest.operationId === current.operationId && latest.checked ? cubicRelease(t) : 1;
        } };
        return {
            initialValues: { opacity: 1, transform: [{ translateX: 0 }] },
            animations: {
                opacity: withTiming(0, config),
                transform: [{ translateX: withTiming(distance, config) }],
            },
            // No business or JS callbacks. A remounted row owns a different
            // SharedValue, so finishing this old node cannot affect the new row.
        };
    }, [motion.reduced, motion.rowExitMs, motion.travel, visual]);
    // A synchronous store notification can filter a row before React commits
    // its checked prop. Reveal a native check inside that same exiting card.
    const checkExit = useMemo(() => motion.reduced ? undefined : () => {
        'worklet';
        if (!visual.value.checked) return { initialValues: { opacity: 0 }, animations: { opacity: 0 } };
        return {
            initialValues: { opacity: 1, transform: [{ scale: 1.12 }] },
            animations: { opacity: 1, transform: [{ scale: withTiming(1, { duration: motion.rowExitMs }) }] },
        };
    }, [motion.reduced, motion.rowExitMs, visual]);
    const entering = useMemo(() => {
        if (!motion.reduced && reset) return () => {
            'worklet';
            return {
                initialValues: { transform: [{ scale: 0.985 }] },
                animations: { transform: [{ scale: withTiming(1, { duration: 260, easing: cubicRelease }) }] },
            };
        };
        if (motion.reduced || (!restored.current && !inserted.current)) return undefined;
        if (inserted.current) return () => {
            'worklet';
            const spring = MOE_VISUAL.motion.controlSpring;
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
    }, [motion.enterMs, motion.reduced, reset]);
    return { arm, cancel, settle, entering, exiting, checkExit, measurementRefs, beginUndo, finishUndo, undoPending,
        reset, reduced: motion.reduced };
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
    const opacity = useSharedValue(target);
    const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
    const previousTarget = useRef(target);
    useLayoutEffect(() => {
        const changed = previousTarget.current !== target;
        previousTarget.current = target;
        if (motion.reduced || AppState.currentState !== 'active') { opacity.value = target; return; }
        if (!changed) return;
        requestMotionFrames(motion.textMs);
        opacity.value = withTiming(target, { duration: motion.textMs, easing: cubicRelease });
        const subscription = AppState.addEventListener('change', (state) => {
            if (state !== 'active') opacity.value = target;
        });
        return () => subscription.remove();
    }, [motion.reduced, motion.textMs, opacity, target]);
    return <Animated.Text {...props} style={[style, completed && { textDecorationLine: 'line-through' }, fade]} />;
}
