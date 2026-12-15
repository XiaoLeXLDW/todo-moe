import React from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Search, X } from 'lucide-react-native';

import { AppPressable } from '@/components/app-pressable';
import { useLanguage } from '@/contexts/language-context';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { MOE_VISUAL } from '@/moe/visual-system';

export function SettingsSearchField({ value, onChangeText, placeholder, accessibilityLabel = placeholder }: {
    value: string;
    onChangeText: (value: string) => void;
    placeholder: string;
    accessibilityLabel?: string;
}) {
    const tc = useThemeColors();
    const { t } = useLanguage();
    return (
        <View style={[styles.field, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
            <Search color={tc.secondaryText} size={18} strokeWidth={2} />
            <TextInput
                value={value}
                onChangeText={onChangeText}
                placeholder={placeholder}
                placeholderTextColor={tc.secondaryText}
                style={[styles.input, { color: tc.text }]}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel={accessibilityLabel}
            />
            {value.length > 0 && (
                <AppPressable accessibilityRole="button" accessibilityLabel={t('common.clear')}
                    scaleOnPress={false} pressShape="pill" style={styles.clear} onPress={() => onChangeText('')}>
                    <X color={tc.secondaryText} size={18} />
                </AppPressable>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    field: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 16,
        paddingLeft: 12,
        paddingRight: 2,
        minHeight: 44,
        borderWidth: 1,
        borderRadius: MOE_VISUAL.fieldRadius,
    },
    input: { flex: 1, minHeight: 42, fontSize: 15, paddingVertical: 0 },
    clear: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
