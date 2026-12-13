import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
    Animated,
    Keyboard,
    type LayoutChangeEvent,
    type NativeScrollEvent,
    type NativeSyntheticEvent,
    type ScrollView,
} from 'react-native';

import { useReducedMotion } from '../../hooks/use-reduced-motion';
import { requestMotionFrames } from '../../moe/frame-rate';
import type { TaskEditTab } from './use-task-edit-state';
import {
    getInitialWindowWidth,
    getTaskEditTabOffset,
    syncTaskEditPagerPosition,
} from './task-edit-modal.utils';

type TaskEditPagerParams = {
    editTab: TaskEditTab;
    openingTab?: TaskEditTab;
    isMarkdownOverlayOpen: boolean;
    setEditTab: React.Dispatch<React.SetStateAction<TaskEditTab>>;
    sessionId?: number;
    taskId?: string;
    visible: boolean;
};

export function useTaskEditPager({
    editTab,
    openingTab,
    isMarkdownOverlayOpen,
    setEditTab,
    sessionId,
    taskId,
    visible,
}: TaskEditPagerParams) {
    const [containerWidth, setContainerWidth] = useState(getInitialWindowWidth);
    const reducedMotion = useReducedMotion();
    // Native ScrollView consumes contentOffset on mount. A retained editor
    // may open on a different tab next time, but taps must not reset a swipe.
    const [firstTab] = useState(editTab);
    const initialContentOffset = useMemo(() => ({
        x: getTaskEditTabOffset(openingTab ?? firstTab, getInitialWindowWidth()), y: 0,
    }), [firstTab, openingTab]);
    const [scrollX] = useState(() => new Animated.Value(initialContentOffset.x));
    const handleScroll = useMemo(() => Animated.event(
        [{ nativeEvent: { contentOffset: { x: scrollX } } }],
        { useNativeDriver: true }
    ), [scrollX]);
    const scrollRef = useRef<ScrollView | null>(null);
    // A route can replace the task inside a window that has already entered.
    // Never let a queued transition warm a different opening of the same task.
    const session = useMemo(() => ({ taskId, sessionId, visible }), [taskId, sessionId, visible]);
    const [prepared, setPrepared] = useState<{ session: typeof session; entered: boolean }>();
    const windowEntered = useRef(false);
    const preloadFrame = useRef<number | null>(null);
    const preparePages = useCallback(() => {
        if (session.visible) setPrepared(current => current?.session === session ? current : { session, entered: false });
    }, [session]);
    const handleDidEnter = useCallback(() => {
        if (!session.visible || preloadFrame.current !== null) return;
        windowEntered.current = true;
        preloadFrame.current = requestAnimationFrame(() => {
            preloadFrame.current = null;
            React.startTransition(() => setPrepared({ session, entered: true }));
        });
    }, [session]);
    useLayoutEffect(() => {
        if (!visible) windowEntered.current = false;
        else if (windowEntered.current) handleDidEnter();
        return () => {
            if (preloadFrame.current !== null) cancelAnimationFrame(preloadFrame.current);
            preloadFrame.current = null;
        };
    }, [handleDidEnter, visible]);
    const pendingPress = useRef<TaskEditTab | null>(null);
    const position = useRef<{ tab: TaskEditTab; session: typeof session; containerWidth: number; reducedMotion: boolean } | null>(null);
    const scrollTaskFormToEnd = useRef<((targetInput?: number | string) => void) | null>(null);
    const lastFocusedInputRef = useRef<number | string | undefined>(undefined);
    const pendingScrollTaskFormTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // True between a real input focus and the keyboard actually opening. While set, a
    // transient handleInputFocus(undefined) — e.g. the description's caret-placement
    // selection change — must not discard the focus target we still need to scroll to (#921).
    const focusScrollPendingRef = useRef(false);

    const registerScrollTaskFormToEnd = useCallback((handler: ((targetInput?: number | string) => void) | null) => {
        scrollTaskFormToEnd.current = handler;
    }, []);

    const scrollToTab = useCallback((mode: TaskEditTab, animated = true) => {
        const node = scrollRef.current as unknown as {
            scrollTo?: (options: { x: number; animated?: boolean }) => void;
            getNode?: () => { scrollTo?: (options: { x: number; animated?: boolean }) => void };
        } | null;
        syncTaskEditPagerPosition({
            mode,
            containerWidth,
            scrollValue: scrollX,
            scrollNode: node,
            animated,
        });
    }, [containerWidth, scrollX]);

    const rememberPosition = useCallback((tab: TaskEditTab) => {
        position.current = { tab, session, containerWidth, reducedMotion };
    }, [containerWidth, reducedMotion, session]);

    useLayoutEffect(() => {
        if (!visible || !containerWidth || isMarkdownOverlayOpen) {
            position.current = null;
            pendingPress.current = null;
            return;
        }
        // A press or swipe already positioned the native pager. Calibrate only
        // when it opens, its geometry changes, or the editor resets the task.
        const previous = position.current;
        if (previous?.tab === editTab && previous.session === session
            && previous.containerWidth === containerWidth && previous.reducedMotion === reducedMotion) return;
        pendingPress.current = null;
        rememberPosition(editTab);
        scrollToTab(editTab, false);
    }, [containerWidth, editTab, isMarkdownOverlayOpen, reducedMotion, rememberPosition, scrollToTab, session, visible]);

    useEffect(() => () => {
        lastFocusedInputRef.current = undefined;
        focusScrollPendingRef.current = false;
        if (pendingScrollTaskFormTimerRef.current) {
            clearTimeout(pendingScrollTaskFormTimerRef.current);
            pendingScrollTaskFormTimerRef.current = null;
        }
    }, [session]);

    useEffect(() => {
        if (isMarkdownOverlayOpen) return;
        if (!visible) return;
        if (typeof Keyboard?.addListener !== 'function') return;

        const handleKeyboardShow = () => {
            if (pendingScrollTaskFormTimerRef.current) {
                clearTimeout(pendingScrollTaskFormTimerRef.current);
                pendingScrollTaskFormTimerRef.current = null;
            }
            if (lastFocusedInputRef.current !== undefined) {
                scrollTaskFormToEnd.current?.(lastFocusedInputRef.current);
            }
            focusScrollPendingRef.current = false;
        };
        const handleKeyboardHide = () => {
            focusScrollPendingRef.current = false;
        };
        const showListener = Keyboard.addListener('keyboardDidShow', handleKeyboardShow);
        const hideListener = Keyboard.addListener('keyboardDidHide', handleKeyboardHide);
        return () => {
            showListener.remove();
            hideListener.remove();
        };
    }, [isMarkdownOverlayOpen, visible]);

    const handleInputFocus = useCallback((targetInput?: number | string) => {
        if (targetInput === undefined && focusScrollPendingRef.current) {
            // The just-focused input is still waiting for the keyboard to open before it
            // can be scrolled into view; ignore this transient clear so the target and its
            // pending scroll survive until keyboardDidShow (#921).
            return;
        }
        if (pendingScrollTaskFormTimerRef.current) {
            clearTimeout(pendingScrollTaskFormTimerRef.current);
            pendingScrollTaskFormTimerRef.current = null;
        }
        lastFocusedInputRef.current = targetInput;
        if (targetInput === undefined) {
            focusScrollPendingRef.current = false;
            return;
        }
        focusScrollPendingRef.current = true;
        pendingScrollTaskFormTimerRef.current = setTimeout(() => {
            scrollTaskFormToEnd.current?.(targetInput);
            pendingScrollTaskFormTimerRef.current = null;
        }, 140);
    }, []);

    const handleTabPress = useCallback((mode: TaskEditTab) => {
        if (!visible || isMarkdownOverlayOpen || position.current?.tab === mode) return;
        preparePages();
        if (!reducedMotion) requestMotionFrames(360);
        if (mode === 'view') Keyboard.dismiss();
        pendingPress.current = reducedMotion ? null : mode;
        rememberPosition(mode);
        setEditTab(mode);
        scrollToTab(mode, !reducedMotion);
    }, [isMarkdownOverlayOpen, preparePages, reducedMotion, rememberPosition, scrollToTab, setEditTab, visible]);

    const handleContainerLayout = useCallback((event: LayoutChangeEvent) => {
        const nextWidth = Math.round(event.nativeEvent.layout.width);
        if (Number.isFinite(nextWidth) && nextWidth > 0 && nextWidth !== containerWidth) {
            setContainerWidth(nextWidth);
        }
    }, [containerWidth]);

    const handleScrollBeginDrag = useCallback(() => {
        pendingPress.current = null;
        preparePages();
        if (!reducedMotion) requestMotionFrames(480);
    }, [preparePages, reducedMotion]);
    const handleMomentumScrollEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (!containerWidth || !visible || isMarkdownOverlayOpen || reducedMotion) return;
        const offsetX = event.nativeEvent.contentOffset.x;
        // A superseded smooth scroll can finish after the opposite tab was tapped.
        if (pendingPress.current && Math.abs(offsetX - getTaskEditTabOffset(pendingPress.current, containerWidth)) > 1) return;
        pendingPress.current = null;
        const target = offsetX >= containerWidth * 0.5 ? 'view' : 'task';
        rememberPosition(target);
        setEditTab(target);
    }, [containerWidth, isMarkdownOverlayOpen, reducedMotion, rememberPosition, setEditTab, visible]);

    return {
        containerWidth,
        handleContainerLayout,
        handleInputFocus,
        handleMomentumScrollEnd,
        handleScroll,
        handleScrollBeginDrag,
        handleDidEnter,
        handleTabPress,
        initialContentOffset,
        modalEntered: prepared?.session === session && prepared.entered,
        pagesPrepared: prepared?.session === session,
        reducedMotion,
        registerScrollTaskFormToEnd,
        scrollRef,
        scrollX,
    };
}
