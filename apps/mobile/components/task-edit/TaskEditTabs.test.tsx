import React from 'react';
import { Animated, Keyboard, Pressable, StyleSheet, type LayoutChangeEvent, type ScrollView } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MOE_VISUAL } from '@/moe/visual-system';
import { AppPressable } from '../app-pressable';
import { TaskEditTabs } from './TaskEditTabs';
import { useTaskEditPager } from './use-task-edit-pager';
import type { TaskEditTab } from './use-task-edit-state';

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
const end = (x: number, target = pager) => target.handleMomentumScrollEnd({
  nativeEvent: { contentOffset: { x } },
} as Parameters<typeof pager.handleMomentumScrollEnd>[0]);
const indicator = () => StyleSheet.flatten(tree.root.findByType(Animated.View).props.style);
const tabs = () => tree.root.findAllByType(Pressable);
const track = () => tree.root.findByProps({ accessibilityRole: 'tablist' });

function Editor({ taskId = 'a', visible = true, openingTab = 'view', sessionId = 1 }: {
  taskId?: string; visible?: boolean; openingTab?: TaskEditTab; sessionId?: number;
}) {
  const [selection, select] = React.useState<{ sessionId: number; tab: TaskEditTab }>();
  const editTab = selection?.sessionId === sessionId ? selection.tab : openingTab;
  const setEditTab = (next: React.SetStateAction<TaskEditTab>) =>
    select({ sessionId, tab: typeof next === 'function' ? next(editTab) : next });
  pager = useTaskEditPager({ editTab, setEditTab, taskId, visible, openingTab, sessionId, isMarkdownOverlayOpen: false });
  return <TaskEditTabs editTab={editTab} onTabPress={pager.handleTabPress} scrollX={pager.scrollX}
    isUserPaging={pager.isUserPaging} containerWidth={pager.containerWidth} reducedMotion={pager.reducedMotion} />;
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

it('pins the selected slot until a gesture and maps the full pager distance to one inner track slot', () => {
  expect(pager.initialContentOffset).toEqual({ x: 390, y: 0 });
  expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ x: 400, animated: false });
  expect(track().props.onLayout).toBeUndefined();
  expect(indicator()).toMatchObject({ width: '50%', left: '50%' });
  expect(indicator().transform).toBeUndefined();
  expect(pager.handleScroll).toBeUndefined();
  expect(Animated.event).not.toHaveBeenCalled();
  act(() => pager.handleScrollBeginDrag());
  expect(pager.handleScroll).toBeDefined();
  expect(indicator()).toMatchObject({ width: 183, transform: [{ translateX: {
    inputRange: [0, 400], outputRange: [0, 183], extrapolate: 'clamp', value: pager.scrollX,
  } }] });
  expect(Animated.event).toHaveBeenCalledExactlyOnceWith(
    [{ nativeEvent: { contentOffset: { x: pager.scrollX } } }], { useNativeDriver: true });
  expect(tabs().map(tab => tab.props.accessibilityState.selected)).toEqual([false, true]);
  for (const tab of tabs()) {
    expect(tab.props.unstable_pressDelay).toBe(0);
    expect(StyleSheet.flatten(tab.props.style)).toMatchObject({
      minHeight: 48, zIndex: 1, borderRadius: MOE_VISUAL.pillRadius,
    });
  }
  expect(tree.root.findAllByType(AppPressable).map(tab => tab.props.scaleOnPress)).toEqual([false, false]);
  act(() => pager.handleContainerLayout(layout(539.95)));
  expect(indicator()).toMatchObject({ width: 253, transform: [{ translateX: {
    inputRange: [0, 540], outputRange: [0, 253],
  } }] });
  expect(scrollTo).toHaveBeenLastCalledWith({ x: 540, animated: false });
});

it('never exposes a stale native offset or momentum end on view → checklist → view, even on the first commit', () => {
  const verifyOpening = (tab: TaskEditTab) => {
    const view = tab === 'view';
    expect(pager.isUserPaging).toBe(false);
    expect(pager.handleScroll).toBeUndefined();
    expect(Animated.event).not.toHaveBeenCalled();
    expect(pager.initialContentOffset).toEqual({ x: view ? 390 : 0, y: 0 });
    expect(scrollTo).toHaveBeenLastCalledWith({ x: view ? 400 : 0, animated: false });
    expect(indicator()).toMatchObject({ width: '50%', left: view ? '50%' : 0 });
    expect(indicator().transform).toBeUndefined();
    // Simulate the native driver sending the opposite offset before scrollTo settles.
    act(() => {
      pager.scrollX.setValue(view ? 0 : 400);
      end(view ? 0 : 400);
    });
    expect(tabs().map(tab => tab.props.accessibilityState.selected)).toEqual([!view, view]);
    expect(indicator().transform).toBeUndefined();
    expect(indicator().left).toBe(view ? '50%' : 0);
  };
  verifyOpening('view');
  for (const [sessionId, openingTab] of [[2, 'task'], [3, 'view']] as const) {
    act(() => pager.handleScrollBeginDrag());
    const old = pager;
    act(() => tree.update(<Editor visible={false} />));
    vi.mocked(Animated.event).mockClear();
    act(() => tree.update(<Editor openingTab={openingTab} sessionId={sessionId} />));
    expect(pager.scrollX).not.toBe(old.scrollX);
    verifyOpening(openingTab);
    act(() => {
      pager.handleScrollBeginDrag();
      end(openingTab === 'view' ? 0 : 400, old);
    });
    expect(pager.isUserPaging).toBe(true);
    expect(tabs()[1].props.accessibilityState.selected).toBe(openingTab === 'view');
  }
});

it('never overrides a tap with an immediate or delayed jump and lets a new gesture take over', () => {
  scrollTo.mockClear();
  const setValue = vi.spyOn(pager.scrollX, 'setValue');
  const dismiss = vi.spyOn(Keyboard, 'dismiss');
  act(() => tabs()[0].props.onPress());
  const driver = pager.handleScroll;
  expect(driver).toBeDefined();
  expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ x: 0, animated: true });
  expect(indicator()).toMatchObject({ transform: [{ translateX: { value: pager.scrollX } }] });
  act(() => { vi.advanceTimersByTime(300); });
  expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ x: 0, animated: true });
  act(() => tabs()[1].props.onPress());
  expect(scrollTo).toHaveBeenLastCalledWith({ x: 400, animated: true });
  expect(dismiss).toHaveBeenCalledOnce();
  act(() => end(0)); // stale end of the first press
  expect(tabs()[1].props.accessibilityState.selected).toBe(true);
  act(() => { pager.handleScrollBeginDrag(); end(0); });
  expect(tabs()[0].props.accessibilityState.selected).toBe(true);
  expect(pager.handleScroll).toBe(driver);
  act(() => end(400)); // no gesture in progress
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
  act(() => tree.update(<Editor taskId="b" />));
  expect(scrollTo).toHaveBeenCalledTimes(2);
  act(() => tabs()[0].props.onPress());
  expect(scrollTo).toHaveBeenLastCalledWith({ x: 0, animated: false });
  expect(indicator()).toMatchObject({ left: 0, width: '50%' });
  expect(indicator().transform).toBeUndefined();
});
