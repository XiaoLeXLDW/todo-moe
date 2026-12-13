import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Reanimated from 'react-native-reanimated';
import { MoeCheckButton } from './MoeCheckButton';
import { checkDashOffset, MoeCompletionCheck } from './MoeCompletionCheck';
import { MoeCompletionParticles } from './MoeCompletionParticles';
import { checkImpactScale, resolveMoeCompletionMotion } from './completion-motion';
import type { ThemeColors } from '../hooks/use-theme-colors';

const controls = vi.hoisted(() => ({ reduced: false, motion: 'standard', listeners: new Set<(state: string) => void>() }));
vi.mock('./preferences', () => ({ useMoePreferences: () => ({ motion: controls.motion }) }));
vi.mock('../hooks/use-reduced-motion', () => ({ useReducedMotion: () => controls.reduced }));
vi.mock('./MoeCompletionParticles', () => ({
  useMoeParticleRegistry: () => undefined,
  MoeCompletionParticles: (props: any) => React.createElement('MoeCompletionParticles', props),
}));
vi.mock('react-native', async importOriginal => {
  const original = await importOriginal<typeof import('react-native')>();
  return { ...original, AppState: { currentState: 'active', addEventListener: (_: string, listener: (state: string) => void) => {
    controls.listeners.add(listener); return { remove: () => controls.listeners.delete(listener) };
  } } };
});
const tc = { success: '#287', secondaryText: '#555', onTint: '#fff' } as ThemeColors;
let tree: ReactTestRenderer;
beforeEach(() => { controls.reduced = false; controls.motion = 'standard'; });
afterEach(() => { if (tree) act(() => tree.unmount()); vi.restoreAllMocks(); expect(controls.listeners.size).toBe(0); });
const button = () => tree.root.findByType('Pressable' as any);

