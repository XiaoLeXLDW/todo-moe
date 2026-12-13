import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { withSpring, withTiming } from 'react-native-reanimated';
import { ClipboardCheck, X, Zap } from 'lucide-react-native';
import { tFallback, type TaskStatus } from '@mindwtr/core';

import { AppPressable } from '@/components/app-pressable';
import { useLanguage } from '@/contexts/language-context';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { MoeGlassPanel } from '@/moe/glass/MoeGlassPanel';
import { useRegisterSelectionDock } from '@/moe/MoeSelectionChrome';
import { useToastDock } from '@/moe/ToastDock';
import { MOE_VISUAL } from '@/moe/visual-system';
import { requestMotionFrames } from '@/moe/frame-rate';
import { useFilledButtonColors } from '@/hooks/use-filled-button-colors';

export const BULK_MOVE_STATUS_ORDER: TaskStatus[] = ['inbox', 'next', 'waiting', 'someday', 'done', 'reference'];

export function getBulkMoveStatusOptions(currentStatus?: TaskStatus | 'all'): TaskStatus[] {
  if (!currentStatus || currentStatus === 'all') return BULK_MOVE_STATUS_ORDER;
  if (currentStatus === 'done') {
    return [...BULK_MOVE_STATUS_ORDER.filter((status) => status !== currentStatus), 'archived'];
  }
  return BULK_MOVE_STATUS_ORDER.filter((status) => status !== currentStatus);
}

type ThemeColors = {
  border: string;
  cardBg: string;
  danger?: string;
  filterBg: string;
  onTint: string;
  secondaryText: string;
  text: string;
  tint: string;
};

export type TaskListBulkBarProps = {
  bulkActionLabel: string;
  onClearanceChange?: (clearance: number) => void;
  insideSafeArea?: boolean;
  testID?: string;
  bulkActionLoading: boolean;
  handleBatchDelete: () => void;
  handleBatchMove: (status: TaskStatus) => void;
  hasSelection: boolean;
  onExitSelectionMode: () => void;
  onOpenOrganize?: () => void;
  onToggleRangeSelectMode: () => void;
  onOpenTagModal: () => void;
  onOpenRemoveTagPicker?: () => void;
  canRemoveTags?: boolean;
  rangeSelectMode: boolean;
  selectedCount: number;
  statusOptions?: readonly TaskStatus[];
  t: (key: string) => string;
  themeColors: ThemeColors;
};

const dockSpring = MOE_VISUAL.motion.sheetSpring;

function dockEnter() {
  'worklet';
  return { initialValues: { opacity: 0, transform: [{ translateY: 32 }] },
    animations: { opacity: withTiming(1, { duration: 140 }), transform: [{ translateY: withSpring(0, dockSpring) }] } };
}

function dockExit() {
  'worklet';
  return { initialValues: { opacity: 1, transform: [{ translateY: 0 }] },
    animations: { opacity: withTiming(0, { duration: 130 }), transform: [{ translateY: withSpring(32, dockSpring) }] } };
}

