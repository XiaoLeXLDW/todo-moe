import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { MoeTabScene } from './MoeTabScene';
import { MOE_TAB_BOTTOM_PADDING, MOE_TAB_OCCUPIED } from './tab-insets';
import { MOE_VISUAL } from './visual-system';

const state = vi.hoisted(() => ({ focused: true, reduced: false, offsets: [] as number[], frames: vi.fn() }));
vi.mock('@react-navigation/native', () => ({ useIsFocused: () => state.focused }));
vi.mock('../hooks/use-reduced-motion', () => ({ useReducedMotion: () => state.reduced }));
vi.mock('./frame-rate', () => ({ requestMotionFrames: state.frames }));
vi.mock('react-native-reanimated', async original => ({
  ...await original() as object,
  useSharedValue: () => React.useRef({
    get value() { return 0; },
    set value(x: number) { if (x) state.offsets.push(x); },
  }).current,
}));

it('tracks committed visual tab order and suppresses first render, background and reduced transitions', () => {
  const lastTab = { current: null as number | null };
  const scene = (name: string) => <MoeTabScene name={name} lastTab={lastTab} />;
  let tree!: ReactTestRenderer;
  act(() => { tree = create(scene('focus')); });
  state.focused = false;
  act(() => tree.update(scene('inbox')));
  expect(lastTab.current).toBe(0);
  state.focused = true;
  act(() => tree.update(scene('inbox')));
  act(() => tree.update(scene('projects')));
  state.reduced = true;
  act(() => tree.update(scene('focus')));
  expect(lastTab.current).toBe(0);
  expect(state.offsets).toEqual([16, -16]);
  expect(state.frames.mock.calls).toEqual([[168], [168]]);
  act(() => tree.unmount());
});

it('fits three padded slots and the full capture target within the 400dp viewport', () => {
  const { bar, pageGutter } = MOE_VISUAL;
  const width = Math.min(bar.maxWidth, 400 - pageGutter * 2);
  expect((width - bar.captureSize - bar.gap - 2 * bar.inset) / 3).toBeCloseTo(94.67, 2);
  expect(bar.height).toBe(bar.captureSize);
  expect(bar.height - 2 * bar.inset).toBe(56);
  expect([MOE_TAB_OCCUPIED, MOE_TAB_BOTTOM_PADDING]).toEqual([78, 96]);
});
