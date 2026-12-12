import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AppState } from 'react-native';
import * as Reanimated from 'react-native-reanimated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MoeCelebration } from './MoeCelebration';
import { MoeCelebrationLayerHost } from './MoeCelebrationLayer';
import { MoeCelebrationVisual } from './MoeCelebrationVisual';
import { cancelMoeCompletion, publishListCompleted } from './completion';
import { setMoePreferences } from './preferences';
import { DEFAULT_MOE_PREFERENCES } from './preference-model';

const native = vi.hoisted(() => ({
  focused: true,
  reduced: false,
  appListeners: new Map<string, Set<(state?: string) => void>>(),
  motionListeners: new Set<(reduced: boolean) => void>(),
}));
vi.mock('@react-navigation/native', () => ({ useIsFocused: () => native.focused }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {
  getItem: vi.fn().mockResolvedValue(null), setItem: vi.fn().mockResolvedValue(undefined),
} }));
vi.mock('../contexts/language-context', () => ({ useLanguage: () => ({ language: 'zh' }) }));
vi.mock('../hooks/use-theme-colors', () => ({ useThemeColors: () => ({
  cardBg: '#fff', success: '#287', text: '#222', tint: '#867',
}) }));
vi.mock('react-native', async importOriginal => {
  const original = await importOriginal<typeof import('react-native')>();
  return { ...original,
    AppState: { currentState: 'active', addEventListener: (name: string, listener: (state?: string) => void) => {
      const listeners = native.appListeners.get(name) ?? new Set();
      native.appListeners.set(name, listeners);
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    } },
    AccessibilityInfo: {
      isReduceMotionEnabled: async () => native.reduced,
      addEventListener: (_: string, listener: (reduced: boolean) => void) => {
        native.motionListeners.add(listener);
        return { remove: () => native.motionListeners.delete(listener) };
      },
    },
  };
});

let tree: ReactTestRenderer | undefined;
const mount = async () => { await act(async () => { tree = create(<MoeCelebration />); }); };
const complete = (operationId: number, title = '旅行准备') => act(() => {
  publishListCompleted({ operationId, projectId: `project-${operationId}`, title });
});
const visibleText = () => JSON.stringify(tree?.toJSON());
const renderedStyle = (style: unknown) => Object.assign({}, ...[style].flat(Infinity));

