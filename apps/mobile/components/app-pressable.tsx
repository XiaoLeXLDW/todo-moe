import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, type GestureResponderEvent, type PressableProps, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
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
    /** Scrollable rows cancel the highlight and action as soon as a drag wins. */
    cancelOnDrag?: boolean;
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
export function AppPressable(props: AppPressableProps) {
    // A row keeps one responder across selection and layout changes. Fixed
    // inline controls need neither a live animated wrapper nor idle mappers.
    if (!props.cancelOnDrag && !props.layout && (props.scaleOnPress === false || props.pressShape === 'none')) {
        return <FixedControl control={props} />;
    }
    return <AnimatedControl control={props} />;
}

function usePressFeedback({ pressShape, pressedColor }: AppPressableProps) {
    const { isMaterial, state, isDark } = useThemeTokens();
    const ripple = pressShape !== 'none' && isMaterial && state.rippleColor ? { color: state.rippleColor } : undefined;
    const overlayColor = pressedColor
        ?? (isMaterial
            ? state.stateLayerColor('pressed')
            : isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(0, 0, 0, 0.08)');
    return { ripple, overlayColor, rippleHandlesFeedback: !!ripple && Platform.OS === 'android' };
}

function FixedControl({ control }: { control: AppPressableProps }) {
    const {
        style, children, pressShape, onPressIn, onPressOut, scaleOnPress: _scale, pressedColor: _color,
        cancelOnDrag: _drag, layout: _layout, ...rest
    } = control;
    const { ripple, overlayColor, rippleHandlesFeedback } = usePressFeedback(control);
    const [pressed, setPressed] = useState(false);
    const resolved = typeof style === 'function' ? style({ pressed }) : style;
    const corners = rippleHandlesFeedback || pressed ? pressCorners(StyleSheet.flatten(resolved), pressShape) : null;
    const feedback = (pressShape !== 'none' && !rippleHandlesFeedback)
        || typeof style === 'function' || typeof children === 'function';
    useEffect(() => { if (rest.disabled) setPressed(false); }, [rest.disabled]);
    return (
        <Pressable
            unstable_pressDelay={0}
            android_ripple={ripple}
            style={rippleHandlesFeedback ? [resolved, corners] : resolved}
            onPressIn={feedback ? event => { setPressed(true); onPressIn?.(event); } : onPressIn}
            onPressOut={feedback ? event => { setPressed(false); onPressOut?.(event); } : onPressOut}
            {...rest}
        >
            {typeof children === 'function' ? children({ pressed }) : children}
            {pressed && corners && !rippleHandlesFeedback && (
                <View accessible={false} pointerEvents="none" style={[StyleSheet.absoluteFillObject,
                    { backgroundColor: overlayColor, ...corners }]} />
            )}
        </Pressable>
    );
}

function AnimatedControl({ control }: { control: AppPressableProps }) {
    const {
        style, children, pressedColor, pressShape = 'auto', scaleOnPress = pressShape !== 'bleed' && pressShape !== 'none',
        onPressIn, onPressOut, onPress, onLongPress, cancelOnDrag, onTouchMove, onTouchCancel, ...rest
    } = control;
    const { ripple, overlayColor, rippleHandlesFeedback } = usePressFeedback({ pressShape, pressedColor });
    const reducedMotion = useReducedMotion();
    const preferences = useMoePreferences();
    const motion = resolveMoeMotion(preferences.motion, reducedMotion);
    const [pressed, setPressed] = useState(false);
    const needsPressed = typeof style === 'function' || typeof children === 'function';
    const held = useRef(false);
    const drag = useRef({ x: 0, y: 0, cancelled: false });
    const pressure = useSharedValue(0);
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
        if (cancelOnDrag) drag.current = { x: event?.nativeEvent?.pageX, y: event?.nativeEvent?.pageY, cancelled: false };
        if (!motion.reduced) requestMotionFrames(MOE_VISUAL.motion.pressMs + 100);
        pressure.value = motion.reduced ? 1 : withTiming(1, {
            duration: MOE_VISUAL.motion.pressMs, easing: cancelOnDrag ? Easing.quad : cubicRelease,
        });
        if (needsPressed) setPressed(true);
        onPressIn?.(event);
    }, [cancelOnDrag, motion.reduced, needsPressed, onPressIn, pressure]);
    // Short taps can deliver onPress before RN's minimum press duration
    // expires. Release the visual once, without delaying the actual action.
    const release = useCallback((cancelled = false) => {
        if (!held.current) return;
        held.current = false;
        if (!motion.reduced && !cancelled) requestMotionFrames(300);
        pressure.value = motion.reduced || cancelled ? 0 : withSpring(0, MOE_VISUAL.motion.controlSpring);
        if (needsPressed) setPressed(false);
    }, [motion.reduced, needsPressed, pressure]);
    const handlePressOut = useCallback((event: GestureResponderEvent) => {
        release();
        onPressOut?.(event);
    }, [onPressOut, release]);
    const handlePress = useCallback((event: GestureResponderEvent) => {
        release();
        // Pressability may still dispatch release inside a wide card after
        // crossing our slop. Android accessibility clicks have no touch data.
        if (cancelOnDrag && drag.current.cancelled && event?.nativeEvent?.pageX != null) return;
        onPress?.(event);
    }, [cancelOnDrag, onPress, release]);

    useEffect(() => {
        if (rest.disabled) release();
    }, [release, rest.disabled]);

    return (
        <AnimatedPressable
            unstable_pressDelay={0}
            android_ripple={ripple}
            onTouchMove={cancelOnDrag ? event => {
                const { pageX, pageY } = event.nativeEvent;
                if (held.current && (Math.abs(pageX - drag.current.x) >= 8 || Math.abs(pageY - drag.current.y) >= 8)) {
                    drag.current.cancelled = true;
                    release(true);
                }
                onTouchMove?.(event);
            } : onTouchMove}
            onTouchCancel={cancelOnDrag ? event => {
                drag.current.cancelled = true;
                release(true);
                onTouchCancel?.(event);
            } : onTouchCancel}
            style={[resolvedStyle, rippleHandlesFeedback && corners, scaleStyle]}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            onPress={onPress ? handlePress : undefined}
            onLongPress={cancelOnDrag && onLongPress ? event => {
                if (drag.current.cancelled) return;
                // Consume this touch only. A new tap after entering selection
                // mode must never wait out a time-based long-press guard.
                drag.current.cancelled = true;
                onLongPress(event);
            } : onLongPress}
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
