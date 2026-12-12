import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { NavigationContext } from '@react-navigation/core';
import { expect, it, vi } from 'vitest';
import { ToastDockProvider, useToastDock, useToastDockHeight } from './ToastDock';

vi.mock('@react-navigation/core', () => ({ NavigationContext: React.createContext(undefined) }));

it('keeps window clearances independent and releases hidden or unmounted selection bars', () => {
  const events = new Map<string, () => void>();
  const navigation = {
    isFocused: () => true,
    addListener: (event: string, callback: () => void) => {
      events.set(event, callback);
      return () => events.delete(event);
    },
  };
  const heights = [0, 0];
  function Dock({ index, height }: { index: number; height: number }) {
    useToastDock(height);
    heights[index] = useToastDockHeight();
    return null;
  }
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<ToastDockProvider>
    <NavigationContext.Provider value={navigation as never}><Dock index={0} height={156} /></NavigationContext.Provider>
    <ToastDockProvider><Dock index={1} height={78} /></ToastDockProvider>
  </ToastDockProvider>); });
  expect(heights).toEqual([156, 78]);
  act(() => events.get('blur')!());
  expect(heights).toEqual([0, 78]);
  act(() => events.get('focus')!());
  expect(heights).toEqual([156, 78]);
  act(() => tree.unmount());
  expect(events.size).toBe(0);
});
