import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
    AccessibilityInfo,
    AppState,
    PanResponder,
    Platform,
    StyleSheet,
    Text,
    View,
    type GestureResponderEvent,
    type PanResponderGestureState,
} from 'react-native';
import Animated, {
    cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { cubicRelease } from '@/moe/completion-motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavigationContext } from '@react-navigation/native';

import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { MOE_VISUAL } from '@/moe/visual-system';
import { ToastDockProvider, useToastDockHeight } from '@/moe/ToastDock';
import { requestMotionFrames } from '@/moe/frame-rate';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { logError } from '@/lib/app-log';
import { AppPressable } from '@/components/app-pressable';
import { useLanguage } from '@/contexts/language-context';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export type ToastOptions = {
    title?: string;
    message: string;
    tone?: ToastTone;
    durationMs?: number;
    actionLabel?: string;
    onAction?: () => void | Promise<void>;
    /** Keep only the newest pending action in one semantic family. */
    replaceKey?: string;
};

export const TASK_UNDO_TOAST_KEY = 'task-undo';
/** Compatibility name for completion callers sharing the latest task undo slot. */
export const TASK_COMPLETION_TOAST_KEY = TASK_UNDO_TOAST_KEY;

type ToastState = ToastOptions & {
    id: number;
};

type ToastContextValue = {
    showToast: (options: ToastOptions) => void;
    dismissToast: () => void;
};

type ToastRenderState = {
    toast: ToastState | null;
    interactionBlocked: boolean;
    runToastAction: (toastId: number) => Promise<void>;
    opacity: SharedValue<number>;
    translateX: SharedValue<number>;
    translateY: SharedValue<number>;
    panHandlers: ReturnType<typeof PanResponder.create>['panHandlers'];
    showToast: (options: ToastOptions) => void;
    dismissToast: () => void;
    topViewportId: number | null;
    registerViewport: (id: number, active: boolean) => void;
    unregisterViewport: (id: number) => void;
    bottomOffset: number;
    setBottomOffset: (offset: number) => void;
};

const TOAST_DEFAULT_DURATION_MS = 3200;
const TOAST_ACTION_DURATION_MS = 5200;
const TOAST_QUEUE_GAP_MS = 120;
const TOAST_SWIPE_ACTIVATION_DISTANCE = 12;
const TOAST_SWIPE_DISMISS_DISTANCE = 72;
const TOAST_SWIPE_DISMISS_VELOCITY = 0.55;
const TOAST_SWIPE_EXIT_DISTANCE = 420;
const TOAST_SWIPE_TARGET_TEST_ID = 'toast-swipe-dismiss-target';

const ToastContext = createContext<ToastContextValue | null>(null);
const ToastRenderContext = createContext<ToastRenderState | null>(null);

let nextViewportId = 1;

const shouldStartToastSwipe = (_event: GestureResponderEvent, gestureState: PanResponderGestureState): boolean => {
    const horizontalDistance = Math.abs(gestureState.dx);
    const verticalDistance = Math.abs(gestureState.dy);
    return horizontalDistance > TOAST_SWIPE_ACTIVATION_DISTANCE && horizontalDistance > verticalDistance * 1.4;
};

const getToastSwipeExitTranslateX = (gestureState: PanResponderGestureState): number | null => {
    const horizontalDistance = Math.abs(gestureState.dx);
    const horizontalVelocity = Math.abs(gestureState.vx);
    if (horizontalDistance < TOAST_SWIPE_DISMISS_DISTANCE && horizontalVelocity < TOAST_SWIPE_DISMISS_VELOCITY) {
        return null;
    }

    const direction = gestureState.dx !== 0 ? Math.sign(gestureState.dx) : Math.sign(gestureState.vx || 1);
    return direction * TOAST_SWIPE_EXIT_DISTANCE;
};

export function ToastProvider({ children }: { children: ReactNode }) {
    const { t } = useLanguage();
    const [queue, setQueue] = useState<ToastState[]>([]);
    const [interactionBlocked, setInteractionBlocked] = useState(false);
    // Lift the root overlay above a persistent bottom bar (the tab bar) so an
    // undo toast never covers it (#1044). ponytail: single value, not a stack —
    // only the tabs layout registers one; add a stack if a second caller appears.
    const [bottomOffset, setBottomOffset] = useState(0);
    // Native <Modal> windows cover the root overlay, so modal content mounts a
    // ToastViewport and the toast renders in the topmost registered one (#834).
    const [viewportStack, setViewportStack] = useState<{ id: number; active: boolean }[]>([]);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const queueAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const opacity = useSharedValue(0);
    const translateX = useSharedValue(0);
    const translateY = useSharedValue(18);
    const reduced = useReducedMotion();
    const quiet = useRef(reduced);
    quiet.current = reduced;
    const nextToastId = useRef(1);
    const isDismissingRef = useRef(false);
    const queueRef = useRef<ToastState[]>([]);
    const activeToastRef = useRef<ToastState | null>(null);
    const claimedActionIdRef = useRef<number | null>(null);
    const latestReplaceIdRef = useRef(new Map<string, number>());
    const announcedActions = useRef(new WeakSet<ToastState>());
    const toast = queue[0] ?? null;

    useLayoutEffect(() => {
        queueRef.current = queue;
    }, [queue]);

    const clearTimer = useCallback(() => {
        if (!timerRef.current) return;
        clearTimeout(timerRef.current);
        timerRef.current = null;
    }, []);

    const clearQueueAdvanceTimer = useCallback(() => {
        if (!queueAdvanceTimerRef.current) return;
        clearTimeout(queueAdvanceTimerRef.current);
        queueAdvanceTimerRef.current = null;
    }, []);

    const dismissToast = useCallback((exitTranslateX = 0, expectedToastId?: number) => {
        const dismissedId = activeToastRef.current?.id;
        // Repeated Undo/dismiss during the fade or queue gap must not cancel
        // the one timer that will remove this now-transparent toast.
        if (dismissedId === undefined || isDismissingRef.current
            || (expectedToastId !== undefined && expectedToastId !== dismissedId)) return;
        clearTimer();
        clearQueueAdvanceTimer();
        isDismissingRef.current = true;
        setInteractionBlocked(true);
        let handled = false;
        const finish = () => {
            if (handled || activeToastRef.current?.id !== dismissedId) return;
            handled = true;
            const advanceQueue = () => {
                if (activeToastRef.current?.id !== dismissedId) return;
                activeToastRef.current = null;
                isDismissingRef.current = false;
                translateX.value = 0;
                setQueue((current) => current[0]?.id === dismissedId ? current.slice(1) : current);
            };
            if (queueRef.current.length > 1) {
                queueAdvanceTimerRef.current = setTimeout(() => {
                    queueAdvanceTimerRef.current = null;
                    advanceQueue();
                }, TOAST_QUEUE_GAP_MS);
                return;
            }
            advanceQueue();
        };
        if (quiet.current || AppState.currentState !== 'active') {
            finish();
            return;
        }
        requestMotionFrames(164);
        const exit = { duration: 164, easing: cubicRelease };
        translateY.value = withTiming(14, exit);
        translateX.value = withTiming(exitTranslateX, exit);
        opacity.value = withTiming(0, exit, finished => {
            if (finished) runOnJS(finish)();
        });
    }, [clearQueueAdvanceTimer, clearTimer, opacity, translateX, translateY]);

    const resetToastSwipeOffset = useCallback(() => {
        translateX.value = quiet.current ? 0 : withTiming(0, { duration: 140, easing: cubicRelease });
    }, [translateX]);

    const panResponder = useMemo(() => PanResponder.create({
        onMoveShouldSetPanResponder: shouldStartToastSwipe,
        onMoveShouldSetPanResponderCapture: shouldStartToastSwipe,
        onPanResponderMove: (_event, gestureState) => {
            if (!quiet.current) translateX.value = gestureState.dx;
        },
        onPanResponderRelease: (_event, gestureState) => {
            const exitTranslateX = getToastSwipeExitTranslateX(gestureState);
            if (exitTranslateX !== null) {
                dismissToast(exitTranslateX);
                return;
            }
            resetToastSwipeOffset();
        },
        onPanResponderTerminate: resetToastSwipeOffset,
    }), [dismissToast, resetToastSwipeOffset, translateX]);

    const showToast = useCallback((options: ToastOptions) => {
        const next: ToastState = {
            id: nextToastId.current++,
            tone: options.tone ?? 'info',
            durationMs: options.durationMs ?? (options.actionLabel ? TOAST_ACTION_DURATION_MS : TOAST_DEFAULT_DURATION_MS),
            ...options,
        };
        if (next.replaceKey) latestReplaceIdRef.current.set(next.replaceKey, next.id);
        const dismissingId = isDismissingRef.current ? activeToastRef.current?.id : undefined;
        setQueue((current) => {
            const liveQueue = dismissingId === undefined
                ? current
                : current.filter((item) => item.id !== dismissingId);
            const claimedId = claimedActionIdRef.current;
            const claimed = liveQueue[0]?.id === claimedId ? liveQueue[0] : null;
            const remaining = options.replaceKey
                ? liveQueue.filter((item) => item.replaceKey !== options.replaceKey)
                : liveQueue;
            // A claimed action owns the visible slot until its Promise settles.
            // Otherwise failures and a newer replaceable action become visible
            // immediately instead of waiting behind stale completion messages.
            if (claimed) {
                const tail = remaining.filter((item) => item.id !== claimed.id);
                if (next.tone === 'error') return [claimed, next, ...tail];
                if (options.replaceKey) {
                    const errors = tail.filter((item) => item.tone === 'error');
                    const ordinary = tail.filter((item) => item.tone !== 'error');
                    return [claimed, ...errors, next, ...ordinary];
                }
                return [claimed, ...tail, next];
            }
            if (next.tone === 'error') return [next, ...remaining];
            if (options.replaceKey) {
                const visibleError = remaining[0]?.tone === 'error' ? remaining[0] : null;
                return visibleError
                    ? [visibleError, next, ...remaining.slice(1)]
                    : [next, ...remaining];
            }
            return [...remaining, next];
        });
    }, []);

    const runToastAction = useCallback(async (toastId: number) => {
        const current = activeToastRef.current;
        if (!current || current.id !== toastId || isDismissingRef.current
            || claimedActionIdRef.current === toastId) return;
        if (current.replaceKey && latestReplaceIdRef.current.get(current.replaceKey) !== toastId) return;
        // Claim synchronously: a second tap can arrive before React commits
        // disabled/pointerEvents, or through the previous viewport's handler.
        claimedActionIdRef.current = toastId;
        setInteractionBlocked(true);
        try {
            await current.onAction?.();
            dismissToast(0, toastId);
        } catch (error) {
            void logError(error, { scope: 'toast', extra: { message: 'Toast action failed' } });
            dismissToast(0, toastId);
            showToast({
                title: t('common.error'),
                message: error instanceof Error && error.message.trim() ? error.message : t('settings.feedback.actionFailed'),
                tone: 'error',
            });
        }
    }, [dismissToast, showToast, t]);

    useLayoutEffect(() => {
        const previous = activeToastRef.current;
        activeToastRef.current = toast;
        if (!toast) return undefined;
        const replacing = toast.replaceKey && previous?.replaceKey === toast.replaceKey && !isDismissingRef.current;
        isDismissingRef.current = false;
        setInteractionBlocked(false);

        clearQueueAdvanceTimer();
        translateX.value = 0;
        if (quiet.current || AppState.currentState !== 'active') {
            opacity.value = 1;
            translateY.value = 0;
        } else if (!replacing) {
            // A newer action in the same slot inherits the live entrance,
            // including its velocity. Only its timeout and callback change.
            requestMotionFrames(320);
            opacity.value = withTiming(1, { duration: 160, easing: cubicRelease });
            translateY.value = withSpring(0, MOE_VISUAL.motion.sheetSpring);
        }

        if (toast.actionLabel && !announcedActions.current.has(toast)) {
            announcedActions.current.add(toast);
            if (Platform.OS === 'ios' || Platform.OS === 'android') {
                AccessibilityInfo.announceForAccessibility([toast.title, toast.message, toast.actionLabel].filter(Boolean).join('. '));
            }
        }

        let cancelled = false;
        const duration = toast.durationMs ?? TOAST_DEFAULT_DURATION_MS;
        const startTimer = (milliseconds: number) => {
            if (cancelled || isDismissingRef.current) return;
            timerRef.current = setTimeout(() => dismissToast(0, toast.id), milliseconds);
        };
        if (Platform.OS === 'android' && toast.actionLabel) {
            AccessibilityInfo.getRecommendedTimeoutMillis(duration)
                .then((recommended) => startTimer(Math.max(duration, recommended)), () => startTimer(duration));
        } else {
            startTimer(duration);
        }
        return () => {
            cancelled = true;
            clearTimer();
        };
    }, [clearQueueAdvanceTimer, clearTimer, dismissToast, opacity, toast, translateX, translateY]);

    useLayoutEffect(() => () => {
        clearTimer();
        clearQueueAdvanceTimer();
        activeToastRef.current = null;
        cancelAnimation(opacity);
        cancelAnimation(translateX);
        cancelAnimation(translateY);
    }, [clearQueueAdvanceTimer, clearTimer, opacity, translateX, translateY]);

    const value = useMemo<ToastContextValue>(() => ({
        showToast,
        dismissToast,
    }), [dismissToast, showToast]);

    const registerViewport = useCallback((id: number, active: boolean) => {
        setViewportStack((current) => {
            const existing = current.find((entry) => entry.id === id);
            if (!existing) return [...current, { id, active }];
            if (existing.active === active) return current;
            // Refocusing an older retained route must not move it above a
            // newer native modal. Preserve mount order while toggling activity.
            return current.map((entry) => entry.id === id ? { id, active } : entry);
        });
    }, []);

    const unregisterViewport = useCallback((id: number) => {
        setViewportStack((current) => current.filter((entry) => entry.id !== id));
    }, []);

    const topViewportId = viewportStack.reduce<number | null>((top, entry) => entry.active ? entry.id : top, null);

    const renderState = useMemo<ToastRenderState>(() => ({
        toast,
        interactionBlocked,
        runToastAction,
        opacity,
        translateX,
        translateY,
        panHandlers: panResponder.panHandlers,
        showToast,
        dismissToast,
        topViewportId,
        registerViewport,
        unregisterViewport,
        bottomOffset,
        setBottomOffset,
    }), [bottomOffset, dismissToast, interactionBlocked, opacity, panResponder, registerViewport, runToastAction, showToast, toast, topViewportId, translateX, translateY, unregisterViewport]);

    return (
        <ToastContext.Provider value={value}>
            <ToastRenderContext.Provider value={renderState}>
                <ToastDockProvider>
                    {children}
                    {topViewportId === null && <ToastOverlay respectBottomOffset />}
                </ToastDockProvider>
            </ToastRenderContext.Provider>
        </ToastContext.Provider>
    );
}

function ToastOverlay({ respectBottomOffset = false }: { respectBottomOffset?: boolean }) {
    const renderState = useContext(ToastRenderContext);
    const insets = useSafeAreaInsets();
    const tc = useThemeColors();
    const reduced = useReducedMotion();
    const dock = useToastDockHeight();
    const opacity = renderState?.opacity;
    const translateX = renderState?.translateX;
    const translateY = renderState?.translateY;
    const motion = useAnimatedStyle(() => {
        const y = translateY?.value ?? 0;
        return {
            opacity: opacity?.value ?? 0,
            transform: reduced ? [] : [{ translateX: translateX?.value ?? 0 }, { translateY: y }, { scale: 1 - y / 360 }],
        };
    });
    if (!renderState?.toast) return null;
    const { toast, panHandlers, interactionBlocked, runToastAction } = renderState;
    // The registered offset (tab bar height) already contains the bottom safe
    // area; modal viewports have no tab bar, so they keep the plain inset.
    const bottomOffset = Math.max(dock, respectBottomOffset ? renderState.bottomOffset : 0);
    const paddingBottom = bottomOffset > 0
        ? bottomOffset + 12
        : Math.max(insets.bottom, 16) + 16;

    const accentColor = toast.tone === 'success'
        ? tc.success
        : toast.tone === 'warning'
            ? tc.warning
            : toast.tone === 'error'
                ? tc.danger
                : tc.tint;

    return (
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            <View
                pointerEvents="box-none"
                style={[
                    styles.viewport,
                    { paddingBottom },
                ]}
            >
                <Animated.View
                    testID={TOAST_SWIPE_TARGET_TEST_ID}
                    pointerEvents={interactionBlocked ? 'none' : 'auto'}
                    accessibilityElementsHidden={interactionBlocked}
                    importantForAccessibility={interactionBlocked ? 'no-hide-descendants' : 'auto'}
                    {...panHandlers}
                    style={[
                        styles.toast,
                        {
                            backgroundColor: tc.cardBg,
                            borderColor: tc.border,
                        },
                        motion,
                    ]}
                >
                    <View style={[styles.accent, { backgroundColor: accentColor }]} />
                    <View style={styles.content}>
                        {toast.title ? (
                            <Text style={[styles.title, { color: tc.text }]} numberOfLines={2}>
                                {toast.title}
                            </Text>
                        ) : null}
                        <Text style={[styles.message, { color: tc.secondaryText }]} numberOfLines={toast.actionLabel ? 4 : 5}>
                            {toast.message}
                        </Text>
                    </View>
                    {toast.actionLabel ? (
                        <AppPressable
                            accessibilityRole="button"
                            disabled={interactionBlocked}
                            accessibilityState={{ disabled: interactionBlocked }}
                            onPress={() => runToastAction(toast.id)}
                            style={[styles.actionButton, { backgroundColor: tc.tint + '21' }]}
                        >
                            <Text style={[styles.actionLabel, { color: tc.tint }]}>
                                {toast.actionLabel}
                            </Text>
                        </AppPressable>
                    ) : null}
                </Animated.View>
            </View>
        </View>
    );
}

// Mount inside a native <Modal>'s content so toasts fired while the modal is
// open render above it instead of behind the modal window. The most recently
// opened active modal wins; the root overlay takes over when none is active.
export function ToastViewport() {
    const renderState = useContext(ToastRenderContext);
    const navigation = useContext(NavigationContext);
    const idRef = useRef<number | null>(null);
    if (idRef.current === null) {
        idRef.current = nextViewportId++;
    }
    const id = idRef.current;
    const registerViewport = renderState?.registerViewport;
    const unregisterViewport = renderState?.unregisterViewport;

    // A navigation helper can change identity while this modal remains mounted.
    // Remove its priority slot only on unmount, not when rebinding listeners.
    useEffect(() => () => unregisterViewport?.(id), [id, unregisterViewport]);

    useEffect(() => {
        if (!registerViewport) return undefined;
        registerViewport(id, navigation?.isFocused() ?? true);
        // Native-stack retains (and can freeze) blurred route trees. Subscribe
        // directly so blur releases ownership even without a viewport rerender.
        // Global native modals outside a screen's NavigationContext stay active.
        const unsubscribeFocus = navigation?.addListener('focus', () => registerViewport(id, true));
        const unsubscribeBlur = navigation?.addListener('blur', () => registerViewport(id, false));
        return () => {
            unsubscribeFocus?.();
            unsubscribeBlur?.();
        };
    }, [id, navigation, registerViewport]);

    if (!renderState || renderState.topViewportId !== id) return null;
    return <ToastOverlay />;
}

// Mount where a persistent bottom bar lives (the tabs layout) so root-overlay
// toasts render above the bar instead of covering it (#1044). Pass the bar's
// full height including its safe-area inset.
export function useToastBottomOffset(offset: number) {
    const renderState = useContext(ToastRenderContext);
    const setBottomOffset = renderState?.setBottomOffset;
    const navigation = useContext(NavigationContext);
    useEffect(() => {
        if (!setBottomOffset) return undefined;
        setBottomOffset(navigation?.isFocused() === false ? 0 : offset);
        const focus = navigation?.addListener('focus', () => setBottomOffset(offset));
        const blur = navigation?.addListener('blur', () => setBottomOffset(0));
        return () => { focus?.(); blur?.(); setBottomOffset(0); };
    }, [navigation, offset, setBottomOffset]);
}

export function useToast(): ToastContextValue {
    const ctx = useContext(ToastContext);
    if (!ctx) {
        throw new Error('useToast must be used within a ToastProvider');
    }
    return ctx;
}

const styles = StyleSheet.create({
    viewport: {
        ...StyleSheet.absoluteFillObject,
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingHorizontal: 16,
    },
    toast: {
        width: '100%',
        maxWidth: 520,
        minHeight: 56,
        borderRadius: 22,
        borderWidth: 1,
        paddingVertical: 14,
        paddingLeft: 16,
        paddingRight: 14,
        flexDirection: 'row',
        alignItems: 'center',
        shadowColor: '#000000',
        shadowOpacity: 0.18,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 10 },
        elevation: 10,
    },
    accent: {
        width: 4,
        alignSelf: 'stretch',
        borderRadius: 999,
        marginRight: 12,
    },
    content: {
        flex: 1,
        gap: 3,
    },
    title: {
        fontSize: 15,
        fontWeight: '700',
    },
    message: {
        fontSize: 13,
        lineHeight: 18,
    },
    actionButton: {
        borderRadius: 22,
        marginLeft: 12,
        minWidth: 44,
        minHeight: 44,
        paddingHorizontal: 10,
        paddingVertical: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    actionLabel: {
        fontSize: 13,
        fontWeight: '700',
    },
});
