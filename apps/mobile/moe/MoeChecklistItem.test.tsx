import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { StyleSheet } from 'react-native';
import Animated, * as Reanimated from 'react-native-reanimated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ThemeColors } from '../hooks/use-theme-colors';
import { MoeChecklistItem } from './MoeChecklistItem';
import { moeHaptic } from './haptics';
import { requestMotionFrames } from './frame-rate';

const controls = vi.hoisted(() => ({ reduced: false, motion: 'lively' }));
vi.mock('./haptics', () => ({ moeHaptic: vi.fn() }));
vi.mock('./frame-rate', () => ({ requestMotionFrames: vi.fn() }));
vi.mock('./preferences', () => ({ useMoePreferences: () => ({ motion: controls.motion }) }));
vi.mock('../hooks/use-reduced-motion', () => ({ useReducedMotion: () => controls.reduced }));
vi.mock('./MoeCompletionParticles', () => ({
  MoeCompletionParticles: (props: any) => React.createElement('MoeCompletionParticles', props),
  useMoeParticleOrigin: () => ({ ref: null, locate: () => null }),
  useMoeParticleRegistry: () => undefined,
}));

const tc = {
  border: '#333', onTint: '#fff', secondaryText: '#777', success: '#16a34a', text: '#111', tint: '#2563eb',
} as ThemeColors;
let tree: ReactTestRenderer | undefined;

beforeEach(() => { vi.clearAllMocks(); controls.reduced = false; controls.motion = 'lively'; });
afterEach(() => {
  if (tree) act(() => tree?.unmount());
  tree = undefined;
  vi.restoreAllMocks();
});

