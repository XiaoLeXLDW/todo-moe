import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScrollView } from 'react-native';
import { MoeMotionPreview } from './MoeMotionPreview';
import { moeHaptic } from './haptics';
import { MoeCheckButton } from './MoeCheckButton';
import { MoeCompletionCheck } from './MoeCompletionCheck';
import { MoeCelebrationVisual } from './MoeCelebrationVisual';
import { MoeCelebrationLayerHost } from './MoeCelebrationLayer';

const state = vi.hoisted(() => ({ motion: 'lively', reduced: false, celebration: true, listeners: new Set<(state: string) => void>() }));
const reflows = vi.hoisted(() => [] as ((finished: boolean) => void)[]);
vi.mock('react-native-reanimated', async original => ({
  ...await original() as object,
  withTiming: (target: number, config: { duration: number }, finish?: (finished: boolean) => void) => {
    if (config.duration === 180 && finish) reflows.push(finish);
    return target;
  },
}));
vi.mock('./haptics', () => ({ moeHaptic: vi.fn() }));
vi.mock('./preferences', () => ({ useMoePreferences: () => ({ motion: state.motion, celebration: state.celebration }) }));
vi.mock('../hooks/use-reduced-motion', () => ({ useReducedMotion: () => state.reduced }));
vi.mock('../hooks/use-theme-colors', () => ({ useThemeColors: () => ({ text: '#111', secondaryText: '#555', success: '#187', tint: '#178', cardBg: '#fff', border: '#ccc' }) }));
vi.mock('../hooks/use-theme-tokens', () => ({ useThemeTokens: () => ({ isMaterial: false, isDark: false, state: {} }) }));
vi.mock('../contexts/language-context', () => ({ useLanguage: () => ({ language: 'zh' }) }));
vi.mock('react-native', async original => ({ ...await original() as object, AppState: {
  currentState: 'active', addEventListener: (_: string, listener: (state: string) => void) => {
    state.listeners.add(listener); return { remove: () => state.listeners.delete(listener) };
  },
} }));
let tree: ReactTestRenderer;
const buttons = () => tree.root.findAll(node => String(node.type) === 'Pressable' && node.props.accessibilityRole === 'button');
beforeEach(() => {
  state.motion = 'lively'; state.reduced = false; state.celebration = true;
  vi.useFakeTimers();
  reflows.length = 0;
  act(() => { tree = create(<MoeMotionPreview />); });
});
afterEach(() => {
  act(() => tree.unmount());
  expect(vi.getTimerCount()).toBe(0);
  expect(state.listeners.size).toBe(0);
  vi.useRealTimers(); vi.restoreAllMocks();
});
it('treats twenty rapid task presses as twenty wins without implicit Undo', () => {
  vi.mocked(moeHaptic).mockClear();
  const row = () => tree.root.find(node => String(node.type) === 'Pressable' && node.props.accessibilityRole === 'checkbox'
    && !!node.props.accessibilityValue?.text);
  for (let i = 0; i < 20; i++) act(() => row().props.onPress());
  expect(row().props.accessibilityValue.text).toBe('留一点时间散步');
  expect(vi.mocked(moeHaptic).mock.calls.map(call => call[0])).toEqual(Array(20).fill('taskConfirmed'));
});
it('keeps the task and list demos independent even before either one has finished', () => {
  act(() => buttons()[0].props.onPress());
  expect(tree.root.findByType(MoeCheckButton).props.checked).toBe(false);
  act(() => tree.root.findByType(MoeCheckButton).props.onPress());
  expect(JSON.stringify(tree.toJSON())).toContain('演示清单已完成');
});
it('supports immediate completion and Undo without waiting for native animation callbacks', () => {
  act(() => tree.root.findByType(MoeCheckButton).props.onPress());
  expect(tree.root.findByType(MoeCheckButton).props.checked).toBe(true);
  act(() => buttons()[1].props.onPress());
  expect(tree.root.findByType(MoeCheckButton).props.checked).toBe(false);
  expect(tree.root.findAllByType(MoeCompletionCheck)).toHaveLength(0);
});
it('lets an explicit preview play without enabling real celebrations or overriding reduced motion', () => {
  state.celebration = false;
  state.reduced = true;
  act(() => tree.update(<MoeMotionPreview />));
  act(() => buttons()[0].props.onPress());
  expect(tree.root.findByType(MoeCelebrationVisual).props.motion).toMatchObject({ reduced: true, particles: false });
  expect(state.celebration).toBe(false);
});
it.each(['standard', 'lively', 'maximal', 'simple'])('clears the actual glyph after repeated toggles and reset in %s mode', motion => {
  state.motion = motion;
  act(() => tree.update(<MoeMotionPreview />));
  for (let index = 0; index < 5; index++) {
    act(() => tree.root.findByType(MoeCheckButton).props.onPress());
    expect(tree.root.findAllByType(MoeCompletionCheck)).toHaveLength(motion === 'simple' ? 0 : 1);
    if (index % 2) {
      act(() => tree.root.findByType(MoeCheckButton).props.onPress());
      expect(tree.root.findAllByType(MoeCompletionCheck)).toHaveLength(motion === 'simple' ? 0 : 1);
    }
    act(() => buttons()[1].props.onPress());
    expect(tree.root.findAllByType(MoeCompletionCheck)).toHaveLength(0);
  }
});
it('promotes the next row on each finished reflow and resets the queue on Undo', () => {
  const cycle = () => {
    act(() => tree.root.findByType(MoeCheckButton).props.onPress());
    const completion = reflows.pop();
    expect(completion).toBeTypeOf('function');
    act(() => completion?.(true));
    expect(tree.root.findByType(MoeCheckButton).props.checked).toBe(false);
  };
  for (const expected of ['整理明天的清单', '留一点时间散步']) {
    cycle();
    expect(tree.root.findByType(MoeCheckButton).parent?.findAllByType('Text' as never)[0].props.children).toBe(expected);
  }
  act(() => buttons()[1].props.onPress());
  expect(tree.root.findByType(MoeCheckButton).parent?.findAllByType('Text' as never)[0].props.children).toBe('给今天一个小小的完成');
});
it('repeated list completion then Undo removes the decoration and pending expiry', () => {
  for (let n = 0; n < 8; n++) act(() => buttons()[0].props.onPress());
  expect(vi.getTimerCount()).toBe(1);
  expect(JSON.stringify(tree.toJSON())).toContain('演示清单已完成');
  expect(tree.root.findByType(MoeCelebrationVisual).props.motion).toMatchObject({ celebrationMs: 1000 });
  act(() => buttons()[1].props.onPress());
  expect(vi.getTimerCount()).toBe(0);
  expect(JSON.stringify(tree.toJSON())).not.toContain('演示清单已完成');
  expect(tree.root.findByType(MoeCheckButton).props.checked).toBe(false);
});
it('background and changing motion cancel the current preview', () => {
  act(() => buttons()[0].props.onPress());
  act(() => state.listeners.forEach(listener => listener('background')));
  expect(vi.getTimerCount()).toBe(0);
  expect(tree.root.findByType(MoeCheckButton).props.checked).toBe(false);
  act(() => buttons()[0].props.onPress());
  state.motion = 'simple';
  act(() => tree.update(<MoeMotionPreview />));
  expect(vi.getTimerCount()).toBe(0);
  expect(tree.root.findByType(MoeCheckButton).props.checked).toBe(false);
});

it('renders list celebration outside the clipping settings scroll viewport', () => {
  act(() => tree.update(<MoeCelebrationLayerHost><ScrollView testID="settings-scroll-clip" style={{ height: 240, overflow: 'hidden' }}>
    <MoeMotionPreview />
  </ScrollView></MoeCelebrationLayerHost>));
  act(() => buttons()[0].props.onPress());
  let ancestor = tree.root.findByType(MoeCelebrationVisual).parent;
  let insideScroll = false;
  while (ancestor) {
    if (ancestor.props.testID === 'settings-scroll-clip') insideScroll = true;
    ancestor = ancestor.parent;
  }
  expect(insideScroll).toBe(false);
});