export function TaskListBulkBar({
  onClearanceChange,
  insideSafeArea = false,
  testID = 'task-list-bulk-dock',
  bulkActionLabel,
  bulkActionLoading,
  handleBatchDelete,
  handleBatchMove,
  hasSelection,
  onExitSelectionMode,
  onOpenOrganize,
  onToggleRangeSelectMode,
  onOpenTagModal,
  onOpenRemoveTagPicker,
  canRemoveTags = false,
  rangeSelectMode,
  selectedCount,
  statusOptions,
  t,
  themeColors,
}: TaskListBulkBarProps) {
  const filledButton = useFilledButtonColors();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  React.useLayoutEffect(() => {
    if (!reduced) requestMotionFrames(360);
  }, [reduced]);
  const { language } = useLanguage();
  useRegisterSelectionDock();

  const bottom = insideSafeArea ? 8 : Math.max(8, insets.bottom);
  const [height, setHeight] = React.useState(0);
  useToastDock(height > 0 ? height + bottom + (insideSafeArea ? insets.bottom : 0) : 0);
  const chinese = language?.startsWith('zh');
  const countLabel = chinese
    ? (language === 'zh-Hant' ? `已選 ${selectedCount} 項` : `已选 ${selectedCount} 项`)
    : `${selectedCount} ${t('bulk.selected')}`;
  const rangeLabel = rangeSelectMode
    ? tFallback(t, 'bulk.selectRangeActive', 'Pick end')
    : tFallback(t, 'bulk.selectRange', 'Range');
  const rangeText = !rangeSelectMode && chinese ? (language === 'zh-Hant' ? '範圍選擇' : '范围选择') : rangeLabel;
  const moveStatusOptions = statusOptions ?? BULK_MOVE_STATUS_ORDER;
  const unavailable = !hasSelection || bulkActionLoading;
  const deleteLabel = tFallback(t, 'common.delete', 'Delete');

  function chip(label: string, onPress: () => void, options: {
    ariaLabel?: string; active?: boolean; destructive?: boolean; disabled?: boolean; range?: boolean;
    Icon?: typeof X;
  } = {}) {
    const { active, destructive, Icon } = options;
    const disabled = unavailable || Boolean(options.disabled);
    const color = active ? filledButton.textColor ?? themeColors.onTint : destructive ? themeColors.danger : themeColors.text;
    return (
      <AppPressable key={options.ariaLabel ?? label} accessibilityRole="button"
        accessibilityLabel={options.ariaLabel ?? label}
        accessibilityState={options.range ? { disabled, selected: rangeSelectMode } : { disabled }}
        testID={options.range ? 'task-list-range-select-toggle' : undefined}
        disabled={disabled} onPress={onPress}
        style={[styles.chip, { backgroundColor: active ? filledButton.backgroundColor : themeColors.filterBg, opacity: disabled ? 0.5 : 1 }]}>
        {Icon ? <Icon size={15} color={color} strokeWidth={2} /> : null}
        <Text style={[styles.chipText, { color }]}>{label}</Text>
      </AppPressable>
    );
  }

  return (
    <Animated.View collapsable={false} testID={testID} entering={reduced ? undefined : dockEnter} exiting={reduced ? undefined : dockExit}
      pointerEvents="box-none" style={[styles.dock, { bottom,
        left: insideSafeArea ? 12 : Math.max(12, insets.left), right: insideSafeArea ? 12 : Math.max(12, insets.right) }]}
      onLayout={({ nativeEvent }) => {
        setHeight(Math.ceil(nativeEvent.layout.height));
        onClearanceChange?.(Math.ceil(nativeEvent.layout.height + bottom + 8));
      }}>
      <MoeGlassPanel cornerRadius={MOE_VISUAL.panelRadius} style={styles.panel}>
        <View style={styles.header}>
          <Text accessibilityLiveRegion="polite" style={[styles.count, { color: themeColors.text }]} numberOfLines={2}>{countLabel}</Text>
          {bulkActionLoading && <ActivityIndicator accessibilityLabel={bulkActionLabel || t('common.loading')} size="small" color={themeColors.tint} />}
          {chip(rangeText, onToggleRangeSelectMode, { ariaLabel: rangeLabel, active: rangeSelectMode, range: true })}
          <AppPressable onPress={onExitSelectionMode} disabled={bulkActionLoading} accessibilityRole="button"
            accessibilityLabel={tFallback(t, 'bulk.exitSelect', 'Done')} accessibilityState={{ disabled: bulkActionLoading }}
            style={[styles.exit, { backgroundColor: themeColors.filterBg, opacity: bulkActionLoading ? 0.5 : 1 }]}>
            <X size={17} color={themeColors.secondaryText} strokeWidth={2} />
          </AppPressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actions}>
          {moveStatusOptions.map(status => chip(t(`status.${status}`), () => handleBatchMove(status),
            { ariaLabel: `${t('bulk.moveTo')} ${t(`status.${status}`)}`, active: status === 'next', Icon: status === 'next' ? Zap : undefined }))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actions}>
          {onOpenOrganize && chip(tFallback(t, 'bulk.organize', 'Bulk organize'), onOpenOrganize, { Icon: ClipboardCheck })}
          {chip(t('bulk.addTag'), onOpenTagModal)}
          {onOpenRemoveTagPicker && chip(tFallback(t, 'bulk.removeTag', 'Remove tag'), onOpenRemoveTagPicker, { disabled: !canRemoveTags })}
          {chip(deleteLabel, handleBatchDelete, { destructive: true })}
        </ScrollView>
      </MoeGlassPanel>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', alignItems: 'center', zIndex: 5 },
  panel: { width: '100%', maxWidth: MOE_VISUAL.bar.maxWidth, gap: 5, paddingHorizontal: 12, paddingVertical: 9 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  count: { flex: 1, fontWeight: '700', fontSize: 15, paddingLeft: 4 },
  exit: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: { minHeight: 40, paddingHorizontal: 11, paddingVertical: 6, flexDirection: 'row',
    gap: 4, alignItems: 'center', justifyContent: 'center', borderRadius: MOE_VISUAL.pillRadius },
  chipText: { fontSize: 13, fontWeight: '600' },
});