describe('checklist item feedback', () => {
  it('presses immediately and shows a single optimistic check before the parent settles', async () => {
    const timing = vi.spyOn(Reanimated, 'withTiming');
    let settle!: () => void;
    const write = vi.fn(() => new Promise<void>(resolve => { settle = resolve; }));
    act(() => { tree = create(<MoeChecklistItem checked={false} disabled={false} label="Upload" onPress={write} tc={tc} />); });
    const button = tree!.root.findByType('Pressable' as any);
    expect(button.props.unstable_pressDelay).toBe(0);
    act(() => button.props.onPressIn());
    expect(timing).toHaveBeenCalledWith(.86, expect.objectContaining({ duration: 45 }));
    expect(requestMotionFrames).toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    act(() => button.props.onPress());
    expect(button.props.accessibilityState.checked).toBe(true);
    expect(tree!.root.findAllByType('MoeCompletionParticles' as never)).toHaveLength(1);
    expect(moeHaptic).toHaveBeenCalledExactlyOnceWith('checklistStepConfirmed');
    expect(write).toHaveBeenCalledOnce();
    // Failed write, controlled value never changed. A late press-out cannot
    // restart a press or override the current check animation.
    act(() => button.props.onPressOut());
    await act(async () => settle());
    expect(button.props.accessibilityState.checked).toBe(false);
    expect(tree!.root.findAllByType('MoeCompletionParticles' as never)).toHaveLength(0);
    expect(moeHaptic).toHaveBeenCalledOnce();
  });

  it('reopens immediately and ignores an earlier echo that arrives after the second tap', async () => {
    let finishFirst!: () => void;
    let finishSecond!: () => void;
    const write = vi.fn()
      .mockImplementationOnce(() => new Promise<void>(resolve => { finishFirst = resolve; }))
      .mockImplementationOnce(() => new Promise<void>(resolve => { finishSecond = resolve; }));
    const render = (checked: boolean) => <MoeChecklistItem checked={checked} disabled={false} label="Step" onPress={write} tc={tc} />;
    act(() => { tree = create(render(false)); });
    const button = tree!.root.findByType('Pressable' as any);
    act(() => button.props.onPress());
    act(() => button.props.onPress());
    expect(button.props.accessibilityState.checked).toBe(false);
    expect(moeHaptic).toHaveBeenNthCalledWith(2, 'checklistStepReopened');
    await act(async () => { tree!.update(render(true)); finishFirst(); });
    expect(button.props.accessibilityState.checked).toBe(false);
    expect(tree!.root.findAllByType('MoeCompletionParticles' as never)).toHaveLength(0);
    await act(async () => { tree!.update(render(false)); finishSecond(); });
    expect(button.props.accessibilityState.checked).toBe(false);
    expect(moeHaptic).toHaveBeenCalledTimes(2);
  });

  it('uses the whole row as the checkbox target and keeps a static text strike', () => {
    const write = vi.fn();
    const stopPropagation = vi.fn();
    const styles = vi.spyOn(Reanimated, 'useAnimatedStyle');
    act(() => { tree = create(<MoeChecklistItem checked={false} disabled={false} label="Upload" onPress={write} tc={tc} />); });

    const pressable = tree!.root.findByType('Pressable' as any);
    expect(pressable.findByType(Animated.Text as any).props.children).toBe('Upload');
    const box = pressable.findAllByType(Animated.View).map(node => StyleSheet.flatten(node.props.style))
      .find(style => style?.borderWidth === 1.65);
    expect(box).toMatchObject({ width: 20, height: 20, borderRadius: 7 });
    const stroke = () => pressable.findByProps({ strokeDasharray: '17 17' });
    expect(styles).not.toHaveBeenCalled();
    expect(pressable.findAllByProps({ strokeDasharray: '17 17' })).toHaveLength(0);
    act(() => pressable.props.onPressIn());
    expect(stroke().props.strokeWidth).toBe(2.8);
    expect(stroke().props.animatedProps.strokeDashoffset).toBe(17);
    act(() => pressable.props.onPress({ stopPropagation }));
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(1);
    expect(stroke().props.animatedProps.strokeDashoffset).toBe(0);

    act(() => { tree!.update(<MoeChecklistItem checked disabled={false} label="Upload" onPress={write} tc={tc} />); });
    const label = tree!.root.findByType(Animated.Text as any);
    expect(StyleSheet.flatten(label.props.style).textDecorationLine).toBe('line-through');
  });

  it('animates completion and reopening in opposite directions', () => {
    const timing = vi.spyOn(Reanimated, 'withTiming');
    const props = { disabled: false, label: 'Upload', onPress: vi.fn(), tc };

    act(() => { tree = create(<MoeChecklistItem {...props} checked={false} />); });
    act(() => { tree!.update(<MoeChecklistItem {...props} checked />); });
    expect(timing.mock.calls.some(([value]) => value === 1)).toBe(true);

    timing.mockClear();
    act(() => { tree!.update(<MoeChecklistItem {...props} checked={false} />); });
    expect(timing.mock.calls.filter(([value]) => value === 0).length).toBeGreaterThanOrEqual(2);
    expect(tree!.root.findAll((node) => node.props.pointerEvents === 'none').length).toBeGreaterThan(0);
    expect(tree!.root.findByType('Pressable' as any).props.accessibilityState.checked).toBe(false);
  });

  it.each(['standard', 'lively', 'maximal'])('keeps step particles tied to the %s profile', motion => {
    controls.motion = motion;
    const props = { disabled: false, label: 'Step', onPress: vi.fn(), tc };
    act(() => { tree = create(<MoeChecklistItem {...props} checked={false} />); });
    act(() => tree!.update(<MoeChecklistItem {...props} checked />));
    const particles = tree!.root.findAllByType('MoeCompletionParticles' as never);
    if (motion === 'standard') expect(particles).toHaveLength(0);
    else expect(particles[0].props).toMatchObject({ variant: 'checklist', profile: motion, secondaryColor: tc.tint });
  });

  it('snaps under reduced motion and never dispatches a disabled item', () => {
    controls.reduced = true;
    const timing = vi.spyOn(Reanimated, 'withTiming');
    const write = vi.fn();
    act(() => { tree = create(<MoeChecklistItem checked={false} disabled label="Upload" onPress={write} tc={tc} />); });
    expect(tree!.root.findByType('Pressable' as any).props.onPress).toBeUndefined();
    act(() => { tree!.update(<MoeChecklistItem checked disabled label="Upload" onPress={write} tc={tc} />); });
    expect(timing).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it('keeps a final-step flight alive past the row animation and cancels on reopen', () => {
    vi.useFakeTimers();
    try {
      const props = { disabled: false, label: 'Step', onPress: vi.fn(), tc, finalStep: true };
      act(() => { tree = create(<MoeChecklistItem {...props} checked={false} />); });
      act(() => tree!.update(<MoeChecklistItem {...props} checked />));
      act(() => { vi.advanceTimersByTime(430); });
      expect(tree!.root.findByType('MoeCompletionParticles' as never).props).toMatchObject({ profile: 'maximal', durationMs: 680 });
      act(() => tree!.update(<MoeChecklistItem {...props} checked={false} />));
      expect(tree!.root.findAllByType('MoeCompletionParticles' as never)).toHaveLength(0);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});
