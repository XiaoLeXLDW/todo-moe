import { mobileLabel } from '@/moe/ui-text';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { AreaFilterSelection } from '@mindwtr/core';
import { useLanguage } from '@/contexts/language-context';
import { useThemeColors } from '@/hooks/use-theme-colors';
import { MOE_VISUAL } from '@/moe/visual-system';
import { AppPressable } from './app-pressable';

type Props = {
  clearFilters?: () => void;
  setAreaFilter?: (selection: AreaFilterSelection) => void;
  detail?: string;
};

/** Supply the global setter only if clearing local criteria alone won't reveal anything. */
export function FilteredEmptyState({ clearFilters, setAreaFilter, detail }: Props) {
  const { t } = useLanguage();
  const tc = useThemeColors();
  if (!setAreaFilter && !clearFilters) return null;
  const message = setAreaFilter
    ? (clearFilters ? mobileLabel(t, 'mobile.empty.both') : mobileLabel(t, 'mobile.empty.area'))
    : mobileLabel(t, 'mobile.empty.filters');
  const label = clearFilters ? mobileLabel(t, 'mobile.empty.clear') : mobileLabel(t, 'mobile.empty.showAll');
  return (
    <View style={styles.container}>
      <Text accessibilityLiveRegion="polite" style={[styles.message, { color: tc.text }]}>{message}</Text>
      {detail ? <Text numberOfLines={2} style={[styles.detail, { color: tc.secondaryText }]}>{detail}</Text> : null}
      <AppPressable
        accessibilityRole="button"
        accessibilityLabel={label}
        scaleOnPress={false}
        style={[styles.action, { backgroundColor: tc.tint }]}
        onPress={() => {
          clearFilters?.();
          setAreaFilter?.({ included: [], excluded: [] });
        }}
      >
        <Text style={[styles.label, { color: tc.onTint }]}>{label}</Text>
      </AppPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', paddingHorizontal: 16, paddingVertical: 24, gap: 10 },
  message: { fontSize: 15, textAlign: 'center', fontWeight: '600' },
  detail: { fontSize: 13, textAlign: 'center' },
  action: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: MOE_VISUAL.pillRadius,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  label: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
});
