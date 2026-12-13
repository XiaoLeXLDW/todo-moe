import { MOE_VISUAL } from '@/moe/visual-system';
import React from 'react';
import { View, Text, Animated, StyleSheet } from 'react-native';
import { Eye, Pencil } from 'lucide-react-native';

import { useLanguage } from '../../contexts/language-context';
import { useThemeColors } from '../../hooks/use-theme-colors';
import { AppPressable } from '../app-pressable';

type TaskEditTabsProps = {
  editTab: 'task' | 'view';
  onTabPress: (tab: 'task' | 'view') => void;
  scrollX: Animated.Value;
  isUserPaging: boolean;
  containerWidth: number;
  reducedMotion: boolean;
};

const TRACK_BORDER = 1;
const TAB_PADDING = 16;

export function TaskEditTabs({ editTab, onTabPress, scrollX, isUserPaging, containerWidth, reducedMotion }: TaskEditTabsProps) {
  const { t } = useLanguage();
  const tc = useThemeColors();
  const slotWidth = containerWidth / 2 - TAB_PADDING - TRACK_BORDER;
  const translateX = React.useMemo(() => {
    // Native layout/restore scroll events must never move the highlighted
    // slot. Only a tab press or a drag connects it to the native driver.
    if (!isUserPaging || reducedMotion || slotWidth <= 0 || containerWidth <= 0) return null;
    return scrollX.interpolate({
      inputRange: [0, containerWidth],
      outputRange: [0, slotWidth],
      extrapolate: 'clamp',
    });
  }, [containerWidth, isUserPaging, reducedMotion, scrollX, slotWidth]);
  const editColor = editTab === 'task' ? tc.onTint : tc.text;
  const previewColor = editTab === 'view' ? tc.onTint : tc.text;

  return (
    <View style={[styles.modeTabs, { borderBottomColor: tc.border, backgroundColor: tc.cardBg }]}>
      <View
        accessibilityRole="tablist"
        style={[styles.modeTabsTrack, { backgroundColor: tc.filterBg, borderColor: tc.border }]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.modeTabIndicator,
            { backgroundColor: tc.tint },
            translateX
              ? { width: slotWidth, transform: [{ translateX }] }
              : { width: '50%', left: editTab === 'view' ? '50%' : 0 },
          ]}
        />
        <AppPressable
          unstable_pressDelay={0}
          scaleOnPress={false}
          accessibilityRole="tab"
          accessibilityState={{ selected: editTab === 'task' }}
          style={styles.modeTab}
          onPress={() => onTabPress('task')}
        >
          <View style={styles.modeTabLabel}>
            <Pencil size={16} color={editColor} accessible={false} />
            <Text numberOfLines={1} style={[styles.modeTabText, { color: editColor }]}>
              {t('markdown.edit')}
            </Text>
          </View>
        </AppPressable>
        <AppPressable
          unstable_pressDelay={0}
          scaleOnPress={false}
          accessibilityRole="tab"
          accessibilityState={{ selected: editTab === 'view' }}
          style={styles.modeTab}
          onPress={() => onTabPress('view')}
        >
          <View style={styles.modeTabLabel}>
            <Eye size={16} color={previewColor} accessible={false} />
            <Text numberOfLines={1} style={[styles.modeTabText, { color: previewColor }]}>
              {t('markdown.preview')}
            </Text>
          </View>
        </AppPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  modeTabs: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: TAB_PADDING,
    paddingVertical: 5,
    borderBottomWidth: 1,
  },
  modeTabsTrack: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: MOE_VISUAL.pillRadius,
    borderWidth: TRACK_BORDER,
    overflow: 'hidden',
  },
  modeTab: {
    flex: 1,
    minHeight: 48,
    borderRadius: MOE_VISUAL.pillRadius,
    zIndex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modeTabLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modeTabIndicator: {
    position: 'absolute',
    zIndex: 0,
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: MOE_VISUAL.pillRadius,
  },
  modeTabText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
  },
});
