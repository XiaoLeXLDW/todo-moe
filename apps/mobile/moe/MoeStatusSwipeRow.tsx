import React, { useRef } from 'react';
import { RotateCcw, Trash2, type LucideIcon } from 'lucide-react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { useSwipeRow } from './use-swipe-row';

import { AppPressable } from '@/components/app-pressable';
import { CompactText } from '@/components/compact-text';
import type { ThemeColors } from '@/hooks/use-theme-colors';
import {
  MOE_SWIPE_DRAG_OFFSET, MOE_SWIPE_FRICTION, MOE_SWIPE_OPEN_THRESHOLD,
  MoeSwipeActionsTrack, moeSwipeActionStyles,
} from './MoeSwipeActionsTrack';
import { moeHaptic } from './haptics';

type Action = { label: string; onPress: () => void };

export function MoeStatusSwipeRow({ children, tc, restore, remove, disabled, rowMarginBottom = 0 }: {
  children: React.ReactNode;
  tc: ThemeColors;
  restore: Action;
  remove?: Action;
  disabled?: boolean;
  rowMarginBottom?: number;
}) {
  const swipeable = useRef<Swipeable>(null);
  const swipe = useSwipeRow(swipeable, disabled);
  if (disabled) return <>{children}</>;

  function button(action: Action, Icon: LucideIcon, destructive: boolean) {
    const color = destructive ? moeSwipeActionStyles.label.color : tc.onTint;
    return (
      <AppPressable
        accessibilityRole="button" accessibilityLabel={action.label}
        style={destructive ? moeSwipeActionStyles.destructive : [moeSwipeActionStyles.secondary, { backgroundColor: tc.tint }]}
        pressedColor="rgba(0, 0, 0, 0.18)"
        onPress={() => {
          swipeable.current?.close();
          moeHaptic('selectionTick');
          action.onPress();
        }}
      >
        <Icon size={20} color={color} />
        <CompactText numberOfLines={1} style={[moeSwipeActionStyles.label, { color }]}>{action.label}</CompactText>
      </AppPressable>
    );
  }

  return (
    <Swipeable
      ref={swipeable}
      {...swipe}
      friction={MOE_SWIPE_FRICTION}
      rightThreshold={MOE_SWIPE_OPEN_THRESHOLD}
      dragOffsetFromRightEdge={MOE_SWIPE_DRAG_OFFSET}
      overshootRight={false}
      renderRightActions={(progress, dragX) => (
        <MoeSwipeActionsTrack progress={progress} dragX={dragX} rowMarginBottom={rowMarginBottom}>
          {button(restore, RotateCcw, false)}
          {remove && button(remove, Trash2, true)}
        </MoeSwipeActionsTrack>
      )}
    >
      {children}
    </Swipeable>
  );
}
