import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { AppState, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Animated, { cancelAnimation, measure, withTiming, useAnimatedRef, useAnimatedStyle, useSharedValue, type AnimatedRef, type SharedValue } from 'react-native-reanimated';
import { runOnUISync } from 'react-native-worklets';
import { NavigationContext } from '@react-navigation/core';
import { useMoePreferences } from './preferences';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { cubicRelease, resolveMoeCompletionMotion } from './completion-motion';
import { MoeCompletionCheck } from './MoeCompletionCheck';
import { MoeCelebrationLayerHost } from './MoeCelebrationLayer';
import { MoeCompletionParticles, MoeParticleCanvas, MoeParticleWindow, useMoeParticleRegistry } from './MoeCompletionParticles';
import { createCompletionFeedbackStore, feedbackGeometry, type CompletionFeedback, type FeedbackAppearance, type FeedbackLayoutGate } from './MoeCompletionFeedbackState';

export type CompletionMeasureRefs = { row: AnimatedRef<View>; check: AnimatedRef<View> };
type FeedbackStore = ReturnType<typeof createCompletionFeedbackStore>;
type FeedbackHost = {
    store: FeedbackStore;
    hostRef: AnimatedRef<View>;
    layoutGate: SharedValue<FeedbackLayoutGate>;
    available: () => boolean;
};
const Context = createContext<FeedbackHost | null>(null);
const noSubscribe = () => () => {};
const falseSnapshot = () => false;

export function useMoeCompletionFeedbackActive() {
    const host = useContext(Context);
    const getSnapshot = useCallback(() => host?.store.hasFeedback() ?? false, [host]);
    return useSyncExternalStore(host?.store.subscribe ?? noSubscribe, getSnapshot, falseSnapshot);
}

export function useMoeCompletionUndoPending(taskId?: string) {
    const host = useContext(Context);
    const getSnapshot = useCallback(() => taskId ? host?.store.isUndoing(taskId) ?? false : false, [host, taskId]);
    return useSyncExternalStore(host?.store.subscribe ?? noSubscribe, getSnapshot, falseSnapshot);
}

export function useMoeCompletionLayoutGate() { return useContext(Context)?.layoutGate; }

/** One stable paint host per native window, outside the list's filtered cells. */
export function MoeCompletionFeedbackHost({ children, active = true, scopeKey = '' }: {
    children: React.ReactNode; active?: boolean; scopeKey?: string;
}) {
    const store = useMemo(createCompletionFeedbackStore, []);
    const entries = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
    const hostRef = useAnimatedRef<View>();
    const layoutGate = useSharedValue<FeedbackLayoutGate>(store.getLayoutGate());
    const reduced = useReducedMotion();
    useLayoutEffect(() => {
        if (reduced) store.dismissVisuals();
    }, [reduced, store]);
    const navigation = useContext(NavigationContext);
    const ready = useRef(false);
    const enabled = useRef(false);
    const touchOrigin = useRef<{ x: number; y: number } | null>(null);
    const previousScope = useRef(scopeKey);
    useLayoutEffect(() => {
        if (previousScope.current !== scopeKey) {
            previousScope.current = scopeKey;
            touchOrigin.current = null;
            store.clear();
        }
    }, [scopeKey, store]);
    useLayoutEffect(() => {
        let previous = store.getLayoutGate();
        const syncLayoutGate = () => {
            const next = store.getLayoutGate();
            if (previous === next) return;
            previous = next;
            try {
                runOnUISync((target, value) => { 'worklet'; target.value = value; }, layoutGate, next);
            } catch { /* Visual scheduling must not block Undo's store call. */ }
        };
        const unsubscribeLayout = store.subscribe(syncLayoutGate);
        const updateEnabled = () => { enabled.current = active && AppState.currentState === 'active' && navigation?.isFocused() !== false; };
        const leave = () => { enabled.current = false; store.clear(); };
        updateEnabled();
        const subscription = AppState.addEventListener('change', (state) => {
            enabled.current = active && state === 'active' && navigation?.isFocused() !== false;
            if (!enabled.current) store.clear();
        });
        const blur = navigation?.addListener('blur', leave);
        const beforeRemove = navigation?.addListener('beforeRemove', leave);
        const focus = navigation?.addListener('focus', updateEnabled);
        return () => { enabled.current = false; subscription.remove(); blur?.(); beforeRemove?.(); focus?.(); store.clear(); unsubscribeLayout(); };
    }, [active, layoutGate, navigation, store]);
    const host = useMemo(() => ({ store, hostRef, layoutGate,
        available: () => enabled.current && ready.current }), [hostRef, layoutGate, store]);
    const rememberTouch = useCallback((event: GestureResponderEvent) => {
        touchOrigin.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
    }, []);
    const dismissAfterRealMove = useCallback((event: GestureResponderEvent) => {
        const origin = touchOrigin.current;
        if (!origin) return;
        const dx = event.nativeEvent.pageX - origin.x;
        const dy = event.nativeEvent.pageY - origin.y;
        if ((dx * dx) + (dy * dy) < 64) return;
        touchOrigin.current = null;
        store.dismissVisuals();
    }, [store]);
    const forgetTouch = useCallback(() => { touchOrigin.current = null; }, []);
    return (
        <Context.Provider value={host}>
          <MoeParticleWindow active={active && !reduced} scopeKey={scopeKey} hostRef={hostRef} layoutGate={layoutGate}>
           <MoeCelebrationLayerHost active={active} scopeKey={scopeKey}>
            <View style={styles.host} testID="moe-feedback-touch-host"
                onTouchStart={rememberTouch} onTouchMove={dismissAfterRealMove}
                onTouchEnd={forgetTouch} onTouchCancel={forgetTouch}>
                {children}
                <Animated.View ref={hostRef} collapsable={false} onLayout={() => {
                    if (ready.current) store.dismissVisuals();
                    ready.current = true;
                }}
                    testID="moe-completion-feedback-host"
                    nativeID="moe-glass-foreground-overlay"
                    pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
                    accessibilityElementsHidden style={styles.layer}>
                    {entries.map((entry) => <FeedbackPaint key={`${entry.taskId}:${entry.operationId}`} entry={entry} />)}
                    <MoeParticleCanvas active={active && !reduced} />
                </Animated.View>
            </View>
           </MoeCelebrationLayerHost>
          </MoeParticleWindow>
        </Context.Provider>
    );
}

export function useMoeCompletionFeedback(taskId: string) {
    const host = useContext(Context);
    const particles = useMoeParticleRegistry();
    const undoPending = useMoeCompletionUndoPending(taskId);
    const row = useAnimatedRef<View>();
    const check = useAnimatedRef<View>();
    const refs = useMemo(() => ({ row, check }), [check, row]);
    const present = useCallback((taskId: string, operationId: number, appearance: FeedbackAppearance, durationMs: number, particlesOnly = false) => {
        if (!host?.available() || AppState.currentState !== 'active') return false;
        try {
            const measured = runOnUISync((hostRef, rowRef, checkRef) => {
                'worklet';
                const h = measure(hostRef); const r = measure(rowRef); const c = measure(checkRef);
                return h && r && c ? { host: h, row: r, check: c } : null;
            }, host.hostRef, row, check);
            if (!measured) return false;
            const geometry = feedbackGeometry(measured.host, measured.row, measured.check);
            if (!geometry) return false;
            return host.store.present({ operationId, taskId, appearance, particlesOnly,
                ...geometry, expiresAt: Date.now() + Math.min(1400, Math.max(300, durationMs)) });
        } catch { return false; }
    }, [check, host, row]);
    const cancel = useCallback((taskId: string, operationId?: number) => {
        host?.store.cancel(taskId, operationId);
        if (operationId) particles?.cancelOperation(operationId);
    }, [host, particles]);
    const beginUndo = useCallback((taskId: string, operationId: number) => host?.available() && AppState.currentState === 'active'
        ? host.store.beginUndo(taskId, operationId) : false, [host]);
    const finishUndo = useCallback((taskId: string, operationId: number) => host?.store.finishUndo(taskId, operationId), [host]);
    return { refs, present, cancel, beginUndo, finishUndo, undoPending };
}

function FeedbackPaint({ entry }: { entry: CompletionFeedback }) {
    const preferences = useMoePreferences();
    const reduced = useReducedMotion();
    const motion = resolveMoeCompletionMotion(preferences.motion, reduced);
    const gate = useMoeCompletionLayoutGate();
    const operationId = entry.operationId;
    // The same UI gate that snaps neighboring cells hides this old paint before
    // React commits its removal. Other task feedback remains visible.
    const visibility = useAnimatedStyle(() => ({ opacity: gate?.value.canceledOperationIds.includes(operationId) ? 0 : 1 }), [gate, operationId]);
    const exit = useSharedValue(0);
    // Search has a separate icon without a row transition. List checkmarks
    // always belong to their native card, including the first removal frame.
    const { exitMs, confirmationHold, travel } = motion;
    const showCheck = !entry.particlesOnly && !motion.reduced;
    useEffect(() => {
        if (!showCheck) return;
        const duration = Math.min(exitMs, Math.max(1, entry.expiresAt - Date.now()));
        exit.value = withTiming(1, { duration, easing: cubicRelease });
        return () => cancelAnimation(exit);
    }, [entry.expiresAt, exit, exitMs, showCheck]);
    const departure = useAnimatedStyle(() => {
        const t = Math.max(0, (exit.value - confirmationHold) / (1 - confirmationHold));
        return { opacity: 1 - t, transform: [{ translateX: travel * t }] };
    }, [confirmationHold, exit, travel]);
    const { appearance: a, check } = entry;
    return (
        <Animated.View collapsable={false} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
            testID={`moe-completion-feedback-${entry.operationId}`} style={[styles.paintGate, {
                left: check.x, top: check.y, width: check.width, height: check.height,
            }, visibility]}>
        {showCheck ? <Animated.View style={[StyleSheet.absoluteFillObject, departure]}>
            <MoeCompletionCheck motion={motion} color={a.checkColor}
                foreground={a.checkForeground} size={Math.min(check.width, check.height)} />
        </Animated.View> : null}
        {motion.particles ? <MoeCompletionParticles color={a.checkColor} secondaryColor={a.tintColor}
            originX={check.x + check.width / 2} originY={check.y + check.height / 2}
            operationId={operationId} seed={operationId} durationMs={motion.particleMs} profile={motion.particleProfile} /> : null}
        </Animated.View>
    );
}

const styles = StyleSheet.create({ host: { flex: 1 }, layer: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
    paintGate: { position: 'absolute', overflow: 'visible' } });