beforeEach(async () => {
  native.focused = true;
  native.reduced = false;
  AppState.currentState = 'active';
  await setMoePreferences({ ...DEFAULT_MOE_PREFERENCES, motion: 'standard' });
  vi.useFakeTimers();
  vi.spyOn(Reanimated, 'cancelAnimation');
  vi.spyOn(Reanimated, 'withTiming');
});
afterEach(() => {
  if (tree) act(() => tree?.unmount());
  tree = undefined;
  expect(vi.getTimerCount()).toBe(0);
  expect([...native.appListeners.values()].every(listeners => listeners.size === 0)).toBe(true);
  expect(native.motionListeners.size).toBe(0);
  native.appListeners.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Moe Moment completion feedback', () => {
  it('keeps the newest reward through a dialog and an earlier operation’s Undo', async () => {
    await mount();
    complete(11);
    act(() => native.appListeners.get('blur')?.forEach(listener => listener()));
    complete(12, '第二张清单');
    expect(visibleText()).toContain('第二张清单');
    act(() => cancelMoeCompletion('previous', 11));
    expect(visibleText()).toContain('第二张清单');
    act(() => cancelMoeCompletion('latest', 12));
    expect(tree?.toJSON()).toBeNull();
  });
  it('cancels a retained tab reward on scope change, including its timer and later re-renders', async () => {
    const route = (scope: string) => <MoeCelebrationLayerHost scopeKey={scope}><MoeCelebration /></MoeCelebrationLayerHost>;
    await act(async () => { tree = create(route('today')); });
    complete(9);
    expect(vi.getTimerCount()).toBe(1);
    act(() => tree!.update(route('inbox')));
    expect(vi.getTimerCount()).toBe(0);
    act(() => tree!.update(route('inbox')));
    act(() => tree!.update(route('today')));
    expect(visibleText()).not.toContain('旅行准备');
    complete(10, '新的清单');
    expect(visibleText()).toContain('新的清单');
  });
  it('gives Maximal a larger list explosion instead of replaying Enhanced more slowly', async () => {
    await setMoePreferences({ motion: 'maximal' });
    await mount(); complete(76);
    const visual = tree!.root.findByType(MoeCelebrationVisual);
    expect(visual.props.motion).toMatchObject({ celebrationMs: 2100, particleProfile: 'maximal' });
    expect(tree!.root.findAllByProps({ variant: 'list', profile: 'maximal', operationId: 76 })).toHaveLength(1);
    expect(renderedStyle(tree!.root.findByProps({ testID: 'moe-celebration-emblem' }).props.style)).toMatchObject({ width: 62, height: 62 });
    act(() => cancelMoeCompletion('completed-task'));
  });
  it('keeps amplified lively feedback for one second and cancels it immediately on Undo', async () => {
    await setMoePreferences({ motion: 'lively' });
    await mount(); complete(77);
    expect(tree!.root.findByType(MoeCelebrationVisual).props.motion.celebrationMs).toBe(1000);
    expect(renderedStyle(tree!.root.findByProps({ testID: 'moe-celebration-emblem' }).props.style)).toMatchObject({ width: 56, height: 56 });
    act(() => { vi.advanceTimersByTime(650); });
    expect(visibleText()).toContain('清单已完成');
    act(() => cancelMoeCompletion('completed-task'));
    expect(tree?.toJSON()).toBeNull();
    act(() => { vi.advanceTimersByTime(500); });
    expect(tree?.toJSON()).toBeNull();
  });
  it.each(['system', 'simple'])('keeps only static text with %s reduced motion', async mode => {
    if (mode === 'system') native.reduced = true;
    else await setMoePreferences({ motion: 'simple' });
    await mount();
    complete(1);
    expect(visibleText()).toContain('✓ 清单已完成');
    expect(visibleText()).not.toContain('✦');
    expect(visibleText()).not.toContain('✧');
    const card = tree!.root.findAll(node => typeof node.type === 'string' && node.props.accessibilityLiveRegion === 'polite')[0];
    expect(renderedStyle(card.props.style).opacity).toBe(1);
    expect(renderedStyle(card.props.style).transform).toBeUndefined();
    expect(Reanimated.withTiming).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(600); });
    expect(tree?.toJSON()).toBeNull();
  });

  it('cancels visible motion when the system reduction preference changes without extending the message lifetime', async () => {
    await mount();
    complete(1);
    act(() => { vi.advanceTimersByTime(100); });
    act(() => { native.motionListeners.forEach(listener => listener(true)); });
    expect(Reanimated.cancelAnimation).toHaveBeenCalled();
    expect(visibleText()).toContain('旅行准备');
    expect(visibleText()).not.toContain('✦');
    act(() => { vi.advanceTimersByTime(500); });
    expect(tree?.toJSON()).toBeNull();
  });

  it('discards navigation-blurred events instead of replaying them on return', async () => {
    await mount();
    complete(1);
    act(() => { native.focused = false; tree!.update(<MoeCelebration />); });
    expect(tree?.toJSON()).toBeNull();
    expect(Reanimated.cancelAnimation).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    complete(2);
    act(() => { native.focused = true; tree!.update(<MoeCelebration />); });
    expect(tree?.toJSON()).toBeNull();
  });

  it('clears synchronously on Undo and lets the next completion own its full lifetime', async () => {
    await mount();
    complete(1, '第一张清单');
    act(() => { vi.advanceTimersByTime(300); });
    act(() => {
      cancelMoeCompletion('completed-task');
      expect(vi.getTimerCount()).toBe(0);
    });
    expect(Reanimated.cancelAnimation).toHaveBeenCalled();
    expect(tree?.toJSON()).toBeNull();
    complete(2, '第二张清单');
    act(() => { vi.advanceTimersByTime(300); });
    expect(visibleText()).toContain('第二张清单');
    act(() => { vi.advanceTimersByTime(300); });
    expect(tree?.toJSON()).toBeNull();
  });

  it('replaces consecutive events and ignores their cancelled timers and animation callbacks', async () => {
    await mount();
    complete(1, '第一张清单');
    act(() => { vi.advanceTimersByTime(300); });
    complete(2, '第二张清单');
    expect(Reanimated.cancelAnimation).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);
    act(() => { vi.advanceTimersByTime(300); });
    expect(visibleText()).not.toContain('第一张清单');
    expect(visibleText()).toContain('第二张清单');
    act(() => { vi.advanceTimersByTime(300); });
    expect(tree?.toJSON()).toBeNull();
    act(() => { tree!.unmount(); });
    tree = undefined;
    complete(3);
    expect(vi.getTimerCount()).toBe(0);
    expect(Reanimated.withTiming).toHaveBeenCalledTimes(2);
  });

  it.each(['background', 'inactive'])('immediately clears feedback on native %s and ignores events until active again', async state => {
    await mount();
    complete(1);
    act(() => {
      AppState.currentState = state as typeof AppState.currentState;
      native.appListeners.get('change')?.forEach(listener => listener(state));
      expect(vi.getTimerCount()).toBe(0);
    });
    expect(Reanimated.cancelAnimation).toHaveBeenCalled();
    expect(tree?.toJSON()).toBeNull();
    complete(2);
    expect(tree?.toJSON()).toBeNull();
    act(() => {
      AppState.currentState = 'active';
      native.appListeners.get('change')?.forEach(listener => listener('active'));
    });
    expect(tree?.toJSON()).toBeNull();
    complete(3, '恢复前台后的新清单');
    expect(visibleText()).toContain('恢复前台后的新清单');
  });

  it('fades its confirmation with one non-interactive central check', async () => {
    await mount();
    complete(1);
    const cards = tree!.root.findAll(node => typeof node.type === 'string' && node.props.accessibilityLiveRegion === 'polite');
    expect(renderedStyle(cards[0].props.style).opacity).toBe(0);
    const emblem = tree!.root.findByProps({ testID: 'moe-celebration-emblem' });
    expect(renderedStyle(emblem.props.style)).toMatchObject({ width: 56, height: 56 });
    expect(emblem.props.pointerEvents).toBe('none');
    expect(emblem.props.accessibilityElementsHidden).toBe(true);
    expect(Reanimated.withTiming).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 600 }));
  });

  it('shows non-blocking feedback briefly and clears it after 600 ms', async () => {
    await mount();
    complete(1);
    expect(visibleText()).toContain('清单已完成');
    expect(tree?.toJSON()).toMatchObject({ props: { pointerEvents: 'none' } });
    act(() => { vi.advanceTimersByTime(599); });
    expect(visibleText()).toContain('旅行准备');
    act(() => { vi.advanceTimersByTime(1); });
    expect(tree?.toJSON()).toBeNull();
  });

  it('ignores completed-list events while celebration is off and only shows fresh events after re-enabling', async () => {
    await setMoePreferences({ celebration: false });
    await mount();
    complete(1);
    expect(tree?.toJSON()).toBeNull();
    expect(Reanimated.withTiming).not.toHaveBeenCalled();
    await act(async () => { await setMoePreferences({ celebration: true }); });
    expect(tree?.toJSON()).toBeNull();
    complete(2, '新的清单');
    expect(visibleText()).toContain('新的清单');
    await act(async () => { await setMoePreferences({ celebration: false }); });
    expect(tree?.toJSON()).toBeNull();
    expect(Reanimated.cancelAnimation).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('activates an explicitly shown modal despite Activity blur and ignores other projects', async () => {
    native.focused = false;
    await act(async () => { tree = create(<MoeCelebration active={false} projectId="project-1" />); });
    complete(1, 'Before onShow'); expect(tree?.toJSON()).toBeNull();
    act(() => native.appListeners.get('blur')?.forEach(listener => listener()));
    act(() => tree!.update(<MoeCelebration active projectId="project-1" />));
    expect(tree?.toJSON()).toBeNull();
    complete(2, 'Other project'); expect(tree?.toJSON()).toBeNull();
    complete(1, 'Shown project'); expect(visibleText()).toContain('Shown project');
    act(() => { vi.advanceTimersByTime(300); });
    complete(2, 'Unrelated completion');
    expect(visibleText()).toContain('Shown project');
    act(() => { vi.advanceTimersByTime(300); });
    expect(tree?.toJSON()).toBeNull();
  });

  it('clears modal feedback on project changes and hiding, with no replay on reactivation', async () => {
    await act(async () => { tree = create(<MoeCelebration active projectId="project-1" />); });
    complete(1, 'Old project');
    act(() => tree!.update(<MoeCelebration active projectId="project-2" />));
    expect(tree?.toJSON()).toBeNull(); expect(vi.getTimerCount()).toBe(0);
    complete(1, 'Stale old project'); expect(tree?.toJSON()).toBeNull();
    complete(2, 'Current project'); expect(visibleText()).toContain('Current project');
    act(() => tree!.update(<MoeCelebration active={false} projectId="project-2" />));
    expect(tree?.toJSON()).toBeNull(); expect(vi.getTimerCount()).toBe(0);
    complete(2, 'Hidden event');
    act(() => { vi.advanceTimersByTime(1000); tree!.update(<MoeCelebration active projectId="project-2" />); });
    expect(tree?.toJSON()).toBeNull();
  });

  it('still clears a scoped modal on Undo and app background', async () => {
    await act(async () => { tree = create(<MoeCelebration active projectId="project-1" />); });
    complete(1); act(() => cancelMoeCompletion('task'));
    expect(tree?.toJSON()).toBeNull(); expect(vi.getTimerCount()).toBe(0);
    complete(1);
    act(() => { AppState.currentState = 'background'; native.appListeners.get('change')?.forEach(listener => listener('background')); });
    expect(tree?.toJSON()).toBeNull(); expect(vi.getTimerCount()).toBe(0);
    complete(1, 'Background event');
    act(() => { AppState.currentState = 'active'; native.appListeners.get('change')?.forEach(listener => listener('active')); });
    expect(tree?.toJSON()).toBeNull();
    complete(1, 'Fresh active event'); expect(visibleText()).toContain('Fresh active event');
  });

});
