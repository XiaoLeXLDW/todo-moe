import React from 'react';
import { StyleSheet } from 'react-native';
import { act, create } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { CalendarView } from '../calendar-view';

const setDays = vi.hoisted(() => vi.fn());
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ isDark: false }) }));
vi.mock('./useCalendarViewController', () => ({
  useCalendarViewController: () => ({
    viewMode: 'week', weekDays: [], calendarWeekVisibleDays: 4, setCalendarWeekVisibleDays: setDays,
    t: (key: string) => key, tr: (key: string) => key, tc: {}, showCompleted: false,
  }),
}));
vi.mock('@/components/task-edit-modal', () => ({ TaskEditModal: () => null }));
vi.mock('@/components/compact-text', () => ({ CompactText: 'Text' }));
vi.mock('@/lib/task-meta-navigation', () => ({ openContextsScreen: vi.fn(), openProjectScreen: vi.fn() }));
vi.mock('@/lib/use-android-keyboard-inset', () => ({ useAndroidKeyboardInset: () => 0 }));
vi.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => false }));
vi.mock('@/moe/haptics', () => ({ selectionAsync: vi.fn() }));
vi.mock('./calendar-period-navigation', () => ({ CalendarPeriodNavigation: () => null }));
vi.mock('./calendar-task-composer-modal', () => ({ CalendarTaskComposerModal: () => null }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 24 }) }));
vi.mock('react-native-gesture-handler', () => ({
  GestureDetector: 'GestureDetector',
  ScrollView: 'GestureScrollView',
  Gesture: { Pan: () => ({
    minDistance() { return this; },
    hitSlop() { return this; },
    onStart(start: unknown) { return Object.assign(this, { start }); },
    onUpdate(update: unknown) { return Object.assign(this, { update }); },
    onEnd() { return this; },
  }) },
}));

it('keeps a 48dp slider target separate from week scrolling and maps gestures to the visible rail', () => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<CalendarView />); });
  const target = tree.root.findByProps({ accessibilityRole: 'adjustable' });
  const detector = tree.root.findByType('GestureDetector' as never);
  expect(detector.findAllByType('GestureScrollView' as never)).toHaveLength(0);
  expect(StyleSheet.flatten(target.props.style).height).toBe(48);
  const rail = target.findByProps({ pointerEvents: 'none' });
  expect(StyleSheet.flatten(rail.props.style).height).toBe(4);
  const { start, update } = detector.props.gesture;
  act(() => {
    start({ x: 4 }); // before layout
    rail.props.onLayout({ nativeEvent: { layout: { x: 30, width: 300 } } });
    start({ x: 0 });
    update({ x: 90 });
    update({ x: 270 });
    update({ x: 340 });
    rail.props.onLayout({ nativeEvent: { layout: { x: 50, width: 500 } } });
    update({ x: 250 });
  });
  expect(setDays.mock.calls.flat()).toEqual([2, 3, 6, 7, 4]);
  const ticks = tree.root.findAll(node => typeof node.type === 'string'
    && node.props.accessibilityLabel === 'calendar.mobile.showVisibleDayCount');
  expect(ticks).toHaveLength(6);
  expect(ticks.every(tick => tick.props.unstable_pressDelay === 0)).toBe(true);
  act(() => {
    ticks[3].props.onPress();
    target.props.onAccessibilityAction({ nativeEvent: { actionName: 'decrement' } });
  });
  expect(setDays.mock.calls.slice(-2).flat()).toEqual([5, 3]);
  act(() => tree.unmount());
});
