import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { AppPressable } from '@/components/app-pressable';
import { styles } from './quick-capture-sheet.styles';

// Keep the confirmation inside the presented capture. A second native modal
// over this one can leave its actions unreachable (#940, #941).
export function QuickCaptureConfirmation({
  cancelLabel, confirmLabel, message, onCancel, onConfirm, tc, title,
}: {
  cancelLabel: string;
  confirmLabel: string;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
  tc: { border: string; cardBg: string; secondaryText: string; text: string; tint: string };
  title: string;
}) {
  return (
    <View style={styles.overlay} accessibilityViewIsModal importantForAccessibility="yes">
      <Pressable
        unstable_pressDelay={0}
        style={styles.overlayBackdrop}
        onPress={onCancel}
        accessibilityRole="button"
        accessibilityLabel={cancelLabel}
      />
      <View style={[styles.pickerCard, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
        <Text style={[styles.pickerTitle, { color: tc.text }]} accessibilityRole="header">{title}</Text>
        <Text style={[styles.bulkConfirmMessage, { color: tc.secondaryText }]}>{message}</Text>
        <View style={styles.bulkConfirmActions}>
          <AppPressable onPress={onCancel} style={styles.bulkConfirmButton} accessibilityRole="button">
            <Text style={[styles.pickerRowText, { color: tc.secondaryText }]}>{cancelLabel}</Text>
          </AppPressable>
          <AppPressable onPress={onConfirm} style={styles.bulkConfirmButton} accessibilityRole="button">
            <Text style={[styles.pickerRowText, { color: tc.tint }]}>{confirmLabel}</Text>
          </AppPressable>
        </View>
      </View>
    </View>
  );
}