describe('completion checkbox interaction', () => {
  it('finishes drawing the Maximal mark while the check is still held dramatically enlarged', () => {
    const motion = resolveMoeCompletionMotion('maximal', false);
    const scaleAt = (t: number) => checkImpactScale(t, motion.pressedScale, motion.completedScale);
    expect(scaleAt(.14)).toBeCloseTo(2.8);
    expect(scaleAt(.38)).toBeLessThan(1);
    expect(scaleAt(1)).toBe(1);
    expect(checkDashOffset(0, true)).toBe(17);
    expect(checkDashOffset(.08, true)).toBeGreaterThan(0);
    expect(checkDashOffset(.14, true)).toBe(0);
    expect(checkDashOffset(.14, false)).toBeGreaterThan(0);
    const timing = vi.spyOn(Reanimated, 'withTiming');
    act(() => { tree = create(<MoeCompletionCheck motion={motion} color="#287" foreground="#fff" />); });
    expect(timing).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 420 }));
    expect(tree.root.findByProps({ strokeDasharray: '17 17' }).props.animatedProps.strokeDashoffset).toBe(17);
  });
  it.each(['lively', 'maximal'] as const)('passes the %s intensity into the real task-particle renderer', motion => {
    controls.motion = motion;
    const props = { disabled: false, label: 'Demo', onPress: vi.fn(), tc };
    act(() => { tree = create(<MoeCheckButton {...props} checked={false} />); });
    act(() => { tree.update(<MoeCheckButton {...props} checked />); });
    expect(tree.root.findByType(MoeCompletionParticles).props.profile).toBe(motion);
  });
  it('removes the visible check immediately on reset even if animation callbacks never finish', () => {
    const props = { disabled: false, label: 'Demo', onPress: vi.fn(), tc };
    act(() => { tree = create(<MoeCheckButton {...props} checked />); });
    expect(tree.root.findAllByType(MoeCompletionCheck)).toHaveLength(1);
    act(() => { tree.update(<MoeCheckButton {...props} checked={false} />); });
    expect(button().props.accessibilityState.checked).toBe(false);
    expect(tree.root.findAllByType(MoeCompletionCheck)).toHaveLength(0);
  });
  it('does not let a delayed press-out interrupt completion or undo feedback', () => {
    const stop = vi.spyOn(Reanimated, 'withSpring');
    const props = { disabled: false, label: 'Complete', onPress: vi.fn(), tc };
    act(() => { tree = create(<MoeCheckButton {...props} checked={false} />); });
    for (const checked of [true, false]) {
      act(() => { button().props.onPressIn(); });
      act(() => { tree.update(<MoeCheckButton {...props} checked={checked} />); });
      stop.mockClear();
      act(() => { button().props.onPressOut(); });
      expect(stop).not.toHaveBeenCalled();
    }
  });
  it('dispatches once immediately without waiting for either press or mark animation', () => {
    const write = vi.fn(), stopPropagation = vi.fn();
    const timing = vi.spyOn(Reanimated, 'withTiming');
    const release = vi.spyOn(Reanimated, 'withSpring');
    act(() => { tree = create(<MoeCheckButton checked={false} disabled={false} label="Complete" onPress={write} tc={tc} />); });
    expect(button().props.unstable_pressDelay).toBe(0);
    act(() => { button().props.onPressIn(); button().props.onPress({ stopPropagation }); });
    expect(timing).toHaveBeenCalledWith(.88, expect.objectContaining({ duration: 48 }));
    expect(release).toHaveBeenCalledOnce();
    act(() => button().props.onPressOut());
    expect(release).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledOnce(); expect(stopPropagation).toHaveBeenCalledOnce();
    expect(button().props.accessibilityState.checked).toBe(false);
  });
  it('cancels a superseded check animation when undo or failure returns the checked prop to false', () => {
    const stop = vi.spyOn(Reanimated, 'cancelAnimation');
    const props = { disabled: false, label: 'Complete', onPress: vi.fn(), tc };
    act(() => { tree = create(<MoeCheckButton {...props} checked={false} />); });
    act(() => { tree.update(<MoeCheckButton {...props} checked />); });
    act(() => { tree.update(<MoeCheckButton {...props} checked={false} />); });
    expect(stop).toHaveBeenCalled(); expect(button().props.accessibilityState.checked).toBe(false);
  });
  it('lets two tasks complete independently while the first visual animation is still running', () => {
    const timing = vi.spyOn(Reanimated, 'withTiming');
    const first = vi.fn(), second = vi.fn();
    act(() => { tree = create(<>
      <MoeCheckButton checked={false} disabled={false} label="First" onPress={first} tc={tc} />
      <MoeCheckButton checked={false} disabled={false} label="Second" onPress={second} tc={tc} />
    </>); });
    const buttons = tree.root.findAllByType('Pressable' as any);
    act(() => { buttons.forEach(node => { node.props.onPressIn(); node.props.onPress({ stopPropagation() {} }); }); });
    expect(first).toHaveBeenCalledOnce(); expect(second).toHaveBeenCalledOnce();
    expect(timing).toHaveBeenCalledTimes(2);
  });
  it('keeps reduced-motion and disabled controls functional without animated feedback', () => {
    controls.reduced = true;
    const timing = vi.spyOn(Reanimated, 'withTiming'), spring = vi.spyOn(Reanimated, 'withSpring'), write = vi.fn();
    const props = { label: 'Complete', onPress: write, tc };
    act(() => { tree = create(<MoeCheckButton {...props} checked={false} disabled />); });
    act(() => { button().props.onPressIn(); button().props.onPress({ stopPropagation() {} }); });
    expect(write).not.toHaveBeenCalled();
    act(() => { tree.update(<MoeCheckButton {...props} checked disabled={false} />); button().props.onPressOut(); });
    expect(timing).not.toHaveBeenCalled(); expect(spring).not.toHaveBeenCalled();
    expect(button().props.accessibilityState.checked).toBe(true);
  });
  it('settles visuals on background and removes its listener when unmounted', () => {
    controls.motion = 'maximal';
    const props = { disabled: false, label: 'Undo', onPress: vi.fn(), tc };
    act(() => { tree = create(<MoeCheckButton {...props} checked={false} />); });
    act(() => { tree.update(<MoeCheckButton {...props} checked />); });
    expect(tree.root.findAllByType(MoeCompletionParticles)).toHaveLength(1);
    act(() => { controls.listeners.forEach(listener => listener('background')); });
    expect(tree.root.findAllByType(MoeCompletionParticles)).toHaveLength(0);
  });
});
