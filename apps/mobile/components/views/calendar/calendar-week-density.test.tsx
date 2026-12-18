import React from 'react';
import { NavigationContext } from '@react-navigation/core';
import { StyleSheet } from 'react-native';
import { act, create } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { mobileUiTranslation } from '@/moe/ui-text';
import { CalendarView } from '../calendar-view';

const setDays = vi.hoisted(() => vi.fn());
const calendar = vi.hoisted(() => ({
  mode: 'week',
  emptyMonth: false,
  setArea: vi.fn(),
  select: vi.fn(),
  back: vi.fn((_handler: () => boolean) => ({ remove: vi.fn() })),
}));
vi.mock('@/lib/hardware-back', () => ({ addHardwareBackPressListener: calendar.back }));
vi.mock('@/contexts/language-context', () => ({
  useLanguage: () => ({ t: (key: string) => mobileUiTranslation(key, 'zh-Hans') ?? key }),
}));
vi.mock('@/contexts/theme-context', () => ({ useTheme: () => ({ isDark: false }) }));
vi.mock('@/hooks/use-theme-colors', () => ({ useThemeColors: () => ({}) }));
vi.mock('./useCalendarViewController', () => ({
  useCalendarViewController: () => ({
    viewMode: calendar.mode, weekDays: [new Date(2026, 3, 3)], calendarWeekVisibleDays: 4, setCalendarWeekVisibleDays: setDays,
    dayNames: [], calendarDays: [], selectedDate: calendar.emptyMonth ? null : new Date(2026, 3, 3), setSelectedDate: calendar.select,
    areaHidesAll: calendar.emptyMonth, setAreaFilter: calendar.setArea,
    selectedDayStart: new Date(2026, 3, 3), selectedDayEnd: new Date(2026, 3, 4),
    selectedDayScheduledTasks: [], selectedDateTimedEvents: [], selectedDayNowTop: null,
    formatHourLabel: String, isToday: () => false, toRgba: (value: string) => value,
    getCalendarItemsForDate: () => [{ id: 'done', title: 'Done', kind: 'completed', task: { id: 'old', status: 'archived' } }],
    selectedDateCompleted: [{ id: 'old', title: 'History', status: 'archived' }], selectedDateScheduled: [], selectedDateDeadlines: [],
    selectedDateExternalEvents: [], searchCandidates: [], externalCalendars: [],
    t: (key: string) => key, tr: (key: string) => key, tc: { secondaryText: '#777', danger: '#f00' }, showCompleted: true,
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

it('offers a direct folder reset on an empty month without first choosing a date', () => {
  let tree!: ReturnType<typeof create>;
  calendar.mode = 'month';
  calendar.emptyMonth = true;
  try {
    act(() => { tree = create(<CalendarView />); });
    act(() => tree.root.findByProps({ accessibilityLabel: '查看全部文件夹' }).props.onPress());
    expect(calendar.setArea).toHaveBeenCalledExactlyOnceWith({ included: [], excluded: [] });
  } finally {
    calendar.emptyMonth = false;
    calendar.mode = 'week';
    act(() => tree?.unmount());
  }
});

it.each(['day', 'week'])('distinguishes history from urgent items in %s mode', mode => {
  let tree!: ReturnType<typeof create>;
  calendar.mode = mode;
  try {
    act(() => { tree = create(<CalendarView />); });
    const title = tree.root.findByProps({ children: 'Done' });
    expect(StyleSheet.flatten(title.props.style)).toMatchObject({ color: '#777', textDecorationLine: 'line-through' });
    if (mode === 'week') {
      expect(StyleSheet.flatten(title.parent!.props.style).borderLeftColor).toBe('#777');
    }
  } finally {
    calendar.mode = 'week';
    act(() => tree?.unmount());
  }
});

it('shows history in month details instead of an empty message, and closes only that pane on Back', () => {
  let tree!: ReturnType<typeof create>;
  calendar.mode = 'month';
  try {
    act(() => { tree = create(<NavigationContext.Provider value={{ isFocused: () => true } as never}><CalendarView /></NavigationContext.Provider>); });
    expect(tree.root.findAllByProps({ children: 'History' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ children: 'calendar.noTasks' })).toHaveLength(0);
    act(() => { expect(calendar.back.mock.lastCall![0]()).toBe(true); });
    expect(calendar.select).toHaveBeenCalledExactlyOnceWith(null);
  } finally {
    calendar.mode = 'week';
    act(() => tree?.unmount());
  }
});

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
