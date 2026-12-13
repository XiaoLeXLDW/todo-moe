import React from 'react';
import { Animated, Keyboard, Pressable, StyleSheet, type LayoutChangeEvent, type ScrollView } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TaskEditTabs } from './TaskEditTabs';
import { useTaskEditPager } from './use-task-edit-pager';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('@/hooks/use-theme-tokens', () => ({ useThemeTokens: () => ({ isMaterial: false }) }));
vi.mock('../../hooks/use-reduced-motion', () => ({ useReducedMotion: () => motion.reduced }));
vi.mock('../../hooks/use-theme-colors', () => ({ useThemeColors: () => ({
  cardBg: '#fff', tint: '#234', filterBg: '#eee', border: '#ccc', text: '#222', onTint: '#fff',
}) }));
vi.mock('../../contexts/language-context', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));

let tree: ReactTestRenderer;
let pager: ReturnType<typeof useTaskEditPager>;
const scrollTo = vi.fn();
const layout = (width: number) => ({ nativeEvent: { layout: { width } } } as LayoutChangeEvent);
const end = (x: number) => pager.handleMomentumScrollEnd({
  nativeEvent: { contentOffset: { x } },
} as Parameters<typeof pager.handleMomentumScrollEnd>[0]);
const indicator = () => StyleSheet.flatten(tree.root.findByType(Animated.View).props.style);
const tabs = () => tree.root.findAllByType(Pressable);
const track = () => tree.root.findByProps({ accessibilityRole: 'tablist' });

function Editor({ taskId = 'a', visible = true }: { taskId?: string; visible?: boolean }) {
  const [editTab, setEditTab] = React.useState<'task' | 'view'>('view');
  pager = useTaskEditPager({ editTab, setEditTab, taskId, visible, isMarkdownOverlayOpen: false });
  return <TaskEditTabs editTab={editTab} onTabPress={pager.handleTabPress} scrollX={pager.scrollX}
    containerWidth={pager.containerWidth} reducedMotion={pager.reducedMotion} />;
}

beforeEach(() => {
  vi.useFakeTimers();
  motion.reduced = false;
  scrollTo.mockReset();
  vi.spyOn(Animated, 'event');
  act(() => { tree = create(<Editor visible={false} />); });
  pager.scrollRef.current = { scrollTo } as unknown as ScrollView;
  act(() => {
    tree.update(<Editor />);
    pager.handleContainerLayout(layout(400));
  });
});
afterEach(() => {
  act(() => tree.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('starts on Preview and maps the full pager distance to exactly one inner track slot', () => {
  expect(pager.initialContentOffset).toEqual({ x: 390, y: 0 });
  expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ x: 400, animated: false });
  expect(indicator()).toMatchObject({ width: '50%', left: '50%' });
  act(() => track().props.onLayout(layout(368)));
  expect(indicator()).toMatchObject({ width: 183, transform: [{ translateX: {
    inputRange: [0, 400], outputRange: [0, 183], extrapolate: 'clamp', value: pager.scrollX,
  } }] });
  expect(Animated.event).toHaveBeenCalledExactlyOnceWith(
    [{ nativeEvent: { contentOffset: { x: pager.scrollX } } }], { useNativeDriver: true });
  expect(tabs().map(tab => tab.props.accessibilityState.selected)).toEqual([false, true]);
  for (const tab of tabs()) {
    expect(tab.props.unstable_pressDelay).toBe(0);
    expect(StyleSheet.flatten(tab.props.style)).toMatchObject({ minHeight: 48, zIndex: 1 });
  }
  act(() => { pager.handleContainerLayout(layout(540)); track().props.onLayout(layout(500)); });
  expect(indicator()).toMatchObject({ width: 249, transform: [{ translateX: {
    inputRange: [0, 540], outputRange: [0, 249],
  } }] });
  expect(scrollTo).toHaveBeenLastCalledWith({ x: 540, animated: false });
});

it('never overrides a tap with an immediate or delayed jump and lets a new gesture take over', () => {
  scrollTo.mockClear();
  const setValue = vi.spyOn(pager.scrollX, 'setValue');
  const dismiss = vi.spyOn(Keyboard, 'dismiss');
  act(() => tabs()[0].props.onPress());
  act(() => { vi.advanceTimersByTime(300); });
  expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ x: 0, animated: true });
  act(() => tabs()[1].props.onPress());
  expect(scrollTo).toHaveBeenLastCalledWith({ x: 400, animated: true });
  expect(dismiss).toHaveBeenCalledOnce();
  act(() => end(0)); // stale end of the first press
  expect(tabs()[1].props.accessibilityState.selected).toBe(true);
  act(() => { pager.handleScrollBeginDrag(); end(0); });
  expect(tabs()[0].props.accessibilityState.selected).toBe(true);
  act(() => { pager.handleScrollBeginDrag(); end(400); });
  expect(tabs()[1].props.accessibilityState.selected).toBe(true);
  expect(setValue).not.toHaveBeenCalled();
  expect(scrollTo).toHaveBeenCalledTimes(2);
  expect(Animated.event).toHaveBeenCalledOnce();
});

it('recalibrates on task changes and reopening, with no moving indicator in reduced motion', () => {
  scrollTo.mockClear();
  act(() => tree.update(<Editor taskId="b" />));
  expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ x: 400, animated: false });
  act(() => tree.update(<Editor taskId="b" visible={false} />));
  motion.reduced = true;
  act(() => { tree.update(<Editor taskId="b" />); track().props.onLayout(layout(368)); });
  expect(scrollTo).toHaveBeenCalledTimes(2);
  act(() => tabs()[0].props.onPress());
  expect(scrollTo).toHaveBeenLastCalledWith({ x: 0, animated: false });
  expect(indicator()).toMatchObject({ left: 0, width: '50%' });
  expect(indicator().transform).toBeUndefined();
});
