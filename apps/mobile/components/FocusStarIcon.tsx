import React, { useLayoutEffect, useRef } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Star } from 'lucide-react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { cubicRelease } from '@/moe/completion-motion';
import { requestMotionFrames } from '@/moe/frame-rate';

export const FOCUS_STAR_COLOR = '#F59E0B';

type FocusStarIconProps = {
    disabled?: boolean;
    focused: boolean;
    inactiveColor: string;
    size?: number;
    style?: StyleProp<ViewStyle>;
};

export function FocusStarIcon({
    disabled = false,
    focused,
    inactiveColor,
    size = 22,
    style,
}: FocusStarIconProps) {
    const reduced = useReducedMotion();
    const previous = useRef(focused);
    const scale = useSharedValue(1);
    const tilt = useSharedValue(0);
    useLayoutEffect(() => {
        const lit = focused && !previous.current;
        previous.current = focused;
        if (!lit || reduced || disabled) {
            scale.value = 1;
            tilt.value = 0;
            return;
        }
        requestMotionFrames(390);
        const spring = { damping: 13, stiffness: 315, mass: 0.55 };
        const launch = { duration: 92, easing: cubicRelease };
        scale.value = 0.7;
        scale.value = withSequence(withTiming(1.28, launch), withSpring(1, spring));
        tilt.value = withSequence(withTiming(18, launch), withSpring(0, spring));
    }, [disabled, focused, reduced, scale, tilt]);
    const pulse = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }, { rotate: `${tilt.value}deg` }],
    }));
    return (
        <Animated.View pointerEvents="none" style={[style, !reduced && pulse]}>
            <Star
                size={size}
                color={focused ? FOCUS_STAR_COLOR : inactiveColor}
                fill={focused ? FOCUS_STAR_COLOR : 'transparent'}
                strokeWidth={2}
                style={{ opacity: focused ? 1 : disabled ? 0.3 : 0.6 }}
            />
        </Animated.View>
    );
}
