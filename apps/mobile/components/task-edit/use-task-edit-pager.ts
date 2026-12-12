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
import type { TaskEditTab } from './use-task-edit-state';
import {
    getInitialWindowWidth,
    getTaskEditTabOffset,
    syncTaskEditPagerPosition,
} from './task-edit-modal.utils';

type TaskEditPagerParams = {
    editTab: TaskEditTab;
    isMarkdownOverlayOpen: boolean;
    setEditTab: React.Dispatch<React.SetStateAction<TaskEditTab>>;
    taskId?: string;
    visible: boolean;
};

export function useTaskEditPager({
    editTab,
    isMarkdownOverlayOpen,
    setEditTab,
    taskId,
    visible,
}: TaskEditPagerParams) {
    const [containerWidth, setContainerWidth] = useState(getInitialWindowWidth);
    const reducedMotion = useReducedMotion();
    const [initialContentOffset] = useState(() => ({ x: getTaskEditTabOffset(editTab, containerWidth), y: 0 }));
    const [scrollX] = useState(() => new Animated.Value(initialContentOffset.x));
    const handleScroll = useMemo(() => Animated.event(
        [{ nativeEvent: { contentOffset: { x: scrollX } } }],
        { useNativeDriver: true }
    ), [scrollX]);
    const scrollRef = useRef<ScrollView | null>(null);
    const pendingPress = useRef<TaskEditTab | null>(null);
    const position = useRef<{ tab: TaskEditTab; taskId?: string; containerWidth: number; reducedMotion: boolean } | null>(null);
    const [scrollTaskFormToEnd, setScrollTaskFormToEnd] = useState<((targetInput?: number | string) => void) | null>(null);
    const lastFocusedInputRef = useRef<number | string | undefined>(undefined);
    const pendingScrollTaskFormTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // True between a real input focus and the keyboard actually opening. While set, a
    // transient handleInputFocus(undefined) — e.g. the description's caret-placement
    // selection change — must not discard the focus target we still need to scroll to (#921).
    const focusScrollPendingRef = useRef(false);

    const registerScrollTaskFormToEnd = useCallback((handler: ((targetInput?: number | string) => void) | null) => {
        setScrollTaskFormToEnd(() => handler);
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
        position.current = { tab, taskId, containerWidth, reducedMotion };
    }, [containerWidth, reducedMotion, taskId]);

    useLayoutEffect(() => {
        if (!visible || !containerWidth || isMarkdownOverlayOpen) {
            position.current = null;
            pendingPress.current = null;
            return;
        }
        // A press or swipe already positioned the native pager. Calibrate only
        // when it opens, its geometry changes, or the editor resets the task.
        const previous = position.current;
        if (previous?.tab === editTab && previous.taskId === taskId
            && previous.containerWidth === containerWidth && previous.reducedMotion === reducedMotion) return;
        pendingPress.current = null;
        rememberPosition(editTab);
        scrollToTab(editTab, false);
    }, [containerWidth, editTab, isMarkdownOverlayOpen, reducedMotion, rememberPosition, scrollToTab, taskId, visible]);

    useEffect(() => () => {
        if (pendingScrollTaskFormTimerRef.current) {
            clearTimeout(pendingScrollTaskFormTimerRef.current);
            pendingScrollTaskFormTimerRef.current = null;
        }
    }, []);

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
                scrollTaskFormToEnd?.(lastFocusedInputRef.current);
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
    }, [isMarkdownOverlayOpen, scrollTaskFormToEnd, visible]);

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
            scrollTaskFormToEnd?.(targetInput);
            pendingScrollTaskFormTimerRef.current = null;
        }, 140);
    }, [scrollTaskFormToEnd]);

    const handleTabPress = useCallback((mode: TaskEditTab) => {
        if (!visible || isMarkdownOverlayOpen || position.current?.tab === mode) return;
        if (mode === 'view') Keyboard.dismiss();
        pendingPress.current = reducedMotion ? null : mode;
        rememberPosition(mode);
        setEditTab(mode);
        scrollToTab(mode, !reducedMotion);
    }, [isMarkdownOverlayOpen, reducedMotion, rememberPosition, scrollToTab, setEditTab, visible]);

    const handleContainerLayout = useCallback((event: LayoutChangeEvent) => {
        const nextWidth = event.nativeEvent.layout.width;
        if (Number.isFinite(nextWidth) && nextWidth > 0 && nextWidth !== containerWidth) {
            setContainerWidth(nextWidth);
        }
    }, [containerWidth]);

    const handleScrollBeginDrag = useCallback(() => { pendingPress.current = null; }, []);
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
        handleTabPress,
        initialContentOffset,
        reducedMotion,
        registerScrollTaskFormToEnd,
        scrollRef,
        scrollX,
    };
}
