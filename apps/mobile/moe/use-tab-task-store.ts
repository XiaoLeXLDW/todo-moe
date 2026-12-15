import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import { useTaskStore } from '@mindwtr/core';

export const TabActive = createContext(true);

// Keep the last committed projection during blur. On focus the selector reads
// the current store in render, before a stale list can be painted. Outside a
// tab (e.g. a page sheet) the normal live subscription is always used.
export function useTabTaskStore<T>(
  select: (state: ReturnType<typeof useTaskStore.getState>) => T,
  equal?: (a: T, b: T) => boolean,
): T {
  const active = useContext(TabActive);
  const last = useRef<{ value: T } | null>(null);
  const value = useTaskStore(state => !active && last.current ? last.current.value : select(state), equal);
  useLayoutEffect(() => {
    last.current = { value };
  }, [value]);
  return value;
}
