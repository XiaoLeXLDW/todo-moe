import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, type GestureResponderEvent, type PressableProps, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useThemeTokens } from '../hooks/use-theme-tokens';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { resolveMoeMotion } from '../moe/preference-model';
import { cubicRelease } from '../moe/completion-motion';
import { requestMotionFrames } from '../moe/frame-rate';
import { useMoePreferences } from '../moe/preferences';
import { MOE_VISUAL } from '../moe/visual-system';

type AppPressableProps = PressableProps & {
    layout?: React.ComponentProps<typeof AnimatedPressable>['layout'];
    /** Fixed-layout task rows keep their press overlay while the pointer starts a selection. */
    scaleOnPress?: boolean;
    /** Bleed is reserved for full-width rows inside a clipped menu. */
    pressShape?: 'auto' | 'pill' | 'bleed' | 'none';
    /** Overlay color while pressed; defaults to a theme-aware dim layer. Useful
     *  on saturated backgrounds (e.g. swipe action buttons) that need a fixed
     *  darkening regardless of theme. */
    pressedColor?: string;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const cornerKeys = [
    'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius',
    'borderTopStartRadius', 'borderTopEndRadius', 'borderBottomStartRadius', 'borderBottomEndRadius',
    'borderStartStartRadius', 'borderStartEndRadius', 'borderEndStartRadius', 'borderEndEndRadius',
] as const;

function pressCorners(style: ViewStyle | undefined, shape: AppPressableProps['pressShape']): ViewStyle | null {
    if (shape === 'none') return null;
    if (shape === 'bleed') return { borderRadius: 0 };
    if (shape === 'pill') return { borderRadius: MOE_VISUAL.pillRadius };
    // Split chips can have a square seam on one side. Keep logical corners
    // intact so RN can resolve them using the active layout direction.
    const corners: ViewStyle = {};
    let rounded = false;
    if (style) {
        for (const key of cornerKeys) {
            const radius = style[key];
            if (radius == null) continue;
            corners[key] = radius;
            if (radius) rounded = true;
        }
    }
    if (style?.borderRadius) corners.borderRadius = style.borderRadius;
    else if (!rounded) return { borderRadius: MOE_VISUAL.controlRadius };
    return corners;
}

/**
 * The app's standard `Pressable`: every theme gets visible press feedback
 * (#818). Material 3 on Android keeps its ripple; everywhere else a pressed
 * overlay dims the control. The overlay is a separate layer instead of a
 * background swap so controls layered above other colors (task rows over
 * swipe actions) never flash what's underneath while pressed.
 */
export function AppPressable({
    style, children, pressedColor, pressShape = 'auto', scaleOnPress = pressShape !== 'bleed' && pressShape !== 'none',
    onPressIn, onPressOut, onPress, ...rest
}: AppPressableProps) {
    const { isMaterial, state, isDark } = useThemeTokens();
    const reducedMotion = useReducedMotion();
    const preferences = useMoePreferences();
    const motion = resolveMoeMotion(preferences.motion, reducedMotion);
    const [pressed, setPressed] = useState(false);
    const needsPressed = typeof style === 'function' || typeof children === 'function';
    const held = useRef(false);
    const pressure = useSharedValue(0);
    const hasRipple = pressShape !== 'none' && isMaterial && Boolean(state.rippleColor);
    // android_ripple is inert off Android, so the overlay covers those cases.
    const rippleHandlesFeedback = hasRipple && Platform.OS === 'android';
    const overlayColor = pressedColor
        ?? (isMaterial
            ? state.stateLayerColor('pressed')
            : isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(0, 0, 0, 0.08)');
    const resolvedStyle = typeof style === 'function' ? style({ pressed }) : style;
    const flattenedStyle = StyleSheet.flatten(resolvedStyle);
    const corners = pressCorners(flattenedStyle, pressShape);
    const transforms = Array.isArray(flattenedStyle?.transform) ? flattenedStyle.transform : [];
    const depth = scaleOnPress ? 1 - motion.pressScale : 0;
    const scaleStyle = useAnimatedStyle(() => ({
        transform: [...transforms, { scale: 1 - depth * pressure.value }],
    }));
    const overlayStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, pressure.value)) }));

    const handlePressIn = useCallback((event: GestureResponderEvent) => {
        held.current = true;
        if (!motion.reduced) requestMotionFrames(MOE_VISUAL.motion.pressMs + 100);
        pressure.value = motion.reduced ? 1 : withTiming(1, { duration: MOE_VISUAL.motion.pressMs, easing: cubicRelease });
        if (needsPressed) setPressed(true);
        onPressIn?.(event);
    }, [motion.reduced, needsPressed, onPressIn, pressure]);
    // Short taps can deliver onPress before RN's minimum press duration
    // expires. Release the visual once, without delaying the actual action.
    const release = useCallback(() => {
        if (!held.current) return;
        held.current = false;
        if (!motion.reduced) requestMotionFrames(300);
        pressure.value = motion.reduced ? 0 : withSpring(0, MOE_VISUAL.motion.controlSpring);
        if (needsPressed) setPressed(false);
    }, [motion.reduced, needsPressed, pressure]);
    const handlePressOut = useCallback((event: GestureResponderEvent) => {
        release();
        onPressOut?.(event);
    }, [onPressOut, release]);
    const handlePress = useCallback((event: GestureResponderEvent) => {
        release();
        onPress?.(event);
    }, [onPress, release]);

    useEffect(() => {
        if (rest.disabled) release();
    }, [release, rest.disabled]);

    return (
        <AnimatedPressable
            unstable_pressDelay={0}
            android_ripple={hasRipple ? { color: state.rippleColor } : undefined}
            style={[resolvedStyle, rippleHandlesFeedback && corners, scaleStyle]}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            onPress={onPress ? handlePress : undefined}
            {...rest}
        >
            {typeof children === 'function' ? children({ pressed }) : children}
            {corners && !rippleHandlesFeedback ? (
                <Animated.View
                    accessible={false}
                    pointerEvents="none"
                    style={[
                        StyleSheet.absoluteFillObject,
                        { backgroundColor: overlayColor, ...corners },
                        overlayStyle,
                    ]}
                />
            ) : null}
        </AnimatedPressable>
    );
}
