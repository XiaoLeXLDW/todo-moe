import React, { useLayoutEffect, useRef } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Star } from 'lucide-react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { cubicRelease } from '@/moe/completion-motion';
import { requestMotionFrames } from '@/moe/frame-rate';
import { MOE_VISUAL } from '@/moe/visual-system';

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
    const previous = useRef(focused);
    useLayoutEffect(() => { previous.current = focused; }, [focused]);
    // Most visible rows are unstarred. They need neither two shared values
    // nor a reduced-motion subscription until they can actually animate.
    if (!focused) {
        return <Star pointerEvents="none" size={size} color={inactiveColor} fill="transparent"
            strokeWidth={2} style={[style, { opacity: disabled ? 0.3 : 0.6 }]} />;
    }
    return <LitStar enter={!previous.current} disabled={disabled} size={size} style={style} />;
}

function LitStar({ enter, disabled, size, style }: Pick<FocusStarIconProps, 'disabled' | 'size' | 'style'> & { enter: boolean }) {
    const reduced = useReducedMotion();
    const pending = useRef(enter);
    const scale = useSharedValue(1);
    const tilt = useSharedValue(0);
    useLayoutEffect(() => {
        const lit = pending.current;
        pending.current = false;
        if (!lit || reduced || disabled) {
            scale.value = 1;
            tilt.value = 0;
            return;
        }
        requestMotionFrames(360);
        const spring = MOE_VISUAL.motion.controlSpring;
        const launch = { duration: 78, easing: cubicRelease };
        scale.value = withSequence(withTiming(1.2, launch), withSpring(1, spring));
        tilt.value = withSequence(withTiming(18, launch), withSpring(0, spring));
    }, [disabled, reduced, scale, tilt]);
    const pulse = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }, { rotate: `${tilt.value}deg` }],
    }));
    return (
        <Animated.View pointerEvents="none" style={[style, !reduced && pulse]}>
            <Star size={size} color={FOCUS_STAR_COLOR} fill={FOCUS_STAR_COLOR} strokeWidth={2} />
        </Animated.View>
    );
}
