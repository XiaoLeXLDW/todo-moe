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
    // The editor can outlive its ScrollView. Keep the mount offset stable
    // through a swipe, and isolate native events from previous openings.
    const [firstTab] = useState(editTab);
    const initialTab = openingTab ?? firstTab;
    const session = useMemo(() => {
        const x = getTaskEditTabOffset(initialTab, getInitialWindowWidth());
        return { taskId, sessionId, visible, initialContentOffset: { x, y: 0 }, scrollX: new Animated.Value(x) };
    }, [initialTab, sessionId, taskId, visible]);
    const { initialContentOffset, scrollX } = session;
    // Connect the event and indicator together on the first gesture. Keep the
    // native graph intact between gestures: detaching its last interpolation
    // drops the value node that the ScrollView event still points at.
    const [pagingSession, setPagingSession] = useState<typeof session>();
    const isUserPaging = pagingSession === session && !reducedMotion && !isMarkdownOverlayOpen;
    const handleScroll = useMemo(() => isUserPaging ? Animated.event(
        [{ nativeEvent: { contentOffset: { x: scrollX } } }],
        { useNativeDriver: true }
    ) : undefined, [isUserPaging, scrollX]);
    const scrollRef = useRef<ScrollView | null>(null);
    // A route can replace the task inside a window that has already entered.
    // Never let a queued transition warm a different opening of the same task.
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
    const pendingMotion = useRef<TaskEditTab | 'drag' | null>(null);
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
            pendingMotion.current = null;
            return;
        }
        // A press or swipe already positioned the native pager. Calibrate only
        // when it opens, its geometry changes, or the editor resets the task.
        const previous = position.current;
        if (previous?.tab === editTab && previous.session === session
            && previous.containerWidth === containerWidth && previous.reducedMotion === reducedMotion) return;
        pendingMotion.current = null;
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
        if (!visible || isMarkdownOverlayOpen || position.current?.session !== session || position.current.tab === mode) return;
        preparePages();
        if (!reducedMotion) {
            requestMotionFrames(360);
            pendingMotion.current = mode;
            setPagingSession(session);
        }
        if (mode === 'view') Keyboard.dismiss();
        rememberPosition(mode);
        setEditTab(mode);
        scrollToTab(mode, !reducedMotion);
    }, [isMarkdownOverlayOpen, preparePages, reducedMotion, rememberPosition, scrollToTab, session, setEditTab, visible]);

    const handleContainerLayout = useCallback((event: LayoutChangeEvent) => {
        const nextWidth = Math.round(event.nativeEvent.layout.width);
        if (Number.isFinite(nextWidth) && nextWidth > 0 && nextWidth !== containerWidth) {
            setContainerWidth(nextWidth);
        }
    }, [containerWidth]);

    const handleScrollBeginDrag = useCallback(() => {
        if (!visible || isMarkdownOverlayOpen || reducedMotion || position.current?.session !== session) return;
        pendingMotion.current = 'drag';
        setPagingSession(session);
        preparePages();
        requestMotionFrames(480);
    }, [isMarkdownOverlayOpen, preparePages, reducedMotion, session, visible]);
    const handleMomentumScrollEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (!containerWidth || !visible || isMarkdownOverlayOpen || reducedMotion) return;
        const motion = pendingMotion.current;
        if (!motion || position.current?.session !== session) return;
        const offsetX = event.nativeEvent.contentOffset.x;
        // A superseded smooth scroll can finish after the opposite tab was tapped.
        if (motion !== 'drag' && Math.abs(offsetX - getTaskEditTabOffset(motion, containerWidth)) > 1) return;
        pendingMotion.current = null;
        const target = offsetX >= containerWidth * 0.5 ? 'view' : 'task';
        rememberPosition(target);
        setEditTab(target);
    }, [containerWidth, isMarkdownOverlayOpen, reducedMotion, rememberPosition, session, setEditTab, visible]);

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
        isUserPaging,
        modalEntered: prepared?.session === session && prepared.entered,
        pagesPrepared: prepared?.session === session,
        reducedMotion,
        registerScrollTaskFormToEnd,
        scrollRef,
        scrollX,
    };
}
