import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { AppPressable } from '@/components/app-pressable';
import { styles as settingsStyles } from '@/components/settings/settings.styles';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { moeHaptic } from './haptics';
import { MoeChoiceHighlight } from './MoeChoiceHighlight';
import { MOE_VISUAL } from './visual-system';

export function MoeChoices<Value extends string | number>({ title, selected, choices, onSelect, renderIcon }: {
  title: string;
  selected: Value | null;
  choices: readonly (readonly [Value, string])[];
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
            key={value} unstable_pressDelay={0} accessibilityRole="radio" accessibilityState={{ checked }}
            scaleOnPress={false}
            onPress={() => { moeHaptic('selectionTick'); onSelect(value); }}
            style={[settingsStyles.pickerOption, moeChoiceStyles.choice, {
              backgroundColor: tc.cardBg, borderColor: checked ? tc.tint : tc.border,
            }]}
          >
            <MoeChoiceHighlight selected={checked} color={tc.inputBg} radius={MOE_VISUAL.controlRadius} />
            {renderIcon ? renderIcon(value, color) : <View style={moeChoiceStyles.mark} />}
            <Text style={[settingsStyles.pickerOptionText, moeChoiceStyles.text, { color }]}>{name}</Text>
            <View style={moeChoiceStyles.mark} pointerEvents="none" accessible={false}>
              {checked && <Check size={16} strokeWidth={2.8} color={color} />}
            </View>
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
  mark: { width: 16, alignItems: 'center' },
});
