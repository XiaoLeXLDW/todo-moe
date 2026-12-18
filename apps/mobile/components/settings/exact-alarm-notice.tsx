import React, { useCallback, useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useThemeColors } from '@/hooks/use-theme-colors';

import {
    isExactAlarmPermissionRelevant,
    openExactAlarmSettings,
    refreshExactAlarmPermission,
} from '@/lib/exact-alarm-permission';

import { SettingRow } from './setting-row';
import { styles } from './settings.styles';

/**
 * Tracks whether the OS will let this app set exact alarms, for the settings
 * screens that own a feature which depends on them.
 *
 * The notifications screen requests the status, and the Pomodoro screen
 * enables it for an active alert. Re-read on return from system settings.
 */
export function useExactAlarmPermission(enabled: boolean) {
    const [allowed, setAllowed] = useState<boolean | null>();

    useEffect(() => {
        if (!enabled || !isExactAlarmPermissionRelevant()) return;
        let version = 0;
        const check = () => {
            const read = ++version;
            refreshExactAlarmPermission()
                .then((next) => {
                    if (read === version) setAllowed(next);
                })
                .catch(() => { if (read === version) setAllowed(null); });
        };
        check();
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') check();
        });
        return () => {
            version++;
            subscription.remove();
        };
    }, [enabled]);

    const relevant = enabled && isExactAlarmPermissionRelevant();
    return { allowed: relevant ? allowed : undefined, showNotice: relevant && allowed === false };
}

export interface ExactAlarmNoticeRowProps {
    /** Already-translated title, description and button label. */
    label: string;
    description: string;
    actionLabel: string;
    divider?: boolean;
    /** Supporting permission help belonging to the toggle immediately above. */
    inline?: boolean;
}

/** The one row both reminder and pomodoro settings show while exact alarms are denied. */
export function ExactAlarmNoticeRow({ label, description, actionLabel, divider, inline = false }: ExactAlarmNoticeRowProps) {
    const tc = useThemeColors();
    const onPress = useCallback(() => {
        openExactAlarmSettings().catch(console.error);
    }, []);

    if (inline) {
        return (
            <View style={noticeStyles.container} testID="exact-alarm-notice">
                <Text style={[noticeStyles.label, { color: tc.text }]}>{label}</Text>
                <Text style={[styles.settingDescription, { color: tc.secondaryText }]}>{description}</Text>
                <TouchableOpacity delayPressIn={0}
                    style={noticeStyles.action}
                    onPress={onPress}
                    accessibilityRole="button"
                    accessibilityLabel={actionLabel}
                    testID="exact-alarm-allow"
                >
                    <Text style={[noticeStyles.actionText, { color: tc.tint }]}>{actionLabel}</Text>
                </TouchableOpacity>
            </View>
        );
    }

    return (
        <SettingRow
            divider={divider}
            label={label}
            description={description}
            testID="exact-alarm-notice"
        >
            <TouchableOpacity delayPressIn={0}
                style={[styles.manageEditorButton, { backgroundColor: tc.tint, borderColor: tc.tint }]}
                onPress={onPress}
                accessibilityRole="button"
                accessibilityLabel={actionLabel}
                testID="exact-alarm-allow"
            >
                <Text style={[styles.manageEditorButtonText, { color: tc.onTint }]}>
                    {actionLabel}
                </Text>
            </TouchableOpacity>
        </SettingRow>
    );
}

const noticeStyles = StyleSheet.create({
    container: { paddingHorizontal: 16, paddingBottom: 12, gap: 4 },
    label: { fontSize: 13, fontWeight: '600' },
    action: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingVertical: 10 },
    actionText: { fontSize: 14, fontWeight: '600' },
});
