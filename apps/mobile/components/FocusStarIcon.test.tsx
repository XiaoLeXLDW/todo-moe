import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import * as Reanimated from 'react-native-reanimated';
import { afterEach, expect, it, vi } from 'vitest';

import { FocusStarIcon } from './FocusStarIcon';
import { requestMotionFrames } from '@/moe/frame-rate';
import { MOE_VISUAL } from '@/moe/visual-system';

const controls = vi.hoisted(() => ({ reduced: false }));
vi.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => controls.reduced }));
vi.mock('@/moe/frame-rate', () => ({ requestMotionFrames: vi.fn() }));

let tree: ReactTestRenderer;
afterEach(() => {
    act(() => tree.unmount());
    vi.restoreAllMocks();
    vi.clearAllMocks();
});

it.each([false, true])('pulses once for a newly lit star, skipping recycled and reduced rows (reduced %s)', reduced => {
    controls.reduced = reduced;
    const spring = vi.spyOn(Reanimated, 'withSpring');
    const render = (focused: boolean) => <FocusStarIcon focused={focused} inactiveColor="#555" />;
    act(() => { tree = create(render(true)); });
    expect(requestMotionFrames).not.toHaveBeenCalled();
    act(() => tree.update(render(false)));
    act(() => tree.update(render(true)));
    act(() => tree.update(render(true)));
    expect(requestMotionFrames).toHaveBeenCalledTimes(reduced ? 0 : 1);
    if (reduced) expect(spring).not.toHaveBeenCalled();
    else expect(spring).toHaveBeenCalledWith(1, MOE_VISUAL.motion.controlSpring);
});
