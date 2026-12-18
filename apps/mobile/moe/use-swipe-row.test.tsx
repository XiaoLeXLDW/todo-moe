import React from 'react';
import { NavigationContext } from '@react-navigation/core';
import type { Swipeable } from 'react-native-gesture-handler';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import { closeOpenSwipe, useSwipeRow } from './use-swipe-row';

it('closes only the previous rail on touch and releases ownership on scroll, blur, disable and unmount', () => {
    const a = { current: { close: vi.fn() } };
    const b = { current: { close: vi.fn() } };
    const unsubscribe = vi.fn();
    const navigation = { addListener: vi.fn(() => unsubscribe) };
    let first!: ReturnType<typeof useSwipeRow>;
    let second!: ReturnType<typeof useSwipeRow>;
    function Rows({ disabled = false }) {
        first = useSwipeRow(a as unknown as React.RefObject<Swipeable>, disabled);
        second = useSwipeRow(b as unknown as React.RefObject<Swipeable>);
        return null;
    }
    const scene = (disabled: boolean) => <NavigationContext.Provider value={navigation as never}>
        <Rows disabled={disabled} />
    </NavigationContext.Provider>;
    let tree!: ReactTestRenderer;
    act(() => { tree = create(scene(false)); });
    expect(first.failOffsetY).toEqual([-16, 16]);
    first.onSwipeableWillOpen();
    first.onBegan();
    expect(a.current.close).not.toHaveBeenCalled();
    second.onBegan();
    expect(a.current.close).toHaveBeenCalledOnce();
    second.onSwipeableWillOpen();
    first.onSwipeableWillClose();
    closeOpenSwipe();
    expect(b.current.close).toHaveBeenCalledOnce();
    first.onSwipeableWillOpen();
    expect(navigation.addListener).toHaveBeenLastCalledWith('blur', expect.any(Function));
    const blur = navigation.addListener.mock.lastCall as unknown as [string, () => void];
    blur[1]();
    expect(a.current.close).toHaveBeenCalledTimes(2);
    first.onSwipeableWillOpen();
    act(() => tree.update(scene(true)));
    expect(a.current.close).toHaveBeenCalledTimes(3);
    second.onSwipeableWillOpen();
    act(() => tree.unmount());
    closeOpenSwipe();
    expect(b.current.close).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledTimes(5);
});
