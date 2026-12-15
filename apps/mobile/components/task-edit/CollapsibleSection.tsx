import React, { useState } from 'react';
import { View, Text, StyleSheet, type ViewProps } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { AppPressable } from '../app-pressable';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { MoeSectionChevron } from '@/moe/MoeSectionChevron';
import { cubicRelease, MOE_LIST_REFLOW_MS } from '@/moe/completion-motion';
import { requestMotionFrames } from '@/moe/frame-rate';
import { MOE_VISUAL } from '@/moe/visual-system';

const resize = LinearTransition.duration(MOE_LIST_REFLOW_MS).easing(cubicRelease);
const reveal = FadeIn.duration(150).easing(cubicRelease);
const conceal = FadeOut.duration(110).easing(cubicRelease);

type CollapsibleSectionProps = {
    title: string;
    badge?: number;
    defaultExpanded?: boolean;
    resetKey?: string | number;
    onLayout?: ViewProps['onLayout'];
    onContentLayout?: ViewProps['onLayout'];
    /** Keep the focused checklist a direct native ScrollView child while
     * fields above it are inserted. The header joins those fields. */
    anchored?: 'opening' | 'ready';
    children: React.ReactNode | (() => React.ReactNode);
};

export function CollapsibleSection({
    title,
    badge = 0,
    defaultExpanded = false,
    resetKey,
    onLayout,
    onContentLayout,
    anchored,
    children,
}: CollapsibleSectionProps) {
    const [state, setState] = useState({ resetKey, expanded: defaultExpanded, toggled: false });
    if (state.resetKey !== resetKey) setState({ resetKey, expanded: defaultExpanded, toggled: false });
    const expanded = state.expanded;
    const tc = useThemeColors();
    const reduced = useReducedMotion();
    const animate = state.toggled && !reduced;

    const toggle = () => {
        if (!reduced) requestMotionFrames(320);
        setState(current => ({ resetKey, expanded: !current.expanded, toggled: true }));
    };

    const header = (
            <AppPressable
                unstable_pressDelay={0}
                style={styles.header}
                onPress={toggle}
                accessibilityRole="button"
                accessibilityLabel={title}
                accessibilityState={{ expanded }}
            >
                <MoeSectionChevron collapsed={!expanded} color={tc.secondaryText} reduced={!animate} />
                <Text style={[styles.title, { color: tc.text }]}>{title}</Text>
                {badge > 0 && (
                    <View style={[styles.badge, { backgroundColor: tc.tint }]}>
                        <Text style={[styles.badgeText, { color: tc.onTint }]}>{badge}</Text>
                    </View>
                )}
            </AppPressable>
    );
    const container = [styles.container, { borderColor: tc.border }];
    if (anchored && !state.toggled) {
        return <>
            {anchored === 'ready' && <View style={container}>{header}</View>}
            {typeof children === 'function' ? children() : children}
            {anchored === 'ready' && <View style={styles.content} />}
        </>;
    }
    return (
        <Animated.View onLayout={onLayout} layout={animate ? resize : undefined} style={container}>
            {header}
            {expanded && (
                <Animated.View
                    onLayout={onContentLayout}
                    entering={animate ? reveal : undefined}
                    exiting={animate ? conceal : undefined}
                    style={styles.content}
                >
                    {typeof children === 'function' ? children() : children}
                </Animated.View>
            )}
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    container: {
        overflow: 'hidden',
        borderTopWidth: StyleSheet.hairlineWidth,
        marginTop: 8,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: MOE_VISUAL.controlRadius,
        paddingHorizontal: 8,
        paddingVertical: 12,
        gap: 8,
    },
    title: {
        flex: 1,
        fontSize: 12,
        fontWeight: '700',
        textTransform: 'uppercase',
        letterSpacing: 0.6,
    },
    badge: {
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 10,
    },
    badgeText: {
        fontSize: 12,
        fontWeight: '600',
    },
    content: {
        paddingBottom: 16,
    },
});
