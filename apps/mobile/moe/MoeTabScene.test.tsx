import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { useTaskStore } from '@mindwtr/core';
import { useTabTaskStore } from './use-tab-task-store';
import { MoeTabScene } from './MoeTabScene';
import { MoeSelectionRouteContext } from './MoeSelectionChrome';
import { tabHeaderLayout } from './navigation';
import { MOE_TAB_BOTTOM_PADDING, MOE_TAB_OCCUPIED } from './tab-insets';
import { MOE_VISUAL } from './visual-system';

const tab = vi.hoisted(() => ({ active: true }));
vi.mock('@react-navigation/native', () => ({ useIsFocused: () => tab.active }));

it('skips task projection on blurred writes and renders the latest snapshot on the first focused commit', () => {
  const original = useTaskStore.getState().highlightTaskId;
  const select = vi.fn((state: ReturnType<typeof useTaskStore.getState>) => state.highlightTaskId);
  const renders: (typeof original)[] = [];
  function Screen() {
    renders.push(useTabTaskStore(select));
    return null;
  }
  const page = () => <MoeTabScene route={{ key: 'focus' }}><Screen /></MoeTabScene>;
  let tree!: ReactTestRenderer;
  try {
    act(() => { tree = create(page()); });
    act(() => useTaskStore.setState({ highlightTaskId: 'old' }));
    expect(renders.at(-1)).toBe('old');
    tab.active = false;
    act(() => tree.update(page()));
    select.mockClear();
    renders.length = 0;
    act(() => useTaskStore.setState({ highlightTaskId: 'new' }));
    expect(select).not.toHaveBeenCalled();
    expect(renders).toEqual([]);
    tab.active = true;
    act(() => tree.update(page()));
    expect(renders[0]).toBe('new');
  } finally {
    tab.active = true;
    act(() => tree.unmount());
    useTaskStore.setState({ highlightTaskId: original });
  }
});

it('retains the selection owner without a native scene wrapper or post-focus transform', () => {
  function Screen() {
    return React.createElement('Screen', { owner: React.useContext(MoeSelectionRouteContext) });
  }
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<></>); });
  for (const key of ['focus', 'inbox', 'projects', 'focus']) {
    act(() => tree.update(<MoeTabScene route={{ key }}><Screen /></MoeTabScene>));
    expect(tree.toJSON()).toEqual({ type: 'Screen', props: { owner: key }, children: null });
  }
  act(() => tree.unmount());
});

it.each([[320, 0], [360, 16], [400, 0], [600, 32]])('reserves centered title and four touch targets at %ddp with %ddp cutouts', (width, inset) => {
  const { titleWidth, areaWidth, side, gap, button } = tabHeaderLayout(width, inset);
  expect(titleWidth).toBeGreaterThanOrEqual(3 * 17 * 1.15);
  expect(areaWidth).toBeGreaterThanOrEqual(48);
  expect(side).toBeGreaterThan(inset);
  expect(side + button + areaWidth + gap).toBeLessThanOrEqual((width - titleWidth) / 2);
  expect(side + 2 * button + gap).toBeLessThanOrEqual((width - titleWidth) / 2);
  if (width === 400) expect(areaWidth).toBe(96);
});

it('fits three padded slots and the full capture target within the 400dp viewport', () => {
  const { bar, pageGutter } = MOE_VISUAL;
  const width = Math.min(bar.maxWidth, 400 - pageGutter * 2);
  expect((width - bar.captureSize - bar.gap - 2 * bar.inset) / 3).toBeCloseTo(94.67, 2);
  expect(bar.height).toBe(bar.captureSize);
  expect(bar.height - 2 * bar.inset).toBe(56);
  expect([MOE_TAB_OCCUPIED, MOE_TAB_BOTTOM_PADDING]).toEqual([78, 96]);
});
