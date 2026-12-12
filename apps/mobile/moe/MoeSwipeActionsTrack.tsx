import React, { useEffect, useRef } from 'react';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { moeHaptic } from './haptics';
import { Animated as NativeAnimated, StyleSheet } from 'react-native';

export const MOE_SWIPE_FRICTION = 1.25;
export const MOE_SWIPE_OPEN_THRESHOLD = 72;
export const MOE_SWIPE_DRAG_OFFSET = 28;

type SwipeActionsTrackProps = {
    progress: NativeAnimated.AnimatedInterpolation<number>;
    dragX?: NativeAnimated.AnimatedInterpolation<number>;
    rowMarginBottom?: number;
    children: React.ReactNode;
};

export function MoeSwipeActionsTrack({ progress, dragX, rowMarginBottom, children }: SwipeActionsTrackProps) {
    const reduced = useReducedMotion();
    const ticked = useRef(false);
    useEffect(() => {
        if (!dragX) return;
        const subscription = dragX.addListener(({ value }) => {
            if (value >= -3) ticked.current = false;
            if (value > -MOE_SWIPE_OPEN_THRESHOLD || ticked.current) return;
            ticked.current = true;
            moeHaptic('selectionTick');
        });
        return () => dragX.removeListener(subscription);
    }, [dragX]);
    return (
        <NativeAnimated.View style={[moeSwipeActionStyles.track,
            rowMarginBottom !== undefined && { marginBottom: rowMarginBottom }]}>
            {React.Children.map(React.Children.toArray(children), (child, index) => {
                const onset = Math.min(index * 0.14, 0.4);
                const curve = (outputRange: number[]) => progress.interpolate({
                    inputRange: [onset, 0.58, 0.84, 1], outputRange, extrapolate: 'clamp',
                });
                return <NativeAnimated.View style={{ flexDirection: 'row',
                    opacity: curve([0, 0.85, 1, 1]),
                    transform: reduced ? [] : [
                        { translateX: curve([index === 0 ? 16 : 24, 4, 0.5, 0]) },
                        { scale: curve([0.90, 0.99, 1.015, 1]) },
                    ],
                }}>{child}</NativeAnimated.View>;
            })}
        </NativeAnimated.View>
    );
}

export const moeSwipeActionStyles = StyleSheet.create({
    track: {
        alignSelf: 'stretch',
        flexDirection: 'row',
        gap: 8,
        marginBottom: 6,
        marginLeft: 8,
    },
    secondary: {
        justifyContent: 'center',
        alignItems: 'center',
        alignSelf: 'stretch',
        width: 78,
        borderRadius: 17,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: '#FFFFFF38',
        gap: 4,
    },
    destructive: {
        backgroundColor: '#B91C1C',
        justifyContent: 'center',
        alignItems: 'center',
        alignSelf: 'stretch',
        width: 78,
        borderRadius: 17,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: '#FFFFFF38',
        gap: 4,
    },
    compact: { width: 68 },
    label: {
        color: '#FFFFFF',
        fontWeight: '600',
        fontSize: 12,
    },
});
