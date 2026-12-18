import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ThemeColors } from '@/hooks/use-theme-colors';
import { MoeCheckButton } from '@/moe/MoeCheckButton';
import { MoeChecklistItem } from '@/moe/MoeChecklistItem';

type CheckProps = {
    checked: boolean;
    label: string;
    onPress: () => void;
    tc: ThemeColors;
    finalStep?: boolean;
    children?: React.ReactNode;
};

// Unmounting Pressable resets its current gesture. If the finger is down
// when the page settles, keep that responder until RN dispatches release.
export function TaskEditCheck({ opening, ...props }: CheckProps & { opening: boolean }) {
    const [held, setHeld] = React.useState(false);
    if (opening || held) return <TaskEditOpeningCheck {...props} setHeld={setHeld} />;
    return props.children != null
        ? <MoeChecklistItem {...props} disabled={false} />
        : <MoeCheckButton {...props} disabled={false} />;
}

export function TaskEditOpeningCheck({ checked, label, onPress, tc, children, setHeld }: CheckProps & {
    setHeld: (held: boolean) => void;
}) {
    const preview = children != null;
    const release = React.useRef<number | null>(null);
    const cancelRelease = React.useCallback(() => {
        if (release.current !== null) cancelAnimationFrame(release.current);
        release.current = null;
    }, []);
    React.useEffect(() => cancelRelease, [cancelRelease]);
    return (
        <Pressable
            unstable_pressDelay={0}
            accessibilityRole="checkbox"
            accessibilityLabel={label}
            accessibilityState={{ checked }}
            onPressIn={() => { cancelRelease(); setHeld(true); }}
            onPressOut={() => {
                // Pressability can dispatch press-out before onPress. Only
                // the visual handoff waits, never the actual draft update.
                cancelRelease();
                release.current = requestAnimationFrame(() => { release.current = null; setHeld(false); });
            }}
            onPress={onPress}
            style={preview ? styles.row : styles.button}
        >
            <View style={preview && styles.target}>
                <View style={[preview ? styles.small : styles.large, {
                    borderColor: checked ? tc.success : tc.secondaryText,
                    backgroundColor: checked ? tc.success : 'transparent',
                }]}>
                    {checked && <Text style={{ color: tc.onTint, fontWeight: '700' }}>✓</Text>}
                </View>
            </View>
            {preview && <Text style={[styles.label, checked && styles.done]}>{children}</Text>}
        </Pressable>
    );
}

const styles = StyleSheet.create({
    row: { minHeight: 42, flexDirection: 'row', alignItems: 'center' },
    target: { width: 42, alignItems: 'center' },
    button: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginLeft: -10, marginRight: 2 },
    small: { width: 20, height: 20, borderRadius: 7, borderWidth: 1.65, alignItems: 'center', justifyContent: 'center' },
    large: { width: 24, height: 24, borderRadius: 9, borderWidth: 1.8, alignItems: 'center', justifyContent: 'center' },
    label: { flex: 1, marginRight: 4, fontSize: 13, lineHeight: 18, fontWeight: '500' },
    done: { opacity: 0.55, textDecorationLine: 'line-through' },
});
