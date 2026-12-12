import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { expect, it } from 'vitest';
import { MoeTabScene } from './MoeTabScene';
import { MoeSelectionRouteContext } from './MoeSelectionChrome';
import { tabHeaderLayout } from './navigation';
import { MOE_TAB_BOTTOM_PADDING, MOE_TAB_OCCUPIED } from './tab-insets';
import { MOE_VISUAL } from './visual-system';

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
