import React, { useRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { X } from 'lucide-react-native';
import type { ThemeColors } from '@/hooks/use-theme-colors';
import { AppPressable } from '../app-pressable';
import { styles } from './task-edit-modal.styles';

type Props = {
    tc: Pick<ThemeColors, 'inputBg' | 'border' | 'text' | 'secondaryText'>;
    t: (key: string) => string;
    label: string;
    query: string;
    onChange: (query: string) => void;
    onSubmit: () => void;
    disabled: boolean;
};

export function TaskEditPickerSearch({ tc, t, label, query, onChange, onSubmit, disabled }: Props) {
    const input = useRef<TextInput>(null);
    return (
        <View>
            <TextInput
                ref={input}
                value={query}
                onChangeText={onChange}
                placeholder={t('common.search')}
                placeholderTextColor={tc.secondaryText}
                style={[styles.modalInput, searchStyles.input, { backgroundColor: tc.inputBg, borderColor: tc.border, color: tc.text }]}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                blurOnSubmit
                onSubmitEditing={onSubmit}
                editable={!disabled}
                accessibilityLabel={label}
                accessibilityHint={t('common.search')}
            />
            {query.length > 0 && (
                <AppPressable
                    accessibilityRole="button"
                    accessibilityLabel={t('common.clear')}
                    disabled={disabled}
                    style={searchStyles.clear}
                    onPress={() => {
                        onChange('');
                        input.current?.focus();
                    }}
                >
                    <X size={18} color={tc.secondaryText} />
                </AppPressable>
            )}
        </View>
    );
}

const searchStyles = StyleSheet.create({
    input: { minHeight: 44, paddingEnd: 44 },
    clear: { position: 'absolute', end: 0, top: 0, bottom: 0, width: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
