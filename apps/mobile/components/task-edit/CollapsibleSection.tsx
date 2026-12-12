import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { MoeSectionChevron } from '@/moe/MoeSectionChevron';
import { cubicRelease, MOE_LIST_REFLOW_MS } from '@/moe/completion-motion';
import { requestMotionFrames } from '@/moe/frame-rate';

const resize = LinearTransition.duration(MOE_LIST_REFLOW_MS).easing(cubicRelease);
const reveal = FadeIn.duration(150).easing(cubicRelease);

type CollapsibleSectionProps = {
    title: string;
    badge?: number;
    defaultExpanded?: boolean;
    resetKey?: string | number;
    children: React.ReactNode;
};

export function CollapsibleSection({
    title,
    badge = 0,
    defaultExpanded = false,
    resetKey,
    children,
}: CollapsibleSectionProps) {
    const [expanded, setExpanded] = useState(defaultExpanded);
    const tc = useThemeColors();
    const reduced = useReducedMotion();
    const latestDefaultExpandedRef = useRef(defaultExpanded);
    latestDefaultExpandedRef.current = defaultExpanded;

    useEffect(() => {
        setExpanded(latestDefaultExpandedRef.current);
    }, [resetKey]);

    const toggle = () => {
        if (!reduced) requestMotionFrames(320);
        setExpanded((prev) => !prev);
    };

    return (
        <Animated.View layout={reduced ? undefined : resize} style={[styles.container, { borderColor: tc.border }]}>
            <Pressable
                style={styles.header}
                onPress={toggle}
                accessibilityRole="button"
                accessibilityLabel={title}
                accessibilityState={{ expanded }}
            >
                <MoeSectionChevron collapsed={!expanded} color={tc.secondaryText} reduced={reduced} />
                <Text style={[styles.title, { color: tc.text }]}>{title}</Text>
                {badge > 0 && (
                    <View style={[styles.badge, { backgroundColor: tc.tint }]}>
                        <Text style={[styles.badgeText, { color: tc.onTint }]}>{badge}</Text>
                    </View>
                )}
            </Pressable>
            {expanded && <Animated.View entering={reduced ? undefined : reveal} style={styles.content}>{children}</Animated.View>}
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
