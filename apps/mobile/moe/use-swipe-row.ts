import { useContext, useEffect, type RefObject } from 'react';
import { NavigationContext } from '@react-navigation/core';
import type { Swipeable } from 'react-native-gesture-handler';
import { requestMotionFrames } from './frame-rate';

type Row = RefObject<Swipeable | null>;

// Only the open row owns a blur listener. Other rows need no state updates
// when a rail opens or closes, even in a long virtualized list.
let open: { row: Row; unsubscribe?: () => void } | undefined;

function release(row: Row) {
    if (open?.row !== row) return;
    open.unsubscribe?.();
    open = undefined;
}

export function closeOpenSwipe() {
    if (!open) return;
    const { row } = open;
    release(row);
    row.current?.close();
}

export function useSwipeRow(row: Row, disabled = false) {
    const navigation = useContext(NavigationContext);
    useEffect(() => {
        if (disabled && open?.row === row) closeOpenSwipe();
    }, [disabled, row]);
    useEffect(() => () => release(row), [row]);

    const followDrag = () => { if (!disabled) requestMotionFrames(550); };
    return {
        // Give a vertical drag to the scroll view before it can reveal actions.
        failOffsetY: [-16, 16] as [number, number],
        onSwipeableOpenStartDrag: followDrag,
        onSwipeableCloseStartDrag: followDrag,
        onBegan() {
            if (open?.row !== row) closeOpenSwipe();
        },
        onSwipeableWillOpen() {
            if (disabled || !row.current || open?.row === row) return;
            closeOpenSwipe();
            open = { row, unsubscribe: navigation?.addListener('blur', () => {
                if (open?.row === row) closeOpenSwipe();
            }) };
        },
        onSwipeableWillClose() {
            release(row);
        },
    };
}
