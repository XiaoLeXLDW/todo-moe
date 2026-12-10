import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppPressable } from '@/components/app-pressable';
import { styles as settingsStyles } from '@/components/settings/settings.styles';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { moeHaptic } from './haptics';

export function MoeChoices<Value extends string | number>({ title, selected, choices, onSelect, renderIcon }: {
  title: string;
  selected: Value | null;
  choices: ReadonlyArray<readonly [Value, string]>;
  onSelect: (value: Value) => void;
  renderIcon?: (value: Value, color: string) => React.ReactNode;
}) {
  const tc = useThemeColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={title} style={moeChoiceStyles.group}>
      {choices.map(([value, name]) => {
        const checked = value === selected;
        const color = checked ? tc.tint : tc.text;
        return (
          <AppPressable
            key={value} accessibilityRole="radio" accessibilityState={{ checked }}
            onPress={() => { moeHaptic('selectionTick'); onSelect(value); }}
            style={[settingsStyles.pickerOption, moeChoiceStyles.choice, {
              backgroundColor: checked ? tc.inputBg : tc.cardBg, borderColor: checked ? tc.tint : tc.border,
            }]}
          >
            {renderIcon?.(value, color)}
            <Text style={[settingsStyles.pickerOptionText, moeChoiceStyles.text, { color }]}>{name}</Text>
          </AppPressable>
        );
      })}
    </View>
  );
}

export const moeChoiceStyles = StyleSheet.create({
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 44, flexBasis: '40%', flexGrow: 1, flexShrink: 1 },
  text: { textAlign: 'center' },
});
