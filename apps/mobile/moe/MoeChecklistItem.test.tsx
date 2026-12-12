import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Animated, StyleSheet } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ThemeColors } from '../hooks/use-theme-colors';
import { MoeChecklistItem } from './MoeChecklistItem';

const controls = vi.hoisted(() => ({ reduced: false, motion: 'lively' }));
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

beforeEach(() => { controls.reduced = false; controls.motion = 'lively'; });
afterEach(() => {
  if (tree) act(() => tree?.unmount());
  tree = undefined;
  vi.restoreAllMocks();
});

describe('checklist item feedback', () => {
  it('uses the whole row as the checkbox target and keeps a static text strike', () => {
    const write = vi.fn();
    const stopPropagation = vi.fn();
    act(() => { tree = create(<MoeChecklistItem checked={false} disabled={false} label="Upload" onPress={write} tc={tc} />); });

    const pressable = tree!.root.findByType('Pressable' as any);
    expect(pressable.findByType(Animated.Text as any).props.children).toBe('Upload');
    const box = pressable.findAllByType(Animated.View).map(node => StyleSheet.flatten(node.props.style))
      .find(style => style?.borderWidth === 1.65);
    expect(box).toMatchObject({ width: 20, height: 20, borderRadius: 7 });
    expect(pressable.findByProps({ strokeWidth: 2.8 }).props.size).toBe(13.5);
    act(() => pressable.props.onPress({ stopPropagation }));
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(1);

    act(() => { tree!.update(<MoeChecklistItem checked disabled={false} label="Upload" onPress={write} tc={tc} />); });
    const label = tree!.root.findByType(Animated.Text as any);
    expect(StyleSheet.flatten(label.props.style).textDecorationLine).toBe('line-through');
  });

  it('animates completion and reopening in opposite directions', () => {
    const timing = vi.spyOn(Animated, 'timing').mockReturnValue({ start: vi.fn(), stop: vi.fn() } as any);
    vi.spyOn(Animated, 'spring').mockReturnValue({ start: vi.fn(), stop: vi.fn() } as any);
    vi.spyOn(Animated, 'parallel').mockReturnValue({ start: vi.fn(), stop: vi.fn() } as any);
    const props = { disabled: false, label: 'Upload', onPress: vi.fn(), tc };

    act(() => { tree = create(<MoeChecklistItem {...props} checked={false} />); });
    act(() => { tree!.update(<MoeChecklistItem {...props} checked />); });
    expect(timing.mock.calls.some(([, config]) => config.toValue === 1)).toBe(true);

    timing.mockClear();
    act(() => { tree!.update(<MoeChecklistItem {...props} checked={false} />); });
    expect(timing.mock.calls.filter(([, config]) => config.toValue === 0).length).toBeGreaterThanOrEqual(2);
    expect(tree!.root.findAll((node) => node.props.pointerEvents === 'none').length).toBeGreaterThan(0);
    expect(tree!.root.findByType('Pressable' as any).props.accessibilityState.checked).toBe(false);
  });

  it.each(['standard', 'lively', 'maximal'])('keeps step particles tied to the %s profile', motion => {
    controls.motion = motion;
    vi.spyOn(Animated, 'parallel').mockReturnValue({ start: vi.fn(), stop: vi.fn() } as any);
    const props = { disabled: false, label: 'Step', onPress: vi.fn(), tc };
    act(() => { tree = create(<MoeChecklistItem {...props} checked={false} />); });
    act(() => tree!.update(<MoeChecklistItem {...props} checked />));
    const particles = tree!.root.findAllByType('MoeCompletionParticles' as never);
    if (motion === 'standard') expect(particles).toHaveLength(0);
    else expect(particles[0].props).toMatchObject({ variant: 'checklist', profile: motion, secondaryColor: tc.tint });
  });

  it('snaps under reduced motion and never dispatches a disabled item', () => {
    controls.reduced = true;
    const timing = vi.spyOn(Animated, 'timing');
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
      vi.spyOn(Animated, 'parallel').mockReturnValue({ start: (done: any) => done({ finished: true }), stop: vi.fn() } as any);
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
